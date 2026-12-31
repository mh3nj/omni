import { exportAllData, STORAGE_KEYS, TRACKER_NAMES } from './dataManager';
import type { OmniData } from './dataManager';
import { omniCore } from './omniCore';
import { notifyOmniDataUpdated } from './omniStore';
import { exportToClinicalPDF } from './universalExporter';
import {
  buildClinicalCsv,
  buildClinicalMarkdown,
  buildClinicalText,
  exportToClinicalDocx,
  exportToClinicalXlsx,
  type ClinicalReportOptions,
} from './clinicalReport';

export const AI_FULL_ACCESS_KEY = 'omni_ai_full_access';

export function isAiFullAccessEnabled(): boolean {
  try {
    // Full access is ON by default so API AI can read and change all app data.
    // A user can still opt out explicitly by setting the key to 'false'.
    return localStorage.getItem(AI_FULL_ACCESS_KEY) !== 'false';
  } catch {
    return true;
  }
}

function canAiRead(item: any): boolean {
  return isAiFullAccessEnabled() || item?.aiReadable === true;
}

export interface OmniToolDef {
  name: string;
  description: string;
  parameters: Record<string, any>;
  run: (args: Record<string, any>) => Promise<Record<string, any>>;
}

const FIELD_STORAGE: Record<string, string> = {
  glucose: 'omni_glucose',
  bloodPressure: 'omni_bp',
  water: 'omni_water',
  food: 'omni_meals',
  customFoods: 'omni_custom_foods',
  sleep: 'omni_sleep',
  activity: 'omni_activity',
  habits: 'omni_habits',
  customHabits: 'omni_custom_habits',
  dental: 'omni_dental',
  weight: 'omni_weight',
  vision: 'omni_vision_prescriptions',
  visionExams: 'omni_vision_exams',
  hearingTests: 'omni_hearing_tests',
  hearingTinnitus: 'omni_tinnitus',
  hearingNoise: 'omni_noise_exposure',
  skinWounds: 'omni_skin_wounds',
  skinDaily: 'omni_skin_daily',
  reproductiveCycles: 'omni_cycles',
  reproductiveSexual: 'omni_sexual',
  bladderUrination: 'omni_urination',
  bladderUTI: 'omni_uti',
  nails: 'omni_nails',
  nailsFungal: 'omni_fungal',
  liver: 'omni_liver',
  intestines: 'omni_intestines',
  lungs: 'omni_lungs',
  spleen: 'omni_spleen',
  gallbladder: 'omni_gallbladder',
  smallIntestine: 'omni_small_intestine',
  largeIntestine: 'omni_large_intestine',
  appointments: 'omni_appointments',
  insulinSites: 'omni_insulin_sites',
  footDiary: 'omni_foot_diary',
  labResults: 'omni_lab_results',
  pills: 'omni_pills',
  pillLogs: 'omni_pill_logs',
  voiceCommands: 'omni_voice_commands',
  meditationSessions: 'omni_meditation_sessions',
  barbershop: 'omni_barbershop',
  boneCracking: 'omni_bone_cracking',
  caffeine: 'omni_caffeine',
  forgetfulness: 'omni_forgetfulness',
  growthReadings: 'omni_readings',
  growthWritings: 'omni_writings',
  growthFunActivities: 'omni_fun_activities',
  growthSocialInteractions: 'omni_social_interactions',
  hair: 'omni_hair',
  handGesture: 'omni_hand_gesture',
  hygiene: 'omni_hygiene',
  saltSugar: 'omni_salt_sugar',
};

