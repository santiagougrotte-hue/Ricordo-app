// Esquema V2 de Ricordo — mismo documento único por negocio (una fila en Supabase, `app_state`),
// reordenado en forma normalizada (arrays de registros que se referencian por id, sin tablas
// Postgres reales). Reemplaza gradualmente `RicordoData` (./types.ts): ver `lib/migration/v2.ts`
// para el motor que transforma el esquema viejo a este, y el plan de refactor para el contexto
// completo de por qué (nombres duplicados que eran variantes de un solo producto, dos fuentes de
// receta desincronizadas, costos fijos/indirectos/operativos que eran la misma cosa clasificada
// distinto, saldos "de arrastre" sueltos por toda la app).

import type { Adjunto, Cliente, Proveedor } from "./types";

export type Canal = "Minorista" | "Mayorista";
export type EstadoPedido = "Confirmado" | "Produccion" | "Entregado" | "Cancelado";
export type TipoInsumo = "ingrediente" | "packaging";
export type EtapaReceta = "masa" | "relleno" | "salsa" | "terminacion" | "armado" | "packaging";
export type TipoInventarioMovimiento = "compra" | "produccion" | "consumo" | "venta" | "conteo" | "ajuste" | "merma";
/** Con qué se cobra o se paga. "Transferencia" es Mercado Pago (transferencia, QR, tarjeta). */
export type MedioPago = "Efectivo" | "Transferencia";

/** Santi contó la plata de verdad: cada caja arranca de acá. */
export interface ConteoCaja {
  id: string;
  fecha: string;
  /** Fecha y hora exactas, para ordenar dos conteos del mismo día. */
  hecho_el: string;
  efectivo: number;
  transferencia: number;
  /** Movimientos de ese mismo día que ya estaban cargados al contar (no se vuelven a sumar). */
  ya_incluidos: string[];
}

export type TipoMovimientoFinanciero = "ingreso" | "egreso" | "transferencia";
export type EstadoMovimientoFinanciero = "confirmado" | "pendiente";
export type OperacionAjusteReceta = "sumar" | "restar" | "reemplazar";
export type EstadoPagoCompra = "pagado" | "pendiente";
export type AmbitoCategoria = "producto" | "insumo" | "financiero";

/** Vocabulario controlado nuevo — reemplaza los strings libres de categoría que hoy tiene cada
 * entidad (Producto.categoria, Ingrediente.categoria, CostoFijo/CostoIndirecto/GastoOperativo
 * .categoria), unificados detrás de un id en vez de repetir el texto en cada registro. */
export interface Categoria {
  id: string;
  nombre: string;
  ambito: AmbitoCategoria;
  activo: boolean;
}

// --- Ventas -----------------------------------------------------------------------------------

/** Cabecera del pedido — antes cada línea de detalle duplicaba fecha/cliente/canal/método de
 * pago; ahora esos datos viven una sola vez por pedido. */
/** Lista fija de zonas de reparto (nombres exactos — la Sheet de reparto agrupa por estos mismos
 * textos, ver lib/resumen-sheets.ts). Un pedido sin zona cargada (viejo, o manual sin elegir una)
 * se agrupa bajo "Otro" en los reportes, nunca se inventa una zona. */
export const ZONAS_ENTREGA = [
  "Zona 1 - Cercana",
  "Zona 2 - Quilmes/Bernal/Wilde",
  "Zona 3 - CABA",
  "Zona 4 - La Plata/City Bell",
  "Viernes - Hudson/Platanos/Ranelagh",
  "Hurlingham",
  "Otro",
] as const;
export type ZonaEntrega = (typeof ZONAS_ENTREGA)[number];

