/** Inventar: typer, standardmål og modulernes indhold (vejledende danske mål). */
import type { FurnitureContent, FurnitureKind, FurniturePlace, FurnitureRun } from '../model/types';

export interface KindDef {
  label: string;
  depthMm: number;
  bottomMm: number;
  topMm: number;
  worktopMm?: number;
  /** Sættes mod en væg (ellers fritstående, fx køkkenø). */
  wall: boolean;
  /** Skabet hænger på væggen (vist stiplet i 2D). */
  hanging?: boolean;
  /** Mulige indhold i modulerne (første = standard). */
  contents: FurnitureContent[];
  /** Standardbredde for et modul. */
  moduleMm: number;
}

export const FURNITURE_KINDS: Record<FurnitureKind, KindDef> = {
  underskab: {
    label: 'Underskabe med bordplade',
    depthMm: 600,
    bottomMm: 100,
    topMm: 860,
    worktopMm: 40,
    wall: true,
    contents: ['skuffer', 'låger', 'opvasker', 'ovn', 'kogeplade', 'vask', 'køleskab', 'vaskemaskine', 'tørretumbler', 'åben', 'pasliste'],
    moduleMm: 600,
  },
  overskab: { label: 'Overskabe', depthMm: 350, bottomMm: 1450, topMm: 2150, wall: true, hanging: true, contents: ['låger', 'åben', 'emhætte', 'mikro', 'pasliste'], moduleMm: 600 },
  hoejskab: { label: 'Højskabe', depthMm: 600, bottomMm: 100, topMm: 2150, wall: true, contents: ['låger', 'ovn', 'mikro', 'køleskab', 'fryser', 'pasliste'], moduleMm: 600 },
  oe: {
    label: 'Køkkenø',
    depthMm: 900,
    bottomMm: 100,
    topMm: 860,
    worktopMm: 40,
    wall: false,
    contents: ['skuffer', 'låger', 'kogeplade', 'vask', 'opvasker', 'ovn', 'åben'],
    moduleMm: 600,
  },
  vaskeskab: { label: 'Vaskeskab (bad)', depthMm: 450, bottomMm: 400, topMm: 820, worktopMm: 30, wall: true, hanging: true, contents: ['vask', 'skuffer', 'låger'], moduleMm: 600 },
  spejlskab: { label: 'Spejl/spejlskab (bad)', depthMm: 150, bottomMm: 1150, topMm: 1850, wall: true, hanging: true, contents: ['låger', 'åben'], moduleMm: 600 },
  fri: { label: 'Andet (fri kasse)', depthMm: 600, bottomMm: 0, topMm: 2000, wall: true, contents: ['låger', 'åben', 'skuffer'], moduleMm: 600 },
};

export const CONTENT_LABEL: Record<FurnitureContent, string> = {
  skuffer: 'Skuffer',
  låger: 'Låger',
  åben: 'Åben/hylder',
  pasliste: 'Pasliste',
  opvasker: 'Opvaskemaskine',
  ovn: 'Ovn',
  mikro: 'Mikroovn',
  kogeplade: 'Kogeplade',
  vask: 'Vask',
  køleskab: 'Køleskab',
  fryser: 'Fryser',
  emhætte: 'Emhætte',
  vaskemaskine: 'Vaskemaskine',
  tørretumbler: 'Tørretumbler',
};

/** Kort tekst i 2D. */
export const CONTENT_SHORT: Partial<Record<FurnitureContent, string>> = {
  opvasker: 'OPV',
  ovn: 'OVN',
  mikro: 'MIK',
  køleskab: 'KØL',
  fryser: 'FRY',
  emhætte: 'EMH',
  vaskemaskine: 'VASK',
  tørretumbler: 'TØR',
};

/** Hvidevarer, der skal have strøm (og deres symbol). */
export const APPLIANCE_SYMBOL: Partial<Record<FurnitureContent, string>> = {
  opvasker: 'opvask',
  ovn: 'ovn',
  kogeplade: 'kogeplade',
  køleskab: 'koeleskab',
  fryser: 'koeleskab',
  emhætte: 'emhaette',
  vaskemaskine: 'vaskemaskine',
  tørretumbler: 'toerretumbler',
};
export const isAppliance = (c: FurnitureContent) => c in APPLIANCE_SYMBOL || c === 'mikro';

export const PLACE_LABEL: Record<FurniturePlace, string> = {
  'over-bord': 'Over bordpladen',
  'under-bordkant': 'Under bordkanten',
  'i-underskab': 'I underskabet',
  'i-overskab': 'I overskabet/spejlskabet',
  'i-hoejskab': 'Øverst i højskabet',
  'under-overskab': 'Under overskabet',
  'oven-paa': 'Oven på skabet',
  fri: 'Fri højde',
};

/** Fordel en længde i moduler (standardbredde, rest som mindre modul eller pasliste). */
export function splitModules(lengthMm: number, moduleMm: number, content: FurnitureContent): { widthMm: number; content: FurnitureContent }[] {
  const L = Math.max(0, Math.round(lengthMm));
  const n = Math.floor(L / moduleMm);
  const out = Array.from({ length: n }, () => ({ widthMm: moduleMm, content }));
  const rest = L - n * moduleMm;
  if (rest >= 300) out.push({ widthMm: Math.floor(rest / 50) * 50, content });
  const left = L - out.reduce((s, m) => s + m.widthMm, 0);
  if (left >= 10) out.push({ widthMm: left, content: 'pasliste' });
  if (!out.length) out.push({ widthMm: Math.max(100, L), content });
  return out;
}

export function newRun(kind: FurnitureKind, at: { x: number; y: number }, rotationDeg: number, side: 1 | -1, modules: FurnitureRun['modules'], id: string): FurnitureRun {
  const k = FURNITURE_KINDS[kind];
  return {
    id,
    kind,
    name: kind === 'fri' ? 'Garderobe' : undefined,
    x: Math.round(at.x),
    y: Math.round(at.y),
    rotationDeg,
    side,
    depthMm: k.depthMm,
    bottomMm: k.bottomMm,
    topMm: k.topMm,
    worktopMm: k.worktopMm,
    modules,
  };
}
