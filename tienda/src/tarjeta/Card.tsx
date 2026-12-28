import { useEffect, useState } from 'react';
import { SLOTS, FRIENDS_NEEDED, type CardView } from '../lib/sellos';
import { Logo } from '../components/Logo';
import { Stamp } from '../components/Stamp';
import type { PushState } from '../admin/push';
import { cardPushState, disableCardPush, enableCardPush } from './push';

/** El cartoncito. Con un sello pendiente, el próximo lugar queda marcado hasta que se confirma. */
export function Card({ card }: { card: CardView }) {
  const waiting = card.pending ? card.filled % SLOTS : -1;
  return (
    <section className="tag-box carton" aria-label="Tu cartoncito de sellos">
      <div className="tag-in">
        <div className="carton-head">
          <Logo className="carton-logo" />
          <p className="hand carton-name">{card.firstName}</p>
        </div>
        <ol className="carton-slots" aria-label={`${card.filled} de ${SLOTS} sellos`}>
          {Array.from({ length: SLOTS }, (_, i) => {
            const on = i < card.filled;
            const gift = i === 1 || i === SLOTS - 1;
            return (
              <li key={i} className={'carton-slot' + (on ? ' on' : '') + (gift ? ' gift' : '') + (i === waiting && !on ? ' wait' : '')}>
                <span className="carton-n" aria-hidden="true">{i + 1}</span>
                {i === waiting && !on ? <span className="label carton-gift">Pendiente</span> : gift && <span className="label carton-gift">Regalo</span>}
                {on && <Stamp lines={['OK']} ring="RICORDO · HECHO A MANO ·" className="carton-stamp" />}
                <span className="sr">{on ? `Sello ${i + 1} puesto` : i === waiting ? `Sello ${i + 1} pendiente` : `Sello ${i + 1} por juntar`}{gift ? ', este pedido viene con regalo' : ''}</span>
              </li>
            );
          })}
        </ol>
        <p className="d-m carton-msg">{card.pending ? 'Tu sello está pendiente. Lo confirmamos en estos días.' : card.message}</p>
      </div>
    </section>
  );
}

export function Gifts({ card }: { card: CardView }) {
  if (!card.gifts.length) return null;
  return (
    <section className="carton-block" aria-labelledby="h-gifts">
      <h2 className="d-m" id="h-gifts">Tenés {card.gifts.length === 1 ? 'un regalo' : `${card.gifts.length} regalos`} esperándote</h2>
      <ul className="carton-gifts">
        {card.gifts.map((g) => <li key={g.kind + g.n}>{g.label.charAt(0).toUpperCase() + g.label.slice(1)}{g.kind === 'friends' && ', por tus amigos'}</li>)}
      </ul>
      <p className="muted">Va con tu próximo pedido, no hace falta que avises.</p>
    </section>
  );
}

export function Friends({ card }: { card: CardView }) {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/a/${card.refCode}`;
  const text = `Te recomiendo las pastas sin gluten de Ricordo. Si pedís de mi parte, te llevás ${card.settings.giftNewcomer} en tu primer pedido: ${url}`;
  const toNext = FRIENDS_NEEDED - (card.friends % FRIENDS_NEEDED);
  async function share() {
    if (navigator.share) { await navigator.share({ text }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank'); }
  }
  return (
    <section className="carton-block" aria-labelledby="h-friends">
      <h2 className="d-m" id="h-friends">Traé amigos</h2>
      <p>Cada {FRIENDS_NEEDED} amigos que hagan su primer pedido, te llevás {card.settings.giftFriends}. Ellos reciben {card.settings.giftNewcomer}.</p>
      {card.friends > 0 && <p className="hand">Ya {card.friends === 1 ? 'compró 1 amigo tuyo' : `compraron ${card.friends} amigos tuyos`}. {toNext === 1 ? 'Falta 1' : `Faltan ${toNext}`} para el próximo regalo.</p>}
      <button type="button" className="btn btn-ink" onClick={() => void share()}>Recomendar a un amigo</button>
      {copied && <p className="field-hint" role="status">Copiado. Pegalo en el chat de tu amigo.</p>}
    </section>
  );
}

export function PushBlock() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => cardPushState().then(setState, () => setState('unsupported'));
  useEffect(() => { void refresh(); }, []);
  if (state === null || state === 'unsupported') return null;
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo activar.'); }
    await refresh(); setBusy(false);
  }
  return (
    <section className="carton-block" aria-labelledby="h-push">
      <h2 className="d-m" id="h-push">Que no se te pase un regalo</h2>
      {state === 'ios-install' && <p>Para recibir avisos en iPhone, tocá Compartir y después “Agregar a inicio”. Abrí Ricordo desde ese ícono y activalos ahí.</p>}
      {state === 'denied' && <p>Los avisos están bloqueados para esta página. Podés permitirlos en los ajustes del navegador.</p>}
      {state === 'off' && <>
        <p>Te avisamos cuando tengas un regalo esperándote. Como mucho, un aviso cada 3 semanas.</p>
        <button type="button" className="btn btn-line" disabled={busy} onClick={() => void run(enableCardPush)}>{busy ? 'Activando…' : 'Activar avisos'}</button>
      </>}
      {state === 'on' && <p><span className="field-hint">Avisos activados.</span> <button type="button" className="link" disabled={busy} onClick={() => void run(disableCardPush)}>Desactivar</button></p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
  );
}
