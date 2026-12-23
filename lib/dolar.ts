/** Costos fijos en dólares (suscripciones): se cargan en US$ y la app los pasa a pesos sola. */
import { configNegocio, conNegocio } from "./negocio";
import type { CotizacionDolar, RicordoDataV2, TipoDolar } from "./types-v2";

/** "tarjeta" = oficial + 30%, lo que se paga si el resumen se cancela en pesos. "oficial" = si se pagan
 * con dólares propios comprados al oficial, sin ese recargo. */
export const NOMBRE_DOLAR: Record<TipoDolar, string> = { tarjeta: "Dólar tarjeta", oficial: "Dólar oficial" };
const VENCE_MS = 12 * 60 * 60 * 1000;

export const hayCostosEnDolares = (data: RicordoDataV2) => configNegocio(data).costos_fijos.some((c) => c.monto_usd != null);

/** Hace falta buscarla si hay algo en dólares y no hay cotización, tiene más de 12 horas o es de otro tipo. */
export function cotizacionVencida(data: RicordoDataV2, ahora: number): boolean {
  if (!hayCostosEnDolares(data)) return false;
  const { dolar, tipo_dolar = "tarjeta" } = configNegocio(data);
  return !dolar || dolar.tipo !== tipo_dolar || ahora - Date.parse(dolar.consultado_el) > VENCE_MS;
}

/** Guarda la cotización y recalcula en pesos todo lo que está en dólares. */
export function aplicarCotizacion(data: RicordoDataV2, dolar: CotizacionDolar): RicordoDataV2 {
  return conNegocio(data, (n) => ({
    ...n,
    dolar,
    costos_fijos: n.costos_fijos.map((c) => (c.monto_usd == null ? c : { ...c, ...enPesos(c.monto_usd, dolar) })),
  }));
}

export function enPesos(usd: number, dolar: CotizacionDolar) {
  const pesos = Math.round(usd * dolar.valor);
  return { monto_casa: pesos, monto_local: pesos };
}

/** Lee la respuesta de dolarapi.com. null si no trae un valor razonable: nunca se pisa la última buena con basura. */
export function leerCotizacion(json: unknown, tipo: TipoDolar, ahora: Date): CotizacionDolar | null {
  const venta = Number((json as { venta?: unknown } | null)?.venta);
  return Number.isFinite(venta) && venta > 100 ? { tipo, valor: venta, consultado_el: ahora.toISOString() } : null;
}

export async function buscarCotizacion(tipo: TipoDolar): Promise<CotizacionDolar | null> {
  try {
    const res = await fetch(`https://dolarapi.com/v1/dolares/${tipo}`, { signal: AbortSignal.timeout(8000) });
    return res.ok ? leerCotizacion(await res.json(), tipo, new Date()) : null;
  } catch {
    return null;
  }
}
