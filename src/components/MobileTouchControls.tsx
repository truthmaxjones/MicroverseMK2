import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react';

import type { CameraMode } from '../rendering/sceneManager';

interface Props {
  visible: boolean;
  cameraMode: CameraMode;
  onMoveInput: (forward: number, right: number, up: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onHide: () => void;
}

export const MobileTouchControls: React.FC<Props> = ({
  visible,
  cameraMode,
  onMoveInput,
  onLookDelta,
  onHide,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const moveStateRef = useRef({ forward: 0, right: 0, up: 0 });
  const stickOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const lookPointerRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  if (!visible) return null;

  const emitMove = () => {
    const s = moveStateRef.current;
    onMoveInput(s.forward, s.right, s.up);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    stickOriginRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      pointerId: e.pointerId,
    };
    updateStick(e.clientX, e.clientY);
  };

  const updateStick = (clientX: number, clientY: number) => {
    const origin = stickOriginRef.current;
    if (!origin) return;
    const maxR = 36;
    let dx = clientX - origin.x;
    let dy = clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    moveStateRef.current.right = Number((dx / maxR).toFixed(2));
    moveStateRef.current.forward = Number((-dy / maxR).toFixed(2));
    emitMove();
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickOriginRef.current || stickOriginRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickOriginRef.current || stickOriginRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    stickOriginRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    moveStateRef.current.forward = 0;
    moveStateRef.current.right = 0;
    emitMove();
  };

  const setVertical = (up: number) => {
    moveStateRef.current.up = up;
    emitMove();
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = lookPointerRef.current;
    if (!prev || prev.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    onLookDelta(dx, dy);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookPointerRef.current || lookPointerRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    lookPointerRef.current = null;
  };

  if (minimized) {
    return (
      <div className="fixed bottom-24 left-3 z-20 safe-x">
        <button
          onClick={() => setMinimized(false)}
          className="px-2.5 py-1.5 rounded-md bg-[#11161be8] border border-white/14 text-[11px] font-medium text-slate-200 hover:text-white flex items-center gap-1.5 shadow-lg"
        >
          <Eye className="w-3.5 h-3.5 text-emerald-400" />
          <span>Touch Controls</span>
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Left Virtual Movement Pad */}
      <div className="fixed bottom-28 left-3 z-20 safe-x flex flex-col items-start gap-1.5 select-none touch-none">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setMinimized(true)}
            className="px-2 py-1 rounded bg-[#11161be8] border border-white/12 text-[10px] text-slate-300 hover:text-white flex items-center gap-1"
            title="Minimize touch controls"
          >
            <EyeOff className="w-3 h-3" />
            <span>Minimize</span>
          </button>
          <button
            onClick={onHide}
            className="px-2 py-1 rounded bg-[#11161be8] border border-white/12 text-[10px] text-slate-400 hover:text-white"
            title="Hide touch controls"
          >
            Hide
          </button>
        </div>

        <div
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickEnd}
          onPointerCancel={handleStickEnd}
          aria-label="Move camera pad"
          className="relative w-28 h-28 rounded-lg bg-[#11161bd9] border border-white/18 shadow-xl flex items-center justify-center touch-none"
        >
          <span className="absolute top-1.5 text-[9px] font-mono-num text-slate-400 pointer-events-none">FWD</span>
          <span className="absolute bottom-1.5 text-[9px] font-mono-num text-slate-400 pointer-events-none">BACK</span>
          <span className="absolute left-1.5 text-[9px] font-mono-num text-slate-400 pointer-events-none">L</span>
          <span className="absolute right-1.5 text-[9px] font-mono-num text-slate-400 pointer-events-none">R</span>
          <div
            className="w-10 h-10 rounded-md bg-emerald-500/35 border border-emerald-400/70 shadow pointer-events-none"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Look Pad & Vertical Ascend/Descend Controls */}
      <div className="fixed bottom-28 right-3 z-20 safe-x flex items-end gap-2 select-none touch-none">
        <div className="flex flex-col gap-1.5">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              setVertical(1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setVertical(0);
            }}
            onPointerLeave={() => setVertical(0)}
            onPointerCancel={() => setVertical(0)}
            aria-label="Ascend camera"
            className="w-11 h-11 rounded-md bg-[#11161be8] active:bg-emerald-600/45 border border-white/16 text-slate-200 flex items-center justify-center shadow-lg touch-none"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              setVertical(-1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setVertical(0);
            }}
            onPointerLeave={() => setVertical(0)}
            onPointerCancel={() => setVertical(0)}
            aria-label="Descend camera"
            className="w-11 h-11 rounded-md bg-[#11161be8] active:bg-emerald-600/45 border border-white/16 text-slate-200 flex items-center justify-center shadow-lg touch-none"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>

        <div
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookEnd}
          onPointerCancel={handleLookEnd}
          aria-label="Touch look drag area"
          className="w-28 h-28 rounded-lg bg-[#11161bd9] border border-white/18 shadow-xl flex flex-col items-center justify-center text-center p-2 touch-none"
        >
          <span className="text-[11px] font-medium text-slate-200 pointer-events-none">
            {cameraMode === 'freefly' ? 'Drag to Look' : 'Drag to Rotate'}
          </span>
          <span className="text-[10px] text-slate-400 pointer-events-none mt-0.5">
            {cameraMode === 'freefly' ? '3D Free-Flight' : 'Orbit View'}
          </span>
        </div>
      </div>
    </>
  );
};
