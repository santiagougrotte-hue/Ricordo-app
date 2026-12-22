/** QR de sellos: la app de gestión le pasa los pedidos al panel del cartoncito (ricordopasta.netlify.app),
 * que crea un QR único por pedido. Van en el `#` de la dirección: el navegador no lo manda al servidor. */
import { sumarDias } from "./calc-v2";
import type { Pedido, RicordoDataV2 } from "./types-v2";

export const URL_QR_SELLOS = "https://ricordopasta.netlify.app/admin/sellos/qr";

export function linkQrSellos(data: RicordoDataV2, pedidos: Pedido[]): string {
  const datos = pedidos.map((p) => ({
    ref: p.id,
    name: (data.clientes.find((c) => c.id === p.cliente_id)?.nombre ?? "").trim(),
    date: p.fecha,
    total: Math.round(p.total),
  }));
  const bytes = new TextEncoder().encode(JSON.stringify(datos));
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return `${URL_QR_SELLOS}#${btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Los sellos son para minoristas. */
export const llevaSello = (p: Pedido) => p.canal === "Minorista" && p.estado !== "Cancelado";

/** Pedidos de esta semana (los últimos 7 días y los próximos 7) para imprimir los QR juntos. */
export function pedidosParaQr(data: RicordoDataV2, hoy: string): Pedido[] {
  return data.pedidos.filter((p) => llevaSello(p) && p.fecha >= sumarDias(hoy, -7) && p.fecha <= sumarDias(hoy, 7));
}
