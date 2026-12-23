import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import type { CardView } from '../lib/sellos';
import { useStore } from '../state/store';
import { whatsappLink } from '../lib/whatsapp';
import { Logo } from '../components/Logo';
import { WhatsAppLogo } from '../components/WhatsAppButton';
import { Card, Friends, Gifts, PushBlock } from './Card';
import { clearToken, getRef, getToken, loadCard, register, saveRef, saveToken, scan, type ScanResult } from './api';
import './tarjeta.css';

function useWhatsapp(text: string) {
  const { settings } = useStore();
  return settings ? whatsappLink(settings.whatsappPhone, text) : null;
}

export function OrderButton({ text = 'Hola Santi! Quiero hacer un pedido.', label = 'Pedir por WhatsApp' }: { text?: string; label?: string }) {
  const href = useWhatsapp(text);
  return href ? <a className="btn btn-yema btn-big" href={href} target="_blank" rel="noopener noreferrer"><WhatsAppLogo size={22} /> {label}</a> : null;
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="wrap carton-page">{children}</div>;
}

function CardScreen({ card, note }: { card: CardView; note?: ReactNode }) {
  return (
    <Shell>
      {note}
      <Card card={card} />
      <OrderButton />
      <Gifts card={card} />
      <Friends card={card} />
      <PushBlock />
    </Shell>
  );
}

const Loading = () => <Shell><p className="muted" role="status">Buscando tu cartoncito…</p></Shell>;
function Problem({ title, children }: { title: string; children: ReactNode }) {
  return <Shell><h1 className="d-l">{title}</h1><div className="lede">{children}</div><OrderButton label="Escribinos por WhatsApp" text="Hola Santi! Tengo un problema con mi cartoncito de sellos." /></Shell>;
}

/** Inicio: la tarjeta guardada en este celular o, si no hay, cómo funciona. */
export function HomePage() {
  const [card, setCard] = useState<CardView | null | undefined>(() => (getToken() ? undefined : null));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    document.title = 'Mi cartoncito · Ricordo';
    const t = getToken();
    if (!t) return;
    loadCard(t).then(setCard, (e: Error & { status?: number }) => {
      if (e.status === 404) { clearToken(); setCard(null); } else setError(e.message);
    });
  }, []);
  if (error) return <Problem title="Se nos cortó la conexión"><p>{error}</p></Problem>;
  if (card === undefined) return <Loading />;
  if (card) return <CardScreen card={card} />;
  return (
    <Shell>
      <Logo tagline className="carton-hero-logo" />
      <h1 className="d-l">Cada pedido suma un sello</h1>
      <p className="lede">Escaneá el QR que viene con tu pedido y guardá tu cartoncito en el celular. El segundo y el cuarto pedido vienen con regalo.</p>
      <OrderButton text={getRef() ? `Hola Santi! Vengo recomendado (código ${getRef()}). Quiero hacer un pedido.` : undefined} />
    </Shell>
  );
}

/** El QR general de las cajas: /sello */
export function ScanPage() {
  const [r, setR] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    document.title = 'Tu sello · Ricordo';
    if (asked.current) return; // en desarrollo React monta dos veces: el sello se pide una sola
    asked.current = true;
    scan().then((x) => { if (x.state === 'new') clearToken(); setR(x); }, (e: Error) => setError(e.message));
  }, []);
  if (error) return <Problem title="No pudimos pedir tu sello"><p>{error}</p></Problem>;
  if (!r) return <Loading />;
  if (r.state === 'new') return <Join onDone={setR} />;
  if (r.state === 'known') return (
    <Shell>
      <h1 className="d-l">Ya tenías un cartoncito</h1>
      <p className="lede">Tu sello quedó pedido. Escribinos y te pasamos el link para verlo en este celular.</p>
      <OrderButton label="Pedir mi cartoncito" text="Hola Santi! Cambié de celular, ¿me pasás el link de mi cartoncito?" />
    </Shell>
  );
  return <CardScreen card={r.card} note={<h1 className="d-l" role="status">{r.state === 'asked' ? `¡Gracias, ${r.card.firstName}! Pedimos tu sello` : 'Tu sello ya está pedido'}</h1>} />;
}

function Join({ onDone }: { onDone: (r: ScanResult) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await register(name, phone);
      if ('token' in r && r.token) saveToken(r.token);
      onDone(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }
  return (
    <Shell>
      <h1 className="d-l">Sumá tu sello</h1>
      <p className="lede">Dejanos tu nombre y tu celular. Es una sola vez: con los próximos pedidos, escaneás y listo.</p>
      <form className="carton-form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="j-name">Nombre</label>
          <input id="j-name" className="input" autoComplete="given-name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="j-phone">Celular, con código de área</label>
          <input id="j-phone" className="input" type="tel" autoComplete="tel-national" inputMode="tel" placeholder="11 4444 5555" required value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'j-err' : undefined} />
        </div>
        {error && <p className="field-error" id="j-err" role="alert">{error}</p>}
        <button type="submit" className="btn btn-yema btn-big btn-wide" disabled={busy}>{busy ? 'Pidiendo el sello…' : 'Pedir mi sello'}</button>
        <p className="small muted">Usamos tu celular para guardar tus sellos y escribirte por WhatsApp sobre tus pedidos y regalos. Si querés que lo borremos, avisanos.</p>
      </form>
    </Shell>
  );
}

/** Link directo a una tarjeta (para mandarlo por WhatsApp): /t/:token */
export function CardLink() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const [bad, setBad] = useState(false);
  useEffect(() => {
    loadCard(token).then(() => { saveToken(token); nav('/', { replace: true }); }, () => setBad(true));
  }, [token, nav]);
  return bad ? <Problem title="No encontramos esa tarjeta"><p>Puede que el link esté incompleto.</p></Problem> : <Loading />;
}

/** Link de recomendación: /a/:ref */
export function FriendLink() {
  const { ref = '' } = useParams();
  const code = ref.toUpperCase();
  const valid = /^[A-Z2-9]{6}$/.test(code);
  useEffect(() => { document.title = 'Te recomendaron Ricordo'; if (valid && !getToken()) saveRef(code); }, [code, valid]);
  if (!valid || getToken()) return <Navigate to="/" replace />;
  return (
    <Shell>
      <Logo tagline className="carton-hero-logo" />
      <h1 className="d-l">Te recomendaron Ricordo</h1>
      <p className="lede">Pastas rellenas y lasaña sin gluten, hechas a mano en Berazategui. Pedí por WhatsApp con este mensaje y tu primer pedido viene con regalo.</p>
      <OrderButton text={`Hola Santi! Vengo recomendado (código ${code}). Quiero hacer mi primer pedido.`} />
      <p><Link className="link" to="/">Cómo funciona el cartoncito</Link></p>
    </Shell>
  );
}
