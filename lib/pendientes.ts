// Lo que está pendiente ahora: alimenta los números del menú y "¿Qué tengo que mirar hoy?" del
// Inicio, así los dos dicen siempre lo mismo.

import { calcularCuentasPorCobrar, insumosBajoMinimo } from "./calc-v2";
import { preciosPorRevisar } from "./precios-compras";
import { avisosRecompra } from "./recompra";
import { lotesParaMirar } from "./vencimientos";
import type { Pedido, RicordoDataV2 } from "./types-v2";

export interface Pendientes {
  /** Pedidos confirmados o en producción, del más viejo al más nuevo. */
  por_entregar: Pedido[];
  por_entregar_monto: number;
  /** De esos, los que tenían fecha anterior a hoy. */
  atrasados: Pedido[];
  por_cobrar: number;
  por_cobrar_monto: number;
  /** Clientes que recién pasaron su plazo sin comprar. */
  para_escribir: number;
  /** Clientes que hace mucho que no compran. */
  dormidos: number;
  insumos_bajos: number;
  precios_por_revisar: number;
  /** Cosas guardadas que ya vencieron o están por vencer. */
  vencidos: number;
  por_vencer: number;
}

export function calcularPendientes(data: RicordoDataV2, hoy: string): Pendientes {
  const por_entregar = data.pedidos
    .filter((p) => p.estado === "Confirmado" || p.estado === "Produccion")
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const cuentas = calcularCuentasPorCobrar(data, hoy);
  const avisos = avisosRecompra(data, hoy);
  const mirar = lotesParaMirar(data, hoy);
  const vencidos = mirar.filter((l) => l.estado === "vencido").length;
  const para_escribir = avisos.filter((a) => !a.dormido).length;
  return {
    por_entregar,
    por_entregar_monto: por_entregar.reduce((a, p) => a + p.total, 0),
    atrasados: por_entregar.filter((p) => p.fecha < hoy),
    por_cobrar: cuentas.length,
    por_cobrar_monto: cuentas.reduce((a, c) => a + c.saldo, 0),
    para_escribir,
    dormidos: avisos.length - para_escribir,
    insumos_bajos: insumosBajoMinimo(data).length,
    precios_por_revisar: preciosPorRevisar(data).filter((p) => p.productos.length > 0).length,
    vencidos,
    por_vencer: mirar.length - vencidos,
  };
}

/** Número que lleva cada ítem del menú (solo los que tienen algo pendiente). */
export function numerosDelMenu(p: Pendientes): Record<string, number> {
  return {
    pedidos: p.por_entregar.length,
    clientes: p.para_escribir,
    stock: p.insumos_bajos + p.vencidos + p.por_vencer,
    cobros: p.por_cobrar,
    productos: p.precios_por_revisar,
  };
}
