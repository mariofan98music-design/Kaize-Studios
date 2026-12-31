import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('KAIZE ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) readable = parsed.error;
      } catch {
        // non-JSON error
      }
      return (
        <div className="min-h-screen bg-[#0A0A0C] text-[#F5F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#141418] border border-[#272730] rounded-xl p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-orange-500/15 text-orange-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="font-display text-xl font-semibold">Something went wrong</h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed break-words">{readable}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload KAIZE STUDIOS
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
