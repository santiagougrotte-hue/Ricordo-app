"use client";

// Los módulos del menú: qué pestañas tiene cada uno. Las pantallas siguen siendo las de siempre
// (Ventas, Operaciones, Finanzas…); acá solo se dice dónde aparece cada una.

import React, { useMemo } from "react";
import { FilterTabs, PageHeader, Button } from "@/components/ui";
import { useRouter } from "@/lib/nav-context";
import { useStoreV2 } from "@/lib/store-v2";
import { sumarDias } from "@/lib/calc-v2";
import { rankingProductos, proximoJueves } from "@/lib/tablero";
import { planSemanal } from "@/lib/planificacion";
import { hoyIso } from "@/lib/use-pendientes";
import { DeliveryTab } from "@/components/delivery";
import { FondosTab } from "@/components/fondos";
import { CostosGastosTab, EerrMensualTab, EscenarioLocalTab } from "@/components/negocio";
import { PlanificacionTab } from "@/components/planificacion";
import { CosteoNuevoTab, MargenesObjetivoTab, MatrizBcgTab } from "@/components/productos-extra";
import { VencimientosTab } from "@/components/vencimientos";
import { RecompraTab } from "@/components/recompra";
import { CajaTab } from "@/components/caja";
import { CompraJueves, MargenesPanel } from "@/components/tablero";
import { ViajeDeCompra } from "@/components/ViajeDeCompra";
import { AnaliticaVentasTab } from "./AnaliticaVentas";
import { ClientesTab, EntregasTab, ListaPreciosTab, PedidosTab } from "./Ventas";
import { AvisoPrecios, ProductosTab, SimuladorPrecios } from "./Productos";
import { AlertasStockTab, MateriasPrimasTab, MovimientosTab, ProductosTerminadosTab } from "./Inventario";
import { ComprasTab, ProduccionTab, ProveedoresTab, RellenosTab } from "./Operaciones";
import { CuentasPorCobrarTab, CuentasPorPagarTab, FlujoCajaTab, GastosTab, IngresosEgresosTab } from "./Finanzas";
import { ResumenDelMes } from "./ResumenDelMes";

interface Pestana {
  value: string;
  label: string;
  Contenido: React.ComponentType;
}

function seccion({ titulo, bajada, pestanas, Accion, Aviso }: { titulo: string; bajada: string; pestanas: Pestana[]; Accion?: React.ComponentType; Aviso?: React.ComponentType }) {
  return function Seccion() {
    const { page, tab, go } = useRouter();
    const actual = pestanas.find((p) => p.value === tab) ?? pestanas[0];
    return (
      <div>
        <PageHeader title={titulo} sub={bajada} right={Accion && <Accion />} />
        {Aviso && <Aviso />}
        {pestanas.length > 1 && <FilterTabs value={actual.value} onChange={(v) => go(page, v)} options={pestanas} />}
        <actual.Contenido key={actual.value} />
      </div>
    );
  };
}

function QueComprar() {
  const { data } = useStoreV2();
  const { go } = useRouter();
  const plan = useMemo(() => planSemanal(data, proximoJueves(hoyIso())), [data]);
  return <CompraJueves plan={plan} onAjustar={() => go("produccion", "planificacion")} />;
}

function Margenes() {
  const { data } = useStoreV2();
  const ranking = useMemo(() => rankingProductos(data, sumarDias(hoyIso(), -90), hoyIso()), [data]);
  return (
    <div className="space-y-5">
      <MargenesPanel ranking={ranking} />
      <MargenesObjetivoTab />
    </div>
  );
}

function VerCobros() {
  const { go } = useRouter();
  return (
    <Button variant="ghost" onClick={() => go("cobros")}>
      Ver lo que falta cobrar
    </Button>
  );
}

export const Pedidos = seccion({
  titulo: "Pedidos",
  bajada: "Lo que te encargaron y lo que falta entregar",
  Accion: VerCobros,
  pestanas: [
    { value: "pedidos", label: "Pedidos", Contenido: PedidosTab },
    { value: "entregas", label: "Entregas", Contenido: EntregasTab },
  ],
});

