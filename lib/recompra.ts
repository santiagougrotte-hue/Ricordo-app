/** Aviso de recompra: qué clientes hace rato que no compran y cómo escribirles por WhatsApp. La app
 * nunca manda nada sola — arma el mensaje y el dueño lo revisa y lo envía desde su teléfono. */
import type { RicordoDataV2 } from "./types-v2";
import type { Cliente } from "./types";

/** Tres semanas, el plazo elegido para minoristas. Mayoristas usan `umbral_dias_mayorista_riesgo`. */
export const DIAS_AVISO_MINORISTA = 21;
/** Pasado este plazo ya no es un recordatorio: es un cliente a recuperar, se lista aparte. */
export const DIAS_CLIENTE_DORMIDO = 60;

/** Los primeros clientes se cargaron con teléfonos de relleno correlativos (11-1234-5678 al 5691):
 * no son de nadie conocido, así que se tratan como "sin teléfono". */
function esTelefonoDeRelleno(nacional: string): boolean {
  const n = Number(nacional);
  return n >= 1112345678 && n <= 1112345699;
}

/** Número en el formato que pide wa.me (549 + área + número) o null si no se puede armar uno
 * válido. Acepta las formas habituales: con 0, con 15, con +54, con guiones o sin código de área
 * (8 dígitos o 15 + 8 dígitos se toman como 11). */
export function telefonoWhatsapp(telefono?: string): string | null {
  let n = (telefono ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (n.startsWith("54") && n.length >= 12) n = n.slice(2).replace(/^9/, "");
  n = n.replace(/^0/, "");
  if (n.length === 8) n = `11${n}`;
  else if (n.length === 10 && n.startsWith("15")) n = `11${n.slice(2)}`;
  else if (n.length === 12) {
    const largoArea = [2, 3, 4].find((l) => n.slice(l, l + 2) === "15");
    if (largoArea) n = n.slice(0, largoArea) + n.slice(largoArea + 2);
  }
  if (!/^[1-3]\d{9}$/.test(n) || esTelefonoDeRelleno(n)) return null;
  return `549${n}`;
}

export function diasEntreFechas(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000);
}

export type ProductoRecordable = "osobuco" | "calabaza" | "jamón y queso" | "lasaña";

/** Solo los productos que siguen en el catálogo: nunca se le ofrece a alguien un gusto discontinuado. */
const PRODUCTOS_RECORDABLES: [RegExp, ProductoRecordable][] = [
  [/osobuco/, "osobuco"],
  [/calabaza/, "calabaza"],
  [/jam[oó]n/, "jamón y queso"],
  [/lasa[nñ]a/, "lasaña"],
];

/** Lo que más llevó el cliente en su última compra, entre los productos que se siguen vendiendo. */
function productoDeLaUltimaCompra(data: RicordoDataV2, clienteId: string, fecha: string): ProductoRecordable | null {
  const pedidos = new Set(
    data.pedidos.filter((p) => p.cliente_id === clienteId && p.fecha === fecha && p.estado !== "Cancelado").map((p) => p.id)
  );
  const items = data.pedido_items.filter((i) => pedidos.has(i.pedido_id)).sort((a, b) => b.cantidad - a.cantidad);
  for (const i of items) {
    const nombre = (i.nombre_historico ?? "").toLowerCase();
    if (nombre.includes("salsa")) continue;
    const encontrado = PRODUCTOS_RECORDABLES.find(([patron]) => patron.test(nombre));
    if (encontrado) return encontrado[1];
  }
  return null;
}

export interface AvisoRecompra {
  ultimo_producto: ProductoRecordable | null;
  cliente: Cliente;
  ultima_compra: string;
  dias: number;
  whatsapp: string | null;
  dormido: boolean;
}

/** Clientes que pasaron su plazo sin comprar, del más reciente al más viejo. Quedan afuera los que
 * nunca compraron, los que tienen un pedido en curso, los marcados "no avisar" y aquellos a los que
 * ya se les escribió hace menos de un plazo. */