export interface Pedido {
  id: string;
  fecha: string;
  cliente_id: string;
  estado: EstadoPedido;
  canal: Canal;
  metodo_pago?: string;
  descuento: number;
  /** Motivo de un descuento general del pedido (ej. "5% caja extra", "10% segunda compra") — texto
   * libre tal como lo manda la web de pedidos; no hay taxonomía fija. */
  motivo_descuento?: string;
  /** Zona de entrega (lista fija `ZONAS_ENTREGA`) — la decide la web de pedidos por código postal,
   * o se elige a mano en un pedido manual. Opcional: un pedido viejo sin esto no se inventa ninguna,
   * se agrupa como "Otro" en los reportes. */
  zona?: ZonaEntrega;
  /** "web" = creado por `crearPedidoDesdeWeb` (tienda online); "manual" = cargado a mano en la app.
   * Opcional: un pedido sin esto (de antes de este campo) se trata como "manual". */
  origen?: OrigenPedido;
  /** id del pedido en la web de pedidos (Supabase) — evita duplicar si la web lo manda dos veces.
   * Solo pedidos con `origen: "web"` lo tienen. */
  id_web?: string;
  /** Envío cobrado al cliente — forma parte de la venta (ventas netas), no es un costo. */
  costo_envio: number;
  /** Costo real del envío (combustible/logística) — puede ser distinto de `costo_envio`.
   * Opcional: si no está cargado, las pantallas de rentabilidad asumen `costo_envio` como
   * aproximación (mismo comportamiento que antes de que este campo existiera). Al entregar el
   * pedido (Ventas → Pedidos), si esto supera `costo_envio`, se genera un gasto por la diferencia
   * en "Costo Indirecto — Reparto" (una sola vez por pedido, se actualiza si se re-edita después
   * de entregado) — ver `sincronizarEgresoEnvio` en Ventas.tsx. */
  costo_real_envio?: number;
  /** Kilómetros del reparto — si se cargan y `costo_real_envio` está vacío, el formulario calcula
   * el costo real solo: km × consumo_100km ÷ 100 × litro_nafta + `peaje_envio`. */
  km_envio?: number;
  peaje_envio?: number;
  total: number;
  /** Fecha esperada de cobro (opcional) — permite calcular vencidas y proyectar caja. */
  fecha_vencimiento?: string;
  /** Estado de pago tal como lo reporta la web de pedidos al crear el pedido (ej. "pagado",
   * "pendiente") — informativo, independiente del cálculo propio de cobro de la app
   * (`estadoCobroPedido`, que mira `movimientos_financieros` reales vía Cuentas pendientes). */
  estado_pago?: string;
  notas?: string;
  adjunto?: Adjunto;
  /** Snapshot de la dirección de entrega tomado al confirmar el pedido — el cliente puede mudarse
   * después y el pedido histórico debe seguir mostrando dónde se entregó realmente en su momento,
   * nunca la dirección actual del cliente. */
  direccion_entrega_snapshot?: string;
  latitud_entrega?: number;
  longitud_entrega?: number;
  /** Saldo histórico cerrado a mano (Finanzas → Por cobrar → "Saldar históricos…") — ventas
   * anteriores al arranque del control de caja (`fecha_saldo_inicial_caja`) que ya se cobraron en
   * su momento pero nunca se registró el cobro. Cerrarlo NO genera un ingreso de caja (ya se cobró
   * de verdad, hace tiempo): solo saca el pedido de `calcularCuentasPorCobrar`, para no seguir
   * mostrando como "pendiente" una deuda que no existe. Reversible con "Deshacer". */
  saldo_historico?: boolean;
  saldado_el?: string;
  /** Código de cupón / tipo de descuento que mandó la web de pedidos (cliente frecuente, cupón
   * puntual, o cargado a mano) — informativo, para el reporte de descuentos del mes
   * (Ventas → Analítica y Exportar a Sheets → CUPONES_MES). No reemplaza a `motivo_descuento`
   * (texto libre): esto es la clave estructurada para agrupar. */
  cupon_codigo?: string;
  tipo_descuento?: TipoDescuento;
  /** Venta hecha por una app de delivery (Taccy): una carga por noche con lo vendido de cada gusto.
   * `total` es lo que pagaron los clientes; `comision` es lo que se quedan la app y Mercado Pago, así
   * que lo que hay para cobrar es `total - comision` (ver `aCobrarPedido` en lib/delivery.ts). */
  delivery?: VentaDelivery;
}

export interface VentaDelivery {
  app: string;
  /** Lo descontado en pesos. Arranca calculado y se corrige con lo que de verdad se acreditó. */
  comision: number;
}

/** Condiciones de la app de delivery y precio publicado ahí de cada variante. */
export interface ConfigDelivery {
  app: string;
  /** Porcentajes sin IVA: el IVA se suma aparte en el cálculo. */
  comision_pct: number;
  mercado_pago_pct: number;
  dias_acreditacion: number;
  precios: Record<string, number>;
}

export type TipoDescuento = "cupon" | "cliente_frecuente" | "manual";

export type OrigenPedido = "web" | "manual";

/** Línea de un pedido. `producto_variante_id` puede ser null si la línea vieja no matcheaba
 * ningún producto vigente al migrar (queda marcada en `datos_pendientes_revision`, nunca se
 * inventa una referencia). `nombre_historico`/`precio_unitario` se preservan tal como estaban en
 * el momento de la venta aunque el producto cambie de nombre o precio después. */
