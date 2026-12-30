import test from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { Pedido } from "./types-v2";
import { calcularPendientes, numerosDelMenu } from "./pendientes";

const pedido = (id: string, fecha: string, estado: Pedido["estado"], total: number) =>
  ({ id, cliente_id: "C1", fecha, estado, total, subtotal: total, descuento: 0 }) as unknown as Pedido;

test("sin datos no hay nada pendiente", () => {
  const n = numerosDelMenu(calcularPendientes(emptyDataV2(), "2027-01-10"));
  assert.ok(Object.values(n).every((v) => v === 0));
});

test("cuenta los pedidos sin entregar y separa los atrasados", () => {
  const data = { ...emptyDataV2(), pedidos: [pedido("P2", "2027-01-12", "Produccion", 5000), pedido("P1", "2027-01-05", "Confirmado", 4000), pedido("P3", "2027-01-05", "Cancelado", 9000)] };
  const p = calcularPendientes(data, "2027-01-10");
  assert.deepEqual(p.por_entregar.map((x) => x.id), ["P1", "P2"]);
  assert.equal(p.por_entregar_monto, 9000);
  assert.deepEqual(p.atrasados.map((x) => x.id), ["P1"]);
  assert.equal(numerosDelMenu(p).pedidos, 2);
});
