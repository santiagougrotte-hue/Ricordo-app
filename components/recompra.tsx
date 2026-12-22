"use client";

import React, { useMemo, useState } from "react";
import { Copy, MessageCircle, Pencil } from "lucide-react";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import { fFechaCorta } from "@/lib/calc";
import { Badge, Button, EmptyState, Input, Textarea } from "@/components/ui";
import { Bloque } from "@/components/tablero";
import { avisosRecompra, linkWhatsapp, mensajeRecompra, telefonoWhatsapp } from "@/lib/recompra";
import type { AvisoRecompra } from "@/lib/recompra";
import type { Cliente } from "@/lib/types";

const hoyIso = () => new Date().toLocaleDateString("sv-SE");

function FilaAviso({ aviso }: { aviso: AvisoRecompra }) {
  const { setData } = useStoreV2();
  const { toast } = useToast();
  const [telefono, setTelefono] = useState("");
  const { cliente, whatsapp } = aviso;
  const [mensaje, setMensaje] = useState(() => mensajeRecompra(cliente, aviso.dormido, aviso.ultimo_producto));
  const [editando, setEditando] = useState(false);

  async function copiarMensaje() {
    try {
      await navigator.clipboard.writeText(mensaje);
      toast("Mensaje copiado");
    } catch {
      toast("No se pudo copiar: mantené apretado el texto para seleccionarlo", "error");
    }
  }

  function actualizar(cambios: Partial<Cliente>) {
    setData((d) => ({ ...d, clientes: d.clientes.map((c) => (c.id === cliente.id ? { ...c, ...cambios } : c)) }));
  }
  function guardarTelefono(e: React.FormEvent) {
    e.preventDefault();
    if (!telefonoWhatsapp(telefono)) {
      toast("Revisá el número: tiene que ir con código de área, por ejemplo 11 4444 5555", "error");
      return;
    }
    actualizar({ telefono: telefono.trim() });
    toast("Teléfono guardado");
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-medium text-text">{cliente.nombre}</span>
          {cliente.canal === "Mayorista" && <Badge color="blue">Mayorista</Badge>}
        </div>
        <div className="text-[12px] text-text3">
          Hace {aviso.dias} días · última compra {fFechaCorta(aviso.ultima_compra)}
        </div>
      </div>
      {whatsapp ? (
        <div className="flex flex-wrap gap-2">
          <a
            href={linkWhatsapp(whatsapp, mensaje)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-green/20 bg-green-dim px-3.5 py-2 text-[12.5px] font-medium text-green transition-colors hover:bg-green/20"
          >
            <MessageCircle className="h-4 w-4" /> Abrir WhatsApp
          </a>
          <Button
            variant="ghost"
            onClick={() => {
              actualizar({ ultimo_aviso: hoyIso() });
              toast(`Anotado: le escribiste a ${cliente.nombre}`);
            }}
          >
            Ya le escribí
          </Button>
        </div>
      ) : (
        <form onSubmit={guardarTelefono} className="flex gap-2">
          <Input
            type="tel"
            aria-label={`Teléfono de ${cliente.nombre}`}
            placeholder="Teléfono"
            className="max-w-[150px]"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
          />
          <Button type="submit" variant="ghost">
            Guardar
          </Button>
        </form>
      )}
      <div className="w-full rounded-md bg-surface2 p-3">
        {editando ? (
          <Textarea aria-label={`Mensaje para ${cliente.nombre}`} rows={4} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
        ) : (
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-text2">{mensaje}</p>
        )}
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditando((v) => !v)}>
            <Pencil className="h-3.5 w-3.5" /> {editando ? "Listo" : "Cambiar"}
          </Button>
          <Button size="sm" variant="ghost" onClick={copiarMensaje}>
            <Copy className="h-3.5 w-3.5" /> Copiar
          </Button>
        </div>
      </div>
    </li>
  );
}

function ListaAvisos({ avisos }: { avisos: AvisoRecompra[] }) {
  return (
    <ul className="divide-y divide-border">
      {avisos.map((a) => (
        <FilaAviso key={a.cliente.id} aviso={a} />
      ))}
    </ul>
  );
}

/** Bloque de Inicio: solo los que recién cumplieron el plazo — los dormidos se ven en Ventas. */
export function ParaEscribirles({ onVerTodos }: { onVerTodos: () => void }) {
  const { data } = useStoreV2();
  const avisos = useMemo(() => avisosRecompra(data, hoyIso()), [data]);
  const recientes = avisos.filter((a) => !a.dormido);
  if (avisos.length === 0) return null;
  return (
    <Bloque
      titulo={recientes.length > 0 ? `Para escribirles (${recientes.length})` : "Para escribirles"}
      bajada="Clientes que ya pasaron su plazo sin comprar: 3 semanas los minoristas."
      derecha={
        <Button variant="ghost" onClick={onVerTodos}>
          Ver todos ({avisos.length})
        </Button>
      }
    >
      {recientes.length === 0 ? (
        <p className="text-[13px] text-text3">Nadie nuevo por ahora. En “Ver todos” están los que hace más de 60 días que no compran.</p>
      ) : (
        <ListaAvisos avisos={recientes.slice(0, 5)} />
      )}
    </Bloque>
  );
}

export function RecompraTab() {
  const { data } = useStoreV2();
  const avisos = useMemo(() => avisosRecompra(data, hoyIso()), [data]);
  const recientes = avisos.filter((a) => !a.dormido);
  const dormidos = avisos.filter((a) => a.dormido);
  if (avisos.length === 0) return <EmptyState text="Todos tus clientes compraron hace poco o ya les escribiste." />;
  return (
    <div className="space-y-5">
      <Bloque
        titulo={`Para escribirles (${recientes.length})`}
        bajada={`Minoristas desde los 21 días sin comprar, mayoristas desde los ${data.configuracion.umbral_dias_mayorista_riesgo}.`}
      >
        {recientes.length === 0 ? <p className="text-[13px] text-text3">Nadie nuevo por ahora.</p> : <ListaAvisos avisos={recientes} />}
      </Bloque>
      {dormidos.length > 0 && (
        <Bloque titulo={`Para recuperar (${dormidos.length})`} bajada="Hace más de 60 días que no compran.">
          <ListaAvisos avisos={dormidos} />
        </Bloque>
      )}
    </div>
  );
}
