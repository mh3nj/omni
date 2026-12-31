// Client for the web storage worker (OPFS with IndexedDB fallback).
// Keeps the localStorage backup/sync mirror `omni_core_v1` up to date.
import { OMNI_CORE_STORAGE_KEY } from './omniCoreLocal';

interface WorkerReply {
  id: number;
  result?: unknown;
  error?: string;
  state?: string;
  persistence?: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

let worker: Worker | null = null;
let workerFailed = false;
let seq = 0;
let legacySent = false;
let lastMirror: string | null = null;
const pending = new Map<number, Pending>();

function notifyMirror(stateText: string): void {
  lastMirror = stateText;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OMNI_CORE_STORAGE_KEY, stateText);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('omni:data-updated', { detail: { key: OMNI_CORE_STORAGE_KEY } })
      );
    }
  } catch {
    // Storage quota or privacy mode: the worker still holds the state.
  }
}

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../workers/omniCoreWorker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    workerFailed = true;
    return null;
  }
  worker.onmessage = (ev: MessageEvent<WorkerReply>) => {
    const data = ev.data;
    if (!data || typeof data.id !== 'number') return;
    const waiter = pending.get(data.id);
    if (!waiter) return;
    pending.delete(data.id);
    if (typeof data.state === 'string') notifyMirror(data.state);
    if (data.error) waiter.reject(new Error(data.error));
    else waiter.resolve(data.result);
  };
  worker.onerror = () => {
    workerFailed = true;
    for (const waiter of pending.values()) {
      waiter.reject(new Error('omni core worker failed'));
    }
    pending.clear();
    if (worker) worker.terminate();
    worker = null;
  };
  return worker;
}

/** True when the browser can host the OPFS/IndexedDB worker. */
export function hasWebStorageWorker(): boolean {
  return !workerFailed && typeof Worker !== 'undefined';
}

/** Current persistence backend reported by the worker. */
export function readStoredCore(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(OMNI_CORE_STORAGE_KEY);
}

/** Run one core method through the Web Worker. */
export function webDispatch<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error('omni core worker unavailable'));

  let legacy: string | null = null;
  if (!legacySent) {
    legacySent = true;
    const current = readStoredCore();
    legacy = current;
    lastMirror = current;
  } else {
    const current = readStoredCore();
    if (current !== null && current !== lastMirror) {
      lastMirror = current;
      try {
        w.postMessage({ type: 'replace', state: current });
      } catch {
        // Ignore mirror sync errors; next call retries.
      }
    }
  }

  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    try {
      w.postMessage({ id, type: 'call', method, args, legacy });
    } catch (e) {
      pending.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}
