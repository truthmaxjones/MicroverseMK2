import React, { useState } from 'react';
import { X, Play, Globe, Moon } from 'lucide-react';
import type { DiagnosticsSnapshot, SelfTestResult } from '../simulation/engine';
import type { RenderTelemetrySnapshot } from '../rendering/sceneManager';
import type { QualityPresetId } from '../simulation/performanceManager';
import type { SimulationQualityMode } from '../simulation/simulationTiers';
import { formatGeodeticCoord } from '../planetary/scaleAndCoords';
import { CURRENCY_SYMBOL } from '../simulation/economy';

interface Props {
  fps: number;
  telemetry: RenderTelemetrySnapshot;
  isSoftwareGl: boolean;
  diagnostics: DiagnosticsSnapshot;
  onQualityPresetChange: (preset: QualityPresetId) => void;
  onSimulationQualityChange?: (mode: SimulationQualityMode) => void;
  onFocusClan?: (clanId: string) => void;
  onRunSelfTests: () => SelfTestResult[];
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPresetId; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const SIM_QUALITY_OPTIONS: Array<{ id: SimulationQualityMode; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'eco', label: 'Eco' },
];

export const DiagnosticsPanel: React.FC<Props> = ({
  fps,
  telemetry,
  isSoftwareGl,
  diagnostics,
  onQualityPresetChange,
  onSimulationQualityChange,
  onFocusClan,
  onRunSelfTests,
  onClose,
}) => {
  const [testResults, setTestResults] = useState<SelfTestResult[] | null>(null);

  const handleRunTests = () => {
    setTestResults(onRunSelfTests());
  };

  const speedShortfall =
    diagnostics.requestedSpeed > 0 && diagnostics.achievedSpeed < diagnostics.requestedSpeed * 0.85;
  const sub = diagnostics.subsystemTimings;
  const backlog = diagnostics.backlog;
  const nav = diagnostics.navRecovery;
  const planetary = diagnostics.planetary;

  return (
    <div className="w-[385px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-170px)] flex flex-col bg-[#11161bf0] border border-white/12 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">Simulation Diagnostics</h2>
          <div className="text-xs text-slate-400 font-mono-num">
            {isSoftwareGl ? 'Software WebGL' : 'Hardware WebGL'} · Tick {diagnostics.simTick} · {diagnostics.worldFormat}
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close diagnostics"
          className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        {/* Separated Visual Quality vs Simulation Quality Profiles */}
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-medium">Visual Quality Profile</span>
              <span className="font-mono-num text-[11px] text-emerald-300 uppercase">
                {telemetry.requestedQualityPreset === 'auto'
                  ? `auto → ${telemetry.activeQualityTier}`
                  : telemetry.activeQualityTier}
              </span>
              <span className="font-mono-num text-[10px] text-slate-400">GPU scale {Math.round(diagnostics.director.adaptivePixelRatioScale * 100)}%</span>
            </div>
            <div className="grid grid-cols-5 gap-1 bg-black/35 p-1 rounded border border-white/10">
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => onQualityPresetChange(opt.id)}
                  className={`py-1 rounded text-[11px] font-medium transition-colors ${
                    telemetry.requestedQualityPreset === opt.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {onSimulationQualityChange && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">Simulation Detail Mode</span>
                <span className="font-mono-num text-[11px] text-sky-300 uppercase">
                  {diagnostics.director.simulationQuality} (causal)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 bg-black/35 p-1 rounded border border-white/10">
                {SIM_QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onSimulationQualityChange(opt.id)}
                    className={`py-1 rounded text-[11px] font-medium transition-colors ${
                      diagnostics.director.simulationQuality === opt.id
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Core Performance Metrics */}
        <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Render FPS</span>
            <span className="text-white">{fps}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Sim Rate</span>
            <span className="text-white">{diagnostics.simTps} TPS</span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">Frame Time (p50/p95/p99)</span>
            <span className="text-slate-200">
              {telemetry.frameTimeMsP50} / {telemetry.frameTimeMsP95} / {telemetry.frameTimeMsP99} ms
            </span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">Speed (Req / Achieved)</span>
            <span className={speedShortfall ? 'text-amber-300' : 'text-emerald-300'}>
              {diagnostics.requestedSpeed}× / {diagnostics.achievedSpeed}× ({diagnostics.yearsPerRealHour} yr/hr · {diagnostics.simDaysPerMin} d/m)
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Active Animals</span>
            <span>{diagnostics.activeAnimals}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Pending Events</span>
            <span>{diagnostics.pendingScheduledEvents}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Time Debt</span>
            <span className={diagnostics.timeDebtSec > 2 ? 'text-amber-300' : 'text-emerald-300'}>
              {diagnostics.timeDebtSec.toFixed(1)}s
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">AI Rate (1m)</span>
            <span>{diagnostics.aiDecisionsPerMin}/m</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Chunks (Load/Act)</span>
            <span>
              {diagnostics.loadedChunks} / {diagnostics.activeChunks}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Vis / Culled</span>
            <span>
              {telemetry.visibleChunks} / {telemetry.culledChunks}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Last Mesh Build</span>
            <span>{telemetry.lastChunkMeshMs} ms</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Modified Chunks</span>
            <span>{diagnostics.modifiedChunks}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Active Water</span>
            <span>{diagnostics.activeWaterCells}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Physics Objects</span>
            <span>{diagnostics.activePhysicsObjects}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Living / Cap (live)</span>
            <span>
              {diagnostics.livingInhabitants.toLocaleString()} / {diagnostics.carryingCapacity.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Ever Lived</span>
            <span>{diagnostics.totalInhabitants.toLocaleString()}</span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">Visible vs Sim People (live)</span>
            <span className="text-emerald-300">
              {telemetry.visibleTotalPeople} vis ({telemetry.visibleArticulatedPeople} rig + {telemetry.visibleInstancedPeople} inst) / {diagnostics.livingInhabitants} sim
            </span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">Active Plans / Stuck (live)</span>
            <span className={diagnostics.stuckOrRecoveringPeople === 0 ? 'text-emerald-300' : 'text-amber-300'}>
              {diagnostics.activePersistentPlans} plans · {diagnostics.stuckOrRecoveringPeople} stuck/rec
            </span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">JS Heap Memory</span>
            <span className={telemetry.heapUsedMb !== null ? 'text-slate-200' : 'text-slate-500'}>
              {telemetry.heapUsedMb !== null ? `${telemetry.heapUsedMb} MB (sampled)` : 'unavailable'}
            </span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">GPU Draw Calls / Triangles</span>
            <span className="text-slate-200">{telemetry.drawCalls.toLocaleString()} / {telemetry.renderedTriangles.toLocaleString()}</span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">GPU Geometries / Textures</span>
            <span className="text-slate-200">{telemetry.geometryCount} / {telemetry.textureCount}</span>
          </div>
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">AI Decisions (total / 1m)</span>
            <span>
              {diagnostics.aiDecisionsTotal} / {diagnostics.aiDecisionsPerMin}
            </span>
          </div>
        </div>

        {/* Authoritative Real-Time Clock Calibration */}
        {diagnostics.clockDiagnostics && (
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-slate-400 font-medium">Real-Time Clock Calibration</h3>
              <span
                className={`font-mono-num text-[10px] ${
                  diagnostics.clockDiagnostics.fallingBehind ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {diagnostics.clockDiagnostics.paused
                  ? 'Paused'
                  : diagnostics.clockDiagnostics.fallingBehind
                  ? `Behind (${diagnostics.clockDiagnostics.rateAchievementPct}%)`
                  : `On Target (${diagnostics.clockDiagnostics.rateAchievementPct}%)`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num text-[11px]">
              <div className="flex justify-between col-span-2">
                <span className="text-slate-400 font-sans">Target / Measured Rate</span>
                <span className="text-slate-200">
                  {diagnostics.clockDiagnostics.requestedYearsPerHour} /{' '}
                  {diagnostics.clockDiagnostics.measuredYearsPerHour.toFixed(2)} yr/hr
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Fixed Step</span>
                <span>{diagnostics.clockDiagnostics.fixedStepHz} Hz</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Debt (Real)</span>
                <span
                  className={
                    diagnostics.clockDiagnostics.pendingTimeDebtRealSec > 0.5
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }
                >
                  {diagnostics.clockDiagnostics.pendingTimeDebtRealSec.toFixed(2)}s
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Real Elapsed</span>
                <span>{diagnostics.clockDiagnostics.realElapsedSec.toFixed(1)}s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Sim Elapsed</span>
                <span>{(diagnostics.clockDiagnostics.simElapsedSec / 86400).toFixed(1)}d</span>
              </div>
            </div>
          </div>
        )}

        {/* Physical Housing & Furniture Interactions */}
        {diagnostics.housingTelemetry && (
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-slate-400 font-medium">Physical Housing Interactions</h3>
              <span className="font-mono-num text-[10px] text-slate-400">
                {diagnostics.housingTelemetry.scaleExpansions} scale upgrades
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Doors Open / Shut</span>
                <span>
                  {diagnostics.housingTelemetry.doorsOpened} / {diagnostics.housingTelemetry.doorsClosed}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Beds / Furniture</span>
                <span>
                  {diagnostics.housingTelemetry.bedsUsed} / {diagnostics.housingTelemetry.furnitureUsed}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Stairs / Ladders</span>
                <span>
                  {diagnostics.housingTelemetry.stairsTraversed} / {diagnostics.housingTelemetry.laddersClimbed}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Size Rejections</span>
                <span
                  className={
                    diagnostics.housingTelemetry.sizeRejections > 0 ? 'text-amber-300' : 'text-slate-300'
                  }
                >
                  {diagnostics.housingTelemetry.sizeRejections}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Planetary Earth–Moon (1:1000) & Cube-Sphere LOD */}
        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-slate-400 font-medium flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span>Planetary Scale (1:1000) & Geography</span>
            </h3>
            <span className="font-mono-num text-[10px] text-slate-400">
              {planetary.provenance.earthGridSize[0]}×{planetary.provenance.earthGridSize[1]}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Earth Ø</span>
              <span>{planetary.earthDiameterM.toLocaleString()} m</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Moon Ø</span>
              <span>{planetary.moonDiameterM.toLocaleString()} m</span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Earth–Moon Dist</span>
              <span className="text-sky-300">
                {Math.round(planetary.moonDistanceNowM).toLocaleString()} m (mean {planetary.earthMoonDistanceM.toLocaleString()} m)
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Moon Physics</span>
              <span>
                {planetary.moonGravityMs2} m/s² · {planetary.moonHasAtmosphere ? 'Atm' : 'Airless'}
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Earth Data</span>
              <span className="text-emerald-300 truncate max-w-[200px]" title={planetary.provenance.earthCompleteness}>
                {planetary.provenance.tier === 'high_res'
                  ? `Natural Earth 1:50m (${planetary.provenance.earthResolutionDeg}°)`
                  : `Natural Earth 1:50m (${planetary.provenance.earthResolutionDeg}° boot)`}
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Moon Data</span>
              <span className="text-slate-300 truncate max-w-[200px]" title={planetary.provenance.moonCompleteness}>
                IAU/LOLA Fixture ({planetary.provenance.moonGridSize[0]}×{planetary.provenance.moonGridSize[1]})
              </span>
            </div>
            {telemetry.earthTiles && (() => {
              const et = telemetry.earthTiles;
              const maxLvl = Math.max(0, ...Object.keys(et.lodDistribution).map(Number));
              const totalReq = et.cacheHits + et.cacheMisses;
              const hitPct = totalReq > 0 ? Math.round((et.cacheHits / totalReq) * 100) : 100;
              return (
                <div className="flex justify-between col-span-2">
                  <span className="text-slate-400 font-sans">Earth LOD / Cache</span>
                  <span>
                    {et.visibleTiles} vis (L{maxLvl}) · {et.cachedTiles} cached · {hitPct}% hit
                  </span>
                </div>
              );
            })()}
            {telemetry.moonTiles && (() => {
              const mt = telemetry.moonTiles;
              const maxLvl = Math.max(0, ...Object.keys(mt.lodDistribution).map(Number));
              return (
                <div className="flex justify-between col-span-2">
                  <span className="text-slate-400 font-sans flex items-center gap-1">
                    <Moon className="w-3 h-3 text-slate-400" />
                    Moon LOD / Cache
                  </span>
                  <span>
                    {mt.visibleTiles} vis (L{maxLvl}) · {mt.cachedTiles} cached
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        {/* 6 Real-Earth Founding Clan Anchors */}
        {planetary.clanAnchors.length > 0 && (
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <h3 className="text-slate-400 font-medium">Real-Earth Founding Regions ({planetary.clanAnchors.length})</h3>
            <div className="space-y-1">
              {planetary.clanAnchors.map((a) => (
                <div
                  key={a.index}
                  className="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-white/6 last:border-b-0"
                >
                  <button
                    onClick={() => onFocusClan?.(`clan_${a.index + 1}`)}
                    className="text-left min-w-0 hover:text-emerald-300 transition-colors"
                  >
                    <span className="text-slate-200 font-medium">{a.macroRegionName}</span>
                    <span className="text-slate-500"> · </span>
                    <span className="text-slate-400 font-mono-num">
                      {formatGeodeticCoord(a.latDeg, a.lonDeg)}
                    </span>
                  </button>
                  <span className="font-mono-num text-emerald-300 shrink-0">
                    {Math.round(a.suitabilityScore)} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Subsystem CPU Timings & Time-Debt Backlog Policy */}
        <div className="pt-3 border-t border-white/10 space-y-2">
          <h3 className="text-slate-400 font-medium">Subsystem CPU & Backlog Policy</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono-num text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Water</span>
              <span>{sub.waterSimMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Physics</span>
              <span>{sub.physicsMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">AI / Nav</span>
              <span>{sub.aiNavigationMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Macro</span>
              <span>{sub.macroSystemsMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Voxel Mesh</span>
              <span>{sub.voxelMeshingMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Planet LOD</span>
              <span>{sub.planetaryLodMs} ms</span>
            </div>
            <div className="flex justify-between col-span-2 pt-1 border-t border-white/6">
              <span className="text-slate-400 font-sans">Time Policy</span>
              <span className="text-emerald-300">Zero-Drop Catch-Up</span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Time Debt / Dropped</span>
              <span className={backlog.silentlyDroppedSec === 0 ? 'text-emerald-300' : 'text-rose-400'}>
                {backlog.retainedDebtSec}s debt · {backlog.silentlyDroppedSec}s dropped · {backlog.longInterruptionEvents} pauses
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Queued / Processed Sim</span>
              <span>
                {backlog.queuedSimTimeSec}s / {backlog.processedSimTimeSec}s
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Sim Tiers A/B/C (live)</span>
              <span className="text-sky-300">
                {diagnostics.simTiers.nearby} / {diagnostics.simTiers.regional} / {diagnostics.simTiers.distant} ({diagnostics.simTiers.transitionsTotal} chg)
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Population Governor</span>
              <span className="text-emerald-300 uppercase">
                {diagnostics.director.populationGovernor.band} · stride {diagnostics.director.populationGovernor.effectiveRegionalStride}/{diagnostics.director.populationGovernor.effectiveDistantStride}
              </span>
            </div>
            {diagnostics.director.lastAdaptationReason && (
              <div
                className="col-span-2 text-[10px] text-slate-400 font-sans truncate"
                title={diagnostics.director.lastAdaptationReason}
              >
                Governor note: {diagnostics.director.lastAdaptationReason}
              </div>
            )}
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Scheduler (Q / Ev / Overdue)</span>
              <span className={diagnostics.scheduler.overdueEventsCount > 50 ? 'text-amber-300' : 'text-slate-200'}>
                {diagnostics.scheduler.pendingQueueSize}q · {diagnostics.scheduler.eventsProcessedLastTick}/t · {diagnostics.scheduler.overdueEventsCount} od (max {diagnostics.scheduler.maxOverdueTicks}t)
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Spatial / Shared Cache</span>
              <span>
                {diagnostics.spatialIndex.queriesExecuted}q ({diagnostics.spatialIndex.fullScanAvoidedItems} saved) · {diagnostics.cache.hitRatePct}% hit
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Workload / Save-Load</span>
              <span>
                {diagnostics.workloadForecast.workloadLevel} ({diagnostics.workloadForecast.predictedTickMs}ms) · {diagnostics.director.lastSaveMs}/{diagnostics.director.lastLoadMs}ms
              </span>
            </div>
            <div className="flex justify-between col-span-2 pt-1 border-t border-white/6">
              <span className="text-slate-400 font-sans">Nav Recovery / Teleports</span>
              <span className={nav.teleportsUsed === 0 ? 'text-emerald-300' : 'text-rose-400'}>
                {nav.reroutesAttempted} reroute · {nav.safeLocalRecoveries} rec · {nav.teleportsUsed} tp
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Canopy / Harvest / Bundle</span>
              <span className={nav.canopySupportIncidents === 0 ? 'text-emerald-300' : 'text-amber-300'}>
                {nav.canopySupportIncidents} canopy · {nav.failedHarvestApproaches} harv · {nav.resourceCollisionIncidents} col
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Max Stuck / Churn / Unreach</span>
              <span className={nav.maxStuckDurationSec <= 8 ? 'text-emerald-300' : 'text-amber-300'}>
                {nav.maxStuckDurationSec}s · {nav.goalChurnEvents} churn · {nav.unreachableTargetCount} unreach
              </span>
            </div>
            {nav.lastFailureReason && (
              <div className="col-span-2 text-[10px] text-slate-400 font-sans truncate" title={nav.lastFailureReason}>
                Last nav note: {nav.lastFailureReason}
              </div>
            )}
          </div>
        </div>

        {/* Civilization, Economy & Ecology */}
        <div className="pt-3 border-t border-white/10">
          <h3 className="text-slate-400 font-medium mb-2">Civilization, Economy & Ecology</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Households</span>
              <span>{diagnostics.householdsCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Clans</span>
              <span>{diagnostics.clansCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Properties</span>
              <span>{diagnostics.propertiesCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Markets</span>
              <span>{diagnostics.marketsCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Trades</span>
              <span>{diagnostics.tradesCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Money Supply</span>
              <span className={diagnostics.moneyReconciled ? 'text-emerald-300' : 'text-rose-400'}>
                {Math.round(diagnostics.totalCurrencySupply)} {CURRENCY_SYMBOL}{' '}
                {diagnostics.moneyReconciled ? 'OK' : 'DRIFT'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Tracked Plants</span>
              <span>{diagnostics.trackedPlants}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Dispersed Seeds</span>
              <span>{diagnostics.dispersedSeeds}</span>
            </div>
          </div>
        </div>

        {/* Settlement Resources */}
        <div className="pt-3 border-t border-white/10">
          <h3 className="text-slate-400 font-medium mb-2">Settlement Stockpile & Shelter</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Timber / Kindling</span>
              <span>
                {diagnostics.stockpileResources.wood} / {diagnostics.stockpileResources.branches}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Firewood / Stone</span>
              <span>
                {diagnostics.stockpileResources.firewood} / {diagnostics.stockpileResources.stone}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Food Units</span>
              <span>{diagnostics.stockpileResources.food}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Minerals</span>
              <span>{diagnostics.stockpileResources.minerals}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Stored Mass</span>
              <span>{diagnostics.stockpileResources.totalMassKg} kg</span>
            </div>
            <div className="flex justify-between col-span-2 pt-1 border-t border-white/6">
              <span className="text-slate-400 font-sans">Forestry (Felled / Rec / Dec)</span>
              <span>
                {diagnostics.forestry.treesHarvested} trees · {diagnostics.forestry.timberFelledUnits}/
                {diagnostics.forestry.timberRecoveredUnits}/{diagnostics.forestry.timberDecayedUnits} wood
              </span>
            </div>
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">Fuel Prep & Reserves</span>
              <span>
                {diagnostics.forestry.firewoodSplitUnits} firewood · {diagnostics.forestry.protectedSaplingsSkipped} sap ·{' '}
                {diagnostics.forestry.seedReserveSkips} res
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Shelter Built</span>
              <span>
                {diagnostics.shelterProgress.built}/{diagnostics.shelterProgress.total}
              </span>
            </div>
          </div>
        </div>

        {/* Save Status & Errors */}
        <div className="pt-3 border-t border-white/10 space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Save Status</span>
            <span className="text-slate-200 truncate">{diagnostics.saveStatus}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Sim Errors</span>
            <span className="font-mono-num text-slate-200">{diagnostics.errors.length}</span>
          </div>
          {diagnostics.errors.length > 0 && (
            <div className="mt-1 p-2 bg-rose-950/50 border border-rose-500/30 rounded text-[11px] text-rose-200 space-y-1">
              {diagnostics.errors.map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
        </div>

        {/* Live Acceptance Self-Test Suite */}
        <div className="pt-3 border-t border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-slate-400 font-medium">Acceptance Self-Tests</h3>
            <button
              onClick={handleRunTests}
              className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/16 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              Run Checks
            </button>
          </div>
          {testResults && (
            <div className="space-y-1.5">
              {testResults.map((res) => (
                <div key={res.name} className="border-b border-white/6 pb-1.5 last:border-b-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-200">{res.name}</span>
                    <span
                      className={`font-mono-num text-[11px] font-medium ${
                        res.passed ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {res.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">{res.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
