/**
 * Pure Offline Intelligence Engine for Omni
 *
 * Powers three evidence-first, zero-cloud modules:
 * 1. 72-Hour Root-Cause Replay (chronological cross-organ trigger timeline)
 * 2. N-of-1 Self-Experiment Mode (baseline vs. trial effect-size evaluation)
 * 3. Lab Drift Velocity & Doctor Visit Brief (OLS slope, boundary projection, pre-visit brief)
 */

import { notifyOmniDataUpdated, safeJsonParse } from './omniStore';
import { computeSynergyReport } from './synergyEngine';
import { saveOmniData } from './desktopStorage';

// ─────────────────────────────────────────────────────────────
// 1. 72-HOUR ROOT-CAUSE REPLAY
// ─────────────────────────────────────────────────────────────

export type ReplayWindowHours = 6 | 24 | 48 | 72;
export type ReplaySeverity = 'normal' | 'warn' | 'critical';
export type ReplayCategory =
  | 'bp'
  | 'glucose'
  | 'sleep'
  | 'water'
  | 'caffeine'
  | 'food'
  | 'pills'
  | 'activity'
  | 'symptom'
  | 'lab';

export interface ReplayEvent {
  id: string;
  timestampMs: number;
  isoDate: string;
  category: ReplayCategory;
  organId: string;
  title: string;
  summary: string;
  severity: ReplaySeverity;
  numericValue?: number;
}

export interface RootCauseReplayResult {
  trigger: ReplayEvent;
  windowHours: ReplayWindowHours;
  precedingEvents: ReplayEvent[];
  summary: {
    caffeineMg: number;
    waterMl: number;
    activityMinutes: number;
    pillsTaken: number;
    mealsLogged: number;
    avgSleepHours: number | null;
    warningCount: number;
  };
}

function parseEntryTimestamp(dateVal: unknown, timeVal?: unknown): number | null {
  if (!dateVal && typeof dateVal !== 'string') return null;
  const raw = String(dateVal).trim();
  if (!raw) return null;

  // If date-only YYYY-MM-DD and an HH:mm time string is present, combine them in local time.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && typeof timeVal === 'string' && /^\d{1,2}:\d{2}/.test(timeVal)) {
    const [hh, mm] = timeVal.split(':').map((n) => parseInt(n, 10));
    const [y, m, d] = raw.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 12, Number.isFinite(mm) ? mm : 0);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }

  // If ISO string already has time
  const parsed = new Date(raw).getTime();
  if (!Number.isNaN(parsed)) {
    // If the string was date-only and no timeVal was given, keep it noon local to avoid UTC drift
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split('-').map((n) => parseInt(n, 10));
      return new Date(y, m - 1, d, 12, 0).getTime();
    }
    return parsed;
  }
  return null;
}

function readStorageArray(key: string): any[] {
  if (typeof localStorage === 'undefined') return [];
  const data = safeJsonParse<unknown>(localStorage.getItem(key), []);
  return Array.isArray(data) ? data : [];
}

