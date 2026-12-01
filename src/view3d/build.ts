import * as THREE from 'three';
import type { FrontLayout } from '../assembly/front';
import { buildAssembly3D } from './assembly3d';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOM_FILL } from '../canvas/render/context';
import { formatNumber, polygonArea, polygonCentroid } from '../model/geometry';
import { cableRouteHeight, deviceHeight, deviceIntoWall, deviceMountPoint, openingHeight, openingSill, wallHeight } from '../model/heights';
import type { Cable, Device, Opening, Point, ProjectSettings, Room, Sheet, Wall } from '../model/types';
import { wallFrame } from '../model/walls';
import { roofCableRun, roofGeom } from '../roof/geometry';
import { ringsToShapes } from '../calc/geodesic';
import { getSymbol } from '../symbols/library';
import { symbolSvgString } from '../symbols/svg';

/** 3D-enheder er meter; tegningen er i mm. */
export const M = 0.001;

/** Fra plan (mm) + højde over gulv (mm) + gulvkote (mm) til 3D-punkt. */
export function to3(p: Point, heightMm: number, elevationMm: number): THREE.Vector3 {
  return new THREE.Vector3(p.x * M, (elevationMm + heightMm) * M, p.y * M);
}

export interface PickInfo {
  kind: 'wall' | 'opening' | 'room' | 'device' | 'cable' | 'furniture';
  id: string;
  sheetId: string;
}

// --- Fælles materialer ------------------------------------------------------

export const SELECT_COLOR = new THREE.Color('#ff7a00');

export class Materials {
  wall: Record<Wall['kind'], THREE.MeshStandardMaterial> = {
    ydervæg: new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.95 }),
    indervæg: new THREE.MeshStandardMaterial({ color: '#f8f6f2', roughness: 0.95 }),
    letvæg: new THREE.MeshStandardMaterial({ color: '#fcfbf9', roughness: 0.95 }),
  };
  wallSelected = new THREE.MeshStandardMaterial({ color: '#ffd2a6', roughness: 0.9 });
  edges = new THREE.LineBasicMaterial({ color: '#6b7079' });
  glass = new THREE.MeshStandardMaterial({ color: '#9ec9ef', transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
  plate = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
  plateSelected = new THREE.MeshStandardMaterial({ color: '#ffb066', roughness: 0.5, emissive: '#ff7a00', emissiveIntensity: 0.35 });
  private xray = false;

  setXray(on: boolean) {
    if (this.xray === on) return;
    this.xray = on;
    for (const m of [...Object.values(this.wall), this.wallSelected]) {
      m.transparent = on;
      m.opacity = on ? 0.16 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
    this.edges.transparent = on;
    this.edges.opacity = on ? 0.35 : 1;
    this.edges.needsUpdate = true;
  }

  dispose() {
    [...Object.values(this.wall), this.wallSelected, this.edges, this.glass, this.plate, this.plateSelected].forEach((m) => m.dispose());
  }
}

// --- Teksturer ----------------------------------------------------------------

const textureCache = new Map<string, THREE.Texture>();

function svgTexture(key: string, svg: string, size: number): THREE.Texture {
  const hit = textureCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  const img = new Image();
  img.onload = () => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    tex.needsUpdate = true;
    onTextureReady?.();
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return tex;
}

/** Kaldes når en tekstur er færdigindlæst, så scenen kan tegnes igen. */
export let onTextureReady: (() => void) | null = null;
export function setTextureReadyCallback(cb: (() => void) | null) {
  onTextureReady = cb;
}

let glowTex: THREE.Texture | null = null;
/** Gul glorie til tændte lamper. */
export function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,240,160,1)');
  gr.addColorStop(0.35, 'rgba(255,210,60,0.75)');
  gr.addColorStop(1, 'rgba(255,200,0,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

export function symbolTexture(symbolId: string, color: string): THREE.Texture {
  return svgTexture(`sym:${symbolId}:${color}`, symbolSvgString(symbolId, color, 128), 128);
}

export function textTexture(lines: string[], opts: { bold?: boolean; color?: string } = {}): { tex: THREE.Texture; aspect: number } {
  const key = `txt:${lines.join('\n')}:${opts.bold}:${opts.color}`;
  const fontPx = 48;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = `${opts.bold ? 700 : 500} ${fontPx}px Arial, Helvetica, sans-serif`;
  const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width), 10) + 24);
  const h = Math.ceil(lines.length * fontPx * 1.25 + 16);
  const hit = textureCache.get(key);
  if (hit) return { tex: hit, aspect: w / h };
  canvas.width = w;
  canvas.height = h;
  const c2 = canvas.getContext('2d')!;
  c2.fillStyle = 'rgba(255,255,255,0.82)';
  c2.beginPath();
  c2.roundRect(0, 0, w, h, 14);
  c2.fill();
  c2.fillStyle = opts.color ?? '#1b1d21';
  c2.textAlign = 'center';
  c2.textBaseline = 'middle';
  lines.forEach((l, i) => {
    c2.font = `${i === 0 && opts.bold ? 700 : 500} ${i === 0 ? fontPx : fontPx * 0.75}px Arial, Helvetica, sans-serif`;
    c2.fillText(l, w / 2, 8 + fontPx * 1.25 * (i + 0.5));
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return { tex, aspect: w / h };
}

// --- Byggeklodser ---------------------------------------------------------------

/** Kantlinjer skal ikke kunne rammes ved klik (linjer har en stor standard-tolerance). */
function edgeLines(geo: THREE.BufferGeometry, mat: THREE.LineBasicMaterial, thresholdAngle?: number): THREE.LineSegments {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, thresholdAngle), mat);
  l.raycast = () => {};
  return l;
}

