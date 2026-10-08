/**
 * App-wide toasts. Call `toast.error('…')` from anywhere; `<ToastHost />`
 * (components/ui/toast-host.tsx) draws the current one. There is one host in
 * the root layout and one inside every sheet, because a React Native Modal
 * is its own window and would cover the root host.
 */
import { useSyncExternalStore } from 'react';

export type ToastTone = 'error' | 'success' | 'info';

export interface ToastMessage {
  id: number;
  tone: ToastTone;
  text: string;
}

const DURATION_MS: Record<ToastTone, number> = { error: 6000, success: 3000, info: 4000 };

let current: ToastMessage | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function show(tone: ToastTone, text: string) {
  if (!text) return;
  // The same sentence again (a poll failing every few seconds) keeps the
  // toast that is already up instead of restarting it.
  if (current && current.text === text && current.tone === tone) return;
  if (timer) clearTimeout(timer);
  current = { id: nextId++, tone, text };
  timer = setTimeout(() => {
    current = null;
    timer = null;
    emit();
  }, DURATION_MS[tone]);
  emit();
}

export const toast = {
  error: (text: string) => show('error', text),
  success: (text: string) => show('success', text),
  info: (text: string) => show('info', text),
  dismiss() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!current) return;
    current = null;
    emit();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const get = () => current;

export function useToast(): ToastMessage | null {
  return useSyncExternalStore(subscribe, get, get);
}
