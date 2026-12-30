import test from "node:test";
import assert from "node:assert/strict";
import { NAV, NAV_CELULAR, NAV_LABELS, resolverRuta } from "./nav";

test("las rutas del menú anterior llevan a donde quedó cada cosa", () => {
  assert.deepEqual(resolverRuta("ventas", "pedidos"), { page: "pedidos", tab: undefined });
  assert.deepEqual(resolverRuta("ventas", "recompra"), { page: "clientes", tab: "recompra" });
  assert.deepEqual(resolverRuta("operaciones", "compras"), { page: "compras", tab: undefined });
  assert.deepEqual(resolverRuta("finanzas", "fondos"), { page: "resultados", tab: "fondos" });
  assert.deepEqual(resolverRuta("finanzas", "tesoreria"), { page: "caja", tab: undefined });
  assert.deepEqual(resolverRuta("inventario"), { page: "stock", tab: undefined });
});

test("las rutas nuevas pasan igual y las que no existen dan null", () => {
  assert.deepEqual(resolverRuta("cobros", "porpagar"), { page: "cobros", tab: "porpagar" });
  assert.equal(resolverRuta("cualquiera"), null);
  assert.equal(resolverRuta(""), null);
});

test("la barra del celular solo tiene módulos que existen y no se repiten claves", () => {
  for (const i of NAV_CELULAR) assert.ok(NAV_LABELS[i.key], i.key);
  const claves = NAV.flatMap((g) => g.items.map((i) => i.key));
  assert.equal(new Set(claves).size, claves.length);
});
