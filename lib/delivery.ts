// Ventas por app de delivery (Taccy). Santi carga una vez por noche cuántas vendió de cada gusto; la
// app calcula lo que se quedan Taccy y Mercado Pago, y lo que le van a acreditar. Cada noche es un
// `Pedido` Entregado más (canal Minorista), así que freezer, costo y resultados funcionan igual que
// siempre: lo único distinto es `Pedido.delivery`, con la comisión.

import { costoManoDeObraVariante, costoVariante, sumarDias, totalCobradoPedido } from "./calc-v2";
import { uid } from "./id";
import { aplicarEfectosPedido } from "./pedido-efectos";
import type { ConfigDelivery, Pedido, PedidoItem, ProductoVariante, RicordoDataV2 } from "./types-v2";

export const CLIENTE_DELIVERY_ID = "CLI-DELIVERY";
export const IVA = 0.21;

/** Lo que informó Taccy en diciembre de 2026: 18% + IVA, y Mercado Pago a 10 días 4,39% + IVA. */
export const DELIVERY_POR_DEFECTO: ConfigDelivery = { app: "Taccy", comision_pct: 18, mercado_pago_pct: 4.39, dias_acreditacion: 10, precios: {} };

export const configDelivery = (data: RicordoDataV2): ConfigDelivery => data.configuracion.delivery ?? DELIVERY_POR_DEFECTO;

export const comisionPedido = (p: Pick<Pedido, "delivery">): number => p.delivery?.comision ?? 0;

/** Lo que tiene que entrar en la caja por un pedido: en delivery, ya sin la comisión. */
export const aCobrarPedido = (p: Pick<Pedido, "total" | "delivery">): number => p.total - comisionPedido(p);

/** Porcentaje total descontado, con IVA (con las condiciones de hoy, 27,1%). */
export const descuentoTotalPct = (c: Pick<ConfigDelivery, "comision_pct" | "mercado_pago_pct">): number => (c.comision_pct + c.mercado_pago_pct) * (1 + IVA);

export const comisionDe = (vendido: number, c: Pick<ConfigDelivery, "comision_pct" | "mercado_pago_pct">): number => Math.round((vendido * descuentoTotalPct(c)) / 100);

/** Pizza y lasaña van primero: es lo que se vende por la app. */
export function esDelivery(data: RicordoDataV2, v: ProductoVariante): boolean {
  const p = data.productos.find((x) => x.id === v.producto_id);
  return p?.linea === "Pizza" || p?.linea === "Lasaña" || /pizza|lasa[nñ]a/i.test(`${p?.nombre} ${v.nombre}`);
}

export function variantesParaDelivery(data: RicordoDataV2): ProductoVariante[] {
  const activos = new Set(data.productos.filter((p) => p.activo).map((p) => p.id));
  return data.producto_variantes
    .filter((v) => v.activo && v.canal !== "Mayorista" && activos.has(v.producto_id))
    .sort((a, b) => Number(esDelivery(data, b)) - Number(esDelivery(data, a)));
}

export interface LineaNoche {
  variante_id: string;
  cantidad: number;
  precio: number;
}

export const nochesDelivery = (data: RicordoDataV2): Pedido[] =>
  data.pedidos.filter((p) => p.delivery && p.estado !== "Cancelado").sort((a, b) => b.fecha.localeCompare(a.fecha));

