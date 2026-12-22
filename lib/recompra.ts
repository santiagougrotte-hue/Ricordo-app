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

export interface AvisoRecompra {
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
    if (p.estado === "Cancelado") continue;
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
      dias,
      whatsapp: telefonoWhatsapp(cliente.telefono),
      dormido: dias > DIAS_CLIENTE_DORMIDO,
    });
  }
  return avisos.sort((a, b) => a.dias - b.dias);
}

/** Mensaje sugerido: recordatorio corto para quien recién cumplió el plazo, y uno de reencuentro
 * para los dormidos. Sin promesas ni descuentos: eso lo agrega el dueño si quiere. */
export function mensajeRecompra(cliente: Cliente, dormido = false): string {
  if (cliente.canal === "Mayorista")
    return dormido
      ? "¡Hola! Soy Santi, de Ricordo. ¿Cómo están? Hace un tiempo que no les llevo pastas y quería saber si les interesa volver a pedir. ¿Les paso la lista de precios actualizada?"
      : "¡Hola! Soy Santi, de Ricordo. ¿Cómo están? Estoy organizando la producción de esta semana, ¿quieren que les reserve cajas?";
  const pila = cliente.nombre.trim().split(/\s+/)[0];
  const nombre = pila.charAt(0).toUpperCase() + pila.slice(1);
  if (dormido)
    return `¡Hola ${nombre}! Soy Santi, de Ricordo. ¿Cómo estás? Hace un tiempo que no te llevo pastas y me acordé de vos. ¿Querés que te pase lo que tengo esta semana?`;
  return `¡Hola ${nombre}! Soy Santi, de Ricordo. ¿Cómo estás? Estoy organizando los pedidos de esta semana, ¿querés que te reserve algo?`;
}

export function linkWhatsapp(numero: string, mensaje: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}
