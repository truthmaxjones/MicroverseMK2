import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Compass,
  Droplets,
  Hammer,
  Menu,
  MousePointerClick,
  PackagePlus,
  Pause,
  Pickaxe,
  Play,
  Save,
  Sprout,
} from 'lucide-react';
import {
  SimulationEngine,
  SimSpeed,
  DiagnosticsSnapshot,
  formatTimeOfDay,
  getDayPhaseLabel,
} from './simulation/engine';
import {
  MaterialId,
  PLACEABLE_MATERIALS,
} from './simulation/materials';
import {
  SimulationSettings,
  SaveSlotSummary,
  deleteSaveSlot,
  listSaveSlots,
  loadSavedSettings,
  loadWorldFromSlot,
  persistSettings,
  saveWorldToSlot,
} from './simulation/persistence';
import {
  MicroverseSceneManager,
  PlayerTool,
  SelectedBlockInfo,
} from './rendering/sceneManager';
import { InhabitantInspector } from './components/InhabitantInspector';
import { MaterialInspector } from './components/MaterialInspector';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { MainMenuModal } from './components/MainMenuModal';

const TOOL_BUTTONS: Array<{ id: PlayerTool; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'inspect', label: 'Inspect', icon: MousePointerClick },
  { id: 'place', label: 'Place Block', icon: Hammer },
  { id: 'remove', label: 'Remove', icon: Pickaxe },
  { id: 'drop', label: 'Drop Item', icon: PackagePlus },
  { id: 'water', label: 'Add Water', icon: Droplets },
  { id: 'food', label: 'Plant Food', icon: Sprout },
];

