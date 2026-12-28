import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { isElectron, platform } from '../platform/platform';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { alertDialog } from '../ui/dialogs';
import { Modal } from '../ui/Modal';
import { NICE_SCALES, pageLayout, type PrintOptions } from './layout';
import { PrintPage } from './PrintPages';
import { fadedOn } from '../app/fade';
import { filterSummary, isFilterActive } from '../filter/filter';

/** Udskrift af dokumentsider (tabeller), der flyder over flere sider. */
export interface DocJob {
  kind: 'doc';
  name: string;
  paper: 'A4' | 'A3';
  landscape: boolean;
  render: () => ReactNode;
}

/** I stedet for "Gem som PDF": kaldes, når siderne er klar (PDF-mappen laver én del ad gangen). `done` kaldes bagefter. */
interface JobOutput {
  output?: () => Promise<void>;
  done?: (error?: unknown) => void;
}

/** Et dokument eller ark til udskrift – uden `kind`, som sættes her. */
export type DocSpec = Omit<DocJob, 'kind'>;
export type SheetSpec = PrintOptions;

type Job = ((PrintOptions & { kind?: 'sheets' }) | DocJob) & JobOutput;

const usePrintJob = create<{ job: Job | null; set: (j: Job | null) => void }>((set) => ({
  job: null,
  set: (job) => set({ job }),
}));

/** Udskriv/gem som PDF en side med tabeller (gruppefortegnelse, materialeliste). */
export function printDocument(job: DocSpec) {
  usePrintJob.getState().set({ ...job, kind: 'doc' });
}

/** De udskriftsvalg, der sidst blev brugt til ark (PDF-mappen bruger dem til tegningerne). */
export function lastSheetOptions(): Omit<PrintOptions, 'sheetIds'> {
  return { ...lastOptions };
}

/**
 * Læg et dokument eller ark i udskriftsområdet og kald `output`, når siderne er tegnet (fx én del af PDF-mappen).
 * Promise'en er færdig, når udskriftsområdet er ryddet igen.
 */
export function renderForOutput(job: ({ kind: 'doc' } & DocSpec) | ({ kind: 'sheets' } & SheetSpec), output: () => Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    usePrintJob.getState().set({ ...job, output, done: (err) => (err ? reject(err) : resolve()) });
  });
}

let lastOptions: Omit<PrintOptions, 'sheetIds'> = {
  paper: 'A3',
  landscape: true,
  scale: 'fit',
  legend: true,
  underlay: true,
  color: true,
  cableLabels: false,
  footer: true,
};

