import type { Draft } from 'immer';
import { dist, projectOnSegment, sub } from '../model/geometry';
import { hitTest, itemsInRect } from '../model/hittest';
import { sheetView } from '../app/fade';
import { fadeRefs } from '../filter/fade';
import type { ItemKind, ItemRef, Point, Project, Sheet } from '../model/types';
import { roomFromWalls } from '../model/autoroom';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { promptText } from '../ui/dialogs';
import type { Handle, Preview } from './preview';
import { angleDir, parseTypedInput, snapPoint, type SnapResult } from './snap';
import { selectDown, selectMove } from './tools/select';
import { planPreview, planClick } from './tools/plan';
import { smartPickClick } from './tools/smartPick';
import { wallPreview, wallClick, commitInnerWalls } from './tools/walls';
import { openingPreview, openingClick } from './tools/openings';
import { roomPreview, roomClick, commitRoom, commitRoomPoints, nameRoom } from './tools/rooms';
import { furniturePreview, furnitureClick } from './tools/furniture';
import { devicePreview, deviceClick } from './tools/devices';
import { builderClick, builderPreview } from './tools/builder';
import { cablePreview, cableClick, commitCable } from './tools/cables';
import { textClick, dimensionPreview, dimensionClick, calibratePreview, calibrateClick } from './tools/annotate';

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

export type Drag =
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
  /** Rumnavnet trækkes et andet sted hen (v0.37). */
  | { mode: 'room-name'; roomId: string; start: Point; grab: Point; moved: boolean }
  | { mode: 'pan'; lastScreen: { x: number; y: number } };


/** Musestyring pr. værktøj. Værktøjernes egen kode ligger i tools/ (delt op i v0.27); medlemmer uden "private" bruges derfra. */
export class ToolController {
  api: CanvasApi;
  drag: Drag = { mode: 'none' };
  /** Igangværende punkter (væg-kæde, kabel, rum, mål, kalibrering). */
  pts: Point[] = [];
  fromDeviceId: string | undefined;
  typed = '';
  /** Punktet fra en tastet længde/vinkel – bruges i stedet for musen ved det næste "klik". */
  private forced: Point | null = null;
  lastCursor: Point | null = null;
  previewRotation = 0;
  private shiftDown = false;
  busy = false;

  constructor(api: CanvasApi) {
    this.api = api;
  }

  // --- Hjælpere -------------------------------------------------------------

  get ed() {
    return useEditor.getState();
  }
  get proj(): Project {
    return useProject.getState().project;
  }
  get sheet(): Sheet | undefined {
    return findSheet(this.proj, this.ed.activeSheetId);
  }
  private get tol() {
    return 6 / this.api.zoom();
  }

  mutateSheet(fn: (s: Draft<Sheet>, p: Draft<Project>) => void, transient = false) {
    const id = this.ed.activeSheetId;
    const m = transient ? useProject.getState().mutateTransient : useProject.getState().mutate;
    m((d) => {
      const s = draftSheet(d, id);
      if (s) fn(s, d);
    });
  }

