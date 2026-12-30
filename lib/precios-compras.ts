/** El costeo sigue a las compras: el precio de cada insumo es el de su última compra. Los cambios
 * grandes no se aplican solos — suelen ser una unidad distinta (huevos por unidad contra precio por kg)
 * o cantidad y precio cargados al revés — y quedan para revisar. */
import { quitarCompra, recetaEfectivaVariante } from "./calc-v2";
import { uid } from "./id";
import type { CompraItem, Insumo, RicordoDataV2 } from "./types-v2";

/** Hasta 60% más caro o 40% más barato se toma como una suba o baja normal. */
const SUBA_MAX = 1.6;
const BAJA_MAX = 0.6;
/** Diferencias de centavos por redondeo no son un cambio de precio. */
const IGUAL = 0.005;

interface UltimaCompra {
  item: CompraItem;
  fecha: string;
}

/** Última compra de cada insumo; si hay dos el mismo día, vale la cargada después. */
export function ultimasCompras(data: RicordoDataV2): Map<string, UltimaCompra> {
  const fechas = new Map(data.compras.map((c) => [c.id, c.fecha]));
  const out = new Map<string, UltimaCompra>();
  for (const item of data.compra_items) {
    const fecha = fechas.get(item.compra_id);
    if (!fecha || !(item.precio_unitario > 0)) continue;
    const previa = out.get(item.insumo_id);
    if (!previa || fecha >= previa.fecha) out.set(item.insumo_id, { item, fecha });
  }
  return out;
}

const cambioNormal = (actual: number, pagado: number) => actual > 0 && pagado / actual <= SUBA_MAX && pagado / actual >= BAJA_MAX;
const mismoPrecio = (actual: number, pagado: number) => actual > 0 && Math.abs(pagado / actual - 1) <= IGUAL;

export interface PrecioPorRevisar {
  insumo: Insumo;
  item_id: string;
  compra_id: string;
  fecha: string;
  pagado: number;
  /** Cambio fuera de lo normal: puede ser otra unidad o una compra mal cargada. */
  dudoso: boolean;
  productos: string[];
}

/** Insumos cuyo precio de costeo no coincide con lo último que se pagó y todavía no se revisó. */
export function preciosPorRevisar(data: RicordoDataV2): PrecioPorRevisar[] {
  const usos = new Map<string, Set<string>>();
  for (const v of data.producto_variantes) {
    const producto = data.productos.find((p) => p.id === v.producto_id);
    if (!v.activo || !producto?.activo) continue;
    for (const r of recetaEfectivaVariante(data, v)) usos.set(r.insumo_id, (usos.get(r.insumo_id) ?? new Set()).add(producto.nombre.trim()));
  }
  const out: PrecioPorRevisar[] = [];
  for (const [insumoId, { item, fecha }] of ultimasCompras(data)) {
    const insumo = data.insumos.find((i) => i.id === insumoId);
    if (!insumo?.activo || insumo.precio_revisado === item.id || mismoPrecio(insumo.precio_actual, item.precio_unitario)) continue;
    out.push({
      insumo,
      item_id: item.id,
      compra_id: item.compra_id,
      fecha,
      pagado: item.precio_unitario,
      dudoso: !cambioNormal(insumo.precio_actual, item.precio_unitario),
      productos: [...(usos.get(insumoId) ?? [])],
    });
  }
  // Primero lo que mueve el costo de algo que se vende.
  return out.sort((a, b) => Number(b.productos.length > 0) - Number(a.productos.length > 0) || b.fecha.localeCompare(a.fecha));
}

/** Cambia el precio con el que se costea un insumo y lo anota en el historial. */
export function usarPrecio(data: RicordoDataV2, p: Pick<PrecioPorRevisar, "item_id" | "compra_id" | "fecha"> & { insumo_id: string }, precio: number): RicordoDataV2 {
  const insumo = data.insumos.find((i) => i.id === p.insumo_id);
  if (!insumo || !(precio > 0)) return data;
  return {
    ...data,
    insumos: data.insumos.map((i) => (i.id === insumo.id ? { ...i, precio_actual: precio, precio_revisado: p.item_id } : i)),
    historial_precios: [
      ...data.historial_precios,
      { id: uid("HIST"), insumo_id: insumo.id, fecha: p.fecha, precio, unidad: insumo.unidad, origen_tipo: "compra", origen_id: p.compra_id },
    ],
  };
}

export function dejarPrecioActual(data: RicordoDataV2, insumoId: string, itemId: string): RicordoDataV2 {
  return { ...data, insumos: data.insumos.map((i) => (i.id === insumoId ? { ...i, precio_revisado: itemId } : i)) };
}

/** Qué tiene de raro lo que se está cargando, comparado con el precio del costeo. */
export function alertaDeCarga(insumo: Pick<Insumo, "precio_actual">, cantidad: number, precio: number): "al_reves" | "cambio_grande" | null {
  if (!(insumo.precio_actual > 0) || !(precio > 0) || !(cantidad > 0) || cambioNormal(insumo.precio_actual, precio)) return null;
  return cambioNormal(insumo.precio_actual, cantidad) ? "al_reves" : "cambio_grande";
}

/** Lo que se compra por unidad pero se costea por kilo (huevos): 180 huevos de 55 g a $183 son 9,9 kg a $3.333. */
export function unidadesAKilos(unidades: number, precioPorUnidad: number, pesoG: number): { cantidad: number; precio_unitario: number } {
  return { cantidad: (unidades * pesoG) / 1000, precio_unitario: (precioPorUnidad * 1000) / pesoG };
}

/** Borra una compra y devuelve el costeo de sus insumos al precio de la compra anterior. Si esa anterior
 * también es rara, el precio no se toca y queda para revisar. */
export function quitarCompraYPrecios(data: RicordoDataV2, compraId: string): RicordoDataV2 {
  const items = new Set(data.compra_items.filter((i) => i.compra_id === compraId).map((i) => i.id));
  const afectados = new Set(data.insumos.filter((i) => i.precio_revisado && items.has(i.precio_revisado)).map((i) => i.id));
  const base = quitarCompra(data, compraId);
  const sinRevisar: RicordoDataV2 = { ...base, insumos: base.insumos.map((i) => (afectados.has(i.id) ? { ...i, precio_revisado: undefined } : i)) };
  return preciosPorRevisar(sinRevisar)
    .filter((p) => afectados.has(p.insumo.id) && !p.dudoso)
    .reduce((d, p) => usarPrecio(d, { ...p, insumo_id: p.insumo.id }, p.pagado), sinRevisar);
}

/** Aplica los cambios normales (los dudosos quedan para revisar). Con `compraId`, solo los de esa compra. */
export function aplicarPreciosNormales(data: RicordoDataV2, compraId?: string): { data: RicordoDataV2; aplicados: PrecioPorRevisar[]; dudosos: PrecioPorRevisar[] } {
  const lista = preciosPorRevisar(data).filter((p) => !compraId || p.compra_id === compraId);
  const aplicados = lista.filter((p) => !p.dudoso);
  return {
    data: aplicados.reduce((d, p) => usarPrecio(d, { ...p, insumo_id: p.insumo.id }, p.pagado), data),
    aplicados,
    dudosos: lista.filter((p) => p.dudoso),
  };
}
