/** Inventar i 3D: sokkel, korpus, fronter, bordplade, vask, kogeplade og hvidevarer (meter, y op). */
import * as THREE from 'three';
import { isHanging, runFrame, worktopTop } from '../furniture/geometry';
import type { FurnitureContent, FurnitureRun } from '../model/types';

const M = 0.001;

function mat(color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
  m.userData.owned = true;
  m.userData.baseEmissive = '#' + m.emissive.getHexString();
  return m;
}

export function buildFurniture3D(run: FurnitureRun, elev: number, sheetId: string): THREE.Group {
  const g = new THREE.Group();
  const f = runFrame(run);
  const angle = Math.atan2(f.u.y, f.u.x);
  const front = mat('#f4f3ef', { roughness: 0.4 });
  const carcass = mat('#e4e0d8', { roughness: 0.8 });
  const plinth = mat('#3a3d42', { roughness: 0.9 });
  const top = mat('#b08a5e', { roughness: 0.55 });
  const glass = mat('#1f2328', { roughness: 0.15, metalness: 0.3 });
  const metal = mat('#b9bec4', { roughness: 0.3, metalness: 0.7 });
  const mirror = mat('#cfdbe6', { roughness: 0.05, metalness: 0.85 });
  /** Kasse ud fra lokale grænser: s langs rækken, d i dybden, h højde over gulv (mm). */
  const box = (s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, m: THREE.Material) => {
    const w = Math.max(1, s1 - s0);
    const dd = Math.max(1, d1 - d0);
    const hh = Math.max(1, h1 - h0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * M, hh * M, dd * M), m);
    const sm = (s0 + s1) / 2;
    const dm = (d0 + d1) / 2;
    mesh.position.set((run.x + f.u.x * sm + f.n.x * dm) * M, (elev + (h0 + h1) / 2) * M, (run.y + f.u.y * sm + f.n.y * dm) * M);
    mesh.rotation.y = -angle;
    mesh.userData.baseMaterial = m;
    g.add(mesh);
    return mesh;
  };
  const cyl = (s: number, d: number, h: number, r: number, len: number, m: THREE.Material, vertical = true) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * M, r * M, len * M, 24), m);
    mesh.position.set((run.x + f.u.x * s + f.n.x * d) * M, (elev + h) * M, (run.y + f.u.y * s + f.n.y * d) * M);
    if (!vertical) {
      // Akse ud af fronten (dybderetningen)
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(f.n.x, 0, f.n.y).normalize());
    }
    g.add(mesh);
    return mesh;
  };
  const D = run.depthMm;
  const hanging = isHanging(run);
  const bottom = run.bottomMm;
  const topH = run.topMm;
  const FR = 19; // fronttykkelse
  const gap = 3;
  // Sokkel (tilbagetrukket) for stående skabe
  if (!hanging && bottom > 20 && run.kind !== 'fri') box(0, f.length, 0, D - 60, 0, bottom, plinth);
  run.modules.forEach((m, i) => {
    const s0 = f.starts[i];
    const s1 = s0 + m.widthMm;
    if (m.content === 'pasliste') {
      box(s0, s1, 0, D, bottom, topH, front);
      return;
    }
    // Korpus
    box(s0 + 1, s1 - 1, 0, D - FR, bottom, topH, carcass);
    const fr = (h0: number, h1: number, mm: THREE.Material = front, handle = true) => {
      box(s0 + gap, s1 - gap, D - FR, D, h0 + gap, h1 - gap, mm);
      if (handle && mm === front) box((s0 + s1) / 2 - Math.min(80, (s1 - s0) / 4), (s0 + s1) / 2 + Math.min(80, (s1 - s0) / 4), D, D + 22, h1 - 45, h1 - 33, metal);
    };
    frontsFor(m.content, bottom, topH, run, fr, (h0, h1) => fr(h0, h1, glass, false), (hc) => cyl((s0 + s1) / 2, D + 5, hc, Math.min(s1 - s0, topH - bottom) * 0.28, 12, glass, false));
  });
  // Bordplade, vask og kogeplade
  if ((run.worktopMm ?? 0) > 0 && (run.kind === 'underskab' || run.kind === 'oe' || run.kind === 'vaskeskab')) {
    const wt = worktopTop(run);
    box(0, f.length, run.kind === 'oe' ? -20 : 0, D + 25, topH, wt, top);
    run.modules.forEach((m, i) => {
      const s0 = f.starts[i];
      const s1 = s0 + m.widthMm;
      const sm = (s0 + s1) / 2;
      if (m.content === 'vask') {
        const w = Math.min(m.widthMm - 140, 520);
        box(sm - w / 2, sm + w / 2, 90, D - 110, wt - 2, wt + 4, metal);
        box(sm - w / 2 + 20, sm + w / 2 - 20, 110, D - 130, wt - 1, wt + 5, mat('#8e959c', { roughness: 0.25, metalness: 0.6 }));
        cyl(sm, 55, wt + 150, 14, 300, metal);
      } else if (m.content === 'kogeplade') {
        const w = Math.min(m.widthMm - 40, 580);
        box(sm - w / 2, sm + w / 2, 30, Math.min(D - 30, 550), wt, wt + 6, glass);
        for (const [ds, dd] of [
          [-0.25, 0.3],
          [0.25, 0.3],
          [-0.25, 0.7],
          [0.25, 0.7],
        ]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(70 * M, 4 * M, 6, 32), mat('#c0392b', { emissive: '#5a1008', roughness: 0.6 }));
          ring.rotation.x = Math.PI / 2;
          const s = sm + ds * w;
          const d = 30 + dd * (Math.min(D - 30, 550) - 30);
          ring.position.set((run.x + f.u.x * s + f.n.x * d) * M, (elev + wt + 7) * M, (run.y + f.u.y * s + f.n.y * d) * M);
          g.add(ring);
        }
      }
    });
  }
  if (run.kind === 'spejlskab') {
    // Spejlfronter
    run.modules.forEach((m, i) => {
      const s0 = f.starts[i];
      box(s0 + gap, s0 + m.widthMm - gap, D - 4, D + 2, bottom + gap, topH - gap, mirror);
    });
  }
  const pick = { kind: 'furniture', id: run.id, sheetId };
  g.traverse((o) => (o.userData.pick = pick));
  return g;
}

