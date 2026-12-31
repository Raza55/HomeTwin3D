import { useState, useRef, useCallback } from 'react';
import { uploadModel } from '../../../services/configApi';
import { errorText } from '../../../services/textError';
import { getSharedPin, isSharedEnabled } from '../../../services/sharedStore';
import { SIMULATION_MODEL_URL } from '../../../data/simulationData';
import { useTranslation } from '../../../contexts/LanguageContext';

interface Props {
  onComplete: () => void;
}

/** Above this size the model still works, but phones and tablets need noticeably longer. */
const LARGE_MODEL_BYTES = 40 * 1024 * 1024;

export default function ModelUploadStep({ onComplete }: Props) {
  const t = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // uploadModel publishes to the shared installation when this browser holds the
  // write PIN; the sample model must never replace the shared model.
  const [sampleAllowed] = useState(() => !(isSharedEnabled() && getSharedPin()));

  const handleFile = useCallback((f: File) => {
    if (!f.name.toLowerCase().endsWith('.glb')) {
      setError(t('onboarding.onlyGlb'));
      return;
    }
    setFile(f);
    setError('');
  }, [t]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [handleFile]);

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      await uploadModel(file);
      setUploading(false);
      onComplete();
    } catch (error) {
      setError(errorText(error, t, 'onboarding.uploadFailed'));
      setUploading(false);
    }
  };

  const handleSample = async () => {
    if (!sampleAllowed) return;
    setUploading(true);
    setError('');
    try {
      const response = await fetch(SIMULATION_MODEL_URL);
      if (!response.ok) throw new Error(String(response.status));
      // Keep the configuration as it is: the sample only gives the board a model.
      await uploadModel(await response.blob(), false);
      setUploading(false);
      onComplete();
    } catch {
      setError(t('onboarding.sampleModelFailed'));
      setUploading(false);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="onboarding-step">
      <div>
        <h1>{t('onboarding.modelTitle')}</h1>
        <h2>{t('onboarding.modelSubtitle')}</h2>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".glb"
        tabIndex={-1}
        aria-hidden="true"
        style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          // Reset so re-selecting the same file still triggers onChange
          e.target.value = '';
        }}
      />
      <div
        className={`onboarding-upload${dragOver ? ' drag-over' : ''}${file ? ' has-file' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={file ? `${file.name} (${formatSize(file.size)})` : t('onboarding.dropGlb')}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
      >
        <div className="onboarding-upload-icon" aria-hidden="true">{file ? '✓' : '↥'}</div>
        <div className="onboarding-upload-text">
          {file ? '' : t('onboarding.dropGlb')}
        </div>
        {file && (
          <div className="onboarding-upload-file">
            {file.name} ({formatSize(file.size)})
          </div>
        )}
        {uploading && (
          <div className="onboarding-upload-progress indeterminate" role="progressbar" aria-label={t('onboarding.uploading')}>
            <div className="onboarding-upload-progress-fill" />
          </div>
        )}
      </div>

      {file && file.size > LARGE_MODEL_BYTES && (
        <div className="onboarding-warning" role="note">{t('onboarding.largeModelWarning')}</div>
      )}

      {error && (
        <div className="onboarding-status error" role="alert">{error}</div>
      )}

      <div className="onboarding-tips">
        <div className="onboarding-tips-title">{t('onboarding.tips')}</div>
        <ul>
          <li>{t('onboarding.modelTipBlender')}</li>
          <li>{t('onboarding.modelTip1')}</li>
          <li>{t('onboarding.modelTip2')}</li>
          <li>{t('onboarding.modelTip3')}</li>
          <li>{t('onboarding.modelTip4')}</li>
          {sampleAllowed && <li>{t('onboarding.sampleModelHint')}</li>}
        </ul>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="onboarding-btn primary"
          onClick={handleUpload}
          disabled={!file || uploading}
        >
          {uploading ? t('onboarding.uploading') : t('onboarding.uploadContinue')}
        </button>
        {sampleAllowed && (
          <button
            className="onboarding-btn"
            onClick={() => void handleSample()}
            disabled={uploading}
          >
            {t('onboarding.useSampleModel')}
          </button>
        )}
      </div>
    </div>
  );
}
