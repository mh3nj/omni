import i18n from '../i18n';

export const OMNI_DATA_EVENT = 'omni:data-updated';
export const OMNI_PREFS_KEY = 'omni_user_prefs_v2';
const SNAPSHOT_PREFIX = 'omni_snapshot_';
const MAX_LOCAL_SNAPSHOTS = 14;

export type GlucoseUnit = 'mg/dL' | 'mmol/L';
export type UnitSystem = 'metric' | 'imperial';

export interface OmniUserPrefs {
  unitSystem: UnitSystem;
  glucoseUnit: GlucoseUnit;
  bedtimeHour: number; // 0-23, e.g. 23 for 11:00 PM
  caffeineHalfLifeHours: number; // typically 3.0 - 9.0, default 5.7
  deviceLabel: string;
  lockVaultOnClose: boolean;
}

export const DEFAULT_USER_PREFS: OmniUserPrefs = {
  unitSystem: 'metric',
  glucoseUnit: 'mg/dL',
  bedtimeHour: 23,
  caffeineHalfLifeHours: 5.7,
  deviceLabel: 'My Device',
  lockVaultOnClose: false,
};

export interface LocalSnapshotMeta {
  id: string;
  date: string;
  label: string;
  sizeBytes: number;
  createdAt: string;
  keyCount: number;
}

/**
 * Must stay identical to allowedSyncKeys in mobile omni_sync_service.dart and
 * CORE_DATA_KEYS in desktop omniStore.ts. Includes the real tracker storage
 * keys used by the screens plus legacy aliases so old data can still sync.
 */
export const CORE_DATA_KEYS = [
  'omni_glucose',
  'omni_glucose_unit',
  'omni_bp',
  'omni_water',
  'omni_meals',
  'omni_food',
  'omni_custom_foods',
  'omni_sleep',
  'omni_activity',
  'omni_habits',
  'omni_custom_habits',
  'omni_dental',
  'omni_teeth_issues',
  'omni_dentist_visits',
  'omni_weight',
  'omni_user_height',
  'omni_height_cm',
  'omni_cycles',
  'omni_reproductive_cycles',
  'omni_sexual',
  'omni_reproductive_sexual',
  'omni_vision_prescriptions',
  'omni_vision_exams',
  'omni_vision',
  'omni_hearing_tests',
  'omni_hearing',
  'omni_tinnitus',
  'omni_hearing_tinnitus',
  'omni_noise_exposure',
  'omni_hearing_noise',
  'omni_skin_wounds',
  'omni_skin_daily',
  'omni_skin',
  'omni_urination',
  'omni_bladder',
  'omni_bladder_urination',
  'omni_uti',
  'omni_bladder_uti',
  'omni_nails',
  'omni_fungal',
  'omni_nails_fungal',
  'omni_liver',
  'omni_liver_logs',
  'omni_liver_alcohol_free_days',
  'omni_intestines',
  'omni_lungs',
  'omni_spleen',
  'omni_gallbladder',
  'omni_small_intestine',
  'omni_large_intestine',
  'omni_appointments',
  'omni_doctor_appointments',
  'omni_insulin_sites',
  'omni_insulin',
  'omni_foot_diary',
  'omni_lab_results',
  'omni_pills',
  'omni_pill_logs',
  'omni_voice_commands',
  'omni_voice_recordings',
  'omni_voice_log',
  'omni_meditation_sessions',
  'omni_stress_sessions',
  'omni_barbershop',
  'omni_barber',
  'omni_bone_cracking',
  'omni_caffeine',
  'omni_forgetfulness',
  'omni_readings',
  'omni_growth_readings',
  'omni_writings',
  'omni_growth_writings',
  'omni_fun_activities',
  'omni_growth_fun',
  'omni_social_interactions',
  'omni_growth_social',
  'omni_experiments',
  'omni_hair',
  'omni_hair_checks',
  'omni_hand_gesture',
  'omni_hand_therapy',
  'omni_hygiene',
  'omni_salt_sugar',
  'omni_user_name',
  'omni_focus_profile',
  'omni_settings',
  OMNI_PREFS_KEY,
  'omni_custom_themes_v2',
  'omni_active_theme_id_v2',
  'omni_anatomy_sex',
  'omni_anatomy_quality',
  'omni_notifications_read',
  'omni_reminders',
  'omni_report_from',
  'omni_report_to',
  'omni_report_groups',
  'omni_ai_chats',
  'omni_ai_settings',
  'omni_core_v1',
  'omni_health_ingest_v1',
  'omni_health_mapping',
] as const;

