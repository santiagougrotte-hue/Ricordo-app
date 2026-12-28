// API del panel (/api/admin/*). Todo exige sesión salvo el login.
// Sesión: cookie HttpOnly firmada (HMAC), SameSite=Strict. Login con límite de intentos por IP.
import type { Query } from './db';
import type { MediaStore } from './media';
import { allow, clearCookie, ipHash, json, readCookie, sameText, sessionCookie, signSession, verifySession } from './http';
import { mapLocality, mapProduct, mapPromo, mapSettings, mapZone, PRODUCTS_SQL, PROMO_SQL } from './catalog';
import { COUPONS_SQL, createPersonalCoupon, mapCoupon, parseCoupon, recontactMessage } from './coupons';
import { loadPedidoDesdeWeb } from './gestion';
import { arWhatsapp } from '../src/lib/whatsapp';
import { loadBands, mapShippingConfig } from './distance';
import { sendWhatsapp } from './createOrder';
import { handleSellosAdmin } from './sellos';
import { sendPush, validSubscription, vapidKeys } from './push';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export interface AdminEnv {
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  CALLMEBOT_APIKEY?: string;
  WHATSAPP_NOTIFY_PHONE?: string;
  ORS_API_KEY?: string;
  SITE_URL?: string;
}
export interface AdminDeps {
  query: Query;
  fetch?: typeof fetch;
  media: () => Promise<MediaStore>;
  ip?: string;
  secure: boolean;
}

