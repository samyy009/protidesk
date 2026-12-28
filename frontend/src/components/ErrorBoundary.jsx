import React from 'react';
import { AlertOctagon, RotateCcw, RefreshCw } from 'lucide-react';

/**
 * Prevents blank white-screen crashes in production by catching render errors
 * and offering safe 1-click Reload or Local Cache Reset recovery.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected runtime error',
    };
  }

  handleResetAndReload = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('protidesk_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage errors
    }
    window.location.href = '/';
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-pd-bg p-4 text-pd-ink">
        <div className="w-full max-w-md rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-6 text-center shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-pd-error-container text-pd-on-error-container">
            <AlertOctagon className="h-7 w-7" />
          </div>
          <h1 className="mt-4 font-headline text-xl font-bold text-pd-ink">
            Something went wrong
          </h1>
          <p className="mt-1.5 text-xs text-pd-ink-muted">
            ProtiDesk caught an unexpected error so your data stays safe.
          </p>
          <p className="mt-2 rounded-xl bg-pd-surface-low px-3 py-2 font-mono text-[11px] text-pd-error">
            {this.state.errorMessage}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-pd-primary py-2.5 text-xs font-bold text-white hover:bg-pd-primary-container"
            >
              <RefreshCw className="h-4 w-4" /> Reload App
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-pd-outline-variant bg-pd-surface-low py-2.5 text-xs font-bold text-pd-ink hover:bg-pd-surface-container"
            >
              <RotateCcw className="h-4 w-4" /> Reset Local Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
