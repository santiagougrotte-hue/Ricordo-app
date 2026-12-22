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
  const qr = async (ref: string, total = 30000, date = today) => (await admin('tickets', { orders: [{ ref, name: 'Amaya Ruiz', date, total }] })).tickets[0]?.code as string;
  const join = async (ref: string, name: string, phone: string, by?: string) => scan({ action: 'register', code: await qr(ref), name, phone, ref: by });

  beforeAll(async () => { ({ q, pool } = await freshDb()); });
  afterAll(async () => { await pool?.end(); });
  beforeEach(async () => { await q('truncate stamp_cards, stamp_tickets, stamp_gifts, request_log cascade'); });

  it('primera vez: pide los datos, crea la tarjeta y pega el sello', async () => {
    const code = await qr('P1');
    expect(await scan({ action: 'open', code })).toMatchObject({ state: 'new', firstName: 'Amaya' });
    const r = await scan({ action: 'register', code, name: 'Amaya Ruiz', phone: '11 15 4444-5555' });
    expect(r).toMatchObject({ state: 'stamped', card: { firstName: 'Amaya', stamps: 1, filled: 1 } });
    expect(r.card.gifts).toEqual([{ kind: 'half', n: 1, label: 'una salsa de tomate de regalo' }]);
  });
  it('segundo pedido: con la tarjeta en el celular el sello se pega solo', async () => {
    const { token } = await join('P1', 'Amaya', '1144445555');
    expect(await scan({ action: 'open', code: await qr('P2'), token })).toMatchObject({ state: 'stamped', card: { stamps: 2 } });
  });
  it('el mismo QR no suma dos veces, ni para la misma clienta ni para otra', async () => {
    const code = await qr('P1');
    const a = await scan({ action: 'register', code, name: 'Amaya', phone: '1144445555' });
    expect(await scan({ action: 'open', code, token: a.token })).toMatchObject({ state: 'yours', card: { stamps: 1 } });
    expect(await scan({ action: 'open', code })).toMatchObject({ state: 'used' });
    expect(await scan({ action: 'register', code, name: 'Otro', phone: '1166667777' })).toMatchObject({ state: 'used' });
  });
  it('dos escaneos a la vez pegan un solo sello', async () => {
    const { token } = await join('P1', 'Amaya', '1144445555');
    const code = await qr('P2');
    const rs = await Promise.all([1, 2, 3, 4].map(() => scan({ action: 'open', code, token })));
    expect(rs.filter((r) => r.state === 'stamped')).toHaveLength(1);
    expect((await scan({ action: 'card', token })).card.stamps).toBe(2);
  });
  it('pedir el QR de un pedido otra vez devuelve el mismo', async () => {
    expect(await qr('P1')).toBe(await qr('P1'));
  });
  it('con otro teléfono y el mismo número conserva sus sellos', async () => {
    const a = await join('P1', 'Amaya', '1144445555');
    const b = await join('P2', 'Amaya', '+54 9 11 4444-5555');
    expect(b.token).toBe(a.token);
    expect(b.card.stamps).toBe(2);
  });
  it('un pedido por debajo del mínimo no lleva sello', async () => {
    const r = await admin('tickets', { orders: [{ ref: 'P9', name: 'X', date: today, total: 24999 }] });
    expect(r.tickets).toHaveLength(0);
    expect(r.skipped).toHaveLength(1);
  });
  it('desde el panel se completa un pedido no escaneado y el QR deja de servir', async () => {
    const old = new Date(Date.now() - 9 * 86400_000).toISOString().slice(0, 10);
    const code = await qr('P1', 30000, old);
    const [t] = (await admin('')).tickets;
    expect(t.days).toBeGreaterThanOrEqual(7);
    expect(await admin(`tickets/${t.id}/complete`, { name: 'Amaya', phone: '1144445555' })).toMatchObject({ ok: true });
    expect((await admin(`tickets/${t.id}/complete`, { name: 'Amaya', phone: '1144445555' })).status).toBe(409);
    expect((await admin('')).cards[0].stamps).toBe(1);
    expect(await scan({ action: 'open', code })).toMatchObject({ state: 'used' });
  });
  it('los regalos entregados no se repiten y no se entrega uno no ganado', async () => {
    await join('P1', 'Amaya', '1144445555');
    const id = (await admin('')).cards[0].id;
    expect((await admin('gifts', { cardId: id, kind: 'full', n: 1 })).status).toBe(409);
    expect((await admin('gifts', { cardId: id, kind: 'half', n: 1 })).status).toBe(200);
    expect((await admin('')).cards[0].gifts).toEqual([]);
  });
  it('dos amigos que compraron dan la lasaña; el código no sirve para recomendarse a uno mismo', async () => {
    const a = await join('P1', 'Amaya', '1144445555');
    await join('P2', 'Beto', '1155556666', a.card.refCode);
    expect((await scan({ action: 'card', token: a.token })).card.friends).toBe(1);
    await join('P3', 'Caro', '1166667777', a.card.refCode.toLowerCase());
    await join('P4', 'Amaya', '1144445555', a.card.refCode);
    const { card } = await scan({ action: 'card', token: a.token });
    expect(card.friends).toBe(2);
    expect(card.gifts.map((g: any) => g.kind)).toContain('friends');
  });
  it('rechaza QR inventados, celulares inválidos y demasiados intentos', async () => {
    expect(await scan({ action: 'open', code: 'nada' })).toEqual({ status: 200, state: 'invalid' });
    expect((await scan({ action: 'register', code: await qr('P1'), name: 'A', phone: '123' })).status).toBe(400);
    expect((await scan({ action: 'card', token: 'x' })).status).toBe(404);
    let last = 200;
    for (let i = 0; i < 82; i++) last = (await scan({ action: 'open', code: 'x' }, '9.9.9.9')).status;
    expect(last).toBe(429);
  });
  it('a las 3 semanas avisa una sola vez, con el regalo, y solo a quien activó los avisos', async () => {
    const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
    const make = async (ref: string, phone: string, days: number, push: boolean) => {
      const { token } = await scan({ action: 'register', code: await qr(ref, 30000, ago(days)), name: 'amaya ruiz', phone });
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
    const { token } = await join('P1', 'Amaya', '1144445555');
    await q(`update stamp_tickets set order_date = current_date - 25`);
    const ecdh = createECDH('prime256v1');
    await scan({ action: 'push-on', token, subscription: { endpoint: 'https://push.test/x', keys: { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') } } });
    await runStampReminders({ query: q, fetch: (async () => new Response(null, { status: 410 })) as unknown as typeof fetch });
    expect(await q(`select 1 from stamp_push`)).toHaveLength(0);
  });
});
