/// <reference lib="webworker" />
// Web Worker that owns the browser notes/tasks state.
// Persistence order: OPFS file -> IndexedDB -> memory.
import {
  dispatchOnState,
  emptyState,
  isMutatingMethod,
  normalizeState,
  type LocalState,
} from '../utils/omniCoreLocal';

const OPFS_FILE = 'omni_core_v1.json';
const IDB_NAME = 'omni_core_web';
const IDB_STORE = 'kv';
const IDB_KEY = 'state';

interface WorkerScope {
  onmessage: ((ev: MessageEvent) => void) | null;
  postMessage: (msg: unknown) => void;
}

interface CallMessage {
  id: number;
  type: 'call';
  method: string;
  args?: Record<string, unknown>;
  legacy?: string | null;
}

interface ReplaceMessage {
  type: 'replace';
  state: string;
}

type Incoming = CallMessage | ReplaceMessage;

const ctx = self as unknown as WorkerScope;

let state: LocalState = emptyState();
let initialized = false;
let persistence: 'opfs' | 'indexeddb' | 'memory' = 'memory';

function hasOpfs(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.storage &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

async function opfsRead(): Promise<string | null> {
  if (!hasOpfs()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(OPFS_FILE, { create: true });
    const file = await handle.getFile();
    if (file.size === 0) return null;
    return await file.text();
  } catch {
    return null;
  }
}

async function opfsWrite(text: string): Promise<boolean> {
  if (!hasOpfs()) return false;
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(OPFS_FILE, { create: true });
    const writable = await (
      handle as unknown as {
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }
    ).createWritable();
    await writable.write(text);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
  });
}

async function idbGet(): Promise<string | null> {
  try {
    const db = await idbOpen();
    return await new Promise<string | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbSet(text: string): Promise<boolean> {
  try {
    const db = await idbOpen();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(text, IDB_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

async function persist(text: string): Promise<void> {
  if (await opfsWrite(text)) {
    persistence = 'opfs';
    return;
  }
  if (await idbSet(text)) {
    persistence = 'indexeddb';
    return;
  }
  persistence = 'memory';
}

async function ensureInit(legacy?: string | null): Promise<boolean> {
  if (initialized) return false;
  let raw = await opfsRead();
  if (raw) {
    persistence = 'opfs';
  }
  if (!raw) {
    raw = await idbGet();
    if (raw) persistence = 'indexeddb';
  }
  if (!raw && legacy) raw = legacy;
  if (raw) {
    try {
      state = normalizeState(JSON.parse(raw));
    } catch {
      state = emptyState();
    }
  }
  initialized = true;
  if (raw) {
    await persist(JSON.stringify(state));
    return true;
  }
  return false;
}

async function handleCall(msg: CallMessage): Promise<void> {
  try {
    const seeded = await ensureInit(msg.legacy);
    const result = dispatchOnState(state, msg.method, msg.args || {});
    if (isMutatingMethod(msg.method)) {
      const text = JSON.stringify(state);
      await persist(text);
      ctx.postMessage({ id: msg.id, result, state: text, persistence });
    } else if (seeded) {
      ctx.postMessage({ id: msg.id, result, state: JSON.stringify(state), persistence });
    } else {
      ctx.postMessage({ id: msg.id, result, persistence });
    }
  } catch (e) {
    ctx.postMessage({
      id: msg.id,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

async function handleReplace(msg: ReplaceMessage): Promise<void> {
  try {
    state = normalizeState(JSON.parse(msg.state));
    initialized = true;
    await persist(JSON.stringify(state));
  } catch {
    // Ignore malformed replacement state.
  }
}

let chain: Promise<void> = Promise.resolve();

ctx.onmessage = (ev: MessageEvent) => {
  const msg = ev.data as Incoming;
  chain = chain.then(async () => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'replace') {
      await handleReplace(msg);
      return;
    }
    if (msg.type === 'call') {
      await handleCall(msg);
    }
  });
};
