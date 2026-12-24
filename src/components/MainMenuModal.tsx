import React, { useState } from 'react';
import { X, RefreshCw, Trash2 } from 'lucide-react';
import type { SaveSlotSummary, SimulationSettings } from '../simulation/persistence';
import { formatTimeOfDay } from '../simulation/engine';
import { OFFLINE_CATCHUP_DURATION_OPTIONS } from '../simulation/offlineProgression';
import type { WishManagementMode } from '../simulation/wishes';

interface Props {
  isOpen: boolean;
  currentSeed: string;
  saves: SaveSlotSummary[];
  settings: SimulationSettings;
  statusMessage: string | null;
  onClose: () => void;
  onContinue: () => void;
  onNewGame: (seed: string) => void;
  onSaveSlot: (slotId: string, label: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onUpdateSettings: (next: SimulationSettings) => void;
}

type MenuTab = 'play' | 'save' | 'load' | 'settings';

function generateRandomSeed(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const words = ['GENESIS', 'VERDANT', 'SOLARIS', 'TERRA', 'VALLEY', 'AETHER'];
  return `${words[Math.floor(Math.random() * words.length)]}-${num}`;
}

const MANUAL_SLOTS = [
  { id: 'slot_1', label: 'World Slot 1' },
  { id: 'slot_2', label: 'World Slot 2' },
  { id: 'slot_3', label: 'World Slot 3' },
];

export const MainMenuModal: React.FC<Props> = ({
  isOpen,
  currentSeed,
  saves,
  settings,
  statusMessage,
  onClose,
  onContinue,
  onNewGame,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onUpdateSettings,
}) => {
  const [tab, setTab] = useState<MenuTab>('play');
  const [seedInput, setSeedInput] = useState(generateRandomSeed);

  if (!isOpen) return null;

  const latestSave = saves[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-[500px] bg-[#12171d] border border-white/14 rounded-xl text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">MICROVERSE MK2</h1>
            <p className="text-xs text-slate-400">Genesis · Current Seed {currentSeed}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Resume simulation"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-white/10 flex items-center gap-1">
          {(['play', 'save', 'load', 'settings'] as MenuTab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap ${
                tab === t
                  ? 'bg-white/14 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/6'
              }`}
            >
              {t === 'play' ? 'New & Continue' : t}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 max-h-[68vh] overflow-y-auto">
          {statusMessage && (
            <div className="px-3.5 py-2 rounded-md bg-emerald-950/60 border border-emerald-500/30 text-xs text-emerald-200">
              {statusMessage}
            </div>
          )}

          {tab === 'play' && (
            <div className="space-y-5">
              {/* Continue / Resume */}
              <div className="space-y-2">
                <button
                  onClick={onClose}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
                >
                  Resume Active World
                </button>
                {latestSave && (
                  <button
                    onClick={onContinue}
                    className="w-full py-2.5 px-4 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-left flex items-center justify-between transition-colors"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">Continue Latest Save</div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {latestSave.label} · {latestSave.worldSeed} · Day {latestSave.dayCount} {formatTimeOfDay(latestSave.timeOfDay)}
                      </div>
                    </div>
                    <span className="text-xs text-emerald-300 font-medium shrink-0">Load</span>
                  </button>
                )}
              </div>

              {/* New Game */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <h2 className="text-sm font-medium text-white">Start New World</h2>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value.toUpperCase())}
                    placeholder="Enter deterministic world seed"
                    className="flex-1 px-3 py-2 rounded-lg bg-black/40 border border-white/14 text-sm font-mono-num text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    onClick={() => setSeedInput(generateRandomSeed())}
                    title="Randomize seed"
                    className="p-2.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-slate-200 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
                <button
                  onClick={() => {
                    const clean = seedInput.trim() || generateRandomSeed();
                    onNewGame(clean);
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/16 border border-white/12 text-sm font-medium text-white transition-colors"
                >
                  Generate New World
                </button>
              </div>
            </div>
          )}

          {tab === 'save' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400">
                Saves store world seed, planetary anchors, modified terrain chunks, inhabitants, lineages, economies, and stockpiles in IndexedDB.
              </p>
              <button
                onClick={() => onSaveSlot('autosave', 'Autosave')}
                className="w-full px-4 py-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-left flex items-center justify-between transition-colors"
              >
                <div>
                  <div className="text-sm font-medium text-white">Quick Save (Autosave Slot)</div>
                  <div className="text-xs text-slate-400">Overwrites the quick-resume autosave</div>
                </div>
                <span className="text-xs font-semibold text-emerald-300">Save</span>
              </button>

              {MANUAL_SLOTS.map((slot) => {
                const existing = saves.find((s) => s.slotId === slot.id);
                return (
                  <button
                    key={slot.id}
                    onClick={() => onSaveSlot(slot.id, slot.label)}
                    className="w-full px-4 py-3 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-left flex items-center justify-between transition-colors"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">{slot.label}</div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {existing
                          ? `${existing.worldSeed} · Day ${existing.dayCount} · ${existing.modifiedChunks} modified chunks`
                          : 'Empty slot'}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-slate-200">
                      {existing ? 'Overwrite' : 'Save'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'load' && (
            <div className="space-y-2.5">
              {saves.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">No saved worlds found yet.</p>
              ) : (
                saves.map((s) => (
                  <div
                    key={s.slotId}
                    className="px-4 py-3 rounded-lg bg-white/6 border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{s.label}</div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {s.worldSeed} · Day {s.dayCount} {formatTimeOfDay(s.timeOfDay)} · {s.livingCount} living
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Saved {new Date(s.savedAtIso).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onLoadSlot(s.slotId)}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                      >
                        Load
                      </button>
                      <button
                        onClick={() => onDeleteSlot(s.slotId)}
                        aria-label={`Delete ${s.label}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Adaptive Performance Tier</div>
                  <div className="text-xs text-slate-400">Auto scales pixel ratio, LOD & chunk budgets smoothly for your device.</div>
                </div>
                <div className="flex items-center gap-0.5 bg-black/40 p-1 rounded-md border border-white/10">
                  {(['auto', 'low', 'medium', 'high', 'ultra'] as const).map((tier) => (
                    <button
                      key={tier}
                      onClick={() => onUpdateSettings({ ...settings, qualityPreset: tier })}
                      className={`px-2 py-1 text-[11px] capitalize rounded transition-colors ${
                        (settings.qualityPreset ?? 'auto') === tier
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {tier === 'medium' ? 'Med' : tier}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Chunk Render Radius</div>
                  <div className="text-xs text-slate-400">Higher values show more terrain; lower saves GPU/CPU.</div>
                </div>
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-md border border-white/10">
                  {[2, 3, 4].map((r) => (
                    <button
                      key={r}
                      onClick={() => onUpdateSettings({ ...settings, renderRadius: r })}
                      className={`px-2.5 py-1 text-xs font-mono-num rounded transition-colors ${
                        settings.renderRadius === r
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Dynamic Sun Shadows</div>
                  <div className="text-xs text-slate-400">Real-time directional shadows on hardware GPUs.</div>
                </div>
                <button
                  onClick={() => onUpdateSettings({ ...settings, shadowsEnabled: !settings.shadowsEnabled })}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    settings.shadowsEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {settings.shadowsEnabled ? 'Enabled' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Auto-Save Interval</div>
                  <div className="text-xs text-slate-400">Automatically persists progress to IndexedDB.</div>
                </div>
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-md border border-white/10">
                  {[
                    { label: 'Off', val: 0 },
                    { label: '30s', val: 30 },
                    { label: '60s', val: 60 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => onUpdateSettings({ ...settings, autoSaveIntervalSec: opt.val })}
                      className={`px-2.5 py-1 text-xs font-mono-num rounded transition-colors ${
                        settings.autoSaveIntervalSec === opt.val
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Camera Pan Speed</div>
                  <div className="text-xs text-slate-400">WASD and Arrow key movement responsiveness.</div>
                </div>
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-md border border-white/10">
                  {[
                    { label: '0.7x', val: 0.7 },
                    { label: '1.0x', val: 1.0 },
                    { label: '1.5x', val: 1.5 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => onUpdateSettings({ ...settings, cameraPanSpeed: opt.val })}
                      className={`px-2.5 py-1 text-xs font-mono-num rounded transition-colors ${
                        settings.cameraPanSpeed === opt.val
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Reduce Flashing (Photosensitivity Safety)</div>
                  <div className="text-xs text-slate-400">Enforces calm, slew-rate-limited sky & light blending across 1x–5x speeds.</div>
                </div>
                <button
                  onClick={() =>
                    onUpdateSettings({ ...settings, reduceFlashing: settings.reduceFlashing === false })
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.reduceFlashing !== false
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {settings.reduceFlashing !== false ? 'Enabled' : 'Standard'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Reduce Motion</div>
                  <div className="text-xs text-slate-400">Calms cloud drift, transitions, and ambient motion while keeping simulation intact.</div>
                </div>
                <button
                  onClick={() =>
                    onUpdateSettings({ ...settings, reduceMotion: settings.reduceMotion === false })
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.reduceMotion !== false
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {settings.reduceMotion !== false ? 'Enabled' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-medium text-white">Sky Lighting Presentation</div>
                  <div className="text-xs text-slate-400">Decoupled visual sky rhythm (canonical 1–12 yr/hr simulation clock stays exact).</div>
                </div>
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-md border border-white/10">
                  {[
                    { label: 'Gentle Cycle', val: 'gentle_cycle' as const },
                    { label: 'Steady Daylight', val: 'steady_daylight' as const },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => onUpdateSettings({ ...settings, lightingMode: opt.val })}
                      className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                        (settings.lightingMode ?? 'gentle_cycle') === opt.val
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wish Management Mode */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div>
                  <div className="font-medium text-white">Wish Management Mode</div>
                  <div className="text-xs text-slate-400">Choose whether clan wishes require manual review or auto-accept with safeguards.</div>
                </div>
                <div className="grid grid-cols-3 gap-1 bg-black/40 p-1 rounded-md border border-white/10">
                  {(
                    [
                      { label: 'Manual', val: 'manual' as WishManagementMode },
                      { label: 'Auto Accept', val: 'auto_accept' as WishManagementMode },
                      { label: 'Auto + Safe', val: 'auto_safeguards' as WishManagementMode },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => onUpdateSettings({ ...settings, wishMode: opt.val })}
                      className={`px-2 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                        (settings.wishMode ?? 'manual') === opt.val
                          ? 'bg-emerald-600 text-white font-medium'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Offline Progression */}
              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-white">Offline World Progression</div>
                    <div className="text-xs text-slate-400">
                      Optional. When enabled, saved worlds catch up cleanly for elapsed real time on return. Default OFF.
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        offlineProgressionEnabled: !settings.offlineProgressionEnabled,
                      })
                    }
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.offlineProgressionEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.offlineProgressionEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {settings.offlineProgressionEnabled && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-300">Maximum Catch-Up Cap</div>
                    <select
                      value={settings.offlineMaxCatchUpHours ?? 24}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          offlineMaxCatchUpHours: Number(e.target.value),
                        })
                      }
                      aria-label="Maximum offline catch-up duration"
                      className="px-2.5 py-1.5 rounded-md bg-black/50 border border-white/14 text-xs text-white font-mono-num"
                    >
                      {OFFLINE_CATCHUP_DURATION_OPTIONS.map((opt) => (
                        <option key={opt.hours} value={opt.hours}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
