import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { Insumo, RicordoDataV2 } from "./types-v2";
import { aplicarPreciosNormales, dejarPrecioActual, preciosPorRevisar, usarPrecio } from "./precios-compras";

const ins = (id: string, precio_actual: number, extra: Partial<Insumo> = {}): Insumo => ({ id, nombre: id, tipo: "ingrediente", unidad: "kg", precio_actual, controla_stock: false, activo: true, ...extra });
function con(insumos: Insumo[], compras: [string, string, string, number][]): RicordoDataV2 {
  const d = emptyDataV2();
  return {
    ...d,
    insumos,
    compras: compras.map(([id, fecha]) => ({ id, fecha, proveedor_id: "P", estado_pago: "pagado" as const, total: 1 })),
    compra_items: compras.map(([id, , insumo_id, precio], n) => ({ id: `CI${n}`, compra_id: id, insumo_id, cantidad: 1, precio_unitario: precio, subtotal: precio })),
  };
}
const precio = (d: RicordoDataV2, id: string) => d.insumos.find((i) => i.id === id)!.precio_actual;

test("al cargar una compra, la suba normal pasa al costeo y queda en el historial", () => {
  const r = aplicarPreciosNormales(con([ins("Sardo", 15800)], [["C1", "2026-11-25", "Sardo", 16800]]), "C1");
  assert.equal(precio(r.data, "Sardo"), 16800);
  assert.equal(r.aplicados.length, 1);
  assert.deepEqual(r.data.historial_precios.map((h) => [h.insumo_id, h.precio, h.fecha, h.origen_tipo, h.origen_id]), [["Sardo", 16800, "2026-11-25", "compra", "C1"]]);
  assert.equal(preciosPorRevisar(r.data).length, 0);
});

test("unidad distinta, cantidad y precio al revés o insumo sin precio: no se aplican, quedan para revisar", () => {
  const d = con([ins("Huevos", 2600), ins("Bondiola", 12000), ins("Laurel", 0)], [["C1", "2026-10-26", "Huevos", 183.3], ["C2", "2026-11-04", "Bondiola", 2.034], ["C3", "2026-11-28", "Laurel", 70000]]);
  const r = aplicarPreciosNormales(d);
  assert.equal(r.aplicados.length, 0);
  assert.equal(r.dudosos.length, 3);
  assert.equal(precio(r.data, "Huevos"), 2600);
});

test("vale la compra más nueva por fecha: cargar tarde una compra vieja no baja el precio", () => {
  const d = con([ins("Carne", 15000)], [["NUEVA", "2026-12-01", "Carne", 15000], ["VIEJA", "2026-08-01", "Carne", 11000]]);
  assert.equal(precio(aplicarPreciosNormales(d, "VIEJA").data, "Carne"), 15000);
});

test("revisar a mano: usar otro precio o dejar el actual saca el aviso hasta la próxima compra", () => {
  const d = con([ins("Huevos", 2600)], [["C1", "2026-10-26", "Huevos", 183.3]]);
  const [p] = preciosPorRevisar(d);
  const corregido = usarPrecio(d, { ...p, insumo_id: "Huevos" }, 3300);
  assert.equal(precio(corregido, "Huevos"), 3300);
  assert.equal(preciosPorRevisar(corregido).length, 0);
  const dejado = dejarPrecioActual(d, "Huevos", p.item_id);
  assert.equal(precio(dejado, "Huevos"), 2600);
  assert.equal(preciosPorRevisar(dejado).length, 0);
  const otra = { ...dejado, compras: [...dejado.compras, { ...dejado.compras[0], id: "C2", fecha: "2026-11-26" }], compra_items: [...dejado.compra_items, { ...dejado.compra_items[0], id: "CI9", compra_id: "C2", precio_unitario: 190 }] };
  assert.equal(preciosPorRevisar(otra).length, 1);
});

test("diferencias de centavos no son un cambio, e insumos inactivos no avisan", () => {
  assert.equal(preciosPorRevisar(con([ins("A", 4962), ins("B", 100, { activo: false })], [["C1", "2026-11-23", "A", 4962.2], ["C2", "2026-11-23", "B", 500]])).length, 0);
});
