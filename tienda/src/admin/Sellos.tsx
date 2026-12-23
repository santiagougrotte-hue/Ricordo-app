import { useState, type FormEvent } from 'react';
import { FRIENDS_NEEDED, REMIND_DAYS, rebuyText, SLOTS, WAIT_DAYS, type StampSettings } from '../lib/sellos';
import { arWhatsapp } from '../lib/whatsapp';
import { prettyPhone } from '../lib/orderMessage';
import { money } from '../lib/money';
import { Link } from 'react-router-dom';
import { useLoad } from './useLoad';
import { sellosApi, type CardRow, type SellosData, type StampRequest, type Ticket } from './sellosApi';

const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const daysSince = (iso: string) => Math.floor((Date.now() - Date.parse(`${iso}T03:00:00Z`)) / 86400_000);

type Run = (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;

export function Sellos() {
  const { data, error, reload } = useLoad(() => sellosApi.load());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run: Run = async (fn, ok) => {
    try { await fn(); await reload(); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo' }); return false; }
  };
  if (error) return <p className="field-error" role="alert">{error}</p>;
  if (!data) return <p className="muted">Cargando…</p>;
  const open = data.tickets.filter((t) => !t.claimedAt);
  const late = open.filter((t) => t.days >= WAIT_DAYS);
  const waiting = open.filter((t) => t.days < WAIT_DAYS);
  const gifts = data.cards.flatMap((c) => c.gifts.map((g) => ({ c, g })));
  const sleepy = data.cards.filter((c) => c.lastOrder && daysSince(c.lastOrder) >= REMIND_DAYS && !(c.remindedAt && daysSince(c.remindedAt.slice(0, 10)) < REMIND_DAYS))
    .sort((a, b) => b.lastOrder!.localeCompare(a.lastOrder!));
  return (
    <>
      <div className="adm-title-row">
        <h1 className="d-l">Sellos</h1>
        <Link className="btn btn-line" to="/admin/sellos/qr">QR para imprimir</Link>
      </div>
      {msg && <p className={msg.ok ? 'field-hint' : 'field-error'} role="status">{msg.text}</p>}

      <section className="adm-section sel-sec" aria-labelledby="s-req">
        <h2 className="d-m" id="s-req">Sellos para confirmar ({data.requests.length})</h2>
        {data.requests.length === 0 ? <p className="muted">Ninguno. Cuando un cliente escanea el QR de su caja, aparece acá.</p>
          : <ul className="sel-list">{data.requests.map((w) => <Request key={w.id} w={w} data={data} open={open} run={run} />)}</ul>}
      </section>

      <section className="adm-section sel-sec" aria-labelledby="s-late">
        <h2 className="d-m" id="s-late">Sin escanear hace más de {WAIT_DAYS} días ({late.length})</h2>
        {late.length === 0 ? <p className="muted">Ninguno. Acá aparecen los pedidos que mandás desde tu app de gestión, si pasa una semana y el cliente no escaneó.</p>
          : <ul className="sel-list">{late.map((t) => <LateTicket key={t.id} t={t} data={data} run={run} />)}</ul>}
        {waiting.length > 0 && <p className="small muted">Además, {waiting.length === 1 ? 'hay 1 pedido' : `hay ${waiting.length} pedidos`} de esta semana esperando el escaneo: {waiting.map((t) => t.customerName || t.orderRef).join(', ')}.</p>}
      </section>

      <section className="adm-section sel-sec" aria-labelledby="s-gifts">
        <h2 className="d-m" id="s-gifts">Regalos para el próximo pedido ({gifts.length})</h2>
        {gifts.length === 0 ? <p className="muted">Nadie tiene regalos pendientes.</p> : (
          <ul className="sel-list">
            {gifts.map(({ c, g }) => (
              <li key={c.id + g.kind + g.n} className="sel-row">
                <p><b>{c.name}</b><br /><span className="small">{g.label}{g.kind === 'friends' && `, por ${FRIENDS_NEEDED} amigos`}</span></p>
                <button type="button" className="btn btn-ink" onClick={() => void run(() => sellosApi.gift(c.id, g.kind, g.n), `Anotado: ${c.name} recibió ${g.label}.`)}>Ya se lo di</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-section sel-sec" aria-labelledby="s-rebuy">
        <h2 className="d-m" id="s-rebuy">Para que vuelvan a pedir ({sleepy.length})</h2>
        <p className="small muted">Más de {REMIND_DAYS} días sin comprar. A quien activó los avisos le llega uno solo, todos los días a las 11.</p>
        {sleepy.length > 0 && <ul className="sel-list">{sleepy.map((c) => <Rebuy key={c.id} c={c} run={run} />)}</ul>}
      </section>

      <section className="adm-section sel-sec" aria-labelledby="s-cards">
        <h2 className="d-m" id="s-cards">Clientes ({data.cards.length})</h2>
        {data.cards.length === 0 ? <p className="muted">Todavía nadie escaneó el QR.</p>
          : <ul className="sel-list">{data.cards.map((c) => <CardItem key={c.id} c={c} cards={data.cards} run={run} />)}</ul>}
      </section>

      <Rules key={JSON.stringify(data.settings)} settings={data.settings} run={run} />
    </>
  );
}

const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Mismo nombre, o el cliente puso solo su nombre de pila y hay un único pedido que coincide. */
function guessOrder(name: string, open: Ticket[]): string {
  const n = norm(name);
  const exact = open.filter((t) => norm(t.customerName) === n);
  const list = exact.length ? exact : open.filter((t) => norm(t.customerName).split(' ')[0] === n.split(' ')[0]);
  return exact.length || list.length === 1 ? list[0].id : '';
}

function Request({ w, data, open, run }: { w: StampRequest; data: SellosData; open: Ticket[]; run: Run }) {
  const c = data.cards.find((x) => x.id === w.cardId);
  const [ticketId, setTicketId] = useState(() => (c ? guessOrder(c.name, open) : ''));
  const [busy, setBusy] = useState(false);
  if (!c) return null;
  const act = (fn: () => Promise<unknown>, ok: string) => { setBusy(true); void run(fn, ok).finally(() => setBusy(false)); };
  return (
    <li className="sel-row">
      <p><b>{c.name}</b><br /><span className="small muted">{prettyPhone(c.phone)} · escaneó el {new Date(w.createdAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })} · {c.lastOrder ? `último sello por el pedido del ${dm(c.lastOrder)}` : 'primer sello'}</span>
        {w.needsLink && <><br /><span className="small">Escaneó desde otro celular: mandale su cartoncito.</span></>}</p>
      <form className="sel-form" onSubmit={(e) => { e.preventDefault(); act(() => sellosApi.confirm(w.id, ticketId || null), `Sello puesto a ${c.name}.`); }}>
        <label className="field-label">Pedido
          <select className="input" value={ticketId} onChange={(e) => setTicketId(e.target.value)}>
            <option value="">Sin pedido de la lista</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.customerName} · {dm(t.orderDate)} · {money(t.total)}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn-ink" disabled={busy}>Confirmar sello</button>
        <button type="button" className="link" disabled={busy} onClick={() => { if (confirm(`¿Rechazar el sello de ${c.name}?${c.stamps === 0 ? ' Como todavía no tiene sellos, se borra su registro.' : ''}`)) act(() => sellosApi.reject(w.id), 'Sello rechazado.'); }}>Rechazar</button>
      </form>
    </li>
  );
}

function LateTicket({ t, data, run }: { t: Ticket; data: SellosData; run: Run }) {
  const same = data.cards.find((c) => c.name.trim().toLowerCase() === t.customerName.trim().toLowerCase());
  const [cardId, setCardId] = useState(same?.id ?? '');
  const [name, setName] = useState(t.customerName);
  const [phone, setPhone] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => sellosApi.complete(t.id, cardId ? { cardId } : { name, phone }), `Sello puesto a ${t.customerName || name}.`);
  }
  return (
    <li className="sel-row">
      <p><b>{t.customerName || 'Sin nombre'}</b><br /><span className="small muted">{dm(t.orderDate)} · {money(t.total)} · hace {t.days} días</span>{same?.lastOrder && Math.abs(Date.parse(same.lastOrder) - Date.parse(t.orderDate)) <= 7 * 86400_000 && <><br /><span className="small">Ojo: ya tiene un sello del {dm(same.lastOrder)}. Puede ser este mismo pedido.</span></>}</p>
      <form className="sel-form" onSubmit={submit}>
        <label className="field-label">Cliente
          <select className="input" value={cardId} onChange={(e) => setCardId(e.target.value)}>
            <option value="">Cliente nuevo</option>
            {data.cards.map((c) => <option key={c.id} value={c.id}>{c.name} · {prettyPhone(c.phone)}</option>)}
          </select>
        </label>
        {!cardId && <>
          <label className="field-label">Nombre<input className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field-label">Celular<input className="input" type="tel" required placeholder="11 4444 5555" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        </>}
        <button type="submit" className="btn btn-ink">Poner el sello</button>
        <button type="button" className="link" onClick={() => { if (confirm(`¿Sacar el pedido de ${t.customerName}? No suma sello.`)) void run(() => sellosApi.removeTicket(t.id), 'Pedido sacado de la lista.'); }}>No suma sello</button>
      </form>
    </li>
  );
}

const waUrl = (phone: string, text: string) => `https://wa.me/${arWhatsapp(phone)}?text=${encodeURIComponent(text)}`;

function Rebuy({ c, run }: { c: CardRow; run: Run }) {
  const first = c.name.split(' ')[0];
  const [text, setText] = useState(() => `¡Hola! Soy Santi, de Ricordo 👋\n${rebuyText(first, c.gifts, c.stamps)}\nEstoy armando las entregas de esta semana, ¿qué te guardo? 🍝\nTu cartoncito: ${location.origin}/t/${c.token}`);
  return (
    <li className="sel-row sel-col">
      <p><b>{c.name}</b> <span className="small muted">hace {daysSince(c.lastOrder!)} días{c.push && ' · con avisos activados'}</span></p>
      <textarea className="input" rows={5} aria-label={`Mensaje para ${c.name}`} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="stack-row">
        <a className="btn btn-ink" href={waUrl(c.phone, text)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>
        <button type="button" className="btn btn-line" onClick={() => void run(() => sellosApi.reminded(c.id), `Anotado: le escribiste a ${c.name}.`)}>Ya le escribí</button>
      </div>
    </li>
  );
}

function CardItem({ c, cards, run }: { c: CardRow; cards: CardRow[]; run: Run }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: c.name, phone: c.phone, referredBy: c.referredBy });
  const link = `${location.origin}/t/${c.token}`;
  return (
    <li className="sel-row sel-col">
      <div className="sel-row-in">
        <p><b>{c.name}</b><br /><span className="small muted">{prettyPhone(c.phone)}{c.lastOrder && ` · último pedido ${dm(c.lastOrder)}`}{c.friends > 0 && ` · trajo ${c.friends}`}{c.referrerName && ` · vino por ${c.referrerName}`}</span></p>
        <p className="sel-dots"><span aria-hidden="true">{'●'.repeat(c.filled) + '○'.repeat(SLOTS - c.filled)}</span><span className="small muted"> {c.filled} de {SLOTS}</span></p>
        <div className="stack-row">
          <a className="link" href={waUrl(c.phone, `¡Hola ${c.name.split(' ')[0]}! Soy Santi, de Ricordo 👋 Este es tu cartoncito: ${link}\n${c.message}`)} target="_blank" rel="noopener noreferrer">Mandarle su cartoncito</a>
          <button type="button" className="link" aria-expanded={edit} onClick={() => setEdit(!edit)}>Editar</button>
        </div>
      </div>
      {edit && (
        <form className="sel-form" onSubmit={(e) => { e.preventDefault(); void run(() => sellosApi.saveCard(c.id, f), 'Cliente guardado.').then((ok) => ok && setEdit(false)); }}>
          <label className="field-label">Nombre<input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field-label">Celular<input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="field-label">Lo recomendó
            <select className="input" value={f.referredBy ?? ''} onChange={(e) => setF({ ...f, referredBy: e.target.value || null })}>
              <option value="">Nadie</option>
              {cards.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <button type="submit" className="btn btn-ink">Guardar</button>
          <button type="button" className="link" onClick={() => { if (confirm(`¿Borrar a ${c.name} con sus sellos y su celular? No se puede deshacer.`)) void run(() => sellosApi.removeCard(c.id), 'Cliente borrado.'); }}>Borrar cliente</button>
        </form>
      )}
    </li>
  );
}

function Rules({ settings, run }: { settings: StampSettings; run: Run }) {
  const [s, setS] = useState(settings);
  const field = (k: 'giftHalf' | 'giftFull' | 'giftFriends' | 'giftNewcomer', label: string) => (
    <label className="field-label">{label}<input className="input" required minLength={3} maxLength={80} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></label>
  );
  return (
    <section className="adm-section sel-sec" aria-labelledby="s-rules">
      <h2 className="d-m" id="s-rules">Reglas y regalos</h2>
      <p className="small muted">Se escribe como sigue la frase “Tu próximo pedido viene con…”.</p>
      <form className="sel-form" onSubmit={(e) => { e.preventDefault(); void run(() => sellosApi.saveSettings(s), 'Reglas guardadas.'); }}>
        <label className="field-label">Compra mínima para sumar sello<input className="input" type="number" min={0} step={500} required value={s.minOrder} onChange={(e) => setS({ ...s, minOrder: Math.round(+e.target.value) })} /></label>
        {field('giftHalf', 'Regalo del 2.º pedido')}
        {field('giftFull', 'Regalo del 4.º pedido')}
        {field('giftFriends', `Regalo por ${FRIENDS_NEEDED} amigos`)}
        {field('giftNewcomer', 'Regalo del amigo en su primer pedido')}
        <button type="submit" className="btn btn-ink">Guardar</button>
      </form>
    </section>
  );
}
