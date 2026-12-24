/**
 * Fælles ramme for alle vinduer (v0.36): baggrund, Esc, Tab inden for vinduet og markøren tilbage, hvor den var.
 * Brug altid denne til nye vinduer, så tasterne ikke når tegningen bagved.
 */
import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { useLayer } from './layers';

export function Modal({
  label,
  onClose,
  className,
  wide,
  testid,
  backdropCloses = true,
  onKeyDown,
  children,
}: {
  /** Vinduets navn (læses op af skærmlæsere). */
  label: string;
  onClose: () => void;
  className?: string;
  wide?: boolean;
  testid?: string;
  /** Klik udenfor lukker (slå fra, når noget kan gå tabt). */
  backdropCloses?: boolean;
  onKeyDown?: HTMLAttributes<HTMLDivElement>['onKeyDown'];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(true, onClose, ref);
  const before = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.contains(document.activeElement)) {
      before.current = document.activeElement as HTMLElement | null;
      // Har vinduet ikke selv valgt et felt (autoFocus), får vinduet markøren
      el?.focus({ preventScroll: true });
    }
    return () => {
      // Markøren tilbage, hvor den var – hvis den ikke allerede er flyttet et andet sted hen
      const cur = document.activeElement;
      const b = before.current;
      if (b?.isConnected && b !== document.body && (!cur || cur === document.body || el?.contains(cur))) b.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => backdropCloses && e.target === e.currentTarget && onClose()}>
      <div
        className={'modal' + (wide ? ' wide' : '') + (className ? ' ' + className : '')}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid={testid}
        tabIndex={-1}
        ref={ref}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </div>
  );
}
