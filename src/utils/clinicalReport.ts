import JSZip from 'jszip';
import type { OmniData } from './dataManager';
import { formatGlucose, formatWater, formatWeight, getTodayLocalDate, getUserPrefs } from './omniStore';

type TFunction = (key: string, options?: Record<string, unknown>) => string;

export interface ClinicalReportOptions {
  selectedTrackers: string[];
  dateRange?: { from: string; to: string };
  userName?: string;
  isRTL?: boolean;
  t?: TFunction;
}

interface ReportField {
  field: string;
  label: string;
  entries: Record<string, any>[];
}

interface ReportSection {
  id: string;
  label: string;
  fields: ReportField[];
}

interface ReportModel {
  meta: Record<string, string>;
  summary: string[][];
  summaryEmpty: boolean;
  sections: ReportSection[];
}

export const CLINICAL_REPORT_GROUPS: { id: string; labelKey: string; fallback: string; fields: string[] }[] = [
  { id: 'glucose', labelKey: 'glucose.title', fallback: 'Glucose', fields: ['glucose'] },
  { id: 'bloodPressure', labelKey: 'blood_pressure.title', fallback: 'Blood Pressure', fields: ['bloodPressure'] },
  { id: 'water', labelKey: 'water.title', fallback: 'Water', fields: ['water'] },
  { id: 'food', labelKey: 'food.title', fallback: 'Food', fields: ['food', 'customFoods'] },
  { id: 'sleep', labelKey: 'sleep.title', fallback: 'Sleep', fields: ['sleep'] },
  { id: 'activity', labelKey: 'activity.title', fallback: 'Activity', fields: ['activity'] },
  { id: 'weight', labelKey: 'weight.title', fallback: 'Weight', fields: ['weight'] },
  { id: 'habits', labelKey: 'habits.title', fallback: 'Habits', fields: ['habits', 'customHabits'] },
  { id: 'dental', labelKey: 'dental.title', fallback: 'Dental', fields: ['dental'] },
  { id: 'vision', labelKey: 'vision.title', fallback: 'Vision', fields: ['vision', 'visionExams'] },
  { id: 'hearing', labelKey: 'hearing.title', fallback: 'Hearing', fields: ['hearingTests', 'hearingTinnitus', 'hearingNoise'] },
  { id: 'skin', labelKey: 'skin.title', fallback: 'Skin', fields: ['skinWounds', 'skinDaily'] },
  { id: 'reproductive', labelKey: 'reproductive.title', fallback: 'Reproductive Health', fields: ['reproductiveCycles', 'reproductiveSexual'] },
  { id: 'bladder', labelKey: 'organs.bladder', fallback: 'Bladder', fields: ['bladderUrination', 'bladderUTI'] },
  { id: 'nails', labelKey: 'nails.title', fallback: 'Nails', fields: ['nails', 'nailsFungal'] },
  { id: 'liver', labelKey: 'liver.title', fallback: 'Liver', fields: ['liver'] },
  { id: 'intestines', labelKey: 'intestines.title', fallback: 'Intestines', fields: ['intestines'] },
  { id: 'lungs', labelKey: 'organs.lungs', fallback: 'Lungs', fields: ['lungs'] },
  { id: 'spleen', labelKey: 'organs.spleen', fallback: 'Spleen', fields: ['spleen'] },
  { id: 'gallbladder', labelKey: 'organs.gallbladder', fallback: 'Gallbladder', fields: ['gallbladder'] },
  { id: 'smallIntestine', labelKey: 'small_intestine.title', fallback: 'Small Intestine', fields: ['smallIntestine'] },
  { id: 'largeIntestine', labelKey: 'large_intestine.title', fallback: 'Large Intestine', fields: ['largeIntestine'] },
  { id: 'appointments', labelKey: 'doctor.title', fallback: 'Doctor Appointments', fields: ['appointments'] },
  { id: 'insulinSites', labelKey: 'insulin.title', fallback: 'Insulin Sites', fields: ['insulinSites'] },
  { id: 'footDiary', labelKey: 'foot.title', fallback: 'Foot Diary', fields: ['footDiary'] },
  { id: 'labResults', labelKey: 'lab.title', fallback: 'Lab Results', fields: ['labResults'] },
  { id: 'pills', labelKey: 'pill.title', fallback: 'Pills', fields: ['pills', 'pillLogs'] },
  { id: 'meditationSessions', labelKey: 'stress.title', fallback: 'Stress', fields: ['meditationSessions'] },
  { id: 'barbershop', labelKey: 'barber.title', fallback: 'Barbershop', fields: ['barbershop'] },
  { id: 'boneCracking', labelKey: 'smart_tools.bone_cracking', fallback: 'Bone Cracking', fields: ['boneCracking'] },
  { id: 'caffeine', labelKey: 'caffeine.title', fallback: 'Caffeine', fields: ['caffeine'] },
  { id: 'forgetfulness', labelKey: 'forgetfulness.title', fallback: 'Forgetfulness', fields: ['forgetfulness'] },
  { id: 'growth', labelKey: 'growth.title', fallback: 'Growth', fields: ['growthReadings', 'growthWritings', 'growthFunActivities', 'growthSocialInteractions'] },
  { id: 'hair', labelKey: 'hair.title', fallback: 'Hair', fields: ['hair'] },
  { id: 'handGesture', labelKey: 'hand.title', fallback: 'Hand Therapy', fields: ['handGesture'] },
  { id: 'hygiene', labelKey: 'hygiene.title', fallback: 'Hygiene', fields: ['hygiene'] },
  { id: 'saltSugar', labelKey: 'salt_sugar.title', fallback: 'Salt & Sugar', fields: ['saltSugar'] },
  { id: 'voiceRecordings', labelKey: 'voice.title', fallback: 'Voice', fields: ['voiceCommands'] },
];

