// Typed client for the shared core API.
// - Desktop (Tauri): calls the Rust `omni_core` SQLite core through IPC.
// - Web: uses a Web Worker that stores state in OPFS, then IndexedDB, then
//   localStorage. Keeps the `omni_core_v1` localStorage mirror for backup and
//   LAN sync.

import { localDispatch } from './omniCoreLocal';
import { hasWebStorageWorker, webDispatch } from './omniCoreStore';

export interface OmniNote {
  id: string;
  title: string;
  bodyMd: string;
  tags: string[];
  aiReadable: boolean;
  createdAt: number;
  updatedAt: number;
  hlc: string;
  deletedAt: number | null;
}

export interface OmniTask {
  id: string;
  title: string;
  status: 'todo' | 'doing' | 'blocked' | 'done' | 'cancelled';
  priority: number;
  dueAt: number | null;
  bodyMd: string;
  parentNoteId: string | null;
  aiReadable: boolean;
  createdAt: number;
  updatedAt: number;
  hlc: string;
  deletedAt: number | null;
}

export interface OmniBacklink {
  sourceType: string;
  sourceId: string;
  sourceTitle: string;
  displayText: string;
  lineNo: number;
  snippet: string;
}

export interface OmniTemplateField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'unit'
    | 'slider'
    | 'boolean'
    | 'single_select'
    | 'multi_select'
    | 'timestamp'
    | 'duration'
    | 'location'
    | 'entity_ref';
  unit?: string | null;
  options?: string[];
  required?: boolean;
  min?: number | null;
  max?: number | null;
}

export interface OmniLogTemplate {
  id: string;
  name: string;
  icon?: string | null;
  defaultTags?: string[];
  defaultLinks?: string[];
  shortcutEnabled?: boolean;
  markdownTpl?: string | null;
  fields: OmniTemplateField[];
  presets?: Record<string, unknown>[];
  isPinned?: boolean;
}

export interface OmniLogEntry {
  id: string;
  templateId: string;
  data: Record<string, unknown>;
  renderedMd: string;
  externalSource: string | null;
  externalRecordId: string | null;
  occurredAt: number;
  createdAt: number;
  updatedAt: number;
  hlc: string;
}

export interface OmniAiContextItem {
  kind: string;
  id: string;
  title: string;
  snippet: string;
}

export interface OmniProvider {
  id: string;
  kind: string;
  name: string;
  baseUrl: string;
  modelName: string;
  /** Name of the secret reference, never the raw key. */
  authRef: string;
  enabled: boolean;
  config: Record<string, unknown>;
  updatedAt: number;
}

export interface OmniSyncState {
  source: string;
  cursorToken: string | null;
  lastSyncedAt: number | null;
  status: string;
  lastError: string | null;
}

export interface OmniCommandConfig {
  id: string;
  commandId: string;
  alias: string | null;
  hotkey: string | null;
  pinnedOrder: number | null;
  macroSteps: unknown[];
  enabled: boolean;
}

type InvokeFn = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

function tauriInvoke(): InvokeFn | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: { invoke?: InvokeFn } };
  return w.__TAURI_INTERNALS__?.invoke ?? null;
}

/** True when the core API is reachable (Rust core on desktop, local store on web). */
export function isOmniCoreAvailable(): boolean {
  return true;
}

/** True when the native Rust core is backing the API (Tauri desktop). */
export function isNativeCoreAvailable(): boolean {
  return tauriInvoke() !== null;
}

let webWorkerFailed = false;

async function call<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  const invoke = tauriInvoke();
  if (invoke) {
    return (await invoke('omni_core_call', { method, args })) as T;
  }
  if (!webWorkerFailed && hasWebStorageWorker()) {
    try {
      return await webDispatch<T>(method, args);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Rejections from core validation are real errors; do not swallow them.
      if (message !== 'omni core worker failed' && message !== 'omni core worker unavailable') {
        throw e;
      }
      webWorkerFailed = true;
    }
  }
  return localDispatch<T>(method, args);
}

