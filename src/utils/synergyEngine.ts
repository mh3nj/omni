import {
  formatGlucose,
  getTodayLocalDate,
  getUserPrefs,
  GlucoseUnit,
  safeJsonParse,
} from './omniStore';

/**
 * Autonomous Cross-Organ Health Synergy, Pharmacokinetics & Personal Correlation Engine
 *
 * Pure & unit-testable (accepts injected data snapshot + preferences + reference time):
 * - Zero fake fallback vitals: honestly reports missing data instead of inventing 120/80 or 95 mg/dL
 * - Exponential caffeine elimination curve using user's configurable half-life & bedtime
 * - Real drug/nutrient interaction checks scanning actual logged pills, caffeine & meals
 * - Offline empirical personal correlations across logged history (≥ 3 overlapping days)
 * - Expanded organ load map covering all 20 body-map organs
 */

export interface SynergyInsight {
  id: string;
  category: 'critical' | 'warning' | 'optimal';
  title: string;
  description: string;
  primaryOrgan: string;
  secondaryOrgan?: string;
  actionableStep: string;
  scoreImpact: number;
  params?: Record<string, string | number>;
}

export interface CaffeineCurvePoint {
  hourOffset: number; // hours from now (0..12)
  clockLabel: string; // e.g. "23:00"
  mgRemaining: number;
  isBedtime: boolean;
}

export interface ActiveInteractionWarning {
  id: string;
  ruleKey: string;
  fallbackText: string;
  matchedItems: string[];
}

export interface PersonalCorrelation {
  id: string;
  metricA: string;
  metricB: string;
  daysCompared: number;
  direction: 'positive' | 'negative' | 'neutral';
  deltaValue: number;
  deltaUnit: string;
  summaryKey: string;
  fallbackSummary: string;
}

export interface PharmacokineticsStatus {
  circulatingCaffeineMg: number;
  bedtimeProjectedCaffeineMg: number;
  halfLifeHours: number;
  bedtimeHour: number;
  caffeineWarning: boolean;
  decayCurve: CaffeineCurvePoint[];
  activeDrugInteractions: ActiveInteractionWarning[];
}

export interface SynergyInputData {
  caffeine?: any[];
  water?: any[];
  bp?: any[];
  glucose?: any[];
  sleep?: any[];
  activity?: any[];
  saltSugar?: any[];
  pills?: any[];
  pillLogs?: any[];
  food?: any[];
  weight?: any[];
  vision?: any[];
  hearingTests?: any[];
  hearingTinnitus?: any[];
  dental?: any[];
  skinDaily?: any[];
  skinWounds?: any[];
  nails?: any[];
  bladderUrination?: any[];
  bladderUTI?: any[];
  reproductiveCycles?: any[];
  liver?: any[];
  lungs?: any[];
  spleen?: any[];
  gallbladder?: any[];
  smallIntestine?: any[];
  largeIntestine?: any[];
  todayDate?: string;
  now?: Date;
}

export interface SynergyPrefs {
  bedtimeHour: number;
  caffeineHalfLifeHours: number;
  glucoseUnit: GlucoseUnit;
}

export interface FullBodySynergyReport {
  overallSynergyScore: number | null; // null when zero core vitals exist yet
  dataCoverageCount: number;
  dataCoverageTotal: number;
  hasAnyData: boolean;
  insights: SynergyInsight[];
  correlations: PersonalCorrelation[];
  pharmacokinetics: PharmacokineticsStatus;
  organLoadMap: Record<string, { strainPercent: number; status: 'green' | 'yellow' | 'red'; hasData: boolean }>;
}

function getEntryDate(entry: any): string {
  if (!entry) return '';
  if (typeof entry.date === 'string' && entry.date.length >= 10) return entry.date.slice(0, 10);
  if (typeof entry.timestamp === 'string' && entry.timestamp.length >= 10) return entry.timestamp.slice(0, 10);
  return '';
}

