"use client";

// Vencimientos: los campos que se repiten al contar, comprar, cocinar y armar, y la pestaña de Stock.

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, FormGrid, Input, Select, TableWrap, Td, Th, TrHover } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import { uid } from "@/lib/id";
import { fNum } from "@/lib/calc-v2";
import { fFechaCorta } from "@/lib/calc";
import { hoyIso } from "@/lib/use-pendientes";
import { insumosElegibles } from "@/lib/insumos-uso";
import { usaRellenoCocido } from "@/lib/rellenos";
import {
  agregarLotes,
  calcularVencimiento,
  claveVida,
  darDeBajaLote,
  GUARDADOS,
  lotesVigentes,
  nombreLote,
  unidadLote,
  vidaUtil,
  type EstadoVencimiento,
  type LoteVigente,
} from "@/lib/vencimientos";
import type { Guardado, LoteVencimiento, RicordoDataV2, TipoLote, VidaUtil } from "@/lib/types-v2";

export interface FormVencimiento {
  guardado: Guardado;
  cerrado: boolean;
  desde: string;
  vence_envase: string;
}

/** Punto de partida según qué es: lo que se cocina no trae envase, lo armado va al freezer. */
export function formVencimiento(data: RicordoDataV2, tipo: TipoLote, id: string, desde = hoyIso()): FormVencimiento {
  const vida = vidaUtil(data, tipo, id);
  if (tipo === "producto") return { guardado: "freezer", cerrado: false, desde, vence_envase: "" };
  if (tipo === "relleno") return { guardado: "heladera", cerrado: false, desde, vence_envase: "" };
  // Fiambres y quesos se embolsan y van al freezer al comprarlos: ahí corren sus dos meses.
  const seEcha = !!(vida.heladera || vida.freezer);
  return { guardado: vida.freezer ? "freezer" : seEcha ? "heladera" : "alacena", cerrado: !seEcha, desde, vence_envase: "" };
}

export function crearLote(data: RicordoDataV2, tipo: TipoLote, id: string, cantidad: number, f: FormVencimiento, origen_id?: string): LoteVencimiento {
  const { vence, origen } = calcularVencimiento(vidaUtil(data, tipo, id), f);
  return { id: uid("VTO"), item_tipo: tipo, item_id: id, cantidad, guardado: f.guardado, desde: f.desde, vence, origen, origen_id };
}

const textoDias = (dias: number) => (dias < 0 ? `venció hace ${-dias} ${dias === -1 ? "día" : "días"}` : dias === 0 ? "vence hoy" : dias === 1 ? "vence mañana" : `faltan ${dias} días`);