const STATUSES = ['new', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'];
const PAY = ['pending', 'paid', 'refunded'];
const TYPES = ['ravioles', 'sorrentinos', 'cappellacci', 'salsa', 'lasagna'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'video/webm': 'webm' };
export const MAX_UPLOAD = 5.5 * 1024 * 1024; // límite de cuerpo de las funciones de Netlify (~6 MB)

const ORDER_SQL = `
  select o.*, coalesce((select json_agg(json_build_object('product_id', product_id, 'product_name', product_name, 'quantity', quantity, 'unit_price', unit_price))
                        from order_items where order_id = o.id), '[]') as items
  from orders o`;

const day = (d: unknown) => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Clientes (por celular normalizado) cuya última compra fue hace más de X días.
const RECONTACT_SQL = `
  with c as (
    select normalize_ar_phone(customer_phone) as phone,
           (array_agg(customer_name order by created_at desc))[1] as name,
           (array_agg(customer_phone order by created_at desc))[1] as raw_phone,
           (array_agg(zone_name order by created_at desc))[1] as zone,
           max(created_at) as last_at, count(*)::int as orders, round(avg(total))::int as avg_total
    from orders where status <> 'cancelled' group by 1
  )
  select c.*, cc.contacted_at,
         (select array_agg(n) from (
            select oi.product_name as n from order_items oi join orders o on o.id = oi.order_id
            where normalize_ar_phone(o.customer_phone) = c.phone and o.status <> 'cancelled' and oi.unit_price > 0
            group by oi.product_name order by sum(oi.quantity) desc, oi.product_name limit 3) t) as top_products
  from c left join customer_contacts cc on cc.phone = c.phone
  where c.last_at < now() - make_interval(days => $1) and c.orders >= $2 and ($3::text is null or c.zone = $3)
    and ($4 or cc.contacted_at is null or cc.contacted_at < now() - make_interval(days => $1))
  order by c.orders desc, c.last_at
  limit 300`;

export function mapOrder(r: Row) {
  return {
    id: r.id, number: Number(r.number), createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
    customerName: r.customer_name, customerPhone: r.customer_phone, customerEmail: r.customer_email, deliveryMethod: r.delivery_method,
    address: r.address, postalCode: r.postal_code, zoneName: r.zone_name, locality: r.locality, partido: r.partido, boxCount: r.box_count,
    km: r.km_round_trip === null ? null : Number(r.km_round_trip), distancePriced: r.distance_priced,
    lat: r.lat === null ? null : Number(r.lat), lng: r.lng === null ? null : Number(r.lng),
    deliveryDate: day(r.delivery_date), deliveredOn: day(r.delivered_on), flexibleDelivery: r.flexible_delivery, windowLabel: r.delivery_window_label,
    notes: r.notes, subtotal: r.subtotal, discount: r.discount, discountPct: r.discount_pct, promoName: r.promo_name ?? null, giftCount: r.gift_count ?? 0, couponCode: r.coupon_code ?? null, discountReason: r.discount_reason ?? null, shippingCost: r.shipping_cost, total: r.total, paymentMethod: r.payment_method,
    paymentStatus: r.payment_status, status: r.status,
    items: (r.items as Row[]).map((i) => ({ productId: i.product_id, productName: i.product_name, quantity: i.quantity, unitPrice: i.unit_price })),
  };
}

const bad = (message: string, status = 400) => json({ error: message }, status);
const int = (v: unknown, min = 0) => (Number.isInteger(v) && (v as number) >= min ? (v as number) : null);

export async function handleAdmin(req: Request, path: string, env: AdminEnv, deps: AdminDeps): Promise<Response> {
  const q = deps.query;
  const method = req.method;
  if (!env.SESSION_SECRET || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return bad('El panel no está configurado (faltan variables de entorno).', 503);

  // Protección CSRF extra además de SameSite: las escrituras tienen que venir del propio panel.
  if (method !== 'GET' && req.headers.get('x-ricordo') !== 'panel') return bad('Solicitud inválida', 403);

  if (path === 'login' && method === 'POST') {
    const who = ipHash(deps.ip, env.SESSION_SECRET);
    if (!(await allow(q, 'login', who, 8, 15))) return bad('Demasiados intentos. Esperá 15 minutos.', 429);
    const b = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
    const okEmail = sameText(String(b.email ?? '').trim().toLowerCase(), env.ADMIN_EMAIL.trim().toLowerCase());
    const okPass = sameText(String(b.password ?? ''), env.ADMIN_PASSWORD);
    if (!okEmail || !okPass) return bad('Email o contraseña incorrectos.', 401);
    return json({ email: env.ADMIN_EMAIL }, 200, { 'Set-Cookie': sessionCookie(signSession(env.ADMIN_EMAIL, env.SESSION_SECRET), deps.secure) });
  }

  const email = verifySession(readCookie(req), env.SESSION_SECRET);
  if (path === 'session') return email ? json({ email }) : json({ email: null });
  if (!email) return bad('Sesión vencida. Entrá de nuevo.', 401);
  if (path === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(deps.secure) });

  const url = new URL(req.url);
  const seg = path.split('/');
  const body = async () => (await req.json().catch(() => ({}))) as Row;

  // ── Cartoncito de sellos ──
  if (seg[0] === 'sellos') return handleSellosAdmin(req, seg.slice(1), q, { fetch });

  // ── Pedidos ──
  if (path === 'orders' && method === 'GET') {
    const since = url.searchParams.get('since');
    const changed = url.searchParams.get('changedAfter');
    const rows = changed
      ? await q(`${ORDER_SQL} where o.updated_at > $1 order by o.created_at desc limit 500`, [changed])
      : await q(`${ORDER_SQL} where o.created_at >= $1 order by o.created_at desc limit 2000`, [since ?? new Date(Date.now() - 400 * 86400_000).toISOString()]);
    const [{ now }] = await q<{ now: Date }>(`select now()`);
    return json({ orders: rows.map(mapOrder), serverTime: new Date(now).toISOString() });
  }
  if (seg[0] === 'orders' && UUID.test(seg[1] ?? '') && method === 'POST') {
    const b = await body();
    if (seg[2] === 'status') {
      if (!STATUSES.includes(b.status)) return bad('Estado inválido');
      try {
        await q(`select set_order_status($1, $2::order_status)`, [seg[1], b.status]);
      } catch (e) {
        return bad((e as Error).message, 409);
      }
      return json({ ok: true });
    }
    if (seg[2] === 'payment') {
      if (!PAY.includes(b.status)) return bad('Estado de pago inválido');
      await q(`update orders set payment_status = $2::payment_status where id = $1`, [seg[1], b.status]);
      return json({ ok: true });
    }
    if (seg[2] === 'delivered-on') {
      if (b.date !== null && !(typeof b.date === 'string' && DATE.test(b.date) && !Number.isNaN(Date.parse(b.date)))) return bad('Fecha inválida');
      await q(`update orders set delivered_on = $2::date where id = $1`, [seg[1], b.date]);
      return json({ ok: true });
    }
  }

  // ── Productos ──
  if (path === 'products' && method === 'GET') {
    const rows = await q(`${PRODUCTS_SQL} order by p.sort_order`);
    return json({ products: rows.map(mapProduct) });
  }
  if (path === 'products' && method === 'POST') {
    const d = await body();
    const name = String(d.name ?? '').trim();
    const slug = String(d.slug ?? '').trim();
    if (name.length < 2 || !/^[a-z0-9-]+$/.test(slug) || !TYPES.includes(d.pastaType)) return bad('Revisá nombre, tipo y dirección (slug).');
    const price = int(d.price, 1), stock = int(d.stock), low = int(d.lowStockThreshold), order = Number.isInteger(d.sortOrder) ? d.sortOrder : 99;
    if (price === null || stock === null || low === null) return bad('Precio, stock y umbral tienen que ser números enteros.');
    const listPrice = d.listPrice == null || d.listPrice === '' ? null : int(d.listPrice, 1);
    if (d.listPrice != null && d.listPrice !== '' && (listPrice === null || listPrice <= price)) return bad('El precio anterior tiene que ser mayor que el precio.');
    const vals = [slug, name, d.pastaType, String(d.filling ?? ''), String(d.description ?? ''), price, stock, low, !!d.featured, !!d.active, order, d.countsAsBox !== false,
                  listPrice, d.promoEligible !== false];
    try {
      if (d.id) {
        if (!UUID.test(d.id)) return bad('Producto inválido');
        await q(`update products set slug=$2, name=$3, pasta_type=$4, filling=$5, description=$6, price=$7, stock=$8,
                   low_stock_threshold=$9, featured=$10, active=$11, sort_order=$12, counts_as_box=$13,
                   list_price=$14, promo_eligible=$15, updated_at=now() where id=$1`, [d.id, ...vals]);
        return json({ id: d.id });
      }
      const [r] = await q<{ id: string }>(`insert into products (slug, name, pasta_type, filling, description, price, stock, low_stock_threshold, featured, active, sort_order, counts_as_box, list_price, promo_eligible)
                                          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`, vals);
      return json({ id: r.id });
    } catch (e) {
      return bad(/unique|duplicate/i.test((e as Error).message) ? 'duplicate slug' : (e as Error).message, 409);
    }
  }
  if (seg[0] === 'products' && UUID.test(seg[1] ?? '') && !seg[2] && method === 'DELETE') {
    const [p] = await q<{ active: boolean; orders: number }>(
      `select active, (select count(*)::int from order_items where product_id = $1) as orders from products where id = $1`, [seg[1]]);
    if (!p) return bad('Producto inexistente', 404);
    if (p.active) return bad('Primero ocultalo de la tienda (destildá "Visible en la tienda" y guardá).');
    if (p.orders > 0) return bad('Este producto ya tiene pedidos: no se puede borrar sin perder el historial. Dejalo oculto.', 409);
    const media = await q<{ url: string }>(`select url from product_media where product_id = $1`, [seg[1]]);
    await q(`delete from products where id = $1`, [seg[1]]);
    const store = await deps.media();
    await Promise.all(media.map((m) => store.delete(m.url).catch(() => {})));
    return json({ ok: true });
  }
  if (seg[0] === 'products' && UUID.test(seg[1] ?? '') && seg[2] === 'stock' && method === 'POST') {
    const b = await body();
    const sets: string[] = [];
    const vals: unknown[] = [seg[1]];
    if (b.stock !== undefined) { if (int(b.stock) === null) return bad('Stock inválido'); vals.push(b.stock); sets.push(`stock = $${vals.length}`); }
    if (b.lowStockThreshold !== undefined) { if (int(b.lowStockThreshold) === null) return bad('Umbral inválido'); vals.push(b.lowStockThreshold); sets.push(`low_stock_threshold = $${vals.length}`); }
    if (b.active !== undefined) { vals.push(!!b.active); sets.push(`active = $${vals.length}`); }
    if (sets.length) await q(`update products set ${sets.join(', ')} where id = $1`, vals);
    return json({ ok: true });
  }
  if (seg[0] === 'products' && UUID.test(seg[1] ?? '') && seg[2] === 'media' && method === 'POST') {
    const type = (req.headers.get('content-type') ?? '').split(';')[0];
    const ext = MEDIA_TYPES[type];
    if (!ext) return bad('Formato no soportado (fotos WebP/JPG/PNG o video MP4/WebM).', 415);
    const data = await req.arrayBuffer();
    if (data.byteLength === 0) return bad('Archivo vacío');
    if (data.byteLength > MAX_UPLOAD) return bad('El archivo es muy pesado (máximo 5 MB).', 413);
    const key = `${seg[1]}/${crypto.randomUUID()}.${ext}`;
    await (await deps.media()).put(key, data, type);
    const kind = type.startsWith('video/') ? 'video' : 'photo';
    const alt = (url.searchParams.get('alt') ?? '').slice(0, 200);
    await q(`insert into product_media (product_id, url, kind, alt, sort_order, is_cover)
             select $1, $2, $3::media_kind, $4, coalesce(max(sort_order) + 1, 0),
                    $3 = 'photo' and not exists (select 1 from product_media where product_id = $1 and is_cover)
             from product_media where product_id = $1`, [seg[1], key, kind, alt]);
    return json({ ok: true, key });
  }

  // ── Archivos de producto ──
  if (seg[0] === 'media' && UUID.test(seg[1] ?? '')) {
    const [m] = await q<{ product_id: string; url: string; is_cover: boolean }>(`select product_id, url, is_cover from product_media where id = $1`, [seg[1]]);
    if (!m) return bad('Archivo inexistente', 404);
    if (method === 'DELETE') {
      await q(`delete from product_media where id = $1`, [seg[1]]);
      await (await deps.media()).delete(m.url).catch(() => {});
      if (m.is_cover) {
        await q(`update product_media set is_cover = true where id = (select id from product_media where product_id = $1 and kind = 'photo' order by sort_order limit 1)`, [m.product_id]);
      }
      return json({ ok: true });
    }
    if (seg[2] === 'cover' && method === 'POST') {
      await q(`update product_media set is_cover = false where product_id = $1 and is_cover`, [m.product_id]);
      await q(`update product_media set is_cover = true where id = $1`, [seg[1]]);
      return json({ ok: true });
    }
    if (seg[2] === 'move' && method === 'POST') {
      const dir = (await body()).dir === -1 ? -1 : 1;
      const list = await q<{ id: string }>(`select id from product_media where product_id = $1 order by sort_order, id`, [m.product_id]);
      const i = list.findIndex((x) => x.id === seg[1]);
      const j = i + dir;
      if (j >= 0 && j < list.length) {
        [list[i], list[j]] = [list[j], list[i]];
        for (const [k, x] of list.entries()) await q(`update product_media set sort_order = $2 where id = $1`, [x.id, k]);
      }
      return json({ ok: true });
    }
  }

  // ── Zonas ──
  if (path === 'zones' && method === 'GET') {
    const rows = await q(`select * from shipping_zones order by sort_order, name`);
    return json({ zones: rows.map((z) => ({ ...mapZone(z), active: z.active })) });
  }
  if (path === 'zones' && method === 'POST') {
    const z = await body();
    const cost = int(z.shippingCost), min = int(z.minBoxes), free = z.freeFromBoxes === null ? null : int(z.freeFromBoxes, 1);
    const per = int(z.discountPerBox), max = int(z.discountMax), wd = int(z.deliveryWeekday), toll = int(z.tollRoundTrip);
    const avg = Number(z.avgOrdersPerRoute);
    const minFee = z.minFee === undefined ? 0 : int(z.minFee);
    if (minFee === null) return bad('Revisá el envío mínimo.');
    if (!String(z.name ?? '').trim()) return bad('Poné un nombre a la zona.');
    if (cost === null || min === null || (z.freeFromBoxes !== null && free === null)) return bad('Revisá el envío, el mínimo y el envío gratis.');
    if (free !== null && free <= min) return bad('El envío gratis tiene que empezar con más cajas que el mínimo.');
    if (per === null || per > 100 || max === null || max > 100) return bad('Los descuentos van de 0 a 100 %.');
    if (wd === null || wd > 6) return bad('Día de entrega inválido');
    if (toll === null || !(avg >= 1 && avg < 1000)) return bad('Revisá el peaje y los pedidos promedio por ruta (1 o más).');
    const vals = [String(z.name).trim(), cost, min, free, wd, String(z.deliveryMoment ?? '').trim().slice(0, 40), per, max, !!z.distancePricing, toll, Math.round(avg * 10) / 10, !!z.active, minFee];
    if (z.id) {
      if (!UUID.test(z.id)) return bad('Zona inválida');
      await q(`update shipping_zones set name=$2, shipping_cost=$3, min_boxes=$4, free_from_boxes=$5, delivery_weekday=$6, delivery_moment=$7,
                 discount_per_box=$8, discount_max=$9, distance_pricing=$10, toll_round_trip=$11, avg_orders_per_route=$12, active=$13, min_fee=$14 where id=$1`, [z.id, ...vals]);
    } else {
      await q(`insert into shipping_zones (name, shipping_cost, min_boxes, free_from_boxes, delivery_weekday, delivery_moment, discount_per_box,
                 discount_max, distance_pricing, toll_round_trip, avg_orders_per_route, active, min_fee, sort_order)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,(select coalesce(max(sort_order),0)+1 from shipping_zones))`, vals);
    }
    return json({ ok: true });
  }
  if (seg[0] === 'zones' && UUID.test(seg[1] ?? '') && method === 'DELETE') {
    const [{ n }] = await q<{ n: number }>(`select count(*)::int n from localities where zone_id = $1`, [seg[1]]);
    if (n > 0) return bad('Primero pasá sus localidades a otra zona (o desactivá la zona).', 409);
    await q(`delete from shipping_zones where id = $1`, [seg[1]]);
    return json({ ok: true });
  }

  // ── Localidades (definen la zona) ──
  if (path === 'localities' && method === 'GET') {
    const rows = await q(`select * from localities order by sort_order, partido, name`);
    return json({ localities: rows.map((l) => ({ ...mapLocality(l), active: l.active })) });
  }
  if (path === 'localities' && method === 'POST') {
    const l = await body();
    const name = String(l.name ?? '').trim().slice(0, 80), partido = String(l.partido ?? '').trim().slice(0, 80);
    if (name.length < 2 || partido.length < 2 || !UUID.test(String(l.zoneId ?? ''))) return bad('Revisá el nombre, el partido y la zona.');
    const km = l.kmRoundTrip === null || l.kmRoundTrip === undefined || l.kmRoundTrip === '' ? null : Math.round(Number(l.kmRoundTrip) * 10) / 10;
    const ltoll = l.tollRoundTrip === undefined ? 0 : int(l.tollRoundTrip);
    if ((km !== null && !(km >= 0 && km < 1000)) || ltoll === null) return bad('Revisá los km y el peaje (números enteros, en pesos).');
    try {
      if (l.id) {
        if (int(l.id, 1) === null) return bad('Localidad inválida');
        await q(`update localities set name=$2, partido=$3, zone_id=$4, active=$5, km_round_trip=$6, toll_round_trip=$7 where id=$1`, [l.id, name, partido, l.zoneId, !!l.active, km, ltoll]);
      } else {
        await q(`insert into localities (name, partido, zone_id, active, km_round_trip, toll_round_trip, sort_order)
                 values ($1,$2,$3,$4,$5,$6,(select coalesce(max(sort_order),0)+1 from localities))`,
          [name, partido, l.zoneId, l.active !== false, km, ltoll]);
      }
    } catch (e) {
      return bad(/unique|duplicate/i.test((e as Error).message) ? `Ya existe ${name} (${partido}).` : 'No se pudo guardar', 409);
    }
    return json({ ok: true });
  }
  if (seg[0] === 'localities' && int(Number(seg[1]), 1) !== null && method === 'DELETE') {
    await q(`delete from localities where id = $1`, [Number(seg[1])]);
    return json({ ok: true });
  }

  // ── Cálculo del envío por distancia (privado) ──
  if (path === 'shipping-config' && method === 'GET') {
    const [c] = await q(`select * from shipping_config limit 1`);
    return json({ config: mapShippingConfig(c), bands: await loadBands(q), enabled: !!env.ORS_API_KEY });
  }
  if (path === 'shipping-config' && method === 'POST') {
    const c = await body();
    const lat = Number(c.originLat), lng = Number(c.originLng), cons = Number(c.consumption100km);
    if (!(lat >= -56 && lat <= -21 && lng >= -74 && lng <= -53)) return bad('Revisá las coordenadas de origen (tienen que ser de Argentina).');
    if (int(c.fuelPrice, 1) === null || !(cons > 0 && cons < 100) || int(c.rounding, 1) === null) return bad('Revisá nafta, consumo y redondeo.');
    const mode = c.pricingMode === 'fuel' || c.pricingMode === 'boxes' ? c.pricingMode : 'bands';
    const absorb = c.absorbPerBox === undefined ? null : int(c.absorbPerBox);
    const pm = c.productMarginPct === undefined ? null : int(c.productMarginPct);
    const mm = c.minMarginPct === undefined ? null : int(c.minMarginPct);
    if ((c.productMarginPct !== undefined && (pm === null || pm > 100)) || (c.minMarginPct !== undefined && (mm === null || mm > 99))) return bad('Los márgenes van de 0 a 99 %.');
    const maxShip = c.maxShipping === undefined ? null : int(c.maxShipping);
    if (c.maxShipping !== undefined && maxShip === null) return bad('Revisá el tope de envío (pesos enteros, 0 = sin tope).');
    if (c.absorbPerBox !== undefined && absorb === null) return bad('Revisá cuánto absorbés por caja (pesos enteros).');
    // Escalones: km crecientes, precios enteros; el último puede ser "más lejos" (sin km).
    let bands: { upToKm: number | null; price: number }[] | null = null;
    if (Array.isArray(c.bands)) {
      bands = (c.bands as Row[]).map((b) => ({ upToKm: b.upToKm === null || b.upToKm === '' ? null : Math.round(Number(b.upToKm) * 10) / 10, price: Number(b.price) }));
      const kms = bands.filter((b) => b.upToKm !== null).map((b) => b.upToKm as number);
      if (!bands.length || bands.some((b) => !Number.isInteger(b.price) || b.price < 0 || (b.upToKm !== null && !(b.upToKm > 0 && b.upToKm < 1000)))
          || new Set(kms).size !== kms.length || bands.filter((b) => b.upToKm === null).length > 1) {
        return bad('Revisá los escalones: km distintos y mayores a 0, precios en pesos enteros, y a lo sumo un "más lejos".');
      }
    }
    const [old] = await q(`select origin_lat, origin_lng from shipping_config limit 1`);
    await q(`update shipping_config set origin_lat=$1, origin_lng=$2, fuel_price=$3, consumption_100km=$4, rounding=$5, pricing_mode=$6,
             absorb_per_box = coalesce($7, absorb_per_box),
             product_margin_pct = coalesce($8, product_margin_pct), min_margin_pct = coalesce($9, min_margin_pct),
             max_shipping = coalesce($10, max_shipping)`,
      [lat, lng, c.fuelPrice, Math.round(cons * 10) / 10, c.rounding, mode, absorb, pm, mm, maxShip]);
    if (bands) {
      await q(`delete from shipping_bands`);
      for (const b of bands) await q(`insert into shipping_bands (up_to_km, price) values ($1, $2)`, [b.upToKm, b.price]);
    }
    if (Number(old.origin_lat) !== lat || Number(old.origin_lng) !== lng) await q(`delete from geo_cache`); // otro origen: volver a medir
    return json({ ok: true });
  }

  // ── Prueba del aviso de WhatsApp ──
  if (path === 'notify-test' && method === 'POST') {
    const r = await sendWhatsapp('Ricordo: prueba de aviso. Así te van a llegar los pedidos nuevos.', env, { query: q, fetch: deps.fetch ?? fetch });
    return r.ok ? json(r) : bad(r.message, 400);
  }

  // ── Notificaciones push al celular ──
  if (path === 'push' && method === 'GET') {
    const { publicKey } = await vapidKeys(q);
    const [c] = await q<{ n: number }>(`select count(*)::int as n from push_subscriptions`);
    return json({ publicKey, devices: c.n });
  }
  if (path === 'push/subscribe' && method === 'POST') {
    const b = await body();
    const sub = validSubscription(b.subscription);
    if (!sub) return bad('Suscripción inválida');
    const label = typeof b.label === 'string' ? b.label.slice(0, 80) : '';
    await q(`insert into push_subscriptions (endpoint, p256dh, auth, label) values ($1, $2, $3, $4)
             on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label`,
      [sub.endpoint, sub.keys.p256dh, sub.keys.auth, label]);
    return json({ ok: true });
  }
  if (path === 'push/unsubscribe' && method === 'POST') {
    const b = await body();
    if (typeof b.endpoint !== 'string') return bad('Falta el endpoint');
    await q(`delete from push_subscriptions where endpoint = $1`, [b.endpoint]);
    return json({ ok: true });
  }
  if (path === 'push/test' && method === 'POST') {
    const r = await sendPush(
      { title: '🔔 Ricordo: prueba de aviso', body: 'Así te van a llegar los pedidos nuevos, aunque el panel esté cerrado.', url: '/admin/pedidos', tag: 'prueba' },
      { query: q, fetch: deps.fetch ?? fetch, siteUrl: env.SITE_URL },
    );
    if (r.sent === 0 && r.failed === 0) return bad('Todavía no activaste los avisos en ningún celular.');
    return r.sent > 0 ? json(r) : bad('No se pudo mandar el aviso. Desactivá y volvé a activar los avisos en este celular.', 502);
  }

  // ── Ajustes ──
  // ── App de gestión: el pedido tal como se le manda (contrato crearPedidoDesdeWeb) ──
  if (seg[0] === 'orders' && UUID.test(seg[1] ?? '') && seg[2] === 'gestion' && method === 'GET') {
    const p = await loadPedidoDesdeWeb(q, seg[1]);
    return p ? json({ pedido: p }) : bad('Pedido inexistente', 404);
  }

  // ── Para recontactar ──
  if (path === 'recontact' && method === 'GET') {
    const u = new URL(req.url);
    const [cfg] = await q<Row>(`select recontact_days, recontact_coupon_pct, recontact_template from store_settings limit 1`);
    const days = int(Number(u.searchParams.get('days') ?? cfg.recontact_days), 1) ?? cfg.recontact_days;
    const minOrders = int(Number(u.searchParams.get('minOrders') ?? 1), 1) ?? 1;
    const zone = u.searchParams.get('zone') || null;
    const all = u.searchParams.get('all') === '1';
    const rows = await q<Row>(RECONTACT_SQL, [days, minOrders, zone, all]);
    const zones = (await q<{ z: string }>(`select distinct zone_name as z from orders where zone_name is not null order by 1`)).map((r) => r.z);
    return json({
      days, couponPct: cfg.recontact_coupon_pct, zones,
      customers: rows.map((r) => ({
        phone: r.phone, rawPhone: r.raw_phone, name: r.name, zone: r.zone, lastOrderAt: new Date(r.last_at).toISOString(), orders: r.orders,
        avgTotal: r.avg_total, topProducts: r.top_products ?? [], contactedAt: r.contacted_at ? new Date(r.contacted_at).toISOString() : null,
      })),
    });
  }
  if (path === 'recontact/contact' && method === 'POST') {
    const b = await body();
    const phone = String(b.phone ?? '').replace(/\D/g, '');
    const [c] = await q<Row>(`select (array_agg(customer_name order by created_at desc))[1] as name, (array_agg(customer_phone order by created_at desc))[1] as raw
                             from orders where normalize_ar_phone(customer_phone) = normalize_ar_phone($1)`, [phone]);
    if (!c?.name) return bad('Cliente inexistente', 404);
    const wa = arWhatsapp(c.raw);
    if (!wa) return bad('Ese celular no es un WhatsApp argentino válido.');
    const [cfg] = await q<Row>(`select recontact_coupon_pct, recontact_template from store_settings limit 1`);
    const coupon = b.coupon === true ? await createPersonalCoupon(q, c.raw, cfg.recontact_coupon_pct) : null;
    const message = recontactMessage(cfg.recontact_template, { name: c.name, pct: cfg.recontact_coupon_pct, code: coupon?.code, expiresOn: coupon?.expiresOn });
    await q(`insert into customer_contacts (phone, contacted_at, coupon_code) values (normalize_ar_phone($1), now(), $2)
             on conflict (phone) do update set contacted_at = now(), coupon_code = excluded.coupon_code`, [c.raw, coupon?.code ?? null]);
    return json({ message, url: `https://wa.me/${wa}?text=${encodeURIComponent(message)}`, couponCode: coupon?.code ?? null, expiresOn: coupon?.expiresOn ?? null });
  }

  // ── Cupones ──
  if (path === 'coupons' && method === 'GET') {
    return json({ coupons: (await q(`${COUPONS_SQL} order by c.activo desc, c.creado_el desc`)).map(mapCoupon) });
  }
  if (path === 'coupons' && method === 'POST') {
    const d = await body();
    const vals = parseCoupon(d);
    if (typeof vals === 'string') return bad(vals);
    try {
      if (d.id != null) {
        if (!Number.isInteger(d.id)) return bad('Cupón inválido');
        const r = await q(`update cupones set codigo=$2, tipo=$3, valor=$4, compra_minima=$5, vence_el=$6, usos_maximos=$7, un_uso_por_cliente=$8,
                             cliente_telefono=normalize_ar_phone($9), activo=$10 where id=$1 returning id`, [d.id, ...vals]);
        if (!r.length) return bad('Cupón inexistente', 404);
        return json({ id: d.id });
      }
      const [r] = await q<{ id: string }>(`insert into cupones (codigo, tipo, valor, compra_minima, vence_el, usos_maximos, un_uso_por_cliente, cliente_telefono, activo)
                                         values ($1,$2,$3,$4,$5,$6,$7,normalize_ar_phone($8),$9) returning id`, vals);
      return json({ id: Number(r.id) });
    } catch (e) {
      return bad(/unique|duplicate/i.test((e as Error).message) ? 'Ya hay un cupón con ese código.' : (e as Error).message, 409);
    }
  }
  if (seg[0] === 'coupons' && /^\d+$/.test(seg[1] ?? '') && seg[2] === 'uses' && method === 'GET') {
    const rows = await q<Row>(`select u.fecha, u.cliente_telefono, u.monto_descontado, o.number, o.customer_name, o.total
                          from cupones_usos u join orders o on o.id = u.pedido_id where u.cupon_id = $1 order by u.fecha desc limit 200`, [Number(seg[1])]);
    return json({ uses: rows.map((r) => ({ date: new Date(r.fecha).toISOString(), phone: r.cliente_telefono, discount: r.monto_descontado, orderNumber: Number(r.number), customerName: r.customer_name, total: r.total })) });
  }

  if (path === 'settings' && method === 'GET') {
    const [[s], [promo]] = await Promise.all([q(`select * from store_settings limit 1`), q(PROMO_SQL)]);
    return json({ settings: { ...mapSettings(s), notifyEmail: s.notify_email ?? '', promo: promo ? mapPromo(promo) : null,
      loyalty: { enabled: s.loyalty_enabled, every: s.loyalty_every, pct: s.loyalty_pct },
      recontact: { days: s.recontact_days, couponPct: s.recontact_coupon_pct, template: s.recontact_template, reminderEnabled: s.reminder_enabled } } });
  }
  if (path === 'settings' && method === 'POST') {
    const s = await body();
    const wd = int(s.cutoffWeekday);
    if (int(s.pickupMinBoxes) === null) return bad('Mínimo de retiro inválido');
    if (wd === null || wd > 6 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.cutoffTime))) return bad('Revisá el día y la hora de cierre.');
    await q(`update store_settings set pickup_enabled=$1, pickup_min_boxes=$2, pickup_address=$3, whatsapp_phone=$4, transfer_info=$5,
               notify_email=$6, cutoff_weekday=$7, cutoff_time=$8`,
      [!!s.pickupEnabled, s.pickupMinBoxes, String(s.pickupAddress ?? ''), String(s.whatsappPhone ?? '').replace(/\D/g, ''), String(s.transferInfo ?? ''),
       String(s.notifyEmail ?? '').trim() || null, wd, s.cutoffTime]);
    if (s.loyalty && typeof s.loyalty === 'object') {
      const l = s.loyalty as Record<string, unknown>;
      const every = int(l.every, 1), pct = int(l.pct, 1);
      if (every === null || every > 50 || pct === null || pct > 50) return bad('Revisá cliente frecuente: cada 1 a 50 pedidos, descuento de 1 a 50%.');
      await q(`update store_settings set loyalty_enabled=$1, loyalty_every=$2, loyalty_pct=$3`, [!!l.enabled, every, pct]);
    }
    if (s.recontact && typeof s.recontact === 'object') {
      const r = s.recontact as Record<string, unknown>;
      const days = int(r.days, 1), pct = int(r.couponPct, 1), tpl = String(r.template ?? '').trim();
      if (days === null || days > 365 || pct === null || pct > 50) return bad('Revisá recontacto: días de 1 a 365, cupón de 1 a 50%.');
      if (tpl.length < 5 || tpl.length > 600) return bad('Revisá la plantilla del mensaje de recontacto.');
      await q(`update store_settings set recontact_days=$1, recontact_coupon_pct=$2, recontact_template=$3, reminder_enabled=$4`, [days, pct, tpl, r.reminderEnabled !== false]);
    }
    if (s.promo && typeof s.promo === 'object') {
      const p = s.promo as Record<string, unknown>;
      const starts = new Date(String(p.startsAt)), ends = new Date(String(p.endsAt));
      if (isNaN(+starts) || isNaN(+ends) || ends <= starts) return bad('Revisá las fechas de la promo.');
      const tiers = Array.isArray(p.tiers) ? (p.tiers as Record<string, unknown>[]) : [];
      const clean = tiers.map((t) => ({ minBoxes: int(t.minBoxes, 1), pct: int(t.pct), gifts: int(t.gifts) }));
      if (clean.length === 0) return bad('La promo necesita al menos una opción.');
      if (new Set(clean.map((t) => t.minBoxes)).size < clean.length) return bad('Dos opciones de la promo no pueden empezar en la misma cantidad de cajas.');
      if (clean.length > 6 || clean.some((t) => t.minBoxes === null || t.pct === null || t.pct > 50 || t.gifts === null || t.gifts > 10)) {
        return bad('Revisá las opciones de la promo (cajas desde 1, descuento hasta 50%, hasta 10 regalos).');
      }
      await q(`update store_settings set promo_enabled=$1, promo_name=$2, promo_starts_at=$3, promo_ends_at=$4, promo_tiers=$5, promo_theme=$6, promo_message=$7`,
        [!!p.enabled, String(p.name ?? '').trim().slice(0, 60) || 'Promo', starts.toISOString(), ends.toISOString(),
         JSON.stringify(clean.sort((a, b) => a.minBoxes! - b.minBoxes!)), p.theme === 'general' ? 'general' : 'madre',
         String(p.message ?? '').trim().slice(0, 140)]);
    }
    return json({ ok: true });
  }

  return bad('No encontrado', 404);
}
