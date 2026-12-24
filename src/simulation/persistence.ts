/**
 * Versioned IndexedDB persistence layer with automatic localStorage fallback.
 * Supports autosave + manual slots + settings persistence with safe v1 -> v2 schema migration.
 */

import type { DynamicObject, SerializedChunkMods } from './world';
import { Inhabitant, hydrateInhabitantOp2 } from './inhabitants';
import type { ShelterBlueprint, Stockpile } from './inventory';
import type { SerializedHistoryState } from './history';
import type { SerializedSocietyState } from './society';
import type { SerializedEcologyState } from './ecology';
import type { SerializedHousingState } from './housing';
import type { SerializedEconomyState } from './economy';
import type { SerializedWishCouncilState } from './wishes';
import type { SerializedKnowledgeState } from './knowledge';
import type { SerializedFaunaState } from './fauna';
import type { SerializedAgricultureState } from './agriculture';
import type { SerializedFireState } from './fire';
import type { SerializedCraftingState } from './crafting';
import type { SerializedCultureState } from './culture';

import type { QualityPresetId } from './performanceManager';
import type { SimulationQualityMode } from './simulationTiers';
import type { SerializedSchedulerState } from './scheduler';
import type { EarthClanAnchor } from '../planetary/clanGeography';
import { type FellingTreeState, getResourceDecaySec } from './forestry';
import type { BiologicalDevelopmentConfig } from './biologicalDevelopment';
import type { SerializedModularConstructionState } from './modularConstruction';
import type { SerializedTransportationState } from './transportation';
import type { SerializedEnergyIndustryState } from './energyIndustry';
import type { SerializedWaterEngineeringState } from './waterEngineering';
import type { SerializedStorageLogisticsState } from './storageLogistics';
import type { SerializedCivilizationCapabilityState } from './civilizationCapabilities';
import type { SerializedProjectSystemState } from './projects';
import type { WishManagementMode } from './wishes';
import type { SerializedCivilizationGamesState } from './civilizationGames';
import type { SerializedUfoLandingState } from './ufoLanding';
import type { SerializedMaterialDiscoveryState } from './materialFramework';
import type { SerializedInventionEngineState } from './inventionEngine';
import type { CalendarHemisphere } from './history';

export const SAVE_SCHEMA_VERSION = 14;
export type WorldFormat = 'legacy_single_valley' | 'six_clans_12' | 'planetary_earth_moon';
const DB_NAME = 'MicroverseMK2_Genesis_DB';
const DB_VERSION = 1;
const STORE_SAVES = 'saves';
const LS_PREFIX = 'microverse_mk2_save_';
const LS_SETTINGS_KEY = 'microverse_mk2_settings';
const LS_VIEWPOINTS_PREFIX = 'microverse_mk2_viewpoints_';

export interface PopulationHistoryPoint {
  day: number;
  year: number;
  living: number;
  births: number;
  deaths: number;
  pregnancies: number;
  carryingCapacity: number;
}

export interface SavedViewpoint {
  id: string;
  name: string;
  mode: 'orbit' | 'freefly' | 'overview' | 'orbital_earth' | 'orbital_moon';
  position: [number, number, number];
  target: [number, number, number];
  yaw?: number;
  pitch?: number;
  createdAtIso: string;
}

export interface SimulationSettings {
  renderRadius: number; // chunk radius (2..4)
  shadowsEnabled: boolean;
  autoSaveIntervalSec: number; // 0 = off, 30, 60, 120
  cameraPanSpeed: number;
  qualityPreset?: QualityPresetId;
  simulationQuality?: SimulationQualityMode;
  /** Photosensitivity accessibility: bounds sky/light luminance slew rate & softens contrast (default true) */
  reduceFlashing?: boolean;
  /** Motion accessibility: calms ambient cloud drift & UI transitions (default true) */
  reduceMotion?: boolean;
  /** Visual sky lighting presentation decoupled from 1-5 Hz accelerated clock */
  lightingMode?: 'gentle_cycle' | 'steady_daylight';
  /** v13 Wish management mode: manual approval, auto accept, or auto accept with safeguards */
  wishMode?: WishManagementMode;
  /** v13 Optional offline progression when app is closed (default OFF) */
  offlineProgressionEnabled?: boolean;
  /** v13 Maximum real-world offline catch-up hours processed on return (default 24h) */
  offlineMaxCatchUpHours?: number;
}

