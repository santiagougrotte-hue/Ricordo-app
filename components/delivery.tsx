"use client";

// Ventas → Delivery: una carga por noche con cuántas se vendieron de cada gusto en Taccy.

import React, { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useStoreV2 } from "@/lib/store-v2";
import { usePeriod } from "@/lib/period";
import { useToast } from "@/lib/toast";
import { calcularStock, estadoCobroPedido, fARS, fNum, inPeriod } from "@/lib/calc-v2";
import { fFechaCorta } from "@/lib/calc";
import {
  aCobrarPedido, acreditarNoche, comisionDe, comisionPedido, configDelivery, descuentoTotalPct, esDelivery,
  guardarNoche, nochesDelivery, resumenDelivery, variantesParaDelivery,
} from "@/lib/delivery";
import type { Pedido } from "@/lib/types-v2";
import { Modal } from "@/components/Modal";
import { Alert, Badge, Button, Card, EmptyState, Field, FormGrid, InfoRow, Input, KpiCard, StatGrid, TableWrap, Td, Th, TrHover } from "@/components/ui";

const hoyIso = () => new Date().toLocaleDateString("sv-SE");

/** Alta y corrección de una noche. `noche: null` = nueva. */
export function ModalNoche({ noche, onClose }: { noche: Pedido | null; onClose: () => void }) {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const cfg = configDelivery(data);
  const itemsNoche = noche ? data.pedido_items.filter((i) => i.pedido_id === noche.id) : [];
  const itemDe = (id: string) => itemsNoche.find((i) => i.producto_variante_id === id);

  const [fecha, setFecha] = useState(noche?.fecha ?? hoyIso());
  const [cantidades, setCantidades] = useState<Record<string, number>>(() => Object.fromEntries(itemsNoche.map((i) => [i.producto_variante_id ?? "", i.cantidad])));
  const [precios, setPrecios] = useState<Record<string, number>>({});
  const [verTodo, setVerTodo] = useState(false);

  // Un gusto que se dejó de vender sigue apareciendo al corregir una noche vieja que lo tenía.
  const disponibles = variantesParaDelivery(data);
  const extras = data.producto_variantes.filter((v) => itemDe(v.id) && !disponibles.some((d) => d.id === v.id));
  const todas = [...disponibles, ...extras];
  const principales = todas.filter((v) => esDelivery(data, v) || itemDe(v.id));
  const visibles = verTodo ? todas : principales;
  const hayPizzas = todas.some((v) => data.productos.find((p) => p.id === v.producto_id)?.linea === "Pizza");

  const precioDe = (id: string) => precios[id] ?? itemDe(id)?.precio_unitario ?? cfg.precios[id] ?? data.producto_variantes.find((v) => v.id === id)?.precio_venta ?? 0;
  const lineas = todas.map((v) => ({ variante_id: v.id, cantidad: cantidades[v.id] ?? 0, precio: precioDe(v.id) })).filter((l) => l.cantidad > 0);
  const vendido = lineas.reduce((a, l) => a + l.cantidad * l.precio, 0);
  const acreditada = !!noche && estadoCobroPedido(data, noche) === "Cobrado";
  const comision = acreditada ? Math.max(0, vendido - aCobrarPedido(noche)) : comisionDe(vendido, cfg);
  const repetida = nochesDelivery(data).some((p) => p.fecha === fecha && p.id !== noche?.id);

  const sumar = (id: string, n: number) => setCantidades((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + n) }));

  function guardar() {
    if (lineas.length === 0) return toast("Cargá cuántas vendiste de al menos un gusto", "error");
    if (lineas.some((l) => l.precio <= 0)) return toast("Falta el precio de un gusto", "error");
    if (!fecha || repetida) return toast("Ya cargaste esa noche: corregila desde la lista", "error");
    setData((d) => guardarNoche(d, { id: noche?.id, fecha, lineas, notas: noche?.notas }));
    toast(noche ? "Noche corregida" : "Noche cargada");
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={noche ? `${cfg.app}: noche del ${fFechaCorta(noche.fecha)}` : `Cargar noche de ${cfg.app}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar}>Guardar noche</Button>
        </>
      }
    >
      <Field label="Fecha">
        <Input type="date" value={fecha} max={hoyIso()} onChange={(e) => setFecha(e.target.value)} />
      </Field>
      {repetida && (
        <div className="mt-3">
          <Alert kind="warning">Ya cargaste esa noche. Cerrá y corregila desde la lista.</Alert>
        </div>
      )}
      {!hayPizzas && (
        <div className="mt-3">
          <Alert kind="info">Todavía no hay pizzas. Cargá cada gusto en Productos, con línea Pizza, y aparece acá.</Alert>
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2 text-[11.5px] sm:gap-3 text-text3" aria-hidden="true">
        <span className="w-[84px] sm:w-[104px]">En {cfg.app}, $</span>
        <span className="w-[120px] text-center">Vendidas</span>
      </div>
      <div className="divide-y divide-border">
        {visibles.map((v) => {
          const n = cantidades[v.id] ?? 0;
          const enFreezer = Math.floor(calcularStock(data, "producto", v.producto_id) / (v.unidades_por_paquete || 1)) + (itemDe(v.id)?.cantidad ?? 0);
          const nombre = v.nombre.trim();
          return (
            <div key={v.id} className="flex items-center gap-2 py-3 sm:gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium text-text">{nombre}</div>
                <div className={`text-[12px] ${n > Math.max(0, enFreezer) ? "text-orange" : "text-text3"}`}>{enFreezer > 0 ? `${fNum(enFreezer, 0)} en el freezer` : "Sin stock cargado"}</div>
              </div>
              <div className="w-[84px] shrink-0 sm:w-[104px]">
                <Input type="number" aria-label={`Precio de ${nombre} en ${cfg.app}`} value={precioDe(v.id)} onChange={(e) => setPrecios({ ...precios, [v.id]: Number(e.target.value) })} />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" aria-label={`Una ${nombre} menos`} disabled={n === 0} onClick={() => sumar(v.id, -1)} className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface2 text-text disabled:opacity-40">
                  <Minus className="h-4 w-4" />
                </button>
                <span aria-label={`${nombre}: cantidad`} className="w-8 text-center text-[17px] font-semibold text-text [font-variant-numeric:tabular-nums]">
                  {n}
                </span>
                <button type="button" aria-label={`Una ${nombre} más`} onClick={() => sumar(v.id, 1)} className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface2 text-text">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {todas.length > principales.length && (
        <Button size="sm" variant="ghost" onClick={() => setVerTodo(!verTodo)}>
          {verTodo ? "Ver solo pizzas y lasaña" : "Sumar otros productos"}
        </Button>
      )}

      <div className="mt-4 rounded-lg border border-border bg-surface2 p-4">
        <InfoRow label="Vendiste" value={fARS(vendido)} />
        <InfoRow label={acreditada ? "Se quedaron la app y Mercado Pago" : `Comisión de ${cfg.app} y Mercado Pago (${fNum(descuentoTotalPct(cfg), 1)}%)`} value={`−${fARS(comision)}`} />
        <InfoRow label={acreditada ? "Ya te acreditaron" : "Te van a acreditar"} value={<strong className="text-green">{fARS(vendido - comision)}</strong>} />
      </div>
    </Modal>
  );
}

function ModalAcreditar({ noche, onClose }: { noche: Pedido; onClose: () => void }) {
  const { setData } = useStoreV2();
  const { toast } = useToast();
  const esperado = aCobrarPedido(noche);
  const [monto, setMonto] = useState(esperado);
  const [fecha, setFecha] = useState(hoyIso());
  const diferencia = monto - esperado;

  function guardar() {
    if (monto <= 0 || monto > noche.total) return toast(`El monto tiene que estar entre $1 y ${fARS(noche.total)}`, "error");
    setData((d) => acreditarNoche(d, noche.id, monto, fecha));
    toast("Sumado a la caja de Mercado Pago");
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Acreditación del ${fFechaCorta(noche.fecha)}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar}>Guardar</Button>
        </>
      }
    >
      <InfoRow label="Vendiste" value={fARS(noche.total)} />
      <InfoRow label="Calculado por la app" value={fARS(esperado)} />
      <div className="mt-3">
        <FormGrid>
          <Field label="¿Cuánto entró en Mercado Pago?">
            <Input type="number" value={monto} onChange={(e) => setMonto(Number(e.target.value))} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Field>
        </FormGrid>
      </div>
      {diferencia !== 0 && monto > 0 && (
        <p className="mt-3 text-[12.5px] text-text2">
          {diferencia < 0 ? `Entraron ${fARS(-diferencia)} menos: se suman a la comisión de esa noche.` : `Entraron ${fARS(diferencia)} más: se descuentan de la comisión de esa noche.`}
        </p>
      )}
    </Modal>
  );
}

function ModalCondiciones({ onClose }: { onClose: () => void }) {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [f, setF] = useState(configDelivery(data));
  function guardar() {
    if (f.comision_pct < 0 || f.mercado_pago_pct < 0 || f.dias_acreditacion < 0 || descuentoTotalPct(f) >= 100) return toast("Revisá los porcentajes", "error");
    setData((d) => ({ ...d, configuracion: { ...d.configuracion, delivery: { ...f, precios: configDelivery(d).precios } } }));
    toast("Condiciones guardadas: valen para las próximas noches");
    onClose();
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Condiciones de ${f.app}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar}>Guardar</Button>
        </>
      }
    >
      <FormGrid>
        <Field label="Comisión de la app, % sin IVA">
          <Input type="number" step="0.01" value={f.comision_pct} onChange={(e) => setF({ ...f, comision_pct: Number(e.target.value) })} />
        </Field>
        <Field label="Mercado Pago, % sin IVA">
          <Input type="number" step="0.01" value={f.mercado_pago_pct} onChange={(e) => setF({ ...f, mercado_pago_pct: Number(e.target.value) })} />
        </Field>
        <Field label="Días hasta que acreditan">
          <Input type="number" value={f.dias_acreditacion} onChange={(e) => setF({ ...f, dias_acreditacion: Number(e.target.value) })} />
        </Field>
      </FormGrid>
      <p className="mt-3 text-[12.5px] text-text2">Con IVA te descuentan {fNum(descuentoTotalPct(f), 2)}% de cada venta.</p>
    </Modal>
  );
}

export function DeliveryTab() {
  const { data } = useStoreV2();
  const { mes, anio } = usePeriod();
  const cfg = configDelivery(data);
  const [modal, setModal] = useState<"" | "nueva" | "condiciones">("");
  const [editando, setEditando] = useState<Pedido | null>(null);
  const [acreditando, setAcreditando] = useState<Pedido | null>(null);

  const todas = useMemo(() => nochesDelivery(data), [data]);
  const noches = todas.filter((p) => inPeriod(p.fecha, mes, anio));
  const r = resumenDelivery(data, noches);
  const pendientes = todas.filter((p) => estadoCobroPedido(data, p) !== "Cobrado");
  const falta = pendientes.reduce((a, p) => a + aCobrarPedido(p), 0);
  const queda = r.gustos.reduce((a, g) => a + g.queda, 0);
  const sinCosto = r.gustos.filter((g) => g.sin_costo);

  return (
    <div>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => setModal("condiciones")}>
          Condiciones de {cfg.app}
        </Button>
        <Button onClick={() => setModal("nueva")}>+ Cargar noche</Button>
      </div>

      <StatGrid>
        <KpiCard label="Vendiste este mes" value={fARS(r.vendido)} sub={`${fNum(r.unidades, 0)} unidades en ${noches.length} ${noches.length === 1 ? "noche" : "noches"}`} color="blue" />
        <KpiCard label="Comisión" value={fARS(r.comision)} sub={`${cfg.app} y Mercado Pago`} color="orange" />
        <KpiCard label="Te queda" value={fARS(queda)} sub="Ya restados comisión e insumos" color="green" />
        <KpiCard label="Falta que acrediten" value={fARS(falta)} sub={pendientes.length ? `${pendientes.length} ${pendientes.length === 1 ? "noche" : "noches"}` : "Todo al día"} color="purple" />
      </StatGrid>

      {sinCosto.length > 0 && <Alert kind="warning">Sin receta cargada: {sinCosto.map((g) => g.nombre).join(", ")}. Lo que te queda da de más hasta que la cargues.</Alert>}

      <Card title="Noches">
        {noches.length === 0 ? (
          <EmptyState text="Todavía no cargaste noches en este mes." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Vendiste</Th>
                  <Th>Total</Th>
                  <Th>Comisión</Th>
                  <Th>Te acreditan</Th>
                  <Th>Estado</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {noches.map((p) => {
                  const cobrada = estadoCobroPedido(data, p) === "Cobrado";
                  return (
                    <TrHover key={p.id}>
                      <Td main>{fFechaCorta(p.fecha)}</Td>
                      <Td>{data.pedido_items.filter((i) => i.pedido_id === p.id).map((i) => `${i.cantidad} ${i.nombre_historico.trim()}`).join(", ")}</Td>
                      <Td>{fARS(p.total)}</Td>
                      <Td className="text-orange">−{fARS(comisionPedido(p))}</Td>
                      <Td className="text-green">{fARS(aCobrarPedido(p))}</Td>
                      <Td>
                        {cobrada ? <Badge color="green">Acreditado</Badge> : <Badge color={p.fecha_vencimiento && p.fecha_vencimiento < hoyIso() ? "red" : "blue"}>{p.fecha_vencimiento ? `Llega el ${fFechaCorta(p.fecha_vencimiento)}` : "Pendiente"}</Badge>}
                      </Td>
                      <Td>
                        <div className="flex justify-end gap-1.5">
                          {!cobrada && (
                            <Button size="sm" onClick={() => setAcreditando(p)}>
                              Ya me acreditaron
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setEditando(p)}>
                            Editar
                          </Button>
                        </div>
                      </Td>
                    </TrHover>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      {r.gustos.length > 0 && (
        <div className="mt-4">
        <Card title="Por gusto">
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Gusto</Th>
                  <Th>Vendidas</Th>
                  <Th>Total</Th>
                  <Th>Comisión</Th>
                  <Th>Costo</Th>
                  <Th>Te queda</Th>
                </tr>
              </thead>
              <tbody>
                {r.gustos.map((g) => (
                  <TrHover key={g.variante_id}>
                    <Td main>{g.nombre}</Td>
                    <Td>{fNum(g.cantidad, 0)}</Td>
                    <Td>{fARS(g.vendido)}</Td>
                    <Td className="text-orange">−{fARS(g.comision)}</Td>
                    <Td>{g.sin_costo ? "Sin receta" : `−${fARS(g.costo)}`}</Td>
                    <Td className="text-green">{fARS(g.queda)}</Td>
                  </TrHover>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
        </div>
      )}

      {modal === "nueva" && <ModalNoche noche={null} onClose={() => setModal("")} />}
      {modal === "condiciones" && <ModalCondiciones onClose={() => setModal("")} />}
      {editando && <ModalNoche noche={editando} onClose={() => setEditando(null)} />}
      {acreditando && <ModalAcreditar noche={acreditando} onClose={() => setAcreditando(null)} />}
    </div>
  );
}