export function PrintDialog() {
  const show = useEditor((s) => s.showPrint);
  const project = useProject((s) => s.project);
  const filter = useEditor((s) => s.filter);
  const fade = useEditor((s) => s.fade);
  const activeSheetId = useEditor((s) => s.activeSheetId);
  const [o, setO] = useState<PrintOptions>({ ...lastOptions, sheetIds: [] });

  useEffect(() => {
    if (show) setO({ ...lastOptions, sheetIds: activeSheetId ? [activeSheetId] : [project.sheets[0].id] });
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show) return null;
  const close = () => useEditor.getState().set({ showPrint: false });
  const previewSheet = project.sheets.find((s) => s.id === (o.sheetIds[0] ?? activeSheetId)) ?? project.sheets[0];
  const layout = pageLayout(project, previewSheet, o);
  const up = (p: Partial<PrintOptions>) => setO({ ...o, ...p });
  const toggleSheet = (id: string) =>
    up({ sheetIds: o.sheetIds.includes(id) ? o.sheetIds.filter((x) => x !== id) : project.sheets.filter((s) => s.id === id || o.sheetIds.includes(s.id)).map((s) => s.id) });

  const start = () => {
    if (o.sheetIds.length === 0) return;
    const { sheetIds: _ignored, ...rest } = o;
    lastOptions = rest;
    close();
    usePrintJob.getState().set({ ...o, kind: 'sheets' });
  };

  return (
    <Modal label="Udskriv" onClose={close} wide className="print-dialog">
      <h3>Udskriv / gem som PDF</h3>
      <div className="print-grid">
        <div className="print-options">
          <div className="field">
            <span className="field-label">Ark</span>
            {project.sheets.map((s) => (
              <label key={s.id} className="check">
                <input type="checkbox" checked={o.sheetIds.includes(s.id)} onChange={() => toggleSheet(s.id)} />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
          <div className="row2">
            <label className="field">
              <span className="field-label">Papir</span>
              <select value={o.paper} onChange={(e) => up({ paper: e.target.value as 'A4' | 'A3' })}>
                <option value="A4">A4</option>
                <option value="A3">A3</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Retning</span>
              <select value={o.landscape ? 'l' : 'p'} onChange={(e) => up({ landscape: e.target.value === 'l' })}>
                <option value="l">Liggende</option>
                <option value="p">Stående</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">Målestok</span>
            <select value={String(o.scale)} onChange={(e) => up({ scale: e.target.value === 'fit' ? 'fit' : Number(e.target.value) })}>
              <option value="fit">Tilpas til siden (bliver 1:{pageLayout(project, previewSheet, { ...o, scale: 'fit' }).scale})</option>
              {NICE_SCALES.filter((s) => s >= 10).map((s) => (
                <option key={s} value={s}>
                  1:{s}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={o.legend} onChange={(e) => up({ legend: e.target.checked })} />
            <span>Signaturforklaring og grupper</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={o.underlay} onChange={(e) => up({ underlay: e.target.checked })} />
            <span>Medtag plantegning (underlag)</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={o.color} onChange={(e) => up({ color: e.target.checked })} />
            <span>Farver efter gruppe</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={o.cableLabels} onChange={(e) => up({ cableLabels: e.target.checked })} />
            <span>Kabelbetegnelser</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={!!o.wallLengths} onChange={(e) => up({ wallLengths: e.target.checked })} />
            <span>Væglængder</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={o.footer} onChange={(e) => up({ footer: e.target.checked })} />
            <span>Linje med projekt, ark og målestok</span>
          </label>
          {isFilterActive(filter) && (
            <label className="check" title="Det, der er filtreret fra, nedtones eller skjules som på tegningen">
              <input
                type="checkbox"
                checked={filter.inPrint}
                onChange={(e) => useEditor.getState().set({ filter: { ...filter, inPrint: e.target.checked } })}
                data-testid="print-filter"
              />
              <span>Brug filteret: {filterSummary(project, filter)}</span>
            </label>
          )}
          {o.sheetIds.some((id) => {
            const s = project.sheets.find((x) => x.id === id);
            const f = s && fadedOn(s, fade.sheets[id]);
            return !!f && f.dim.length + f.hide.length > 0;
          }) && (
            <label className="check" title="Uden flueben er alt med på udskriften">
              <input type="checkbox" checked={fade.inPrint} onChange={(e) => useEditor.getState().set({ fade: { ...fade, inPrint: e.target.checked } })} data-testid="print-fade" />
              <span>Dæmp og skjul som på tegningen</span>
            </label>
          )}
        </div>
        <div className="print-preview" style={{ aspectRatio: `${layout.paperW} / ${layout.paperH}` }}>
          <PrintPage project={project} sheet={previewSheet} options={o} preview />
        </div>
      </div>
      <div className="modal-buttons">
        <button onClick={close}>Annuller</button>
        <button className="primary" disabled={o.sheetIds.length === 0} onClick={start}>
          {isElectron ? 'Gem som PDF…' : 'Udskriv…'}
        </button>
      </div>
    </Modal>
  );
}

/** Renderer siderne i #print-root og starter PDF-eksport. */
export function PrintHost() {
  const job = usePrintJob((s) => s.job);
  const project = useProject((s) => s.project);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    if (!job) return;
    const style = document.createElement('style');
    style.id = 'print-page-size';
    const margin = job.kind === 'doc' ? '12mm' : '0';
    style.textContent = `@page { size: ${job.paper} ${job.landscape ? 'landscape' : 'portrait'}; margin: ${margin}; }`;
    document.head.appendChild(style);
    document.body.classList.add('printing');
    setReady(true);
    return () => {
      style.remove();
      document.body.classList.remove('printing');
      setReady(false);
    };
  }, [job]);

  useEffect(() => {
    if (!job || !ready) return;
    let cancelled = false;
    (async () => {
      // Vent på at billeder (plantegninger) er klar.
      const imgs = Array.from(document.querySelectorAll('#print-root image')) as SVGImageElement[];
      await Promise.all(
        imgs.map(
          (im) =>
            new Promise<void>((res) => {
              const href = im.getAttribute('href');
              if (!href) return res();
              const i = new Image();
              i.onload = () => res();
              i.onerror = () => res();
              i.src = href;
            }),
        ),
      );
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (cancelled) return;
      if (job.output) {
        let error: unknown;
        try {
          await job.output();
        } catch (e) {
          error = e ?? new Error('Udskrift fejlede');
        } finally {
          usePrintJob.getState().set(null);
          job.done?.(error);
        }
        return;
      }
      try {
        let name: string;
        if (job.kind === 'doc') name = job.name;
        else {
          const sheetNames = project.sheets.filter((s) => job.sheetIds.includes(s.id)).map((s) => s.name);
          name = `${project.name} – ${sheetNames.length === 1 ? sheetNames[0] : 'el-tegning'}`;
        }
        await platform.exportPdf(name, job.paper, job.landscape);
      } catch (e) {
        await alertDialog('Udskrift fejlede', String(e));
      } finally {
        usePrintJob.getState().set(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [job, ready, project]);

  const root = document.getElementById('print-root');
  if (!job || !root) return null;
  if (job.kind === 'doc') return createPortal(<div className="print-doc">{job.render()}</div>, root);
  const sheets = project.sheets.filter((s) => job.sheetIds.includes(s.id));
  return createPortal(
    <>
      {sheets.map((s) => {
        const L = pageLayout(project, s, job);
        return (
          <div key={s.id} className="print-page" style={{ width: `${L.paperW}mm`, height: `${L.paperH}mm` }}>
            <PrintPage project={project} sheet={s} options={job} />
          </div>
        );
      })}
    </>,
    root,
  );
}
