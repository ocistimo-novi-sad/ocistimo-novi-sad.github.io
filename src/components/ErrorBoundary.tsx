import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { EmptyState } from './ui/EmptyState';
import { flushCrashlytics, reportError } from '../services/crashlytics';

/**
 * Catches a render error anywhere below it. Without it React unmounts the whole
 * app and leaves an empty page, so the visitor gets a short message and a way
 * to reload instead (#124).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
    // React already caught it, so Crashlytics would not see it on its own.
    reportError(error, { source: 'error-boundary', componentStack: info.componentStack ?? '' });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="app-error" role="alert">
        <EmptyState
          icon={<TriangleAlert size={20} />}
          title="Nešto nije u redu"
          description="Osveži stranicu."
          action={
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                void flushCrashlytics().finally(() => window.location.reload());
              }}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Osveži
            </button>
          }
        />
      </main>
    );
  }
}
