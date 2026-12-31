import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getTodayLocalDate, subscribeOmniData } from '../utils/omniStore';
import { exportAllData, getSettings } from '../utils/dataManager';
import { exportToClinicalPDF } from '../utils/universalExporter';
import {
  buildDoctorVisitBrief,
  buildRootCauseReplay,
  evaluateExperiment,
  EXPERIMENT_METRIC_META,
  EXPERIMENT_TEMPLATES,
  ExperimentDefinition,
  ExperimentGoalDirection,
  ExperimentMetricKey,
  formatVisitBriefMarkdown,
  getReplayTriggers,
  LabDriftMarker,
  loadAllReplayEvents,
  loadExperiments,
  ReplayCategory,
  ReplayWindowHours,
  saveExperiments,
} from '../utils/intelligenceEngine';

const CATEGORY_ICON: Record<ReplayCategory, string> = {
  bp: 'fa-heart-pulse',
  glucose: 'fa-droplet',
  sleep: 'fa-moon',
  water: 'fa-glass-water',
  caffeine: 'fa-mug-hot',
  food: 'fa-utensils',
  pills: 'fa-pills',
  activity: 'fa-person-running',
  symptom: 'fa-notes-medical',
  lab: 'fa-flask',
};

function formatRelativeOffset(triggerMs: number, eventMs: number): string {
  const diffMin = Math.max(0, Math.round((triggerMs - eventMs) / 60000));
  if (diffMin < 60) return `-${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h < 24) return m > 0 ? `-${h}h ${m}m` : `-${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `-${d}d ${remH}h` : `-${d}d`;
}

// ─────────────────────────────────────────────────────────────
// 1. 72-HOUR ROOT-CAUSE REPLAY PANEL
// ─────────────────────────────────────────────────────────────

export const RootCauseReplayPanel: React.FC<{ onNavigateOrgan?: (organId: string) => void }> = ({
  onNavigateOrgan,
}) => {
  const { t } = useTranslation();
  const [windowHours, setWindowHours] = useState<ReplayWindowHours>(72);
  const [version, setVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => subscribeOmniData(() => setVersion((v) => v + 1)), []);

  const events = useMemo(() => loadAllReplayEvents(), [version]);
  const triggers = useMemo(() => getReplayTriggers(events, 16), [events]);

  const activeTrigger = useMemo(() => {
    if (!triggers.length) return null;
    return triggers.find((e) => e.id === selectedId) || triggers[0];
  }, [triggers, selectedId]);

  const replay = useMemo(() => {
    if (!activeTrigger) return null;
    return buildRootCauseReplay(events, activeTrigger, windowHours);
  }, [events, activeTrigger, windowHours]);

  if (!events.length) {
    return (
      <div
        className="p-8 rounded-2xl border border-dashed text-center space-y-2"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-medium)' }}
      >
        <i className="fa-solid fa-clock-rotate-left text-2xl" style={{ color: 'var(--accent)' }} />
        <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          {t('intel.replay_empty_title', { defaultValue: 'No events logged yet to replay' })}
        </h3>
        <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
          {t('intel.replay_empty_desc', {
            defaultValue: 'Log meals, caffeine, sleep, pills, water, or vitals to trace the prior 6–72 hours behind any spike or symptom.',
          })}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Trigger Selector (4 cols) */}
      <div
        className="lg:col-span-4 p-4 rounded-2xl border space-y-3"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            {t('intel.select_trigger', { defaultValue: 'Select Trigger Event' })}
          </h3>
          <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {triggers.length}
          </span>
        </div>

        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {triggers.map((ev) => {
            const isSelected = activeTrigger?.id === ev.id;
            const dotColor =
              ev.severity === 'critical'
                ? 'var(--status-bad-solid)'
                : ev.severity === 'warn'
                ? 'var(--status-warn-solid)'
                : 'var(--status-good-solid)';
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => setSelectedId(ev.id)}
                className="w-full text-start p-3 rounded-xl border transition flex items-start gap-2.5"
                style={{
                  background: isSelected ? 'var(--surface-active)' : 'var(--bg-secondary)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-light)',
                }}
              >
                <span className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: dotColor }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {ev.title}
                    </span>
                    <span className="text-[10px] tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {ev.isoDate.slice(5, 10)}
                    </span>
                  </div>
                  {ev.summary && (
                    <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {ev.summary}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Causal Feed (8 cols) */}
      <div
        className="lg:col-span-8 p-5 rounded-2xl border space-y-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <i className="fa-solid fa-clock-rotate-left" style={{ color: 'var(--accent)' }} />
              {t('intel.replay_title', { defaultValue: 'Root-Cause Replay' })}
            </h3>
            {activeTrigger && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {activeTrigger.title} · {activeTrigger.isoDate.slice(0, 16).replace('T', ' ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
            {([6, 24, 48, 72] as ReplayWindowHours[]).map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => setWindowHours(hrs)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums transition"
                style={{
                  background: windowHours === hrs ? 'var(--accent)' : 'transparent',
                  color: windowHours === hrs ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {hrs}h
              </button>
            ))}
          </div>
        </div>

        {replay && (
          <>
            {/* Window Totals Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              {[
                { label: t('intel.stat_caffeine', { defaultValue: 'Caffeine' }), val: `${replay.summary.caffeineMg} mg`, icon: 'fa-mug-hot' },
                { label: t('intel.stat_water', { defaultValue: 'Water' }), val: `${replay.summary.waterMl} ml`, icon: 'fa-glass-water' },
                { label: t('intel.stat_sleep', { defaultValue: 'Avg Sleep' }), val: replay.summary.avgSleepHours !== null ? `${replay.summary.avgSleepHours} h` : '—', icon: 'fa-moon' },
                { label: t('intel.stat_pills', { defaultValue: 'Pills & Meals' }), val: `${replay.summary.pillsTaken} / ${replay.summary.mealsLogged}`, icon: 'fa-pills' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3 rounded-xl border"
                  style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}
                >
                  <div className="text-[10px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    <i className={`fa-solid ${stat.icon}`} style={{ color: 'var(--accent)' }} />
                    {stat.label}
                  </div>
                  <div className="text-base font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>

            {replay.precedingEvents.length === 0 ? (
              <p className="text-xs p-4 rounded-xl border border-dashed text-center" style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}>
                {t('intel.replay_none_in_window', { defaultValue: 'No other logged entries inside this look-back window. Try expanding to 48h or 72h.' })}
              </p>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {replay.precedingEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl border flex items-center justify-between gap-3"
                    style={{
                      background:
                        ev.severity === 'critical'
                          ? 'var(--status-bad-bg)'
                          : ev.severity === 'warn'
                          ? 'var(--status-warn-bg)'
                          : 'var(--bg-secondary)',
                      borderColor: 'var(--border-light)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        dir="ltr"
                        className="text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-md shrink-0"
                        style={{ background: 'var(--surface)', color: 'var(--text-secondary)' }}
                      >
                        {formatRelativeOffset(replay.trigger.timestampMs, ev.timestampMs)}
                      </span>
                      <i className={`fa-solid ${CATEGORY_ICON[ev.category]} text-xs shrink-0`} style={{ color: 'var(--accent)' }} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                          {ev.title}
                        </div>
                        {ev.summary && (
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            {ev.summary}
                          </div>
                        )}
                      </div>
                    </div>
                    {onNavigateOrgan && (
                      <button
                        type="button"
                        onClick={() => onNavigateOrgan(ev.organId)}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 uppercase"
                        style={{ background: 'var(--surface)', borderColor: 'var(--border-medium)', color: 'var(--text-secondary)' }}
                      >
                        {t(`organs.${ev.organId}`, { defaultValue: ev.organId })}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// 2. N-OF-1 SELF-EXPERIMENT PANEL
// ─────────────────────────────────────────────────────────────

export const ExperimentsPanel: React.FC = () => {
  const { t } = useTranslation();
  const [experiments, setExperiments] = useState<ExperimentDefinition[]>(() => loadExperiments());
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [metric, setMetric] = useState<ExperimentMetricKey>('sleep_quality');
  const [goalDirection, setGoalDirection] = useState<ExperimentGoalDirection>('higher');
  const [durationDays, setDurationDays] = useState(14);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    return subscribeOmniData(() => {
      setExperiments(loadExperiments());
      setVersion((v) => v + 1);
    });
  }, []);

  const today = getTodayLocalDate();
  const evaluations = useMemo(
    () => experiments.map((exp) => evaluateExperiment(exp, today)),
    [experiments, today, version]
  );

  const createExperiment = (payload: Omit<ExperimentDefinition, 'id' | 'startDate' | 'status' | 'createdAt'>) => {
    const cleanTitle = payload.title.trim();
    if (!cleanTitle) return;
    const item: ExperimentDefinition = {
      ...payload,
      title: cleanTitle,
      id: `exp-${Date.now()}`,
      startDate: today,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...experiments];
    setExperiments(next);
    saveExperiments(next);
    setTitle('');
    setHypothesis('');
    setShowForm(false);
  };

  const toggleComplete = (id: string) => {
    const next = experiments.map((e) =>
      e.id === id ? { ...e, status: (e.status === 'completed' ? 'active' : 'completed') as 'active' | 'completed', updatedAt: new Date().toISOString() } : e
    );
    setExperiments(next);
    saveExperiments(next);
  };

  const removeExperiment = (id: string) => {
    const next = experiments.filter((e) => e.id !== id);
    setExperiments(next);
    saveExperiments(next);
  };

  return (
    <div className="space-y-5">
      {/* Header & Quick Templates */}
      <div
        className="p-5 rounded-2xl border space-y-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <i className="fa-solid fa-flask-vial" style={{ color: 'var(--accent)' }} />
              {t('intel.exp_title', { defaultValue: 'N-of-1 Self-Experiments' })}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('intel.exp_subtitle', {
                defaultValue: 'Compare your trial period directly against your own personal baseline using Cohen’s d effect size — 100% locally.',
              })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold transition hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            {showForm
              ? t('common.cancel', { defaultValue: 'Cancel' })
              : `+ ${t('intel.exp_new', { defaultValue: 'New Trial' })}`}
          </button>
        </div>

        {/* One-Click Evidence Templates */}
        <div className="flex flex-wrap gap-2">
          {EXPERIMENT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.title}
              type="button"
              onClick={() => createExperiment(tpl)}
              className="px-3 py-1.5 rounded-xl border text-xs font-medium transition hover:border-[var(--accent)]"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
            >
              + {tpl.title} ({tpl.durationDays}d)
            </button>
          ))}
        </div>

        {showForm && (
          <div
            className="p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-2 gap-3"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-medium)' }}
          >
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('intel.exp_name_placeholder', { defaultValue: 'Trial name (e.g., Magnesium before bed)' })}
              className="px-3 py-2 rounded-lg border text-xs"
              style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
            />
            <input
              type="text"
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              placeholder={t('intel.exp_hyp_placeholder', { defaultValue: 'Expected outcome (optional)' })}
              className="px-3 py-2 rounded-lg border text-xs"
              style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
            />
            <select
              value={metric}
              onChange={(e) => {
                const next = e.target.value as ExperimentMetricKey;
                setMetric(next);
                setGoalDirection(EXPERIMENT_METRIC_META[next].defaultGoal);
              }}
              className="px-3 py-2 rounded-lg border text-xs"
              style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
            >
              {Object.entries(EXPERIMENT_METRIC_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label} ({m.unit})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <select
                value={goalDirection}
                onChange={(e) => setGoalDirection(e.target.value as ExperimentGoalDirection)}
                className="flex-1 px-3 py-2 rounded-lg border text-xs"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
              >
                <option value="higher">{t('intel.exp_goal_higher', { defaultValue: 'Higher is better' })}</option>
                <option value="lower">{t('intel.exp_goal_lower', { defaultValue: 'Lower is better' })}</option>
              </select>
              <input
                type="number"
                min={7}
                max={30}
                value={durationDays}
                onChange={(e) => setDurationDays(Math.min(30, Math.max(7, Number(e.target.value) || 14)))}
                className="w-20 px-2.5 py-2 rounded-lg border text-xs tabular-nums"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={() => createExperiment({ title, hypothesis, metric, goalDirection, durationDays })}
                className="px-4 py-2 rounded-lg text-xs font-bold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                {t('intel.exp_start', { defaultValue: 'Start Trial' })}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active Trials Grid */}
      {evaluations.length === 0 ? (
        <div
          className="p-8 rounded-2xl border border-dashed text-center text-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}
        >
          {t('intel.exp_empty', { defaultValue: 'Pick a template above or create a custom trial to test what actually moves your numbers.' })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {evaluations.map((ev) => {
            const badgeStyle =
              ev.verdict === 'improved'
                ? { bg: 'var(--status-good-bg)', color: 'var(--status-good-text)' }
                : ev.verdict === 'worsened'
                ? { bg: 'var(--status-bad-bg)', color: 'var(--status-bad-text)' }
                : ev.verdict === 'neutral'
                ? { bg: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }
                : { bg: 'var(--status-warn-bg)', color: 'var(--status-warn-text)' };

            return (
              <div
                key={ev.experiment.id}
                className="p-5 rounded-2xl border space-y-3"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {ev.experiment.title}
                    </h4>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {EXPERIMENT_METRIC_META[ev.experiment.metric].label} · {ev.experiment.startDate} → {ev.endDate}
                    </p>
                  </div>
                  <span
                    className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0"
                    style={{ background: badgeStyle.bg, color: badgeStyle.color }}
                  >
                    {t(`intel.verdict_${ev.verdict}`, { defaultValue: ev.verdict })}
                  </span>
                </div>

                {ev.experiment.hypothesis && (
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {ev.experiment.hypothesis}
                  </p>
                )}

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>Day {ev.daysElapsed}/{ev.experiment.durationDays}</span>
                    <span>{ev.progressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-tertiary)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${ev.progressPct}%`, background: 'var(--accent)' }} />
                  </div>
                </div>

                {/* Stats Row */}
                <div className="grid grid-cols-3 gap-2 tabular-nums text-center">
                  <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {t('intel.exp_baseline', { defaultValue: 'Baseline' })} (n={ev.baselineCount})
                    </div>
                    <div className="text-sm font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>
                      {ev.baselineMean !== null ? `${ev.baselineMean}${ev.unit}` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {t('intel.exp_trial', { defaultValue: 'Trial' })} (n={ev.trialCount})
                    </div>
                    <div className="text-sm font-black mt-0.5" style={{ color: 'var(--accent)' }}>
                      {ev.trialMean !== null ? `${ev.trialMean}${ev.unit}` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {t('intel.exp_effect', { defaultValue: 'Delta / d' })}
                    </div>
                    <div className="text-sm font-black mt-0.5" dir="ltr" style={{ color: badgeStyle.color }}>
                      {ev.delta !== null ? `${ev.delta >= 0 ? '+' : ''}${ev.delta}` : '—'}
                      {ev.cohenD !== null ? <span className="text-[10px] font-normal ml-1">({ev.cohenD})</span> : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span style={{ color: 'var(--text-muted)' }}>
                    {t('intel.exp_confidence', { defaultValue: 'Confidence' })}:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>{ev.confidence}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleComplete(ev.experiment.id)}
                      className="px-2.5 py-1 rounded-lg border text-[10px] font-semibold"
                      style={{ borderColor: 'var(--border-medium)', color: 'var(--text-secondary)' }}
                    >
                      {ev.experiment.status === 'completed'
                        ? t('intel.exp_reopen', { defaultValue: 'Reopen' })
                        : t('intel.exp_finish', { defaultValue: 'Complete' })}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeExperiment(ev.experiment.id)}
                      className="px-2 py-1 rounded-lg text-[10px]"
                      style={{ color: 'var(--status-bad-text)' }}
                      aria-label={t('intel.delete_experiment')}
                    >
                      <i className="fa-solid fa-trash" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// 3. LAB DRIFT VELOCITY & DOCTOR VISIT BRIEF PANEL
// ─────────────────────────────────────────────────────────────

const DriftSparkline: React.FC<{ marker: LabDriftMarker }> = ({ marker }) => {
  if (marker.points.length < 2) return null;
  const vals = marker.points.map((p) => p.value);
  const min = Math.min(...vals, marker.normalMin ?? vals[0]);
  const max = Math.max(...vals, marker.normalMax ?? vals[0]);
  const span = Math.max(0.01, max - min);
  const w = 120;
  const h = 34;
  const coords = marker.points.map((p, i) => ({
    x: 4 + (i / Math.max(1, marker.points.length - 1)) * (w - 8),
    y: 4 + (h - 8) - ((p.value - min) / span) * (h - 8),
  }));
  const d = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const strokeColor =
    marker.status === 'out_of_range'
      ? 'var(--status-bad-solid)'
      : marker.status === 'drifting_toward_high' || marker.status === 'drifting_toward_low'
      ? 'var(--status-warn-solid)'
      : 'var(--accent)';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-28 h-8 shrink-0" aria-hidden="true">
      {marker.normalMax !== undefined && (
        <line
          x1={2}
          x2={w - 2}
          y1={4 + (h - 8) - ((marker.normalMax - min) / span) * (h - 8)}
          y2={4 + (h - 8) - ((marker.normalMax - min) / span) * (h - 8)}
          stroke="var(--border-heavy)"
          strokeDasharray="3 2"
          strokeWidth="0.9"
        />
      )}
      <path d={d} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="2.6" fill={strokeColor} />
    </svg>
  );
};

export const LabDriftBriefPanel: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [version, setVersion] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => subscribeOmniData(() => setVersion((v) => v + 1)), []);

  const today = getTodayLocalDate();
  const brief = useMemo(() => buildDoctorVisitBrief(today), [today, version]);
  const markdown = useMemo(() => formatVisitBriefMarkdown(brief), [brief]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied gracefully
    }
  };

  const handleDownloadMd = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-visit-brief-${today}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintDossier = () => {
    let from = '';
    let to = '';
    let userName = '';
    try {
      from = localStorage.getItem('omni_report_from') || '';
      to = localStorage.getItem('omni_report_to') || '';
      userName = localStorage.getItem('omni_user_name') || '';
    } catch {}
    const settings = getSettings();
    const selected = settings.selectedTrackersForExport && settings.selectedTrackersForExport.length
      ? settings.selectedTrackersForExport
      : [];
    exportToClinicalPDF(exportAllData(), {
      selectedTrackers: selected,
      dateRange: from || to ? { from, to } : undefined,
      userName: userName || undefined,
      isRTL: i18n.language === 'fa' || i18n.language === 'ar',
      t,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Lab Drift Velocity (6 cols) */}
      <div
        className="lg:col-span-6 p-5 rounded-2xl border space-y-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <i className="fa-solid fa-wave-square" style={{ color: 'var(--accent)' }} />
              {t('intel.lab_title', { defaultValue: 'Lab Drift Velocity' })}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('intel.lab_subtitle', {
                defaultValue: 'Detects markers drifting toward a reference limit before they cross it.',
              })}
            </p>
          </div>
          <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {brief.labDrifts.length}
          </span>
        </div>

        {brief.labDrifts.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed text-center text-xs" style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}>
            {t('intel.lab_empty', {
              defaultValue: 'Add lab readings in Medical → Lab Results (HbA1c, Ferritin, LDL, eGFR, TSH, Vitamin D) to compute rate-of-change alerts.',
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {brief.labDrifts.map((m) => {
              const st =
                m.status === 'out_of_range'
                  ? { bg: 'var(--status-bad-bg)', color: 'var(--status-bad-text)', label: t('intel.lab_out', { defaultValue: 'Out of Range' }) }
                  : m.status === 'drifting_toward_high' || m.status === 'drifting_toward_low'
                  ? { bg: 'var(--status-warn-bg)', color: 'var(--status-warn-text)', label: t('intel.lab_drifting', { defaultValue: 'Drifting' }) }
                  : { bg: 'var(--status-good-bg)', color: 'var(--status-good-text)', label: t('intel.lab_stable', { defaultValue: 'Stable' }) };
              return (
                <div
                  key={m.key}
                  className="p-3.5 rounded-xl border flex items-center justify-between gap-3"
                  style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                        {m.testName}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: st.bg, color: st.color }}>
                        {st.label}
                      </span>
                    </div>
                    <div className="text-xs tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {m.latestValue} {m.unit}
                      </strong>
                      {m.slopePerMonth !== null && (
                        <span dir="ltr">
                          {m.slopePerMonth >= 0 ? '+' : ''}
                          {m.slopePerMonth} {m.unit}/mo
                        </span>
                      )}
                      {m.projectedDaysToBoundary !== null && (
                        <span style={{ color: 'var(--status-warn-text)' }}>
                          ~{m.projectedDaysToBoundary}d → {m.boundarySide}
                        </span>
                      )}
                      {m.points.length > 0 && (
                        <span dir="ltr" style={{ color: 'var(--text-muted)' }}>
                          {t('export_doc.date', { defaultValue: 'Date' })}: {m.points[m.points.length - 1].date}
                        </span>
                      )}
                    </div>
                  </div>
                  <DriftSparkline marker={m} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Doctor Visit Brief (6 cols) */}
      <div
        className="lg:col-span-6 p-5 rounded-2xl border space-y-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <i className="fa-solid fa-file-medical" style={{ color: 'var(--accent)' }} />
              {t('intel.brief_title', { defaultValue: 'Doctor Visit Brief' })}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('intel.brief_subtitle', {
                defaultValue: 'One-page local summary of active meds, trend shifts, and questions to bring.',
              })}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
            >
              {copied ? '✓ ' + t('common.copied', { defaultValue: 'Copied' }) : t('common.copy', { defaultValue: 'Copy' })}
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              .md
            </button>
            <button
              type="button"
              onClick={handlePrintDossier}
              title={t('synergy.print_dossier', { defaultValue: 'Print Doctor Dossier' })}
              className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
            >
              <i className="fa-solid fa-print" />
              <span>{t('synergy.print_dossier', { defaultValue: 'Print Doctor Dossier' })}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3 text-xs">
          {brief.synergyAlerts.length > 0 && (
            <div className="p-3 rounded-xl border space-y-2" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_alerts', { defaultValue: 'Findings & Alerts' })}
              </div>
              <div className="space-y-2">
                {brief.synergyAlerts.map((a, i) => {
                  const bad = a.category === 'critical';
                  return (
                    <div
                      key={`${a.title}-${i}`}
                      className="p-2.5 rounded-lg border space-y-1"
                      style={{
                        background: bad ? 'var(--status-bad-bg)' : 'var(--status-warn-bg)',
                        borderColor: bad ? 'var(--status-bad-text)' : 'var(--status-warn-text)',
                      }}
                    >
                      <div className="font-bold text-[11px]" style={{ color: bad ? 'var(--status-bad-text)' : 'var(--status-warn-text)' }}>
                        {a.category.toUpperCase()} · {a.title}
                      </div>
                      {a.description && (
                        <div style={{ color: 'var(--text-primary)' }}>{a.description}</div>
                      )}
                      {a.action && (
                        <div style={{ color: 'var(--text-secondary)' }}>
                          <strong>{t('synergy.protocol', { defaultValue: 'Protocol' })}:</strong> {a.action}
                        </div>
                      )}
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {a.organ ? `${a.organ} · ` : ''}{a.at}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {brief.vitals.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_vitals', { defaultValue: 'Latest Vitals' })}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 tabular-nums">
                {brief.vitals.map((v) => (
                  <div key={v.label} style={{ color: 'var(--text-secondary)' }}>
                    {v.label}: <strong style={{ color: 'var(--text-primary)' }}>{v.value}</strong>
                    {v.at && <span className="text-[10px] block" style={{ color: 'var(--text-muted)' }}>{v.at}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {brief.activeMeds.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_meds', { defaultValue: 'Active Medications & Supplements' })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {brief.activeMeds.map((m, i) => (
                  <span
                    key={`${m.name}-${i}`}
                    className="px-2 py-0.5 rounded-md border text-[11px]"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
                  >
                    {m.name}{m.dosage ? ` · ${m.dosage}` : ''}{m.at ? ` · ${m.at}` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {brief.organSummaries.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_organs', { defaultValue: 'Organ & System Status' })}
              </div>
              <div className="space-y-1">
                {brief.organSummaries.map((o, i) => (
                  <div key={`${o.label}-${i}`} style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{o.label}:</strong> {o.detail}
                    {o.at && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}> · {o.at}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {brief.drugCautions.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_cautions', { defaultValue: 'Medication & Nutrient Timing' })}
              </div>
              <ul className="space-y-1 list-disc list-inside" style={{ color: 'var(--text-secondary)' }}>
                {brief.drugCautions.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          {brief.correlations.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_correlations', { defaultValue: 'Personal Correlations' })}
              </div>
              <div className="space-y-1">
                {brief.correlations.map((c, i) => (
                  <div key={`${c.label}-${i}`} style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{c.label}:</strong> {c.delta}
                    {c.summary ? ` — ${c.summary}` : ''}{c.at ? ` (${c.at})` : ''}
                  </div>
                ))}
              </div>
            </div>
          )}

          {brief.experiments.length > 0 && (
            <div className="p-3 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
              <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('intel.brief_experiments', { defaultValue: 'Self-Experiments' })}
              </div>
              <div className="space-y-1">
                {brief.experiments.map((e, i) => (
                  <div key={`${e.title}-${i}`} style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{e.title}:</strong> {e.verdict} ({e.deltaText})
                    {e.startDate ? ` · ${e.startDate}` : ''}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3 rounded-xl border space-y-2" style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)' }}>
            <div className="font-bold uppercase text-[10px]" style={{ color: 'var(--accent)' }}>
              {t('intel.brief_questions', { defaultValue: 'Questions to Ask Your Doctor' })}
            </div>
            <ol className="space-y-1.5 list-decimal list-inside leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              {brief.suggestedQuestions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
