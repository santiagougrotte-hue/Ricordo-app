import type { GiftKind, PendingGift, StampSettings } from '../lib/sellos';

export interface Ticket { id: string; code: string; orderRef: string; customerName: string; orderDate: string; total: number; days: number; claimedAt: string | null; claimedBy: string | null; cardId: string | null; cardName: string | null }
export interface CardRow { id: string; token: string; refCode: string; name: string; phone: string; stamps: number; filled: number; lastOrder: string | null; friends: number; referredBy: string | null; referrerName: string | null; message: string; gifts: PendingGift[]; push: boolean; remindedAt: string | null }
export interface SellosData { settings: StampSettings; tickets: Ticket[]; cards: CardRow[] }
export interface QrOrder { ref: string; name: string; date: string; total: number }

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/admin/sellos${path}`, {
    method, credentials: 'same-origin', headers: { 'x-ricordo': 'panel', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('ricordo-admin-logout'));
    throw new Error(data.error ?? 'No se pudo completar');
  }
  return data;
}
export const sellosApi = {
  load: () => call<SellosData>(''),
  makeQr: (orders: QrOrder[]) => call<{ tickets: { ref: string; code: string; name: string; date: string; claimed: boolean }[]; skipped: { ref: string; name: string; total: number }[]; minOrder: number }>('/tickets', 'POST', { orders }),
  complete: (id: string, who: { cardId: string } | { name: string; phone: string }) => call(`/tickets/${id}/complete`, 'POST', who),
  removeTicket: (id: string) => call(`/tickets/${id}`, 'DELETE'),
  gift: (cardId: string, kind: GiftKind, n: number) => call('/gifts', 'POST', { cardId, kind, n }),
  reminded: (cardId: string) => call(`/cards/${cardId}/reminded`, 'POST', {}),
  saveCard: (id: string, c: { name: string; phone: string; referredBy: string | null }) => call(`/cards/${id}`, 'POST', c),
  removeCard: (id: string) => call(`/cards/${id}`, 'DELETE'),
  saveSettings: (s: StampSettings) => call('/settings', 'POST', s),
};
