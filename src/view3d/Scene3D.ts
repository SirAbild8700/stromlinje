import * as THREE from 'three';
import { hasAssembly } from '../assembly/catalog';
import { alongWall, comboMembers, sheetAssemblyIssues, type AssemblyIssue } from '../assembly/check';
import { frontLayout } from '../assembly/front';
import type { Device } from '../model/types';
import type { DeviceAssembly3D } from './build';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CABLE_3D, INK_3D, backdrop } from './colors';
import { cableRouteHeight, deviceCenterFromMountPoint, deviceHeight, deviceIntoWall, deviceMountPoint, sheetElevation } from '../model/heights';
import { syncCablesToDevice } from '../model/ops';
import type { Group, ItemRef, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import type { BathZone } from '../calc/zones';
import { wallPolygons } from '../model/walls';
import { roofGeom } from '../roof/geometry';
import { buildRoof3D } from './roof3d';
import { buildFurniture3D } from './furniture3d';
import { runsContaining } from '../furniture/geometry';
import type { ItemView } from '../filter/fade';
import {
  M,
  Materials,
  buildBathZone,
  SELECT_COLOR,
  buildCable,
  buildDevice,
  buildRoom,
  buildWall,
  disposeObject,
  setTextureReadyCallback,
  type PickInfo,
} from './build';

export interface SceneState {
  project: Project;
  activeSheetId: string | null;
  selection: ItemRef[];
  colorByGroup: boolean;
  xray: boolean;
  allFloors: boolean;
  rooms: boolean;
  labels: boolean;
  snapGrid: boolean;
  zones: boolean;
  roof: 'vis' | 'gennemsigtig' | 'skjul';
  trusses: boolean;
  roofTrim: boolean;
  /** Mørk baggrund og gitter (v0.39). */
  dark: boolean;
  /** Tændte lamper i simuleringen. */
  lit: Set<string>;
  /** Hvor tydeligt hvert element vises, pr. ark: filteret (v0.17) og det, der er dæmpet eller skjult i hånden (v0.40). */
  view?: Map<string, ItemView>;
  bathZones: Map<string, BathZone[]>;
}

export interface SceneCallbacks {
  select: (pick: PickInfo | null, additive: boolean) => void;
  beginEdit: () => void;
  editTransient: (sheetId: string, fn: (s: import('immer').Draft<Sheet>) => void) => void;
  endEdit: () => void;
  cancelEdit: () => void;
  dragLabel: (text: string | null, screen?: { x: number; y: number }) => void;
}

interface CacheEntry {
  deps: unknown[];
  obj: THREE.Object3D;
}

type DragState =
  | {
      kind: 'device-wall';
      sheetId: string;
      id: string;
      plane: THREE.Plane;
      along: THREE.Vector3;
      mount0: THREE.Vector3;
      elev: number;
      grabOffset: THREE.Vector3;
    }
  | { kind: 'device-plane'; sheetId: string; id: string; plane: THREE.Plane; elev: number; grabOffset: THREE.Vector3 }
  | { kind: 'device-height'; sheetId: string; id: string; plane: THREE.Plane; elev: number; startY: number; h0: number }
  | { kind: 'cable-height'; sheetId: string; id: string; plane: THREE.Plane; elev: number; startY: number; h0: number };

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.05, 2000);
  readonly controls: OrbitControls;
  private mats = new Materials();
  private root = new THREE.Group();
  private grid: THREE.GridHelper | null = null;
  private cache = new Map<string, CacheEntry>();
  private state: SceneState | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerDown: { x: number; y: number; button: number; shift: boolean; pick: PickInfo | null } | null = null;
  private drag: DragState | null = null;
  private dragMoved = false;
  private frame = 0;
  private disposed = false;
  private hasFramed = false;
  /** Brugeren har selv flyttet kameraet; så tilpasses visningen ikke automatisk. */
  private userMovedCamera = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private cb: SceneCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(backdrop(false).sky);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#d9d3c8', 2.0));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(6, 14, 9);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight('#ffffff', 0.5);
    fill.position.set(-8, 6, -5);
    this.scene.add(fill);
    this.scene.add(this.root);
    this.camera.position.set(8, 10, 14);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => {
      this.userMovedCamera = true;
    });
    setTextureReadyCallback(() => this.requestRender());
    canvas.addEventListener('pointerdown', this.onPointerDown, { capture: true });
    canvas.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    for (const m of this.dimMats.values()) m.dispose();
    this.dimMats.clear();
    setTextureReadyCallback(null);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    for (const e of this.cache.values()) disposeObject(e.obj);
    this.cache.clear();
    this.controls.dispose();
    this.mats.dispose();
    this.renderer.dispose();
  }

  resize(w: number, h: number) {
    const first = this.lastSize === null;
    this.lastSize = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if ((first || !this.userMovedCamera) && this.hasFramed) this.frameAll();
    this.requestRender();
  }
  private lastSize: { w: number; h: number } | null = null;

  requestRender() {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  renderNow() {
    this.renderer.render(this.scene, this.camera);
  }

  // --- Opbygning af scenen -------------------------------------------------------

  update(state: SceneState) {
    this.state = state;
    this.restoreMaterials();
    const { project } = state;
    const settings = project.settings;
    this.mats.setXray(state.xray);
    const groups = new Map<string, Group>(project.groups.map((g) => [g.id, g]));
    const color = (gid: string | undefined, fallback: string) => (state.colorByGroup && gid ? groups.get(gid)?.color ?? fallback : fallback);
    const sheets = project.sheets.filter((s) => state.allFloors || s.id === state.activeSheetId);
    const seen = new Set<string>();
    const put = (key: string, deps: unknown[], build: () => THREE.Object3D) => {
      seen.add(key);
      const hit = this.cache.get(key);
      if (hit && same(hit.deps, deps)) return;
      if (hit) {
        this.root.remove(hit.obj);
        disposeObject(hit.obj);
      }
      const obj = build();
      obj.userData.key = key;
      this.root.add(obj);
      this.cache.set(key, { deps, obj });
    };
    for (const sheet of sheets) {
      const elev = sheetElevation(project, sheet);
      const sid = sheet.id;
      const polys = wallPolygons(sheet.walls);
      for (const w of sheet.walls) {
        const ops = sheet.openings.filter((o) => o.wallId === w.id);
        const fp = polys.get(w.id);
        put(`w:${w.id}`, [w, settings, elev, JSON.stringify(fp), ...ops], () => buildWall(w, ops, settings, elev, this.mats, sid, fp));
      }
      if (state.rooms)
        for (const r of sheet.rooms) put(`r:${r.id}`, [r, elev, state.labels], () => buildRoom(r, elev, sid, state.labels));
      for (const run of sheet.furniture ?? []) put(`f:${run.id}`, [run, elev], () => buildFurniture3D(run, elev, sid));
      const rg = sheet.roof ? roofGeom(sheet, settings) : null;
      if (rg && (state.roof !== 'skjul' || state.trusses || state.roofTrim))
        put(`roof:${sid}`, [sheet.roof, sheet.walls, settings, elev, state.roof, state.trusses, state.roofTrim], () =>
          buildRoof3D(rg, elev, { covering: state.roof, trusses: state.trusses, trim: state.roofTrim, wallMaterial: this.mats.wall.ydervæg }),
        );
      const issues = sheetAssemblyIssues(sheet);
      for (const d of sheet.devices) {
        const g = d.groupId ? groups.get(d.groupId) : undefined;
        const col = color(d.groupId, INK_3D);
        const asm = assembly3dFor(d, sheet, issues);
        const sig = asm && asm !== 'member' ? JSON.stringify(asm) : asm;
        const inFurn = !!sheet.furniture?.length && !getSymbol(d.symbolId).wallMounted && runsContaining(sheet, d).length > 0;
        const isLit = state.lit.has(d.id);
        put(`d:${d.id}`, [d, settings, elev, g, col, sig, inFurn, isLit], () => buildDevice(d, settings, elev, col, this.mats, sid, asm, inFurn, isLit));
      }
      if (state.zones)
        for (const z of state.bathZones.get(sheet.id) ?? []) {
          const key = `z:${z.id}`;
          put(key, [JSON.stringify([z.zone1, z.zone2, z.heightMm]), elev], () => {
            const obj = buildBathZone(z.zone1, z.zone2, z.heightMm, elev);
            // Området følger badekarret eller bruseren, hvis det er dæmpet eller skjult i hånden
            obj.userData.zoneOf = { ...z.source, sheetId: sid };
            return obj;
          });
        }
      for (const c of sheet.cables) {
        const from = c.fromDeviceId ? sheet.devices.find((x) => x.id === c.fromDeviceId) : undefined;
        const to = c.toDeviceId ? sheet.devices.find((x) => x.id === c.toDeviceId) : undefined;
        const col = color(c.groupId, CABLE_3D);
        put(`c:${c.id}`, [c, from, to, settings, elev, col, sheet.roof, sheet.walls], () => buildCable(c, sheet, settings, elev, col, sid));
      }
    }
    for (const [key, e] of this.cache) {
      if (seen.has(key)) continue;
      this.root.remove(e.obj);
      disposeObject(e.obj);
      this.cache.delete(key);
    }
    this.updateGrid(project, state);
    this.applySelection();
    this.applyView();
    if (!this.hasFramed && this.root.children.length > 0) {
      this.hasFramed = true;
      this.frameAll();
    }
    this.requestRender();
  }

  private updateGrid(project: Project, state: SceneState) {
    const sheet = project.sheets.find((s) => s.id === state.activeSheetId);
    const elev = sheet ? sheetElevation(project, sheet) : 0;
    const box = this.contentBox();
    const size = box ? Math.ceil(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 6) : 20;
    const back = backdrop(state.dark);
    (this.scene.background as THREE.Color).set(back.sky);
    const key = `${size}:${elev}:${state.dark}`;
    if (this.grid && this.grid.userData.key === key) return;
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
      (this.grid.material as THREE.Material).dispose();
    }
    this.grid = new THREE.GridHelper(size, size, back.axis, back.line);
    const c = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    this.grid.position.set(Math.round(c.x), elev * M - 0.001, Math.round(c.z));
    this.grid.userData.key = key;
    this.scene.add(this.grid);
  }

  /** Svage kopier af materialerne (pr. originalt materiale og tydelighed). */
  private dimMats = new Map<string, THREE.Material>();

  private dimOf(orig: THREE.Material, strength: number): THREE.Material {
    const key = `${orig.uuid}:${strength}`;
    let m = this.dimMats.get(key);
    if (!m) {
      m = orig.clone();
      m.transparent = true;
      m.depthWrite = false;
      m.userData = { ...m.userData, dimOf: orig };
      this.dimMats.set(key, m);
    }
    // Røntgen og markering ændrer originalen – hold kopien i takt
    m.opacity = orig.opacity * strength;
    const a = orig as THREE.MeshStandardMaterial;
    const b = m as THREE.MeshStandardMaterial;
    if (a.color && b.color) b.color.copy(a.color);
    if (a.emissive && b.emissive) {
      b.emissive.copy(a.emissive);
      b.emissiveIntensity = a.emissiveIntensity;
    }
    return m;
  }

  /** Byt et objekts materialer ud. */
  private swapMaterials(obj: THREE.Object3D, swap: (m: THREE.Material) => THREE.Material) {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.material) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
  }

  /** Originalerne på plads igen, så markeringen farver dem, og de ryddes op med deres objekt – ikke de svage kopier. */
  private restoreMaterials() {
    if (!this.dimMats.size) return;
    for (const e of this.cache.values()) this.swapMaterials(e.obj, (m) => (m.userData?.dimOf as THREE.Material | undefined) ?? m);
  }

  /** Filteret og det, der er dæmpet eller skjult i hånden: vis svagt eller slet ikke. */
  private applyView() {
    const used = new Set<THREE.Material>();
    for (const e of this.cache.values()) {
      const pick = e.obj.userData.pick as PickInfo | undefined;
      const zone = e.obj.userData.zoneOf as PickInfo | undefined;
      const of = pick ?? zone;
      const strength = (of && this.state?.view?.get(of.sheetId)?.(of.kind, of.id, !!zone)) ?? 1;
      e.obj.visible = strength > 0;
      if (strength > 0 && strength < 1)
        this.swapMaterials(e.obj, (m) => {
          const dim = this.dimOf(m, strength);
          used.add(dim);
          return dim;
        });
    }
    for (const [key, m] of this.dimMats)
      if (!used.has(m)) {
        m.dispose();
        this.dimMats.delete(key);
      }
  }

  private applySelection() {
    const sel = new Set((this.state?.selection ?? []).map((r) => `${r.kind}:${r.id}`));
    for (const e of this.cache.values()) {
      const pick = e.obj.userData.pick as PickInfo | undefined;
      const on = !!pick && pick.sheetId === this.state?.activeSheetId && sel.has(`${pick.kind}:${pick.id}`);
      e.obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.userData.baseMaterial) return;
        if (pick?.kind === 'wall') m.material = on ? this.mats.wallSelected : m.userData.baseMaterial;
        else if (pick?.kind === 'device') m.material = on ? this.mats.plateSelected : m.userData.baseMaterial;
        else if (pick?.kind === 'cable') {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.color.copy(on ? SELECT_COLOR : m.userData.baseColor);
          mat.emissive.copy(on ? SELECT_COLOR : new THREE.Color(0));
          mat.emissiveIntensity = on ? 0.4 : 0;
        } else if (pick?.kind === 'furniture') {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat.emissive) {
            mat.emissive.set(on ? '#ff7a00' : (mat.userData.baseEmissive ?? '#000000'));
            mat.emissiveIntensity = on ? 0.25 : 1;
          }
        } else if (pick?.kind === 'room') {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.emissive.set(on ? '#ff7a00' : '#000000');
          mat.emissiveIntensity = on ? 0.18 : 0;
        }
      });
    }
  }

  private contentBox(): THREE.Box3 | null {
    const box = new THREE.Box3();
    let any = false;
    for (const e of this.cache.values()) {
      if (e.obj.userData.pick?.sheetId !== this.state?.activeSheetId && !this.state?.allFloors) continue;
      const b = new THREE.Box3().setFromObject(e.obj);
      if (!b.isEmpty()) {
        box.union(b);
        any = true;
      }
    }
    return any ? box : null;
  }

  /** Placer kameraet så hele modellen kan ses skråt ovenfra (eller lige ovenfra). */
  frameAll(view: 'skrå' | 'top' = 'skrå', byUser = false) {
    if (byUser) this.userMovedCamera = false;
    const box = this.contentBox() ?? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 2.5, 8));
    const center = box.getCenter(new THREE.Vector3());
    const dir = view === 'top' ? new THREE.Vector3(0, 1, 0.0001).normalize() : new THREE.Vector3(-0.45, 0.8, 0.75).normalize();
    const corners: THREE.Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    // Find afstanden iterativt, så alle hjørner af modellen er inden for billedet.
    let d = box.getSize(new THREE.Vector3()).length() * 1.2 + 1;
    for (let i = 0; i < 6; i++) {
      this.camera.position.copy(center).addScaledVector(dir, d);
      this.camera.lookAt(center);
      this.camera.updateMatrixWorld();
      let m = 0;
      for (const c of corners) {
        const v = c.clone().project(this.camera);
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y));
      }
      d *= Math.max(0.3, m / 0.85);
    }
    this.camera.position.copy(center).addScaledVector(dir, d);
    this.controls.target.copy(center);
    this.controls.update();
    this.requestRender();
  }

  // --- Mus: vælg og rediger -----------------------------------------------------------

  private ndc(e: PointerEvent): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private pickAt(e: PointerEvent): { pick: PickInfo; point: THREE.Vector3 } | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const objs = [...this.cache.values()].map((c) => c.obj);
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    const hits = this.raycaster.intersectObjects(objs, true).filter((h) => h.object.userData.pick && shown(h.object));
    if (hits.length === 0) return null;
    // Symboler og kabler er små: foretræk dem, hvis de rammes tæt på det nærmeste ramte.
    const nearest = hits[0].distance;
    const pref = hits.find((h) => (h.object.userData.pick.kind === 'device' || h.object.userData.pick.kind === 'cable') && h.distance < nearest + 0.6);
    const h = pref ?? (this.state?.xray ? hits.find((x) => x.object.userData.pick.kind !== 'wall') ?? hits[0] : hits[0]);
    return { pick: h.object.userData.pick as PickInfo, point: h.point.clone() };
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    const hit = this.pickAt(e);
    this.pointerDown = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey, pick: hit?.pick ?? null };
    this.dragMoved = false;
    if (e.button !== 0 || !hit || !this.state) return;
    const st = this.state;
    const sheet = st.project.sheets.find((s) => s.id === hit.pick.sheetId);
    if (!sheet) return;
    // Rediger kun på det aktive ark (andre etager vælges først).
    if (hit.pick.sheetId !== st.activeSheetId) return;
    const elev = sheetElevation(st.project, sheet);
    const settings = st.project.settings;
    if (hit.pick.kind === 'device') {
      const d = sheet.devices.find((x) => x.id === hit.pick.id);
      if (!d) return;
      const mount = deviceMountPoint(d, settings);
      const h = deviceHeight(d, settings);
      const p0 = new THREE.Vector3(mount.x * M, (elev + h) * M, mount.y * M);
      if (e.altKey || (!getSymbol(d.symbolId).wallMounted && e.ctrlKey)) {
        this.drag = { kind: 'device-height', sheetId: sheet.id, id: d.id, plane: this.verticalPlaneFacingCamera(hit.point), elev, startY: hit.point.y, h0: h };
      } else if (getSymbol(d.symbolId).wallMounted) {
        const into = deviceIntoWall(d);
        const normal = new THREE.Vector3(-into.x, 0, -into.y);
        const along = new THREE.Vector3(into.y, 0, -into.x).normalize();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, p0);
        const hp = this.rayPlane(e, plane) ?? p0;
        this.drag = { kind: 'device-wall', sheetId: sheet.id, id: d.id, plane, along, mount0: p0, elev, grabOffset: hp.clone().sub(p0) };
      } else {
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), p0);
        const hp = this.rayPlane(e, plane) ?? p0;
        this.drag = { kind: 'device-plane', sheetId: sheet.id, id: d.id, plane, elev, grabOffset: hp.clone().sub(p0) };
      }
    } else if (hit.pick.kind === 'cable') {
      const c = sheet.cables.find((x) => x.id === hit.pick.id);
      if (!c) return;
      this.drag = {
        kind: 'cable-height',
        sheetId: sheet.id,
        id: c.id,
        plane: this.verticalPlaneFacingCamera(hit.point),
        elev,
        startY: hit.point.y,
        h0: cableRouteHeight(c, settings, sheet),
      };
    }
    if (this.drag) {
      this.controls.enabled = false;
      // Vælg straks det element, der trækkes i.
      this.cb.select(hit.pick, false);
    }
  };

  private verticalPlaneFacingCamera(p: THREE.Vector3): THREE.Plane {
    const n = new THREE.Vector3().subVectors(this.camera.position, p);
    n.y = 0;
    if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
    return new THREE.Plane().setFromNormalAndCoplanarPoint(n.normalize(), p);
  }

  private rayPlane(e: PointerEvent, plane: THREE.Plane): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag) {
      if (e.buttons === 0) {
        const hit = this.pickAt(e);
        const editable = hit && (hit.pick.kind === 'device' || hit.pick.kind === 'cable') && hit.pick.sheetId === this.state?.activeSheetId;
        this.canvas.style.cursor = editable ? 'move' : hit ? 'pointer' : 'grab';
      }
      return;
    }
    const d = this.drag;
    const down = this.pointerDown;
    if (!this.dragMoved) {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      this.dragMoved = true;
      this.cb.beginEdit();
    }
    const st = this.state!;
    const settings = st.project.settings;
    const snap = (v: number, step: number) => Math.round(v / step) * step;
    const r = this.canvas.getBoundingClientRect();
    const screen = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (d.kind === 'device-wall') {
      const hp = this.rayPlane(e, d.plane);
      if (!hp) return;
      const p = hp.sub(d.grabOffset);
      const u = snap(p.clone().sub(d.mount0).dot(d.along) / M, 10);
      const h = Math.min(settings.ceilingHeightMm, Math.max(0, snap(p.y / M - d.elev, 10)));
      const mount = d.mount0.clone().addScaledVector(d.along, u * M);
      this.cb.editTransient(d.sheetId, (s) => {
        const dv = s.devices.find((x) => x.id === d.id);
        if (!dv) return;
        const c = deviceCenterFromMountPoint(dv as any, { x: mount.x / M, y: mount.z / M }, settings);
        dv.x = Math.round(c.x);
        dv.y = Math.round(c.y);
        dv.props.mountingHeightMm = h;
        syncCablesToDevice(s, dv);
      });
      this.cb.dragLabel(`Højde ${h} mm`, screen);
    } else if (d.kind === 'device-plane') {
      const hp = this.rayPlane(e, d.plane);
      if (!hp) return;
      const p = hp.sub(d.grabOffset);
      const step = st.snapGrid ? Math.max(10, settings.gridMm) : 10;
      const x = snap(p.x / M, step);
      const y = snap(p.z / M, step);
      this.cb.editTransient(d.sheetId, (s) => {
        const dv = s.devices.find((x2) => x2.id === d.id);
        if (!dv) return;
        dv.x = x;
        dv.y = y;
        syncCablesToDevice(s, dv);
      });
      this.cb.dragLabel(`x ${(x / 1000).toFixed(2)} m  y ${(y / 1000).toFixed(2)} m`, screen);
    } else {
      const hp = this.rayPlane(e, d.plane);
      if (!hp) return;
      const h = snap(d.h0 + (hp.y - d.startY) / M, 10);
      if (d.kind === 'device-height') {
        const hh = Math.max(0, h);
        this.cb.editTransient(d.sheetId, (s) => {
          const dv = s.devices.find((x) => x.id === d.id);
          if (dv) dv.props.mountingHeightMm = hh;
        });
        this.cb.dragLabel(`Højde ${hh} mm`, screen);
      } else {
        this.cb.editTransient(d.sheetId, (s) => {
          const c = s.cables.find((x) => x.id === d.id);
          if (c) c.routeHeightMm = h;
        });
        this.cb.dragLabel(`Føringshøjde ${h} mm`, screen);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (this.drag) {
      this.drag = null;
      this.controls.enabled = true;
      this.cb.dragLabel(null);
      if (this.dragMoved) {
        this.cb.endEdit();
        return;
      }
    }
    if (!down || e.target !== this.canvas) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    if (down.button !== 0) return;
    this.cb.select(down.pick, down.shift);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.drag) {
      this.drag = null;
      this.controls.enabled = true;
      this.cb.dragLabel(null);
      if (this.dragMoved) this.cb.cancelEdit();
    }
  };

  /** PNG af den aktuelle visning – altid på lys baggrund, ligesom udskrift. */
  snapshot(): string {
    const s = this.state;
    if (s?.dark) this.updateGrid(s.project, { ...s, dark: false });
    this.renderNow();
    const png = this.renderer.domElement.toDataURL('image/png');
    if (s?.dark) {
      this.updateGrid(s.project, s);
      this.renderNow();
    }
    return png;
  }
}

/** 3D-data for en komponents dele (fælles rammer tegnes af lederen, centreret mellem komponenterne). */
function assembly3dFor(d: Device, sheet: Sheet, issues: Map<string, AssemblyIssue[]>): DeviceAssembly3D {
  if (!d.assembly || !hasAssembly(d.symbolId)) return null;
  const combo = d.assembly.combo;
  if (combo && !combo.leader) return 'member';
  const members = combo ? comboMembers(sheet, combo.id) : [d];
  const orientation = combo?.orientation ?? 'vandret';
  const layout = frontLayout(members, orientation);
  const problem = members.some((m) => issues.get(m.id)?.some((x) => x.level === 'fejl' || x.level === 'advarsel'));
  let offsetX = 0;
  let offsetY = 0;
  if (members.length > 1) {
    const dir = alongWall(d);
    if (orientation === 'vandret') offsetX = members.reduce((s, m) => s + ((m.x - d.x) * dir.x + (m.y - d.y) * dir.y), 0) / members.length;
    else offsetY = members.reduce((s, m) => s + ((m.props.mountingHeightMm ?? 0) - (d.props.mountingHeightMm ?? 0)), 0) / members.length;
  }
  return { layout, problem: !!problem, offsetX, offsetY };
}
