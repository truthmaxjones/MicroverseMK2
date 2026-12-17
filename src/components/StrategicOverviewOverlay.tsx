import React from 'react';
import { ArrowLeft, Compass, Globe } from 'lucide-react';
import type { CameraMode, OverviewClanMarker } from '../rendering/sceneManager';

interface Props {
  mode?: CameraMode;
  markers: OverviewClanMarker[];
  hasPreviousView: boolean;
  onSelectClan: (clanId: string) => void;
  onReturnPrevious: () => void;
  onExitOverview: () => void;
}

export const StrategicOverviewOverlay: React.FC<Props> = ({
  mode = 'overview',
  markers,
  hasPreviousView,
  onSelectClan,
  onReturnPrevious,
  onExitOverview,
}) => {
  const isEarthGlobe = mode === 'orbital_earth';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Projected Clickable Clan Territory Markers */}
      {markers.map((m) => {
        if (!m.visible) return null;
        const contactLabel =
          m.discoveredCount === 0
            ? 'Isolated'
            : `${m.discoveredCount}/${m.totalOtherClans} contacts`;
        return (
          <button
            key={m.clanId}
            onClick={() => onSelectClan(m.clanId)}
            style={{
              left: `${m.screenX}px`,
              top: `${m.screenY}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className="pointer-events-auto absolute px-2.5 py-1.5 rounded-md bg-[#10151be8] hover:bg-[#19232df5] border border-white/18 hover:border-emerald-400/60 shadow-xl text-left transition-colors"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: m.primaryHex }}
              />
              <span className="text-xs font-semibold text-white whitespace-nowrap">{m.name}</span>
              <span className="text-[11px] font-mono-num text-emerald-300 whitespace-nowrap">
                {m.livingCount}
              </span>
            </div>
            <div className="text-[10px] text-slate-300 whitespace-nowrap mt-0.5 flex items-center gap-1.5">
              <span>{m.regionName}</span>
              <span className="text-slate-500">·</span>
              <span className={m.discoveredCount > 0 ? 'text-sky-300' : 'text-slate-400'}>
                {contactLabel}
              </span>
            </div>
          </button>
        );
      })}

      {/* Compact Strategic Overview / Planetary Globe Banner (Top-Left below main header) */}
      <div className="pointer-events-auto fixed top-16 left-3 safe-x max-w-[300px] p-3 rounded-lg bg-[#11161be8] border border-white/14 shadow-2xl space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-white font-semibold">
            {isEarthGlobe ? (
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Compass className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>{isEarthGlobe ? 'Earth Globe (1:1000)' : 'Strategic Overview'}</span>
          </div>
          <span className="text-[10px] font-mono-num text-slate-400">
            {markers.length} clans
          </span>
        </div>
        <p className="text-[11px] text-slate-300 leading-snug">
          {isEarthGlobe
            ? 'Full spherical Earth (Ø12,742 m) from Natural Earth 1:50m geography. Click any clan pin to descend into its local voxel settlement.'
            : 'Click any clan marker to zoom in. Overview knowledge is observer-only and never shared with residents.'}
        </p>
        <div className="flex items-center gap-1.5 pt-1">
          {hasPreviousView && (
            <button
              onClick={onReturnPrevious}
              className="flex-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-[11px] flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Previous View</span>
            </button>
          )}
          <button
            onClick={onExitOverview}
            className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/16 text-slate-200 font-medium text-[11px] transition-colors whitespace-nowrap"
          >
            {isEarthGlobe ? 'Return to Ground' : 'Exit Overview'}
          </button>
        </div>
      </div>
    </div>
  );
};
