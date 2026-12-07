import type { Draft } from 'immer';
import { CABLE_PRESETS } from '../model/catalog';
import { newCable } from '../model/defaults';
import { offsetThrough } from '../model/dimension';
import { add, dist, distanceToPolyline, formatNumber, pointInPolygon, projectOnSegment, rotate, sub } from '../model/geometry';
import { hitTest, itemsInRect } from '../model/hittest';
import { filterMatch } from '../filter/filter';
import { linkDevice, resolveItem } from '../catalog/catalog';
import { currentCatalog } from '../catalog/store';
import { newId } from '../model/ids';
import { anchorOf, clampOpeningsOnWall, moveItems, refKey, syncCablesToDevice } from '../model/ops';
import type { Device, FurnitureRun, ItemRef, Opening, Point, Project, Sheet, Wall } from '../model/types';
import { addFreeRoom } from '../plan/free';
import { wallsAroundOutline } from '../model/outline';
import { attachToWall, clampOpeningOffset, nearestWall, wallFrame } from '../model/walls';
import { roomFromWalls } from '../model/autoroom';
import { ZONE_ROOM_TYPES } from '../model/catalog';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { setRightHidden, useEditor } from '../store/editorStore';
import { getSymbol } from '../symbols/library';
import { isControllableLoad, isSwitchInput } from '../smart/catalog';
import { isControllerSymbol, isLowVoltageSymbol } from '../calc/dc';
import { standardKit } from '../assembly/catalog';
import { roofGeom, snapToTruss, soffitHeightAt, trussMountHeight, zoneAt } from '../roof/geometry';
import { FURNITURE_KINDS, newRun, PLACE_LABEL, splitModules } from '../furniture/catalog';
import { RI, tablesFrom, useTables } from '../calc/tables';
import { switchUnitAt, toggleSwitch } from '../wiring/useWiring';
import { furnitureHeight, placeOptions, runEnds, snapRunToWall } from '../furniture/geometry';
import { promptText } from '../ui/dialogs';
import { cellRects, formatM, ghostRect, planHit, roomName, usePlanDialog } from '../plan/actions';
import { SIDE_NAME } from '../plan/actions';
import { handlesForSelection, hitHandle } from './handles';
import type { Handle, Preview, PreviewShape } from './preview';
import { angleDir, compassAngle, parseLengthInput, parseTypedInput, snapPoint, type SnapResult } from './snap';

export interface PointerInfo {
  world: Point;
  button: number;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

interface CanvasApi {
  setPreview: (p: Preview | null) => void;
  zoom: () => number;
  panBy: (dxScreen: number, dyScreen: number) => void;
}

type Drag =
  | { mode: 'none' }
  | { mode: 'box'; a: Point }
  | {
      mode: 'move';
      start: Point;
      refs: ItemRef[];
      anchor: Point;
      applied: Point;
      moved: boolean;
      clickRef: ItemRef | null;
      singleDevice?: { id: string; grab: Point; wallMounted: boolean };
    }
  | { mode: 'handle'; handle: Handle; origin: Point; joined: { wallId: string; end: 'a' | 'b' }[] }
  | { mode: 'underlay'; start: Point; origin: Point }
  | { mode: 'pan'; lastScreen: { x: number; y: number } };

const ANGLE_HINT = (ortho: boolean) => (ortho ? 'Shift: 15°-trin · F8: fri vinkel' : 'Shift: 15°-trin · F8: lås til vandret/lodret');

export class ToolController {
  private api: CanvasApi;
  private drag: Drag = { mode: 'none' };
  /** Igangværende punkter (væg-kæde, kabel, rum, mål, kalibrering). */
  private pts: Point[] = [];
  private fromDeviceId: string | undefined;
  private typed = '';
  /** Punktet fra en tastet længde/vinkel – bruges i stedet for musen ved det næste "klik". */
  private forced: Point | null = null;
  private lastCursor: Point | null = null;
  private previewRotation = 0;
  private shiftDown = false;
  private busy = false;

  constructor(api: CanvasApi) {
    this.api = api;
  }

  // --- Hjælpere -------------------------------------------------------------

  private get ed() {
    return useEditor.getState();
  }
  private get proj(): Project {
    return useProject.getState().project;
  }
  private get sheet(): Sheet | undefined {
    return findSheet(this.proj, this.ed.activeSheetId);
  }
  private get tol() {
    return 6 / this.api.zoom();
  }

  private mutateSheet(fn: (s: Draft<Sheet>, p: Draft<Project>) => void, transient = false) {
    const id = this.ed.activeSheetId;
    const m = transient ? useProject.getState().mutateTransient : useProject.getState().mutate;
    m((d) => {
      const s = draftSheet(d, id);
      if (s) fn(s, d);
    });
  }

  private snap(raw: Point, opts: { origin?: Point | null; devices?: boolean; exclude?: Set<string>; noGrid?: boolean } = {}): SnapResult {
    const sheet = this.sheet;
    if (!sheet) return { point: raw, kind: 'none' as const };
    if (this.forced) return { point: this.forced, kind: 'none' as const };
    const ed = this.ed;
    const typed = opts.origin && this.typed && this.typingTool() ? parseTypedInput(this.typed) : null;
    const r = snapPoint(raw, {
      sheet,
      grid: this.proj.settings.gridMm,
      snapGrid: ed.snapGrid && !opts.noGrid,
      snapObjects: ed.snapObjects,
      radius: 10 / this.api.zoom(),
      origin: opts.origin,
      // Låst til vandret/lodret (F8 slår fra); Shift giver 15°-trin. En tastet vinkel bestemmer selv retningen.
      angleStep: typed?.angle !== undefined ? null : this.shiftDown ? 15 : ed.ortho ? 90 : null,
      devices: opts.devices,
      excludeIds: opts.exclude,
    });
    if (!typed || !opts.origin) return r;
    // Tastet længde og/eller vinkel
    const o = opts.origin;
    let dir: Point;
    let len: number;
    if (typed.angle !== undefined) {
      dir = angleDir(typed.angle);
      len = typed.len ?? Math.max(0, (r.point.x - o.x) * dir.x + (r.point.y - o.y) * dir.y);
    } else {
      const v = sub(r.point, o);
      const l = Math.hypot(v.x, v.y);
      dir = l === 0 ? { x: 1, y: 0 } : { x: v.x / l, y: v.y / l };
      len = typed.len ?? l;
    }
    return { point: { x: o.x + dir.x * len, y: o.y + dir.y * len }, kind: 'none' as const };
  }

  /** Tegn forhåndsvisningen igen ved musens sidste position (fx efter en tast). */
  private refreshPreview() {
    const at = this.lastCursor ?? this.pts[this.pts.length - 1];
    if (at) this.pointerMove({ world: at, button: 0, shift: this.shiftDown, ctrl: false, alt: false }, { x: 0, y: 0 });
  }

  /** Værktøjer, hvor man kan taste længde/vinkel fra sidste punkt. */
  private typingTool(): boolean {
    const tool = this.ed.tool;
    if (this.pts.length === 0) return false;
    if (tool === 'wall') return this.ed.wallMode === 'linje';
    if (tool === 'cable') return true;
    if (tool === 'room') return this.ed.roomMode === 'hjørner';
    if (tool === 'dimension') return this.pts.length === 1;
    return false;
  }

  /** Brug den tastede længde/vinkel: som et klik på det beregnede punkt. */
  private applyTyped() {
    const from = this.pts[this.pts.length - 1];
    if (!from) return;
    const cursor = this.lastCursor ?? { x: from.x + 1000, y: from.y };
    const target = this.snap(cursor, { origin: from }).point;
    this.typed = '';
    this.forced = target;
    const info = { world: target, button: 0, shift: false, ctrl: false, alt: false };
    try {
      const tool = this.ed.tool;
      if (tool === 'wall') this.wallClick(info);
      else if (tool === 'cable') this.cableClick(info);
      else if (tool === 'room') this.roomClick(info);
      else if (tool === 'dimension') this.dimensionClick(info);
    } finally {
      this.forced = null;
    }
    if (this.lastCursor) this.pointerMove({ world: this.lastCursor, button: 0, shift: this.shiftDown, ctrl: false, alt: false }, { x: 0, y: 0 });
  }

  private setStatus(msg: string | null) {
    if (this.ed.statusMessage !== msg) useEditor.getState().set({ statusMessage: msg });
  }

  reset() {
    this.drag = { mode: 'none' };
    this.pts = [];
    this.fromDeviceId = undefined;
    this.typed = '';
    this.previewRotation = 0;
    this.api.setPreview(null);
    this.setStatus(null);
    if (useProject.getState().gestureBase) useProject.getState().endGesture();
  }

  isDrawing(): boolean {
    return this.pts.length > 0 || this.drag.mode !== 'none';
  }

  // --- Rumplan -------------------------------------------------------------

