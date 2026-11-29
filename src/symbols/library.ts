/**
 * Symbolbibliotek.
 *
 * Symbolerne er tegnet i et enhedskoordinatsystem, hvor 1 = projektets symbolstørrelse.
 * Origo er symbolets midte (og tilslutningspunkt for kabler).
 * For vægmonterede symboler er +y retningen ind mod væggen.
 *
 * Symbolerne er udformet efter de almindelige installationssymboler (DS/EN 60617-11)
 * som de typisk bruges på danske installationstegninger.
 */

export type SymbolPrim =
  | { t: 'path'; d: string; fill?: 'none' | 'stroke' | 'bg'; width?: number }
  | { t: 'circle'; cx: number; cy: number; r: number; fill?: 'none' | 'stroke' | 'bg'; width?: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: 'none' | 'stroke' | 'bg'; width?: number; rx?: number }
  | { t: 'text'; x: number; y: number; text: string; size: number; bold?: boolean };

export type SymbolCategory =
  | 'Stikkontakter'
  | 'Afbrydere'
  | 'Belysning'
  | 'Tavler og dåser'
  | 'Data og svagstrøm'
  | 'Sikkerhed'
  | 'Varme og apparater'
  | 'Bad og vådrum'
  | 'Smarthome'
  | 'Lavvolt og styring';

export const SYMBOL_CATEGORIES: SymbolCategory[] = [
  'Stikkontakter',
  'Afbrydere',
  'Belysning',
  'Tavler og dåser',
  'Data og svagstrøm',
  'Sikkerhed',
  'Varme og apparater',
  'Bad og vådrum',
  'Smarthome',
  'Lavvolt og styring',
];

export interface SymbolDef {
  id: string;
  name: string;
  category: SymbolCategory;
  /** Sættes fast på nærmeste væg ved placering. */
  wallMounted: boolean;
  prims: SymbolPrim[];
  /** Usynlig baggrund, der dækker kabler under symbolet. */
  mask?: SymbolPrim[];
  defaults?: {
    mountingHeightMm?: number;
    ipRating?: string;
    powerW?: number;
    quantity?: number;
    /** Lavvolt: strømforbrug (mA). */
    currentMa?: number;
  };
  /** Forsynes fra en lavvolt-forsyning (24 V DC m.fl.) i stedet for en 230 V-gruppe. */
  lowVoltage?: boolean;
  /** Styring (ESP32, PLC …), som sensorer kan tilsluttes. */
  controller?: boolean;
  /** Kort label til materialeliste. */
  materialName?: string;
  /** Ikke el-materiel (fx bruser) – tages ikke med i materialelisten. */
  noMaterial?: boolean;
}

// --- Byggeklodser ---------------------------------------------------------

/** Stikkontakt: halvcirkel med stamme ind mod væggen. */
const socketBase = (earth: boolean): SymbolPrim[] => {
  const prims: SymbolPrim[] = [
    { t: 'path', d: 'M -0.32 0.12 A 0.32 0.32 0 0 1 0.32 0.12' },
    { t: 'path', d: 'M 0 0.12 L 0 0.5' },
  ];
  if (earth) prims.push({ t: 'path', d: 'M -0.32 -0.2 L 0.32 -0.2' });
  return prims;
};
const socketMask: SymbolPrim[] = [{ t: 'path', d: 'M -0.32 0.12 A 0.32 0.32 0 0 1 0.32 0.12 Z', fill: 'bg' }];

/** Afbryder: lille cirkel med vippe. */
const switchCircle: SymbolPrim = { t: 'circle', cx: 0, cy: 0.2, r: 0.12, fill: 'bg' };
const switchArm = (dir: 1 | -1 = 1): SymbolPrim => ({
  t: 'path',
  d: `M ${0.085 * dir} ${0.115} L ${0.36 * dir} -0.28 L ${0.5 * dir} -0.18`,
});
const switchTick = (n: number, dir: 1 | -1 = 1): SymbolPrim[] => {
  const prims: SymbolPrim[] = [];
  for (let i = 1; i < n; i++) {
    const t = 0.55 - i * 0.16;
    const x = 0.085 * dir + (0.36 - 0.085) * dir * t;
    const y = 0.115 + (-0.28 - 0.115) * t;
    prims.push({ t: 'path', d: `M ${x} ${y} L ${x + 0.14 * dir} ${y + 0.1}` });
  }
  return prims;
};