export function buildReplayEventsFromRaw(sources: {
  bp?: any[];
  glucose?: any[];
  sleep?: any[];
  water?: any[];
  caffeine?: any[];
  food?: any[];
  pills?: any[];
  activity?: any[];
  labs?: any[];
  skin?: any[];
}): ReplayEvent[] {
  const events: ReplayEvent[] = [];

  for (const e of sources.bp || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const sys = Number(e.systolic || 0);
    const dia = Number(e.diastolic || 0);
    if (sys <= 0 || dia <= 0) continue;
    const severity: ReplaySeverity =
      sys >= 145 || dia >= 95 ? 'critical' : sys >= 135 || dia >= 85 ? 'warn' : 'normal';
    events.push({
      id: `bp-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'bp',
      organId: 'heart',
      title: `BP ${sys}/${dia} mmHg`,
      summary: e.pulse ? `${e.pulse} bpm${e.notes ? ` · ${e.notes}` : ''}` : e.notes || '',
      severity,
      numericValue: sys,
    });
  }

  for (const e of sources.glucose || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const val = Number(e.value || 0);
    if (val <= 0) continue;
    const severity: ReplaySeverity =
      val < 70 || val >= 200 ? 'critical' : val >= 150 ? 'warn' : 'normal';
    events.push({
      id: `glu-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'glucose',
      organId: 'pancreas',
      title: `Glucose ${val} mg/dL`,
      summary: e.context || e.notes || '',
      severity,
      numericValue: val,
    });
  }

  for (const e of sources.sleep || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const dur = Number(e.duration || 0);
    const qual = e.quality !== undefined ? Number(e.quality) : undefined;
    const severity: ReplaySeverity =
      dur > 0 && dur < 5.5
        ? 'critical'
        : (dur > 0 && dur < 6.5) || (qual !== undefined && qual <= 5)
        ? 'warn'
        : 'normal';
    events.push({
      id: `slp-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'sleep',
      organId: 'brain',
      title: `Sleep ${dur}h`,
      summary: qual !== undefined ? `Quality ${qual}/10${e.notes ? ` · ${e.notes}` : ''}` : e.notes || '',
      severity,
      numericValue: dur,
    });
  }

  for (const e of sources.water || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const amt = Number(e.amount || 0);
    if (amt <= 0) continue;
    events.push({
      id: `h2o-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'water',
      organId: 'kidneys',
      title: `Water +${amt} ml`,
      summary: e.notes || '',
      severity: 'normal',
      numericValue: amt,
    });
  }

  for (const e of sources.caffeine || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const mg = Number(e.caffeine ?? e.amount ?? 0);
    if (mg <= 0) continue;
    const severity: ReplaySeverity = mg >= 250 ? 'critical' : mg >= 150 ? 'warn' : 'normal';
    events.push({
      id: `caf-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'caffeine',
      organId: 'brain',
      title: `${e.name || 'Caffeine'} · ${mg} mg`,
      summary: e.time ? `at ${e.time}` : '',
      severity,
      numericValue: mg,
    });
  }

  for (const e of sources.food || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const label = e.name || e.meal || 'Meal';
    const carbs = e.carbs !== undefined ? `${e.carbs}g carbs` : '';
    const cals = e.calories !== undefined ? `${e.calories} kcal` : '';
    events.push({
      id: `food-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'food',
      organId: 'stomach',
      title: String(label),
      summary: [cals, carbs, e.notes].filter(Boolean).join(' · '),
      severity: 'normal',
    });
  }

  for (const e of sources.pills || []) {
    const takenDates: string[] = Array.isArray(e.takenDates)
      ? e.takenDates
      : e.taken && e.date
      ? [String(e.date).slice(0, 10)]
      : [];
    for (const d of takenDates) {
      const ts = parseEntryTimestamp(d, e.time || '09:00');
      if (ts === null) continue;
      events.push({
        id: `pill-${e.id ?? e.name}-${d}`,
        timestampMs: ts,
        isoDate: new Date(ts).toISOString(),
        category: 'pills',
        organId: 'liver',
        title: `${e.name || 'Supplement'}${e.dosage ? ` (${e.dosage})` : ''}`,
        summary: e.time ? `Logged ${e.time}` : '',
        severity: 'normal',
      });
    }
  }

  for (const e of sources.activity || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    const dur = Number(e.duration || 0);
    events.push({
      id: `act-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'activity',
      organId: 'muscles',
      title: `${e.type || 'Activity'}${dur ? ` · ${dur} min` : ''}`,
      summary: e.intensity ? `${e.intensity}` : e.notes || '',
      severity: 'normal',
      numericValue: dur,
    });
  }

  for (const e of sources.skin || []) {
    const ts = parseEntryTimestamp(e.date, e.time);
    if (ts === null) continue;
    if (!e.symptoms && !e.notes && !e.flare) continue;
    events.push({
      id: `skin-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'symptom',
      organId: 'skin',
      title: e.flare ? `Skin flare` : `Skin log`,
      summary: e.symptoms || e.notes || '',
      severity: e.flare ? 'warn' : 'normal',
    });
  }

  for (const e of sources.labs || []) {
    const ts = parseEntryTimestamp(e.date);
    if (ts === null) continue;
    const val = Number(e.value);
    const outHigh = e.normalRangeMax !== undefined && val > Number(e.normalRangeMax);
    const outLow = e.normalRangeMin !== undefined && val < Number(e.normalRangeMin);
    events.push({
      id: `lab-${e.id ?? ts}`,
      timestampMs: ts,
      isoDate: new Date(ts).toISOString(),
      category: 'lab',
      organId: 'spleen',
      title: `Lab: ${e.testName} ${val} ${e.unit || ''}`.trim(),
      summary: outHigh || outLow ? 'Out of reference range' : e.notes || '',
      severity: outHigh || outLow ? 'warn' : 'normal',
      numericValue: val,
    });
  }

  return events.sort((a, b) => b.timestampMs - a.timestampMs);
}

export function loadAllReplayEvents(): ReplayEvent[] {
  return buildReplayEventsFromRaw({
    bp: readStorageArray('omni_bp'),
    glucose: readStorageArray('omni_glucose'),
    sleep: readStorageArray('omni_sleep'),
    water: readStorageArray('omni_water'),
    caffeine: readStorageArray('omni_caffeine'),
    food: readStorageArray('omni_food'),
    pills: readStorageArray('omni_pills'),
    activity: readStorageArray('omni_activity'),
    labs: readStorageArray('omni_lab_results'),
    skin: readStorageArray('omni_skin_daily'),
  });
}

export function getReplayTriggers(events: ReplayEvent[], limit = 16): ReplayEvent[] {
  const flagged = events.filter((e) => e.severity !== 'normal');
  if (flagged.length >= 4) return flagged.slice(0, limit);
  const seen = new Set(flagged.map((e) => e.id));
  const rest = events.filter((e) => !seen.has(e.id));
  return [...flagged, ...rest].slice(0, limit);
}

