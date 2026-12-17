import React, { useState } from 'react';
import { ArrowLeft, Bookmark, Globe, Plus, Trash2, X } from 'lucide-react';
import type { SavedViewpoint } from '../simulation/persistence';

interface Props {
  viewpoints: SavedViewpoint[];
  hasPreviousView: boolean;
  onSaveCurrent: (name: string) => void;
  onJumpTo: (vp: SavedViewpoint) => void;
  onDelete: (id: string) => void;
  onReturnPrevious: () => void;
  onOpenOverview: () => void;
  onClose: () => void;
}

export const ViewpointsPopover: React.FC<Props> = ({
  viewpoints,
  hasPreviousView,
  onSaveCurrent,
  onJumpTo,
  onDelete,
  onReturnPrevious,
  onOpenOverview,
  onClose,
}) => {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCurrent(name);
    setName('');
  };

  return (
    <div className="w-[320px] max-w-[92vw] rounded-lg bg-[#11161bf5] border border-white/16 shadow-2xl text-slate-100 overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Bookmark className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-white">Saved Viewpoints</span>
        </div>
        <button
          onClick={onClose}
          aria-label="Close viewpoints"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-3 text-xs">
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name current viewpoint..."
            maxLength={36}
            className="flex-1 px-2.5 py-1.5 rounded bg-black/40 border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenOverview}
            className="flex-1 px-2.5 py-1.5 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/30 text-sky-200 font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>World Overview</span>
          </button>
          <button
            onClick={onReturnPrevious}
            disabled={!hasPreviousView}
            className={`flex-1 px-2.5 py-1.5 rounded font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              hasPreviousView
                ? 'bg-white/10 hover:bg-white/16 text-white'
                : 'bg-white/5 text-slate-500 cursor-not-allowed'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>
        </div>

        <div className="max-h-48 overflow-y-auto divide-y divide-white/8 border-t border-white/10 pt-1">
          {viewpoints.length === 0 ? (
            <div className="py-4 text-center text-[11px] text-slate-400">
              No saved viewpoints for this seed yet.
            </div>
          ) : (
            viewpoints.map((vp) => (
              <div key={vp.id} className="py-1.5 flex items-center justify-between gap-2">
                <button
                  onClick={() => onJumpTo(vp)}
                  className="flex-1 text-left min-w-0 hover:text-emerald-300 transition-colors"
                >
                  <div className="font-medium text-slate-100 truncate">{vp.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono-num">
                    {vp.mode} · ({Math.round(vp.position[0])}, {Math.round(vp.position[1])}, {Math.round(vp.position[2])})
                  </div>
                </button>
                <button
                  onClick={() => onDelete(vp.id)}
                  aria-label={`Delete ${vp.name}`}
                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-white/8 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
