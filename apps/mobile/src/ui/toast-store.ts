/**
 * App-wide notifications. Any screen calls `toast.error(...)` or `toast.success(...)`; the host in
 * the root layout shows them on top of everything. Up to three stay at once: the newest in front,
 * older ones compressed into a pile behind it (docs/motion.md › Toast stack).
 */
export type ToastTone = 'error' | 'success' | 'info';
export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

const MAX = 3;
let list: readonly ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(tone: ToastTone, message: string) {
  const text = message.trim();
  if (!text) return;
  // The same message again just moves to the front instead of piling up copies.
  list = [{ id: ++seq, tone, message: text }, ...list.filter((t) => t.message !== text)].slice(0, MAX);
  emit();
}

export const toast = {
  error: (message: string) => show('error', message),
  success: (message: string) => show('success', message),
  info: (message: string) => show('info', message),
  /** Dismiss one toast, or all of them. */
  dismiss: (id?: number) => {
    const next = id === undefined ? [] : list.filter((t) => t.id !== id);
    if (next.length === list.length) return;
    list = next;
    emit();
  },
};

export function subscribeToasts(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Newest first. */
export function currentToasts(): readonly ToastItem[] {
  return list;
}
