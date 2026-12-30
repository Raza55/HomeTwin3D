import { useEffect, useState } from 'react';
import { COMMAND_FAILED_EVENT, type CommandFailedDetail, type CommandFailureReason } from '../services/haWebSocket';
import { useTranslation } from '../contexts/LanguageContext';
import './CommandNotice.css';

const VISIBLE_MS = 4000;
/** A new socket after waking up or a WLAN change is usually there within moments. Only visible time counts. */
const LOST_AFTER_MS = 5000;

interface Props {
  /** The board had a connection and lost it; stays true through every reconnect attempt. */
  connectionLost?: boolean;
  /** Home Assistant rejected the token: waiting does not help. */
  authError?: boolean;
}

/**
 * Notice below the HUD logo: for a moment when a device command could not be sent or
 * failed, and permanently while the connection to Home Assistant is lost.
 */
export default function CommandNotice({ connectionLost = false, authError = false }: Props) {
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

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!connectionLost) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      setWaited(false);
      if (!document.hidden) timer = setTimeout(() => setWaited(true), LOST_AFTER_MS);
    };
    wait();
    document.addEventListener('visibilitychange', wait);
    return () => { document.removeEventListener('visibilitychange', wait); clearTimeout(timer); setWaited(false); };
  }, [connectionLost]);

  const text = reason ? t(reason === 'offline' ? 'command.offline' : 'command.failed')
    : connectionLost && waited ? t(authError ? 'dashboard.homeWarnings.auth_error' : 'connection.lost') : '';

  // The live region stays mounted so screen readers announce each new text.
  return (
    <div className={`command-notice${text ? ' visible' : ''}`} role="status" aria-live="polite">
      {text}
    </div>
  );
}
