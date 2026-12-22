import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { Pedido } from "./types-v2";
import { linkQrSellos, pedidosParaQr } from "./sellos-qr";

const ped = (id: string, fecha: string, extra: Partial<Pedido> = {}) => ({ id, fecha, cliente_id: "C", estado: "Entregado", canal: "Minorista", total: 30000.4, ...extra }) as Pedido;

test("pedidosParaQr: solo minoristas no cancelados de esta semana", () => {
  const pedidos = [ped("A", "2026-12-20"), ped("B", "2026-12-01"), ped("C", "2026-12-21", { canal: "Mayorista" }), ped("D", "2026-12-21", { estado: "Cancelado" }), ped("E", "2026-12-26", { estado: "Confirmado" })];
  assert.deepEqual(pedidosParaQr({ ...emptyDataV2(), pedidos }, "2026-12-22").map((p) => p.id), ["A", "E"]);
});

test("linkQrSellos: los datos van en el # y se leen igual, con eñes y tildes", () => {
  const url = linkQrSellos({ ...emptyDataV2(), clientes: [{ id: "C", nombre: "Íñigo Muñoz ", canal: "Minorista" }] }, [ped("PED-1", "2026-12-20")]);
  const [base, hash] = url.split("#");
  assert.ok(!base.includes("?"));
  const json = new TextDecoder().decode(Uint8Array.from(atob(hash.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
  assert.deepEqual(JSON.parse(json), [{ ref: "PED-1", name: "Íñigo Muñoz", date: "2026-12-20", total: 30000 }]);
});
