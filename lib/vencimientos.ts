/** Control de vencimientos: qué hay guardado, dónde y hasta cuándo sirve.
 *
 * Cada lote guarda una fecha, que sale del envase o es teórica (días desde que se abrió, se embolsó
 * o se congeló). Lo que queda de cada lote no se carga a mano: se reparte el stock real suponiendo que
 * se usa primero lo que vence antes. */
import { calcularStock, sumarDias } from "./calc-v2";
import { kgRellenoDisponible, unidadesPorCajaStock, usaRellenoPorUnidad } from "./rellenos";
import type { Guardado, LoteVencimiento, RicordoDataV2, TipoLote, VidaUtil } from "./types-v2";

export const GUARDADOS: { value: Guardado; label: string }[] = [
  { value: "heladera", label: "Heladera" },
  { value: "freezer", label: "Freezer" },
  { value: "alacena", label: "Alacena" },
];

/** Días teóricos una vez abierto y en bolsa con cierre, heladera a 4 °C y freezer a -18 °C. Son la
 * parte prudente de los rangos de foodsafety.gov, FDA y USDA. En el freezer es por calidad. */
const VIDA_INSUMOS: [RegExp, VidaUtil][] = [
  [/jam[oó]n/i, { heladera: 4, freezer: 60 }],
  [/pepperoni/i, { heladera: 14, freezer: 30 }],
  [/mu?[oz]+z?arella/i, { heladera: 7, freezer: 60 }],
  [/sardo|reggianito|parmesano|provolone|provoleta/i, { heladera: 14, freezer: 60 }],
  [/ricotta/i, { heladera: 7 }],
  [/huevo/i, { heladera: 21 }],
];
const VIDA_RELLENO: VidaUtil = { heladera: 3, freezer: 60 };
const VIDA_TERMINADO: VidaUtil = { heladera: 3, freezer: 60 };
const VIDA_PIZZA: VidaUtil = { heladera: 3, freezer: 45 };

export const claveVida = (tipo: TipoLote, id: string) => `${tipo}:${id}`;

/** Cuántos días aguanta algo: lo que haya cargado la persona, o el valor de fábrica. */
export function vidaUtil(data: RicordoDataV2, tipo: TipoLote, id: string): VidaUtil {
  const propia = data.configuracion.vida_util?.[claveVida(tipo, id)];
  if (propia) return propia;
  if (tipo === "relleno") return VIDA_RELLENO;
  if (tipo === "producto") return data.productos.find((p) => p.id === id)?.linea === "Pizza" ? VIDA_PIZZA : VIDA_TERMINADO;
  const nombre = data.insumos.find((i) => i.id === id)?.nombre ?? "";
  return VIDA_INSUMOS.find(([re]) => re.test(nombre))?.[1] ?? {};
}

export interface DatosVencimiento {
  guardado: Guardado;
  /** Día en que se abrió, se embolsó, se cocinó o se congeló. */
  desde: string;
  /** Fecha impresa en el envase. */
  vence_envase?: string;
  /** Cerrado de fábrica: solo vale la fecha del envase. */
  cerrado?: boolean;
}

/** En la heladera vale lo que llegue primero, el envase o los días teóricos. En el freezer la fecha del
 * envase deja de correr si se congeló antes de que venciera. Sin ningún dato, no hay fecha. */
export function calcularVencimiento(vida: VidaUtil, d: DatosVencimiento): { vence?: string; origen?: "envase" | "teorico" } {
  const envase = d.vence_envase || undefined;
  if (d.cerrado && d.guardado !== "freezer") return envase ? { vence: envase, origen: "envase" } : {};
  const dias = d.guardado === "alacena" ? undefined : vida[d.guardado];
  const teorico = dias ? sumarDias(d.desde, dias) : undefined;
  if (d.guardado === "freezer" && teorico && !(envase && envase < d.desde)) return { vence: teorico, origen: "teorico" };
  if (envase && (!teorico || envase <= teorico)) return { vence: envase, origen: "envase" };
  return teorico ? { vence: teorico, origen: "teorico" } : {};
}

export function nombreLote(data: RicordoDataV2, tipo: TipoLote, id: string): string {
  if (tipo === "insumo") return (data.insumos.find((i) => i.id === id)?.nombre ?? id).trim();
  const p = (data.productos.find((x) => x.id === id)?.nombre ?? id).trim();
  return tipo === "relleno" ? `Relleno de ${p}` : p;
}

export function unidadLote(data: RicordoDataV2, tipo: TipoLote, id: string): string {
  if (tipo === "relleno") return "kg";
  if (tipo === "producto") return usaRellenoPorUnidad(data, id) ? "cajas" : "u.";
  return (data.insumos.find((i) => i.id === id)?.unidad ?? "").trim().toLowerCase();
}

/** Lo que hay hoy de ese ítem, en la unidad del lote. null = no se le lleva stock. */
function stockDe(data: RicordoDataV2, tipo: TipoLote, id: string): number | null {
  if (tipo === "relleno") return kgRellenoDisponible(data, id);
  if (tipo === "producto") return calcularStock(data, "producto", id) / unidadesPorCajaStock(data, id);
  return data.insumos.find((i) => i.id === id)?.controla_stock ? calcularStock(data, "insumo", id) : null;
}

