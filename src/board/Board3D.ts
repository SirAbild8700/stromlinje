/**
 * Tavlen i 3D (three.js, mm). x mod højre, y op, z ud mod beskueren fra bagpladen.
 * Bagplade, sider, DIN-skinner på afstandsstykker, komponenter, kamskinner, kanaler og ledere som rør.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BoardDesign, Project } from '../model/types';
import { itemLabel, MODULE_MM, WIRE_COLORS, wireWidthMm } from './catalog';
import { boardDepths, boardGeom, ductRects, itemRect, routeAll, terminalX, wire3d, type Point3 } from './layout';
import { sideDefs } from './terminals';
import { backdrop } from '../view3d/colors';

export type ComponentMode = 'normal' | 'gennemsigtig' | 'skjult';

export interface Board3DOptions {
  components: ComponentMode;
  ducts: boolean;
  walls: boolean;
}

const BODY: Record<string, string> = {
  hovedafbryder: '#efe1cd',
  rcd: '#dfe8f5',
  rcbo: '#e2efe6',
  mcb: '#f7f7f5',
  psu: '#e9dff5',
  smart: '#dcefeb',
  stik: '#f7f7f5',
  overspænding: '#fbefcc',
  klemme: '#e8eaee',
  'n-skinne': '#d9e4f7',
  'pe-skinne': '#ddefd7',
  blind: '#e3e5e8',
  andet: '#efefef',
  måler: '#e6eef8',
  omskifter: '#f2e6cf',
};

function labelTexture(text: string, wPx: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = Math.max(32, wPx);
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#111827';
  let fs = 26;
  ctx.font = `600 ${fs}px system-ui, sans-serif`;
  while (fs > 9 && ctx.measureText(text).width > c.width - 6) {
    fs -= 1;
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let stripeCanvas: HTMLCanvasElement | null = null;
function peTexture(lengthMm: number): THREE.Texture {
  if (!stripeCanvas) {
    stripeCanvas = document.createElement('canvas');
    stripeCanvas.width = 64;
    stripeCanvas.height = 4;
    const ctx = stripeCanvas.getContext('2d')!;
    ctx.fillStyle = '#2e9b3a';
    ctx.fillRect(0, 0, 64, 4);
    ctx.fillStyle = '#f2d218';
    ctx.fillRect(0, 0, 26, 4);
  }
  const t = new THREE.CanvasTexture(stripeCanvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(Math.max(1, lengthMm / 14), 1);
  return t;
}

/** Kurve gennem 3D-punkterne med runde hjørner. */
function roundedCurve(pts: THREE.Vector3[], r: number): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let cur = pts[0].clone();
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const p = pts[i];
    const c = pts[i + 1];
    const r1 = Math.min(r, a.distanceTo(p) / 2, p.distanceTo(c) / 2);
    const u = a.clone().sub(p).normalize();
    const v = c.clone().sub(p).normalize();
    const p1 = p.clone().addScaledVector(u, r1);
    const p2 = p.clone().addScaledVector(v, r1);
    if (cur.distanceTo(p1) > 0.01) path.add(new THREE.LineCurve3(cur, p1));
    if (r1 > 0.01) path.add(new THREE.QuadraticBezierCurve3(p1, p.clone(), p2));
    cur = p2;
  }
  const last = pts[pts.length - 1];
  if (cur.distanceTo(last) > 0.01) path.add(new THREE.LineCurve3(cur, last.clone()));
  return path;
}

