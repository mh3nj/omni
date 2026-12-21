import type { OmniData } from './dataManager';

type TFunction = (key: string, options?: Record<string, unknown>) => string;

const GENERIC_TRACKERS: {
  id: string;
  dataKeys: (keyof OmniData)[];
  fallback: string;
  category: 'vitals' | 'lifestyle' | 'clinical' | 'wellness';
}[] = [
  { id: 'caffeine', dataKeys: ['caffeine'], fallback: 'Caffeine', category: 'lifestyle' },
  { id: 'saltSugar', dataKeys: ['saltSugar'], fallback: 'Salt & Sugar', category: 'lifestyle' },
  { id: 'hygiene', dataKeys: ['hygiene'], fallback: 'Hygiene & Grooming', category: 'wellness' },
  { id: 'barber', dataKeys: ['barbershop'], fallback: 'Barbershop', category: 'wellness' },
  { id: 'meditation', dataKeys: ['meditationSessions'], fallback: 'Meditation', category: 'wellness' },
  { id: 'growth', dataKeys: ['growthReadings', 'growthWritings', 'growthFunActivities', 'growthSocialInteractions'], fallback: 'Growth & Leisure', category: 'wellness' },
  { id: 'forgetfulness', dataKeys: ['forgetfulness'], fallback: 'Forgetfulness', category: 'clinical' },
  { id: 'hand', dataKeys: ['handGesture'], fallback: 'Hand Therapy', category: 'clinical' },
  { id: 'hair', dataKeys: ['hair'], fallback: 'Hair Checker', category: 'wellness' },
  { id: 'boneCracking', dataKeys: ['boneCracking'], fallback: 'Bone Cracking', category: 'clinical' },
  { id: 'pills', dataKeys: ['pills', 'pillLogs'], fallback: 'Medications', category: 'clinical' },
  { id: 'doctor', dataKeys: ['appointments'], fallback: 'Doctor Appointments', category: 'clinical' },
  { id: 'insulin', dataKeys: ['insulinSites'], fallback: 'Insulin Sites', category: 'clinical' },
  { id: 'foot', dataKeys: ['footDiary'], fallback: 'Foot Diary', category: 'clinical' },
  { id: 'labs', dataKeys: ['labResults'], fallback: 'Lab Results', category: 'clinical' },
  { id: 'voice', dataKeys: ['voiceCommands'], fallback: 'Voice Log', category: 'lifestyle' },
];

const SKIP_FIELDS = new Set(['id', 'timestamp', 'lastExport', 'audioData']);

const entryFields = (entries: any[]): string[] => {
  const seen = new Set<string>();
  for (const e of entries) {
    for (const k of Object.keys(e ?? {})) {
      if (!SKIP_FIELDS.has(k) && typeof e[k] !== 'object') seen.add(k);
    }
  }
  return [...seen];
};

