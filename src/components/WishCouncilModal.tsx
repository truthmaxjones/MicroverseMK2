import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  ScrollText,
  Check,
  CheckCheck,
  XCircle,
  Ban,
  EyeOff,
  Crosshair,
  Clock,
  Sparkles,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import type {
  ClanWish,
  WeeklyWishCouncil,
  WishIntervention,
} from '../simulation/wishes';
import type { Clan } from '../simulation/society';

interface Props {
  isOpen: boolean;
  councils: WeeklyWishCouncil[];
  interventions: WishIntervention[];
  clans: Clan[];
  currentWeek: number;
  nextCouncilCountdownSec: number;
  paused: boolean;
  simSpeed: number;
  onRespond: (wishId: string, decision: 'accepted' | 'declined' | 'ignored') => void;
  onRespondAll: (
    decision: 'accepted' | 'declined',
    includeExtraordinary: boolean,
    weekFilter: number | 'all'
  ) => void;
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
  interventions,
  clans,
  currentWeek,
  nextCouncilCountdownSec,
  paused,
  simSpeed,
  onRespond,
  onRespondAll,
  onFocusPoint,
  onClose,
}) => {
  const latestWeek = councils.length > 0 ? councils[councils.length - 1].week : 0;
  const [selectedWeek, setSelectedWeek] = useState<number>(latestWeek);
  const [selectedClanId, setSelectedClanId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved'>('all');
  const [viewMode, setViewMode] = useState<'wishes' | 'interventions'>('wishes');
  const [confirmBulk, setConfirmBulk] = useState<'accept' | 'decline' | null>(null);

  useEffect(() => {
    if (isOpen && latestWeek > 0) {
      setSelectedWeek((prev) =>
        councils.some((c) => c.week === prev) ? prev : latestWeek
      );
    }
    if (!isOpen) setConfirmBulk(null);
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
    let pendingExtraordinary = 0;
    let completed = 0;
    let declined = 0;
    let ignored = 0;
    let failed = 0;
    for (const c of councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') {
          pending++;
          if (w.extraordinary) pendingExtraordinary++;
        } else if (
          w.status === 'accepted' ||
          w.status === 'executing' ||
          w.status === 'completed' ||
          w.status === 'partially_completed'
        ) {
          completed++;
        } else if (w.status === 'declined') {
          declined++;
        } else if (w.status === 'ignored') {
          ignored++;
        } else if (w.status === 'failed') {
          failed++;
        }
      }
    }
    return { pending, pendingExtraordinary, completed, declined, ignored, failed };
  }, [councils]);

  const activeWeekPending = useMemo(() => {
    if (!activeCouncil) return { count: 0, extraordinary: 0 };
    const p = activeCouncil.wishes.filter((w) => w.status === 'pending');
    return {
      count: p.length,
      extraordinary: p.filter((w) => w.extraordinary).length,
    };
  }, [activeCouncil]);

  if (!isOpen) return null;

  const statusTone = (status: ClanWish['status']) => {
    if (status === 'completed' || status === 'accepted')
      return 'text-emerald-300 border-emerald-500/35 bg-emerald-500/12';
    if (status === 'executing') return 'text-sky-300 border-sky-400/35 bg-sky-500/12';
    if (status === 'partially_completed')
      return 'text-amber-200 border-amber-400/35 bg-amber-500/12';
    if (status === 'failed') return 'text-rose-300 border-rose-500/45 bg-rose-500/16';
    if (status === 'declined') return 'text-rose-300 border-rose-500/35 bg-rose-500/12';
    if (status === 'ignored') return 'text-slate-300 border-white/15 bg-white/6';
    return 'text-amber-300 border-amber-400/35 bg-amber-500/12';
  };

  const interventionStatusTone = (status: WishIntervention['status']) => {
    if (status === 'completed') return 'text-emerald-300 border-emerald-500/35 bg-emerald-500/12';
    if (status === 'partially_completed') return 'text-amber-200 border-amber-400/35 bg-amber-500/12';
    if (status === 'executing' || status === 'queued') return 'text-sky-300 border-sky-400/35 bg-sky-500/12';
    return 'text-rose-300 border-rose-500/40 bg-rose-500/15';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 sm:p-5">
      <div className="w-full max-w-5xl h-[min(90vh,780px)] flex flex-col bg-[#10151bf7] border border-white/14 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScrollText className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white tracking-tight">
                Six-Clan Weekly Wish Council
              </h2>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 font-mono-num">
                <span>Week {currentWeek}</span>
                <span aria-hidden="true">·</span>
                <span>{councils.length} archived</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{totals.pending} pending</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300">{totals.completed} accepted</span>
                <span aria-hidden="true">·</span>
                <span className="text-rose-300">{totals.declined} declined</span>
                {totals.failed > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-400">{totals.failed} failed</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 border border-white/10 text-[11px] text-slate-300 font-mono-num">
              <Clock className="w-3.5 h-3.5 text-sky-300" />
              <span>
                Next: {paused ? 'Paused' : `${formatCountdown(nextCouncilCountdownSec)} (${simSpeed}×)`}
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

        {/* Mode Tabs + Bulk Actions + Filters */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* View switch: Wishes vs Causal Interventions Ledger */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-white/5 border border-white/10">
              <button
                onClick={() => setViewMode('wishes')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  viewMode === 'wishes'
                    ? 'bg-amber-600/80 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Wishes ({totals.pending})
              </button>
              <button
                onClick={() => setViewMode('interventions')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  viewMode === 'interventions'
                    ? 'bg-sky-600/80 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Activity className="w-3 h-3" />
                Interventions ({interventions.length})
              </button>
            </div>

            {viewMode === 'wishes' && councils.length > 0 && (
              <select
                aria-label="Select archived wish council week"
                value={activeCouncil?.week ?? ''}
                onChange={(e) => setSelectedWeek(Number(e.target.value))}
                className="px-2 py-1 rounded bg-[#161c24] border border-white/12 text-xs text-white font-mono-num"
              >
                {[...councils].reverse().map((c) => {
                  const pCount = c.wishes.filter((w) => w.status === 'pending').length;
                  return (
                    <option key={c.week} value={c.week}>
                      Wk {c.week} ({c.season} · D{c.issuedDay}) — {pCount}/{c.wishes.length} pending
                    </option>
                  );
                })}
              </select>
            )}

            <select
              aria-label="Filter by clan"
              value={selectedClanId}
              onChange={(e) => setSelectedClanId(e.target.value)}
              className="px-2 py-1 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
            >
              <option value="all">All 6 Clans</option>
              {clans.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {viewMode === 'wishes' && (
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
            )}
          </div>

          {/* Bulk Pending Controls */}
          {totals.pending > 0 && viewMode === 'wishes' && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setConfirmBulk(confirmBulk === 'accept' ? null : 'accept')}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium flex items-center gap-1 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Accept All Pending ({totals.pending})
              </button>
              <button
                onClick={() => setConfirmBulk(confirmBulk === 'decline' ? null : 'decline')}
                className="px-2.5 py-1 rounded bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/35 text-rose-200 text-[11px] font-medium flex items-center gap-1 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                Decline All Pending
              </button>
            </div>
          )}
        </div>

        {/* Inline Bulk Confirmation Bar (protects extraordinary wishes like Rain, Livestock Pairs, Treasury Mint) */}
        {confirmBulk && totals.pending > 0 && (
          <div className="px-4 py-2.5 bg-amber-950/55 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              {confirmBulk === 'accept' ? (
                <span>
                  Confirm bulk acceptance of <strong>{totals.pending}</strong> pending wish(es)
                  {totals.pendingExtraordinary > 0
                    ? ` (includes ${totals.pendingExtraordinary} extraordinary intervention(s) such as localized rain, breeding pairs, or trade stipends)`
                    : ''}
                  . Each wish executes individually in the intervention ledger.
                </span>
              ) : (
                <span>
                  Confirm declining all <strong>{totals.pending}</strong> pending wish(es)? Clans will adapt independently with self-reliance goals.
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {confirmBulk === 'accept' ? (
                <>
                  {totals.pendingExtraordinary > 0 && totals.pending > totals.pendingExtraordinary && (
                    <button
                      onClick={() => {
                        onRespondAll('accepted', false, 'all');
                        setConfirmBulk(null);
                      }}
                      className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-medium"
                    >
                      Accept Standard Only ({totals.pending - totals.pendingExtraordinary})
                    </button>
                  )}
                  <button
                    onClick={() => {
                      onRespondAll('accepted', true, 'all');
                      setConfirmBulk(null);
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                  >
                    Accept All ({totals.pending})
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    onRespondAll('declined', true, 'all');
                    setConfirmBulk(null);
                  }}
                  className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium"
                >
                  Confirm Decline All ({totals.pending})
                </button>
              )}
              {activeWeekPending.count > 0 && activeWeekPending.count < totals.pending && activeCouncil && (
                <button
                  onClick={() => {
                    onRespondAll(confirmBulk === 'accept' ? 'accepted' : 'declined', true, activeCouncil.week);
                    setConfirmBulk(null);
                  }}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/18 text-slate-200 text-[11px]"
                >
                  Week {activeCouncil.week} Only ({activeWeekPending.count})
                </button>
              )}
              <button
                onClick={() => setConfirmBulk(null)}
                className="px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-slate-300 text-[11px]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {viewMode === 'interventions' ? (
            interventions.length === 0 ? (
              <div className="p-8 text-center text-slate-400 border border-white/8 rounded">
                No causal interventions executed yet. Accepting wishes logs every resource delivery, tool grant, weather shift, livestock introduction, and treasury ledger entry here.
              </div>
            ) : (
              <div className="space-y-2">
                {[...interventions]
                  .reverse()
                  .filter((iv) => selectedClanId === 'all' || iv.clanId === selectedClanId)
                  .map((iv) => (
                    <div
                      key={iv.id}
                      className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-white">{iv.clanName}</span>
                          <span className="text-slate-300 font-medium">{iv.label}</span>
                          <span className="text-[10px] font-mono-num text-slate-400 uppercase">
                            {iv.kind.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {iv.resultSummary ?? iv.failureReason ?? 'Queued for deterministic execution'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono-num text-[10px]">
                        <span className="text-slate-400">
                          Day {iv.executedDay ?? iv.queuedDay}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border uppercase font-medium ${interventionStatusTone(
                            iv.status
                          )}`}
                        >
                          {iv.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            )
          ) : !activeCouncil ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <Sparkles className="w-8 h-8 text-amber-300/80" />
              <h3 className="text-sm font-semibold text-white">
                First Weekly Wish Council Arrives After Week 1
              </h3>
              <p className="text-slate-300 leading-relaxed">
                At the end of every simulated week (7 days = 5 real minutes at 1×, or 1 real minute at 5×),
                all 6 founding clans submit 3 grounded wishes each (18 wishes total) shaped by their real food,
                tool, shelter, hearth, farm, aquatic, livestock, and discovery needs.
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
                            #{w.slotIndex} · {w.category}
                          </span>
                          {w.urgency === 'urgent' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[9px] uppercase font-semibold">
                              Urgent
                            </span>
                          )}
                          {w.extraordinary && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[9px] uppercase font-semibold">
                              Extraordinary
                            </span>
                          )}
                        </div>
                        <h3 className="text-[13px] font-semibold text-slate-100 mt-1">
                          {w.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] uppercase tracking-wide font-medium ${statusTone(
                            w.status
                          )}`}
                        >
                          {w.status.replace(/_/g, ' ')}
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
                        <span className="text-slate-400">Causal Action: </span>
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
                            Outcome:{' '}
                            <span className="capitalize text-slate-200">
                              {w.status.replace(/_/g, ' ')}
                            </span>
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