export function getUserPrefs(): OmniUserPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_USER_PREFS };
    const raw = localStorage.getItem(OMNI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_USER_PREFS };
    const parsed = JSON.parse(raw);
    return {
      unitSystem: parsed.unitSystem === 'imperial' ? 'imperial' : 'metric',
      glucoseUnit: parsed.glucoseUnit === 'mmol/L' ? 'mmol/L' : 'mg/dL',
      bedtimeHour:
        typeof parsed.bedtimeHour === 'number' && parsed.bedtimeHour >= 0 && parsed.bedtimeHour <= 23
          ? parsed.bedtimeHour
          : 23,
      caffeineHalfLifeHours:
        typeof parsed.caffeineHalfLifeHours === 'number' &&
        parsed.caffeineHalfLifeHours >= 2 &&
        parsed.caffeineHalfLifeHours <= 12
          ? parsed.caffeineHalfLifeHours
          : 5.7,
      deviceLabel: typeof parsed.deviceLabel === 'string' && parsed.deviceLabel.trim() ? parsed.deviceLabel.trim() : 'My Device',
      lockVaultOnClose: Boolean(parsed.lockVaultOnClose),
    };
  } catch {
    return { ...DEFAULT_USER_PREFS };
  }
}

export function saveUserPrefs(prefs: Partial<OmniUserPrefs>): OmniUserPrefs {
  const merged: OmniUserPrefs = { ...getUserPrefs(), ...prefs };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(OMNI_PREFS_KEY, JSON.stringify(merged));
  }
  notifyOmniDataUpdated(OMNI_PREFS_KEY);
  return merged;
}

// ── Unit Conversion Helpers ──────────────────────────────────────────

export function formatGlucose(mgDl: number, unit: GlucoseUnit): string {
  if (unit === 'mmol/L') {
    return (mgDl / 18.0182).toFixed(1);
  }
  return String(Math.round(mgDl));
}

export function glucoseToMgDl(value: number, unit: GlucoseUnit): number {
  return unit === 'mmol/L' ? Math.round(value * 18.0182) : value;
}

export function formatWeight(kg: number, system: UnitSystem): { value: string; unit: string } {
  if (system === 'imperial') {
    return { value: (kg * 2.20462).toFixed(1), unit: 'lbs' };
  }
  return { value: Number(kg.toFixed(1)).toString(), unit: 'kg' };
}

export function formatWater(ml: number, system: UnitSystem): { value: string; unit: string } {
  if (system === 'imperial') {
    return { value: (ml / 29.5735).toFixed(1), unit: 'fl oz' };
  }
  if (ml >= 1000) {
    return { value: (ml / 1000).toFixed(2).replace(/\.00$/, ''), unit: 'L' };
  }
  return { value: String(Math.round(ml)), unit: 'ml' };
}

// ── Event Bus ────────────────────────────────────────────────────────

export function notifyOmniDataUpdated(key: string = '*'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OMNI_DATA_EVENT, { detail: { key } }));
  }
}

export function subscribeOmniData(callback: (key: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (evt: Event) => {
    const custom = evt as CustomEvent<{ key?: string }>;
    callback(custom.detail?.key || '*');
  };
  window.addEventListener(OMNI_DATA_EVENT, handler);
  return () => window.removeEventListener(OMNI_DATA_EVENT, handler);
}

// ── Unified Map Collect / Read / Write ───────────────────────────────

export function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getAllLocalDataMap(): Record<string, unknown> {
  const map: Record<string, unknown> = {};
  if (typeof localStorage === 'undefined') return map;
  for (const key of CORE_DATA_KEYS) {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      try {
        map[key] = JSON.parse(raw);
      } catch {
        map[key] = raw;
      }
    }
  }
  return map;
}

