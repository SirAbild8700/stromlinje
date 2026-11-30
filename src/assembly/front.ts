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
export function insertsOf(devs: Device[]): { face: InsertFace | 'blind'; modules: number; covered: boolean; deviceId: string }[] {
  const out: { face: InsertFace | 'blind'; modules: number; covered: boolean; deviceId: string }[] = [];
  for (const d of devs) {
    const parts = d.assembly?.parts ?? [];
    const covers = parts.filter((p) => p.role === 'tangent').reduce((s, p) => s + (p.qty ?? 1), 0);
    let used = 0;
    for (const p of parts.filter((x) => x.role === 'indsats' || x.role === 'blind'))
      for (let i = 0; i < (p.qty ?? 1); i++) {
        const needs = p.role === 'indsats' && (p.face === 'afbryder' || p.face === 'tryk' || p.face === 'dæmper');
        out.push({ face: p.role === 'blind' ? 'blind' : (p.face ?? 'andet'), modules: p.modules ?? 1.5, covered: !needs || used++ < covers, deviceId: d.id });
      }
  }
  return out;
}

export function frontLayout(devs: Device[], orientation: 'vandret' | 'lodret' = 'vandret', series?: SeriesId): FrontLayout {
  const lead = devs[0];
  const dims = seriesDims(series ?? lead.assembly?.series ?? 'fuga');
  const parts: AssemblyPart[] = lead.assembly?.parts ?? [];
  const frame = parts.find((p) => p.role === 'ramme');
  const box = parts.find((p) => p.role === 'underlag');
  const ins = insertsOf(devs);
  const slots: Slot[] = [];
  const b = frame ? dims.border : 2;
  let cursor = b;
  for (const it of ins) {
    const w = it.modules * dims.module;
    if (orientation === 'vandret') {
      slots.push({ x: cursor, y: b, w, h: dims.insertH, face: it.face, covered: it.covered, deviceId: it.deviceId });
      cursor += w;
    } else {
      slots.push({ x: b, y: cursor, w, h: dims.insertH, face: it.face, covered: it.covered, deviceId: it.deviceId });
      cursor += dims.insertH;
    }
  }
  // Rammens plads (kan være større end indsatserne → blindafdækning mangler)
  const capW = frame?.modules ? frame.modules * dims.module : 0;
  let w: number;
  let h: number;
  if (orientation === 'vandret') {
    w = Math.max(cursor - b, capW / Math.max(1, frame?.positions ?? 1) * Math.max(1, frame?.positions ?? 1)) + 2 * b;
    h = dims.insertH + 2 * b;
  } else {
    w = Math.max(...slots.map((s) => s.w), frame?.modules ? (frame.modules / Math.max(1, frame.positions ?? 1)) * dims.module : 0) + 2 * b;
    h = Math.max(cursor - b, (frame?.positions ?? 1) * dims.insertH) + 2 * b;
  }
  if (!slots.length) {
    w = Math.max(w, dims.module * 1.5 + 2 * b);
    h = Math.max(h, dims.insertH + 2 * b);
  }
  // Centrér pladserne i rammen
  if (orientation === 'vandret') {
    const used = slots.reduce((s, x) => s + x.w, 0);
    const off = (w - 2 * b - used) / 2;
    for (const s of slots) s.x += off;
  } else {
    for (const s of slots) s.x = (w - s.w) / 2;
  }
  return { w, h, slots, hasFrame: !!frame, mount: box?.mount ?? null, dims };
}