export interface PedidoItem {
  id: string;
  pedido_id: string;
  producto_variante_id: string | null;
  nombre_historico: string;
  cantidad: number;
  precio_unitario: number;
  descuento: number;
  subtotal: number;
  /** Costo de 1 unidad (materia prima + packaging, sin mano de obra) de la variante en el momento
   * de la venta — congelado al guardar el pedido (ver Ventas → Pedidos). Si no está cargado (ítems
   * viejos, de antes de que existiera este campo) el CMV lo recalcula en vivo con el costo ACTUAL
   * de la receta, como se hacía antes — nunca se inventa un valor para completar este campo
   * después del hecho. */
  costo_unitario_historico?: number;
  /** Mano de obra de 1 unidad de la variante en el momento de la venta — mismo criterio que
   * `costo_unitario_historico`: congelado al guardar, con fallback al cálculo en vivo
   * (`costoManoDeObraVariante`) si el ítem no lo tiene. */
  mano_obra_unitaria_historica?: number;
}

// --- Productos --------------------------------------------------------------------------------

/** Producto base (el "sabor"/familia) — dueño de la receta compartida. Reemplaza el uso de
 * `Producto.id === Producto.id_base` del esquema viejo como forma implícita de marcar "soy la
 * base de mi familia". */
export type LineaProducto = "Pasta" | "Salsa" | "Pizza" | "Lasaña";

export interface Producto {
  id: string;
  nombre: string;
  categoria_id?: string;
  /** Clasificación comercial amplia, separada de `categoria_id` (que es libre/por sabor) — para
   * agrupar el catálogo en el "Resumen para Sheets" y en reportes similares. La migración v2→v3
   * (`migrarV2aV3`) le pone un valor a todo producto que todavía no lo tenía (`PROD-14` → Salsa, el
   * resto → Pasta) y el formulario de producto no deja un valor en blanco — opcional acá solo para
   * tolerar un documento viejo que todavía no pasó por esa migración. */
  linea?: LineaProducto;
  activo: boolean;
  foto?: Adjunto;
  /** Gramos de relleno cocido que lleva armar 1 unidad de ESTE gusto — pisa, solo para este
   * producto, el valor general de `configuracion.gramos_relleno_por_unidad` (distintos rellenos
   * rinden distinto). Sin cargar, sigue usando el general. */
  gramos_relleno_por_unidad?: number;
}

/** Presentación comercial de un producto base — antes era "otro Producto más" con su propia
 * receta que se desincronizaba de las demás variantes; ahora solo guarda cómo difiere del
 * envase/canal, y hereda la receta de `producto_id` vía `recetas`/`receta_items` +
 * `ajustes_receta_variante`. */
/** Qué representa una unidad de venta de esta variante — usado por Analítica de Ventas para
 * saber qué contar como "caja" (ej. no sumar salsa/complementos como si fueran cajas de pasta).
 * Sin cargar (`undefined`), se asume "caja": el catálogo real de Ricordo es mayoritariamente cajas
 * de pasta, así que ese es el default seguro para no forzar una carga manual sobre todo lo que ya
 * existe — se corrige puntualmente en las variantes que no lo son. */
export type TipoUnidadVenta = "caja" | "unidad" | "pote" | "bolsa" | "otro";

export interface ProductoVariante {
  id: string;
  producto_id: string;
  nombre: string;
  canal?: Canal;
  presentacion?: string;
  incluye_salsa?: boolean;
  unidades_por_paquete?: number;
  precio_venta: number;
  activo: boolean;
  gramos_masa_por_caja?: number;
  tipo_unidad_venta?: TipoUnidadVenta;
}

// --- Recetas ------------------------------------------------------------------------------------

/** Una sola receta por producto base — reemplaza la coexistencia de `receta_masa_unidad` /
 * `receta_relleno_unidad` (modelo nuevo) y `RecetaLinea` por producto (modelo viejo) como dos
 * fuentes que podían contradecirse. */
export interface Receta {
  id: string;
  producto_id: string;
  nombre: string;
  rendimiento?: number;
  unidad_rendimiento?: string;
  activa: boolean;
  /** Minutos de mano de obra para producir 1 unidad individual (mismo criterio que masa/relleno:
   * si la receta es compartida, escala × unidades_por_paquete de cada variante; si es una receta
   * propia/standalone de una variante vieja no migrada, el valor ya representa el total de esa
   * presentación y no vuelve a escalar). Se convierte a costo con configuracion.costo_mano_obra_hora. */
  minutos_por_unidad?: number;
  /** Marca explícita de que este producto no lleva mano de obra a propósito (ej. una salsa que
   * solo se envasa) — apaga el aviso de "sin mano de obra" (Productos y Exportar a Sheets) sin
   * necesidad de cargar minutos falsos solo para que el aviso desaparezca. */
  sin_mano_obra_ok?: boolean;
  /** Receta "guardada": mientras esté en true, Productos no deja agregar, quitar ni editar
   * insumos de la receta base (`receta_items`) ni de los ajustes por variante
   * (`ajustes_receta_variante`) de este producto — hay que desbloquearla primero a propósito. */
  bloqueada?: boolean;
}

export interface RecetaItem {
  id: string;
  receta_id: string;
  insumo_id: string;
  etapa: EtapaReceta;
  cantidad: number;
  unidad?: string;
}

