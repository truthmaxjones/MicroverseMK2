import React from 'react';
import { Maximize2, Monitor, RotateCw, Unlock } from 'lucide-react';

interface LaunchDisplayOverlayProps {
  seed: string;
  isPortrait: boolean;
  onEnterFullscreenLandscape: () => void;
  onContinueWindowed: () => void;
}

export const LaunchDisplayOverlay: React.FC<LaunchDisplayOverlayProps> = ({
  seed,
  isPortrait,
  onEnterFullscreenLandscape,
  onContinueWindowed,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0e13]/75 backdrop-blur-md p-4 sm:p-6"
    >
      <div className="w-full max-w-md rounded-xl bg-[#11161bf2] border border-white/14 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-num">
            <span>Seed {seed}</span>
            <span aria-hidden="true">·</span>
            <span>6 Founding Clans</span>
            <span aria-hidden="true">·</span>
            <span>12 Founders</span>
          </div>
          <h1
            id="launch-title"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]"
          >
            MICROVERSE MK2
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Choose how to launch the world. Fullscreen landscape fills the display and locks horizontal orientation where supported by your browser.
          </p>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={onEnterFullscreenLandscape}
            className="w-full min-h-12 px-5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>Enter Fullscreen Landscape</span>
          </button>

          <button
            type="button"
            onClick={onContinueWindowed}
            className="w-full min-h-11 px-5 py-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-slate-200 border border-white/12 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span>Continue in Windowed Mode</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed border-t border-white/10 pt-4">
          {isPortrait
            ? 'Portrait display detected. Selecting Fullscreen Landscape will request native fullscreen and rotate or guide you into horizontal view.'
            : 'You can toggle fullscreen landscape anytime from the top-right display control.'}
        </p>
      </div>
    </div>
  );
};

interface PortraitLockOverlayProps {
  onRetryLock: () => void;
  onUnlockPortrait: () => void;
}

export const PortraitLockOverlay: React.FC<PortraitLockOverlayProps> = ({
  onRetryLock,
  onUnlockPortrait,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="portrait-lock-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0e13]/94 backdrop-blur-md p-6 text-center"
    >
      <div className="w-full max-w-sm rounded-xl bg-[#11161b] border border-white/14 p-6 shadow-2xl space-y-5">
        <div className="mx-auto w-12 h-12 rounded-lg bg-emerald-600/18 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
          <RotateCw className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <h2 id="portrait-lock-title" className="text-lg font-semibold text-white">
            Rotate to Landscape
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Fullscreen landscape lock is active. Rotate your device horizontally for the wide world view, or unlock portrait mode below.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onRetryLock}
            className="w-full min-h-11 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>Lock Fullscreen Landscape</span>
          </button>

          <button
            type="button"
            onClick={onUnlockPortrait}
            className="w-full min-h-11 px-4 py-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-slate-200 border border-white/12 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Unlock className="w-4 h-4 shrink-0" />
            <span>Unlock Portrait Mode</span>
          </button>
        </div>
      </div>
    </div>
  );
};
