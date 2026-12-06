// Små webbhjälpare: välja fil, krympa foto, spara fil och visa påminnelser.
import { Platform } from 'react-native';

const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';

/** Låter användaren välja en fil. Svarar null om inget valdes. */
export function pickFile(accept: string, capture = false): Promise<File | null> {
  if (!isWeb) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (capture) input.setAttribute('capture', 'environment');
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Krymper ett foto till en liten fyrkantig JPEG (data-URL) som får plats i synken. */
export async function shrinkPhoto(file: File, size = 320): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Sparar text som en fil (t.ex. CSV) i telefonens/datorns nedladdningar. */
export function downloadText(name: string, text: string, type = 'text/csv;charset=utf-8') {
  if (!isWeb) return;
  // BOM så att Excel läser å, ä och ö rätt.
  const blob = new Blob(['﻿' + text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** CSV med semikolon (svensk Excel) och citattecken där det behövs. */
export function toCsv(rows: (string | number | undefined)[][]): string {
  const cell = (v: string | number | undefined) => {
    const s = v == null ? '' : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(';')).join('\r\n');
}

export const canNotify = () => isWeb && 'Notification' in window;
export const notifyAllowed = () => canNotify() && Notification.permission === 'granted';

/** Frågar om lov att visa påminnelser. */
export async function askNotify(): Promise<boolean> {
  if (!canNotify()) return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

/** Visar en påminnelse (via service worker om den finns – krävs på Android). */
export async function showNotice(title: string, body: string) {
  if (!notifyAllowed()) return;
  const opts = { body, icon: iconUrl(), badge: iconUrl(), tag: 'mxex-service' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void (await reg.showNotification(title, opts));
  } catch {}
  try { new Notification(title, opts); } catch {}
}

const base = () => (isWeb && window.location.pathname.startsWith('/MXEX') ? '/MXEX/' : '/');
const iconUrl = () => base() + 'icon-192.png';