/** Override puntual de una variante sobre la receta heredada del producto base — reemplaza
 * `ExcepcionLinea` (que reemplaza la cantidad calculada de esa línea). `operacion: "reemplazar"`
 * es el caso de uso principal (equivalente a la excepción vieja); "sumar"/"restar" quedan
 * disponibles para ajustes aditivos que hoy no existen pero el nuevo modelo ya soporta sin
 * cambios de esquema. */
export interface AjusteRecetaVariante {
  id: string;
  variante_id: string;
  insumo_id: string;
  operacion: OperacionAjusteReceta;
  cantidad: number;
  etapa?: EtapaReceta;
}

/** Complementos (ej. una porción de salsa de OTRO producto base, con su propia cantidad,
 * independiente de `unidades_por_paquete`) no son un ajuste a nivel insumo — apuntan a la receta
 * completa de otro producto. Se modelan aparte de `AjusteRecetaVariante` (que es insumo a
 * insumo) para no forzar una relación producto→insumo donde no la hay. Decisión de diseño, no de
 * negocio: no estaba explícito en el pedido original, se agrega para no perder este caso. */
export interface ComplementoVariante {
  id: string;
  variante_id: string;
  producto_id: string;
  cantidad: number;
}

// --- Insumos / Inventario ------------------------------------------------------------------------

/** Fusión de Ingrediente + Packaging — mismo campo de precio (precio_actual, con historial en
 * `historial_precios`), distinguidos por `tipo`. */
export interface Insumo {
  id: string;
  nombre: string;
  tipo: TipoInsumo;
  categoria_id?: string;
  unidad: string;
  precio_actual: number;
  controla_stock: boolean;
  stock_minimo?: number;
  /** Solo aplica a insumos comprados por unidad que pesan (ej. huevo) — igual que en el esquema
   * viejo, usado por Planificación para escalar por peso. */
  peso_unitario_g?: number;
  activo: boolean;
  /** Último ítem de compra cuyo precio ya se tuvo en cuenta (aplicado o descartado) para el costeo. */
  precio_revisado?: string;
}

/** Libro único de movimientos de inventario — el stock de cualquier insumo o producto terminado
 * se calcula sumando estos movimientos, nunca se guarda como saldo aparte. Un ajuste manual es
 * un movimiento tipo "ajuste", auditable, no un número suelto tipo `stock_manual`. */
export interface InventarioMovimiento {
  id: string;
  fecha: string;
  tipo: TipoInventarioMovimiento;
  /** Qué operación generó este movimiento (compra, produccion, pedido, conteo, manual) — junto
   * con `origen_id` da trazabilidad completa hacia el registro que lo originó. */
  origen_tipo?: string;
  origen_id?: string;
  item_tipo: TipoItemStock;
  item_id: string;
  /** Signo: positivo entra al stock, negativo sale. */
  cantidad: number;
  unidad?: string;
  notas?: string;
  /** Si item_tipo === "preparacion": a qué lote pertenece este movimiento (el que lo generó, o
   * uno de consumo/merma/ajuste posterior) — permite saber cuánto queda de CADA lote, no solo el
   * total de la preparación. */
  lote_id?: string;
}

export interface HistorialPrecio {
  id: string;
  insumo_id: string;
  fecha: string;
  precio: number;
  unidad?: string;
  origen_tipo?: string;
  origen_id?: string;
}

// --- Operaciones: Compras / Proveedores / Producción --------------------------------------------

export interface CompraItem {
  id: string;
  compra_id: string;
  insumo_id: string;
  cantidad: number;
  unidad?: string;
  precio_unitario: number;
  subtotal: number;
}

export interface Compra {
  id: string;
  fecha: string;
  proveedor_id: string;
  descripcion?: string;
  estado_pago: EstadoPagoCompra;
  metodo_pago?: string;
  total: number;
  /** Fecha esperada de pago (opcional) — permite calcular vencidas y proyectar caja. */
  fecha_vencimiento?: string;
  notas?: string;
  adjunto?: Adjunto;
  /** Mismo mecanismo que `Pedido.saldo_historico` — compras anteriores al corte de caja que ya se
   * pagaron en su momento pero nunca se registró el pago. Ver `calcularCuentasPorPagar`. */
  saldo_historico?: boolean;
  saldado_el?: string;
}

export interface Produccion {
  id: string;
  producto_variante_id: string;
  cantidad: number;
  fecha: string;
  notas?: string;
  /** Gusto producido (stock de terminados por gusto). Las producciones nuevas se cargan por gusto
   * en cajas de 12; `producto_variante_id` queda apuntando a la presentación de 12 de ese gusto. */
  producto_id?: string;
  /** Kilos de relleno cocido que usó esta tanda de armado (cajas × unidades × gramos por unidad) —
   * se descuenta de los rellenos cocidos cargados en Operaciones → Rellenos. Sin cargar en
   * producciones de antes de existir el control de rellenos. */
  kg_relleno?: number;
}

