import React from 'react';
import { X, Home } from 'lucide-react';
import type { SelectedBlockInfo } from '../rendering/sceneManager';
import {
  MaterialId,
  computeBlockMassKg,
  getMaterial,
} from '../simulation/materials';
import { MAX_WATER_VOLUME } from '../simulation/world';
import type { Stockpile } from '../simulation/inventory';
import { getInventoryMassKg } from '../simulation/inventory';
import type { Property } from '../simulation/housing';
import { CURRENCY_SYMBOL } from '../simulation/economy';

interface Props {
  block: SelectedBlockInfo;
  stockpile?: Stockpile | null;
  property?: Property | null;
  ownerHouseholdName?: string | null;
  occupantNames?: string[];
  onClose: () => void;
}

export const MaterialInspector: React.FC<Props> = ({
  block,
  stockpile,
  property,
  ownerHouseholdName,
  occupantNames = [],
  onClose,
}) => {
  const mat = getMaterial(block.materialId);
  const blockMassKg = computeBlockMassKg(block.materialId);

  return (
    <div className="w-[340px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-170px)] flex flex-col bg-[#11161be8] border border-white/12 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-3.5 h-3.5 rounded-xs border border-white/20 shrink-0"
              style={{ backgroundColor: mat.visual.hex }}
            />
            <h2 className="text-sm font-semibold text-white truncate">{mat.name}</h2>
          </div>
          <div className="mt-0.5 text-xs text-slate-400 font-mono-num">
            {mat.category} · ({block.x}, {block.y}, {block.z})
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close material inspector"
          className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        {/* Structure & Real Estate Card (if voxel belongs to a home, shelter, or market stall) */}
        {property && (
          <div className="p-3 rounded-md bg-white/[0.04] border border-white/12 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-white truncate">
                <Home className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">{property.name}</span>
              </div>
              <span className="text-[11px] font-mono-num text-amber-300 shrink-0">
                {Math.round(property.marketValue)} {CURRENCY_SYMBOL}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-400">Type</span>
                <span className="capitalize text-slate-200">{property.type.replace(/_/g, ' ')}</span>
              </div>
              <div className="flex justify-between font-mono-num">
                <span className="text-slate-400 font-sans">Built</span>
                <span className="text-slate-200">
                  {property.builtCount}/{property.blocks.length}
                </span>
              </div>
              <div className="flex justify-between font-mono-num">
                <span className="text-slate-400 font-sans">Condition</span>
                <span className="text-slate-200">{Math.round(property.condition)}%</span>
              </div>
              <div className="flex justify-between font-mono-num">
                <span className="text-slate-400 font-sans">Quality</span>
                <span className="text-slate-200">{Math.round(property.quality)}/100</span>
              </div>
            </div>

            <div className="pt-1.5 border-t border-white/8 space-y-1 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Owner</span>
                <span className="text-slate-200 truncate">{ownerHouseholdName ?? 'Communal'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Occupants</span>
                <span className="text-slate-200 truncate">
                  {occupantNames.length > 0 ? occupantNames.join(', ') : 'Vacant'}
                </span>
              </div>
              {property.rooms.length > 0 && (
                <div>
                  <span className="text-slate-400">Rooms: </span>
                  <span className="text-slate-300">
                    {property.rooms.map((r) => r.label).join(' · ')}
                  </span>
                </div>
              )}
              {property.forSale && (
                <div className="text-emerald-300 font-mono-num">
                  Listed For Sale · Asking {Math.round(property.askingPrice)} {CURRENCY_SYMBOL}
                </div>
              )}
            </div>
          </div>
        )}

        <p className="text-slate-300 leading-relaxed">{mat.description}</p>

        {/* Physical Properties */}
        <div>
          <h3 className="text-slate-400 font-medium mb-2">Physical Properties</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Density</span>
              <span>{mat.density} kg/m³</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">1m³ Mass</span>
              <span>{blockMassKg} kg</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Item Mass</span>
              <span>{mat.unitMassKg} kg</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Hardness</span>
              <span>{mat.hardness} / 10</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Strength</span>
              <span>{mat.structuralStrength}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Durability</span>
              <span>{mat.durability}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Thermal k</span>
              <span>{mat.thermalConductivity} W/mK</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Combustible</span>
              <span>{Math.round(mat.combustibility * 100)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Moisture</span>
              <span>{Math.round(mat.moisture * 100)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Temp</span>
              <span>{mat.baseTemperatureC} °C</span>
            </div>
          </div>
          {block.materialId === MaterialId.WATER && (
            <div className="mt-2 pt-2 border-t border-white/10 flex justify-between font-mono-num">
              <span className="text-sky-300 font-sans">Fluid Cell Volume</span>
              <span className="text-sky-200">
                {block.waterLevel} / {MAX_WATER_VOLUME} ({Math.round((block.waterLevel / MAX_WATER_VOLUME) * 1000)} L)
              </span>
            </div>
          )}
        </div>

        {/* Elemental Composition */}
        <div className="pt-3 border-t border-white/10">
          <h3 className="text-slate-400 font-medium mb-2">Elemental Composition</h3>
          <div className="space-y-1.5">
            {Object.entries(mat.composition).map(([elem, frac]) => (
              <div key={elem} className="space-y-0.5">
                <div className="flex justify-between text-[11px] font-mono-num">
                  <span className="text-slate-200">{elem}</span>
                  <span className="text-slate-400">{Math.round(frac * 100)}%</span>
                </div>
                <div className="h-1 bg-white/10 rounded-sm overflow-hidden">
                  <div className="h-full bg-slate-300" style={{ width: `${Math.round(frac * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Nutrition if biological / potable */}
        {mat.nutrition && (
          <div className="pt-3 border-t border-white/10">
            <h3 className="text-slate-400 font-medium mb-2">Nutritional Profile (per unit)</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Calories</span>
                <span>{mat.nutrition.calories} kcal</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Hydration</span>
                <span>+{mat.nutrition.hydration}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Protein</span>
                <span>{mat.nutrition.protein} g</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Carbs</span>
                <span>{mat.nutrition.carbs} g</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Fat</span>
                <span>{mat.nutrition.fat} g</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Quality</span>
                <span>{Math.round(mat.nutrition.quality * 100)}%</span>
              </div>
            </div>
          </div>
        )}

        {/* Harvest & Refinement */}
        {(mat.harvest || mat.refinement.length > 0) && (
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            {mat.harvest && (
              <div className="flex justify-between">
                <span className="text-slate-400">Harvest Yield</span>
                <span className="text-slate-200 font-mono-num">
                  {mat.harvest.dropQty}× {getMaterial(mat.harvest.dropMaterialId).name} ({mat.harvest.harvestTimeSec}s)
                </span>
              </div>
            )}
            {mat.refinement.length > 0 && (
              <div>
                <span className="text-slate-400">Refinement Paths</span>
                <div className="text-slate-200 mt-0.5">{mat.refinement.join(' · ')}</div>
              </div>
            )}
          </div>
        )}

        {/* If inspecting the settlement stockpile crate, display shared stored contents */}
        {block.materialId === MaterialId.STORAGE_CRATE && stockpile && (
          <div className="pt-3 border-t border-white/10">
            <div className="flex justify-between mb-2">
              <h3 className="text-amber-300 font-medium">{stockpile.name} Contents</h3>
              <span className="font-mono-num text-slate-300">
                {getInventoryMassKg(stockpile.inventory).toFixed(1)} / {stockpile.inventory.maxCapacityKg} kg
              </span>
            </div>
            {stockpile.inventory.items.length === 0 ? (
              <p className="text-slate-400">Stockpile is empty.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {stockpile.inventory.items.map((item) => (
                  <div key={item.materialId} className="py-1.5 flex justify-between">
                    <span className="text-slate-200">{getMaterial(item.materialId).name}</span>
                    <span className="font-mono-num text-white">×{item.quantity}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
