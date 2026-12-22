import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { subscribeOmniData } from '../utils/omniStore';
import {
  CaffeineCurvePoint,
  computeSynergyReport,
  FullBodySynergyReport,
} from '../utils/synergyEngine';
import {
  ExperimentsPanel,
  LabDriftBriefPanel,
  RootCauseReplayPanel,
} from './IntelligencePanels';

type SynergyTab = 'matrix' | 'replay' | 'experiments' | 'labs';

interface SynergyDashboardProps {
  onOpenQuickLog?: () => void;
  onNavigateOrgan?: (organId: string) => void;
}

const CaffeineDecayChart: React.FC<{ curve: CaffeineCurvePoint[] }> = ({ curve }) => {
  const { t } = useTranslation();
  if (!curve.length) return null;
  const maxVal = Math.max(100, ...curve.map((p) => p.mgRemaining));
  const w = 320;
  const h = 112;
  const padX = 24;
  const padY = 16;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;

  const points = curve.map((p, i) => {
    const x = padX + (i / Math.max(1, curve.length - 1)) * plotW;
    const y = padY + plotH - (p.mgRemaining / maxVal) * plotH;
    return { ...p, x, y };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`;
  const thresholdY = padY + plotH - (50 / maxVal) * plotH;
  const bedPoint = points.find((p) => p.isBedtime);

  return (
    <div className="pt-1" dir="ltr">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible" role="img" aria-label={t('synergy.caffeine_decay_curve')}>
        <defs>
          <linearGradient id="cafFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* Sleep threshold line (50 mg) */}
        <line
          x1={padX}
          y1={thresholdY}
          x2={w - padX}
          y2={thresholdY}
          stroke="var(--status-warn-solid)"
          strokeWidth="1"
          strokeDasharray="4 3"
          opacity="0.7"
        />
        <path d={areaPath} fill="url(#cafFill)" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {bedPoint && (
          <g>
            <circle cx={bedPoint.x} cy={bedPoint.y} r="4" fill="var(--status-warn-solid)" stroke="var(--surface)" strokeWidth="1.5" />
          </g>
        )}
        <g>
          <rect
            x={w - padX - 88}
            y={thresholdY - 13}
            width={88}
            height={12}
            rx={4}
            fill="var(--surface)"
            opacity="0.92"
          />
          <text
            x={w - padX - 3}
            y={thresholdY - 4.5}
            textAnchor="end"
            fontSize="7.5"
            fill="var(--status-warn-text)"
            fontWeight="600"
          >
            50mg sleep threshold
          </text>
        </g>
        {/* Axis labels (every 3 hours) */}
        {points
          .filter((_, idx) => idx % 3 === 0 || idx === points.length - 1)
          .map((pt) => (
            <text
              key={pt.hourOffset}
              x={pt.x}
              y={h - 2}
              textAnchor="middle"
              fontSize="8.5"
              fill="var(--text-muted)"
            >
              {pt.clockLabel}
            </text>
          ))}
      </svg>
    </div>
  );
};

export const SynergyDashboard: React.FC<SynergyDashboardProps> = ({
  onOpenQuickLog,
  onNavigateOrgan,
}) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [report, setReport] = useState<FullBodySynergyReport>(() => computeSynergyReport());
  const [activeTab, setActiveTab] = useState<SynergyTab>('matrix');

  useEffect(() => {
    const refresh = () => setReport(computeSynergyReport());
    refresh();
    const unsub = subscribeOmniData(refresh);
    const interval = setInterval(refresh, 60000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, []);

  const handlePrintDossier = () => {
    window.print();
  };

  const scoreVal = report.overallSynergyScore;

  return (
    <div className="space-y-6 animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Top Banner: Synergy Score & Quick Log Trigger */}
      <div
        className="p-6 rounded-2xl border relative overflow-hidden"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border-light)',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-5">
            <div className="relative flex items-center justify-center shrink-0">
              <svg className="w-24 h-24 transform -rotate-90" viewBox="0 0 96 96">
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="var(--border-light)"
                  strokeWidth="8"
                  fill="transparent"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="var(--accent)"
                  strokeWidth="8"
                  strokeDasharray={251.2}
                  strokeDashoffset={251.2 * (1 - (scoreVal ?? 0) / 100)}
                  strokeLinecap="round"
                  style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                  fill="transparent"
                />
              </svg>
              <div className="absolute flex flex-col items-center tabular-nums">
                <span className="text-2xl font-black" style={{ color: 'var(--text-primary)' }}>
                  {scoreVal !== null ? scoreVal : '—'}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  {t('synergy.score')}
                </span>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className="font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {t('synergy.oracle')}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  • {t('synergy.zero_cloud')} · {report.dataCoverageCount}/{report.dataCoverageTotal}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black mt-1" style={{ color: 'var(--text-primary)' }}>
                {t('synergy.title')}
              </h2>
              <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t('synergy.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenQuickLog && (
              <button
                type="button"
                onClick={onOpenQuickLog}
                className="px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition active:scale-95 hover:opacity-90"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-text)',
                  boxShadow: 'var(--shadow-brand)',
                }}
              >
                <i className="fa-solid fa-bolt" />
                <span>{t('synergy.quick_log_hud')}</span>
                <kbd
                  dir="ltr"
                  className="hidden sm:inline text-[9px] px-1.5 py-0.5 rounded font-mono"
                  style={{ background: 'rgba(0,0,0,0.18)', color: 'var(--accent-text)' }}
                >
                  ⌘+Shift+O
                </kbd>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintDossier}
              className="px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition"
              style={{
                background: 'var(--bg-secondary)',
                borderColor: 'var(--border-medium)',
                color: 'var(--text-primary)',
              }}
            >
              <i className="fa-solid fa-file-medical" style={{ color: 'var(--accent)' }} />
              <span>{t('synergy.print_dossier')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Intelligence Workspace Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
      >
        {(
          [
            { id: 'matrix', icon: 'fa-network-wired', label: t('intel.tab_matrix', { defaultValue: 'Synergy Matrix' }) },
            { id: 'replay', icon: 'fa-clock-rotate-left', label: t('intel.tab_replay', { defaultValue: '72h Replay' }) },
            { id: 'experiments', icon: 'fa-flask-vial', label: t('intel.tab_experiments', { defaultValue: 'N-of-1 Trials' }) },
            { id: 'labs', icon: 'fa-file-medical', label: t('intel.tab_labs', { defaultValue: 'Labs & Brief' }) },
          ] as { id: SynergyTab; icon: string; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="flex-1 min-w-[120px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition"
              style={{
                background: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <i className={`fa-solid ${tab.icon}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'replay' && <RootCauseReplayPanel onNavigateOrgan={onNavigateOrgan} />}
      {activeTab === 'experiments' && <ExperimentsPanel />}
      {activeTab === 'labs' && <LabDriftBriefPanel />}

      {/* Main Grid */}
      {activeTab === 'matrix' && <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Pharmacokinetics + Caffeine Curve + Real Interactions (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 rounded-2xl border space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center"
                  style={{ background: 'var(--status-warn-bg)', color: 'var(--status-warn-text)' }}
                >
                  <i className="fa-solid fa-mug-hot text-sm" />
                </div>
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    {t('synergy.caffeine_metabolism')}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    t½ {report.pharmacokinetics.halfLifeHours.toFixed(1)}h · {String(report.pharmacokinetics.bedtimeHour).padStart(2, '0')}:00
                  </p>
                </div>
              </div>
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                style={{
                  background: report.pharmacokinetics.caffeineWarning
                    ? 'var(--status-warn-bg)'
                    : 'var(--status-good-bg)',
                  color: report.pharmacokinetics.caffeineWarning
                    ? 'var(--status-warn-text)'
                    : 'var(--status-good-text)',
                }}
              >
                {report.pharmacokinetics.caffeineWarning ? t('synergy.sleep_impact') : t('synergy.optimal')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="p-3.5 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {t('synergy.active_in_blood')}
                </span>
                <p className="text-2xl font-black mt-1" style={{ color: 'var(--accent)' }}>
                  {report.pharmacokinetics.circulatingCaffeineMg} <span className="text-xs font-normal">mg</span>
                </p>
              </div>

              <div className="p-3.5 rounded-xl border" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {t('synergy.projected_bedtime')}
                </span>
                <p
                  className="text-2xl font-black mt-1"
                  style={{
                    color: report.pharmacokinetics.bedtimeProjectedCaffeineMg > 50
                      ? 'var(--status-warn-text)'
                      : 'var(--status-good-text)',
                  }}
                >
                  {report.pharmacokinetics.bedtimeProjectedCaffeineMg} <span className="text-xs font-normal">mg</span>
                </p>
              </div>
            </div>

            <CaffeineDecayChart curve={report.pharmacokinetics.decayCurve} />

            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('synergy.caffeine_tip')}
            </p>
          </div>

          {/* Dynamic Nutrient & Medication Timing Cautions */}
          <div className="p-5 rounded-2xl border space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-sm" style={{ color: 'var(--status-warn-text)' }} />
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  {t('synergy.nutrient_cautions')}
                </h3>
              </div>
              <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {report.pharmacokinetics.activeDrugInteractions.length}
              </span>
            </div>

            {report.pharmacokinetics.activeDrugInteractions.length === 0 ? (
              <p className="text-xs leading-relaxed p-3 rounded-xl border border-dashed" style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}>
                {t('synergy.no_interactions_today', {
                  defaultValue: 'No conflicts detected across today’s logged supplements, medications, and caffeine.',
                })}
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {report.pharmacokinetics.activeDrugInteractions.map((warn) => (
                  <div
                    key={warn.id}
                    className="p-3 rounded-xl border flex items-start gap-2.5"
                    style={{ background: 'var(--status-warn-bg)', borderColor: 'var(--border-medium)' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ background: 'var(--status-warn-solid)' }} />
                    <p className="leading-relaxed font-medium" style={{ color: 'var(--text-primary)' }}>
                      {t(warn.ruleKey, { defaultValue: warn.fallbackText })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Cascade Insights + Personal Correlations (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                {t('synergy.cascade_insights')}
              </h3>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {report.insights.length} {t('synergy.active_notes')}
              </span>
            </div>

            {!report.hasAnyData ? (
              <div
                className="p-8 rounded-2xl border border-dashed text-center space-y-3"
                style={{ borderColor: 'var(--border-medium)', background: 'var(--surface)' }}
              >
                <i className="fa-solid fa-wave-square text-2xl" style={{ color: 'var(--accent)' }} />
                <h4 className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {t('synergy.empty_title', { defaultValue: 'Start logging to unlock live organ synergy' })}
                </h4>
                <p className="text-xs max-w-sm mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('synergy.empty_desc', {
                    defaultValue: 'Log water, blood pressure, glucose, sleep, or caffeine using Quick Log (⌘+Shift+O). Omni never fabricates placeholder readings.',
                  })}
                </p>
                {onOpenQuickLog && (
                  <button
                    type="button"
                    onClick={onOpenQuickLog}
                    className="px-4 py-2 rounded-xl text-xs font-bold transition hover:opacity-90"
                    style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    + {t('synergy.log_first', { defaultValue: 'Log First Entry' })}
                  </button>
                )}
              </div>
            ) : report.insights.length === 0 ? (
              <div
                className="p-8 rounded-2xl border border-dashed text-center space-y-2"
                style={{ borderColor: 'var(--border-medium)', background: 'var(--surface)' }}
              >
                <i className="fa-solid fa-circle-check text-2xl" style={{ color: 'var(--status-good-solid)' }} />
                <h4 className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {t('synergy.optimal_homeostasis')}
                </h4>
                <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
                  {t('synergy.optimal_homeostasis_desc')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {report.insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="p-4 rounded-xl border transition"
                    style={{
                      background: ins.category === 'critical' ? 'var(--status-bad-bg)' : 'var(--status-warn-bg)',
                      borderColor: ins.category === 'critical' ? 'var(--status-bad-solid)' : 'var(--status-warn-solid)',
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            background: ins.category === 'critical' ? 'var(--status-bad-solid)' : 'var(--status-warn-solid)',
                          }}
                        />
                        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                          {t(`synergy.insight_${ins.id}_title`, { defaultValue: ins.title })}
                        </h4>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs">
                        {ins.primaryOrgan && onNavigateOrgan && (
                          <button
                            type="button"
                            onClick={() => onNavigateOrgan(ins.primaryOrgan)}
                            className="px-2 py-0.5 rounded font-semibold text-[10px] border uppercase"
                            style={{ background: 'var(--surface)', borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
                          >
                            {t(`organs.${ins.primaryOrgan}`, { defaultValue: ins.primaryOrgan })}
                          </button>
                        )}
                        {ins.secondaryOrgan && onNavigateOrgan && (
                          <>
                            <span style={{ color: 'var(--text-muted)' }}>{isRTL ? '←' : '→'}</span>
                            <button
                              type="button"
                              onClick={() => onNavigateOrgan(ins.secondaryOrgan!)}
                              className="px-2 py-0.5 rounded font-semibold text-[10px] border uppercase"
                              style={{ background: 'var(--surface)', borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
                            >
                              {t(`organs.${ins.secondaryOrgan}`, { defaultValue: ins.secondaryOrgan })}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {t(`synergy.insight_${ins.id}_desc`, { defaultValue: ins.description, ...(ins.params || {}) })}
                    </p>

                    <div
                      className="mt-3 p-2.5 rounded-lg border flex items-start gap-2 text-xs"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
                    >
                      <i className="fa-solid fa-lightbulb mt-0.5" style={{ color: 'var(--accent)' }} />
                      <div>
                        <span className="font-semibold" style={{ color: 'var(--accent)' }}>{t('synergy.protocol')} </span>
                        <span style={{ color: 'var(--text-primary)' }}>
                          {t(`synergy.insight_${ins.id}_action`, { defaultValue: ins.actionableStep })}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Personal Offline Correlation Engine */}
          <div className="p-5 rounded-2xl border space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                <i className="fa-solid fa-chart-line" style={{ color: 'var(--accent)' }} />
                {t('synergy.correlations_title', { defaultValue: 'Personal Offline Correlations' })}
              </h3>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {report.correlations.length}
              </span>
            </div>

            {report.correlations.length === 0 ? (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {t('synergy.correlations_empty', {
                  defaultValue: 'Keep logging for 4+ days to surface personal patterns between caffeine, hydration, activity, sleep, and glucose — computed 100% locally.',
                })}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {report.correlations.map((c) => (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-xl border space-y-1.5"
                    style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wide" style={{ color: 'var(--text-primary)' }}>
                        {c.metricA} ↔ {c.metricB}
                      </span>
                      <span
                        dir="ltr"
                        className="font-bold tabular-nums px-2 py-0.5 rounded-full text-[10px]"
                        style={{
                          background:
                            c.direction === 'positive'
                              ? 'var(--status-good-bg)'
                              : c.direction === 'negative'
                              ? 'var(--status-warn-bg)'
                              : 'var(--bg-tertiary)',
                          color:
                            c.direction === 'positive'
                              ? 'var(--status-good-text)'
                              : c.direction === 'negative'
                              ? 'var(--status-warn-text)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {c.deltaValue >= 0 ? `+${c.deltaValue}` : c.deltaValue}
                        {c.deltaUnit}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {t(c.summaryKey, { defaultValue: c.fallbackSummary, delta: c.deltaValue })}
                    </p>
                    <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {c.daysCompared} {t('common.days')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>}
    </div>
  );
};
