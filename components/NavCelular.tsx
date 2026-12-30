"use client";

import React from "react";
import { ChevronRight, LogOut } from "lucide-react";
import { NAV, NAV_CELULAR } from "@/lib/nav";
import { useRouter } from "@/lib/nav-context";
import { useAuth } from "@/lib/auth-context";
import { useNumerosDelMenu } from "@/lib/use-pendientes";
import { supabaseConfigured } from "@/lib/supabase";
import { NumeroPendiente } from "@/components/Sidebar";

const EN_LA_BARRA = new Set(NAV_CELULAR.map((i) => i.key));

export function NavCelular() {
  const { page, go } = useRouter();
  const numeros = useNumerosDelMenu();
  return (
    <nav
      aria-label="Menú principal"
      className="fixed inset-x-0 bottom-0 z-[100] grid grid-cols-5 border-t border-border bg-surface px-1.5 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      {NAV_CELULAR.map((item) => {
        // Un módulo que no está en la barra se abrió desde "Más": queda marcado ese.
        const activa = page === item.key || (item.key === "mas" && !EN_LA_BARRA.has(page));
        return (
          <button
            key={item.key}
            onClick={() => go(item.key)}
            aria-current={activa ? "page" : undefined}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-lg text-[12px] ${activa ? "font-semibold text-accent" : "font-medium text-text2"}`}
          >
            <item.icon className="h-[22px] w-[22px] stroke-[1.8]" />
            {item.label}
            <NumeroPendiente n={numeros[item.key] ?? 0} className="absolute left-[54%] top-0.5" />
          </button>
        );
      })}
    </nav>
  );
}

/** Pantalla "Más": todo lo que no entra en la barra de abajo, con los mismos grupos del menú. */
export function MasOpciones() {
  const { go } = useRouter();
  const { signOut } = useAuth();
  const numeros = useNumerosDelMenu();
  return (
    <div className="mx-auto max-w-[560px] space-y-4">
      {NAV.map((grupo) => ({ ...grupo, items: grupo.items.filter((i) => !EN_LA_BARRA.has(i.key)) }))
        .filter((grupo) => grupo.items.length > 0)
        .map((grupo) => (
          <section key={grupo.group}>
            <h2 className="mb-1.5 px-0.5 text-[13.5px] font-medium text-text2">{grupo.group}</h2>
            <div className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface px-4">
              {grupo.items.map((item) => (
                <button key={item.key} onClick={() => go(item.key)} className="flex min-h-[60px] w-full items-center gap-3 text-left">
                  <item.icon className="h-5 w-5 shrink-0 stroke-[1.8] text-text2" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-text">{item.label}</span>
                    <span className="block text-[12.5px] text-text3">{item.detalle}</span>
                  </span>
                  <NumeroPendiente n={numeros[item.key] ?? 0} />
                  <ChevronRight className="h-4 w-4 shrink-0 text-text3" />
                </button>
              ))}
            </div>
          </section>
        ))}
      {supabaseConfigured && (
        <button onClick={() => signOut()} className="flex min-h-[48px] items-center gap-2.5 px-1 text-[14px] font-medium text-text2">
          <LogOut className="h-[18px] w-[18px]" /> Cerrar sesión
        </button>
      )}
    </div>
  );
}
