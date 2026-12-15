import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((el) => !el.closest('[inert]') && el.getClientRects().length > 0);
}

/**
 * Dialog behaviour for a modal card: while open, focus moves inside, Tab and
 * Shift+Tab stay inside, Escape closes (also from inputs) and the opener gets
 * focus back afterwards.
 */
export function useModalDialog(ref: RefObject<HTMLElement>, open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!root.contains(document.activeElement)) {
      const first = focusables(root)[0];
      (first ?? root).focus({ preventScroll: true });
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Leave Escape to an open picker or select inside the dialog.
        if (event.defaultPrevented) return;
        event.stopPropagation();
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables(root);
      if (!items.length) { event.preventDefault(); root.focus({ preventScroll: true }); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !root.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !root.contains(active))) { event.preventDefault(); first.focus(); }
    };
    root.addEventListener('keydown', onKeyDown, true);
    return () => {
      root.removeEventListener('keydown', onKeyDown, true);
      if (opener && opener.isConnected && (!document.activeElement || document.activeElement === document.body || root.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, ref]);
}
