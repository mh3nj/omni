import type { OmniData } from './dataManager';
import { buildClinicalPrintHtml } from './clinicalReport';
import { formatGlucose, formatWater, formatWeight, getTodayLocalDate, getUserPrefs } from './omniStore';

type TFunction = (key: string, options?: Record<string, unknown>) => string;

interface ExportFilterOptions {
  selectedTrackers: string[];
  dateRange?: { from: string; to: string };
  userName?: string;
  isRTL?: boolean;
  t?: TFunction;
}

const tr = (t: TFunction | undefined, key: string, fallback: string): string => {
  if (!t) return fallback;
  const val = t(key, { defaultValue: fallback });
  return typeof val === 'string' && val && val !== key ? val : fallback;
};

// Escape HTML entities to prevent XSS from untrusted / imported strings
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Neutralize CSV formula injection (Excel/Sheets CWE-1236)
export function sanitizeCsvCell(raw: unknown): string {
  const str = String(raw ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export const filterEntries = (
  entries: any[],
  dateField: string = 'date',
  range?: { from: string; to: string }
) => {
  if (!Array.isArray(entries)) return [];
  if (!range || (!range.from && !range.to)) return entries;
  return entries.filter((item) => {
    const rawDate =
      (typeof item?.[dateField] === 'string' && item[dateField].slice(0, 10)) ||
      (typeof item?.date === 'string' && item.date.slice(0, 10)) ||
      (typeof item?.timestamp === 'string' && item.timestamp.slice(0, 10)) ||
      '';
    if (!rawDate) return false;
    if (range.from && rawDate < range.from) return false;
    if (range.to && rawDate > range.to) return false;
    return true;
  });
};

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────────────────────────────────────────────────────────────────
// 1. MARKDOWN EXPORT (.md)
// ───────────────────────────────────────────────────────────────────
export function exportToMarkdown(data: OmniData, options: ExportFilterOptions) {
  const dateStr = getTodayLocalDate();
  const prefs = getUserPrefs();
  const t = options.t;
  const user = options.userName || data.userName || tr(t, 'common.user', 'Omni User');
  const rangeStr =
    options.dateRange?.from || options.dateRange?.to
      ? `${options.dateRange.from || '—'} → ${options.dateRange.to || '—'}`
      : tr(t, 'export_doc.all_time', 'All Time');

  const noData = tr(t, 'status.no_data', 'No Data');
  let md = `# ${tr(t, 'export_doc.title', 'OMNI CLINICAL HEALTH DOSSIER')}\n\n`;
  md += `**${tr(t, 'export_doc.patient', 'Patient / User')}:** ${user}  \n`;
  md += `**${tr(t, 'export_doc.generated', 'Generated Date')}:** ${new Date().toLocaleString()}  \n`;
  md += `**${tr(t, 'export_doc.period', 'Reporting Period')}:** ${rangeStr}  \n`;
  md += `**${tr(t, 'export_doc.security', 'Architecture')}:** Zero-Knowledge Local AES-GCM-256 Vault  \n\n`;
  md += `---\n\n`;

  md += `## 1. ${tr(t, 'export_doc.summary', 'Executive Vitals Summary')}\n\n`;
  md += `| ${tr(t, 'export_doc.system', 'System')} | ${tr(t, 'export_doc.biomarker', 'Biomarker')} | ${tr(t, 'export_doc.reading', 'Latest Reading')} | ${tr(t, 'export_doc.benchmark', 'Benchmark')} |\n`;
  md += `| :--- | :--- | :--- | :--- |\n`;

  const bpItems = filterEntries(data.bloodPressure || [], 'date', options.dateRange);
  if (bpItems.length) {
    const last = bpItems[0];
    const map = Math.round((2 * last.diastolic + last.systolic) / 3);
    md += `| ${tr(t, 'organs.heart', 'Heart')} | ${tr(t, 'blood_pressure.title', 'Blood Pressure')} | **${last.systolic}/${last.diastolic} mmHg** (MAP ${map}) | < 120/80 mmHg |\n`;
  }
  const gluItems = filterEntries(data.glucose || [], 'date', options.dateRange);
  if (gluItems.length) {
    const last = gluItems[0];
    md += `| ${tr(t, 'organs.pancreas', 'Pancreas')} | ${tr(t, 'glucose.title', 'Blood Glucose')} | **${formatGlucose(last.value, prefs.glucoseUnit)} ${prefs.glucoseUnit}** | ${prefs.glucoseUnit === 'mmol/L' ? '3.9–5.5 mmol/L' : '70–99 mg/dL'} |\n`;
  }
  const waterItems = filterEntries(data.water || [], 'date', options.dateRange);
  if (waterItems.length) {
    const total = waterItems
      .filter((w) => (w.date || '').slice(0, 10) === dateStr)
      .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
    const fmt = formatWater(total, prefs.unitSystem);
    md += `| ${tr(t, 'organs.kidneys', 'Kidneys')} | ${tr(t, 'dashboard.water', 'Water')} | **${fmt.value} ${fmt.unit}** | ${prefs.unitSystem === 'imperial' ? '85 fl oz' : '2.5 L'} |\n`;
  }
  const sleepItems = filterEntries(data.sleep || [], 'date', options.dateRange);
  if (sleepItems.length) {
    const last = sleepItems[0];
    md += `| ${tr(t, 'organs.brain', 'Brain')} | ${tr(t, 'dashboard.sleep', 'Sleep')} | **${last.duration} h** (${last.quality ?? '—'}%) | 7.0–9.0 h |\n`;
  }
  const wtItems = filterEntries(data.weight || [], 'date', options.dateRange);
  if (wtItems.length) {
    const last = wtItems[0];
    const fmt = formatWeight(Number(last.weight || 0), prefs.unitSystem);
    md += `| ${tr(t, 'organs.bones', 'Weight')} | ${tr(t, 'weight.title', 'Weight')} | **${fmt.value} ${fmt.unit}** | BMI ${last.bmi || '—'} |\n`;
  }
  if (!bpItems.length && !gluItems.length && !waterItems.length && !sleepItems.length && !wtItems.length) {
    md += `| — | — | ${noData} | — |\n`;
  }

  md += `\n---\n\n`;

  if (options.selectedTrackers.includes('bloodPressure') && bpItems.length) {
    md += `### ${tr(t, 'blood_pressure.title', 'Blood Pressure Logs')}\n\n`;
    md += `| Date | Time | Systolic | Diastolic | Pulse |\n| :--- | :--- | :--- | :--- | :--- |\n`;
    bpItems.slice(0, 60).forEach((bp) => {
      md += `| ${bp.date || '—'} | ${bp.time || '—'} | ${bp.systolic} | ${bp.diastolic} | ${bp.pulse || '—'} |\n`;
    });
    md += `\n`;
  }

  if (options.selectedTrackers.includes('glucose') && gluItems.length) {
    md += `### ${tr(t, 'glucose.title', 'Blood Glucose Logs')}\n\n`;
    md += `| Date | Time | Value (${prefs.glucoseUnit}) | Notes |\n| :--- | :--- | :--- | :--- |\n`;
    gluItems.slice(0, 60).forEach((g) => {
      md += `| ${g.date || '—'} | ${g.time || '—'} | **${formatGlucose(g.value, prefs.glucoseUnit)}** | ${g.mealType || g.notes || '—'} |\n`;
    });
    md += `\n`;
  }

  if (options.selectedTrackers.includes('sleep') && sleepItems.length) {
    md += `### ${tr(t, 'dashboard.sleep', 'Sleep Logs')}\n\n`;
    md += `| Date | Duration (h) | Quality (%) |\n| :--- | :--- | :--- |\n`;
    sleepItems.slice(0, 60).forEach((s) => {
      md += `| ${s.date || '—'} | ${s.duration} | ${s.quality ?? '—'} |\n`;
    });
    md += `\n`;
  }

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  downloadFile(blob, `omni_medical_dossier_${dateStr}.md`);
}

// ───────────────────────────────────────────────────────────────────
// 2. EXCEL / CSV SPREADSHEET EXPORT (.csv) — formula-injection safe
// ───────────────────────────────────────────────────────────────────
export function exportToExcelCSV(data: OmniData, options: ExportFilterOptions) {
  const dateStr = getTodayLocalDate();
  const prefs = getUserPrefs();
  const rows: string[][] = [
    ['Timestamp', 'Date', 'Time', 'Category', 'Biomarker', 'Value', 'Unit', 'Status', 'Notes'],
  ];

  const pushRow = (
    ts: string,
    d: string,
    time: string,
    cat: string,
    bio: string,
    val: string | number,
    unit: string,
    status: string,
    notes: string = ''
  ) => {
    rows.push([
      sanitizeCsvCell(ts),
      sanitizeCsvCell(d),
      sanitizeCsvCell(time),
      sanitizeCsvCell(cat),
      sanitizeCsvCell(bio),
      sanitizeCsvCell(val),
      sanitizeCsvCell(unit),
      sanitizeCsvCell(status),
      sanitizeCsvCell(notes),
    ]);
  };

  if (options.selectedTrackers.includes('bloodPressure') && data.bloodPressure?.length) {
    filterEntries(data.bloodPressure, 'date', options.dateRange).forEach((bp) => {
      const cls =
        bp.systolic >= 140 || bp.diastolic >= 90
          ? 'Stage 2 High'
          : bp.systolic >= 130 || bp.diastolic >= 85
          ? 'Elevated'
          : 'Optimal';
      pushRow(bp.timestamp || '', bp.date || '', bp.time || '', 'Cardiovascular', 'Blood Pressure', `${bp.systolic}/${bp.diastolic}`, 'mmHg', cls, `Pulse: ${bp.pulse || '—'} bpm`);
    });
  }

  if (options.selectedTrackers.includes('glucose') && data.glucose?.length) {
    filterEntries(data.glucose, 'date', options.dateRange).forEach((g) => {
      const cls = g.value > 140 ? 'High' : g.value < 70 ? 'Low' : 'In Range';
      pushRow(g.timestamp || '', g.date || '', g.time || '', 'Metabolic', 'Blood Glucose', formatGlucose(g.value, prefs.glucoseUnit), prefs.glucoseUnit, cls, g.notes || g.mealType || '');
    });
  }

  if (options.selectedTrackers.includes('water') && data.water?.length) {
    filterEntries(data.water, 'date', options.dateRange).forEach((w) => {
      const fmt = formatWater(Number(w.amount || 0), prefs.unitSystem);
      pushRow(w.timestamp || '', w.date || '', w.time || '', 'Hydration', 'Water', fmt.value, fmt.unit, 'Logged', '');
    });
  }

  if (options.selectedTrackers.includes('sleep') && data.sleep?.length) {
    filterEntries(data.sleep, 'date', options.dateRange).forEach((s) => {
      pushRow(s.timestamp || '', s.date || '', '', 'Neurological', 'Sleep Duration', s.duration, 'h', s.quality ? `${s.quality}%` : '', s.notes || '');
    });
  }

  if (options.selectedTrackers.includes('weight') && data.weight?.length) {
    filterEntries(data.weight, 'date', options.dateRange).forEach((wt) => {
      const fmt = formatWeight(Number(wt.weight || 0), prefs.unitSystem);
      pushRow(wt.timestamp || '', wt.date || '', '', 'Structure', 'Body Weight', fmt.value, fmt.unit, wt.bmi ? `BMI: ${wt.bmi}` : '', '');
    });
  }

  if (options.selectedTrackers.includes('caffeine') && data.caffeine?.length) {
    filterEntries(data.caffeine, 'date', options.dateRange).forEach((c) => {
      pushRow(c.timestamp || '', c.date || '', c.time || '', 'Pharmacokinetics', 'Caffeine', c.amount ?? c.mg ?? 0, 'mg', 'Logged', c.name || '');
    });
  }

  const csvContent = '\uFEFF' + rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  downloadFile(blob, `omni_health_data_${dateStr}.csv`);
}

// ───────────────────────────────────────────────────────────────────
// 3. WORD / OFFICE DOCUMENT EXPORT (.doc) — RTL & XSS safe
// ───────────────────────────────────────────────────────────────────
export function exportToWord(data: OmniData, options: ExportFilterOptions) {
  const dateStr = getTodayLocalDate();
  const prefs = getUserPrefs();
  const t = options.t;
  const dir = options.isRTL ? 'rtl' : 'ltr';
  const align = options.isRTL ? 'right' : 'left';
  const user = escapeHtml(options.userName || data.userName || tr(t, 'common.user', 'Omni User'));

  const bpItems = filterEntries(data.bloodPressure || [], 'date', options.dateRange);
  const gluItems = filterEntries(data.glucose || [], 'date', options.dateRange);
  const sleepItems = filterEntries(data.sleep || [], 'date', options.dateRange);

  let html = `<html dir="${dir}" xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
  <head>
    <meta charset='utf-8'>
    <title>${escapeHtml(tr(t, 'export_doc.title', 'Omni Clinical Medical Dossier'))}</title>
    <style>
      body { font-family: 'Segoe UI', 'Noto Sans Arabic', 'Noto Sans SC', 'Noto Sans KR', 'Noto Sans JP', Arial, sans-serif; line-height: 1.5; color: #1e293b; padding: 36px; direction: ${dir}; }
      h1 { color: #0f766e; font-size: 22pt; margin-bottom: 4pt; border-bottom: 2pt solid #0f766e; padding-bottom: 6pt; }
      h2 { color: #134e4a; font-size: 14pt; margin-top: 18pt; border-bottom: 1pt solid #cbd5e1; padding-bottom: 4pt; }
      table { width: 100%; border-collapse: collapse; margin-top: 10pt; margin-bottom: 14pt; font-size: 10pt; }
      th { background-color: #f1f5f9; color: #0f172a; text-align: ${align}; padding: 8pt; border: 1pt solid #cbd5e1; font-weight: bold; }
      td { padding: 7pt; border: 1pt solid #e2e8f0; vertical-align: top; text-align: ${align}; }
      .header-meta { margin-bottom: 18pt; font-size: 10pt; color: #475569; }
      .doctor-sign { margin-top: 36pt; border-top: 1pt solid #94a3b8; width: 280pt; padding-top: 6pt; font-size: 10pt; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(tr(t, 'export_doc.title', 'OMNI CLINICAL MEDICAL BRIEFING'))}</h1>
    <div class="header-meta">
      <strong>${escapeHtml(tr(t, 'export_doc.patient', 'Patient'))}:</strong> ${user} &nbsp;|&nbsp;
      <strong>${escapeHtml(tr(t, 'export_doc.generated', 'Generated'))}:</strong> ${escapeHtml(new Date().toLocaleDateString())} &nbsp;|&nbsp;
      <strong>${escapeHtml(tr(t, 'export_doc.security', 'Vault'))}:</strong> AES-GCM-256 Zero-Knowledge
    </div>

    <h2>1. ${escapeHtml(tr(t, 'export_doc.summary', 'Primary Vitals Panel'))}</h2>
    <table>
      <thead><tr><th>${escapeHtml(tr(t, 'export_doc.system', 'System'))}</th><th>${escapeHtml(tr(t, 'export_doc.biomarker', 'Biomarker'))}</th><th>${escapeHtml(tr(t, 'export_doc.reading', 'Latest Value'))}</th></tr></thead>
      <tbody>`;

  if (bpItems.length) {
    const last = bpItems[0];
    html += `<tr><td>${escapeHtml(tr(t, 'organs.heart', 'Heart'))}</td><td>${escapeHtml(tr(t, 'blood_pressure.title', 'Blood Pressure'))}</td><td><strong>${escapeHtml(`${last.systolic}/${last.diastolic} mmHg`)}</strong></td></tr>`;
  }
  if (gluItems.length) {
    const last = gluItems[0];
    html += `<tr><td>${escapeHtml(tr(t, 'organs.pancreas', 'Pancreas'))}</td><td>${escapeHtml(tr(t, 'glucose.title', 'Blood Glucose'))}</td><td><strong>${escapeHtml(`${formatGlucose(last.value, prefs.glucoseUnit)} ${prefs.glucoseUnit}`)}</strong></td></tr>`;
  }
  if (sleepItems.length) {
    const last = sleepItems[0];
    html += `<tr><td>${escapeHtml(tr(t, 'organs.brain', 'Brain'))}</td><td>${escapeHtml(tr(t, 'dashboard.sleep', 'Sleep'))}</td><td><strong>${escapeHtml(`${last.duration} h (${last.quality ?? '—'}%)`)}</strong></td></tr>`;
  }
  if (!bpItems.length && !gluItems.length && !sleepItems.length) {
    html += `<tr><td colspan="3">${escapeHtml(tr(t, 'status.no_data', 'No recorded entries in selected range.'))}</td></tr>`;
  }

  html += `</tbody></table>
    <div class="doctor-sign">${escapeHtml(tr(t, 'export_doc.signature', 'Physician Review & Signature'))}<br>Date: ________________________</div>
  </body></html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  downloadFile(blob, `omni_medical_dossier_${dateStr}.doc`);
}

// ───────────────────────────────────────────────────────────────────
// 4. PLAIN TEXT EXPORT (.txt)
// ───────────────────────────────────────────────────────────────────
export function exportToPlainText(data: OmniData, options: ExportFilterOptions) {
  const dateStr = getTodayLocalDate();
  const prefs = getUserPrefs();
  const t = options.t;
  const user = options.userName || data.userName || tr(t, 'common.user', 'Omni User');

  let txt = `========================================================================\n`;
  txt += `  ${tr(t, 'export_doc.title', 'OMNI CLINICAL MEDICAL DOSSIER')}\n`;
  txt += `========================================================================\n\n`;
  txt += `${tr(t, 'export_doc.patient', 'Patient')}:    ${user}\n`;
  txt += `${tr(t, 'export_doc.generated', 'Generated')}:  ${new Date().toLocaleString()}\n`;
  txt += `${tr(t, 'export_doc.security', 'Security')}:   AES-GCM-256 Zero-Knowledge Local Vault\n\n`;

  const bpItems = filterEntries(data.bloodPressure || [], 'date', options.dateRange);
  const gluItems = filterEntries(data.glucose || [], 'date', options.dateRange);
  const sleepItems = filterEntries(data.sleep || [], 'date', options.dateRange);

  if (bpItems.length) {
    const last = bpItems[0];
    txt += `* BP:      ${last.systolic}/${last.diastolic} mmHg (Pulse: ${last.pulse || '—'} bpm)\n`;
  }
  if (gluItems.length) {
    const last = gluItems[0];
    txt += `* Glucose: ${formatGlucose(last.value, prefs.glucoseUnit)} ${prefs.glucoseUnit}\n`;
  }
  if (sleepItems.length) {
    const last = sleepItems[0];
    txt += `* Sleep:   ${last.duration} h (${last.quality ?? '—'}%)\n`;
  }
  if (!bpItems.length && !gluItems.length && !sleepItems.length) {
    txt += `${tr(t, 'status.no_data', 'No recorded entries.')}\n`;
  }

  txt += `\n------------------------------------------------------------------------\n`;
  txt += `${tr(t, 'export_doc.signature', 'Physician Signature')}: _______________________\n`;

  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  downloadFile(blob, `omni_medical_dossier_${dateStr}.txt`);
}

// ───────────────────────────────────────────────────────────────────
// 5. CLINICAL PDF PRINT EXPORT — zero fake fallbacks, RTL & XSS safe
// ───────────────────────────────────────────────────────────────────
export function exportToClinicalPDF(data: OmniData, options: ExportFilterOptions) {
  const containerId = 'omni-print-dossier-container';
  let container = document.getElementById(containerId);
  if (!container) {
    container = document.createElement('div');
    container.id = containerId;
    document.body.appendChild(container);
  }

  // Replace previous partial BP/glucose-only print with the complete clinical
  // dossier: all selected trackers, all entries, date + time + details.
  container.innerHTML = buildClinicalPrintHtml(data, options, containerId);
  window.print();
}
