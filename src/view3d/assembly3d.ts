/**
 * 3D-model af en komponent: underlag, ramme og indsatser (meter).
 * Lokalt koordinatsystem: x til højre (set forfra), y op, z ud fra væggen. Origo = væggens overflade, midt på.
 */
import * as THREE from 'three';
import type { FrontLayout, Slot } from '../assembly/front';

const M = 0.001;

function mat(color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
  m.userData.owned = true;
  return m;
}

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * M, h * M, d * M), m);
  mesh.position.set(x * M, y * M, z * M);
  return mesh;
}

function cyl(r: number, d: number, m: THREE.Material, x: number, y: number, z: number, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * M, r * M, d * M, seg), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x * M, y * M, z * M);
  return mesh;
}

/** Indsatsens forside: stikkontakt, afbryder, lysdæmper osv. */
function face(g: THREE.Group, s: Slot, cx: number, cy: number, zf: number, white: THREE.Material, dark: THREE.Material, metal: THREE.Material) {
  const m = Math.min(s.w, s.h);
  switch (s.face) {
    case 'stik':
    case 'stik-jord':
    case 'stik-usb':
    case 'shaver': {
      const recess = mat('#e6e7e9');
      g.add(cyl(m * 0.38, 1.2, recess, cx, cy + (s.face === 'stik-usb' ? 4 : 0), zf + 0.4, 32));
      const dy = s.face === 'stik-usb' ? 4 : 0;
      g.add(cyl(2.3, 1.6, dark, cx - 9.5, cy + dy, zf + 0.9, 12), cyl(2.3, 1.6, dark, cx + 9.5, cy + dy, zf + 0.9, 12));
      if (s.face === 'stik-jord' || s.face === 'stik-usb') g.add(cyl(2, 1.6, dark, cx, cy + dy - 9, zf + 0.9, 12));
      if (s.face === 'stik-usb') g.add(box(7, 2.6, 1.2, dark, cx - 7, cy - m * 0.38, zf + 0.6), box(7, 2.6, 1.2, dark, cx + 7, cy - m * 0.38, zf + 0.6));
      break;
    }
    case 'stik-ip44': {
      g.add(cyl(m * 0.36, 1.2, mat('#d9dbde'), cx, cy, zf + 0.4, 32));
      const lid = mat('#c9ced6', { transparent: true, opacity: 0.55 });
      g.add(box(s.w - 3, s.h - 3, 10, lid, cx, cy, zf + 6));
      break;
    }
    case 'afbryder':
    case 'tryk': {
      if (s.covered) {
        const rocker = box(s.w - 4, s.h - 4, 5, white, cx, cy, zf + 2.5);
        rocker.rotation.x = 0.06;
        g.add(rocker);
        if (s.face === 'tryk') g.add(box(5, 5, 1, mat('#9ca3af'), cx, cy, zf + 5.3));
      } else g.add(box(Math.min(12, s.w - 6), Math.min(18, s.h - 6), 6, metal, cx, cy, zf + 3));
      break;
    }
    case 'dæmper': {
      if (s.covered) g.add(cyl(m * 0.3, 12, white, cx, cy, zf + 6, 32));
      else g.add(cyl(3, 12, metal, cx, cy, zf + 6, 12));
      break;
    }
    case 'data':
      g.add(box(12, 10, 2, dark, cx, cy, zf + 0.6));
      break;
    case 'antenne':
      g.add(cyl(4.5, 4, metal, cx - 8, cy, zf + 2, 16), cyl(4.5, 4, metal, cx + 8, cy, zf + 2, 16));
      break;
    default:
      break;
  }
}

/**
 * Byg modellen. `problem` farver den rød (fx indsats uden ramme).
 * `boxOnly` = komponenten er med i en fælles ramme, som en anden komponent tegner.
 */
export function buildAssembly3D(f: FrontLayout, problem: boolean): THREE.Group {
  const g = new THREE.Group();
  const d = f.dims;
  const white = mat('#f6f6f3');
  const dark = mat('#1f2328', { roughness: 0.7 });
  const metal = mat('#9aa1a9', { metalness: 0.6, roughness: 0.35 });
  const red = mat('#ffd5d0', { emissive: '#ff2a1a', emissiveIntensity: 0.35 });
  // Underlag på overfladen (panel/påvæg); indmurings- og hulmursdåser ses ikke.
  let z0 = 0;
  if (f.mount === 'påvæg' || f.mount === 'panel') {
    const depth = f.mount === 'panel' ? d.panelD : d.surfaceD;
    const b = box(f.w + 2, f.h + 2, depth, white, 0, 0, depth / 2);
    b.userData.baseMaterial = white;
    g.add(b);
    z0 = depth;
  }
  // Pladser regnes fra rammens øverste venstre hjørne.
  const sx = (s: Slot) => s.x + s.w / 2 - f.w / 2;
  const sy = (s: Slot) => f.h / 2 - (s.y + s.h / 2);
  if (f.hasFrame) {
    // Ramme med åbning omkring indsatserne
    const x0 = Math.min(...f.slots.map((s) => s.x), f.w / 2 - 10);
    const x1 = Math.max(...f.slots.map((s) => s.x + s.w), f.w / 2 + 10);
    const y0 = Math.min(...f.slots.map((s) => s.y), f.h / 2 - 10);
    const y1 = Math.max(...f.slots.map((s) => s.y + s.h), f.h / 2 + 10);
    const shape = new THREE.Shape();
    const hw = f.w / 2;
    const hh = f.h / 2;
    const r = Math.min(4, hw / 4);
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    const hole = new THREE.Path();
    hole.moveTo(x0 - hw, hh - y1);
    hole.lineTo(x1 - hw, hh - y1);
    hole.lineTo(x1 - hw, hh - y0);
    hole.lineTo(x0 - hw, hh - y0);
    hole.closePath();
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d.frameT, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.8, bevelSegments: 2 });
    geo.scale(M, M, M);
    const frame = new THREE.Mesh(geo, white);
    frame.position.z = z0 * M;
    frame.userData.baseMaterial = white;
    g.add(frame);
  } else {
    // Uden ramme: indsatsernes metalbøjler ses
    for (const s of f.slots) g.add(box(s.w + 10, s.h + 8, 1.2, metal, sx(s), sy(s), z0 + 0.6));
  }
  const zf = z0 + d.frameT + d.insertT;
  for (const s of f.slots) {
    const body = box(s.w - 0.8, s.h - 0.8, d.frameT + d.insertT, problem ? red : white, sx(s), sy(s), z0 + (d.frameT + d.insertT) / 2);
    body.userData.baseMaterial = problem ? red : white;
    g.add(body);
    if (s.face !== 'blind') face(g, s, sx(s), sy(s), zf, white, dark, metal);
  }
  if (problem) {
    // Rød kant om det hele
    const w = f.w + 6;
    const h = f.h + 6;
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w * M, h * M, (zf + 4) * M));
    const lm = new THREE.LineBasicMaterial({ color: '#e11d1d' });
    lm.userData.owned = true;
    const edges = new THREE.LineSegments(geo, lm);
    edges.position.z = ((zf + 4) / 2) * M;
    g.add(edges);
  }
  return g;
}