export function buildRootCauseReplay(
  events: ReplayEvent[],
  trigger: ReplayEvent,
  windowHours: ReplayWindowHours = 72
): RootCauseReplayResult {
  const windowMs = windowHours * 3600 * 1000;
  const startMs = trigger.timestampMs - windowMs;
  const precedingEvents = events
    .filter((e) => e.id !== trigger.id && e.timestampMs >= startMs && e.timestampMs <= trigger.timestampMs)
    .sort((a, b) => b.timestampMs - a.timestampMs);

  let caffeineMg = 0;
  let waterMl = 0;
  let activityMinutes = 0;
  let pillsTaken = 0;
  let mealsLogged = 0;
  let warningCount = 0;
  const sleepDurs: number[] = [];

  for (const ev of precedingEvents) {
    if (ev.severity !== 'normal') warningCount += 1;
    switch (ev.category) {
      case 'caffeine':
        caffeineMg += ev.numericValue || 0;
        break;
      case 'water':
        waterMl += ev.numericValue || 0;
        break;
      case 'activity':
        activityMinutes += ev.numericValue || 0;
        break;
      case 'pills':
        pillsTaken += 1;
        break;
      case 'food':
        mealsLogged += 1;
        break;
      case 'sleep':
        if (ev.numericValue && ev.numericValue > 0) sleepDurs.push(ev.numericValue);
        break;
      default:
        break;
    }
  }

  return {
    trigger,
    windowHours,
    precedingEvents,
    summary: {
      caffeineMg: Math.round(caffeineMg),
      waterMl: Math.round(waterMl),
      activityMinutes: Math.round(activityMinutes),
      pillsTaken,
      mealsLogged,
      avgSleepHours:
        sleepDurs.length > 0
          ? Number((sleepDurs.reduce((a, b) => a + b, 0) / sleepDurs.length).toFixed(1))
          : null,
      warningCount,
    },
  };
}

// ─────────────────────────────────────────────────────────────
// 2. N-OF-1 SELF-EXPERIMENT MODE
// ─────────────────────────────────────────────────────────────

export type ExperimentMetricKey =
  | 'sleep_duration'
  | 'sleep_quality'
  | 'bp_systolic'
  | 'glucose'
  | 'water_ml'
  | 'activity_min';

export type ExperimentGoalDirection = 'higher' | 'lower';
export type ExperimentConfidence = 'insufficient' | 'low' | 'moderate' | 'high';
export type ExperimentVerdict = 'collecting' | 'improved' | 'worsened' | 'neutral';

export interface ExperimentDefinition {
  id: string;
  title: string;
  hypothesis: string;
  metric: ExperimentMetricKey;
  goalDirection: ExperimentGoalDirection;
  startDate: string; // YYYY-MM-DD
  durationDays: number; // 7..30
  status: 'active' | 'completed';
  createdAt: string;
  updatedAt?: string;
}

export interface ExperimentEvaluation {
  experiment: ExperimentDefinition;
  endDate: string;
  daysElapsed: number;
  progressPct: number;
  baselineCount: number;
  trialCount: number;
  baselineMean: number | null;
  trialMean: number | null;
  delta: number | null;
  percentChange: number | null;
  cohenD: number | null;
  confidence: ExperimentConfidence;
  verdict: ExperimentVerdict;
  unit: string;
}

export const EXPERIMENT_METRIC_META: Record<
  ExperimentMetricKey,
  { label: string; unit: string; defaultGoal: ExperimentGoalDirection }
> = {
  sleep_duration: { label: 'Sleep Duration', unit: 'h', defaultGoal: 'higher' },
  sleep_quality: { label: 'Sleep Quality', unit: '/10', defaultGoal: 'higher' },
  bp_systolic: { label: 'Systolic BP', unit: 'mmHg', defaultGoal: 'lower' },
  glucose: { label: 'Blood Glucose', unit: 'mg/dL', defaultGoal: 'lower' },
  water_ml: { label: 'Daily Water', unit: 'ml', defaultGoal: 'higher' },
  activity_min: { label: 'Activity Minutes', unit: 'min', defaultGoal: 'higher' },
};

export const EXPERIMENT_TEMPLATES: Omit<ExperimentDefinition, 'id' | 'startDate' | 'status' | 'createdAt'>[] = [
  {
    title: 'No caffeine after 2:00 PM',
    hypothesis: 'Cutting afternoon caffeine should raise sleep quality and reduce bedtime alertness.',
    metric: 'sleep_quality',
    goalDirection: 'higher',
    durationDays: 14,
  },
  {
    title: '2.5 L daily hydration floor',
    hypothesis: 'Consistent hydration should stabilize systolic blood pressure.',
    metric: 'bp_systolic',
    goalDirection: 'lower',
    durationDays: 14,
  },
  {
    title: '15-min post-meal walk',
    hypothesis: 'Light movement after meals should lower average glucose readings.',
    metric: 'glucose',
    goalDirection: 'lower',
    durationDays: 14,
  },
  {
    title: 'Screen-free wind-down hour',
    hypothesis: 'Removing bright screens before bed should extend total sleep duration.',
    metric: 'sleep_duration',
    goalDirection: 'higher',
    durationDays: 10,
  },
];

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function dayDiff(aYmd: string, bYmd: string): number {
  const [ay, am, ad] = aYmd.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  const [by, bm, bd] = bYmd.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  return Math.round((new Date(by, bm - 1, bd).getTime() - new Date(ay, am - 1, ad).getTime()) / 86400000);
}