/** Tanda de relleno cocido (se hace una vez por mes): se pesa al terminar y se carga en kilos. Los
 * ingredientes del relleno no llevan stock propio — este es el único control del relleno. Lo que
 * queda disponible = kilos cargados − kilos usados por las producciones (`Produccion.kg_relleno`). */
export interface RellenoCocido {
  id: string;
  fecha: string;
  producto_id: string;
  kg: number;
  notas?: string;
}

// --- Finanzas -------------------------------------------------------------------------------------

/** Unifica caja_movimientos, transferencias_internas, costos_fijos, costos_indirectos y
 * gastos_operativos: todos son, en el fondo, un movimiento de plata con tipo + categoría, no
 * módulos de datos separados. Un costo fijo recurrente se migra a un movimiento por cada mes en
 * que estuvo activo (ver `lib/migration/v2.ts`), no a un registro "vivo" que se recalcula. */
export interface MovimientoFinanciero {
  id: string;
  fecha: string;
  tipo: TipoMovimientoFinanciero;
  categoria_id?: string;
  concepto: string;
  monto: number;
  metodo_pago?: string;
  /** Solo tienen sentido para tipo "transferencia" (entre cuentas propias). */
  cuenta_origen_id?: string;
  cuenta_destino_id?: string;
  origen_tipo?: string;
  origen_id?: string;
  estado: EstadoMovimientoFinanciero;
  notas?: string;
}

// --- Configuración ---------------------------------------------------------------------------------

export interface ConfiguracionEnvios {
  litro_nafta: number;
  consumo_100km: number;
  margen_gratis: number;
  margen_fijo: number;
  margen_exacto: number;
  precio_envio_fijo: number;
}

/** Agrupa todo lo que hoy vive disperso como campos sueltos de nivel superior: umbrales, saldos
 * "de arrastre" (renombrados a "saldo_inicial_*" — mismo valor, nombre que no sugiere que se
 * recalculan solos) y config de envíos. */
export interface Configuracion {
  envios: ConfiguracionEnvios;
  umbral_dias_mayorista_riesgo: number;
  umbral_compras_consumo_amber: number;
  umbral_compras_consumo_red: number;
  umbral_stock_bajo_producto: number;
  /** Alícuota de Impuesto a las Ganancias (%) usada por el Estado de Resultados con la estructura
   * pedida (Ventas/CMV/R.bruto/Gastos adm.comerc./Amortizaciones/Intereses/IIGG/Resultado neto) —
   * configurable porque la alícuota real puede cambiar, nunca se hardcodea el número dentro del
   * cálculo. */
  alicuota_iigg: number;
  /** Costo de mano de obra por hora — se usa en el costeo de productos (Receta.minutos_por_unidad)
   * para calcular un costo de mano de obra por variante, además de insumos/packaging. Default 0:
   * nunca se inventa un valor, hasta que se cargue explícitamente no suma nada al costeo. */
  costo_mano_obra_hora: number;
  /** `id` de la `ProductoVariante` que representa un frasco de salsa adicional en ventas
   * Mayorista (Ventas → Pedidos, sección Productos) — nunca se busca por nombre ni se hardcodea
   * un precio: el campo "Salsa" de la fila solo aparece cuando esto está configurado, y usa
   * siempre el `precio_venta` real de la variante elegida acá. */
  variante_salsa_adicional_id?: string;
  /** Gramos de relleno cocido por unidad de pasta (default 13 g → 156 g por caja de 12) — convierte
   * los kilos de relleno cargados en cajas disponibles. */
  gramos_relleno_por_unidad?: number;
  /** Días de vida útil cambiados a mano, por `tipo:id` (ver `vidaUtil`). */
  vida_util?: Record<string, VidaUtil>;
  saldo_inicial_cmv: number;
  saldo_inicial_compras: number;
  fecha_corte_cmv: string | null;
  fecha_corte_compras: string | null;
  saldo_inicial_caja: number;
  /** Fecha desde la que `saldo_inicial_caja` es el punto de partida real del saldo de caja — los
   * movimientos financieros anteriores a esta fecha quedan como histórico puro y no suman/restan
   * al saldo calculado (ver `saldoCaja`/`saldoCajaAlFecha`). `null`/sin cargar = sin corte, se
   * suma todo el historial como antes (comportamiento previo a este campo). */
  fecha_saldo_inicial_caja: string | null;
  efectivo_en_mano: number;
  /** Conteos de la plata real, en efectivo y en Mercado Pago (Finanzas → Tesorería → Caja). */
  conteos_caja?: ConteoCaja[];
  /** `id` de pedido_item confirmados en la conciliación de Caja como intencionalmente sin cobrar. */
  conciliacion_ignorados: string[];
  apariencia: ConfiguracionApariencia;
  /** Datos que se cargan a mano en Operaciones → Planificación (antes en las planillas de Sheets).
   * Claves `${mes}:${productoId}` (mes = "AAAA-MM") o `${semana}:${productoId}` (semana = fecha del
   * jueves, "AAAA-MM-DD"). Opcional: sin cargar, todo usa la sugerencia calculada. */
  plan_compras?: PlanCompras;
  /** Fondos de reinversión (maquinaria, alimentado por las amortizaciones) y de seguridad, con
   * los préstamos internos que se toman de ellos — antes en las pestañas SALDOS/FONDOS. */
  fondos?: ConfigFondos;
  /** Parámetros del negocio, costos fijos ítem por ítem, gastos anotados, escenario del local y
   * fichas de costeo — antes en PARAMETROS, COSTOS_FIJOS, GASTOS, ESCENARIO_LOCAL y COSTEO_NUEVOS. */
  negocio?: ConfigNegocio;
  /** Ventas por app de delivery (Ventas → Delivery). Sin cargar, usa las condiciones de Taccy. */
  delivery?: ConfigDelivery;
}

