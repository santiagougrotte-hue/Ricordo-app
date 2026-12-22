import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { money } from '../lib/money';
import { Logo } from '../components/Logo';
import { sellosApi, type QrOrder } from './sellosApi';

interface Sheet { ref: string; code: string; name: string; date: string; claimed: boolean; svg: string; url: string }

/** Los pedidos llegan desde la app de gestión en el # de la dirección (no pasa por el servidor ni queda en registros). */
function ordersFromHash(): QrOrder[] {
  try {
    const bytes = Uint8Array.from(atob(location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const list = JSON.parse(new TextDecoder().decode(bytes)) as QrOrder[];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export function SellosQr() {
  const [orders] = useState(ordersFromHash);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [skipped, setSkipped] = useState<{ names: string; min: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  useEffect(() => {
    if (!orders.length) return;
    sellosApi.makeQr(orders).then(async (r) => {
      setSkipped(r.skipped.length ? { names: r.skipped.map((x) => x.name || x.ref).join(', '), min: r.minOrder } : null);
      setSheets(await Promise.all(r.tickets.map(async (t) => {
        const url = `${location.origin}/s/${t.code}`;
        return { ...t, url, svg: await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) };
      })));
    }).catch((e: Error) => setError(e.message));
  }, [orders]);
  if (!orders.length) return <><h1 className="d-l">QR de los pedidos</h1><p className="lede">Se crean desde tu app de gestión: Ventas → Pedidos → “QR de sellos”.</p><p><Link className="link" to="/admin/sellos">Ir a Sellos</Link></p></>;
  const live = sheets?.filter((s) => !s.claimed) ?? [];
  return (
    <>
      <div className="adm-title-row no-print">
        <h1 className="d-l">QR de los pedidos</h1>
        {live.length > 0 && <button type="button" className="btn btn-yema" onClick={() => print()}>Imprimir {live.length === 1 ? '1 tarjetita' : `${live.length} tarjetitas`}</button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {!sheets && !error && <p className="muted">Creando los QR…</p>}
      {skipped && <p className="small muted no-print">Sin QR porque no llegan a {money(skipped.min)}: {skipped.names}.</p>}
      {sheets && live.length < sheets.length && <p className="small muted no-print">Ya tienen su sello: {sheets.filter((s) => s.claimed).map((s) => s.name).join(', ')}.</p>}
      <ul className="qr-sheet">
        {live.map((s) => (
          <li key={s.ref}>
            <div className="qr-card">
              <div className="qr-code" role="img" aria-label={`QR del pedido de ${s.name}`} dangerouslySetInnerHTML={{ __html: s.svg }} />
              <div>
                <Logo className="qr-logo" />
                <p className="qr-title">Sumá tu sello</p>
                <p className="qr-text">Escaneá con la cámara. El 2.º y el 4.º pedido vienen con regalo.</p>
                <p className="hand qr-name">{s.name}</p>
              </div>
            </div>
            <button type="button" className="link no-print" onClick={() => void navigator.clipboard.writeText(s.url).then(() => setCopied(s.ref))}>{copied === s.ref ? 'Link copiado' : 'Copiar link para WhatsApp'}</button>
          </li>
        ))}
      </ul>
    </>
  );
}
