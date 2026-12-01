/**
 * Saddeltag med gitterspær i 3D (meter, y op, plan-y → z).
 * Spær, tagflade, gavltrekanter, rem, sternbræt og udhængsbeklædning.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COVERING_THICKNESS, fromLocal, SOFFIT_BOARD_MM, zT, zU, type RoofGeom } from '../roof/geometry';

const M = 0.001;

export const COVERING_COLOR: Record<RoofGeom['roof']['covering'], string> = {
  tegl: '#b5553c',
  betontagsten: '#5b5f66',
  fibercement: '#8d9196',
  tagpap: '#2f3237',
  stål: '#3c4248',
};

export interface Roof3DOptions {
  covering: 'vis' | 'gennemsigtig' | 'skjul';
  /** Vis gitterspærene. */
  trusses: boolean;
  /** Vis gavle, rem, sternbræt, vindskeder og udhængsbeklædning. */
  trim: boolean;
  /** Vægmateriale (deles med væggene, så røntgen også gælder gavlene). */
  wallMaterial: THREE.Material;
}

function mat(color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
  m.userData.owned = true;
  return m;
}

export function buildRoof3D(g: RoofGeom, elev: number, opt: Roof3DOptions): THREE.Group {
  const group = new THREE.Group();
  const r = g.roof;
  /** 3D-punkt ud fra (a, c) og højde over gulv (mm). */
  const P = (a: number, c: number, h: number) => {
    const p = fromLocal(g, a, c);
    return new THREE.Vector3(p.x * M, (elev + h) * M, p.y * M);
  };
  const aDir = (() => {
    const p = fromLocal(g, 1, 0);
    const q = fromLocal(g, 0, 0);
    return new THREE.Vector3(p.x - q.x, 0, p.y - q.y).normalize();
  })();
  /** Bjælke mellem to midtpunkter; tværsnit w (langs kippen) × h (i spærets plan). */
  const member = (p1: THREE.Vector3, p2: THREE.Vector3, w: number, h: number): THREE.BufferGeometry => {
    const dir = p2.clone().sub(p1);
    const len = dir.length();
    dir.normalize();
    const geo = new THREE.BoxGeometry(len, h * M, w * M);
    const z = aDir.clone();
    const y = z.clone().cross(dir).normalize();
    const zz = dir.clone().cross(y).normalize();
    const m4 = new THREE.Matrix4().makeBasis(dir, y, zz);
    m4.setPosition(p1.clone().add(p2).multiplyScalar(0.5));
    geo.applyMatrix4(m4);
    return geo.index ? geo.toNonIndexed() : geo;
  };
  /** Kasse ud fra lokale grænser (a, c, højde). */
  const block = (a0: number, a1: number, c0: number, c1: number, h0: number, h1: number): THREE.BufferGeometry => {
    const p = P((a0 + a1) / 2, (c0 + c1) / 2, (h0 + h1) / 2);
    const sa = Math.abs(a1 - a0) * M;
    const sc = Math.abs(c1 - c0) * M;
    const geo = g.axis === 'x' ? new THREE.BoxGeometry(sa, Math.abs(h1 - h0) * M, sc) : new THREE.BoxGeometry(sc, Math.abs(h1 - h0) * M, sa);
    geo.translate(p.x, p.y, p.z);
    return geo.index ? geo.toNonIndexed() : geo;
  };
  /** Prisme: polygon i (c, højde) trukket ud langs kippen fra aStart til aEnd. */
  const prism = (poly: [number, number][], aStart: number, aEnd: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape(poly.map(([c, h]) => new THREE.Vector2(c * M, h * M)));
    const depth = (aEnd - aStart) * M;
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    const ex = g.axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const ey = new THREE.Vector3(0, 1, 0);
    const ez = ex.clone().cross(ey);
    const m4 = new THREE.Matrix4().makeBasis(ex, ey, ez);
    // ez peger enten langs +a eller -a; start i den ende, der passer.
    const plus = ez.dot(aDir) > 0;
    // c og højde ligger allerede i formen; kun a-koordinaten og gulvkoten flyttes.
    const origin = P(plus ? aStart : aEnd, 0, 0);
    if (g.axis === 'x') m4.setPosition(origin.x, elev * M, 0);
    else m4.setPosition(0, elev * M, origin.z);
    geo.applyMatrix4(m4);
    return geo.index ? geo.toNonIndexed() : geo;
  };
  const merge = (geos: THREE.BufferGeometry[], material: THREE.Material, name: string) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false)!;
    geos.forEach((x) => x.dispose());
    merged.computeVertexNormals();
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  const mid = (g.c0 + g.c1) / 2;
  const W = g.W;
  const topC = (u: number) => zU(g, u) + g.topV / 2;
  const bottomC = g.Hb + r.bottomChordMm / 2;

  // --- Gitterspær (W-spær) ---
  const wood: THREE.BufferGeometry[] = [];
  const webH = Math.min(95, r.topChordMm);
  for (const a of opt.trusses ? g.trusses : []) {
    wood.push(member(P(a, g.c0, bottomC), P(a, g.c1, bottomC), r.chordWidthMm, r.bottomChordMm));
    wood.push(member(P(a, g.c0 - g.e, topC(-g.e)), P(a, mid, topC(W / 2)), r.chordWidthMm, r.topChordMm));
    wood.push(member(P(a, g.c1 + g.e, topC(-g.e)), P(a, mid, topC(W / 2)), r.chordWidthMm, r.topChordMm));
    const b1 = P(a, g.c0 + W / 3, bottomC);
    const b2 = P(a, g.c0 + (2 * W) / 3, bottomC);
    const t1 = P(a, g.c0 + W / 4, topC(W / 4));
    const t2 = P(a, g.c0 + (3 * W) / 4, topC(W / 4));
    const tr = P(a, mid, zU(g, W / 2));
    wood.push(member(t1, b1, r.chordWidthMm, webH), member(b1, tr, r.chordWidthMm, webH), member(tr, b2, r.chordWidthMm, webH), member(b2, t2, r.chordWidthMm, webH));
  }
  const woodMesh = merge(wood, mat('#d8b98a', { roughness: 0.9 }), 'spær');
  if (woodMesh) woodMesh.userData.roofPart = 'spær';

  // --- Rem på langvæggene og gavltrekanter (vægmateriale) ---
  const walls: THREE.BufferGeometry[] = [];
  if (opt.trim && g.Hb > g.wallTop + 1) {
    walls.push(block(g.a0, g.a1, g.c0, g.c0 + g.tE, g.wallTop, g.Hb), block(g.a0, g.a1, g.c1 - g.tE, g.c1, g.wallTop, g.Hb));
  }
  const gable: [number, number][] = [
    [g.c0, g.wallTop],
    [g.c1, g.wallTop],
    [g.c1, zT(g, 0)],
    [mid, zT(g, W / 2)],
    [g.c0, zT(g, 0)],
  ];
  if (opt.trim) walls.push(prism(gable, g.a0, g.a0 + g.tE), prism(gable, g.a1 - g.tE, g.a1));
  merge(walls, opt.wallMaterial, 'gavle');

  // --- Sternbræt, udhængsbeklædning og vindskeder ---
  const trim: THREE.BufferGeometry[] = [];
  const A0 = g.a0 - g.g;
  const A1 = g.a1 + g.g;
  const fasciaT = 22;
  for (const side of opt.trim ? ([-1, 1] as const) : []) {
    const cOut = side < 0 ? g.c0 - g.e : g.c1 + g.e;
    const cWall = side < 0 ? g.c0 : g.c1;
    // Sternbræt
    trim.push(block(A0, A1, cOut - (side < 0 ? fasciaT : 0), cOut + (side > 0 ? fasciaT : 0), g.zSoffit - 20, zT(g, -g.e)));
    // Beklædning
    if (r.soffit === 'vandret') {
      trim.push(block(A0, A1, Math.min(cOut, cWall), Math.max(cOut, cWall), g.zSoffit, g.zSoffit + SOFFIT_BOARD_MM));
    } else if (r.soffit === 'skrå') {
      const midA = (A0 + A1) / 2;
      trim.push(member(P(midA, cOut, zU(g, -g.e) - SOFFIT_BOARD_MM / 2), P(midA, cWall, zU(g, 0) - SOFFIT_BOARD_MM / 2), A1 - A0, SOFFIT_BOARD_MM));
    }
  }
  // Gavludhæng: vindskeder langs tagfladen og beklædning under (følger hældningen).
  if (opt.trim && g.g > 0) {
    for (const aEdge of [A0, A1]) {
      for (const side of [-1, 1] as const) {
        const cOut = side < 0 ? g.c0 - g.e : g.c1 + g.e;
        trim.push(member(P(aEdge, cOut, zT(g, -g.e) - 75), P(aEdge, mid, zT(g, W / 2) - 75), fasciaT, 150));
        const aIn = aEdge === A0 ? g.a0 : g.a1;
        const aMid = (aEdge + aIn) / 2;
        trim.push(member(P(aMid, cOut, zU(g, -g.e) - SOFFIT_BOARD_MM / 2), P(aMid, mid, zU(g, W / 2) - SOFFIT_BOARD_MM / 2), Math.abs(aIn - aEdge), SOFFIT_BOARD_MM));
      }
    }
  }
  merge(trim, mat('#f3f1ec', { roughness: 0.7 }), 'udhæng');

  // --- Tagdækning ---
  if (opt.covering !== 'skjul') {
    const T = COVERING_THICKNESS[r.covering];
    const see = opt.covering === 'gennemsigtig';
    const cm = mat(COVERING_COLOR[r.covering], see ? { transparent: true, opacity: 0.28, depthWrite: false } : {});
    const cov: THREE.BufferGeometry[] = [];
    const midA = (A0 + A1) / 2;
    const off = T / 2 / g.cos;
    for (const side of [-1, 1] as const) {
      const cOut = side < 0 ? g.c0 - g.e : g.c1 + g.e;
      cov.push(member(P(midA, cOut, zT(g, -g.e) + off), P(midA, mid, zT(g, W / 2) + off), A1 - A0, T));
    }
    const mesh = merge(cov, cm, 'tagflade');
    if (mesh) mesh.renderOrder = see ? 3 : 0;
  }
  return group;
}