export const Delivery = seccion({
  titulo: "Delivery",
  bajada: "Las noches de Taccy y lo que te deposita Mercado Pago",
  pestanas: [{ value: "delivery", label: "Delivery", Contenido: DeliveryTab }],
});

export const Clientes = seccion({
  titulo: "Clientes",
  bajada: "Contactos y a quién conviene escribirle",
  pestanas: [
    { value: "clientes", label: "Clientes", Contenido: ClientesTab },
    { value: "recompra", label: "Para escribirles", Contenido: RecompraTab },
  ],
});

export const Produccion = seccion({
  titulo: "Producción",
  bajada: "Qué hacer esta semana y qué hiciste",
  pestanas: [
    { value: "produccion", label: "Producción", Contenido: ProduccionTab },
    { value: "planificacion", label: "Planificación", Contenido: PlanificacionTab },
    { value: "rellenos", label: "Rellenos", Contenido: RellenosTab },
  ],
});

export const Compras = seccion({
  titulo: "Compras",
  bajada: "Qué comprar, qué compraste y a quién",
  Accion: ViajeDeCompra,
  pestanas: [
    { value: "compras", label: "Compras", Contenido: ComprasTab },
    { value: "que_comprar", label: "Qué comprar", Contenido: QueComprar },
    { value: "proveedores", label: "Proveedores", Contenido: ProveedoresTab },
  ],
});

export const Stock = seccion({
  titulo: "Stock",
  bajada: "Insumos, freezer y movimientos",
  pestanas: [
    { value: "materias_primas", label: "Materias primas", Contenido: MateriasPrimasTab },
    { value: "productos_terminados", label: "Productos terminados", Contenido: ProductosTerminadosTab },
    { value: "vencimientos", label: "Vencimientos", Contenido: VencimientosTab },
    { value: "movimientos", label: "Movimientos", Contenido: MovimientosTab },
    { value: "alertas", label: "Alertas de stock (IA)", Contenido: AlertasStockTab },
  ],
});

export const Cobros = seccion({
  titulo: "Cobros y pagos",
  bajada: "Lo que te deben y lo que debés",
  pestanas: [
    { value: "porcobrar", label: "Por cobrar", Contenido: CuentasPorCobrarTab },
    { value: "porpagar", label: "Por pagar", Contenido: CuentasPorPagarTab },
  ],
});

export const Caja = seccion({
  titulo: "Caja y gastos",
  bajada: "Cuánta plata hay y en qué se fue",
  pestanas: [
    { value: "caja", label: "Caja", Contenido: CajaTab },
    { value: "movimientos", label: "Movimientos", Contenido: IngresosEgresosTab },
    { value: "gastos", label: "Gastos", Contenido: GastosTab },
    { value: "flujo", label: "Flujo de caja", Contenido: FlujoCajaTab },
  ],
});

export const Resultados = seccion({
  titulo: "Resultados",
  bajada: "Cuánto deja el negocio y cómo se reparte",
  pestanas: [
    { value: "resumen", label: "Resumen", Contenido: ResumenDelMes },
    { value: "eerr", label: "Estado de resultados", Contenido: EerrMensualTab },
    { value: "costos", label: "Costos fijos y gastos", Contenido: CostosGastosTab },
    { value: "fondos", label: "Fondos", Contenido: FondosTab },
    { value: "analitica", label: "Analítica de ventas", Contenido: AnaliticaVentasTab },
    { value: "local", label: "Abrir un local", Contenido: EscenarioLocalTab },
  ],
});

export const ProductosYPrecios = seccion({
  titulo: "Productos y precios",
  bajada: "Recetas, márgenes y a cuánto vendés",
  Aviso: AvisoPrecios,
  pestanas: [
    { value: "productos", label: "Productos", Contenido: ProductosTab },
    { value: "costos", label: "Márgenes", Contenido: Margenes },
    { value: "precios", label: "Lista de precios", Contenido: ListaPreciosTab },
    { value: "simulador", label: "Simulador de precios", Contenido: SimuladorPrecios },
    { value: "nuevo", label: "Producto nuevo", Contenido: CosteoNuevoTab },
    { value: "bcg", label: "Matriz BCG", Contenido: MatrizBcgTab },
  ],
});