const lampCross = (r: number, cy = 0): SymbolPrim[] => {
  const k = r * Math.SQRT1_2;
  return [
    { t: 'circle', cx: 0, cy, r, fill: 'bg' },
    { t: 'path', d: `M ${-k} ${cy - k} L ${k} ${cy + k} M ${k} ${cy - k} L ${-k} ${cy + k}` },
  ];
};

const boxWithText = (text: string, w = 0.8, h = 0.6, size = 0.3): SymbolPrim[] => [
  { t: 'rect', x: -w / 2, y: -h / 2, w, h, fill: 'bg' },
  { t: 'text', x: 0, y: 0, text, size },
];

/** Lavvolt-enhed: afrundet kasse med tekst og en lille DC-markering. */
const lvBox = (text: string, wall: boolean, w = 0.62, h = 0.44, size = 0.2): SymbolPrim[] => [
  { t: 'rect', x: -w / 2, y: -h / 2, w, h, rx: 0.08, fill: 'bg' },
  { t: 'text', x: 0, y: 0.01, text, size },
  { t: 'path', d: `M ${-w / 2 + 0.06} ${-h / 2 + 0.06} L ${-w / 2 + 0.16} ${-h / 2 + 0.06} M ${-w / 2 + 0.06} ${-h / 2 + 0.1} L ${-w / 2 + 0.08} ${-h / 2 + 0.1} M ${-w / 2 + 0.11} ${-h / 2 + 0.1} L ${-w / 2 + 0.13} ${-h / 2 + 0.1} M ${-w / 2 + 0.15} ${-h / 2 + 0.1} L ${-w / 2 + 0.16} ${-h / 2 + 0.1}`, width: 0.02 },
  ...(wall ? [{ t: 'path' as const, d: `M 0 ${h / 2} L 0 0.5` }] : []),
];

const circleWithText = (text: string, r = 0.38, size = 0.32): SymbolPrim[] => [
  { t: 'circle', cx: 0, cy: 0, r, fill: 'bg' },
  { t: 'text', x: 0, y: 0, text, size },
];

// --- Bibliotek -------------------------------------------------------------