/** Dónde está guardado y desde cuándo; abajo dice qué fecha queda y de dónde sale. */
export function CamposVencimiento({ tipo, id, value, onChange, sinFecha }: { tipo: TipoLote; id: string; value: FormVencimiento; onChange: (v: FormVencimiento) => void; sinFecha?: boolean }) {
  const { data } = useStoreV2();
  const vida = vidaUtil(data, tipo, id);
  const { vence, origen } = calcularVencimiento(vida, value);
  const set = (patch: Partial<FormVencimiento>) => onChange({ ...value, ...patch });
  const deInsumo = tipo === "insumo";
  const cerrado = deInsumo && value.cerrado && value.guardado !== "freezer";
  return (
    <div>
      <FormGrid>
        <Field label="Guardado en">
          <Select aria-label="Guardado en" value={value.guardado} onChange={(e) => set({ guardado: e.target.value as Guardado })}>
            {GUARDADOS.filter((g) => deInsumo || g.value !== "alacena").map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
        </Field>
        {deInsumo && value.guardado !== "freezer" && (
          <Field label="Cómo está">
            <Select aria-label="Cómo está" value={value.cerrado ? "cerrado" : "abierto"} onChange={(e) => set({ cerrado: e.target.value === "cerrado" })}>
              <option value="abierto">Abierto o en bolsa</option>
              <option value="cerrado">Envase cerrado</option>
            </Select>
          </Field>
        )}
        {!cerrado && !sinFecha && (
          <Field label={value.guardado === "freezer" ? "Congelado el" : deInsumo ? "Abierto o embolsado el" : "Hecho el"}>
            <Input aria-label="Desde" type="date" value={value.desde} onChange={(e) => set({ desde: e.target.value })} />
          </Field>
        )}
        {deInsumo && (
          <Field label={cerrado ? "Vence (envase)" : "Vence (envase, si lo tenés)"}>
            <Input aria-label="Vence según el envase" type="date" value={value.vence_envase} onChange={(e) => set({ vence_envase: e.target.value })} />
          </Field>
        )}
      </FormGrid>
      <p className="mt-2 text-[12.5px] text-text2" aria-live="polite">
        {vence ? (
          <>
            Vence el <b className="text-text">{fFechaCorta(vence)}</b>
            {origen === "teorico" ? `, teórico: ${vida[value.guardado as "heladera" | "freezer"]} días en ${value.guardado}.` : ", según el envase."}
          </>
        ) : (
          "Sin fecha: cargá la del envase para que te avise."
        )}
      </p>
    </div>
  );
}

export interface FilaConteo extends FormVencimiento {
  cantidad: number;
}

/** Lo que va a quedar anotado, sin tener que abrir los campos. */
export function ResumenVencimiento({ id, value }: { id: string; value: FormVencimiento }) {
  const { data } = useStoreV2();
  const { vence } = calcularVencimiento(vidaUtil(data, "insumo", id), value);
  return <>{vence ? `Vence el ${fFechaCorta(vence)}, ${GUARDADOS.find((g) => g.value === value.guardado)?.label.toLowerCase()}` : "Agregar vencimiento"}</>;
}

/** Al contar: una fila por cada fecha distinta. La suma es el stock. */
export function FilasConteo({ tipo, id, unidad, filas, onChange }: { tipo: TipoLote; id: string; unidad: string; filas: FilaConteo[]; onChange: (f: FilaConteo[]) => void }) {
  const { data } = useStoreV2();
  const cambiar = (i: number, patch: Partial<FilaConteo>) => onChange(filas.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-3">
      {filas.map((f, i) => (
        <div key={i} className="rounded-md border border-border bg-surface2/40 p-3">
          <div className="mb-3 flex items-end gap-2">
            <div className="flex-1">
              <Field label={`Cantidad (${unidad})`}>
                <Input aria-label="Cantidad" type="number" value={f.cantidad} onChange={(e) => cambiar(i, { cantidad: Number(e.target.value) })} />
              </Field>
            </div>
            {filas.length > 1 && (
              <button aria-label="Quitar esta fecha" className="flex h-9 w-9 items-center justify-center text-red hover:text-red/70" onClick={() => onChange(filas.filter((_, j) => j !== i))}>
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <CamposVencimiento tipo={tipo} id={id} value={f} onChange={(v) => cambiar(i, v)} />
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => onChange([...filas, { cantidad: 0, ...formVencimiento(data, tipo, id) }])}>
        + Otra fecha
      </Button>
    </div>
  );
}

/** Cómo arranca el conteo: con las fechas ya anotadas, o con una fila sola por todo el stock. */
export function filasDeConteo(data: RicordoDataV2, tipo: TipoLote, id: string, stock: number): FilaConteo[] {
  const lotes = lotesVigentes(data, hoyIso()).filter((l) => l.item_tipo === tipo && l.item_id === id);
  const conFecha = lotes.map((l) => ({ cantidad: l.queda, ...formDeLote(l) }));
  const sinAnotar = Math.round((stock - conFecha.reduce((a, f) => a + f.cantidad, 0)) * 100) / 100;
  return sinAnotar > 0 || conFecha.length === 0 ? [...conFecha, { cantidad: Math.max(0, sinAnotar), ...formVencimiento(data, tipo, id) }] : conFecha;
}

const formDeLote = (l: LoteVencimiento): FormVencimiento => ({
  guardado: l.guardado,
  cerrado: l.origen === "envase",
  desde: l.desde,
  vence_envase: l.origen === "envase" ? (l.vence ?? "") : "",
});

/** Sin fecha no aporta nada: no se anota. */
export const lotesDeFilas = (data: RicordoDataV2, tipo: TipoLote, id: string, filas: FilaConteo[]) =>
  filas.filter((f) => f.cantidad > 0).map((f) => crearLote(data, tipo, id, f.cantidad, f)).filter((l) => l.vence);

const COLOR: Record<EstadoVencimiento, "red" | "orange" | "green" | "blue"> = { vencido: "red", pronto: "orange", bien: "green", sin_fecha: "blue" };

export function VencimientosTab() {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const hoy = hoyIso();
  const lotes = useMemo(() => lotesVigentes(data, hoy), [data, hoy]);
  const [editando, setEditando] = useState<{ lote?: LoteVigente; item: string; cantidad: number; form: FormVencimiento } | null>(null);
  const [baja, setBaja] = useState<LoteVigente | null>(null);
  const [verDias, setVerDias] = useState(false);

  const opciones = useMemo(
    () => [
      { grupo: "Insumos", items: insumosElegibles(data).filter((i) => i.tipo === "ingrediente").map((i) => ({ v: claveVida("insumo", i.id), n: i.nombre.trim() })) },
      { grupo: "Rellenos", items: data.productos.filter((p) => p.activo && usaRellenoCocido(data, p.id)).map((p) => ({ v: claveVida("relleno", p.id), n: nombreLote(data, "relleno", p.id) })) },
      { grupo: "Terminados", items: data.productos.filter((p) => p.activo).map((p) => ({ v: claveVida("producto", p.id), n: p.nombre.trim() })) },
    ],
    [data]
  );
  const partir = (v: string): [TipoLote, string] => {
    const i = v.indexOf(":");
    return [v.slice(0, i) as TipoLote, v.slice(i + 1)];
  };

  function guardar() {
    if (!editando?.item || !(editando.cantidad > 0)) {
      toast("Elegí qué es y cuánto hay", "error");
      return;
    }
    const [tipo, id] = partir(editando.item);
    const nuevo = crearLote(data, tipo, id, editando.cantidad, editando.form, editando.lote?.origen_id);
    if (!nuevo.vence) {
      toast("Falta la fecha del envase", "error");
      return;
    }
    const anterior = editando.lote;
    setData((d) => (anterior ? { ...d, lotes_vencimiento: (d.lotes_vencimiento ?? []).map((l) => (l.id === anterior.id ? { ...nuevo, id: l.id } : l)) } : agregarLotes(d, [nuevo])));
    toast(`${nombreLote(data, tipo, id)}: vence el ${fFechaCorta(nuevo.vence)}`);
    setEditando(null);
  }

  function alFreezer(l: LoteVigente) {
    const form: FormVencimiento = { guardado: "freezer", cerrado: false, desde: hoy, vence_envase: "" };
    const { vence, origen } = calcularVencimiento(vidaUtil(data, l.item_tipo, l.item_id), form);
    setData((d) => ({ ...d, lotes_vencimiento: (d.lotes_vencimiento ?? []).map((x) => (x.id === l.id ? { ...x, cantidad: l.queda, guardado: "freezer", desde: hoy, vence, origen } : x)) }));
    toast(`${l.nombre} al freezer: usalo antes del ${fFechaCorta(vence!)}`);
  }

  function sacar(motivo: "usado" | "tirado") {
    if (!baja) return;
    setData((d) => darDeBajaLote(d, baja.id, motivo, hoy, uid("MOV")));
    toast(`${baja.nombre}: ${motivo === "tirado" ? "anotado como tirado" : "anotado como usado"}`);
    setBaja(null);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[560px] text-[12.5px] text-text3">Usá primero lo de arriba. Lo que queda se descuenta solo cuando cargás una tanda o una producción.</p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setVerDias(true)}>
            Días teóricos
          </Button>
          <Button onClick={() => setEditando({ item: "", cantidad: 0, form: { guardado: "heladera", cerrado: false, desde: hoy, vence_envase: "" } })}>+ Agregar</Button>
        </div>
      </div>

      <Card>
        {lotes.length === 0 ? (
          <EmptyState text="Todavía no hay fechas anotadas. Se cargan al contar el stock, al comprar o desde Agregar." />
        ) : (
          <>
            <ul className="divide-y divide-border sm:hidden">
              {lotes.map((l) => (
                <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-text">{l.nombre}</div>
                      <div className="text-[12.5px] text-text3">
                        {fNum(l.queda, 2)} {l.unidad}, {l.guardado}
                      </div>
                    </div>
                    <Fecha l={l} derecha />
                  </div>
                  <Acciones l={l} onFreezer={alFreezer} onEditar={() => editar(l)} onSacar={setBaja} />
                </li>
              ))}
            </ul>
            <div className="hidden sm:block">
              <TableWrap>
                <table className="w-full">
                  <thead>
                    <tr>
                      <Th>Qué es</Th>
                      <Th>Queda</Th>
                      <Th>Dónde</Th>
                      <Th>Vence</Th>
                      <Th></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {lotes.map((l) => (
                      <TrHover key={l.id}>
                        <Td main>{l.nombre}</Td>
                        <Td>
                          {fNum(l.queda, 2)} {l.unidad}
                        </Td>
                        <Td>{GUARDADOS.find((g) => g.value === l.guardado)?.label}</Td>
                        <Td>
                          <Fecha l={l} />
                        </Td>
                        <Td>
                          <Acciones l={l} onFreezer={alFreezer} onEditar={() => editar(l)} onSacar={setBaja} />
                        </Td>
                      </TrHover>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          </>
        )}
      </Card>

      <Modal
        open={editando != null}
        onClose={() => setEditando(null)}
        title={editando?.lote ? `Cambiar: ${editando.lote.nombre}` : "Anotar un vencimiento"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button onClick={guardar}>Guardar</Button>
          </>
        }
      >
        {editando && (
          <>
            <div className="mb-3.5">
              <FormGrid>
                {!editando.lote && (
                  <Field label="Qué es">
                    <Select
                      aria-label="Qué es"
                      value={editando.item}
                      onChange={(e) => {
                        const [tipo, id] = partir(e.target.value);
                        setEditando({ ...editando, item: e.target.value, form: e.target.value ? formVencimiento(data, tipo, id) : editando.form });
                      }}
                    >
                      <option value="">Seleccionar…</option>
                      {opciones.map((g) => (
                        <optgroup key={g.grupo} label={g.grupo}>
                          {g.items.map((o) => (
                            <option key={o.v} value={o.v}>
                              {o.n}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label={`Cuánto hay${editando.item ? ` (${unidadLote(data, ...partir(editando.item))})` : ""}`}>
                  <Input aria-label="Cuánto hay" type="number" value={editando.cantidad} onChange={(e) => setEditando({ ...editando, cantidad: Number(e.target.value) })} />
                </Field>
              </FormGrid>
            </div>
            {editando.item && <CamposVencimiento tipo={partir(editando.item)[0]} id={partir(editando.item)[1]} value={editando.form} onChange={(form) => setEditando({ ...editando, form })} />}
            <p className="mt-2 text-[12.5px] text-text3">Esto anota la fecha, no cambia el stock. Para corregir cuánto tenés, usá “Contar stock”.</p>
          </>
        )}
      </Modal>

      <Modal
        open={baja != null}
        onClose={() => setBaja(null)}
        title={`Sacar: ${baja?.nombre ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBaja(null)}>
              Cancelar
            </Button>
            <Button variant="ghost" onClick={() => sacar("usado")}>
              Se usó
            </Button>
            <Button variant="danger" onClick={() => sacar("tirado")}>
              Se tiró
            </Button>
          </>
        }
      >
        {baja && (
          <p className="text-[13px] text-text2">
            Baja del stock {fNum(baja.queda, 2)} {baja.unidad}. Si lo usaste en una tanda o producción, cargala en Producción y se descuenta sola: no lo saques también acá.
          </p>
        )}
      </Modal>

      {verDias && <DiasTeoricos onClose={() => setVerDias(false)} />}
    </div>
  );

  function editar(l: LoteVigente) {
    setEditando({ lote: l, item: claveVida(l.item_tipo, l.item_id), cantidad: l.queda, form: formDeLote(l) });
  }
}

function Fecha({ l, derecha }: { l: LoteVigente; derecha?: boolean }) {
  if (!l.vence || l.dias == null) return <span>Sin fecha</span>;
  return (
    <div className={`flex flex-col gap-1 ${derecha ? "items-end" : "items-start"}`}>
      <Badge color={COLOR[l.estado]}>{textoDias(l.dias)}</Badge>
      <span className="whitespace-nowrap text-[12px] text-text3">
        {fFechaCorta(l.vence)}
        {l.origen === "teorico" ? ", teórico" : ", envase"}
      </span>
    </div>
  );
}

function Acciones({ l, onFreezer, onEditar, onSacar }: { l: LoteVigente; onFreezer: (l: LoteVigente) => void; onEditar: () => void; onSacar: (l: LoteVigente) => void }) {
  const { data } = useStoreV2();
  const sePuede = l.guardado === "heladera" && l.estado !== "vencido" && !!vidaUtil(data, l.item_tipo, l.item_id).freezer;
  return (
    <div className="mt-2 flex flex-wrap gap-2 sm:mt-0 sm:justify-end">
      {sePuede && (
        <Button size="sm" variant="ghost" onClick={() => onFreezer(l)}>
          Al freezer
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={onEditar}>
        Cambiar
      </Button>
      <Button size="sm" variant="ghost" onClick={() => onSacar(l)}>
        Sacar
      </Button>
    </div>
  );
}

/** Los días de cada cosa, para corregir a mano. */
function DiasTeoricos({ onClose }: { onClose: () => void }) {
  const { data, setData } = useStoreV2();
  const { toast } = useToast();
  const filas = useMemo(() => {
    const lista: { tipo: TipoLote; id: string }[] = [
      ...insumosElegibles(data).filter((i) => i.tipo === "ingrediente").map((i) => ({ tipo: "insumo" as const, id: i.id })).filter((x) => Object.keys(vidaUtil(data, x.tipo, x.id)).length > 0),
      ...data.productos.filter((p) => p.activo && usaRellenoCocido(data, p.id)).map((p) => ({ tipo: "relleno" as const, id: p.id })),
      ...data.productos.filter((p) => p.activo).map((p) => ({ tipo: "producto" as const, id: p.id })),
    ];
    return lista.map((x) => ({ ...x, clave: claveVida(x.tipo, x.id), nombre: nombreLote(data, x.tipo, x.id) }));
  }, [data]);
  const [cambios, setCambios] = useState<Record<string, VidaUtil>>({});
  function guardar() {
    setData((d) => ({ ...d, configuracion: { ...d.configuracion, vida_util: { ...d.configuracion.vida_util, ...cambios } } }));
    toast("Días teóricos guardados: valen para lo que anotes de ahora en más");
    onClose();
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Días teóricos"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar}>Guardar</Button>
        </>
      }
    >
      <p className="mb-3 text-[12.5px] text-text2">
        Desde que se abre, se embolsa o se cocina, con la heladera a 4 °C o menos y el freezer a -18 °C. En la heladera es por seguridad; en el freezer, por calidad. Si el envase dice menos, manda el envase.
      </p>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <Th>Qué es</Th>
              <Th>Heladera</Th>
              <Th>Freezer</Th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const v = cambios[f.clave] ?? vidaUtil(data, f.tipo, f.id);
              return (
                <TrHover key={f.clave}>
                  <Td main>{f.nombre}</Td>
                  {(["heladera", "freezer"] as const).map((g) => (
                    <Td key={g}>
                      <Input
                        type="number"
                        aria-label={`${f.nombre}, días en ${g}`}
                        className="w-20"
                        value={v[g] ?? ""}
                        onChange={(e) => setCambios({ ...cambios, [f.clave]: { ...v, [g]: Number(e.target.value) > 0 ? Number(e.target.value) : undefined } })}
                      />
                    </Td>
                  ))}
                </TrHover>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
    </Modal>
  );
}
