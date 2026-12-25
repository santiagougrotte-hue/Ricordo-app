/** Sellos: la app de gestión le pasa los pedidos de la semana al panel del cartoncito (ricordopasta.netlify.app),
 * para confirmar los escaneos y ver quién no escaneó. Van en el `#`: el navegador no lo manda al servidor. */
import { sumarDias } from "./calc-v2";
import type { Pedido, RicordoDataV2 } from "./types-v2";

export const URL_PEDIDOS_SELLOS = "https://ricordopasta.netlify.app/admin/sellos/pedidos";

export function linkPedidosSellos(data: RicordoDataV2, pedidos: Pedido[]): string {
  const datos = pedidos.map((p) => ({
    ref: p.id,
    name: (data.clientes.find((c) => c.id === p.cliente_id)?.nombre ?? "").trim(),
    date: p.fecha,
    total: Math.round(p.total),
  }));
  const bytes = new TextEncoder().encode(JSON.stringify(datos));
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return `${URL_PEDIDOS_SELLOS}#${btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Los sellos son para minoristas: pedidos de los últimos 14 días. El panel ignora los que ya tiene. */
export function pedidosParaSellos(data: RicordoDataV2, hoy: string): Pedido[] {
  return data.pedidos.filter((p) => !p.delivery && p.canal === "Minorista" && p.estado === "Entregado" && p.fecha >= sumarDias(hoy, -14) && p.fecha <= hoy);
}
