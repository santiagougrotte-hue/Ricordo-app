"use client";

import React, { useMemo, useState } from "react";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import { fARS } from "@/lib/calc-v2";
import { fFechaCorta } from "@/lib/calc";
import { Badge, Button, Input } from "@/components/ui";
import { Bloque } from "@/components/tablero";
import { aplicarPreciosNormales, dejarPrecioActual, preciosPorRevisar, usarPrecio } from "@/lib/precios-compras";
import type { PrecioPorRevisar } from "@/lib/precios-compras";

/** Operaciones → Compras: lo último que se pagó y todavía no pasó al costeo. */
export function PreciosPorRevisar() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const lista = useMemo(() => preciosPorRevisar(data), [data]);
  const normales = lista.filter((p) => !p.dudoso).length;
  if (lista.length === 0) return null;
  return (
    <div className="mb-5">
      <Bloque
        titulo={`Precios para revisar (${lista.length})`}
        bajada="Lo último que pagaste no coincide con el precio que usa el costeo."
        derecha={
          normales > 0 ? (
            <Button
              onClick={() => {
                setData((d) => aplicarPreciosNormales(d).data);
                toast(`${normales} ${normales === 1 ? "precio actualizado" : "precios actualizados"}`);
              }}
            >
              Actualizar {normales} sin dudas
            </Button>
          ) : undefined
        }
      >
        <ul className="divide-y divide-border">
          {lista.map((p) => (
            <Fila key={p.item_id} p={p} />
          ))}
        </ul>
      </Bloque>
    </div>
  );
}

function Fila({ p }: { p: PrecioPorRevisar }) {
  const { setData } = useStoreV2();
  const { toast } = useToast();
  const [precio, setPrecio] = useState(String(p.pagado));
  const unidad = p.insumo.unidad.trim();
  const valor = Number(precio.replace(",", "."));
  const pct = p.insumo.precio_actual > 0 ? Math.round((p.pagado / p.insumo.precio_actual - 1) * 100) : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 py-3">
      <div className="min-w-0 flex-1 basis-[260px]">
        <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-text">
          {p.insumo.nombre.trim()}
          {p.dudoso && <Badge color="orange">Revisá la unidad</Badge>}
        </div>
        <div className="text-[12px] text-text3">
          En el costeo: {p.insumo.precio_actual > 0 ? `${fARS(p.insumo.precio_actual)} por ${unidad}` : "sin precio"} · Pagaste: {fARS(p.pagado)} el {fFechaCorta(p.fecha)}
          {pct !== null && ` (${pct > 0 ? "+" : ""}${pct}%)`}
        </div>
        <div className="text-[12px] text-text3">{p.productos.length > 0 ? `Cambia el costo de: ${p.productos.join(", ")}` : "Hoy no está en ninguna receta activa"}</div>
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!(valor > 0)) return toast("Poné un precio mayor a 0", "error");
          setData((d) => usarPrecio(d, { ...p, insumo_id: p.insumo.id }, valor));
          toast(`${p.insumo.nombre.trim()}: ${fARS(valor)} por ${unidad}`);
        }}
      >
        <Input inputMode="decimal" aria-label={`Precio de ${p.insumo.nombre.trim()} por ${unidad}`} value={precio} onChange={(e) => setPrecio(e.target.value)} className="max-w-[110px] text-right" />
        <span className="text-[12px] text-text3">por {unidad}</span>
        <Button type="submit">Usar</Button>
        <Button type="button" variant="ghost" onClick={() => setData((d) => dejarPrecioActual(d, p.insumo.id, p.item_id))}>
          Dejar el actual
        </Button>
      </form>
    </li>
  );
}
