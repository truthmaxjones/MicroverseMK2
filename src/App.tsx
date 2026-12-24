import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Gamepad2,
  Gift,
  GitFork,
  Globe,
  Map,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Navigation,
  Orbit,
  Pause,
  Play,
  Save,
  ScrollText,
  Trophy,
  X,
} from 'lucide-react';
import {
  SimulationEngine,
  SimSpeed,
  SIM_SPEED_OPTIONS,
  SPEED_YEARS_PER_REAL_HOUR,
  DiagnosticsSnapshot,
  CarePackageResult,
  formatTimeOfDay,
  getDayPhaseLabel,
} from './simulation/engine';
import { MaterialId } from './simulation/materials';
import { CURRENCY_SYMBOL } from './simulation/economy';
import type { HistoryEvent } from './simulation/history';
import { getWishIntervalRealSeconds, WishManagementMode } from './simulation/wishes';
import type { OfflineCatchUpReport } from './simulation/offlineProgression';
import {
  SimulationSettings,
  SaveSlotSummary,
  SavedViewpoint,
  deleteSaveSlot,
  listSaveSlots,
  loadSavedSettings,
  loadSavedViewpoints,
  loadWorldFromSlot,
  persistSavedViewpoints,
  persistSettings,
  saveWorldToSlot,
} from './simulation/persistence';
import {
  CameraMode,
  MicroverseSceneManager,
  OverviewClanMarker,
  RenderTelemetrySnapshot,
  SelectedBlockInfo,
} from './rendering/sceneManager';
import type { QualityPresetId } from './simulation/performanceManager';
import type { SimulationQualityMode } from './simulation/simulationTiers';
import { InhabitantInspector } from './components/InhabitantInspector';
import { MaterialInspector } from './components/MaterialInspector';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { MainMenuModal } from './components/MainMenuModal';
import { CivilizationAtlas, AtlasTab } from './components/CivilizationAtlas';
import { LaunchDisplayOverlay, PortraitLockOverlay } from './components/LaunchDisplayOverlay';
import { MobileTouchControls } from './components/MobileTouchControls';
import { StrategicOverviewOverlay } from './components/StrategicOverviewOverlay';
import { ViewpointsPopover } from './components/ViewpointsPopover';
import { WishCouncilModal } from './components/WishCouncilModal';
import { GamesSpectatorOverlay } from './components/GamesSpectatorOverlay';
import { EventsCenterModal } from './components/EventsCenterModal';
import { OfflineCatchUpModal } from './components/OfflineCatchUpModal';
import {
  enterFullscreenLandscape,
  exitAppFullscreen,
  isFullscreenActive,
  isPortraitViewport,
  unlockScreenOrientation,
} from './utils/fullscreenLandscape';

const DEFAULT_TELEMETRY: RenderTelemetrySnapshot = {
  fps: 60,
  frameTimeMsP50: 16.7,
  frameTimeMsP95: 16.7,
  frameTimeMsP99: 16.7,
  lastChunkMeshMs: 0,
  visibleChunks: 0,
  culledChunks: 0,
  visibleArticulatedPeople: 0,
  visibleInstancedPeople: 0,
  visibleTotalPeople: 0,
  totalSimulatedPeople: 12,
  culledPeople: 0,
  heapUsedMb: null,
  activeQualityTier: 'high',
  requestedQualityPreset: 'auto',
  cameraGeoLabel: '',
  earthTiles: null,
  moonTiles: null,
  drawCalls: 0,
  renderedTriangles: 0,
  geometryCount: 0,
  textureCount: 0,
};

interface EventNotice {
  id: string;
  title: string;
  category: string;
  agentId?: string;
  clanId?: string;
  location?: { x: number; y: number; z: number };
}