const PALETTE_MATERIALS = PLACEABLE_MATERIALS.filter((m) =>
  [
    MaterialId.WOOD,
    MaterialId.TIMBER_PLANK,
    MaterialId.STONE,
    MaterialId.STONE_BRICK,
    MaterialId.SOIL,
    MaterialId.FERTILE_SOIL,
    MaterialId.SAND,
    MaterialId.CLAY,
    MaterialId.IRON_ORE,
    MaterialId.COPPER_ORE,
    MaterialId.COAL,
    MaterialId.QUARTZ,
  ].includes(m.id)
);

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const sceneRef = useRef<MicroverseSceneManager | null>(null);

  const [uiReady, setUiReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [fps, setFps] = useState(60);

  // Simulation reactive UI snapshot (throttled ~4Hz so React never slows down WebGL)
  const [hudTick, setHudTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);
  const [settings, setSettings] = useState<SimulationSettings>(() => loadSavedSettings());

  // Player tools & selection
  const [activeTool, setActiveTool] = useState<PlayerTool>('inspect');
  const [activeMaterialId, setActiveMaterialId] = useState<MaterialId>(MaterialId.WOOD);
  const [selectedInhabitantId, setSelectedInhabitantId] = useState<string | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockInfo | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Main menu & saves
  const [menuOpen, setMenuOpen] = useState(false);
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const refreshSaves = useCallback(async () => {
    const list = await listSaveSlots();
    setSaves(list);
  }, []);

  // Mount WebGL + Simulation Engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const initialSettings = loadSavedSettings();
    const engine = new SimulationEngine('GENESIS-7042', initialSettings);
    engineRef.current = engine;

    const sceneMgr = new MicroverseSceneManager(host, engine, {
      onSelectInhabitant: (id) => {
        setSelectedInhabitantId(id);
        setIsFollowing(false);
        if (id) {
          setSelectedBlock(null);
          setShowDiagnostics(false);
        }
      },
      onSelectBlock: (blk) => {
        setSelectedBlock(blk);
        if (blk) {
          setSelectedInhabitantId(null);
          setShowDiagnostics(false);
        }
      },
      onFpsUpdate: (val) => setFps(val),
      onContextLost: () => setContextLost(true),
    });
    sceneRef.current = sceneMgr;
    setUiReady(true);

    // Automatically restore previous autosave on refresh so player changes & founders persist!
    let cancelled = false;
    (async () => {
      const existingAutosave = await loadWorldFromSlot('autosave');
      if (!cancelled && existingAutosave && engineRef.current && sceneRef.current) {
        engineRef.current.importSaveData(existingAutosave);
        sceneRef.current.rebuildAllVisuals();
        sceneRef.current.applySettings();
        setSettings(engineRef.current.settings);
        setSimSpeed(engineRef.current.simSpeed);
        setPaused(engineRef.current.paused);
        setHudTick((n) => n + 1);
      }
      if (!cancelled) {
        await refreshSaves();
      }
    })();

    // Periodic 4Hz HUD state sync
    const hudTimer = window.setInterval(() => {
      setHudTick((n) => n + 1);
      if (sceneRef.current) {
        setIsFollowing(sceneRef.current.followSelected);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearInterval(hudTimer);
      sceneMgr.dispose();
      sceneRef.current = null;
    };
  }, [refreshSaves]);

  // Auto-save timer
  useEffect(() => {
    if (!settings.autoSaveIntervalSec || settings.autoSaveIntervalSec <= 0) return;
    const ms = settings.autoSaveIntervalSec * 1000;
    const timer = window.setInterval(async () => {
      const eng = engineRef.current;
      if (!eng) return;
      const data = eng.exportSaveData('autosave', 'Autosave');
      const res = await saveWorldToSlot(data);
      eng.saveStatus = res.ok
        ? `Auto-saved (${res.backend}) at ${new Date().toLocaleTimeString()}`
        : `Auto-save failed: ${res.error}`;
      refreshSaves();
    }, ms);
    return () => window.clearInterval(timer);
  }, [settings.autoSaveIntervalSec, refreshSaves]);

  // Keyboard shortcuts (Space: pause, H: toggle dock, Esc: close menu/inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (engineRef.current) {
          engineRef.current.togglePause();
          setPaused(engineRef.current.paused);
        }
      } else if (e.code === 'KeyH') {
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Escape') {
        if (menuOpen) setMenuOpen(false);
        else if (selectedInhabitantId || selectedBlock || showDiagnostics) {
          setSelectedInhabitantId(null);
          setSelectedBlock(null);
          setShowDiagnostics(false);
          if (sceneRef.current) {
            sceneRef.current.selectedInhabitantId = null;
            sceneRef.current.followSelected = false;
          }
        } else {
          setMenuOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, selectedInhabitantId, selectedBlock, showDiagnostics]);

  // Keep SceneManager tool & material synced
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.activeTool = activeTool;
      sceneRef.current.activeMaterialId = activeMaterialId;
    }
  }, [activeTool, activeMaterialId]);

  const handleSpeedChange = (speed: SimSpeed) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setSpeed(speed);
    setPaused(eng.paused);
    if (speed > 0) setSimSpeed(speed);
  };

  const handleSelectFounderFromDock = (id: string) => {
    setSelectedInhabitantId(id);
    setSelectedBlock(null);
    setShowDiagnostics(false);
    setIsFollowing(true);
    sceneRef.current?.focusOnInhabitant(id, true);
  };

  const handleQuickSave = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const data = eng.exportSaveData('autosave', 'Autosave');
    const res = await saveWorldToSlot(data);
    eng.saveStatus = res.ok
      ? `Saved (${res.backend}) at ${new Date().toLocaleTimeString()}`
      : `Save failed: ${res.error}`;
    await refreshSaves();
    showToast(res.ok ? `World saved to ${res.backend}` : `Save failed: ${res.error}`);
  };

  const handleSaveSlot = async (slotId: string, label: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    const data = eng.exportSaveData(slotId, label);
    const res = await saveWorldToSlot(data);
    eng.saveStatus = res.ok ? `Saved "${label}" (${res.backend})` : `Save failed`;
    await refreshSaves();
    setMenuNotice(res.ok ? `Saved to "${label}" (${res.backend}).` : `Save failed: ${res.error}`);
  };

  const handleLoadSlot = async (slotId: string) => {
    const loaded = await loadWorldFromSlot(slotId);
    if (!loaded || !engineRef.current || !sceneRef.current) {
      setMenuNotice('Could not load selected save.');
      return;
    }
    engineRef.current.importSaveData(loaded);
    sceneRef.current.rebuildAllVisuals();
    sceneRef.current.applySettings();
    sceneRef.current.resetCameraToCamp();
    setSettings(engineRef.current.settings);
    setSimSpeed(engineRef.current.simSpeed);
    setPaused(engineRef.current.paused);
    setSelectedInhabitantId(null);
    setSelectedBlock(null);
    setMenuOpen(false);
    setMenuNotice(null);
    setHudTick((n) => n + 1);
    showToast(`Loaded "${loaded.label}" (Day ${loaded.dayCount})`);
  };

  const handleContinueLatest = async () => {
    if (saves.length === 0) return;
    await handleLoadSlot(saves[0].slotId);
  };

  const handleNewGame = async (seed: string) => {
    const eng = engineRef.current;
    const mgr = sceneRef.current;
    if (!eng || !mgr) return;
    eng.resetWithNewSeed(seed);
    mgr.rebuildAllVisuals();
    mgr.resetCameraToCamp();
    // Immediately write fresh autosave so refreshing keeps the new world
    const data = eng.exportSaveData('autosave', 'Autosave');
    await saveWorldToSlot(data);
    await refreshSaves();
    setSelectedInhabitantId(null);
    setSelectedBlock(null);
    setMenuOpen(false);
    setMenuNotice(null);
    setHudTick((n) => n + 1);
    showToast(`Generated new world · Seed ${seed}`);
  };

  const handleDeleteSlot = async (slotId: string) => {
    await deleteSaveSlot(slotId);
    await refreshSaves();
    setMenuNotice('Save slot deleted.');
  };

  const handleUpdateSettings = (next: SimulationSettings) => {
    setSettings(next);
    persistSettings(next);
    if (engineRef.current) {
      engineRef.current.settings = { ...next };
    }
    sceneRef.current?.applySettings();
  };

  // Read live snapshot safely for render
  const eng = engineRef.current;
  const diag: DiagnosticsSnapshot | null = eng ? eng.getDiagnostics() : null;
  const inhabitants = eng?.inhabitants ?? [];
  const selectedInhabitant = selectedInhabitantId
    ? inhabitants.find((a) => a.id === selectedInhabitantId) ?? null
    : null;

  // Keep hudTick referenced so TypeScript doesn't flag unused
  void hudTick;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d1115]">
      {/* Dedicated isolated WebGL canvas host */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1115]/95 p-6 text-center">
          <div className="max-w-sm space-y-3">
            <h2 className="text-base font-semibold text-white">Graphics Context Interrupted</h2>
            <p className="text-xs text-slate-400">
              WebGL context was lost by the browser. Reload the page to restore the 3D world from your latest autosave.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-md bg-emerald-600 text-white text-xs font-medium"
            >
              Reload World
            </button>
          </div>
        </div>
      )}

      {/* Top Minimal HUD Bar */}
      {uiReady && eng && diag && (
        <header className="pointer-events-none fixed top-0 inset-x-0 z-20 p-3 flex flex-wrap items-center justify-between gap-2">
          {/* World & Population Summary (Zero-Pill clean unboxed metadata) */}
          <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#11161be6] border border-white/12 text-xs">
            <span className="font-semibold tracking-tight text-white whitespace-nowrap">
              MICROVERSE MK2
            </span>
            <span className="text-white/20" aria-hidden="true">|</span>
            <div className="flex items-center gap-2 text-slate-300 font-mono-num whitespace-nowrap">
              <span>Day {eng.dayCount}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>{formatTimeOfDay(eng.timeOfDay)}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-sans text-slate-300">{getDayPhaseLabel(eng.timeOfDay)}</span>
            </div>
            <span className="hidden sm:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden sm:flex items-center gap-2 text-slate-300 font-mono-num whitespace-nowrap">
              <span>Pop {diag.livingInhabitants}/{diag.totalInhabitants}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Wood {diag.stockpileResources.wood}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Stone {diag.stockpileResources.stone}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Food {diag.stockpileResources.food}</span>
            </div>
            <span className="hidden lg:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden lg:flex items-center gap-2 text-slate-400 font-mono-num whitespace-nowrap">
              <span>Seed {eng.world.seed}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Shelter {diag.shelterProgress.built}/{diag.shelterProgress.total}</span>
            </div>
          </div>

          {/* Right Controls: Simulation Speed + Diagnostics + Menu */}
          <div className="pointer-events-auto flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#11161be6] border border-white/12">
            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              <button
                onClick={() => {
                  eng.togglePause();
                  setPaused(eng.paused);
                }}
                aria-label={paused ? 'Play simulation' : 'Pause simulation'}
                className={`p-1.5 rounded transition-colors ${
                  paused
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              {([0.5, 1, 2, 4] as SimSpeed[]).map((spd) => (
                <button
                  key={spd}
                  onClick={() => handleSpeedChange(spd)}
                  className={`px-2 py-1 rounded text-xs font-mono-num transition-colors whitespace-nowrap ${
                    !paused && simSpeed === spd
                      ? 'bg-emerald-600 text-white font-medium'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setShowDiagnostics((v) => !v);
                if (!showDiagnostics) {
                  setSelectedInhabitantId(null);
                  setSelectedBlock(null);
                }
              }}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                showDiagnostics
                  ? 'bg-white/16 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Diagnostics</span>
            </button>

            <button
              onClick={() => {
                refreshSaves();
                setMenuNotice(null);
                setMenuOpen(true);
              }}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-white/10 hover:bg-white/16 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Menu className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
          </div>
        </header>
      )}

      {/* Contextual Inspector (Appears cleanly in top-right below HUD only when actively inspecting) */}
      {uiReady && eng && diag && (selectedInhabitant || selectedBlock || showDiagnostics) && (
        <aside className="fixed top-16 right-3 z-30">
          {selectedInhabitant && (
            <InhabitantInspector
              inhabitant={selectedInhabitant}
              allInhabitants={inhabitants}
              isFollowing={isFollowing}
              onToggleFollow={() => {
                const next = !isFollowing;
                setIsFollowing(next);
                if (sceneRef.current) {
                  sceneRef.current.followSelected = next;
                  if (next) sceneRef.current.focusOnInhabitant(selectedInhabitant.id, true);
                }
              }}
              onClose={() => {
                setSelectedInhabitantId(null);
                setIsFollowing(false);
                if (sceneRef.current) {
                  sceneRef.current.selectedInhabitantId = null;
                  sceneRef.current.followSelected = false;
                }
              }}
            />
          )}

          {!selectedInhabitant && selectedBlock && (
            <MaterialInspector
              block={selectedBlock}
              stockpile={eng.stockpiles[0] ?? null}
              onClose={() => setSelectedBlock(null)}
            />
          )}

          {!selectedInhabitant && !selectedBlock && showDiagnostics && (
            <DiagnosticsPanel
              fps={fps}
              isSoftwareGl={sceneRef.current?.isSoftwareGl ?? false}
              diagnostics={diag}
              onRunSelfTests={() => eng.runAcceptanceSelfTests()}
              onClose={() => setShowDiagnostics(false)}
            />
          )}
        </aside>
      )}

      {/* Transient Toast Notice */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#11161bf2] border border-emerald-500/35 text-xs text-emerald-200 shadow-lg">
          {toast}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      {uiReady && eng && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(940px,95vw)] transition-transform duration-200 ${
            dockCollapsed ? 'bottom-0 translate-y-[calc(100%-32px)]' : 'bottom-3 translate-y-0'
          }`}
        >
          {/* Collapse / Expand Handle */}
          <button
            onClick={() => setDockCollapsed((c) => !c)}
            className="px-3.5 py-1 rounded-t-md bg-[#11161be6] border border-b-0 border-white/12 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
          </button>

          {/* Dock Panel */}
          <div className="w-full px-3 py-2.5 rounded-lg bg-[#11161be8] border border-white/12 shadow-2xl space-y-2">
            {/* Row 1: God-Mode Tools + Camera Camp + Quick Save */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                {TOOL_BUTTONS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setActiveTool(t.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white/5 text-slate-300 hover:bg-white/12 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => sceneRef.current?.resetCameraToCamp()}
                  title="Center camera on founding settlement"
                  className="px-2.5 py-1.5 rounded-md bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Camp</span>
                </button>
                <button
                  onClick={handleQuickSave}
                  title="Quick save to IndexedDB"
                  className="px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/16 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>

            {/* Row 2: Material Selector (only when placing or dropping) OR Quick 6-Founder Strip */}
            {(activeTool === 'place' || activeTool === 'drop') ? (
              <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] text-slate-400 pr-1 whitespace-nowrap shrink-0">
                  Material:
                </span>
                {PALETTE_MATERIALS.map((mat) => (
                  <button
                    key={mat.id}
                    onClick={() => setActiveMaterialId(mat.id)}
                    className={`px-2.5 py-1 rounded text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      activeMaterialId === mat.id
                        ? 'bg-white/18 text-white border border-white/30'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs border border-white/20 shrink-0"
                      style={{ backgroundColor: mat.visual.hex }}
                    />
                    <span>{mat.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] text-slate-400 pr-1 whitespace-nowrap shrink-0">
                  Founders:
                </span>
                {inhabitants.map((agent) => {
                  const selected = selectedInhabitantId === agent.id;
                  const alert = agent.hunger > 75 || agent.hydration < 25 || agent.health < 50;
                  return (
                    <button
                      key={agent.id}
                      onClick={() => handleSelectFounderFromDock(agent.id)}
                      className={`px-2.5 py-1 rounded text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/45'
                          : 'bg-white/5 text-slate-200 hover:bg-white/12 border border-transparent'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: agent.appearance.tunicHex }}
                      />
                      <span>{agent.name.split(' ')[0]}</span>
                      <span className={`text-[11px] font-mono-num ${alert ? 'text-amber-400' : 'text-slate-400'}`}>
                        {agent.currentAction.toLowerCase()}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Menu Modal */}
      {eng && (
        <MainMenuModal
          isOpen={menuOpen}
          currentSeed={eng.world.seed}
          saves={saves}
          settings={settings}
          statusMessage={menuNotice}
          onClose={() => setMenuOpen(false)}
          onContinue={handleContinueLatest}
          onNewGame={handleNewGame}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </div>
  );
}