  private planPreview(p: Point) {
    const plan = this.sheet?.plan;
    if (!plan || plan.rooms.length === 0) {
      const at = this.snap(p).point;
      this.setStatus('Klik hvor det første rum skal ligge (rummets nordvestlige hjørne – øverst til venstre).');
      return this.api.setPreview({ shapes: [{ t: 'marker', at }, { t: 'label', at, text: 'Første rum' }] });
    }
    const hit = planHit(plan, p);
    if (!hit) {
      this.setStatus('Klik ved siden af et rum for at sætte et nyt rum ind på den side, eller klik i et rum for at rette det.');
      return this.api.setPreview(null);
    }
    const rect = (r: { x: number; y: number; w: number; d: number }) => [
      { x: r.x, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.d },
      { x: r.x, y: r.y + r.d },
    ];
    if (hit.kind === 'cell') {
      const r = cellRects(plan).get(hit.cellId)!;
      this.setStatus(`Klik for at rette ${roomName(plan, hit.cellId)}.`);
      return this.api.setPreview({
        shapes: [
          { t: 'polyline', points: rect(r), closed: true, color: '#1d5fd1', width: 2.5 },
          { t: 'label', at: p, text: `${roomName(plan, hit.cellId)} ${formatM(r.w)} × ${formatM(r.d)}` },
        ],
      });
    }
    const last = usePlanDialog.getState().last;
    const g = ghostRect(plan, hit.cellId, hit.side, last.w, last.d)!;
    const where = `${SIDE_NAME[hit.side].split(' (')[0]} ${roomName(plan, hit.cellId)}`;
    this.setStatus(`Klik for at sætte et nyt rum ind ${where}.`);
    return this.api.setPreview({
      shapes: [
        { t: 'polyline', points: rect(g), closed: true, color: '#1d5fd1', dashed: true, width: 2 },
        { t: 'label', at: { x: g.x + g.w / 2, y: g.y + g.d / 2 }, text: `+ Nyt rum ${where}` },
      ],
    });
  }

  private planClick(e: PointerInfo) {
    const plan = this.sheet?.plan;
    const dlg = usePlanDialog.getState();
    if (!plan || plan.rooms.length === 0) {
      const at = this.snap(e.world).point;
      dlg.open({ mode: 'new', origin: { x: Math.round(at.x), y: Math.round(at.y) } });
      return;
    }
    const hit = planHit(plan, e.world);
    if (!hit) return;
    this.api.setPreview(null);
    if (hit.kind === 'cell') dlg.open({ mode: 'edit', roomId: hit.roomId });
    else dlg.open({ mode: 'new', anchor: { cellId: hit.cellId, side: hit.side } });
  }

  // --- Pointer --------------------------------------------------------------

  pointerDown(e: PointerInfo, screen: { x: number; y: number }) {
    if (this.busy) return;
    this.shiftDown = e.shift;
    if (e.button === 1 || (e.button === 0 && this.ed.tool === 'pan')) {
      this.drag = { mode: 'pan', lastScreen: screen };
      return;
    }
    if (e.button === 2) {
      this.finishCurrent();
      return;
    }
    if (e.button !== 0) return;
    if (this.ed.smartPick) return this.smartPickClick(e);
    switch (this.ed.tool) {
      case 'select':
        return this.selectDown(e);
      case 'wall':
        return this.wallClick(e);
      case 'door':
      case 'window':
        return this.openingClick(e);
      case 'room':
        return this.roomClick(e);
      case 'device':
        return this.deviceClick(e);
      case 'cable':
        return this.cableClick(e);
      case 'text':
        return void this.textClick(e);
      case 'dimension':
        return this.dimensionClick(e);
      case 'calibrate':
        return void this.calibrateClick(e);
      case 'plan':
        return this.planClick(e);
      case 'furniture':
        return this.furnitureClick(e);
    }
  }

  pointerMove(e: PointerInfo, screen: { x: number; y: number }) {
    this.shiftDown = e.shift;
    this.lastCursor = e.world;
    if (this.drag.mode === 'pan') {
      this.api.panBy(screen.x - this.drag.lastScreen.x, screen.y - this.drag.lastScreen.y);
      this.drag.lastScreen = screen;
      return;
    }
    switch (this.ed.tool) {
      case 'select':
        return this.selectMove(e);
      case 'wall':
        return this.wallPreview(e.world);
      case 'door':
      case 'window':
        return this.openingPreview(e.world);
      case 'room':
        return this.roomPreview(e.world);
      case 'device':
        return this.devicePreview(e.world);
      case 'cable':
        return this.cablePreview(e.world);
      case 'dimension':
        return this.dimensionPreview(e.world);
      case 'calibrate':
        return this.calibratePreview(e.world);
      case 'text':
        return this.api.setPreview({ shapes: [{ t: 'marker', at: e.world }] });
      case 'plan':
        return this.planPreview(e.world);
      case 'furniture':
        return this.furniturePreview(e.world);
      default:
        return;
    }
  }

  pointerUp(e: PointerInfo) {
    const d = this.drag;
    if (d.mode === 'pan') {
      this.drag = { mode: 'none' };
      return;
    }
    if (this.ed.tool !== 'select') return;
    if (d.mode === 'box') {
      const sheet = this.sheet;
      if (sheet && dist(d.a, e.world) > 2 / this.api.zoom()) {
        const refs = itemsInRect(sheet, d.a, e.world, this.hitOpts());
        if (e.shift) this.ed.addToSelection(refs);
        else this.ed.setSelection(refs);
      } else if (!e.shift) {
        this.ed.clearSelection();
      }
      this.api.setPreview(null);
    } else if (d.mode === 'move') {
      if (!d.moved && d.clickRef && !e.shift) this.ed.setSelection([d.clickRef]);
      useProject.getState().endGesture();
      this.api.setPreview(null);
    } else if (d.mode === 'handle' || d.mode === 'underlay') {
      useProject.getState().endGesture();
      this.api.setPreview(null);
    }
    this.drag = { mode: 'none' };
  }

  doubleClick(e: PointerInfo) {
    const tool = this.ed.tool;
    if (tool === 'wall' || tool === 'cable' || tool === 'room') {
      this.finishCurrent();
      return;
    }
    if (tool === 'select') {
      const sheet = this.sheet;
      if (!sheet) return;
      const hit = hitTest(sheet, e.world, this.hitOpts());
      if (hit?.kind === 'cable') {
        // Indsæt knækpunkt.
        this.mutateSheet((s) => {
          const c = s.cables.find((x) => x.id === hit.id);
          if (!c) return;
          let bestI = 1;
          let bestD = Infinity;
          for (let i = 1; i < c.points.length; i++) {
            const pr = projectOnSegment(e.world, c.points[i - 1], c.points[i]);
            if (pr.distance < bestD) (bestD = pr.distance), (bestI = i);
          }
          const pr = projectOnSegment(e.world, c.points[bestI - 1], c.points[bestI]);
          c.points.splice(bestI, 0, pr.point);
        });
        this.setStatus('Knækpunkt indsat. Træk i det for at flytte; Alt+klik fjerner det.');
      } else if (hit?.kind === 'text') {
        void this.editText(hit.id);
      } else if (hit?.kind === 'room') {
        void this.nameRoom(hit.id);
      } else if (!hit) {
        // Dobbeltklik mellem vægge uden rum: opret rummet (som Hus → Rum ved klik)
        const poly = roomFromWalls(sheet, e.world);
        if (poly) void this.commitRoomPoints(poly, false);
      }
    }
  }

  /** Dobbeltklik i et rum med Vælg: nyt navn; typen vælges under Egenskaber (v0.26). */
  private async nameRoom(id: string) {
    const r = this.sheet?.rooms.find((x) => x.id === id);
    if (!r) return;
    this.ed.setSelection([{ kind: 'room', id }]);
    this.busy = true;
    const name = await promptText('Rum', r.name, 'Navn på rummet (typen vælges under Egenskaber)');
    this.busy = false;
    if (name !== null && name.trim() && name.trim() !== r.name) {
      const guessed = guessRoomType(r.name) === r.type;
      this.mutateSheet((s) => {
        const x = s.rooms.find((y) => y.id === id);
        if (!x) return;
        x.name = name.trim();
        // Var typen gættet ud fra det gamle navn, gættes den igen (fx "Rum 3" → "Bad")
        if (guessed && !ZONE_ROOM_TYPES.has(x.type)) {
          const t = guessRoomType(x.name);
          if (!ZONE_ROOM_TYPES.has(t)) x.type = t;
        }
      });
    }
    useEditor.getState().set({ rightTab: 'egenskaber' });
    setRightHidden(false);
  }

  wheel() {
    // Opdater preview efter zoom, så snap-radius passer.
    if (this.lastCursor) this.pointerMove({ world: this.lastCursor, button: 0, shift: this.shiftDown, ctrl: false, alt: false }, { x: 0, y: 0 });
  }

  // --- Tastatur ---------------------------------------------------------------

