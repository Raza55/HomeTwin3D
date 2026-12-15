import { useEffect, useState } from 'react';
import { COMMAND_FAILED_EVENT, type CommandFailedDetail, type CommandFailureReason } from '../services/haWebSocket';
import { useTranslation } from '../contexts/LanguageContext';
import './CommandNotice.css';

const VISIBLE_MS = 4000;

/** Short notice below the HUD logo when a device command could not be sent or failed. */
export default function CommandNotice() {
  const t = useTranslation();
  const [reason, setReason] = useState<CommandFailureReason | null>(null);
  const [seq, setSeq] = useState(0);

  useEffect(() => {
    const onFailed = (event: Event) => {
      const detail = (event as CustomEvent<CommandFailedDetail>).detail;
      setReason(detail?.reason === 'offline' ? 'offline' : 'failed');
      setSeq((n) => n + 1);
    };
    window.addEventListener(COMMAND_FAILED_EVENT, onFailed);
    return () => window.removeEventListener(COMMAND_FAILED_EVENT, onFailed);
  }, []);

  useEffect(() => {
    if (!reason) return;
    const timer = setTimeout(() => setReason(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [reason, seq]);

  // The live region stays mounted so screen readers announce each new text.
  return (
    <div className={`command-notice${reason ? ' visible' : ''}`} role="status" aria-live="polite">
      {reason ? t(reason === 'offline' ? 'command.offline' : 'command.failed') : ''}
    </div>
  );
}