const FIELD_LABELS: Record<string, string> = {
  glucose: 'Glucose',
  bloodPressure: 'Blood Pressure',
  water: 'Water',
  food: 'Food',
  customFoods: 'Custom Foods',
  sleep: 'Sleep',
  activity: 'Activity',
  weight: 'Weight',
  habits: 'Habits',
  customHabits: 'Custom Habits',
  dental: 'Dental',
  vision: 'Vision',
  visionExams: 'Vision Exams',
  hearingTests: 'Hearing Tests',
  hearingTinnitus: 'Tinnitus',
  hearingNoise: 'Noise Exposure',
  skinWounds: 'Skin Wounds',
  skinDaily: 'Skin Daily',
  reproductiveCycles: 'Cycles',
  reproductiveSexual: 'Sexual Health',
  bladderUrination: 'Urination',
  bladderUTI: 'UTI',
  nails: 'Nails',
  nailsFungal: 'Nail Fungus',
  liver: 'Liver',
  intestines: 'Intestines',
  lungs: 'Lungs',
  spleen: 'Spleen',
  gallbladder: 'Gallbladder',
  smallIntestine: 'Small Intestine',
  largeIntestine: 'Large Intestine',
  appointments: 'Doctor Appointments',
  insulinSites: 'Insulin Sites',
  footDiary: 'Foot Diary',
  labResults: 'Lab Results',
  pills: 'Pills',
  pillLogs: 'Pill Logs',
  voiceCommands: 'Voice Log',
  meditationSessions: 'Meditation Sessions',
  barbershop: 'Barbershop',
  boneCracking: 'Bone Cracking',
  caffeine: 'Caffeine',
  forgetfulness: 'Forgetfulness',
  growthReadings: 'Growth Readings',
  growthWritings: 'Growth Writings',
  growthFunActivities: 'Fun Activities',
  growthSocialInteractions: 'Social Interactions',
  hair: 'Hair',
  handGesture: 'Hand Therapy',
  hygiene: 'Hygiene',
  saltSugar: 'Salt & Sugar',
};

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nowHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function readList(field: string): Record<string, any>[] {
  try {
    const raw = localStorage.getItem(FIELD_STORAGE[field] || field);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object') : [];
  } catch {
    return [];
  }
}

function writeList(field: string, list: Record<string, any>[]): void {
  const key = FIELD_STORAGE[field] || field;
  localStorage.setItem(key, JSON.stringify(list));
  notifyOmniDataUpdated(key);
}

function appendList(field: string, entry: Record<string, any>): void {
  const list = readList(field);
  list.unshift(entry);
  writeList(field, list);
}

function resolveTracker(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) throw new Error('tracker is required');
  if (FIELD_STORAGE[trimmed]) return trimmed;
  for (const [field, key] of Object.entries(FIELD_STORAGE)) {
    if (key === trimmed || key === `omni_${trimmed}`) return field;
  }
  throw new Error(`Unknown tracker "${raw}". Use list_trackers to see valid names.`);
}

function entryDate(entry: Record<string, any>): string {
  const raw = typeof entry.date === 'string' ? entry.date : typeof entry.timestamp === 'string' ? entry.timestamp : '';
  return raw ? raw.slice(0, 10) : '';
}

function newestFirst(list: Record<string, any>[]): Record<string, any>[] {
  return [...list].sort((a, b) => {
    const ta = Date.parse(String(a.timestamp || a.date || '')) || 0;
    const tb = Date.parse(String(b.timestamp || b.date || '')) || 0;
    return tb - ta;
  });
}

function reportOptions(args: Record<string, any>): ClinicalReportOptions {
  const from = String(args.from || '').trim();
  const to = String(args.to || '').trim();
  return {
    selectedTrackers: Object.keys(TRACKER_NAMES),
    dateRange: from || to ? { from, to } : undefined,
    userName: String(args.user_name || args.userName || '').trim() || undefined,
  };
}