  /** Returnerer true, hvis tasten blev brugt af værktøjet. */
  keyDown(e: KeyboardEvent): boolean {
    this.shiftDown = e.shiftKey;
    const tool = this.ed.tool;
    if (e.key === 'Escape' && this.ed.smartPick) {
      useEditor.getState().set({ smartPick: null });
      this.setStatus('Valg af symbol annulleret.');
      return true;
    }
    if (e.key === 'Escape') {
      if (this.drag.mode === 'move' || this.drag.mode === 'handle' || this.drag.mode === 'underlay') {
        useProject.getState().cancelGesture();
        this.drag = { mode: 'none' };
        this.api.setPreview(null);
        return true;
      }
      if (this.pts.length > 0) {
        this.finishCurrent(true);
        return true;
      }
      if (tool !== 'select') {
        this.ed.setTool('select');
        this.reset();
        return true;
      }
      return false;
    }
    if (e.key === 'Enter') {
      if (this.typed && this.typingTool()) {
        this.applyTyped();
        return true;
      }
      if (this.pts.length > 0) {
        this.finishCurrent();
        return true;
      }
      return false;
    }
    // Tast længde og/eller vinkel fra sidste punkt (fx 3,6m · 3,6m<30 · <30)
    if (this.typingTool() && /^[0-9.,mc<v°-]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.typed += e.key;
      this.refreshPreview();
      return true;
    }
    if (e.key === 'Backspace') {
      if (this.typed) {
        this.typed = this.typed.slice(0, -1);
        this.refreshPreview();
        return true;
      }
      if ((tool === 'cable' || tool === 'room') && this.pts.length > 0) {
        this.pts.pop();
        if (this.pts.length === 0) this.fromDeviceId = undefined;
        if (this.lastCursor) this.pointerMove({ world: this.lastCursor, button: 0, shift: false, ctrl: false, alt: false }, { x: 0, y: 0 });
        return true;
      }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (tool === 'device' && k === 'r') {
        this.previewRotation = (this.previewRotation + (e.shiftKey ? -90 : 90) + 360) % 360;
        if (this.lastCursor) this.devicePreview(this.lastCursor);
        return true;
      }
      if ((tool === 'door' || tool === 'window') && k === 'f') {
        useEditor.getState().set({ hingeRight: !this.ed.hingeRight });
        if (this.lastCursor) this.openingPreview(this.lastCursor);
        return true;
      }
    }
    if (e.key === 'Shift' && this.lastCursor) {
      this.pointerMove({ world: this.lastCursor, button: 0, shift: true, ctrl: false, alt: false }, { x: 0, y: 0 });
    }
    return false;
  }

  keyUp(e: KeyboardEvent) {
    if (e.key === 'Shift') {
      this.shiftDown = false;
      if (this.lastCursor && this.ed.tool !== 'select')
        this.pointerMove({ world: this.lastCursor, button: 0, shift: false, ctrl: false, alt: false }, { x: 0, y: 0 });
    }
  }

  /** Afslut igangværende kæde/polygon. */
  finishCurrent(cancel = false) {
    const tool = this.ed.tool;
    this.furnStart = null;
    if (tool === 'cable' && !cancel) this.commitCable(undefined);
    if (tool === 'room' && !cancel) void this.commitRoom();
    if (tool === 'wall' && !cancel && this.ed.wallMode === 'linje' && this.ed.wallMeasure === 'inderside' && this.pts.length >= 2) this.commitInnerWalls([...this.pts], false);
    this.pts = [];
    this.fromDeviceId = undefined;
    this.typed = '';
    this.api.setPreview(null);
    this.setStatus(null);
  }

  // --- Smarthome: vælg last/indgang på tegningen ---------------------------------------

  private smartPickClick(e: PointerInfo) {
    const pick = this.ed.smartPick!;
    const sheet = this.sheet;
    if (!sheet) return;
    const hit = hitTest(sheet, e.world, { ...this.hitOpts(), layers: { ...this.ed.layers, cables: false, walls: false, rooms: false, texts: false, dimensions: false } });
    if (!hit || hit.kind !== 'device') {
      this.setStatus('Klik på et symbol (Esc annullerer).');
      return;
    }
    const target = sheet.devices.find((d) => d.id === hit.id)!;
    const name = getSymbol(target.symbolId).name;
    if (pick.target === 'styring' || pick.target === 'sensor') {
      // Sensor ↔ styring
      const wantController = pick.target === 'styring';
      if (wantController ? !isControllerSymbol(target.symbolId) : !isLowVoltageSymbol(target.symbolId) || isControllerSymbol(target.symbolId)) {
        this.setStatus(wantController ? `${name} er ikke en styring. Klik på en styring (STY).` : `${name} er ikke en lavvolt-enhed. Klik på en sensor.`);
        return;
      }
      let added = true;
      this.mutateSheet((s) => {
        const sensor = s.devices.find((d) => d.id === (wantController ? pick.hostId : target.id));
        const ctl = wantController ? target.id : pick.hostId;
        if (!sensor) return;
        if (!wantController && sensor.controllerId === ctl) {
          sensor.controllerId = undefined;
          added = false;
        } else sensor.controllerId = ctl;
      });
      useEditor.getState().set({ smartPick: null });
      useEditor.getState().setSelection([{ kind: 'device', id: pick.hostId }]);
      this.setStatus(wantController ? `Tilsluttet ${name}.` : `${name} ${added ? 'er tilsluttet styringen' : 'er fjernet fra styringen'}.`);
      return;
    }
    if (pick.target === 'last' && !isControllableLoad(target.symbolId)) {
      this.setStatus(`${name} kan ikke styres af en kanal. Vælg fx en lampe eller et udtag.`);
      return;
    }
    if (pick.target === 'indgang' && !isSwitchInput(target.symbolId)) {
      this.setStatus(`${name} kan ikke være indgang. Vælg en afbryder eller et tryk.`);
      return;
    }
    let added = true;
    this.mutateSheet((s) => {
      const host = s.devices.find((d) => d.id === pick.hostId);
      const m = host?.smart?.find((x) => x.id === pick.moduleId);
      if (!m) return;
      if (pick.target === 'last') {
        const ch = m.channels[pick.index];
        if (!ch) return;
        if (ch.loadDeviceIds.includes(target.id)) {
          ch.loadDeviceIds = ch.loadDeviceIds.filter((x) => x !== target.id);
          added = false;
        } else ch.loadDeviceIds.push(target.id);
      } else {
        const inp = m.inputs[pick.index];
        // Samlet komponent: den afbryder i symbolet, der er klikket på
        if (inp) inp.switchDeviceId = switchUnitAt(target as Device, this.proj.settings.symbolSizeMm, e.world)?.id ?? target.id;
      }
    });
    useEditor.getState().set({ smartPick: null });
    useEditor.getState().setSelection([{ kind: 'device', id: pick.hostId }]);
    this.setStatus(
      pick.target === 'last'
        ? `${name} ${added ? 'styres nu af' : 'er fjernet fra'} kanal ${pick.index + 1}.`
        : `${name} er nu indgang ${pick.index + 1}.`,
    );
  }

  // --- Vælg-værktøj ------------------------------------------------------------

  private hitOpts() {
    const sheet = this.sheet;
    // Filter med "skjult": det skjulte kan ikke vælges
    const m = sheet && this.ed.filter.mode === 'hide' ? filterMatch(this.proj, sheet, this.ed.filter) : null;
    const hidden = m ? (kind: 'device' | 'cable', id: string) => !(kind === 'device' ? m.devices : m.cables).has(id) : undefined;
    return { tolerance: this.tol, symbolSize: this.proj.settings.symbolSizeMm, layers: this.ed.layers, hidden };
  }