export const omniCore = {
  version: () => call<{ schemaVersion: number; coreVersion: string }>('core.version'),

  notes: {
    list: (includeDeleted = false, limit?: number) =>
      call<OmniNote[]>('notes.list', { includeDeleted, limit }),
    get: (id: string) => call<OmniNote | null>('notes.get', { id }),
    create: (input: { title: string; bodyMd?: string; tags?: string[]; aiReadable?: boolean }) =>
      call<OmniNote>('notes.create', input),
    update: (
      id: string,
      patch: { title?: string; bodyMd?: string; tags?: string[]; aiReadable?: boolean }
    ) => call<OmniNote>('notes.update', { id, ...patch }),
    rename: (id: string, title: string) => call<OmniNote>('notes.rename', { id, title }),
    remove: (id: string) => call<{ ok: boolean }>('notes.delete', { id }),
    search: (query: string, limit = 50) => call<OmniNote[]>('notes.search', { query, limit }),
  },

  tasks: {
    list: (includeDeleted = false, limit?: number) =>
      call<OmniTask[]>('tasks.list', { includeDeleted, limit }),
    get: (id: string) => call<OmniTask | null>('tasks.get', { id }),
    create: (input: {
      title: string;
      bodyMd?: string;
      priority?: number;
      dueAt?: number | null;
      parentNoteId?: string | null;
      aiReadable?: boolean;
    }) => call<OmniTask>('tasks.create', input),
    update: (
      id: string,
      patch: {
        title?: string;
        status?: string;
        priority?: number;
        dueAt?: number | null;
        bodyMd?: string;
        parentNoteId?: string | null;
        aiReadable?: boolean;
      }
    ) => call<OmniTask>('tasks.update', { id, ...patch }),
    setStatus: (id: string, status: string) => call<OmniTask>('tasks.setStatus', { id, status }),
    remove: (id: string) => call<{ ok: boolean }>('tasks.delete', { id }),
  },

  links: {
    backlinks: (targetType: string, targetId: string) =>
      call<OmniBacklink[]>('links.backlinks', { targetType, targetId }),
  },

  templates: {
    list: () => call<OmniLogTemplate[]>('templates.list'),
    get: (id: string) => call<OmniLogTemplate | null>('templates.get', { id }),
    save: (template: OmniLogTemplate) => call<OmniLogTemplate>('templates.save', { template }),
    remove: (id: string) => call<{ ok: boolean }>('templates.delete', { id }),
  },

  logs: {
    save: (input: {
      templateId: string;
      data: Record<string, unknown>;
      occurredAt?: number;
      externalSource?: string;
      externalRecordId?: string;
    }) => call<OmniLogEntry>('logs.save', input),
    applyExternal: (input: {
      templateId: string;
      data: Record<string, unknown>;
      occurredAt: number;
      externalSource: string;
      externalRecordId: string;
      hlc: string;
    }) => call<OmniLogEntry>('logs.applyExternal', input),
    list: (templateId?: string, limit?: number) =>
      call<OmniLogEntry[]>('logs.list', { templateId, limit }),
  },

  ai: {
    /** Returns only notes and tasks explicitly marked as AI readable. */
    context: (query?: string, limit = 20) => call<OmniAiContextItem[]>('ai.context', { query, limit }),
  },

  providers: {
    list: () => call<OmniProvider[]>('providers.list'),
    save: (provider: OmniProvider) => call<OmniProvider>('providers.save', { provider }),
    remove: (id: string) => call<{ ok: boolean }>('providers.delete', { id }),
  },

  sync: {
    getState: (source: string) => call<OmniSyncState | null>('sync.getState', { source }),
    setState: (input: {
      source: string;
      cursorToken?: string | null;
      status?: string;
      lastError?: string | null;
    }) => call<OmniSyncState>('sync.setState', input),
  },

  commands: {
    list: () => call<OmniCommandConfig[]>('commands.list'),
    save: (config: OmniCommandConfig) => call<OmniCommandConfig>('commands.save', { config }),
  },
};
