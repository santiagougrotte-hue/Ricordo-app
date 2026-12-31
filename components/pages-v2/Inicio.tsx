"use client";

import React, { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { useStoreV2 } from "@/lib/store-v2";
import { useRouter } from "@/lib/nav-context";
import { usePeriod, MESES } from "@/lib/period";
import { Badge, Button } from "@/components/ui";
import { Bloque } from "@/components/tablero";
import { PlataPorMover } from "@/components/fondos";
import { fARS, fNum, itemsSinCostoDeterminado, mesAnterior, primerDiaMes, sumarDias, ultimoDiaMes, variantesSinFactorReceta } from "@/lib/calc-v2";
import { fFechaCorta } from "@/lib/calc";
import { sugerenciasPendientes } from "@/lib/fondos";
import { resultadoMes } from "@/lib/negocio";
import { gustosSinVarianteActiva, produccionPendientePorSabor } from "@/lib/rellenos";
import { rankingProductos } from "@/lib/tablero";
import { hoyIso, usePendientes } from "@/lib/use-pendientes";

const TABULAR = "[font-variant-numeric:tabular-nums]";
const ALTO_BARRAS = 170;
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

function Numero({ label, valor, nota, alerta, onClick }: { label: string; valor: string; nota: string; alerta?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="min-w-0 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3.5 text-left transition-colors hover:border-border2 sm:px-[18px] sm:py-4">
      <div className="text-[13.5px] text-text3">{label}</div>
      <div className={`mt-0.5 truncate text-[21px] font-semibold tracking-[-0.02em] sm:text-[26px] ${TABULAR} ${alerta ? "text-red" : "text-text"}`}>{valor}</div>
      <div className="mt-0.5 text-[12.5px] text-text3">{nota}</div>
    </button>
  );
}

interface Aviso {
  id: string;
  n?: number;
  urgente?: boolean;
  texto: string;
  accion: string;
  ir: [string, string?];
}

export function Inicio() {
  const { data } = useStoreV2();
  const { go } = useRouter();
  const { mes, anio } = usePeriod();
  const p = usePendientes();
  const hoy = hoyIso();

  const r = useMemo(() => resultadoMes(data, mes, anio), [data, mes, anio]);
  const meses = useMemo(() => {
    const lista: { mes: number; anio: number }[] = [{ mes, anio }];
    while (lista.length < 4) lista.unshift(mesAnterior(lista[0].mes, lista[0].anio));
    return lista.map((m) => {
      const x = resultadoMes(data, m.mes, m.anio);
      return { ...m, ventas: x.ventas, margen: x.margen_antes_sueldo, pct: x.margen_antes_sueldo_pct };
    });
  }, [data, mes, anio]);
  const maximo = Math.max(1, ...meses.map((m) => m.ventas));
  const anterior = meses[2];
  const variacion = anterior.ventas > 0 ? Math.round((r.ventas / anterior.ventas - 1) * 100) : null;
  const nombreAnterior = MESES[anterior.mes - 1].toLowerCase();
  const notaVentas =
    variacion == null ? "Sin ventas el mes anterior" : variacion === 0 ? `Igual que ${nombreAnterior}` : `${Math.abs(variacion)}% ${variacion > 0 ? "más" : "menos"} que ${nombreAnterior}`;

  const pasos = [
    { label: "Ventas", monto: r.ventas, resta: false },
    { label: "Ingredientes y packaging", monto: r.cmv, resta: true },
    { label: "Viajes de compra y envíos", monto: r.costos_variables, resta: true },
    { label: "Costos fijos", monto: r.costos_fijos, resta: true },
    { label: "Gastos del mes", monto: r.gastos, resta: true },
    { label: "Tu sueldo", monto: r.sueldo_objetivo, resta: true },
  ].filter((x) => !x.resta || x.monto > 0);
  const mayorPaso = Math.max(1, ...pasos.map((x) => x.monto));

  const ranking = useMemo(
    () => rankingProductos(data, sumarDias(hoy, -90), hoy).filter((x) => x.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad).slice(0, 5),
    [data, hoy]
  );
  const menorMargen = ranking.filter((x) => x.margen_pct != null).sort((a, b) => (a.margen_pct ?? 0) - (b.margen_pct ?? 0))[0];

  const avisos = useMemo(() => {
    const lista: Aviso[] = [];
    const manana = sumarDias(hoy, 1);
    const paraManana = p.por_entregar.filter((x) => x.fecha === manana).length;
    const n = p.atrasados.length;
    if (n > 0)
      lista.push({ id: "atrasados", n, urgente: true, texto: `${plural(n, "Pedido", "Pedidos")} sin entregar desde el ${fFechaCorta(p.atrasados[0].fecha)}`, accion: "Ver pedidos", ir: ["pedidos"] });
    if (paraManana > 0) lista.push({ id: "manana", n: paraManana, urgente: true, texto: `${plural(paraManana, "Pedido", "Pedidos")} para entregar mañana`, accion: "Ver pedidos", ir: ["pedidos"] });
    if (p.por_cobrar > 0)
      lista.push({ id: "cobros", n: p.por_cobrar, urgente: true, texto: `${plural(p.por_cobrar, "Pedido", "Pedidos")} sin cobro anotado, ${fARS(p.por_cobrar_monto)}`, accion: "Ver cobros", ir: ["cobros"] });
    if (p.insumos_bajos > 0) lista.push({ id: "stock", n: p.insumos_bajos, urgente: true, texto: `${plural(p.insumos_bajos, "Insumo", "Insumos")} por debajo del mínimo`, accion: "Ver stock", ir: ["stock"] });
    if (p.vencidos > 0) lista.push({ id: "vencidos", n: p.vencidos, urgente: true, texto: `${plural(p.vencidos, "Cosa vencida", "Cosas vencidas")} en la cocina`, accion: "Ver cuáles", ir: ["stock", "vencimientos"] });
    if (p.por_vencer > 0) lista.push({ id: "por_vencer", n: p.por_vencer, urgente: true, texto: `${plural(p.por_vencer, "Cosa", "Cosas")} por vencer: usalas o congelalas`, accion: "Ver cuáles", ir: ["stock", "vencimientos"] });
    const porSeparar = sugerenciasPendientes(data, hoy);
    if (porSeparar.length > 0) lista.push({ id: "separar", texto: `Falta separar la ganancia de ${porSeparar.map((s) => s.etiqueta).join(" y ")}`, accion: "Ver fondos", ir: ["resultados", "fondos"] });
    if (p.para_escribir > 0)
      lista.push({ id: "recompra", n: p.para_escribir, texto: `${plural(p.para_escribir, "Cliente que ya pasó", "Clientes que ya pasaron")} su plazo sin comprar`, accion: "Escribirles", ir: ["clientes", "recompra"] });
    if (p.precios_por_revisar > 0)
      lista.push({ id: "precios", n: p.precios_por_revisar, texto: `${plural(p.precios_por_revisar, "Insumo", "Insumos")} con precio para revisar`, accion: "Revisar", ir: ["compras"] });
    const sinUnidades = variantesSinFactorReceta(data);
    if (sinUnidades.length > 0)
      lista.push({ id: "unidades", texto: `${sinUnidades.map((v) => v.variante_nombre).join(", ")}: sin “unidades por paquete”, su costo sale en $0`, accion: "Corregir", ir: ["productos"] });
    const sinPresentacion = gustosSinVarianteActiva(data);
    if (sinPresentacion.length > 0)
      lista.push({ id: "presentacion", texto: `${sinPresentacion.map((g) => g.producto_nombre).join(", ")}: sin presentación activa, la producción no descuenta insumos`, accion: "Corregir", ir: ["productos"] });
    const sinCosto = itemsSinCostoDeterminado(data, primerDiaMes(mes, anio), ultimoDiaMes(mes, anio));
    if (sinCosto.length > 0)
      lista.push({ id: "costo", texto: `${[...new Set(sinCosto.map((i) => i.nombre_historico))].join(", ")}: vendidos sin costo cargado, el margen está incompleto`, accion: "Corregir", ir: ["productos"] });
    return lista;
  }, [data, hoy, mes, anio, p]);

  const porProducir = useMemo(() => produccionPendientePorSabor(data, p.por_entregar.filter((x) => x.estado === "Produccion")), [data, p]);
  const clienteNombre = (id: string) => data.clientes.find((c) => c.id === id)?.nombre ?? "—";

  return (
    <div className="mx-auto max-w-[1180px] space-y-3.5 text-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-text sm:text-[26px]">
          {MESES[mes - 1]} {anio}
        </h1>
        <div className="flex gap-2">
          <Button variant="ghost" className="min-h-[44px]" onClick={() => go("compras")}>
            Cargar compra
          </Button>
          <Button className="min-h-[44px]" onClick={() => go("pedidos")}>
            Nuevo pedido
          </Button>
        </div>
      </div>

      <PlataPorMover />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        <Numero label="Ventas del mes" valor={fARS(r.ventas)} nota={notaVentas} onClick={() => go("resultados", "analitica")} />
        <Numero
          label="Por cobrar"
          valor={fARS(p.por_cobrar_monto)}
          nota={p.por_cobrar > 0 ? `${p.por_cobrar} ${plural(p.por_cobrar, "pedido", "pedidos")} sin cobro` : "Está todo cobrado"}
          alerta={p.por_cobrar > 0}
          onClick={() => go("cobros")}
        />
        <Numero label="Te queda" valor={fARS(r.resultado_neto)} nota="Después de tu sueldo" alerta={r.resultado_neto < 0} onClick={() => go("resultados", "eerr")} />
        <Numero
          label="Por entregar"
          valor={`${p.por_entregar.length} ${plural(p.por_entregar.length, "pedido", "pedidos")}`}
          nota={p.por_entregar.length > 0 ? fARS(p.por_entregar_monto) : "No hay pendientes"}
          onClick={() => go("pedidos")}
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Bloque titulo="¿Qué tengo que mirar hoy?">
          {avisos.length === 0 ? (
            <p className="text-text2">Está todo al día.</p>
          ) : (
            <ul className="-mb-2 divide-y divide-border border-t border-border">
              {avisos.map((a) => (
                <li key={a.id}>
                  <button onClick={() => go(...a.ir)} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left hover:bg-surface2/60">
                    <span className={`flex min-h-[28px] min-w-[38px] shrink-0 items-center justify-center rounded-lg px-2 font-semibold ${TABULAR} ${a.urgente ? "bg-red-dim text-red" : "bg-orange-dim text-orange"}`}>
                      {a.n ?? "!"}
                    </span>
                    <span className="min-w-0 flex-1 text-text">{a.texto}</span>
                    <span className="hidden shrink-0 font-medium text-accent sm:inline">{a.accion}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-text3 sm:hidden" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Bloque>

        <Bloque titulo="¿Qué me queda después de todo?">
          <div className="space-y-3">
            {pasos.map((x) => (
              <div key={x.label}>
                <div className="flex justify-between gap-3">
                  <span className="text-text">{x.label}</span>
                  <span className={`font-semibold text-text ${TABULAR}`}>
                    {x.resta ? "− " : ""}
                    {fARS(x.monto)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface3">
                  <div className={`h-full rounded-full ${x.resta ? "bg-text3" : "bg-accent"}`} style={{ width: `${(Math.max(0, x.monto) / mayorPaso) * 100}%` }} />
                </div>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
              <span className="font-semibold text-text">Te queda</span>
              <span className={`text-[20px] font-semibold ${TABULAR} ${r.resultado_neto < 0 ? "text-red" : "text-text"}`}>{fARS(r.resultado_neto)}</span>
            </div>
            {r.ventas > 0 && r.gastos === 0 && (
              <button onClick={() => go("resultados", "costos")} className="text-left text-[13px] text-orange underline-offset-2 hover:underline">
                Este mes no tiene gastos cargados (sueldos, nafta, peajes): puede quedarte menos.
              </button>
            )}
          </div>
        </Bloque>

        <Bloque
          titulo="¿Cuánto vendí y cuánto me dejó?"
          derecha={
            <div className="flex gap-4 text-[13px] text-text2">
              <span className="flex items-center gap-1.5">
                <span className="h-[11px] w-[11px] rounded-[3px] bg-accent/25" /> Ventas
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-[11px] w-[11px] rounded-[3px] bg-accent" /> Margen
              </span>
            </div>
          }
        >
          <div className="grid grid-cols-4 items-end gap-3 sm:gap-5">
            {meses.map((m) => {
              const alto = Math.round((m.ventas / maximo) * ALTO_BARRAS);
              const altoMargen = Math.round((Math.min(Math.max(0, m.margen), m.ventas) / maximo) * ALTO_BARRAS);
              const pct = m.pct != null && m.pct >= 0 ? `${Math.round(m.pct)}%` : null;
              return (
                <div key={`${m.anio}-${m.mes}`} className="flex min-w-0 flex-col items-center gap-1.5">
                  <div className={`text-[12px] font-semibold text-text sm:text-[14px] ${TABULAR}`}>
                    <span className="sm:hidden">${fNum(m.ventas / 1000, 0)}k</span>
                    <span className="hidden sm:inline">{fARS(m.ventas)}</span>
                  </div>
                  <div className="flex w-full max-w-[92px] items-end overflow-hidden rounded-t-lg bg-accent/25" style={{ height: Math.max(alto, 2) }}>
                    <div className="w-full bg-accent pt-1.5 text-center text-[13px] font-semibold leading-none text-[var(--on-accent)]" style={{ height: altoMargen }}>
                      {altoMargen >= 26 && pct}
                    </div>
                  </div>
                  <div className="text-[13px] text-text2">
                    <span className="sm:hidden">{MESES[m.mes - 1].slice(0, 3)}</span>
                    <span className="hidden sm:inline">{MESES[m.mes - 1]}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[12.5px] text-text3">Margen: lo que queda después de ingredientes, packaging y viajes, antes de costos fijos y tu sueldo.</p>
        </Bloque>

        <Bloque titulo="¿Qué se vende más?">
          {ranking.length === 0 ? (
            <p className="text-text2">Todavía no hay ventas en los últimos 90 días.</p>
          ) : (
            <div className="space-y-3">
              {ranking.map((x) => (
                <div key={x.producto_id}>
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 truncate text-text">{x.nombre}</span>
                    <span className={`shrink-0 text-text ${TABULAR}`}>{fNum(x.cantidad, 0)}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded bg-surface3">
                    <div className="h-full rounded bg-accent" style={{ width: `${(x.cantidad / ranking[0].cantidad) * 100}%` }} />
                  </div>
                </div>
              ))}
              <p className="text-[12.5px] text-text3">
                Unidades vendidas en los últimos 90 días.{menorMargen && ranking.length > 1 ? ` El que menos margen deja es ${menorMargen.nombre}: ${Math.round(menorMargen.margen_pct ?? 0)}%.` : ""}
              </p>
            </div>
          )}
        </Bloque>
      </div>

      {p.por_entregar.length > 0 && (
        <Bloque titulo="¿Qué tengo que entregar?">
          <ul className="divide-y divide-border">
            {p.por_entregar.slice(0, 6).map((x) => (
              <li key={x.id}>
                <button onClick={() => go("pedidos")} className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2 text-left hover:bg-surface2/60">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-text">{clienteNombre(x.cliente_id)}</span>
                    <span className="text-[12.5px] text-text3">{fFechaCorta(x.fecha)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className={`font-semibold text-text ${TABULAR}`}>{fARS(x.total)}</span>
                    <Badge color={x.estado === "Produccion" ? "orange" : "blue"}>{x.estado === "Produccion" ? "En producción" : x.estado}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {porProducir.length > 0 && (
            <p className="mt-3 text-text2">
              Falta producir: {porProducir.map((i) => `${i.nombre} (${fNum(i.cantidad, 1)} cajas)`).join(", ")}.
            </p>
          )}
        </Bloque>
      )}
    </div>
  );
}
