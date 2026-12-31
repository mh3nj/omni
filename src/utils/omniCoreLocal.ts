// Browser fallback for the omni_core JSON API (same methods and shapes as the
// Rust core). Uses localStorage until the OPFS SQLite Web Worker is added.
import type {
  OmniAiContextItem,
  OmniBacklink,
  OmniCommandConfig,
  OmniLogEntry,
  OmniLogTemplate,
  OmniNote,
  OmniProvider,
  OmniSyncState,
  OmniTask,
} from './omniCore';

export const OMNI_CORE_STORAGE_KEY = 'omni_core_v1';
const FIELD_TYPES = [
  'text',
  'number',
  'unit',
  'slider',
  'boolean',
  'single_select',
  'multi_select',
  'timestamp',
  'duration',
  'location',
  'entity_ref',
];

interface LocalLink {
  id: string;
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string | null;
  displayText: string;
  lineNo: number;
  createdAt: number;
}

export interface LocalState {
  seq: number;
  notes: OmniNote[];
  tasks: OmniTask[];
  links: LocalLink[];
  templates: OmniLogTemplate[];
  logs: OmniLogEntry[];
  providers: OmniProvider[];
  sync: Record<string, OmniSyncState>;
  commands: OmniCommandConfig[];
}

interface ParsedWikiLink {
  targetType: string;
  targetId: string | null;
  targetTitle: string;
  displayText: string;
  lineNo: number;
}

export const emptyState = (): LocalState => ({
  seq: 1,
  notes: [],
  tasks: [],
  links: [],
  templates: [],
  logs: [],
  providers: [],
  sync: {},
  commands: [],
});

/** Merge parsed storage into a complete state object with safe array defaults. */
export function normalizeState(input: unknown): LocalState {
  const base = emptyState();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const raw = input as Partial<LocalState>;
  return {
    seq: typeof raw.seq === 'number' && Number.isFinite(raw.seq) ? raw.seq : base.seq,
    notes: Array.isArray(raw.notes) ? raw.notes : base.notes,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    links: Array.isArray(raw.links) ? raw.links : base.links,
    templates: Array.isArray(raw.templates) ? raw.templates : base.templates,
    logs: Array.isArray(raw.logs) ? raw.logs : base.logs,
    providers: Array.isArray(raw.providers) ? raw.providers : base.providers,
    sync: raw.sync && typeof raw.sync === 'object' && !Array.isArray(raw.sync) ? raw.sync : base.sync,
    commands: Array.isArray(raw.commands) ? raw.commands : base.commands,
  };
}

function readState(): LocalState {
  if (typeof localStorage === 'undefined') return emptyState();
  try {
    const raw = localStorage.getItem(OMNI_CORE_STORAGE_KEY);
    if (!raw) return emptyState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return emptyState();
  }
}

function writeState(state: LocalState): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(OMNI_CORE_STORAGE_KEY, JSON.stringify(state));
}

function nextSeq(state: LocalState): number {
  state.seq += 1;
  return state.seq;
}

function newId(prefix: string): string {
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, '0');
  return `${prefix}_${Date.now().toString(16)}${rand}`;
}

function hlcNow(): string {
  const millis = String(Date.now()).padStart(13, '0');
  const counter = String(Math.floor(Math.random() * 0xffff)).padStart(5, '0');
  return `${millis}-${counter}-web`;
}

