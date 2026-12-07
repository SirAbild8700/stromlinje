/**
 * Komponenters opbygning: indsats, tangent, ramme og underlag – og standardsæt pr. symbol.
 * Navne og mål er vejledende; ejerens standardsæt gemmes på computeren (gælder alle projekter).
 */
import { readDataSync, writeData } from '../userdata/io';
import { create } from 'zustand';
import type { AssemblyPart, AssemblyRole, DeviceAssembly, InsertFace, MountKind, SeriesId } from '../model/types';

export const SERIES: { id: SeriesId; label: string; short: string }[] = [
  { id: 'fuga', label: 'LK FUGA', short: 'FUGA' },
  { id: 'opus', label: 'LK Opus 66', short: 'Opus' },
  { id: 'elko', label: 'ELKO Plus', short: 'ELKO' },
  { id: 'exxact', label: 'Schneider Exxact', short: 'Exxact' },
  { id: 'generisk', label: 'Generisk', short: '' },
];
export const seriesLabel = (s: SeriesId) => SERIES.find((x) => x.id === s)?.label ?? s;

export const ROLE_LABEL: Record<AssemblyRole, string> = {
  indsats: 'Indsats',
  tangent: 'Tangent/knap',
  ramme: 'Ramme',
  underlag: 'Underlag/dåse',
  blind: 'Blindafdækning',
};

export const MOUNT_LABEL: Record<MountKind, string> = {
  indmuring: 'Indmuringsdåse',
  hulmur: 'Hulmursdåse',
  panel: 'Panelunderlag',
  påvæg: 'Påvægsunderlag',
};

export const FACE_LABEL: Record<InsertFace, string> = {
  stik: 'Stikkontakt',
  'stik-jord': 'Stikkontakt m/jord',
  'stik-usb': 'Stikkontakt m/USB',
  'stik-ip44': 'Stikkontakt IP44 m/låg',
  shaver: 'Shaverstik',
  afbryder: 'Afbryder',
  tryk: 'Trykknap',
  dæmper: 'Lysdæmper',
  data: 'Datastik',
  antenne: 'Antennestik',
  andet: 'Andet',
};

/** Hvilke indsatser kræver en tangent/knap. */
export const NEEDS_COVER = new Set<InsertFace>(['afbryder', 'tryk', 'dæmper']);

const P = (role: AssemblyRole, name: string, extra: Partial<AssemblyPart> = {}): AssemblyPart => ({ role, name, ...extra });
const frame = (cap: number, pos: number, ip = false) =>
  P('ramme', `${ip ? 'IP44-ramme' : 'Ramme'} ${pos > 1 ? `${pos} × ` : ''}${fmtMod(cap / pos)} modul`, { modules: cap, positions: pos });
const box = (mount: MountKind, pos: number) => P('underlag', `${MOUNT_LABEL[mount]}${pos > 1 ? ` ${pos}-fag` : ''}`, { mount, positions: pos });
export const fmtMod = (m: number) => (m === 1.5 ? '1½' : m === 2.5 ? '2½' : String(m).replace('.', ','));

const kit = (parts: AssemblyPart[]): DeviceAssembly => ({ series: 'fuga', parts });
const socket = (name: string, face: InsertFace, qty: number, el?: string, mount: MountKind = 'indmuring', ip = false) =>
  kit([P('indsats', name, { face, qty, modules: 1.5, ...(el ? { elNumber: el } : {}) }), frame(1.5 * qty, qty, ip), box(mount, qty)]);
const sw = (name: string, cover: string, mods = 1, face: InsertFace = 'afbryder', ip = false) =>
  kit([P('indsats', name, { face, modules: mods }), P('tangent', cover, { modules: mods }), frame(mods, 1, ip), box(ip ? 'påvæg' : 'indmuring', 1)]);

