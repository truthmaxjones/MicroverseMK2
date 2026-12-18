import React from 'react';
import { deleteSaveSlot } from '../simulation/persistence';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  resetting: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', resetting: false };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering or simulation error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[MICROVERSE MK2] Unhandled UI/Runtime error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAutosaveAndReload = async () => {
    this.setState({ resetting: true });
    try {
      await deleteSaveSlot('autosave');
    } catch {
      // Ignore storage cleanup failure before reload
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1115] p-6 text-slate-200">
        <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#11161b] p-6 shadow-2xl space-y-4">
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-white">World Session Interrupted</h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              The simulation encountered an unexpected error and paused to protect your device.
            </p>
          </div>
          <div className="rounded-lg bg-black/35 border border-white/8 p-3 text-[11px] font-mono text-amber-300 break-words">
            {this.state.message}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={this.handleReload}
              disabled={this.state.resetting}
              className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
            >
              Reload World
            </button>
            <button
              onClick={this.handleResetAutosaveAndReload}
              disabled={this.state.resetting}
              className="px-4 py-2 rounded-md bg-white/8 hover:bg-white/14 border border-white/12 text-slate-200 text-xs font-medium transition-colors"
            >
              {this.state.resetting ? 'Clearing Autosave...' : 'Reset Autosave & Reload'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