/** Guarda una noche nueva o corrige una ya cargada, y recuerda los precios para la próxima. */
export function guardarNoche(d: RicordoDataV2, datos: { id?: string; fecha: string; lineas: LineaNoche[]; notas?: string }): RicordoDataV2 {
  const cfg = configDelivery(d);
  const original = datos.id ? d.pedidos.find((p) => p.id === datos.id) : undefined;
  const id = original?.id ?? uid("PED");
  const previos = d.pedido_items.filter((i) => i.pedido_id === id);
  const items: PedidoItem[] = datos.lineas
    .filter((l) => l.cantidad > 0)
    .map((l) => {
      // Al corregir una noche vieja se respeta el costo que tenía ese día.
      const previo = previos.find((i) => i.producto_variante_id === l.variante_id);
      const mano = costoManoDeObraVariante(d, l.variante_id);
      return {
        id: previo?.id ?? uid("PI"),
        pedido_id: id,
        producto_variante_id: l.variante_id,
        nombre_historico: previo?.nombre_historico ?? d.producto_variantes.find((v) => v.id === l.variante_id)?.nombre ?? "",
        cantidad: l.cantidad,
        precio_unitario: l.precio,
        descuento: 0,
        subtotal: l.cantidad * l.precio,
        costo_unitario_historico: previo?.costo_unitario_historico ?? costoVariante(d, l.variante_id) - mano,
        mano_obra_unitaria_historica: previo?.mano_obra_unitaria_historica ?? mano,
      };
    });
  const total = items.reduce((a, i) => a + i.subtotal, 0);
  // Si ya se acreditó, manda la plata que entró: la comisión es la diferencia.
  const acreditado = original ? totalCobradoPedido(d, id) : 0;
  const pedido: Pedido = {
    id,
    fecha: datos.fecha,
    cliente_id: CLIENTE_DELIVERY_ID,
    estado: "Entregado",
    canal: "Minorista",
    metodo_pago: "Transferencia",
    origen: "manual",
    descuento: 0,
    costo_envio: 0,
    total,
    fecha_vencimiento: sumarDias(datos.fecha, cfg.dias_acreditacion),
    notas: datos.notas || undefined,
    delivery: { app: original?.delivery?.app ?? cfg.app, comision: acreditado > 0 ? Math.max(0, total - acreditado) : comisionDe(total, cfg) },
  };
  const precios = { ...cfg.precios };
  for (const l of datos.lineas) if (l.cantidad > 0) precios[l.variante_id] = l.precio;
  const base: RicordoDataV2 = {
    ...d,
    // Los clientes son de la app, no de Ricordo: una sola ficha, sin avisos de recompra.
    clientes: d.clientes.some((c) => c.id === CLIENTE_DELIVERY_ID) ? d.clientes : [...d.clientes, { id: CLIENTE_DELIVERY_ID, nombre: cfg.app, canal: "Minorista", no_avisar: true }],
    pedidos: [...d.pedidos.filter((p) => p.id !== id), pedido],
    pedido_items: [...d.pedido_items.filter((i) => i.pedido_id !== id), ...items],
    configuracion: { ...d.configuracion, delivery: { ...cfg, precios } },
  };
  return aplicarEfectosPedido(base, pedido, items);
}

/** Entró la plata en Mercado Pago. Si no coincide con lo calculado, la diferencia es comisión. */
export function acreditarNoche(d: RicordoDataV2, pedidoId: string, monto: number, fecha: string): RicordoDataV2 {
  const p = d.pedidos.find((x) => x.id === pedidoId);
  if (!p?.delivery || monto <= 0 || monto > p.total || totalCobradoPedido(d, pedidoId) > 0) return d;
  return {
    ...d,
    pedidos: d.pedidos.map((x) => (x.id === pedidoId ? { ...x, delivery: { ...p.delivery!, comision: p.total - monto } } : x)),
    movimientos_financieros: [
      ...d.movimientos_financieros,
      {
        id: uid("MOVF"), fecha, tipo: "ingreso", concepto: `${p.delivery.app}: noche del ${p.fecha.split("-").reverse().slice(0, 2).join("/")}`, monto,
        metodo_pago: "Transferencia", origen_tipo: "venta_pedido", origen_id: pedidoId, estado: "confirmado",
      },
    ],
  };
}

export interface GustoDelivery {
  variante_id: string;
  nombre: string;
  cantidad: number;
  vendido: number;
  comision: number;
  costo: number;
  sin_costo: boolean;
  queda: number;
}

/** El mes por gusto: vendido, comisión repartida según el precio, costo y lo que queda. */
export function resumenDelivery(data: RicordoDataV2, noches: Pedido[]) {
  const porGusto = new Map<string, GustoDelivery>();
  for (const p of noches) {
    for (const i of data.pedido_items.filter((x) => x.pedido_id === p.id)) {
      const clave = i.producto_variante_id ?? i.nombre_historico;
      const g = porGusto.get(clave) ?? { variante_id: clave, nombre: i.nombre_historico.trim(), cantidad: 0, vendido: 0, comision: 0, costo: 0, sin_costo: false, queda: 0 };
      const costoUnidad = i.costo_unitario_historico ?? 0;
      g.cantidad += i.cantidad;
      g.vendido += i.subtotal;
      g.comision += p.total > 0 ? (comisionPedido(p) * i.subtotal) / p.total : 0;
      g.costo += costoUnidad * i.cantidad;
      if (costoUnidad <= 0) g.sin_costo = true;
      porGusto.set(clave, g);
    }
  }
  const gustos = [...porGusto.values()].map((g) => ({ ...g, comision: Math.round(g.comision), costo: Math.round(g.costo), queda: Math.round(g.vendido - g.comision - g.costo) })).sort((a, b) => b.cantidad - a.cantidad);
  const vendido = noches.reduce((a, p) => a + p.total, 0);
  const comision = noches.reduce((a, p) => a + comisionPedido(p), 0);
  return { gustos, vendido, comision, acreditan: vendido - comision, unidades: gustos.reduce((a, g) => a + g.cantidad, 0) };
}
