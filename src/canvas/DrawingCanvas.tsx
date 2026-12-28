import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBadges } from '../app/badges';
import { sheetProblems } from '../calc/problems';
import { itemView, openingView } from '../filter/fade';
import { filterMatch } from '../filter/filter';
import { useSimulation } from '../wiring/useWiring';
import { sheetContentBounds } from '../model/ops';
import { findSheet, useProject } from '../store/projectStore';
import { useEditor, type Viewport } from '../store/editorStore';
import { layerHasKey } from '../ui/layers';
import { ToolController, type PointerInfo } from './controller';
import { Grid } from './Grid';
import { handlesForSelection } from './handles';
import { PlanOverlay, PreviewOverlay, SelectionOverlay } from './Overlay';
import type { Preview } from './preview';
import { ProblemList } from '../panels/ProblemList';
import { StartCard } from '../panels/StartCard';
import { darkDrawing, setProblemView } from '../store/editorStore';
import { ProblemMarks } from './render/ProblemMarks';
import { RenderContext, type RenderCtx } from './render/context';
import { SheetDrawing } from './render/SheetDrawing';

let controllerInstance: ToolController | null = null;
export function getController(): ToolController | null {
  return controllerInstance;
}

const CURSORS: Record<string, string> = {
  select: 'default',
  pan: 'grab',
  wall: 'crosshair',
  door: 'crosshair',
  window: 'crosshair',
  room: 'crosshair',
  device: 'crosshair',
  cable: 'crosshair',
  text: 'text',
  dimension: 'crosshair',
  calibrate: 'crosshair',
  plan: 'copy',
};

export function zoomToFit(padding = 60) {
  const ed = useEditor.getState();
  const project = useProject.getState().project;
  const sheet = findSheet(project, ed.activeSheetId);
  const w = ed.canvasSize.w > 200 ? ed.canvasSize.w : 1000;
  const h = ed.canvasSize.h > 200 ? ed.canvasSize.h : 700;
  const b = sheet ? sheetContentBounds(sheet, project.settings.symbolSizeMm, ed.layers.underlay) : null;
  if (!b || b.w + b.h === 0) {
    const zoom = Math.min(w, h) / 12000;
    ed.setViewport({ x: -w / zoom / 2 + 5000, y: -h / zoom / 2 + 4000, zoom });
    return;
  }
  const zoom = Math.min((w - padding * 2) / Math.max(b.w, 100), (h - padding * 2) / Math.max(b.h, 100));
  const z = Math.max(0.002, Math.min(zoom, 3));
  ed.setViewport({ x: b.x + b.w / 2 - w / z / 2, y: b.y + b.h / 2 - h / z / 2, zoom: z });
}

export function zoomBy(factor: number, center?: { x: number; y: number }) {
  const ed = useEditor.getState();
  const vp = ed.viewport;
  const c = center ?? { x: ed.canvasSize.w / 2, y: ed.canvasSize.h / 2 };
  const z = Math.max(0.002, Math.min(vp.zoom * factor, 5));
  const wx = vp.x + c.x / vp.zoom;
  const wy = vp.y + c.y / vp.zoom;
  ed.setViewport({ x: wx - c.x / z, y: wy - c.y / z, zoom: z });
}

