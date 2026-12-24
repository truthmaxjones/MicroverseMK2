import React, { useState } from 'react';
import { Eye, X, Crosshair, GitFork } from 'lucide-react';
import { buildReadableActivityProfile, type Inhabitant } from '../simulation/inhabitants';
import { computeItemMassKg, getMaterial } from '../simulation/materials';
import { getInventoryMassKg } from '../simulation/inventory';
import type { Clan, Household } from '../simulation/society';
import { CURRENCY_SYMBOL } from '../simulation/economy';
import { dayToYear } from '../simulation/history';
import { KNOWLEDGE_CATALOG, type KnowledgeId } from '../simulation/knowledge';

interface Props {
  inhabitant: Inhabitant;
  allInhabitants: Inhabitant[];
  household?: Household | null;
  clan?: Clan | null;
  knowledgeIds?: KnowledgeId[];
  isFollowing: boolean;
  onToggleFollow: () => void;
  onSelectInhabitant: (id: string) => void;
  onOpenGenealogy: () => void;
  onClose: () => void;
}

type InspectorTab = 'vitals' | 'family' | 'inventory' | 'mind';

function VitalRow({
  label,
  value,
  inverted = false,
  tone,
}: {
  label: string;
  value: number;
  inverted?: boolean;
  tone: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const critical = inverted ? pct > 75 : pct < 25;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className={`font-mono-num ${critical ? 'text-amber-400 font-semibold' : 'text-slate-200'}`}>
          {pct}%
        </span>
      </div>
      <div className="h-1.5 w-full bg-white/10 rounded-sm overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${critical ? 'bg-amber-400' : tone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export const InhabitantInspector: React.FC<Props> = ({
  inhabitant,
  allInhabitants,
  household,
  clan,
  knowledgeIds = [],
  isFollowing,
  onToggleFollow,
  onSelectInhabitant,
  onOpenGenealogy,
  onClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>('vitals');
  const carriedMass = getInventoryMassKg(inhabitant.inventory);
  const activityProfile = buildReadableActivityProfile(inhabitant);

  const byId = (id: string | null) => (id ? allInhabitants.find((a) => a.id === id) ?? null : null);
  const mother = byId(inhabitant.motherId);
  const father = byId(inhabitant.fatherId);
  const partner = byId(inhabitant.partnerId);
  const children = inhabitant.childrenIds
    .map((cid) => byId(cid))
    .filter((c): c is Inhabitant => Boolean(c));

  return (
    <div className="w-[356px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-170px)] flex flex-col bg-[#11161be8] border border-white/12 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: inhabitant.appearance.tunicHex }}
            />
            <h2 className="text-sm font-semibold text-white truncate">{inhabitant.name}</h2>
            {clan?.leaderId === inhabitant.id && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-medium text-amber-200 shrink-0">
                Clan Leader
              </span>
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-400 flex flex-wrap items-center gap-1.5">
            <span className="capitalize">{inhabitant.sex}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">Age {inhabitant.ageYears.toFixed(1)}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{inhabitant.lifeStage}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-slate-300">G{inhabitant.generation}</span>
            {!inhabitant.alive && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-rose-300">Deceased</span>
              </>
            )}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
            <span className="capitalize text-slate-300">{inhabitant.economicRole}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300">
              {Math.round(inhabitant.wallet)} {CURRENCY_SYMBOL}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-sky-300">
              Rep {Math.round(inhabitant.reputation ?? 15)}
            </span>
            {household && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate text-slate-300">{household.name}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {inhabitant.alive && (
            <button
              onClick={onToggleFollow}
              title={isFollowing ? 'Stop following camera' : 'Follow with camera'}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isFollowing
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                  : 'bg-white/6 text-slate-200 hover:bg-white/12 border border-white/10'
              }`}
            >
              {isFollowing ? <Crosshair className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close inspector"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Current Autonomous Activity Profile */}
      <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/10 text-xs space-y-1.5">
        {inhabitant.alive ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide ${
                  activityProfile.status === 'blocked'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                    : activityProfile.status === 'working' || activityProfile.status === 'learning'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                    : 'bg-white/8 text-slate-200 border border-white/10'
                }`}
              >
                {activityProfile.statusLabel}
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-medium text-emerald-300 truncate">
                  {activityProfile.goalLabel}
                </span>
                <span
                  title="Simulation Detail Tier (Nearby=20Hz, Regional/Distant=batched causal)"
                  className="text-[10px] font-mono-num uppercase text-slate-400 shrink-0"
                >
                  · {activityProfile.simTier}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-amber-200/90 flex items-center justify-between gap-2">
              <span className="truncate">
                Long-Term: <span className="text-amber-200 font-medium">{activityProfile.longTermGoalLabel}</span>
              </span>
              {activityProfile.progressPct > 0 && (
                <span className="font-mono-num text-[10px] text-emerald-300 shrink-0">
                  {activityProfile.progressPct}%
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-200 font-medium">
              Action: <span className="text-white">{activityProfile.actionLabel}</span>
            </div>
            <p className="text-slate-300 leading-snug">{activityProfile.plainReason}</p>
            <div className="grid grid-cols-1 gap-0.5 text-[11px] text-slate-400">
              <div className="truncate">
                Next: <span className="text-slate-200">{activityProfile.nextActionLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono-num">
                <span className="truncate">Dest {activityProfile.destinationText}</span>
                <span className="truncate text-slate-300 font-sans">Need: {activityProfile.requiredResourcesText}</span>
              </div>
            </div>
            {activityProfile.blockerReason && (
              <div className="px-2 py-1 rounded bg-rose-950/50 border border-rose-500/35 text-[11px] text-rose-200">
                {activityProfile.blockerCategory
                  ? `[${activityProfile.blockerCategory.replace(/_/g, ' ')}] `
                  : 'Blocker: '}
                {activityProfile.blockerReason}
                {activityProfile.stuckDurationSec > 0 ? ` (${activityProfile.stuckDurationSec}s)` : ''}
              </div>
            )}
            {inhabitant.pregnancy && (
              <div className="text-[11px] text-amber-300 font-mono-num">
                Expecting child · {Math.round(inhabitant.pregnancy.progress * 100)}% gestation
              </div>
            )}
          </>
        ) : (
          <div className="text-slate-300 space-y-0.5">
            <div>
              Born Yr {dayToYear(inhabitant.birthDay)} (Day {inhabitant.birthDay}) · Died{' '}
              {inhabitant.deathDay ? `Yr ${dayToYear(inhabitant.deathDay)} (Day ${inhabitant.deathDay})` : 'Unknown'}
            </div>
            {inhabitant.deathCause && (
              <div className="text-[11px] text-rose-300">Cause: {inhabitant.deathCause}</div>
            )}
          </div>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1">
        {(['vitals', 'family', 'inventory', 'mind'] as InspectorTab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap ${
              tab === t
                ? 'bg-white/14 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
            }`}
          >
            {t === 'mind' ? 'Mind' : t}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        {tab === 'vitals' && (
          <>
            <div className="space-y-2.5">
              <VitalRow label="Health" value={inhabitant.health} tone="bg-emerald-400" />
              <VitalRow label="Hunger (lower is fuller)" value={inhabitant.hunger} inverted tone="bg-orange-400" />
              <VitalRow label="Hydration" value={inhabitant.hydration} tone="bg-sky-400" />
              <VitalRow label="Energy" value={inhabitant.energy} tone="bg-lime-400" />
              <VitalRow label="Stamina" value={inhabitant.stamina} tone="bg-teal-400" />
              <VitalRow label="Warmth" value={inhabitant.warmth ?? 82} tone="bg-amber-400" />
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-2">Body & Physical Development</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Height</span>
                  <span>{inhabitant.body.heightM.toFixed(2)} m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Body Mass</span>
                  <span>{inhabitant.body.bodyMassKg.toFixed(1)} kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Muscle</span>
                  <span>{inhabitant.body.muscleMassKg.toFixed(1)} kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Strength</span>
                  <span>{inhabitant.body.strength.toFixed(1)}</span>
                </div>
                <div className="flex justify-between col-span-2">
                  <span className="text-slate-400 font-sans">Work Output Multiplier</span>
                  <span>{inhabitant.body.workOutputMultiplier.toFixed(2)}x</span>
                </div>
                {inhabitant.biologicalDevelopment && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Size Stage</span>
                      <span className="text-emerald-300">
                        {inhabitant.biologicalDevelopment.sizeMultiplier.toFixed(2)}× ({inhabitant.biologicalDevelopment.stage.replace(/_/g, ' ')})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">1:1000 Scale</span>
                      <span>{(inhabitant.body.heightM).toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Conditioning</span>
                      <span>{Math.round(inhabitant.biologicalDevelopment.conditioningScore * 100)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Abundance Days</span>
                      <span>{inhabitant.biologicalDevelopment.sustainedAbundanceDays.toFixed(1)}d</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Strength / Carry</span>
                      <span>
                        {inhabitant.biologicalDevelopment.strengthMultiplier.toFixed(2)}× / {inhabitant.biologicalDevelopment.carryCapacityMultiplier.toFixed(2)}×
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Speed / Intake</span>
                      <span>
                        {inhabitant.biologicalDevelopment.speedMultiplier.toFixed(2)}× / {inhabitant.biologicalDevelopment.calorieDemandMultiplier.toFixed(2)}×
                      </span>
                    </div>
                    {(inhabitant.insidePropertyId || inhabitant.usingComponentId) && (
                      <div className="flex justify-between col-span-2 text-sky-300">
                        <span className="text-slate-400 font-sans">Indoor Use</span>
                        <span className="truncate max-w-[180px]">
                          {inhabitant.usingComponentId ?? inhabitant.insidePropertyId}
                        </span>
                      </div>
                    )}
                    {inhabitant.biologicalDevelopment.developmentLimitReason && (
                      <div className="col-span-2 text-[10px] font-sans text-slate-400 bg-white/[0.03] rounded px-2 py-1 border border-white/8">
                        {inhabitant.biologicalDevelopment.developmentLimitReason}
                      </div>
                    )}
                    {inhabitant.biologicalDevelopment.growthHistory &&
                      inhabitant.biologicalDevelopment.growthHistory.length > 0 && (
                        <div className="col-span-2 pt-1 space-y-0.5 text-[10px]">
                          <div className="text-slate-400 font-sans">Recent Growth Milestones</div>
                          {inhabitant.biologicalDevelopment.growthHistory.slice(-3).reverse().map((g, idx) => (
                            <div key={`${g.day}_${idx}`} className="flex justify-between text-slate-300">
                              <span>Day {g.day} (Age {g.ageYears.toFixed(1)})</span>
                              <span className="text-emerald-300">
                                {g.sizeMultiplier.toFixed(2)}× · {g.heightM.toFixed(2)}m
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                  </>
                )}
              </div>
            </div>

            {inhabitant.mentalDevelopment && (
              <div className="pt-3 border-t border-white/10">
                <h3 className="text-slate-400 font-medium mb-2">Mental Development (Decoupled from Size)</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Memory</span>
                    <span>{Math.round(inhabitant.mentalDevelopment.memory * 100)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Learning Rate</span>
                    <span>{Math.round(inhabitant.mentalDevelopment.learningRate * 100)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Concentration</span>
                    <span>{Math.round(inhabitant.mentalDevelopment.concentration * 100)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Reasoning</span>
                    <span>{Math.round(inhabitant.mentalDevelopment.reasoning * 100)}%</span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-2">Heritable Genetic Potential</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Vigor</span>
                  <span>{Math.round(inhabitant.genetics.vigor * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Fertility</span>
                  <span>{Math.round(inhabitant.genetics.fertility * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Stature Pot.</span>
                  <span>{inhabitant.genetics.staturePotentialM.toFixed(2)} m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Strength Pot.</span>
                  <span>{inhabitant.genetics.strengthPotential.toFixed(0)}</span>
                </div>
                {inhabitant.genetics.sizeDevelopmentPotential !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Size Dev Pot.</span>
                    <span>{inhabitant.genetics.sizeDevelopmentPotential.toFixed(2)}×</span>
                  </div>
                )}
                {inhabitant.genetics.cognitivePotential !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Cognitive Pot.</span>
                    <span>{Math.round(inhabitant.genetics.cognitivePotential * 100)}%</span>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-2">Nutritional Reserves</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Calories</span>
                  <span>{Math.round(inhabitant.nutrition.caloriesKcal)} kcal</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Quality</span>
                  <span>{Math.round(inhabitant.nutrition.qualityScore * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Protein</span>
                  <span>{Math.round(inhabitant.nutrition.proteinG)} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Carbs</span>
                  <span>{Math.round(inhabitant.nutrition.carbsG)} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Fat</span>
                  <span>{Math.round(inhabitant.nutrition.fatG)} g</span>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'family' && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-slate-400 font-medium">Household & Clan</h3>
                <button
                  onClick={onOpenGenealogy}
                  className="px-2 py-1 rounded bg-white/8 hover:bg-white/14 text-slate-200 text-[11px] font-medium flex items-center gap-1 transition-colors"
                >
                  <GitFork className="w-3 h-3" />
                  Genealogy Tree
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5 bg-white/[0.03] border border-white/8 rounded p-2.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Family Name</span>
                  <span className="text-slate-100 font-medium">
                    {inhabitant.name.split(' ').slice(1).join(' ') || 'Founding Line'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Household</span>
                  <span className="text-slate-200 truncate">{household ? household.name : 'Unassigned'}</span>
                </div>
                {household && (
                  <div className="flex justify-between gap-2 font-mono-num">
                    <span className="text-slate-400 font-sans">Household Treasury</span>
                    <span className="text-amber-300">
                      {Math.round(household.treasury)} {CURRENCY_SYMBOL}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Clan</span>
                  <span className="text-slate-200 truncate">{clan ? clan.name : 'No clan yet'}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <h3 className="text-slate-400 font-medium">Lineage & Kinship</h3>

              {[
                { role: 'Mother', person: mother },
                { role: 'Father', person: father },
                { role: 'Partner', person: partner },
              ].map(({ role, person }) => (
                <div key={role} className="flex items-center justify-between py-1 border-b border-white/6">
                  <span className="text-slate-400">{role}</span>
                  {person ? (
                    <button
                      onClick={() => onSelectInhabitant(person.id)}
                      className="text-emerald-300 hover:text-emerald-200 hover:underline flex items-center gap-1.5"
                    >
                      <span
                        className="w-2 h-2 rounded-xs"
                        style={{ backgroundColor: person.appearance.tunicHex }}
                      />
                      <span>
                        {person.name} {!person.alive ? '(dec.)' : ''}
                      </span>
                    </button>
                  ) : (
                    <span className="text-slate-500">{inhabitant.generation === 1 && role !== 'Partner' ? 'Founder' : 'None'}</span>
                  )}
                </div>
              ))}

              <div className="pt-1">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-slate-400">Children</span>
                  <span className="font-mono-num text-slate-300">{children.length}</span>
                </div>
                {children.length === 0 ? (
                  <p className="text-slate-500">No children recorded.</p>
                ) : (
                  <div className="space-y-1">
                    {children.map((child) => (
                      <button
                        key={child.id}
                        onClick={() => onSelectInhabitant(child.id)}
                        className="w-full px-2 py-1.5 rounded bg-white/5 hover:bg-white/10 flex items-center justify-between text-left transition-colors"
                      >
                        <span className="flex items-center gap-1.5 text-slate-100">
                          <span
                            className="w-2 h-2 rounded-xs"
                            style={{ backgroundColor: child.appearance.tunicHex }}
                          />
                          {child.name}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400">
                          {child.alive ? `${child.lifeStage} · ${child.ageYears.toFixed(1)}y` : 'deceased'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {tab === 'inventory' && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Personal Wallet</span>
              <span className="font-mono-num text-amber-300 font-medium">
                {Math.round(inhabitant.wallet)} {CURRENCY_SYMBOL}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Carried Load</span>
              <span className="font-mono-num text-slate-200">
                {carriedMass.toFixed(2)} / {inhabitant.inventory.maxCapacityKg.toFixed(1)} kg
              </span>
            </div>
            <div className="h-1.5 w-full bg-white/10 rounded-sm overflow-hidden">
              <div
                className="h-full bg-amber-400"
                style={{
                  width: `${Math.min(100, (carriedMass / Math.max(1, inhabitant.inventory.maxCapacityKg)) * 100)}%`,
                }}
              />
            </div>

            {inhabitant.inventory.items.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">Inventory is currently empty.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {inhabitant.inventory.items.map((item) => {
                  const mat = getMaterial(item.materialId);
                  const mass = computeItemMassKg(item.materialId, item.quantity);
                  return (
                    <div key={item.materialId} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-xs shrink-0 border border-white/15"
                          style={{ backgroundColor: mat.visual.hex }}
                        />
                        <div className="truncate">
                          <div className="text-slate-100 font-medium truncate">{mat.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {mat.density} kg/m³ · Cond {Math.round(item.condition * 100)}%
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-white font-medium">×{item.quantity}</div>
                        <div className="text-[11px] text-slate-400">{mass.toFixed(2)} kg</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-2">Learned Skills</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
                {Object.entries(inhabitant.skills).map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <span className="text-slate-400 font-sans capitalize">{k}</span>
                    <span>Lv {v.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'mind' && (
          <>
            {/* Personal Ambition & Achievements (Phase 3 & 7) */}
            {inhabitant.personalAmbition && (
              <div className="p-2.5 rounded bg-amber-950/20 border border-amber-500/25 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-200">
                    Ambition: {inhabitant.personalAmbition.title}
                  </span>
                  <span className="font-mono-num text-[11px] text-emerald-300">
                    {Math.round(inhabitant.personalAmbition.progress)}%
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {inhabitant.personalAmbition.motivation}
                </p>
                <div className="h-1.5 w-full bg-white/10 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, Math.round(inhabitant.personalAmbition.progress)))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
                  <span>Milestones: {inhabitant.personalAmbition.milestonesCompleted}</span>
                  <span>Reputation: {Math.round(inhabitant.reputation ?? 15)}</span>
                </div>
              </div>
            )}

            {inhabitant.achievements && inhabitant.achievements.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <h3 className="text-slate-400 font-medium mb-1.5">
                  Personal Achievements ({inhabitant.achievements.length})
                </h3>
                <div className="space-y-1">
                  {inhabitant.achievements.slice(-5).reverse().map((ach, idx) => (
                    <div key={`${ach.day}_${idx}`} className="flex items-center justify-between text-[11px] text-amber-200/90">
                      <span className="truncate">{ach.title}</span>
                      <span className="font-mono-num text-slate-400 shrink-0">Day {ach.day}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {inhabitant.personalHistory && inhabitant.personalHistory.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <h3 className="text-slate-400 font-medium mb-1.5">Personal Life Timeline</h3>
                <div className="space-y-1">
                  {inhabitant.personalHistory.slice(-5).reverse().map((ev, idx) => (
                    <div key={`${ev.day}_hist_${idx}`} className="text-[11px] text-slate-300">
                      <span className="font-mono-num text-slate-500 mr-1.5">D{ev.day}</span>
                      {ev.summary}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-slate-400 font-medium mb-1.5">Spatial Memory</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Food sites</span>
                  <span>{inhabitant.memory.foodSites.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Water banks</span>
                  <span>{inhabitant.memory.waterSites.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Timber trees</span>
                  <span>{inhabitant.memory.woodSites.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Stone outcrops</span>
                  <span>{inhabitant.memory.stoneSites.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Discoveries</span>
                  <span>{inhabitant.memory.discoveriesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Avoided targets</span>
                  <span>{inhabitant.memory.failedTargets.length}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-1.5">
                Personal Knowledge ({knowledgeIds.length})
              </h3>
              {knowledgeIds.length === 0 ? (
                <p className="text-slate-500">Still observing local environment.</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {knowledgeIds.map((kid) => (
                    <span
                      key={kid}
                      className="px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/25 text-[11px] text-emerald-200"
                    >
                      {KNOWLEDGE_CATALOG[kid]?.name ?? kid}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-1.5">Personality</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num">
                {Object.entries(inhabitant.personality).map(([trait, val]) => (
                  <div key={trait} className="flex justify-between">
                    <span className="text-slate-400 font-sans capitalize">{trait}</span>
                    <span>{Math.round(val * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-1.5">Social Ties</h3>
              <div className="space-y-1">
                {Object.entries(inhabitant.relationships).slice(0, 10).map(([otherId, rel]) => {
                  const peer = allInhabitants.find((a) => a.id === otherId);
                  if (!peer) return null;
                  return (
                    <div key={otherId} className="flex items-center justify-between text-[11px]">
                      <button
                        onClick={() => onSelectInhabitant(peer.id)}
                        className="text-slate-200 hover:text-emerald-300 hover:underline truncate"
                      >
                        {peer.name}
                      </button>
                      <span className="font-mono-num text-slate-400 shrink-0">
                        Trust {Math.round(rel.affinity * 100)}% · {rel.sharedDiscoveries} shared
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10">
              <h3 className="text-slate-400 font-medium mb-2">Recent Decisions</h3>
              {inhabitant.decisions.length === 0 ? (
                <p className="text-slate-400">Evaluating first autonomous action...</p>
              ) : (
                <div className="space-y-2">
                  {inhabitant.decisions.slice(0, 8).map((d, i) => (
                    <div key={`${d.tick}-${i}`} className="border-b border-white/6 pb-1.5 last:border-b-0">
                      <div className="flex items-center justify-between font-mono-num text-[11px]">
                        <span className="text-slate-200">
                          {d.goal.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={
                            d.outcome === 'success'
                              ? 'text-emerald-400'
                              : d.outcome === 'failed'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }
                        >
                          {d.outcome}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{d.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
