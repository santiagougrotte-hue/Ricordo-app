import React from "react";
import { Inicio } from "@/components/pages-v2/Inicio";
import { Caja, Clientes, Cobros, Compras, Delivery, Pedidos, Produccion, ProductosYPrecios, Resultados, Stock } from "@/components/pages-v2/secciones";
import { Configuracion } from "@/components/pages-v2/Configuracion";
import { MasOpciones } from "@/components/NavCelular";

export const PAGES: Record<string, React.ComponentType> = {
  inicio: Inicio,
  pedidos: Pedidos,
  delivery: Delivery,
  clientes: Clientes,
  produccion: Produccion,
  compras: Compras,
  stock: Stock,
  cobros: Cobros,
  caja: Caja,
  resultados: Resultados,
  productos: ProductosYPrecios,
  config: Configuracion,
  mas: MasOpciones,
};