  private selectDown(e: PointerInfo) {
    const sheet = this.sheet;
    if (!sheet) return;
    const ed = this.ed;
    // Simuleret strøm: klik på en afbryder skifter den
    if (ed.sim.on && !e.shift) {
      const hit = hitTest(sheet, e.world, this.hitOpts());
      const d = hit?.kind === 'device' ? sheet.devices.find((x) => x.id === hit.id) : undefined;
      const u = d ? switchUnitAt(d, this.proj.settings.symbolSizeMm, e.world) : undefined;
      if (u) {
        toggleSwitch(u.id, u.profile === 'krone');
        return;
      }
    }
    // Håndtag på enkelt valgt element.
    const handles = handlesForSelection(sheet, ed.selection);
    const h = hitHandle(handles, e.world, 7 / this.api.zoom());
    if (h && !e.shift) {
      if (e.alt && h.kind === 'cable-vertex') {
        this.mutateSheet((s) => {
          const c = s.cables.find((x) => x.id === h.id);
          if (c && c.points.length > 2) {
            c.points.splice(h.index, 1);
            if (h.index === 0) c.fromDeviceId = undefined;
            if (h.index === c.points.length) c.toDeviceId = undefined;
          }
        });
        return;
      }
      if (e.alt && h.kind === 'room-vertex') {
        this.mutateSheet((s) => {
          const r = s.rooms.find((x) => x.id === h.id);
          if (r && r.points.length > 3) r.points.splice(h.index, 1);
        });
        return;
      }
      useProject.getState().beginGesture();
      const joined: { wallId: string; end: 'a' | 'b' }[] = [];
      if (h.kind === 'wall-a' || h.kind === 'wall-b') {
        const eps = 1;
        for (const w of sheet.walls) {
          if (w.id === h.id) continue;
          if (dist(w.a, h.at) < eps) joined.push({ wallId: w.id, end: 'a' });
          if (dist(w.b, h.at) < eps) joined.push({ wallId: w.id, end: 'b' });
        }
      }
      this.drag = { mode: 'handle', handle: h, origin: { ...h.at }, joined };
      return;
    }
    const hit = hitTest(sheet, e.world, this.hitOpts());
    if (!hit) {
      const u = sheet.underlay;
      if (u && u.visible && !u.locked && ed.layers.underlay && this.insideUnderlay(e.world)) {
        useProject.getState().beginGesture();
        this.drag = { mode: 'underlay', start: e.world, origin: { x: u.x, y: u.y } };
        return;
      }
      this.drag = { mode: 'box', a: e.world };
      return;
    }
    let sel = ed.selection;
    const isSel = sel.some((r) => refKey(r) === refKey(hit));
    if (e.shift) {
      ed.toggleSelection(hit);
      sel = useEditor.getState().selection;
      if (!sel.some((r) => refKey(r) === refKey(hit))) return;
    } else if (!isSel) {
      ed.setSelection([hit]);
      sel = [hit];
    }
    if (hit.kind === 'opening') {
      // Åbninger trækkes langs væggen.
      useProject.getState().beginGesture();
      this.drag = { mode: 'handle', handle: { kind: 'opening-move', id: hit.id, index: -1, at: e.world }, origin: e.world, joined: [] };
      return;
    }
    const movable = sel.filter((r) => r.kind !== 'opening');
    const anchor = anchorOf(sheet, hit) ?? e.world;
    useProject.getState().beginGesture();
    let singleDevice: { id: string; grab: Point; wallMounted: boolean } | undefined;
    if (movable.length === 1 && movable[0].kind === 'device') {
      const dv = sheet.devices.find((x) => x.id === movable[0].id)!;
      singleDevice = { id: dv.id, grab: sub(e.world, { x: dv.x, y: dv.y }), wallMounted: getSymbol(dv.symbolId).wallMounted };
    }
    this.drag = {
      mode: 'move',
      start: e.world,
      refs: movable,
      anchor,
      applied: { x: 0, y: 0 },
      moved: false,
      clickRef: isSel && !e.shift && sel.length > 1 ? hit : null,
      singleDevice,
    };
  }

  private insideUnderlay(p: Point): boolean {
    const u = this.sheet?.underlay;
    if (!u) return false;
    const local = rotate(p, -u.rotationDeg, { x: u.x, y: u.y });
    return local.x >= u.x && local.y >= u.y && local.x <= u.x + u.widthPx * u.mmPerPx && local.y <= u.y + u.heightPx * u.mmPerPx;
  }

  private selectMove(e: PointerInfo) {
    const d = this.drag;
    if (d.mode === 'box') {
      this.api.setPreview({ shapes: [], box: { a: d.a, b: e.world } });
      return;
    }
    if (d.mode === 'underlay') {
      const dx = e.world.x - d.start.x;
      const dy = e.world.y - d.start.y;
      this.mutateSheet((s) => {
        if (!s.underlay) return;
        s.underlay.x = d.origin.x + dx;
        s.underlay.y = d.origin.y + dy;
      }, true);
      return;
    }
    if (d.mode === 'move') {
      if (!d.moved && dist(d.start, e.world) < 3 / this.api.zoom()) return;
      d.moved = true;
      if (d.singleDevice) {
        this.moveSingleDevice(d.singleDevice, e.world);
        return;
      }
      const exclude = new Set(d.refs.map((r) => r.id));
      const target = this.snap(add(d.anchor, sub(e.world, d.start)), { exclude });
      const total = sub(target.point, d.anchor);
      const inc = sub(total, d.applied);
      d.applied = total;
      this.mutateSheet((s) => moveItems(s, d.refs, inc.x, inc.y), true);
      this.api.setPreview({ shapes: [], snap: target.kind !== 'none' && target.kind !== 'grid' ? target : null });
      return;
    }
    if (d.mode === 'handle') {
      this.dragHandle(d, e);
      return;
    }
    // Hover: vis snap-markør ikke nødvendig i vælg-værktøj.
  }

  private moveSingleDevice(sd: { id: string; grab: Point; wallMounted: boolean }, cursor: Point) {
    const settings = this.proj.settings;
    const sheet = this.sheet!;
    const raw = sub(cursor, sd.grab);
    let placement: { x: number; y: number; rotationDeg?: number };
    const hit = sd.wallMounted ? nearestWall(sheet, raw, settings.symbolSizeMm * 1.2 + 200) : null;
    if (hit) placement = attachToWall(hit, settings.symbolSizeMm);
    else placement = this.snap(raw, { exclude: new Set([sd.id]) }).point;
    this.mutateSheet((s) => {
      const dv = s.devices.find((x) => x.id === sd.id);
      if (!dv) return;
      dv.x = placement.x;
      dv.y = placement.y;
      if (placement.rotationDeg !== undefined) dv.rotationDeg = ((placement.rotationDeg % 360) + 360) % 360;
      syncCablesToDevice(s, dv);
    }, true);
  }

  private dragHandle(d: Extract<Drag, { mode: 'handle' }>, e: PointerInfo) {
    const h = d.handle;
    const sheet = this.sheet!;
    if (h.kind === 'opening-move') {
      // Åbning langs væg.
      const op = sheet.openings.find((o) => o.id === h.id);
      const w = op && sheet.walls.find((x) => x.id === op.wallId);
      if (!op || !w) return;
      const pr = projectOnSegment(e.world, w.a, w.b);
      let off = dist(w.a, pr.point);
      if (this.ed.snapGrid) off = Math.round(off / 10) * 10;
      off = clampOpeningOffset(w, op.widthMm, off);
      this.mutateSheet((s) => {
        const o = s.openings.find((x) => x.id === h.id);
        if (o) o.offsetMm = off;
      }, true);
      this.api.setPreview({ shapes: this.openingDistanceLabels(w, { ...op, offsetMm: off }) });
      return;
    }
    if (h.kind === 'dim-offset') {
      this.mutateSheet((s) => {
        const dm = s.dimensions.find((x) => x.id === h.id);
        if (dm) dm.offsetMm = offsetThrough(dm.a, dm.b, e.world);
      }, true);
      return;
    }
    let origin: Point | null = null;
    if (h.kind === 'wall-a' || h.kind === 'wall-b') {
      const w = sheet.walls.find((x) => x.id === h.id);
      if (w) origin = h.kind === 'wall-a' ? w.b : w.a;
    } else if (h.kind === 'cable-vertex') {
      const c = sheet.cables.find((x) => x.id === h.id);
      if (c) origin = c.points[h.index - 1] ?? c.points[h.index + 1] ?? null;
    }
    const isCableEnd = h.kind === 'cable-vertex' && (() => {
      const c = sheet.cables.find((x) => x.id === h.id);
      return !!c && (h.index === 0 || h.index === c.points.length - 1);
    })();
    const exclude = new Set([h.id, ...d.joined.map((j) => j.wallId)]);
    const s0 = this.snap(e.world, { origin, devices: isCableEnd, exclude });
    const p = s0.point;
    this.mutateSheet((s) => {
      switch (h.kind) {
        case 'wall-a':
        case 'wall-b': {
          const w = s.walls.find((x) => x.id === h.id);
          if (!w) return;
          if (h.kind === 'wall-a') w.a = { ...p };
          else w.b = { ...p };
          for (const j of d.joined) {
            const ow = s.walls.find((x) => x.id === j.wallId);
            if (ow) ow[j.end] = { ...p };
            clampOpeningsOnWall(s, j.wallId);
          }
          clampOpeningsOnWall(s, h.id);
          break;
        }
        case 'cable-vertex': {
          const c = s.cables.find((x) => x.id === h.id);
          if (!c) return;
          c.points[h.index] = { ...p };
          if (h.index === 0) c.fromDeviceId = s0.deviceId;
          if (h.index === c.points.length - 1 && h.index !== 0) c.toDeviceId = s0.deviceId;
          break;
        }
        case 'room-vertex': {
          const r = s.rooms.find((x) => x.id === h.id);
          if (r) r.points[h.index] = { ...p };
          break;
        }
        case 'dim-a':
        case 'dim-b': {
          const dm = s.dimensions.find((x) => x.id === h.id);
          if (!dm) return;
          if (h.kind === 'dim-a') dm.a = { ...p };
          else dm.b = { ...p };
          break;
        }
      }
    }, true);
    const shapes: PreviewShape[] = [];
    if ((h.kind === 'wall-a' || h.kind === 'wall-b') && origin) {
      shapes.push({ t: 'label', at: p, text: formatNumber(Math.round(dist(origin, p))) + ' mm' });
    }
    this.api.setPreview({ shapes, snap: s0.kind !== 'none' && s0.kind !== 'grid' ? s0 : null });
  }

  // --- Vægge -----------------------------------------------------------------

  private rectCorners(a: Point, b: Point): Point[] {
    return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  }