async function healthSummary(): Promise<Record<string, any>> {
  const data = exportAllData();
  const today = todayYmd();
  const counts: Record<string, number> = {};
  for (const field of Object.keys(FIELD_STORAGE)) {
    const list = readList(field);
    if (list.length) counts[field] = list.length;
  }
  const water = readList('water');
  const caffeine = readList('caffeine');
  const glucose = newestFirst(readList('glucose'));
  const bp = newestFirst(readList('bloodPressure'));
  const weight = newestFirst(readList('weight'));
  const sleep = newestFirst(readList('sleep'));
  let pendingTasks = 0;
  let notes = 0;
  try {
    const tasks = await omniCore.tasks.list(false);
    pendingTasks = tasks.filter((task) => task.status !== 'done' && task.status !== 'cancelled' && task.deletedAt == null && canAiRead(task)).length;
  } catch {}
  try {
    notes = (await omniCore.notes.list(false)).filter((note) => note.deletedAt == null && canAiRead(note)).length;
  } catch {}
  const result: Record<string, any> = {
    ok: true,
    date: today,
    counts,
    pending_tasks: pendingTasks,
    notes_count: notes,
    water_today_ml: Math.round(water.filter((w) => entryDate(w) === today).reduce((sum, w) => sum + (Number(w.amount) || 0), 0)),
    caffeine_today_mg: Math.round(caffeine.filter((c) => entryDate(c) === today).reduce((sum, c) => sum + (Number(c.amount ?? c.mg) || 0), 0)),
  };
  if (data.bloodPressure?.length && bp.length) {
    const last = bp[0];
    const sys = Number(last.systolic) || 0;
    const dia = Number(last.diastolic) || 0;
    result.last_bp = { systolic: sys, diastolic: dia, map: dia > 0 ? Math.round((2 * dia + sys) / 3) : 0 };
  }
  if (glucose.length) {
    const last = glucose[0];
    result.last_glucose_value = Number(last.value) || 0;
    result.last_glucose_unit = 'mg/dL';
  }
  if (sleep.length) {
    result.last_sleep_hours = Number(sleep[0].duration) || 0;
    result.last_sleep_quality_pct = Number(sleep[0].quality) || 0;
  }
  if (weight.length) result.last_weight_kg = Number(weight[0].weight) || 0;
  const activity = newestFirst(readList('activity'));
  if (activity.length) result.last_activity_min = Number(activity[0].duration) || 0;
  return result;
}

async function listTrackers(): Promise<Record<string, any>> {
  const trackers = Object.entries(FIELD_STORAGE).map(([name, storeKey]) => {
    const groupId = Object.keys(TRACKER_NAMES).find((groupId) => {
      const groupField = groupId as keyof typeof FIELD_STORAGE;
      if (FIELD_STORAGE[groupId] === storeKey) return true;
      // Grouped sections share one selected tracker id; keep field name as group fallback.
      return groupField === name;
    });
    return { name, store_key: storeKey, group: groupId || name, label: FIELD_LABELS[name] || name };
  });
  return { ok: true, count: trackers.length, trackers };
}

async function queryRecords(args: Record<string, any>): Promise<Record<string, any>> {
  const field = resolveTracker(String(args.tracker || ''));
  const from = String(args.from || '').trim();
  const to = String(args.to || '').trim();
  const limit = Math.max(1, Math.min(500, Number.parseInt(String(args.limit ?? 50), 10) || 50));
  const all = newestFirst(readList(field));
  const filtered = all
    .filter((entry) => {
      if (!from && !to) return true;
      const d = entryDate(entry);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    })
    .slice(0, limit);
  return { ok: true, tracker: field, store_key: FIELD_STORAGE[field], total: all.length, returned: filtered.length, records: filtered };
}

async function addRecord(args: Record<string, any>): Promise<Record<string, any>> {
  const field = resolveTracker(String(args.tracker || ''));
  if (!args.data || typeof args.data !== 'object' || Array.isArray(args.data)) throw new Error('data must be an object');
  const now = new Date();
  const iso = now.toISOString();
  const entry: Record<string, any> = {
    id: String(now.getTime()),
    date: args.date ? String(args.date) : todayYmd(),
    time: args.time ? String(args.time) : nowHm(),
    timestamp: iso,
    updatedAt: iso,
    ...args.data,
  };
  appendList(field, entry);
  return { ok: true, tracker: field, store_key: FIELD_STORAGE[field], record: entry };
}

