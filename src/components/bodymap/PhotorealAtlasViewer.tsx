import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ATLAS_LAYERS,
  ATLAS_ORGAN_ANCHORS,
  AtlasLayerId,
  AtlasViewSide,
  statusHex,
} from './atlasConfig';

export interface AtlasOrganStatus {
  status: 'green' | 'yellow' | 'red';
  lastValue: string | React.ReactNode;
}

interface PhotorealAtlasViewerProps {
  organs: { id: string; iconClass: string }[];
  organStatuses: Record<string, AtlasOrganStatus>;
  selectedOrganId: string | null;
  hoveredOrganId: string | null;
  onSelectOrgan: (id: string) => void;
  onHoverOrgan: (id: string | null) => void;
  viewSide: AtlasViewSide;
  onViewSideChange: (side: AtlasViewSide) => void;
  depthPeel: number; // 0 = Surface, 1 = Internal Organs
  onDepthPeelChange: (val: number) => void;
  activeSynergyLinks?: { from: string; to: string; severity: 'warn' | 'critical' }[];
  sex?: 'male' | 'female';
  compact?: boolean;
}

function getLayerWeights(depthPeel: number, side: AtlasViewSide): Record<AtlasLayerId, number> {
  const d = Math.max(0, Math.min(1, depthPeel));
  if (side === 'back') {
    // Smooth crossfade between posterior muscular plate and posterior organs/spine plate
    return {
      surface: 0,
      muscular: d >= 0.94 ? 0 : d <= 0.05 ? 1 : 1 - d,
      skeletal: 0,
      organs: d >= 0.94 ? 1 : d <= 0.05 ? 0 : d,
    };
  }
  if (d <= 0.05) {
    return { surface: 1, muscular: 0, skeletal: 0, organs: 0 };
  }
  if (d >= 0.94) {
    return { surface: 0, muscular: 0, skeletal: 0, organs: 1 };
  }
  // 4-stage front crossfade: 0.00 surface -> 0.33 muscular -> 0.66 skeletal -> 1.00 organs
  const w = (center: number) => Math.max(0, 1 - Math.abs(d - center) / 0.34);
  const raw = {
    surface: w(0),
    muscular: w(0.34),
    skeletal: w(0.67),
    organs: w(1),
  };
  const total = raw.surface + raw.muscular + raw.skeletal + raw.organs || 1;
  return {
    surface: Math.min(1, raw.surface / total + (raw.surface > 0.5 ? 0.25 : 0)),
    muscular: Math.min(1, raw.muscular / total + (raw.muscular > 0.5 ? 0.25 : 0)),
    skeletal: Math.min(1, raw.skeletal / total + (raw.skeletal > 0.5 ? 0.25 : 0)),
    organs: Math.min(1, raw.organs / total + (raw.organs > 0.5 ? 0.25 : 0)),
  };
}