const S: SymbolDef[] = [
  // Stikkontakter
  {
    id: 'stik-1',
    name: 'Stikkontakt uden jord',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: socketBase(false),
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Stikkontakt uden jord',
  },
  {
    id: 'stik-1j',
    name: 'Stikkontakt med jord',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: socketBase(true),
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Stikkontakt 1-fag m/jord',
  },
  {
    id: 'stik-2j',
    name: 'Dobbelt stikkontakt med jord',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...socketBase(true), { t: 'path', d: 'M -0.1 0.24 L 0.06 0.36 M -0.06 0.3 L 0.1 0.42' }],
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 2 },
    materialName: 'Stikkontakt 2-fag m/jord',
  },
  {
    id: 'stik-3j',
    name: 'Tredobbelt stikkontakt med jord',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [
      ...socketBase(true),
      { t: 'path', d: 'M -0.1 0.2 L 0.06 0.3 M -0.1 0.28 L 0.06 0.38 M -0.1 0.36 L 0.06 0.46' },
    ],
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 3 },
    materialName: 'Stikkontakt 3-fag m/jord',
  },
  {
    id: 'stik-1j-ip44',
    name: 'Stikkontakt med jord, IP44',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...socketBase(true), { t: 'text', x: 0, y: -0.38, text: 'IP44', size: 0.2, bold: true }],
    mask: socketMask,
    defaults: { mountingHeightMm: 400, ipRating: 'IP44', quantity: 1 },
    materialName: 'Stikkontakt m/jord IP44',
  },
  {
    id: 'stik-2j-ip44',
    name: 'Dobbelt stikkontakt med jord, IP44',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [
      ...socketBase(true),
      { t: 'path', d: 'M -0.1 0.24 L 0.06 0.36 M -0.06 0.3 L 0.1 0.42' },
      { t: 'text', x: 0, y: -0.38, text: 'IP44', size: 0.2, bold: true },
    ],
    mask: socketMask,
    defaults: { mountingHeightMm: 400, ipRating: 'IP44', quantity: 2 },
    materialName: 'Stikkontakt 2-fag m/jord IP44',
  },
  {
    id: 'shaver',
    name: 'Shaverstikkontakt (EN 61558-2-5)',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [
      ...socketBase(false),
      { t: 'circle', cx: -0.08, cy: -0.3, r: 0.12, fill: 'none', width: 0.045 },
      { t: 'circle', cx: 0.08, cy: -0.3, r: 0.12, fill: 'none', width: 0.045 },
    ],
    mask: socketMask,
    defaults: { mountingHeightMm: 1200, quantity: 1 },
    materialName: 'Shaverstikkontakt med skilletransformer',
  },
  {
    id: 'stik-1j-afb',
    name: 'Stikkontakt med jord og afbryder',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...socketBase(true), { t: 'path', d: 'M 0.36 0.02 L 0.58 -0.3 L 0.68 -0.22' }],
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Stikkontakt m/jord og afbryder',
  },
  {
    id: 'stik-usb',
    name: 'Stikkontakt med jord og USB',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...socketBase(true), { t: 'text', x: 0, y: -0.38, text: 'USB', size: 0.2, bold: true }],
    mask: socketMask,
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Stikkontakt m/jord og USB',
  },
  {
    id: 'stik-cee',
    name: 'Kraftstik 3-faset (CEE)',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...socketBase(true), { t: 'text', x: 0, y: -0.04, text: '3~', size: 0.2, bold: true }],
    mask: socketMask,
    defaults: { mountingHeightMm: 1200, ipRating: 'IP44', quantity: 1 },
    materialName: 'CEE-stikkontakt 16A 5-polet',
  },
  {
    id: 'komfur',
    name: 'Komfurudtag',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.36, y: -0.2, w: 0.72, h: 0.5, fill: 'bg' },
      { t: 'circle', cx: -0.17, cy: 0.05, r: 0.07, fill: 'stroke' },
      { t: 'circle', cx: 0.17, cy: 0.05, r: 0.07, fill: 'stroke' },
      { t: 'path', d: 'M 0 0.3 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Komfurudtag',
  },
  {
    id: 'elbil',
    name: 'Ladestander til elbil',
    category: 'Stikkontakter',
    wallMounted: true,
    prims: [...boxWithText('EV', 0.7, 0.5, 0.26), { t: 'path', d: 'M 0 0.25 L 0 0.5' }],
    defaults: { mountingHeightMm: 1200, ipRating: 'IP54', quantity: 1, powerW: 11000 },
    materialName: 'Ladeboks til elbil',
  },

  // Afbrydere
  {
    id: 'afb-1',
    name: 'Afbryder 1-polet',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [switchCircle, switchArm(1)],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Afbryder 1-polet',
  },
  {
    id: 'afb-2',
    name: 'Afbryder 2-polet',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [switchCircle, switchArm(1), ...switchTick(2, 1)],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Afbryder 2-polet',
  },
  {
    id: 'afb-korr',
    name: 'Korrespondanceafbryder',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [
      switchCircle,
      switchArm(1),
      { t: 'path', d: 'M -0.085 0.285 L -0.36 0.68 L -0.5 0.58' },
    ],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Korrespondanceafbryder',
  },
  {
    id: 'afb-krone',
    name: 'Krone-/serieafbryder',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [switchCircle, switchArm(1), switchArm(-1)],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Krone-/serieafbryder',
  },
  {
    id: 'afb-kryds',
    name: 'Krydsafbryder',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [
      switchCircle,
      switchArm(1),
      { t: 'path', d: 'M -0.085 0.285 L -0.36 0.68 L -0.5 0.58' },
      { t: 'path', d: 'M -0.085 0.115 L -0.36 -0.28 L -0.5 -0.18' },
      { t: 'path', d: 'M 0.085 0.285 L 0.36 0.68 L 0.5 0.58' },
    ],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Krydsafbryder',
  },
  {
    id: 'afb-dim',
    name: 'Lysdæmper',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [
      switchCircle,
      switchArm(1),
      { t: 'path', d: 'M -0.42 -0.32 L -0.1 -0.02' },
      { t: 'path', d: 'M -0.1 -0.02 L -0.12 -0.14 M -0.1 -0.02 L -0.22 -0.04' },
    ],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Lysdæmper',
  },
  {
    id: 'afb-tryk',
    name: 'Trykknap / impulstryk',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [
      { t: 'circle', cx: 0, cy: 0.12, r: 0.2, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0.12, r: 0.08, fill: 'none' },
      { t: 'path', d: 'M 0 0.32 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Trykknap',
  },
  {
    id: 'afb-pir',
    name: 'Bevægelsesmelder (PIR)',
    category: 'Afbrydere',
    wallMounted: false,
    prims: [
      { t: 'circle', cx: 0, cy: 0, r: 0.22, fill: 'bg' },
      { t: 'path', d: 'M -0.3 -0.3 A 0.42 0.42 0 0 1 0.3 -0.3' },
      { t: 'path', d: 'M -0.4 -0.4 A 0.56 0.56 0 0 1 0.4 -0.4' },
      { t: 'text', x: 0, y: 0, text: 'PIR', size: 0.13, bold: true },
    ],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Bevægelsesmelder',
  },
  {
    id: 'afb-1-ip44',
    name: 'Afbryder 1-polet, IP44',
    category: 'Afbrydere',
    wallMounted: true,
    prims: [switchCircle, switchArm(1), { t: 'text', x: -0.22, y: -0.2, text: 'IP44', size: 0.18, bold: true }],
    defaults: { mountingHeightMm: 1050, ipRating: 'IP44', quantity: 1 },
    materialName: 'Afbryder 1-polet IP44',
  },

  // Belysning
  {
    id: 'lampe',
    name: 'Lampeudtag (loft)',
    category: 'Belysning',
    wallMounted: false,
    prims: lampCross(0.3),
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Lampeudtag/loftudtag',
  },
  {
    id: 'lampe-vaeg',
    name: 'Lampeudtag (væg)',
    category: 'Belysning',
    wallMounted: true,
    prims: [{ t: 'path', d: 'M 0 0.32 L 0 0.5' }, ...lampCross(0.26, 0.06)],
    defaults: { mountingHeightMm: 1800, quantity: 1 },
    materialName: 'Lampeudtag væg',
  },
  {
    id: 'spot',
    name: 'Spot / downlight',
    category: 'Belysning',
    wallMounted: false,
    prims: [...lampCross(0.18), { t: 'circle', cx: 0, cy: 0, r: 0.26, fill: 'none', width: 0.04 }],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Spot/downlight',
  },
  {
    id: 'armatur-led',
    name: 'LED-armatur / lysstof',
    category: 'Belysning',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.6, y: -0.1, w: 1.2, h: 0.2, fill: 'bg' },
      { t: 'path', d: 'M -0.6 -0.2 L -0.6 0.2 M 0.6 -0.2 L 0.6 0.2' },
    ],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'LED-armatur',
  },
  {
    id: 'lampe-ude',
    name: 'Udendørs lampe, IP44',
    category: 'Belysning',
    wallMounted: true,
    prims: [
      { t: 'path', d: 'M 0 0.32 L 0 0.5' },
      ...lampCross(0.26, 0.06),
      { t: 'text', x: 0, y: -0.36, text: 'IP44', size: 0.18, bold: true },
    ],
    defaults: { mountingHeightMm: 1800, ipRating: 'IP44', quantity: 1 },
    materialName: 'Udendørs lampe IP44',
  },
  {
    id: 'noedlys',
    name: 'Nødbelysning',
    category: 'Belysning',
    wallMounted: false,
    prims: [...lampCross(0.3), { t: 'circle', cx: 0, cy: 0, r: 0.1, fill: 'stroke' }],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Nødlysarmatur',
  },

  // Tavler og dåser
  {
    id: 'tavle',
    name: 'Gruppetavle',
    category: 'Tavler og dåser',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.6, y: -0.05, w: 1.2, h: 0.5, fill: 'bg' },
      { t: 'path', d: 'M -0.6 0.45 L 0.6 -0.05 L 0.6 0.45 Z', fill: 'stroke' },
    ],
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'Gruppetavle',
  },
  {
    id: 'tavle-under',
    name: 'Undertavle',
    category: 'Tavler og dåser',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.45, y: 0.05, w: 0.9, h: 0.4, fill: 'bg' },
      { t: 'path', d: 'M -0.45 0.45 L 0.45 0.05 L 0.45 0.45 Z', fill: 'stroke' },
      { t: 'text', x: -0.12, y: -0.12, text: 'U', size: 0.22, bold: true },
    ],
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'Undertavle',
  },
  {
    id: 'maaler',
    name: 'Elmåler',
    category: 'Tavler og dåser',
    wallMounted: true,
    prims: [...boxWithText('kWh', 0.8, 0.5, 0.22), { t: 'path', d: 'M 0 0.25 L 0 0.5' }],
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'Elmåler',
  },
  {
    id: 'daase',
    name: 'Samledåse',
    category: 'Tavler og dåser',
    wallMounted: false,
    prims: [{ t: 'circle', cx: 0, cy: 0, r: 0.12, fill: 'stroke' }],
    defaults: { quantity: 1 },
    materialName: 'Samledåse',
  },
  {
    id: 'daase-forgrening',
    name: 'Forgreningsdåse',
    category: 'Tavler og dåser',
    wallMounted: false,
    prims: [
      { t: 'circle', cx: 0, cy: 0, r: 0.2, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0, r: 0.08, fill: 'stroke' },
    ],
    defaults: { quantity: 1 },
    materialName: 'Forgreningsdåse',
  },
  {
    id: 'potentialudligning',
    name: 'Potentialudligning / jord',
    category: 'Tavler og dåser',
    wallMounted: false,
    prims: [
      { t: 'path', d: 'M 0 -0.35 L 0 0.05 M -0.3 0.05 L 0.3 0.05 M -0.2 0.17 L 0.2 0.17 M -0.1 0.29 L 0.1 0.29' },
    ],
    defaults: { quantity: 1 },
    materialName: 'Potentialudligningsskinne',
  },

  // Data og svagstrøm
  {
    id: 'data',
    name: 'Datastik (RJ45)',
    category: 'Data og svagstrøm',
    wallMounted: true,
    prims: [...boxWithText('TD', 0.6, 0.44, 0.22), { t: 'path', d: 'M 0 0.22 L 0 0.5' }],
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Datastik RJ45',
  },
  {
    id: 'antenne',
    name: 'Antennestik',
    category: 'Data og svagstrøm',
    wallMounted: true,
    prims: [...boxWithText('TV', 0.6, 0.44, 0.22), { t: 'path', d: 'M 0 0.22 L 0 0.5' }],
    defaults: { mountingHeightMm: 300, quantity: 1 },
    materialName: 'Antennestik',
  },
  {
    id: 'wifi',
    name: 'Access point (Wi-Fi)',
    category: 'Data og svagstrøm',
    wallMounted: false,
    prims: [
      { t: 'circle', cx: 0, cy: 0.12, r: 0.07, fill: 'stroke' },
      { t: 'path', d: 'M -0.18 -0.02 A 0.22 0.22 0 0 1 0.18 -0.02' },
      { t: 'path', d: 'M -0.32 -0.14 A 0.4 0.4 0 0 1 0.32 -0.14' },
    ],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Access point',
  },
  {
    id: 'ringeklokke',
    name: 'Ringeklokke',
    category: 'Data og svagstrøm',
    wallMounted: true,
    prims: [
      { t: 'path', d: 'M -0.3 0.12 A 0.3 0.3 0 0 1 0.3 0.12 Z', fill: 'stroke' },
      { t: 'path', d: 'M 0 0.12 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 1800, quantity: 1 },
    materialName: 'Ringeklokke',
  },
  {
    id: 'ringetryk',
    name: 'Ringetryk',
    category: 'Data og svagstrøm',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.2, y: -0.05, w: 0.4, h: 0.4, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0.15, r: 0.08, fill: 'stroke' },
      { t: 'path', d: 'M 0 0.35 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 1200, quantity: 1 },
    materialName: 'Ringetryk',
  },

  {
    id: 'bruser',
    name: 'Bruser (fast vandaftapning)',
    category: 'Bad og vådrum',
    wallMounted: true,
    prims: [
      { t: 'circle', cx: 0, cy: -0.05, r: 0.24, fill: 'bg' },
      { t: 'path', d: 'M -0.12 -0.05 L 0.12 -0.05 M 0 -0.17 L 0 0.07 M -0.085 -0.135 L 0.085 0.035 M 0.085 -0.135 L -0.085 0.035' },
      { t: 'path', d: 'M 0 0.19 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 2100 },
    noMaterial: true,
  },

  // Sikkerhed
  {
    id: 'roeg',
    name: 'Røgalarm',
    category: 'Sikkerhed',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.3, y: -0.3, w: 0.6, h: 0.6, fill: 'bg' },
      { t: 'path', d: 'M -0.18 0.16 Q -0.08 0 -0.18 -0.14 M 0 0.16 Q 0.1 0 0 -0.14 M 0.18 0.16 Q 0.28 0 0.18 -0.14' },
    ],
    defaults: { mountingHeightMm: 2500, quantity: 1 },
    materialName: 'Røgalarm',
  },
  {
    id: 'co-alarm',
    name: 'CO-alarm',
    category: 'Sikkerhed',
    wallMounted: false,
    prims: boxWithText('CO', 0.6, 0.6, 0.24),
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'CO-alarm',
  },

  // Varme og apparater
  {
    id: 'varmepanel',
    name: 'Elpanel / radiator',
    category: 'Varme og apparater',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.6, y: 0.1, w: 1.2, h: 0.3, fill: 'bg' },
      { t: 'path', d: 'M -0.5 0.4 L -0.375 0.1 L -0.25 0.4 L -0.125 0.1 L 0 0.4 L 0.125 0.1 L 0.25 0.4 L 0.375 0.1 L 0.5 0.4' },
    ],
    defaults: { mountingHeightMm: 200, quantity: 1, powerW: 1000 },
    materialName: 'Elpanel',
  },
  {
    id: 'termostat',
    name: 'Termostat (gulvvarme)',
    category: 'Varme og apparater',
    wallMounted: true,
    prims: [...boxWithText('t°', 0.5, 0.44, 0.24), { t: 'path', d: 'M 0 0.22 L 0 0.5' }],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Termostat',
  },
  {
    id: 'gulvvarme',
    name: 'Gulvvarme (måtte/kabel)',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.5, y: -0.3, w: 1, h: 0.6, fill: 'bg' },
      { t: 'path', d: 'M -0.4 -0.2 L 0.4 -0.2 L 0.4 -0.07 L -0.4 -0.07 L -0.4 0.07 L 0.4 0.07 L 0.4 0.2 L -0.4 0.2' },
    ],
    defaults: { quantity: 1, powerW: 1000 },
    materialName: 'Gulvvarme',
  },
  {
    id: 'ventilator',
    name: 'Ventilator / emhætte',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'circle', cx: 0, cy: 0, r: 0.34, fill: 'bg' },
      { t: 'path', d: 'M 0 0 Q 0.05 -0.25 0.2 -0.2 Q 0.15 -0.05 0 0 Q -0.25 -0.05 -0.2 -0.2 Q -0.05 -0.15 0 0 Q -0.05 0.25 -0.2 0.2 Q -0.15 0.05 0 0 Q 0.25 0.05 0.2 0.2 Q 0.05 0.15 0 0' },
    ],
    defaults: { mountingHeightMm: 2200, quantity: 1 },
    materialName: 'Ventilator',
  },
  {
    id: 'varmepumpe',
    name: 'Varmepumpe',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: boxWithText('VP', 0.8, 0.6, 0.28),
    defaults: { quantity: 1, powerW: 3000 },
    materialName: 'Varmepumpe',
  },
  {
    id: 'vandvarmer',
    name: 'Vandvarmer',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: circleWithText('VV'),
    defaults: { quantity: 1, powerW: 3000 },
    materialName: 'Vandvarmer',
  },
  {
    id: 'vaskemaskine',
    name: 'Vaskemaskine',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.32, y: -0.32, w: 0.64, h: 0.64, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0, r: 0.2, fill: 'none' },
    ],
    defaults: { quantity: 1, powerW: 2200 },
    materialName: 'Vaskemaskine',
  },
  {
    id: 'toerretumbler',
    name: 'Tørretumbler',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.32, y: -0.32, w: 0.64, h: 0.64, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0, r: 0.2, fill: 'none' },
      { t: 'circle', cx: 0, cy: 0, r: 0.06, fill: 'stroke' },
    ],
    defaults: { quantity: 1, powerW: 2500 },
    materialName: 'Tørretumbler',
  },
  {
    id: 'opvask',
    name: 'Opvaskemaskine',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: boxWithText('OV', 0.64, 0.64, 0.24),
    defaults: { quantity: 1, powerW: 2200 },
    materialName: 'Opvaskemaskine',
  },
  {
    id: 'koeleskab',
    name: 'Køleskab / fryser',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: boxWithText('KF', 0.64, 0.64, 0.24),
    defaults: { quantity: 1, powerW: 150 },
    noMaterial: true,
  },
  {
    id: 'ovn',
    name: 'Indbygningsovn',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.32, y: -0.32, w: 0.64, h: 0.64, fill: 'bg' },
      { t: 'rect', x: -0.2, y: -0.12, w: 0.4, h: 0.3, fill: 'none', width: 0.04 },
      { t: 'path', d: 'M -0.2 -0.2 L 0.2 -0.2' },
    ],
    defaults: { quantity: 1, powerW: 3500 },
    noMaterial: true,
  },
  {
    id: 'kogeplade',
    name: 'Kogeplade',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.36, y: -0.36, w: 0.72, h: 0.72, fill: 'bg' },
      { t: 'circle', cx: -0.16, cy: -0.16, r: 0.1, fill: 'none', width: 0.04 },
      { t: 'circle', cx: 0.16, cy: -0.16, r: 0.1, fill: 'none', width: 0.04 },
      { t: 'circle', cx: -0.16, cy: 0.16, r: 0.1, fill: 'none', width: 0.04 },
      { t: 'circle', cx: 0.16, cy: 0.16, r: 0.1, fill: 'none', width: 0.04 },
    ],
    defaults: { quantity: 1, powerW: 7200 },
    noMaterial: true,
  },
  {
    id: 'emhaette',
    name: 'Emhætte',
    category: 'Varme og apparater',
    wallMounted: true,
    prims: [
      { t: 'path', d: 'M -0.4 0.4 L -0.15 -0.1 L 0.15 -0.1 L 0.4 0.4 Z', fill: 'bg' },
      { t: 'path', d: 'M -0.06 0.25 L 0.06 0.25' },
    ],
    defaults: { mountingHeightMm: 1600, quantity: 1, powerW: 250 },
    noMaterial: true,
  },
  {
    id: 'sikkerhedsafbryder',
    name: 'Sikkerhedsafbryder / arbejdsafbryder',
    category: 'Tavler og dåser',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.3, y: -0.2, w: 0.6, h: 0.5, fill: 'bg' },
      { t: 'path', d: 'M -0.18 0.18 L 0.14 -0.08 M 0.14 -0.12 L 0.14 0.18' },
      { t: 'circle', cx: -0.18, cy: 0.18, r: 0.04, fill: 'stroke' },
      { t: 'path', d: 'M 0 0.3 L 0 0.5' },
    ],
    defaults: { mountingHeightMm: 1300, ipRating: 'IP65', quantity: 1 },
    materialName: 'Sikkerhedsafbryder',
  },
  {
    id: 'inverter',
    name: 'Solcelle-inverter',
    category: 'Tavler og dåser',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.32, y: -0.2, w: 0.64, h: 0.6, fill: 'bg' },
      { t: 'path', d: 'M -0.32 0.4 L 0.32 -0.2' },
      { t: 'text', x: -0.14, y: -0.03, text: '=', size: 0.22, bold: true },
      { t: 'text', x: 0.15, y: 0.24, text: '~', size: 0.24, bold: true },
    ],
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'Inverter til solceller',
  },
  {
    id: 'doertelefon',
    name: 'Dørtelefon / porttelefon',
    category: 'Data og svagstrøm',
    wallMounted: true,
    prims: [...boxWithText('DT', 0.56, 0.44, 0.2), { t: 'path', d: 'M 0 0.22 L 0 0.5' }],
    defaults: { mountingHeightMm: 1500, quantity: 1 },
    materialName: 'Dørtelefon',
  },
  {
    id: 'smart-kontakt',
    name: 'Trådløs kontakt (fx Hue/IKEA)',
    category: 'Smarthome',
    wallMounted: true,
    prims: [
      { t: 'rect', x: -0.22, y: -0.05, w: 0.44, h: 0.5, rx: 0.08, fill: 'bg' },
      { t: 'path', d: 'M -0.1 0.12 L 0.1 0.12 M -0.1 0.28 L 0.1 0.28' },
      { t: 'path', d: 'M -0.16 -0.2 A 0.2 0.2 0 0 1 0.16 -0.2 M -0.26 -0.32 A 0.34 0.34 0 0 1 0.26 -0.32', width: 0.04 },
    ],
    defaults: { mountingHeightMm: 1050, quantity: 1 },
    materialName: 'Trådløs kontakt',
  },
  {
    id: 'smart-hub',
    name: 'Hub / bro (Hue Bridge, DIRIGERA, Zigbee)',
    category: 'Smarthome',
    wallMounted: false,
    prims: [
      { t: 'rect', x: -0.3, y: -0.2, w: 0.6, h: 0.4, rx: 0.08, fill: 'bg' },
      { t: 'circle', cx: 0, cy: 0, r: 0.06, fill: 'stroke' },
      { t: 'path', d: 'M -0.14 -0.32 A 0.2 0.2 0 0 1 0.14 -0.32 M -0.24 -0.42 A 0.32 0.32 0 0 1 0.24 -0.42', width: 0.04 },
    ],
    defaults: { quantity: 1 },
    materialName: 'Smarthome-hub/bro',
  },
  {
    id: 'motor',
    name: 'Motor',
    category: 'Varme og apparater',
    wallMounted: false,
    prims: circleWithText('M'),
    defaults: { quantity: 1 },
    materialName: 'Motor',
  },

  // Lavvolt og styring (24 V DC m.fl.)
  {
    id: 'sensor-pir',
    name: 'Bevægelsessensor (PIR), lavvolt',
    category: 'Lavvolt og styring',
    wallMounted: false,
    prims: lvBox('PIR', false),
    defaults: { mountingHeightMm: 2400, quantity: 1, currentMa: 15 },
    materialName: 'Bevægelsessensor 24 V',
    lowVoltage: true,
  },
  {
    id: 'sensor-temp',
    name: 'Temperatur-/fugtsensor, lavvolt',
    category: 'Lavvolt og styring',
    wallMounted: true,
    prims: lvBox('T/F', true),
    defaults: { mountingHeightMm: 1500, quantity: 1, currentMa: 10 },
    materialName: 'Temperatur-/fugtsensor',
    lowVoltage: true,
  },
  {
    id: 'sensor-door',
    name: 'Dør-/vindueskontakt (magnetkontakt)',
    category: 'Lavvolt og styring',
    wallMounted: true,
    prims: lvBox('MK', true),
    defaults: { mountingHeightMm: 2000, quantity: 1, currentMa: 0 },
    materialName: 'Magnetkontakt',
    lowVoltage: true,
  },
  {
    id: 'sensor-light',
    name: 'Lyssensor, lavvolt',
    category: 'Lavvolt og styring',
    wallMounted: false,
    prims: lvBox('LUX', false),
    defaults: { mountingHeightMm: 2400, quantity: 1, currentMa: 10 },
    materialName: 'Lyssensor',
    lowVoltage: true,
  },
  {
    id: 'sensor-water',
    name: 'Vand-/lækagesensor, lavvolt',
    category: 'Lavvolt og styring',
    wallMounted: true,
    prims: lvBox('VAND', true, 0.66, 0.44, 0.17),
    defaults: { mountingHeightMm: 50, quantity: 1, currentMa: 10 },
    materialName: 'Lækagesensor',
    lowVoltage: true,
  },
  {
    id: 'sensor-egen',
    name: 'Egen enhed (sensor/aktuator), lavvolt',
    category: 'Lavvolt og styring',
    wallMounted: false,
    prims: lvBox('S', false, 0.5, 0.44, 0.24),
    defaults: { mountingHeightMm: 1500, quantity: 1, currentMa: 50 },
    materialName: 'Egen sensor/enhed',
    lowVoltage: true,
  },
  {
    id: 'styring',
    name: 'Styring (ESP32, Raspberry Pi, PLC …)',
    category: 'Lavvolt og styring',
    wallMounted: false,
    prims: [...lvBox('STY', false, 0.8, 0.5, 0.2), { t: 'path', d: 'M -0.3 0.25 L -0.3 0.33 M -0.1 0.25 L -0.1 0.33 M 0.1 0.25 L 0.1 0.33 M 0.3 0.25 L 0.3 0.33', width: 0.03 }],
    defaults: { mountingHeightMm: 1500, quantity: 1, currentMa: 100 },
    materialName: 'Styring',
    lowVoltage: true,
    controller: true,
  },
];

export const SYMBOLS: SymbolDef[] = S;

const byId = new Map(S.map((s) => [s.id, s]));

export function getSymbol(id: string): SymbolDef {
  return (
    byId.get(id) ?? {
      id,
      name: `Ukendt symbol (${id})`,
      category: 'Tavler og dåser',
      wallMounted: false,
      prims: [
        { t: 'rect', x: -0.3, y: -0.3, w: 0.6, h: 0.6, fill: 'bg' },
        { t: 'text', x: 0, y: 0, text: '?', size: 0.4 },
      ],
    }
  );
}