function hlcCompare(a: string, b: string): number {
  const parse = (s: string) => {
    const [m, c] = s.split('-');
    return [Number(m) || 0, Number(c) || 0] as const;
  };
  const [am, ac] = parse(a);
  const [bm, bc] = parse(b);
  if (am !== bm) return am < bm ? -1 : 1;
  if (ac !== bc) return ac < bc ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseWikilinks(body: string): ParsedWikiLink[] {
  const out: ParsedWikiLink[] = [];
  body.split(/\r?\n/).forEach((line, idx) => {
    const re = /\[\[([^[\]\n]+)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const inner = m[1];
      if (!inner.trim()) continue;
      const pipe = inner.indexOf('|');
      const leftRaw = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
      const alias = pipe >= 0 ? inner.slice(pipe + 1).trim() : '';
      if (!leftRaw) continue;
      const typed = /^(note|task|template|log):(.+)$/.exec(leftRaw);
      const targetType = typed ? typed[1] : '';
      const targetId = typed ? typed[2].trim() : null;
      const title = typed ? typed[2].trim() : leftRaw;
      out.push({
        targetType,
        targetId,
        targetTitle: title,
        displayText: alias || title,
        lineNo: idx + 1,
      });
    }
  });
  return out;
}

function rewriteWikilinks(body: string, oldTitle: string, newTitle: string): { body: string; count: number } {
  const oldT = oldTitle.trim();
  const newT = newTitle.trim();
  if (!oldT || !newT || oldT === newT) return { body, count: 0 };
  let count = 0;
  const next = body.replace(/\[\[([^[\]\n]+)\]\]/g, (whole, inner: string) => {
    const pipe = inner.indexOf('|');
    const leftRaw = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
    const alias = pipe >= 0 ? inner.slice(pipe + 1).trim() : '';
    if (/^(note|task|template|log):/.test(leftRaw)) return whole;
    if (leftRaw !== oldT) return whole;
    count += 1;
    return alias ? `[[${newT}|${alias}]]` : `[[${newT}]]`;
  });
  return { body: next, count };
}

function trimChars(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) : s;
}

function syncLinks(state: LocalState, sourceType: string, sourceId: string, body: string, now: number): void {
  state.links = state.links.filter((l) => !(l.sourceType === sourceType && l.sourceId === sourceId));
  for (const wl of parseWikilinks(body)) {
    let targetType = 'unresolved';
    let targetId: string | null = null;
    if (wl.targetId) {
      targetType = wl.targetType;
      targetId = wl.targetId;
    } else {
      const note = state.notes.find((n) => !n.deletedAt && n.title === wl.targetTitle);
      if (note) {
        targetType = 'note';
        targetId = note.id;
      } else {
        const task = state.tasks.find((t) => !t.deletedAt && t.title === wl.targetTitle);
        if (task) {
          targetType = 'task';
          targetId = task.id;
        }
      }
    }
    state.links.push({
      id: newId('lnk'),
      sourceType,
      sourceId,
      targetType,
      targetId,
      displayText: wl.displayText,
      lineNo: wl.lineNo,
      createdAt: now,
    });
  }
}

function propagateRename(
  state: LocalState,
  kind: 'note' | 'task',
  id: string,
  oldTitle: string,
  newTitle: string,
  now: number
): void {
  const hlc = hlcNow();
  for (const l of state.links) {
    if (l.targetType === kind && l.targetId === id && l.displayText === oldTitle) {
      l.displayText = newTitle;
    }
  }
  for (const n of state.notes) {
    if (n.deletedAt || n.id === id || !n.bodyMd.includes('[[')) continue;
    const res = rewriteWikilinks(n.bodyMd, oldTitle, newTitle);
    if (!res.count) continue;
    n.bodyMd = res.body;
    n.updatedAt = now;
    n.hlc = hlc;
    syncLinks(state, 'note', n.id, n.bodyMd, now);
  }
  for (const task of state.tasks) {
    if (task.deletedAt || (kind === 'task' && task.id === id) || !task.bodyMd.includes('[[')) continue;
    const res = rewriteWikilinks(task.bodyMd, oldTitle, newTitle);
    if (!res.count) continue;
    task.bodyMd = res.body;
    task.updatedAt = now;
    task.hlc = hlc;
    syncLinks(state, 'task', task.id, task.bodyMd, now);
  }
}

function validateTemplate(tpl: OmniLogTemplate): string[] {
  const errors: string[] = [];
  if (!tpl.id || !tpl.id.trim()) errors.push('template id is required');
  if (!tpl.name || !tpl.name.trim()) errors.push('template name is required');
  const seen = new Set<string>();
  for (const f of tpl.fields || []) {
    if (!f.key || !f.key.trim()) {
      errors.push('field key is required');
      continue;
    }
    if (seen.has(f.key)) errors.push(`duplicate field key '${f.key}'`);
    seen.add(f.key);
    if (!f.label || !f.label.trim()) errors.push(`field '${f.key}' needs a label`);
    if (!FIELD_TYPES.includes(f.type)) errors.push(`field '${f.key}' has unknown type '${f.type}'`);
    if ((f.type === 'single_select' || f.type === 'multi_select') && !(f.options || []).length) {
      errors.push(`field '${f.key}' needs options`);
    }
    if (typeof f.min === 'number' && typeof f.max === 'number' && f.min > f.max) {
      errors.push(`field '${f.key}' has min above max`);
    }
  }
  return errors;
}

function formatValue(v: unknown, unit?: string | null): string {
  let base: string;
  if (typeof v === 'string') base = v;
  else if (Array.isArray(v)) base = v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(', ');
  else if (v === null || v === undefined) base = '';
  else base = String(v);
  return unit && unit.trim() && base ? `${base} ${unit.trim()}` : base;
}

function renderTemplateMarkdown(tpl: OmniLogTemplate, values: Record<string, unknown>): string {
  const errors = validateTemplate(tpl);
  if (errors.length) throw new Error(errors.join('; '));
  const resolved: Record<string, string> = {};
  for (const f of tpl.fields || []) {
    const raw = values[f.key];
    if (raw === undefined || raw === null) {
      if (f.required) throw new Error(`field '${f.key}' (${f.label}) is required`);
      continue;
    }
    const numeric = f.type === 'number' || f.type === 'unit' || f.type === 'slider' || f.type === 'duration';
    if (numeric) {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isNaN(n)) throw new Error(`field '${f.key}' must be a number`);
      if (typeof f.min === 'number' && n < f.min) throw new Error(`field '${f.key}' is below ${f.min}`);
      if (typeof f.max === 'number' && n > f.max) throw new Error(`field '${f.key}' is above ${f.max}`);
    } else if (f.type === 'boolean') {
      if (typeof raw !== 'boolean') throw new Error(`field '${f.key}' must be true or false`);
    } else if (f.type === 'single_select') {
      if (typeof raw !== 'string' || !(f.options || []).includes(raw)) {
        throw new Error(`field '${f.key}' value '${String(raw)}' is not an option`);
      }
    } else if (f.type === 'multi_select') {
      if (!Array.isArray(raw)) throw new Error(`field '${f.key}' must be a list`);
      for (const item of raw) {
        if (typeof item !== 'string' || !(f.options || []).includes(item)) {
          throw new Error(`field '${f.key}' value '${String(item)}' is not an option`);
        }
      }
    }
    const useUnit = numeric ? f.unit : null;
    resolved[f.key] = formatValue(raw, useUnit);
  }
  if (tpl.markdownTpl && tpl.markdownTpl.trim()) {
    let out = tpl.markdownTpl;
    for (const f of tpl.fields || []) {
      const val = resolved[f.key] ?? '';
      out = out.split(`{{${f.key}}}`).join(val).split(`{{${f.label}}}`).join(val);
    }
    return out;
  }
  let out = `# ${tpl.name}\n\n`;
  for (const f of tpl.fields || []) {
    if (resolved[f.key] !== undefined) out += `- **${f.label}**: ${resolved[f.key]}\n`;
  }
  return out;
}

