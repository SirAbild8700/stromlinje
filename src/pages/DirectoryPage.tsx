/**
 * Gruppefortegnelse (v0.29) under Tavle: en liste til tavlelågen (A4) og strimler til DIN-skinnerne i 17,5 mm-moduler,
 * udskrevet i virkelig størrelse.
 */
import { useMemo, useState } from 'react';
import { directoryBoard, directoryRows, boardStrips, modulesPerLine, splitStrips } from '../board/directory';
import { DirectoryPrint, StripsView } from '../board/DirectoryPrint';
import { Check, Field, NumberInput, Select, TextInput } from '../panels/fields';
import type { Project } from '../model/types';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { EmptyState, toGroups } from '../ui/EmptyState';

/** Strimlernes opsætning – huskes, mens programmet kører. */
export const stripPrefs = { paper: 'A4' as 'A4' | 'A3', heightMm: 12, colors: true, boardId: '' };

export function setDirectoryText(groupId: string, text: string) {
  useProject.getState().mutate((d) => {
    const g = d.groups.find((x) => x.id === groupId);
    if (!g) return;
    if (text.trim()) g.directoryText = text;
    else delete g.directoryText;
  });
}

/** Gruppefortegnelsen (A4-liste) til udskrift – også i PDF-mappen. */
export function directoryDoc(project: Project, boardId = stripPrefs.boardId): DocSpec {
  const { board } = directoryBoard(project, boardId);
  return { name: `${project.name} – gruppefortegnelse`, paper: 'A4', landscape: false, render: () => <DirectoryPrint project={project} boardName={board.name} /> };
}

/** Strimlerne til DIN-skinnerne i virkelig størrelse – også i PDF-mappen. */
export function stripsDoc(project: Project, prefs = stripPrefs): DocSpec {
  const { board } = directoryBoard(project, prefs.boardId);
  const strips = splitStrips(boardStrips(project, board), modulesPerLine(prefs.paper));
  return {
    name: `${project.name} – strimler til tavlen`,
    paper: prefs.paper,
    landscape: true,
    render: () => <StripsView strips={strips} heightMm={prefs.heightMm} colors={prefs.colors} boardName={board.name} />,
  };
}

export function DirectoryPage() {
  const project = useProject((s) => s.project);
  const [prefs, setPrefsState] = useState({ ...stripPrefs });
  const setPrefs = (patch: Partial<typeof stripPrefs>) => {
    Object.assign(stripPrefs, patch);
    setPrefsState({ ...stripPrefs });
  };
  const rows = useMemo(() => directoryRows(project), [project]);
  const { board, auto } = useMemo(() => directoryBoard(project, prefs.boardId), [project, prefs.boardId]);
  const strips = useMemo(() => splitStrips(boardStrips(project, board), modulesPerLine(prefs.paper)), [project, board, prefs.paper]);
  const boards = project.boards ?? [];
  const printList = () => printDocument(directoryDoc(project, prefs.boardId));
  usePagePrint(printList);

  if (rows.length === 0)
    return (
      <div className="page directory-page" data-testid="directory-page">
        <div className="page-head">
          <h2>Gruppefortegnelse</h2>
        </div>
        <EmptyState action={toGroups} testId="directory-empty">
          Listen til tavlelågen og strimlerne til DIN-skinnerne laves af grupperne, så opret dem først.
        </EmptyState>
      </div>
    );

  return (
    <div className="page directory-page" data-testid="directory-page">
      <div className="page-head">
        <h2>Gruppefortegnelse</h2>
        <div className="btn-row">
          <button onClick={printList} data-testid="directory-print">
            Udskriv liste (A4)…
          </button>
          <button className="primary" onClick={() => printDocument(stripsDoc(project, prefs))} data-testid="strips-print">
            Udskriv strimler…
          </button>
        </div>
      </div>
      <p className="muted small">
        Listen sættes i tavlelågen, og strimlerne klippes ud og sættes over komponenterne på DIN-skinnerne. Teksten pr. gruppe er det, programmet kan se på
        tegningen; skriv din egen, hvis du vil have en anden.
      </p>

      <section className="card" data-testid="directory-list">
        <h3>Liste til tavlelågen</h3>
        <table className="grid-table dir-edit">
          <thead>
            <tr>
              <th>Gruppe</th>
              <th>Sikring</th>
              <th>Fejlstrømsafbryder</th>
              <th>Fase</th>
              <th>Forsyner (tekst på fortegnelsen)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.group.id} data-testid={`dir-row-${r.group.number}`}>
                <td>
                  <span className="swatch inline" style={{ background: r.group.color }} /> {r.group.number} {r.group.name}
                </td>
                <td>{r.protection}</td>
                <td>{r.rcd}</td>
                <td>{r.phase}</td>
                <td className="dir-text">
                  <TextInput value={r.group.directoryText ?? ''} onChange={(v) => setDirectoryText(r.group.id, v)} placeholder={r.auto} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card" data-testid="directory-strips">
        <h3>Strimler til DIN-skinnerne</h3>
        <div className="dir-opts">
          {boards.length > 1 && (
            <Field label="Tavle">
              <Select value={board.id} options={boards.map((b) => ({ value: b.id, label: b.name }))} onChange={(v) => setPrefs({ boardId: v })} />
            </Field>
          )}
          <Field label="Papir">
            <Select
              value={prefs.paper}
              options={[
                { value: 'A4', label: 'A4 på langs (lange skinner deles)' },
                { value: 'A3', label: 'A3 på langs' },
              ]}
              onChange={(v) => setPrefs({ paper: v })}
            />
          </Field>
          <Field label="Strimlens højde">
            <NumberInput value={prefs.heightMm} onChange={(v) => setPrefs({ heightMm: v ?? 12 })} unit="mm" min={6} max={40} />
          </Field>
          <Check checked={prefs.colors} onChange={(v) => setPrefs({ colors: v })} label="Gruppens farve som streg" />
        </div>
        {auto ? (
          <p className="small warn-text">
            Tavlen er ikke designet endnu, så komponenterne er placeret automatisk. Ret placeringen under{' '}
            <button className="link" onClick={() => useEditor.getState().set({ section: 'tavledesign' })}>
              Tavledesign
            </button>
            , så passer strimlerne til din tavle.
          </p>
        ) : (
          <p className="muted small">
            Fra tavledesignet "{board.name}": {board.rows} skinner á {board.modulesPerRow} moduler (17,5 mm).
          </p>
        )}
        <div className="strips-preview light">
          <StripsView strips={strips} heightMm={prefs.heightMm} colors={prefs.colors} />
        </div>
      </section>
    </div>
  );
}
