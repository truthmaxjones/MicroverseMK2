import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Gift,
  GitFork,
  Map,
  Menu,
  Pause,
  Play,
  Save,
} from 'lucide-react';
import {
  SimulationEngine,
  SimSpeed,
  DiagnosticsSnapshot,
  CarePackageResult,
  formatTimeOfDay,
  getDayPhaseLabel,
} from './simulation/engine';
import { MaterialId } from './simulation/materials';
import { CURRENCY_SYMBOL } from './simulation/economy';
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
  SelectedBlockInfo,
} from './rendering/sceneManager';
import { InhabitantInspector } from './components/InhabitantInspector';
import { MaterialInspector } from './components/MaterialInspector';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { MainMenuModal } from './components/MainMenuModal';
import { CivilizationAtlas, AtlasTab } from './components/CivilizationAtlas';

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

  // Observer inspection, Civilization Atlas & territory overlay
  const [selectedInhabitantId, setSelectedInhabitantId] = useState<string | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockInfo | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showTerritories, setShowTerritories] = useState(true);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [atlasTab, setAtlasTab] = useState<AtlasTab>('population');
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
    }, 3000);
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
    sceneMgr.setShowTerritories(true);
    setUiReady(true);

    // Automatically restore previous autosave on refresh (with Genesis v1 -> v2 migration!)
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

  // Keyboard shortcuts (Space: pause, H: toggle dock, A: toggle atlas, Esc: close modals/inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (engineRef.current) {
          engineRef.current.togglePause();
          setPaused(engineRef.current.paused);
        }
      } else if (e.code === 'KeyH') {
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Escape') {
        if (atlasOpen) setAtlasOpen(false);
        else if (menuOpen) setMenuOpen(false);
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
  }, [atlasOpen, menuOpen, selectedInhabitantId, selectedBlock, showDiagnostics]);

  const handleSpeedChange = (speed: SimSpeed) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setSpeed(speed);
    setPaused(eng.paused);
    if (speed > 0) setSimSpeed(speed);
  };

  const openAtlas = (tab: AtlasTab) => {
    setAtlasTab(tab);
    setAtlasOpen(true);
  };

  const handleToggleTerritories = () => {
    const next = !showTerritories;
    setShowTerritories(next);
    sceneRef.current?.setShowTerritories(next);
  };

  const handleFocusInhabitant = (id: string) => {
    setSelectedInhabitantId(id);
    setSelectedBlock(null);
    setShowDiagnostics(false);
    setAtlasOpen(false);
    const agent = engineRef.current?.inhabitants.find((a) => a.id === id);
    if (agent?.alive) {
      setIsFollowing(true);
      sceneRef.current?.focusOnInhabitant(id, true);
    } else {
      setIsFollowing(false);
    }
  };

  const handleFocusHousehold = (hhId: string) => {
    setAtlasOpen(false);
    sceneRef.current?.focusOnHousehold(hhId);
  };

  const handleFocusClan = (clanId: string) => {
    setAtlasOpen(false);
    sceneRef.current?.focusOnClan(clanId);
  };

  const handleFocusPoint = (x: number, y: number, z: number) => {
    setAtlasOpen(false);
    sceneRef.current?.focusOnWorldPoint(x, y, z);
  };

  const handleDeliverCarePackage = (
    clanId: string | null,
    items: Array<{ materialId: MaterialId; quantity: number }>
  ): CarePackageResult => {
    const eng = engineRef.current;
    if (!eng) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel: '', reason: 'Engine not initialized.' };
    }
    const res = eng.deliverCarePackage(clanId, items);
    if (res.delivered) {
      setHudTick((n) => n + 1);
      showToast(`Care package (${res.totalItemsAdded} items) delivered to ${res.recipientLabel}`);
    }
    return res;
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
    setAtlasOpen(false);
    setMenuNotice(null);
    setHudTick((n) => n + 1);
    showToast(`Loaded "${loaded.label}" (Yr ${engineRef.current.getYear()} · Day ${loaded.dayCount})`);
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
    const data = eng.exportSaveData('autosave', 'Autosave');
    await saveWorldToSlot(data);
    await refreshSaves();
    setSelectedInhabitantId(null);
    setSelectedBlock(null);
    setMenuOpen(false);
    setAtlasOpen(false);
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
  const livingInhabitants = inhabitants.filter((a) => a.alive);
  const selectedInhabitant = selectedInhabitantId
    ? inhabitants.find((a) => a.id === selectedInhabitantId) ?? null
    : null;
  const selectedHousehold =
    selectedInhabitant && eng ? eng.society.getHousehold(selectedInhabitant.householdId) ?? null : null;
  const selectedClan =
    selectedInhabitant && eng ? eng.society.getClan(selectedInhabitant.clanId) ?? null : null;

  const selectedProperty =
    selectedBlock && eng
      ? eng.housing.findPropertyAtVoxel(selectedBlock.x, selectedBlock.y, selectedBlock.z) ?? null
      : null;
  const selectedPropertyOwner =
    selectedProperty && selectedProperty.ownerHouseholdId && eng
      ? eng.society.getHousehold(selectedProperty.ownerHouseholdId)?.name ?? null
      : null;
  const selectedPropertyOccupants =
    selectedProperty && eng
      ? selectedProperty.occupantHouseholdIds
          .map((hid) => eng.society.getHousehold(hid)?.name)
          .filter((n): n is string => Boolean(n))
      : [];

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
          {/* World & Civilization Summary (Zero-Pill clean unboxed metadata) */}
          <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#11161be6] border border-white/12 text-xs">
            <span className="font-semibold tracking-tight text-white whitespace-nowrap">
              MICROVERSE MK2
            </span>
            <span className="text-white/20" aria-hidden="true">|</span>
            <div className="flex items-center gap-2 text-slate-300 font-mono-num whitespace-nowrap">
              <span>Yr {eng.getYear()}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Day {eng.dayCount}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>{formatTimeOfDay(eng.timeOfDay)}</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span className="hidden sm:inline font-sans text-slate-300">
                {getDayPhaseLabel(eng.timeOfDay)}
              </span>
            </div>
            <span className="hidden md:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden md:flex items-center gap-2 text-slate-300 font-mono-num whitespace-nowrap">
              <span>Pop {diag.livingInhabitants}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Homes {diag.propertiesCount}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Clans {diag.clansCount}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-amber-300">
                {Math.round(diag.totalCurrencySupply)} {CURRENCY_SYMBOL}
              </span>
            </div>
            <span className="hidden xl:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden xl:flex items-center gap-2 text-slate-400 font-mono-num whitespace-nowrap">
              <span>Seed {eng.world.seed}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Markets {diag.marketsCount}</span>
            </div>
          </div>

          {/* Right Controls: Simulation Speed + Atlas + Diagnostics + Menu */}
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
              {([0.5, 1, 2, 4, 8] as SimSpeed[]).map((spd) => (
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
              onClick={() => openAtlas('population')}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/30 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Atlas</span>
            </button>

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
              <span className="hidden lg:inline">Diagnostics</span>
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
              household={selectedHousehold}
              clan={selectedClan}
              isFollowing={isFollowing}
              onToggleFollow={() => {
                const next = !isFollowing;
                setIsFollowing(next);
                if (sceneRef.current) {
                  sceneRef.current.followSelected = next;
                  if (next) sceneRef.current.focusOnInhabitant(selectedInhabitant.id, true);
                }
              }}
              onSelectInhabitant={handleFocusInhabitant}
              onOpenGenealogy={() => openAtlas('genealogy')}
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
              property={selectedProperty}
              ownerHouseholdName={selectedPropertyOwner}
              occupantNames={selectedPropertyOccupants}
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

      {/* Unified Collapsible Bottom Observer & Benefactor Dock */}
      {uiReady && eng && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(960px,95vw)] transition-transform duration-200 ${
            dockCollapsed ? 'bottom-0 translate-y-[calc(100%-32px)]' : 'bottom-3 translate-y-0'
          }`}
        >
          {/* Collapse / Expand Handle */}
          <button
            onClick={() => setDockCollapsed((c) => !c)}
            className="px-3.5 py-1 rounded-t-md bg-[#11161be6] border border-b-0 border-white/12 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? 'Show Observer Bar' : 'Hide Observer Bar'}
          </button>

          {/* Dock Panel */}
          <div className="w-full px-3 py-2.5 rounded-lg bg-[#11161be8] border border-white/12 shadow-2xl space-y-2">
            {/* Row 1: Observer Navigation, Atlas Shortcuts, Territory Overlay & Benefactor Care Package */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <button
                  onClick={() => openAtlas('population')}
                  className="px-2.5 py-1.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Civilization Atlas</span>
                </button>
                <button
                  onClick={() => openAtlas('genealogy')}
                  className="px-2.5 py-1.5 rounded-md bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span>Genealogy</span>
                </button>
                <button
                  onClick={handleToggleTerritories}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showTerritories
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-400/35'
                      : 'bg-white/6 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  <Map className="w-3.5 h-3.5" />
                  <span>Territories</span>
                </button>
                <button
                  onClick={() => openAtlas('clans')}
                  title="Send a benefactor care package to an emergent clan or settlement"
                  className="px-2.5 py-1.5 rounded-md bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/30 text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>Care Package</span>
                </button>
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

            {/* Row 2: Scrollable Living Residents Strip */}
            <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[11px] text-slate-400 pr-1 whitespace-nowrap shrink-0 font-mono-num">
                Living ({livingInhabitants.length}):
              </span>
              {livingInhabitants.map((agent) => {
                const selected = selectedInhabitantId === agent.id;
                const alert = agent.hunger > 75 || agent.hydration < 25 || agent.health < 50;
                const stageTag =
                  agent.lifeStage === 'infant'
                    ? 'inf'
                    : agent.lifeStage === 'child'
                    ? 'chd'
                    : agent.lifeStage === 'adolescent'
                    ? 'ado'
                    : agent.currentAction.toLowerCase();
                return (
                  <button
                    key={agent.id}
                    onClick={() => handleFocusInhabitant(agent.id)}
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
                      {stageTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Civilization Atlas Modal */}
      {eng && (
        <CivilizationAtlas
          isOpen={atlasOpen}
          initialTab={atlasTab}
          engine={eng}
          onClose={() => setAtlasOpen(false)}
          onFocusInhabitant={handleFocusInhabitant}
          onFocusHousehold={handleFocusHousehold}
          onFocusClan={handleFocusClan}
          onFocusPoint={handleFocusPoint}
          onDeliverCarePackage={handleDeliverCarePackage}
        />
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