type Args = Record<string, unknown>;

function requireStr(args: Args, key: string): string {
  const v = args[key];
  if (typeof v !== 'string') throw new Error(`missing string argument '${key}'`);
  return v;
}

function optionalStr(args: Args, key: string): string | undefined {
  const v = args[key];
  return typeof v === 'string' ? v : undefined;
}

function optionalBool(args: Args, key: string): boolean | undefined {
  const v = args[key];
  return typeof v === 'boolean' ? v : undefined;
}

function optionalNum(args: Args, key: string): number | undefined {
  const v = args[key];
  return typeof v === 'number' ? v : undefined;
}

export async function localDispatch<T>(method: string, args: Args = {}): Promise<T> {
  const state = readState();
  const result = dispatchOnState(state, method, args);
  if (isMutatingMethod(method)) writeState(state);
  return result as T;
}

/** Methods that change stored state. */
export function isMutatingMethod(method: string): boolean {
  return (
    !method.endsWith('.list') &&
    !method.endsWith('.get') &&
    !method.endsWith('.search') &&
    method !== 'ai.context' &&
    method !== 'core.version' &&
    method !== 'links.backlinks'
  );
}

/** Run one core method against a state object. Mutates state for write methods. */
export function dispatchOnState(state: LocalState, method: string, args: Args = {}): unknown {
  return handle(method, args, state);
}

