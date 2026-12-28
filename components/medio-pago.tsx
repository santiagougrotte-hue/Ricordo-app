"use client";

import React from "react";
import { Banknote, Smartphone } from "lucide-react";
import { MEDIOS, normalizarMedio } from "@/lib/medios-pago";
import type { MedioPago } from "@/lib/types-v2";

const ICONO = { Efectivo: Banknote, Transferencia: Smartphone } as const;

/** Dos botones, sin nada elegido de entrada: así nadie carga un pago con el medio equivocado por no mirar. */
export function MedioPagoSelector({ valor, onChange, etiqueta = "Medio de pago" }: { valor: MedioPago | null; onChange: (m: MedioPago) => void; etiqueta?: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {MEDIOS.map((m) => {
        const Icono = ICONO[m];
        const activo = valor === m;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={activo}
            onClick={() => onChange(m)}
            className={`inline-flex min-h-[38px] flex-1 items-center whitespace-nowrap justify-center gap-1.5 rounded-md border px-2 text-[12.5px] transition-colors ${
              activo ? "border-accent bg-accent/15 font-semibold text-text" : "border-border bg-surface2 text-text2 hover:text-text"
            }`}
          >
            <Icono className="h-4 w-4 shrink-0" /> {m}
          </button>
        );
      })}
    </div>
  );
}

export function MedioPagoEtiqueta({ metodo }: { metodo: string | undefined }) {
  const medio = normalizarMedio(metodo);
  if (!medio) return <span className="text-orange">Sin identificar</span>;
  const Icono = ICONO[medio];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-text2">
      <Icono className="h-3.5 w-3.5 shrink-0" /> {medio}
    </span>
  );
}
