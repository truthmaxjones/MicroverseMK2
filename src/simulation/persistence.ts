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

export const SAVE_SCHEMA_VERSION = 2;
const DB_NAME = 'MicroverseMK2_Genesis_DB';
const DB_VERSION = 1;
const STORE_SAVES = 'saves';
const LS_PREFIX = 'microverse_mk2_save_';
const LS_SETTINGS_KEY = 'microverse_mk2_settings';

export interface SimulationSettings {
  renderRadius: number; // chunk radius (2..4)
  shadowsEnabled: boolean;
  autoSaveIntervalSec: number; // 0 = off, 30, 60, 120
  cameraPanSpeed: number;
}

export const DEFAULT_SETTINGS: SimulationSettings = {
  renderRadius: 3,
  shadowsEnabled: true,
  autoSaveIntervalSec: 45,
  cameraPanSpeed: 1.0,
};

export interface WorldSaveData {
  schemaVersion: number;
  slotId: string;
  label: string;
  savedAtIso: string;
  worldSeed: string;
  tick: number;
  dayCount: number;
  timeOfDay: number;
  simSpeed: number;
  chunkModifications: SerializedChunkMods[];
  inhabitants: Inhabitant[];
  stockpiles: Stockpile[];
  shelter: ShelterBlueprint;
  dynamicObjects: DynamicObject[];
  settings: SimulationSettings;
  // Operation 2 persisted civilization state (optional on legacy v1 saves; safely migrated)
  history?: SerializedHistoryState;
  society?: SerializedSocietyState;
  ecology?: SerializedEcologyState;
  housing?: SerializedHousingState;
  economy?: SerializedEconomyState;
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
 * Safely migrates Genesis v1 saves (and future v2 saves) without wiping existing worlds.
 */
export function migrateSaveData(raw: any): WorldSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.worldSeed || !Array.isArray(raw.inhabitants)) return null;

  const hydratedInhabitants: Inhabitant[] = raw.inhabitants.map((a: any, idx: number) =>
    hydrateInhabitantOp2(a, idx)
  );

  const migrated: WorldSaveData = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotId: raw.slotId ?? 'autosave',
    label: raw.label ?? 'Autosave',
    savedAtIso: raw.savedAtIso ?? new Date().toISOString(),
    worldSeed: String(raw.worldSeed),
    tick: Number(raw.tick ?? 0),
    dayCount: Number(raw.dayCount ?? 1),
    timeOfDay: Number(raw.timeOfDay ?? 8.5),
    simSpeed: Number(raw.simSpeed ?? 1),
    chunkModifications: Array.isArray(raw.chunkModifications) ? raw.chunkModifications : [],
    inhabitants: hydratedInhabitants,
    stockpiles: Array.isArray(raw.stockpiles) ? raw.stockpiles : [],
    shelter: raw.shelter,
    dynamicObjects: Array.isArray(raw.dynamicObjects) ? raw.dynamicObjects : [],
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
    history: raw.history ?? undefined,
    society: raw.society ?? undefined,
    ecology: raw.ecology ?? undefined,
    housing: raw.housing ?? undefined,
    economy: raw.economy ?? undefined,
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