export interface ItemCostoFijo {
  id: string;
  nombre: string;
  categoria: string;
  /** Monto mensual en el taller en casa (estructura actual) y proyectado para el local. */
  monto_casa: number;
  monto_local: number;
  /** Las amortizaciones se separan en el fondo de reinversión; el resto se paga de la cuenta de costos fijos. */
  se_paga_desde: "costos_fijos" | "reinversion";
  nota?: string;
  /** Si está, el costo se paga en dólares y los montos en pesos se recalculan solos con la cotización. */
  monto_usd?: number;
}

export type TipoDolar = "tarjeta" | "oficial";
export interface CotizacionDolar {
  tipo: TipoDolar;
  valor: number;
  consultado_el: string;
}

export interface GastoAnotado {
  id: string;
  fecha: string;
  concepto: string;
  categoria: string;
  monto: number;
  /** "bolsillo": lo pagaste vos y el negocio te lo debe hasta `reintegrado_el`. */
  con: "caja" | "bolsillo";
  reintegrado_el?: string;
  /** Con qué salió la plata del negocio. Sin cargar (gastos viejos) = no se descuenta de la caja. */
  medio?: MedioPago;
}

export interface FichaCosteo {
  id: string;
  nombre: string;
  rinde: number;
  minutos_mano_obra: number;
  energia: number;
  lineas: { id: string; insumo: string; cantidad: number; unidad: string; precio: number; tipo: "Masa" | "Relleno" | "Armado" | "Packaging" }[];
}

export interface ConfigNegocio {
  sueldo_objetivo: number;
  margen_objetivo_minorista: number;
  margen_objetivo_mayorista: number;
  /** % que se suma a la proyección de venta al planificar compras y rellenos. */
  colchon_pct: number;
  saldo_cuenta_costos_fijos: number;
  costos_fijos: ItemCostoFijo[];
  /** "AAAA-MM:itemId" → fecha en que se pagó ese costo fijo ese mes. */
  pagos_costos_fijos: Record<string, string>;
  /** Misma clave: con qué se pagó, cuánto y qué era, tal como estaba ese día. */
  pagos_costos_fijos_detalle?: Record<string, { medio: MedioPago; monto: number; nombre: string }>;
  gastos: GastoAnotado[];
  /** Con qué dólar se pasan a pesos los costos en US$ (por defecto, tarjeta) y la última cotización. */
  tipo_dolar?: TipoDolar;
  dolar?: CotizacionDolar;
  escenario: {
    capacidad_casa: number;
    capacidad_local: number;
    cajas_esperadas_local: number;
    inversion: { id: string; concepto: string; monto: number }[];
  };
  costeos: FichaCosteo[];
}

export type FondoId = "reinversion" | "seguridad";

export interface MovimientoFondo {
  id: string;
  fecha: string;
  fondo: FondoId;
  /** aporte: entra plata (ganancia del mes, amortizaciones). uso: sale y no vuelve (una máquina,
   * cubrir una pérdida). prestamo: sale para algo del negocio (compras) y se devuelve. */
  tipo: "aporte" | "uso" | "prestamo";
  monto: number;
  concepto: string;
  /** Mes ("AAAA-MM") del que sale un aporte o la cobertura de una pérdida — evita registrarlo dos veces. */
  mes_origen?: string;
  /** Solo préstamos: fecha en que se devolvió. Sin fecha = todavía se debe. */
  devuelto_el?: string;
  /** Lo devolvió la app sola porque el CMV ya tenía la plata, y falta pasarla de verdad de cuenta. */
  falta_mover?: boolean;
  /** Se deshizo una devolución automática: este préstamo se devuelve solo a mano. */
  solo_a_mano?: boolean;
}

