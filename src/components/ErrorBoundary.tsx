import React from 'react';
import { AUTOSAVE_KEY, LEGACY_AUTOSAVE_KEY } from '../utils/saveManager';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onError?: (error: Error, info: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  private handleSoftRecover = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  private handleResetAutoSave = (): void => {
    try {
      localStorage.removeItem(AUTOSAVE_KEY);
      localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
    } catch {
      // ignore storage access errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full bg-zinc-900 border border-rose-500/50 rounded-2xl p-6 space-y-4 text-center shadow-2xl">
          <h1 className="text-lg font-black text-rose-400">
            حدث خطأ غير متوقع / Application Error
          </h1>
          <p className="text-xs text-zinc-300 font-mono break-words bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
            {this.state.message}
          </p>
          <div className="flex flex-col gap-2 text-xs">
            <button
              type="button"
              onClick={this.handleSoftRecover}
              className="w-full min-h-[42px] bg-amber-600 hover:bg-amber-500 text-zinc-950 font-bold rounded-xl cursor-pointer transition-colors"
            >
              محاولة المتابعة بدون إعادة تحميل / Try to Resume
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[42px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer transition-colors"
            >
              إعادة تحميل اللعبة / Reload Game
            </button>
            <button
              type="button"
              onClick={this.handleResetAutoSave}
              className="w-full min-h-[40px] bg-zinc-800 hover:bg-rose-950/70 text-rose-300 border border-rose-500/35 font-semibold rounded-xl cursor-pointer transition-colors"
            >
              إعادة ضبط الحفظ التلقائي التالف / Reset Corrupted Auto-Save
            </button>
          </div>
        </div>
      </div>
    );
  }
}