function tag(obj: THREE.Object3D, pick: PickInfo) {
  obj.traverse((o) => {
    o.userData.pick = pick;
  });
  return obj;
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = (m as any).material as THREE.Material | THREE.Material[] | undefined;
    // Delte materialer (Materials) markeres ikke som "owned" og bortskaffes ikke her.
    if (mat && !Array.isArray(mat) && mat.userData.owned) mat.dispose();
  });
}
export { disposeObject };

/** Væg som kasser, der springer døre og vinduer over. */
/** Klip et polygon (lokale u/v-koordinater) til u0 ≤ u ≤ u1. */
function clipU(poly: { u: number; v: number }[], u0: number, u1: number) {
  const clip = (pts: { u: number; v: number }[], keep: (p: { u: number; v: number }) => boolean, edge: number) => {
    const out: { u: number; v: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const pin = keep(p);
      const qin = keep(q);
      if (pin) out.push(p);
      if (pin !== qin) {
        const t = (edge - p.u) / (q.u - p.u);
        out.push({ u: edge, v: p.v + (q.v - p.v) * t });
      }
    }
    return out;
  };
  let r = poly;
  if (Number.isFinite(u0)) r = clip(r, (p) => p.u >= u0, u0);
  if (r.length && Number.isFinite(u1)) r = clip(r, (p) => p.u <= u1, u1);
  return r;
}

/**
 * Væg som prismer (med geringssamlinger fra vægpolygonet), der springer døre og vinduer over.
 * `footprint` er vægpolygonet i planen (fra wallPolygons); mangler det, bruges et rektangel.
 */
