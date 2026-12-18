import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  ScrollText,
  Check,
  XCircle,
  EyeOff,
  Crosshair,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { ClanWish, WeeklyWishCouncil } from '../simulation/wishes';
import type { Clan } from '../simulation/society';

interface Props {
  isOpen: boolean;
  councils: WeeklyWishCouncil[];
  clans: Clan[];
  currentWeek: number;
  nextCouncilCountdownSec: number;
  paused: boolean;
  simSpeed: number;
  onRespond: (wishId: string, decision: 'accepted' | 'declined' | 'ignored') => void;
  onFocusPoint: (x: number, y: number, z: number) => void;
  onClose: () => void;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${r.toString().padStart(2, '0')}s`;
}

export const WishCouncilModal: React.FC<Props> = ({
  isOpen,
  councils,
  clans,
  currentWeek,
  nextCouncilCountdownSec,
  paused,
  simSpeed,
  onRespond,
  onFocusPoint,
  onClose,
}) => {
  const latestWeek = councils.length > 0 ? councils[councils.length - 1].week : 0;
  const [selectedWeek, setSelectedWeek] = useState<number>(latestWeek);
  const [selectedClanId, setSelectedClanId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved'>('all');

  useEffect(() => {
    if (isOpen && latestWeek > 0) {
      setSelectedWeek((prev) =>
        councils.some((c) => c.week === prev) ? prev : latestWeek
      );
    }
  }, [isOpen, latestWeek, councils]);

  const activeCouncil = useMemo(
    () => councils.find((c) => c.week === selectedWeek) ?? councils[councils.length - 1] ?? null,
    [councils, selectedWeek]
  );

  const filteredWishes = useMemo(() => {
    if (!activeCouncil) return [];
    return activeCouncil.wishes.filter((w) => {
      if (selectedClanId !== 'all' && w.clanId !== selectedClanId) return false;
      if (statusFilter === 'pending' && w.status !== 'pending') return false;
      if (statusFilter === 'resolved' && w.status === 'pending') return false;
      return true;
    });
  }, [activeCouncil, selectedClanId, statusFilter]);

  const totals = useMemo(() => {
    let pending = 0;
    let accepted = 0;
    let declined = 0;
    let ignored = 0;
    for (const c of councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') pending++;
        else if (w.status === 'accepted') accepted++;
        else if (w.status === 'declined') declined++;
        else if (w.status === 'ignored') ignored++;
      }
    }
    return { pending, accepted, declined, ignored };
  }, [councils]);

  if (!isOpen) return null;

  const statusTone = (status: ClanWish['status']) => {
    if (status === 'accepted') return 'text-emerald-300 border-emerald-500/35 bg-emerald-500/12';
    if (status === 'declined') return 'text-rose-300 border-rose-500/35 bg-rose-500/12';
    if (status === 'ignored') return 'text-slate-300 border-white/15 bg-white/6';
    return 'text-amber-300 border-amber-400/35 bg-amber-500/12';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5">
      <div className="w-full max-w-5xl h-[min(86vh,760px)] flex flex-col bg-[#10151bf7] border border-white/14 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScrollText className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-white tracking-tight">
                Six-Clan Weekly Wish Council
              </h2>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 font-mono-num">
                <span>Week {currentWeek}</span>
                <span aria-hidden="true">·</span>
                <span>{councils.length} council{councils.length === 1 ? '' : 's'} archived</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{totals.pending} pending</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300">{totals.accepted} accepted</span>
                <span aria-hidden="true">·</span>
                <span className="text-rose-300">{totals.declined} declined</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-300">{totals.ignored} ignored</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 border border-white/10 text-[11px] text-slate-300 font-mono-num">
              <Clock className="w-3.5 h-3.5 text-sky-300" />
              <span>
                Next Council: {paused ? 'Paused' : `${formatCountdown(nextCouncilCountdownSec)} (${simSpeed}×)`}
              </span>
            </div>
            <button
              onClick={onClose}
              aria-label="Close Wish Council"
              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Non-blocking simulation notice + Week & Clan Filter Bar */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {councils.length > 0 && (
              <select
                aria-label="Select archived wish council week"
                value={activeCouncil?.week ?? ''}
                onChange={(e) => setSelectedWeek(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-white font-mono-num"
              >
                {[...councils].reverse().map((c) => {
                  const pCount = c.wishes.filter((w) => w.status === 'pending').length;
                  return (
                    <option key={c.week} value={c.week}>
                      Week {c.week} ({c.season} · Day {c.issuedDay}) — {pCount} pending / {c.wishes.length}
                    </option>
                  );
                })}
              </select>
            )}

            <select
              aria-label="Filter wishes by clan"
              value={selectedClanId}
              onChange={(e) => setSelectedClanId(e.target.value)}
              className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
            >
              <option value="all">All 6 Founding Clans</option>
              {clans.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-0.5 p-0.5 rounded bg-white/5 border border-white/10">
              {(['all', 'pending', 'resolved'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-2 py-1 rounded text-[11px] capitalize transition-colors ${
                    statusFilter === f
                      ? 'bg-emerald-600 text-white font-medium'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <span className="text-[11px] text-slate-400">
            World continues running unless paused · Never auto-decides
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {!activeCouncil ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <Sparkles className="w-8 h-8 text-amber-300/80" />
              <h3 className="text-sm font-semibold text-white">
                First Weekly Wish Council Arrives After Week 1
              </h3>
              <p className="text-slate-300 leading-relaxed">
                At the end of every simulated week (7 days = 5 real minutes at 1×, or 1 real minute at 5×),
                all 6 founding clans submit 3 grounded wishes each (18 wishes total) shaped by their real food,
                shelter, hearth, farm, livestock, and discovery needs.
              </p>
              <div className="px-3 py-1.5 rounded bg-white/5 border border-white/10 font-mono-num text-sky-300">
                {paused
                  ? 'Simulation paused — resume to advance toward Week 1 completion'
                  : `Estimated time to Week 1 Council: ${formatCountdown(nextCouncilCountdownSec)} at ${simSpeed}×`}
              </div>
            </div>
          ) : filteredWishes.length === 0 ? (
            <div className="p-8 text-center text-slate-400 border border-white/8 rounded">
              No wishes match the selected clan and status filter for Week {activeCouncil.week}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredWishes.map((w) => (
                <div
                  key={w.id}
                  className="p-3.5 rounded-lg bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: w.clanColorHex }}
                          />
                          <span className="font-semibold text-white">{w.clanName}</span>
                          <span className="text-[10px] font-mono-num text-slate-400">
                            Wish #{w.slotIndex} · {w.category}
                          </span>
                        </div>
                        <h3 className="text-[13px] font-semibold text-slate-100 mt-1">
                          {w.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] uppercase tracking-wide font-medium ${statusTone(w.status)}`}
                        >
                          {w.status}
                        </span>
                        <button
                          onClick={() => {
                            onFocusPoint(w.location.x, w.location.y + 1, w.location.z);
                            onClose();
                          }}
                          title="Focus camera on clan region"
                          className="p-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Plain-language request & live rationale */}
                    <p className="text-slate-200 leading-relaxed">{w.requestText}</p>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      <span className="text-slate-300 font-medium">Why now: </span>
                      {w.rationale}
                    </p>

                    {/* Involved people & resource details */}
                    <div className="grid grid-cols-1 gap-1 pt-1.5 border-t border-white/8 text-[11px]">
                      <div className="text-slate-300">
                        <span className="text-slate-400">Petitioners: </span>
                        {w.involvedPeople.length > 0 ? w.involvedPeople.join(', ') : w.clanName}
                      </div>
                      <div className="text-slate-300">
                        <span className="text-slate-400">Requirements: </span>
                        {w.resourceRequirements}
                      </div>
                    </div>

                    {/* Consequence breakdown */}
                    <div className="space-y-1 pt-1.5 border-t border-white/8 text-[11px]">
                      <div className="text-emerald-300/90">
                        <span className="font-medium">Accept: </span>
                        {w.acceptEffectText}
                      </div>
                      <div className="text-rose-300/85">
                        <span className="font-medium">Decline: </span>
                        {w.declineEffectText}
                      </div>
                      <div className="text-slate-400">
                        <span className="font-medium text-slate-300">Ignore: </span>
                        {w.ignoreEffectText}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons or Recorded Outcome */}
                  <div className="pt-2 border-t border-white/10">
                    {w.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onRespond(w.id, 'accepted')}
                          className="flex-1 py-1.5 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          onClick={() => onRespond(w.id, 'declined')}
                          className="flex-1 py-1.5 px-2.5 rounded bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/35 text-rose-200 font-medium flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Decline
                        </button>
                        <button
                          onClick={() => onRespond(w.id, 'ignored')}
                          className="flex-1 py-1.5 px-2.5 rounded bg-white/8 hover:bg-white/14 text-slate-300 font-medium flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          Ignore
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1 text-[11px]">
                        <div className="flex items-center justify-between text-slate-400 font-mono-num">
                          <span>
                            Decision: <span className="capitalize text-slate-200">{w.status}</span>
                            {w.respondedDay ? ` (Day ${w.respondedDay})` : ''}
                          </span>
                          <span className="text-slate-500">{w.id}</span>
                        </div>
                        {w.outcomeSummary && (
                          <div className="text-slate-300 leading-snug">{w.outcomeSummary}</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
