import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { safeJsonParse, subscribeOmniData } from '../../utils/omniStore';
import { computeSynergyReport } from '../../utils/synergyEngine';
import {
  ATLAS_LAYERS,
  ATLAS_ORGAN_ANCHORS,
  AtlasLayerId,
  AtlasViewSide,
  statusHex,
} from './atlasConfig';
import { Anatomy3DViewer, isWebGLAvailable } from './Anatomy3DViewer';
import { PhotorealAtlasViewer } from './PhotorealAtlasViewer';
import { AnatomySex } from './realAnatomyLoader';

export interface BodyMapOrgan {
  id: string;
  iconClass: string;
}

export interface BodyMapOrganStatus {
  status: 'green' | 'yellow' | 'red';
  lastValue: string | React.ReactNode;
}

interface BodyMapProps {
  organs: BodyMapOrgan[];
  organStatuses: Record<string, BodyMapOrganStatus>;
  onNavigate: (organId: string) => void;
}

type RenderMode = '3d' | 'atlas';

const LAYER_PEEL_PRESET: Record<AtlasLayerId, number> = {
  surface: 0,
  muscular: 0.34,
  skeletal: 0.67,
  organs: 1,
};

const REGION_ORDER: { id: 'head' | 'chest' | 'abdomen' | 'pelvis' | 'system'; labelKey: string; fallback: string }[] = [
  { id: 'head', labelKey: 'anatomy.region_head', fallback: 'Head & Senses' },
  { id: 'chest', labelKey: 'anatomy.region_chest', fallback: 'Cardiopulmonary' },
  { id: 'abdomen', labelKey: 'anatomy.region_abdomen', fallback: 'Metabolic & Digestive' },
  { id: 'pelvis', labelKey: 'anatomy.region_pelvis', fallback: 'Pelvic & Renal' },
  { id: 'system', labelKey: 'anatomy.region_system', fallback: 'Structural Systems' },
];

