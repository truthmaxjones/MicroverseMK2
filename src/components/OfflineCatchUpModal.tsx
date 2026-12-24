import React from 'react';
import { X, Clock, Trophy, Sparkles, AlertTriangle, Users, Hammer, Lightbulb, ScrollText } from 'lucide-react';
import type { OfflineCatchUpReport } from '../simulation/offlineProgression';

interface OfflineCatchUpModalProps {
  report: OfflineCatchUpReport | null;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h ${m}m`;
  }
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export const OfflineCatchUpModal: React.FC<OfflineCatchUpModalProps> = ({ report, onClose }) => {
  if (!report) return null;

  const popDelta = report.populationEnd - report.populationStart;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-5">
      <div className="w-[680px] max-w-full max-h-[88vh] flex flex-col bg-[#10161d] border border-emerald-400/35 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Welcome Back — World Offline Summary</h2>
            <div className="text-xs text-slate-400 font-mono-num mt-0.5">
              Away {formatDuration(report.realElapsedSec)}
              {report.wasCappedByLimit ? ` (capped at ${formatDuration(report.clampedRealSec)})` : ''} ·{' '}
              Simulated {report.simulatedYearsElapsed.toFixed(2)} yrs ({report.simulatedDaysElapsed} days) at {report.simSpeedUsed}×
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close welcome back report"
            className="p-2 rounded text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#0c1117] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                Population
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                {report.populationStart} → {report.populationEnd}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                +{report.births} births · -{report.deaths} deaths ({popDelta >= 0 ? `+${popDelta}` : popDelta})
              </div>
            </div>

            <div className="bg-[#0c1117] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Hammer className="w-3.5 h-3.5 text-amber-400" />
                Construction
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                +{report.newBuildingsAndProjects}
              </div>
              <div className="text-[11px] text-slate-400">Completed builds</div>
            </div>

            <div className="bg-[#0c1117] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Lightbulb className="w-3.5 h-3.5 text-sky-400" />
                Discoveries
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                +{report.inventionsAndDiscoveries}
              </div>
              <div className="text-[11px] text-slate-400">New inventions</div>
            </div>

            <div className="bg-[#0c1117] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <ScrollText className="w-3.5 h-3.5 text-violet-400" />
                Wishes
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                {report.wishesAutoGranted} granted
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                {report.wishesPendingReview} awaiting review
              </div>
            </div>
          </div>

          {/* Annual Grand Civilization Games Results */}
          {report.gamesSummaries.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 uppercase tracking-wider">
                <Trophy className="w-3.5 h-3.5" />
                Grand Civilization Games Completed ({report.gamesSummaries.length})
              </div>
              <div className="divide-y divide-white/8 border border-white/10 rounded-lg bg-[#0c1117]">
                {report.gamesSummaries.map((g) => (
                  <div key={g.year} className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <span className="font-mono-num text-slate-400 mr-2">Year {g.year}</span>
                      <span className="font-semibold text-white">{g.championClanName}</span>
                      <span className="text-slate-400"> · {g.championAthleteName}</span>
                    </div>
                    <div className="font-mono-num text-amber-300 shrink-0">
                      {g.championPoints}/30 pts{g.hadTiebreaker ? ' · Tiebreaker Duel' : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Legendary UFO Landings */}
          {report.ufoLandings.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300 uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Legendary UFO Landings ({report.ufoLandings.length})
              </div>
              <div className="space-y-1.5">
                {report.ufoLandings.map((u) => (
                  <div key={u.year} className="bg-sky-950/30 border border-sky-500/25 rounded-lg px-3.5 py-2 text-xs">
                    <div className="font-semibold text-sky-100">
                      Year {u.year} · {u.winnerClanName}
                    </div>
                    <div className="text-slate-300 text-[11px] mt-0.5">{u.rewardSummary}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Emergencies */}
          {report.emergencies.length > 0 && (
            <div className="bg-rose-950/30 border border-rose-500/30 rounded-lg p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                Attention Needed
              </div>
              {report.emergencies.map((em, idx) => (
                <div key={idx} className="text-xs text-rose-100/90">
                  {em}
                </div>
              ))}
            </div>
          )}

          {/* Major World Events */}
          {report.majorEvents.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                Major Milestones While Away
              </div>
              <div className="bg-[#0c1117] border border-white/10 rounded-lg p-3 space-y-1 text-xs text-slate-200">
                {report.majorEvents.map((ev, i) => (
                  <div key={i}>{ev}</div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/10 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 min-h-[40px] rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Continue Observing
          </button>
        </div>
      </div>
    </div>
  );
};