function mean(vals: number[]): number {
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function variance(vals: number[], avg: number): number {
  if (vals.length < 2) return 0;
  return vals.reduce((s, v) => s + (v - avg) * (v - avg), 0) / (vals.length - 1);
}

export function extractDailyMetricSeries(
  metric: ExperimentMetricKey,
  sources?: {
    sleep?: any[];
    bp?: any[];
    glucose?: any[];
    water?: any[];
    activity?: any[];
  }
): Record<string, number> {
  const byDay: Record<string, number[]> = {};
  const push = (date: unknown, val: number) => {
    if (!date || !Number.isFinite(val) || val <= 0) return;
    const key = String(date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
    if (!byDay[key]) byDay[key] = [];
    byDay[key].push(val);
  };

  if (metric === 'sleep_duration') {
    for (const e of sources?.sleep ?? readStorageArray('omni_sleep')) push(e.date, Number(e.duration));
  } else if (metric === 'sleep_quality') {
    for (const e of sources?.sleep ?? readStorageArray('omni_sleep')) push(e.date, Number(e.quality));
  } else if (metric === 'bp_systolic') {
    for (const e of sources?.bp ?? readStorageArray('omni_bp')) push(e.date, Number(e.systolic));
  } else if (metric === 'glucose') {
    for (const e of sources?.glucose ?? readStorageArray('omni_glucose')) push(e.date, Number(e.value));
  } else if (metric === 'water_ml') {
    const totals: Record<string, number> = {};
    for (const e of sources?.water ?? readStorageArray('omni_water')) {
      const k = String(e.date || '').slice(0, 10);
      const amt = Number(e.amount || 0);
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && amt > 0) totals[k] = (totals[k] || 0) + amt;
    }
    return totals;
  } else if (metric === 'activity_min') {
    const totals: Record<string, number> = {};
    for (const e of sources?.activity ?? readStorageArray('omni_activity')) {
      const k = String(e.date || '').slice(0, 10);
      const dur = Number(e.duration || 0);
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && dur > 0) totals[k] = (totals[k] || 0) + dur;
    }
    return totals;
  }

  const averaged: Record<string, number> = {};
  for (const [k, vals] of Object.entries(byDay)) {
    averaged[k] = mean(vals);
  }
  return averaged;
}

export function evaluateExperiment(
  exp: ExperimentDefinition,
  todayYmd: string,
  seriesOverride?: Record<string, number>
): ExperimentEvaluation {
  const series = seriesOverride ?? extractDailyMetricSeries(exp.metric);
  const endDate = addDaysYmd(exp.startDate, exp.durationDays - 1);
  const baselineStart = addDaysYmd(exp.startDate, -exp.durationDays);
  const baselineEnd = addDaysYmd(exp.startDate, -1);

  const baselineVals: number[] = [];
  const trialVals: number[] = [];

  for (const [day, val] of Object.entries(series)) {
    if (day >= baselineStart && day <= baselineEnd) baselineVals.push(val);
    if (day >= exp.startDate && day <= endDate && day <= todayYmd) trialVals.push(val);
  }

  const daysElapsed = Math.max(0, Math.min(exp.durationDays, dayDiff(exp.startDate, todayYmd) + 1));
  const progressPct = Math.round((daysElapsed / Math.max(1, exp.durationDays)) * 100);
  const meta = EXPERIMENT_METRIC_META[exp.metric];

  if (baselineVals.length === 0 && trialVals.length === 0) {
    return {
      experiment: exp,
      endDate,
      daysElapsed,
      progressPct,
      baselineCount: 0,
      trialCount: 0,
      baselineMean: null,
      trialMean: null,
      delta: null,
      percentChange: null,
      cohenD: null,
      confidence: 'insufficient',
      verdict: 'collecting',
      unit: meta.unit,
    };
  }

  const bMean = baselineVals.length > 0 ? mean(baselineVals) : null;
  const tMean = trialVals.length > 0 ? mean(trialVals) : null;

  if (bMean === null || tMean === null) {
    return {
      experiment: exp,
      endDate,
      daysElapsed,
      progressPct,
      baselineCount: baselineVals.length,
      trialCount: trialVals.length,
      baselineMean: bMean !== null ? Number(bMean.toFixed(1)) : null,
      trialMean: tMean !== null ? Number(tMean.toFixed(1)) : null,
      delta: null,
      percentChange: null,
      cohenD: null,
      confidence: 'insufficient',
      verdict: 'collecting',
      unit: meta.unit,
    };
  }

  const delta = tMean - bMean;
  const percentChange = bMean !== 0 ? (delta / Math.abs(bMean)) * 100 : null;

  // Pooled standard deviation for Cohen's d
  let cohenD: number | null = null;
  const bVar = variance(baselineVals, bMean);
  const tVar = variance(trialVals, tMean);
  if (baselineVals.length >= 2 && trialVals.length >= 2) {
    const pooled = Math.sqrt(
      ((baselineVals.length - 1) * bVar + (trialVals.length - 1) * tVar) /
        (baselineVals.length + trialVals.length - 2)
    );
    cohenD = pooled > 0 ? delta / pooled : Math.abs(delta) > 0 ? (delta > 0 ? 2 : -2) : 0;
  }

  const absD = cohenD !== null ? Math.abs(cohenD) : 0;
  const minN = Math.min(baselineVals.length, trialVals.length);

  let confidence: ExperimentConfidence = 'insufficient';
  if (minN >= 5 && absD >= 0.8) confidence = 'high';
  else if (minN >= 4 && absD >= 0.5) confidence = 'moderate';
  else if (minN >= 3) confidence = 'low';

  let verdict: ExperimentVerdict = 'neutral';
  if (minN < 2) {
    verdict = 'collecting';
  } else {
    const meaningfulPct = percentChange !== null ? Math.abs(percentChange) >= 3 : Math.abs(delta) > 0;
    const meaningfulD = cohenD === null || absD >= 0.25;
    if (!meaningfulPct || !meaningfulD) {
      verdict = 'neutral';
    } else if (exp.goalDirection === 'higher') {
      verdict = delta > 0 ? 'improved' : 'worsened';
    } else {
      verdict = delta < 0 ? 'improved' : 'worsened';
    }
  }

  return {
    experiment: exp,
    endDate,
    daysElapsed,
    progressPct,
    baselineCount: baselineVals.length,
    trialCount: trialVals.length,
    baselineMean: Number(bMean.toFixed(1)),
    trialMean: Number(tMean.toFixed(1)),
    delta: Number(delta.toFixed(1)),
    percentChange: percentChange !== null ? Number(percentChange.toFixed(1)) : null,
    cohenD: cohenD !== null ? Number(cohenD.toFixed(2)) : null,
    confidence,
    verdict,
    unit: meta.unit,
  };
}

