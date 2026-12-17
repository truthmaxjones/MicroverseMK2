import React, { useState } from 'react';
import { Eye, X, Crosshair } from 'lucide-react';
import type { Inhabitant } from '../simulation/inhabitants';
import { computeItemMassKg, getMaterial } from '../simulation/materials';
import { getInventoryMassKg } from '../simulation/inventory';

interface Props {
  inhabitant: Inhabitant;
  allInhabitants: Inhabitant[];
  isFollowing: boolean;
  onToggleFollow: () => void;
  onClose: () => void;
}

type InspectorTab = 'vitals' | 'inventory' | 'mind';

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
  isFollowing,
  onToggleFollow,
  onClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>('vitals');
  const carriedMass = getInventoryMassKg(inhabitant.inventory);

  return (
    <div className="w-[340px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-170px)] flex flex-col bg-[#11161be8] border border-white/12 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: inhabitant.appearance.tunicHex }}
            />
            <h2 className="text-sm font-semibold text-white truncate">{inhabitant.name}</h2>
          </div>
          <div className="mt-0.5 text-xs text-slate-400 flex items-center gap-1.5">
            <span className="capitalize">{inhabitant.sex}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">Age {inhabitant.ageYears}</span>
            <span aria-hidden="true">·</span>
            <span>{inhabitant.alive ? 'Living' : 'Deceased'}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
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
          <button
            onClick={onClose}
            aria-label="Close inspector"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Current Autonomous Activity Summary */}
      <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/10 text-xs space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">Activity</span>
          <span className="font-medium text-emerald-300 font-mono-num">
            {inhabitant.currentAction} · {inhabitant.currentGoal.replace(/_/g, ' ')}
          </span>
        </div>
        <p className="text-slate-300 leading-snug">{inhabitant.goalReason}</p>
        {inhabitant.targetPos && (
          <div className="text-[11px] text-slate-400 font-mono-num">
            Target ({inhabitant.targetPos.x}, {inhabitant.targetPos.y}, {inhabitant.targetPos.z}) · Pos ({inhabitant.x.toFixed(1)}, {inhabitant.y.toFixed(1)}, {inhabitant.z.toFixed(1)})
          </div>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1">
        {(['vitals', 'inventory', 'mind'] as InspectorTab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap ${
              tab === t
                ? 'bg-white/14 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
            }`}
          >
            {t === 'mind' ? 'AI & Memory' : t}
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

        {tab === 'inventory' && (
          <>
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
                {Object.entries(inhabitant.relationships).map(([otherId, rel]) => {
                  const peer = allInhabitants.find((a) => a.id === otherId);
                  if (!peer) return null;
                  return (
                    <div key={otherId} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-200">{peer.name}</span>
                      <span className="font-mono-num text-slate-400">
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
