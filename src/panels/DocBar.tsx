/** Fortryd, Gentag og Gem i menulinjen, projektets navn med "gemt 10.42", og korte beskeder på alle sider (v0.36). */
import { useEffect, useState } from 'react';
import { redo, saveProject, undo } from '../app/commands';
import { historyWorksOn } from '../app/history';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';

const Icon = ({ d }: { d: string[] }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);

export function DocButtons() {
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const dirty = useProject((s) => s.dirty);
  const here = useEditor((s) => historyWorksOn(s.section));
  const off = 'Priser, varer og tabelværdier ligger på computeren og er ikke med i Fortryd';
  return (
    <div className="doc-buttons" role="group" aria-label="Fortryd og gem">
      <button onClick={undo} disabled={!canUndo || !here} title={here ? 'Fortryd den seneste ændring i projektet (Ctrl+Z)' : off} aria-label="Fortryd" data-testid="btn-undo">
        <Icon d={['M9 14L4 9l5-5', 'M4 9h10a6 6 0 010 12h-3']} />
        <span>Fortryd</span>
      </button>
      <button onClick={redo} disabled={!canRedo || !here} title={here ? 'Gentag det, du lige har fortrudt (Ctrl+Y)' : off} aria-label="Gentag" data-testid="btn-redo">
        <Icon d={['M15 14l5-5-5-5', 'M20 9H10a6 6 0 000 12h3']} />
        <span>Gentag</span>
      </button>
      <button className={dirty ? 'unsaved' : ''} onClick={() => void saveProject(false)} title="Gem projektet (Ctrl+S)" aria-label="Gem" data-testid="btn-save">
        <Icon d={['M5 3h11l3 3v15H5z', 'M8 3v5h7V3', 'M8 21v-7h8v7']} />
        <span>Gem</span>
      </button>
    </div>
  );
}

/** "10.42" – eller med dato, hvis det ikke er i dag. */
export function savedTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === now.toDateString() ? time : `${d.getDate()}.${d.getMonth() + 1}. kl. ${time}`;
}

export function DocState() {
  const name = useProject((s) => s.project.name);
  const dirty = useProject((s) => s.dirty);
  const savedAt = useProject((s) => s.savedAt);
  const hasFile = useProject((s) => !!s.fileName);
  const text = dirty ? 'ikke gemt' : savedAt ? `gemt ${savedTime(savedAt)}` : hasFile ? 'gemt' : '';
  return (
    <div className="doc-title" title={dirty ? `${name} – der er ændringer, som ikke er gemt (Ctrl+S)` : name}>
      <span className="doc-name">{name}</span>
      {text && (
        <span className={'doc-state' + (dirty ? ' unsaved' : '')} data-testid="doc-state">
          {text}
        </span>
      )}
    </div>
  );
}

const SHOW_MS = 6000;

/**
 * Korte beskeder ("Gemt: …", "Fortrudt: …") på de sider, der ikke har tegningens statuslinje. Samme sted: nederst til
 * venstre. De forsvinder af sig selv.
 */
export function PageMessage() {
  const section = useEditor((s) => s.section);
  const msg = useEditor((s) => s.statusMessage);
  const [shown, setShown] = useState<string | null>(null);
  // Beskeder fra tegningen (fx "klik for at placere") følger ikke med over på en anden side
  const [from, setFrom] = useState({ section, msg });
  if (from.section !== section) {
    setFrom({ section, msg });
    setShown(null);
  } else if (from.msg !== msg) {
    setFrom({ section, msg });
    setShown(msg);
  }
  useEffect(() => {
    if (!shown || section === 'tegning') return;
    const t = setTimeout(() => {
      // Ryddes helt, så den samme besked kan vises igen (fx to gem i træk)
      if (useEditor.getState().statusMessage === shown) useEditor.getState().set({ statusMessage: null });
      setShown(null);
    }, SHOW_MS);
    return () => clearTimeout(t);
  }, [shown, section]);
  if (section === 'tegning') return null;
  return (
    <div className="page-message-area" aria-live="polite">
      {shown && (
        <div className="page-message" data-testid="page-message">
          {shown}
        </div>
      )}
    </div>
  );
}