  private wallPreview(cursor: Point) {
    const inner = this.ed.wallMeasure === 'inderside';
    if (this.ed.wallMode === 'rektangel' && this.pts.length === 1) {
      const a = this.pts[0];
      const s = this.snap(cursor);
      const c = this.rectCorners(a, s.point);
      const t = this.ed.wallThicknessMm;
      if (inner) {
        const ws = this.innerWalls(c, true);
        this.api.setPreview({
          shapes: [
            ...ws.map((w) => ({ t: 'wall' as const, a: w.a, b: w.b, thicknessMm: w.thicknessMm })),
            { t: 'polyline', points: c, closed: true, color: '#2a7', dashed: true },
            { t: 'label', at: s.point, text: `${formatNumber(Math.round(Math.abs(s.point.x - a.x)))} × ${formatNumber(Math.round(Math.abs(s.point.y - a.y)))} mm (indvendigt)` },
          ],
          snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
        });
        this.setStatus('Klik på det modsatte indvendige hjørne. Målene er indvendige – væggene lægges udenom.');
        return;
      }
      this.api.setPreview({
        shapes: [
          ...c.map((p, i) => ({ t: 'wall' as const, a: p, b: c[(i + 1) % 4], thicknessMm: t })),
          {
            t: 'label',
            at: s.point,
            text: `${formatNumber(Math.round(Math.abs(s.point.x - a.x)))} × ${formatNumber(Math.round(Math.abs(s.point.y - a.y)))} mm (midt i væg)`,
          },
        ],
        snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
      });
      this.setStatus('Klik på det modsatte hjørne. Målene er til midten af væggene.');
      return;
    }
    if (this.pts.length === 0) {
      const s = this.snap(cursor);
      this.api.setPreview({ shapes: [{ t: 'marker', at: s.point }], snap: s.kind !== 'none' ? s : null });
      this.setStatus(`Klik for at starte en væg. ${this.ed.ortho ? 'Låst til vandret/lodret – hold Shift for 15°-trin, F8 slår låsen fra.' : 'Fri vinkel (F8 låser til vandret/lodret) – hold Shift for 15°-trin.'}`);
      return;
    }
    const from = this.pts[this.pts.length - 1];
    let s = this.snap(cursor, { origin: from });
    if (inner) {
      // Indvendige mål: omridset tegnes, væggene lægges udenom (først når figuren er færdig)
      const closing = this.pts.length >= 3 && dist(s.point, this.pts[0]) < 12 / this.api.zoom();
      if (closing) s = { point: this.pts[0], kind: 'endpoint' };
      const outline = closing ? [...this.pts] : [...this.pts, s.point];
      const ws = this.innerWalls(outline, closing);
      const l = dist(from, s.point);
      this.api.setPreview({
        shapes: [
          ...ws.map((w) => ({ t: 'wall' as const, a: w.a, b: w.b, thicknessMm: w.thicknessMm })),
          { t: 'polyline', points: [...this.pts, s.point], color: '#2a7', dashed: true },
          { t: 'label', at: s.point, text: this.typed ? `${this.typed} ↵` : `${formatNumber(Math.round(l))} mm · ${formatNumber(Math.round(compassAngle(from, s.point) * 10) / 10)}° (indvendigt)` },
        ],
        snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
      });
      this.setStatus(
        closing
          ? 'Klik for at lukke rummet – væggene lægges udenom.'
          : `Indvendige mål: klik på næste indvendige hjørne · tast længde/vinkel + Enter · ${ANGLE_HINT(this.ed.ortho)} · klik på første punkt for at lukke · dobbeltklik/højreklik afslutter (åben) · Esc annullerer`,
      );
      return;
    }
    const len = dist(from, s.point);
    const label = this.typed ? `${this.typed} ↵` : `${formatNumber(Math.round(len))} mm · ${formatNumber(Math.round(compassAngle(from, s.point) * 10) / 10)}°`;
    this.api.setPreview({
      shapes: [
        { t: 'wall', a: from, b: s.point, thicknessMm: this.ed.wallThicknessMm },
        { t: 'label', at: s.point, text: label },
      ],
      snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
    });
    this.setStatus(`Klik for næste punkt · skriv længde og/eller vinkel (fx 3,6m · 3,6m<30 · <30) og tryk Enter · ${ANGLE_HINT(this.ed.ortho)} · dobbeltklik/højreklik/Esc afslutter`);
  }

  private wallClick(e: PointerInfo) {
    if (this.ed.wallMode === 'rektangel') {
      const s = this.snap(e.world);
      if (this.pts.length === 0) {
        this.pts = [s.point];
        this.wallPreview(e.world);
        return;
      }
      const a = this.pts[0];
      if (Math.abs(s.point.x - a.x) < 1 || Math.abs(s.point.y - a.y) < 1) return;
      const c = this.rectCorners(a, s.point);
      const kind = this.ed.activeWallKind;
      const t = this.ed.wallThicknessMm;
      if (this.ed.wallMeasure === 'inderside') this.commitInnerWalls(c, true);
      else
        this.mutateSheet((sh) => {
          c.forEach((p, i) => sh.walls.push({ id: newId('wall'), a: { ...p }, b: { ...c[(i + 1) % 4] }, thicknessMm: t, kind }));
        });
      this.pts = [];
      this.wallPreview(e.world);
      return;
    }
    const from = this.pts[this.pts.length - 1];
    const s = this.snap(e.world, { origin: from });
    if (!from) {
      this.pts = [s.point];
      this.wallPreview(e.world);
      return;
    }
    if (this.ed.wallMeasure === 'inderside') {
      // Indvendige mål: saml hjørnerne; luk ved klik på første punkt
      if (this.pts.length >= 3 && dist(s.point, this.pts[0]) < 12 / this.api.zoom()) {
        this.commitInnerWalls([...this.pts], true);
        this.pts = [];
        this.typed = '';
        this.wallPreview(e.world);
        return;
      }
      if (dist(from, s.point) < 1) return;
      this.pts.push(s.point);
      this.typed = '';
      this.wallPreview(e.world);
      return;
    }
    this.addWall(from, s.point);
  }

  /** Vægge udenom et indvendigt omrids (væg-værktøjets type og tykkelse). */
  private innerWalls(outline: Point[], closed: boolean) {
    const sheet = this.sheet;
    if (!sheet || outline.length < 2) return [];
    return wallsAroundOutline(sheet, outline, { closed, kind: this.ed.activeWallKind, thicknessMm: this.ed.wallThicknessMm }).walls;
  }

  private commitInnerWalls(outline: Point[], closed: boolean) {
    const ws = this.innerWalls(outline, closed);
    if (!ws.length) return;
    this.mutateSheet((sh) => {
      for (const w of ws) sh.walls.push({ ...w, id: newId('wall') });
    });
    this.setStatus(`${ws.length} vægge lagt udenom de indvendige mål.`);
  }

  private addWall(a: Point, b: Point) {
    if (dist(a, b) < 1) return;
    const kind = this.ed.activeWallKind;
    const wall: Wall = { id: newId('wall'), a: { ...a }, b: { ...b }, thicknessMm: this.ed.wallThicknessMm, kind };
    this.mutateSheet((s) => {
      s.walls.push(wall);
    });
    this.pts.push({ ...b });
    this.typed = '';
    if (this.lastCursor) this.wallPreview(this.lastCursor);
  }

  // --- Døre og vinduer ----------------------------------------------------------

  private openingCandidate(cursor: Point): { wall: Wall; opening: Opening } | null {
    const sheet = this.sheet;
    if (!sheet) return null;
    const hit = nearestWall(sheet, cursor, 800);
    if (!hit) return null;
    const kind = this.ed.tool === 'door' ? 'dør' : 'vindue';
    const width = kind === 'dør' ? this.ed.doorWidthMm : this.ed.windowWidthMm;
    let off = hit.offsetMm;
    if (this.ed.snapGrid) off = Math.round(off / 50) * 50;
    off = clampOpeningOffset(hit.wall, width, off);
    return {
      wall: hit.wall,
      opening: {
        id: 'preview',
        wallId: hit.wall.id,
        kind,
        offsetMm: off,
        widthMm: width,
        hingeRight: this.ed.hingeRight,
        swingRight: hit.side > 0,
      },
    };
  }

  private openingDistanceLabels(wall: Wall, op: Opening): PreviewShape[] {
    const { length, dir } = wallFrame(wall);
    const left = op.offsetMm - op.widthMm / 2;
    const right = length - op.offsetMm - op.widthMm / 2;
    const pL = add(wall.a, { x: dir.x * (left / 2), y: dir.y * (left / 2) });
    const pR = add(wall.b, { x: -dir.x * (right / 2), y: -dir.y * (right / 2) });
    return [
      { t: 'label', at: pL, text: `${formatNumber(Math.round(left))}` },
      { t: 'label', at: pR, text: `${formatNumber(Math.round(right))}` },
    ];
  }

  private openingPreview(cursor: Point) {
    const c = this.openingCandidate(cursor);
    if (!c) {
      this.api.setPreview({ shapes: [{ t: 'marker', at: cursor }] });
      this.setStatus('Peg på en væg for at sætte en ' + (this.ed.tool === 'door' ? 'dør' : 'vindue') + ' ind.');
      return;
    }
    this.api.setPreview({ shapes: [{ t: 'opening', wall: c.wall, opening: c.opening }, ...this.openingDistanceLabels(c.wall, c.opening)] });
    this.setStatus(
      this.ed.tool === 'door'
        ? 'Klik for at indsætte døren. Musens side bestemmer åbneretning · F skifter hængselside.'
        : 'Klik for at indsætte vinduet.',
    );
  }