export interface ConfigFondos {
  /** % del resultado positivo del mes que va a cada fondo (suman 100). */
  pct_reinversion: number;
  pct_seguridad: number;
  /** Amortizaciones que se separan todos los meses para reponer equipos (van a reinversión). */
  amortizacion_mensual: number;
  /** Plata que tiene que quedar siempre en CMV después de devolver un préstamo (por defecto, 0). */
  minimo_cmv?: number;
  /** Meta del fondo de seguridad, en meses de costos fijos. */
  meses_meta_seguridad: number;
  /** Meta del fondo de reinversión (ej. la inversión para abrir el local). */
  meta_reinversion: number;
  /** Desde qué fecha se llevan los fondos en la app, y con qué saldo arrancaba cada uno. */
  fecha_inicio: string;
  saldo_inicial_reinversion: number;
  saldo_inicial_seguridad: number;
  movimientos: MovimientoFondo[];
}

export interface PlanCompras {
  /** Ajuste % sobre la proyección sugerida de un gusto en un mes ("2026-11:PROD-01" → 10). */
  ajuste_pct?: Record<string, number>;
  /** Proyección manual que pisa la sugerida, en cajas de referencia. */
  proyeccion_manual?: Record<string, number>;
  /** Cajas a armar en una semana que pisan la sugerencia ("2026-11-19:PROD-01" → 4). */
  cajas_semana?: Record<string, number>;
  /** Ingredientes de relleno que ya hay en casa al planificar un mes ("2026-11:ING-001" → 1.5). */
  relleno_en_casa?: Record<string, number>;
}

export type Tema = "oscuro" | "claro" | "sistema";

/** Personalización de apariencia (Sección 34) — solo cambia tema y color de acento, nunca los
 * colores semánticos (verde=correcto, rojo=error/crítico, naranja/amarillo=atención), que viven
 * aparte en app/globals.css y no se tocan desde acá. */
export interface ConfiguracionApariencia {
  tema: Tema;
  /** id de un preset de PRESETS_ACENTO (lib/tema.ts), o "personalizado" si `acento_hex` fue
   * elegido a mano con el selector de color. */
  acento_preset: string;
  acento_hex: string;
  /** true cuando la persona eligió la apariencia a mano (ver aparienciaEfectiva en lib/tema.ts). */
  elegida?: boolean;
}

// --- Pendientes de revisión / legacy -----------------------------------------------------------

export type EstadoRevisionItem = "pendiente" | "resuelto" | "ignorado";

/** Cualquier dato que la migración no pudo resolver con certeza — nunca se corrige ni se
 * inventa un valor, se deja acá con el motivo para revisión humana. Sin `estado` (dato migrado
 * antes de esta pantalla) se trata como "pendiente". */
export interface RevisionItem {
  id: string;
  seccion: string;
  entidad_id?: string;
  motivo: string;
  detalle?: Record<string, unknown>;
  estado?: EstadoRevisionItem;
  /** Quién y cuándo lo resolvió o lo ignoró — nunca se sobreescribe solo, queda como registro. */
  resuelto_por?: string;
  resuelto_en?: string;
  /** Obligatoria para "ignorado" (justificación de por qué no hace falta corregirlo); opcional
   * para "resuelto" (qué se corrigió y dónde, ya que la corrección real pasa en la pantalla del
   * dato — Ventas, Productos, etc. — no acá). */
  nota_resolucion?: string;
}

// --- Stock reservado -------------------------------------------------------------------------
/** "producto": el stock de un producto terminado es UN SOLO pool por sabor/producto base
 * (`item_id` = `Producto.id`), compartido entre todas sus variantes/canales/tamaños de caja —
 * nunca se trackea por separado "Calabaza mayorista 12u" vs. "Calabaza minorista 10u". La
 * cantidad siempre está en unidades sueltas (no "cajas de tal presentación"): cada movimiento que
 * la toca convierte cajas × unidades_por_paquete de la variante involucrada antes de guardarlo
 * (ver conStockPorProducto en lib/migration/v3.ts para el dato histórico, y Operaciones.tsx/
 * Ventas.tsx para los movimientos nuevos). */
export type TipoItemStock = "insumo" | "producto";

export type EstadoReserva = "activa" | "liberada" | "consumida";

/** Cantidad de un ítem de stock comprometida para un pedido, SIN descontarla todavía del stock
 * físico — `calcularStockDisponible` = físico − reservas activas. Cancelar lo que la originó
 * libera la reserva (nunca se borra, queda como registro); confirmarlo la marca consumida (y ahí
 * sí se genera el movimiento de stock real, una sola vez). */
