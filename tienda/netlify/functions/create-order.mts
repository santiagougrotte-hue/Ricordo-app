import type { Config } from '@netlify/functions';

// La web dejó de ser tienda (diciembre 2026): los pedidos se hacen por WhatsApp. La lógica anterior
// sigue en server/createOrder.ts por si se vuelve a abrir.
export default async () =>
  Response.json({ error: 'Los pedidos ahora se hacen por WhatsApp.' }, { status: 410, headers: { 'Cache-Control': 'no-store' } });

export const config: Config = { path: '/api/create-order', method: 'POST' };
