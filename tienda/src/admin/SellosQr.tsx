import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { money } from '../lib/money';
import { Logo } from '../components/Logo';
import { sellosApi, type SellosOrder } from './sellosApi';

const PER_PAGE = 10;

/** El QR general: la misma tarjetita para todas las cajas. Se imprime una vez. */
export function SellosQr() {
  const url = `${location.origin}/sello`;
  const [svg, setSvg] = useState('');
  useEffect(() => { void QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'Q' }).then(setSvg); }, [url]);
  async function download() {
    const a = document.createElement('a');
    a.href = await QRCode.toDataURL(url, { width: 2000, margin: 4, errorCorrectionLevel: 'Q' });
    a.download = 'QR sellos Ricordo.png';
    a.click();
  }
  return (
    <>
      <div className="adm-title-row no-print">
        <h1 className="d-l">QR para imprimir</h1>
        <div className="stack-row">
          <button type="button" className="btn btn-line" onClick={() => void download()}>Descargar solo el QR</button>
          <button type="button" className="btn btn-yema" onClick={() => print()}>Imprimir {PER_PAGE} tarjetitas</button>
        </div>
      </div>
      <p className="muted no-print">Es el mismo QR para todas las cajas. Imprimí las hojas que necesites o mandale el QR solo a tu diseñador.</p>
      <ul className="qr-sheet">
        {Array.from({ length: PER_PAGE }, (_, i) => (
          <li key={i} aria-hidden={i > 0}>
            <div className="qr-card">
              <div className="qr-code" role="img" aria-label="QR para pedir el sello" dangerouslySetInnerHTML={{ __html: svg }} />
              <div>
                <Logo className="qr-logo" />
                <p className="qr-title">Sumá tu sello</p>
                <p className="qr-text">Escaneá con la cámara en cada pedido. El 2.º y el 4.º vienen con regalo.</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Los pedidos llegan desde la app de gestión en el # de la dirección (no pasa por el servidor ni queda en registros). */
function ordersFromHash(): SellosOrder[] {
  try {
    const bytes = Uint8Array.from(atob(location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const list = JSON.parse(new TextDecoder().decode(bytes)) as SellosOrder[];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export function SellosPedidos() {
  const [orders] = useState(ordersFromHash);
  const [r, setR] = useState<Awaited<ReturnType<typeof sellosApi.importOrders>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (orders.length) sellosApi.importOrders(orders).then(setR, (e: Error) => setError(e.message));
  }, [orders]);
  const names = (l: { name: string; ref: string }[]) => l.map((x) => x.name || x.ref).join(', ');
  return (
    <>
      <h1 className="d-l">Pedidos de la semana</h1>
      {!orders.length && <p className="lede">Se mandan desde tu app de gestión: Ventas → Pedidos → “Mandar pedidos a Sellos”.</p>}
      {orders.length > 0 && !r && !error && <p className="muted">Cargando los pedidos…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {r && <div className="sel-sec" role="status">
        <p><b>{r.tickets.length === 1 ? '1 pedido suma sello' : `${r.tickets.length} pedidos suman sello`}</b>{r.tickets.length > 0 && `: ${names(r.tickets)}.`}</p>
        {r.skipped.length > 0 && <p className="muted">No llegan a {money(r.minOrder)}: {names(r.skipped)}.</p>}
        <p className="muted">Si en una semana alguno no escaneó, te aparece para completarlo.</p>
      </div>}
      <p><Link className="btn btn-ink" to="/admin/sellos">Ir a Sellos</Link></p>
    </>
  );
}
