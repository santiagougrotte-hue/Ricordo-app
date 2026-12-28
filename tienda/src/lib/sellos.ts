// Reglas del cartoncito, compartidas por la web y el servidor.
export const SLOTS = 4;
/** Días que se espera el escaneo antes de que el pedido aparezca en el panel para completarlo a mano. */
export const WAIT_DAYS = 7;
export const FRIENDS_NEEDED = 2;

export type GiftKind = 'half' | 'full' | 'friends';
export interface StampSettings { minOrder: number; giftHalf: string; giftFull: string; giftFriends: string; giftNewcomer: string }
export interface PendingGift { kind: GiftKind; n: number; label: string }

export interface CardView {
  firstName: string;
  refCode: string;
  stamps: number;
  /** Sellos del cartón actual, de 0 a 4. Con 4 se muestra completo hasta el próximo pedido. */
  filled: number;
  message: string;
  /** Escaneó y falta que Ricordo confirme el pedido. */
  pending: boolean;
  gifts: PendingGift[];
  friends: number;
  settings: StampSettings;
}

export const filledSlots = (stamps: number) => (stamps <= 0 ? 0 : ((stamps - 1) % SLOTS) + 1);

/**
 * El regalo viaja CON el 2.º y el 4.º pedido de cada cartón: por eso queda ganado con el sello
 * anterior (1 y 3) y se entrega en el pedido siguiente.
 */
export function earned(stamps: number, friends: number): { kind: GiftKind; n: number }[] {
  const out: { kind: GiftKind; n: number }[] = [];
  for (let n = 1; stamps >= (n - 1) * SLOTS + 1; n++) {
    out.push({ kind: 'half', n });
    if (stamps >= (n - 1) * SLOTS + 3) out.push({ kind: 'full', n });
  }
  for (let n = 1; friends >= n * FRIENDS_NEEDED; n++) out.push({ kind: 'friends', n });
  return out;
}

export const giftLabel = (k: GiftKind, s: StampSettings) => (k === 'half' ? s.giftHalf : k === 'full' ? s.giftFull : s.giftFriends);

export function cardMessage(stamps: number, s: StampSettings): string {
  switch (filledSlots(stamps)) {
    case 0: return 'Con tu primer pedido arrancás el cartón.';
    case 1: return `Tu próximo pedido viene con ${s.giftHalf}.`;
    case 2: return `Te faltan 2 pedidos para llevarte ${s.giftFull}.`;
    case 3: return `Tu próximo pedido viene con ${s.giftFull}.`;
    default: return '¡Cartón completo! Con el próximo pedido arrancás uno nuevo.';
  }
}

/** A las 3 semanas sin comprar se le recuerda; después de 9 semanas no se insiste más. */
export const REMIND_DAYS = 21;
export const REMIND_UNTIL_DAYS = 63;

/** Mensaje para que vuelva a pedir. El regalo pendiente es la mejor razón, así que va primero. */
export function rebuyText(firstName: string, gifts: { label: string }[], stamps: number): string {
  const name = firstName.charAt(0).toUpperCase() + firstName.slice(1);
  if (gifts.length) return `${name}, tenés ${gifts[0].label} esperándote en tu próximo pedido.`;
  const left = SLOTS - filledSlots(stamps);
  return left > 0 ? `${name}, te ${left === 1 ? 'falta 1 pedido' : `faltan ${left} pedidos`} para completar tu cartón.` : `${name}, ya podés arrancar un cartón nuevo.`;
}
