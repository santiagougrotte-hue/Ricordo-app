import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { CotizacionDolar } from "./types-v2";
import { configNegocio, conNegocio, costosFijosMensuales, promedioGastos } from "./negocio";
import { aplicarCotizacion, cotizacionVencida, leerCotizacion } from "./dolar";

const AHORA = Date.parse("2026-12-22T22:00:00Z");
const cot = (valor: number, horas = 0): CotizacionDolar => ({ tipo: "tarjeta", valor, consultado_el: new Date(AHORA - horas * 3600_000).toISOString() });
const conUsd = () => conNegocio(emptyDataV2(), (n) => ({ ...n, costos_fijos: n.costos_fijos.map((c) => (c.nombre === "Linktree" ? { ...c, monto_usd: 10 } : c)) }));

test("aplicarCotizacion: pasa a pesos solo lo que está en dólares y cambia el total", () => {
  const antes = conUsd();
  const d = aplicarCotizacion(antes, cot(2151.5));
  const costo = (n: string) => configNegocio(d).costos_fijos.find((c) => c.nombre === n)!;
  assert.equal(costo("Linktree").monto_casa, 21515);
  assert.equal(costo("Claude").monto_casa, 15000);
  assert.equal(costosFijosMensuales(d) - costosFijosMensuales(antes), 21515 - 17000);
});

test("cotizacionVencida: solo si hay dólares y pasaron 12 horas o cambió el tipo", () => {
  assert.equal(cotizacionVencida(emptyDataV2(), AHORA), false);
  assert.equal(cotizacionVencida(conUsd(), AHORA), true);
  assert.equal(cotizacionVencida(aplicarCotizacion(conUsd(), cot(2000, 3)), AHORA), false);
  assert.equal(cotizacionVencida(aplicarCotizacion(conUsd(), cot(2000, 13)), AHORA), true);
  assert.equal(cotizacionVencida(conNegocio(aplicarCotizacion(conUsd(), cot(2000)), (n) => ({ ...n, tipo_dolar: "oficial" })), AHORA), true);
});

test("leerCotizacion: descarta respuestas rotas", () => {
  for (const j of [null, {}, { venta: null }, { venta: 0 }, { venta: "x" }]) assert.equal(leerCotizacion(j, "tarjeta", new Date(AHORA)), null);
  assert.equal(leerCotizacion({ venta: 2151.5 }, "tarjeta", new Date(AHORA))?.valor, 2151.5);
});

test("promedioGastos: promedia los meses cerrados desde el primer gasto, por categoría", () => {
  const g = (fecha: string, categoria: string, monto: number) => ({ id: fecha + categoria, fecha, concepto: "x", categoria, monto, con: "caja" as const });
  const d = conNegocio(emptyDataV2(), (n) => ({ ...n, gastos: [g("2026-11-03", "Nafta y envíos", 60000), g("2026-10-03", "Nafta y envíos", 40000), g("2026-11-09", "Marketing y redes", 30000), g("2026-12-01", "Nafta y envíos", 999999)] }));
  assert.deepEqual(promedioGastos(d, "2026-12-22"), { meses: 2, por_categoria: [["Nafta y envíos", 50000], ["Marketing y redes", 15000]] });
  assert.equal(promedioGastos(conNegocio(emptyDataV2(), (n) => ({ ...n, gastos: [] })), "2026-12-22").meses, 0);
});