async function quickLog(args: Record<string, any>): Promise<Record<string, any>> {
  const command = String(args.command || '').trim().toLowerCase();
  if (!command) throw new Error('command is required');
  const parts = command.split(/\s+/);
  const cmd = parts[0];
  const now = new Date();
  const iso = now.toISOString();
  const date = todayYmd();
  const time = nowHm();
  const base = { id: String(now.getTime()), date, time, timestamp: iso, updatedAt: iso };
  if (cmd === 'w' || cmd === 'water') {
    const amount = Math.max(1, Number.parseInt(parts[1] || '250', 10) || 250);
    const entry = { ...base, amount };
    appendList('water', entry);
    return { ok: true, command, message: `+${amount}ml water logged`, record: entry };
  }
  if (cmd === 'bp') {
    let sys = 0;
    let dia = 0;
    if ((parts[1] || '').includes('/')) {
      const seg = parts[1].split('/');
      sys = Number.parseInt(seg[0], 10) || 0;
      dia = Number.parseInt(seg[1] || '', 10) || 0;
    } else {
      sys = Number.parseInt(parts[1] || '', 10) || 0;
      dia = Number.parseInt(parts[2] || '', 10) || 0;
    }
    if (sys < 40 || dia < 20) return { ok: false, command, message: 'Blood pressure values are out of range' };
    const pulse = parts[3] ? Number.parseInt(parts[3], 10) : undefined;
    const entry: Record<string, any> = { ...base, systolic: sys, diastolic: dia };
    if (pulse && Number.isFinite(pulse)) entry.pulse = pulse;
    appendList('bloodPressure', entry);
    return { ok: true, command, message: `BP ${sys}/${dia} mmHg logged`, record: entry };
  }
  if (cmd === 'caf' || cmd === 'caffeine') {
    const arg = parts[1] || '';
    let mg = 95;
    if (arg === 'espresso') mg = 64;
    else if (arg === 'double') mg = 128;
    else if (arg === 'tea') mg = 47;
    else {
      const parsed = Number.parseInt(arg, 10);
      if (parsed > 0) mg = parsed;
    }
    const entry = { ...base, amount: mg, name: 'caffeine' };
    appendList('caffeine', entry);
    return { ok: true, command, message: `${mg}mg caffeine logged`, record: entry };
  }
  if (cmd === 'glu' || cmd === 'glucose') {
    const value = Number.parseFloat(parts[1] || '');
    if (!Number.isFinite(value) || value <= 0) return { ok: false, command, message: 'Glucose value is required' };
    const entry = { ...base, value };
    appendList('glucose', entry);
    return { ok: true, command, message: `Glucose ${value} mg/dL logged`, record: entry };
  }
  if (cmd === 'wt' || cmd === 'weight') {
    const weight = Number.parseFloat(parts[1] || '');
    if (!Number.isFinite(weight) || weight <= 0) return { ok: false, command, message: 'Weight value is required' };
    const entry = { ...base, weight };
    appendList('weight', entry);
    return { ok: true, command, message: `Weight ${weight} kg logged`, record: entry };
  }
  if (cmd === 'slp' || cmd === 'sleep') {
    const duration = Number.parseFloat(parts[1] || '');
    if (!Number.isFinite(duration) || duration <= 0) return { ok: false, command, message: 'Sleep hours are required' };
    const quality = Number.parseInt(parts[2] || '3', 10);
    const entry = { ...base, duration, quality: Number.isFinite(quality) ? quality : 3 };
    appendList('sleep', entry);
    return { ok: true, command, message: `Sleep ${duration}h logged`, record: entry };
  }
  return { ok: false, command, message: 'Unknown quick-log command. Use w, bp, caf, glu, wt, or slp.' };
}

async function tasksList(args: Record<string, any>): Promise<Record<string, any>> {
  const includeDone = args.include_done === true;
  const all = await omniCore.tasks.list(false);
  const active = all.filter((task) => task.deletedAt == null && canAiRead(task));
  const tasks = active
    .filter((task) => includeDone || (task.status !== 'done' && task.status !== 'cancelled'))
    .map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      dueAt: task.dueAt,
      bodyMd: task.bodyMd,
      aiReadable: task.aiReadable,
    }));
  return { ok: true, count: tasks.length, pending: active.filter((t) => t.status !== 'done' && t.status !== 'cancelled').length, tasks };
}

async function tasksAdd(args: Record<string, any>): Promise<Record<string, any>> {
  const title = String(args.title || '').trim();
  if (!title) throw new Error('title is required');
  const due = args.due_at ? Number(args.due_at) : null;
  const task = await omniCore.tasks.create({
    title,
    bodyMd: String(args.body_md || ''),
    priority: Number(args.priority) || 0,
    dueAt: Number.isFinite(due as number) ? due : null,
    aiReadable: args.ai_readable !== false,
  });
  return { ok: true, task };
}

