import { useTranslation } from '../contexts/LanguageContext';
import './ModelLoadOverlay.css';

export interface ModelLoadOverlayProps {
  /**
   * 'download': the shared model is being fetched; 'loading': the scene is being built;
   * 'failed' and 'graphics': error cards (no model, or its picture is gone; retry then reloads the page).
   */
  phase: 'download' | 'loading' | 'failed' | 'graphics';
  /** Percentage 0 to 100 when known. */
  percent?: number | null;
  onRetry?: () => void;
  onSettings?: () => void;
}

/** Board and editor: progress while the model downloads and loads, and an error card with retry. */
export default function ModelLoadOverlay({ phase, percent, onRetry, onSettings }: ModelLoadOverlayProps) {
  const t = useTranslation();
  if (phase === 'failed' || phase === 'graphics') {
    const graphics = phase === 'graphics';
    return (
      <div className="model-load-overlay">
        <div className="model-load-card" role="alert">
          <p>{t(graphics ? 'app.graphics.lost' : 'app.model.failed')}</p>
          <div className="model-load-actions">
            {onRetry && <button type="button" onClick={onRetry}>{t(graphics ? 'app.graphics.reload' : 'app.model.retry')}</button>}
            {onSettings && <button type="button" onClick={onSettings}>{t('settings.title')}</button>}
          </div>
        </div>
      </div>
    );
  }
  const label = phase === 'download' ? t('app.model.downloading') : t('settings.reloadingModel');
  const value = typeof percent === 'number' && Number.isFinite(percent) ? Math.round(percent) : null;
  return (
    <div className="model-load-overlay">
      <div className="model-load-pill">
        <span className="model-load-spinner" aria-hidden="true" />
        {/* Only the phase is announced; the percentage is a progress bar, not a live region. */}
        <span role="status" aria-live="polite">{label}</span>
        {value !== null && (
          <span className="model-load-percent" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
            {t('app.model.percent', { percent: value })}
          </span>
        )}
      </div>
    </div>
  );
}
