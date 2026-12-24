import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { helpFor, type HelpPlace } from './fieldHelp';

/**
 * Det lille "?" ved felter, afsnit og knapper (v0.25). Holdes musen over (eller får det fokus), vises en kort
 * forklaring; et klik låser den fast, indtil man klikker et andet sted eller trykker Esc.
 */

const PlaceContext = createContext<HelpPlace | null>(null);

/** Sætter stedet for forklaringerne indenfor (fx 'kabel', så "Type" forklares som kabeltypen). */
export function HelpScope({ place, children }: { place: HelpPlace; children: ReactNode }) {
  return <PlaceContext.Provider value={place}>{children}</PlaceContext.Provider>;
}

export function useHelpPlace(): HelpPlace | null {
  return useContext(PlaceContext);
}

/** "?" med forklaringen til nøglen (feltets navn, "§afsnit", "knap:…"), eller ingenting, hvis der ikke er nogen. */
export function AutoHelp({ k, place }: { k: string; place?: HelpPlace }) {
  const ctx = useHelpPlace();
  const text = helpFor(k, place ?? ctx);
  return text ? <HelpTip text={text} title={k.replace(/^(§|knap:|værktøj:)/, '')} /> : null;
}

let openTip: (() => void) | null = null;

export function HelpTip({ text, title }: { text: string; title?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<'hover' | 'pinned' | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const close = () => {
    window.clearTimeout(timer.current);
    setShow(null);
  };
  const open = (how: 'hover' | 'pinned') => {
    if (openTip && openTip !== close) openTip();
    openTip = close;
    setShow(how);
  };

  useLayoutEffect(() => {
    if (!show || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = 280;
    const h = pop.current?.offsetHeight ?? 80;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - 24));
    const above = r.bottom + h + 10 > window.innerHeight && r.top - h - 10 > 0;
    setPos({ left, top: above ? r.top - h - 6 : r.bottom + 6, above });
  }, [show, text]);

  useEffect(() => {
    if (show !== 'pinned') return;
    const down = (e: MouseEvent) => {
      if (!btn.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) close();
    };
    // Esc lukker kun forklaringen – ikke også vinduet, den sidder i
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener('mousedown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('mousedown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', close, true);
    };
  }, [show]);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (openTip === close) openTip = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={'help-tip' + (show ? ' on' : '')}
        aria-label={`Forklaring${title ? `: ${title}` : ''}`}
        aria-expanded={!!show}
        tabIndex={0}
        data-testid="help-tip"
        onMouseEnter={() => {
          window.clearTimeout(timer.current);
          if (!show) timer.current = window.setTimeout(() => open('hover'), 250);
        }}
        onMouseLeave={() => {
          window.clearTimeout(timer.current);
          if (show === 'hover') timer.current = window.setTimeout(close, 150);
        }}
        onFocus={() => !show && open('hover')}
        onBlur={() => show === 'hover' && close()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          // Inde i et <label> må klikket ikke flytte fokus til feltet.
          e.preventDefault();
          e.stopPropagation();
          if (show === 'pinned') close();
          else open('pinned');
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') close();
        }}
      >
        ?
      </button>
      {show &&
        createPortal(
          <div
            ref={pop}
            className={'help-pop' + (pos?.above ? ' above' : '')}
            role="tooltip"
            data-testid="help-pop"
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
            onMouseEnter={() => window.clearTimeout(timer.current)}
            onMouseLeave={() => show === 'hover' && close()}
          >
            {title && <b>{title}</b>}
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