const formatValue = (v: unknown): string => {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return v ? '✓' : '✗';
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

const lbl = (t: TFunction | undefined, key: string, fallback: string): string => {
  if (t) {
    const translated = t(key);
    return translated && !translated.startsWith(key + '.') ? translated : fallback;
  }
  return fallback;
};

// ───────────────────────────────────────────────────────────────────
// Professional Monochrome PDF
// ───────────────────────────────────────────────────────────────────
export const exportToPDF = (
  data: OmniData,
  selectedTrackers: string[],
  dateRange?: { from: string; to: string },
  t?: TFunction,
) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  const tr = (key: string, fb: string) => lbl(t, key, fb);
  const now = new Date();

  const filterByDateRange = (items: any[], dateField: string = 'date') => {
    if (!dateRange || (!dateRange.from && !dateRange.to)) return items;
    return items.filter((item) => {
      const itemDate = item[dateField] || item.date || item.timestamp?.split('T')[0];
      if (!itemDate) return true;
      if (dateRange.from && itemDate < dateRange.from) return false;
      if (dateRange.to && itemDate > dateRange.to) return false;
      return true;
    });
  };

  const th = (label: string) => `<th>${label}</th>`;

  // ── Build summary stats ──
  const summary: { label: string; value: string; unit: string }[] = [];

  if (selectedTrackers.includes('glucose') && data.glucose?.length > 0) {
    const f = filterByDateRange(data.glucose, 'timestamp');
    if (f.length > 0) {
      const vals = f.map((g: any) => g.value);
      const avg = Math.round(vals.reduce((a: number, b: number) => a + b, 0) / vals.length);
      summary.push(
        { label: 'Glucose Avg', value: String(avg), unit: 'mg/dL' },
        { label: 'Glucose Min', value: String(Math.min(...vals)), unit: 'mg/dL' },
        { label: 'Glucose Max', value: String(Math.max(...vals)), unit: 'mg/dL' },
        { label: 'Readings', value: String(f.length), unit: '' },
      );
    }
  }

  if (selectedTrackers.includes('bloodPressure') && data.bloodPressure?.length > 0) {
    const f = filterByDateRange(data.bloodPressure, 'timestamp');
    if (f.length > 0) {
      const sys = f.map((bp: any) => bp.systolic);
      const dia = f.map((bp: any) => bp.diastolic);
      summary.push(
        { label: 'BP Avg', value: `${Math.round(sys.reduce((a: number, b: number) => a + b, 0) / sys.length)}/${Math.round(dia.reduce((a: number, b: number) => a + b, 0) / dia.length)}`, unit: 'mmHg' },
        { label: 'BP Readings', value: String(f.length), unit: '' },
      );
    }
  }

  if (selectedTrackers.includes('weight') && data.weight?.length > 0) {
    const f = filterByDateRange(data.weight);
    if (f.length > 0) {
      summary.push(
        { label: 'Latest Weight', value: String(f[0].weight), unit: 'kg' },
        { label: 'BMI', value: String(f[0].bmi), unit: '' },
      );
    }
  }

  if (selectedTrackers.includes('sleep') && data.sleep?.length > 0) {
    const f = filterByDateRange(data.sleep);
    if (f.length > 0) {
      const avgH = (f.reduce((s: number, e: any) => s + e.duration, 0) / f.length).toFixed(1);
      summary.push({ label: 'Avg Sleep', value: avgH, unit: 'hrs' });
    }
  }

  let content = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${tr('pdf.title', 'Omni Health Report')}</title>
<style>
  @page { margin: 20mm 15mm; size: A4; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 10px; color: #1a1a1a; line-height: 1.5; }

  /* ── Header ── */
  .report-header { border-bottom: 3px solid #1a1a1a; padding-bottom: 12px; margin-bottom: 20px; }
  .report-header h1 { font-size: 22px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #1a1a1a; }
  .report-header .subtitle { font-size: 11px; color: #555; margin-top: 4px; }
  .report-header .meta { display: flex; justify-content: space-between; margin-top: 8px; font-size: 9px; color: #777; }

  /* ── Summary Box ── */
  .summary-box { border: 1.5px solid #333; padding: 12px 16px; margin-bottom: 24px; background: #fafafa; }
  .summary-box h2 { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 10px; border-bottom: 1px solid #ccc; padding-bottom: 6px; }
  .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .summary-item { text-align: center; padding: 6px; border: 1px solid #ddd; }
  .summary-item .label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.5px; color: #666; }
  .summary-item .value { font-size: 16px; font-weight: 700; color: #1a1a1a; }
  .summary-item .unit { font-size: 8px; color: #888; }

  /* ── Sections ── */
  .section { margin-bottom: 20px; page-break-inside: avoid; }
  .section-header { display: flex; align-items: center; gap: 8px; border-bottom: 2px solid #333; padding-bottom: 6px; margin-bottom: 10px; }
  .section-number { background: #1a1a1a; color: #fff; font-size: 10px; font-weight: 700; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; border-radius: 2px; }
  .section-title { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; }
  .section-subtitle { font-size: 9px; color: #666; margin-left: auto; }

  /* ── Tables ── */
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  thead th { background: #f0f0f0; border: 1px solid #ccc; padding: 5px 8px; text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600; color: #333; }
  tbody td { border: 1px solid #ddd; padding: 4px 8px; font-size: 9px; }
  tbody tr:nth-child(even) { background: #fafafa; }
  tbody tr:hover { background: #f5f5f5; }

  /* ── Notes ── */
  .section-note { font-size: 9px; color: #555; margin-top: 6px; font-style: italic; padding: 6px 8px; border-left: 3px solid #999; background: #fafafa; }

  /* ── Footer ── */
  .report-footer { margin-top: 30px; padding-top: 12px; border-top: 2px solid #1a1a1a; font-size: 8px; color: #777; text-align: center; }
  .report-footer .disclaimer { margin-top: 6px; font-style: italic; }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .section { page-break-inside: avoid; }
  }
</style>
</head>
<body>

<div class="report-header">
  <h1>${tr('pdf.header_upper', 'OMNI — Life Balance Health Report')}</h1>
  <div class="subtitle">${tr('pdf.generated_on', 'Generated on')} ${now.toLocaleDateString()} ${now.toLocaleTimeString()}</div>
  <div class="meta">
    <span>Report Period: ${dateRange?.from || tr('pdf.start', 'Start')} ${tr('pdf.to', 'to')} ${dateRange?.to || tr('pdf.today', 'Today')}</span>
    <span>Total Trackers: ${selectedTrackers.length}</span>
  </div>
</div>`;

  // ── Summary ──
  if (summary.length > 0) {
    content += `<div class="summary-box">
  <h2>Summary</h2>
  <div class="summary-grid">
    ${summary.map(s => `<div class="summary-item"><div class="label">${s.label}</div><div class="value">${s.value}</div><div class="unit">${s.unit}</div></div>`).join('\n    ')}
  </div>
</div>`;
  }

  let sectionNum = 0;

  const renderSection = (title: string, subtitle: string, body: string) => {
    sectionNum++;
    return `<div class="section">
  <div class="section-header">
    <div class="section-number">${sectionNum}</div>
    <div class="section-title">${title}</div>
    <div class="section-subtitle">${subtitle}</div>
  </div>
  ${body}
</div>`;
  };

  // ── Vitals sections ──
  if (selectedTrackers.includes('glucose') && data.glucose?.length > 0) {
    const filtered = filterByDateRange(data.glucose, 'timestamp');
    if (filtered.length > 0) {
      const rows = filtered.map((g: any) =>
        `<tr><td>${new Date(g.timestamp).toLocaleDateString()}</td><td>${new Date(g.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td><td><strong>${g.value}</strong> ${g.unit || 'mg/dL'}</td><td>${g.type || '—'}</td><td>${g.unit || 'mg/dL'}</td><td>${g.insulinDose ? g.insulinDose + ' units' : '—'}</td><td>${g.pillName || '—'}</td><td>${g.notes || '—'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Blood Glucose', `${filtered.length} readings`, `<table><thead><tr>${th('Date')}${th('Time')}${th('Value')}${th('Type')}${th('Unit')}${th('Insulin')}${th('Medication')}${th('Notes')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('bloodPressure') && data.bloodPressure?.length > 0) {
    const filtered = filterByDateRange(data.bloodPressure, 'timestamp');
    if (filtered.length > 0) {
      const rows = filtered.map((bp: any) =>
        `<tr><td>${new Date(bp.timestamp).toLocaleDateString()}</td><td><strong>${bp.systolic}/${bp.diastolic}</strong></td><td>${bp.pulse || '—'}</td><td>${bp.notes || '—'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Blood Pressure', `${filtered.length} readings`, `<table><thead><tr>${th('Date')}${th('Systolic/Diastolic (mmHg)')}${th('Pulse (bpm)')}${th('Notes')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('water') && data.water?.length > 0) {
    const filtered = filterByDateRange(data.water);
    if (filtered.length > 0) {
      const total = filtered.reduce((s: number, w: any) => s + w.amount, 0);
      const rows = filtered.map((w: any) =>
        `<tr><td>${w.date}</td><td>${w.amount} ml</td><td>${w.timestamp || '—'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Water Intake', `Total: ${(total / 1000).toFixed(1)} L`, `<table><thead><tr>${th('Date')}${th('Amount (ml)')}${th('Time')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('sleep') && data.sleep?.length > 0) {
    const filtered = filterByDateRange(data.sleep);
    if (filtered.length > 0) {
      const rows = filtered.map((s: any) =>
        `<tr><td>${s.date}</td><td>${s.bedtime || '—'}</td><td>${s.wakeTime || '—'}</td><td><strong>${s.duration}h</strong></td><td>${s.quality}/5</td><td>${s.notes || '—'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Sleep', `${filtered.length} entries`, `<table><thead><tr>${th('Date')}${th('Bedtime')}${th('Wake')}${th('Duration')}${th('Quality')}${th('Notes')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('activity') && data.activity?.length > 0) {
    const filtered = filterByDateRange(data.activity);
    if (filtered.length > 0) {
      const totalMin = filtered.reduce((s: number, a: any) => s + a.duration, 0);
      const rows = filtered.map((a: any) =>
        `<tr><td>${a.date}</td><td>${a.type}</td><td>${a.duration} min</td><td>${a.calories || '—'}</td><td>${a.notes || '—'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Physical Activity', `Total: ${totalMin} min (${(totalMin / 60).toFixed(1)}h)`, `<table><thead><tr>${th('Date')}${th('Type')}${th('Duration')}${th('Calories')}${th('Notes')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('weight') && data.weight?.length > 0) {
    const filtered = filterByDateRange(data.weight);
    if (filtered.length > 0) {
      const rows = filtered.map((w: any) =>
        `<tr><td>${w.date}</td><td><strong>${w.weight}</strong> kg</td><td>${w.bmi}</td><td>${w.bodyFat || '—'}%</td></tr>`
      ).join('\n        ');
      content += renderSection('Weight & BMI', `Latest: ${filtered[0].weight} kg`, `<table><thead><tr>${th('Date')}${th('Weight (kg)')}${th('BMI')}${th('Body Fat %')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('habits') && data.habits?.length > 0) {
    const filtered = filterByDateRange(data.habits);
    if (filtered.length > 0) {
      const rows = filtered.map((h: any) =>
        `<tr><td>${h.date}</td><td>${h.noSmoking ? '✓' : '✗'}</td><td>${h.noAlcohol ? '✓' : '✗'}</td><td>${h.noGambling ? '✓' : '✗'}</td><td>${h.noFastFood ? '✓' : '✗'}</td><td>${h.didSports ? '✓' : '✗'}</td></tr>`
      ).join('\n        ');
      content += renderSection('Daily Habits', `${filtered.length} entries`, `<table><thead><tr>${th('Date')}${th('No Smoking')}${th('No Alcohol')}${th('No Gambling')}${th('No Fast Food')}${th('Sports')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  if (selectedTrackers.includes('dental') && data.dental?.length > 0) {
    const filtered = filterByDateRange(data.dental);
    if (filtered.length > 0) {
      const fields = entryFields(filtered);
      const rows = filtered.map((item: any) =>
        `<tr><td>${item.date || '—'}</td>${fields.map((f) => `<td>${formatValue(item[f])}</td>`).join('')}</tr>`
      ).join('\n        ');
      content += renderSection('Dental', `${filtered.length} entries`, `<table><thead><tr>${th('Date')}${fields.map(f => th(f)).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  // ── Generic sections ──
  for (const gen of GENERIC_TRACKERS) {
    if (!selectedTrackers.includes(gen.id)) continue;
    for (const dataKey of gen.dataKeys) {
      const items: any[] = (data[dataKey] ?? []) as any[];
      const filtered = filterByDateRange(items);
      if (!filtered.length) continue;
      const fields = entryFields(filtered);
      if (!fields.length) continue;
      const rows = filtered.map((item: any) => {
        const date = item.date || item.dateTime || new Date(item.timestamp || Date.now()).toLocaleDateString();
        return `<tr><td>${date}</td>${fields.map((f) => `<td>${formatValue(item[f])}</td>`).join('')}</tr>`;
      }).join('\n        ');
      content += renderSection(gen.fallback, gen.category, `<table><thead><tr>${th('Date')}${fields.map(f => th(f)).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
    }
  }

  // ── Footer ──
  content += `
<div class="report-footer">
  <strong>OMNI — Life Balance Health Tracker</strong><br>
  <span class="disclaimer">${tr('pdf.footer', 'This report is for informational purposes only. Always consult your healthcare provider.')}</span><br>
  <span>Generated ${now.toLocaleDateString()} ${now.toLocaleTimeString()} · v3.0</span>
</div>

</body>
</html>`;

  printWindow.document.write(content);
  printWindow.document.close();

  // Auto-print after a short delay for the browser to render
  setTimeout(() => {
    printWindow.print();
  }, 500);
};

// ───────────────────────────────────────────────────────────────────
// TXT Export (unchanged)
// ───────────────────────────────────────────────────────────────────
export const exportToTXT = (data: OmniData, selectedTrackers: string[], t?: TFunction) => {
  const tr = (key: string, fb: string) => lbl(t, key, fb);

  let content = `${tr('pdf.header_upper', 'OMNI — LIFE BALANCE HEALTH REPORT')}\n`;
  content += `${tr('pdf.generated_on', 'Generated')}: ${new Date().toLocaleString()}\n`;
  content += `${'='.repeat(60)}\n\n`;

  if (selectedTrackers.includes('glucose') && data.glucose?.length > 0) {
    content += `${tr('trackers.glucose', 'BLOOD GLUCOSE').toUpperCase()}\n${'-'.repeat(30)}\n`;
    data.glucose.forEach((g: any) => {
      content += `${new Date(g.timestamp).toLocaleDateString()}: ${g.value} ${g.unit || 'mg/dL'} (${g.type || '—'})${g.notes ? ' — ' + g.notes : ''}\n`;
    });
    content += `\n`;
  }

  if (selectedTrackers.includes('bloodPressure') && data.bloodPressure?.length > 0) {
    content += `${tr('trackers.blood_pressure', 'BLOOD PRESSURE').toUpperCase()}\n${'-'.repeat(30)}\n`;
    data.bloodPressure.forEach((bp: any) => {
      content += `${new Date(bp.timestamp).toLocaleDateString()}: ${bp.systolic}/${bp.diastolic} mmHg (pulse: ${bp.pulse || '—'})\n`;
    });
    content += `\n`;
  }

  if (selectedTrackers.includes('water') && data.water?.length > 0) {
    const totalWater = data.water.reduce((sum: number, w: any) => sum + w.amount, 0);
    content += `${tr('trackers.water', 'WATER INTAKE').toUpperCase()}\n${'-'.repeat(30)}\n`;
    content += `${tr('pdf.total', 'Total')}: ${totalWater} ml (${(totalWater / 1000).toFixed(1)} L)\n\n`;
  }

  if (selectedTrackers.includes('weight') && data.weight?.length > 0) {
    const latest = data.weight[0];
    content += `${tr('trackers.weight', 'WEIGHT & BMI').toUpperCase()}\n${'-'.repeat(30)}\n`;
    content += `${tr('pdf.latest', 'Latest')}: ${latest.weight} kg | BMI: ${latest.bmi}\n`;
    if (data.weight.length > 1) {
      const first = data.weight[data.weight.length - 1];
      const change = latest.weight - first.weight;
      content += `${tr('pdf.change', 'Change')}: ${change > 0 ? '+' : ''}${change.toFixed(1)} kg\n`;
    }
    content += `\n`;
  }

  // Generic sections
  for (const gen of GENERIC_TRACKERS) {
    if (!selectedTrackers.includes(gen.id)) continue;
    for (const dataKey of gen.dataKeys) {
      const items: any[] = (data[dataKey] ?? []) as any[];
      if (!items.length) continue;
      content += `${gen.fallback.toUpperCase()}\n${'-'.repeat(30)}\n`;
      items.forEach((item: any) => {
        const date = item.date || item.dateTime || new Date(item.timestamp || Date.now()).toLocaleDateString();
        const parts = Object.entries(item ?? {})
          .filter(([k, v]) => !SKIP_FIELDS.has(k) && typeof v !== 'object')
          .map(([k, v]) => `${k}: ${formatValue(v)}`);
        content += `${date}: ${parts.join(' | ') || '—'}\n`;
      });
      content += `\n`;
    }
  }

  content += `\n${'='.repeat(60)}\n`;
  content += `${tr('pdf.tagline', 'Omni — Life Balance | Track everything, master your health')}\n`;

  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `omni_health_report_${new Date().toISOString().split('T')[0]}.txt`;
  a.click();
  URL.revokeObjectURL(url);
};
