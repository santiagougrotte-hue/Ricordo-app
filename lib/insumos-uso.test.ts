import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { Insumo, RicordoDataV2 } from "./types-v2";
import { dejarDeUsar, insumosElegibles, insumosSinUso, volverAUsar } from "./insumos-uso";
import { variantesEnVenta } from "./calc-v2";
import { alertaDeCarga, quitarCompraYPrecios, unidadesAKilos, aplicarPreciosNormales, preciosPorRevisar } from "./precios-compras";

const ins = (id: string, precio_actual = 100): Insumo => ({ id, nombre: id, tipo: "ingrediente", unidad: "kg", precio_actual, controla_stock: false, activo: true });
function base(): RicordoDataV2 {
  const d = emptyDataV2();
  return {
    ...d,
    insumos: [ins("Harina"), ins("Pote"), ins("Leche"), ins("Espinaca")],
    productos: [{ id: "P1", nombre: "Raviol", linea: "Pasta", activo: true }, { id: "P2", nombre: "Viejo", linea: "Pasta", activo: false }],
    producto_variantes: [{ id: "V1", producto_id: "P1", nombre: "Raviol", canal: "Minorista", precio_venta: 1, unidades_por_paquete: 12, activo: true }, { id: "V2", producto_id: "P2", nombre: "Viejo", canal: "Minorista", precio_venta: 1, unidades_por_paquete: 12, activo: true }],
    recetas: [{ id: "R1", producto_id: "P1", activa: true }, { id: "R2", producto_id: "P2", activa: true }],
    receta_items: [{ id: "a", receta_id: "R1", insumo_id: "Harina", cantidad: 0.1, etapa: "masa" }, { id: "b", receta_id: "R1", insumo_id: "Leche", cantidad: 0, etapa: "masa" }, { id: "c", receta_id: "R2", insumo_id: "Espinaca", cantidad: 1, etapa: "relleno" }],
    ajustes_receta_variante: [{ id: "x", variante_id: "V1", insumo_id: "Pote", operacion: "sumar", cantidad: 1, etapa: "packaging" }],
  } as unknown as RicordoDataV2;
}

test("sin uso: ni en la receta ni en el packaging de algo que se vende (cantidad 0 o producto inactivo no cuentan)", () => {
  assert.deepEqual(insumosSinUso(base()).map((i) => i.id), ["Espinaca", "Leche"]);
});

test("dejar de usar no toca los que están en una receta activa, y se puede volver atrás", () => {
  const d = dejarDeUsar(base(), ["Leche", "Harina", "Pote"]);
  assert.deepEqual(d.insumos.filter((i) => !i.activo).map((i) => i.id), ["Leche"]);
  assert.equal(d.insumos.length, 4);
  assert.deepEqual(insumosElegibles(d).map((i) => i.id), ["Harina", "Pote", "Espinaca"]);
  assert.equal(insumosElegibles(d, "Leche").length, 4);
  assert.deepEqual(volverAUsar(d, "Leche").insumos, base().insumos);
});

test("carga: avisa cantidad y precio al revés, y cambios grandes", () => {
  assert.equal(alertaDeCarga({ precio_actual: 14990 }, 4.13, 14990), null);
  assert.equal(alertaDeCarga({ precio_actual: 14990 }, 14990, 4.13), "al_reves");
  assert.equal(alertaDeCarga({ precio_actual: 2600 }, 180, 183.3), "cambio_grande");
  assert.equal(alertaDeCarga({ precio_actual: 0 }, 1, 500), null);
});

test("huevos por unidad: el total no cambia y el precio queda por kilo", () => {
  const r = unidadesAKilos(180, 183.333, 55);
  assert.ok(Math.abs(r.cantidad - 9.9) < 1e-9);
  assert.equal(Math.round(r.precio_unitario), 3333);
  assert.ok(Math.abs(r.cantidad * r.precio_unitario - 180 * 183.333) < 1e-6);
});

const compra = (id: string, fecha: string) => ({ id, fecha, proveedor_id: "P", estado_pago: "pagado" as const, total: 1 });
const item = (id: string, compra_id: string, precio: number) => ({ id, compra_id, insumo_id: "Harina", cantidad: 1, precio_unitario: precio, subtotal: precio });

test("borrar una compra devuelve el precio al de la compra anterior", () => {
  const con = aplicarPreciosNormales({ ...base(), compras: [compra("C1", "2026-11-01"), compra("C2", "2026-12-01")], compra_items: [item("i1", "C1", 110), item("i2", "C2", 130)] }).data;
  assert.equal(con.insumos[0].precio_actual, 130);
  assert.equal(quitarCompraYPrecios(con, "C2").insumos[0].precio_actual, 110);
  assert.equal(quitarCompraYPrecios(con, "C1").insumos[0].precio_actual, 130);
});

test("si la compra anterior es rara, el precio no se mueve y queda para revisar", () => {
  const con = aplicarPreciosNormales({ ...base(), compras: [compra("C1", "2026-11-01"), compra("C2", "2026-12-01")], compra_items: [item("i1", "C1", 2), item("i2", "C2", 130)] }).data;
  const d = quitarCompraYPrecios(con, "C2");
  assert.equal(d.insumos[0].precio_actual, 130);
  assert.equal(preciosPorRevisar(d).length, 1);
});

test("en venta: una presentación activa de un producto que ya no se hace no cuenta", () => {
  assert.deepEqual(variantesEnVenta(base()).map((v) => v.id), ["V1"]);
});