export function loadExperiments(): ExperimentDefinition[] {
  return readStorageArray('omni_experiments');
}

export function saveExperiments(list: ExperimentDefinition[]): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('omni_experiments', JSON.stringify(list));
  }
  notifyOmniDataUpdated('omni_experiments');
  void saveOmniData('omni_experiments', list);
}

// ─────────────────────────────────────────────────────────────
// 3. LAB DRIFT VELOCITY & DOCTOR VISIT BRIEF
// ─────────────────────────────────────────────────────────────

export interface RawLabResult {
  id: string;
  date: string;
  testName: string;
  value: number;
  unit: string;
  normalRangeMin?: number;
  normalRangeMax?: number;
  notes?: string;
}

export type LabDriftStatus =
  | 'out_of_range'
  | 'drifting_toward_high'
  | 'drifting_toward_low'
  | 'stable'
  | 'single_reading';

export interface LabDriftMarker {
  key: string;
  testName: string;
  unit: string;
  points: { date: string; value: number }[];
  latestValue: number;
  previousValue: number | null;
  normalMin?: number;
  normalMax?: number;
  slopePerMonth: number | null;
  percentChange: number | null;
  projectedDaysToBoundary: number | null;
  boundarySide: 'high' | 'low' | null;
  status: LabDriftStatus;
}

export function analyzeLabDrift(results: RawLabResult[]): LabDriftMarker[] {
  const groups = new Map<string, RawLabResult[]>();
  for (const r of results) {
    if (!r || !r.testName || !Number.isFinite(Number(r.value))) continue;
    const key = r.testName.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ ...r, value: Number(r.value) });
  }

  const out: LabDriftMarker[] = [];
  for (const [key, list] of groups.entries()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
    const normalMin = sorted.slice().reverse().find((x) => x.normalRangeMin !== undefined)?.normalRangeMin;
    const normalMax = sorted.slice().reverse().find((x) => x.normalRangeMax !== undefined)?.normalRangeMax;

    const isOutHigh = normalMax !== undefined && latest.value > normalMax;
    const isOutLow = normalMin !== undefined && latest.value < normalMin;

    let slopePerMonth: number | null = null;
    let percentChange: number | null = null;
    let projectedDaysToBoundary: number | null = null;
    let boundarySide: 'high' | 'low' | null = null;

    if (sorted.length >= 2) {
      const t0 = new Date(sorted[0].date).getTime();
      const xs = sorted.map((p) => (new Date(p.date).getTime() - t0) / 86400000); // days
      const ys = sorted.map((p) => p.value);
      const spanDays = xs[xs.length - 1] - xs[0];

      percentChange = ys[0] !== 0 ? Number((((latest.value - ys[0]) / Math.abs(ys[0])) * 100).toFixed(1)) : null;

      if (spanDays >= 1) {
        const xMean = mean(xs);
        const yMean = mean(ys);
        const num = xs.reduce((s, x, i) => s + (x - xMean) * (ys[i] - yMean), 0);
        const den = xs.reduce((s, x) => s + (x - xMean) * (x - xMean), 0);
        const slopePerDay = den > 0 ? num / den : 0;
        slopePerMonth = Number((slopePerDay * 30.4375).toFixed(2));

        // Project time until crossing reference boundary if currently in-range
        if (!isOutHigh && !isOutLow && Math.abs(slopePerDay) > 1e-6) {
          if (slopePerDay > 0 && normalMax !== undefined) {
            const days = (normalMax - latest.value) / slopePerDay;
            if (days > 0 && days <= 730) {
              projectedDaysToBoundary = Math.round(days);
              boundarySide = 'high';
            }
          } else if (slopePerDay < 0 && normalMin !== undefined) {
            const days = (latest.value - normalMin) / Math.abs(slopePerDay);
            if (days > 0 && days <= 730) {
              projectedDaysToBoundary = Math.round(days);
              boundarySide = 'low';
            }
          }
        }
      }
    }

    let status: LabDriftStatus = sorted.length < 2 ? 'single_reading' : 'stable';
    if (isOutHigh || isOutLow) {
      status = 'out_of_range';
    } else if (projectedDaysToBoundary !== null && projectedDaysToBoundary <= 365) {
      status = boundarySide === 'high' ? 'drifting_toward_high' : 'drifting_toward_low';
    }

    out.push({
      key,
      testName: latest.testName,
      unit: latest.unit || '',
      points: sorted.map((p) => ({ date: p.date.slice(0, 10), value: p.value })),
      latestValue: latest.value,
      previousValue: prev ? prev.value : null,
      normalMin,
      normalMax,
      slopePerMonth,
      percentChange,
      projectedDaysToBoundary,
      boundarySide,
      status,
    });
  }

  const priority: Record<LabDriftStatus, number> = {
    out_of_range: 0,
    drifting_toward_high: 1,
    drifting_toward_low: 1,
    stable: 2,
    single_reading: 3,
  };
  return out.sort((a, b) => priority[a.status] - priority[b.status] || a.testName.localeCompare(b.testName));
}