function getEntryTimestampMs(entry: any): number | null {
  if (!entry) return null;
  if (typeof entry.timestamp === 'string') {
    const t = Date.parse(entry.timestamp);
    if (!Number.isNaN(t)) return t;
  }
  if (typeof entry.date === 'string' && entry.date.length >= 10) {
    const iso = entry.time && /^\d{1,2}:\d{2}/.test(entry.time)
      ? `${entry.date.slice(0, 10)}T${entry.time.slice(0, 5)}:00`
      : `${entry.date.slice(0, 10)}T12:00:00`;
    const t = Date.parse(iso);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

export function calculateCaffeineCurve(
  logs: any[],
  prefs: { bedtimeHour: number; caffeineHalfLifeHours: number },
  now: Date = new Date()
): { currentMg: number; bedtimeMg: number; decayCurve: CaffeineCurvePoint[] } {
  const halfLife = Math.max(2, Math.min(12, prefs.caffeineHalfLifeHours || 5.7));
  const bedtimeHour = Math.max(0, Math.min(23, prefs.bedtimeHour ?? 23));
  const nowMs = now.getTime();

  const currentHourFloat = now.getHours() + now.getMinutes() / 60;
  let hoursToBedtime = bedtimeHour - currentHourFloat;
  if (hoursToBedtime < 0) hoursToBedtime += 24;
  // Cap bedtime projection nicely if it's already very late/past midnight
  if (hoursToBedtime > 18) hoursToBedtime = 0;

  const evalAtOffset = (offsetHours: number): number => {
    let total = 0;
    const targetMs = nowMs + offsetHours * 3600000;
    for (const log of logs) {
      const entryMs = getEntryTimestampMs(log);
      if (entryMs === null) continue;
      const elapsedHours = (targetMs - entryMs) / 3600000;
      if (elapsedHours >= 0 && elapsedHours < 48) {
        const mg = Number(log.amount ?? log.mg ?? 0);
        if (Number.isFinite(mg) && mg > 0) {
          total += mg * Math.pow(0.5, elapsedHours / halfLife);
        }
      }
    }
    return Math.round(total);
  };

  const decayCurve: CaffeineCurvePoint[] = [];
  const bedtimeOffsetRounded = Math.round(hoursToBedtime);
  for (let h = 0; h <= 12; h++) {
    const dt = new Date(nowMs + h * 3600000);
    const label = `${String(dt.getHours()).padStart(2, '0')}:00`;
    decayCurve.push({
      hourOffset: h,
      clockLabel: label,
      mgRemaining: evalAtOffset(h),
      isBedtime: h === bedtimeOffsetRounded && hoursToBedtime <= 12,
    });
  }

  return {
    currentMg: evalAtOffset(0),
    bedtimeMg: evalAtOffset(hoursToBedtime),
    decayCurve,
  };
}

function detectActualDrugInteractions(
  pills: any[],
  pillLogs: any[],
  caffeine: any[],
  food: any[],
  today: string
): ActiveInteractionWarning[] {
  const warnings: ActiveInteractionWarning[] = [];

  // Collect names of pills/supplements logged today (or defined active pills)
  const pillNamesToday: string[] = [];
  for (const p of [...pills, ...pillLogs]) {
    const name = String(p?.name || p?.medication || p?.supplement || '').trim();
    if (!name) continue;
    const d = getEntryDate(p);
    if (!d || d === today) {
      pillNamesToday.push(name.toLowerCase());
    }
  }
  const hasCaffeineToday = caffeine.some((c) => getEntryDate(c) === today && Number(c?.amount ?? c?.mg ?? 0) > 0);
  const hasTeaOrCoffeeFood = food.some((f) => {
    if (getEntryDate(f) !== today) return false;
    const n = String(f?.name || f?.item || '').toLowerCase();
    return /\b(coffee|espresso|tea|matcha|caffeine)\b/.test(n);
  });
  const hasStimulantToday = hasCaffeineToday || hasTeaOrCoffeeFood;

  const hasIron = pillNamesToday.some((n) => /\b(iron|ferrous|ferritin|fe\b|demir|آهن|eisen|حديد)\b/.test(n));
  const hasCalcium = pillNamesToday.some((n) => /\b(calcium|ca\b|kalsiyum|کلسیم|kalzium|كالسيوم)\b/.test(n));
  const hasMagnesium = pillNamesToday.some((n) => /\b(magnesium|mg\b|magnezyum|منیزیم|مغنيسيوم)\b/.test(n));
  const hasThyroid = pillNamesToday.some((n) => /\b(levothyroxine|synthroid|thyroid|euthyrox|تیروئید)\b/.test(n));
  const hasZinc = pillNamesToday.some((n) => /\b(zinc|zn\b|çinko|روی|zink|زنك)\b/.test(n));

  if (hasIron && hasStimulantToday) {
    warnings.push({
      id: 'iron_caffeine',
      ruleKey: 'synergy.drug_rule_iron_coffee',
      fallbackText:
        'Iron + Coffee/Tea: Polyphenols inhibit non-heme iron absorption by up to 60%. Separate by 2 hours.',
      matchedItems: ['Iron', 'Caffeine'],
    });
  }

  if (hasCalcium && hasMagnesium) {
    warnings.push({
      id: 'calcium_magnesium',
      ruleKey: 'synergy.drug_rule_calcium_magnesium',
      fallbackText:
        'Calcium + Magnesium: High-dose calcium competes for intestinal absorption channels. Stagger doses.',
      matchedItems: ['Calcium', 'Magnesium'],
    });
  }

  if (hasThyroid && (hasStimulantToday || hasCalcium || hasIron)) {
    warnings.push({
      id: 'thyroid_timing',
      ruleKey: 'synergy.drug_rule_thyroid',
      fallbackText:
        'Thyroid Medication: Coffee, calcium, and iron reduce levothyroxine absorption. Wait 30–60 min (4h for iron/calcium).',
      matchedItems: ['Thyroid Med'],
    });
  }

  if (hasZinc && hasIron) {
    warnings.push({
      id: 'zinc_iron',
      ruleKey: 'synergy.drug_rule_zinc_iron',
      fallbackText:
        'Zinc + Iron: Compete for DMT1 intestinal transport when taken together. Separate doses by 2+ hours.',
      matchedItems: ['Zinc', 'Iron'],
    });
  }

  return warnings;
}

export function computePersonalCorrelations(data: SynergyInputData): PersonalCorrelation[] {
  const correlations: PersonalCorrelation[] = [];
  const sleep = data.sleep || [];
  const caffeine = data.caffeine || [];
  const water = data.water || [];
  const activity = data.activity || [];
  const glucose = data.glucose || [];

  // Map daily totals
  const sleepByDate = new Map<string, { duration: number; quality: number }>();
  for (const s of sleep) {
    const d = getEntryDate(s);
    if (d && Number(s.duration) > 0) {
      sleepByDate.set(d, { duration: Number(s.duration), quality: Number(s.quality ?? 0) });
    }
  }

  const cafByDate = new Map<string, number>();
  for (const c of caffeine) {
    const d = getEntryDate(c);
    if (!d) continue;
    cafByDate.set(d, (cafByDate.get(d) || 0) + Number(c.amount ?? c.mg ?? 0));
  }

  const waterByDate = new Map<string, number>();
  for (const w of water) {
    const d = getEntryDate(w);
    if (!d) continue;
    waterByDate.set(d, (waterByDate.get(d) || 0) + Number(w.amount ?? 0));
  }

  const activeByDate = new Map<string, number>();
  for (const a of activity) {
    const d = getEntryDate(a);
    if (!d) continue;
    activeByDate.set(d, (activeByDate.get(d) || 0) + Number(a.duration ?? 0));
  }

  const gluByDate = new Map<string, number[]>();
  for (const g of glucose) {
    const d = getEntryDate(g);
    if (!d || !Number(g.value)) continue;
    const arr = gluByDate.get(d) || [];
    arr.push(Number(g.value));
    gluByDate.set(d, arr);
  }

  // 1. Caffeine days vs Low/No Caffeine days -> Sleep Quality / Duration
  const highCafSleep: number[] = [];
  const lowCafSleep: number[] = [];
  for (const [d, s] of sleepByDate.entries()) {
    const caf = cafByDate.get(d) || 0;
    const metric = s.quality > 0 ? s.quality : s.duration * 12;
    if (caf >= 150) highCafSleep.push(metric);
    else lowCafSleep.push(metric);
  }
  if (highCafSleep.length >= 2 && lowCafSleep.length >= 2) {
    const avgHigh = highCafSleep.reduce((a, b) => a + b, 0) / highCafSleep.length;
    const avgLow = lowCafSleep.reduce((a, b) => a + b, 0) / lowCafSleep.length;
    const delta = Math.round(avgHigh - avgLow);
    correlations.push({
      id: 'caf_vs_sleep',
      metricA: 'caffeine',
      metricB: 'sleep',
      daysCompared: highCafSleep.length + lowCafSleep.length,
      direction: delta < -3 ? 'negative' : delta > 3 ? 'positive' : 'neutral',
      deltaValue: delta,
      deltaUnit: '%',
      summaryKey: 'synergy.corr_caffeine_sleep',
      fallbackSummary: `High caffeine days (≥150mg) correlate with ${delta >= 0 ? '+' : ''}${delta}% sleep quality vs low-caffeine days.`,
    });
  }

  // 2. Hydration (≥2000ml) vs Sleep Duration
  const highHydSleep: number[] = [];
  const lowHydSleep: number[] = [];
  for (const [d, s] of sleepByDate.entries()) {
    const w = waterByDate.get(d);
    if (w === undefined) continue;
    if (w >= 2000) highHydSleep.push(s.duration);
    else lowHydSleep.push(s.duration);
  }
  if (highHydSleep.length >= 2 && lowHydSleep.length >= 2) {
    const avgHigh = highHydSleep.reduce((a, b) => a + b, 0) / highHydSleep.length;
    const avgLow = lowHydSleep.reduce((a, b) => a + b, 0) / lowHydSleep.length;
    const delta = Number((avgHigh - avgLow).toFixed(1));
    correlations.push({
      id: 'water_vs_sleep',
      metricA: 'water',
      metricB: 'sleep',
      daysCompared: highHydSleep.length + lowHydSleep.length,
      direction: delta > 0.2 ? 'positive' : delta < -0.2 ? 'negative' : 'neutral',
      deltaValue: delta,
      deltaUnit: 'h',
      summaryKey: 'synergy.corr_water_sleep',
      fallbackSummary: `Days reaching ≥2L hydration average ${delta >= 0 ? '+' : ''}${delta}h sleep difference.`,
    });
  }

  // 3. Active Days (≥20m) vs Average Glucose
  const activeGlu: number[] = [];
  const restGlu: number[] = [];
  for (const [d, vals] of gluByDate.entries()) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    if ((activeByDate.get(d) || 0) >= 20) activeGlu.push(avg);
    else restGlu.push(avg);
  }
  if (activeGlu.length >= 2 && restGlu.length >= 2) {
    const avgAct = activeGlu.reduce((a, b) => a + b, 0) / activeGlu.length;
    const avgRest = restGlu.reduce((a, b) => a + b, 0) / restGlu.length;
    const delta = Math.round(avgAct - avgRest);
    correlations.push({
      id: 'activity_vs_glucose',
      metricA: 'activity',
      metricB: 'glucose',
      daysCompared: activeGlu.length + restGlu.length,
      direction: delta < -3 ? 'positive' : delta > 3 ? 'negative' : 'neutral',
      deltaValue: delta,
      deltaUnit: 'mg/dL',
      summaryKey: 'synergy.corr_activity_glucose',
      fallbackSummary: `Active days (≥20 min) average ${delta >= 0 ? '+' : ''}${delta} mg/dL glucose vs rest days.`,
    });
  }

  return correlations;
}

export function loadLocalSynergyInput(): SynergyInputData {
  if (typeof localStorage === 'undefined') return {};
  return {
    caffeine: safeJsonParse(localStorage.getItem('omni_caffeine'), []),
    water: safeJsonParse(localStorage.getItem('omni_water'), []),
    bp: safeJsonParse(localStorage.getItem('omni_bp'), []),
    glucose: safeJsonParse(localStorage.getItem('omni_glucose'), []),
    sleep: safeJsonParse(localStorage.getItem('omni_sleep'), []),
    activity: safeJsonParse(localStorage.getItem('omni_activity'), []),
    saltSugar: safeJsonParse(localStorage.getItem('omni_salt_sugar'), []),
    pills: safeJsonParse(localStorage.getItem('omni_pills'), []),
    pillLogs: safeJsonParse(localStorage.getItem('omni_pill_logs'), []),
    food: safeJsonParse(localStorage.getItem('omni_food'), []),
    weight: safeJsonParse(localStorage.getItem('omni_weight'), []),
    vision: safeJsonParse(localStorage.getItem('omni_vision'), []),
    hearingTests: safeJsonParse(localStorage.getItem('omni_hearing_tests'), []),
    hearingTinnitus: safeJsonParse(localStorage.getItem('omni_hearing_tinnitus'), []),
    dental: safeJsonParse(localStorage.getItem('omni_dental'), []),
    skinDaily: safeJsonParse(localStorage.getItem('omni_skin_daily'), []),
    skinWounds: safeJsonParse(localStorage.getItem('omni_skin_wounds'), []),
    nails: safeJsonParse(localStorage.getItem('omni_nails'), []),
    bladderUrination: safeJsonParse(localStorage.getItem('omni_bladder_urination'), []),
    bladderUTI: safeJsonParse(localStorage.getItem('omni_bladder_uti'), []),
    reproductiveCycles: safeJsonParse(localStorage.getItem('omni_reproductive_cycles'), []),
    liver: safeJsonParse(localStorage.getItem('omni_liver'), []),
    lungs: safeJsonParse(localStorage.getItem('omni_lungs'), []),
    spleen: safeJsonParse(localStorage.getItem('omni_spleen'), []),
    gallbladder: safeJsonParse(localStorage.getItem('omni_gallbladder'), []),
    smallIntestine: safeJsonParse(localStorage.getItem('omni_small_intestine'), []),
    largeIntestine: safeJsonParse(localStorage.getItem('omni_large_intestine'), []),
  };
}

export function computeSynergyReport(
  injectedData?: SynergyInputData,
  injectedPrefs?: Partial<SynergyPrefs>
): FullBodySynergyReport {
  const data = injectedData ?? loadLocalSynergyInput();
  const basePrefs = getUserPrefs();
  const prefs: SynergyPrefs = {
    bedtimeHour: injectedPrefs?.bedtimeHour ?? basePrefs.bedtimeHour,
    caffeineHalfLifeHours: injectedPrefs?.caffeineHalfLifeHours ?? basePrefs.caffeineHalfLifeHours,
    glucoseUnit: injectedPrefs?.glucoseUnit ?? basePrefs.glucoseUnit,
  };
  const now = data.now ?? new Date();
  const today = data.todayDate ?? getTodayLocalDate();

  const insights: SynergyInsight[] = [];
  const caffeineLogs = data.caffeine || [];
  const waterLogs = data.water || [];
  const bpReadings = data.bp || [];
  const glucoseReadings = data.glucose || [];
  const sleepLogs = data.sleep || [];
  const activityLogs = data.activity || [];
  const saltLogs = data.saltSugar || [];

  // Coverage tracking (honest score — no fake 95 when completely empty!)
  const hasCaffeine = caffeineLogs.length > 0;
  const hasWaterToday = waterLogs.some((e) => getEntryDate(e) === today);
  const hasBP = bpReadings.length > 0;
  const hasGlucose = glucoseReadings.length > 0;
  const hasSleep = sleepLogs.length > 0;
  const hasActivity = activityLogs.length > 0;

  const coverageChecks = [hasWaterToday, hasBP, hasGlucose, hasSleep, hasActivity];
  const dataCoverageCount = coverageChecks.filter(Boolean).length;
  const hasAnyData =
    dataCoverageCount > 0 ||
    hasCaffeine ||
    saltLogs.length > 0 ||
    (data.pills?.length || 0) > 0 ||
    (data.food?.length || 0) > 0;

  let score = 100;

  // 1. Caffeine & Brain/Heart Synergy
  const caf = calculateCaffeineCurve(caffeineLogs, prefs, now);
  if (caf.bedtimeMg > 50) {
    const impact = caf.bedtimeMg > 100 ? -15 : -10;
    score += impact;
    insights.push({
      id: 'caffeine_sleep_cascade',
      category: caf.bedtimeMg > 100 ? 'critical' : 'warning',
      title: 'High Circulating Caffeine at Bedtime',
      description: `Projected ~${caf.bedtimeMg}mg active caffeine at ${String(prefs.bedtimeHour).padStart(2, '0')}:00 may delay slow-wave sleep.`,
      primaryOrgan: 'brain',
      secondaryOrgan: 'heart',
      actionableStep: 'Hydrate and switch to non-caffeinated drinks to support clearance before bedtime.',
      scoreImpact: impact,
      params: {
        mg: caf.bedtimeMg,
        bedtime: `${String(prefs.bedtimeHour).padStart(2, '0')}:00`,
      },
    });
  }

  // 2. Hydration vs Kidney & Brain (strictly today's logs)
  const waterTotal = waterLogs
    .filter((e) => getEntryDate(e) === today)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  if (hasWaterToday && waterTotal < 1200) {
    score -= 8;
    insights.push({
      id: 'hydration_strain',
      category: 'warning',
      title: 'Low Daily Hydration Intake',
      description: `Today's logged intake (${waterTotal}ml) is below the 1,200ml baseline threshold.`,
      primaryOrgan: 'kidneys',
      secondaryOrgan: 'brain',
      actionableStep: 'Drink 500ml of water and keep electrolytes balanced.',
      scoreImpact: -8,
      params: { water: waterTotal },
    });
  }

  // 3. Blood Pressure & Today's Salt Interaction
  const saltLoggedToday = saltLogs.some(
    (item) =>
      getEntryDate(item) === today &&
      (item.type === 'salt' || item.sodium) &&
      (item.level === 'high' || Number(item.amount) >= 2000)
  );

  if (hasBP) {
    const last = bpReadings[0];
    const sys = Number(last.systolic || 0);
    const dia = Number(last.diastolic || 0);
    const map = Math.round((2 * dia + sys) / 3);

    if (sys >= 140 || dia >= 90) {
      score -= 18;
      insights.push({
        id: 'vascular_sodium_strain',
        category: 'critical',
        title: 'Elevated Blood Pressure Strain',
        description: `Latest reading ${sys}/${dia} mmHg (MAP ${map} mmHg)${saltLoggedToday ? ' alongside high sodium logged today' : ''}.`,
        primaryOrgan: 'heart',
        secondaryOrgan: 'kidneys',
        actionableStep: 'Rest quietly for 5 minutes, re-measure BP, avoid excess sodium, and discuss persistent elevations with a clinician.',
        scoreImpact: -18,
        params: { bp: `${sys}/${dia}`, map },
      });
    } else if (sys >= 130 || dia >= 85 || (saltLoggedToday && map > 95)) {
      score -= 10;
      insights.push({
        id: 'vascular_sodium_strain',
        category: 'warning',
        title: 'Vascular & Sodium Load Notice',
        description: `Latest reading ${sys}/${dia} mmHg (MAP ${map} mmHg)${saltLoggedToday ? ' with high sodium intake today' : ''}.`,
        primaryOrgan: 'heart',
        secondaryOrgan: 'kidneys',
        actionableStep: 'Prioritize potassium-rich foods, hydration, and 5–10 minutes of slow paced breathing.',
        scoreImpact: -10,
        params: { bp: `${sys}/${dia}`, map },
      });
    }
  }

  // 4. Glucose & Pancreas Stability (NO fake fallback 95!)
  const glucoseVal = hasGlucose ? Number(glucoseReadings[0].value) : null;
  if (glucoseVal !== null && glucoseVal > 140) {
    score -= 12;
    insights.push({
      id: 'glucose_pancreas_spike',
      category: glucoseVal > 180 ? 'critical' : 'warning',
      title: 'Elevated Blood Glucose Reading',
      description: `Latest reading at ${formatGlucose(glucoseVal, prefs.glucoseUnit)} ${prefs.glucoseUnit} indicates increased glycemic load.`,
      primaryOrgan: 'pancreas',
      secondaryOrgan: 'liver',
      actionableStep: 'Consider a light 15-minute walk and hydrate with plain water.',
      scoreImpact: -12,
      params: { glucose: `${formatGlucose(glucoseVal, prefs.glucoseUnit)} ${prefs.glucoseUnit}` },
    });
  } else if (glucoseVal !== null && glucoseVal < 70) {
    score -= 18;
    insights.push({
      id: 'glucose_low_alert',
      category: 'critical',
      title: 'Low Blood Glucose Alert',
      description: `Latest reading at ${formatGlucose(glucoseVal, prefs.glucoseUnit)} ${prefs.glucoseUnit} is below 70 mg/dL.`,
      primaryOrgan: 'pancreas',
      secondaryOrgan: 'brain',
      actionableStep: 'Check symptoms and follow standard fast-acting carbohydrate protocol if symptomatic.',
      scoreImpact: -18,
      params: { glucose: `${formatGlucose(glucoseVal, prefs.glucoseUnit)} ${prefs.glucoseUnit}` },
    });
  }

  // 5. Sleep Recovery Deficit
  const lastSleep = hasSleep ? sleepLogs[0] : null;
  if (lastSleep && Number(lastSleep.duration) < 6) {
    score -= 10;
    insights.push({
      id: 'sleep_recovery_deficit',
      category: 'warning',
      title: 'Sleep Recovery Deficit',
      description: `Last logged sleep was ${lastSleep.duration}h, below the 7–9h restorative baseline.`,
      primaryOrgan: 'brain',
      secondaryOrgan: 'muscles',
      actionableStep: 'Reduce afternoon caffeine and aim for an earlier wind-down window tonight.',
      scoreImpact: -10,
      params: { hours: lastSleep.duration },
    });
  }

  // 6. Real drug/nutrient interaction detection from logged items
  const activeInteractions = detectActualDrugInteractions(
    data.pills || [],
    data.pillLogs || [],
    caffeineLogs,
    data.food || [],
    today
  );

  // 7. Personal Correlations
  const correlations = computePersonalCorrelations(data);

  // 8. Complete Organ Load Map (20 organs)
  const bpLast = hasBP ? bpReadings[0] : null;
  const bpStatus: 'green' | 'yellow' | 'red' = !bpLast
    ? 'green'
    : bpLast.systolic >= 140 || bpLast.diastolic >= 90
    ? 'red'
    : bpLast.systolic >= 130 || bpLast.diastolic >= 85
    ? 'yellow'
    : 'green';
  const gluStatus: 'green' | 'yellow' | 'red' =
    glucoseVal === null
      ? 'green'
      : glucoseVal < 70 || glucoseVal > 180
      ? 'red'
      : glucoseVal > 140
      ? 'yellow'
      : 'green';
  const waterStatus: 'green' | 'yellow' | 'red' = !hasWaterToday
    ? 'green'
    : waterTotal >= 2000
    ? 'green'
    : waterTotal >= 1200
    ? 'yellow'
    : 'red';
  const brainStatus: 'green' | 'yellow' | 'red' =
    caf.bedtimeMg > 100 || (lastSleep && lastSleep.duration < 5.5)
      ? 'red'
      : caf.bedtimeMg > 50 || (lastSleep && lastSleep.duration < 6.5)
      ? 'yellow'
      : 'green';

  const makeOrgan = (hasData: boolean, status: 'green' | 'yellow' | 'red' = 'green', strain: number = 15) => ({
    hasData,
    status,
    strainPercent: hasData ? strain : 0,
  });

  const organLoadMap: FullBodySynergyReport['organLoadMap'] = {
    heart: makeOrgan(hasBP, bpStatus, bpStatus === 'red' ? 85 : bpStatus === 'yellow' ? 62 : 22),
    pancreas: makeOrgan(hasGlucose, gluStatus, gluStatus === 'red' ? 85 : gluStatus === 'yellow' ? 60 : 20),
    kidneys: makeOrgan(hasWaterToday, waterStatus, waterStatus === 'red' ? 75 : waterStatus === 'yellow' ? 50 : 18),
    brain: makeOrgan(hasSleep || hasCaffeine, brainStatus, brainStatus === 'red' ? 82 : brainStatus === 'yellow' ? 58 : 20),
    stomach: makeOrgan((data.food?.length || 0) > 0, 'green', 22),
    muscles: makeOrgan(hasActivity, 'green', 20),
    bones: makeOrgan((data.weight?.length || 0) > 0, 'green', 18),
    eyes: makeOrgan((data.vision?.length || 0) > 0, 'green', 16),
    ears: makeOrgan(
      (data.hearingTests?.length || 0) > 0 || (data.hearingTinnitus?.length || 0) > 0,
      (data.hearingTinnitus?.length || 0) > 0 ? 'yellow' : 'green',
      (data.hearingTinnitus?.length || 0) > 0 ? 45 : 15
    ),
    teeth: makeOrgan((data.dental?.length || 0) > 0, 'green', 15),
    skin: makeOrgan(
      (data.skinDaily?.length || 0) > 0 || (data.skinWounds?.length || 0) > 0,
      (data.skinWounds?.length || 0) > 0 ? 'yellow' : 'green',
      (data.skinWounds?.length || 0) > 0 ? 48 : 15
    ),
    nails: makeOrgan((data.nails?.length || 0) > 0, 'green', 15),
    bladder: makeOrgan(
      (data.bladderUrination?.length || 0) > 0 || (data.bladderUTI?.length || 0) > 0,
      (data.bladderUTI?.length || 0) > 0 ? 'yellow' : 'green',
      (data.bladderUTI?.length || 0) > 0 ? 55 : 15
    ),
    reproductive: makeOrgan((data.reproductiveCycles?.length || 0) > 0, 'green', 15),
    liver: makeOrgan((data.liver?.length || 0) > 0, 'green', 18),
    lungs: makeOrgan((data.lungs?.length || 0) > 0, 'green', 16),
    spleen: makeOrgan((data.spleen?.length || 0) > 0, 'green', 15),
    gallbladder: makeOrgan((data.gallbladder?.length || 0) > 0, 'green', 15),
    small_intestine: makeOrgan((data.smallIntestine?.length || 0) > 0, 'green', 16),
    large_intestine: makeOrgan((data.largeIntestine?.length || 0) > 0, 'green', 16),
  };

  return {
    overallSynergyScore: hasAnyData ? Math.max(25, Math.min(100, score)) : null,
    dataCoverageCount,
    dataCoverageTotal: coverageChecks.length,
    hasAnyData,
    insights,
    correlations,
    pharmacokinetics: {
      circulatingCaffeineMg: caf.currentMg,
      bedtimeProjectedCaffeineMg: caf.bedtimeMg,
      halfLifeHours: prefs.caffeineHalfLifeHours,
      bedtimeHour: prefs.bedtimeHour,
      caffeineWarning: caf.bedtimeMg > 50,
      decayCurve: caf.decayCurve,
      activeDrugInteractions: activeInteractions,
    },
    organLoadMap,
  };
}
