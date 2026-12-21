import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReplayEventsFromRaw,
  buildRootCauseReplay,
  evaluateExperiment,
  analyzeLabDrift,
} from './intelligenceEngine.ts';

test('72-hour root-cause replay includes preceding window events and summarizes totals', () => {
  const events = buildReplayEventsFromRaw({
    bp: [{ id: '1', systolic: 148, diastolic: 92, date: '2026-12-10T18:00:00Z' }],
    caffeine: [
      { id: 'c1', name: 'Espresso', caffeine: 160, date: '2026-12-10T12:00:00Z' },
      { id: 'c2', name: 'Old Coffee', caffeine: 200, date: '2026-12-01T12:00:00Z' }, // outside 72h
    ],
    water: [{ id: 'w1', amount: 500, date: '2026-12-10T14:00:00Z' }],
    sleep: [{ id: 's1', duration: 5.0, quality: 4, date: '2026-12-10T06:00:00Z' }],
    activity: [{ id: 'a1', type: 'Walk', duration: 30, date: '2026-12-09T18:00:00Z' }],
    pills: [{ id: 'p1', name: 'Magnesium', dosage: '300mg', takenDates: ['2026-12-09'] }],
  });

  const bpTrigger = events.find((e) => e.category === 'bp');
  assert.ok(bpTrigger);
  const replay = buildRootCauseReplay(events, bpTrigger!, 72);

  assert.equal(replay.summary.caffeineMg, 160);
  assert.equal(replay.summary.waterMl, 500);
  assert.equal(replay.summary.activityMinutes, 30);
  assert.equal(replay.summary.pillsTaken, 1);
  assert.equal(replay.summary.avgSleepHours, 5);
  assert.ok(replay.precedingEvents.every((ev) => ev.id !== 'caf-c2'));
});

test('N-of-1 experiment detects significant improvement against personal baseline', () => {
  const series: Record<string, number> = {
    '2026-12-01': 5.0,
    '2026-12-02': 5.5,
    '2026-12-03': 5.2,
    '2026-12-04': 5.4,
    '2026-12-05': 5.1,
    '2026-12-06': 7.5,
    '2026-12-07': 7.8,
    '2026-12-08': 7.6,
    '2026-12-09': 8.0,
    '2026-12-10': 7.9,
  };

  const res = evaluateExperiment(
    {
      id: 'exp-1',
      title: 'No caffeine after 2 PM',
      hypothesis: 'Improve sleep quality',
      metric: 'sleep_quality',
      goalDirection: 'higher',
      startDate: '2026-12-06',
      durationDays: 5,
      status: 'active',
      createdAt: '2026-12-06T00:00:00Z',
    },
    '2026-12-10',
    series
  );

  assert.equal(res.verdict, 'improved');
  assert.equal(res.confidence, 'high');
  assert.ok((res.delta ?? 0) > 2);
  assert.ok((res.cohenD ?? 0) > 1);
  assert.equal(res.progressPct, 100);
});

test('lab drift velocity flags rising HbA1c drifting toward upper reference boundary', () => {
  const drifts = analyzeLabDrift([
    { id: '1', date: '2026-06-01', testName: 'HbA1c', value: 5.1, unit: '%', normalRangeMin: 4.0, normalRangeMax: 5.7 },
    { id: '2', date: '2026-09-01', testName: 'HbA1c', value: 5.3, unit: '%', normalRangeMin: 4.0, normalRangeMax: 5.7 },
    { id: '3', date: '2026-12-01', testName: 'HbA1c', value: 5.5, unit: '%', normalRangeMin: 4.0, normalRangeMax: 5.7 },
    { id: '4', date: '2026-12-01', testName: 'Ferritin', value: 18, unit: 'ng/mL', normalRangeMin: 30, normalRangeMax: 400 },
  ]);

  assert.equal(drifts[0].testName, 'Ferritin');
  assert.equal(drifts[0].status, 'out_of_range');

  const hba1c = drifts.find((d) => d.testName === 'HbA1c')!;
  assert.equal(hba1c.status, 'drifting_toward_high');
  assert.equal(hba1c.boundarySide, 'high');
  assert.ok(hba1c.slopePerMonth !== null && hba1c.slopePerMonth > 0);
  assert.ok(hba1c.projectedDaysToBoundary !== null && hba1c.projectedDaysToBoundary > 0 && hba1c.projectedDaysToBoundary < 120);
});