export function buildWall(
  w: Wall,
  openings: Opening[],
  settings: ProjectSettings,
  elev: number,
  mats: Materials,
  sheetId: string,
  footprint?: Point[],
): THREE.Object3D {
  const g = new THREE.Group();
  const { length, dir, normal } = wallFrame(w);
  const t = w.thicknessMm;
  const H = wallHeight(w, settings);
  const angle = Math.atan2(dir.y, dir.x);
  const toLocal = (p: Point) => ({ u: (p.x - w.a.x) * dir.x + (p.y - w.a.y) * dir.y, v: (p.x - w.a.x) * normal.x + (p.y - w.a.y) * normal.y });
  const local = footprint && footprint.length >= 3
    ? footprint.map(toLocal)
    : [
        { u: 0, v: t / 2 },
        { u: length, v: t / 2 },
        { u: length, v: -t / 2 },
        { u: 0, v: -t / 2 },
      ];
  const cuts = openings
    .map((o) => ({ o, u0: o.offsetMm - o.widthMm / 2, u1: o.offsetMm + o.widthMm / 2, h0: openingSill(o), h1: Math.min(H, openingSill(o) + openingHeight(o)) }))
    .sort((a, b) => a.u0 - b.u0);
  const pieces: { u0: number; u1: number; h0: number; h1: number }[] = [];
  let u = -Infinity;
  for (const c of cuts) {
    if (c.u0 > u) pieces.push({ u0: u, u1: c.u0, h0: 0, h1: H });
    if (c.h0 > 0) pieces.push({ u0: c.u0, u1: c.u1, h0: 0, h1: c.h0 });
    if (c.h1 < H) pieces.push({ u0: c.u0, u1: c.u1, h0: c.h1, h1: H });
    u = Math.max(u, c.u1);
  }
  pieces.push({ u0: u, u1: Infinity, h0: 0, h1: H });
  const geoms: THREE.BufferGeometry[] = [];
  for (const b of pieces) {
    if (b.h1 - b.h0 < 0.5) continue;
    const poly = clipU(local, b.u0, b.u1);
    if (poly.length < 3) continue;
    let area = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      area += p.u * q.v - q.u * p.v;
    }
    if (Math.abs(area) < 1) continue;
    const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.u * M, -p.v * M)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: (b.h1 - b.h0) * M, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, b.h0 * M, 0);
    geoms.push(geo.index ? geo.toNonIndexed() : geo);
    if (geo.index) geo.dispose();
  }
  if (geoms.length) {
    const merged = mergeGeometries(geoms, false)!;
    geoms.forEach((x) => x.dispose());
    merged.computeVertexNormals();
    const mesh = new THREE.Mesh(merged, mats.wall[w.kind] ?? mats.wall.indervæg);
    mesh.userData.baseMaterial = mesh.material;
    const edges = edgeLines(merged, mats.edges, 30);
    g.add(mesh, edges);
  }
  // Glas i vinduer
  for (const c of cuts) {
    if (c.o.kind !== 'vindue') continue;
    const geo = new THREE.PlaneGeometry((c.u1 - c.u0) * M, (c.h1 - c.h0) * M);
    geo.translate(((c.u0 + c.u1) / 2) * M, ((c.h0 + c.h1) / 2) * M, 0);
    const glass = new THREE.Mesh(geo, mats.glass);
    glass.renderOrder = 2;
    g.add(glass);
  }
  g.position.set(w.a.x * M, elev * M, w.a.y * M);
  g.rotation.y = -angle;
  return tag(g, { kind: 'wall', id: w.id, sheetId });
}

export function buildRoom(r: Room, elev: number, sheetId: string, labels: boolean): THREE.Object3D {
  const g = new THREE.Group();
  if (r.points.length < 3) return g;
  const shape = new THREE.Shape(r.points.map((p) => new THREE.Vector2(p.x * M, p.y * M)));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: ROOM_FILL[r.type] ?? ROOM_FILL.almindeligt, side: THREE.DoubleSide, roughness: 1 });
  mat.userData.owned = true;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 1;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = elev * M + 0.002;
  mesh.userData.baseMaterial = mat;
  g.add(mesh);
  if (labels) {
    const c = polygonCentroid(r.points);
    const { tex, aspect } = textTexture([r.name, `${formatNumber(polygonArea(r.points) / 1e6, 1)} m²`], { bold: true });
    const smat = new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true });
    smat.userData.owned = true;
    const sprite = new THREE.Sprite(smat);
    const h = 0.42;
    sprite.scale.set(h * aspect, h, 1);
    sprite.position.set(c.x * M, elev * M + 0.05, c.y * M);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = 5;
    sprite.userData.label = true;
    g.add(sprite);
  }
  return tag(g, { kind: 'room', id: r.id, sheetId });
}

/** Komponentens fysiske dele i 3D: model (eller 'member' = tegnes af en anden i samme ramme). */
export type DeviceAssembly3D = { layout: FrontLayout; problem: boolean; offsetX: number; offsetY: number } | 'member' | null;

