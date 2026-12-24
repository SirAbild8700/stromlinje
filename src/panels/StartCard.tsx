/**
 * "Hvordan vil du begynde?" midt på en tom tegning (v0.38). Valgene er dem under Hus. Kortet forsvinder, så snart man
 * tegner eller vælger et værktøj, og kan lukkes for det enkelte ark.
 */
import { useState } from 'react';
import { activeSheet, importUnderlayCmd, openProjectCmd, openProjectPath, recentFiles } from '../app/commands';
import { dayText, projectIsEmpty, sheetIsEmpty } from '../app/start';
import { usePlanDialog } from '../plan/actions';
import { useEditor } from '../store/editorStore';
import { findSheet, useProject } from '../store/projectStore';

/** Ark, hvor kortet er lukket (huskes, mens programmet kører). */
const closed = new Set<string>();

const ed = () => useEditor.getState();

function startWithRooms() {
  ed().setHouseMode('plan');
  usePlanDialog.getState().open({ mode: 'new', origin: { x: 0, y: 0 } });
}

async function startOverPlan() {
  await importUnderlayCmd();
  // Med kendt målestok kan væggene tegnes ovenpå med det samme (ellers er man i gang med at kalibrere)
  if (activeSheet()?.underlay?.calibrated && ed().tool === 'select') {
    const { statusMessage } = ed();
    ed().setHouseMode('vaegge');
    ed().set({ statusMessage });
  }
}

const CHOICES = [
  { id: 'plan', title: 'Tast rummenes mål', text: 'Rum for rum med indvendige mål – væggene lægges selv', run: startWithRooms },
  { id: 'underlag', title: 'Tegn over en plantegning', text: 'Indlæs en PDF eller et billede, og tegn væggene ovenpå', run: () => void startOverPlan() },
  { id: 'fri', title: 'Tegn frit', text: 'Vægge eller rum i fri hånd', run: () => ed().setHouseMode('vaegge') },
];

export function StartCard() {
  const project = useProject((s) => s.project);
  const hasFile = useProject((s) => !!s.fileName);
  const sheetId = useEditor((s) => s.activeSheetId);
  const idle = useEditor((s) => s.tool === 'select' || s.tool === 'pan');
  const [, redraw] = useState(0);
  const sheet = findSheet(project, sheetId);
  if (!sheet || !idle || closed.has(sheet.id) || !sheetIsEmpty(sheet)) return null;
  const fresh = !hasFile && projectIsEmpty(project);
  const recent = fresh ? recentFiles().slice(0, 4) : [];
  return (
    <section className="start-card" aria-labelledby="start-title" data-testid="start-card">
      <button
        className="start-close"
        onClick={() => {
          closed.add(sheet.id);
          redraw((n) => n + 1);
        }}
        title="Luk (valgene ligger også under Hus)"
        aria-label="Luk"
        data-testid="start-close"
      >
        ×
      </button>
      <h2 id="start-title">{project.sheets.length > 1 ? `Hvordan vil du begynde på ${sheet.name}?` : 'Hvordan vil du begynde?'}</h2>
      <div className="start-choices">
        {CHOICES.map((c, i) => (
          <button key={c.id} className={i === 0 ? 'first' : ''} onClick={c.run} data-testid={`start-${c.id}`}>
            <b>{c.title}</b>
            <span>{c.text}</span>
          </button>
        ))}
      </div>
      {fresh && (
        <div className="start-recent" data-testid="start-recent">
          {recent.length > 0 && <h3>Seneste projekter</h3>}
          {recent.map((r) => (
            <button key={r.path} className="start-file" onClick={() => void openProjectPath(r.path)} title={r.path}>
              <span>{r.name.replace(/\.strl$/i, '')}</span>
              <span className="muted">{dayText(r.openedAt)}</span>
            </button>
          ))}
          <button className="link" onClick={() => void openProjectCmd()} data-testid="start-open">
            {recent.length > 0 ? 'Åbn et andet projekt …' : 'Åbn et projekt …'}
          </button>
        </div>
      )}
    </section>
  );
}