export function writeLocalDataMap(map: Record<string, unknown>): void {
  if (typeof localStorage === 'undefined') return;
  for (const [key, value] of Object.entries(map)) {
    if (value === undefined || value === null) continue;
    if (!(CORE_DATA_KEYS as readonly string[]).includes(key)) continue;
    if (typeof value === 'string') {
      localStorage.setItem(key, value);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  }
  notifyOmniDataUpdated('*');
}

// ── Rolling Local Snapshots ──────────────────────────────────────────

export function createLocalSnapshot(label?: string): LocalSnapshotMeta | null {
  if (typeof localStorage === 'undefined') return null;
  const now = new Date();
  const date = now.toISOString().split('T')[0];
  const id = `${SNAPSHOT_PREFIX}${label ? `${date}_${now.getTime()}` : date}`;
  const data = getAllLocalDataMap();
  const payload = JSON.stringify({
    meta: {
      date,
      label: label || `Daily Snapshot (${date})`,
      createdAt: now.toISOString(),
      keyCount: Object.keys(data).length,
    },
    data,
  });

  try {
    localStorage.setItem(id, payload);
    pruneLocalSnapshots();
    return {
      id,
      date,
      label: label || `Daily Snapshot (${date})`,
      sizeBytes: payload.length,
      createdAt: now.toISOString(),
      keyCount: Object.keys(data).length,
    };
  } catch {
    return null;
  }
}

export function ensureDailySnapshot(): void {
  if (typeof localStorage === 'undefined') return;
  const today = new Date().toISOString().split('T')[0];
  const key = `${SNAPSHOT_PREFIX}${today}`;
  if (!localStorage.getItem(key)) {
    createLocalSnapshot();
  }
}

function pruneLocalSnapshots(): void {
  if (typeof localStorage === 'undefined') return;
  const list = listLocalSnapshots();
  if (list.length <= MAX_LOCAL_SNAPSHOTS) return;
  const toRemove = list.slice(MAX_LOCAL_SNAPSHOTS);
  for (const snap of toRemove) {
    localStorage.removeItem(snap.id);
  }
}

export function listLocalSnapshots(): LocalSnapshotMeta[] {
  if (typeof localStorage === 'undefined') return [];
  const snaps: LocalSnapshotMeta[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(SNAPSHOT_PREFIX)) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.meta && parsed.data) {
        snaps.push({
          id: key,
          date: parsed.meta.date || key.replace(SNAPSHOT_PREFIX, '').slice(0, 10),
          label: parsed.meta.label || key.replace(SNAPSHOT_PREFIX, ''),
          sizeBytes: raw.length,
          createdAt: parsed.meta.createdAt || new Date().toISOString(),
          keyCount: parsed.meta.keyCount || Object.keys(parsed.data).length,
        });
      }
    } catch {
      // Ignore legacy raw encrypted snapshots that are not map envelopes
    }
  }
  return snaps.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function deleteLocalSnapshot(id: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  if (!id.startsWith(SNAPSHOT_PREFIX)) return false;
  localStorage.removeItem(id);
  notifyOmniDataUpdated('*');
  return true;
}

export function restoreLocalSnapshot(id: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  if (!id.startsWith(SNAPSHOT_PREFIX)) return false;
  const raw = localStorage.getItem(id);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') return false;
    createLocalSnapshot(i18n.t('backup.pre_restore_snapshot', { defaultValue: 'Pre-Restore Safety Backup' }));
    writeLocalDataMap(parsed.data as Record<string, unknown>);
    return true;
  } catch {
    return false;
  }
}

export function getDeviceId(): string {
  if (typeof localStorage === 'undefined') return 'web_device';
  let id = localStorage.getItem('omni_device_id');
  if (!id) {
    const rand = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    id = rand;
    localStorage.setItem('omni_device_id', id);
  }
  return id;
}

export function getTodayLocalDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