export function buildDevice(
  d: Device,
  settings: ProjectSettings,
  elev: number,
  color: string,
  mats: Materials,
  sheetId: string,
  asm: DeviceAssembly3D = null,
  inFurniture = false,
  lit = false,
): THREE.Object3D {
  const g = new THREE.Group();
  const sym = getSymbol(d.symbolId);
  const h = deviceHeight(d, settings);
  const mount = deviceMountPoint(d, settings);
  const base = to3(mount, h, elev);
  let iconPos: THREE.Vector3;
  let iconScale = 0.3;
  if (sym.wallMounted && asm) {
    // Rigtige dele: underlag, ramme og indsatser
    const into = deviceIntoWall(d);
    const out = new THREE.Vector3(-into.x, 0, -into.y);
    if (asm !== 'member') {
      const model = buildAssembly3D(asm.layout, asm.problem);
      const right = new THREE.Vector3(0, 1, 0).cross(out).normalize();
      model.position.copy(base).addScaledVector(right, asm.offsetX * M).add(new THREE.Vector3(0, asm.offsetY * M, 0));
      model.lookAt(model.position.clone().add(out));
      g.add(model);
    }
    // Ikonet svæver over komponenten, så det ikke dækker den.
    const top = asm !== 'member' ? (asm.layout.h / 2 + asm.offsetY) * M : 0.045;
    iconPos = base.clone().addScaledVector(out, 0.03).add(new THREE.Vector3(0, top + 0.1, 0));
    iconScale = 0.16;
  } else if (sym.wallMounted) {
    const into = deviceIntoWall(d);
    const out = new THREE.Vector3(-into.x, 0, -into.y);
    const big = d.symbolId.startsWith('tavle') || d.symbolId === 'maaler';
    const size = big ? [0.6, 0.8, 0.12] : d.symbolId === 'varmepanel' ? [1.0, 0.5, 0.08] : [0.086, 0.086, 0.016];
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const plate = new THREE.Mesh(geo, mats.plate);
    plate.userData.baseMaterial = mats.plate;
    plate.position.copy(base).addScaledVector(out, size[2] / 2);
    plate.lookAt(plate.position.clone().add(out));
    const edges = edgeLines(geo, mats.edges);
    edges.position.copy(plate.position);
    edges.quaternion.copy(plate.quaternion);
    g.add(plate, edges);
    iconPos = base.clone().addScaledVector(out, size[2] + 0.11);
  } else if (inFurniture && !d.furniturePlace) {
    // Hvidevare i et skab: skabet viser den; kun ikonet
    iconPos = base.clone().add(new THREE.Vector3(0, 0.12, 0));
    iconScale = 0.2;
  } else if (d.furniturePlace === 'under-overskab') {
    // Lys under overskabet: fladt armatur på undersiden
    const geo = new THREE.BoxGeometry(0.5, 0.012, 0.05);
    const body = new THREE.Mesh(geo, mats.plate);
    body.userData.baseMaterial = mats.plate;
    body.position.copy(base).add(new THREE.Vector3(0, -0.006, 0));
    g.add(body);
    iconPos = base.clone().add(new THREE.Vector3(0, -0.14, 0));
    iconScale = 0.18;
  } else if (d.roofMount === 'underflange' || d.roofMount === 'overflange' || d.furniturePlace) {
    // Dåse på siden af et spær i loftrummet (eller på/i et skab)
    const geo = new THREE.BoxGeometry(0.085, 0.085, 0.05);
    const body = new THREE.Mesh(geo, mats.plate);
    body.userData.baseMaterial = mats.plate;
    body.position.copy(base);
    const edges = edgeLines(geo, mats.edges);
    edges.position.copy(body.position);
    g.add(body, edges);
    iconPos = base.clone().add(new THREE.Vector3(0, 0.16, 0));
    iconScale = 0.18;
  } else {
    // Loft eller udhæng: sidder på undersiden af fladen
    const atCeiling = h >= settings.ceilingHeightMm - 50 || d.roofMount === 'udhæng';
    const geo = atCeiling ? new THREE.CylinderGeometry(0.09, 0.09, 0.03, 24) : new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const body = new THREE.Mesh(geo, mats.plate);
    body.userData.baseMaterial = mats.plate;
    body.position.copy(base).add(new THREE.Vector3(0, atCeiling ? -0.015 : 0.15, 0));
    const edges = edgeLines(geo, mats.edges);
    edges.position.copy(body.position);
    g.add(body, edges);
    iconPos = base.clone().add(new THREE.Vector3(0, atCeiling ? -0.2 : 0.45, 0));
    if (d.roofMount === 'udhæng') iconScale = 0.2;
  }
  if (lit) {
    // Simuleret strøm: lampen lyser
    const gm = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    gm.userData.owned = true;
    const glow = new THREE.Sprite(gm);
    glow.scale.set(0.7, 0.7, 1);
    glow.position.copy(base);
    glow.renderOrder = 7;
    glow.raycast = () => {};
    g.add(glow);
  }
  const smat = new THREE.SpriteMaterial({ map: symbolTexture(d.symbolId, color), transparent: true, depthTest: true });
  smat.userData.owned = true;
  const sprite = new THREE.Sprite(smat);
  sprite.scale.set(iconScale, iconScale, 1);
  sprite.position.copy(iconPos);
  sprite.renderOrder = 4;
  sprite.userData.icon = true;
  g.add(sprite);
  return tag(g, { kind: 'device', id: d.id, sheetId });
}

