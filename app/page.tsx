"use client";

import React from "react";
import { Sidebar } from "@/components/Sidebar";
import { Header } from "@/components/Header";
import { NavCelular } from "@/components/NavCelular";
import { useRouter } from "@/lib/nav-context";
import { useStoreV2 } from "@/lib/store-v2";
import { useDolarAlDia } from "@/components/negocio";
import { useDevolverPrestamos } from "@/components/fondos";
import { PAGES } from "@/components/pages/registry";

export default function Home() {
  const { page, collapsed } = useRouter();
  const { ready } = useStoreV2();
  useDolarAlDia();
  useDevolverPrestamos();

  const PageComponent = PAGES[page];

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main
        className={`min-w-0 flex-1 transition-[margin] duration-200 ${collapsed ? "md:ml-[60px]" : "md:ml-[250px]"}`}
      >
        <Header />
        <div className="px-4 pb-28 pt-5 sm:px-7 sm:pt-6 md:pb-8">
          {!ready ? (
            <div className="py-20 text-center text-text3">Cargando…</div>
          ) : PageComponent ? (
            <PageComponent />
          ) : (
            <div className="py-20 text-center text-text3">Módulo no encontrado</div>
          )}
        </div>
      </main>
      <NavCelular />
    </div>
  );
}
