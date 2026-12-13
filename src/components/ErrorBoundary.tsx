import React from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('OBSIDIUSS HUB ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white text-zinc-950 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg bg-white border border-slate-200 shadow-sm p-8 text-center space-y-5 animate-modal-pop">
            <div className="w-14 h-14 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-zinc-950">Something went wrong</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                OBSIDIUSS HUB hit an unexpected rendering issue. Reload the page or return home.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => window.location.reload()}
                className="flex items-center gap-2 px-4 py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Page</span>
              </button>
              <a
                href="/"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="flex items-center gap-2 px-4 py-2.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-zinc-800 text-xs font-medium transition-colors"
              >
                <Home className="w-3.5 h-3.5 text-blue-700" />
                <span>Go Home</span>
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