export function DrawingCanvas() {
  const project = useProject((s) => s.project);
  const activeSheetId = useEditor((s) => s.activeSheetId);
  const viewport = useEditor((s) => s.viewport);
  const canvasSize = useEditor((s) => s.canvasSize);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const layers = useEditor((s) => s.layers);
  const colorByGroup = useEditor((s) => s.colorByGroup);
  const text = useEditor((s) => s.text);
  const dark = useEditor(darkDrawing);
  const smartPick = useEditor((s) => s.smartPick);
  const showPlan = useEditor((s) => s.tool === 'plan' || s.rightTab === 'rumplan');
  const sheet = findSheet(project, activeSheetId);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [panning, setPanning] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const spaceDown = useRef(false);

  const controller = useMemo(() => {
    const c = new ToolController({
      setPreview,
      zoom: () => useEditor.getState().viewport.zoom,
      panBy: (dx, dy) => {
        const vp = useEditor.getState().viewport;
        useEditor.getState().setViewport({ ...vp, x: vp.x - dx / vp.zoom, y: vp.y - dy / vp.zoom });
      },
    });
    controllerInstance = c;
    return c;
  }, []);

  useEffect(() => {
    controller.reset();
  }, [tool, activeSheetId, controller]);

  useEffect(() => {
    controllerInstance = controller;
    return () => {
      if (controllerInstance === controller) controllerInstance = null;
    };
  }, [controller]);

  // Størrelse
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      useEditor.getState().setCanvasSize(Math.max(1, r.width), Math.max(1, r.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Hjulzoom (ikke-passiv for at kunne forhindre side-scroll)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const c = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (e.ctrlKey || !e.shiftKey) {
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
        zoomBy(factor, c);
      } else {
        const vp = useEditor.getState().viewport;
        useEditor.getState().setViewport({ ...vp, x: vp.x + e.deltaY / vp.zoom });
      }
      controller.wheel();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [controller]);

  // Mellemrum = midlertidig panorering
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Mellemrum trykker på knappen i et vindue eller en menu – så må det ikke panorere
      if (layerHasKey(e)) return;
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        spaceDown.current = true;
        setPanning(true);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDown.current = false;
        setPanning(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const vp = useEditor.getState().viewport;
    const sx = clientX - r.left;
    const sy = clientY - r.top;
    return { world: { x: vp.x + sx / vp.zoom, y: vp.y + sy / vp.zoom }, screen: { x: sx, y: sy } };
  }, []);

  const info = (e: React.PointerEvent | React.MouseEvent): { p: PointerInfo; screen: { x: number; y: number } } => {
    const { world, screen } = toWorld(e.clientX, e.clientY);
    return { p: { world, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }, screen };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    svgRef.current?.focus();
    const { p, screen } = info(e);
    if (spaceDown.current && e.button === 0) p.button = 1;
    controller.pointerDown(p, screen);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const { p, screen } = info(e);
    useEditor.getState().set({ cursorWorld: p.world });
    controller.pointerMove(p, screen);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const { p } = info(e);
    controller.pointerUp(p);
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    const { p } = info(e);
    controller.doubleClick(p);
  };

  const { sim } = useSimulation(sheet?.id);
  const simSwitches = useEditor((s) => s.sim.switches);
  const drawingFilter = useEditor((s) => s.filter);
  const filter = useMemo(() => (sheet ? filterMatch(project, sheet, drawingFilter) : null), [project, sheet, drawingFilter]);
  const fade = useEditor((s) => (s.activeSheetId ? s.fade.sheets[s.activeSheetId] : undefined));
  const view = useMemo(() => itemView(filter, fade), [filter, fade]);
  const gestureBase = useProject((s) => s.gestureBase);
  // Regeltjekkets fejl og advarsler (v0.37). Tjekket kører lidt efter en ændring, så tegningen ikke bliver langsommere.
  const problems = useBadges((s) => s.problems);
  const showProblems = useEditor((s) => s.problems.on);
  const found = useMemo(() => (sheet && showProblems && problems.length ? sheetProblems(problems, sheet) : null), [sheet, showProblems, problems]);
  const marks = useMemo(
    () =>
      (found?.marks ?? []).filter(({ ref: { kind, id } }) => {
        // Kun ved det, der vises normalt: laget er slået til, og det er hverken filtreret fra, dæmpet eller skjult
        const opening = view && kind === 'opening' ? sheet?.openings.find((o) => o.id === id) : undefined;
        if (view && (opening ? openingView(view, opening) : view(kind, id)) < 1) return false;
        if (kind === 'device') return layers.devices;
        if (kind === 'cable') return layers.cables;
        return !filter && (kind === 'room' ? layers.rooms && text.rooms : kind === 'furniture' ? layers.furniture : layers.walls);
      }),
    [found, layers, filter, view, sheet, text.rooms],
  );
  const ctx: RenderCtx = useMemo(
    () => ({
      mode: 'screen',
      zoom: viewport.zoom,
      settings: project.settings,
      groups: new Map(project.groups.map((g) => [g.id, g])),
      dcSupplies: new Map((project.dcSupplies ?? []).map((x) => [x.id, x])),
      sim: sim ? { lamps: sim.lamps, sockets: sim.sockets, switches: simSwitches, tripped: sim.tripped.size > 0 } : undefined,
      view,
      colorByGroup,
      showCableLabels: text.cables,
      showWallLengths: text.walls,
      hideText: { names: !text.names, numbers: !text.numbers, rooms: !text.rooms, other: !text.other },
      labelSheet: gestureBase ? findSheet(gestureBase, activeSheetId) : undefined,
      dark,
    }),
    [dark, gestureBase, activeSheetId, viewport.zoom, project.settings, project.groups, project.dcSupplies, sheet, colorByGroup, text, sim, simSwitches, view],
  );

  const handles = useMemo(() => (tool === 'select' ? handlesForSelection(sheet, selection) : []), [sheet, selection, tool]);
  const vp: Viewport = viewport;
  const transform = `scale(${vp.zoom}) translate(${-vp.x} ${-vp.y})`;

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <svg
        ref={svgRef}
        className={dark ? 'canvas' : 'canvas light'}
        tabIndex={0}
        width={canvasSize.w}
        height={canvasSize.h}
        style={{ cursor: panning ? 'grabbing' : smartPick ? 'copy' : CURSORS[tool] }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => useEditor.getState().set({ cursorWorld: null })}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
        data-testid="canvas"
        data-tool={panning ? 'pan' : tool}
      >
        <rect x={0} y={0} width={canvasSize.w} height={canvasSize.h} fill="var(--d-paper)" />
        <RenderContext.Provider value={ctx}>
          <g transform={transform}>
            {layers.grid && <Grid vp={vp} w={canvasSize.w} h={canvasSize.h} gridMm={project.settings.gridMm} />}
            {sheet && <SheetDrawing sheet={sheet} layers={text.notes ? layers : { ...layers, texts: false }} />}
            {sheet && showPlan && <PlanOverlay sheet={sheet} />}
            {sheet && <SelectionOverlay sheet={sheet} selection={selection} handles={handles} />}
            <PreviewOverlay preview={preview} />
            {sheet && marks.length > 0 && (
              <ProblemMarks
                sheet={sheet}
                marks={marks}
                onPick={
                  tool === 'select' && !smartPick
                    ? (refs) => {
                        useEditor.getState().setSelection(refs);
                        setProblemView({ list: true });
                      }
                    : undefined
                }
              />
            )}
          </g>
        </RenderContext.Provider>
      </svg>
      {found && <ProblemList data={found} />}
      <StartCard />
      {!sheet && <div className="canvas-empty">Intet ark valgt</div>}
    </div>
  );
}