/** Fronter efter indhold: skuffer, låger, hvidevarer. */
function frontsFor(
  c: FurnitureContent,
  bottom: number,
  top: number,
  run: FurnitureRun,
  fr: (h0: number, h1: number) => void,
  glassFr: (h0: number, h1: number) => void,
  porthole: (hc: number) => void,
) {
  const H = top - bottom;
  switch (c) {
    case 'skuffer': {
      const n = H > 600 ? 3 : 2;
      for (let k = 0; k < n; k++) fr(bottom + (H * k) / n, bottom + (H * (k + 1)) / n);
      break;
    }
    case 'ovn': {
      if (run.kind === 'hoejskab') {
        const o0 = bottom + 700;
        fr(bottom, o0);
        glassFr(o0, o0 + 600);
        fr(o0 + 600, top);
      } else {
        glassFr(bottom + 150, top);
        fr(bottom, bottom + 150);
      }
      break;
    }
    case 'mikro': {
      if (run.kind === 'hoejskab') {
        const o0 = bottom + 1350;
        fr(bottom, o0);
        glassFr(o0, o0 + 400);
        fr(o0 + 400, top);
      } else glassFr(bottom, top);
      break;
    }
    case 'køleskab':
    case 'fryser': {
      if (run.kind === 'hoejskab' && H > 1600) {
        fr(bottom, bottom + 1750);
        fr(bottom + 1750, top);
      } else fr(bottom, top);
      break;
    }
    case 'vaskemaskine':
    case 'tørretumbler':
      fr(bottom, top);
      porthole(bottom + H * 0.45);
      break;
    case 'emhætte':
      fr(bottom + 120, top);
      glassFr(bottom, bottom + 120);
      break;
    case 'åben':
      break;
    default:
      fr(bottom, top);
  }
}
