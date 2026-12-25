/**
 * App-wide toasts. Call `toast.error('…')` from anywhere; `<ToastHost />`
 * (components/ui/toast-host.tsx) draws the current one. There is one host in
 * the root layout and one inside every sheet, because a React Native Modal
 * is its own window and would cover the root host.
 */
import { useSyncExternalStore } from 'react';
import { debugLog } from './debug-log';

export type ToastTone = 'error' | 'success' | 'info';

export interface ToastAction {
  /** The word on the button, e.g. "Rückgängig". */
  label: string;
  onPress: () => void;
}

export interface ToastMessage {
  id: number;
  tone: ToastTone;
  text: string;
  action?: ToastAction;
}

const DURATION_MS: Record<ToastTone, number> = { error: 6000, success: 3000, info: 4000 };
// A toast that offers something stays long enough to read it and reach it.
const ACTION_DURATION_MS = 8000;
// Long enough to read it in the middle of a service, but not forever.
const readingMs = (text: string) => Math.min(10_000, text.length * 60);

let current: ToastMessage | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function show(tone: ToastTone, text: string, action?: ToastAction) {
  if (!text) return;
  // The same sentence again (a poll failing every few seconds) keeps the
  // toast that is already up instead of restarting it.
  if (!action && current && !current.action && current.text === text && current.tone === tone) return;
  if (timer) clearTimeout(timer);
  current = { id: nextId++, tone, text, action };
  timer = setTimeout(
    () => {
      current = null;
      timer = null;
      emit();
    },
    Math.max(action ? ACTION_DURATION_MS : DURATION_MS[tone], readingMs(text)),
  );
  emit();
}

export const toast = {
  error: (text: string) => {
    // What staff saw, next to the requests behind it in the diagnostics log.
    if (text) debugLog('info', 'toast', text);
    show('error', text);
  },
  /** `action` adds one button to the toast, e.g. to take the change back. */
  success: (text: string, action?: ToastAction) => show('success', text, action),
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
