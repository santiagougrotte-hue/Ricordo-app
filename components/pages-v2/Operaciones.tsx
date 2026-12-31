"use client";

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { MedioPagoEtiqueta, MedioPagoSelector } from "@/components/medio-pago";
import { MEDIOS } from "@/lib/medios-pago";
import type { MedioPago } from "@/lib/types-v2";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import { uid } from "@/lib/id";
import {
  Card,
  Button,
  TableWrap,
  Th,
  Td,
  TrHover,
  EmptyState,
  Badge,
  FormGrid,
  Field,
  Input,
  Select,
  Textarea,
  SearchInput,
  Alert,
} from "@/components/ui";
import { Modal } from "@/components/Modal";
import {
  consumoInsumosProduccion,
  gramosRellenoPorUnidad,
  gustosSinVarianteActiva,
  insumosRellenoControlados,
  kgRellenoDisponible,
  kgRellenoParaCajasGusto,
  movimientosTandaRelleno,
  ORIGEN_TANDA_RELLENO,
  quitarProduccion,
  recalcularConsumoProduccion,
  registrarProduccion,
  resumenRellenos,
  unidadesPorCajaStock,
  usaRellenoCocido,
  usaRellenoPorUnidad,
} from "@/lib/rellenos";
import { fARS, fNum, deshacerSaldoHistoricoCompra } from "@/lib/calc-v2";
import { alertaDeCarga, aplicarPreciosNormales, quitarCompraYPrecios, unidadesAKilos } from "@/lib/precios-compras";
import { insumosElegibles } from "@/lib/insumos-uso";
import { agregarLotes, lotesVigentes } from "@/lib/vencimientos";
import { CamposVencimiento, ResumenVencimiento, crearLote, formVencimiento, type FormVencimiento } from "@/components/vencimientos";
import { PreciosPorRevisar } from "@/components/precios-compras";
import type { EstadoPagoCompra, Insumo, RicordoDataV2 } from "@/lib/types-v2";
import type { Proveedor } from "@/lib/types";

interface ItemCompraForm {
  insumo_id: string;
  cantidad: number;
  precio_unitario: number;
  /** Cargado en unidades (huevos) aunque el insumo se costee por kilo. */
  en_unidades?: boolean;
  /** Dónde se guarda y cuándo vence. Sin tocar, queda lo que corresponda a ese insumo. */
  vencimiento?: FormVencimiento;
}
function itemCompraVacio(): ItemCompraForm {
  return { insumo_id: "", cantidad: 0, precio_unitario: 0 };
}