function handle(method: string, args: Args, state: LocalState): unknown {
  const now = Date.now();
  switch (method) {
    case 'core.version':
      return { schemaVersion: 1, coreVersion: 'web-local' };

    case 'notes.create': {
      const title = requireStr(args, 'title').trim();
      if (!title) throw new Error('note title is required');
      const note: OmniNote = {
        id: newId('note'),
        title,
        bodyMd: optionalStr(args, 'bodyMd') ?? '',
        tags: Array.isArray(args.tags) ? (args.tags as string[]) : [],
        aiReadable: optionalBool(args, 'aiReadable') ?? false,
        createdAt: now,
        updatedAt: now,
        hlc: hlcNow(),
        deletedAt: null,
      };
      state.notes.push(note);
      syncLinks(state, 'note', note.id, note.bodyMd, now);
      return note;
    }
    case 'notes.get': {
      const id = requireStr(args, 'id');
      return state.notes.find((n) => n.id === id) ?? null;
    }
    case 'notes.list': {
      const includeDeleted = optionalBool(args, 'includeDeleted') ?? false;
      const limit = optionalNum(args, 'limit') ?? 500;
      return state.notes
        .filter((n) => includeDeleted || !n.deletedAt)
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit);
    }
    case 'notes.update':
    case 'notes.rename': {
      const id = method === 'notes.rename' ? requireStr(args, 'id') : requireStr(args, 'id');
      const note = state.notes.find((n) => n.id === id && !n.deletedAt);
      if (!note) throw new Error(`note '${id}' not found`);
      const oldTitle = note.title;
      const newTitleArg = method === 'notes.rename' ? requireStr(args, 'title') : optionalStr(args, 'title');
      if (newTitleArg !== undefined) {
        const t = newTitleArg.trim();
        if (!t) throw new Error('note title is required');
        note.title = t;
      }
      const body = optionalStr(args, 'bodyMd');
      if (body !== undefined) note.bodyMd = body;
      if (Array.isArray(args.tags)) note.tags = args.tags as string[];
      const ai = optionalBool(args, 'aiReadable');
      if (ai !== undefined) note.aiReadable = ai;
      note.updatedAt = now;
      note.hlc = hlcNow();
      if (note.title !== oldTitle) {
        propagateRename(state, 'note', note.id, oldTitle, note.title, now);
      }
      syncLinks(state, 'note', note.id, note.bodyMd, now);
      return note;
    }
    case 'notes.delete': {
      const id = requireStr(args, 'id');
      const note = state.notes.find((n) => n.id === id && !n.deletedAt);
      if (!note) throw new Error(`note '${id}' not found`);
      note.deletedAt = now;
      note.updatedAt = now;
      note.hlc = hlcNow();
      state.links = state.links.filter((l) => !(l.sourceType === 'note' && l.sourceId === id));
      return { ok: true };
    }
    case 'notes.search': {
      const q = (optionalStr(args, 'query') ?? '').trim().toLowerCase();
      const limit = optionalNum(args, 'limit') ?? 50;
      if (!q) {
        return state.notes
          .filter((n) => !n.deletedAt)
          .slice()
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, limit);
      }
      return state.notes
        .filter((n) => !n.deletedAt && (n.title.toLowerCase().includes(q) || n.bodyMd.toLowerCase().includes(q)))
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit);
    }

    case 'tasks.create': {
      const title = requireStr(args, 'title').trim();
      if (!title) throw new Error('task title is required');
      const task: OmniTask = {
        id: newId('task'),
        title,
        status: 'todo',
        priority: optionalNum(args, 'priority') ?? 0,
        dueAt: optionalNum(args, 'dueAt') ?? null,
        bodyMd: optionalStr(args, 'bodyMd') ?? '',
        parentNoteId: optionalStr(args, 'parentNoteId') ?? null,
        aiReadable: optionalBool(args, 'aiReadable') ?? false,
        createdAt: now,
        updatedAt: now,
        hlc: hlcNow(),
        deletedAt: null,
      };
      state.tasks.push(task);
      syncLinks(state, 'task', task.id, task.bodyMd, now);
      return task;
    }
    case 'tasks.get': {
      const id = requireStr(args, 'id');
      return state.tasks.find((t) => t.id === id) ?? null;
    }
    case 'tasks.list': {
      const includeDeleted = optionalBool(args, 'includeDeleted') ?? false;
      const limit = optionalNum(args, 'limit') ?? 500;
      return state.tasks
        .filter((t) => includeDeleted || !t.deletedAt)
        .slice()
        .sort((a, b) => {
          const ad = a.dueAt ?? Number.MAX_SAFE_INTEGER;
          const bd = b.dueAt ?? Number.MAX_SAFE_INTEGER;
          if (ad !== bd) return ad - bd;
          if (a.priority !== b.priority) return b.priority - a.priority;
          return b.updatedAt - a.updatedAt;
        })
        .slice(0, limit);
    }
    case 'tasks.update':
    case 'tasks.setStatus': {
      const id = requireStr(args, 'id');
      const task = state.tasks.find((t) => t.id === id && !t.deletedAt);
      if (!task) throw new Error(`task '${id}' not found`);
      const oldTitle = task.title;
      const newTitleArg = optionalStr(args, 'title');
      if (newTitleArg !== undefined) {
        const t = newTitleArg.trim();
        if (!t) throw new Error('task title is required');
        task.title = t;
      }
      const status = method === 'tasks.setStatus' ? requireStr(args, 'status') : optionalStr(args, 'status');
      if (status !== undefined) {
        if (!['todo', 'doing', 'blocked', 'done', 'cancelled'].includes(status)) {
          throw new Error(`unknown task status '${status}'`);
        }
        task.status = status as OmniTask['status'];
      }
      const priority = optionalNum(args, 'priority');
      if (priority !== undefined) task.priority = priority;
      if ('dueAt' in args) task.dueAt = optionalNum(args, 'dueAt') ?? null;
      const body = optionalStr(args, 'bodyMd');
      if (body !== undefined) task.bodyMd = body;
      if ('parentNoteId' in args) task.parentNoteId = optionalStr(args, 'parentNoteId') ?? null;
      const ai = optionalBool(args, 'aiReadable');
      if (ai !== undefined) task.aiReadable = ai;
      task.updatedAt = now;
      task.hlc = hlcNow();
      if (task.title !== oldTitle) {
        propagateRename(state, 'task', task.id, oldTitle, task.title, now);
      }
      syncLinks(state, 'task', task.id, task.bodyMd, now);
      return task;
    }
    case 'tasks.delete': {
      const id = requireStr(args, 'id');
      const task = state.tasks.find((t) => t.id === id && !t.deletedAt);
      if (!task) throw new Error(`task '${id}' not found`);
      task.deletedAt = now;
      task.updatedAt = now;
      task.hlc = hlcNow();
      state.links = state.links.filter((l) => !(l.sourceType === 'task' && l.sourceId === id));
      return { ok: true };
    }

    case 'links.backlinks': {
      const targetType = requireStr(args, 'targetType');
      const targetId = requireStr(args, 'targetId');
      const out: OmniBacklink[] = [];
      for (const l of state.links) {
        if (l.targetType !== targetType || l.targetId !== targetId) continue;
        const src =
          l.sourceType === 'note'
            ? state.notes.find((n) => n.id === l.sourceId && !n.deletedAt)
            : l.sourceType === 'task'
              ? state.tasks.find((t) => t.id === l.sourceId && !t.deletedAt)
              : undefined;
        if (!src) continue;
        const line = (src.bodyMd.split(/\r?\n/)[l.lineNo - 1] ?? '').trim();
        out.push({
          sourceType: l.sourceType,
          sourceId: l.sourceId,
          sourceTitle: src.title,
          displayText: l.displayText,
          lineNo: l.lineNo,
          snippet: trimChars(line, 160),
        });
      }
      return out.sort((a, b) => (a.snippet < b.snippet ? 1 : -1));
    }

    case 'templates.list':
      return state.templates
        .slice()
        .sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned) || a.name.localeCompare(b.name));
    case 'templates.get': {
      const id = requireStr(args, 'id');
      return state.templates.find((t) => t.id === id) ?? null;
    }
    case 'templates.save': {
      const tpl = args.template as OmniLogTemplate | undefined;
      if (!tpl) throw new Error("missing object argument 'template'");
      const errors = validateTemplate(tpl);
      if (errors.length) throw new Error(errors.join('; '));
      const idx = state.templates.findIndex((t) => t.id === tpl.id);
      const saved: OmniLogTemplate = {
        ...tpl,
        defaultTags: tpl.defaultTags ?? [],
        defaultLinks: tpl.defaultLinks ?? [],
        shortcutEnabled: !!tpl.shortcutEnabled,
        presets: tpl.presets ?? [],
        fields: tpl.fields ?? [],
        isPinned: !!tpl.isPinned,
      };
      if (idx >= 0) state.templates[idx] = saved;
      else state.templates.push(saved);
      return saved;
    }
    case 'templates.delete': {
      const id = requireStr(args, 'id');
      state.templates = state.templates.filter((t) => t.id !== id);
      return { ok: true };
    }

    case 'logs.save':
    case 'logs.applyExternal': {
      const templateId = requireStr(args, 'templateId');
      const tpl = state.templates.find((t) => t.id === templateId);
      if (!tpl) throw new Error(`unknown template '${templateId}'`);
      const data = (args.data ?? {}) as Record<string, unknown>;
      const renderedMd = renderTemplateMarkdown(tpl, data);
      const occurredAt = optionalNum(args, 'occurredAt') ?? now;
      const extSource = optionalStr(args, 'externalSource');
      const extRecord = optionalStr(args, 'externalRecordId');
      const incomingHlc = method === 'logs.applyExternal' ? requireStr(args, 'hlc') : hlcNow();
      if (extSource && extRecord) {
        const prev = state.logs.find((l) => l.externalSource === extSource && l.externalRecordId === extRecord);
        if (prev) {
          if (hlcCompare(incomingHlc, prev.hlc) <= 0) return prev;
          prev.templateId = templateId;
          prev.data = data;
          prev.renderedMd = renderedMd;
          prev.occurredAt = occurredAt;
          prev.updatedAt = now;
          prev.hlc = incomingHlc;
          return prev;
        }
      }
      const entry: OmniLogEntry = {
        id: newId('log'),
        templateId,
        data,
        renderedMd,
        externalSource: extSource ?? null,
        externalRecordId: extRecord ?? null,
        occurredAt,
        createdAt: now,
        updatedAt: now,
        hlc: incomingHlc,
      };
      state.logs.push(entry);
      return entry;
    }
    case 'logs.list': {
      const templateId = optionalStr(args, 'templateId');
      const limit = optionalNum(args, 'limit') ?? 200;
      return state.logs
        .filter((l) => !templateId || l.templateId === templateId)
        .slice()
        .sort((a, b) => b.occurredAt - a.occurredAt)
        .slice(0, limit);
    }

    case 'ai.context': {
      const raw = (optionalStr(args, 'query') ?? '').trim().toLowerCase();
      const limit = optionalNum(args, 'limit') ?? 20;
      const items: (OmniAiContextItem & { updated: number })[] = [];
      for (const n of state.notes) {
        if (!n.aiReadable || n.deletedAt) continue;
        if (raw && !(n.title.toLowerCase().includes(raw) || n.bodyMd.toLowerCase().includes(raw))) continue;
        items.push({
          kind: 'note',
          id: n.id,
          title: n.title,
          snippet: trimChars(n.bodyMd, 240),
          updated: n.updatedAt,
        });
      }
      for (const t of state.tasks) {
        if (!t.aiReadable || t.deletedAt) continue;
        if (raw && !(t.title.toLowerCase().includes(raw) || t.bodyMd.toLowerCase().includes(raw))) continue;
        const snippet = t.bodyMd.trim() ? `status: ${t.status} · ${trimChars(t.bodyMd, 240)}` : `status: ${t.status}`;
        items.push({ kind: 'task', id: t.id, title: t.title, snippet, updated: t.updatedAt });
      }
      return items
        .sort((a, b) => b.updated - a.updated)
        .slice(0, limit)
        .map(({ updated: _updated, ...item }) => item);
    }

    case 'providers.list':
      return state.providers.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    case 'providers.save': {
      const p = args.provider as OmniProvider | undefined;
      if (!p) throw new Error("missing object argument 'provider'");
      if (!p.kind || !p.kind.trim()) throw new Error('provider kind is required');
      if (!p.name || !p.name.trim()) throw new Error('provider name is required');
      const url = (p.baseUrl || '').trim();
      if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
        throw new Error('provider base_url must start with http:// or https://');
      }
      const auth = (p.authRef || '').trim();
      if (
        auth.startsWith('sk-') ||
        auth.startsWith('Bearer ') ||
        auth.startsWith('AIza') ||
        auth.length > 200 ||
        /\s/.test(auth)
      ) {
        throw new Error('auth_ref must be a secret reference name, not a raw API key');
      }
      const existing = p.id ? state.providers.findIndex((x) => x.id === p.id) : -1;
      const saved: OmniProvider = {
        id: p.id && p.id.trim() ? p.id : newId('prov'),
        kind: p.kind.trim(),
        name: p.name.trim(),
        baseUrl: url,
        modelName: (p.modelName || '').trim(),
        authRef: auth,
        enabled: p.enabled !== false,
        config: p.config && typeof p.config === 'object' ? p.config : {},
        updatedAt: now,
      };
      if (existing >= 0) state.providers[existing] = saved;
      else state.providers.push(saved);
      return saved;
    }
    case 'providers.delete': {
      const id = requireStr(args, 'id');
      state.providers = state.providers.filter((p) => p.id !== id);
      return { ok: true };
    }

    case 'sync.getState': {
      const source = requireStr(args, 'source');
      return state.sync[source] ?? null;
    }
    case 'sync.setState': {
      const source = requireStr(args, 'source').trim();
      if (!source) throw new Error('sync source is required');
      const next: OmniSyncState = {
        source,
        cursorToken: optionalStr(args, 'cursorToken') ?? null,
        lastSyncedAt: now,
        status: optionalStr(args, 'status') ?? 'idle',
        lastError: optionalStr(args, 'lastError') ?? null,
      };
      state.sync[source] = next;
      return next;
    }

    case 'commands.list':
      return state.commands
        .slice()
        .sort((a, b) => {
          const ap = a.pinnedOrder ?? Number.MAX_SAFE_INTEGER;
          const bp = b.pinnedOrder ?? Number.MAX_SAFE_INTEGER;
          return ap !== bp ? ap - bp : a.commandId.localeCompare(b.commandId);
        });
    case 'commands.save': {
      const cfg = args.config as OmniCommandConfig | undefined;
      if (!cfg) throw new Error("missing object argument 'config'");
      const commandId = (cfg.commandId || '').trim();
      if (!commandId) throw new Error('command_id is required');
      const existing = state.commands.find((c) => c.commandId === commandId);
      const saved: OmniCommandConfig = {
        id: cfg.id && cfg.id.trim() ? cfg.id : existing?.id ?? newId('cmd'),
        commandId,
        alias: cfg.alias ?? null,
        hotkey: cfg.hotkey ?? null,
        pinnedOrder: cfg.pinnedOrder ?? null,
        macroSteps: Array.isArray(cfg.macroSteps) ? cfg.macroSteps : [],
        enabled: cfg.enabled !== false,
      };
      const idx = state.commands.findIndex((c) => c.commandId === commandId);
      if (idx >= 0) state.commands[idx] = saved;
      else state.commands.push(saved);
      return saved;
    }

    default:
      throw new Error(`unknown omni_core method '${method}'`);
  }
}

// Keep the sequence helper referenced for future OPFS migration code.
void nextSeq;
