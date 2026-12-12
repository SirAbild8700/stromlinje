/**
 * Fejllog (v0.35.1): fejl i programmet skrives med de seneste handlinger i Fejllog.txt i Mine data
 * (i browseren: localStorage), så ejeren kan sende den, hvis noget går galt "af og til".
 * Loggen bliver på computeren – intet sendes nogen steder hen.
 */
import { CURRENT_VERSION } from '../help/whatsNew';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { platform } from '../platform/platform';
import type { ItemRef } from '../model/types';

const recent: string[] = [];
const MAX_RECENT = 15;

const clock = () => new Date().toLocaleTimeString('da-DK');

/** Husk en handling (fx "Slet: 1 symbol (stik-1j)") til næste fejlrapport. */
export function noteAction(text: string) {
  recent.push(`${clock()} ${text}`);
  if (recent.length > MAX_RECENT) recent.shift();
}

/** Kort beskrivelse af nogle elementer (typer og symboler – ingen tekster fra projektet). */
export function refsText(refs: readonly ItemRef[]): string {
  const ed = useEditor.getState();
  const sheet = useProject.getState().project.sheets.find((s) => s.id === ed.activeSheetId);
  if (!refs.length) return 'intet';
  return refs
    .slice(0, 8)
    .map((r) => (r.kind === 'device' ? `symbol ${sheet?.devices.find((d) => d.id === r.id)?.symbolId ?? '(findes ikke)'}` : r.kind))
    .join(', ')
    .concat(refs.length > 8 ? ` … (${refs.length} i alt)` : '');
}

const selectionText = () => refsText(useEditor.getState().selection);

/** Teksten til loggen og til "Kopiér fejlbeskeden". */
export function errorReport(where: string, error: unknown, componentStack?: string | null): string {
  const e = error instanceof Error ? error : new Error(String(error));
  let state = '';
  try {
    const ed = useEditor.getState();
    state = [`Side: ${ed.section} · visning: ${ed.viewMode} · værktøj: ${ed.tool}${ed.sim.on ? ' · simulering slået til' : ''}`, `Markeret: ${selectionText()}`].join('\n');
  } catch {
    state = '(tilstanden kunne ikke læses)';
  }
  return [
    `=== ${new Date().toLocaleString('da-DK')} · Strømlinje ${CURRENT_VERSION} · ${where} ===`,
    `Fejl: ${e.message}`,
    state,
    recent.length ? `Seneste handlinger:\n${recent.map((r) => '  ' + r).join('\n')}` : 'Seneste handlinger: ingen',
    `Teknisk:\n${(e.stack ?? '').split('\n').slice(0, 12).join('\n')}`,
    componentStack ? `Komponenter:\n${componentStack.split('\n').filter(Boolean).slice(0, 12).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

let last = '';

/** Skriv fejlen i loggen. Giver rapporten tilbage. */
export function logError(where: string, error: unknown, componentStack?: string | null): string {
  const text = errorReport(where, error, componentStack);
  // Samme fejl flere gange i træk (fx ved hver gentegning) skrives kun én gang.
  const key = text.split('\n').slice(1, 2).join() + where;
  if (key !== last) {
    last = key;
    void platform.logError(text).catch(() => {});
  }
  console.error(text);
  return text;
}

/** Fejl uden for tegningen af brugerfladen (fx i et klik eller en timer). */
export function installErrorLog() {
  window.addEventListener('error', (e) => {
    // Harmløs besked fra browseren, når et panel skifter størrelse – ikke en fejl i programmet.
    if (!e.error && /ResizeObserver loop/i.test(e.message)) return;
    logError('Fejl', e.error ?? e.message);
  });
  window.addEventListener('unhandledrejection', (e) => logError('Fejl (baggrund)', e.reason));
}
