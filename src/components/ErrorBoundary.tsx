import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, Home } from './icons';

interface Props {
  children: ReactNode;
  /** Returns to a known-good screen instead of reloading the whole app. */
  onGoHome?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches rendering errors so one broken screen cannot take the whole app down.
 *
 * The `@ts-ignore` comments and `(this as any)` casts this class used to carry were not
 * necessary — they were papering over the fact that `@types/react` was missing from the project,
 * which left `Component` untyped. With the types installed the class checks normally.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    error: null
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled React Error caught by ErrorBoundary:', error, errorInfo);
  }

  private reset = () => this.setState({ hasError: false, error: null });

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="screen min-h-screen grid place-items-center">
        <div className="w-full max-w-md space-y-3">
          <h3 className="title-hand text-[34px]">Something went wrong</h3>
          <p className="text-[var(--text-2)]">
            This screen ran into an unexpected problem. Your documents and annotations are safe on disk — nothing was lost.
          </p>
          {/* The message itself, because a desktop user has no developer console to open. */}
          {this.state.error?.message && <p className="font-mono text-[11.5px] text-[var(--muted)] break-words">{this.state.error.message}</p>}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={this.reset} className="btn">
              <RefreshCw />
              Try Again
            </button>
            <button
              type="button"
              onClick={() => {
                this.reset();
                // Prefer the in-app navigator. `window.location` still works as a fallback, but
                // in the desktop app a hard document load throws away all unsaved screen state.
                this.props.onGoHome?.();
              }}
              className="btn primary"
            >
              <Home />
              Go Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