const FIELD_LABEL_KEYS: Record<string, [string, string]> = {
  glucose: ['glucose.title', 'Glucose'],
  bloodPressure: ['blood_pressure.title', 'Blood Pressure'],
  water: ['water.title', 'Water'],
  food: ['food.title', 'Food'],
  customFoods: ['food.title', 'Food'],
  sleep: ['sleep.title', 'Sleep'],
  activity: ['activity.title', 'Activity'],
  weight: ['weight.title', 'Weight'],
  habits: ['habits.title', 'Habits'],
  customHabits: ['habits.title', 'Habits'],
  dental: ['dental.title', 'Dental'],
  vision: ['vision.title', 'Vision'],
  visionExams: ['vision.title', 'Vision'],
  hearingTests: ['hearing.title', 'Hearing'],
  hearingTinnitus: ['hearing.title', 'Hearing'],
  hearingNoise: ['hearing.title', 'Hearing'],
  skinWounds: ['skin.title', 'Skin'],
  skinDaily: ['skin.title', 'Skin'],
  reproductiveCycles: ['reproductive.title', 'Reproductive Health'],
  reproductiveSexual: ['reproductive.title', 'Reproductive Health'],
  bladderUrination: ['organs.bladder', 'Bladder'],
  bladderUTI: ['organs.bladder', 'Bladder'],
  nails: ['nails.title', 'Nails'],
  nailsFungal: ['nails.title', 'Nails'],
  liver: ['liver.title', 'Liver'],
  intestines: ['intestines.title', 'Intestines'],
  lungs: ['organs.lungs', 'Lungs'],
  spleen: ['organs.spleen', 'Spleen'],
  gallbladder: ['organs.gallbladder', 'Gallbladder'],
  smallIntestine: ['small_intestine.title', 'Small Intestine'],
  largeIntestine: ['large_intestine.title', 'Large Intestine'],
  appointments: ['doctor.title', 'Doctor Appointments'],
  insulinSites: ['insulin.title', 'Insulin Sites'],
  footDiary: ['foot.title', 'Foot Diary'],
  labResults: ['lab.title', 'Lab Results'],
  pills: ['pill.title', 'Pills'],
  pillLogs: ['pill.title', 'Pills'],
  meditationSessions: ['stress.title', 'Stress'],
  barbershop: ['barber.title', 'Barbershop'],
  boneCracking: ['smart_tools.bone_cracking', 'Bone Cracking'],
  caffeine: ['caffeine.title', 'Caffeine'],
  forgetfulness: ['forgetfulness.title', 'Forgetfulness'],
  growthReadings: ['growth.title', 'Growth'],
  growthWritings: ['growth.title', 'Growth'],
  growthFunActivities: ['growth.title', 'Growth'],
  growthSocialInteractions: ['growth.title', 'Growth'],
  hair: ['hair.title', 'Hair'],
  handGesture: ['hand.title', 'Hand Therapy'],
  hygiene: ['hygiene.title', 'Hygiene'],
  saltSugar: ['salt_sugar.title', 'Salt & Sugar'],
  voiceCommands: ['voice.title', 'Voice'],
};

