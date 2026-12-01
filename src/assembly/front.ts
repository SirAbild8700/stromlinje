/** Forsiden af en komponent: ramme og pladser (mm). Bruges af 3D og forsidevisningen. */
import { AD, AD_COLS, tablesFrom, useTables, type Tables } from '../calc/tables';
import type { AssemblyPart, Device, InsertFace, MountKind, SeriesId } from '../model/types';

export interface SeriesDims {
  module: number;
  insertH: number;
  border: number;
  frameT: number;
  insertT: number;
  surfaceD: number;
  panelD: number;
}

export function seriesDims(series: SeriesId, T: Tables = tablesFrom(useTables.getState())): SeriesDims {
  const t = T.get('komponent-maal');
  const c = Math.max(0, AD_COLS.indexOf(series));
  const v = (r: number) => t.values[r][c];
  return { module: v(AD.module), insertH: v(AD.insertH), border: v(AD.border), frameT: v(AD.frameT), insertT: v(AD.insertT), surfaceD: v(AD.surfaceD), panelD: v(AD.panelD) };
}

export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
  face: InsertFace | 'blind';
  /** Tangent/knap er sat på (afbrydere). */
  covered: boolean;
  deviceId: string;
}

export interface FrontLayout {
  /** Rammens yder-mål (eller pladsernes, hvis der ikke er ramme). */
  w: number;
  h: number;
  slots: Slot[];
  hasFrame: boolean;
  mount: MountKind | null;
  dims: SeriesDims;
}

/** Indsatserne (én pr. stk.) i rækkefølge for en eller flere komponenter i samme ramme. */
export function insertsOf(devs: Device[]): { face: InsertFace | 'blind'; modules: number; covered: boolean; deviceId: string; column?: number; device: number }[] {
  const out: { face: InsertFace | 'blind'; modules: number; covered: boolean; deviceId: string; column?: number; device: number }[] = [];
  devs.forEach((d, di) => {
    const parts = d.assembly?.parts ?? [];
    const covers = parts.filter((p) => p.role === 'tangent').reduce((s, p) => s + (p.qty ?? 1), 0);
    let used = 0;
    for (const p of parts.filter((x) => x.role === 'indsats' || x.role === 'blind'))
      for (let i = 0; i < (p.qty ?? 1); i++) {
        const needs = !d.assembly?.complete && p.role === 'indsats' && (p.face === 'afbryder' || p.face === 'tryk' || p.face === 'dæmper');
        out.push({ face: p.role === 'blind' ? 'blind' : (p.face ?? 'andet'), modules: p.modules ?? 1.5, covered: !needs || used++ < covers, deviceId: d.id, column: p.column, device: di });
      }
  });
  return out;
}

/**
 * Rammens forside. Indsatserne i en plads (dåse) ligger som standard under hinanden (dansk standard:
 * en 1-modul afbryder er bred og lav med vandret vippe). Flere pladser ligger ved siden af eller under hinanden.
 * `orientation` er den fælles rammes retning (komponenter ved siden af eller under hinanden).
 */
export function frontLayout(devs: Device[], orientation: 'vandret' | 'lodret' = 'vandret', series?: SeriesId): FrontLayout {
  const lead = devs[0];
  const asm = lead.assembly;
  const dims = seriesDims(series ?? asm?.series ?? 'fuga');
  const parts: AssemblyPart[] = asm?.parts ?? [];
  const frame = parts.find((p) => p.role === 'ramme');
  const box = parts.find((p) => p.role === 'underlag');
  const ins = insertsOf(devs);
  const stack = asm?.insertDir ?? 'lodret';
  const P = Math.max(1, frame?.positions ?? (devs.length > 1 && orientation === 'vandret' ? devs.length : 1));
  const arrange = asm?.arrange ?? (devs.length > 1 ? orientation : 'vandret');
  const cap = frame?.modules ? frame.modules / P : Infinity;
  // Fordel indsatserne på pladserne
  const cols: (typeof ins)[] = Array.from({ length: P }, () => []);
  let c = 0;
  let usedHere = 0;
  for (const it of ins) {
    let col: number;
    if (it.column !== undefined) col = Math.min(P - 1, Math.max(0, it.column));
    else if (devs.length > 1 && P === devs.length) col = it.device;
    else {
      if (usedHere > 0 && usedHere + it.modules > cap + 0.01 && c < P - 1) {
        c++;
        usedHere = 0;
      }
      col = c;
      usedHere += it.modules;
    }
    cols[col].push(it);
  }
  const complete = !!asm?.complete && !asm.combo;
  const b = frame || complete ? dims.border : 2;
  const across = dims.insertH;
  // Pladsernes længde langs modulerne: rammens plads eller det, der sidder i den
  const lens = cols.map((col) => Math.max(Number.isFinite(cap) ? cap : 0, col.reduce((s, x) => s + x.modules, 0), col.length ? 0 : 1.5) * dims.module);
  const size = (k: number) => (stack === 'lodret' ? { w: across, h: lens[k] } : { w: lens[k], h: across });
  const slots: Slot[] = [];
  let off = 0;
  let W = 0;
  let H = 0;
  cols.forEach((col, k) => {
    const sz = size(k);
    const px = arrange === 'vandret' ? off : 0;
    const py = arrange === 'vandret' ? 0 : off;
    let along = 0;
    for (const it of col) {
      const len = it.modules * dims.module;
      slots.push(
        stack === 'lodret'
          ? { x: b + px, y: b + py + along, w: across, h: len, face: it.face, covered: it.covered, deviceId: it.deviceId }
          : { x: b + px + along, y: b + py, w: len, h: across, face: it.face, covered: it.covered, deviceId: it.deviceId },
      );
      along += len;
    }
    if (arrange === 'vandret') {
      off += sz.w;
      W = off;
      H = Math.max(H, sz.h);
    } else {
      off += sz.h;
      H = off;
      W = Math.max(W, sz.w);
    }
  });
  // Smalle pladser centreres på tværs
  if (arrange === 'vandret') for (const s of slots) if (stack === 'vandret') s.y += (H - s.h) / 2;
  if (arrange === 'lodret') for (const s of slots) if (stack === 'lodret') s.x += (W - s.w) / 2;
  return { w: W + 2 * b, h: H + 2 * b, slots, hasFrame: !!frame || complete, mount: box?.mount ?? (complete ? 'påvæg' : null), dims };
}