  private openingClick(e: PointerInfo) {
    const c = this.openingCandidate(e.world);
    if (!c) return;
    const op: Opening = { ...c.opening, id: newId('open') };
    this.mutateSheet((s) => {
      s.openings.push(op);
    });
  }

  // --- Rum ---------------------------------------------------------------------

  private roomPreview(cursor: Point) {
    if (this.ed.roomMode === 'klik' && this.pts.length === 0) {
      this.api.setPreview({ shapes: [{ t: 'marker', at: cursor }] });
      this.setStatus('Klik inde i et rum, der er lukket af vægge – rummet følger væggenes inderside. (Skift til "Hjørner" for at tegne selv.)');
      return;
    }
    const s = this.snap(cursor, { origin: this.pts[this.pts.length - 1] ?? null });
    const pts = [...this.pts, s.point];
    const shapes: PreviewShape[] = [{ t: 'marker', at: s.point }];
    // Rum i fri hånd med vægge udenom: vis væggene
    if (this.ed.roomWalls && this.pts.length > 0)
      for (const w of this.innerWalls(pts, pts.length > 2)) shapes.push({ t: 'wall', a: w.a, b: w.b, thicknessMm: w.thicknessMm });
    if (this.pts.length > 0) shapes.push({ t: 'polyline', points: pts, closed: pts.length > 2, color: '#2a7', dashed: true });
    if (this.pts.length > 0) {
      const from = this.pts[this.pts.length - 1];
      shapes.push({ t: 'label', at: s.point, text: this.typed ? `${this.typed} ↵` : `${formatNumber(Math.round(dist(from, s.point)))} mm · ${formatNumber(Math.round(compassAngle(from, s.point)))}°` });
    }
    this.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
    this.setStatus(
      this.pts.length < 3
        ? `Klik på rummets hjørner (fx væggenes inderside) · tast længde/vinkel + Enter · ${ANGLE_HINT(this.ed.ortho)}`
        : `Klik på første punkt, dobbeltklik eller tryk Enter for at lukke rummet · ${ANGLE_HINT(this.ed.ortho)}`,
    );
  }

  private roomClick(e: PointerInfo) {
    if (this.ed.roomMode === 'klik' && this.pts.length === 0) {
      const sheet = this.sheet;
      if (!sheet) return;
      const existing = sheet.rooms.find((r) => !ZONE_ROOM_TYPES.has(r.type) && r.points.length >= 3 && pointInPolygon(e.world, r.points));
      if (existing) {
        this.ed.setSelection([{ kind: 'room', id: existing.id }]);
        this.setStatus(`Der er allerede et rum her (${existing.name}). Det er valgt.`);
        return;
      }
      const poly = roomFromWalls(sheet, e.world);
      if (!poly) {
        this.setStatus('Området er ikke lukket af vægge. Luk væggene, eller skift til "Hjørner" og tegn rummet selv.');
        return;
      }
      void this.commitRoomPoints(poly, false);
      return;
    }
    const s = this.snap(e.world, { origin: this.pts[this.pts.length - 1] ?? null });
    if (this.pts.length >= 3 && dist(s.point, this.pts[0]) < 10 / this.api.zoom()) {
      this.finishCurrent();
      return;
    }
    const last = this.pts[this.pts.length - 1];
    if (last && dist(last, s.point) < 1) return;
    this.pts.push(s.point);
    this.roomPreview(e.world);
  }

  private async commitRoom() {
    await this.commitRoomPoints([...this.pts], this.ed.roomMode === 'hjørner' && this.ed.roomWalls);
  }

  /** Opret et rum. `withWalls`: rum i fri hånd – hjørnerne er indvendige mål, og væggene lægges udenom. */
  private async commitRoomPoints(pts: Point[], withWalls: boolean) {
    if (pts.length < 3) return;
    const n = (this.sheet?.rooms.length ?? 0) + 1;
    this.busy = true;
    const name = await promptText('Nyt rum', `Rum ${n}`, 'Navn på rummet');
    this.busy = false;
    if (name === null) return;
    const id = newId('room');
    this.mutateSheet((s) => {
      if (withWalls)
        // Rum i fri hånd: hjørnerne er indvendige mål – væggene lægges udenom; vægge langs en side genbruges,
        // og ligger rummet op ad rumplanen, følger det med, når planen ændres.
        addFreeRoom(s as Sheet, pts, { id, name: name || `Rum ${n}`, type: guessRoomType(name), kind: this.ed.activeWallKind, thicknessMm: this.ed.wallThicknessMm });
      else s.rooms.push({ id, name: name || `Rum ${n}`, type: guessRoomType(name), points: pts });
    });
    this.ed.setSelection([{ kind: 'room', id }]);
  }

  // --- Inventar ------------------------------------------------------------------

  private furnStart: { p: Point; rotationDeg: number; side: 1 | -1; wall: boolean } | null = null;

  /** Startpunkt: mod nærmeste væg (for vægtyper) eller frit. */
  private furnitureAnchor(cursor: Point): { p: Point; rotationDeg: number; side: 1 | -1; wall: boolean } {
    const kind = FURNITURE_KINDS[this.ed.furnitureKind];
    const sheet = this.sheet!;
    if (kind.wall) {
      const w = snapRunToWall(sheet, cursor);
      if (w) return { p: w.point, rotationDeg: w.rotationDeg, side: w.side, wall: true };
    }
    const s = this.snap(cursor);
    return { p: s.point, rotationDeg: 0, side: 1, wall: false };
  }

  /** Rækken, som den ser ud med musen i `cursor` (null før første klik i rækketilstand). */
  private furnitureDraft(cursor: Point): FurnitureRun | null {
    const ed = this.ed;
    const kind = FURNITURE_KINDS[ed.furnitureKind];
    const content = kind.contents[0];
    if (ed.furnitureMode === 'modul') {
      const a = this.furnitureAnchor(cursor);
      const w = ed.furnitureModuleMm;
      const u = { x: Math.cos((a.rotationDeg * Math.PI) / 180), y: Math.sin((a.rotationDeg * Math.PI) / 180) };
      let start = { x: a.p.x - (u.x * w) / 2, y: a.p.y - (u.y * w) / 2 };
      // Klæb til enden af en eksisterende række af samme type
      for (const e of runEnds(this.sheet!, ed.furnitureKind)) {
        if (Math.abs(((e.run.rotationDeg - a.rotationDeg + 540) % 360) - 180) > 1 || e.run.side !== a.side) continue;
        const target = e.end === 'slut' ? e.at : { x: e.at.x - u.x * w, y: e.at.y - u.y * w };
        if (Math.hypot(target.x - start.x, target.y - start.y) < Math.max(150, w * 0.4)) start = target;
      }
      return newRun(ed.furnitureKind, start, a.rotationDeg, a.side, [{ widthMm: w, content }], 'preview');
    }
    const st = this.furnStart;
    if (!st) return null;
    let rot = st.rotationDeg;
    let len: number;
    let start = st.p;
    if (st.wall) {
      const u = { x: Math.cos((rot * Math.PI) / 180), y: Math.sin((rot * Math.PI) / 180) };
      const t = (cursor.x - st.p.x) * u.x + (cursor.y - st.p.y) * u.y;
      len = Math.abs(t);
      if (t < 0) start = { x: st.p.x + u.x * t, y: st.p.y + u.y * t };
    } else {
      const s = this.snap(cursor, { origin: st.p });
      rot = (Math.atan2(s.point.y - st.p.y, s.point.x - st.p.x) * 180) / Math.PI;
      len = Math.hypot(s.point.x - st.p.x, s.point.y - st.p.y);
    }
    len = Math.round(len / 10) * 10;
    if (len < 100) return null;
    return newRun(ed.furnitureKind, start, rot, st.side, splitModules(len, kind.moduleMm, content), 'preview');
  }

  private furniturePreview(cursor: Point) {
    if (!this.sheet) return;
    const ed = this.ed;
    const kind = FURNITURE_KINDS[ed.furnitureKind];
    const run = this.furnitureDraft(cursor);
    const shapes: PreviewShape[] = [];
    if (run) {
      shapes.push({ t: 'furniture', run });
      const L = run.modules.reduce((x, m) => x + m.widthMm, 0);
      shapes.push({ t: 'label', at: cursor, text: `${formatNumber(L / 1000, 2)} m · ${run.modules.length} modul${run.modules.length === 1 ? '' : 'er'}` });
    } else if (ed.furnitureMode === 'række') {
      const a = this.furnitureAnchor(cursor);
      shapes.push({ t: 'marker', at: a.p });
    }
    this.api.setPreview({ shapes });
    this.setStatus(
      ed.furnitureMode === 'modul'
        ? `${kind.label}: klik for at sætte et modul på ${ed.furnitureModuleMm} mm${kind.wall ? ' mod væggen' : ''} – det sætter sig i forlængelse af andre moduler · Esc afslutter`
        : this.furnStart
          ? `${kind.label}: klik ved rækkens slutning · Esc fortryder`
          : `${kind.label}: klik ved rækkens start${kind.wall ? ' (ved væggen)' : ''}`,
    );
  }

