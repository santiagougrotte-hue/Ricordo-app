import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2, type RicordoDataV2 } from "./types-v2";
import { acreditarNoche, aCobrarPedido, CLIENTE_DELIVERY_ID, comisionDe, DELIVERY_POR_DEFECTO, guardarNoche, nochesDelivery, resumenDelivery } from "./delivery";
import { calcularCuentasPorCobrar, calcularEerr, calcularMargenPorItem, calcularStock, estadoCobroPedido, movimientosCaja } from "./calc-v2";
import { avisosRecompra } from "./recompra";
import { pedidosParaSellos } from "./sellos";
import { calcularClientesPeriodo } from "./analitica-ventas";

function base(): RicordoDataV2 {
  const d = emptyDataV2();
  d.insumos = [{ id: "I", nombre: "Insumos", tipo: "ingrediente", unidad: "unidad", precio_actual: 1, controla_stock: false, activo: true }];
  d.productos = [
    { id: "MAR", nombre: "Margherita", linea: "Pizza", activo: true },
    { id: "DIA", nombre: "Diavola", linea: "Pizza", activo: true },
  ];
  d.producto_variantes = [
    { id: "V-MAR", producto_id: "MAR", nombre: "Margherita", canal: "Minorista", unidades_por_paquete: 1, precio_venta: 12500, activo: true, tipo_unidad_venta: "unidad" },
    { id: "V-DIA", producto_id: "DIA", nombre: "Diavola", canal: "Minorista", unidades_por_paquete: 1, precio_venta: 16000, activo: true, tipo_unidad_venta: "unidad" },
  ];
  d.recetas = [
    { id: "R1", producto_id: "MAR", nombre: "R1", activa: true },
    { id: "R2", producto_id: "DIA", nombre: "R2", activa: true },
  ];
  d.receta_items = [
    { id: "RI1", receta_id: "R1", insumo_id: "I", etapa: "masa", cantidad: 4852 },
    { id: "RI2", receta_id: "R2", insumo_id: "I", etapa: "masa", cantidad: 6255 },
  ];
  d.inventario_movimientos = [
    { id: "C1", fecha: "2027-02-10", tipo: "conteo", item_tipo: "producto", item_id: "MAR", cantidad: 6 },
    { id: "C2", fecha: "2027-02-10", tipo: "conteo", item_tipo: "producto", item_id: "DIA", cantidad: 4 },
  ];
  return d;
}
const lineas = [
  { variante_id: "V-MAR", cantidad: 3, precio: 14500 },
  { variante_id: "V-DIA", cantidad: 2, precio: 18500 },
];
const noche = (d: RicordoDataV2) => nochesDelivery(d)[0];
const FEB = ["2027-02-01", "2027-02-28"] as const;

test("la comisión da lo mismo que la cuenta hecha a mano: 27,1% con IVA", () => {
  assert.equal(14500 - comisionDe(14500, DELIVERY_POR_DEFECTO), 10572);
  assert.equal(18500 - comisionDe(18500, DELIVERY_POR_DEFECTO), 13488);
});

test("cargar una noche: descuenta el freezer, recuerda precios y deja a cobrar el neto a 10 días", () => {
  const d = guardarNoche(base(), { fecha: "2027-02-12", lineas });
  const p = noche(d);
  assert.equal(p.total, 80500);
  assert.equal(p.delivery!.comision, 21809);
  assert.equal(calcularStock(d, "producto", "MAR"), 3);
  assert.equal(calcularStock(d, "producto", "DIA"), 2);
  assert.equal(d.configuracion.delivery!.precios["V-MAR"], 14500);
  const [c] = calcularCuentasPorCobrar(d, "2027-02-13");
  assert.equal(c.saldo, 58691);
  assert.equal(c.fecha_vencimiento, "2027-02-22");
  assert.equal(movimientosCaja(d).length, 0); // vendida, pero todavía no entró la plata
});

test("resultado del mes: la comisión se resta una sola vez y coincide con el margen por ítem y el resumen", () => {
  const d = guardarNoche(base(), { fecha: "2027-02-12", lineas });
  const esperado = 80500 - 21809 - (3 * 4852 + 2 * 6255);
  const e = calcularEerr(d, ...FEB);
  assert.equal(e.ventas_netas, 80500);
  assert.equal(e.costos_indirectos_variables.total, 21809);
  assert.equal(e.resultado_neto, esperado);
  assert.ok(Math.abs(calcularMargenPorItem(d, ...FEB).reduce((a, i) => a + i.margen_contribucion, 0) - esperado) <= 1);
  assert.ok(Math.abs(resumenDelivery(d, nochesDelivery(d)).gustos.reduce((a, g) => a + g.queda, 0) - esperado) <= 1);
});

test("acreditación: entra a Mercado Pago lo real y la diferencia pasa a comisión", () => {
  const d = acreditarNoche(guardarNoche(base(), { fecha: "2027-02-12", lineas }), "nada", 1, "2027-02-22");
  assert.equal(d.movimientos_financieros.length, 0);
  const a = acreditarNoche(d, noche(d).id, 58000, "2027-02-22");
  assert.equal(noche(a).delivery!.comision, 22500);
  assert.equal(aCobrarPedido(noche(a)), 58000);
  assert.equal(estadoCobroPedido(a, noche(a)), "Cobrado");
  assert.equal(calcularCuentasPorCobrar(a, "2027-02-23").length, 0);
  assert.deepEqual(movimientosCaja(a).map((m) => [m.monto, m.metodo_pago]), [[58000, "Transferencia"]]);
  assert.equal(acreditarNoche(a, noche(a).id, 58000, "2027-02-22"), a); // dos veces no suma dos veces
  // Corregir cantidades después de acreditada no inventa plata: la comisión absorbe la diferencia.
  const c = guardarNoche(a, { id: noche(a).id, fecha: "2027-02-12", lineas: [{ ...lineas[0], cantidad: 4 }, lineas[1]] });
  assert.equal(aCobrarPedido(noche(c)), 58000);
  assert.equal(nochesDelivery(c).length, 1);
  assert.equal(calcularStock(c, "producto", "MAR"), 2);
});

test("corregir una noche respeta el costo de ese día y no duplica la ficha de Taccy", () => {
  const d = guardarNoche(base(), { fecha: "2027-02-12", lineas });
  d.insumos = [{ ...d.insumos[0], precio_actual: 2 }];
  const c = guardarNoche(d, { id: noche(d).id, fecha: "2027-02-13", lineas: [lineas[0]] });
  assert.equal(c.pedido_items.length, 1);
  assert.equal(c.pedido_items[0].costo_unitario_historico, 4852);
  assert.equal(noche(c).fecha_vencimiento, "2027-02-23");
  assert.equal(calcularStock(c, "producto", "DIA"), 4);
  assert.equal(c.clientes.filter((x) => x.id === CLIENTE_DELIVERY_ID).length, 1);
});

test("Taccy no es un cliente: ni sellos, ni avisos de recompra, ni ranking", () => {
  const d = guardarNoche(base(), { fecha: "2027-02-12", lineas });
  assert.equal(pedidosParaSellos(d, "2027-02-14").length, 0);
  assert.equal(avisosRecompra(d, "2027-04-01").length, 0);
  assert.equal(calcularClientesPeriodo(d, ...FEB).total, 0);
});