export const DEFAULT_SETTINGS: SimulationSettings = {
  renderRadius: 3,
  shadowsEnabled: true,
  autoSaveIntervalSec: 45,
  cameraPanSpeed: 1.0,
  qualityPreset: 'auto',
  simulationQuality: 'balanced',
  reduceFlashing: true,
  reduceMotion: true,
  lightingMode: 'gentle_cycle',
  wishMode: 'manual',
  offlineProgressionEnabled: false,
  offlineMaxCatchUpHours: 24,
};

export interface WorldSaveData {
  schemaVersion: number;
  /** Explicitly separates planetary Earth-Moon v4 worlds from legacy v3 six_clans_12 and v1/v2 single-valley saves */
  worldFormat?: WorldFormat;
  slotId: string;
  label: string;
  savedAtIso: string;
  worldSeed: string;
  tick: number;
  dayCount: number;
  timeOfDay: number;
  simSpeed: number;
  /** v13 authoritative monotonic integer simulated seconds (+432 per 20Hz tick = exact 1 sim yr/hr at 1x) */
  canonicalSimSeconds?: number;
  /** v10+ monotonic integer simulated minutes (derived from canonicalSimSeconds / 60) */
  canonicalSimMinutes?: number;
  /** v13 continuous speed-aware Wish cycle progress counter */
  wishCycleProgress?: number;
  completedWishCycles?: number;
  /** v13 wall-clock epoch ms when simulation last persisted (used by optional offline progression) */
  lastSimulationTimestampMs?: number;
  /** v5 exact authoritative simulated clock hours & completed week counter */
  elapsedSimHours?: number;
  completedWeeks?: number;
  timeDebtSec?: number;
  chunkModifications: SerializedChunkMods[];
  inhabitants: Inhabitant[];
  stockpiles: Stockpile[];
  shelter: ShelterBlueprint;
  dynamicObjects: DynamicObject[];
  /** Active trees mid-fall (optional for backward compatibility with v1..v5 saves) */
  fellingTrees?: FellingTreeState[];
  settings: SimulationSettings;
  // Operation 2+ persisted civilization state (optional on legacy v1 saves; safely migrated)
  history?: SerializedHistoryState;
  society?: SerializedSocietyState;
  ecology?: SerializedEcologyState;
  housing?: SerializedHousingState;
  economy?: SerializedEconomyState;
  populationHistory?: PopulationHistoryPoint[];
  /** Planetary Earth-Moon v4+ founding geography anchors (present ONLY on planetary worlds, never fabricated on legacy saves) */
  planetaryAnchors?: EarthClanAnchor[];
  /** v5 Autonomous Civilization subsystems (optional on legacy v1..v4 saves; cleanly hydrated) */
  wishes?: SerializedWishCouncilState;
  knowledge?: SerializedKnowledgeState;
  fauna?: SerializedFaunaState;
  agriculture?: SerializedAgricultureState;
  fire?: SerializedFireState;
  /** v6 Event-driven scheduler state & truthful time-flow counters (transient spatial index & caches rebuild on load) */
  scheduler?: SerializedSchedulerState;
  timeFlow?: {
    wallClockDelaySec: number;
    queuedSimTimeSec: number;
    processedSimTimeSec: number;
  };
  /** v7 Physical tools, workstations, production chains & emergent clan cultures */
  crafting?: SerializedCraftingState;
  culture?: SerializedCultureState;
  /** v9 Unified Design Expansion: configurable biological size-growth policy, modular construction, transport & energy */
  biologicalConfig?: BiologicalDevelopmentConfig;
  modularConstruction?: SerializedModularConstructionState;
  transportation?: SerializedTransportationState;
  energyIndustry?: SerializedEnergyIndustryState;
  /** v10 Next Major Civilization Expansion: watersheds, wells, conduits, sanitation & hydraulic dams */
  waterEngineering?: SerializedWaterEngineeringState;
  /** v11 Master Civilization Advancement: expandable physical storage, wish reward escrow, capability levels & prosperity */
  storageLogistics?: SerializedStorageLogisticsState;
  capabilities?: SerializedCivilizationCapabilityState;
  /** v12 Civilization Evolution: shared multi-stage construction projects, functional buildings & creative solutions */
  projects?: SerializedProjectSystemState;
  /** v13 Master Milestone: annual Grand Civilization Games & Legendary UFO Landing rewards */
  games?: SerializedCivilizationGamesState;
  ufo?: SerializedUfoLandingState;
  /** v14 Open-Ended Civilization Evolution: calendar hemisphere, 250+ material discovery & 500+ invention engine */
  hemisphere?: CalendarHemisphere;
  materialDiscovery?: SerializedMaterialDiscoveryState;
  inventionEngine?: SerializedInventionEngineState;
}