export interface Reserva {
  id: string;
  item_tipo: TipoItemStock;
  item_id: string;
  cantidad: number;
  origen_tipo: "pedido";
  origen_id: string;
  estado: EstadoReserva;
  fecha: string;
}

export type Guardado = "heladera" | "freezer" | "alacena";
export type TipoLote = "insumo" | "relleno" | "producto";
/** Días que aguanta algo desde que se abre, se embolsa o se cocina. Sin número = no aplica. */
export interface VidaUtil {
  heladera?: number;
  freezer?: number;
}
/** Algo guardado con fecha (ver `lib/vencimientos.ts`). La cantidad va en la unidad del insumo, en
 * kilos para el relleno y en cajas (o unidades sueltas) para el producto terminado. */
export interface LoteVencimiento {
  id: string;
  item_tipo: TipoLote;
  item_id: string;
  cantidad: number;
  guardado: Guardado;
  desde: string;
  vence?: string;
  origen?: "envase" | "teorico";
  /** Compra, tanda de relleno o producción de la que salió. */
  origen_id?: string;
  baja?: { fecha: string; motivo: "usado" | "tirado"; cantidad: number };
}

export interface RicordoDataV2 {
  categorias: Categoria[];
  clientes: Cliente[];
  pedidos: Pedido[];
  pedido_items: PedidoItem[];
  productos: Producto[];
  producto_variantes: ProductoVariante[];
  recetas: Receta[];
  receta_items: RecetaItem[];
  ajustes_receta_variante: AjusteRecetaVariante[];
  complementos_variante: ComplementoVariante[];
  insumos: Insumo[];
  inventario_movimientos: InventarioMovimiento[];
  historial_precios: HistorialPrecio[];
  compras: Compra[];
  compra_items: CompraItem[];
  proveedores: Proveedor[];
  produccion: Produccion[];
  reservas: Reserva[];
  movimientos_financieros: MovimientoFinanciero[];
  /** Opcional: documentos anteriores a este campo no lo tienen — leer siempre con `?? []`. */
  rellenos_cocidos?: RellenoCocido[];
  /** Opcional por lo mismo que `rellenos_cocidos`. */
  lotes_vencimiento?: LoteVencimiento[];
  configuracion: Configuracion;
  datos_pendientes_revision: RevisionItem[];
  /** Todo lo que no es seguro descartar pero tampoco tiene un lugar claro en el esquema nuevo
   * (af_elasticidades, af_cap_trabajo, af_payback_items, ia_log, pulso,
   * borrador_compra_pendiente) — se preserva tal cual si tenía datos al momento de migrar. */
  legacy: Record<string, unknown>;
}

/** `desde_version` dice de dónde vino la migración que produjo este documento: `0` = no hubo
 * migración, se sembró vacío/desde el seed. Solo se reescribe cuando efectivamente se migra algo —
 * nunca en cada carga (ver `lib/store-v2.tsx`, `migrarDocumentoAV3`). */
export interface RicordoDocument {
  schema_version: 3;
  metadata: { migrado_en: string; desde_version: 0 | 1 | 2 };
  data: RicordoDataV2;
}

export function emptyDataV2(): RicordoDataV2 {
  return {
    categorias: [],
    clientes: [],
    pedidos: [],
    pedido_items: [],
    productos: [],
    producto_variantes: [],
    recetas: [],
    receta_items: [],
    ajustes_receta_variante: [],
    complementos_variante: [],
    insumos: [],
    inventario_movimientos: [],
    historial_precios: [],
    compras: [],
    compra_items: [],
    proveedores: [],
    produccion: [],
    reservas: [],
    movimientos_financieros: [],
    rellenos_cocidos: [],
    configuracion: {
      envios: {
        litro_nafta: 1200,
        consumo_100km: 7,
        margen_gratis: 65,
        margen_fijo: 60,
        margen_exacto: 55,
        precio_envio_fijo: 2000,
      },
      umbral_dias_mayorista_riesgo: 45,
      umbral_compras_consumo_amber: 20,
      umbral_compras_consumo_red: 40,
      umbral_stock_bajo_producto: 10,
      alicuota_iigg: 35,
      costo_mano_obra_hora: 0,
      saldo_inicial_cmv: 0,
      saldo_inicial_compras: 0,
      fecha_corte_cmv: null,
      fecha_corte_compras: null,
      saldo_inicial_caja: 0,
      fecha_saldo_inicial_caja: null,
      efectivo_en_mano: 0,
      conciliacion_ignorados: [],
      apariencia: { tema: "oscuro", acento_preset: "violeta", acento_hex: "#8b5cf6" },
    },
    datos_pendientes_revision: [],
    legacy: {},
  };
}

export function emptyDocument(): RicordoDocument {
  return {
    schema_version: 3,
    metadata: { migrado_en: new Date().toISOString(), desde_version: 0 },
    data: emptyDataV2(),
  };
}