function tr(t: TFunction | undefined, key: string, fallback: string): string {
  if (!t) return fallback;
  const val = t(key, { defaultValue: fallback });
  return typeof val === 'string' && val && val !== key ? val : fallback;
}

function humanize(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function fieldLabel(t: TFunction | undefined, field: string): string {
  const pair = FIELD_LABEL_KEYS[field];
  return pair ? tr(t, pair[0], pair[1]) : humanize(field);
}

function fmtValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  if (Array.isArray(v)) return v.map((x) => fmtValue(x)).join(', ');
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, val]) => `${humanize(k)}: ${fmtValue(val)}`)
      .join(', ');
  }
  return String(v).replace(/\s+/g, ' ').trim();
}

const SKIP_KEYS = new Set(['id', 'updatedAt', 'timestamp', 'createdAt', 'deletedAt', 'date', 'time']);

export function entryDetails(entry: Record<string, any>): string {
  const parts: string[] = [];
  Object.entries(entry).forEach(([key, value]) => {
    if (SKIP_KEYS.has(key)) return;
    if (value === null || value === undefined) return;
    if (typeof value === 'string' && !value.trim()) return;
    parts.push(`${humanize(key)}: ${fmtValue(value)}`);
  });
  return parts.length ? parts.join(' | ') : '-';
}

function entryDate(entry: Record<string, any>): string {
  const raw = typeof entry.date === 'string' ? entry.date : typeof entry.timestamp === 'string' ? entry.timestamp : '';
  return raw ? raw.slice(0, 16).replace('T', ' ') : '';
}

