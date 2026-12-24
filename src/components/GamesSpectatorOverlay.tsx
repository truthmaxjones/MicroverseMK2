import React from 'react';
import {
  Trophy,
  Video,
  UserCheck,
  Maximize2,
  Move,
  FastForward,
  X,
  Sparkles,
  Swords,
  MapPin,
} from 'lucide-react';
import type {
  ActiveGamesLiveState,
  GamesEditionRecord,
  GamesSpectatorCameraMode,
} from '../simulation/civilizationGames';
import type { UfoLandingSite } from '../simulation/ufoLanding';

interface GamesSpectatorOverlayProps {
  liveSession: ActiveGamesLiveState | null;
  latestEdition: GamesEditionRecord | null;
  activeUfo: UfoLandingSite | null;
  onSetCameraMode: (mode: GamesSpectatorCameraMode, followedAthleteId?: string | null) => void;
  onSetSpectatorActive: (active: boolean) => void;
  onSkipToEnd: () => void;
  onDismissComplete: () => void;
  onFocusArena: () => void;
  onFocusUfo: (loc: { x: number; y: number; z: number }) => void;
}

const PHASE_LABELS: Record<ActiveGamesLiveState['phase'], string> = {
  idle: 'Idle',
  pre_games_countdown: 'Pre-Games Countdown',
  opening_ceremony: 'Opening Ceremony',
  event_1_strength: 'Event 1 · Strength',
  event_2_speed: 'Event 2 · Speed Course',
  event_3_invention: 'Event 3 · Invention',
  event_4_maze: 'Event 4 · The Great Maze',
  event_5_survival: 'Event 5 · Great Survival',
  tiebreaker_combat: 'Championship Tiebreaker · Armed Combat',
  championship_ceremony: 'Championship Ceremony',
  complete: 'Games Complete',
};

const UFO_STAGE_LABELS: Record<UfoLandingSite['stage'], string> = {
  sky_lights: 'Unexplained lights in the upper sky',
  inhabitants_notice: 'Inhabitants pause to watch the sky',
  ufo_visible: 'Metallic craft emerging overhead',
  descending: 'Controlled descent toward the settlement',
  landed: 'Craft touched down near the winning clan',
  site_established: 'Landing site beacon established',
  cache_accessible: 'Alien material cache opened',
  investigating: 'Clan scholars investigating alien technology',
};

