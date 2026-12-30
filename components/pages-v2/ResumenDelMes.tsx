"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "@/lib/nav-context";
import { MESES, usePeriod } from "@/lib/period";
import { useStoreV2 } from "@/lib/store-v2";
import { Badge, EmptyState, TableWrap, Td } from "@/components/ui";
import { Bloque, PlataPanel, SeguimientoMes } from "@/components/tablero";
import { cajasPorMedio, fNum, saldoCaja } from "@/lib/calc-v2";
import { calcularEquilibrioMes, ritmoDelMes, semanasDelMes } from "@/lib/tablero";
import { calcularFondoReposicion } from "@/lib/fondo-reposicion";
import { estadoFondos, sugerenciasPendientes } from "@/lib/fondos";
import { resultadoMes } from "@/lib/negocio";
import { generarResumenInteligente } from "@/lib/resumen-inteligente";
import type { Conclusion } from "@/lib/resumen-inteligente";
import { hoyIso } from "@/lib/use-pendientes";
import { ResumenTab } from "./Finanzas";

const CATEGORIA_COLOR: Record<Conclusion["categoria"], "green" | "red" | "blue"> = { positivo: "green", negativo: "red", neutral: "blue" };

function FilaConclusion({ conclusion }: { conclusion: Conclusion }) {
  const [expandido, setExpandido] = useState(false);
  return (
    <li className="rounded-md border border-border bg-surface2/40 p-3 text-[12.5px]">
      <div className="flex items-start gap-2">
        <Badge color={CATEGORIA_COLOR[conclusion.categoria]}>●</Badge>
        <div className="flex-1 text-text2">{conclusion.texto}</div>
      </div>
      <button className="mt-1.5 text-[11px] font-medium text-accent hover:underline" onClick={() => setExpandido((v) => !v)}>
        {expandido ? "Ocultar datos" : "¿Por qué?"}
      </button>
      {expandido && (
        <TableWrap>
          <table className="mt-2 w-full">
            <tbody>
              {Object.entries(conclusion.datos).map(([clave, valor]) => (
                <tr key={clave}>
                  <Td className="text-text3">{clave}</Td>
                  <Td className="font-medium text-text">{valor === null ? "—" : typeof valor === "number" ? fNum(valor, 2) : valor}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </li>
  );
}

/** Resultados → Resumen: equilibrio del mes, dónde está la plata y qué dicen los números. */
export function ResumenDelMes() {
  const { data } = useStoreV2();
  const { go } = useRouter();
  const { mes, anio } = usePeriod();
  const hoy = hoyIso();
  const equilibrio = useMemo(() => calcularEquilibrioMes(data, mes, anio, hoy), [data, mes, anio, hoy]);
  const ritmo = useMemo(() => ritmoDelMes(data, mes, anio, hoy, equilibrio.punto_equilibrio), [data, mes, anio, hoy, equilibrio.punto_equilibrio]);
  const semanas = useMemo(() => semanasDelMes(data, mes, anio, hoy, equilibrio.punto_equilibrio), [data, mes, anio, hoy, equilibrio.punto_equilibrio]);
  const resultadoNeto = useMemo(() => resultadoMes(data, mes, anio).resultado_neto, [data, mes, anio]);
  const resumen = useMemo(() => generarResumenInteligente(data, mes, anio), [data, mes, anio]);
  const fondo = useMemo(() => calcularFondoReposicion(data), [data]);
  const fondos = useMemo(() => estadoFondos(data, mes, anio), [data, mes, anio]);
  const porSeparar = useMemo(() => sugerenciasPendientes(data, hoy), [data, hoy]);

  return (
    <div className="space-y-5">
      <SeguimientoMes eq={equilibrio} ritmo={ritmo} semanas={semanas} resultadoNeto={resultadoNeto} nombreMes={MESES[mes - 1]} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <PlataPanel
          caja={saldoCaja(data)}
          cajas={cajasPorMedio(data)}
          disponibleReposicion={fondo.disponible_total}
          reinversion={fondos.reinversion.saldo}
          seguridad={fondos.seguridad.saldo}
          prestado={fondos.total_prestado + fondos.te_debe}
          mesesPorSeparar={porSeparar.map((s) => s.etiqueta)}
          onVerFondos={() => go("resultados", "fondos")}
        />
        <Bloque titulo="Lo que dicen tus números" bajada="Conclusiones calculadas con tus datos del mes.">
          {resumen.length === 0 ? (
            <EmptyState text="Todavía no hay movimientos suficientes este mes para sacar conclusiones." />
          ) : (
            <ul className="flex flex-col gap-2">
              {resumen.slice(0, 4).map((c) => (
                <FilaConclusion key={c.id} conclusion={c} />
              ))}
            </ul>
          )}
        </Bloque>
      </div>
      <ResumenTab />
    </div>
  );
}
