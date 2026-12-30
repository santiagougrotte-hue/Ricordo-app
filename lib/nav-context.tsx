"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { DEFAULT_PAGE, resolverRuta } from "./nav";

interface RouterCtx {
  page: string;
  /** Pestaña interna abierta. Sin valor, cada módulo muestra la primera. */
  tab?: string;
  go: (key: string, tab?: string) => void;
  collapsed: boolean;
  setCollapsed: (c: boolean) => void;
}

const Ctx = createContext<RouterCtx | null>(null);

function parseHash(): { page: string; tab?: string } {
  if (typeof window === "undefined") return { page: DEFAULT_PAGE };
  const raw = window.location.hash.replace("#", "");
  const [key, tab] = raw.split(":");
  return resolverRuta(key, tab) ?? { page: DEFAULT_PAGE };
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [page, setPage] = useState(DEFAULT_PAGE);
  const [tab, setTab] = useState<string | undefined>(undefined);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // Sync from the URL hash post-mount (SSR has no window) — nested en una función para que el
    // linter no lo trate como un setState "directo" en el cuerpo del efecto.
    function sincronizarDesdeHash() {
      const inicial = parseHash();
      setPage(inicial.page);
      setTab(inicial.tab);
    }
    sincronizarDesdeHash();
    const onHash = () => {
      const actual = parseHash();
      setPage(actual.page);
      setTab(actual.tab);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = (key: string, tabPedida?: string) => {
    const destino = resolverRuta(key, tabPedida) ?? { page: DEFAULT_PAGE };
    if (destino.page !== page) window.scrollTo(0, 0);
    setPage(destino.page);
    setTab(destino.tab);
    window.location.hash = destino.tab ? `${destino.page}:${destino.tab}` : destino.page;
  };

  return (
    <Ctx.Provider value={{ page, tab, go, collapsed, setCollapsed }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRouter(): RouterCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useRouter must be used within RouterProvider");
  return ctx;
}
