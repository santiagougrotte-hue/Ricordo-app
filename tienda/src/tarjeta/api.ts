import type { CardView, StampSettings } from '../lib/sellos';

const TOKEN = 'ricordo-tarjeta';
const REF = 'ricordo-recomendado';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* modo privado: la tarjeta se recupera con el celular */ } };
const del = (k: string) => { try { localStorage.removeItem(k); } catch { /* */ } };

export const getToken = () => get(TOKEN);
export const saveToken = (t: string) => { set(TOKEN, t); del(REF); };
export const clearToken = () => del(TOKEN);
export const getRef = () => get(REF);
export const saveRef = (r: string) => set(REF, r);

async function call<T>(body: object): Promise<T> {
  const res = await fetch('/api/sellos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'No pudimos cargar tu cartoncito. Probá de nuevo.'), { status: res.status });
  return data;
}

export type OpenResult =
  | { state: 'invalid' }
  | { state: 'new'; firstName: string; settings: StampSettings }
  | { state: 'stamped' | 'yours'; card: CardView; token?: string }
  | { state: 'used'; card: CardView | null };

export const openCode = (code: string) => call<OpenResult>({ action: 'open', code, token: getToken() ?? undefined });
export const register = (code: string, name: string, phone: string) => call<OpenResult>({ action: 'register', code, name, phone, ref: getRef() ?? undefined });
export const loadCard = (token: string) => call<{ card: CardView }>({ action: 'card', token }).then((r) => r.card);
export const pushKey = () => call<{ publicKey: string }>({ action: 'push-key' }).then((r) => r.publicKey);
export const pushSave = (on: boolean, subscription: unknown) => call({ action: on ? 'push-on' : 'push-off', token: getToken(), subscription });
