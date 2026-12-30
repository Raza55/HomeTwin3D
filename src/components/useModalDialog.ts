import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', 'summary', '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    // checkVisibility: what a closed <details> hides still has a size
    .filter((el) => !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0 && (el.checkVisibility?.() ?? true));
}

/**
 * Dialog behaviour for a modal card: while open, focus moves inside, Tab and
 * Shift+Tab stay inside, Escape closes (also from inputs) and the opener gets
 * focus back afterwards. `escape: false` leaves Escape to a component with its own order.
 */
export function useModalDialog(ref: RefObject<HTMLElement>, open: boolean, onClose: () => void, { escape = true }: { escape?: boolean } = {}): void {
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
        if (!escape) return;
        // Leave Escape to an open picker or select inside the dialog.
        if (event.defaultPrevented) return;
        event.stopPropagation();
        event.preventDefault();
        closeRef.current();
        return;
      }
      // A native modal dialog inside keeps the focus itself.
      if (event.key !== 'Tab' || root.querySelector('dialog[open]')) return;
      const items = focusables(root);
      if (!items.length) { event.preventDefault(); root.focus({ preventScroll: true }); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === root || !root.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !root.contains(active))) { event.preventDefault(); first.focus(); }
    };
    // The focus can also be around the dialog, where the keys pass it: on the body once the focused button
    // was removed or disabled, on a surrounding dialog after a click beside this one.
    const onOuterKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && event.target !== root && event.target instanceof Node && event.target.contains(root)) onKeyDown(event);
    };
    root.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keydown', onOuterKeyDown);
    return () => {
      root.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keydown', onOuterKeyDown);
      if (opener && opener.isConnected && (!document.activeElement || document.activeElement === document.body || root.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, ref, escape]);
}
