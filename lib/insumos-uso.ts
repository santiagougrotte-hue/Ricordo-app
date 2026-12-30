/** Qué insumos se usan de verdad. Los que no, se dejan de usar (`activo: false`): salen de las listas y
 * de los avisos, pero las compras y recetas viejas que los nombran siguen completas. */
import { recetaEfectivaVariante } from "./calc-v2";
import type { Insumo, RicordoDataV2 } from "./types-v2";

/** Insumo → productos activos que lo llevan en su receta o en su packaging. */
export function usosEnProductosActivos(data: RicordoDataV2): Map<string, string[]> {
  const usos = new Map<string, Set<string>>();
  for (const v of data.producto_variantes) {
    const producto = data.productos.find((p) => p.id === v.producto_id);
    if (!v.activo || !producto?.activo) continue;
    for (const r of recetaEfectivaVariante(data, v)) {
      if (r.cantidad > 0) usos.set(r.insumo_id, (usos.get(r.insumo_id) ?? new Set()).add(producto.nombre.trim()));
    }
  }
  return new Map([...usos].map(([id, nombres]) => [id, [...nombres]]));
}

export function insumosSinUso(data: RicordoDataV2): Insumo[] {
  const usos = usosEnProductosActivos(data);
  return data.insumos.filter((i) => i.activo && !usos.has(i.id)).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** No deja sacar uno que está en la receta de algo que se vende: el costo quedaría corto. */
export function dejarDeUsar(data: RicordoDataV2, ids: string[]): RicordoDataV2 {
  const usos = usosEnProductosActivos(data);
  const sacar = new Set(ids.filter((id) => !usos.has(id)));
  return { ...data, insumos: data.insumos.map((i) => (sacar.has(i.id) ? { ...i, activo: false } : i)) };
}

export function volverAUsar(data: RicordoDataV2, id: string): RicordoDataV2 {
  return { ...data, insumos: data.insumos.map((i) => (i.id === id ? { ...i, activo: true } : i)) };
}

/** Para los desplegables: los que se usan, más el que ya estaba elegido aunque se haya dejado de usar. */
export const insumosElegibles = (data: RicordoDataV2, elegido?: string) => data.insumos.filter((i) => i.activo || i.id === elegido);