export interface DoctorVisitBrief {
  generatedAt: string;
  vitals: { label: string; value: string; at: string }[];
  activeMeds: { name: string; dosage: string; at: string }[];
  labDrifts: LabDriftMarker[];
  synergyAlerts: {
    title: string;
    category: string;
    description: string;
    action: string;
    organ: string;
    at: string;
  }[];
  organSummaries: { label: string; detail: string; at: string }[];
  drugCautions: string[];
  correlations: { label: string; delta: string; summary: string; at: string }[];
  experiments: { title: string; verdict: ExperimentVerdict; deltaText: string; startDate: string }[];
  suggestedQuestions: string[];
}

function briefStamp(entry: any): string {
  if (!entry) return '';
  const rawDate =
    typeof entry.date === 'string' && entry.date
      ? entry.date
      : typeof entry.timestamp === 'string'
      ? entry.timestamp
      : typeof entry.waketime === 'string'
      ? entry.waketime
      : '';
  const date = rawDate ? rawDate.slice(0, 10) : '';
  let time = typeof entry.time === 'string' && entry.time ? entry.time.slice(0, 5) : '';
  const ts = typeof entry.timestamp === 'string' && entry.timestamp ? entry.timestamp : rawDate.includes('T') ? rawDate : '';
  if (!time && ts) {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  return [date, time].filter(Boolean).join(' ');
}

function latestEntry(list: any[]): any | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  return [...list].sort((a, b) => {
    const ka = `${a?.date || (a?.timestamp || '').slice(0, 10) || ''} ${a?.time || ''} ${a?.timestamp || a?.waketime || ''}`;
    const kb = `${b?.date || (b?.timestamp || '').slice(0, 10) || ''} ${b?.time || ''} ${b?.timestamp || b?.waketime || ''}`;
    return kb.localeCompare(ka);
  })[0];
}

