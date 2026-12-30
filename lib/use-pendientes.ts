"use client";

import { useMemo } from "react";
import { useStoreV2 } from "./store-v2";
import { calcularPendientes, numerosDelMenu } from "./pendientes";

export const hoyIso = () => new Date().toLocaleDateString("sv-SE");

export function usePendientes() {
  const { data } = useStoreV2();
  return useMemo(() => calcularPendientes(data, hoyIso()), [data]);
}

export function useNumerosDelMenu(): Record<string, number> {
  const p = usePendientes();
  return useMemo(() => numerosDelMenu(p), [p]);
}
