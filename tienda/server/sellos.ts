// Cartoncito de sellos: escaneo del cliente (/api/sellos) y panel (/api/admin/sellos/*).
import { randomBytes } from 'node:crypto';
import type { Query } from './db';
import { allow, ipHash, json } from './http';
import { sendPush, sendPushTo, validSubscription, vapidKeys } from './push';
import { cardMessage, earned, filledSlots, giftLabel, REMIND_DAYS, REMIND_UNTIL_DAYS, rebuyText, type CardView, type GiftKind, type StampSettings } from '../src/lib/sellos';
import { arWhatsapp } from '../src/lib/whatsapp';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bad = (message: string, status = 400) => json({ error: message }, status);
const secret = (bytes: number) => randomBytes(bytes).toString('base64url');
/** Código corto para recomendar: sin caracteres que se confundan (0/O, 1/I). */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const refCode = () => [...randomBytes(6)].map((b) => ALPHA[b % ALPHA.length]).join('');
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export async function stampSettings(q: Query): Promise<StampSettings> {
  const [s] = await q<Row>(`select * from stamp_settings limit 1`);
  return { minOrder: s.min_order, giftHalf: s.gift_half, giftFull: s.gift_full, giftFriends: s.gift_friends, giftNewcomer: s.gift_newcomer };
}

const CARDS_SQL = `
  select c.*, r.name as referrer_name,
    (select count(*)::int from stamp_tickets t where t.card_id = c.id) as stamps,
    exists (select 1 from stamp_push p where p.card_id = c.id) as push,
    exists (select 1 from stamp_requests w where w.card_id = c.id and w.resolved_at is null) as pending,
    (select max(t.order_date)::text from stamp_tickets t where t.card_id = c.id) as last_order,
    (select count(*)::int from stamp_cards f where f.referred_by = c.id and exists (select 1 from stamp_tickets t where t.card_id = f.id)) as friends,
    coalesce((select json_agg(json_build_object('kind', g.kind, 'n', g.n)) from stamp_gifts g where g.card_id = c.id), '[]') as delivered
  from stamp_cards c left join stamp_cards r on r.id = c.referred_by`;

function pendingGifts(c: Row, s: StampSettings) {
  const done = new Set((c.delivered as { kind: string; n: number }[]).map((g) => `${g.kind}${g.n}`));
  return earned(c.stamps, c.friends).filter((g) => !done.has(`${g.kind}${g.n}`)).map((g) => ({ ...g, label: giftLabel(g.kind, s) }));
}

async function cardView(q: Query, id: string): Promise<CardView> {
  const s = await stampSettings(q);
  const [c] = await q<Row>(`${CARDS_SQL} where c.id = $1`, [id]);
  return {
    firstName: String(c.name).split(' ')[0], refCode: c.ref_code, stamps: c.stamps, filled: filledSlots(c.stamps),
    message: cardMessage(c.stamps, s), gifts: pendingGifts(c, s), friends: c.friends, settings: s, pending: c.pending,
  };
}

/** Pide el sello: si ya había un pedido esperando, no se suma otro. */
async function askStamp(q: Query, cardId: string, needsLink = false): Promise<boolean> {
  const r = await q(`insert into stamp_requests (card_id, needs_link) values ($1, $2) on conflict (card_id) where resolved_at is null do nothing returning id`, [cardId, needsLink]);
  if (!r.length && needsLink) await q(`update stamp_requests set needs_link = true where card_id = $1 and resolved_at is null`, [cardId]);
  return r.length === 1;
}

/** Un celular = una tarjeta. `token` solo viene si la tarjeta es nueva: saber un celular ajeno no alcanza para verla. */
async function cardForPhone(q: Query, name: string, phone: string, ref?: string): Promise<{ id: string; name: string; token: string | null }> {
  const digits = arWhatsapp(phone)!;
  const [n] = await q<{ id: string; name: string; token: string }>(`
    insert into stamp_cards (token, ref_code, name, phone, referred_by)
    values ($1, $2, $3, normalize_ar_phone($4), (select id from stamp_cards where ref_code = $5))
    on conflict (phone) do nothing returning id, name, token`, [secret(24), refCode(), name, digits, ref || null]);
  if (n) return n;
  const [c] = await q<{ id: string; name: string }>(`select id, name from stamp_cards where phone = normalize_ar_phone($1)`, [digits]);
  return { ...c, token: null };
}

const checkPerson = (b: Row): { name: string; phone: string } | string => {
  const name = text(b.name, 60);
  const phone = text(b.phone, 30);
  if (name.length < 2) return 'Poné tu nombre.';
  if (!arWhatsapp(phone)) return 'Revisá el celular: va con código de área, por ejemplo 11 4444 5555.';
  return { name, phone };
};

