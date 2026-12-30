"use client";

import React, { useState } from "react";
import { Truck } from "lucide-react";
import { MedioPagoSelector } from "@/components/medio-pago";
import { Modal } from "@/components/Modal";
import { Button, Field, FormGrid, Input } from "@/components/ui";
import { uid } from "@/lib/id";
import { useStoreV2 } from "@/lib/store-v2";
import { useToast } from "@/lib/toast";
import type { MedioPago } from "@/lib/types-v2";
import { hoyIso } from "@/lib/use-pendientes";

const CATEGORIA_VIAJE_DE_COMPRA = "Costo Indirecto — Viajes de compra";
const formVacio = () => ({ monto: 0, fecha: hoyIso(), nota: "", medio: null as MedioPago | null });

export function ViajeDeCompra() {
  const { setData } = useStoreV2();
  const { toast } = useToast();
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(formVacio);

  function guardarViaje() {
    if (form.monto <= 0) {
      toast("Ingresá un monto mayor a 0", "error");
      return;
    }
    if (!form.medio) {
      toast("Elegí si lo pagaste en efectivo o por transferencia", "error");
      return;
    }
    const medio = form.medio;
    setData((d) => {
      let categorias = d.categorias;
      let categoria = categorias.find((c) => c.ambito === "financiero" && c.nombre === CATEGORIA_VIAJE_DE_COMPRA);
      if (!categoria) {
        categoria = { id: uid("CAT"), nombre: CATEGORIA_VIAJE_DE_COMPRA, ambito: "financiero", activo: true };
        categorias = [...categorias, categoria];
      }
      return {
        ...d,
        categorias,
        movimientos_financieros: [
          ...d.movimientos_financieros,
          {
            id: uid("MOVF"),
            fecha: form.fecha,
            tipo: "egreso",
            categoria_id: categoria.id,
            concepto: form.nota.trim() || "Viaje de compra",
            monto: form.monto,
            metodo_pago: medio,
            origen_tipo: "gasto_caja",
            estado: "confirmado",
          },
        ],
      };
    });
    toast("Viaje registrado");
    setAbierto(false);
    setForm(formVacio());
  }

  return (
    <>
      <Button variant="ghost" onClick={() => setAbierto(true)}>
        <Truck className="h-4 w-4" /> Viaje de compra
      </Button>
      <Modal
        open={abierto}
        onClose={() => setAbierto(false)}
        title="Viaje de compra"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button onClick={guardarViaje}>Guardar viaje</Button>
          </>
        }
      >
        <FormGrid>
          <Field label="Monto">
            <Input type="number" value={form.monto} onChange={(e) => setForm({ ...form, monto: Number(e.target.value) })} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
          <Field label="Nota" full>
            <Input value={form.nota} onChange={(e) => setForm({ ...form, nota: e.target.value })} placeholder="Ej.: Compra de insumos en Berazategui" />
          </Field>
          <Field label="Lo pagaste con">
            <MedioPagoSelector valor={form.medio} onChange={(m) => setForm({ ...form, medio: m })} />
          </Field>
        </FormGrid>
      </Modal>
    </>
  );
}