export function ComprasTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    proveedor_id: "",
    fecha: new Date().toLocaleDateString("sv-SE"),
    descripcion: "",
    estado_pago: "pagado" as EstadoPagoCompra,
    metodo_pago: null as MedioPago | null,
    notas: "",
    items: [itemCompraVacio()],
  });

  const proveedorNombre = (id: string) => data.proveedores.find((p) => p.id === id)?.nombre ?? "—";
  const insumoNombre = (id: string) => data.insumos.find((i) => i.id === id)?.nombre ?? "(eliminado)";
  const compras = useMemo(() => [...data.compras].sort((a, b) => b.fecha.localeCompare(a.fecha)), [data.compras]);

  function actualizarItem(idx: number, patch: Partial<ItemCompraForm>) {
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) }));
  }
  function agregarItem() {
    setForm((f) => ({ ...f, items: [...f.items, itemCompraVacio()] }));
  }
  function quitarItem(idx: number) {
    setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));
  }
  /** Lo que se guarda: siempre en la unidad con la que se costea el insumo. */
  function enUnidadDeCosteo(it: ItemCompraForm): { cantidad: number; precio_unitario: number } {
    const peso = data.insumos.find((i) => i.id === it.insumo_id)?.peso_unitario_g;
    return it.en_unidades && peso ? unidadesAKilos(it.cantidad, it.precio_unitario, peso) : { cantidad: it.cantidad, precio_unitario: it.precio_unitario };
  }
  const total = form.items.reduce((acc, i) => acc + i.cantidad * i.precio_unitario, 0);

  function guardar() {
    if (!form.proveedor_id) {
      toast("Elegí un proveedor", "error");
      return;
    }
    const itemsValidos = form.items.filter((i) => i.insumo_id && i.cantidad > 0).map((i) => ({ ...i, ...enUnidadDeCosteo(i) }));
    if (itemsValidos.length === 0) {
      toast("Agregá al menos un insumo", "error");
      return;
    }
    if (form.estado_pago === "pagado" && !form.metodo_pago) {
      toast("Elegí si la pagaste en efectivo o por transferencia", "error");
      return;
    }
    const compraId = uid("COM");
    const totalCompra = itemsValidos.reduce((acc, i) => acc + i.cantidad * i.precio_unitario, 0);
    const conCompra = (d: RicordoDataV2): RicordoDataV2 => ({
      ...d,
      compras: [
        ...d.compras,
        {
          id: compraId,
          fecha: form.fecha,
          proveedor_id: form.proveedor_id,
          descripcion: form.descripcion || undefined,
          estado_pago: form.estado_pago,
          metodo_pago: form.metodo_pago || undefined,
          total: totalCompra,
          notas: form.notas || undefined,
        },
      ],
      compra_items: [
        ...d.compra_items,
        ...itemsValidos.map((i) => ({ id: uid("CI"), compra_id: compraId, insumo_id: i.insumo_id, cantidad: i.cantidad, precio_unitario: i.precio_unitario, subtotal: i.cantidad * i.precio_unitario })),
      ],
      inventario_movimientos: [
        ...d.inventario_movimientos,
        ...itemsValidos.map((i) => ({ id: uid("MOV"), fecha: form.fecha, tipo: "compra" as const, origen_tipo: "compra", origen_id: compraId, item_tipo: "insumo" as const, item_id: i.insumo_id, cantidad: i.cantidad })),
      ],
      movimientos_financieros:
        form.estado_pago === "pagado"
          ? [
              ...d.movimientos_financieros,
              { id: uid("MOVF"), fecha: form.fecha, tipo: "egreso" as const, concepto: `Compra ${compraId}`, monto: totalCompra, metodo_pago: form.metodo_pago || undefined, origen_tipo: "compra_pago", origen_id: compraId, estado: "confirmado" as const },
            ]
          : d.movimientos_financieros,
    });
    // Afuera del setData para poder contar qué cambió; adentro se recalcula sobre el estado más nuevo.
    const { aplicados, dudosos } = aplicarPreciosNormales(conCompra(data), compraId);
    setData((d) => {
      const lotes = itemsValidos
        .filter((i) => d.insumos.find((x) => x.id === i.insumo_id)?.tipo === "ingrediente")
        .map((i) => crearLote(d, "insumo", i.insumo_id, i.cantidad, i.vencimiento ?? formVencimiento(d, "insumo", i.insumo_id, form.fecha), compraId))
        .filter((l) => l.vence);
      return agregarLotes(aplicarPreciosNormales(conCompra(d), compraId).data, lotes);
    });
    const avisos = [
      aplicados.length > 0 && `costeo actualizado: ${aplicados.map((p) => p.insumo.nombre.trim()).join(", ")}`,
      dudosos.length > 0 && `revisá el precio de ${dudosos.map((p) => p.insumo.nombre.trim()).join(", ")}`,
    ].filter(Boolean);
    toast(avisos.length > 0 ? `Compra registrada · ${avisos.join(" · ")}` : "Compra registrada");
    setModalOpen(false);
    setForm({ proveedor_id: "", fecha: new Date().toLocaleDateString("sv-SE"), descripcion: "", estado_pago: "pagado", metodo_pago: null, notas: "", items: [itemCompraVacio()] });
  }

  function deshacerHistorico(compraId: string) {
    setData((d) => deshacerSaldoHistoricoCompra(d, compraId));
    toast(`Compra ${compraId} vuelve a estar pendiente de pago`);
  }

  function eliminar(compraId: string) {
    if (!window.confirm("¿Eliminar esta compra? También revierte el stock que sumó, los pagos que tenga cargados y el precio de sus insumos vuelve al de la compra anterior.")) return;
    setData((d) => quitarCompraYPrecios(d, compraId));
    toast("Compra eliminada");
  }

  function marcarPagada(compraId: string, medio: MedioPago) {
    setData((d) => {
      const compra = d.compras.find((c) => c.id === compraId);
      if (!compra) return d;
      const yaTieneMov = d.movimientos_financieros.some((m) => m.origen_tipo === "compra_pago" && m.origen_id === compraId);
      return {
        ...d,
        compras: d.compras.map((c) => (c.id === compraId ? { ...c, estado_pago: "pagado", metodo_pago: medio } : c)),
        movimientos_financieros: yaTieneMov
          ? d.movimientos_financieros
          : [
              ...d.movimientos_financieros,
              { id: uid("MOVF"), fecha: new Date().toLocaleDateString("sv-SE"), tipo: "egreso" as const, concepto: `Compra ${compraId}`, monto: compra.total, metodo_pago: medio, origen_tipo: "compra_pago", origen_id: compraId, estado: "confirmado" as const },
            ],
      };
    });
    toast("Compra marcada como pagada");
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setModalOpen(true)}>+ Nueva compra</Button>
      </div>
      <PreciosPorRevisar />
      <Card>
        {compras.length === 0 ? (
          <EmptyState text="No hay compras registradas." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Proveedor</Th>
                  <Th>Total</Th>
                  <Th>Estado de pago</Th>
                  <Th>Acciones</Th>
                </tr>
              </thead>
              <tbody>
                {compras.map((c) => {
                  const items = data.compra_items.filter((i) => i.compra_id === c.id);
                  return (
                    <React.Fragment key={c.id}>
                      <tr className="bg-surface2/60">
                        <Td colSpan={5} className="py-2">
                          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                              <span className="font-semibold text-text">{c.fecha}</span>
                              <span className="text-text3">·</span>
                              <span className="font-medium text-text">{proveedorNombre(c.proveedor_id)}</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="text-[12.5px]">
                                <span className="text-text3">Total:&nbsp;</span>
                                <span className="font-semibold text-accent">{fARS(c.total)}</span>
                              </span>
                              {c.saldo_historico ? (
                                <>
                                  <Badge color="blue">Saldado (histórico) el {c.saldado_el}</Badge>
                                  <Button size="sm" variant="ghost" onClick={() => deshacerHistorico(c.id)}>
                                    Deshacer
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Badge color={c.estado_pago === "pagado" ? "green" : "orange"}>{c.estado_pago}</Badge>
                                  {c.estado_pago === "pagado" && c.metodo_pago && (
                                    <span className="text-[12px]">
                                      <MedioPagoEtiqueta metodo={c.metodo_pago} />
                                    </span>
                                  )}
                                  {c.estado_pago === "pendiente" && (
                                    <Select
                                      aria-label="Marcar pagada con"
                                      value=""
                                      onChange={(e) => e.target.value && marcarPagada(c.id, e.target.value as MedioPago)}
                                      style={{ width: 150, padding: "4px 8px" }}
                                    >
                                      <option value="">Marcar pagada…</option>
                                      {MEDIOS.map((m) => (
                                        <option key={m}>{m}</option>
                                      ))}
                                    </Select>
                                  )}
                                </>
                              )}
                              <Button size="sm" variant="danger" onClick={() => eliminar(c.id)}>
                                Eliminar
                              </Button>
                            </div>
                          </div>
                        </Td>
                      </tr>
                      {items.map((i) => (
                        <TrHover key={i.id}>
                          <Td></Td>
                          <Td main>{insumoNombre(i.insumo_id)}</Td>
                          <Td colSpan={3}>
                            {fNum(i.cantidad, 2)} × {fARS(i.precio_unitario)} = {fARS(i.subtotal)}
                          </Td>
                        </TrHover>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nueva compra"
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={guardar}>Guardar</Button>
          </>
        }
      >
        <FormGrid>
          <Field label="Proveedor">
            <Select value={form.proveedor_id} onChange={(e) => setForm({ ...form, proveedor_id: e.target.value })}>
              <option value="">Seleccionar…</option>
              {data.proveedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
          <Field label="Estado de pago">
            <Select value={form.estado_pago} onChange={(e) => setForm({ ...form, estado_pago: e.target.value as EstadoPagoCompra })}>
              <option value="pagado">Pagado</option>
              <option value="pendiente">Pendiente</option>
            </Select>
          </Field>
          <Field label={form.estado_pago === "pagado" ? "La pagaste con" : "La vas a pagar con (opcional)"}>
            <MedioPagoSelector valor={form.metodo_pago} onChange={(m) => setForm({ ...form, metodo_pago: m })} />
          </Field>
          <Field label="Notas" full>
            <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          </Field>
        </FormGrid>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-text3">Insumos</span>
            <Button size="sm" variant="ghost" onClick={agregarItem}>
              + Agregar insumo
            </Button>
          </div>
          {form.items.map((it, idx) => (
            <div key={idx} className="mb-2 flex flex-wrap items-end gap-2 rounded-md border border-border bg-surface2/40 p-2.5">
              <div className="w-full sm:w-auto sm:flex-[2]">
                <Select value={it.insumo_id} onChange={(e) => actualizarItem(idx, { insumo_id: e.target.value, vencimiento: undefined, en_unidades: !!data.insumos.find((i) => i.id === e.target.value)?.peso_unitario_g })}>
                  <option value="">Insumo…</option>
                  {insumosElegibles(data).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nombre}
                    </option>
                  ))}
                </Select>
              </div>
              <Input type="number" placeholder="Cant." className="w-[calc(50%-4px)] sm:w-24" value={it.cantidad} onChange={(e) => actualizarItem(idx, { cantidad: Number(e.target.value) })} />
              <Input
                type="number"
                placeholder="Precio unit."
                className="w-[calc(50%-4px)] sm:w-28"
                value={it.precio_unitario}
                onChange={(e) => actualizarItem(idx, { precio_unitario: Number(e.target.value) })}
              />
              <div className="w-[calc(50%-4px)] shrink-0 text-right text-[12.5px] font-medium text-accent sm:w-28">{fARS(it.cantidad * it.precio_unitario)}</div>
              <button onClick={() => quitarItem(idx)} disabled={form.items.length === 1} className="text-red hover:text-red/70 disabled:opacity-30">
                <X className="h-4 w-4" />
              </button>
              <DetalleItemCompra
                insumo={data.insumos.find((i) => i.id === it.insumo_id)}
                item={it}
                final={enUnidadDeCosteo(it)}
                onChange={(patch) => actualizarItem(idx, patch)}
              />
              {data.insumos.find((i) => i.id === it.insumo_id)?.tipo === "ingrediente" && (
                <details className="w-full text-[12.5px] text-text2">
                  <summary className="cursor-pointer py-1.5">
                    <ResumenVencimiento id={it.insumo_id} value={it.vencimiento ?? formVencimiento(data, "insumo", it.insumo_id, form.fecha)} />
                  </summary>
                  <div className="pt-2">
                    <CamposVencimiento
                      tipo="insumo"
                      id={it.insumo_id}
                      value={it.vencimiento ?? formVencimiento(data, "insumo", it.insumo_id, form.fecha)}
                      onChange={(vencimiento) => actualizarItem(idx, { vencimiento })}
                    />
                  </div>
                </details>
              )}
            </div>
          ))}
          <div className="mt-2 flex justify-end text-sm">
            <span className="text-text3">Total:&nbsp;</span>
            <span className="font-semibold text-accent">{fARS(total)}</span>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Debajo de cada insumo de la compra: en qué unidad va, y cómo queda el precio del costeo al guardar. */
function DetalleItemCompra({
  insumo,
  item,
  final,
  onChange,
}: {
  insumo?: Insumo;
  item: ItemCompraForm;
  final: { cantidad: number; precio_unitario: number };
  onChange: (patch: Partial<ItemCompraForm>) => void;
}) {
  if (!insumo) return null;
  const unidad = insumo.unidad.trim().toLowerCase();
  const alerta = alertaDeCarga(insumo, final.cantidad, final.precio_unitario);
  const pct = insumo.precio_actual > 0 && final.precio_unitario > 0 ? Math.round((final.precio_unitario / insumo.precio_actual - 1) * 100) : null;
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-text3" aria-live="polite">
      {insumo.peso_unitario_g ? (
        <Select
          aria-label={`Cómo compraste ${insumo.nombre.trim()}`}
          value={item.en_unidades ? "unidades" : "costeo"}
          onChange={(e) => onChange({ en_unidades: e.target.value === "unidades" })}
          style={{ width: 170, padding: "4px 8px" }}
        >
          <option value="unidades">Cantidad en unidades</option>
          <option value="costeo">Cantidad en {unidad}</option>
        </Select>
      ) : (
        <span>Cantidad en {unidad}, precio por {unidad}.</span>
      )}
      {final.precio_unitario > 0 && (
        <span>
          Costeo: {insumo.precio_actual > 0 ? fARS(insumo.precio_actual) : "sin precio"} → <b className="text-text">{fARS(final.precio_unitario)}</b> por {unidad}
          {pct !== null && ` (${pct > 0 ? "+" : ""}${pct}%)`}
        </span>
      )}
      {alerta === "al_reves" && (
        <span className="flex flex-wrap items-center gap-2 font-medium text-orange">
          Parece que cantidad y precio están al revés.
          <Button size="sm" variant="ghost" onClick={() => onChange({ cantidad: item.precio_unitario, precio_unitario: item.cantidad })}>
            Darlos vuelta
          </Button>
        </span>
      )}
      {alerta === "cambio_grande" && <span className="font-medium text-orange">Cambia mucho: revisá la unidad. Si lo guardás así, el costeo no se mueve hasta que lo confirmes.</span>}
    </div>
  );
}

function proveedorVacio(): Omit<Proveedor, "id"> {
  return { nombre: "", contacto: "", telefono: "", email: "", notas: "" };
}

export function ProveedoresTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState(proveedorVacio());

  const filtrados = data.proveedores.filter((p) => !search || p.nombre.toLowerCase().includes(search.toLowerCase()));

  function abrirNuevo() {
    setEditando(null);
    setForm(proveedorVacio());
    setModalOpen(true);
  }
  function abrirEdicion(p: Proveedor) {
    setEditando(p.id);
    setForm({ nombre: p.nombre, contacto: p.contacto ?? "", telefono: p.telefono ?? "", email: p.email ?? "", notas: p.notas ?? "" });
    setModalOpen(true);
  }
  function guardar() {
    if (!form.nombre.trim()) {
      toast("El nombre es obligatorio", "error");
      return;
    }
    if (editando) {
      setData((d) => ({ ...d, proveedores: d.proveedores.map((p) => (p.id === editando ? { ...p, ...form } : p)) }));
      toast("Proveedor actualizado");
    } else {
      setData((d) => ({ ...d, proveedores: [...d.proveedores, { id: uid("PROV"), ...form }] }));
      toast("Proveedor creado");
    }
    setModalOpen(false);
  }
  function eliminar(id: string) {
    if (data.compras.some((c) => c.proveedor_id === id)) {
      toast("No se puede eliminar: tiene compras asociadas", "error");
      return;
    }
    setData((d) => ({ ...d, proveedores: d.proveedores.filter((p) => p.id !== id) }));
    toast("Proveedor eliminado", "info");
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-[180px] max-w-[300px] flex-1">
          <SearchInput placeholder="Buscar proveedor…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={abrirNuevo}>+ Nuevo proveedor</Button>
      </div>
      <Card>
        {filtrados.length === 0 ? (
          <EmptyState text="No hay proveedores cargados." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Nombre</Th>
                  <Th>Contacto</Th>
                  <Th>Teléfono</Th>
                  <Th>Acciones</Th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((p) => (
                  <TrHover key={p.id}>
                    <Td main>{p.nombre}</Td>
                    <Td>{p.contacto || "—"}</Td>
                    <Td>{p.telefono || "—"}</Td>
                    <Td>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => abrirEdicion(p)}>
                          Editar
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => eliminar(p.id)}>
                          Eliminar
                        </Button>
                      </div>
                    </Td>
                  </TrHover>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editando ? "Editar proveedor" : "Nuevo proveedor"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={guardar}>Guardar</Button>
          </>
        }
      >
        <FormGrid>
          <Field label="Nombre" full>
            <Input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          </Field>
          <Field label="Contacto">
            <Input value={form.contacto} onChange={(e) => setForm({ ...form, contacto: e.target.value })} />
          </Field>
          <Field label="Teléfono">
            <Input value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Notas" full>
            <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          </Field>
        </FormGrid>
      </Modal>
    </div>
  );
}

export function ProduccionTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const hoy = () => new Date().toLocaleDateString("sv-SE");
  const [form, setForm] = useState({ producto_id: "", cajas: 1, fecha: hoy(), notas: "", guardado: "freezer" as FormVencimiento["guardado"] });

  const nombreGusto = (p: (typeof data.produccion)[number]) => {
    const productoId = p.producto_id ?? data.producto_variantes.find((v) => v.id === p.producto_variante_id)?.producto_id;
    return data.productos.find((x) => x.id === productoId)?.nombre ?? data.producto_variantes.find((v) => v.id === p.producto_variante_id)?.nombre ?? "(eliminado)";
  };
  const producciones = useMemo(() => [...data.produccion].sort((a, b) => b.fecha.localeCompare(a.fecha)), [data.produccion]);
  const gustos = data.productos.filter((p) => p.activo);
  const esPasta = form.producto_id ? usaRellenoPorUnidad(data, form.producto_id) : true;
  const kgNecesarios = form.producto_id ? kgRellenoParaCajasGusto(data, form.producto_id, form.cajas) : 0;
  const kgDisponibles = form.producto_id ? kgRellenoDisponible(data, form.producto_id) : 0;
  const insumosAConsumir = useMemo(
    () => (form.producto_id && form.cajas > 0 ? consumoInsumosProduccion(data, form.producto_id, form.cajas) : []),
    [data, form.producto_id, form.cajas]
  );
  const gustosSinPresentacion = useMemo(() => new Set(gustosSinVarianteActiva(data).map((g) => g.producto_id)), [data]);
  const sinPresentacionActiva = form.producto_id ? gustosSinPresentacion.has(form.producto_id) : false;

  function registrar() {
    if (!form.producto_id || form.cajas <= 0) {
      toast("Elegí un gusto y una cantidad mayor a 0", "error");
      return;
    }
    // Armar descuenta masa, packaging y armado (con stock controlado) de la receta de la
    // presentación de referencia de ese gusto, y el relleno se controla por kilo cocido
    // (Operaciones → Rellenos) — ver consumoInsumosProduccion/registrarProduccion.
    const kgRelleno = kgRellenoParaCajasGusto(data, form.producto_id, form.cajas);
    const prdId = uid("PRD");
    setData((d) => {
      const lote = crearLote(d, "producto", form.producto_id, form.cajas, { guardado: form.guardado, cerrado: false, desde: form.fecha, vence_envase: "" }, prdId);
      return agregarLotes(registrarProduccion(d, { id: prdId, movId: uid("MOV"), producto_id: form.producto_id, cajas: form.cajas, fecha: form.fecha, notas: form.notas }), lote.vence ? [lote] : []);
    });
    const partes = [
      kgRelleno > 0 ? `${fNum(kgRelleno, 3)} kg de relleno` : null,
      insumosAConsumir.length > 0 ? `${insumosAConsumir.length} insumo(s)` : null,
    ].filter(Boolean);
    toast(partes.length > 0 ? `Producción registrada: se usaron ${partes.join(" y ")}` : "Producción registrada");
    setModalOpen(false);
    setForm({ producto_id: "", cajas: 1, fecha: hoy(), notas: "", guardado: "freezer" });
  }

  function eliminar(id: string) {
    if (!window.confirm("¿Eliminar esta producción? También revierte el stock de terminados y los insumos que haya descontado.")) return;
    setData((d) => quitarProduccion(d, id));
    toast("Producción eliminada");
  }

  // Si la receta se corrige DESPUÉS de registrar una producción (ej. faltaba "unidades por
  // paquete" y la masa se había quedado sin descontar), esta producción vieja no se entera sola —
  // hay que recalcularla a propósito con los datos de ahora.
  function recalcular(p: (typeof data.produccion)[number]) {
    const productoId = p.producto_id ?? data.producto_variantes.find((v) => v.id === p.producto_variante_id)?.producto_id;
    const consumo = productoId ? consumoInsumosProduccion(data, productoId, p.cantidad) : [];
    setData((d) => recalcularConsumoProduccion(d, p.id));
    toast(
      consumo.length > 0
        ? `Recalculado: ahora descuenta ${consumo.length} insumo(s)`
        : "Recalculado: esta producción sigue sin insumos para descontar — revisá la receta y la presentación de referencia de ese gusto"
    );
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setModalOpen(true)}>+ Registrar producción</Button>
      </div>
      <Card>
        {producciones.length === 0 ? (
          <EmptyState text="No hay producción registrada." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Gusto</Th>
                  <Th>Cajas</Th>
                  <Th>Relleno usado</Th>
                  <Th>Notas</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {producciones.map((p) => (
                  <TrHover key={p.id}>
                    <Td>{p.fecha}</Td>
                    <Td main>{nombreGusto(p)}</Td>
                    <Td>{fNum(p.cantidad, 0)}</Td>
                    <Td>{p.kg_relleno ? `${fNum(p.kg_relleno, 3)} kg` : "—"}</Td>
                    <Td>{p.notas ?? "—"}</Td>
                    <Td>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => recalcular(p)}>
                          Recalcular
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => eliminar(p.id)}>
                          Eliminar
                        </Button>
                      </div>
                    </Td>
                  </TrHover>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Registrar producción"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={registrar}>Registrar</Button>
          </>
        }
      >
        <FormGrid>
          <Field label="Gusto" full>
            <Select value={form.producto_id} onChange={(e) => setForm({ ...form, producto_id: e.target.value })}>
              <option value="">Seleccionar…</option>
              {gustos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={esPasta ? "Cajas de 12 armadas" : "Unidades producidas"}>
            <Input type="number" value={form.cajas} onChange={(e) => setForm({ ...form, cajas: Number(e.target.value) })} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
          <Field label="Notas" full>
            <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          </Field>
        </FormGrid>
        {form.producto_id && (
          <div className="mt-3.5">
            <CamposVencimiento tipo="producto" id={form.producto_id} sinFecha value={{ guardado: form.guardado, cerrado: false, desde: form.fecha, vence_envase: "" }} onChange={(v) => setForm({ ...form, guardado: v.guardado })} />
          </div>
        )}
        {kgNecesarios > 0 && (
          <div className="mt-3">
            <Alert kind={kgNecesarios > kgDisponibles ? "warning" : "info"}>
              Usa {fNum(kgNecesarios, 3)} kg de relleno cocido. Disponible: {fNum(kgDisponibles, 3)} kg.
              {kgNecesarios > kgDisponibles && " No alcanza con lo cargado: revisá la tanda en Producción → Rellenos."}
            </Alert>
          </div>
        )}
        {sinPresentacionActiva && (
          <div className="mt-3">
            <Alert kind="warning">
              Este gusto no tiene ninguna presentación activa en Productos → Variantes, así que no hay de dónde sacar la receta de
              referencia: esta producción va a sumar al freezer pero NO va a descontar masa, packaging ni armado. Activá al menos una
              presentación de este gusto para que el descuento funcione.
            </Alert>
          </div>
        )}
        {insumosAConsumir.length > 0 && (
          <div className="mt-3">
            <p className="mb-2 text-[11.5px] text-text3">
              Esto va a descontar (masa, packaging y armado con stock controlado, según la presentación de referencia de este gusto):
            </p>
            <ul className="space-y-1 text-[12.5px] text-text2">
              {insumosAConsumir.map((i) => (
                <li key={i.insumo_id}>
                  {i.nombre}: {fNum(i.cantidad, 3)} {i.unidad}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-2 text-[11.5px] text-text3">
          Armar descuenta masa, packaging y armado; vender solo mueve el producto terminado del freezer.
        </p>
      </Modal>
    </div>
  );
}

export function RellenosTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const hoy = new Date().toLocaleDateString("sv-SE");
  const [form, setForm] = useState({ producto_id: "", kg: 0, fecha: hoy, notas: "", guardado: "heladera" as FormVencimiento["guardado"] });
  const fechaTanda = useMemo(() => new Map(lotesVigentes(data, hoy).map((l) => [l.origen_id, l])), [data, hoy]);
  // Insumos del relleno con stock controlado (ej. almendras compradas en cantidad) — a diferencia
  // del resto del relleno, que se compra fresco para la tanda y no lleva stock, estos sí hay que
  // descontarlos cuando se carga la tanda. undefined = sigue la sugerencia en vivo (cantidad_por_kg
  // × kilos); un número = el usuario ya lo corrigió a mano y queda fijo aunque cambien los kilos.
  const [cantidadesInsumos, setCantidadesInsumos] = useState<Record<string, number | undefined>>({});
  const [editandoGramos, setEditandoGramos] = useState(false);
  const [gramosPorGusto, setGramosPorGusto] = useState<Record<string, number | undefined>>({});
  const resumen = useMemo(() => resumenRellenos(data), [data]);
  const tandas = useMemo(() => [...(data.rellenos_cocidos ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha)), [data.rellenos_cocidos]);
  // Gustos con una etapa "relleno" en su receta — pasta rellena contada en cajas de 12, pero
  // también la lasaña (el ragú), contada por unidad.
  const gustosConRelleno = data.productos.filter((p) => p.activo && usaRellenoCocido(data, p.id));
  const gramos = gramosRellenoPorUnidad(data);
  const nombreProducto = (id: string) => data.productos.find((p) => p.id === id)?.nombre ?? id;
  const insumosControlados = useMemo(
    () => (form.producto_id ? insumosRellenoControlados(data, form.producto_id) : []),
    [data, form.producto_id]
  );
  const gramosEfectivo = form.producto_id ? gramosRellenoPorUnidad(data, form.producto_id) : gramos;
  const unidadesPorRefSeleccionado = form.producto_id ? unidadesPorCajaStock(data, form.producto_id) : 12;

  function abrirEditarGramos() {
    const inicial: Record<string, number | undefined> = {};
    for (const p of gustosConRelleno) inicial[p.id] = p.gramos_relleno_por_unidad;
    setGramosPorGusto(inicial);
    setEditandoGramos(true);
  }
  function guardarGramos() {
    setData((d) => ({
      ...d,
      productos: d.productos.map((p) => (p.id in gramosPorGusto ? { ...p, gramos_relleno_por_unidad: gramosPorGusto[p.id] } : p)),
    }));
    toast("Gramos de relleno por gusto actualizados");
    setEditandoGramos(false);
  }

  function guardar() {
    if (!form.producto_id || !(form.kg > 0)) {
      toast("Elegí el relleno y cargá los kilos cocidos", "error");
      return;
    }
    const tandaId = uid("REL");
    const cantidades = insumosControlados.map((i) => ({
      insumo_id: i.insumo_id,
      cantidad: cantidadesInsumos[i.insumo_id] ?? i.cantidad_por_kg * form.kg,
    }));
    const movs = movimientosTandaRelleno(tandaId, form.fecha, cantidades);
    setData((d) => {
      const lote = crearLote(d, "relleno", form.producto_id, form.kg, { guardado: form.guardado, cerrado: false, desde: form.fecha, vence_envase: "" }, tandaId);
      return agregarLotes(
        {
          ...d,
          rellenos_cocidos: [...(d.rellenos_cocidos ?? []), { id: tandaId, fecha: form.fecha, producto_id: form.producto_id, kg: form.kg, notas: form.notas || undefined }],
          inventario_movimientos: [...d.inventario_movimientos, ...movs],
        },
        lote.vence ? [lote] : []
      );
    });
    const alcanza = Math.floor(form.kg / ((gramosEfectivo * unidadesPorRefSeleccionado) / 1000));
    const alcanzaTexto = unidadesPorRefSeleccionado > 1 ? `${alcanza} cajas de ${unidadesPorRefSeleccionado}` : `${alcanza} unidades`;
    toast(
      movs.length > 0
        ? `Relleno cargado: alcanza para ${alcanzaTexto} — se descontaron ${movs.length} insumo(s)`
        : `Relleno cargado: alcanza para ${alcanzaTexto}`
    );
    setModalOpen(false);
    setForm({ producto_id: "", kg: 0, fecha: hoy, notas: "", guardado: "heladera" });
    setCantidadesInsumos({});
  }

  function eliminar(id: string) {
    if (!window.confirm("¿Eliminar esta tanda de relleno? También revierte el descuento de insumos que haya generado.")) return;
    setData((d) => ({
      ...d,
      rellenos_cocidos: (d.rellenos_cocidos ?? []).filter((r) => r.id !== id),
      inventario_movimientos: d.inventario_movimientos.filter((m) => !(m.origen_tipo === ORIGEN_TANDA_RELLENO && m.origen_id === id)),
    }));
    toast("Tanda eliminada");
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-text3">
          Al terminar cada relleno, pesalo y cargá los kilos cocidos. A {fNum(gramos, 0)} g por unidad, cada caja de 12 (pasta rellena)
          usa {fNum((gramos * 12) / 1000, 3)} kg; un gusto que se vende por unidad (ej. lasaña) usa {fNum(gramos / 1000, 3)} kg por unidad.
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={abrirEditarGramos}>
            Editar gramos por gusto
          </Button>
          <Button onClick={() => setModalOpen(true)}>+ Cargar relleno</Button>
        </div>
      </div>

      {editandoGramos ? (
        <Card title="Gramos de relleno por gusto" className="mb-4">
          <p className="mb-3 text-[12.5px] text-text3">
            Cuánto relleno cocido lleva 1 unidad de cada gusto — sin cargar, usa el general ({fNum(gramos, 0)} g). No todos los
            rellenos rinden igual: dejá en blanco el que coincida con el general.
          </p>
          {gustosConRelleno.length === 0 ? (
            <EmptyState text="No hay gustos con relleno activos." />
          ) : (
            <TableWrap>
              <table className="w-full">
                <thead>
                  <tr>
                    <Th>Gusto</Th>
                    <Th>Gramos por unidad</Th>
                  </tr>
                </thead>
                <tbody>
                  {gustosConRelleno.map((p) => (
                    <TrHover key={p.id}>
                      <Td main>{p.nombre}</Td>
                      <Td>
                        <Input
                          type="number"
                          className="w-28"
                          placeholder={`${fNum(gramos, 0)} (general)`}
                          value={gramosPorGusto[p.id] ?? ""}
                          onChange={(e) => setGramosPorGusto({ ...gramosPorGusto, [p.id]: e.target.value ? Number(e.target.value) : undefined })}
                        />
                      </Td>
                    </TrHover>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditandoGramos(false)}>
              Cancelar
            </Button>
            <Button onClick={guardarGramos}>Guardar</Button>
          </div>
        </Card>
      ) : null}

      <Card title="Relleno disponible" className="mb-4">
        {resumen.length === 0 ? (
          <EmptyState text="Todavía no cargaste ningún relleno." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Relleno</Th>
                  <Th>Cargado</Th>
                  <Th>Usado al armar</Th>
                  <Th>Disponible</Th>
                  <Th>Alcanza para</Th>
                  <Th>Última tanda</Th>
                </tr>
              </thead>
              <tbody>
                {resumen.map((r) => (
                  <TrHover key={r.producto_id}>
                    <Td main>{r.producto}</Td>
                    <Td>{fNum(r.kg_cargados, 3)} kg</Td>
                    <Td>{fNum(r.kg_usados, 3)} kg</Td>
                    <Td>{fNum(r.kg_disponibles, 3)} kg</Td>
                    <Td>
                      <Badge color={r.unidades_ref_disponibles <= 4 ? "red" : "green"}>
                        {fNum(r.unidades_ref_disponibles, 0)} {r.unidades_por_ref > 1 ? `cajas de ${r.unidades_por_ref}` : "unidades"}
                      </Badge>
                    </Td>
                    <Td>{r.ultima_tanda ?? "—"}</Td>
                  </TrHover>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      <Card title="Tandas cargadas">
        {tandas.length === 0 ? (
          <EmptyState text="Sin tandas." />
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Relleno</Th>
                  <Th>Kilos cocidos</Th>
                  <Th>Vence</Th>
                  <Th>Notas</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {tandas.map((t) => (
                  <TrHover key={t.id}>
                    <Td>{t.fecha}</Td>
                    <Td main>{nombreProducto(t.producto_id)}</Td>
                    <Td>{fNum(t.kg, 3)} kg</Td>
                    <Td>{fechaTanda.get(t.id)?.vence ?? "—"}</Td>
                    <Td>{t.notas ?? "—"}</Td>
                    <Td>
                      <Button size="sm" variant="danger" onClick={() => eliminar(t.id)}>
                        Eliminar
                      </Button>
                    </Td>
                  </TrHover>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Cargar relleno cocido"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={guardar}>Guardar relleno</Button>
          </>
        }
      >
        <FormGrid>
          <Field label="Relleno" full>
            <Select value={form.producto_id} onChange={(e) => setForm({ ...form, producto_id: e.target.value })}>
              <option value="">Seleccionar…</option>
              {gustosConRelleno.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Kilos cocidos (pesados)">
            <Input type="number" step="0.001" value={form.kg || ""} onChange={(e) => setForm({ ...form, kg: Number(e.target.value) })} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
          <Field label="Notas" full>
            <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          </Field>
        </FormGrid>
        {form.producto_id && (
          <div className="mt-3.5">
            <CamposVencimiento tipo="relleno" id={form.producto_id} sinFecha value={{ guardado: form.guardado, cerrado: false, desde: form.fecha, vence_envase: "" }} onChange={(v) => setForm({ ...form, guardado: v.guardado })} />
          </div>
        )}
        {form.producto_id && (
          <p className="mt-2 text-[12.5px] text-text2">
            Este gusto usa {fNum(gramosEfectivo, 0)} g por unidad{gramosEfectivo === gramos ? " (general)" : " (propio de este gusto)"}.
            {form.kg > 0 &&
              ` Alcanza para ${Math.floor(form.kg / ((gramosEfectivo * unidadesPorRefSeleccionado) / 1000))} ${
                unidadesPorRefSeleccionado > 1 ? `cajas de ${unidadesPorRefSeleccionado}` : "unidades"
              }.`}
          </p>
        )}
        {insumosControlados.length > 0 && (
          <div className="mt-3">
            <p className="mb-2 text-[11.5px] text-text3">
              Insumos de esta receta con stock controlado (ej. comprados en cantidad, a diferencia del resto del relleno) — se
              descuentan al guardar. Sugerido según los kilos cargados; corregilo si pesaste distinto.
            </p>
            <FormGrid>
              {insumosControlados.map((i) => (
                <Field key={i.insumo_id} label={`${i.nombre} (${i.unidad})`}>
                  <Input
                    type="number"
                    step="0.001"
                    value={cantidadesInsumos[i.insumo_id] ?? Math.round(i.cantidad_por_kg * form.kg * 1000) / 1000}
                    onChange={(e) => setCantidadesInsumos({ ...cantidadesInsumos, [i.insumo_id]: Number(e.target.value) })}
                  />
                </Field>
              ))}
            </FormGrid>
          </div>
        )}
      </Modal>
    </div>
  );
}
