import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2, type MovimientoFinanciero, type RicordoDataV2 } from "./types-v2";
import { cajasPorMedio, calcularFlujoCaja, saldoCaja, saldoCajaAlFecha } from "./calc-v2";
import { conMedio, normalizarMedio } from "./medios-pago";
import { configNegocio, conNegocio, conPagoFijo, sinPagoFijo } from "./negocio";

const mov = (id: string, fecha: string, tipo: MovimientoFinanciero["tipo"], monto: number, metodo_pago?: string, extra: Partial<MovimientoFinanciero> = {}): MovimientoFinanciero => ({
  id, fecha, tipo, monto, metodo_pago, concepto: id, origen_tipo: tipo === "ingreso" ? "venta_pedido" : "compra_pago", estado: "confirmado", ...extra,
});
const base = (movs: MovimientoFinanciero[]): RicordoDataV2 => {
  const d = emptyDataV2();
  return { ...d, movimientos_financieros: movs, configuracion: { ...d.configuracion, saldo_inicial_caja: 1000, fecha_saldo_inicial_caja: "2027-01-01" } };
};
const contada = (d: RicordoDataV2, fecha: string, efectivo: number, transferencia: number, ya_incluidos: string[] = []): RicordoDataV2 => ({
  ...d,
  configuracion: { ...d.configuracion, conteos_caja: [...(d.configuracion.conteos_caja ?? []), { id: fecha, fecha, hecho_el: `${fecha}T12:00`, efectivo, transferencia, ya_incluidos }] },
});

test("normalizarMedio reconoce lo que ya estaba escrito a mano", () => {
  for (const t of ["Mercado Pago", "mercado pago", "merado pago", "Transferencia"]) assert.equal(normalizarMedio(t), "Transferencia");
  assert.equal(normalizarMedio("efectivo"), "Efectivo");
  assert.equal(normalizarMedio("pago en efectivo"), "Efectivo");
  assert.equal(normalizarMedio(""), null);
  assert.equal(normalizarMedio(undefined), null);
});

test("sin conteo el total es el de siempre y no se inventa saldo por caja", () => {
  const d = base([mov("a", "2027-01-05", "ingreso", 500, "Efectivo"), mov("b", "2027-01-06", "egreso", 200)]);
  assert.equal(saldoCaja(d), 1300);
  assert.equal(cajasPorMedio(d).efectivo, null);
});

test("con conteo cada caja se mueve sola y las dos más lo sin identificar dan el total", () => {
  let d = base([mov("viejo", "2027-02-01", "ingreso", 9999, "Efectivo"), mov("mismo-dia-antes", "2027-02-10", "ingreso", 700, "Efectivo")]);
  d = contada(d, "2027-02-10", 10000, 50000, ["mismo-dia-antes"]);
  d.movimientos_financieros.push(
    mov("mismo-dia-despues", "2027-02-10", "ingreso", 3000, "Efectivo"),
    mov("mp", "2027-02-12", "ingreso", 25000, "Mercado pago"),
    mov("compra", "2027-02-13", "egreso", 8000, "Transferencia"),
    mov("pase", "2027-02-14", "transferencia", 4000, undefined, { cuenta_origen_id: "Efectivo", cuenta_destino_id: "Transferencia" }),
    mov("sin", "2027-02-15", "egreso", 1500),
    mov("cargado-tarde", "2027-02-08", "egreso", 600, "Efectivo")
  );
  const c = cajasPorMedio(d);
  assert.equal(c.efectivo, 9000);
  assert.equal(c.transferencia, 71000);
  assert.equal(c.sin_identificar, -1500);
  assert.equal(c.cantidad_sin_identificar, 1);
  assert.equal(saldoCaja(d), 78500);
  const id = d.movimientos_financieros.find((m) => m.id === "sin")!;
  const listo = cajasPorMedio(conMedio(d, id, "Efectivo"));
  assert.equal(listo.efectivo, 7500);
  assert.equal(listo.cantidad_sin_identificar, 0);
});

test("gastos y costos fijos pagados salen de su caja; los viejos sin medio no cambian nada", () => {
  let d = contada(base([]), "2027-02-01", 20000, 30000);
  d = conNegocio(d, (n) => ({
    ...n,
    gastos: [
      { id: "1", fecha: "2027-02-05", concepto: "Nafta", categoria: "Nafta y envíos", monto: 5000, con: "caja", medio: "Efectivo" },
      { id: "2", fecha: "2027-02-05", concepto: "Viejo", categoria: "Otros", monto: 900, con: "caja" },
      { id: "3", fecha: "2027-02-05", concepto: "Peaje", categoria: "Nafta y envíos", monto: 700, con: "bolsillo" },
    ],
  }));
  assert.equal(cajasPorMedio(d).efectivo, 15000);
  d = conNegocio(d, (n) => conPagoFijo(n, "2027-02:CFI-02", "2027-02-06", { medio: "Transferencia", monto: 15000, nombre: "Claude" }));
  assert.equal(cajasPorMedio(d).transferencia, 15000);
  assert.equal(cajasPorMedio(conNegocio(d, (n) => sinPagoFijo(n, "2027-02:CFI-02"))).transferencia, 30000);
  d = conNegocio(d, (n) => ({ ...n, gastos: n.gastos.map((g) => (g.id === "3" ? { ...g, reintegrado_el: "2027-02-07", medio: "Transferencia" } : g)) }));
  assert.equal(cajasPorMedio(d).transferencia, 14300);
  assert.equal(configNegocio(d).gastos.length, 3);
});

test("el flujo de caja cierra con el conteo en el medio, y el mes anterior no cambia", () => {
  let d = base([mov("a", "2027-01-05", "ingreso", 500, "Efectivo"), mov("b", "2027-02-03", "ingreso", 100, "Efectivo")]);
  d = contada(d, "2027-02-10", 1000, 1000);
  d.movimientos_financieros.push(mov("c", "2027-02-12", "egreso", 300, "merado pago"));
  const f = calcularFlujoCaja(d, "2027-02-01", "2027-02-28");
  assert.equal(saldoCajaAlFecha(d, "2027-01-31"), 1500);
  assert.equal(f.saldo_final, 1700);
  assert.equal(f.ajustes_saldo.total, 400);
  assert.equal(f.saldo_inicial + f.variacion_caja, f.saldo_final);
  assert.deepEqual(f.por_cuenta.map((c) => c.cuenta).sort(), ["Efectivo", "Transferencia"]);
});

test("varios conteos: cada mes usa el suyo", () => {
  let d = contada(base([]), "2027-02-10", 100, 100);
  d = contada(d, "2027-03-10", 500, 500);
  assert.equal(saldoCajaAlFecha(d, "2027-02-28"), 200);
  assert.equal(saldoCaja(d), 1000);
});