export type EstadoVencimiento = "vencido" | "pronto" | "bien" | "sin_fecha";
/** Con cuánta anticipación avisar: en la heladera todo pasa rápido, en el freezer hay más margen. */
const AVISO_DIAS: Record<Guardado, number> = { heladera: 2, freezer: 10, alacena: 15 };

export interface LoteVigente extends LoteVencimiento {
  nombre: string;
  unidad: string;
  /** Lo que queda de este lote. */
  queda: number;
  dias?: number;
  estado: EstadoVencimiento;
}

const redondear = (n: number) => Math.round(n * 1000) / 1000;
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Un lote que nació de una compra, tanda o producción borrada deja de contar solo. */
function origenExiste(data: RicordoDataV2, l: LoteVencimiento): boolean {
  if (!l.origen_id) return true;
  return (
    (data.rellenos_cocidos ?? []).some((r) => r.id === l.origen_id) ||
    data.produccion.some((p) => p.id === l.origen_id) ||
    data.compras.some((c) => c.id === l.origen_id)
  );
}

/** Lo que queda guardado, primero lo que vence antes. */
export function lotesVigentes(data: RicordoDataV2, hoy: string): LoteVigente[] {
  const grupos = new Map<string, LoteVencimiento[]>();
  for (const l of data.lotes_vencimiento ?? []) {
    if (l.baja || !origenExiste(data, l)) continue;
    const k = claveVida(l.item_tipo, l.item_id);
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  const salida: LoteVigente[] = [];
  for (const lotes of grupos.values()) {
    const { item_tipo, item_id } = lotes[0];
    const stock = stockDe(data, item_tipo, item_id);
    let resto = stock ?? Infinity;
    // De lo que vence más tarde a lo que vence antes: si falta stock, lo que se usó es lo más viejo.
    for (const l of [...lotes].sort((a, b) => (b.vence ?? "9999").localeCompare(a.vence ?? "9999"))) {
      const queda = redondear(Math.min(l.cantidad, Math.max(0, resto)));
      resto -= l.cantidad;
      if (queda <= 0) continue;
      const dias = l.vence ? diasEntre(hoy, l.vence) : undefined;
      const estado: EstadoVencimiento = dias == null ? "sin_fecha" : dias < 0 ? "vencido" : dias <= AVISO_DIAS[l.guardado] ? "pronto" : "bien";
      salida.push({ ...l, nombre: nombreLote(data, item_tipo, item_id), unidad: unidadLote(data, item_tipo, item_id), queda, dias, estado });
    }
  }
  return salida.sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999") || a.nombre.localeCompare(b.nombre));
}

export const lotesParaMirar = (data: RicordoDataV2, hoy: string) => lotesVigentes(data, hoy).filter((l) => l.estado === "vencido" || l.estado === "pronto");

export const agregarLotes = (data: RicordoDataV2, nuevos: LoteVencimiento[]): RicordoDataV2 =>
  nuevos.length === 0 ? data : { ...data, lotes_vencimiento: [...(data.lotes_vencimiento ?? []), ...nuevos] };

/** Al contar, lo contado reemplaza a todo lo que había anotado de ese ítem. */
export function reemplazarLotes(data: RicordoDataV2, tipo: TipoLote, id: string, nuevos: LoteVencimiento[]): RicordoDataV2 {
  const otros = (data.lotes_vencimiento ?? []).filter((l) => l.baja || l.item_tipo !== tipo || l.item_id !== id);
  return { ...data, lotes_vencimiento: [...otros, ...nuevos] };
}

/** Saca lo que queda de un lote, y con eso también baja el stock. */
export function darDeBajaLote(data: RicordoDataV2, loteId: string, motivo: "usado" | "tirado", hoy: string, movId: string): RicordoDataV2 {
  const lote = lotesVigentes(data, hoy).find((l) => l.id === loteId);
  if (!lote) return data;
  const { item_tipo, item_id, queda } = lote;
  const base: RicordoDataV2 = {
    ...data,
    lotes_vencimiento: (data.lotes_vencimiento ?? []).map((l) => (l.id === loteId ? { ...l, baja: { fecha: hoy, motivo, cantidad: queda } } : l)),
  };
  // El relleno no tiene movimientos propios: `resumenRellenos` descuenta las bajas.
  if (item_tipo === "relleno" || stockDe(data, item_tipo, item_id) == null) return base;
  const cantidad = item_tipo === "producto" ? Math.round(queda * unidadesPorCajaStock(data, item_id)) : queda;
  return {
    ...base,
    inventario_movimientos: [
      ...base.inventario_movimientos,
      { id: movId, fecha: hoy, tipo: motivo === "tirado" ? "merma" : "ajuste", origen_tipo: "vencimiento", origen_id: loteId, item_tipo, item_id, cantidad: -cantidad, notas: motivo === "tirado" ? "Se tiró" : "Se usó" },
    ],
  };
}