/** Standardsæt (LK FUGA, hvid) – vejledende navne. EL-nr. udfyldes af ejeren. */
export const DEFAULT_KITS: Record<string, DeviceAssembly> = {
  'stik-1': socket('Stikkontakt 2-polet 1½ modul', 'stik', 1),
  'stik-1j': socket('Stikkontakt 2-polet + DK jord 1½ modul hvid', 'stik-jord', 1, '1017036338'),
  'stik-2j': socket('Stikkontakt 2-polet + DK jord 1½ modul hvid', 'stik-jord', 2, '1017036338'),
  'stik-3j': socket('Stikkontakt 2-polet + DK jord 1½ modul hvid', 'stik-jord', 3, '1017036338'),
  'stik-1j-ip44': socket('Stikkontakt m/jord IP44 med låg 1½ modul', 'stik-ip44', 1, undefined, 'påvæg', true),
  'stik-2j-ip44': socket('Stikkontakt m/jord IP44 med låg 1½ modul', 'stik-ip44', 2, undefined, 'påvæg', true),
  'stik-usb': socket('Stikkontakt m/jord og USB 1½ modul', 'stik-usb', 1),
  shaver: socket('Shaverstikkontakt 1½ modul', 'shaver', 1),
  'stik-1j-afb': kit([
    P('indsats', 'Stikkontakt 2-polet + DK jord 1½ modul hvid', { face: 'stik-jord', modules: 1.5, elNumber: '1017036338' }),
    P('indsats', 'Afbryder 1-polet 1½ modul', { face: 'afbryder', modules: 1.5 }),
    P('tangent', 'Tangent 1½ modul', { modules: 1.5 }),
    frame(3, 2),
    box('indmuring', 2),
  ]),
  'afb-1': sw('Afbryder 1-polet 1 modul', 'Tangent 1 modul'),
  'afb-2': sw('Afbryder 2-polet 1 modul', 'Tangent 1 modul'),
  'afb-korr': sw('Korrespondanceafbryder 1 modul', 'Tangent 1 modul'),
  'afb-krone': sw('Krone-/serieafbryder 1 modul', 'Tangent delt 1 modul'),
  'afb-kryds': sw('Krydsafbryder 1 modul', 'Tangent 1 modul'),
  'afb-dim': sw('Lysdæmper 1½ modul', 'Drejeknap', 1.5, 'dæmper'),
  'afb-tryk': sw('Trykknap 1 modul', 'Tangent 1 modul', 1, 'tryk'),
  'afb-1-ip44': sw('Afbryder 1-polet IP44 1 modul', 'IP44 tangent 1 modul', 1, 'afbryder', true),
  data: kit([P('indsats', 'Datastik RJ45 Cat6 1 modul', { face: 'data', modules: 1 }), frame(1, 1), box('indmuring', 1)]),
  antenne: kit([P('indsats', 'Antennestik TV/R 1½ modul', { face: 'antenne', modules: 1.5 }), frame(1.5, 1), box('indmuring', 1)]),
};

export const hasAssembly = (symbolId: string) => symbolId in DEFAULT_KITS;

// --- Ejerens standardsæt -------------------------------------------------------------

export interface KitState {
  kits: Record<string, DeviceAssembly>;
  /** Hvornår hvert standardsæt sidst blev gemt/nulstillet – bruges ved fletning (v0.22). */
  changed: Record<string, string>;
}

/** Læs filen med standardsæt (også det gamle format, hvor sættene lå direkte i roden). */
export function parseKits(text: string | null): KitState {
  try {
    if (text) {
      const d = JSON.parse(text);
      if (d && typeof d === 'object') {
        if (d.format === 'stromlinje-standardsaet' || d.kits) return { kits: d.kits ?? {}, changed: d.changed ?? {} };
        return { kits: d, changed: {} };
      }
    }
  } catch {
    /* ødelagt – start forfra */
  }
  return { kits: {}, changed: {} };
}

export const serializeKits = (s: KitState) => JSON.stringify({ format: 'stromlinje-standardsaet', version: 1, kits: s.kits, changed: s.changed });

interface KitStore extends KitState {
  save: (symbolId: string, a: DeviceAssembly) => void;
  reset: (symbolId: string) => void;
  replace: (s: KitState) => void;
}

function persist(s: KitState) {
  void writeData('standardsaet', serializeKits(s));
}

export const useKits = create<KitStore>((set, get) => ({
  ...(typeof window !== 'undefined' ? parseKits(readDataSync('standardsaet')) : { kits: {}, changed: {} }),
  save: (symbolId, a) => {
    const next = {
      kits: { ...get().kits, [symbolId]: { series: a.series, parts: a.parts.map((p) => ({ ...p })) } },
      changed: { ...get().changed, [symbolId]: new Date().toISOString() },
    };
    persist(next);
    set(next);
  },
  reset: (symbolId) => {
    const kits = { ...get().kits };
    delete kits[symbolId];
    const next = { kits, changed: { ...get().changed, [symbolId]: new Date().toISOString() } };
    persist(next);
    set(next);
  },
  replace: (s) => {
    persist(s);
    set({ kits: s.kits, changed: s.changed });
  },
}));

/** Standardsættet for et symbol (ejerens, ellers programmets) – en kopi. */
export function standardKit(symbolId: string): DeviceAssembly | undefined {
  const k = useKits.getState().kits[symbolId] ?? DEFAULT_KITS[symbolId];
  return k ? { series: k.series, parts: k.parts.map((p) => ({ ...p })) } : undefined;
}
