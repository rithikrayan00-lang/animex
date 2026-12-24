import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Animex ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#08070F] text-[#F3F4F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111022] border border-white/10 rounded-xl p-6 space-y-4">
            <h1 className="text-xl font-display font-bold text-white">
              Something went wrong
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              We hit an unexpected issue while loading this view. Reloading the
              player will restore your session.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#7C3AED] hover:bg-[#9333EA] text-white font-semibold text-sm rounded-lg transition-colors"
            >
              Reload Animex
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
