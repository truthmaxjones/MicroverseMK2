import React, { useMemo, useState } from 'react';
import {
  X,
  Check,
  XCircle,
  EyeOff,
  ScrollText,
  Clock,
  Sparkles,
  CheckCheck,
  Ban,
  AlertTriangle,
} from 'lucide-react';
import {
  BulkWishResponseResult,
  ClanWish,
  WeeklyWishCouncil,
  WishAutoGrantNotice,
  WishCategory,
  WishHistoryEntry,
  WishIntervention,
  WishManagementMode,
  WishStatus,
  WishUrgency,
} from '../simulation/wishes';
import type { Clan } from '../simulation/society';

interface WishCouncilModalProps {
  isOpen: boolean;
  onClose: () => void;
  councils: WeeklyWishCouncil[];
  wishHistory?: WishHistoryEntry[];
  wishRevision?: number;
  interventions?: WishIntervention[];
  clans?: Clan[];
  clanTrustScores?: Record<string, number>;
  currentWeek: number;
  nextCouncilCountdownSec: number;
  paused?: boolean;
  simSpeed?: number;
  wishMode?: WishManagementMode;
  wishIntervalRealSec?: number;
  autoGrantNotices?: WishAutoGrantNotice[];
  onChangeWishMode?: (mode: WishManagementMode) => void;
  onRespond: (wishId: string, decision: 'accepted' | 'declined' | 'ignored') => void;
  onRespondAll?: (
    decision: 'accepted' | 'declined',
    includeExtraordinary: boolean,
    weekFilter: number | 'all',
    snapshotWishIds?: string[]
  ) => BulkWishResponseResult | void;
  onFocusPoint?: (x: number, y: number, z: number) => void;
}

const STATUS_BADGE: Record<WishStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-amber-950/60 text-amber-200 border-amber-500/35' },
  accepted: { label: 'Accepted', cls: 'bg-emerald-950/60 text-emerald-200 border-emerald-500/35' },
  executing: { label: 'Executing', cls: 'bg-sky-950/60 text-sky-200 border-sky-500/35' },
  fulfilled: { label: 'Fulfilled', cls: 'bg-emerald-950/75 text-emerald-200 border-emerald-400/45' },
  partially_fulfilled: { label: 'Partial', cls: 'bg-amber-950/70 text-amber-200 border-amber-400/45' },
  completed: { label: 'Fulfilled', cls: 'bg-emerald-950/70 text-emerald-200 border-emerald-400/45' },
  partially_completed: { label: 'Partial', cls: 'bg-amber-950/70 text-amber-200 border-amber-400/45' },
  failed: { label: 'Failed', cls: 'bg-rose-950/70 text-rose-200 border-rose-500/45' },
  declined: { label: 'Declined', cls: 'bg-rose-950/60 text-rose-200 border-rose-500/35' },
  ignored: { label: 'Ignored', cls: 'bg-slate-800/70 text-slate-300 border-slate-500/35' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-800/80 text-slate-400 border-slate-600/40' },
  expired: { label: 'Expired', cls: 'bg-slate-900/80 text-slate-400 border-slate-700/50' },
};

const URGENCY_COLOR: Record<WishUrgency, string> = {
  urgent: 'text-rose-300',
  high: 'text-amber-300',
  normal: 'text-sky-300',
  low: 'text-slate-400',
};

const PAGE_SIZE = 18;

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

