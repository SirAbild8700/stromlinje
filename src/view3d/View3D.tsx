import { itemView, type ItemView } from '../filter/fade';
import { filterMatch } from '../filter/filter';
import { useEffect, useRef, useState } from 'react';
import { switchSheet } from '../app/commands';
import { platform } from '../platform/platform';
import { draftSheet, useProject } from '../store/projectStore';
import { darkDrawing, useEditor } from '../store/editorStore';
import { currentTables, useTables } from '../calc/tables';
import { sheetZones } from '../calc/cache';
import { Scene3D, type SceneState } from './Scene3D';
import { simulate } from '../wiring/simulate';
import { switchUnitAt, toggleSwitch, wiringPlanFor } from '../wiring/useWiring';

export default function View3D() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene3D | null>(null);
  const [label, setLabel] = useState<{ text: string; x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const opts = useEditor((s) => s.view3d);
  const sheets = useProject((s) => s.project.sheets);
  const hasRoof = sheets.some((x) => x.roof);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let scene: Scene3D;
    try {
      scene = new Scene3D(canvas, {
        select: (pick, additive) => {
          const ed = useEditor.getState();
          // Simuleret strøm: klik på en afbryder skifter den
          if (pick && pick.kind === 'device' && ed.sim.on) {
            const sh = useProject.getState().project.sheets.find((x) => x.id === pick.sheetId);
            const dv = sh?.devices.find((x) => x.id === pick.id);
            const u = dv ? switchUnitAt(dv, useProject.getState().project.settings.symbolSizeMm) : undefined;
            if (u) {
              toggleSwitch(u.id, u.profile === 'krone');
              return;
            }
          }
          if (!pick) {
            if (!additive) ed.clearSelection();
            return;
          }
          if (pick.sheetId !== ed.activeSheetId) switchSheet(pick.sheetId);
          const ref = { kind: pick.kind, id: pick.id } as const;
          if (additive) ed.toggleSelection(ref);
          else ed.setSelection([ref]);
          ed.set({ rightTab: 'egenskaber' });
        },
        beginEdit: () => useProject.getState().beginGesture(),
        editTransient: (sheetId, fn) =>
          useProject.getState().mutateTransient((d) => {
            const s = draftSheet(d, sheetId);
            if (s) fn(s);
          }),
        endEdit: () => useProject.getState().endGesture(),
        cancelEdit: () => useProject.getState().cancelGesture(),
        dragLabel: (text, screen) => setLabel(text && screen ? { text, x: screen.x, y: screen.y } : null),
      });
    } catch (e) {
      setError('3D-visningen kunne ikke starte (WebGL mangler): ' + String(e));
      return;
    }
    sceneRef.current = scene;
    (window as any).__strl3d = scene;

    const collect = (): SceneState => {
      const ed = useEditor.getState();
      const project = useProject.getState().project;
      const T = currentTables();
      const lit = new Set<string>();
      if (ed.sim.on)
        for (const sh of project.sheets) {
          const r = simulate(project, sh, wiringPlanFor(project, sh), { switches: ed.sim.switches, mcbOff: ed.sim.mcbOff });
          for (const [id, on] of r.lamps) if (on) lit.add(id);
        }
      const view = new Map<string, ItemView>();
      for (const sh of project.sheets) {
        const v = itemView(ed.filter.in3d ? filterMatch(project, sh, ed.filter) : null, ed.fade.sheets[sh.id]);
        if (v) view.set(sh.id, v);
      }
      return {
        project,
        lit,
        view,
        bathZones: new Map(project.sheets.map((sh) => [sh.id, sheetZones(project, sh, T)])),
        activeSheetId: ed.activeSheetId,
        selection: ed.selection,
        colorByGroup: ed.colorByGroup,
        snapGrid: ed.snapGrid,
        dark: darkDrawing(ed),
        ...ed.view3d,
      };
    };
    scene.update(collect());
    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (sceneRef.current === scene) scene.update(collect());
      });
    };
    const un1 = useProject.subscribe((s, p) => s.project !== p.project && schedule());
    const un3 = useTables.subscribe(() => schedule());
    const un2 = useEditor.subscribe(
      (s, p) =>
        (s.selection !== p.selection ||
          s.activeSheetId !== p.activeSheetId ||
          s.view3d !== p.view3d ||
          s.sim !== p.sim ||
          s.filter !== p.filter ||
          s.fade !== p.fade ||
          darkDrawing(s) !== darkDrawing(p) ||
          s.colorByGroup !== p.colorByGroup) &&
        schedule(),
    );

    const ro = new ResizeObserver(() => {
      const r = wrapRef.current!.getBoundingClientRect();
      scene.resize(Math.max(1, r.width), Math.max(1, r.height));
    });
    ro.observe(wrapRef.current!);
    return () => {
      un1();
      un2();
      un3();
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
      (window as any).__strl3d = null;
    };
  }, []);

  const setOpt = (p: Partial<typeof opts>) => useEditor.getState().set({ view3d: { ...opts, ...p } });

  const saveImage = async () => {
    const scene = sceneRef.current;
    if (!scene) return;
    const name = useProject.getState().project.name + ' – 3D';
    await platform.saveImage(scene.snapshot(), name);
  };

  return (
    <div className="view3d" ref={wrapRef}>
      <canvas ref={canvasRef} className="view3d-canvas" data-testid="canvas3d" onContextMenu={(e) => e.preventDefault()} />
      <div className="view3d-bar">
        <button className={'toggle' + (opts.xray ? ' on' : '')} onClick={() => setOpt({ xray: !opts.xray })} title="Gennemsigtige vægge, så kabler i væggene kan ses">
          Røntgen
        </button>
        {sheets.length > 1 && (
          <button className={'toggle' + (opts.allFloors ? ' on' : '')} onClick={() => setOpt({ allFloors: !opts.allFloors })} title="Vis alle etager stablet">
            Alle etager
          </button>
        )}
        <button className={'toggle' + (opts.zones ? ' on' : '')} onClick={() => setOpt({ zones: !opts.zones })} title="Område 0, 1 og 2 i baderum">
          Badezoner
        </button>
        <button className={'toggle' + (opts.rooms ? ' on' : '')} onClick={() => setOpt({ rooms: !opts.rooms })}>
          Rum
        </button>
        {hasRoof && (
          <span className="view3d-group" role="group" aria-label="Tag">
            <button
              className={'toggle' + (opts.roof !== 'skjul' ? ' on' : '')}
              onClick={() => setOpt({ roof: opts.roof === 'gennemsigtig' ? 'vis' : opts.roof === 'vis' ? 'skjul' : 'gennemsigtig' })}
              title="Tagfladen: gennemsigtig → vist → skjult"
              data-testid="roof-toggle"
            >
              Tagflade: {opts.roof}
            </button>
            <button className={'toggle' + (opts.trusses ? ' on' : '')} onClick={() => setOpt({ trusses: !opts.trusses })} title="Vis/skjul gitterspærene" data-testid="truss-toggle">
              Spær
            </button>
            <button
              className={'toggle' + (opts.roofTrim ? ' on' : '')}
              onClick={() => setOpt({ roofTrim: !opts.roofTrim })}
              title="Vis/skjul gavle, sternbræt og udhængsbeklædning"
              data-testid="trim-toggle"
            >
              Gavle/udhæng
            </button>
            <button
              className="toggle"
              onClick={() => {
                const allOff = opts.roof === 'skjul' && !opts.trusses && !opts.roofTrim;
                setOpt(allOff ? { roof: 'gennemsigtig', trusses: true, roofTrim: true } : { roof: 'skjul', trusses: false, roofTrim: false });
              }}
              title="Fjern hele taget fra visningen (eller vis det igen), så du kan se ned i huset"
              data-testid="roof-all"
            >
              {opts.roof === 'skjul' && !opts.trusses && !opts.roofTrim ? 'Vis tag' : 'Skjul tag'}
            </button>
          </span>
        )}
        <button className={'toggle' + (opts.labels ? ' on' : '')} onClick={() => setOpt({ labels: !opts.labels })}>
          Rumnavne
        </button>
        <span className="sep" />
        <button className="toggle" onClick={() => sceneRef.current?.frameAll('skrå', true)} title="Vis hele modellen skråt ovenfra">
          Skråt
        </button>
        <button className="toggle" onClick={() => sceneRef.current?.frameAll('top', true)} title="Se ned ovenfra">
          Ovenfra
        </button>
        <button className="toggle" onClick={saveImage} title="Gem billede af 3D-visningen">
          Gem billede
        </button>
      </div>
      <div className="view3d-help">
        Venstre træk: drej · højre træk: panorér · hjul: zoom · træk i et symbol for at flytte det langs væggen og op/ned · Alt+træk: kun højde ·
        træk i et kabel for at ændre føringshøjden
      </div>
      {label && (
        <div className="view3d-label" style={{ left: label.x + 14, top: label.y + 14 }}>
          {label.text}
        </div>
      )}
      {error && <div className="canvas-empty">{error}</div>}
    </div>
  );
}
