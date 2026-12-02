import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Black Ledger ErrorBoundary]', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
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
              onClick={() => window.location.reload()}
              className="w-full min-h-[42px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer"
            >
              إعادة تحميل اللعبة / Reload Game
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('black_ledger_autosave_v1');
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
              className="w-full min-h-[40px] bg-zinc-800 hover:bg-rose-950/70 text-rose-300 border border-rose-500/35 font-semibold rounded-xl cursor-pointer"
            >
              إعادة ضبط الحفظ التلقائي التالف / Reset Corrupted Auto-Save
            </button>
          </div>
        </div>
      </div>
    );
  }
}