export function buildDoctorVisitBrief(todayYmd: string): DoctorVisitBrief {
  const report = computeSynergyReport();
  const bp = readStorageArray('omni_bp');
  const glucose = readStorageArray('omni_glucose');
  const sleep = readStorageArray('omni_sleep');
  const weight = readStorageArray('omni_weight');
  const water = readStorageArray('omni_water');
  const pills = readStorageArray('omni_pills');
  const labs = readStorageArray('omni_lab_results') as RawLabResult[];
  const bpLatest = latestEntry(bp);
  const gluLatest = latestEntry(glucose);
  const sleepLatest = latestEntry(sleep);
  const weightLatest = latestEntry(weight);
  const waterLatest = latestEntry(water);
  const generatedStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

  const vitals: { label: string; value: string; at: string }[] = [];
  if (bpLatest) {
    vitals.push({
      label: 'Latest Blood Pressure',
      value: `${bpLatest.systolic}/${bpLatest.diastolic} mmHg${bpLatest.pulse ? ` · Pulse ${bpLatest.pulse} bpm` : ''}`,
      at: briefStamp(bpLatest),
    });
  }
  if (gluLatest) {
    vitals.push({ label: 'Latest Blood Glucose', value: `${gluLatest.value} mg/dL`, at: briefStamp(gluLatest) });
  }
  if (sleepLatest) {
    vitals.push({
      label: 'Recent Sleep',
      value: `${sleepLatest.duration} h${sleepLatest.quality ? ` · Quality ${sleepLatest.quality}%` : ''}`,
      at: briefStamp(sleepLatest),
    });
  }
  if (weightLatest) {
    vitals.push({
      label: 'Latest Weight',
      value: `${weightLatest.weight} kg${weightLatest.bmi ? ` · BMI ${weightLatest.bmi}` : ''}`,
      at: briefStamp(weightLatest),
    });
  }

  const activeMeds = pills
    .filter((p) => p && p.name)
    .map((p) => ({
      name: String(p.name),
      dosage: `${p.dosage ? String(p.dosage) : ''}${p.remainingStock !== undefined && p.remainingStock !== null ? ` (Stock: ${p.remainingStock} left)` : ''}`,
      at: briefStamp(p),
    }));

  const organSummaries: { label: string; detail: string; at: string }[] = [];
  const addOrgan = (label: string, detail: string, source: any[]) => {
    const latest = latestEntry(source);
    if (!latest) return;
    organSummaries.push({ label, detail, at: briefStamp(latest) });
  };
  const gallbladder = readStorageArray('omni_gallbladder');
  if (gallbladder.length) {
    const l = latestEntry(gallbladder);
    addOrgan(
      'Gallbladder',
      `RUQ Pain ${l?.ruqPain ?? '—'}/5, Fatty Tolerance: ${l?.fattyTolerance ?? '—'}, Stool Color: ${l?.stoolColor ?? '—'}`,
      gallbladder
    );
  }
  const spleen = readStorageArray('omni_spleen');
  if (spleen.length) {
    const l = latestEntry(spleen);
    addOrgan(
      'Spleen',
      `LUQ Pain ${l?.upperLeftPain ?? '—'}/5, Fullness: ${l?.abdominalFullness === true ? 'Yes' : l?.abdominalFullness === false ? 'No' : '—'}`,
      spleen
    );
  }
  const largeIntestine = readStorageArray('omni_large_intestine');
  if (largeIntestine.length) {
    const l = latestEntry(largeIntestine);
    addOrgan('Large Intestine', `Bristol Type ${l?.bristolType ?? '—'}, Bloating ${l?.bloatingSeverity ?? '—'}/5`, largeIntestine);
  }
  const smallIntestine = readStorageArray('omni_small_intestine');
  if (smallIntestine.length) {
    const l = latestEntry(smallIntestine);
    addOrgan(
      'Small Intestine',
      `Malabsorption Score ${l?.malabsorptionScore ?? '—'}/5, Brain Fog: ${l?.brainFog === true ? 'Yes' : l?.brainFog === false ? 'No' : '—'}`,
      smallIntestine
    );
  }
  const lungs = readStorageArray('omni_lungs');
  if (lungs.length) {
    const l = latestEntry(lungs);
    addOrgan(
      'Lungs',
      `SpO2 ${l?.oxygenSaturation ?? '—'}%, Resting Breath ${l?.restingBreathRate ?? '—'} bpm, Smoking: ${l?.smokingStatus ?? '—'}`,
      lungs
    );
  }
  const skinWounds = readStorageArray('omni_skin_wounds');
  if (skinWounds.length) addOrgan('Skin & Wounds', `${skinWounds.length} wound(s) tracked with healing progress`, skinWounds);
  const teethIssues = readStorageArray('omni_teeth_issues');
  if (teethIssues.length) addOrgan('Dental', `${teethIssues.length} flagged tooth issue(s) on 32-tooth map`, teethIssues);

  const labDrifts = analyzeLabDrift(labs);
  const organStamp = (organ: string): string => {
    if (organ === 'heart' || organ === 'bloodPressure') return bpLatest ? briefStamp(bpLatest) : generatedStamp;
    if (organ === 'pancreas') return gluLatest ? briefStamp(gluLatest) : generatedStamp;
    if (organ === 'brain') return sleepLatest ? briefStamp(sleepLatest) : generatedStamp;
    if (organ === 'kidneys') return waterLatest ? briefStamp(waterLatest) : generatedStamp;
    return generatedStamp;
  };
  const synergyAlerts = report.insights.map((ins) => ({
    title: ins.title,
    category: ins.category,
    description: ins.description,
    action: ins.actionableStep,
    organ: ins.primaryOrgan,
    at: organStamp(ins.primaryOrgan),
  }));
  const drugCautions = report.pharmacokinetics.activeDrugInteractions.map((i: any) => {
    const matched = Array.isArray(i?.matchedItems) && i.matchedItems.length ? ` (${i.matchedItems.join(', ')})` : '';
    return `${i.fallbackText}${matched}`;
  });
  const correlations = report.correlations.map((c: any) => ({
    label: `${c.metricA} <-> ${c.metricB}`,
    delta: `${c.deltaValue >= 0 ? '+' : ''}${c.deltaValue}${c.deltaUnit}`,
    summary: String(c.summary || c.fallbackSummary || ''),
    at: generatedStamp,
  }));

  const evals = loadExperiments().map((exp) => evaluateExperiment(exp, todayYmd));
  const experiments = evals.map((ev) => ({
    title: ev.experiment.title,
    verdict: ev.verdict,
    deltaText:
      ev.delta !== null
        ? `${ev.delta >= 0 ? '+' : ''}${ev.delta}${ev.unit}${ev.percentChange !== null ? ` (${ev.percentChange >= 0 ? '+' : ''}${ev.percentChange}%)` : ''}`
        : `${ev.trialCount}/${ev.experiment.durationDays}d logged`,
    startDate: ev.experiment.startDate,
  }));

  const suggestedQuestions: string[] = [];
  for (const alert of synergyAlerts.filter((a) => a.category === 'critical').slice(0, 3)) {
    suggestedQuestions.push(
      `Critical finding in ${alert.organ || 'a body system'}: ${alert.title} — ${alert.description} What should I do next?`
    );
  }
  for (const m of labDrifts.filter((d) => d.status === 'out_of_range').slice(0, 3)) {
    suggestedQuestions.push(
      `My latest ${m.testName} is ${m.latestValue} ${m.unit} (outside reference range, last result ${m.points[m.points.length - 1]?.date || 'unknown date'}). Should we retest or adjust my plan?`
    );
  }
  for (const m of labDrifts.filter((d) => d.status === 'drifting_toward_high' || d.status === 'drifting_toward_low').slice(0, 3)) {
    const dir = m.boundarySide === 'high' ? 'upper' : 'lower';
    suggestedQuestions.push(
      `${m.testName} is trending toward the ${dir} limit (${m.slopePerMonth && m.slopePerMonth > 0 ? '+' : ''}${m.slopePerMonth} ${m.unit}/mo, ~${m.projectedDaysToBoundary} days at current pace, latest ${m.points[m.points.length - 1]?.date || 'unknown date'}). What preventive step makes sense now?`
    );
  }
  if (drugCautions.length > 0) {
    suggestedQuestions.push(
      `Can we review optimal spacing for my active supplements/medications (${drugCautions.length} timing interaction(s) flagged)?`
    );
  }
  if (bpLatest && Number(bpLatest.systolic) >= 135) {
    suggestedQuestions.push(
      `My latest logged blood pressure is ${bpLatest.systolic}/${bpLatest.diastolic} mmHg (${briefStamp(bpLatest)}). Should I run a structured 7-day AM/PM cuff check?`
    );
  }
  if (suggestedQuestions.length === 0) {
    suggestedQuestions.push('Based on my current trend stability, what routine lab panel interval do you recommend next?');
  }

  return {
    generatedAt: new Date().toISOString(),
    vitals,
    activeMeds,
    labDrifts,
    synergyAlerts,
    organSummaries,
    drugCautions,
    correlations,
    experiments,
    suggestedQuestions,
  };
}