export interface SaveSlotSummary {
  slotId: string;
  label: string;
  savedAtIso: string;
  worldSeed: string;
  dayCount: number;
  timeOfDay: number;
  livingCount: number;
  modifiedChunks: number;
  schemaVersion: number;
  worldFormat: WorldFormat;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SAVES)) {
          db.createObjectStore(STORE_SAVES, { keyPath: 'slotId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Safely migrates Genesis v1, Operation 2 v2, and Operation A/B/C v3 saves into v4
 * without wiping worlds, fabricating missing founders, or pretending legacy flat-world
 * saves had real Earth planetary geography.
 */
export function migrateSaveData(raw: any): WorldSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.worldSeed || !Array.isArray(raw.inhabitants)) return null;

  const rawSchema = Number(raw.schemaVersion ?? 1);
  const worldFormat: WorldFormat =
    raw.worldFormat === 'planetary_earth_moon' ||
    raw.worldFormat === 'six_clans_12' ||
    raw.worldFormat === 'legacy_single_valley'
      ? raw.worldFormat
      : rawSchema <= 2
      ? 'legacy_single_valley'
      : rawSchema === 3
      ? 'six_clans_12'
      : 'planetary_earth_moon';

  const hydratedInhabitants: Inhabitant[] = raw.inhabitants.map((a: any, idx: number) =>
    hydrateInhabitantOp2(a, idx)
  );

  // Hydrate discoveredClanIds cleanly on any legacy v2 clans without inventing diplomacy
  const migratedSociety = raw.society
    ? {
        ...raw.society,
        clans: Array.isArray(raw.society.clans)
          ? raw.society.clans.map((c: any) => ({
              ...c,
              discoveredClanIds: Array.isArray(c.discoveredClanIds)
                ? c.discoveredClanIds
                : Object.keys(c.relations ?? {}),
            }))
          : [],
      }
    : undefined;

  const rawDay = Number(raw.dayCount ?? 1);
  const rawTime = Number(raw.timeOfDay ?? 8.5);
  const rawSpeed = Number(raw.simSpeed ?? 1);
  const clampedSpeed = rawSpeed <= 0 ? 1 : Math.max(1, Math.min(5, Math.round(rawSpeed)));
  const derivedElapsedHours =
    typeof raw.elapsedSimHours === 'number' && Number.isFinite(raw.elapsedSimHours)
      ? Math.max(0, raw.elapsedSimHours)
      : Math.max(0, (rawDay - 1) * 24 + Math.max(0, rawTime - 8.5));
  const derivedCanonicalSimMinutes =
    typeof raw.canonicalSimMinutes === 'number' && Number.isFinite(raw.canonicalSimMinutes)
      ? Math.max(0, Math.round(raw.canonicalSimMinutes))
      : Math.max(0, Math.round(derivedElapsedHours * 60));
  const derivedCanonicalSimSeconds =
    typeof raw.canonicalSimSeconds === 'number' && Number.isFinite(raw.canonicalSimSeconds)
      ? Math.max(0, Number(raw.canonicalSimSeconds.toFixed(3)))
      : derivedCanonicalSimMinutes * 60;
  const derivedCompletedWishCycles =
    typeof raw.completedWishCycles === 'number' && Number.isFinite(raw.completedWishCycles)
      ? Math.max(0, Math.floor(raw.completedWishCycles))
      : Math.floor(derivedCanonicalSimMinutes / 432000);
  const derivedWishCycleProgress =
    typeof raw.wishCycleProgress === 'number' && Number.isFinite(raw.wishCycleProgress)
      ? Math.max(derivedCompletedWishCycles, raw.wishCycleProgress)
      : derivedCompletedWishCycles;
  const derivedLastTimestampMs =
    typeof raw.lastSimulationTimestampMs === 'number' && Number.isFinite(raw.lastSimulationTimestampMs)
      ? raw.lastSimulationTimestampMs
      : Date.parse(raw.savedAtIso ?? '') || Date.now();
  const derivedCompletedWeeks =
    typeof raw.completedWeeks === 'number' && Number.isFinite(raw.completedWeeks)
      ? Math.max(0, Math.floor(raw.completedWeeks))
      : Math.floor((derivedElapsedHours + 1e-9) / 168);

  const migrated: WorldSaveData = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    worldFormat,
    slotId: raw.slotId ?? 'autosave',
    label: raw.label ?? 'Autosave',
    savedAtIso: raw.savedAtIso ?? new Date().toISOString(),
    worldSeed: String(raw.worldSeed),
    tick: Number(raw.tick ?? 0),
    dayCount: rawDay,
    timeOfDay: rawTime,
    simSpeed: clampedSpeed,
    canonicalSimSeconds: derivedCanonicalSimSeconds,
    canonicalSimMinutes: Math.floor(derivedCanonicalSimSeconds / 60),
    wishCycleProgress: derivedWishCycleProgress,
    completedWishCycles: derivedCompletedWishCycles,
    lastSimulationTimestampMs: derivedLastTimestampMs,
    elapsedSimHours: derivedElapsedHours,
    completedWeeks: derivedCompletedWeeks,
    timeDebtSec: typeof raw.timeDebtSec === 'number' ? Math.max(0, raw.timeDebtSec) : 0,
    chunkModifications: Array.isArray(raw.chunkModifications) ? raw.chunkModifications : [],
    inhabitants: hydratedInhabitants,
    stockpiles: Array.isArray(raw.stockpiles) ? raw.stockpiles : [],
    shelter: raw.shelter,
    dynamicObjects: Array.isArray(raw.dynamicObjects)
      ? raw.dynamicObjects.map((o: any) => ({
          ...o,
          maxAgeSec: typeof o.maxAgeSec === 'number' ? o.maxAgeSec : getResourceDecaySec(o.materialId),
          reservedByAgentId: o.reservedByAgentId ?? null,
          reservedUntilTick: Number(o.reservedUntilTick ?? 0),
          sourceTreeId: o.sourceTreeId ?? null,
          originClanId: o.originClanId ?? null,
        }))
      : [],
    fellingTrees: Array.isArray(raw.fellingTrees) ? raw.fellingTrees : [],
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
    history: raw.history ?? undefined,
    society: migratedSociety,
    ecology: raw.ecology ?? undefined,
    housing: raw.housing ?? undefined,
    economy: raw.economy ?? undefined,
    populationHistory: Array.isArray(raw.populationHistory) ? raw.populationHistory : [],
    planetaryAnchors: Array.isArray(raw.planetaryAnchors) ? raw.planetaryAnchors : undefined,
    wishes: raw.wishes ?? undefined,
    knowledge: raw.knowledge ?? undefined,
    fauna: raw.fauna ?? undefined,
    agriculture: raw.agriculture ?? undefined,
    fire: raw.fire ?? undefined,
    scheduler: raw.scheduler ?? undefined,
    timeFlow:
      raw.timeFlow && typeof raw.timeFlow === 'object'
        ? {
            wallClockDelaySec: Math.max(0, Number(raw.timeFlow.wallClockDelaySec ?? 0)),
            queuedSimTimeSec: Math.max(0, Number(raw.timeFlow.queuedSimTimeSec ?? 0)),
            processedSimTimeSec: Math.max(0, Number(raw.timeFlow.processedSimTimeSec ?? 0)),
          }
        : undefined,
    crafting: raw.crafting ?? undefined,
    culture: raw.culture ?? undefined,
    biologicalConfig: raw.biologicalConfig ?? undefined,
    modularConstruction: raw.modularConstruction ?? undefined,
    transportation: raw.transportation ?? undefined,
    energyIndustry: raw.energyIndustry ?? undefined,
    waterEngineering: raw.waterEngineering ?? undefined,
    storageLogistics: raw.storageLogistics ?? undefined,
    capabilities: raw.capabilities ?? undefined,
    projects: raw.projects ?? undefined,
    games: raw.games ?? undefined,
    ufo: raw.ufo ?? undefined,
    hemisphere: raw.hemisphere === 'south' ? 'south' : 'north',
    materialDiscovery: raw.materialDiscovery ?? undefined,
    inventionEngine: raw.inventionEngine ?? undefined,
  };
  return migrated;
}