export class BoardScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 1, 20000);
  readonly controls: OrbitControls;
  private root = new THREE.Group();
  private frame = 0;
  private framed = false;
  /** Til tests: antal ledere og komponenter i scenen. */
  stats = { wires: 0, items: 0, backSegments: 0 };

  /** Mørk baggrund (v0.39); selve tavlen ser ens ud i begge temaer. */
  setDark(dark: boolean) {
    this.scene.background = new THREE.Color(backdrop(dark).sky);
    if (this.framed) this.requestRender();
  }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.setDark(false);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#cfc8bc', 2.1));
    const key = new THREE.DirectionalLight('#ffffff', 1.5);
    key.position.set(400, 600, 900);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight('#ffffff', 0.6);
    fill.position.set(-600, -200, 500);
    this.scene.add(fill);
    this.scene.add(this.root);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    this.controls.addEventListener('change', () => this.requestRender());
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** Vis tavlen skråt forfra, så dybden kan ses. */
  frameBoard(W: number, H: number, D: number) {
    const size = Math.max(W, H);
    this.controls.target.set(0, 0, D / 2);
    this.camera.position.set(W * 0.55, H * 0.25, size * 1.45);
    this.camera.near = 1;
    this.camera.far = size * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.requestRender();
  }

  /** Se tavlen fra siden (bag skinnen). */
  viewFrom(where: 'front' | 'side' | 'top') {
    const t = this.controls.target;
    const d = this.camera.position.distanceTo(t);
    if (where === 'front') this.camera.position.set(t.x, t.y, t.z + d);
    if (where === 'side') this.camera.position.set(t.x + d * 0.85, t.y + d * 0.15, t.z + d * 0.5);
    if (where === 'top') this.camera.position.set(t.x, t.y + d * 0.9, t.z + d * 0.45);
    this.controls.update();
    this.requestRender();
  }

  private clear() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        const tex = (x as THREE.MeshStandardMaterial).map;
        if (tex) tex.dispose();
        x.dispose();
      }
    });
    this.root.clear();
  }

  build(b: BoardDesign, project: Project, opt: Board3DOptions) {
    this.clear();
    const g = boardGeom(b);
    const D = boardDepths(b);
    const depth = b.depthMm;
    const X = (x: number) => x - g.W / 2;
    const Y = (y: number) => g.H / 2 - y;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.root.add(m);
      return m;
    };
    const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...extra });
    const enclosure = b.material === 'metal' ? '#c9ced4' : '#e6e9ed';

    // Kasse: bagplade og sider
    add(new THREE.BoxGeometry(g.W, g.H, D.plate), std(enclosure), 0, 0, D.plate / 2);
    if (opt.walls) {
      const wall = std(enclosure, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
      add(new THREE.BoxGeometry(2, g.H, depth), wall, -g.W / 2 + 1, 0, depth / 2);
      add(new THREE.BoxGeometry(2, g.H, depth), wall, g.W / 2 - 1, 0, depth / 2);
      add(new THREE.BoxGeometry(g.W, 2, depth), wall, 0, g.H / 2 - 1, depth / 2);
      add(new THREE.BoxGeometry(g.W, 2, depth), wall, 0, -g.H / 2 + 1, depth / 2);
    }
    // DIN-skinner på afstandsstykker
    const metal = std('#a3a9b1', { metalness: 0.6, roughness: 0.35 });
    const railLen = g.railX1 - g.railX0 + 12;
    for (let r = 0; r < b.rows; r++) {
      const y = Y(g.railY(r));
      add(new THREE.BoxGeometry(railLen, 35, 1.2), metal, X((g.railX0 + g.railX1) / 2), y, D.railBack + 0.6);
      add(new THREE.BoxGeometry(railLen, 1.2, 7.5), metal, X((g.railX0 + g.railX1) / 2), y + 12.5, D.rail - 3.75);
      add(new THREE.BoxGeometry(railLen, 1.2, 7.5), metal, X((g.railX0 + g.railX1) / 2), y - 12.5, D.rail - 3.75);
      const standH = D.railBack - D.plate;
      for (const sx of [g.railX0 + 4, (g.railX0 + g.railX1) / 2, g.railX1 - 4])
        add(new THREE.BoxGeometry(10, 20, standH), std('#8d939b'), X(sx), y, D.plate + standH / 2);
    }
    // Kabelkanaler
    if (opt.ducts)
      for (const d of ductRects(b, g)) {
        const h = D.ductFront - D.plate;
        const mat = std('#b9bfc7', { transparent: true, opacity: 0.38, depthWrite: false });
        add(new THREE.BoxGeometry(d.w, d.h, h), mat, X(d.x + d.w / 2), Y(d.y + d.h / 2), D.plate + h / 2);
      }
    // Komponenter
    this.stats.items = 0;
    if (opt.components !== 'skjult')
      for (const it of b.items) {
        const r = itemRect(g, it);
        const w = r.w - 1.2;
        const cx = X(r.x + r.w / 2);
        const cy = Y(g.railY(it.row));
        const tr = opt.components === 'gennemsigtig';
        const body = std(BODY[it.kind] ?? '#f2f2f2', tr ? { transparent: true, opacity: 0.22, depthWrite: false } : {});
        this.stats.items++;
        if (it.kind === 'n-skinne' || it.kind === 'pe-skinne') {
          add(new THREE.BoxGeometry(w, 30, 18), body, cx, cy, D.rail + 9);
          add(new THREE.BoxGeometry(w - 4, 8, 8), std(it.kind === 'n-skinne' ? '#3b82f6' : '#22a046', { metalness: 0.4 }), cx, cy, D.rail + 22);
          continue;
        }
        add(new THREE.BoxGeometry(w, 90, D.devBase - D.rail), body, cx, cy, (D.rail + D.devBase) / 2);
        add(new THREE.BoxGeometry(w, 45, D.devFront - D.devBase), body, cx, cy, (D.devBase + D.devFront) / 2);
        if (!tr) {
          // Mærkefelt og håndtag på fronten
          const label = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 9), new THREE.MeshBasicMaterial({ map: labelTexture(itemLabel(it, project), Math.round(w * 6)) }));
          label.position.set(cx, cy + 13, D.devFront + 0.2);
          this.root.add(label);
          if (it.kind === 'mcb' || it.kind === 'rcbo' || it.kind === 'rcd' || it.kind === 'hovedafbryder') {
            const lever = it.kind === 'rcd' ? '#2563eb' : it.kind === 'hovedafbryder' ? '#c2410c' : '#374151';
            add(new THREE.BoxGeometry(Math.min(8, w / 2), 14, 8), std(lever), cx, cy - 4, D.devFront + 4);
          }
        }
        // Klemmeskruer på skuldrene
        if (!tr)
          for (const side of ['top', 'bottom'] as const)
            sideDefs(it, side).forEach((_, p) => {
              const sx = X(terminalX(r, it, side, p));
              const sy = side === 'top' ? cy + 33 : cy - 33;
              const screw = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.5, 12), std('#9ca3af', { metalness: 0.7 }));
              screw.rotation.x = Math.PI / 2;
              screw.position.set(sx, sy, D.devBase + 0.6);
              this.root.add(screw);
            });
      }
    // Kamskinner
    for (const bb of b.busbars) {
      const x0 = g.railX0 + bb.from * MODULE_MM + 2;
      const x1 = g.railX0 + (bb.to + 1) * MODULE_MM - 2;
      const y = g.railY(bb.row) + (bb.side === 'top' ? -36 : 36);
      add(new THREE.BoxGeometry(x1 - x0, 5, 6), std('#c98a3a', { metalness: 0.55, roughness: 0.4 }), X((x0 + x1) / 2), Y(y), D.terminal + 6);
    }
    // Ledere
    const routes = routeAll(b, g);
    this.stats.wires = 0;
    this.stats.backSegments = 0;
    for (const w of b.wires) {
      const r = routes.get(w.id);
      if (!r) continue;
      const pts3: Point3[] = wire3d(b, g, r);
      if (pts3.length < 2) continue;
      const vs = pts3.map((p) => new THREE.Vector3(X(p.x), Y(p.y), p.z));
      const curve = r.style === 'bue' ? new THREE.CatmullRomCurve3(vs, false, 'centripetal') : roundedCurve(vs, 6);
      const len = curve.getLength();
      const geo = new THREE.TubeGeometry(curve as THREE.Curve<THREE.Vector3>, Math.min(800, Math.max(24, Math.round(len / 3))), wireWidthMm(w.crossSectionMm2) / 2, 8, false);
      const mat = w.kind === 'PE' ? std('#ffffff', { map: peTexture(len), roughness: 0.55 }) : std(WIRE_COLORS[w.kind], { roughness: 0.55 });
      add(geo, mat, 0, 0, 0);
      this.stats.wires++;
      this.stats.backSegments += r.seg.filter((s) => s === 'back').length;
    }
    if (!this.framed) {
      this.framed = true;
      this.frameBoard(g.W, g.H, depth);
    }
    this.requestRender();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.clear();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
