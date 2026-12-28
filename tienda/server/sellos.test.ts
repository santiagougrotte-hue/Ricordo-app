/* eslint-disable @typescript-eslint/no-explicit-any */
// Cartoncito de sellos contra un Postgres real.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import type { Query } from './db';
import { freshDb, TEST_DB } from './testdb';
import { createECDH, randomBytes } from 'node:crypto';
import { handleSellos, handleSellosAdmin, runStampReminders } from './sellos';

describe.skipIf(!TEST_DB)('cartoncito de sellos', () => {
  let q: Query, pool: pg.Pool, n = 0;
  const scan = async (b: object, ip = `10.0.0.${++n}`) => { const r = await handleSellos(b, { query: q, ip, secret: 's' }); return { status: r.status, ...((await r.json()) as any) }; };
  const admin = async (path: string, body?: object, method = body ? 'POST' : 'GET') => {
    const r = await handleSellosAdmin(new Request('http://x/', { method, body: body ? JSON.stringify(body) : undefined }), path.split('/').filter(Boolean), q);
    return { status: r.status, ...((await r.json()) as any) };
  };
  const today = new Date().toISOString().slice(0, 10);
  const orderIn = async (ref: string, total = 30000, date = today, name = 'Amaya Ruiz') => admin('tickets', { orders: [{ ref, name, date, total }] });
  const confirmAll = async () => { for (const w of (await admin('')).requests) await admin(`requests/${w.id}/confirm`, {}); };
  /** Se registra escaneando y se le confirma el primer sello. */
  const join = async (name: string, phone: string, by?: string) => { const r = await scan({ action: 'register', name, phone, ref: by }); await confirmAll(); return r; };
  const card = async (token: string) => (await scan({ action: 'card', token })).card;

  beforeAll(async () => { ({ q, pool } = await freshDb()); });
  afterAll(async () => { await pool?.end(); });
  beforeEach(async () => { await q('truncate stamp_cards, stamp_requests, stamp_tickets, stamp_gifts, request_log cascade'); });

  it('primera vez: pide los datos, crea la tarjeta y el sello queda pendiente', async () => {
    expect(await scan({ action: 'scan' })).toMatchObject({ state: 'new' });
    const r = await scan({ action: 'register', name: 'Amaya Ruiz', phone: '11 15 4444-5555' });
    expect(r).toMatchObject({ state: 'asked', card: { firstName: 'Amaya', stamps: 0, filled: 0, pending: true, gifts: [] } });
    await confirmAll();
    expect(await card(r.token)).toMatchObject({ stamps: 1, filled: 1, pending: false, gifts: [{ kind: 'half', n: 1 }] });
  });
  it('escanear muchas veces deja un solo sello pendiente', async () => {
    const { token } = await join('Amaya', '1144445555');
    const rs = await Promise.all([1, 2, 3, 4].map(() => scan({ action: 'scan', token })));
    expect(rs.filter((r) => r.state === 'asked')).toHaveLength(1);
    expect((await admin('')).requests).toHaveLength(1);
    await confirmAll();
    expect((await card(token)).stamps).toBe(2);
  });
  it('confirmar dos veces a la vez pone un solo sello', async () => {
    const { token } = await scan({ action: 'register', name: 'Amaya', phone: '1144445555' });
    const [w] = (await admin('')).requests;
    const rs = await Promise.all([1, 2, 3].map(() => admin(`requests/${w.id}/confirm`, {})));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await card(token)).stamps).toBe(1);
  });
  it('confirmar con un pedido lo usa; ese pedido ya no puede dar otro sello', async () => {
    await orderIn('P1'); await orderIn('P1');
    const { token } = await scan({ action: 'register', name: 'Amaya', phone: '1144445555' });
    const d = await admin('');
    expect(d.tickets).toHaveLength(1);
    expect((await admin(`requests/${d.requests[0].id}/confirm`, { ticketId: d.tickets[0].id })).status).toBe(200);
    expect((await admin('')).tickets).toHaveLength(1);
    expect((await card(token)).stamps).toBe(1);
    await scan({ action: 'scan', token });
    const [w] = (await admin('')).requests;
    expect((await admin(`requests/${w.id}/confirm`, { ticketId: d.tickets[0].id })).status).toBe(409);
    expect((await admin(`tickets/${d.tickets[0].id}/complete`, { name: 'Amaya', phone: '1144445555' })).status).toBe(409);
  });
  it('rechazar no pone sello y borra a quien nunca compró, pero no a un cliente', async () => {
    const a = await scan({ action: 'register', name: 'Trucho', phone: '1199998888' });
    await admin(`requests/${(await admin('')).requests[0].id}/reject`, {});
    expect((await scan({ action: 'card', token: a.token })).status).toBe(404);
    const b = await join('Amaya', '1144445555');
    await scan({ action: 'scan', token: b.token });
    await admin(`requests/${(await admin('')).requests[0].id}/reject`, {});
    expect(await card(b.token)).toMatchObject({ stamps: 1, pending: false });
  });
  it('con el celular de otro no se ve su tarjeta: pide el sello y avisa que hay que mandar el link', async () => {
    const a = await join('Amaya', '1144445555');
    const b = await scan({ action: 'register', name: 'Amaya', phone: '+54 9 11 4444-5555' });
    expect(b).toEqual({ status: 200, state: 'known' });
    const d = await admin('');
    expect(d.cards).toHaveLength(1);
    expect(d.requests[0]).toMatchObject({ needsLink: true });
    expect((await card(a.token)).pending).toBe(true);
  });
  it('un pedido por debajo del mínimo no suma', async () => {
    const r = await orderIn('P9', 24999);
    expect(r.tickets).toHaveLength(0);
    expect(r.skipped).toHaveLength(1);
    expect((await orderIn('P8', 25000)).tickets).toHaveLength(1);
  });
  it('un pedido sin escanear se completa desde el panel', async () => {
    await orderIn('P1', 30000, new Date(Date.now() - 9 * 86400_000).toISOString().slice(0, 10));
    const [t] = (await admin('')).tickets;
    expect(t.days).toBeGreaterThanOrEqual(7);
    expect(await admin(`tickets/${t.id}/complete`, { name: 'Amaya', phone: '1144445555' })).toMatchObject({ ok: true });
    expect((await admin('')).cards[0].stamps).toBe(1);
  });
  it('los regalos entregados no se repiten y no se entrega uno no ganado', async () => {
    await join('Amaya', '1144445555');
    const id = (await admin('')).cards[0].id;
    expect((await admin('gifts', { cardId: id, kind: 'full', n: 1 })).status).toBe(409);
    expect((await admin('gifts', { cardId: id, kind: 'half', n: 1 })).status).toBe(200);
    expect((await admin('')).cards[0].gifts).toEqual([]);
  });
  it('los amigos cuentan recién con su primer sello confirmado', async () => {
    const a = await join('Amaya', '1144445555');
    await join('Beto', '1155556666', a.card.refCode);
    await scan({ action: 'register', name: 'Caro', phone: '1166667777', ref: a.card.refCode.toLowerCase() });
    expect((await card(a.token)).friends).toBe(1);
    await confirmAll();
    const c = await card(a.token);
    expect(c.friends).toBe(2);
    expect(c.gifts.map((g: any) => g.kind)).toContain('friends');
  });
  it('rechaza celulares inválidos, tarjetas inventadas y demasiados intentos', async () => {
    expect((await scan({ action: 'register', name: 'Ana', phone: '123' })).status).toBe(400);
    expect((await scan({ action: 'card', token: 'x' })).status).toBe(404);
    expect((await scan({ action: 'otra' })).status).toBe(400);
    let last = 200;
    for (let i = 0; i < 82; i++) last = (await scan({ action: 'scan' }, '9.9.9.9')).status;
    expect(last).toBe(429);
  });
  it('a las 3 semanas avisa una sola vez, con el regalo, y solo a quien activó los avisos', async () => {
    const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
    const make = async (ref: string, phone: string, days: number, push: boolean) => {
      const { token } = await scan({ action: 'register', name: 'amaya ruiz', phone });
      await confirmAll();
      await q(`update stamp_tickets set order_date = $1 where card_id = (select id from stamp_cards where token = $2)`, [ago(days), token]);
      const ecdh = createECDH('prime256v1');
      if (push) expect((await scan({ action: 'push-on', token, subscription: { endpoint: `https://push.test/${ref}`, keys: { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') } } })).ok).toBe(true);
      return token;
    };
    await make('P1', '1144445551', 23, true);
    await make('P2', '1144445552', 23, false);
    await make('P3', '1144445553', 5, true);
    await make('P4', '1144445554', 90, true);
    const hit: string[] = [];
    const f = (async (u: string) => { hit.push(String(u)); return new Response(null, { status: 201 }); }) as unknown as typeof fetch;
    expect(await runStampReminders({ query: q, fetch: f })).toEqual({ customers: 1, sent: 1 });
    expect(hit).toEqual(['https://push.test/P1']);
    expect(await runStampReminders({ query: q, fetch: f })).toEqual({ customers: 0, sent: 0 });
  });
  it('si el celular dio de baja los avisos, se borra la suscripción', async () => {
    const { token } = await join('Amaya', '1144445555');
    await q(`update stamp_tickets set order_date = current_date - 25`);
    const ecdh = createECDH('prime256v1');
    await scan({ action: 'push-on', token, subscription: { endpoint: 'https://push.test/x', keys: { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') } } });
    await runStampReminders({ query: q, fetch: (async () => new Response(null, { status: 410 })) as unknown as typeof fetch });
    expect(await q(`select 1 from stamp_push`)).toHaveLength(0);
  });
});
