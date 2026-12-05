/**
 * App-wide notifications: one at a time, newest wins. Any screen calls `toast.error(...)` or
 * `toast.success(...)`; the host in the root layout shows it on top of everything.
 */
export type ToastTone = 'error' | 'success' | 'info';
export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

let current: ToastItem | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(tone: ToastTone, message: string) {
  const text = message.trim();
  if (!text) return;
  current = { id: ++seq, tone, message: text };
  emit();
}

export const toast = {
  error: (message: string) => show('error', message),
  success: (message: string) => show('success', message),
  info: (message: string) => show('info', message),
  dismiss: (id?: number) => {
    if (!current || (id !== undefined && current.id !== id)) return;
    current = null;
    emit();
  },
};

export function subscribeToasts(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function currentToast(): ToastItem | null {
  return current;
}
