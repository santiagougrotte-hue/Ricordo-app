// Efectivo o transferencia: con qué se cobró o pagó cada cosa, y cuánta plata hay en cada caja.
//   · Caja en efectivo = los billetes. Caja de transferencias = Mercado Pago.
//   · Cada caja arranca del último conteo (lo que Santi contó de verdad) y desde ahí suma y resta solo
//     los movimientos de su medio. Antes del primer conteo no se inventa un saldo por caja.
//   · Los gastos anotados y los costos fijos pagados viven en `configuracion.negocio`; acá se traducen
//     a movimientos de caja SOLO si tienen medio cargado (los de antes no lo tienen y no cambian nada).

import type { ConteoCaja, MedioPago, MovimientoFinanciero, RicordoDataV2 } from "./types-v2";

export const MEDIOS: MedioPago[] = ["Efectivo", "Transferencia"];
export const ORIGEN_GASTO_ANOTADO = "gasto_anotado";
export const ORIGEN_COSTO_FIJO = "costo_fijo_pago";

/** Reconoce cómo se venía escribiendo a mano ("Mercado pago", "merado pago", "efectivo"…). */
export function normalizarMedio(texto: string | undefined | null): MedioPago | null {
  const t = (texto ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/efect|cash|billete/.test(t)) return "Efectivo";
  if (/transf|pago|^mp$|merc|banc|qr|d[eé]bito|tarjeta|cr[eé]dito/.test(t)) return "Transferencia";
  return null;
}

/** Los pagos anotados en Costos fijos y gastos, vistos como movimientos de caja. */
export function movimientosDelNegocio(data: RicordoDataV2): MovimientoFinanciero[] {
  const n = data.configuracion.negocio;
  if (!n) return [];
  const out: MovimientoFinanciero[] = [];
  for (const g of n.gastos ?? []) {
    const deBolsillo = g.con === "bolsillo";
    // Lo que pagó de su bolsillo sale de la caja recién cuando el negocio se lo devuelve.
    const fecha = deBolsillo ? g.reintegrado_el : g.fecha;
    if (!g.medio || !fecha) continue;
    out.push({
      id: `GASTO:${g.id}`, fecha, tipo: "egreso", concepto: deBolsillo ? `Te devolviste: ${g.concepto}` : g.concepto, monto: g.monto,
      metodo_pago: g.medio, origen_tipo: ORIGEN_GASTO_ANOTADO, origen_id: g.id, estado: "confirmado",
    });
  }
  for (const [clave, p] of Object.entries(n.pagos_costos_fijos_detalle ?? {})) {
    const fecha = n.pagos_costos_fijos?.[clave];
    if (!fecha) continue;
    out.push({
      id: `FIJO:${clave}`, fecha, tipo: "egreso", concepto: p.nombre, monto: p.monto,
      metodo_pago: p.medio, origen_tipo: ORIGEN_COSTO_FIJO, origen_id: clave, estado: "confirmado",
    });
  }
  return out;
}

export const conteosOrdenados = (data: RicordoDataV2): ConteoCaja[] =>
  [...(data.configuracion.conteos_caja ?? [])].sort((a, b) => (a.hecho_el < b.hecho_el ? -1 : a.hecho_el > b.hecho_el ? 1 : 0));

/** El último conteo hecho hasta esa fecha (inclusive). */
export function conteoVigente(data: RicordoDataV2, hastaFecha?: string): ConteoCaja | null {
  return conteosOrdenados(data).filter((c) => !hastaFecha || c.fecha <= hastaFecha).at(-1) ?? null;
}

/** Un movimiento cuenta después de un conteo si es de un día posterior, o del mismo día pero cargado
 * después de contar. Uno que se carga tarde con fecha anterior no toca nada: esa plata ya no estaba. */
export const esPosteriorAlConteo = (m: Pick<MovimientoFinanciero, "id" | "fecha">, c: ConteoCaja): boolean =>
  m.fecha > c.fecha || (m.fecha === c.fecha && !c.ya_incluidos.includes(m.id));

export interface EstadoCajas {
  conteo: ConteoCaja | null;
  efectivo: number | null;
  transferencia: number | null;
  /** Entradas menos salidas posteriores al conteo que no dicen con qué se pagaron. */
  sin_identificar: number;
  cantidad_sin_identificar: number;
}

/** `movimientos` son los de caja real (ver `movimientosCaja` en calc-v2). */
export function estadoCajas(movimientos: MovimientoFinanciero[], conteo: ConteoCaja | null, hastaFecha?: string): EstadoCajas {
  const saldo: Record<MedioPago, number> = { Efectivo: conteo?.efectivo ?? 0, Transferencia: conteo?.transferencia ?? 0 };
  let sin_identificar = 0;
  let cantidad_sin_identificar = 0;
  for (const m of movimientos) {
    if (conteo ? !esPosteriorAlConteo(m, conteo) : true) continue;
    if (hastaFecha && m.fecha > hastaFecha) continue;
    if (m.tipo === "transferencia") {
      const de = normalizarMedio(m.cuenta_origen_id);
      const a = normalizarMedio(m.cuenta_destino_id);
      if (de && a) {
        saldo[de] -= m.monto;
        saldo[a] += m.monto;
      }
      continue;
    }
    const valor = m.tipo === "ingreso" ? m.monto : -m.monto;
    const medio = normalizarMedio(m.metodo_pago);
    if (medio) saldo[medio] += valor;
    else {
      sin_identificar += valor;
      cantidad_sin_identificar++;
    }
  }
  return {
    conteo,
    efectivo: conteo ? Math.round(saldo.Efectivo) : null,
    transferencia: conteo ? Math.round(saldo.Transferencia) : null,
    sin_identificar: Math.round(sin_identificar) || 0,
    cantidad_sin_identificar,
  };
}

/** Cambia el medio de un movimiento, y también el de la compra o el gasto del que sale. */
export function conMedio(data: RicordoDataV2, m: MovimientoFinanciero, medio: MedioPago): RicordoDataV2 {
  const n = data.configuracion.negocio;
  if (m.origen_tipo === ORIGEN_GASTO_ANOTADO && n)
    return { ...data, configuracion: { ...data.configuracion, negocio: { ...n, gastos: n.gastos.map((g) => (g.id === m.origen_id ? { ...g, medio } : g)) } } };
  if (m.origen_tipo === ORIGEN_COSTO_FIJO && n && m.origen_id) {
    const det = n.pagos_costos_fijos_detalle ?? {};
    if (!det[m.origen_id]) return data;
    return { ...data, configuracion: { ...data.configuracion, negocio: { ...n, pagos_costos_fijos_detalle: { ...det, [m.origen_id]: { ...det[m.origen_id], medio } } } } };
  }
  return {
    ...data,
    movimientos_financieros: data.movimientos_financieros.map((x) => (x.id === m.id ? { ...x, metodo_pago: medio } : x)),
    compras: m.origen_tipo === "compra_pago" ? data.compras.map((c) => (c.id === m.origen_id ? { ...c, metodo_pago: medio } : c)) : data.compras,
  };
}