/** POST /api/sellos: { action: 'scan' | 'register' | 'card' | 'push-…', … } */
export async function handleSellos(raw: unknown, deps: { query: Query; ip?: string; secret: string; fetch?: typeof fetch; siteUrl?: string }): Promise<Response> {
  const q = deps.query;
  const b = (raw && typeof raw === 'object' ? raw : {}) as Row;
  const token = text(b.token, 80);
  const register = b.action === 'register';
  if (!(await allow(q, register ? 'sellos-alta' : 'sellos', ipHash(deps.ip, deps.secret), register ? 15 : 80, 15))) return bad('Demasiados intentos. Probá de nuevo en unos minutos.', 429);

  const [mine] = token ? await q<{ id: string }>(`select id from stamp_cards where token = $1`, [token]) : [];
  if (b.action === 'card') return mine ? json({ card: await cardView(q, mine.id) }) : bad('No encontramos esa tarjeta.', 404);

  if (b.action === 'push-key') return json({ publicKey: (await vapidKeys(q)).publicKey });
  if (b.action === 'push-on' || b.action === 'push-off') {
    if (!mine) return bad('No encontramos esa tarjeta.', 404);
    const sub = validSubscription(b.subscription);
    if (!sub) return bad('Suscripción inválida');
    if (b.action === 'push-off') await q(`delete from stamp_push where endpoint = $1 and card_id = $2`, [sub.endpoint, mine.id]);
    else await q(`insert into stamp_push (endpoint, card_id, p256dh, auth) values ($1, $2, $3, $4)
                  on conflict (endpoint) do update set card_id = excluded.card_id, p256dh = excluded.p256dh, auth = excluded.auth`, [sub.endpoint, mine.id, sub.keys.p256dh, sub.keys.auth]);
    return json({ ok: true });
  }

  const tellOwner = async (name: string) => {
    if (deps.fetch) await sendPush({ title: 'Sello para confirmar', body: `${name} escaneó el QR.`, url: '/admin/sellos', tag: 'sellos' }, { query: q, fetch: deps.fetch, siteUrl: deps.siteUrl }).catch(() => {});
  };

  if (b.action === 'scan') {
    if (!mine) return json({ state: 'new' });
    const asked = await askStamp(q, mine.id);
    const card = await cardView(q, mine.id);
    if (asked) await tellOwner(card.firstName);
    return json({ state: asked ? 'asked' : 'waiting', card });
  }
  if (!register) return bad('Solicitud inválida');

  const p = checkPerson(b);
  if (typeof p === 'string') return bad(p);
  const c = await cardForPhone(q, p.name, p.phone, text(b.ref, 12).toUpperCase());
  if (await askStamp(q, c.id, !c.token)) await tellOwner(c.name);
  return json(c.token ? { state: 'asked', token: c.token, card: await cardView(q, c.id) } : { state: 'known' });
}

/**
 * Todos los días: a quien activó los avisos y hace 3 semanas que no compra, una notificación con su
 * regalo pendiente. Como mucho una cada 3 semanas, y se corta a las 9.
 */
export async function runStampReminders(deps: { query: Query; fetch: typeof fetch; siteUrl?: string }): Promise<{ customers: number; sent: number }> {
  const q = deps.query;
  const s = await stampSettings(q);
  const due = await q<Row>(`
    select * from (${CARDS_SQL}) x
    where exists (select 1 from stamp_push p where p.card_id = x.id)
      and (now() at time zone 'America/Argentina/Buenos_Aires')::date - x.last_order::date between $1 and $2
      and (x.last_reminded_at is null or x.last_reminded_at < now() - make_interval(days => $1))`, [REMIND_DAYS, REMIND_UNTIL_DAYS]);
  let sent = 0;
  for (const c of due) {
    // Se anota antes de mandar: si algo falla a mitad de camino, nunca recibe dos.
    await q(`update stamp_cards set last_reminded_at = now() where id = $1`, [c.id]);
    const subs = await q<{ endpoint: string; p256dh: string; auth: string }>(`select endpoint, p256dh, auth from stamp_push where card_id = $1`, [c.id]);
    for (const sub of subs) {
      const r = await sendPushTo(sub, { title: 'Ricordo', body: rebuyText(String(c.name).split(' ')[0], pendingGifts(c, s), c.stamps), url: '/', tag: 'recompra' }, deps);
      if (r === 'ok') sent++;
      if (r === 'gone') await q(`delete from stamp_push where endpoint = $1`, [sub.endpoint]);
    }
  }
  return { customers: due.length, sent };
}