  private furnitureClick(e: PointerInfo) {
    if (!this.sheet) return;
    const ed = this.ed;
    if (ed.furnitureMode === 'række' && !this.furnStart) {
      this.furnStart = this.furnitureAnchor(e.world);
      this.pts = [this.furnStart.p];
      return;
    }
    const run = this.furnitureDraft(e.world);
    if (!run) return;
    const id = newId('inv');
    const sheet = this.sheet;
    // Enkelt modul i forlængelse af en række af samme type → tilføj modulet til rækken.
    let mergedInto: string | null = null;
    if (ed.furnitureMode === 'modul') {
      for (const x of runEnds(sheet, run.kind)) {
        if (Math.abs(((x.run.rotationDeg - run.rotationDeg + 540) % 360) - 180) > 1 || x.run.side !== run.side) continue;
        const w = run.modules[0].widthMm;
        const u = { x: Math.cos((run.rotationDeg * Math.PI) / 180), y: Math.sin((run.rotationDeg * Math.PI) / 180) };
        const end = { x: run.x + u.x * w, y: run.y + u.y * w };
        if (x.end === 'slut' && Math.hypot(x.at.x - run.x, x.at.y - run.y) < 2) mergedInto = x.run.id + ':slut';
        else if (x.end === 'start' && Math.hypot(x.at.x - end.x, x.at.y - end.y) < 2) mergedInto = x.run.id + ':start';
        if (mergedInto) break;
      }
    }
    this.mutateSheet((s) => {
      if (mergedInto) {
        const [rid, where] = mergedInto.split(':');
        const r = (s.furniture ?? []).find((x) => x.id === rid);
        if (r) {
          if (where === 'slut') r.modules.push(...run.modules);
          else {
            r.modules.unshift(...run.modules);
            r.x = run.x;
            r.y = run.y;
          }
          return;
        }
      }
      (s.furniture ??= []).push({ ...run, id });
    });
    this.ed.setSelection([{ kind: 'furniture', id: mergedInto ? mergedInto.split(':')[0] : id }]);
    this.furnStart = null;
    this.pts = [];
    this.furniturePreview(e.world);
  }

  // --- Symboler ------------------------------------------------------------------

  private devicePlacement(cursor: Point): Device {
    const ed = this.ed;
    const settings = this.proj.settings;
    const sym = getSymbol(ed.activeSymbolId);
    const sheet = this.sheet!;
    let x = cursor.x;
    let y = cursor.y;
    let rotationDeg = this.previewRotation;
    const hit = sym.wallMounted ? nearestWall(sheet, cursor, settings.symbolSizeMm * 1.2 + 200) : null;
    if (hit) {
      const a = attachToWall(hit, settings.symbolSizeMm);
      x = a.x;
      y = a.y;
      rotationDeg = ((a.rotationDeg % 360) + 360) % 360;
    } else {
      const s = this.snap(cursor);
      x = s.point.x;
      y = s.point.y;
    }
    // Under et tag: på spærene i loftrummet (valgt i værktøjslinjen) eller i udhænget (automatisk).
    let roofMount: Device['roofMount'];
    let roofHeight: number | undefined;
    const g = !sym.wallMounted ? roofGeom(sheet, settings) : null;
    if (g) {
      const zone = zoneAt(g, { x, y });
      if (zone === 'inde' && ed.roofPlace !== 'rum') {
        roofMount = ed.roofPlace;
        const p = snapToTruss(g, { x, y });
        x = p.x;
        y = p.y;
        roofHeight = Math.round(trussMountHeight(g, p, ed.roofPlace));
      } else if (zone === 'tagfod' || zone === 'gavl') {
        roofMount = 'udhæng';
        roofHeight = Math.round(soffitHeightAt(g, { x, y }));
      }
    }
    const dev: Device = {
      id: 'preview',
      ...(roofMount ? { roofMount } : {}),
      symbolId: sym.id,
      x,
      y,
      rotationDeg,
      mirrored: false,
      groupId: sym.lowVoltage ? undefined : (ed.activeGroupId ?? undefined),
      dcSupplyId: sym.lowVoltage ? this.defaultDcSupply() : undefined,
      assembly: standardKit(sym.id),
      label: '',
      props: {
        mountingHeightMm: roofHeight ?? sym.defaults?.mountingHeightMm,
        ipRating: sym.defaults?.ipRating,
        powerW: sym.defaults?.powerW,
        quantity: sym.defaults?.quantity,
        currentMa: sym.defaults?.currentMa,
      },
    };
    // Varen fra kataloget: valgt under "Mine varer", ellers symbolets standardvare
    const cat = currentCatalog();
    const chosen = ed.activeCatalogId ? resolveItem(cat, this.proj, ed.activeCatalogId) : undefined;
    const item = chosen?.symbolId === sym.id ? chosen : resolveItem(cat, this.proj, cat.standard[sym.id]);
    if (item && (!item.symbolId || item.symbolId === sym.id)) linkDevice(dev, item, !roofHeight);
    // Ved inventaret: fx stik over bordpladen – højden følger inventaret.
    if (!roofMount && sheet.furniture?.length) {
      const { def } = placeOptions(sheet, dev, settings);
      if (def && def !== 'fri') {
        const off = tablesFrom(useTables.getState()).get('inventar').values[RI.overWorktop][0];
        const h = furnitureHeight(sheet, dev, def, settings, off);
        if (h !== null) {
          dev.furniturePlace = def;
          dev.props.mountingHeightMm = h;
        }
      }
    }
    return dev;
  }

  private devicePreview(cursor: Point) {
    if (!this.sheet) return;
    const d = this.devicePlacement(cursor);
    this.api.setPreview({ shapes: [{ t: 'device', device: d }] });
    const sym = getSymbol(d.symbolId);
    const where = d.furniturePlace
      ? ` – ${PLACE_LABEL[d.furniturePlace].toLowerCase()} (${d.props.mountingHeightMm} mm over gulv)`
      : d.roofMount === 'udhæng'
        ? ` i udhænget (${d.props.mountingHeightMm} mm over gulv)`
        : d.roofMount === 'underflange'
          ? ' på spærets underflange'
          : d.roofMount === 'overflange'
            ? ` på skråspæret (${d.props.mountingHeightMm} mm over gulv)`
            : sym.wallMounted
              ? ' (sætter sig selv på nærmeste væg)'
              : '';
    this.setStatus(`${sym.name}: klik for at placere${where} · R drejer · Esc afslutter`);
  }

  private deviceClick(e: PointerInfo) {
    if (!this.sheet) return;
    const d = { ...this.devicePlacement(e.world), id: newId('dev') };
    // Fjern tomme egenskaber.
    for (const k of Object.keys(d.props) as (keyof typeof d.props)[]) if (d.props[k] === undefined) delete d.props[k];
    this.mutateSheet((s) => {
      s.devices.push(d);
    });
  }

  // --- Kabler ----------------------------------------------------------------------

  private cablePreview(cursor: Point) {
    const last = this.pts[this.pts.length - 1] ?? null;
    const s = this.snap(cursor, { origin: last, devices: true });
    const shapes: PreviewShape[] = [{ t: 'marker', at: s.point }];
    if (this.pts.length > 0) {
      const pts = [...this.pts, s.point];
      const group = this.cableGroupId(s.deviceId);
      const color = group ? this.proj.groups.find((g) => g.id === group)?.color : undefined;
      shapes.push({ t: 'polyline', points: pts, color: color ?? '#2b4c7e', width: 1.6 });
      const l = pts.reduce((sum, p, i) => (i === 0 ? 0 : sum + dist(pts[i - 1], p)), 0);
      shapes.push({ t: 'label', at: s.point, text: this.typed ? `${this.typed} ↵` : `${formatNumber(l / 1000, 2)} m` });
    }
    this.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
    this.setStatus(
      this.pts.length === 0
        ? 'Klik på et symbol (eller et punkt) for at starte kablet.'
        : `Klik for knækpunkt · klik på et symbol for at slutte · tast længde/vinkel (fx 2m<90) + Enter · ${ANGLE_HINT(this.ed.ortho)} · dobbeltklik/Enter afslutter · Backspace fortryder`,
    );
  }

  /** Aktiv lavvolt-forsyning – eller den eneste, hvis der kun er én. */
  private defaultDcSupply(): string | undefined {
    const list = this.proj.dcSupplies ?? [];
    const a = this.ed.activeDcSupplyId;
    if (a && list.some((x) => x.id === a)) return a;
    return list.length === 1 ? list[0].id : undefined;
  }

  private cableGroupId(toDeviceId?: string): string | undefined {
    const sheet = this.sheet;
    const g1 = this.fromDeviceId ? sheet?.devices.find((d) => d.id === this.fromDeviceId)?.groupId : undefined;
    const g2 = toDeviceId ? sheet?.devices.find((d) => d.id === toDeviceId)?.groupId : undefined;
    return this.ed.activeGroupId ?? g1 ?? g2 ?? undefined;
  }

