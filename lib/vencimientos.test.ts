import test from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2, type LoteVencimiento, type RicordoDataV2 } from "./types-v2";
import { calcularStock } from "./calc-v2";
import { kgRellenoDisponible } from "./rellenos";
import { calcularPendientes } from "./pendientes";
import { calcularVencimiento, darDeBajaLote, lotesVigentes, reemplazarLotes, vidaUtil } from "./vencimientos";

const HOY = "2027-01-10";
const lote = (id: string, p: Partial<LoteVencimiento>): LoteVencimiento => ({ id, item_tipo: "insumo", item_id: "JAM", cantidad: 1, guardado: "heladera", desde: HOY, ...p });
function base(stock: number, lotes: LoteVencimiento[]): RicordoDataV2 {
  const d = emptyDataV2();
  return {
    ...d,
    insumos: [{ id: "JAM", nombre: "Jamón Cocido ", tipo: "ingrediente", unidad: "KG", precio_actual: 1, controla_stock: true, activo: true }],
    productos: [{ id: "P1", nombre: "Calabaza", activo: true, linea: "Pasta" } as RicordoDataV2["productos"][number]],
    inventario_movimientos: [{ id: "M1", fecha: "2027-01-01", tipo: "conteo", origen_tipo: "conteo_manual", item_tipo: "insumo", item_id: "JAM", cantidad: stock }],
    lotes_vencimiento: lotes,
  };
}

test("los días salen del nombre del insumo y se pueden cambiar", () => {
  const d = base(1, []);
  assert.equal(vidaUtil(d, "insumo", "JAM").heladera, 4);
  d.configuracion = { ...d.configuracion, vida_util: { "insumo:JAM": { heladera: 3 } } };
  assert.equal(vidaUtil(d, "insumo", "JAM").heladera, 3);
});

test("en la heladera vale lo que llegue primero", () => {
  const vida = { heladera: 4, freezer: 30 };
  assert.deepEqual(calcularVencimiento(vida, { guardado: "heladera", desde: HOY }), { vence: "2027-01-14", origen: "teorico" });
  assert.deepEqual(calcularVencimiento(vida, { guardado: "heladera", desde: HOY, vence_envase: "2027-01-12" }), { vence: "2027-01-12", origen: "envase" });
  assert.deepEqual(calcularVencimiento(vida, { guardado: "heladera", desde: HOY, vence_envase: "2027-03-01" }), { vence: "2027-01-14", origen: "teorico" });
  assert.deepEqual(calcularVencimiento(vida, { guardado: "heladera", desde: HOY, vence_envase: "2027-03-01", cerrado: true }), { vence: "2027-03-01", origen: "envase" });
});

test("congelar estira la fecha, salvo que ya estuviera vencido", () => {
  const vida = { heladera: 4, freezer: 30 };
  assert.equal(calcularVencimiento(vida, { guardado: "freezer", desde: HOY, vence_envase: "2027-01-12" }).vence, "2027-02-09");
  assert.equal(calcularVencimiento(vida, { guardado: "freezer", desde: HOY, vence_envase: "2027-01-08" }).vence, "2027-01-08");
  assert.deepEqual(calcularVencimiento({}, { guardado: "alacena", desde: HOY }), {});
});

test("lo que se usó sale del lote que vence antes", () => {
  const d = base(1.5, [lote("A", { vence: "2027-01-11" }), lote("B", { vence: "2027-01-20" })]);
  assert.deepEqual(lotesVigentes(d, HOY).map((l) => [l.id, l.queda, l.estado]), [["A", 0.5, "pronto"], ["B", 1, "bien"]]);
  assert.deepEqual(lotesVigentes(base(1, d.lotes_vencimiento!), HOY).map((l) => l.id), ["B"]);
});

test("tirar un lote baja el stock y deja de avisar", () => {
  const d = base(2, [lote("A", { vence: "2027-01-08" }), lote("B", { vence: "2027-01-20" })]);
  assert.equal(calcularPendientes(d, HOY).vencidos, 1);
  const r = darDeBajaLote(d, "A", "tirado", HOY, "M2");
  assert.equal(calcularStock(r, "insumo", "JAM"), 1);
  assert.deepEqual(lotesVigentes(r, HOY).map((l) => [l.id, l.queda]), [["B", 1]]);
  assert.equal(calcularPendientes(r, HOY).vencidos, 0);
});

test("relleno: tirar resta de lo disponible, y borrar la tanda borra la fecha", () => {
  const d = base(0, [lote("R", { item_tipo: "relleno", item_id: "P1", cantidad: 2, vence: "2027-01-12", origen_id: "T1" })]);
  d.rellenos_cocidos = [{ id: "T1", fecha: HOY, producto_id: "P1", kg: 2 }];
  assert.equal(lotesVigentes(d, HOY)[0].queda, 2);
  assert.equal(kgRellenoDisponible(darDeBajaLote(d, "R", "tirado", HOY, "M2"), "P1"), 0);
  assert.equal(lotesVigentes({ ...d, rellenos_cocidos: [] }, HOY).length, 0);
});

test("contar reemplaza las fechas anteriores de ese ítem", () => {
  const d = reemplazarLotes(base(1, [lote("A", { vence: "2027-01-11" })]), "insumo", "JAM", [lote("N", { vence: "2027-02-01" })]);
  assert.deepEqual(d.lotes_vencimiento!.map((l) => l.id), ["N"]);
});
