"use client";

import React from "react";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import { NAV } from "@/lib/nav";
import { useRouter } from "@/lib/nav-context";
import { useAuth } from "@/lib/auth-context";
import { useNumerosDelMenu } from "@/lib/use-pendientes";
import { supabaseConfigured } from "@/lib/supabase";

export function NumeroPendiente({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span
      className={`flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 text-[11.5px] font-semibold leading-none text-[var(--on-accent)] ${className}`}
    >
      {n}
    </span>
  );
}

/** Menú de la computadora. En el celular se usan la barra de abajo y la pantalla "Más". */
export function Sidebar() {
  const { page, go, collapsed, setCollapsed } = useRouter();
  const { signOut } = useAuth();
  const numeros = useNumerosDelMenu();

  return (
    <nav
      aria-label="Menú principal"
      className={`fixed inset-y-0 left-0 z-[100] hidden flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex ${
        collapsed ? "w-[60px]" : "w-[250px]"
      }`}
    >
      <button
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? "Abrir el menú" : "Achicar el menú"}
        className="absolute right-[-14px] top-5 z-[101] flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-text2 hover:bg-surface2 hover:text-text"
      >
        {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
      </button>
      <div className={`pb-3 pt-5 text-[27px] leading-none text-accent [font-family:var(--font-gloock),Georgia,serif] ${collapsed ? "text-center" : "px-6"}`}>
        {collapsed ? "R" : "Ricordo"}
      </div>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-2.5 pb-3">
        {NAV.map((grupo) => (
          <div key={grupo.group}>
            {grupo.group && !collapsed && <div className="px-3.5 pb-1 text-[12px] font-medium text-text3">{grupo.group}</div>}
            {grupo.group && collapsed && <div className="mx-2 mb-2 border-t border-border" />}
            {grupo.items.map((item) => {
              const activa = page === item.key;
              const n = numeros[item.key] ?? 0;
              return (
                <button
                  key={item.key}
                  onClick={() => go(item.key)}
                  aria-current={activa ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={`relative flex min-h-[38px] w-full items-center gap-2.5 whitespace-nowrap rounded-lg text-left text-[13.5px] transition-colors ${
                    collapsed ? "justify-center" : "px-3.5"
                  } ${activa ? "bg-accent-dim font-semibold text-accent" : "font-medium text-text2 hover:bg-surface2 hover:text-text"}`}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0 stroke-[1.8]" />
                  {!collapsed && <span className="flex-1">{item.label}</span>}
                  {collapsed ? n > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" /> : <NumeroPendiente n={n} />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {supabaseConfigured && (
        <div className="border-t border-border p-2.5">
          <button
            onClick={() => signOut()}
            title="Cerrar sesión"
            className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg text-[13px] text-text2 hover:bg-surface2 hover:text-text ${collapsed ? "justify-center" : "px-3.5"}`}
          >
            <LogOut className="h-[17px] w-[17px] shrink-0 stroke-[1.75]" />
            {!collapsed && <span>Cerrar sesión</span>}
          </button>
        </div>
      )}
    </nav>
  );
}
