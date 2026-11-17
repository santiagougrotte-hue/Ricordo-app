// Packs: el ahorro que muestra cada producto es el mismo que cobra el pedido (Postgres real).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import type { Query } from './db';
import { freshDb, TEST_DB } from './testdb';
import { packSavings } from '../src/components/Promo';
import { mapPromo, PROMO_SQL } from './catalog';

const P1 = '00000000-0000-4000-8000-000000000001';

describe('ahorro por pack', () => {
  it('calcula precio por caja y ahorro con el % del pack', () => {
    const promo = { enabled: true, name: 'Packs', startsAt: '', endsAt: '', giftProductId: null, giftName: null, theme: 'general' as const, message: '',
      tiers: [{ minBoxes: 5, pct: 15, gifts: 0 }, { minBoxes: 3, pct: 10, gifts: 0 }, { minBoxes: 1, pct: 5, gifts: 0 }] };
    expect(packSavings(promo, 11500)).toEqual([
      { boxes: 3, pct: 10, each: 10350, total: 31050, save: 3450 },
      { boxes: 5, pct: 15, each: 9775, total: 48875, save: 8625 },
    ]);
  });
});

describe.skipIf(!TEST_DB)('packs en la base', () => {
  let q: Query;
  let pool: pg.Pool;
  beforeAll(async () => {
    ({ q, pool } = await freshDb());
    // freshDb vuelve a la promo vieja: se aplica de nuevo la migración de packs.
    const { readFileSync } = await import('node:fs');
    await q(readFileSync(new URL('../netlify/database/migrations/20261117000000_packs/migration.sql', import.meta.url), 'utf8'));
    await q(`update store_settings set pickup_min_boxes = 1`);
    await q(`update products set stock = 99 where id = $1`, [P1]);
  });
  afterAll(async () => pool?.end());

  it('la migración deja 3 cajas 10 % y 5 cajas 15 %, sin fecha de fin cercana', async () => {
    const promo = mapPromo((await q(PROMO_SQL))[0]);
    expect(promo).toMatchObject({ name: 'Packs Ricordo', theme: 'general', tiers: [{ minBoxes: 3, pct: 10, gifts: 0 }, { minBoxes: 5, pct: 15, gifts: 0 }] });
    expect(new Date(promo.endsAt).getFullYear()).toBe(2099);
  });

  it('el pedido cobra lo mismo que muestra el producto', async () => {
    const [{ price }] = await q<{ price: number }>('select price from products where id = $1', [P1]);
    const promo = mapPromo((await q(PROMO_SQL))[0]);
    for (const pack of packSavings(promo, price)) {
      const [r] = await q<{ order_id: string }>(`select * from create_order('Ana', '1155551234', null, 'pickup', null, null, null, null, 'cash', $1::jsonb)`,
        [JSON.stringify([{ product_id: P1, quantity: pack.boxes }])]);
      const [o] = await q<{ subtotal: number; discount: number; total: number }>('select subtotal, discount, total from orders where id = $1', [r.order_id]);
      expect([o.discount, o.total]).toEqual([pack.save, pack.total]);
    }
  });
});