  snap(raw: Point, opts: { origin?: Point | null; devices?: boolean; exclude?: Set<string>; noGrid?: boolean } = {}): SnapResult {
    const sheet = this.sheet;
    if (!sheet) return { point: raw, kind: 'none' as const };
    if (this.forced) return { point: this.forced, kind: 'none' as const };
    const ed = this.ed;
    // Der snappes ikke til noget, der er skjult i hånden
    const unseen = fadeRefs(ed.fade.sheets[sheet.id], 'hide').map((r) => r.id);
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
      excludeIds: unseen.length ? new Set([...(opts.exclude ?? []), ...unseen]) : opts.exclude,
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
      if (tool === 'wall') wallClick(this, info);
      else if (tool === 'cable') cableClick(this, info);
      else if (tool === 'room') roomClick(this, info);
      else if (tool === 'dimension') dimensionClick(this, info);
    } finally {
      this.forced = null;
    }
    if (this.lastCursor) this.pointerMove({ world: this.lastCursor, button: 0, shift: this.shiftDown, ctrl: false, alt: false }, { x: 0, y: 0 });
  }

  setStatus(msg: string | null) {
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

  // --- Pointer (værktøjernes egen kode ligger i tools/) ---------------------------------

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
    if (this.ed.smartPick) return smartPickClick(this, e);
    switch (this.ed.tool) {
      case 'select':
        return selectDown(this, e);
      case 'wall':
        return wallClick(this, e);
      case 'door':
      case 'window':
        return openingClick(this, e);
      case 'room':
        return roomClick(this, e);
      case 'device':
        return deviceClick(this, e);
      case 'builder':
        return builderClick(this, e);
      case 'cable':
        return cableClick(this, e);
      case 'text':
        return void textClick(this, e);
      case 'dimension':
        return dimensionClick(this, e);
      case 'calibrate':
        return void calibrateClick(this, e);
      case 'plan':
        return planClick(this, e);
      case 'furniture':
        return furnitureClick(this, e);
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
        return selectMove(this, e);
      case 'wall':
        return wallPreview(this, e.world);
      case 'door':
      case 'window':
        return openingPreview(this, e.world);
      case 'room':
        return roomPreview(this, e.world);
      case 'device':
        return devicePreview(this, e.world);
      case 'builder':
        return builderPreview(this, e.world);
      case 'cable':
        return cablePreview(this, e.world);
      case 'dimension':
        return dimensionPreview(this, e.world);
      case 'calibrate':
        return calibratePreview(this, e.world);
      case 'text':
        return this.api.setPreview({ shapes: [{ t: 'marker', at: e.world }] });
      case 'plan':
        return planPreview(this, e.world);
      case 'furniture':
        return furniturePreview(this, e.world);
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
    } else if (d.mode === 'handle' || d.mode === 'underlay' || d.mode === 'room-name') {
      useProject.getState().endGesture();
      this.api.setPreview(null);
      if (d.mode === 'room-name' && d.moved) this.setStatus('Rumnavnet er flyttet. "Automatisk plads" under Egenskaber sætter det tilbage.');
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
        void nameRoom(this, hit.id);
      } else if (!hit) {
        // Dobbeltklik mellem vægge uden rum: opret rummet (som Hus → Rum ved klik)
        const poly = roomFromWalls(sheet, e.world);
        if (poly) void commitRoomPoints(this, poly, false);
      }
    }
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
      if (this.drag.mode === 'move' || this.drag.mode === 'handle' || this.drag.mode === 'underlay' || this.drag.mode === 'room-name') {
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
      if ((tool === 'device' || tool === 'builder') && k === 'r') {
        this.previewRotation = (this.previewRotation + (e.shiftKey ? -90 : 90) + 360) % 360;
        if (this.lastCursor) (tool === 'builder' ? builderPreview : devicePreview)(this, this.lastCursor);
        return true;
      }
      if ((tool === 'door' || tool === 'window') && k === 'f') {
        useEditor.getState().set({ hingeRight: !this.ed.hingeRight });
        if (this.lastCursor) openingPreview(this, this.lastCursor);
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
    if (tool === 'cable' && !cancel) commitCable(this, undefined);
    if (tool === 'room' && !cancel) void commitRoom(this);
    if (tool === 'wall' && !cancel && this.ed.wallMode === 'linje' && this.ed.wallMeasure === 'inderside' && this.pts.length >= 2) commitInnerWalls(this, [...this.pts], false);
    this.pts = [];
    this.fromDeviceId = undefined;
    this.typed = '';
    this.api.setPreview(null);
    this.setStatus(null);
  }

  // --- Fælles for værktøjerne ----------------------------------------------------------

  hitOpts() {
    const sheet = this.sheet;
    // Det, der er skjult (af filteret eller i hånden), kan ikke vælges
    const view = sheet && sheetView(this.proj, sheet);
    const hidden = view ? (kind: ItemKind, id: string) => view(kind, id) === 0 : undefined;
    return { tolerance: this.tol, symbolSize: this.proj.settings.symbolSizeMm, layers: this.ed.text.notes ? this.ed.layers : { ...this.ed.layers, texts: false }, hidden };
  }

  /** Inventar: rækkens start, mens den trækkes (tools/furniture). */
  furnStart: { p: Point; rotationDeg: number; side: 1 | -1; wall: boolean } | null = null;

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
}
