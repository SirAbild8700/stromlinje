import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { isElectron, platform } from '../platform/platform';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { alertDialog } from '../ui/dialogs';
import { NICE_SCALES, pageLayout, type PrintOptions } from './layout';
import { PrintPage } from './PrintPages';

const usePrintJob = create<{ job: PrintOptions | null; set: (j: PrintOptions | null) => void }>((set) => ({
  job: null,
  set: (job) => set({ job }),
}));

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
    usePrintJob.getState().set(o);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal wide print-dialog" role="dialog" aria-label="Udskriv">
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
              <input type="checkbox" checked={o.footer} onChange={(e) => up({ footer: e.target.checked })} />
              <span>Linje med projekt, ark og målestok</span>
            </label>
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
      </div>
    </div>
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
    style.textContent = `@page { size: ${job.paper} ${job.landscape ? 'landscape' : 'portrait'}; margin: 0; }`;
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
      try {
        const sheetNames = project.sheets.filter((s) => job.sheetIds.includes(s.id)).map((s) => s.name);
        const name = `${project.name} – ${sheetNames.length === 1 ? sheetNames[0] : 'el-tegning'}`;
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