async function tasksComplete(args: Record<string, any>): Promise<Record<string, any>> {
  const id = String(args.id || '').trim();
  const title = String(args.title || '').trim().toLowerCase();
  if (!id && !title) throw new Error('id or title is required');
  const all = await omniCore.tasks.list(false);
  const found = all.find((task) => {
    if (task.deletedAt != null || task.status === 'done' || task.status === 'cancelled' || !canAiRead(task)) return false;
    if (id) return task.id === id;
    return task.title.trim().toLowerCase() === title || task.title.trim().toLowerCase().includes(title);
  });
  if (!found) throw new Error('Task not found');
  const task = await omniCore.tasks.setStatus(found.id, 'done');
  return { ok: true, task };
}

async function notesList(): Promise<Record<string, any>> {
  const notes = (await omniCore.notes.list(false))
    .filter((note) => note.deletedAt == null && canAiRead(note))
    .map((note) => ({
      id: note.id,
      title: note.title,
      bodyMd: note.bodyMd,
      tags: note.tags,
      aiReadable: note.aiReadable,
    }));
  return { ok: true, count: notes.length, notes };
}

async function notesAdd(args: Record<string, any>): Promise<Record<string, any>> {
  const title = String(args.title || '').trim();
  if (!title) throw new Error('title is required');
  const note = await omniCore.notes.create({
    title,
    bodyMd: String(args.body_md || ''),
    tags: Array.isArray(args.tags) ? args.tags.map((x: unknown) => String(x)) : [],
    aiReadable: args.ai_readable !== false,
  });
  return { ok: true, note };
}

async function doctorReport(args: Record<string, any>): Promise<Record<string, any>> {
  const format = String(args.format || 'md').toLowerCase().trim();
  const data = exportAllData();
  const options = reportOptions(args);
  const stamp = todayYmd();
  if (format === 'md' || format === 'markdown') {
    return { ok: true, format: 'md', filename: `omni_dossier_${stamp}.md`, content: buildClinicalMarkdown(data, options) };
  }
  if (format === 'txt' || format === 'text') {
    return { ok: true, format: 'txt', filename: `omni_dossier_${stamp}.txt`, content: buildClinicalText(data, options) };
  }
  if (format === 'csv') {
    return { ok: true, format: 'csv', filename: `omni_dossier_${stamp}.csv`, content: buildClinicalCsv(data, options) };
  }
  if (format === 'pdf') {
    exportToClinicalPDF(data, options);
    return { ok: true, format: 'pdf', opened: true, message: 'Print dialog opened for PDF saving.' };
  }
  if (format === 'docx') {
    const filename = await exportToClinicalDocx(data, options);
    return { ok: true, format: 'docx', filename, downloaded: true };
  }
  if (format === 'xlsx') {
    const filename = await exportToClinicalXlsx(data, options);
    return { ok: true, format: 'xlsx', filename, downloaded: true };
  }
  throw new Error(`Unknown format "${format}". Use md, txt, csv, pdf, docx, or xlsx.`);
}

const CLI_HELP = `Omni CLI - control your Omni data\n\n  help\n  summary\n  list\n  query <tracker> [from] [to] [limit]\n  add <tracker> <json>\n  log <quick-log command>\n  tasks [list [--all] | add <title> | done <id|title>]\n  notes [list | add <title> [body...]]\n  report [md|txt|csv|pdf|docx|xlsx] [from] [to] [user name...]`;

function cliTokens(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote = '';
  let hasContent = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasContent = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasContent || current.length) {
        tokens.push(current);
        current = '';
        hasContent = false;
      }
      continue;
    }
    current += ch;
    hasContent = true;
  }
  if (hasContent || current.length) tokens.push(current);
  return tokens;
}