  private cableClick(e: PointerInfo) {
    const last = this.pts[this.pts.length - 1] ?? null;
    const s = this.snap(e.world, { origin: last, devices: true });
    if (this.pts.length === 0) {
      this.pts = [s.point];
      this.fromDeviceId = s.deviceId;
      this.cablePreview(e.world);
      return;
    }
    if (last && dist(last, s.point) < 1) return;
    this.pts.push(s.point);
    if (s.deviceId && (s.deviceId !== this.fromDeviceId || this.pts.length > 2)) {
      this.commitCable(s.deviceId);
      this.pts = [];
      this.fromDeviceId = undefined;
      this.api.setPreview(null);
      this.cablePreview(e.world);
      return;
    }
    this.cablePreview(e.world);
  }

  private commitCable(toDeviceId: string | undefined) {
    const pts = [...this.pts];
    if (pts.length < 2) return;
    const presetId = this.ed.activeCablePresetId;
    const preset = CABLE_PRESETS.find((p) => p.id === presetId)?.id;
    const cable = newCable(pts, preset);
    // Kabel fra kataloget
    const mine = presetId.startsWith('vare:') ? resolveItem(currentCatalog(), this.proj, presetId.slice(5)) : undefined;
    if (mine?.cable) cable.spec = JSON.parse(JSON.stringify(mine.cable));
    cable.fromDeviceId = this.fromDeviceId;
    cable.toDeviceId = toDeviceId;
    const kind = cable.spec.kind;
    if (kind === 'svagstrøm' || kind === 'data') {
      // Lavvolt-/signalkabel: forsyning i stedet for 230 V-gruppe.
      const sheet = this.sheet;
      const ends = [cable.fromDeviceId, toDeviceId].map((id) => sheet?.devices.find((d) => d.id === id)).filter((d): d is Device => !!d);
      const lvEnd = ends.find((d) => d.dcSupplyId)?.dcSupplyId;
      const anyLv = ends.some((d) => isLowVoltageSymbol(d.symbolId));
      cable.dcSupplyId = kind === 'svagstrøm' ? (this.defaultDcSupply() ?? lvEnd) : anyLv ? (lvEnd ?? this.defaultDcSupply()) : undefined;
      if (cable.dcSupplyId)
        this.mutateSheet((s) => {
          s.cables.push(cable);
          for (const d of s.devices)
            if ((d.id === cable.fromDeviceId || d.id === cable.toDeviceId) && isLowVoltageSymbol(d.symbolId) && !d.dcSupplyId) d.dcSupplyId = cable.dcSupplyId;
        });
      else this.mutateSheet((s) => void s.cables.push(cable));
      return;
    }
    cable.groupId = this.cableGroupId(toDeviceId);
    this.mutateSheet((s) => {
      s.cables.push(cable);
      if (cable.groupId) {
        for (const d of s.devices) {
          if ((d.id === cable.fromDeviceId || d.id === cable.toDeviceId) && !d.groupId) d.groupId = cable.groupId;
        }
      }
    });
  }

  // --- Tekst ---------------------------------------------------------------------------

  private async textClick(e: PointerInfo) {
    const at = this.snap(e.world).point;
    this.busy = true;
    const text = await promptText('Ny tekst', '', 'Tekst på tegningen', true);
    this.busy = false;
    if (!text) return;
    const id = newId('txt');
    const size = this.ed.textSizeMm ?? this.proj.settings.textSizeMm;
    this.mutateSheet((s) => {
      s.texts.push({ id, x: at.x, y: at.y, text, sizeMm: size, rotationDeg: 0 });
    });
  }

  async editText(id: string) {
    const t = this.sheet?.texts.find((x) => x.id === id);
    if (!t) return;
    const text = await promptText('Rediger tekst', t.text, undefined, true);
    if (text === null) return;
    this.mutateSheet((s) => {
      const x = s.texts.find((y) => y.id === id);
      if (x) x.text = text;
    });
  }

  // --- Mål ---------------------------------------------------------------------------------

  private dimensionPreview(cursor: Point) {
    const shapes: PreviewShape[] = [];
    if (this.pts.length === 0) {
      const s = this.snap(cursor);
      this.api.setPreview({ shapes: [{ t: 'marker', at: s.point }], snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
      this.setStatus('Klik på første målepunkt.');
      return;
    }
    if (this.pts.length === 1) {
      const s = this.snap(cursor, { origin: this.pts[0] });
      shapes.push({ t: 'dimension', dim: { id: 'p', a: this.pts[0], b: s.point, offsetMm: 0 } });
      if (this.typed) shapes.push({ t: 'label', at: s.point, text: `${this.typed} ↵` });
      this.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
      this.setStatus(`Klik på andet målepunkt · tast længde/vinkel + Enter · ${ANGLE_HINT(this.ed.ortho)}`);
      return;
    }
    const [a, b] = this.pts;
    shapes.push({ t: 'dimension', dim: { id: 'p', a, b, offsetMm: offsetThrough(a, b, cursor) } });
    this.api.setPreview({ shapes });
    this.setStatus('Klik for at placere målelinjen.');
  }

  private dimensionClick(e: PointerInfo) {
    if (this.pts.length === 0) {
      this.pts = [this.snap(e.world).point];
    } else if (this.pts.length === 1) {
      const b = this.snap(e.world, { origin: this.pts[0] }).point;
      if (dist(this.pts[0], b) < 1) return;
      this.pts.push(b);
    } else {
      const [a, b] = this.pts;
      const dim = { id: newId('dim'), a, b, offsetMm: offsetThrough(a, b, e.world) };
      this.mutateSheet((s) => {
        s.dimensions.push(dim);
      });
      this.pts = [];
    }
    this.dimensionPreview(e.world);
  }

  // --- Kalibrering af underlag ------------------------------------------------------------

  private calibratePreview(cursor: Point) {
    const shapes: PreviewShape[] = [{ t: 'marker', at: cursor }];
    if (this.pts.length === 1) {
      shapes.push({ t: 'polyline', points: [this.pts[0], cursor], color: '#d0021b', width: 2 });
      shapes.push({ t: 'marker', at: this.pts[0] });
    }
    this.api.setPreview({ shapes });
    this.setStatus(
      this.sheet?.underlay
        ? this.pts.length === 0
          ? 'Kalibrering: klik på første punkt af et kendt mål på plantegningen (zoom gerne ind).'
          : 'Klik på andet punkt af det kendte mål.'
        : 'Der er ingen plantegning at kalibrere. Indlæs en via Fil → Indlæs plantegning.',
    );
  }

  private async calibrateClick(e: PointerInfo) {
    if (!this.sheet?.underlay) return;
    if (this.pts.length === 0) {
      this.pts = [e.world];
      this.calibratePreview(e.world);
      return;
    }
    const a = this.pts[0];
    const b = e.world;
    this.pts = [];
    this.api.setPreview(null);
    const measured = dist(a, b);
    if (measured < 1) return;
    this.busy = true;
    const answer = await promptText(
      'Kalibrér plantegning',
      '',
      `Afstanden mellem de to punkter er nu ${formatNumber(Math.round(measured))} mm på tegningen. Hvor langt er der i virkeligheden? (mm, eller fx 3,6m)`,
    );
    this.busy = false;
    if (!answer) return;
    const real = parseLengthInput(answer);
    if (!real || real <= 0) return;
    const f = real / measured;
    this.mutateSheet((s) => {
      const u = s.underlay;
      if (!u) return;
      u.mmPerPx *= f;
      u.x = a.x + (u.x - a.x) * f;
      u.y = a.y + (u.y - a.y) * f;
      u.calibrated = true;
    });
    // Videre i Hus: tegn væggene ovenpå
    this.ed.setHouseMode('vaegge');
    this.setStatus(`Plantegningen er kalibreret (skaleret ${formatNumber(f, 3)}×). Tegn nu væggene ovenpå – eller vælg en anden måde under Hus.`);
  }
}

export function guessRoomType(name: string): import('../model/types').RoomType {
  const n = name.toLowerCase();
  if (/badekar/.test(n)) return 'badekar';
  if (/brusebassin|brusekar|bruseniche/.test(n)) return 'brusebassin';
  if (/bad|toilet|wc/.test(n)) return 'baderum';
  if (/køkken|kokken|alrum/.test(n)) return 'køkken';
  if (/bryggers|vaskerum/.test(n)) return 'bryggers';
  if (/teknik|fyr/.test(n)) return 'teknikrum';
  if (/garage|carport/.test(n)) return 'garage';
  if (/udhus|skur/.test(n)) return 'udhus';
  if (/terrasse|have|udendørs|ude/.test(n)) return 'udendørs';
  if (/kælder/.test(n)) return 'kælder';
  if (/loft/.test(n)) return 'loft';
  return 'almindeligt';
}

export function distanceToCable(p: Point, pts: Point[]) {
  return distanceToPolyline(p, pts);
}