function entryTime(entry: Record<string, any>): string {
  if (typeof entry.time === 'string' && /^\d{1,2}:\d{2}/.test(entry.time)) return entry.time.slice(0, 5).padStart(5, '0');
  if (typeof entry.timestamp === 'string') {
    const d = new Date(entry.timestamp);
    if (!Number.isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  return '';
}

function filterAndSort(entries: any[], options: ClinicalReportOptions): Record<string, any>[] {
  if (!Array.isArray(entries)) return [];
  const { from, to } = options.dateRange || { from: '', to: '' };
  return entries
    .filter((item) => {
      if (!item || typeof item !== 'object') return false;
      if (!from && !to) return true;
      const d = entryDate(item).slice(0, 10);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    })
    .sort((a, b) => {
      const ta = Date.parse(String(a.timestamp || a.date || '')) || 0;
      const tb = Date.parse(String(b.timestamp || b.date || '')) || 0;
      return tb - ta;
    });
}

function buildModel(data: OmniData, options: ClinicalReportOptions): ReportModel {
  const t = options.t;
  const d = data as unknown as Record<string, any>;
  const prefs = getUserPrefs();
  const today = getTodayLocalDate();
  const from = options.dateRange?.from?.trim() || '';
  const to = options.dateRange?.to?.trim() || '';
  const user = (options.userName || data.userName || '').trim() || tr(t, 'common.user', 'Omni User');
  const period = !from && !to ? tr(t, 'export_doc.all_time', 'All Time') : `${from || '...'} to ${to || '...'}`;
  const meta: Record<string, string> = {
    title: tr(t, 'export_doc.title', 'OMNI CLINICAL HEALTH DOSSIER'),
    patient: tr(t, 'export_doc.patient', 'Patient / User'),
    user,
    generated: tr(t, 'export_doc.generated', 'Generated'),
    generatedAt: new Date().toLocaleString(),
    periodLabel: tr(t, 'export_doc.period', 'Reporting Period'),
    period,
    summary: tr(t, 'export_doc.summary', 'Executive Vitals Summary'),
    system: tr(t, 'export_doc.system', 'System'),
    biomarker: tr(t, 'export_doc.biomarker', 'Biomarker'),
    reading: tr(t, 'export_doc.reading', 'Latest Reading'),
    benchmark: tr(t, 'export_doc.benchmark', 'Benchmark'),
    date: tr(t, 'export_doc.date', 'Date'),
    time: tr(t, 'export_doc.time', 'Time'),
    details: tr(t, 'export_doc.details', 'Details'),
    entries: tr(t, 'export_doc.entries', 'entries'),
    noEntries: tr(t, 'export_doc.no_entries', 'No records in this report.'),
    confidential: tr(t, 'export_doc.confidential', 'Private health record. For informational purposes only. Always consult a healthcare professional.'),
  };

  const summary: string[][] = [];
  const bp = filterAndSort(d.bloodPressure || [], options);
  if (bp.length) {
    const last = bp[0];
    const map = Math.round((2 * Number(last.diastolic || 0) + Number(last.systolic || 0)) / 3);
    summary.push([
      tr(t, 'organs.heart', 'Heart'),
      tr(t, 'blood_pressure.title', 'Blood Pressure'),
      `${last.systolic}/${last.diastolic} mmHg (MAP ${map})`,
      '< 120/80 mmHg',
    ]);
  }
  const glu = filterAndSort(d.glucose || [], options);
  if (glu.length) {
    const last = glu[0];
    summary.push([
      tr(t, 'organs.pancreas', 'Pancreas'),
      tr(t, 'glucose.title', 'Blood Glucose'),
      `${formatGlucose(Number(last.value || 0), prefs.glucoseUnit)} ${prefs.glucoseUnit}`,
      prefs.glucoseUnit === 'mmol/L' ? '3.9-5.5 mmol/L' : '70-99 mg/dL',
    ]);
  }
  const water = filterAndSort(d.water || [], options);
  if (water.length) {
    const total = water.filter((w) => String(w.date || '').slice(0, 10) === today).reduce((sum, w) => sum + (Number(w.amount || 0) || 0), 0);
    const fmt = formatWater(total, prefs.unitSystem);
    summary.push([
      tr(t, 'organs.kidneys', 'Kidneys'),
      tr(t, 'dashboard.water', 'Water'),
      `${fmt.value} ${fmt.unit}`,
      prefs.unitSystem === 'imperial' ? '85 fl oz' : '2.5 L',
    ]);
  }
  const sleep = filterAndSort(d.sleep || [], options);
  if (sleep.length) {
    const last = sleep[0];
    summary.push([
      tr(t, 'organs.brain', 'Brain'),
      tr(t, 'dashboard.sleep', 'Sleep'),
      `${last.duration} h (${last.quality ?? '-'}%)`,
      '7.0-9.0 h',
    ]);
  }
  const weight = filterAndSort(d.weight || [], options);
  if (weight.length) {
    const last = weight[0];
    const fmt = formatWeight(Number(last.weight || 0), prefs.unitSystem);
    summary.push([
      tr(t, 'organs.bones', 'Bones'),
      tr(t, 'weight.title', 'Weight'),
      `${fmt.value} ${fmt.unit}`,
      last.bmi ? `BMI ${last.bmi}` : '-',
    ]);
  }
  const caffeine = filterAndSort(d.caffeine || [], options);
  if (caffeine.length) {
    const last = caffeine[0];
    summary.push([
      tr(t, 'caffeine.title', 'Caffeine'),
      tr(t, 'caffeine.title', 'Caffeine'),
      `${last.amount ?? last.mg ?? 0} mg`,
      '< 400 mg/day',
    ]);
  }

  const sections: ReportSection[] = [];
  for (const group of CLINICAL_REPORT_GROUPS) {
    const selected =
      options.selectedTrackers.includes(group.id) || group.fields.some((f) => options.selectedTrackers.includes(f));
    if (!selected) continue;
    const fields: ReportField[] = [];
    for (const field of group.fields) {
      const entries = filterAndSort(d[field] || [], options);
      if (!entries.length) continue;
      fields.push({ field, label: fieldLabel(t, field), entries });
    }
    if (fields.length) {
      sections.push({ id: group.id, label: tr(t, group.labelKey, group.fallback), fields });
    }
  }
  return { meta, summary, summaryEmpty: summary.length === 0, sections };
}

function mdCell(v: unknown): string {
  return String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

export function buildClinicalMarkdown(data: OmniData, options: ClinicalReportOptions): string {
  const m = buildModel(data, options);
  let md = `# ${m.meta.title}\n\n`;
  md += `| | |\n| :--- | :--- |\n`;
  md += `| **${m.meta.patient}** | ${mdCell(m.meta.user)} |\n`;
  md += `| **${m.meta.generated}** | ${m.meta.generatedAt} |\n`;
  md += `| **${m.meta.periodLabel}** | ${mdCell(m.meta.period)} |\n\n`;
  md += `## ${m.meta.summary}\n\n`;
  if (m.summaryEmpty) {
    md += `${m.meta.noEntries}\n`;
  } else {
    md += `| ${m.meta.system} | ${m.meta.biomarker} | ${m.meta.reading} | ${m.meta.benchmark} |\n| :--- | :--- | :--- | :--- |\n`;
    m.summary.forEach((row) => {
      md += `| ${row.map(mdCell).join(' | ')} |\n`;
    });
  }
  md += '\n';
  if (!m.sections.length) md += `${m.meta.noEntries}\n`;
  for (const section of m.sections) {
    md += `## ${section.label}\n\n`;
    for (const field of section.fields) {
      md += `### ${field.label} (${field.entries.length})\n\n`;
      md += `| ${m.meta.date} | ${m.meta.time} | ${m.meta.details} |\n| :--- | :--- | :--- |\n`;
      field.entries.forEach((entry) => {
        md += `| ${mdCell(entryDate(entry))} | ${mdCell(entryTime(entry))} | ${mdCell(entryDetails(entry))} |\n`;
      });
      md += '\n';
    }
  }
  md += `---\n\n_${m.meta.confidential}_\n`;
  return md;
}

export function buildClinicalText(data: OmniData, options: ClinicalReportOptions): string {
  const m = buildModel(data, options);
  const out: string[] = [];
  out.push(`OMNI - ${m.meta.title}`);
  out.push(`${m.meta.patient}: ${m.meta.user}`);
  out.push(`${m.meta.generated}: ${m.meta.generatedAt}`);
  out.push(`${m.meta.periodLabel}: ${m.meta.period}`);
  out.push('');
  out.push(`=== ${m.meta.summary} ===`);
  if (m.summaryEmpty) out.push(m.meta.noEntries);
  m.summary.forEach((row) => out.push(`  ${row.join(' | ')}`));
  out.push('');
  if (!m.sections.length) out.push(m.meta.noEntries);
  for (const section of m.sections) {
    out.push(`=== ${section.label} ===`);
    for (const field of section.fields) {
      out.push(`  ${field.label} (${field.entries.length})`);
      field.entries.forEach((entry) => {
        out.push(`    ${entryDate(entry)} ${entryTime(entry)}  ${entryDetails(entry)}`);
      });
    }
    out.push('');
  }
  out.push(m.meta.confidential);
  return out.join('\n');
}

/**
 * Full print-ready clinical dossier HTML. Includes every selected tracker,
 * every entry, and both date and time columns. Used by the doctor dossier
 * print button and the PDF export flow.
 */
export function buildClinicalPrintHtml(
  data: OmniData,
  options: ClinicalReportOptions,
  containerId: string = 'omni-print-dossier-container'
): string {
  const m = buildModel(data, options);
  const esc = (v: unknown): string =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const dir = options.isRTL ? 'rtl' : 'ltr';
  const align = options.isRTL ? 'right' : 'left';

  const summaryHtml = m.summaryEmpty
    ? `<p>${esc(m.meta.noEntries)}</p>`
    : `<table><thead><tr><th>${esc(m.meta.system)}</th><th>${esc(m.meta.biomarker)}</th><th>${esc(m.meta.reading)}</th><th>${esc(m.meta.benchmark)}</th></tr></thead><tbody>${m.summary
        .map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`;

  const sectionsHtml = m.sections.length
    ? m.sections
        .map(
          (section) => `<section><h2>${esc(section.label)}</h2>${section.fields
            .map(
              (field) => `<h3>${esc(field.label)} (${field.entries.length})</h3><table><thead><tr><th style="width:14%">${esc(
                m.meta.date
              )}</th><th style="width:10%">${esc(m.meta.time)}</th><th>${esc(m.meta.details)}</th></tr></thead><tbody>${field.entries
                .map(
                  (entry) => `<tr><td>${esc(entryDate(entry))}</td><td>${esc(entryTime(entry))}</td><td>${esc(
                    entryDetails(entry)
                  )}</td></tr>`
                )
                .join('')}</tbody></table>`
            )
            .join('')}</section>`
        )
        .join('')
    : `<p>${esc(m.meta.noEntries)}</p>`;

  return `<style>
    @media screen { #${containerId} { display: none; } }
    @media print {
      body > *:not(#${containerId}) { display: none !important; }
      #${containerId} {
        display: block !important;
        direction: ${dir};
        position: absolute;
        inset: 0;
        width: 100%;
        padding: 16mm;
        background: #fff;
        color: #111;
        font-family: 'Segoe UI', 'Estedad', 'Noto Sans SC', 'Noto Sans KR', 'Noto Sans JP', Arial, sans-serif;
        font-size: 9.5pt;
        line-height: 1.45;
      }
      #${containerId} h1 { font-size: 18pt; margin: 0 0 4px; font-weight: 800; text-align: ${align}; }
      #${containerId} h2 { font-size: 13pt; margin: 18px 0 6px; padding-bottom: 4px; border-bottom: 1.5px solid #333; }
      #${containerId} h3 { font-size: 11pt; margin: 12px 0 4px; }
      #${containerId} .dossier-meta { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; border-bottom: 2px solid #222; padding-bottom: 10px; margin-bottom: 12px; }
      #${containerId} .dossier-meta div { font-size: 9pt; }
      #${containerId} table { width: 100%; border-collapse: collapse; margin: 6px 0 14px; font-size: 8.5pt; }
      #${containerId} th, #${containerId} td { border: 1px solid #999; padding: 5px 7px; text-align: ${align}; vertical-align: top; word-break: break-word; }
      #${containerId} th { background: #efefef; font-weight: 700; }
      #${containerId} tr { page-break-inside: avoid; }
      #${containerId} .dossier-footer { margin-top: 20px; border-top: 1px solid #777; padding-top: 8px; font-size: 8pt; color: #555; }
    }
  </style>
  <div class="omni-dossier" dir="${dir}">
    <h1>${esc(m.meta.title)}</h1>
    <div class="dossier-meta">
      <div><strong>${esc(m.meta.patient)}:</strong> ${esc(m.meta.user)}</div>
      <div><strong>${esc(m.meta.generated)}:</strong> ${esc(m.meta.generatedAt)}</div>
      <div><strong>${esc(m.meta.periodLabel)}:</strong> ${esc(m.meta.period)}</div>
    </div>
    <h2>${esc(m.meta.summary)}</h2>
    ${summaryHtml}
    ${sectionsHtml}
    <div class="dossier-footer">${esc(m.meta.confidential)}</div>
  </div>`;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildClinicalCsv(data: OmniData, options: ClinicalReportOptions): string {
  const m = buildModel(data, options);
  const lines: string[] = [];
  for (const section of m.sections) {
    for (const field of section.fields) {
      const keys: string[] = [];
      field.entries.forEach((entry) => {
        Object.keys(entry).forEach((key) => {
          if (SKIP_KEYS.has(key)) return;
          if (!keys.includes(key)) keys.push(key);
        });
      });
      lines.push(csvCell(`${section.label} - ${field.label}`));
      lines.push([m.meta.date, m.meta.time, ...keys].map(csvCell).join(','));
      field.entries.forEach((entry) => {
        lines.push([entryDate(entry), entryTime(entry), ...keys.map((k) => entry[k])].map(csvCell).join(','));
      });
      lines.push('');
    }
  }
  return lines.join('\n');
}

function xmlEsc(v: unknown): string {
  return String(v ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function docxRun(text: string, opts: { bold?: boolean; color?: string; size?: number } = {}): string {
  const { bold = false, color = '20262E', size = 20 } = opts;
  return `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

function docxPara(
  text: string,
  opts: { bold?: boolean; color?: string; size?: number; before?: number; after?: number; rtl?: boolean } = {}
): string {
  const { bold = false, color = '20262E', size = 20, before = 0, after = 80, rtl = false } = opts;
  return `<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}<w:spacing w:before="${before}" w:after="${after}"/></w:pPr>${docxRun(text, { bold, color, size })}</w:p>`;
}

function docxTable(headers: string[], rows: string[][], gridCols: number[], rtl: boolean): string {
  const total = gridCols.reduce((a, b) => a + b, 0);
  let out = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${rtl ? '<w:bidiVisual/>' : ''}`;
  out += `<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/><w:left w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/><w:right w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="DCE3E8"/></w:tblBorders></w:tblPr><w:tblGrid>`;
  gridCols.forEach((w) => {
    out += `<w:gridCol w:w="${w}"/>`;
  });
  out += '</w:tblGrid>';
  const addRow = (cells: string[], header = false, fill?: string) => {
    out += '<w:tr>';
    cells.forEach((cell, i) => {
      const width = i < gridCols.length ? Math.round((gridCols[i] * 9638) / total) : 2000;
      const shade = header ? '1F9D78' : fill;
      out += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}<w:vAlign w:val="top"/></w:tcPr>`;
      out += `<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}<w:spacing w:before="30" w:after="30"/></w:pPr>${docxRun(cell, {
        bold: header,
        color: header ? 'FFFFFF' : '20262E',
        size: header ? 17 : 18,
      })}</w:p></w:tc>`;
    });
    out += '</w:tr>';
  };
  addRow(headers, true);
  rows.forEach((row, i) => addRow(row, false, i % 2 === 1 ? 'F2F6F8' : undefined));
  out += '</w:tbl>';
  return out;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function buildDocxBlob(m: ReportModel, rtl: boolean): Promise<Blob> {
  let body = '';
  body += docxPara(m.meta.title, { bold: true, color: '1F9D78', size: 36, after: 40, rtl });
  body += docxPara('Omni Life Balance - Clinical Summary', { color: '667085', size: 17, after: 180, rtl });
  body += docxTable([m.meta.patient, m.meta.generated, m.meta.periodLabel], [[m.meta.user, m.meta.generatedAt, m.meta.period]], [2600, 3500, 3538], rtl);
  body += docxPara(m.meta.summary, { bold: true, color: '1F9D78', size: 26, before: 220, after: 80, rtl });
  if (m.summaryEmpty) {
    body += docxPara(m.meta.noEntries, { color: '667085', size: 18, rtl });
  } else {
    body += docxTable([m.meta.system, m.meta.biomarker, m.meta.reading, m.meta.benchmark], m.summary, [1900, 2100, 3100, 2538], rtl);
  }
  if (!m.sections.length) body += docxPara(m.meta.noEntries, { color: '667085', size: 18, before: 180, rtl });
  for (const section of m.sections) {
    body += docxPara(section.label, { bold: true, color: '1F9D78', size: 26, before: 260, after: 80, rtl });
    for (const field of section.fields) {
      body += docxPara(`${field.label} (${field.entries.length})`, { bold: true, size: 20, before: 120, after: 50, rtl });
      const rows = field.entries.map((item) => [entryDate(item), entryTime(item), entryDetails(item)]);
      body += docxTable([m.meta.date, m.meta.time, m.meta.details], rows, [1500, 1200, 6938], rtl);
    }
  }
  body += docxPara(m.meta.confidential, { color: '667085', size: 16, before: 260, after: 0, rtl });

  const document =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  const docRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';
  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rels);
  zip.file('word/document.xml', document);
  zip.file('word/_rels/document.xml.rels', docRels);
  zip.file('word/styles.xml', styles);
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME });
}

function xlsxCol(index: number): string {
  let i = index + 1;
  let out = '';
  while (i > 0) {
    const rem = (i - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    i = Math.floor((i - 1) / 26);
  }
  return out;
}

function xlsxCell(col: number, row: number, value: unknown, style = 0): string {
  const ref = `${xlsxCol(col)}${row}`;
  if (typeof value === 'number' && Number.isFinite(value) && style === 0) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  if (typeof value === 'boolean' && style === 0) return `<c r="${ref}" t="b" s="${style}"><v>${value ? 1 : 0}</v></c>`;
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEsc(value ?? '')}</t></is></c>`;
}

function xlsxSheet(rows: unknown[][], styles?: number[], freezeHeaderRow = false): string {
  let out =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  out += freezeHeaderRow
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  out += '<sheetFormatPr defaultRowHeight="16"/><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="2" width="12" customWidth="1"/><col min="3" max="8" width="24" customWidth="1"/></cols><sheetData>';
  rows.forEach((row, r) => {
    out += `<row r="${r + 1}">`;
    row.forEach((cell, c) => {
      const style = styles && r < styles.length ? styles[r] : 0;
      out += xlsxCell(c, r + 1, cell, style);
    });
    out += '</row>';
  });
  out += '</sheetData></worksheet>';
  return out;
}

function safeSheetName(raw: string, used: Set<string>): string {
  let name = raw.replace(/[\[\]:*?/\\]/g, ' ').trim() || 'Sheet';
  if (name.length > 31) name = name.substring(0, 31);
  let candidate = name;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${i}`;
    candidate = `${name.substring(0, Math.max(1, Math.min(name.length, 31 - suffix.length))).trim()}${suffix}`;
    i++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

async function buildXlsxBlob(m: ReportModel): Promise<Blob> {
  const used = new Set<string>();
  const sheets: string[] = [];
  const sheetXml: string[] = [];
  const summaryRows: unknown[][] = [
    [m.meta.title, '', '', ''],
    [m.meta.patient, m.meta.user, '', ''],
    [m.meta.generated, m.meta.generatedAt, '', ''],
    [m.meta.periodLabel, m.meta.period, '', ''],
    [],
    [m.meta.summary, '', '', ''],
    [m.meta.system, m.meta.biomarker, m.meta.reading, m.meta.benchmark],
  ];
  if (m.summaryEmpty) summaryRows.push([m.meta.noEntries]);
  else summaryRows.push(...m.summary);
  summaryRows.push([]);
  summaryRows.push([m.meta.confidential]);
  const summaryStyles = new Array(summaryRows.length).fill(0);
  summaryStyles[0] = 2;
  summaryStyles[5] = 3;
  summaryStyles[6] = 1;
  sheets.push(safeSheetName('Summary', used));
  sheetXml.push(xlsxSheet(summaryRows, summaryStyles));

  for (const section of m.sections) {
    for (const field of section.fields) {
      const keys: string[] = [];
      field.entries.forEach((entry) => {
        Object.keys(entry).forEach((key) => {
          if (SKIP_KEYS.has(key)) return;
          if (!keys.includes(key)) keys.push(key);
        });
      });
      const rows: unknown[][] = [[m.meta.date, m.meta.time, ...keys]];
      field.entries.forEach((entry) => {
        rows.push([entryDate(entry), entryTime(entry), ...keys.map((k) => entry[k])]);
      });
      const styles = new Array(rows.length).fill(0);
      styles[0] = 1;
      sheets.push(safeSheetName(`${section.label} - ${field.label}`, used));
      sheetXml.push(xlsxSheet(rows, styles, true));
    }
  }

  let contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
  sheets.forEach((_, i) => {
    contentTypes += `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
  });
  contentTypes += '</Types>';

  let workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
  sheets.forEach((name, i) => {
    workbook += `<sheet name="${xmlEsc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
  });
  workbook += '</sheets></workbook>';

  let wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  sheets.forEach((_, i) => {
    wbRels += `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`;
  });
  wbRels += `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';
  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="5"><font><sz val="11"/><color rgb="FF20262E"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF1F9D78"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FF1F9D78"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF20262E"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F9D78"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F6F8"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFDCE3E8"/></left><right style="thin"><color rgb="FFDCE3E8"/></right><top style="thin"><color rgb="FFDCE3E8"/></top><bottom style="thin"><color rgb="FFDCE3E8"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('xl/workbook.xml', workbook);
  zip.file('xl/_rels/workbook.xml.rels', wbRels);
  zip.file('xl/styles.xml', styles);
  sheetXml.forEach((xml, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml);
  });
  return zip.generateAsync({ type: 'blob', mimeType: XLSX_MIME });
}

export function exportToClinicalMarkdown(data: OmniData, options: ClinicalReportOptions): string {
  const content = buildClinicalMarkdown(data, options);
  const stamp = getTodayLocalDate();
  downloadBlob(new Blob([content], { type: 'text/markdown;charset=utf-8' }), `omni_dossier_${stamp}.md`);
  return content;
}

export function exportToClinicalText(data: OmniData, options: ClinicalReportOptions): string {
  const content = buildClinicalText(data, options);
  const stamp = getTodayLocalDate();
  downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), `omni_dossier_${stamp}.txt`);
  return content;
}

export function exportToClinicalCsv(data: OmniData, options: ClinicalReportOptions): string {
  const content = buildClinicalCsv(data, options);
  const stamp = getTodayLocalDate();
  downloadBlob(new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' }), `omni_dossier_${stamp}.csv`);
  return content;
}

export async function exportToClinicalDocx(data: OmniData, options: ClinicalReportOptions): Promise<string> {
  const model = buildModel(data, options);
  const blob = await buildDocxBlob(model, !!options.isRTL);
  const filename = `omni_dossier_${getTodayLocalDate()}.docx`;
  downloadBlob(blob, filename);
  return filename;
}

export async function exportToClinicalXlsx(data: OmniData, options: ClinicalReportOptions): Promise<string> {
  const model = buildModel(data, options);
  const blob = await buildXlsxBlob(model);
  const filename = `omni_dossier_${getTodayLocalDate()}.xlsx`;
  downloadBlob(blob, filename);
  return filename;
}
