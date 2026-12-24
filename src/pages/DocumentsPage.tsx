/**
 * Dokumentation (v0.29) under Kontrol: brugervejledning til huset og den samlede PDF-mappe til aflevering.
 */
import { useMemo, useState } from 'react';
import { setGuideNote, setGuideSection, setGuideText } from '../docs/actions';
import { folderOmit, folderParts, makeFolder, setFolderPart, useFolderProgress, guideDoc, type FolderGroup } from '../docs/folder';
import { buildGuide, emptyGuideSections, GUIDE_SECTION_LABEL, GUIDE_SECTIONS, guidePlaces } from '../docs/guide';
import { GuidePrint } from '../docs/GuidePrint';
import { Check, Field, TextInput } from '../panels/fields';
import { printDocument } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import { useSender } from '../quote/sender';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { alertDialog } from '../ui/dialogs';

const GROUPS: FolderGroup[] = ['Til beboerne', 'Tegninger', 'Tavle', 'Kontrol', 'Indkøb'];

const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function FolderCard() {
  const project = useProject((s) => s.project);
  const progress = useFolderProgress();
  const [result, setResult] = useState('');
  const parts = useMemo(() => folderParts(project), [project]);
  const omit = new Set(folderOmit(project));
  const chosen = parts.filter((p) => !omit.has(p.id));
  const cover = !omit.has('forside');

  const make = async () => {
    setResult('');
    try {
      const r = await makeFolder(project, cover);
      if (r && r !== 'print') setResult(`Gemt: ${r.filePath} (${r.pages} sider).`);
    } catch (e) {
      await alertDialog('PDF-mappen kunne ikke laves', String(e));
    }
  };

  return (
    <section className="card" data-testid="folder-card">
      <h3>Samlet PDF-mappe</h3>
      <p className="muted small">
        Alt i én PDF til aflevering – med forside, indholdsfortegnelse og sidetal. Hver del får sit eget papir (tegningerne fx A3 på tværs, som du sidst
        valgte under Udskriv).
      </p>
      <div className="folder-parts">
        <div data-testid="folder-part-forside">
          <Check checked={cover} onChange={(v) => setFolderPart('forside', v)} label="Forside med indholdsfortegnelse" help={false} />
        </div>
        {GROUPS.map((g) => {
          const list = parts.filter((p) => p.group === g);
          if (!list.length) return null;
          return (
            <div key={g} className="folder-group">
              <div className="folder-group-label">{g}</div>
              {list.map((p) => (
                <div key={p.id} className="folder-part-row" data-testid={`folder-part-${p.id}`}>
                  <Check checked={!omit.has(p.id)} onChange={(v) => setFolderPart(p.id, v)} label={p.title} help={false} />
                  <span className="muted small">{p.detail}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="btn-row folder-actions">
        <button className="primary" disabled={progress.running || chosen.length === 0} onClick={make} data-testid="folder-make">
          Lav PDF-mappe ({chosen.length} {chosen.length === 1 ? 'del' : 'dele'})…
        </button>
        {progress.running && (
          <span className="small" data-testid="folder-progress">
            {progress.step} af {progress.total}: {progress.label} …
          </span>
        )}
      </div>
      {result && (
        <p className="small ok-text" data-testid="folder-result">
          {result}
        </p>
      )}
    </section>
  );
}

function GuideCard() {
  const project = useProject((s) => s.project);
  const sender = useSender((s) => s.sender);
  const g = project.guide ?? {};
  const omit = new Set(g.omit ?? []);
  const empty = useMemo(() => new Set(emptyGuideSections(project)), [project]);
  const auto = useMemo(() => guidePlaces(project, {}), [project]);
  const contactAuto = [sender.contact.trim() || sender.name.trim(), sender.phone.trim() && `tlf. ${sender.phone.trim()}`, sender.email.trim()].filter(Boolean).join(', ');
  const goSender = () => useEditor.getState().set({ section: 'data' });

  return (
    <section className="card" data-testid="guide-card">
      <h3>Brugervejledning til huset</h3>
      <p className="muted small">
        Til dem, der bor i huset: hvad grupperne forsyner, fejlstrømsafbryderne, smarthome og hvor tavlen sidder. Indholdet hentes fra tegningen – skriv
        kun det, programmet ikke kan vide.
      </p>
      <div className="guide-sections">
        {GUIDE_SECTIONS.map((s) => (
          <div key={s} data-testid={`guide-section-${s}`}>
            <Check checked={!omit.has(s)} onChange={(v) => setGuideSection(s, v)} label={GUIDE_SECTION_LABEL[s]} help={false} />
            {empty.has(s) && <span className="muted small"> (intet på tegningen – kommer ikke med)</span>}
          </div>
        ))}
      </div>
      <Field label="Indledning">
        <TextInput multiline value={g.intro ?? ''} onChange={(v) => setGuideText('intro', v)} placeholder="Fx hvornår installationen er lavet, og hvad der er nyt." />
      </Field>
      <Field label="Tavlen sidder">
        <TextInput value={g.boardPlace ?? ''} onChange={(v) => setGuideText('boardPlace', v)} placeholder={auto.board || 'Fx i bryggerset bag døren'} />
      </Field>
      <Field label="Hovedafbryder">
        <TextInput value={g.mainSwitchPlace ?? ''} onChange={(v) => setGuideText('mainSwitchPlace', v)} placeholder={auto.mainSwitch || 'Fx øverst til venstre i tavlen'} />
      </Field>
      <Field label="Elmåler">
        <TextInput value={g.meterPlace ?? ''} onChange={(v) => setGuideText('meterPlace', v)} placeholder={auto.meter || 'Fx i skabet ved hoveddøren'} />
      </Field>
      <Field label="Kontakt ved fejl">
        <TextInput value={g.contact ?? ''} onChange={(v) => setGuideText('contact', v)} placeholder={contactAuto || 'Navn og telefonnummer'} />
      </Field>
      {!contactAuto && (
        <p className="muted small">
          Dit navn og telefonnummer kan også hentes fra{' '}
          <button className="link" onClick={goSender}>
            Mine oplysninger
          </button>
          .
        </p>
      )}
      <h4>Egen tekst under afsnittene</h4>
      {GUIDE_SECTIONS.filter((s) => !omit.has(s) && !empty.has(s)).map((s) => (
        <Field key={s} label={GUIDE_SECTION_LABEL[s]}>
          <TextInput multiline value={g.notes?.[s] ?? ''} onChange={(v) => setGuideNote(s, v)} placeholder="Vises nederst i afsnittet" />
        </Field>
      ))}
    </section>
  );
}

export function DocumentsPage() {
  const project = useProject((s) => s.project);
  const sender = useSender((s) => s.sender);
  const data = useMemo(() => buildGuide(project, sender), [project, sender]);
  const date = isoToday();
  const printGuide = () => printDocument(guideDoc(project));
  usePagePrint(printGuide);

  return (
    <div className="page docs-page" data-testid="docs-page">
      <div className="page-head">
        <h2>Dokumentation</h2>
        <div className="btn-row">
          <button onClick={printGuide} data-testid="guide-print">
            Udskriv brugervejledning…
          </button>
        </div>
      </div>
      <div className="docs-grid">
        <div className="docs-col">
          <FolderCard />
          <GuideCard />
        </div>
        <section className="card docs-preview">
          <h3>Brugervejledningen</h3>
          <div className="doc-paper print-doc light" data-testid="guide-preview">
            <GuidePrint data={data} date={date} />
          </div>
        </section>
      </div>
    </div>
  );
}
