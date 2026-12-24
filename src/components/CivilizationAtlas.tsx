import React, { useMemo, useState } from 'react';
import {
  X,
  BookOpen,
  Users,
  GitFork,
  Home,
  Coins,
  Lightbulb,
  Building2,
  Trees,
  Shield,
  ScrollText,
  Gift,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Crosshair,
  Trophy,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { SimulationEngine, CarePackageResult } from '../simulation/engine';
import { MaterialId, getMaterial } from '../simulation/materials';
import { dayToYear, HistoryCategory } from '../simulation/history';
import { getItemCount } from '../simulation/inventory';
import type { ClanEmblemId } from '../simulation/society';
import type { PopulationHistoryPoint } from '../simulation/persistence';
import { KNOWLEDGE_CATALOG } from '../simulation/knowledge';

export type AtlasTab =
  | 'population'
  | 'genealogy'
  | 'real_estate'
  | 'economy'
  | 'inventions'
  | 'buildings'
  | 'resources'
  | 'clans'
  | 'games'
  | 'history';

interface Props {
  isOpen: boolean;
  initialTab: AtlasTab;
  engine: SimulationEngine;
  onClose: () => void;
  onFocusInhabitant: (id: string) => void;
  onFocusHousehold: (hhId: string) => void;
  onFocusClan: (clanId: string) => void;
  onFocusPoint: (x: number, y: number, z: number) => void;
  onWatchGames?: () => void;
  onDeliverCarePackage: (
    clanId: string | null,
    items: Array<{ materialId: MaterialId; quantity: number }>
  ) => CarePackageResult;
}

const TABS: Array<{ id: AtlasTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'population', label: 'Population', icon: Users },
  { id: 'genealogy', label: 'Genealogy', icon: GitFork },
  { id: 'real_estate', label: 'Real Estate', icon: Home },
  { id: 'economy', label: 'Economy', icon: Coins },
  { id: 'inventions', label: 'Tech & Alien', icon: Lightbulb },
  { id: 'buildings', label: 'Buildings', icon: Building2 },
  { id: 'resources', label: 'Resources', icon: Trees },
  { id: 'clans', label: 'Clans & Aid', icon: Shield },
  { id: 'games', label: 'Games & Prestige', icon: Trophy },
  { id: 'history', label: 'History', icon: ScrollText },
];

function ClanEmblemSvg({ emblem, primary, secondary }: { emblem: ClanEmblemId; primary: string; secondary: string }) {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0">
      <rect x="2" y="2" width="24" height="24" rx="4" fill={primary} stroke={secondary} strokeWidth="1.5" />
      {emblem === 'oak' && <path d="M14 7c3 0 5 2 5 5 0 2-1.5 3.5-3.5 4V21h-3v-5c-2-.5-3.5-2-3.5-4 0-3 2-5 5-5z" fill={secondary} />}
      {emblem === 'river' && <path d="M6 11c2.5-2 5.5 2 8 0s5.5 2 8 0M6 17c2.5-2 5.5 2 8 0s5.5 2 8 0" stroke={secondary} strokeWidth="2.2" fill="none" strokeLinecap="round" />}
      {emblem === 'hearth' && <path d="M14 7c2.5 3 4 5.5 4 8a4 4 0 1 1-8 0c0-2.5 1.5-5 4-8z" fill={secondary} />}
      {emblem === 'peak' && <path d="M6 20l6-11 4 7 2-3 4 7H6z" fill={secondary} />}
      {emblem === 'sun' && <circle cx="14" cy="14" r="5" fill={secondary} />}
      {emblem === 'anvil' && <path d="M7 12h14l-2 4h-3v4h-4v-4H9l-2-4z" fill={secondary} />}
      {emblem === 'wheat' && <path d="M14 6v16M14 10l-4-2M14 10l4-2M14 14l-4-2M14 14l4-2" stroke={secondary} strokeWidth="2" strokeLinecap="round" />}
      {emblem === 'star' && <path d="M14 6l2.3 5 5.2.6-3.9 3.6 1 5.2-4.6-2.6-4.6 2.6 1-5.2-3.9-3.6 5.2-.6z" fill={secondary} />}
    </svg>
  );
}