export const GamesSpectatorOverlay: React.FC<GamesSpectatorOverlayProps> = ({
  liveSession,
  latestEdition,
  activeUfo,
  onSetCameraMode,
  onSetSpectatorActive,
  onSkipToEnd,
  onDismissComplete,
  onFocusArena,
  onFocusUfo,
}) => {
  // Compact UFO Arrival Cinematic Banner (non-blocking, gentle styling, zero strobing)
  const ufoBanner = activeUfo ? (
    <div className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[520px] max-w-[calc(100vw-24px)] bg-[#0f1720] border border-sky-400/40 rounded-lg px-4 py-3 shadow-2xl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-sky-200 truncate">
              Year {activeUfo.year} Legendary UFO Arrival · {activeUfo.winnerClanName}
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              {UFO_STAGE_LABELS[activeUfo.stage]} · {Math.round(activeUfo.arrivalProgress * 100)}%
            </div>
          </div>
        </div>
        <button
          onClick={() => onFocusUfo(activeUfo.location)}
          className="px-3 py-1.5 min-h-[36px] rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors"
        >
          <MapPin className="w-3.5 h-3.5" />
          Watch Site
        </button>
      </div>
      <div className="mt-2 h-1.5 w-full bg-slate-800 rounded overflow-hidden">
        <div
          className="h-full bg-sky-400 transition-all duration-300"
          style={{ width: `${Math.round(activeUfo.arrivalProgress * 100)}%` }}
        />
      </div>
    </div>
  ) : null;

  if (!liveSession) return ufoBanner;

  // Compact invitation banner if Games started live while player is roaming elsewhere
  if (!liveSession.spectatorModeActive && liveSession.phase !== 'complete') {
    return (
      <>
        {ufoBanner}
        <div className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[540px] max-w-[calc(100vw-24px)] bg-[#10161d] border border-amber-400/40 rounded-lg px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-amber-100 truncate">
                Year {liveSession.year} Grand Civilization Games Live · Host: {liveSession.hostClanName}
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {PHASE_LABELS[liveSession.phase]}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                onSetSpectatorActive(true);
                onFocusArena();
              }}
              className="px-3 py-1.5 min-h-[36px] rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Watch Live
            </button>
            <button
              onClick={onSkipToEnd}
              className="px-2.5 py-1.5 min-h-[36px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs whitespace-nowrap transition-colors"
            >
              Skip
            </button>
          </div>
        </div>
      </>
    );
  }

  // Post-Games Recap Modal
  if (liveSession.phase === 'complete' && latestEdition && latestEdition.year === liveSession.year) {
    return (
      <>
        {ufoBanner}
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-[680px] max-w-full max-h-[88vh] flex flex-col bg-[#10161d] border border-amber-400/35 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Trophy className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    Year {latestEdition.year} Grand Civilization Games — Final Recap
                  </h2>
                  <div className="text-xs text-slate-400">
                    Host: {latestEdition.hostClanName} · Champion: {latestEdition.championClanName} ({latestEdition.championAthleteName})
                  </div>
                </div>
              </div>
              <button
                onClick={onDismissComplete}
                aria-label="Close recap"
                className="p-2 rounded text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Championship Banner */}
              <div className="bg-amber-950/35 border border-amber-500/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                    Annual Civilization Champion
                  </div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {latestEdition.championClanName} · {latestEdition.championAthleteName}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5 font-mono-num">
                    Final Score: {latestEdition.championPoints} / 30 pts
                    {latestEdition.tiebreaker ? ' · Decided by Armed Combat Tiebreaker' : ''}
                  </div>
                </div>
                {activeUfo && (
                  <button
                    onClick={() => {
                      onDismissComplete();
                      onFocusUfo(activeUfo.location);
                    }}
                    className="px-3.5 py-2 min-h-[40px] rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4" />
                    Watch UFO Reward Landing
                  </button>
                )}
              </div>

              {/* Final Standings Table */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Final Standings (Max 30 pts)
                </h3>
                <div className="divide-y divide-white/8 border border-white/10 rounded-lg overflow-hidden bg-[#0c1117]">
                  {latestEdition.standings.map((st) => (
                    <div key={st.clanId} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono-num text-slate-400 w-5">#{st.rank}</span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: st.clanColorHex }}
                        />
                        <span className="font-semibold text-white truncate">{st.clanName}</span>
                        <span className="text-slate-400 truncate">· {st.athleteName}</span>
                      </div>
                      <div className="font-mono-num text-right shrink-0">
                        <span className="text-amber-300 font-semibold">{st.points} pts</span>
                        <span className="text-slate-400 ml-2">{st.eventWins} win{st.eventWins === 1 ? '' : 's'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tiebreaker Report if triggered */}
              {latestEdition.tiebreaker && (
                <div className="bg-rose-950/35 border border-rose-500/35 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                    <Swords className="w-4 h-4 text-rose-400" />
                    Championship Armed Combat Tiebreaker
                  </div>
                  <p className="text-xs text-slate-200">{latestEdition.tiebreaker.summary}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {latestEdition.tiebreaker.combatants.map((c) => (
                      <div key={c.agentId} className="bg-black/30 rounded px-2.5 py-1.5 border border-white/8">
                        <div className="font-semibold text-white">
                          {c.agentName} ({c.clanName})
                        </div>
                        <div className="text-slate-400">
                          {c.weaponLabel} · {c.survived ? `Survived (${c.endingHealth} HP)` : 'Fell in Combat'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Event-by-Event Breakdown */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Event Winners
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {latestEdition.events.map((ev) => (
                    <div key={ev.eventKind} className="bg-[#0c1117] border border-white/10 rounded-lg p-3 text-xs">
                      <div className="font-semibold text-white">{ev.eventTitle}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{ev.themeLabel}</div>
                      <div className="text-amber-300 font-medium mt-1.5">
                        1st: {ev.winnerAgentName} ({ev.results[0]?.metricLabel})
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-white/10 flex justify-end">
              <button
                onClick={onDismissComplete}
                className="px-4 py-2 min-h-[40px] rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                Return to World
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  // Active Live Spectator HUD — keeps center 3D arena 100% open & watchable
  const sortedStandings = [...liveSession.athletes].sort(
    (a, b) => (liveSession.totalsByClan[b.clanId] ?? 0) - (liveSession.totalsByClan[a.clanId] ?? 0)
  );
  const progressPct = Math.min(
    100,
    Math.round((liveSession.phaseElapsedSec / Math.max(0.5, liveSession.phaseDurationSec)) * 100)
  );
  const isTiebreaker = liveSession.phase === 'tiebreaker_combat';

  return (
    <>
      {ufoBanner}
      {/* Top Broadcast Header */}
      <div className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[640px] max-w-[calc(100vw-24px)] bg-[#0f161e] border border-white/15 rounded-lg px-4 py-2.5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isTiebreaker ? (
                <Swords className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span className="text-xs font-bold text-white truncate">
                Year {liveSession.year} Grand Civilization Games · {PHASE_LABELS[liveSession.phase]}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              Host: {liveSession.heldInInternationalStadium ? 'International Stadium' : liveSession.hostClanName} ·{' '}
              {liveSession.commentary[0]?.text ?? 'Athletes competing live'}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={onSkipToEnd}
              className="px-2.5 py-1.5 min-h-[36px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 whitespace-nowrap"
              title="Skip remaining events to final recap"
            >
              <FastForward className="w-3.5 h-3.5" />
              Skip
            </button>
            <button
              onClick={() => onSetSpectatorActive(false)}
              className="p-2 min-h-[36px] rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              title="Minimize Spectator HUD"
              aria-label="Minimize Spectator HUD"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="mt-2 h-1.5 w-full bg-slate-800 rounded overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${isTiebreaker ? 'bg-rose-500' : 'bg-amber-400'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Left Compact Live Standings & Athlete Follow List */}
      <div className="pointer-events-auto fixed left-3 top-36 z-40 w-[264px] max-w-[calc(100vw-24px)] bg-[#0f161e] border border-white/12 rounded-lg p-3 shadow-2xl hidden sm:block">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex justify-between">
          <span>Live Standings</span>
          <span className="font-mono-num text-slate-300">{liveSession.completedEvents.length}/5 Events</span>
        </div>
        <div className="space-y-1.5">
          {sortedStandings.map((ath, idx) => {
            const pts = liveSession.totalsByClan[ath.clanId] ?? 0;
            const isFollowed =
              liveSession.cameraMode === 'athlete' && liveSession.followedAthleteId === ath.agentId;
            return (
              <button
                key={ath.clanId}
                onClick={() => onSetCameraMode('athlete', ath.agentId)}
                className={`w-full text-left px-2.5 py-1.5 rounded border transition-colors ${
                  isFollowed
                    ? 'bg-sky-950/60 border-sky-400/50'
                    : 'bg-[#151e28] border-white/8 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-slate-400 text-[11px]">#{idx + 1}</span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ath.clanColorHex }}
                    />
                    <span className="font-semibold text-white truncate">{ath.agentName}</span>
                  </div>
                  <span className="font-mono-num text-amber-300 font-semibold shrink-0">{pts} pts</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {ath.clanName} · {ath.liveMetricText}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Compact Spectator Camera Mode Switcher */}
      <div className="pointer-events-auto fixed bottom-16 left-1/2 -translate-x-1/2 z-40 bg-[#0f161e] border border-white/15 rounded-lg p-1.5 shadow-2xl flex items-center gap-1">
        {(
          [
            { id: 'broadcast', label: 'Broadcast', icon: Video },
            { id: 'athlete', label: 'Follow Athlete', icon: UserCheck },
            { id: 'overhead', label: 'Overhead', icon: Maximize2 },
            { id: 'free', label: 'Free Camera', icon: Move },
          ] as Array<{ id: GamesSpectatorCameraMode; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((cam) => {
          const Icon = cam.icon;
          const active = liveSession.cameraMode === cam.id;
          return (
            <button
              key={cam.id}
              onClick={() => onSetCameraMode(cam.id, liveSession.followedAthleteId ?? liveSession.athletes[0]?.agentId)}
              className={`px-3 py-2 min-h-[38px] rounded text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                active
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {cam.label}
            </button>
          );
        })}
      </div>
    </>
  );
};
