import { useEffect, useRef } from 'react';

let leaving: ReturnType<typeof setTimeout> | undefined;

/**
 * The back button of the system (Android, swipe from the edge) closes a page that lies above
 * the board instead of leaving the board: the open page has a history entry of its own.
 */
export function useBackButton(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    clearTimeout(leaving);
    // Already there after a reload, and when StrictMode mounts twice.
    if (!history.state?.overlay) history.pushState({ ...history.state, overlay: true }, '');
    const back = () => latest.current();
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('popstate', back);
      // Closed in another way. A link to another page has already put its own entry on top.
      leaving = setTimeout(() => { if (history.state?.overlay) history.back(); });
    };
  }, [open]);
}
