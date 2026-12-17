import React, { useState } from 'react';
import { X, Play } from 'lucide-react';
import type { DiagnosticsSnapshot, SelfTestResult } from '../simulation/engine';
import type { RenderTelemetrySnapshot } from '../rendering/sceneManager';
import { CURRENCY_SYMBOL } from '../simulation/economy';

interface Props {
  fps: number;
  telemetry: RenderTelemetrySnapshot;
  isSoftwareGl: boolean;
  diagnostics: DiagnosticsSnapshot;
  onRunSelfTests: () => SelfTestResult[];
  onClose: () => void;
}

export const DiagnosticsPanel: React.FC<Props> = ({
  fps,
  telemetry,
  isSoftwareGl,
  diagnostics,
  onRunSelfTests,
  onClose,
}) => {
  const [testResults, setTestResults] = useState<SelfTestResult[] | null>(null);

  const handleRunTests = () => {
    setTestResults(onRunSelfTests());
  };

  const speedShortfall =
    diagnostics.requestedSpeed > 0 && diagnostics.achievedSpeed < diagnostics.requestedSpeed * 0.85;

  return (
    <div className="w-[360px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-170px)] flex flex-col bg-[#11161be8] border border-white/12 rounded-lg text-slate-100 shadow-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">Simulation Diagnostics</h2>
          <div className="text-xs text-slate-400 font-mono-num">
            {isSoftwareGl ? 'Software WebGL' : 'Hardware WebGL'} · Tick {diagnostics.simTick}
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
        {/* Core Performance Metrics */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono-num">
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
              {diagnostics.requestedSpeed}× / {diagnostics.achievedSpeed}× ({diagnostics.simDaysPerMin} d/m)
            </span>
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
            <span className="text-slate-400 font-sans">Living / Cap</span>
            <span>
              {diagnostics.livingInhabitants} / {diagnostics.carryingCapacity}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-sans">Ever Lived</span>
            <span>{diagnostics.totalInhabitants}</span>
          </div>
          {telemetry.heapUsedMb !== null && (
            <div className="flex justify-between col-span-2">
              <span className="text-slate-400 font-sans">JS Heap Used</span>
              <span>{telemetry.heapUsedMb} MB</span>
            </div>
          )}
          <div className="flex justify-between col-span-2">
            <span className="text-slate-400 font-sans">AI Decisions (total / 1m)</span>
            <span>
              {diagnostics.aiDecisionsTotal} / {diagnostics.aiDecisionsPerMin}
            </span>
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
              <span className="text-slate-400 font-sans">Timber</span>
              <span>{diagnostics.stockpileResources.wood}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Stone</span>
              <span>{diagnostics.stockpileResources.stone}</span>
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