export const WishCouncilModal: React.FC<WishCouncilModalProps> = ({
  isOpen,
  onClose,
  councils,
  wishHistory = [],
  wishRevision = 0,
  clans = [],
  clanTrustScores = {},
  currentWeek,
  nextCouncilCountdownSec,
  paused = false,
  simSpeed = 1,
  wishMode = 'manual',
  wishIntervalRealSec = 600,
  autoGrantNotices = [],
  onChangeWishMode,
  onRespond,
  onRespondAll,
  onFocusPoint,
}) => {
  const [selectedWeek, setSelectedWeek] = useState<number | 'latest'>('latest');
  const [entryView, setEntryView] = useState<'all' | 'wishes' | 'history'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<WishCategory | 'all'>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<WishUrgency | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [confirmBulk, setConfirmBulk] = useState<{
    decision: 'accepted' | 'declined';
    snapshotWishIds: string[];
    extraordinaryCount: number;
    reflectiveSkippedCount: number;
  } | null>(null);
  const [includeExtraordinary, setIncludeExtraordinary] = useState<boolean>(true);
  const [lastBulkResult, setLastBulkResult] = useState<BulkWishResponseResult | null>(null);

  const activeCouncil = useMemo(() => {
    if (councils.length === 0) return null;
    if (selectedWeek === 'latest') return councils[councils.length - 1];
    return councils.find((c) => c.week === selectedWeek) ?? councils[councils.length - 1];
  }, [councils, selectedWeek, wishRevision]);

  const allEntriesInActive = useMemo(() => {
    if (!activeCouncil) return [];
    return [...(activeCouncil.wishes ?? []), ...(activeCouncil.prayers ?? [])];
  }, [activeCouncil, wishRevision]);

  const totalPending = useMemo(
    () =>
      councils.reduce(
        (sum, c) =>
          sum +
          (c.wishes ?? []).filter((w) => w.status === 'pending').length +
          (c.prayers ?? []).filter((p) => p.status === 'pending' && p.actionable !== false).length,
        0
      ),
    [councils, wishRevision]
  );

  const activeActionablePending = useMemo(
    () => allEntriesInActive.filter((w) => w.status === 'pending' && w.actionable !== false),
    [allEntriesInActive, wishRevision]
  );

  const activeReflectivePendingCount = useMemo(
    () => allEntriesInActive.filter((w) => w.status === 'pending' && w.actionable === false).length,
    [allEntriesInActive, wishRevision]
  );

  const filteredWishes = useMemo(() => {
    if (!activeCouncil) return [];
    const q = searchQuery.trim().toLowerCase();
    return allEntriesInActive.filter((w) => {
      if (entryView === 'wishes' && w.requestType === 'prayer') return false;
      if (statusFilter === 'pending' && w.status !== 'pending') return false;
      if (statusFilter === 'resolved' && w.status === 'pending') return false;
      if (categoryFilter !== 'all' && w.category !== categoryFilter) return false;
      if (urgencyFilter !== 'all' && w.urgency !== urgencyFilter) return false;
      if (q) {
        const hay = `${w.title} ${w.requestText} ${w.originatorName ?? ''} ${w.clanName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeCouncil, allEntriesInActive, entryView, statusFilter, categoryFilter, urgencyFilter, searchQuery, wishRevision]);

  const totalPages = Math.max(1, Math.ceil(filteredWishes.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedWishes = useMemo(
    () => filteredWishes.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredWishes, safePage]
  );

  const groupedByClan = useMemo(() => {
    const map = new Map<string, { clanId: string; clanName: string; colorHex: string; wishes: ClanWish[] }>();
    for (const w of pagedWishes) {
      let grp = map.get(w.clanId);
      if (!grp) {
        grp = { clanId: w.clanId, clanName: w.clanName, colorHex: w.clanColorHex, wishes: [] };
        map.set(w.clanId, grp);
      }
      grp.wishes.push(w);
    }
    return Array.from(map.values());
  }, [pagedWishes]);

  if (!isOpen) return null;

  const openBulkConfirm = (decision: 'accepted' | 'declined') => {
    // Capture a strict snapshot of currently eligible actionable pending wish IDs
    const snapshotWishIds = activeActionablePending.map((w) => w.id);
    const extraordinaryCount = activeActionablePending.filter((w) => w.extraordinary).length;
    setConfirmBulk({
      decision,
      snapshotWishIds,
      extraordinaryCount,
      reflectiveSkippedCount: activeReflectivePendingCount,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-xl bg-slate-950 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
              <ScrollText className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-semibold tracking-tight text-slate-100">
                  Six-Clan Wish Council
                </h2>
                <span className="text-[11px] font-mono text-slate-300">
                  Cycle {activeCouncil?.week ?? currentWeek} · 6 Clans = 6 Leader Wishes · Cadence {Math.round(wishIntervalRealSec / 60)}m ({simSpeed}×)
                </span>
                {totalPending > 0 && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                    {totalPending} Pending
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Each clan&apos;s natural leader submits one grounded wish per cycle (10m at 1× down to 2m at 5×). Transactions are validated atomically with zero duplicate rewards.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close Wishes Council"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wish Management Mode Bar */}
        {onChangeWishMode && (
          <div className="px-5 py-2.5 border-b border-slate-800 bg-[#0d131b] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-medium text-slate-400">Approval Policy:</span>
              <div className="flex items-center gap-1 bg-slate-900 border border-slate-700/80 rounded-md p-0.5">
                {(
                  [
                    { id: 'manual', label: 'Manual Approval' },
                    { id: 'auto_accept', label: 'Auto Accept' },
                    { id: 'auto_safeguards', label: 'Auto + Safeguards' },
                  ] as Array<{ id: WishManagementMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onChangeWishMode(opt.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      wishMode === opt.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-[11px] text-slate-400">
              {wishMode === 'manual' && 'Every wish waits for your direct approval.'}
              {wishMode === 'auto_accept' && 'Safe, valid clan leader wishes are granted automatically.'}
              {wishMode === 'auto_safeguards' &&
                'Routine wishes auto-grant; extraordinary, destructive, or low-reserve wishes are held for review.'}
            </div>
          </div>
        )}

        {/* Recent Auto-Grant Notices */}
        {autoGrantNotices.length > 0 && (
          <div className="px-5 py-2 border-b border-slate-800 bg-emerald-950/30 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
            <span className="truncate">
              Latest Auto-Granted ({autoGrantNotices.length}):{' '}
              {autoGrantNotices
                .slice(-2)
                .map((n) => `${n.clanName}: ${n.title}`)
                .join(' · ')}
            </span>
            <span className="font-mono text-emerald-300/80 shrink-0">
              Next cycle: {paused ? 'Paused' : formatCountdown(nextCouncilCountdownSec)}
            </span>
          </div>
        )}

        {/* Cycle Selector + Filters + Bulk Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-slate-800/80 bg-slate-900/45 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            {councils.length > 0 ? (
              councils.slice(-6).map((c) => {
                const isSelected = activeCouncil?.week === c.week;
                const pendingInCycle =
                  c.wishes.filter((w) => w.status === 'pending').length +
                  (c.prayers ?? []).filter((p) => p.status === 'pending' && p.actionable !== false).length;
                return (
                  <button
                    key={c.week}
                    onClick={() => {
                      setSelectedWeek(c.week);
                      setPage(1);
                      setConfirmBulk(null);
                    }}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/20 text-amber-100 border-amber-400/50'
                        : 'bg-slate-900/80 text-slate-400 border-slate-700/70 hover:text-slate-200'
                    }`}
                  >
                    Cycle {c.week} (Day {c.issuedDay})
                    {pendingInCycle > 0 ? ` · ${pendingInCycle}` : ''}
                  </button>
                );
              })
            ) : (
              <span className="text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-300" />
                Next 10-Month Cycle in {paused ? 'Paused' : formatCountdown(nextCouncilCountdownSec)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onRespondAll && activeCouncil && activeActionablePending.length > 0 && (
              <div className="flex items-center gap-1.5 pr-2 border-r border-slate-800">
                <button
                  onClick={() => openBulkConfirm('accepted')}
                  className="px-2.5 py-1 rounded bg-emerald-950/75 hover:bg-emerald-900/80 text-emerald-200 border border-emerald-500/40 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                  title="Accept all snapshotted actionable pending wishes in this cycle"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Accept All ({activeActionablePending.length})
                </button>
                <button
                  onClick={() => openBulkConfirm('declined')}
                  className="px-2.5 py-1 rounded bg-rose-950/65 hover:bg-rose-900/75 text-rose-200 border border-rose-500/35 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                  title="Decline all snapshotted actionable pending wishes in this cycle"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Decline All
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 bg-slate-900/80 border border-slate-800 rounded p-0.5">
              {(['all', 'wishes', 'history'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    setEntryView(v);
                    setPage(1);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                    entryView === v ? 'bg-amber-500/20 text-amber-200 font-medium' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {v === 'history' ? `History (${wishHistory.length})` : v === 'all' ? 'Current Cycle' : 'Leader Wishes'}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search person or clan..."
              className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 text-[11px] text-slate-200 w-36 placeholder:text-slate-500"
            />

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as WishCategory | 'all');
                setPage(1);
              }}
              className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 text-[11px] text-slate-200"
              aria-label="Filter wishes by category"
            >
              <option value="all">All Categories</option>
              <option value="survival">Survival</option>
              <option value="shelter">Shelter</option>
              <option value="community">Community & Lineage</option>
              <option value="tools">Tools</option>
              <option value="knowledge">Knowledge</option>
              <option value="exploration">Transport & Explore</option>
              <option value="agriculture">Agriculture</option>
              <option value="livestock">Livestock</option>
              <option value="fire">Fire & Energy</option>
              <option value="culture">Culture & Prayers</option>
              <option value="economy">Economy</option>
            </select>

            <select
              value={urgencyFilter}
              onChange={(e) => {
                setUrgencyFilter(e.target.value as WishUrgency | 'all');
                setPage(1);
              }}
              className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 text-[11px] text-slate-200"
              aria-label="Filter wishes by urgency"
            >
              <option value="all">All Urgency</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>

            <div className="flex items-center gap-1">
              {(['all', 'pending', 'resolved'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => {
                    setStatusFilter(f);
                    setPage(1);
                  }}
                  className={`px-2 py-1 rounded text-[11px] capitalize cursor-pointer ${
                    statusFilter === f
                      ? 'bg-slate-700 text-slate-100 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Snapshot-Safe Bulk Confirmation Bar */}
        {confirmBulk && activeCouncil && onRespondAll && (
          <div className="px-5 py-2.5 bg-amber-950/40 border-b border-amber-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                Confirm <strong>{confirmBulk.decision === 'accepted' ? 'Accept All' : 'Decline All'}</strong> for{' '}
                <strong>{confirmBulk.snapshotWishIds.length}</strong> snapshotted actionable request(s) in Cycle {activeCouncil.week}.
                {confirmBulk.decision === 'accepted' && confirmBulk.extraordinaryCount > 0 && (
                  <> ({confirmBulk.extraordinaryCount} extraordinary in snapshot.)</>
                )}
                {confirmBulk.reflectiveSkippedCount > 0 && (
                  <> {confirmBulk.reflectiveSkippedCount} non-actionable reflective prayer(s) stay untouched.</>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              {confirmBulk.decision === 'accepted' && confirmBulk.extraordinaryCount > 0 && (
                <label className="flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeExtraordinary}
                    onChange={(e) => setIncludeExtraordinary(e.target.checked)}
                    className="rounded border-amber-400/50 bg-slate-900"
                  />
                  Include extraordinary
                </label>
              )}
              <button
                onClick={() => {
                  const result = onRespondAll(
                    confirmBulk.decision,
                    includeExtraordinary,
                    activeCouncil.week,
                    confirmBulk.snapshotWishIds
                  );
                  if (result) setLastBulkResult(result);
                  setConfirmBulk(null);
                }}
                className={`px-3 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  confirmBulk.decision === 'accepted'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                Confirm {confirmBulk.decision === 'accepted' ? 'Accept All' : 'Decline All'}
              </button>
              <button
                onClick={() => setConfirmBulk(null)}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Batch Result Banner */}
        {lastBulkResult && (
          <div className="px-5 py-2 bg-slate-900/90 border-b border-slate-800 flex items-start justify-between gap-3 text-[11px]">
            <div className="space-y-0.5">
              <div className="text-emerald-200 font-medium">{lastBulkResult.summary}</div>
              {lastBulkResult.failedWishes.length > 0 && (
                <div className="text-rose-300">
                  Failed: {lastBulkResult.failedWishes.map((f) => `${f.title} (${f.reason})`).join(' · ')}
                </div>
              )}
            </div>
            <button
              onClick={() => setLastBulkResult(null)}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {entryView === 'history' ? (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Persistent Wish Transaction History ({wishHistory.length} recorded)
              </div>
              {wishHistory.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
                  No wish transactions recorded yet. Once a 10-month council arrives, every pending, accepted, declined, fulfilled, and failed wish is logged here.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-slate-900/40">
                  {wishHistory.map((h) => {
                    const cls =
                      h.status === 'fulfilled'
                        ? 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40'
                        : h.status === 'accepted'
                        ? 'bg-sky-950/70 text-sky-200 border-sky-500/40'
                        : h.status === 'failed'
                        ? 'bg-rose-950/70 text-rose-200 border-rose-500/45'
                        : h.status === 'declined'
                        ? 'bg-rose-950/45 text-rose-300 border-rose-500/30'
                        : 'bg-amber-950/60 text-amber-200 border-amber-500/35';
                    return (
                      <div key={h.transactionId} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-100">{h.clanName}</span>
                            <span className="text-[11px] text-amber-200/85">Leader: {h.leaderName}</span>
                            <span className="text-[10px] font-mono text-slate-400">Cycle {h.cycle} · Day {h.timestampDay}</span>
                            {h.resultingProjectId && (
                              <span className="text-[10px] font-mono text-sky-300">Project: {h.resultingProjectId}</span>
                            )}
                          </div>
                          <div className="text-slate-200">{h.title}</div>
                          <div className="text-[11px] text-slate-400">Reward: {h.rewardSummary}</div>
                          {h.diagnostics && (
                            <div className="text-[11px] text-slate-300">{h.diagnostics}</div>
                          )}
                        </div>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold uppercase shrink-0 ${cls}`}>
                          {h.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : !activeCouncil ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-amber-300/80 mx-auto" />
              <div className="text-sm font-medium text-slate-200">No 10-Month Cycle Issued Yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                The 24 founders across 6 clans are establishing their settlements and natural leadership. Every 10 simulated months, each clan leader submits one grounded wish.
              </p>
            </div>
          ) : groupedByClan.length === 0 ? (
            <div className="text-center text-xs text-slate-400 py-8">
              No wishes match the selected filters in Cycle {activeCouncil.week}.
            </div>
          ) : (
            groupedByClan.map((group) => {
              const trust = clanTrustScores[group.clanId] ?? 0;
              const clanObj = clans.find((c) => c.id === group.clanId);
              return (
                <div
                  key={group.clanId}
                  className="rounded-xl border border-slate-800/90 bg-slate-900/45 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800/80 bg-slate-900/80">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className="w-3 h-3 rounded-sm border border-white/25"
                        style={{ backgroundColor: group.colorHex }}
                      />
                      <span className="text-sm font-semibold text-slate-100">{group.clanName}</span>
                      {clanObj?.leaderName && (
                        <span className="text-[11px] text-amber-200/90">
                          Leader: {clanObj.leaderName}
                          {clanObj.leadershipScore ? ` (Standing ${Math.round(clanObj.leadershipScore)})` : ''}
                        </span>
                      )}
                      {clanObj?.personality?.dominantTendency && (
                        <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">
                          {clanObj.personality.dominantTendency}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Benefactor Trust:{' '}
                      <span className={trust >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        {trust >= 0 ? `+${trust}` : trust}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5">
                    {group.wishes.map((w) => {
                      const badge = STATUS_BADGE[w.status] ?? STATUS_BADGE.pending;
                      const isReflective = w.actionable === false;
                      const urgencyCls = URGENCY_COLOR[w.urgency] ?? 'text-slate-300';
                      const hasValidLoc =
                        w.location &&
                        Number.isFinite(w.location.x) &&
                        Number.isFinite(w.location.y) &&
                        Number.isFinite(w.location.z);
                      return (
                        <div
                          key={w.id}
                          className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/75 p-3 space-y-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[10px] uppercase tracking-wider font-semibold ${urgencyCls}`}>
                                {isReflective ? 'Reflective Prayer' : (w.requestType ?? w.category).replace('_', ' ')} · {w.urgency}
                                {w.extraordinary ? ' · Extraordinary' : ''}
                              </span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </div>

                            {w.originatorName && (
                              <div className="text-[10px] text-amber-200/85 font-medium">
                                Presented by Clan Leader {w.originatorName}
                                {w.originatorAge != null ? ` (age ${w.originatorAge}` : ''}
                                {w.originatorLifeStage ? `, ${w.originatorLifeStage})` : w.originatorAge != null ? ')' : ''}
                              </div>
                            )}

                            <h4 className="text-xs font-semibold text-slate-100 leading-snug">{w.title}</h4>
                            <p className="text-[11px] text-slate-300 leading-relaxed">{w.requestText}</p>
                            <div className="text-[10px] text-slate-400 bg-slate-900/75 rounded px-2 py-1.5 border border-slate-800/80 space-y-0.5">
                              <div>
                                <span className="text-slate-500">Ground truth:</span> {w.rationale}
                              </div>
                              <div>
                                <span className="text-slate-500">{isReflective ? 'Nature:' : 'Delivery:'}</span>{' '}
                                <span className="text-amber-200/90">{w.resourceRequirements}</span>
                              </div>
                              {w.clanContribution && (
                                <div>
                                  <span className="text-slate-500">Local effort:</span> {w.clanContribution}
                                </div>
                              )}
                              {w.risks && !isReflective && (
                                <div>
                                  <span className="text-slate-500">Risk:</span> {w.risks}
                                </div>
                              )}
                            </div>

                            {w.safeguardHoldReason && w.status === 'pending' && (
                              <div className="text-[10px] text-amber-200 bg-amber-950/45 border border-amber-400/35 rounded px-2 py-1 flex items-start gap-1.5">
                                <AlertTriangle className="w-3 h-3 text-amber-300 shrink-0 mt-0.5" />
                                <span>Safeguard Hold: {w.safeguardHoldReason}</span>
                              </div>
                            )}

                            {w.outcomeSummary && (
                              <div className="text-[10px] text-emerald-300/90 bg-emerald-950/25 border border-emerald-500/20 rounded px-2 py-1">
                                {w.outcomeSummary}
                              </div>
                            )}
                          </div>

                          <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
                            {w.status === 'pending' ? (
                              <div className="grid grid-cols-3 gap-1.5">
                                <button
                                  onClick={() => onRespond(w.id, 'accepted')}
                                  className="px-2 py-1.5 rounded bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-200 border border-emerald-500/35 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                  title={w.acceptEffectText}
                                >
                                  <Check className="w-3 h-3" /> {isReflective ? 'Bless' : 'Accept'}
                                </button>
                                <button
                                  onClick={() => onRespond(w.id, 'declined')}
                                  className="px-2 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/75 text-rose-200 border border-rose-500/35 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                  title={w.declineEffectText}
                                >
                                  <XCircle className="w-3 h-3" /> Decline
                                </button>
                                <button
                                  onClick={() => onRespond(w.id, 'ignored')}
                                  className="px-2 py-1.5 rounded bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 border border-slate-600/40 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                  title={w.ignoreEffectText}
                                >
                                  <EyeOff className="w-3 h-3" /> Ignore
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span>Status updated Day {w.respondedDay ?? activeCouncil.issuedDay}</span>
                                {onFocusPoint && hasValidLoc && (
                                  <button
                                    onClick={() => {
                                      onFocusPoint(w.location.x, w.location.y, w.location.z);
                                      onClose();
                                    }}
                                    className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
                                  >
                                    Inspect Origin
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Scalable Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-2 border-t border-slate-800 bg-slate-900/70 text-[11px] text-slate-400">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredWishes.length)} of{' '}
              {filteredWishes.length} matching wishes & prayers
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 cursor-pointer"
              >
                Prev
              </button>
              <span className="font-mono">
                Page {safePage} / {totalPages}
              </span>
              <button
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