export async function saveWorldToSlot(
  data: WorldSaveData
): Promise<{ ok: boolean; backend: 'indexeddb' | 'localstorage'; error?: string }> {
  const payload: WorldSaveData = {
    ...data,
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtIso: new Date().toISOString(),
  };

  const db = await openDatabase();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SAVES, 'readwrite');
        tx.objectStore(STORE_SAVES).put(payload);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      try {
        localStorage.setItem(LS_PREFIX + payload.slotId, JSON.stringify(payload));
      } catch {
        // Ignore quota exceeded in mirror
      }
      return { ok: true, backend: 'indexeddb' };
    } catch (err) {
      db.close();
      console.warn('IndexedDB write failed, falling back to localStorage', err);
    }
  }

  try {
    localStorage.setItem(LS_PREFIX + payload.slotId, JSON.stringify(payload));
    return { ok: true, backend: 'localstorage' };
  } catch (err: any) {
    return { ok: false, backend: 'localstorage', error: err?.message ?? 'Storage quota exceeded' };
  }
}

export async function loadWorldFromSlot(slotId: string): Promise<WorldSaveData | null> {
  const db = await openDatabase();
  if (db) {
    try {
      const record = await new Promise<any>((resolve, reject) => {
        const tx = db.transaction(STORE_SAVES, 'readonly');
        const req = tx.objectStore(STORE_SAVES).get(slotId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (record) {
        return migrateSaveData(record);
      }
    } catch {
      db.close();
    }
  }

  try {
    const raw = localStorage.getItem(LS_PREFIX + slotId);
    if (!raw) return null;
    return migrateSaveData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function listSaveSlots(): Promise<SaveSlotSummary[]> {
  const map = new Map<string, WorldSaveData>();

  const db = await openDatabase();
  if (db) {
    try {
      const all = await new Promise<any[]>((resolve, reject) => {
        const tx = db.transaction(STORE_SAVES, 'readonly');
        const req = tx.objectStore(STORE_SAVES).getAll();
        req.onsuccess = () => resolve(req.result ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      for (const item of all) {
        const m = migrateSaveData(item);
        if (m) map.set(m.slotId, m);
      }
    } catch {
      db.close();
    }
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LS_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const m = migrateSaveData(JSON.parse(raw));
          if (m && !map.has(m.slotId)) {
            map.set(m.slotId, m);
          }
        }
      }
    }
  } catch {
    // Ignore localStorage access errors
  }

  return Array.from(map.values())
    .map((s) => ({
      slotId: s.slotId,
      label: s.label,
      savedAtIso: s.savedAtIso,
      worldSeed: s.worldSeed,
      dayCount: s.dayCount,
      timeOfDay: s.timeOfDay,
      livingCount: s.inhabitants.filter((a) => a.alive).length,
      modifiedChunks: s.chunkModifications.length,
      schemaVersion: s.schemaVersion,
      worldFormat: s.worldFormat ?? 'legacy_single_valley',
    }))
    .sort((a, b) => (a.savedAtIso < b.savedAtIso ? 1 : -1));
}

export async function deleteSaveSlot(slotId: string): Promise<void> {
  const db = await openDatabase();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_SAVES, 'readwrite');
        tx.objectStore(STORE_SAVES).delete(slotId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    } catch {
      db.close();
    }
  }
  try {
    localStorage.removeItem(LS_PREFIX + slotId);
  } catch {
    // Ignore
  }
}

export function loadSavedSettings(): SimulationSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function persistSettings(settings: SimulationSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

/**
 * Observer camera viewpoints are stored separately from canonical world save files,
 * keyed by world seed so camera bookmarks never bloat or alter simulation state.
 */
export function loadSavedViewpoints(worldSeed: string): SavedViewpoint[] {
  try {
    const raw = localStorage.getItem(LS_VIEWPOINTS_PREFIX + worldSeed);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (vp) =>
        vp &&
        typeof vp.id === 'string' &&
        typeof vp.name === 'string' &&
        Array.isArray(vp.position) &&
        vp.position.length === 3 &&
        Array.isArray(vp.target) &&
        vp.target.length === 3
    );
  } catch {
    return [];
  }
}

export function persistSavedViewpoints(worldSeed: string, viewpoints: SavedViewpoint[]): void {
  try {
    localStorage.setItem(LS_VIEWPOINTS_PREFIX + worldSeed, JSON.stringify(viewpoints.slice(0, 24)));
  } catch {
    // Ignore
  }
}
