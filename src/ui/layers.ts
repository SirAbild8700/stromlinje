/**
 * Lag over siden (v0.36): vinduer og menuer. Det øverste lag ejer tastaturet – ingen genveje når igennem til tegningen
 * eller siden bagved – og Esc lukker altid det øverste. Alle andre lyttere på vinduet skal spørge `layerHasKey(e)`.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

interface Layer {
  close: () => void;
  /** Tab bliver inden for dette element (vinduer). Menuer har ingen fælde. */
  trap: () => HTMLElement | null;
}

const stack: Layer[] = [];

/** Taster, der blev trykket, mens et lag var åbent (også selv om tasten selv lukkede laget). */
const owned = new WeakSet<Event>();

/** Hører tasten til et åbent vindue eller en menu? Så skal siden og tegningen ikke bruge den. */
export function layerHasKey(e: KeyboardEvent): boolean {
  return owned.has(e);
}

/** Et felt med tekst i – ikke afkrydsning og rullelister, hvor Ctrl+Z ikke har sin egen betydning. */
export function isWriting(t: EventTarget | null): boolean {
  if (t instanceof HTMLInputElement) return !['checkbox', 'radio', 'range', 'color', 'button'].includes(t.type);
  return t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable);
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

function onKeyDown(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top || !owned.has(e)) return;
  if (e.key === 'Escape') {
    // Et felt eller en forklaring inde i vinduet kan selv have brugt Esc
    if (!e.defaultPrevented) {
      e.preventDefault();
      top.close();
    }
    return;
  }
  const el = top.trap();
  if (e.key === 'Tab' && el) {
    const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    const first = all[0];
    const last = all[all.length - 1];
    const cur = document.activeElement;
    if (!first) e.preventDefault();
    else if (!el.contains(cur) || (e.shiftKey ? cur === first || cur === el : cur === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }
}

// Lytterne ligger her og ikke i App, så vinduerne også kan lukkes, når fejlskærmen vises.
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => void (stack.length && owned.add(e)), true);
  window.addEventListener('keydown', onKeyDown);
}

/** Åbn et lag, så længe `open` er sand. Med `trap` bliver Tab inden for elementet. */
export function useLayer(open: boolean, onClose: () => void, trap?: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    if (!open) return;
    const layer: Layer = { close: () => close.current(), trap: () => trap?.current ?? null };
    stack.push(layer);
    return () => {
      const i = stack.indexOf(layer);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [open, trap]);
}
