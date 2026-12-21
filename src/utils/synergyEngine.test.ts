import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCaffeineCurve,
  computePersonalCorrelations,
  computeSynergyReport,
} from './synergyEngine';

test('computeSynergyReport returns null score and zero insights when empty (no fake vitals)', () => {
  const report = computeSynergyReport({ todayDate: '2026-12-18', now: new Date('2026-12-18T14:00:00') });
  assert.equal(report.overallSynergyScore, null);
  assert.equal(report.hasAnyData, false);
  assert.equal(report.insights.length, 0);
  assert.equal(report.pharmacokinetics.activeDrugInteractions.length, 0);
});

test('calculateCaffeineCurve obeys half-life exponential decay', () => {
  const now = new Date('2026-12-18T16:00:00');
  const curve = calculateCaffeineCurve(
    [{ amount: 200, timestamp: '2026-12-18T16:00:00' }],
    { bedtimeHour: 22, caffeineHalfLifeHours: 6.0 },
    now
  );
  assert.equal(curve.currentMg, 200);
  assert.equal(curve.bedtimeMg, 100); // Exactly 1 half-life later (6h)
  assert.equal(curve.decayCurve.length, 13);
});

test('detects Iron + Caffeine and Calcium + Magnesium only when logged today', () => {
  const today = '2026-12-18';
  const report = computeSynergyReport({
    todayDate: today,
    now: new Date('2026-12-18T14:00:00'),
    pills: [
      { name: 'Iron Bisglycinate', date: today },
      { name: 'Calcium Citrate', date: today },
      { name: 'Magnesium Glycinate', date: today },
    ],
    caffeine: [{ amount: 120, date: today, timestamp: '2026-12-18T13:00:00' }],
  });
  const ids = report.pharmacokinetics.activeDrugInteractions.map((i) => i.id);
  assert.ok(ids.includes('iron_caffeine'));
  assert.ok(ids.includes('calcium_magnesium'));
  assert.ok(!ids.includes('thyroid_timing'));
});

test('computePersonalCorrelations finds caffeine vs sleep delta over 4+ days', () => {
  const corrs = computePersonalCorrelations({
    sleep: [
      { date: '2026-12-14', duration: 7.5, quality: 88 },
      { date: '2026-12-15', duration: 7.8, quality: 90 },
      { date: '2026-12-16', duration: 6.2, quality: 65 },
      { date: '2026-12-17', duration: 6.0, quality: 61 },
    ],
    caffeine: [
      { date: '2026-12-16', amount: 220 },
      { date: '2026-12-17', amount: 190 },
    ],
  });
  const cafCorr = corrs.find((c) => c.id === 'caf_vs_sleep');
  assert.ok(cafCorr);
  assert.equal(cafCorr.direction, 'negative');
  assert.equal(cafCorr.deltaValue, -26);
});