/** El sello no es instantáneo: a quien activó los avisos se le cuenta cuando queda puesto. */
async function tellStamped(q: Query, cardId: string, deps: { fetch?: typeof fetch; siteUrl?: string }): Promise<void> {
  if (!deps.fetch) return;
  const subs = await q<{ endpoint: string; p256dh: string; auth: string }>(`select endpoint, p256dh, auth from stamp_push where card_id = $1`, [cardId]);
  if (!subs.length) return;
  const card = await cardView(q, cardId);
  for (const sub of subs) {
    const r = await sendPushTo(sub, { title: '¡Sello puesto!', body: card.message, url: '/', tag: 'sello' }, { query: q, fetch: deps.fetch, siteUrl: deps.siteUrl });
    if (r === 'gone') await q(`delete from stamp_push where endpoint = $1`, [sub.endpoint]);
  }
}

/** Panel. `seg` es la ruta después de "sellos". */
export async function handleSellosAdmin(req: Request, seg: string[], q: Query, deps: { fetch?: typeof fetch; siteUrl?: string } = {}): Promise<Response> {
  const method = req.method;
  const b = method === 'POST' ? ((await req.json().catch(() => ({}))) as Row) : {};

  if (!seg[0] && method === 'GET') {
    const s = await stampSettings(q);
    const tickets = await q<Row>(`
      select t.id, t.order_ref, t.customer_name, t.order_date::text as order_date, t.total, t.claimed_at, t.claimed_by, t.card_id, c.name as card_name,
             (now() at time zone 'America/Argentina/Buenos_Aires')::date - t.order_date as days
      from stamp_tickets t left join stamp_cards c on c.id = t.card_id order by t.claimed_at is not null, t.order_date desc, t.created_at desc limit 500`);
    const cards = await q<Row>(`${CARDS_SQL} order by c.name`);
    const requests = await q<Row>(`
      select w.id, w.card_id, w.needs_link, w.created_at from stamp_requests w where w.resolved_at is null order by w.created_at`);
    return json({
      settings: s,
      requests: requests.map((w) => ({ id: w.id, cardId: w.card_id, needsLink: w.needs_link, createdAt: new Date(w.created_at).toISOString() })),
      tickets: tickets.map((t) => ({
        id: t.id, orderRef: t.order_ref, customerName: t.customer_name, orderDate: t.order_date, total: t.total, days: t.days,
        claimedAt: t.claimed_at ? new Date(t.claimed_at).toISOString() : null, claimedBy: t.claimed_by, cardId: t.card_id, cardName: t.card_name,
      })),
      cards: cards.map((c) => ({
        id: c.id, token: c.token, refCode: c.ref_code, name: c.name, phone: c.phone, stamps: c.stamps, filled: filledSlots(c.stamps), lastOrder: c.last_order,
        friends: c.friends, referredBy: c.referred_by, referrerName: c.referrer_name, message: cardMessage(c.stamps, s), gifts: pendingGifts(c, s),
        push: c.push, remindedAt: c.last_reminded_at ? new Date(c.last_reminded_at).toISOString() : null,
      })),
    });
  }

  if (seg[0] === 'tickets' && !seg[1] && method === 'POST') {
    const s = await stampSettings(q);
    const list = Array.isArray(b.orders) ? (b.orders as Row[]).slice(0, 100) : [];
    if (!list.length) return bad('No llegó ningún pedido.');
    const tickets: Row[] = [], skipped: Row[] = [];
    for (const o of list) {
      const ref = text(o.ref, 60), name = text(o.name, 80), total = Math.round(Number(o.total));
      if (!ref || !DATE.test(String(o.date)) || Number.isNaN(Date.parse(o.date)) || !(total >= 0 && total < 1e9)) return bad('Hay un pedido con datos inválidos.');
      if (total < s.minOrder) { skipped.push({ ref, name, total }); continue; }
      const [t] = await q<Row>(`
        insert into stamp_tickets (order_ref, customer_name, order_date, total) values ($1, $2, $3, $4)
        on conflict (order_ref) do update set customer_name = excluded.customer_name, order_date = excluded.order_date, total = excluded.total
        returning customer_name, claimed_at`, [ref, name, o.date, total]);
      tickets.push({ ref, name: t.customer_name, claimed: !!t.claimed_at });
    }
    return json({ tickets, skipped, minOrder: s.minOrder });
  }

  if (seg[0] === 'tickets' && UUID.test(seg[1] ?? '')) {
    if (seg[2] === 'complete' && method === 'POST') {
      let cardId = String(b.cardId ?? '');
      if (cardId) {
        if (!UUID.test(cardId) || !(await q(`select 1 from stamp_cards where id = $1`, [cardId])).length) return bad('Cliente inexistente', 404);
      } else {
        const p = checkPerson(b);
        if (typeof p === 'string') return bad(p);
        cardId = (await cardForPhone(q, p.name, p.phone)).id;
      }
      const r = await q(`update stamp_tickets set card_id = $2, claimed_at = now(), claimed_by = 'panel' where id = $1 and claimed_at is null returning id`, [seg[1], cardId]);
      if (!r.length) return bad('Ese pedido ya tiene su sello.', 409);
      await tellStamped(q, cardId, deps);
      return json({ ok: true, cardId });
    }
    if (!seg[2] && method === 'DELETE') {
      await q(`delete from stamp_tickets where id = $1`, [seg[1]]);
      return json({ ok: true });
    }
  }

  if (seg[0] === 'requests' && UUID.test(seg[1] ?? '') && method === 'POST') {
    if (seg[2] === 'confirm') {
      const ticketId = b.ticketId ? String(b.ticketId) : null;
      if (ticketId && (!UUID.test(ticketId) || !(await q(`select 1 from stamp_tickets where id = $1 and claimed_at is null`, [ticketId])).length)) return bad('Ese pedido ya tiene su sello.', 409);
      // Una sola sentencia: dos toques seguidos en "Confirmar" nunca ponen dos sellos.
      const [r] = await q<Row>(`
        with w as (update stamp_requests set resolved_at = now(), result = 'confirmed' where id = $1 and resolved_at is null returning id, card_id, created_at),
        t as (update stamp_tickets t set card_id = w.card_id, claimed_at = now(), claimed_by = 'cliente' from w where t.id = $2::uuid and t.claimed_at is null returning t.id),
        n as (insert into stamp_tickets (order_ref, customer_name, order_date, card_id, claimed_at, claimed_by)
              select 'escaneo-' || w.id, c.name, (w.created_at at time zone 'America/Argentina/Buenos_Aires')::date, w.card_id, now(), 'cliente'
              from w join stamp_cards c on c.id = w.card_id where not exists (select 1 from t) returning id)
        select (select card_id from w) as card_id, (select count(*)::int from t) + (select count(*)::int from n) as stamps`, [seg[1], ticketId]);
      if (!r?.card_id) return bad('Ese sello ya estaba resuelto.', 409);
      await tellStamped(q, r.card_id, deps);
      return json({ ok: true });
    }
    if (seg[2] === 'reject') {
      const [w] = await q<Row>(`update stamp_requests set resolved_at = now(), result = 'rejected' where id = $1 and resolved_at is null returning card_id`, [seg[1]]);
      if (!w) return bad('Ese sello ya estaba resuelto.', 409);
      // Un registro que nunca compró no se guarda.
      await q(`delete from stamp_cards c where c.id = $1 and not exists (select 1 from stamp_tickets t where t.card_id = c.id)`, [w.card_id]);
      return json({ ok: true });
    }
  }

  if (seg[0] === 'gifts' && method === 'POST') {
    const [c] = UUID.test(String(b.cardId)) ? await q<Row>(`${CARDS_SQL} where c.id = $1`, [b.cardId]) : [];
    if (!c || !earned(c.stamps, c.friends).some((g) => g.kind === b.kind && g.n === b.n)) return bad('Ese regalo todavía no está ganado.', 409);
    await q(`insert into stamp_gifts (card_id, kind, n) values ($1, $2, $3) on conflict do nothing`, [b.cardId, b.kind as GiftKind, b.n]);
    return json({ ok: true });
  }

  if (seg[0] === 'cards' && UUID.test(seg[1] ?? '')) {
    if (method === 'DELETE') {
      await q(`delete from stamp_cards where id = $1`, [seg[1]]);
      return json({ ok: true });
    }
    if (method === 'POST' && seg[2] === 'reminded') {
      await q(`update stamp_cards set last_reminded_at = now() where id = $1`, [seg[1]]);
      return json({ ok: true });
    }
    if (method === 'POST') {
      const p = checkPerson(b);
      if (typeof p === 'string') return bad(p);
      const by = b.referredBy ? String(b.referredBy) : null;
      if (by && (!UUID.test(by) || by === seg[1])) return bad('Quien lo recomendó no puede ser el mismo cliente.');
      try {
        await q(`update stamp_cards set name = $2, phone = normalize_ar_phone($3), referred_by = $4 where id = $1`, [seg[1], p.name, arWhatsapp(p.phone), by]);
      } catch (e) {
        return bad(/unique|duplicate/i.test((e as Error).message) ? 'Ya hay otro cliente con ese celular.' : 'No se pudo guardar', 409);
      }
      return json({ ok: true });
    }
  }

  if (seg[0] === 'settings' && method === 'POST') {
    const gifts = [b.giftHalf, b.giftFull, b.giftFriends, b.giftNewcomer].map((g) => text(g, 80));
    if (!Number.isInteger(b.minOrder) || b.minOrder < 0 || gifts.some((g) => g.length < 3)) return bad('Revisá el monto mínimo y los regalos.');
    await q(`update stamp_settings set min_order = $1, gift_half = $2, gift_full = $3, gift_friends = $4, gift_newcomer = $5`, [b.minOrder, ...gifts]);
    return json({ ok: true });
  }
  return bad('No existe', 404);
}