export default function BodyMap({ organs, organStatuses, onNavigate }: BodyMapProps) {
  const { t } = useTranslation();

  // Default to 3D Twin on capable desktop GPUs, Photoreal Atlas on compact mobile or non-WebGL
  const [renderMode, setRenderMode] = useState<RenderMode>(() => {
    if (typeof window === 'undefined') return 'atlas';
    const isDesktop = window.innerWidth >= 900;
    return isDesktop && isWebGLAvailable() ? '3d' : 'atlas';
  });
  const [webglFallbackNotice, setWebglFallbackNotice] = useState(false);

  const [viewSide, setViewSide] = useState<AtlasViewSide>('front');
  const [depthPeel, setDepthPeel] = useState<number>(1); // start on vivid Internal Organs layer
  const [explodeLayers, setExplodeLayers] = useState<number>(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>('heart');
  const [anatomySex, setAnatomySex] = useState<AnatomySex>(() => {
    if (typeof localStorage === 'undefined') return 'male';
    return localStorage.getItem('omni_anatomy_sex') === 'female' ? 'female' : 'male';
  });
  const [dataRev, setDataRev] = useState(0);

  const handleSexChange = (next: AnatomySex) => {
    setAnatomySex(next);
    try {
      localStorage.setItem('omni_anatomy_sex', next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => subscribeOmniData(() => setDataRev((v) => v + 1)), []);

  const synergy = useMemo(() => computeSynergyReport(), [dataRev]);

  const activeSynergyLinks = useMemo(
    () =>
      synergy.insights
        .filter((ins) => ins.primaryOrgan && ins.secondaryOrgan)
        .map((ins) => ({
          from: ins.primaryOrgan,
          to: ins.secondaryOrgan!,
          severity: ins.category === 'critical' ? ('critical' as const) : ('warn' as const),
        })),
    [synergy]
  );

  const latestBpm = useMemo(() => {
    if (typeof localStorage === 'undefined') return 72;
    const bpList = safeJsonParse<any[]>(localStorage.getItem('omni_bp'), []);
    const bpm = Number(bpList[0]?.pulse || 0);
    return bpm >= 40 && bpm <= 180 ? bpm : 72;
  }, [dataRev]);

  const known = useMemo(() => new Set(organs.map((o) => o.id)), [organs]);
  const iconFor = (id: string) => organs.find((o) => o.id === id)?.iconClass ?? 'fas fa-circle-notch';

  const activeOrganId = hoveredId || focusedId;
  const activeOrganMeta = activeOrganId ? ATLAS_ORGAN_ANCHORS.find((a) => a.id === activeOrganId) : null;
  const activeOrganStatus = activeOrganId ? organStatuses[activeOrganId] : null;

  const groupedOrgans = useMemo(() => {
    return REGION_ORDER.map((reg) => ({
      ...reg,
      items: ATLAS_ORGAN_ANCHORS.filter((a) => a.region === reg.id && known.has(a.id)),
    })).filter((g) => g.items.length > 0);
  }, [known]);

  const activeLayerId: AtlasLayerId =
    depthPeel < 0.18 ? 'surface' : depthPeel < 0.5 ? 'muscular' : depthPeel < 0.83 ? 'skeletal' : 'organs';

  const handleSelectOrgan = (id: string) => {
    setFocusedId(id);
    const meta = ATLAS_ORGAN_ANCHORS.find((a) => a.id === id);
    if (meta && renderMode === 'atlas' && meta.preferredView !== viewSide && meta.back) {
      setViewSide(meta.preferredView);
    }
    onNavigate(id);
  };

  const handleJumpToOrgan = (id: string) => {
    setFocusedId(id);
    const meta = ATLAS_ORGAN_ANCHORS.find((a) => a.id === id);
    if (meta) {
      setViewSide(meta.preferredView);
      setDepthPeel(LAYER_PEEL_PRESET[meta.bestLayer]);
    }
  };

  const handleWebGLFallback = () => {
    setRenderMode('atlas');
    setWebglFallbackNotice(true);
  };

  const activeAlertCount = synergy.insights.length;
  const trackedCount = Object.values(organStatuses).filter(
    (s) => typeof s.lastValue !== 'string' || s.lastValue !== t('status.no_data')
  ).length;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Minimal Unboxed Spatial Header Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b" style={{ borderColor: 'var(--border-light)' }}>
        <div>
          <div className="text-xs font-medium tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {trackedCount} / {organs.length} {t('anatomy.tracked_label', { defaultValue: 'systems active' })}
            <span className="mx-2 opacity-40">·</span>
            {activeAlertCount} {t('anatomy.cascade_signals', { defaultValue: 'cascade signals' })}
            {latestBpm ? (
              <>
                <span className="mx-2 opacity-40">·</span>
                <span className="tabular-nums">{latestBpm} bpm</span>
              </>
            ) : null}
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
            {t('anatomy.title', { defaultValue: 'Interactive Human Atlas' })}
          </h2>
        </div>

        {/* Clean Segmented Mode & Layer Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-light)' }}
          >
            {ATLAS_LAYERS.map((layer) => {
              const active = activeLayerId === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setDepthPeel(LAYER_PEEL_PRESET[layer.id])}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors border"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    borderColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t(layer.labelKey, { defaultValue: layer.fallbackLabel })}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-light)' }}
          >
            <button
              type="button"
              onClick={() => handleSexChange('male')}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: anatomySex === 'male' ? 'var(--accent-soft)' : 'transparent',
                color: anatomySex === 'male' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <i className="fas fa-mars text-[10px]" />
              {t('anatomy.sex_male', { defaultValue: 'Male' })}
            </button>
            <button
              type="button"
              onClick={() => handleSexChange('female')}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: anatomySex === 'female' ? 'var(--accent-soft)' : 'transparent',
                color: anatomySex === 'female' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <i className="fas fa-venus text-[10px]" />
              {t('anatomy.sex_female', { defaultValue: 'Female' })}
            </button>
          </div>

          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-light)' }}
          >
            <button
              type="button"
              onClick={() => setRenderMode('3d')}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: renderMode === '3d' ? 'var(--accent)' : 'transparent',
                color: renderMode === '3d' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <i className="fas fa-cube text-[10px]" />
              {t('anatomy.mode_3d', { defaultValue: '3D Twin' })}
            </button>
            <button
              type="button"
              onClick={() => setRenderMode('atlas')}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: renderMode === 'atlas' ? 'var(--accent)' : 'transparent',
                color: renderMode === 'atlas' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <i className="fas fa-layer-group text-[10px]" />
              {t('anatomy.mode_atlas', { defaultValue: 'Atlas' })}
            </button>
          </div>
        </div>
      </div>

      {webglFallbackNotice && (
        <p className="text-xs px-3 py-2 rounded-lg border" style={{ background: 'var(--status-warn-bg)', borderColor: 'var(--border-medium)', color: 'var(--status-warn-text)' }}>
          {t('anatomy.webgl_fallback', {
            defaultValue: 'WebGL is unavailable on this device — showing the photorealistic multi-layer atlas instead.',
          })}
        </p>
      )}

      {/* 3-Zone Spatial Anatomy Cockpit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Clean Unboxed Organ Index (3 cols on desktop) */}
        <aside className="hidden lg:block lg:col-span-3 space-y-5">
          {groupedOrgans.map((group) => (
            <div key={group.id} className="space-y-1">
              <h3 className="text-[10px] font-bold uppercase tracking-wider px-2 pb-1" style={{ color: 'var(--text-muted)' }}>
                {t(group.labelKey, { defaultValue: group.fallback })}
              </h3>
              <div className="divide-y" style={{ borderColor: 'var(--border-light)' }}>
                {group.items.map((item) => {
                  const status = organStatuses[item.id]?.status ?? 'green';
                  const active = activeOrganId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectOrgan(item.id)}
                      onMouseEnter={() => {
                        setHoveredId(item.id);
                        setFocusedId(item.id);
                      }}
                      onMouseLeave={() => setHoveredId(null)}
                      className="w-full py-2 px-2 flex items-center justify-between gap-2 text-start rounded-lg transition"
                      style={{
                        background: active ? 'var(--surface-active)' : 'transparent',
                        borderColor: 'var(--border-light)',
                      }}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ background: statusHex(status) }}
                        />
                        <span
                          className="text-xs truncate"
                          style={{
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          {t(`organs.${item.id}`)}
                        </span>
                      </span>
                      <span className="text-[11px] tabular-nums shrink-0 truncate max-w-[82px]" style={{ color: 'var(--text-muted)' }}>
                        {organStatuses[item.id]?.lastValue ?? ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* CENTER: Photorealistic 3D / Multi-Layer Atlas Hero (6 cols) */}
        <section className="lg:col-span-6 flex flex-col items-center">
          {renderMode === '3d' ? (
            <Anatomy3DViewer
              organs={organs}
              organStatuses={organStatuses}
              selectedOrganId={focusedId}
              hoveredOrganId={hoveredId}
              onSelectOrgan={handleSelectOrgan}
              onHoverOrgan={setHoveredId}
              viewSide={viewSide}
              onViewSideChange={setViewSide}
              depthPeel={depthPeel}
              onDepthPeelChange={setDepthPeel}
              explodeLayers={explodeLayers}
              onExplodeLayersChange={setExplodeLayers}
              activeSynergyLinks={activeSynergyLinks}
              heartBpm={latestBpm}
              sex={anatomySex}
              onContextLostFallback={handleWebGLFallback}
            />
          ) : (
            <PhotorealAtlasViewer
              organs={organs}
              organStatuses={organStatuses}
              selectedOrganId={focusedId}
              hoveredOrganId={hoveredId}
              onSelectOrgan={handleSelectOrgan}
              onHoverOrgan={setHoveredId}
              viewSide={viewSide}
              onViewSideChange={setViewSide}
              depthPeel={depthPeel}
              onDepthPeelChange={setDepthPeel}
              activeSynergyLinks={activeSynergyLinks}
              sex={anatomySex}
            />
          )}
        </section>

        {/* RIGHT: Focused Organ Readout & Live Cascade Arcs (3 cols) */}
        <aside className="lg:col-span-3 space-y-5">
          {activeOrganId && activeOrganMeta && (
            <div className="p-5 rounded-2xl border space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <i className={iconFor(activeOrganId)} />
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      {t(`anatomy.region_${activeOrganMeta.region}`, { defaultValue: activeOrganMeta.region })}
                    </div>
                    <h3 className="text-base font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
                      {t(`organs.${activeOrganId}`)}
                    </h3>
                  </div>
                </div>
                <span
                  className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                  style={{ background: statusHex(activeOrganStatus?.status) }}
                />
              </div>

              <div className="pt-3 border-t flex items-baseline justify-between" style={{ borderColor: 'var(--border-light)' }}>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('anatomy.latest_reading', { defaultValue: 'Latest Reading' })}
                </span>
                <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {activeOrganStatus?.lastValue ?? t('status.no_data')}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(activeOrganId)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold transition hover:opacity-90 flex items-center justify-center gap-2"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                <span>{t('anatomy.open_tracker', { defaultValue: 'Open Tracker' })}</span>
                <i className="fas fa-arrow-right text-[10px]" />
              </button>
            </div>
          )}

          {/* Active Synergy Alerts linked to body */}
          <div className="space-y-2.5">
            <h3 className="text-[10px] font-bold uppercase tracking-wider px-1" style={{ color: 'var(--text-muted)' }}>
              {t('anatomy.live_cascades', { defaultValue: 'Live Organ Cascades' })}
            </h3>

            {synergy.insights.length === 0 ? (
              <p className="text-xs leading-relaxed px-1" style={{ color: 'var(--text-muted)' }}>
                {t('anatomy.no_cascades', {
                  defaultValue: 'No active cross-organ stress signals detected across your logged data.',
                })}
              </p>
            ) : (
              <div className="space-y-2">
                {synergy.insights.map((ins) => (
                  <button
                    key={ins.id}
                    type="button"
                    onClick={() => ins.primaryOrgan && handleJumpToOrgan(ins.primaryOrgan)}
                    className="w-full text-start p-3.5 rounded-xl border transition hover:opacity-95 space-y-1"
                    style={{
                      background: ins.category === 'critical' ? 'var(--status-bad-bg)' : 'var(--status-warn-bg)',
                      borderColor: 'var(--border-medium)',
                    }}
                  >
                    <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                      {t(`synergy.insight_${ins.id}_title`, { defaultValue: ins.title })}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {t(`organs.${ins.primaryOrgan}`, { defaultValue: ins.primaryOrgan })}
                      {ins.secondaryOrgan ? ` → ${t(`organs.${ins.secondaryOrgan}`, { defaultValue: ins.secondaryOrgan })}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Compact Organ Grid beneath the atlas */}
      <div className="lg:hidden grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-light)' }}>
        {organs.map((o) => {
          const st = organStatuses[o.id]?.status ?? 'green';
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => handleSelectOrgan(o.id)}
              className="p-3 rounded-xl border flex items-center gap-2.5 text-start transition active:scale-[0.98]"
              style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: statusHex(st) }} />
              <span className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {t(`organs.${o.id}`)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}