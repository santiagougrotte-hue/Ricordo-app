import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { MovimientoFondo, RicordoDataV2 } from "./types-v2";
import { conMovimientosFondo, conAjustesFondos, conPlataMovida, conPrestamoDevuelto, devolverDesdeCmv, estadoFondos, plataPorMover } from "./fondos";
import { calcularFondoReposicion } from "./fondo-reposicion";

const HOY = "2026-12-22";
const prestamo = (id: string, monto: number, fecha = "2026-12-01", fondo: MovimientoFondo["fondo"] = "reinversion"): MovimientoFondo => ({ id, fecha, fondo, tipo: "prestamo", monto, concepto: id });
/** `propio` = CMV vendido menos compras, sin contar préstamos. */
function con(propio: number, movs: MovimientoFondo[]): RicordoDataV2 {
  const d = emptyDataV2();
  const base = { ...d, configuracion: { ...d.configuracion, saldo_inicial_cmv: propio } };
  return conMovimientosFondo(conAjustesFondos({ ...base, configuracion: { ...base.configuracion, fondos: { ...estado0, movimientos: [] } } }, {}), movs);
}
const estado0 = { pct_reinversion: 60, pct_seguridad: 40, amortizacion_mensual: 0, meses_meta_seguridad: 3, meta_reinversion: 0, fecha_inicio: "2026-11-01", saldo_inicial_reinversion: 190000, saldo_inicial_seguridad: 40000 };
const cmv = (d: RicordoDataV2) => calcularFondoReposicion(d).disponible_total;

test("el préstamo suma a CMV y, si CMV puede, se resta y vuelve al fondo de donde salió", () => {
  const d = con(20000, [prestamo("A", 70000, "2026-12-01", "seguridad")]);
  assert.equal(cmv(d), 90000);
  assert.equal(estadoFondos(d, 12, 2026).seguridad.saldo, -30000);
  const r = devolverDesdeCmv(d, HOY);
  assert.equal(r.devueltos.length, 1);
  assert.equal(cmv(r.data), 20000);
  assert.equal(estadoFondos(r.data, 12, 2026).seguridad.saldo, 40000);
  assert.equal(estadoFondos(r.data, 12, 2026).reinversion.saldo, 190000);
  assert.deepEqual(plataPorMover(r.data), [{ fondo: "seguridad", monto: 70000 }]);
  assert.deepEqual(plataPorMover(conPlataMovida(r.data, "seguridad")), []);
  assert.equal(devolverDesdeCmv(r.data, HOY).devueltos.length, 0);
});

test("recién gastado en compras, espera: no devuelve hasta que las ventas lo repongan", () => {
  assert.equal(devolverDesdeCmv(con(-70000, [prestamo("A", 70000)]), HOY).devueltos.length, 0);
  assert.equal(devolverDesdeCmv(con(-1, [prestamo("A", 70000)]), HOY).devueltos.length, 0);
  assert.equal(devolverDesdeCmv(con(0, [prestamo("A", 70000)]), HOY).devueltos.length, 1);
});

test("con varios préstamos devuelve del más viejo al más nuevo, hasta donde alcanza", () => {
  const d = con(-60000, [prestamo("NUEVO", 40000, "2026-12-10"), prestamo("VIEJO", 50000, "2026-11-10")]);
  assert.deepEqual(devolverDesdeCmv(d, HOY).devueltos, []);
  assert.deepEqual(devolverDesdeCmv(con(-35000, d.configuracion.fondos!.movimientos), HOY).devueltos.map((m) => m.id), ["VIEJO"]);
});

test("respeta el mínimo que tiene que quedar en CMV", () => {
  const d = conAjustesFondos(con(20000, [prestamo("A", 70000)]), { minimo_cmv: 30000 });
  assert.equal(devolverDesdeCmv(d, HOY).devueltos.length, 0);
});

test("si se deshace una devolución, la app no la repite sola", () => {
  const r = devolverDesdeCmv(con(20000, [prestamo("A", 70000)]), HOY).data;
  const deshecho = conPrestamoDevuelto(r, "A", undefined);
  assert.equal(cmv(deshecho), 90000);
  assert.deepEqual(plataPorMover(deshecho), []);
  assert.equal(devolverDesdeCmv(deshecho, HOY).devueltos.length, 0);
});
