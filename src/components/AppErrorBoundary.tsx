import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import { isChunkLoadError, reloadOnce } from '../services/buildWatch';
import './AppErrorBoundary.css';

function ErrorCard() {
  const t = useTranslation();
  return (
    <div className="app-error" role="alert">
      <div className="app-error-card">
        <h1>{t('app.error.title')}</h1>
        <p>{t('app.error.text')}</p>
        <button type="button" onClick={() => window.location.reload()}>{t('common.reload')}</button>
      </div>
    </div>
  );
}

interface State { error: unknown; reloading: boolean }

interface Props {
  children: ReactNode;
  /** A new value (the route) clears a shown error, so back navigation works. */
  resetKey?: string;
}

/**
 * Keeps a render error or a failed lazy chunk from unmounting the whole app.
 * Stale chunks after an update reload the page once (at most once a minute);
 * every other error shows a card with a reload button. No Home Assistant data
 * is shown here.
 */
export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null, reloading: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error ?? new Error('Unknown render error') };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[App] Render error:', error, info.componentStack);
    if (isChunkLoadError(error) && reloadOnce()) this.setState({ reloading: true });
  }

  componentDidUpdate(previous: Props): void {
    if (previous.resetKey !== this.props.resetKey && this.state.error !== null && !this.state.reloading) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error === null) return this.props.children;
    if (this.state.reloading) return <div className="app-loading" role="status">HomeTwin3D …</div>;
    return <ErrorCard />;
  }
}
