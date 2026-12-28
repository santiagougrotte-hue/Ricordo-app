// Avisos al cliente: permiso del navegador + service worker + registro en su tarjeta.
import { isIOS, isStandalone, keyBytes, type PushState } from '../admin/push';
import { pushKey, pushSave } from './api';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = () => navigator.serviceWorker.getRegistrations().then((rs) => rs.find((r) => new URL(r.scope).pathname === '/'));

export async function cardPushState(): Promise<PushState> {
  if (!supported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enableCardPush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('No diste permiso para los avisos. Podés activarlos en los ajustes del navegador.');
  const key = await pushKey();
  const reg = (await registration()) ?? (await navigator.serviceWorker.register('/tarjeta-sw.js', { scope: '/' }));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await pushSave(true, sub.toJSON());
}

export async function disableCardPush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await pushSave(false, sub.toJSON()).catch(() => {});
  await sub.unsubscribe();
}