/** Kablets 3D-forløb: lodret fra symbolet op/ned til føringshøjden, vandret langs tegningen, lodret ned/op til næste symbol. */
export function cablePath3D(c: Cable, sheet: Sheet, settings: ProjectSettings, elev: number): THREE.Vector3[] {
  if (c.points.length < 2) return [];
  const route = cableRouteHeight(c, settings, sheet);
  const from = c.fromDeviceId ? sheet.devices.find((d) => d.id === c.fromDeviceId) : undefined;
  const to = c.toDeviceId ? sheet.devices.find((d) => d.id === c.toDeviceId) : undefined;
  const pts: THREE.Vector3[] = [];
  const first = from ? deviceMountPoint(from, settings) : c.points[0];
  const last = to ? deviceMountPoint(to, settings) : c.points[c.points.length - 1];
  const g = sheet.roof ? roofGeom(sheet, settings) : null;
  if (g) {
    // Under taget: kablet følger spærenes underside ud over muren og i udhænget.
    const plan: Point[] = [first, ...c.points.slice(1, -1), last];
    const run = roofCableRun(g, plan, route);
    if (from) pts.push(to3(first, deviceHeight(from, settings), elev));
    for (const q of run) pts.push(to3(q.p, q.h, elev));
    if (to) pts.push(to3(last, deviceHeight(to, settings), elev));
    return pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]) > 1e-8);
  }
  if (from) pts.push(to3(first, deviceHeight(from, settings), elev));
  pts.push(to3(first, route, elev));
  for (let i = 1; i < c.points.length - 1; i++) pts.push(to3(c.points[i], route, elev));
  pts.push(to3(last, route, elev));
  if (to) pts.push(to3(last, deviceHeight(to, settings), elev));
  // Fjern dubletter
  return pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]) > 1e-8);
}

export function buildCable(c: Cable, sheet: Sheet, settings: ProjectSettings, elev: number, color: string, sheetId: string): THREE.Object3D {
  const g = new THREE.Group();
  const pts = cablePath3D(c, sheet, settings, elev);
  if (pts.length < 2) return g;
  const r = c.spec.kind === 'stærkstrøm' ? 0.011 : 0.008;
  const geoms: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = a.distanceTo(b);
    const cyl = new THREE.CylinderGeometry(r, r, len, 10, 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
    cyl.applyQuaternion(q);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    cyl.translate(mid.x, mid.y, mid.z);
    geoms.push(cyl);
  }
  for (const p of pts) {
    const s = new THREE.SphereGeometry(r, 10, 8);
    s.translate(p.x, p.y, p.z);
    geoms.push(s);
  }
  const merged = mergeGeometries(geoms.map((x) => x.toNonIndexed()), false)!;
  geoms.forEach((x) => x.dispose());
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 });
  mat.userData.owned = true;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.userData.baseMaterial = mat;
  mesh.userData.baseColor = new THREE.Color(color);
  mesh.renderOrder = 3;
  g.add(mesh);
  return tag(g, { kind: 'cable', id: c.id, sheetId });
}

/** Område 1 og 2 i baderum som gennemsigtige rumfang (DS/HD 60364-7-701). */
export function buildBathZone(zone1: Point[][], zone2: Point[][] | null, heightMm: number, elev: number): THREE.Object3D {
  const g = new THREE.Group();
  const prism = (rings: Point[][], color: string, opacity: number) => {
    const shapes = ringsToShapes(rings).map((sh) => {
      const shape = new THREE.Shape(sh.outer.map((p) => new THREE.Vector2(p.x * M, -p.y * M)));
      for (const h of sh.holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x * M, -p.y * M))));
      return shape;
    });
    if (!shapes.length) return;
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: heightMm * M, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    mat.userData.owned = true;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = elev * M;
    mesh.renderOrder = 6;
    mesh.raycast = () => {};
    g.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
    (edges.material as THREE.Material).userData.owned = true;
    edges.position.y = elev * M;
    edges.raycast = () => {};
    g.add(edges);
  };
  if (zone2) prism(zone2, '#3d8fd6', 0.07);
  prism(zone1, '#2370b5', 0.16);
  return g;
}