export function formatVisitBriefMarkdown(brief: DoctorVisitBrief): string {
  const lines: string[] = [
    '# Omni — Pre-Appointment Health Brief',
    `Generated locally: ${brief.generatedAt.slice(0, 16).replace('T', ' ')}`,
    '',
  ];

  lines.push('## Findings & Cascade Alerts');
  if (brief.synergyAlerts.length === 0) lines.push('- No cross-organ alerts.');
  else {
    for (const a of brief.synergyAlerts) {
      lines.push(`- **[${a.category.toUpperCase()}] ${a.title}** (${a.organ || 'system'}, ${a.at})`);
      if (a.description) lines.push(`  - Finding: ${a.description}`);
      if (a.action) lines.push(`  - Action: ${a.action}`);
    }
  }

  lines.push('', '## Latest Vitals');
  if (brief.vitals.length === 0) lines.push('- No vitals logged yet.');
  else brief.vitals.forEach((v) => lines.push(`- **${v.label}:** ${v.value}${v.at ? ` (${v.at})` : ''}`));

  lines.push('', '## Active Medications & Supplements');
  if (brief.activeMeds.length === 0) lines.push('- None listed.');
  else brief.activeMeds.forEach((m) => lines.push(`- ${m.name}${m.dosage ? ` — ${m.dosage}` : ''}${m.at ? ` (${m.at})` : ''}`));

  lines.push('', '## Organ & System Status');
  if (brief.organSummaries.length === 0) lines.push('- No organ-specific diary entries recorded.');
  else brief.organSummaries.forEach((o) => lines.push(`- **${o.label}:** ${o.detail}${o.at ? ` (${o.at})` : ''}`));

  lines.push('', '## Lab Drift Velocity');
  if (brief.labDrifts.length === 0) lines.push('- No lab results recorded.');
  else {
    for (const d of brief.labDrifts) {
      const trend = d.slopePerMonth !== null ? ` (${d.slopePerMonth >= 0 ? '+' : ''}${d.slopePerMonth} ${d.unit}/mo)` : '';
      const proj = d.projectedDaysToBoundary !== null ? ` · ~${d.projectedDaysToBoundary}d to ${d.boundarySide} limit` : '';
      const lastDate = d.points[d.points.length - 1]?.date || '';
      lines.push(`- **${d.testName}:** ${d.latestValue} ${d.unit}${trend}${proj} · latest ${lastDate || 'unknown date'}${d.normalMin !== undefined || d.normalMax !== undefined ? ` · ref ${d.normalMin ?? '—'}-${d.normalMax ?? '—'} ${d.unit}` : ''} [${d.status}]`);
    }
  }

  if (brief.drugCautions.length > 0) {
    lines.push('', '## Medication & Nutrient Timing Notes');
    brief.drugCautions.forEach((c) => lines.push(`- ${c}`));
  }

  if (brief.correlations.length > 0) {
    lines.push('', '## Empirical Personal Correlations');
    brief.correlations.forEach((c) => lines.push(`- **${c.label}:** ${c.delta}${c.summary ? ` — ${c.summary}` : ''}${c.at ? ` (${c.at})` : ''}`));
  }

  if (brief.experiments.length > 0) {
    lines.push('', '## N-of-1 Self-Experiments');
    brief.experiments.forEach((e) => lines.push(`- **${e.title}:** ${e.verdict} (${e.deltaText}) · started ${e.startDate}`));
  }

  lines.push('', '## Questions to Ask My Doctor');
  brief.suggestedQuestions.forEach((q, i) => lines.push(`${i + 1}. ${q}`));

  return lines.join('\n');
}