async function runCli(args: Record<string, any>): Promise<Record<string, any>> {
  const input = String(args.command || '').trim();
  if (!input) return { ok: true, output: CLI_HELP };
  const tokens = cliTokens(input);
  if (!tokens.length) return { ok: true, output: CLI_HELP };
  const cmd = tokens[0].toLowerCase();
  const rest = tokens.slice(1);
  try {
    if (cmd === 'help' || cmd === '?') return { ok: true, output: CLI_HELP };
    if (cmd === 'summary') {
      const res = await healthSummary();
      const lines = [
        `Omni health summary (${res.date})`,
        `Water today: ${res.water_today_ml} ml`,
        `Caffeine today: ${res.caffeine_today_mg} mg`,
      ];
      if (res.last_sleep_hours != null) lines.push(`Last sleep: ${res.last_sleep_hours} h${res.last_sleep_quality_pct != null ? ` (${res.last_sleep_quality_pct}%)` : ''}`);
      if (res.last_glucose_value != null) lines.push(`Last glucose: ${res.last_glucose_value} ${res.last_glucose_unit}`);
      if (res.last_bp) lines.push(`Last blood pressure: ${res.last_bp.systolic}/${res.last_bp.diastolic} mmHg (MAP ${res.last_bp.map})`);
      if (res.last_weight_kg != null) lines.push(`Last weight: ${res.last_weight_kg} kg`);
      if (res.last_activity_min != null) lines.push(`Last activity: ${res.last_activity_min} min`);
      lines.push(`Pending tasks: ${res.pending_tasks}`);
      lines.push(`Record counts: ${JSON.stringify(res.counts)}`);
      return { ok: true, output: lines.join('\n'), result: res };
    }
    if (cmd === 'list') {
      const res = await listTrackers();
      const lines = [`Omni trackers (${res.count}):`];
      for (const t of res.trackers) lines.push(`  ${t.name} -> ${t.store_key} (${t.label})`);
      return { ok: true, output: lines.join('\n'), result: res };
    }
    if (cmd === 'query') {
      if (!rest.length) return { ok: false, output: 'Usage: query <tracker> [from] [to] [limit]' };
      const qargs: Record<string, any> = { tracker: rest[0] };
      if (rest[1]) qargs.from = rest[1];
      if (rest[2]) qargs.to = rest[2];
      if (rest[3]) qargs.limit = Number.parseInt(rest[3], 10) || 50;
      const res = await queryRecords(qargs);
      return { ok: true, output: JSON.stringify(res, null, 2), result: res };
    }
    if (cmd === 'add') {
      if (rest.length < 2) return { ok: false, output: 'Usage: add <tracker> <json object>' };
      const data = JSON.parse(rest.slice(1).join(' '));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, output: 'Error: record data must be a JSON object.' };
      const res = await addRecord({ tracker: rest[0], data });
      return { ok: true, output: `Saved ${res.tracker}: ${JSON.stringify(res.record)}`, result: res };
    }
    if (cmd === 'log') {
      if (!rest.length) return { ok: false, output: 'Usage: log <quick-log command>, for example: log w 250' };
      const res = await quickLog({ command: rest.join(' ') });
      return { ok: true, output: `${res.ok ? 'OK' : 'Failed'}: ${res.message}`, result: res };
    }
    if (cmd === 'tasks') {
      const action = (rest[0] || 'list').toLowerCase();
      if (action === 'list') {
        const res = await tasksList({ include_done: rest.includes('--all') });
        const lines = res.tasks.length ? [`Tasks (${res.tasks.length}, ${res.pending} open):`, ...res.tasks.map((t: any) => `  [${t.status === 'done' ? 'x' : ' '}] ${t.id} ${t.title}`)] : ['No open tasks.'];
        return { ok: true, output: lines.join('\n'), result: res };
      }
      if (action === 'add') {
        const title = rest.slice(1).join(' ').trim();
        if (!title) return { ok: false, output: 'Usage: tasks add <title>' };
        const res = await tasksAdd({ title });
        return { ok: true, output: `Added task ${res.task.id}: ${res.task.title}`, result: res };
      }
      if (action === 'done') {
        const target = rest.slice(1).join(' ').trim();
        if (!target) return { ok: false, output: 'Usage: tasks done <id or title>' };
        const res = await tasksComplete(target.startsWith('task_') ? { id: target } : { title: target });
        return { ok: true, output: `Completed task: ${res.task.title}`, result: res };
      }
      return { ok: false, output: 'Usage: tasks [list [--all] | add <title> | done <id or title>]' };
    }
    if (cmd === 'notes') {
      const action = (rest[0] || 'list').toLowerCase();
      if (action === 'list') {
        const res = await notesList();
        const lines = res.notes.length ? [`Notes (${res.notes.length}):`, ...res.notes.map((n: any) => `  ${n.id} ${n.title}`)] : ['No notes.'];
        return { ok: true, output: lines.join('\n'), result: res };
      }
      if (action === 'add') {
        if (rest.length < 2) return { ok: false, output: 'Usage: notes add <title> [body...]' };
        const res = await notesAdd({ title: rest[1], body_md: rest.slice(2).join(' ') });
        return { ok: true, output: `Added note ${res.note.id}: ${res.note.title}`, result: res };
      }
      return { ok: false, output: 'Usage: notes [list | add <title> [body...]]' };
    }
    if (cmd === 'report') {
      const format = (rest[0] || 'md').toLowerCase();
      const from = rest[1] || '';
      const to = rest[2] || '';
      const user_name = rest.slice(3).join(' ').trim();
      const res = await doctorReport({ format, from, to, user_name });
      return { ok: true, output: res.content ?? JSON.stringify(res), result: res };
    }
    return { ok: false, output: `Unknown command "${cmd}".\n\n${CLI_HELP}` };
  } catch (err) {
    return { ok: false, output: `Error: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function mcpRequest(args: Record<string, any>): Promise<Record<string, any>> {
  const method = String(args.method || '').trim();
  const params = args.params && typeof args.params === 'object' ? args.params : {};
  if (!method) throw new Error('method is required');
  if (method === 'initialize') {
    return {
      ok: true,
      result: {
        protocolVersion: String(params.protocolVersion || '2025-03-26'),
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'omni', version: '3.1.0' },
        instructions: 'Omni health tracker. Use tools to read and update health records, tasks, notes, and doctor reports.',
      },
    };
  }
  if (method === 'ping' || method === 'notifications/initialized') return { ok: true, result: {} };
  if (method === 'tools/list') return { ok: true, result: { tools: mcpToolSchemas() } };
  if (method === 'resources/list') return { ok: true, result: { resources: [] } };
  if (method === 'prompts/list') return { ok: true, result: { prompts: [] } };
  if (method === 'tools/call') {
    const name = String(params.name || '').trim();
    if (!name) throw new Error('params.name is required for tools/call');
    const toolArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    try {
      const output = await callOmniTool(name, toolArgs);
      return {
        ok: true,
        result: { content: [{ type: 'text', text: JSON.stringify(output, null, 2) }], isError: output.ok === false },
      };
    } catch (err) {
      return {
        ok: false,
        result: { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true },
      };
    }
  }
  throw new Error(`Unsupported MCP method: ${method}`);
}

export const omniTools: OmniToolDef[] = [
  {
    name: 'health_summary',
    description: 'Read the current Omni health summary: today water and caffeine, latest sleep, glucose, blood pressure, weight, activity, pending tasks, notes count, and record counts.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: () => healthSummary(),
  },
  {
    name: 'list_trackers',
    description: 'List all trackers that Omni can read and write, with their field names and storage keys.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: () => listTrackers(),
  },
  {
    name: 'query_records',
    description: 'Read records from one Omni tracker, newest first, with optional date range and limit.',
    parameters: {
      type: 'object',
      properties: {
        tracker: { type: 'string', description: 'Tracker name from list_trackers, for example water, glucose, bloodPressure.' },
        from: { type: 'string', description: 'Start date YYYY-MM-DD (optional).' },
        to: { type: 'string', description: 'End date YYYY-MM-DD (optional).' },
        limit: { type: 'integer', description: 'Maximum records to return (default 50, max 500).' },
      },
      required: ['tracker'],
    },
    run: queryRecords,
  },
  {
    name: 'add_record',
    description: 'Add one record to any Omni tracker. Use query_records or list_trackers to see expected field names. The app fills id, date, time, and timestamps when missing.',
    parameters: {
      type: 'object',
      properties: {
        tracker: { type: 'string', description: 'Tracker name or storage key from list_trackers.' },
        data: { type: 'object', description: 'Record fields, for example {"amount": 250} for water.' },
        date: { type: 'string', description: 'Date YYYY-MM-DD (optional, default today).' },
        time: { type: 'string', description: 'Time HH:mm (optional, default now).' },
      },
      required: ['tracker', 'data'],
    },
    run: addRecord,
  },
  {
    name: 'quick_log',
    description: 'Run an Omni quick-log command: w 250, bp 120 80, caf 95, glu 95, wt 74.5, slp 7.5 4.',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string', description: 'Quick-log command text, for example "w 250".' } },
      required: ['command'],
    },
    run: quickLog,
  },
  {
    name: 'tasks_list',
    description: 'List Omni tasks marked AI readable. By default only open tasks are returned. Items not marked AI readable are hidden unless the user enables full access in AI settings.',
    parameters: { type: 'object', properties: { include_done: { type: 'boolean', description: 'Include completed tasks too.' } } },
    run: tasksList,
  },
  {
    name: 'tasks_add',
    description: 'Create an Omni task.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body_md: { type: 'string' },
        priority: { type: 'integer' },
        due_at: { type: 'string', description: 'Due time in Unix milliseconds (optional).' },
        ai_readable: { type: 'boolean', description: 'Allow AI to read this task (default true for tasks created by AI).' },
      },
      required: ['title'],
    },
    run: tasksAdd,
  },
  {
    name: 'tasks_complete',
    description: 'Mark an AI-readable Omni task as done by id or title. Tasks not marked AI readable are hidden unless the user enables full access.',
    parameters: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' } } },
    run: tasksComplete,
  },
  {
    name: 'notes_list',
    description: 'List Omni notes marked AI readable. Notes not marked AI readable are hidden unless the user enables full access in AI settings.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: () => notesList(),
  },
  {
    name: 'notes_add',
    description: 'Create an Omni note with markdown body.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body_md: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        ai_readable: { type: 'boolean', description: 'Allow AI to read this note (default true for notes created by AI).' },
      },
      required: ['title'],
    },
    run: notesAdd,
  },
  {
    name: 'doctor_report',
    description: 'Generate a formatted clinical report for a doctor. Returns markdown, text, or CSV content directly. For PDF, DOCX (Google Docs), or XLSX (Google Sheets), it creates the file in the browser.',
    parameters: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['md', 'txt', 'csv', 'pdf', 'docx', 'xlsx'] },
        from: { type: 'string', description: 'Start date YYYY-MM-DD (optional).' },
        to: { type: 'string', description: 'End date YYYY-MM-DD (optional).' },
        user_name: { type: 'string', description: 'Patient name shown on the report (optional).' },
      },
    },
    run: doctorReport,
  },
  {
    name: 'run_cli',
    description: 'Run any Omni CLI command with full app access: help, summary, list, query, add, log, tasks, notes, report. Use this to do anything the in-app terminal can do.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Full CLI command, for example "log w 250", "query glucose 2026-01-01 2026-01-31 20", "report md", "tasks add Buy milk".' },
      },
      required: ['command'],
    },
    run: runCli,
  },
  {
    name: 'mcp_request',
    description: 'Call the Omni MCP server locally using JSON-RPC methods (initialize, ping, tools/list, tools/call, resources/list, prompts/list). Use tools/call to run any Omni tool through the same MCP protocol external AI clients use.',
    parameters: {
      type: 'object',
      properties: {
        method: { type: 'string', description: 'MCP method name, for example tools/list or tools/call.' },
        params: { type: 'object', description: 'MCP params object. For tools/call use {"name":"query_records","arguments":{"tracker":"water"}}.' },
      },
      required: ['method'],
    },
    run: mcpRequest,
  },
];

export async function callOmniTool(name: string, args: Record<string, any> = {}): Promise<Record<string, any>> {
  const tool = omniTools.find((entry) => entry.name === name);
  if (!tool) throw new Error(`Unknown tool "${name}"`);
  try {
    return await tool.run(args && typeof args === 'object' ? args : {});
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : String(err));
  }
}

export function openAiToolSchemas() {
  return omniTools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
}

export function anthropicToolSchemas() {
  return omniTools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters }));
}

export function geminiToolSchemas() {
  return omniTools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
}

export function mcpToolSchemas() {
  return omniTools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.parameters }));
}

export { STORAGE_KEYS };
export type { OmniData };