function PriceSparkline({ history }: { history: Array<{ day: number; price: number }> }) {
  if (history.length < 2) {
    return <span className="text-[11px] text-slate-500 font-mono-num">—</span>;
  }
  const vals = history.map((h) => h.price);
  const min = Math.min(...vals) * 0.92;
  const max = Math.max(...vals) * 1.08;
  const span = Math.max(0.1, max - min);
  const w = 72;
  const h = 20;
  const pts = vals
    .map((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * w;
      const y = h - ((v - min) / span) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const rising = vals[vals.length - 1] >= vals[0];
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline
        fill="none"
        stroke={rising ? '#5ec28f' : '#e08b5a'}
        strokeWidth="1.5"
        points={pts}
      />
    </svg>
  );
}

function PopulationTrendChart({ history }: { history: PopulationHistoryPoint[] }) {
  if (history.length < 2) {
    return (
      <div className="h-28 flex items-center justify-center text-[11px] text-slate-400 border border-white/8 rounded bg-black/20">
        Trend data builds daily as the world advances (Day {history[0]?.day ?? 1} recorded).
      </div>
    );
  }
  const w = 520;
  const h = 112;
  const padX = 28;
  const padY = 12;
  const maxVal = Math.max(
    24,
    ...history.map((p) => Math.max(p.living, p.carryingCapacity))
  );
  const toX = (idx: number) =>
    padX + (idx / Math.max(1, history.length - 1)) * (w - padX * 2);
  const toY = (v: number) =>
    h - padY - (v / maxVal) * (h - padY * 2);

  const livingPts = history.map((p, i) => `${toX(i).toFixed(1)},${toY(p.living).toFixed(1)}`).join(' ');
  const capPts = history.map((p, i) => `${toX(i).toFixed(1)},${toY(p.carryingCapacity).toFixed(1)}`).join(' ');
  const firstDay = history[0].day;
  const lastDay = history[history.length - 1].day;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h + 16}`} className="w-full h-32 min-w-[300px]">
        {[0, 0.5, 1].map((frac) => {
          const val = Math.round(maxVal * frac);
          const y = toY(val);
          return (
            <g key={frac}>
              <line x1={padX} x2={w - padX} y1={y} y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <text x={padX - 4} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="9" className="font-mono-num">
                {val}
              </text>
            </g>
          );
        })}
        <polyline fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="4 3" points={capPts} />
        <polyline fill="none" stroke="#34d399" strokeWidth="2.2" points={livingPts} />
        <text x={padX} y={h + 12} fill="#94a3b8" fontSize="9" className="font-mono-num">
          Day {firstDay}
        </text>
        <text x={w - padX} y={h + 12} textAnchor="end" fill="#94a3b8" fontSize="9" className="font-mono-num">
          Day {lastDay}
        </text>
      </svg>
    </div>
  );
}

export const CivilizationAtlas: React.FC<Props> = ({
  isOpen,
  initialTab,
  engine,
  onClose,
  onFocusInhabitant,
  onFocusHousehold,
  onFocusClan,
  onFocusPoint,
  onWatchGames,
  onDeliverCarePackage,
}) => {
  const [tab, setTab] = useState<AtlasTab>(initialTab);

  // Sync tab whenever caller re-opens Atlas to a specific section
  React.useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  // Genealogy pan/zoom & filter state
  const [genZoom, setGenZoom] = useState(1);
  const [genPan, setGenPan] = useState({ x: 24, y: 24 });
  const [genDragging, setGenDragging] = useState(false);
  const [genDragStart, setGenDragStart] = useState({ x: 0, y: 0 });
  const [genClanFilter, setGenClanFilter] = useState<string>('all');
  const [genStatusFilter, setGenStatusFilter] = useState<'all' | 'living' | 'deceased'>('all');
  const [genSearch, setGenSearch] = useState('');

  // History filter state
  const [histCategory, setHistCategory] = useState<HistoryCategory | 'all'>('all');
  const [histClan, setHistClan] = useState<string>('all');
  const [histQuery, setHistQuery] = useState('');

  // Population tab time-window selector
  const [popWindow, setPopWindow] = useState<'1y' | '5y' | 'all'>('all');

  // Benefactor Care Package form state
  const [careTargetClanId, setCareTargetClanId] = useState<string>('settlement');
  const [careBerries, setCareBerries] = useState(8);
  const [careWood, setCareWood] = useState(8);
  const [careStone, setCareStone] = useState(6);
  const [careSeeds, setCareSeeds] = useState(4);
  const [careNotice, setCareNotice] = useState<string | null>(null);

  const data = useMemo(() => (isOpen ? engine.getCivilizationAtlasData() : null), [isOpen, engine, engine.tick]);

  if (!isOpen || !data) return null;

  const sym = data.currencySymbol;

  // Compute Genealogy layout coordinates per generation
  const filteredPeople = data.inhabitants.filter((p) => {
    if (genClanFilter !== 'all' && (p.clanId ?? 'none') !== genClanFilter) return false;
    if (genStatusFilter === 'living' && !p.alive) return false;
    if (genStatusFilter === 'deceased' && p.alive) return false;
    if (genSearch.trim() && !p.name.toLowerCase().includes(genSearch.trim().toLowerCase())) return false;
    return true;
  });

  const byGen = new Map<number, typeof filteredPeople>();
  for (const p of filteredPeople) {
    const arr = byGen.get(p.generation) ?? [];
    arr.push(p);
    byGen.set(p.generation, arr);
  }
  const genNums = Array.from(byGen.keys()).sort((a, b) => a - b);
  const nodePos = new Map<string, { x: number; y: number }>();
  const cardW = 166;
  const cardH = 68;
  const gapX = 24;
  const gapY = 66;
  genNums.forEach((g, rowIdx) => {
    const row = byGen.get(g) ?? [];
    row.forEach((person, colIdx) => {
      nodePos.set(person.id, {
        x: colIdx * (cardW + gapX) + 16,
        y: rowIdx * (cardH + gapY) + 16,
      });
    });
  });

  const handleSendCarePackage = () => {
    const items = [
      { materialId: MaterialId.BERRIES, quantity: careBerries },
      { materialId: MaterialId.WOOD, quantity: careWood },
      { materialId: MaterialId.RAW_STONE, quantity: careStone },
      { materialId: MaterialId.SEEDS, quantity: careSeeds },
    ].filter((i) => i.quantity > 0);
    const res = onDeliverCarePackage(careTargetClanId === 'settlement' ? null : careTargetClanId, items);
    setCareNotice(
      res.delivered
        ? `Delivered ${res.totalItemsAdded} resources to ${res.recipientLabel}. Logged in History.`
        : `Could not deliver: ${res.reason ?? 'unknown error'}`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-5">
      <div className="w-full max-w-6xl h-[min(86vh,780px)] flex flex-col bg-[#10151bf7] border border-white/14 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
        {/* Atlas Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold text-white tracking-tight truncate">
              Civilization Atlas
            </h2>
            <span className="text-xs text-slate-400 font-mono-num whitespace-nowrap">
              {engine.getFormattedCanonicalDate()} ({data.season}) · {data.livingCount} living · {data.clans.length} clans · Supply {data.moneyAudit.actual.toFixed(0)}{sym}
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Civilization Atlas"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1 overflow-x-auto bg-white/[0.02]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 text-xs space-y-5">
          {/* 1. POPULATION DASHBOARD & WEALTH CLASSES */}
          {tab === 'population' && (() => {
            const activeWindow =
              popWindow === '1y'
                ? data.birthDeathWindows.window1Yr
                : popWindow === '5y'
                ? data.birthDeathWindows.window5Yr
                : data.birthDeathWindows.allTime;
            const netWindow = activeWindow.births - activeWindow.deaths;
            const cap = data.carryingCapacityBreakdown;
            return (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Living / Carrying Cap</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">
                    {data.livingCount} <span className="text-sm text-sky-300 font-normal">/ {data.carryingCapacity}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {data.deceasedCount} deceased · {data.generationsCount} gen
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">Births / Deaths</span>
                    <div className="flex items-center gap-0.5 text-[10px]">
                      {(['1y', '5y', 'all'] as const).map((wKey) => (
                        <button
                          key={wKey}
                          onClick={() => setPopWindow(wKey)}
                          className={`px-1.5 py-0.5 rounded font-mono-num ${
                            popWindow === wKey ? 'bg-emerald-600 text-white' : 'bg-white/8 text-slate-300 hover:bg-white/14'
                          }`}
                        >
                          {wKey === '1y' ? '1Y' : wKey === '5y' ? '5Y' : 'All'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">
                    +{activeWindow.births} / -{activeWindow.deaths}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    Net {netWindow >= 0 ? '+' : ''}{netWindow} · {data.pregnanciesCount} expecting
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Average Age & Households</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">
                    {data.averageAgeYears} yrs
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {data.housingOccupancy.housedHouseholds}/{data.housingOccupancy.totalHouseholds} housed · {data.housingOccupancy.occupiedBeds}/{data.housingOccupancy.totalBeds} beds
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Avg Household Net Worth</div>
                  <div className="text-xl font-semibold font-mono-num text-emerald-300 mt-0.5">
                    {data.avgHouseholdWealth.toFixed(1)}{sym}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    Total {data.totalNetWorth.toFixed(1)}{sym}
                  </div>
                </div>
              </div>

              {/* Real-State Civilization World Records */}
              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                <h3 className="font-semibold text-white">World Records & Live Benchmarks</h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                  <div className="p-2 rounded bg-white/[0.03]">
                    <div className="text-slate-400">Oldest Living</div>
                    <div className="text-white font-medium truncate">
                      {data.worldRecords.oldestLiving
                        ? `${data.worldRecords.oldestLiving.name} (${data.worldRecords.oldestLiving.ageYears}y)`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/[0.03]">
                    <div className="text-slate-400">Most Children</div>
                    <div className="text-white font-medium truncate">
                      {data.worldRecords.mostDescendants && data.worldRecords.mostDescendants.childrenCount > 0
                        ? `${data.worldRecords.mostDescendants.name} (${data.worldRecords.mostDescendants.childrenCount})`
                        : 'None yet'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/[0.03]">
                    <div className="text-slate-400">Largest Household</div>
                    <div className="text-white font-medium truncate">
                      {data.worldRecords.largestHousehold
                        ? `${data.worldRecords.largestHousehold.name} (${data.worldRecords.largestHousehold.members})`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/[0.03]">
                    <div className="text-slate-400">Richest Household</div>
                    <div className="text-emerald-300 font-medium truncate">
                      {data.worldRecords.richestHousehold
                        ? `${data.worldRecords.richestHousehold.name} (${data.worldRecords.richestHousehold.netWorth.toFixed(0)}${sym})`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/[0.03]">
                    <div className="text-slate-400">Top Discoverer</div>
                    <div className="text-amber-200 font-medium truncate">
                      {data.worldRecords.topDiscoverer
                        ? `${data.worldRecords.topDiscoverer.name} (${data.worldRecords.topDiscoverer.knowledgeCount})`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Population Trend Over Time & Dynamic Carrying Capacity Breakdown */}
              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-white">Population & Carrying Capacity Trend</h3>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      Food {cap.foodSupport} · Housing {cap.housingSupport} · Territory {cap.territorySupport} · Health ×{cap.healthFactor} · Water ×{cap.waterFactor} · Ceiling {cap.hardCeiling}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="flex items-center gap-1.5 text-emerald-300">
                      <span className="inline-block w-3 h-0.5 bg-emerald-400" /> Living
                    </span>
                    <span className="flex items-center gap-1.5 text-sky-300">
                      <span className="inline-block w-3 h-0.5 border-t border-dashed border-sky-400" /> Capacity
                    </span>
                  </div>
                </div>
                <PopulationTrendChart history={data.populationHistory} />
              </div>

              {/* Clan Comparison Table */}
              <div className="space-y-2">
                <h3 className="font-semibold text-white">Clan Population Comparison ({data.clanStats.length})</h3>
                <div className="overflow-x-auto border border-white/8 rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-white/[0.04] text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-medium">Clan</th>
                        <th className="py-2 px-3 font-medium">Region</th>
                        <th className="py-2 px-3 font-medium">Living</th>
                        <th className="py-2 px-3 font-medium">Expecting</th>
                        <th className="py-2 px-3 font-medium">Households</th>
                        <th className="py-2 px-3 font-medium">Max Gen</th>
                        <th className="py-2 px-3 font-medium">Contacts</th>
                        <th className="py-2 px-3 font-medium text-right">Focus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 font-mono-num">
                      {data.clanStats.map((cs) => (
                        <tr key={cs.clanId} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3 font-sans font-medium text-white">
                            <span className="inline-block w-2 h-2 rounded-xs mr-2" style={{ backgroundColor: cs.primaryHex }} />
                            {cs.name}
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-300">{cs.regionName}</td>
                          <td className="py-2 px-3 text-emerald-300">{cs.livingCount}</td>
                          <td className="py-2 px-3 text-slate-300">{cs.pregnancies}</td>
                          <td className="py-2 px-3 text-slate-300">{cs.households}</td>
                          <td className="py-2 px-3 text-slate-300">G{cs.maxGeneration}</td>
                          <td className="py-2 px-3 font-sans text-slate-300">
                            {cs.discoveredCount === 0 ? 'Isolated' : `${cs.discoveredCount}/${cs.totalOtherClans}`}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              onClick={() => onFocusClan(cs.clanId)}
                              className="px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-slate-200 font-sans inline-flex items-center gap-1"
                            >
                              <Crosshair className="w-3 h-3" />
                              <span>View</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Founding Lineage Survival & Resilience (36 Original Founders — 6 per Clan) */}
              {data.lineageResilience && data.lineageResilience.length > 0 && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Founding Lineage Survival &amp; Resilience</h3>
                    <span className="text-[11px] text-slate-400">
                      Adult Size Growth Policy:{' '}
                      <span className="font-mono-num text-amber-200">
                        {data.biologicalConfig?.adultSizeGrowthPolicy === 'allow_adult_growth'
                          ? 'Adults + Youth (1×–5× enabled)'
                          : 'Childhood/Adolescence Only'}
                      </span>
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                          <th className="py-1.5 px-2 font-medium">Clan</th>
                          <th className="py-1.5 px-2 font-medium">Founders</th>
                          <th className="py-1.5 px-2 font-medium">Descendants</th>
                          <th className="py-1.5 px-2 font-medium">Branches</th>
                          <th className="py-1.5 px-2 font-medium">Viable F/M</th>
                          <th className="py-1.5 px-2 font-medium">Diversity</th>
                          <th className="py-1.5 px-2 font-medium">Risk &amp; Cause</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8 font-mono-num">
                        {data.lineageResilience.map((lr) => {
                          const riskColor =
                            lr.extinctionRisk === 'stable'
                              ? 'text-emerald-300'
                              : lr.extinctionRisk === 'fragile'
                              ? 'text-amber-300'
                              : lr.extinctionRisk === 'endangered'
                              ? 'text-orange-300'
                              : 'text-rose-400';
                          return (
                            <tr key={lr.clanId} className="hover:bg-white/[0.03]">
                              <td className="py-1.5 px-2 font-sans font-medium text-white">{lr.clanName}</td>
                              <td className="py-1.5 px-2 text-slate-200">
                                {lr.livingFounders}/{lr.originalFounderCount}
                              </td>
                              <td className="py-1.5 px-2 text-emerald-300">{lr.livingDescendants}</td>
                              <td className="py-1.5 px-2 text-slate-300">{lr.independentBranches}</td>
                              <td className="py-1.5 px-2 text-slate-300">
                                {lr.viableFemales}F / {lr.viableMales}M
                              </td>
                              <td className="py-1.5 px-2 text-slate-300">
                                {Math.round(lr.geneticDiversityScore * 100)}%
                              </td>
                              <td className="py-1.5 px-2 font-sans">
                                <span className={`uppercase text-[10px] font-semibold mr-1.5 ${riskColor}`}>
                                  {lr.extinctionRisk}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {lr.riskReasons[0] ?? 'Healthy multi-branch continuity'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Population Health Dashboard & Mortality Breakdown */}
              {data.populationHealthDashboard && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Population Health &amp; Mortality Breakdown</h3>
                    <span className="text-[11px] font-mono-num text-slate-300">
                      Net Growth {data.populationHealthDashboard.netGrowth >= 0 ? '+' : ''}
                      {data.populationHealthDashboard.netGrowth} · Births {data.populationHealthDashboard.totalBirths} · Deaths {data.populationHealthDashboard.totalDeaths}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num">
                    <div className="p-2.5 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Food Security</div>
                      <div className="text-base font-semibold text-emerald-300 mt-0.5">
                        {data.populationHealthDashboard.foodSecurityScore}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Water Security</div>
                      <div className="text-base font-semibold text-sky-300 mt-0.5">
                        {data.populationHealthDashboard.waterSecurityScore}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Shelter Security</div>
                      <div className="text-base font-semibold text-amber-200 mt-0.5">
                        {data.populationHealthDashboard.shelterSecurityScore}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Avg Health / Dependents</div>
                      <div className="text-base font-semibold text-white mt-0.5">
                        {data.populationHealthDashboard.avgHealth} · {data.populationHealthDashboard.dependentsCount} dep
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono-num text-slate-300">
                    {Object.entries(data.populationHealthDashboard.deathCauseBreakdown).map(([cause, count]) => (
                      <div key={cause} className="flex justify-between px-2 py-1 rounded bg-white/[0.02] border border-white/6">
                        <span className="font-sans capitalize text-slate-400">{cause.replace(/_/g, ' ')}</span>
                        <span className={count > 0 && cause !== 'old_age' ? 'text-rose-300' : 'text-slate-200'}>
                          {count}
                        </span>
                      </div>
                    ))}
                  </div>
                  {data.populationHealthDashboard.recentDeaths.length > 0 && (
                    <div className="space-y-1 text-[11px]">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Recent Mortality Log</div>
                      {data.populationHealthDashboard.recentDeaths.slice(0, 5).map((d) => (
                        <div key={`${d.agentId}_${d.day}`} className="flex flex-wrap justify-between gap-2 px-2 py-1 rounded bg-white/[0.02] border border-white/6">
                          <span className="text-slate-200">
                            {d.agentName} <span className="text-slate-400">(Age {d.ageYears.toFixed(1)}, Day {d.day})</span>
                          </span>
                          <span className="text-rose-300">{d.causeDetail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Civilization Survival Monitor & Population Health (No Plot Armor) */}
              {data.survivalReport && data.survivalReport.clans.length > 0 && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Civilization Survival Monitor &amp; Population Health</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      Thriving {data.survivalReport.thrivingClans} · Strained/Critical {data.survivalReport.strainedOrCriticalClans} · Extinct {data.survivalReport.extinctClans}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                          <th className="py-1.5 px-2 font-medium">Clan</th>
                          <th className="py-1.5 px-2 font-medium">Status</th>
                          <th className="py-1.5 px-2 font-medium">Food</th>
                          <th className="py-1.5 px-2 font-medium">Water</th>
                          <th className="py-1.5 px-2 font-medium">Sanitation</th>
                          <th className="py-1.5 px-2 font-medium">Disease Risk</th>
                          <th className="py-1.5 px-2 font-medium">Top Alert</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8 font-mono-num">
                        {data.survivalReport.clans.map((sc) => {
                          const stColor =
                            sc.overallStatus === 'thriving'
                              ? 'text-emerald-300'
                              : sc.overallStatus === 'stable'
                              ? 'text-sky-300'
                              : sc.overallStatus === 'strained'
                              ? 'text-amber-300'
                              : 'text-rose-400';
                          return (
                            <tr key={`surv_${sc.clanId}`} className="hover:bg-white/[0.03]">
                              <td className="py-1.5 px-2 font-sans font-medium text-white">{sc.clanName}</td>
                              <td className={`py-1.5 px-2 uppercase text-[10px] font-semibold ${stColor}`}>{sc.overallStatus}</td>
                              <td className="py-1.5 px-2 text-slate-200">{Math.round(sc.foodAdequacy * 100)}%</td>
                              <td className="py-1.5 px-2 text-sky-200">{Math.round(sc.potableWaterScore * 100)}%</td>
                              <td className="py-1.5 px-2 text-slate-200">{Math.round(sc.sanitationScore * 100)}%</td>
                              <td className="py-1.5 px-2 text-amber-200">{Math.round(sc.diseaseRisk * 100)}%</td>
                              <td className="py-1.5 px-2 font-sans text-[11px] text-slate-400 truncate max-w-[220px]">
                                {sc.alerts[0] ?? 'Healthy food, potable water & shelter balance'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Infrastructure Telemetry: Modular, Transport, Energy/Machines & Water/Sanitation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded bg-white/[0.025] border border-white/8 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Modular Structures &amp; Blueprints</div>
                  <div className="text-sm font-mono-num text-white">
                    {data.modularConstruction?.totalComponents ?? 0} comp · {data.modularConstruction?.learnedBlueprints ?? 0} bp
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    Avg cond {data.modularConstruction?.avgCondition ?? 100}% · {data.modularConstruction?.needingRepair ?? 0} repair
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.025] border border-white/8 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Transport &amp; Logistics</div>
                  <div className="text-sm font-mono-num text-white">
                    {data.transportation?.totalVehicles ?? 0} vehicles · {data.transportation?.infrastructureCount ?? 0} hubs
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {data.transportation?.inTransitShipments ?? 0} transit · {data.transportation?.deliveredShipments ?? 0} delivered
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.025] border border-white/8 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Power Grid &amp; Machines</div>
                  <div className="text-sm font-mono-num text-white">
                    {data.energyIndustry?.totalOutputKw ?? 0} kW · {data.energyIndustry?.operatingMachineCount ?? 0}/{data.energyIndustry?.machineCount ?? 0} mach
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {data.energyIndustry?.powerLinkCount ?? 0} links · {data.energyIndustry?.litLampsCount ?? 0} lit lamps · {data.energyIndustry?.blackoutEvents ?? 0} trips
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.025] border border-white/8 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Water, Sanitation &amp; Hydro</div>
                  <div className="text-sm font-mono-num text-white">
                    {data.waterEngineering?.operationalWells ?? 0}/{data.waterEngineering?.wells ?? 0} wells · {data.waterEngineering?.conduits ?? 0} conduits
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {data.waterEngineering?.sanitationNodes ?? 0} sanit · {data.waterEngineering?.hydraulicStructures ?? 0} dams ({data.waterEngineering?.totalHydroKw ?? 0} kW)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <h3 className="font-semibold text-white">Life-Stage Demographics</h3>
                  {Object.entries(data.lifeStageCounts).map(([stage, count]) => {
                    const pct = data.livingCount > 0 ? Math.round((count / data.livingCount) * 100) : 0;
                    return (
                      <div key={stage} className="space-y-1">
                        <div className="flex justify-between font-mono-num">
                          <span className="capitalize font-sans text-slate-300">{stage}</span>
                          <span>{count} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 bg-white/8 rounded-sm overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">Wealth Class Distribution</h3>
                    <span className="text-[11px] text-slate-400">Reconciled Household Net Worth</span>
                  </div>
                  <div className="divide-y divide-white/8">
                    {data.wealthClassCounts.map((wc) => (
                      <div key={wc.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: wc.colorHex }} />
                          <span className="text-slate-200 font-medium">{wc.label}</span>
                          <span className="text-[11px] text-slate-400 font-mono-num">
                            {wc.minNetWorth === -Infinity
                              ? `< ${Math.ceil(wc.maxNetWorth)}${sym}`
                              : wc.maxNetWorth === Infinity
                              ? `>= ${wc.minNetWorth}${sym}`
                              : `${wc.minNetWorth}–${Math.floor(wc.maxNetWorth)}${sym}`}
                          </span>
                        </div>
                        <div className="font-mono-num text-slate-200">
                          {wc.households} hh · {wc.people} ppl
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Births & Deaths Linked to Individual Records */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">Recent Births ({data.recentBirthEvents.length})</h3>
                  {data.recentBirthEvents.length === 0 ? (
                    <div className="text-[11px] text-slate-400">No births recorded yet.</div>
                  ) : (
                    <div className="divide-y divide-white/8">
                      {data.recentBirthEvents.slice(0, 6).map((ev) => (
                        <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-slate-200 font-medium truncate">{ev.title}</div>
                            <div className="text-[10px] text-slate-400 font-mono-num">
                              Yr {dayToYear(ev.day)} · Day {ev.day}
                            </div>
                          </div>
                          {ev.involvedAgentIds[0] && (
                            <button
                              onClick={() => onFocusInhabitant(ev.involvedAgentIds[0])}
                              className="px-2 py-0.5 rounded bg-white/8 hover:bg-white/14 text-[11px] text-emerald-300 shrink-0"
                            >
                              Inspect
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">Recent Deaths ({data.recentDeathEvents.length})</h3>
                  {data.recentDeathEvents.length === 0 ? (
                    <div className="text-[11px] text-slate-400">No deaths recorded yet.</div>
                  ) : (
                    <div className="divide-y divide-white/8">
                      {data.recentDeathEvents.slice(0, 6).map((ev) => (
                        <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-slate-200 font-medium truncate">{ev.title}</div>
                            <div className="text-[10px] text-slate-400 font-mono-num">
                              Yr {dayToYear(ev.day)} · Day {ev.day}
                            </div>
                          </div>
                          {ev.involvedAgentIds[0] && (
                            <button
                              onClick={() => onFocusInhabitant(ev.involvedAgentIds[0])}
                              className="px-2 py-0.5 rounded bg-white/8 hover:bg-white/14 text-[11px] text-slate-300 shrink-0"
                            >
                              Record
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold text-white">Active Residents ({data.livingCount})</h3>
                <div className="overflow-x-auto border border-white/8 rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-white/[0.04] text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-medium">Name</th>
                        <th className="py-2 px-3 font-medium">Stage / Age</th>
                        <th className="py-2 px-3 font-medium">Household</th>
                        <th className="py-2 px-3 font-medium">Role</th>
                        <th className="py-2 px-3 font-medium">Wallet</th>
                        <th className="py-2 px-3 font-medium">Activity</th>
                        <th className="py-2 px-3 font-medium text-right">Focus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {data.inhabitants
                        .filter((a) => a.alive)
                        .map((a) => {
                          const hh = engine.society.getHousehold(a.householdId);
                          return (
                            <tr key={a.id} className="hover:bg-white/[0.03]">
                              <td className="py-2 px-3 font-medium text-white">
                                <span className="inline-block w-2 h-2 rounded-xs mr-2" style={{ backgroundColor: a.appearance.tunicHex }} />
                                {a.name}
                                <span className="text-[11px] text-slate-500 ml-1.5 font-mono-num">G{a.generation}</span>
                              </td>
                              <td className="py-2 px-3 font-mono-num text-slate-300 capitalize">
                                {a.lifeStage} · {Math.floor(a.ageYears)}y
                              </td>
                              <td className="py-2 px-3 text-slate-300">{hh?.name ?? '—'}</td>
                              <td className="py-2 px-3 text-slate-300 capitalize">{a.economicRole}</td>
                              <td className="py-2 px-3 font-mono-num text-emerald-300">{a.wallet.toFixed(1)}{sym}</td>
                              <td className="py-2 px-3 text-slate-300 truncate max-w-[180px]">{a.goalReason}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  onClick={() => {
                                    onFocusInhabitant(a.id);
                                    onClose();
                                  }}
                                  className="px-2 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200 inline-flex items-center gap-1"
                                >
                                  <Crosshair className="w-3 h-3" />
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
            );
          })()}

          {/* 2. INTERACTIVE MULTI-GENERATION GENEALOGY TREE */}
          {tab === 'genealogy' && (
            <div className="space-y-3 h-full flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={genSearch}
                    onChange={(e) => setGenSearch(e.target.value)}
                    placeholder="Search name..."
                    className="px-2.5 py-1.5 rounded bg-white/6 border border-white/12 text-xs text-white placeholder:text-slate-500 w-36"
                  />
                  <select
                    value={genClanFilter}
                    onChange={(e) => setGenClanFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
                  >
                    <option value="all">All Lineages / Clans</option>
                    <option value="none">Unassigned Families</option>
                    {data.clans.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    value={genStatusFilter}
                    onChange={(e) => setGenStatusFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
                  >
                    <option value="all">Living & Deceased</option>
                    <option value="living">Living Only</option>
                    <option value="deceased">Deceased Only</option>
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setGenZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                    className="p-1.5 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                    title="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-mono-num text-slate-300">{Math.round(genZoom * 100)}%</span>
                  <button
                    onClick={() => setGenZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                    className="p-1.5 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                    title="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setGenZoom(1);
                      setGenPan({ x: 24, y: 24 });
                    }}
                    className="p-1.5 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                    title="Reset view"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div
                onPointerDown={(e) => {
                  setGenDragging(true);
                  setGenDragStart({ x: e.clientX - genPan.x, y: e.clientY - genPan.y });
                }}
                onPointerMove={(e) => {
                  if (!genDragging) return;
                  setGenPan({ x: e.clientX - genDragStart.x, y: e.clientY - genDragStart.y });
                }}
                onPointerUp={() => setGenDragging(false)}
                onPointerLeave={() => setGenDragging(false)}
                className="relative flex-1 min-h-[420px] rounded border border-white/10 bg-[#0b0f14] overflow-hidden cursor-grab active:cursor-grabbing select-none"
              >
                <div
                  style={{
                    transform: `translate(${genPan.x}px, ${genPan.y}px) scale(${genZoom})`,
                    transformOrigin: '0 0',
                  }}
                  className="absolute inset-0"
                >
                  {/* SVG Relationship Connectors */}
                  <svg width="2400" height="1400" className="absolute top-0 left-0 pointer-events-none">
                    {/* Partner bonds */}
                    {filteredPeople.map((p) => {
                      if (!p.partnerId || p.id > p.partnerId) return null;
                      const a = nodePos.get(p.id);
                      const b = nodePos.get(p.partnerId);
                      if (!a || !b) return null;
                      return (
                        <line
                          key={`partner-${p.id}-${p.partnerId}`}
                          x1={a.x + cardW / 2}
                          y1={a.y + cardH / 2}
                          x2={b.x + cardW / 2}
                          y2={b.y + cardH / 2}
                          stroke="#e6b85c"
                          strokeWidth="2"
                          strokeDasharray="4 3"
                          opacity="0.7"
                        />
                      );
                    })}
                    {/* Parent -> Child ancestry curves */}
                    {filteredPeople.map((child) => {
                      const cPos = nodePos.get(child.id);
                      if (!cPos) return null;
                      const parents = [child.motherId, child.fatherId].filter(Boolean) as string[];
                      return parents.map((pid) => {
                        const pPos = nodePos.get(pid);
                        if (!pPos) return null;
                        const x1 = pPos.x + cardW / 2;
                        const y1 = pPos.y + cardH;
                        const x2 = cPos.x + cardW / 2;
                        const y2 = cPos.y;
                        const midY = (y1 + y2) * 0.5;
                        return (
                          <path
                            key={`kin-${pid}-${child.id}`}
                            d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                            fill="none"
                            stroke="#6e8ca6"
                            strokeWidth="1.6"
                            opacity="0.75"
                          />
                        );
                      });
                    })}
                  </svg>

                  {/* Generation Row Nodes */}
                  {filteredPeople.map((p) => {
                    const pos = nodePos.get(p.id);
                    if (!pos) return null;
                    const clan = engine.society.getClan(p.clanId);
                    return (
                      <button
                        key={p.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onFocusInhabitant(p.id);
                          onClose();
                        }}
                        style={{ left: pos.x, top: pos.y, width: cardW, height: cardH }}
                        className={`absolute p-2.5 rounded border text-left transition-colors ${
                          p.alive
                            ? 'bg-[#151c24] border-white/15 hover:border-emerald-400/70'
                            : 'bg-[#12151a] border-white/8 opacity-65 hover:opacity-95'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-white truncate">{p.name}</span>
                          <span className="text-[10px] font-mono-num text-slate-400">G{p.generation}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                          {p.sex === 'female' ? 'F' : 'M'} · {Math.floor(p.ageYears)}y · {p.alive ? p.lifeStage : `Died D${p.deathDay}`}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5 flex items-center gap-1">
                          {clan ? (
                            <>
                              <span className="w-2 h-2 rounded-xs inline-block" style={{ backgroundColor: clan.primaryHex }} />
                              <span>{clan.name}</span>
                            </>
                          ) : (
                            <span>Unassigned</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="absolute bottom-2 right-3 text-[11px] text-slate-500 pointer-events-none">
                  Drag to pan · Click any resident to inspect · Gold dashed = Partners · Blue = Parent-Child
                </div>
              </div>
            </div>
          )}

          {/* 3. REAL ESTATE */}
          {tab === 'real_estate' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Total Properties</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">{data.properties.length}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Listed For Sale</div>
                  <div className="text-xl font-semibold font-mono-num text-amber-300 mt-0.5">
                    {data.properties.filter((p) => p.forSale).length}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Homeless / Overcrowded</div>
                  <div className="text-xl font-semibold font-mono-num text-rose-300 mt-0.5">
                    {data.householdWealth.filter((h) => !h.housingStatus.hasHome || h.housingStatus.overcrowded).length} hh
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Completed Sales</div>
                  <div className="text-xl font-semibold font-mono-num text-emerald-300 mt-0.5">
                    {data.propertyTransactions.length}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-white/8 rounded">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-white/[0.04] text-slate-400">
                    <tr>
                      <th className="py-2 px-3 font-medium">Property</th>
                      <th className="py-2 px-3 font-medium">Owner / Occupants</th>
                      <th className="py-2 px-3 font-medium">Rooms</th>
                      <th className="py-2 px-3 font-medium">Built / Cond / Qual</th>
                      <th className="py-2 px-3 font-medium">Valuation</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium text-right">Locate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {data.properties.map((p) => {
                      const owner = engine.society.getHousehold(p.ownerHouseholdId);
                      const pct = Math.round((p.builtCount / Math.max(1, p.blocks.length)) * 100);
                      return (
                        <tr key={p.id} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3">
                            <div className="font-medium text-white">{p.name}</div>
                            <div className="text-[11px] text-slate-400 capitalize font-mono-num">
                              {p.type.replace(/_/g, ' ')} · {p.width}×{p.depth}m
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-300">
                            <div>Owner: {owner?.name ?? 'Communal'}</div>
                            <div className="text-[11px] text-slate-400">
                              Occupants: {p.occupantHouseholdIds.length > 0
                                ? p.occupantHouseholdIds.map((id) => engine.society.getHousehold(id)?.name ?? id).join(', ')
                                : 'Vacant'}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-300">
                            {p.rooms.map((r) => r.label).join(' · ')}
                          </td>
                          <td className="py-2 px-3 font-mono-num text-slate-300">
                            {pct}% · C:{Math.round(p.condition)}% · Q:{Math.round(p.quality)}
                          </td>
                          <td className="py-2 px-3 font-mono-num text-emerald-300">{p.marketValue.toFixed(1)}{sym}</td>
                          <td className="py-2 px-3 font-mono-num">
                            {p.forSale ? (
                              <span className="text-amber-300">For Sale ({p.askingPrice.toFixed(1)}{sym})</span>
                            ) : p.completed ? (
                              <span className="text-emerald-400">Complete</span>
                            ) : (
                              <span className="text-sky-300">Building</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              onClick={() => {
                                onFocusPoint(p.origin.x + p.width * 0.5, p.origin.y + 1, p.origin.z + p.depth * 0.5);
                                onClose();
                              }}
                              className="px-2 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                            >
                              Jump
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {data.propertyTransactions.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-white">Recent Property Transactions</h3>
                  <div className="divide-y divide-white/8 border border-white/8 rounded">
                    {data.propertyTransactions.slice(-10).reverse().map((tx) => (
                      <div key={tx.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-white font-medium">{tx.propertyName}</span>
                          <span className="text-slate-400">
                            {' '}bought by {engine.society.getHousehold(tx.buyerHouseholdId)?.name ?? tx.buyerHouseholdId}
                            {tx.sellerHouseholdId ? ` from ${engine.society.getHousehold(tx.sellerHouseholdId)?.name ?? tx.sellerHouseholdId}` : ''}
                          </span>
                        </div>
                        <span className="font-mono-num text-emerald-300">
                          {tx.price.toFixed(1)}{sym} · Day {tx.day}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 4. ECONOMY & EMERGENT MARKETS */}
          {tab === 'economy' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Currency Supply ({sym})</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">
                    {data.moneyAudit.actual.toFixed(1)}{sym}
                  </div>
                  <div className={`text-[11px] font-mono-num ${data.moneyAudit.reconciled ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {data.moneyAudit.reconciled ? 'Reconciled (0 drift)' : `Drift ${data.moneyAudit.drift}`}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Emergent Markets</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">{data.markets.length}</div>
                  <div className="text-[11px] text-slate-400">{data.listings.length} active listings</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Completed Trades</div>
                  <div className="text-xl font-semibold font-mono-num text-emerald-300 mt-0.5">{data.totalTradesCount}</div>
                  <div className="text-[11px] text-slate-400 font-mono-num">Vol {data.totalTradeValue.toFixed(1)}{sym}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Total Net Worth</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">{data.totalNetWorth.toFixed(1)}{sym}</div>
                  <div className="text-[11px] text-slate-400">Liquid + Property + Goods</div>
                </div>
              </div>

              {/* Dynamic Good Prices & Sparklines */}
              <div className="space-y-2">
                <h3 className="font-semibold text-white">Market Prices & Supply / Demand</h3>
                <div className="overflow-x-auto border border-white/8 rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-white/[0.04] text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-medium">Good</th>
                        <th className="py-2 px-3 font-medium">Base</th>
                        <th className="py-2 px-3 font-medium">Current</th>
                        <th className="py-2 px-3 font-medium">Trend</th>
                        <th className="py-2 px-3 font-medium">Stock / Demand</th>
                        <th className="py-2 px-3 font-medium">Traded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 font-mono-num">
                      {data.goods.map((g) => {
                        const mat = getMaterial(g.materialId);
                        const shortage = g.stockQty < g.demandQty * 0.45;
                        return (
                          <tr key={g.materialId} className="hover:bg-white/[0.03]">
                            <td className="py-2 px-3 font-sans text-white font-medium flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: mat.visual.hex }} />
                              {mat.name}
                            </td>
                            <td className="py-2 px-3 text-slate-400">{g.basePrice.toFixed(1)}{sym}</td>
                            <td className={`py-2 px-3 font-semibold ${shortage ? 'text-amber-300' : 'text-emerald-300'}`}>
                              {g.currentPrice.toFixed(2)}{sym}
                            </td>
                            <td className="py-2 px-3"><PriceSparkline history={g.priceHistory} /></td>
                            <td className="py-2 px-3 text-slate-300">
                              {g.stockQty} / {g.demandQty.toFixed(0)}
                              {shortage && <span className="ml-1.5 text-amber-400 font-sans">Shortage</span>}
                            </td>
                            <td className="py-2 px-3 text-slate-300">{g.tradedVolume}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Household Wealth & Mobility */}
              <div className="space-y-2">
                <h3 className="font-semibold text-white">Household Net Worth & Class Mobility</h3>
                <div className="overflow-x-auto border border-white/8 rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-white/[0.04] text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-medium">Household</th>
                        <th className="py-2 px-3 font-medium">Class (Mobility)</th>
                        <th className="py-2 px-3 font-medium">Liquid {sym}</th>
                        <th className="py-2 px-3 font-medium">Property</th>
                        <th className="py-2 px-3 font-medium">Inventory</th>
                        <th className="py-2 px-3 font-medium">Net Worth</th>
                        <th className="py-2 px-3 font-medium">In / Out</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 font-mono-num">
                      {data.householdWealth.map((row) => (
                        <tr key={row.household.id} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3 font-sans">
                            <button
                              onClick={() => {
                                onFocusHousehold(row.household.id);
                                onClose();
                              }}
                              className="text-white font-medium hover:text-emerald-300 text-left"
                            >
                              {row.household.name}
                            </button>
                            <div className="text-[11px] text-slate-400">{row.members.length} members</div>
                          </td>
                          <td className="py-2 px-3 font-sans">
                            <span style={{ color: row.wealthClass.colorHex }} className="font-medium">
                              {row.wealthClass.label}
                            </span>
                            {row.household.initialWealthClass && row.household.initialWealthClass !== row.wealthClass.label && (
                              <span className="text-[11px] text-slate-400 ml-1">
                                (from {row.household.initialWealthClass})
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-200">{row.liquidMarks.toFixed(1)}{sym}</td>
                          <td className="py-2 px-3 text-slate-300">{row.propertyEquity.toFixed(1)}{sym}</td>
                          <td className="py-2 px-3 text-slate-300">{row.inventoryValue.toFixed(1)}{sym}</td>
                          <td className="py-2 px-3 text-emerald-300 font-semibold">{row.netWorth.toFixed(1)}{sym}</td>
                          <td className="py-2 px-3 text-slate-400">
                            +{row.household.incomeTotal.toFixed(0)} / -{row.household.expenseTotal.toFixed(0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Emergent Markets & Recent Trades */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">Emergent Marketplaces ({data.markets.length})</h3>
                  {data.markets.length === 0 ? (
                    <p className="text-slate-400">
                      No permanent marketplace yet. Markets emerge organically after repeated clustered trades between households.
                    </p>
                  ) : (
                    data.markets.map((m) => (
                      <div key={m.id} className="p-2.5 rounded bg-white/[0.03] border border-white/8 flex items-center justify-between">
                        <div>
                          <div className="text-white font-medium">{m.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            Formed Day {m.formedDay} · {m.tradeCount} trades · {m.totalVolumeValue.toFixed(1)}{sym}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            onFocusPoint(m.center.x, m.center.y + 1, m.center.z);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                        >
                          Locate
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">Recent Completed Trades</h3>
                  {data.trades.length === 0 ? (
                    <p className="text-slate-400">No trades executed yet.</p>
                  ) : (
                    <div className="divide-y divide-white/8 max-h-48 overflow-y-auto">
                      {data.trades.slice(-10).reverse().map((t) => {
                        const buyer = engine.inhabitants.find((a) => a.id === t.buyerAgentId);
                        const seller = engine.inhabitants.find((a) => a.id === t.sellerAgentId);
                        return (
                          <div key={t.id} className="py-1.5 flex items-center justify-between gap-2">
                            <span className="text-slate-300 truncate">
                              {buyer?.name ?? t.buyerAgentId} bought {t.quantity}× {getMaterial(t.materialId).name} from {seller?.name ?? t.sellerAgentId}
                            </span>
                            <span className="font-mono-num text-emerald-300 shrink-0">{t.totalPrice.toFixed(1)}{sym}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* 5. INVENTIONS, KNOWLEDGE & DISCOVERIES */}
          {tab === 'inventions' && (
            <div className="space-y-4">
              {/* 5-Layer Knowledge & Experimentation Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Discovery Dossiers</div>
                  <div className="text-xl font-semibold font-mono-num text-white mt-0.5">
                    {data.knowledge.totalDossiers}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Experiments Run</div>
                  <div className="text-xl font-semibold font-mono-num text-emerald-300 mt-0.5">
                    {data.knowledge.totalExperiments}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Inter-Clan Shared / Lost</div>
                  <div className="text-xl font-semibold font-mono-num text-sky-300 mt-0.5">
                    {data.knowledge.interClanSharedCount} <span className="text-xs text-rose-300">/ {data.knowledge.lostKnowledgeCount ?? 0} lost</span>
                  </div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Top Teacher</div>
                  <div className="text-sm font-semibold text-amber-200 mt-1 truncate">
                    {data.knowledge.topTeacher
                      ? `${data.knowledge.topTeacher.name} (${data.knowledge.topTeacher.count})`
                      : 'None yet'}
                  </div>
                </div>
              </div>

              {/* Civilization Capability Levels (10 Domains × 12 Open-Ended Bands) & Prosperity */}
              {data.capabilityReport && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white">Civilization Capability Levels (10 Domains)</h3>
                      <p className="text-[11px] text-slate-400">
                        Median {data.capabilityReport.bandTitle} · Domain Span Band {data.capabilityReport.lowestBand}–{data.capabilityReport.highestBand} · {data.capabilityReport.emergentCapabilitiesCount} Emergent Prototype(s) ({data.capabilityReport.productionReadyEmergentCount} Production-Ready)
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-300">
                      Medical: {data.capabilityReport.medicalFacilitiesCount} · Research Inst: {data.capabilityReport.researchInstitutionsCount}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.capabilityReport.domainSummaries.map((d) => (
                      <div key={d.domain} className="p-2.5 rounded bg-white/[0.025] border border-white/8 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">{d.label}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {d.highestMaturity.replace(/_/g, ' ')} · {d.totalActiveFacilities} fac · {d.totalVerifiedOperations} ops
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono-num font-semibold text-emerald-300">Band {d.maxBand}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {data.capabilityReport.prosperityByClan.length > 0 && (
                    <div className="overflow-x-auto border border-white/8 rounded">
                      <table className="w-full text-left border-collapse text-[11px] font-mono-num">
                        <thead className="bg-white/[0.04] text-slate-400">
                          <tr>
                            <th className="py-1.5 px-2.5 font-sans font-medium">Clan Prosperity</th>
                            <th className="py-1.5 px-2">Health</th>
                            <th className="py-1.5 px-2">Food</th>
                            <th className="py-1.5 px-2">Shelter</th>
                            <th className="py-1.5 px-2">Water</th>
                            <th className="py-1.5 px-2">Edu</th>
                            <th className="py-1.5 px-2">Infra</th>
                            <th className="py-1.5 px-2">Culture</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/8">
                          {data.capabilityReport.prosperityByClan.map((p) => {
                            const cname = data.clans.find((c) => c.id === p.clanId)?.name ?? p.clanId;
                            return (
                              <tr key={p.clanId} className="hover:bg-white/[0.02]">
                                <td className="py-1.5 px-2.5 font-sans text-white">{cname}</td>
                                <td className="py-1.5 px-2 text-emerald-300">{p.health}</td>
                                <td className="py-1.5 px-2 text-amber-200">{p.foodSecurity}</td>
                                <td className="py-1.5 px-2 text-slate-200">{p.shelterQuality}</td>
                                <td className="py-1.5 px-2 text-sky-300">{p.waterSanitation}</td>
                                <td className="py-1.5 px-2 text-slate-200">{p.education}</td>
                                <td className="py-1.5 px-2 text-slate-200">{p.infrastructure}</td>
                                <td className="py-1.5 px-2 text-slate-300">{p.culturalLife}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Open-Ended Problem-Driven Invention & Efficiency Engine */}
              {data.inventionEngine && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white">Open-Ended Invention &amp; Efficiency Engine</h3>
                      <p className="text-[11px] text-slate-400">
                        Procedural outcome space: {data.inventionEngine.validProceduralOutcomes.toLocaleString()} valid designs ({data.inventionEngine.theoreticalCombinations.toLocaleString()} combinatorial pairs) · Avg gain +{data.inventionEngine.avgMeasuredGainPct}%
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-emerald-300">
                      {data.inventionEngine.adoptedInventionsCount} adopted · {data.inventionEngine.failedTrialsCount} failed trials · {data.inventionEngine.totalRevisionsCount} revisions
                    </span>
                  </div>
                  {data.inventionEngine.adoptedDossiers.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {data.inventionEngine.adoptedDossiers.slice(0, 6).map((inv) => (
                        <div key={inv.id} className="p-2.5 rounded bg-white/[0.03] border border-white/8 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white truncate">{inv.title}</span>
                            <span className="font-mono-num text-[11px] text-emerald-300 shrink-0">
                              +{inv.measuredEfficiencyGainPct}%
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {inv.primaryMaterialName} · {inv.baselineValue} → {inv.afterValue} {inv.unit} · {inv.trialsCount} trial(s)
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.inventionEngine.inProgressProjects.length > 0 && (
                    <div className="space-y-1 text-[11px]">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Prototypes &amp; Revisions</div>
                      {data.inventionEngine.inProgressProjects.slice(0, 4).map((p) => (
                        <div key={p.id} className="flex flex-wrap justify-between gap-2 px-2 py-1 rounded bg-white/[0.02] border border-white/6">
                          <span className="text-slate-200">{p.title}</span>
                          <span className="font-mono-num text-amber-300">
                            {p.status.replace(/_/g, ' ')} · rev {p.revisionCount}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Living Knowledge Graph (120+ Concepts · 12 Disciplines) */}
              {data.livingKnowledgeGraph && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white">Living Knowledge Graph</h3>
                      <p className="text-[11px] text-slate-400">
                        {data.livingKnowledgeGraph.totalGraphConcepts} interconnected concepts across {data.livingKnowledgeGraph.disciplineCount} disciplines · 4-level mastery &amp; institutional preservation
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-sky-300">
                      {data.livingKnowledgeGraph.uniqueConceptsLearned}/{data.livingKnowledgeGraph.totalGraphConcepts} learned · {data.livingKnowledgeGraph.totalArchivedConcepts} archived
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num">
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Familiarity</div>
                      <div className="text-slate-200 font-semibold">{data.livingKnowledgeGraph.masteryCounts.familiarity}</div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Theoretical</div>
                      <div className="text-sky-300 font-semibold">{data.livingKnowledgeGraph.masteryCounts.theoretical}</div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Practical</div>
                      <div className="text-emerald-300 font-semibold">{data.livingKnowledgeGraph.masteryCounts.practical}</div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-[10px] font-sans text-slate-400">Able to Teach</div>
                      <div className="text-amber-200 font-semibold">{data.livingKnowledgeGraph.masteryCounts.able_to_teach}</div>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-400">
                    Teaching sessions: {data.livingKnowledgeGraph.teachingSessionsCount} · Unarchived concepts decayed/forgotten: {data.livingKnowledgeGraph.decayForgottenCount}
                  </div>
                </div>
              )}

              {/* Property-Based Composable Materials Catalog */}
              {data.materialDiscovery && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white">Property-Based Composable Materials</h3>
                      <p className="text-[11px] text-slate-400">
                        {data.materialDiscovery.totalCatalogMaterials} physics-defined materials ({data.materialDiscovery.emergentMaterialsCount} emergent) · {data.materialDiscovery.totalUniqueDiscovered} discovered by clans
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-300">
                      {data.materialDiscovery.successfulExperiments} succeeded / {data.materialDiscovery.failedExperiments} failed
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px] font-mono-num">
                    {Object.entries(data.materialDiscovery.byFamily).map(([fam, count]) => (
                      <div key={fam} className="flex justify-between px-2 py-1 rounded bg-white/[0.02] border border-white/6">
                        <span className="font-sans capitalize text-slate-400">{fam.replace(/_/g, ' ')}</span>
                        <span className="text-slate-200">{count}</span>
                      </div>
                    ))}
                  </div>
                  {data.materialDiscovery.recentExperiments.length > 0 && (
                    <div className="space-y-1 text-[11px]">
                      {data.materialDiscovery.recentExperiments.slice(0, 4).map((exp) => (
                        <div key={exp.id} className="flex flex-wrap justify-between gap-2 px-2 py-1 rounded bg-white/[0.02] border border-white/6">
                          <span className="text-slate-200">
                            {exp.processKind}: {exp.inputKeys.join(' + ')} ({exp.furnaceTempC}°C)
                          </span>
                          <span className={exp.success ? 'text-emerald-300' : 'text-rose-300'}>
                            {exp.success ? exp.resultMaterialName : exp.failureCategory?.replace(/_/g, ' ') ?? 'failed'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Alien Technology & Legendary UFO Landing Sites */}
              {data.ufo && (
                <div className="p-3.5 rounded bg-sky-950/20 border border-sky-400/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sky-300" />
                      <div>
                        <h3 className="font-semibold text-white">Alien Technology &amp; Legendary UFO Landings</h3>
                        <p className="text-[11px] text-slate-400">
                          Each annual Grand Games champion clan receives one historic UFO visit delivering conserved alien materials for multi-stage scientific study.
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num text-sky-300">
                      {data.ufo.sites.length} Landing Site{data.ufo.sites.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {data.ufo.sites.length === 0 ? (
                    <div className="p-3 rounded bg-black/25 border border-white/8 text-[11px] text-slate-400">
                      No UFO landings recorded yet. Complete an annual Grand Civilization Games to crown a champion clan and trigger the first arrival.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {data.ufo.sites.map((site) => (
                        <div key={site.id} className="p-3 rounded bg-[#0c131c] border border-sky-400/25 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">
                                Year {site.year} Site · {site.winnerClanName}
                              </div>
                              <div className="text-[11px] text-sky-300 capitalize">
                                Stage: {site.stage.replace(/_/g, ' ')} · Study: {site.studyStage.replace(/_/g, ' ')} ({Math.round(site.studyProgressPct)}%)
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                onFocusPoint(site.location.x, site.location.y + 1, site.location.z);
                                onClose();
                              }}
                              className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/35 text-sky-200 text-[11px] shrink-0"
                            >
                              Locate
                            </button>
                          </div>
                          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-sky-400"
                              style={{ width: `${Math.min(100, Math.round(site.studyProgressPct))}%` }}
                            />
                          </div>
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            {site.unlockedAlienBreakthroughs.length > 0 ? (
                              site.unlockedAlienBreakthroughs.map((bt) => (
                                <span
                                  key={bt}
                                  className="px-1.5 py-0.5 rounded bg-emerald-500/18 text-emerald-200 border border-emerald-400/30 capitalize"
                                >
                                  {bt.replace(/_/g, ' ')}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">
                                Cache delivered · Breakthroughs unlock as clan scholars study the site
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {data.ufo.clanBonuses.some((b) => b.unlockedCount > 0) && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-white/10">
                      {data.ufo.clanBonuses
                        .filter((b) => b.unlockedCount > 0)
                        .map((b) => (
                          <div key={b.clanId} className="p-2 rounded bg-white/[0.03] border border-white/8 text-[11px]">
                            <div className="font-medium text-white truncate">{b.clanName}</div>
                            <div className="font-mono-num text-emerald-300">
                              Research +{b.researchBonusPct}% · Energy +{b.energyBonusPct}%
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Authoritative Unified Invention Registry */}
              {data.unifiedInventionRegistry && data.unifiedInventionRegistry.length > 0 && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Authoritative Unified Invention Registry</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {data.unifiedInventionRegistry.length} registered entries (discoveries, prototypes, machines, vehicles &amp; greenhouses)
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-52 overflow-y-auto border border-white/8 rounded">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-white/[0.04] text-slate-400 sticky top-0">
                        <tr>
                          <th className="py-1.5 px-2.5 font-medium">Entry</th>
                          <th className="py-1.5 px-2.5 font-medium">Kind</th>
                          <th className="py-1.5 px-2.5 font-medium">Status</th>
                          <th className="py-1.5 px-2.5 font-medium">Originator</th>
                          <th className="py-1.5 px-2.5 font-medium">Power / Fuel</th>
                          <th className="py-1.5 px-2.5 font-medium">Verification</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {data.unifiedInventionRegistry.slice(0, 24).map((entry) => (
                          <tr key={entry.id} className="hover:bg-white/[0.03]">
                            <td className="py-1.5 px-2.5 font-medium text-white">{entry.name}</td>
                            <td className="py-1.5 px-2.5 capitalize text-slate-300">{entry.kind}</td>
                            <td className="py-1.5 px-2.5 font-mono-num uppercase text-[10px] text-emerald-300">{entry.status}</td>
                            <td className="py-1.5 px-2.5 text-slate-300">{entry.originatorName}</td>
                            <td className="py-1.5 px-2.5 font-mono-num text-amber-200">{entry.energyOrFuel.replace(/_/g, ' ')}</td>
                            <td className="py-1.5 px-2.5 text-slate-400 truncate max-w-[220px]">{entry.verificationSummary}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                <h3 className="font-semibold text-white">Clan Knowledge Layers (Organic Progression)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {data.knowledge.clanKnowledgeCounts.map((ck) => (
                    <div key={ck.clanId} className="p-2.5 rounded bg-white/[0.03] border border-white/8 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-white">{ck.clanName}</span>
                        <span className="font-mono-num text-[11px] text-emerald-300">{ck.known.length} known</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ck.known.map((kid) => (
                          <span
                            key={kid}
                            className="px-1.5 py-0.5 rounded bg-white/6 text-[10px] text-slate-200"
                          >
                            {KNOWLEDGE_CATALOG[kid]?.name ?? kid}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Compositional Invention Prototypes */}
              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-white">Compositional Invention Prototypes</h3>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {engine.knowledge.prototypes.length} total · {engine.knowledge.prototypes.filter((p) => p.status === 'adopted').length} adopted
                  </span>
                </div>
                {engine.knowledge.prototypes.length === 0 ? (
                  <p className="text-slate-400 text-[11px]">
                    No compositional prototypes tested yet. When an inhabitant combines two or more mastered ideas, candidate prototypes emerge and must survive replication trials before clan adoption.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {engine.knowledge.prototypes.slice(0, 12).map((proto) => {
                      const clanName = data.clans.find((c) => c.id === proto.clanId)?.name ?? 'Independent';
                      const statusTone =
                        proto.status === 'adopted'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                          : proto.status === 'verified'
                          ? 'bg-sky-500/20 text-sky-300 border-sky-400/35'
                          : proto.status === 'prototype'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                          : 'bg-white/8 text-slate-300 border-white/12';
                      return (
                        <div key={proto.id} className="p-3 rounded bg-white/[0.03] border border-white/10 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white truncate">{proto.name}</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num uppercase ${statusTone}`}>
                              {proto.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {proto.discovererName} ({clanName}) · Day {proto.createdDay}
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug">{proto.hypothesis}</p>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {proto.componentKnowledgeIds.map((kid) => (
                              <span key={kid} className="px-1.5 py-0.5 rounded bg-white/6 text-[10px] text-slate-200">
                                {KNOWLEDGE_CATALOG[kid]?.name ?? kid}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 pt-1 border-t border-white/8">
                            <span>Trials {proto.trialsCount} · Pass {proto.successCount} · Fail {proto.failuresCount}</span>
                            {proto.verifiedDay != null && <span className="text-emerald-300">Verified D{proto.verifiedDay}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Discovered Culinary Recipes */}
              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-white">Discovered Culinary Recipes</h3>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {engine.fire.discoveredRecipes.length} discovered · {data.fire.stats.mealsCooked} meals cooked
                  </span>
                </div>
                {engine.fire.discoveredRecipes.length === 0 ? (
                  <p className="text-slate-400 text-[11px]">
                    No culinary recipes discovered yet. As clans master hearths, pottery vessels, and preservation, multi-method recipes (roasting, boiling, baking, smoking, fermenting) emerge from real ingredients.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {engine.fire.discoveredRecipes.slice(0, 15).map((rec) => {
                      const clanName = data.clans.find((c) => c.id === rec.clanId)?.name ?? 'Settlement';
                      return (
                        <div key={`${rec.clanId}_${rec.recipeId}`} className="p-2.5 rounded bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white truncate">{rec.name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/18 text-amber-200 text-[10px] capitalize">
                              {rec.method.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {clanName} · by {rec.discovererName} (D{rec.discoveredDay})
                          </div>
                          <div className="text-[11px] font-mono-num text-emerald-300">
                            Cooked {rec.timesCooked}×
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent Experiment Trials (Including Informative Failures) */}
              {engine.knowledge.experiments.length > 0 && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Recent Experiment Trials & Informative Failures</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      Showing latest {Math.min(10, engine.knowledge.experiments.length)} of {engine.knowledge.experiments.length}
                    </span>
                  </div>
                  <div className="divide-y divide-white/8 border border-white/8 rounded">
                    {engine.knowledge.experiments.slice(0, 10).map((exp) => {
                      const badgeCls =
                        exp.outcome === 'discovered'
                          ? 'text-emerald-300'
                          : exp.outcome === 'partial_insight'
                          ? 'text-sky-300'
                          : 'text-amber-300';
                      return (
                        <div key={exp.id} className="px-3 py-2 flex items-start justify-between gap-3 text-[11px]">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-white">{exp.agentName}</span>
                              <span className={`font-mono-num capitalize ${badgeCls}`}>
                                {exp.outcome.replace(/_/g, ' ')} (+{Math.round(exp.insightGain * 100)}%)
                              </span>
                            </div>
                            <p className="text-slate-300 leading-snug mt-0.5">{exp.summary}</p>
                          </div>
                          <span className="font-mono-num text-slate-400 shrink-0">D{exp.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-slate-400">
                Only real, emergent discoveries achieved through inhabitant experimentation and actions are recorded here.
              </p>
              {data.inventions.length === 0 ? (
                <div className="p-8 text-center text-slate-400 border border-white/8 rounded">
                  No inventions or cultural milestones discovered yet. Watch residents experiment, build hearths, domesticate animals, or cultivate crops.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.inventions.map((inv) => (
                    <div key={inv.id} className="p-3.5 rounded bg-white/[0.03] border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-white">{inv.name}</h3>
                        <span className="text-[11px] font-mono-num text-emerald-300 capitalize">
                          {inv.category} · Yr {dayToYear(inv.day)} D{inv.day}
                        </span>
                      </div>
                      <p className="text-slate-300 leading-relaxed">{inv.description}</p>
                      <div className="pt-1 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                        <span>Inventor: <span className="text-slate-200">{inv.inventorName}</span></span>
                        <span className="font-mono-num">Adoptions: {inv.adoptionCount}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Materials: {inv.materialsUsed.map((m) => getMaterial(m).name).join(', ')}
                      </div>
                      <div className="text-[11px] text-emerald-200/80">{inv.impact}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. BUILDINGS & INFRASTRUCTURE */}
          {tab === 'buildings' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.stockpiles.map((sp) => (
                  <div key={sp.id} className="p-3.5 rounded bg-white/[0.03] border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{sp.name}</span>
                      <span className="text-[11px] font-mono-num text-amber-300">Stockpile</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      Loc ({sp.position.x}, {sp.position.y}, {sp.position.z}) · {sp.inventory.items.length} item stacks
                    </div>
                    <button
                      onClick={() => {
                        onFocusPoint(sp.position.x, sp.position.y + 1, sp.position.z);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                    >
                      Focus Camera
                    </button>
                  </div>
                ))}
                {data.properties.map((p) => {
                  const pct = Math.round((p.builtCount / Math.max(1, p.blocks.length)) * 100);
                  return (
                    <div key={p.id} className="p-3.5 rounded bg-white/[0.03] border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">{p.name}</span>
                        <span className="text-[11px] font-mono-num text-emerald-300">{pct}%</span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {p.type.replace(/_/g, ' ')} · {p.width}×{p.depth}×{p.height} · Cond {Math.round(p.condition)}%
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Rooms: {p.rooms.map((r) => r.label).join(', ')}
                      </div>
                      <button
                        onClick={() => {
                          onFocusPoint(p.origin.x + p.width * 0.5, p.origin.y + 1, p.origin.z + p.depth * 0.5);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                      >
                        Focus Camera
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Civilization Construction Projects & Functional Building Effects (Phase 4) */}
              {data.projects && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Civilization Construction Projects &amp; Functional Buildings</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {data.projects.activeCount} active · {data.projects.operationalCount} operational · {data.projects.totalCompleted} completed · {data.projects.totalAbandoned} abandoned
                    </span>
                  </div>
                  {data.clanBuildingEffects && data.clanBuildingEffects.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {data.clanBuildingEffects.map((ef: any) => (
                        <div key={ef.clanId} className="p-2 rounded bg-white/[0.02] border border-white/8 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-white">{ef.clanName}</span>
                            <span className="text-[10px] uppercase font-mono-num text-sky-300">{String(ef.era).replace(/_/g, ' ')}</span>
                          </div>
                          <div className="text-slate-400 font-mono-num">
                            Ops {ef.operationalCount} · Beds +{ef.housingBeds} · Storage +{ef.storageCapacityKg}kg · Craft +{ef.craftingSpeedBonusPct}% · Res +{ef.researchSpeedBonusPct}%
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.projects.projects.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {data.projects.projects.slice(-9).reverse().map((pr: any) => {
                        const pct = Math.min(100, Math.round((pr.laborHoursCompleted / Math.max(1, pr.laborHoursRequired)) * 100));
                        return (
                          <div key={pr.id} className="p-2.5 rounded bg-white/[0.03] border border-white/8 text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-white truncate">{pr.name}</span>
                              <span className="text-[10px] uppercase font-mono-num text-emerald-300 shrink-0">{String(pr.status).replace(/_/g, ' ')}</span>
                            </div>
                            <div className="text-slate-400">
                              Style: {String(pr.architectureStyle).replace(/_/g, ' ')} · Solves: {String(pr.problemSolved).replace(/_/g, ' ')}
                            </div>
                            <div className="h-1 w-full bg-white/10 rounded-sm overflow-hidden">
                              <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">Clans will propose shared functional buildings as resources, ambitions, and local needs emerge.</p>
                  )}
                </div>
              )}

              {/* Dynamic Expandable Storage & Wish Reward Escrow */}
              {data.storageSummary && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Dynamic Expandable Storage &amp; Wish Reward Escrow</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {data.storageSummary.totalContainers} containers · {Math.round(data.storageSummary.totalUsedMassKg)} / {Math.round(data.storageSummary.totalCapacityKg)} kg ({Math.round(data.storageSummary.utilizationRatio * 100)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num">
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-slate-400">Warehouses / Granaries</div>
                      <div className="text-white font-semibold mt-0.5">{data.storageSummary.warehousesAndGranaries}</div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-slate-400">Cold Storage Vaults</div>
                      <div className="text-sky-300 font-semibold mt-0.5">{data.storageSummary.coldStorageCount}</div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-slate-400">Auto-Expansions / Relocations</div>
                      <div className="text-emerald-300 font-semibold mt-0.5">
                        {data.storageSummary.autoExpansionsCompleted} / {data.storageSummary.relocationsCompleted}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-white/[0.03] border border-white/8">
                      <div className="text-slate-400">Pending Escrow Units</div>
                      <div className="text-amber-300 font-semibold mt-0.5">
                        {data.storageSummary.totalEscrowedUnits} ({data.storageSummary.totalEscrowDeliveriesCompleted} delivered)
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Exploration Expeditions & Lunar Spaceflight */}
              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-white">Exploration Expeditions &amp; Spaceflight</h3>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    Expeditions: {data.expeditions?.length ?? 0} · Space Missions: {data.spaceMissions?.length ?? 0} · Lunar Outposts: {data.lunarSettlements?.length ?? 0}
                  </span>
                </div>
                {(data.lunarSettlements?.length ?? 0) > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {data.lunarSettlements.map((ls) => (
                      <div key={ls.id} className="p-2.5 rounded bg-white/[0.03] border border-white/8">
                        <div className="font-semibold text-white">{ls.name}</div>
                        <div className="text-slate-400 font-mono-num">
                          Pop {ls.population} · {ls.solarPowerKw}kW Solar · O₂ {ls.oxygenReserveDays}d · H₂O {ls.waterReserveDays}d
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. RESOURCES & ECOLOGY */}
          {tab === 'resources' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Mature Oaks</div>
                  <div className="text-lg font-semibold font-mono-num text-white">{data.ecology.matureTrees}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Young Saplings</div>
                  <div className="text-lg font-semibold font-mono-num text-emerald-300">{data.ecology.saplings}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Berry Shrubs</div>
                  <div className="text-lg font-semibold font-mono-num text-rose-300">{data.ecology.berryShrubs}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Dispersed Seeds</div>
                  <div className="text-lg font-semibold font-mono-num text-amber-300">{data.ecology.dispersedSeeds}</div>
                </div>
                <div className="p-3 rounded bg-white/[0.03] border border-white/8">
                  <div className="text-slate-400">Germinated / Failed</div>
                  <div className="text-lg font-semibold font-mono-num text-white">
                    {data.ecology.stats.germinated} / {data.ecology.stats.failed}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-white">Seed Germination Ecology Breakdown</h3>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    Seeds produced: {data.ecology.stats.seedsProducedTotal} · Planted by residents: {data.ecology.stats.plantedByInhabitants} · Trees matured: {data.ecology.stats.treesMatured}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono-num text-[11px]">
                  {Object.entries(data.ecology.stats.failureReasons).map(([reason, count]) => (
                    <div key={reason} className="p-2 rounded bg-white/[0.03] flex justify-between">
                      <span className="text-slate-400 font-sans">{reason.replace(/_/g, ' ')}</span>
                      <span className="text-slate-200">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Living World Subsystems: Wildlife/Aquatic, Agriculture, Fire/Cooking, Tools/Workstations */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-1.5">
                  <h3 className="font-semibold text-white">Wildlife, Livestock & Fish</h3>
                  <div className="font-mono-num text-[11px] text-slate-300 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Wild / Livestock</span>
                      <span>{data.fauna.totalWild} / <span className="text-emerald-300">{data.fauna.totalLivestock}</span></span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Fish (Shoals)</span>
                      <span className="text-sky-300">{data.fauna.totalFish} ({data.fauna.fishShoalsCount})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Domest. / Fish Caught</span>
                      <span>{data.fauna.stats.domesticationsCompleted} / {data.fauna.stats.fishCaughtCount ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Births (Wild / Farm)</span>
                      <span>{data.fauna.stats.birthsWild} / {data.fauna.stats.birthsLivestock}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-1.5">
                  <h3 className="font-semibold text-white">Agriculture, Greenhouses &amp; Spoilage</h3>
                  <div className="font-mono-num text-[11px] text-slate-300 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Plots (Mature) / Greenhouses</span>
                      <span className="text-emerald-300">{data.agriculture.totalPlots} ({data.agriculture.maturePlots}) / {data.agriculture.totalGreenhouses ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Harvested Food / Seeds</span>
                      <span>{data.agriculture.stats.totalFoodHarvested} / {data.agriculture.stats.seedsReclaimed}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Frost / Drought Failures</span>
                      <span>{data.agriculture.stats.cropFailuresFrost} / {data.agriculture.stats.cropFailuresDrought}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Spoiled Food Units</span>
                      <span className="text-amber-300">{data.agriculture.stats.foodUnitsSpoiled}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-1.5">
                  <h3 className="font-semibold text-white">Fire, Hearths & Cooking</h3>
                  <div className="font-mono-num text-[11px] text-slate-300 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Active Hearths / Built</span>
                      <span className="text-amber-300">{data.fire.activeHearths} / {data.fire.totalHearths}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Active Wildfires / Ignited</span>
                      <span>{data.fire.activeWildfires} / {data.fire.stats.wildfiresIgnited}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Meals / Recipes Disc.</span>
                      <span className="text-emerald-300">{data.fire.stats.mealsCooked} / {engine.fire.discoveredRecipes.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Fuel Burned / Ash</span>
                      <span>{data.fire.stats.fuelUnitsBurned} / {data.fire.stats.ashProduced}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-1.5">
                  <h3 className="font-semibold text-white">Physical Tools & Workshops</h3>
                  <div className="font-mono-num text-[11px] text-slate-300 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Active / Broken Tools</span>
                      <span className="text-emerald-300">{data.crafting.totalActiveTools} / <span className="text-amber-300">{data.crafting.totalBrokenTools}</span></span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Workstations Built</span>
                      <span className="text-sky-300">{data.crafting.totalWorkstations}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Crafted / Repaired</span>
                      <span>{data.crafting.stats.toolsCrafted} / {data.crafting.stats.toolsRepaired}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-400">Pottery / Cordage / Cloth</span>
                      <span>{data.crafting.stats.potteryFired}/{data.crafting.stats.cordageTwisted}/{data.crafting.stats.clothWoven}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-white/8 rounded">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-white/[0.04] text-slate-400">
                    <tr>
                      <th className="py-2 px-3 font-medium">Resource</th>
                      <th className="py-2 px-3 font-medium">Stockpile</th>
                      <th className="py-2 px-3 font-medium">Households</th>
                      <th className="py-2 px-3 font-medium">Total Stock</th>
                      <th className="py-2 px-3 font-medium">Gathered</th>
                      <th className="py-2 px-3 font-medium">Consumed</th>
                      <th className="py-2 px-3 font-medium">Traded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8 font-mono-num">
                    {data.goods.map((g) => {
                      const mat = getMaterial(g.materialId);
                      const spQty = data.stockpiles.reduce((s, sp) => s + getItemCount(sp.inventory, g.materialId), 0);
                      const hhQty = data.activeHouseholds.reduce((s, h) => s + getItemCount(h.inventory, g.materialId), 0);
                      return (
                        <tr key={g.materialId} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3 font-sans text-white font-medium">{mat.name}</td>
                          <td className="py-2 px-3 text-slate-300">{spQty}</td>
                          <td className="py-2 px-3 text-slate-300">{hhQty}</td>
                          <td className="py-2 px-3 text-emerald-300 font-semibold">{g.stockQty}</td>
                          <td className="py-2 px-3 text-slate-300">{g.gatheredTotal}</td>
                          <td className="py-2 px-3 text-slate-300">{g.consumedTotal}</td>
                          <td className="py-2 px-3 text-slate-300">{g.tradedVolume}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* 8. CLANS & BENEFACTOR CARE PACKAGES */}
          {tab === 'clans' && (
            <div className="space-y-4">
              {/* Benefactor Care Package Panel */}
              <div className="p-4 rounded bg-emerald-950/25 border border-emerald-500/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-emerald-400" />
                    <h3 className="font-semibold text-white">Benefactor Care Package</h3>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Observer aid · Recipients decide autonomously how to use, store, or trade delivered supplies
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-400 mb-1">Recipient</label>
                    <select
                      value={careTargetClanId}
                      onChange={(e) => setCareTargetClanId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#151c24] border border-white/14 text-xs text-white"
                    >
                      <option value="settlement">Primary Settlement Stockpile</option>
                      {data.clans.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.memberIds.length} members)</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Berries</label>
                    <input type="number" min={0} max={24} value={careBerries} onChange={(e) => setCareBerries(Math.max(0, Math.min(24, Number(e.target.value))))} className="w-full px-2 py-1.5 rounded bg-[#151c24] border border-white/14 font-mono-num text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Wood</label>
                    <input type="number" min={0} max={24} value={careWood} onChange={(e) => setCareWood(Math.max(0, Math.min(24, Number(e.target.value))))} className="w-full px-2 py-1.5 rounded bg-[#151c24] border border-white/14 font-mono-num text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Stone</label>
                    <input type="number" min={0} max={24} value={careStone} onChange={(e) => setCareStone(Math.max(0, Math.min(24, Number(e.target.value))))} className="w-full px-2 py-1.5 rounded bg-[#151c24] border border-white/14 font-mono-num text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Seeds</label>
                    <input type="number" min={0} max={16} value={careSeeds} onChange={(e) => setCareSeeds(Math.max(0, Math.min(16, Number(e.target.value))))} className="w-full px-2 py-1.5 rounded bg-[#151c24] border border-white/14 font-mono-num text-white" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-emerald-300">{careNotice ?? 'Supplies enter real stockpiles/pantries and influence local prices.'}</span>
                  <button
                    onClick={handleSendCarePackage}
                    className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors"
                  >
                    Send Care Package
                  </button>
                </div>
              </div>

              {/* Negotiated Shared Towns ("Meeting in the Middle") & Inter-Clan Agreements */}
              {((data.sharedTowns && data.sharedTowns.length > 0) ||
                (data.interClanAgreements && data.interClanAgreements.length > 0)) && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-white">Negotiated Shared Towns &amp; Inter-Clan Agreements</h3>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {data.sharedTowns?.length ?? 0} shared towns · {data.interClanAgreements?.length ?? 0} agreements
                    </span>
                  </div>
                  {data.sharedTowns && data.sharedTowns.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {data.sharedTowns.map((town) => {
                        const completedWorks = town.publicWorks.filter((w) => w.completed).length;
                        const partnerNames = town.participatingClanIds
                          .map((cid) => data.clans.find((c) => c.id === cid)?.name ?? cid)
                          .join(' + ');
                        return (
                          <div key={town.id} className="p-3 rounded bg-white/[0.03] border border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">{town.name}</span>
                              <button
                                onClick={() => {
                                  onFocusPoint(town.location.x, town.location.y + 1, town.location.z);
                                  onClose();
                                }}
                                className="px-2 py-0.5 rounded bg-white/8 hover:bg-white/16 text-[11px] text-slate-200"
                              >
                                Locate
                              </button>
                            </div>
                            <div className="text-[11px] text-emerald-300">{partnerNames}</div>
                            <div className="text-[11px] font-mono-num text-slate-300">
                              Stage: {town.stage} · District: {town.districtStage.replace(/_/g, ' ')} · Works {completedWorks}/{town.publicWorks.length}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Site ({town.location.x}, {town.location.z}) · Fairness {Math.round(town.siteEvaluation.fairnessScore * 100)}% · Preserves clan sovereignty
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Founding & Emergent Clans */}
              {data.clans.length === 0 ? (
                <div className="p-6 text-center border border-white/8 rounded text-slate-400">
                  No clans have formed yet in this legacy world. Clans emerge organically as families grow and form lasting bonds.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.clans.map((c) => {
                    const leader = engine.inhabitants.find((a) => a.id === c.leaderId);
                    const livingMem = engine.inhabitants.filter((a) => a.alive && a.clanId === c.id);
                    const otherClansCount = Math.max(0, data.clans.length - 1);
                    const discoveredCount = c.discoveredClanIds?.length ?? 0;
                    const intel = data.clanIntelligence.find((ci) => ci.clanId === c.id);
                    const activeTools = intel ? intel.tools.filter((t) => !t.broken) : [];
                    const brokenTools = intel ? intel.tools.filter((t) => t.broken) : [];
                    const clanPlotsCount = engine.agriculture.plots.filter((p) => p.clanId === c.id).length;
                    const nearbyFishCount = intel ? intel.fishShoals.reduce((s, f) => s + f.population, 0) : 0;
                    return (
                      <div key={c.id} className="p-3.5 rounded bg-white/[0.03] border border-white/10 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <ClanEmblemSvg emblem={c.emblem} primary={c.primaryHex} secondary={c.secondaryHex} />
                            <div>
                              <h3 className="font-semibold text-white">{c.name}</h3>
                              <div className="text-[11px] text-slate-400 font-mono-num">
                                Founded Day {c.foundedDay} · {livingMem.length} living · {c.householdIds.length} households
                              </div>
                              {c.regionName && (
                                <div className="text-[11px] text-emerald-300/85">
                                  {c.regionName}
                                  {c.biome ? ` · ${c.biome.replace(/_/g, ' ')}` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              onFocusClan(c.id);
                              onClose();
                            }}
                            className="px-2 py-1 rounded bg-white/8 hover:bg-white/16 text-slate-200"
                          >
                            Focus
                          </button>
                        </div>
                        <p className="text-slate-300">{c.originStory}</p>
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            Leader: <span className="text-white">{leader?.name ?? c.leaderName ?? '—'}</span>
                            {c.leadershipScore ? (
                              <span className="text-amber-300 font-mono-num ml-1">({Math.round(c.leadershipScore)})</span>
                            ) : null}
                          </div>
                          <div>
                            Tendency:{' '}
                            <span className="text-emerald-300 capitalize">
                              {c.personality?.dominantTendency ?? c.ambition}
                            </span>
                          </div>
                          <div className="font-mono-num">
                            Territory: ({c.territoryCenter.x}, {c.territoryCenter.z}) r={c.territoryRadius}m
                          </div>
                          <div className="font-mono-num">
                            Discovered: {discoveredCount}/{otherClansCount} · Aid: {c.carePackagesReceived}
                          </div>
                        </div>

                        {/* Evolving 8-Tendency Clan Personality & Leadership Transitions (Phase 2) */}
                        {c.personality && (
                          <div className="pt-2 border-t border-white/8 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between text-slate-400">
                              <span>Clan Personality Profile</span>
                              <span className="text-sky-300 capitalize">Dominant: {c.personality.dominantTendency}</span>
                            </div>
                            <div className="grid grid-cols-4 gap-1 font-mono-num text-[10px]">
                              {(['exploration', 'construction', 'science', 'agriculture', 'trade', 'defense', 'culture', 'diplomacy'] as const).map((k) => (
                                <div key={k} className="px-1.5 py-0.5 rounded bg-white/[0.025] border border-white/6 flex justify-between">
                                  <span className="text-slate-400 capitalize truncate">{k.slice(0, 4)}</span>
                                  <span className="text-slate-200">{Math.round((c.personality?.[k] ?? 0.35) * 100)}</span>
                                </div>
                              ))}
                            </div>
                            {c.leadershipHistory && c.leadershipHistory.length > 0 && (() => {
                              const latest = c.leadershipHistory[c.leadershipHistory.length - 1];
                              return (
                                <div className="text-[10px] text-slate-400 truncate">
                                  Latest Leadership Event (Day {latest.day}):{' '}
                                  <span className="text-slate-300">
                                    {latest.newLeaderName} via {latest.reason.replace(/_/g, ' ')} (standing {Math.round(latest.standingScore)})
                                  </span>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* Clan Intelligence: Current Priorities & Why */}
                        {intel && intel.priorityExplanations.length > 0 && (
                          <div className="pt-2 border-t border-white/8 space-y-1.5">
                            <div className="text-[11px] font-medium text-slate-300">Current Priorities & Why</div>
                            <div className="space-y-1">
                              {intel.priorityExplanations.slice(0, 4).map((pe, idx) => {
                                const tone =
                                  pe.priority === 'critical'
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-400/35'
                                    : pe.priority === 'high'
                                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                                    : pe.priority === 'opportunity'
                                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/35'
                                    : 'bg-white/6 text-slate-300 border-white/12';
                                return (
                                  <div key={`${c.id}_pe_${idx}`} className="p-2 rounded bg-white/[0.025] border border-white/8 text-[11px] space-y-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-medium text-white">{pe.headline}</span>
                                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num uppercase shrink-0 ${tone}`}>
                                        {pe.priority}
                                      </span>
                                    </div>
                                    <p className="text-slate-400 leading-snug">{pe.reason}</p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Emergent Culture Profile */}
                        {intel?.culture && (
                          <div className="pt-2 border-t border-white/8 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-300">Emergent Culture</span>
                              <span className="text-emerald-300 capitalize">Stance: {intel.culture.outsiderStance}</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-300">
                              <div><span className="text-slate-400">Craft:</span> {intel.culture.craftSpecialty}</div>
                              <div><span className="text-slate-400">Cuisine:</span> {intel.culture.culinaryTradition}</div>
                              <div><span className="text-slate-400">Architecture:</span> {intel.culture.architectureStyle}</div>
                              <div><span className="text-slate-400">Values:</span> {intel.culture.dominantValues.join(', ')}</div>
                            </div>
                          </div>
                        )}

                        {/* Physical Tools, Workstations, Farms, Fish & Recipes */}
                        {intel && (
                          <div className="pt-2 border-t border-white/8 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono-num">
                            <div className="p-1.5 rounded bg-white/[0.025] border border-white/6">
                              <div className="font-sans text-[10px] text-slate-400">Tools (Brk)</div>
                              <div className="text-emerald-300">{activeTools.length} ({brokenTools.length})</div>
                            </div>
                            <div className="p-1.5 rounded bg-white/[0.025] border border-white/6">
                              <div className="font-sans text-[10px] text-slate-400">Workstations</div>
                              <div className="text-sky-300">{intel.workstations.length}</div>
                            </div>
                            <div className="p-1.5 rounded bg-white/[0.025] border border-white/6">
                              <div className="font-sans text-[10px] text-slate-400">Plots / Fish</div>
                              <div className="text-slate-200">{clanPlotsCount} / {nearbyFishCount}</div>
                            </div>
                            <div className="p-1.5 rounded bg-white/[0.025] border border-white/6">
                              <div className="font-sans text-[10px] text-slate-400">Recipes / Proto</div>
                              <div className="text-amber-200">{intel.recipes.length} / {intel.prototypes.length}</div>
                            </div>
                          </div>
                        )}

                        {intel && intel.recentInterventions.length > 0 && (
                          <div className="pt-2 border-t border-white/8 text-[11px] space-y-0.5">
                            <div className="text-slate-400">Recent Wish Interventions ({intel.recentInterventions.length})</div>
                            {intel.recentInterventions.slice(0, 2).map((iv) => (
                              <div key={iv.id} className="text-emerald-200/90 truncate">
                                • {iv.resultSummary || iv.label}
                              </div>
                            ))}
                          </div>
                        )}

                        {(() => {
                          const act = data.clanActivitySummaries.find((s) => s.clanId === c.id);
                          if (!act) return null;
                          return (
                            <div className="pt-2 border-t border-white/8 text-[11px] text-slate-300 flex flex-wrap gap-x-3 gap-y-1 font-mono-num">
                              <span className="font-sans text-slate-400">Activity:</span>
                              <span>Gath {act.gathering}</span>
                              <span>Haul {act.hauling}</span>
                              <span>Build {act.constructing}</span>
                              <span>Farm {act.farming}</span>
                              <span>Anim {act.tendingAnimals}</span>
                              <span>Fire {act.cookingAndFire}</span>
                              <span>Learn {act.learningAndTeaching}</span>
                              <span>Rest {act.resting}</span>
                              {act.blockedOrIdle > 0 && (
                                <span className="text-amber-300">Idle/Blk {act.blockedOrIdle}</span>
                              )}
                            </div>
                          );
                        })()}
                        {Object.keys(c.relations).length > 0 ? (
                          <div className="pt-2 border-t border-white/8 space-y-1 text-[11px]">
                            <div className="text-slate-400">Inter-Clan Relations</div>
                            {Object.entries(c.relations).map(([otherId, rel]) => {
                              const other = engine.society.getClan(otherId);
                              if (!other) return null;
                              return (
                                <div key={otherId} className="flex justify-between font-mono-num">
                                  <span className="font-sans text-slate-200">{other.name}</span>
                                  <span className="text-slate-300 capitalize">
                                    {rel.status} · {rel.tradeCount} trades
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-white/8 text-[11px] text-slate-400">
                            Isolated — unaware of other clans until First Contact
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 8b. GRAND CIVILIZATION GAMES & PRESTIGE */}
          {tab === 'games' && data.games && (
            <div className="space-y-4">
              {/* Next Games Banner + Host Rotation + International Stadium */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 p-4 rounded bg-amber-950/20 border border-amber-400/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                      <Trophy className="w-4 h-4" />
                      <span>
                        {data.games.liveSession
                          ? `LIVE NOW: Year ${data.games.liveSession.year} Grand Civilization Games`
                          : `Year ${data.games.nextGames.nextYear} Grand Civilization Games`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300">
                      {data.games.liveSession ? (
                        <>Hosted by {data.games.liveSession.hostClanName} · Spectate live athletes, maze, and scoring.</>
                      ) : (
                        <>
                          Starts in <span className="font-mono-num text-amber-200 font-semibold">{data.games.nextGames.daysRemaining} days</span> · Rotating Host:{' '}
                          <span className="text-white font-medium">{data.games.nextHostClan?.name ?? 'TBD'}</span> (6-year cycle)
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      5 Events (Strength · Speed · Invention · Maze · Survival) · 6–1 pts/event (max 30) · Armed Combat Tiebreaker only on 1st-place tie.
                    </div>
                  </div>
                  {onWatchGames && (
                    <button
                      onClick={() => {
                        onWatchGames();
                        onClose();
                      }}
                      className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0e1319] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      {data.games.liveSession ? 'Spectate Live Games' : 'Host & Watch Games Now'}
                    </button>
                  )}
                </div>

                <div className="p-4 rounded bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">International Stadium</span>
                    <span className="font-mono-num text-xs text-emerald-300">
                      {data.games.internationalStadiumBuilt
                        ? 'BUILT'
                        : `${Math.round(data.games.internationalStadiumProgress * 100)}%`}
                    </span>
                  </div>
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400"
                      style={{
                        width: `${data.games.internationalStadiumBuilt ? 100 : Math.round(data.games.internationalStadiumProgress * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {data.games.internationalStadiumBuilt
                      ? 'Permanent world stadium completed by advanced civilization construction.'
                      : 'Emerges organically after multiple annual Games as clans build training grounds and mastery.'}
                  </p>
                </div>
              </div>

              {/* 6-Clan Prestige & Championship Leaderboard */}
              <div className="space-y-2">
                <h3 className="font-semibold text-white">Clan Championship &amp; Prestige Standings</h3>
                <div className="overflow-x-auto border border-white/10 rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-white/[0.04] text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-medium">Rank</th>
                        <th className="py-2 px-3 font-medium">Clan</th>
                        <th className="py-2 px-3 font-medium">Titles</th>
                        <th className="py-2 px-3 font-medium">Streak</th>
                        <th className="py-2 px-3 font-medium">Training</th>
                        <th className="py-2 px-3 font-medium">Prestige</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 font-mono-num">
                      {data.games.leaderboard.map((row, idx) => (
                        <tr key={row.clanId} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3 text-slate-400">#{idx + 1}</td>
                          <td className="py-2 px-3 font-sans font-medium text-white">
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-xs mr-2"
                              style={{ backgroundColor: row.primaryHex }}
                            />
                            {row.clanName}
                          </td>
                          <td className="py-2 px-3 text-amber-300 font-semibold">{row.championships}</td>
                          <td className="py-2 px-3 text-slate-200">{row.streak}</td>
                          <td className="py-2 px-3 text-sky-300">{row.trainingLevel}%</td>
                          <td className="py-2 px-3 text-emerald-300">{row.prestige}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Past Annual Editions & Athlete Career Hall */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">Annual Editions History ({data.games.pastEditions.length})</h3>
                  {data.games.pastEditions.length === 0 ? (
                    <p className="text-slate-400 text-[11px]">
                      No annual editions completed yet. The first Grand Civilization Games begin on Day 165 of Year 1 (or launch them now above).
                    </p>
                  ) : (
                    <div className="divide-y divide-white/8 max-h-64 overflow-y-auto">
                      {[...data.games.pastEditions].reverse().map((ed) => {
                        const fallenNames = ed.tiebreaker
                          ? ed.tiebreaker.combatants
                              .filter((c) => !c.survived)
                              .map((c) => c.agentName)
                          : [];
                        return (
                          <div key={`ed_${ed.year}`} className="py-2 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">
                                Year {ed.year} · Champion: <span className="text-amber-300">{ed.championClanName}</span>
                              </span>
                              <span className="font-mono-num text-emerald-300 text-[11px]">
                                {ed.championPoints} / 30 pts
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Host: {ed.hostClanName} · Champion Athlete: {ed.championAthleteName}
                            </div>
                            {ed.tiebreaker && (
                              <div className="text-[11px] text-rose-300 flex items-center gap-1.5">
                                <Swords className="w-3 h-3 shrink-0" />
                                <span>
                                  1st-Place Tiebreaker: {ed.tiebreaker.winnerAgentName} defeated{' '}
                                  {fallenNames.join(', ')} (permanent death recorded)
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <h3 className="font-semibold text-white">
                    Athlete Career Records ({data.games.athleteCareers.length})
                  </h3>
                  {data.games.athleteCareers.length === 0 ? (
                    <p className="text-slate-400 text-[11px]">
                      Athlete records populate automatically as real clan inhabitants compete in annual Games.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/8 max-h-64 overflow-y-auto">
                      {data.games.athleteCareers.slice(0, 14).map((car) => (
                        <div key={car.agentId} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  onFocusInhabitant(car.agentId);
                                  onClose();
                                }}
                                className="font-medium text-white hover:text-emerald-300 truncate cursor-pointer"
                              >
                                {car.agentName}
                              </button>
                              {car.legendary && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 border border-amber-400/40 text-[9px] font-bold uppercase">
                                  Legendary
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono-num">
                              {car.appearances} Games · {car.championships} Titles · {car.eventWins} Event Wins
                            </div>
                          </div>
                          <div className="font-mono-num text-emerald-300 font-semibold shrink-0">
                            {car.totalPoints} pts
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 9. PERSISTENT WORLD HISTORY */}
          {tab === 'history' && (
            <div className="space-y-3">
              {/* Notable Citizens & Hall of Achievements (Phase 6) */}
              {data.notableCitizens && data.notableCitizens.length > 0 && (
                <div className="p-3.5 rounded bg-white/[0.025] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">Notable Citizens &amp; Hall of Achievements</h3>
                    <span className="text-[11px] text-slate-400">Earned strictly from simulation accomplishments</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {data.notableCitizens.map((nc: any) => (
                      <button
                        key={`${nc.category}_${nc.agentId}`}
                        onClick={() => {
                          onFocusInhabitant(nc.agentId);
                          onClose();
                        }}
                        className="text-left p-2 rounded bg-white/[0.03] hover:bg-white/[0.08] border border-white/8 transition-colors cursor-pointer"
                      >
                        <div className="text-[10px] uppercase tracking-wide text-amber-300">{nc.title}</div>
                        <div className="text-xs font-semibold text-white truncate">{nc.name}</div>
                        <div className="text-[10px] font-mono-num text-slate-400">
                          Score {nc.score} · {nc.alive ? 'Living' : 'Historic'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={histQuery}
                  onChange={(e) => setHistQuery(e.target.value)}
                  placeholder="Filter chronicle text..."
                  className="px-2.5 py-1.5 rounded bg-white/6 border border-white/12 text-xs text-white placeholder:text-slate-500 w-44"
                />
                <select
                  value={histCategory}
                  onChange={(e) => setHistCategory(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
                >
                  <option value="all">All Categories</option>
                  {(['cosmic', 'games', 'ufo', 'wish', 'craft', 'birth', 'death', 'family', 'clan', 'housing', 'economy', 'invention', 'fire', 'fauna', 'agriculture', 'ecology', 'intervention', 'discovery'] as HistoryCategory[]).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <select
                  value={histClan}
                  onChange={(e) => setHistClan(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[#161c24] border border-white/12 text-xs text-slate-200"
                >
                  <option value="all">All Clans</option>
                  {data.clans.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="divide-y divide-white/8 border border-white/8 rounded">
                {data.historyEvents
                  .filter((ev) => {
                    if (histCategory !== 'all' && ev.category !== histCategory) return false;
                    if (histClan !== 'all' && ev.clanId !== histClan) return false;
                    if (
                      histQuery.trim() &&
                      !`${ev.title} ${ev.description}`.toLowerCase().includes(histQuery.trim().toLowerCase())
                    ) {
                      return false;
                    }
                    return true;
                  })
                  .slice()
                  .reverse()
                  .slice(0, 120)
                  .map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{ev.title}</span>
                          <span className="text-[11px] font-mono-num text-emerald-300/80 capitalize">{ev.category}</span>
                        </div>
                        <p className="text-slate-300 leading-snug">{ev.description}</p>
                      </div>
                      <div className="text-right shrink-0 font-mono-num text-[11px] text-slate-400">
                        <div>Yr {ev.year} · D{ev.day}</div>
                        {ev.location && (
                          <button
                            onClick={() => {
                              onFocusPoint(ev.location!.x, ev.location!.y + 1, ev.location!.z);
                              onClose();
                            }}
                            className="text-emerald-400 hover:underline mt-0.5"
                          >
                            Locate
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
