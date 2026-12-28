"use client";

// Finanzas → Tesorería → Caja: una caja de efectivo y una de Mercado Pago, cada una con su saldo.

import React, { useMemo, useState } from "react";
import { ArrowLeftRight, Banknote, Smartphone } from "lucide-react";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import { uid } from "@/lib/id";
import { fARS, movimientosCaja, saldoCaja, cajasPorMedio } from "@/lib/calc-v2";
import { fFechaCorta } from "@/lib/calc";
import { conMedio, MEDIOS, normalizarMedio, ORIGEN_COSTO_FIJO, ORIGEN_GASTO_ANOTADO } from "@/lib/medios-pago";
import type { MedioPago, MovimientoFinanciero } from "@/lib/types-v2";
import { NUM_BIG } from "@/components/ds";
import { Modal } from "@/components/Modal";
import { MedioPagoSelector } from "@/components/medio-pago";
import { Alert, Badge, Button, Card, EmptyState, Field, FilterTabs, FormGrid, Input, Select, TableWrap, Td, Th, TrHover } from "@/components/ui";

type TipoEspecialMovimiento = "normal" | "ajuste_saldo" | "aporte_dueno" | "retiro_dueno" | "prestamo_recibido" | "devolucion_prestamo";

// Tipo de movimiento -> dirección de caja fija (ingreso/egreso) cuando la dirección no la elige
// el usuario — un aporte del dueño siempre es un ingreso, un retiro siempre un egreso, etc. "normal"
// y "ajuste_saldo" son los únicos que pueden ir en cualquier sentido.
const DIRECCION_FIJA: Partial<Record<TipoEspecialMovimiento, "ingreso" | "egreso">> = {
  aporte_dueno: "ingreso",
  retiro_dueno: "egreso",
  prestamo_recibido: "ingreso",
  devolucion_prestamo: "egreso",
};

const LABEL_TIPO_ESPECIAL: Record<TipoEspecialMovimiento, string> = {
  normal: "Movimiento normal",
  ajuste_saldo: "Ajuste de saldo (corrige un saldo mal cargado)",
  aporte_dueno: "Aporte del dueño",
  retiro_dueno: "Retiro del dueño",
  prestamo_recibido: "Préstamo recibido",
  devolucion_prestamo: "Devolución de préstamo",
};

const AYUDA_TIPO_ESPECIAL: Partial<Record<TipoEspecialMovimiento, string>> = {
  ajuste_saldo: "Corrige el saldo de la cuenta pero nunca es una venta ni un gasto: no entra al Estado de Resultados ni afecta la rentabilidad del negocio. Requiere un motivo.",
  aporte_dueno: "El dueño pone plata en el negocio: aumenta la caja y el patrimonio, pero nunca es una venta ni una ganancia.",
  retiro_dueno: "El dueño saca plata del negocio: disminuye la caja y el patrimonio, pero nunca es un gasto operativo — no reduce el resultado del negocio.",
  prestamo_recibido: "Entra plata prestada: aumenta la caja y la deuda, pero no es una venta ni un ingreso del Estado de Resultados.",
  devolucion_prestamo: "Se devuelve el capital de un préstamo: sale plata de la caja y baja la deuda, pero no es un gasto — solo los intereses, si los hay, se cargan aparte como gasto financiero.",
};

