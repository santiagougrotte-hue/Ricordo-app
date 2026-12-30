import { Banknote, Bike, ChartColumn, ChefHat, House, Menu, Package, ReceiptText, Settings, ShoppingBag, Tag, Users, Wallet, type LucideIcon } from "lucide-react";

export interface NavItem {
  key: string;
  label: string;
  /** Qué hay adentro: se muestra en la pantalla "Más" del celular. */
  detalle: string;
  icon: LucideIcon;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

// El menú se ordena por lo que se está haciendo (vender, producir, mirar la plata) y lo de todos
// los días queda a un toque. Las pestañas de cada módulo están en components/pages-v2/secciones.tsx.
export const NAV: NavGroup[] = [
  { group: "", items: [{ key: "inicio", label: "Inicio", detalle: "Cómo viene el mes", icon: House }] },
  {
    group: "Vender",
    items: [
      { key: "pedidos", label: "Pedidos", detalle: "Pedidos y entregas", icon: ReceiptText },
      { key: "delivery", label: "Delivery", detalle: "Noches de Taccy", icon: Bike },
      { key: "clientes", label: "Clientes", detalle: "Contactos y a quién escribirle", icon: Users },
    ],
  },
  {
    group: "Producir",
    items: [
      { key: "produccion", label: "Producción", detalle: "Producción, planificación y rellenos", icon: ChefHat },
      { key: "compras", label: "Compras", detalle: "Compras, qué comprar y proveedores", icon: ShoppingBag },
      { key: "stock", label: "Stock", detalle: "Insumos, freezer y movimientos", icon: Package },
    ],
  },
  {
    group: "Plata",
    items: [
      { key: "cobros", label: "Cobros y pagos", detalle: "Por cobrar y por pagar", icon: Banknote },
      { key: "caja", label: "Caja y gastos", detalle: "Caja, movimientos y gastos", icon: Wallet },
      { key: "resultados", label: "Resultados", detalle: "Ganancia, costos fijos y fondos", icon: ChartColumn },
    ],
  },
  {
    group: "Negocio",
    items: [
      { key: "productos", label: "Productos y precios", detalle: "Recetas, márgenes, lista y simulador", icon: Tag },
      { key: "config", label: "Configuración", detalle: "Apariencia, parámetros y backup", icon: Settings },
    ],
  },
];

/** Barra de abajo en el celular: lo más usado y "Más" con todo el resto. */
export const NAV_CELULAR: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "inicio", label: "Inicio", icon: House },
  { key: "pedidos", label: "Pedidos", icon: ReceiptText },
  { key: "stock", label: "Stock", icon: Package },
  { key: "cobros", label: "Cobros", icon: Banknote },
  { key: "mas", label: "Más", icon: Menu },
];

export const NAV_LABELS: Record<string, string> = {
  ...Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.key, i.label]))),
  mas: "Todo Ricordo",
};

export const NAV_GROUPS: Record<string, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.key, g.group])));

export const DEFAULT_PAGE = "inicio";

// Rutas del menú anterior (links guardados, accesos desde otras pantallas): módulo viejo → pestaña
// vieja → dónde quedó. "" es el módulo sin pestaña.
const RUTAS_ANTERIORES: Record<string, Record<string, [string, string?]>> = {
  ventas: {
    "": ["pedidos"],
    delivery: ["delivery"],
    clientes: ["clientes"],
    recompra: ["clientes", "recompra"],
    precios: ["productos", "precios"],
    entregas: ["pedidos", "entregas"],
    analitica: ["resultados", "analitica"],
  },
  inventario: {
    "": ["stock"],
    productos_terminados: ["stock", "productos_terminados"],
    movimientos: ["stock", "movimientos"],
    alertas: ["stock", "alertas"],
  },
  operaciones: {
    "": ["compras"],
    proveedores: ["compras", "proveedores"],
    rellenos: ["produccion", "rellenos"],
    produccion: ["produccion"],
    planificacion: ["produccion", "planificacion"],
  },
  finanzas: {
    "": ["resultados"],
    eerr: ["resultados", "eerr"],
    costos: ["resultados", "costos"],
    fondos: ["resultados", "fondos"],
    local: ["resultados", "local"],
    tesoreria: ["caja"],
  },
};

/** Módulo y pestaña a abrir; null si la ruta no existe. */
export function resolverRuta(key: string, tab?: string): { page: string; tab?: string } | null {
  const anterior = RUTAS_ANTERIORES[key];
  if (anterior) {
    const [page, destino] = anterior[tab ?? ""] ?? anterior[""];
    return { page, tab: destino };
  }
  return NAV_LABELS[key] ? { page: key, tab: tab || undefined } : null;
}
