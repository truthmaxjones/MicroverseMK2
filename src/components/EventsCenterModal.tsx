import React, { useMemo, useState } from 'react';
import {
  X,
  Trophy,
  Sparkles,
  ScrollText,
  MapPin,
  Filter,
  Flame,
  Users,
  Lightbulb,
  Hammer,
  Handshake,
} from 'lucide-react';
import type { HistoryEvent, HistoryCategory } from '../simulation/history';
import { dayToYear } from '../simulation/history';
import type { WishManagementMode } from '../simulation/wishes';
import type { UfoLandingSite } from '../simulation/ufoLanding';

interface EventsCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  events: HistoryEvent[];
  pendingWishCount: number;
  wishMode: WishManagementMode;
  nextWishRealSec: number;
  nextGamesDays: number;
  nextGamesYear: number;
  nextGamesHostName: string;
  activeGamesLive: boolean;
  ufoSites: UfoLandingSite[];
  onOpenWishes: () => void;
  onWatchGames: () => void;
  onFocusPoint: (x: number, y: number, z: number) => void;
}

type FilterGroup =
  | 'all'
  | 'wishes'
  | 'games'
  | 'ufo'
  | 'life'
  | 'discoveries'
  | 'construction'
  | 'diplomacy'
  | 'emergencies';

const FILTER_TABS: Array<{ id: FilterGroup; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'wishes', label: 'Wishes' },
  { id: 'games', label: 'Grand Games' },
  { id: 'ufo', label: 'UFO Landings' },
  { id: 'life', label: 'Births & Deaths' },
  { id: 'discoveries', label: 'Discoveries' },
  { id: 'construction', label: 'Construction' },
  { id: 'diplomacy', label: 'Diplomacy & Trade' },
  { id: 'emergencies', label: 'Emergencies' },
];

function matchesFilter(ev: HistoryEvent, group: FilterGroup): boolean {
  if (group === 'all') return true;
  if (group === 'wishes') return ev.category === 'wish' || ev.category === 'intervention';
  if (group === 'games') return ev.category === 'games';
  if (group === 'ufo') return ev.category === 'ufo';
  if (group === 'life') return ev.category === 'birth' || ev.category === 'death' || ev.category === 'family';
  if (group === 'discoveries') return ev.category === 'discovery' || ev.category === 'craft' || ev.category === 'cosmic';
  if (group === 'construction') return ev.category === 'housing' || ev.category === 'agriculture' || ev.category === 'fauna';
  if (group === 'diplomacy') return ev.category === 'clan' || ev.category === 'economy';
  if (group === 'emergencies') return ev.category === 'fire' || ev.category === 'death';
  return true;
}

function categoryColor(cat: HistoryCategory): string {
  if (cat === 'games') return 'text-amber-300';
  if (cat === 'ufo') return 'text-sky-300';
  if (cat === 'wish' || cat === 'intervention') return 'text-violet-300';
  if (cat === 'discovery' || cat === 'craft') return 'text-emerald-300';
  if (cat === 'fire' || cat === 'death') return 'text-rose-300';
  return 'text-slate-300';
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export const EventsCenterModal: React.FC<EventsCenterModalProps> = ({
  isOpen,
  onClose,
  events,
  pendingWishCount,
  wishMode,
  nextWishRealSec,
  nextGamesDays,
  nextGamesYear,
  nextGamesHostName,
  activeGamesLive,
  ufoSites,
  onOpenWishes,
  onWatchGames,
  onFocusPoint,
}) => {
  const [filter, setFilter] = useState<FilterGroup>('all');

  const filtered = useMemo(() => {
    const out: HistoryEvent[] = [];
    for (let i = events.length - 1; i >= 0 && out.length < 120; i--) {
      if (matchesFilter(events[i], filter)) out.push(events[i]);
    }
    return out;
  }, [events, filter]);

  if (!isOpen) return null;

  const latestUfo = ufoSites.length > 0 ? ufoSites[ufoSites.length - 1] : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-5">
      <div className="w-[820px] max-w-full max-h-[88vh] flex flex-col bg-[#10161d] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Civilization Events Center</h2>
            <p className="text-xs text-slate-400">
              Wishes · Grand Civilization Games · UFO Landings · Chronicle & Emergencies
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close events center"
            className="p-2 rounded text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Action Cards */}
        <div className="px-5 py-3.5 bg-[#0c1117] border-b border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-[#131b24] border border-white/10 rounded-lg p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <ScrollText className="w-3.5 h-3.5 text-violet-300" />
                  Wish Council
                </span>
                <span className="font-mono-num text-amber-300">{pendingWishCount} pending</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                Mode: {wishMode.replace('_', ' ')} · Next in {formatSec(nextWishRealSec)}
              </div>
            </div>
            <button
              onClick={() => {
                onClose();
                onOpenWishes();
              }}
              className="w-full py-1.5 min-h-[36px] rounded bg-violet-600/85 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
            >
              Open Wish Council
            </button>
          </div>

          <div className="bg-[#131b24] border border-white/10 rounded-lg p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  Grand Games
                </span>
                <span className="font-mono-num text-amber-300">
                  {activeGamesLive ? 'LIVE NOW' : `${nextGamesDays}d`}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Year {nextGamesYear} Host: {nextGamesHostName}
              </div>
            </div>
            <button
              onClick={() => {
                onClose();
                onWatchGames();
              }}
              className="w-full py-1.5 min-h-[36px] rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors"
            >
              {activeGamesLive ? 'Spectate Live Games' : 'Host / Watch Games'}
            </button>
          </div>

          <div className="bg-[#131b24] border border-white/10 rounded-lg p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                  UFO Landings
                </span>
                <span className="font-mono-num text-sky-300">{ufoSites.length} site{ufoSites.length === 1 ? '' : 's'}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                {latestUfo
                  ? `Yr ${latestUfo.year} · ${latestUfo.winnerClanName} (${Math.round(latestUfo.studyProgressPct)}% studied)`
                  : 'Awarded to each annual Games champion'}
              </div>
            </div>
            <button
              disabled={!latestUfo}
              onClick={() => {
                if (latestUfo) {
                  onClose();
                  onFocusPoint(latestUfo.location.x, latestUfo.location.y, latestUfo.location.z);
                }
              }}
              className="w-full py-1.5 min-h-[36px] rounded bg-sky-600/85 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold transition-colors"
            >
              {latestUfo ? 'Inspect Latest UFO Site' : 'No Landings Yet'}
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-2.5 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1" />
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 min-h-[34px] rounded text-xs font-medium whitespace-nowrap transition-colors ${
                filter === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/8'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Event Stream */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/8">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No events recorded in this category yet.
            </div>
          ) : (
            filtered.map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-white/[0.03]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-num text-slate-400">
                      Yr {dayToYear(ev.day)} · Day {ev.day}
                    </span>
                    <span className={`uppercase text-[10px] font-semibold tracking-wider ${categoryColor(ev.category)}`}>
                      {ev.category}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">{ev.title}</div>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{ev.description}</p>
                </div>
                {ev.location && (
                  <button
                    onClick={() => {
                      onClose();
                      onFocusPoint(ev.location!.x, ev.location!.y, ev.location!.z);
                    }}
                    className="px-2.5 py-1.5 min-h-[34px] rounded bg-white/8 hover:bg-white/15 text-slate-200 text-xs flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Locate
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// Keep icon references clean for future filter badges
void Flame;
void Users;
void Lightbulb;
void Hammer;
void Handshake;