export default function App() {
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const sceneRef = useRef<MicroverseSceneManager | null>(null);

  const [launchDismissed, setLaunchDismissed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const [landscapeLocked, setLandscapeLocked] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() => isPortraitViewport());

  const [uiReady, setUiReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const contextLostRef = useRef(false);
  const [fps, setFps] = useState(60);
  const [telemetry, setTelemetry] = useState<RenderTelemetrySnapshot>(DEFAULT_TELEMETRY);

  // Simulation reactive UI snapshot (throttled ~4Hz so React never slows down WebGL)
  const [hudTick, setHudTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);
  const [settings, setSettings] = useState<SimulationSettings>(() => loadSavedSettings());

  // Camera modes, Strategic Overview, Saved Viewpoints & Mobile Touch Controls
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [freeFlyLookActive, setFreeFlyLookActive] = useState(false);
  const [overviewMarkers, setOverviewMarkers] = useState<OverviewClanMarker[]>([]);
  const [viewpoints, setViewpoints] = useState<SavedViewpoint[]>([]);
  const [showViewpoints, setShowViewpoints] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );

  // Deduplicated civilization event notifications
  const [eventNotices, setEventNotices] = useState<EventNotice[]>([]);
  const lastSeenHistoryIdRef = useRef<string | null>(null);

  // Observer inspection, Civilization Atlas & territory overlay
  const [selectedInhabitantId, setSelectedInhabitantId] = useState<string | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockInfo | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showTerritories, setShowTerritories] = useState(true);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [atlasTab, setAtlasTab] = useState<AtlasTab>('population');
  const [wishCouncilOpen, setWishCouncilOpen] = useState(false);
  const [eventsCenterOpen, setEventsCenterOpen] = useState(false);
  const [offlineReport, setOfflineReport] = useState<OfflineCatchUpReport | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [newsFeedOpen, setNewsFeedOpen] = useState(false);
  const [autoFocusLandmarks, setAutoFocusLandmarks] = useState(false);
  const autoFocusLandmarksRef = useRef(false);
  useEffect(() => {
    autoFocusLandmarksRef.current = autoFocusLandmarks;
  }, [autoFocusLandmarks]);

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

  const seedHistoryCursor = useCallback((events: HistoryEvent[]) => {
    lastSeenHistoryIdRef.current = events.length > 0 ? events[events.length - 1].id : null;
    setEventNotices([]);
  }, []);

  // Mount WebGL + Simulation Engine once (check autosave FIRST to avoid double world generation & GPU OOM spikes)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let cancelled = false;
    let mountedSceneMgr: MicroverseSceneManager | null = null;
    let hudTimer: number | null = null;

    const loadAutosaveWithTimeout = async () => {
      try {
        return await Promise.race([
          loadWorldFromSlot('autosave'),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
        ]);
      } catch {
        return null;
      }
    };

    (async () => {
      try {
        const initialSettings = loadSavedSettings();
        const existingAutosave = await loadAutosaveWithTimeout();
        if (cancelled) return;

        let engine: SimulationEngine;
        let startupOfflineReport: OfflineCatchUpReport | null = null;
        if (existingAutosave) {
          engine = new SimulationEngine(existingAutosave.worldSeed || 'GENESIS-7042', initialSettings, {
            skipInitialWorld: true,
          });
          try {
            engine.importSaveData(existingAutosave);
            if (engine.settings.offlineProgressionEnabled) {
              const savedMs =
                existingAutosave.lastSimulationTimestampMs ?? Date.parse(existingAutosave.savedAtIso);
              if (Number.isFinite(savedMs)) {
                const elapsedRealSec = Math.max(0, (Date.now() - savedMs) / 1000);
                startupOfflineReport = engine.applyOfflineProgression(elapsedRealSec);
              }
            }
          } catch (restoreErr) {
            console.warn('[MICROVERSE MK2] Autosave restore failed; starting fresh world:', restoreErr);
            engine = new SimulationEngine('GENESIS-7042', initialSettings);
            engine.saveStatus = 'Previous autosave could not be restored; started a fresh world.';
          }
        } else {
          engine = new SimulationEngine('GENESIS-7042', initialSettings);
        }

        if (cancelled) return;
        engineRef.current = engine;
        seedHistoryCursor(engine.history.events);
        setViewpoints(loadSavedViewpoints(engine.world.seed));
        setSettings(engine.settings);
        setSimSpeed(engine.simSpeed);
        setPaused(engine.paused);
        if (startupOfflineReport) {
          setOfflineReport(startupOfflineReport);
        }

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
          onTelemetryUpdate: (snap) => setTelemetry(snap),
          onCameraModeChange: (mode) => {
            setCameraMode(mode);
            if (mode !== 'overview' && mode !== 'orbital_earth') setOverviewMarkers([]);
          },
          onOverviewMarkersUpdate: (markers) => setOverviewMarkers(markers),
          onFreeFlyLookChange: (active) => setFreeFlyLookActive(active),
          onContextLost: () => {
            contextLostRef.current = true;
            setContextLost(true);
          },
          onContextRestored: () => {
            contextLostRef.current = false;
            setContextLost(false);
          },
        });

        if (cancelled) {
          sceneMgr.dispose();
          return;
        }

        mountedSceneMgr = sceneMgr;
        sceneRef.current = sceneMgr;
        sceneMgr.setShowTerritories(true);
        setUiReady(true);
        setHudTick((n) => n + 1);

        // Periodic 4Hz HUD state sync + deduplicated milestone/birth/death/contact notifications
        hudTimer = window.setInterval(() => {
          setHudTick((n) => n + 1);
          if (sceneRef.current) {
            setIsFollowing(sceneRef.current.followSelected);
          }
          const eng = engineRef.current;
          if (eng) {
            const events = eng.history.events;
            if (events.length > 0) {
              const lastSeen = lastSeenHistoryIdRef.current;
              const lastIdx = lastSeen ? events.findIndex((e) => e.id === lastSeen) : events.length - 1;
              const fresh = lastIdx >= 0 ? events.slice(lastIdx + 1) : [];
              if (fresh.length > 0) {
                lastSeenHistoryIdRef.current = events[events.length - 1].id;
                const noteworthy = fresh.filter(
                  (ev) =>
                    ev.category === 'games' ||
                    ev.category === 'ufo' ||
                    ev.category === 'birth' ||
                    ev.category === 'death' ||
                    ev.category === 'wish' ||
                    ev.title.includes('First Contact') ||
                    (ev.landmark &&
                      (ev.category === 'clan' ||
                        ev.category === 'discovery' ||
                        ev.category === 'economy' ||
                        ev.category === 'fire' ||
                        ev.category === 'fauna' ||
                        ev.category === 'agriculture'))
                );
                if (noteworthy.length > 0) {
                  const latest = noteworthy.slice(-2).map((ev) => ({
                    id: ev.id,
                    title: ev.title,
                    category: ev.category,
                    agentId: ev.involvedAgentIds[0],
                    clanId: ev.clanId,
                    location: ev.location,
                  }));
                  setEventNotices((prev) => {
                    const existingIds = new Set(prev.map((p) => p.id));
                    const merged = [...prev, ...latest.filter((l) => !existingIds.has(l.id))];
                    return merged.slice(-2);
                  });
                  for (const item of latest) {
                    window.setTimeout(() => {
                      setEventNotices((prev) => prev.filter((p) => p.id !== item.id));
                    }, 7000);
                  }
                  if (autoFocusLandmarksRef.current && sceneRef.current && !sceneRef.current.followSelected) {
                    const landmarkEv = noteworthy.find(
                      (ev) =>
                        ev.landmark &&
                        ev.location &&
                        Number.isFinite(ev.location.x) &&
                        Number.isFinite(ev.location.y) &&
                        Number.isFinite(ev.location.z)
                    );
                    if (landmarkEv?.location) {
                      sceneRef.current.focusOnWorldPoint(
                        landmarkEv.location.x,
                        landmarkEv.location.y + 1,
                        landmarkEv.location.z
                      );
                    }
                  }
                }
              }
            }
          }
        }, 250);

        try {
          await refreshSaves();
        } catch {
          // Non-fatal if save slot listing fails
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL world.';
          console.error('[MICROVERSE MK2] Startup initialization error:', err);
          setStartupError(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (hudTimer !== null) {
        window.clearInterval(hudTimer);
      }
      if (mountedSceneMgr) {
        mountedSceneMgr.dispose();
        mountedSceneMgr = null;
      }
      sceneRef.current = null;
    };
  }, [refreshSaves, seedHistoryCursor]);

  // Pin selected/inspected inhabitant to Tier 1 ('nearby') full fidelity
  useEffect(() => {
    engineRef.current?.setObservedAgentId(selectedInhabitantId);
  }, [selectedInhabitantId]);

  // Auto-save timer (guarded against context loss and storage errors)
  useEffect(() => {
    if (!settings.autoSaveIntervalSec || settings.autoSaveIntervalSec <= 0) return;
    const ms = settings.autoSaveIntervalSec * 1000;
    const timer = window.setInterval(async () => {
      const eng = engineRef.current;
      if (!eng || contextLostRef.current) return;
      try {
        const data = eng.exportSaveData('autosave', 'Autosave');
        const res = await saveWorldToSlot(data);
        eng.saveStatus = res.ok
          ? `Auto-saved (${res.backend}) at ${new Date().toLocaleTimeString()}`
          : `Auto-save failed: ${res.error}`;
        await refreshSaves();
      } catch (err) {
        eng.saveStatus = `Auto-save skipped: ${err instanceof Error ? err.message : 'storage busy'}`;
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [settings.autoSaveIntervalSec, refreshSaves]);

  // Track fullscreen and viewport orientation changes cleanly
  useEffect(() => {
    const syncViewportState = () => {
      setIsFullscreen(isFullscreenActive());
      setIsPortrait(isPortraitViewport());
    };
    window.addEventListener('resize', syncViewportState);
    window.addEventListener('orientationchange', syncViewportState);
    document.addEventListener('fullscreenchange', syncViewportState);
    document.addEventListener('webkitfullscreenchange', syncViewportState);
    screen.orientation?.addEventListener?.('change', syncViewportState);
    return () => {
      window.removeEventListener('resize', syncViewportState);
      window.removeEventListener('orientationchange', syncViewportState);
      document.removeEventListener('fullscreenchange', syncViewportState);
      document.removeEventListener('webkitfullscreenchange', syncViewportState);
      screen.orientation?.removeEventListener?.('change', syncViewportState);
    };
  }, []);

  // Keyboard shortcuts (Space: pause, H: toggle dock, Esc: close modals/inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!launchDismissed) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space' && cameraMode !== 'freefly') {
        e.preventDefault();
        if (engineRef.current) {
          engineRef.current.togglePause();
          setPaused(engineRef.current.paused);
        }
      } else if (e.code === 'KeyH') {
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Escape') {
        if (freeFlyLookActive && sceneRef.current) {
          sceneRef.current.setFreeFlyLookActive(false);
        } else if (showViewpoints) {
          setShowViewpoints(false);
        } else if (offlineReport) {
          setOfflineReport(null);
        } else if (eventsCenterOpen) {
          setEventsCenterOpen(false);
        } else if (wishCouncilOpen) {
          setWishCouncilOpen(false);
        } else if (atlasOpen) {
          setAtlasOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        } else if (selectedInhabitantId || selectedBlock || showDiagnostics) {
          setSelectedInhabitantId(null);
          setSelectedBlock(null);
          setShowDiagnostics(false);
          if (sceneRef.current) {
            sceneRef.current.selectedInhabitantId = null;
            sceneRef.current.followSelected = false;
          }
        } else if (
          (cameraMode === 'overview' || cameraMode === 'orbital_earth' || cameraMode === 'orbital_moon') &&
          sceneRef.current
        ) {
          sceneRef.current.setCameraMode('orbit');
        } else {
          setMenuOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    launchDismissed,
    cameraMode,
    freeFlyLookActive,
    showViewpoints,
    offlineReport,
    eventsCenterOpen,
    wishCouncilOpen,
    atlasOpen,
    menuOpen,
    selectedInhabitantId,
    selectedBlock,
    showDiagnostics,
  ]);

  const handleLaunchFullscreenLandscape = useCallback(async () => {
    setLandscapeLocked(true);
    setLaunchDismissed(true);
    const res = await enterFullscreenLandscape(appRootRef.current);
    setIsFullscreen(isFullscreenActive());
    setIsPortrait(isPortraitViewport());
    if (res.message) {
      showToast(res.message);
    }
  }, [showToast]);

  const handleLaunchWindowed = useCallback(() => {
    setLandscapeLocked(false);
    unlockScreenOrientation();
    setLaunchDismissed(true);
  }, []);

  const handleToggleFullscreenLandscape = useCallback(async () => {
    if (isFullscreenActive()) {
      setLandscapeLocked(false);
      await exitAppFullscreen();
      setIsFullscreen(false);
      showToast('Exited fullscreen mode.');
    } else {
      setLandscapeLocked(true);
      const res = await enterFullscreenLandscape(appRootRef.current);
      setIsFullscreen(isFullscreenActive());
      setIsPortrait(isPortraitViewport());
      if (res.message) {
        showToast(res.message);
      }
    }
  }, [showToast]);

  const handleUnlockPortrait = useCallback(() => {
    setLandscapeLocked(false);
    unlockScreenOrientation();
    showToast('Portrait mode unlocked.');
  }, [showToast]);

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

  const handleRespondToWish = (wishId: string, decision: 'accepted' | 'declined' | 'ignored') => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      const res = eng.respondToWish(wishId, decision);
      setHudTick((n) => n + 1);
      if (res?.message) {
        showToast(res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected wish transaction error.';
      console.error('[MICROVERSE MK2] Wish response error:', err);
      setHudTick((n) => n + 1);
      showToast(`Wish safely rolled back: ${msg}`);
    }
  };

  const handleRespondAllWishes = (
    decision: 'accepted' | 'declined',
    includeExtraordinary: boolean,
    weekFilter: number | 'all',
    snapshotWishIds?: string[]
  ) => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      const res = eng.respondToAllPendingWishes(decision, includeExtraordinary, weekFilter, snapshotWishIds);
      setHudTick((n) => n + 1);
      showToast(res.summary);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected batch wish error.';
      console.error('[MICROVERSE MK2] Batch wish error:', err);
      setHudTick((n) => n + 1);
      showToast(`Batch wish failed safely: ${msg}`);
      return undefined;
    }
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

  const handleSaveViewpoint = (name: string) => {
    const mgr = sceneRef.current;
    const eng = engineRef.current;
    if (!mgr || !eng) return;
    const vp = mgr.captureCurrentViewpoint(name);
    const next = [vp, ...viewpoints].slice(0, 24);
    setViewpoints(next);
    persistSavedViewpoints(eng.world.seed, next);
    showToast(`Saved viewpoint "${vp.name}"`);
  };

  const handleJumpViewpoint = (vp: SavedViewpoint) => {
    sceneRef.current?.jumpToViewpoint(vp);
    setShowViewpoints(false);
  };

  const handleDeleteViewpoint = (id: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    const next = viewpoints.filter((v) => v.id !== id);
    setViewpoints(next);
    persistSavedViewpoints(eng.world.seed, next);
  };

  const handleReturnPreviousView = () => {
    if (!sceneRef.current?.returnToPreviousViewpoint()) {
      showToast('No previous viewpoint in history.');
    }
    setShowViewpoints(false);
  };

  const handleLoadSlot = async (slotId: string) => {
    try {
      const loaded = await loadWorldFromSlot(slotId);
      if (!loaded || !engineRef.current || !sceneRef.current) {
        setMenuNotice('Could not load selected save.');
        return;
      }
      engineRef.current.importSaveData(loaded);
      let loadedOfflineReport: OfflineCatchUpReport | null = null;
      if (engineRef.current.settings.offlineProgressionEnabled) {
        const savedMs = loaded.lastSimulationTimestampMs ?? Date.parse(loaded.savedAtIso);
        if (Number.isFinite(savedMs)) {
          const elapsedRealSec = Math.max(0, (Date.now() - savedMs) / 1000);
          loadedOfflineReport = engineRef.current.applyOfflineProgression(elapsedRealSec);
        }
      }
      seedHistoryCursor(engineRef.current.history.events);
      setViewpoints(loadSavedViewpoints(engineRef.current.world.seed));
      sceneRef.current.rebuildAllVisuals();
      sceneRef.current.applySettings();
      sceneRef.current.syncLightingAfterReload();
      sceneRef.current.resetCameraToCamp();
      setSettings(engineRef.current.settings);
      setSimSpeed(engineRef.current.simSpeed);
      setPaused(engineRef.current.paused);
      setSelectedInhabitantId(null);
      setSelectedBlock(null);
      setMenuOpen(false);
      setAtlasOpen(false);
      setMenuNotice(null);
      if (loadedOfflineReport) {
        setOfflineReport(loadedOfflineReport);
      }
      setHudTick((n) => n + 1);
      showToast(`Loaded "${loaded.label}" (Yr ${engineRef.current.getYear()} · Day ${engineRef.current.dayCount})`);
    } catch (err) {
      setMenuNotice(`Failed to load save: ${err instanceof Error ? err.message : 'corrupted data'}`);
    }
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
    seedHistoryCursor(eng.history.events);
    setViewpoints(loadSavedViewpoints(eng.world.seed));
    mgr.rebuildAllVisuals();
    mgr.syncLightingAfterReload();
    mgr.resetCameraToCamp();
    const data = eng.exportSaveData('autosave', 'Autosave');
    await saveWorldToSlot(data);
    await refreshSaves();
    setSelectedInhabitantId(null);
    setSelectedBlock(null);
    setMenuOpen(false);
    setAtlasOpen(false);
    setOfflineReport(null);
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
      if (next.simulationQuality) {
        engineRef.current.setSimulationQuality(next.simulationQuality);
      }
      if (next.wishMode) {
        engineRef.current.setWishMode(next.wishMode);
      }
    }
    if (next.qualityPreset) {
      sceneRef.current?.setQualityPreset(next.qualityPreset);
    }
    sceneRef.current?.applySettings();
    setHudTick((n) => n + 1);
  };

  const handleChangeWishMode = (mode: WishManagementMode) => {
    const next: SimulationSettings = { ...settings, wishMode: mode };
    setSettings(next);
    persistSettings(next);
    engineRef.current?.setWishMode(mode);
    setHudTick((n) => n + 1);
    showToast(
      mode === 'manual'
        ? 'Wish Policy: Manual Approval'
        : mode === 'auto_accept'
        ? 'Wish Policy: Auto Accept'
        : 'Wish Policy: Auto Accept with Safeguards'
    );
  };

  const handleWatchGames = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.triggerLiveGamesNow(true);
    sceneRef.current?.focusOnGamesArena();
    setHudTick((n) => n + 1);
  };

  const handleQualityPresetChange = (preset: QualityPresetId) => {
    const next: SimulationSettings = { ...settings, qualityPreset: preset };
    setSettings(next);
    persistSettings(next);
    if (engineRef.current) {
      engineRef.current.settings = { ...next };
    }
    sceneRef.current?.setQualityPreset(preset);
  };

  const handleSimulationQualityChange = (mode: SimulationQualityMode) => {
    const next: SimulationSettings = { ...settings, simulationQuality: mode };
    setSettings(next);
    persistSettings(next);
    engineRef.current?.setSimulationQuality(mode);
    setHudTick((n) => n + 1);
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
    <div ref={appRootRef} className="relative w-full h-full overflow-hidden bg-[#0d1115]">
      {/* Dedicated isolated WebGL canvas host */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {!uiReady && !startupError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d1115] p-6 text-center">
          <div className="space-y-2">
            <div className="text-sm font-semibold tracking-tight text-white">MICROVERSE MK2</div>
            <p className="text-xs text-slate-400">Preparing world terrain and 3D renderer...</p>
          </div>
        </div>
      )}

      {startupError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1115]/95 p-6 text-center">
          <div className="max-w-sm space-y-3 rounded-xl border border-white/12 bg-[#11161b] p-5">
            <h2 className="text-base font-semibold text-white">Unable to Start 3D World</h2>
            <p className="text-xs text-slate-400">{startupError}</p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-md bg-emerald-600 text-white text-xs font-medium"
              >
                Retry
              </button>
              <button
                onClick={async () => {
                  try {
                    await deleteSaveSlot('autosave');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-md bg-white/10 text-slate-200 text-xs font-medium"
              >
                Reset Autosave
              </button>
            </div>
          </div>
        </div>
      )}

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1115]/95 p-6 text-center">
          <div className="max-w-sm space-y-3">
            <h2 className="text-base font-semibold text-white">Graphics Context Interrupted</h2>
            <p className="text-xs text-slate-400">
              WebGL context was temporarily suspended by the browser. Waiting for automatic recovery, or reload to restore from your latest autosave.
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

      {/* Top Strategy-Game HUD Bar */}
      {uiReady && eng && diag && (() => {
        const countdowns = eng.getUpcomingEventCountdowns();
        const pendingWishes = eng.wishes.getPendingCount();
        const liveGames = eng.games.liveSession;
        const activeSpeedYph = SPEED_YEARS_PER_REAL_HOUR[paused ? 0 : simSpeed];
        const nextWishMin = Math.ceil(countdowns.nextWishRealSec / 60);
        return (
        <header className="pointer-events-none fixed top-0 inset-x-0 z-20 p-2.5 sm:p-3 safe-top safe-x flex flex-wrap items-center justify-between gap-2">
          {/* Left: Clean World Date, Key Metrics & Upcoming Event Countdowns */}
          <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#0f151cf2] border border-white/14 text-xs shadow-lg">
            <span className="font-bold tracking-tight text-white whitespace-nowrap">
              MICROVERSE MK2
            </span>
            <span className="text-white/20" aria-hidden="true">|</span>
            <div
              className="flex items-center gap-1.5 text-slate-200 font-mono-num whitespace-nowrap"
              title={(() => {
                const g = eng.getGregorianDate();
                return `Year ${g.year} — ${g.monthName} ${g.dayOfMonth} (${g.weekdayName}) — Day ${g.dayOfYear}/${g.daysInYear}${g.isLeapYear ? ' (Leap Year)' : ''} · ${eng.getSeason()}`;
              })()}
            >
              <span className="font-semibold text-white">Yr {eng.getYear()}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                {eng.getMonthName().slice(0, 3)} {eng.getDayOfMonth()}
              </span>
              <span aria-hidden="true" className="hidden lg:inline text-slate-500">·</span>
              <span className="hidden lg:inline font-sans text-slate-300">
                {eng.getGregorianDate().weekdayName.slice(0, 3)}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span className="hidden sm:inline font-sans text-emerald-300">{eng.getSeason()}</span>
              <span aria-hidden="true" className="hidden 2xl:inline text-slate-500">·</span>
              <span className="hidden 2xl:inline text-slate-400">
                {formatTimeOfDay(eng.timeOfDay)} {getDayPhaseLabel(eng.timeOfDay)}
              </span>
            </div>
            <span className="hidden md:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden md:flex items-center gap-2.5 text-slate-300 font-mono-num whitespace-nowrap">
              <span>Pop <strong className="text-white">{diag.livingInhabitants}</strong></span>
              <span>Clans <strong className="text-white">{diag.clansCount}</strong></span>
              <span>Food <strong className="text-emerald-300">{diag.stockpileResources.food}</strong></span>
              <span className="text-amber-300">
                {Math.round(diag.totalCurrencySupply)} {CURRENCY_SYMBOL}
              </span>
            </div>
            <span className="hidden xl:inline text-white/20" aria-hidden="true">|</span>
            <div className="hidden xl:flex items-center gap-2.5 text-[11px] font-mono-num whitespace-nowrap text-slate-400">
              <span title={`Wish cadence at ${simSpeed}×: ${Math.round(getWishIntervalRealSeconds(simSpeed) / 60)}m`}>
                Wish {paused ? 'Paused' : `${nextWishMin}m`}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className={liveGames ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                {liveGames ? 'Games LIVE' : `Games ${countdowns.nextGamesDays}d`}
              </span>
            </div>
          </div>

          {/* Right: Authoritative 1x..5x Speed (1-12 yr/hr) + Events, Games, Wishes, Atlas, Perf & Menu */}
          <div className="pointer-events-auto flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#0f151cf2] border border-white/14 shadow-lg">
            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              <button
                onClick={() => {
                  eng.togglePause();
                  setPaused(eng.paused);
                }}
                aria-label={paused ? 'Play simulation' : 'Pause simulation'}
                title={paused ? 'Resume simulation (Space)' : 'Pause simulation (Space)'}
                className={`p-2 rounded transition-colors cursor-pointer ${
                  paused
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              {SIM_SPEED_OPTIONS.map((spd) => {
                const yph = SPEED_YEARS_PER_REAL_HOUR[spd];
                const wishMin = Math.round(getWishIntervalRealSeconds(spd) / 60);
                return (
                  <button
                    key={spd}
                    onClick={() => handleSpeedChange(spd)}
                    title={`${spd}× speed (${yph} sim ${yph === 1 ? 'year' : 'years'}/real hour · Wishes every ${wishMin}m)`}
                    className={`px-2 py-1.5 rounded text-xs font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                      !paused && simSpeed === spd
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {spd}×
                  </button>
                );
              })}
              <span
                className={`hidden lg:inline pl-1.5 text-[11px] font-mono-num whitespace-nowrap ${
                  !paused && diag.clockDiagnostics?.fallingBehind ? 'text-amber-300' : 'text-slate-400'
                }`}
                title={`Target ${activeSpeedYph} sim yr/hr · Measured ${diag.clockDiagnostics?.measuredYearsPerHour.toFixed(2) ?? activeSpeedYph} yr/hr (${diag.clockDiagnostics?.rateAchievementPct ?? 100}%)`}
              >
                {paused
                  ? '0 yr/h'
                  : diag.clockDiagnostics?.fallingBehind
                  ? `${diag.clockDiagnostics.measuredYearsPerHour.toFixed(1)}/${activeSpeedYph} yr/h`
                  : `${activeSpeedYph} yr/h`}
              </span>
            </div>

            <button
              onClick={() => setEventsCenterOpen(true)}
              title="Open Unified Events Center (Wishes, Grand Games, UFO Landings, Births & Deaths, Discoveries)"
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-white/6 hover:bg-white/12 text-slate-200 border border-white/10 flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-sky-300" />
              <span className="hidden sm:inline">Events</span>
            </button>

            <button
              onClick={() => {
                if (liveGames) {
                  eng.games.setSpectatorModeActive(true);
                  sceneRef.current?.focusOnGamesArena();
                } else {
                  openAtlas('games');
                }
              }}
              title={liveGames ? 'Spectate Live Grand Civilization Games' : `Grand Civilization Games (${countdowns.nextGamesDays}d until Year ${countdowns.nextGamesYear})`}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap border cursor-pointer ${
                liveGames
                  ? 'bg-amber-500 hover:bg-amber-400 text-[#0e1319] border-amber-300 font-bold'
                  : 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              }`}
            >
              <Trophy className={`w-3.5 h-3.5 ${liveGames ? 'text-[#0e1319]' : 'text-amber-300'}`} />
              <span className="hidden md:inline">{liveGames ? 'Live Games' : 'Games'}</span>
            </button>

            <button
              onClick={() => setWishCouncilOpen(true)}
              title={`Six-Clan Wish Council (${pendingWishes} pending · Mode: ${eng.wishes.mode})`}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap border cursor-pointer ${
                pendingWishes > 0
                  ? 'bg-amber-500/22 hover:bg-amber-500/32 text-amber-200 border-amber-400/45'
                  : 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>Wishes</span>
              {pendingWishes > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#10151b] font-mono-num text-[10px] font-bold leading-none">
                  {pendingWishes}
                </span>
              )}
            </button>

            <button
              onClick={() => openAtlas('population')}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/30 flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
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
              title="Performance & Simulation Diagnostics"
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                showDiagnostics
                  ? 'bg-white/16 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Perf</span>
            </button>

            <button
              onClick={handleToggleFullscreenLandscape}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen landscape'}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen landscape'}
              className={`p-2 rounded text-xs font-medium flex items-center transition-colors whitespace-nowrap cursor-pointer ${
                isFullscreen
                  ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/35'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => {
                refreshSaves();
                setMenuNotice(null);
                setMenuOpen(true);
              }}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-white/10 hover:bg-white/16 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Menu className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
          </div>
        </header>
        );
      })()}

      {/* Contextual Inspector (Appears cleanly in top-right below HUD only when actively inspecting) */}
      {uiReady && eng && diag && (selectedInhabitant || selectedBlock || showDiagnostics) && (
        <aside className="fixed top-16 right-3 z-30">
          {selectedInhabitant && (
            <InhabitantInspector
              inhabitant={selectedInhabitant}
              allInhabitants={inhabitants}
              household={selectedHousehold}
              clan={selectedClan}
              knowledgeIds={eng.knowledge.getIndividualKnowledge(selectedInhabitant.id)}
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
              stockpile={
                eng.stockpiles.find(
                  (s) =>
                    s.position.x === selectedBlock.x &&
                    s.position.y === selectedBlock.y &&
                    s.position.z === selectedBlock.z
                ) ??
                eng.stockpiles[0] ??
                null
              }
              property={selectedProperty}
              ownerHouseholdName={selectedPropertyOwner}
              occupantNames={selectedPropertyOccupants}
              onClose={() => setSelectedBlock(null)}
            />
          )}

          {!selectedInhabitant && !selectedBlock && showDiagnostics && (
            <DiagnosticsPanel
              fps={fps}
              telemetry={telemetry}
              isSoftwareGl={sceneRef.current?.isSoftwareGl ?? false}
              diagnostics={diag}
              onQualityPresetChange={handleQualityPresetChange}
              onSimulationQualityChange={handleSimulationQualityChange}
              onFocusClan={handleFocusClan}
              onRunSelfTests={() => eng.runAcceptanceSelfTests()}
              onClose={() => setShowDiagnostics(false)}
            />
          )}
        </aside>
      )}

      {/* Strategic Overview & Earth 1:1000 Globe 2D Clan Markers & Controls */}
      {uiReady && eng && (cameraMode === 'overview' || cameraMode === 'orbital_earth') && (
        <StrategicOverviewOverlay
          mode={cameraMode}
          markers={overviewMarkers}
          hasPreviousView={sceneRef.current?.hasPreviousViewpoint() ?? false}
          onSelectClan={handleFocusClan}
          onReturnPrevious={handleReturnPreviousView}
          onExitOverview={() => sceneRef.current?.setCameraMode('orbit')}
        />
      )}

      {/* Lunar Orbit Compact Info Banner */}
      {uiReady && eng && diag && cameraMode === 'orbital_moon' && (
        <div className="fixed top-16 left-3 z-20 safe-x max-w-[300px] p-3 rounded-lg bg-[#11161be8] border border-white/14 shadow-2xl space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-white font-semibold">
              <Moon className="w-3.5 h-3.5 text-slate-300" />
              <span>Moon Orbit (1:1000)</span>
            </div>
            <span className="text-[10px] font-mono-num text-slate-400">
              Ø3,474.8 m · 1.62 m/s²
            </span>
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            Airless natural lunar body positioned at exact 1:1000 orbital separation ({Math.round(diag.planetary.moonDistanceNowM).toLocaleString()} m from Earth). No inhabitants or artificial structures exist here.
          </p>
          <div className="flex items-center gap-1.5 pt-1">
            <button
              onClick={() => sceneRef.current?.setCameraMode('orbital_earth')}
              className="flex-1 px-2.5 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 text-emerald-200 font-medium text-[11px] transition-colors whitespace-nowrap"
            >
              View Earth Globe
            </button>
            <button
              onClick={() => sceneRef.current?.setCameraMode('orbit')}
              className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/16 text-slate-200 font-medium text-[11px] transition-colors whitespace-nowrap"
            >
              Return to Ground
            </button>
          </div>
        </div>
      )}

      {/* Free-Flight Contextual Control Hint */}
      {uiReady && cameraMode === 'freefly' && (
        <div className="fixed top-16 left-3 z-20 safe-x px-3 py-1.5 rounded-lg bg-[#11161be8] border border-white/14 text-[11px] text-slate-200 flex items-center gap-2.5 shadow-lg">
          <span className="font-medium text-emerald-300">Free-Flight</span>
          <span className="text-slate-400 hidden sm:inline">WASD move · Q/E down/up · Shift boost · Drag look</span>
          <button
            onClick={() => sceneRef.current?.setFreeFlyLookActive(!freeFlyLookActive)}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
              freeFlyLookActive
                ? 'bg-emerald-600 text-white'
                : 'bg-white/10 hover:bg-white/16 text-slate-200'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>{freeFlyLookActive ? 'Look Active (Esc)' : 'Mouse Look'}</span>
          </button>
        </div>
      )}

      {/* Deduplicated Civilization Event Notices (Births, Deaths, First Contact, Landmarks) */}
      {uiReady && eventNotices.length > 0 && cameraMode !== 'overview' && (
        <div className="fixed top-28 left-3 z-20 safe-x flex flex-col gap-1.5 max-w-[290px]">
          {eventNotices.map((n) => (
            <div
              key={n.id}
              className="px-3 py-2 rounded-lg bg-[#11161bf0] border border-white/14 shadow-xl flex items-center justify-between gap-2 text-xs"
            >
              <button
                onClick={() => {
                  if (n.agentId) handleFocusInhabitant(n.agentId);
                  else if (n.clanId) handleFocusClan(n.clanId);
                  else if (n.location) handleFocusPoint(n.location.x, n.location.y, n.location.z);
                  setEventNotices((prev) => prev.filter((p) => p.id !== n.id));
                }}
                className="text-left min-w-0 flex-1 hover:text-emerald-300 transition-colors"
              >
                <div className="text-[10px] uppercase tracking-wide text-slate-400">{n.category}</div>
                <div className="font-medium text-slate-100 truncate">{n.title}</div>
              </button>
              <button
                onClick={() => setEventNotices((prev) => prev.filter((p) => p.id !== n.id))}
                aria-label="Dismiss notification"
                className="p-1 text-slate-500 hover:text-white shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Mobile & Touch Flight/Orbit Controls */}
      {uiReady && launchDismissed && (
        <MobileTouchControls
          visible={showTouchControls}
          cameraMode={cameraMode}
          onMoveInput={(f, r, u) => sceneRef.current?.setVirtualMoveInput(f, r, u)}
          onLookDelta={(dx, dy) => sceneRef.current?.applyVirtualLookDelta(dx, dy)}
          onHide={() => setShowTouchControls(false)}
        />
      )}

      {/* Transient Toast Notice */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#11161bf2] border border-emerald-500/35 text-xs text-emerald-200 shadow-lg">
          {toast}
        </div>
      )}

      {/* Saved Viewpoints Popover */}
      {uiReady && showViewpoints && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-30">
          <ViewpointsPopover
            viewpoints={viewpoints}
            hasPreviousView={sceneRef.current?.hasPreviousViewpoint() ?? false}
            onSaveCurrent={handleSaveViewpoint}
            onJumpTo={handleJumpViewpoint}
            onDelete={handleDeleteViewpoint}
            onReturnPrevious={handleReturnPreviousView}
            onOpenOverview={() => {
              sceneRef.current?.setCameraMode('overview');
              setShowViewpoints(false);
            }}
            onClose={() => setShowViewpoints(false)}
          />
        </div>
      )}

      {/* Unified Collapsible Bottom Observer & Benefactor Dock */}
      {uiReady && eng && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(1020px,96vw)] transition-transform duration-200 ${
            dockCollapsed ? 'bottom-0 translate-y-[calc(100%-32px)]' : 'safe-bottom translate-y-0'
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
            {/* Row 1: Camera Modes, Viewpoints, Atlas Shortcuts, Territory Overlay & Benefactor Care Package */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {/* Camera Mode Switcher: Orbit / Free-Fly / Overview / Earth / Moon */}
                <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-white/5 border border-white/10 shrink-0">
                  <button
                    onClick={() => sceneRef.current?.setCameraMode('orbit')}
                    title="Orbit & Focus camera"
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                      cameraMode === 'orbit' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Orbit className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Orbit</span>
                  </button>
                  <button
                    onClick={() => sceneRef.current?.setCameraMode('freefly')}
                    title="True 3D Free-Flight camera (WASD + Q/E + Shift)"
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                      cameraMode === 'freefly' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Free-Fly</span>
                  </button>
                  <button
                    onClick={() => sceneRef.current?.setCameraMode('overview')}
                    title="High-altitude strategic overview of local territories"
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                      cameraMode === 'overview' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Map className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Overview</span>
                  </button>
                  <button
                    onClick={() => sceneRef.current?.setCameraMode('orbital_earth')}
                    title="Full spherical Earth (1:1000 · Ø12,742 m) orbital camera"
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                      cameraMode === 'orbital_earth' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Earth</span>
                  </button>
                  <button
                    onClick={() => sceneRef.current?.setCameraMode('orbital_moon')}
                    title="Airless Moon (1:1000 · Ø3,474.8 m · 384,400 m away) orbital camera"
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                      cameraMode === 'orbital_moon' ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Moon</span>
                  </button>
                </div>

                <button
                  onClick={() => openAtlas('population')}
                  className="px-2.5 py-1.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Atlas</span>
                </button>
                {(() => {
                  const pendingWishes = eng.wishes.getPendingCount();
                  return (
                    <button
                      onClick={() => setWishCouncilOpen(true)}
                      title={`Six-Clan Weekly Wish Council (${pendingWishes} pending)`}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                        pendingWishes > 0
                          ? 'bg-amber-500/22 hover:bg-amber-500/32 border-amber-400/45 text-amber-200'
                          : 'bg-white/6 hover:bg-white/12 border-white/10 text-slate-200'
                      }`}
                    >
                      <ScrollText className="w-3.5 h-3.5" />
                      <span>Wishes</span>
                      {pendingWishes > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#10151b] font-mono-num text-[10px] font-bold leading-none">
                          {pendingWishes}
                        </span>
                      )}
                    </button>
                  );
                })()}
                <button
                  onClick={() => openAtlas('genealogy')}
                  className="px-2.5 py-1.5 rounded-md bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Genealogy</span>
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
                  <span className="hidden md:inline">Territories</span>
                </button>
                <button
                  onClick={() => openAtlas('clans')}
                  title="Clan Intelligence Dashboard, emergent cultures, priorities, and Benefactor Care Packages"
                  className="px-2.5 py-1.5 rounded-md bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/30 text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Clan Intel</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={handleReturnPreviousView}
                  disabled={!(sceneRef.current?.hasPreviousViewpoint() ?? false)}
                  title="Return to previous viewpoint"
                  className={`px-2 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    sceneRef.current?.hasPreviousViewpoint()
                      ? 'bg-white/6 hover:bg-white/12 text-slate-200'
                      : 'bg-white/3 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Back</span>
                </button>
                <button
                  onClick={() => setNewsFeedOpen((v) => !v)}
                  title="Civilization News Feed"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    newsFeedOpen
                      ? 'bg-amber-600/30 text-amber-200 border border-amber-400/40'
                      : 'bg-white/6 hover:bg-white/12 text-slate-200'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">News</span>
                </button>
                <button
                  onClick={() => setShowViewpoints((v) => !v)}
                  title="Saved viewpoints"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showViewpoints
                      ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/40'
                      : 'bg-white/6 hover:bg-white/12 text-slate-200'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Views</span>
                </button>
                <button
                  onClick={() => setShowTouchControls((v) => !v)}
                  title="Toggle mobile / touch camera controls"
                  className={`px-2 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    showTouchControls
                      ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-400/35'
                      : 'bg-white/6 hover:bg-white/12 text-slate-300'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Touch</span>
                </button>
                <button
                  onClick={() => sceneRef.current?.resetCameraToCamp()}
                  title="Center camera on founding settlement"
                  className="px-2 py-1.5 rounded-md bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Camp</span>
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

            {/* Row 2: Scrollable Clan Regions Quick-Jump Strip */}
            {eng.society.clans.length > 0 && (
              <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] text-slate-400 pr-1 whitespace-nowrap shrink-0 font-mono-num">
                  Clans ({eng.society.clans.length}):
                </span>
                {eng.society.clans.map((clan) => {
                  const livingCount = livingInhabitants.filter((a) => a.clanId === clan.id).length;
                  return (
                    <button
                      key={clan.id}
                      onClick={() => handleFocusClan(clan.id)}
                      title={clan.regionName ? `${clan.name} — ${clan.regionName}` : clan.name}
                      className="px-2.5 py-1 rounded text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-white/5 text-slate-200 hover:bg-white/12 border border-transparent"
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: clan.primaryHex }}
                      />
                      <span>{clan.name}</span>
                      <span className="text-[11px] font-mono-num text-slate-400">{livingCount}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 3: Scrollable Living Residents Strip */}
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

      {/* Grand Civilization Games Spectator HUD & Legendary UFO Arrival Banner */}
      {uiReady && eng && (
        <GamesSpectatorOverlay
          liveSession={eng.games.liveSession}
          latestEdition={eng.games.pastEditions[eng.games.pastEditions.length - 1] ?? null}
          activeUfo={eng.ufo.getActiveCinematicSite()}
          onSetCameraMode={(mode, athleteId) => {
            eng.games.setSpectatorCameraMode(mode, athleteId);
            setHudTick((n) => n + 1);
          }}
          onSetSpectatorActive={(active) => {
            eng.games.setSpectatorModeActive(active);
            if (active) sceneRef.current?.focusOnGamesArena();
            setHudTick((n) => n + 1);
          }}
          onSkipToEnd={() => {
            eng.skipActiveGamesToCompletion();
            setHudTick((n) => n + 1);
          }}
          onDismissComplete={() => {
            eng.games.dismissCompletedLiveSession();
            setHudTick((n) => n + 1);
          }}
          onFocusArena={() => sceneRef.current?.focusOnGamesArena()}
          onFocusUfo={(loc) => sceneRef.current?.focusOnUfoSite(loc)}
        />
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
          onWatchGames={handleWatchGames}
          onDeliverCarePackage={handleDeliverCarePackage}
        />
      )}

      {/* Unified Events Center Modal */}
      {eng && (() => {
        const countdowns = eng.getUpcomingEventCountdowns();
        return (
          <EventsCenterModal
            isOpen={eventsCenterOpen}
            onClose={() => setEventsCenterOpen(false)}
            events={eng.history.events}
            pendingWishCount={eng.wishes.getPendingCount()}
            wishMode={eng.wishes.mode}
            nextWishRealSec={countdowns.nextWishRealSec}
            nextGamesDays={countdowns.nextGamesDays}
            nextGamesYear={countdowns.nextGamesYear}
            nextGamesHostName={countdowns.nextGamesHostName}
            activeGamesLive={Boolean(eng.games.liveSession)}
            ufoSites={eng.ufo.sites}
            onOpenWishes={() => setWishCouncilOpen(true)}
            onWatchGames={handleWatchGames}
            onFocusPoint={handleFocusPoint}
          />
        );
      })()}

      {/* Welcome Back Offline Progression Summary Modal */}
      <OfflineCatchUpModal report={offlineReport} onClose={() => setOfflineReport(null)} />

      {/* Collapsible Event-Driven Civilization News Feed (Phase 7) */}
      {eng && newsFeedOpen && (
        <div className="fixed left-3 top-16 z-30 w-80 max-w-[calc(100vw-24px)] max-h-[58vh] flex flex-col rounded-lg bg-[#11161be8] border border-white/12 shadow-2xl text-slate-100 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white">Civilization News Feed</div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer" title="Optional: automatically focus camera on major landmark events when not following a resident">
                <input
                  type="checkbox"
                  checked={autoFocusLandmarks}
                  onChange={(e) => setAutoFocusLandmarks(e.target.checked)}
                  className="rounded border-white/20 bg-slate-900"
                />
                Auto-Focus
              </label>
              <button
                onClick={() => setNewsFeedOpen(false)}
                className="text-slate-400 hover:text-white text-xs px-1 cursor-pointer"
                aria-label="Close news feed"
              >
                ×
              </button>
            </div>
          </div>
          <div className="overflow-y-auto divide-y divide-white/8 text-xs">
            {eng.history.events.slice(-18).reverse().map((ev) => (
              <div key={ev.id} className="px-3.5 py-2 space-y-0.5 hover:bg-white/[0.04]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-100 truncate">{ev.title}</span>
                  <span className="font-mono-num text-[10px] text-slate-400 shrink-0">D{ev.day}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{ev.description}</p>
                {ev.location && Number.isFinite(ev.location.x) && (
                  <button
                    onClick={() => handleFocusPoint(ev.location!.x, ev.location!.y + 1, ev.location!.z)}
                    className="text-[10px] text-sky-300 hover:text-sky-200 underline cursor-pointer"
                  >
                    Focus Location
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Six-Clan Wish Council Modal (non-blocking — world continues unless paused) */}
      {eng && (
        <WishCouncilModal
          isOpen={wishCouncilOpen}
          councils={[...eng.wishes.councils]}
          wishHistory={[...eng.wishes.wishHistory]}
          wishRevision={eng.wishes.revision}
          interventions={[...eng.wishes.interventions]}
          clans={eng.society.clans}
          clanTrustScores={{ ...eng.wishes.clanTrustScores }}
          currentWeek={eng.getWeekNumber()}
          nextCouncilCountdownSec={eng.getRealSecondsUntilNextWeek()}
          paused={paused}
          simSpeed={simSpeed}
          wishMode={eng.wishes.mode}
          wishIntervalRealSec={getWishIntervalRealSeconds(simSpeed)}
          autoGrantNotices={[...eng.wishes.autoGrantNotices]}
          onChangeWishMode={handleChangeWishMode}
          onRespond={handleRespondToWish}
          onRespondAll={handleRespondAllWishes}
          onFocusPoint={handleFocusPoint}
          onClose={() => setWishCouncilOpen(false)}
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
      {/* Startup Fullscreen Locked-Landscape Entry Overlay */}
      {uiReady && eng && !launchDismissed && (
        <LaunchDisplayOverlay
          seed={eng.world.seed}
          isPortrait={isPortrait}
          onEnterFullscreenLandscape={handleLaunchFullscreenLandscape}
          onContinueWindowed={handleLaunchWindowed}
        />
      )}

      {/* Portrait Guard Overlay when Landscape Lock is Active */}
      {uiReady && launchDismissed && landscapeLocked && isPortrait && (
        <PortraitLockOverlay
          onRetryLock={handleLaunchFullscreenLandscape}
          onUnlockPortrait={handleUnlockPortrait}
        />
      )}
    </div>
  );
}
