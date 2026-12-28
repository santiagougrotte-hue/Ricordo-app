import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDataV2 } from "./types-v2";
import type { EstadoPedido, Pedido, RicordoDataV2 } from "./types-v2";
import type { Cliente } from "./types";
import { avisosRecompra, linkWhatsapp, mensajeRecompra, telefonoWhatsapp } from "./recompra";

const HOY = "2026-12-22";
const cli = (id: string, extra: Partial<Cliente> = {}): Cliente => ({ id, nombre: `${id} Pérez`, canal: "Minorista", telefono: "11 4444-5555", ...extra });
const ped = (cliente_id: string, fecha: string, estado: EstadoPedido = "Entregado") => ({ id: `${cliente_id}${fecha}`, cliente_id, fecha, estado, total: 1 }) as Pedido;
const con = (clientes: Cliente[], pedidos: Pedido[]): RicordoDataV2 => ({ ...emptyDataV2(), clientes, pedidos });
const ids = (d: RicordoDataV2) => avisosRecompra(d, HOY).map((a) => a.cliente.id);

test("telefonoWhatsapp: normaliza las formas habituales", () => {
  for (const t of ["1144445555", "11 4444-5555", "011 15 4444-5555", "15 4444 5555", "4444-5555", "+54 9 11 4444-5555", "+54 11 4444 5555", "11 15 44445555"])
    assert.equal(telefonoWhatsapp(t), "5491144445555", t);
  assert.equal(telefonoWhatsapp("0221 15 444-5555"), "5492214445555");
});

test("telefonoWhatsapp: vacíos, incompletos y los de relleno no sirven", () => {
  for (const t of [undefined, "", "444", "11-1234-5678", "11-1234-5691"]) assert.equal(telefonoWhatsapp(t), null);
});

test("avisa justo a los 21 días y no antes", () => {
  assert.deepEqual(ids(con([cli("A"), cli("B")], [ped("A", "2026-12-01"), ped("B", "2026-12-02")])), ["A"]);
});

test("cuenta desde la última compra e ignora las canceladas", () => {
  assert.deepEqual(ids(con([cli("A")], [ped("A", "2026-10-01"), ped("A", "2026-12-15")])), []);
  assert.deepEqual(ids(con([cli("A")], [ped("A", "2026-11-20"), ped("A", "2026-12-15", "Cancelado")])), ["A"]);
});

test("no avisa si nunca compró, tiene pedido en curso o está marcado no avisar", () => {
  const d = con([cli("A"), cli("B"), cli("C", { no_avisar: true })], [ped("B", "2026-11-01"), ped("B", "2026-11-02", "Confirmado"), ped("C", "2026-11-01")]);
  assert.deepEqual(ids(d), []);
});

test("después de escribirle vuelve a avisar recién a las 3 semanas", () => {
  const p = [ped("A", "2026-11-01")];
  assert.deepEqual(ids(con([cli("A", { ultimo_aviso: "2026-12-10" })], p)), []);
  assert.deepEqual(ids(con([cli("A", { ultimo_aviso: "2026-12-01" })], p)), ["A"]);
});

test("mayorista usa su propio plazo (45 días) y los de más de 60 quedan como dormidos", () => {
  const d = con([cli("M", { canal: "Mayorista" }), cli("N", { canal: "Mayorista" }), cli("Z")], [ped("M", "2026-11-22"), ped("N", "2026-11-01"), ped("Z", "2026-09-01")]);
  assert.deepEqual(avisosRecompra(d, HOY).map((a) => [a.cliente.id, a.dormido]), [["N", false], ["Z", true]]);
});

test("el link lleva el mensaje codificado con el nombre de pila", () => {
  const url = linkWhatsapp("5491144445555", mensajeRecompra(cli("A", { nombre: "Laura Ejemplo" })));
  assert.ok(url.startsWith("https://wa.me/5491144445555?text="));
  assert.ok(decodeURIComponent(url).includes("¡Hola Laura!"));
});

test("el mensaje cambia para dormidos y mayoristas, y corrige la minúscula del nombre", () => {
  const c = cli("A", { nombre: "laura ejemplo" });
  assert.ok(mensajeRecompra(c).startsWith("¡Hola Laura!"));
  assert.notEqual(mensajeRecompra(c, true), mensajeRecompra(c));
  assert.ok(mensajeRecompra(cli("M", { canal: "Mayorista" }), true).includes("lista de precios"));
});

test("nombra lo que más llevó en la última compra y nunca un gusto discontinuado", () => {
  const item = (pedido_id: string, nombre_historico: string, cantidad: number) => ({ id: nombre_historico, pedido_id, nombre_historico, cantidad }) as never;
  const d = con([cli("A"), cli("B")], [ped("A", "2026-10-01"), ped("A", "2026-11-20"), ped("B", "2026-11-25")]);
  d.pedido_items = [item("A2026-10-01", "Lasaña", 9), item("A2026-11-20", "Salsa", 5), item("A2026-11-20", "Medialuna de osobuco", 2), item("A2026-11-20", "Ravioles de calabaza", 1), item("B2026-11-25", "Cintas al huevo", 3)];
  const [b, a] = avisosRecompra(d, HOY);
  assert.equal(a.ultimo_producto, "osobuco");
  assert.ok(mensajeRecompra(a.cliente, false, a.ultimo_producto).includes("las de osobuco que llevaste"));
  assert.equal(b.ultimo_producto, null);
  assert.ok(!mensajeRecompra(b.cliente, false, null).includes("llevaste"));
});