const hoyIso = () => new Date().toLocaleDateString("sv-SE");
const NOMBRE_CAJA: Record<MedioPago, string> = { Efectivo: "Efectivo", Transferencia: "Mercado Pago" };
const firmado = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fARS(Math.abs(n))}`;
const esDelNegocio = (m: MovimientoFinanciero) => m.origen_tipo === ORIGEN_GASTO_ANOTADO || m.origen_tipo === ORIGEN_COSTO_FIJO;

function TarjetaCaja({ medio, saldo, entro, salio }: { medio: MedioPago; saldo: number | null; entro: number; salio: number }) {
  const Icono = medio === "Efectivo" ? Banknote : Smartphone;
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center gap-2 text-[13px] font-medium text-text2">
        <Icono className="h-4 w-4" /> {NOMBRE_CAJA[medio]}
      </div>
      {saldo === null ? (
        <div className="mt-3 text-[15px] text-text3">Falta contar</div>
      ) : (
        <div className={`mt-3 text-[30px] leading-none ${NUM_BIG} ${saldo < 0 ? "text-red" : "text-text"}`}>{fARS(saldo)}</div>
      )}
      <div className="mt-3 text-[12px] text-text3 [font-variant-numeric:tabular-nums]">
        Este mes entraron {fARS(entro)} y salieron {fARS(salio)}
      </div>
    </div>
  );
}

export function CajaTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [filtro, setFiltro] = useState("todos");
  const [modal, setModal] = useState<"" | "movimiento" | "contar" | "pasar">("");
  const vacio = { fecha: hoyIso(), tipo: "ingreso" as "ingreso" | "egreso", tipoEspecial: "normal" as TipoEspecialMovimiento, concepto: "", monto: 0, medio: null as MedioPago | null };
  const [form, setForm] = useState(vacio);
  const [conteo, setConteo] = useState({ efectivo: "" as number | "", transferencia: "" as number | "" });
  const [pase, setPase] = useState({ de: "Efectivo" as MedioPago, monto: 0, fecha: hoyIso() });

  const saldo = saldoCaja(data);
  const cajas = useMemo(() => cajasPorMedio(data), [data]);
  const movimientos = useMemo(() => movimientosCaja(data).sort((a, b) => b.fecha.localeCompare(a.fecha)), [data]);
  const mes = hoyIso().slice(0, 7);
  const delMes = (medio: MedioPago, tipo: "ingreso" | "egreso") =>
    movimientos.filter((m) => m.tipo === tipo && m.fecha.startsWith(mes) && normalizarMedio(m.metodo_pago) === medio).reduce((a, m) => a + m.monto, 0);

  const visibles = movimientos.filter((m) => {
    if (filtro === "todos") return true;
    if (m.tipo === "transferencia") return filtro !== "sin";
    return filtro === "sin" ? !normalizarMedio(m.metodo_pago) : normalizarMedio(m.metodo_pago) === filtro;
  });

  const direccionFija = DIRECCION_FIJA[form.tipoEspecial];
  const esAjuste = form.tipoEspecial === "ajuste_saldo";
  const contado = conteo.efectivo !== "" && conteo.transferencia !== "" ? conteo.efectivo + conteo.transferencia : null;

  function agregar(m: Omit<MovimientoFinanciero, "id" | "estado">) {
    setData((d) => ({ ...d, movimientos_financieros: [...d.movimientos_financieros, { ...m, id: uid("MOVF"), estado: "confirmado" }] }));
  }

  function registrar() {
    if (!form.concepto.trim() || form.monto <= 0) {
      toast(esAjuste ? "Completá el motivo del ajuste y un monto mayor a 0" : "Completá el concepto y un monto mayor a 0", "error");
      return;
    }
    if (!form.medio) {
      toast("Elegí si fue en efectivo o por transferencia", "error");
      return;
    }
    agregar({
      fecha: form.fecha,
      tipo: direccionFija ?? form.tipo,
      concepto: form.concepto,
      monto: form.monto,
      metodo_pago: form.medio,
      origen_tipo: form.tipoEspecial === "normal" ? "caja_manual" : form.tipoEspecial,
    });
    toast(`${LABEL_TIPO_ESPECIAL[form.tipoEspecial]} registrado`);
    setModal("");
    setForm(vacio);
  }

  function guardarConteo() {
    if (conteo.efectivo === "" || conteo.transferencia === "") {
      toast("Poné los dos montos (0 si no hay nada)", "error");
      return;
    }
    const { efectivo, transferencia } = conteo;
    const fecha = hoyIso();
    const hecho_el = new Date().toISOString();
    setData((d) => {
      const n = d.configuracion.negocio;
      const ya_incluidos = [
        ...movimientosCaja(d).filter((m) => m.fecha === fecha).map((m) => m.id),
        // Gastos de hoy sin medio cargado: si después se les pone, no se descuentan dos veces.
        ...(n?.gastos ?? []).filter((g) => g.fecha === fecha && g.con === "caja" && !g.medio).map((g) => `GASTO:${g.id}`),
      ];
      return {
        ...d,
        configuracion: {
          ...d.configuracion,
          conteos_caja: [...(d.configuracion.conteos_caja ?? []), { id: uid("CON"), fecha, hecho_el, efectivo, transferencia, ya_incluidos }],
        },
      };
    });
    toast("Listo: las dos cajas arrancan de lo que contaste");
    setModal("");
    setConteo({ efectivo: "", transferencia: "" });
  }

  function deshacerConteo() {
    if (!cajas.conteo || !window.confirm("¿Deshacer el último conteo? Las cajas vuelven a calcularse desde el conteo anterior.")) return;
    const id = cajas.conteo.id;
    setData((d) => ({ ...d, configuracion: { ...d.configuracion, conteos_caja: (d.configuracion.conteos_caja ?? []).filter((c) => c.id !== id) } }));
    toast("Conteo deshecho", "info");
  }

  function pasarPlata() {
    if (pase.monto <= 0) {
      toast("Poné un monto mayor a 0", "error");
      return;
    }
    const a: MedioPago = pase.de === "Efectivo" ? "Transferencia" : "Efectivo";
    agregar({ fecha: pase.fecha, tipo: "transferencia", concepto: `De ${NOMBRE_CAJA[pase.de]} a ${NOMBRE_CAJA[a]}`, monto: pase.monto, cuenta_origen_id: pase.de, cuenta_destino_id: a });
    toast("Plata pasada: el total de la caja no cambia");
    setModal("");
    setPase({ de: "Efectivo", monto: 0, fecha: hoyIso() });
  }

  function eliminar(id: string) {
    if (!window.confirm("¿Eliminar este movimiento de caja?")) return;
    setData((d) => ({ ...d, movimientos_financieros: d.movimientos_financieros.filter((m) => m.id !== id) }));
    toast("Movimiento eliminado");
  }

  const pie = (accion: () => void, texto: string) => (
    <>
      <Button variant="ghost" onClick={() => setModal("")}>
        Cancelar
      </Button>
      <Button onClick={accion}>{texto}</Button>
    </>
  );

  return (
    <div>
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TarjetaCaja medio="Efectivo" saldo={cajas.efectivo} entro={delMes("Efectivo", "ingreso")} salio={delMes("Efectivo", "egreso")} />
        <TarjetaCaja medio="Transferencia" saldo={cajas.transferencia} entro={delMes("Transferencia", "ingreso")} salio={delMes("Transferencia", "egreso")} />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13px] text-text2">
          Total en caja <strong className="text-text">{fARS(saldo)}</strong>
          {cajas.conteo && (
            <>
              {" · "}contada el {fFechaCorta(cajas.conteo.fecha)}{" "}
              <button onClick={deshacerConteo} className="text-accent hover:text-accent2">
                Deshacer
              </button>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={cajas.conteo ? "ghost" : undefined} onClick={() => setModal("contar")}>
            Contar la plata
          </Button>
          <Button variant="ghost" onClick={() => setModal("pasar")}>
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Pasar de una caja a otra
            </span>
          </Button>
          <Button variant={cajas.conteo ? undefined : "ghost"} onClick={() => setModal("movimiento")}>
            + Movimiento
          </Button>
        </div>
      </div>

      {!cajas.conteo && (
        <Alert kind="info">
          Para separar la caja, contá una vez cuánto tenés en billetes y cuánto en Mercado Pago. Desde ahí la app suma y resta sola cada cobro y cada pago.
        </Alert>
      )}
      {cajas.conteo && cajas.cantidad_sin_identificar > 0 && (
        <Alert kind="warning">
          Hay {cajas.cantidad_sin_identificar} movimiento{cajas.cantidad_sin_identificar === 1 ? "" : "s"} desde el conteo ({firmado(cajas.sin_identificar)}) sin decir si fue efectivo o transferencia.{" "}
          <button className="font-medium underline" onClick={() => setFiltro("sin")}>
            Verlos
          </button>
        </Alert>
      )}

      <FilterTabs
        value={filtro}
        onChange={setFiltro}
        options={[
          { value: "todos", label: "Todos" },
          { value: "Efectivo", label: "Efectivo" },
          { value: "Transferencia", label: "Transferencia" },
          { value: "sin", label: "Sin identificar" },
        ]}
      />
      <Card>
        {visibles.length === 0 ? (
          <EmptyState text="No hay movimientos de caja." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Concepto</Th>
                  <Th>Monto</Th>
                  <Th>Medio</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, 200).map((m) => {
                  const medio = normalizarMedio(m.metodo_pago);
                  return (
                    <TrHover key={m.id}>
                      <Td>{m.fecha}</Td>
                      <Td main>
                        {m.concepto}
                        {m.origen_tipo && m.origen_tipo in LABEL_TIPO_ESPECIAL && (
                          <span className="ml-2">
                            <Badge color="orange">{LABEL_TIPO_ESPECIAL[m.origen_tipo as TipoEspecialMovimiento]}</Badge>
                          </span>
                        )}
                      </Td>
                      <Td className={m.tipo === "egreso" ? "text-red" : m.tipo === "ingreso" ? "text-green" : "text-text2"}>
                        {m.tipo === "transferencia" ? fARS(m.monto) : firmado(m.tipo === "egreso" ? -m.monto : m.monto)}
                      </Td>
                      <Td>
                        {m.tipo === "transferencia" ? (
                          <span className="text-text3">Entre cajas</span>
                        ) : (
                          <Select
                            aria-label={`Medio de pago de ${m.concepto}`}
                            value={medio ?? ""}
                            onChange={(e) => e.target.value && setData((d) => conMedio(d, m, e.target.value as MedioPago))}
                            className={medio ? "" : "text-orange"}
                            style={{ width: 142, padding: "5px 8px" }}
                          >
                            {!medio && <option value="">Sin identificar</option>}
                            {MEDIOS.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </Select>
                        )}
                      </Td>
                      <Td>
                        {esDelNegocio(m) ? (
                          <span className="text-[11.5px] text-text3">Se edita en Costos fijos y gastos</span>
                        ) : (
                          <Button size="sm" variant="danger" onClick={() => eliminar(m.id)}>
                            Eliminar
                          </Button>
                        )}
                      </Td>
                    </TrHover>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal open={modal === "contar"} onClose={() => setModal("")} title="Contar la plata" footer={pie(guardarConteo, "Guardar conteo")}>
        <p className="mb-4 text-[13px] text-text2">
          Poné lo que hay ahora mismo, incluida la plata de los fondos. Antes de contar, cargá los cobros y pagos que tengas pendientes de anotar.
        </p>
        <FormGrid>
          <Field label="Billetes">
            <Input type="number" min={0} value={conteo.efectivo} onChange={(e) => setConteo({ ...conteo, efectivo: e.target.value === "" ? "" : Number(e.target.value) })} />
          </Field>
          <Field label="En Mercado Pago">
            <Input type="number" min={0} value={conteo.transferencia} onChange={(e) => setConteo({ ...conteo, transferencia: e.target.value === "" ? "" : Number(e.target.value) })} />
          </Field>
        </FormGrid>
        {contado !== null && (
          <p className="mt-4 text-[13px] text-text2">
            Contaste <strong className="text-text">{fARS(contado)}</strong> y la app tenía {fARS(saldo)}.{" "}
            {Math.round(contado - saldo) === 0 ? "Coincide." : `La diferencia (${firmado(Math.round(contado - saldo))}) queda anotada en el flujo de caja; no cambia tu ganancia.`}
          </p>
        )}
      </Modal>

      <Modal open={modal === "pasar"} onClose={() => setModal("")} title="Pasar de una caja a otra" footer={pie(pasarPlata, "Pasar")}>
        <p className="mb-4 text-[13px] text-text2">Por ejemplo, cuando depositás billetes o sacás plata del cajero. No es un ingreso ni un gasto.</p>
        <FormGrid>
          <Field label="Hacia dónde" full>
            <Select value={pase.de} onChange={(e) => setPase({ ...pase, de: e.target.value as MedioPago })}>
              <option value="Efectivo">De Efectivo a Mercado Pago</option>
              <option value="Transferencia">De Mercado Pago a Efectivo</option>
            </Select>
          </Field>
          <Field label="Monto">
            <Input type="number" value={pase.monto} onChange={(e) => setPase({ ...pase, monto: Number(e.target.value) })} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={pase.fecha} onChange={(e) => setPase({ ...pase, fecha: e.target.value })} />
          </Field>
        </FormGrid>
      </Modal>

      <Modal open={modal === "movimiento"} onClose={() => setModal("")} title="Nuevo movimiento de caja" footer={pie(registrar, "Registrar")}>
        <FormGrid>
          <Field label="Fecha">
            <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
          {!direccionFija && (
            <Field label="Tipo">
              <Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as "ingreso" | "egreso" })}>
                <option value="ingreso">Ingreso</option>
                <option value="egreso">Egreso</option>
              </Select>
            </Field>
          )}
          <Field label="Tipo de movimiento" full={!!direccionFija}>
            <Select value={form.tipoEspecial} onChange={(e) => setForm({ ...form, tipoEspecial: e.target.value as TipoEspecialMovimiento })}>
              {Object.entries(LABEL_TIPO_ESPECIAL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            {AYUDA_TIPO_ESPECIAL[form.tipoEspecial] && <p className="mt-1.5 text-[12px] text-text3">{AYUDA_TIPO_ESPECIAL[form.tipoEspecial]}</p>}
          </Field>
          <Field label={esAjuste ? "Motivo del ajuste (obligatorio)" : "Concepto"} full>
            <Input value={form.concepto} onChange={(e) => setForm({ ...form, concepto: e.target.value })} />
          </Field>
          <Field label="Monto">
            <Input type="number" value={form.monto} onChange={(e) => setForm({ ...form, monto: Number(e.target.value) })} />
          </Field>
          <Field label="Efectivo o transferencia">
            <MedioPagoSelector valor={form.medio} onChange={(m) => setForm({ ...form, medio: m })} />
          </Field>
        </FormGrid>
      </Modal>
    </div>
  );
}