export const PhotorealAtlasViewer: React.FC<PhotorealAtlasViewerProps> = ({
  organs,
  organStatuses,
  selectedOrganId,
  hoveredOrganId,
  onSelectOrgan,
  onHoverOrgan,
  viewSide,
  onViewSideChange,
  depthPeel,
  onDepthPeelChange,
  activeSynergyLinks = [],
  sex = 'male',
  compact = false,
}) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(1);

  const known = useMemo(() => new Set(organs.map((o) => o.id)), [organs]);
  const weights = useMemo(() => getLayerWeights(depthPeel, viewSide), [depthPeel, viewSide]);

  const visibleAnchors = useMemo(() => {
    return ATLAS_ORGAN_ANCHORS.filter((a) => {
      if (!known.has(a.id)) return false;
      if (viewSide === 'back') return Boolean(a.back);
      return true;
    });
  }, [known, viewSide]);

  const activeId = hoveredOrganId || selectedOrganId;
  const activeAnchor = visibleAnchors.find((a) => a.id === activeId);

  return (
    <div className="relative flex flex-col items-center w-full select-none">
      {/* Main 2:3 Atlas Frame */}
      <div
        className="relative w-full overflow-hidden rounded-2xl"
        style={{
          maxWidth: compact ? 360 : 500,
          aspectRatio: '2 / 3',
          background: '#070b0a',
          boxShadow: '0 24px 64px -20px rgba(0,0,0,0.55)',
          border: '1px solid var(--border-light)',
        }}
      >
        {/* Subtle studio radial ambient halo matching active theme accent */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 62%)',
          }}
        />

        {/* Zoomable Plate Stack */}
        <div
          className="relative w-full h-full transition-transform duration-300 ease-out"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: activeAnchor
              ? `${(viewSide === 'back' && activeAnchor.back ? activeAnchor.back : activeAnchor.front).x}% ${(viewSide === 'back' && activeAnchor.back ? activeAnchor.back : activeAnchor.front).y}%`
              : '50% 42%',
          }}
        >
          {ATLAS_LAYERS.map((layer) => {
            const opacity = weights[layer.id];
            if (opacity <= 0.01 && viewSide === 'back' && (layer.id === 'surface' || layer.id === 'skeletal')) {
              return null;
            }
            const src =
              sex === 'female'
                ? viewSide === 'back'
                  ? layer.femaleBackImage
                  : layer.femaleFrontImage
                : viewSide === 'back'
                  ? layer.backImage
                  : layer.frontImage;
            return (
              <img
                key={`${sex}-${viewSide}-${layer.id}`}
                src={src}
                alt={`${sex} ${layer.fallbackLabel} anatomy (${viewSide})`}
                draggable={false}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover transition-opacity duration-200"
                style={{
                  opacity,
                  mixBlendMode: 'lighten',
                }}
              />
            );
          })}

          {/* Synergy Cascade Curved Arcs */}
          {activeSynergyLinks.length > 0 && (
            <svg viewBox="0 0 100 150" className="pointer-events-none absolute inset-0 w-full h-full">
              {activeSynergyLinks.map((lnk, idx) => {
                const a = visibleAnchors.find((o) => o.id === lnk.from);
                const b = visibleAnchors.find((o) => o.id === lnk.to);
                if (!a || !b) return null;
                const pa = viewSide === 'back' && a.back ? a.back : a.front;
                const pb = viewSide === 'back' && b.back ? b.back : b.front;
                const ax = pa.x;
                const ay = pa.y * 1.5;
                const bx = pb.x;
                const by = pb.y * 1.5;
                const cx = (ax + bx) / 2 + (idx % 2 === 0 ? -14 : 14);
                const cy = (ay + by) / 2;
                const stroke = lnk.severity === 'critical' ? '#f87171' : '#fbbf24';
                return (
                  <path
                    key={`${lnk.from}-${lnk.to}-${idx}`}
                    d={`M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="0.65"
                    strokeDasharray="2 1.8"
                    opacity="0.88"
                  />
                );
              })}
            </svg>
          )}

          {/* Interactive Organ Hotspot Nodes */}
          {visibleAnchors.map((anchor) => {
            const basePt = viewSide === 'back' && anchor.back ? anchor.back : anchor.front;
            const pt =
              sex === 'female' && viewSide === 'front' && anchor.id === 'reproductive'
                ? { x: 50.0, y: 49.8 }
                : sex === 'female' && viewSide === 'front' && anchor.id === 'bladder'
                  ? { x: 50.0, y: 52.8 }
                  : basePt;
            const status = organStatuses[anchor.id]?.status ?? 'green';
            const hex = statusHex(status);
            const isSelected = selectedOrganId === anchor.id;
            const isHovered = hoveredOrganId === anchor.id;
            const isActive = isSelected || isHovered;
            const isPulseFast = anchor.id === 'heart' || status === 'red';

            return (
              <button
                key={anchor.id}
                type="button"
                onClick={() => onSelectOrgan(anchor.id)}
                onMouseEnter={() => onHoverOrgan(anchor.id)}
                onMouseLeave={() => onHoverOrgan(null)}
                onFocus={() => onHoverOrgan(anchor.id)}
                onBlur={() => onHoverOrgan(null)}
                aria-label={t(`organs.${anchor.id}`)}
                className="group absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center focus:outline-none"
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  width: 34,
                  height: 34,
                  zIndex: isActive ? 30 : 10,
                }}
              >
                {/* Soft radial halo */}
                <span
                  className={isPulseFast ? 'animate-ping' : 'animate-pulse'}
                  style={{
                    position: 'absolute',
                    width: isActive ? 26 : 16,
                    height: isActive ? 26 : 16,
                    borderRadius: '9999px',
                    background: hex,
                    opacity: isActive ? 0.35 : 0.22,
                    animationDuration: anchor.id === 'heart' ? '1.1s' : '2.8s',
                  }}
                />
                {/* Crisp target core */}
                <span
                  className="relative rounded-full transition-transform duration-150"
                  style={{
                    width: isActive ? 11 : 7.5,
                    height: isActive ? 11 : 7.5,
                    background: hex,
                    border: isActive ? '2px solid #ffffff' : '1.5px solid rgba(7,11,10,0.85)',
                    boxShadow: `0 0 12px ${hex}`,
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Floating Minimal Top Bar inside Atlas */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-20 pointer-events-none">
          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl border"
            style={{ background: 'rgba(7,11,10,0.72)', borderColor: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(10px)' }}
          >
            {(['front', 'back'] as AtlasViewSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onViewSideChange(side)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition"
                style={{
                  background: viewSide === side ? 'var(--accent)' : 'transparent',
                  color: viewSide === side ? 'var(--accent-text)' : '#d1d5db',
                }}
              >
                {side === 'front'
                  ? t('anatomy.front', { defaultValue: 'Anterior' })
                  : t('anatomy.back', { defaultValue: 'Posterior' })}
              </button>
            ))}
          </div>

          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl border"
            style={{ background: 'rgba(7,11,10,0.72)', borderColor: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(10px)' }}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
              aria-label={t('atlas.zoom_out')}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs text-gray-200 hover:bg-white/10"
            >
              <i className="fas fa-minus" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => (z >= 1.7 ? 1 : Number((z + 0.35).toFixed(2))))}
              aria-label={t('atlas.zoom_in')}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs text-gray-200 hover:bg-white/10"
            >
              <i className="fas fa-plus" />
            </button>
          </div>
        </div>

        {/* Floating Live Organ Readout at Bottom */}
        {activeAnchor && (
          <div
            className="pointer-events-none absolute bottom-14 left-3 right-3 px-3.5 py-2 rounded-xl border flex items-center justify-between gap-3 z-20"
            style={{
              background: 'rgba(7,11,10,0.82)',
              borderColor: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: statusHex(organStatuses[activeAnchor.id]?.status) }}
              />
              <span className="text-xs font-bold text-white truncate">
                {t(`organs.${activeAnchor.id}`)}
              </span>
            </div>
            <span className="text-[11px] font-medium tabular-nums text-gray-300 shrink-0">
              {organStatuses[activeAnchor.id]?.lastValue ?? ''}
            </span>
          </div>
        )}

        {/* Bottom Depth-Peel Control Strip */}
        <div
          className="absolute bottom-3 inset-x-3 px-3 py-2 rounded-xl border flex items-center gap-3 z-20"
          style={{
            background: 'rgba(7,11,10,0.78)',
            borderColor: 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-300 shrink-0">
            {t('anatomy.layer_peel', { defaultValue: 'Depth' })}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(depthPeel * 100)}
            onChange={(e) => onDepthPeelChange(Number(e.target.value) / 100)}
            aria-label={t('anatomy.layer_peel', { defaultValue: 'Layer peel depth' })}
            className="flex-1 h-1.5 cursor-pointer"
          />
          <span className="text-[10px] font-semibold tabular-nums text-gray-200 w-9 text-end">
            {Math.round(depthPeel * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
};