export function avisosRecompra(data: RicordoDataV2, hoy: string): AvisoRecompra[] {
  const ultima = new Map<string, string>();
  const enCurso = new Set<string>();
  for (const p of data.pedidos) {
    if (p.estado === "Cancelado" || p.delivery) continue;
    if (p.estado !== "Entregado") enCurso.add(p.cliente_id);
    if (p.fecha > (ultima.get(p.cliente_id) ?? "")) ultima.set(p.cliente_id, p.fecha);
  }
  const avisos: AvisoRecompra[] = [];
  for (const cliente of data.clientes) {
    const ultimaCompra = ultima.get(cliente.id);
    if (!ultimaCompra || enCurso.has(cliente.id) || cliente.no_avisar) continue;
    const plazo = cliente.canal === "Mayorista" ? data.configuracion.umbral_dias_mayorista_riesgo : DIAS_AVISO_MINORISTA;
    const dias = diasEntreFechas(ultimaCompra, hoy);
    if (dias < plazo) continue;
    if (cliente.ultimo_aviso && diasEntreFechas(cliente.ultimo_aviso, hoy) < plazo) continue;
    avisos.push({
      cliente,
      ultima_compra: ultimaCompra,
      ultimo_producto: productoDeLaUltimaCompra(data, cliente.id, ultimaCompra),
      dias,
      whatsapp: telefonoWhatsapp(cliente.telefono),
      dormido: dias > DIAS_CLIENTE_DORMIDO,
    });
  }
  return avisos.sort((a, b) => a.dias - b.dias);
}

/** Mensaje sugerido. Al minorista se le nombra lo que llevó la última vez y se le ofrece la lasaña,
 * con una pregunta fácil de contestar. Sin descuentos ni promesas: eso lo agrega el dueño. */
export function mensajeRecompra(cliente: Cliente, dormido = false, ultimoProducto: ProductoRecordable | null = null): string {
  if (cliente.canal === "Mayorista")
    return dormido
      ? "¡Hola! Soy Santi, de Ricordo. ¿Cómo están? Hace un tiempo que no les llevo pastas y quería saber si les interesa volver a pedir. ¿Les paso la lista de precios actualizada?"
      : "¡Hola! Soy Santi, de Ricordo. ¿Cómo están? Estoy organizando la producción de esta semana, ¿quieren que les reserve cajas?";
  const pila = cliente.nombre.trim().split(/\s+/)[0];
  const saludo = `¡Hola ${pila.charAt(0).toUpperCase() + pila.slice(1)}! Soy Santi, de Ricordo 👋`;
  const pasta = ultimoProducto && ultimoProducto !== "lasaña" ? ultimoProducto : null;
  if (dormido) {
    const recuerdo = pasta ? `Hace rato que no te llevo las pastas de ${pasta} y me acordé de vos.` : "Hace rato que no te llevo nada y me acordé de vos.";
    const oferta =
      ultimoProducto === "lasaña"
        ? "Esta semana hago lasaña con ragú, como la que llevaste."
        : "Esta semana también hago lasaña con ragú, la que más me elogian: va directo al horno y resolvés la comida.";
    return `${saludo}\n${recuerdo} ${oferta}\n¿Te guardo una para el finde? 🍝`;
  }
  if (pasta)
    return `${saludo}\nEstoy armando las entregas de esta semana. ¿Te guardo las de ${pasta} que llevaste la última vez, o esta vez te tentás con la lasaña con ragú? Va directo al horno y resolvés la comida del finde 🍝\nDecime cuál y te la reservo.`;
  if (ultimoProducto === "lasaña")
    return `${saludo}\nEstoy armando las entregas de esta semana. ¿Te guardo otra lasaña con ragú para el finde, o esta vez probás las pastas rellenas de osobuco? 🍝\nDecime cuál y te la reservo.`;
  return `${saludo}\nEstoy armando las entregas de esta semana y hay lasaña con ragú, la que más me elogian: va directo al horno y resolvés la comida del finde 🍝\n¿Te guardo una?`;
}

export function linkWhatsapp(numero: string, mensaje: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}
