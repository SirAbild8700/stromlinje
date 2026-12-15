/**
 * Saddeltag med gitterspær: geometri ud fra ydervæggene og tagets mål.
 *
 * Lokale koordinater: a = langs kippen, c = på tværs. u = vandret afstand ind fra den nærmeste tagfods
 * murflade (yderside); negativ i udhænget. Alle højder er mm over arkets gulv.
 */
import { cacheable } from '../model/drafting';
import { exteriorWallTopMm, roofBearingMm } from '../model/heights';
import type { Point, ProjectSettings, Roof, Sheet } from '../model/types';
import { wallPolygons } from '../model/walls';

export const ROOF_DEFAULTS: Roof = {
  kind: 'saddeltag',
  truss: 'gitterspær',
  ridge: 'auto',
  pitchDeg: 25,
  eaveOverhangMm: 500,
  gableOverhangMm: 300,
  trussSpacingMm: 900,
  topChordMm: 120,
  bottomChordMm: 120,
  chordWidthMm: 45,
  ceilingBuildUpMm: 45,
  soffit: 'vandret',
  covering: 'tegl',
};

export const COVERING_LABEL: Record<Roof['covering'], string> = {
  tegl: 'Tegl',
  betontagsten: 'Betontagsten',
  fibercement: 'Fibercement (eternit)',
  tagpap: 'Tagpap',
  stål: 'Ståltag',
};

/** Tagdækningens tykkelse inkl. lægter (vejledende), mm. */
export const COVERING_THICKNESS: Record<Roof['covering'], number> = { tegl: 70, betontagsten: 70, fibercement: 50, tagpap: 40, stål: 45 };

export const SOFFIT_LABEL: Record<Roof['soffit'], string> = {
  vandret: 'Vandret beklædning',
  skrå: 'Skrå beklædning (under spærene)',
  åben: 'Åbent udhæng (synlige spærender)',
};

/** Beklædningsbrættets tykkelse og afstand under spærenden, mm. */
export const SOFFIT_BOARD_MM = 15;
const SOFFIT_DROP_MM = 20;

export type RoofZone = 'inde' | 'tagfod' | 'gavl' | 'ude';

export interface RoofGeom {
  roof: Roof;
  /** Ydervæggenes yderside (murkrone). */
  rect: { x0: number; y0: number; x1: number; y1: number };
  /** Kippens retning på tegningen. */
  axis: 'x' | 'y';
  a0: number;
  a1: number;
  c0: number;
  c1: number;
  /** Bygningens længde langs kippen og bredde på tværs (udvendigt), mm. */
  L: number;
  W: number;
  /** Ydervæggenes tykkelse. */
  tE: number;
  /** Vægtop og underflangens underside over gulvet. */
  wallTop: number;
  Hb: number;
  tan: number;
  cos: number;
  /** Overflangens lodrette tykkelse. */
  topV: number;
  e: number;
  g: number;
  /** Spærenes placering langs kippen. */
  trusses: number[];
  /** Den faktiske afstand mellem spærene. */
  spacing: number;
  /** Vandret udhængsbeklædnings underside. */
  zSoffit: number;
  /** Tagfladens top ved kippen. */
  ridgeTop: number;
  /** Omridset ikke er et rektangel (fx vinkelhus) – taget dækker hele omridset. */
  notRectangular: boolean;
}

/** Overflangens underside i afstanden u fra tagfodens murflade. */
export const zU = (g: RoofGeom, u: number) => g.Hb + g.roof.bottomChordMm + Math.min(u, g.W - u) * g.tan;
/** Overflangens overside. */
export const zT = (g: RoofGeom, u: number) => zU(g, u) + g.topV;
/** Tagfladens overside (tagdækning inkl. lægter). */
export const zRoof = (g: RoofGeom, u: number) => zT(g, u) + COVERING_THICKNESS[g.roof.covering] / g.cos;

const geomCache = new WeakMap<Sheet['walls'], Map<string, RoofGeom | null>>();

/** Tagets geometri for arket (null hvis arket ikke har tag eller vægge). */
export function roofGeom(sheet: Sheet, settings: ProjectSettings): RoofGeom | null {
  const roof = sheet.roof;
  if (!roof) return null;
  // Midt i en ændring regnes taget uden at gemme det (se model/drafting.ts).
  if (!cacheable(sheet)) return computeGeom(roof, sheet, settings);
  const key = JSON.stringify([roof, settings.ceilingHeightMm]);
  let m = geomCache.get(sheet.walls);
  if (!m) geomCache.set(sheet.walls, (m = new Map()));
  if (m.has(key)) return m.get(key)!;
  const g = computeGeom(roof, sheet, settings);
  if (m.size > 20) m.clear();
  m.set(key, g);
  return g;
}

function computeGeom(roof: Roof, sheet: Sheet, settings: ProjectSettings): RoofGeom | null {
  const ext = sheet.walls.filter((w) => w.kind === 'ydervæg');
  const ws = ext.length ? ext : sheet.walls;
  if (!ws.length) return null;
  const polys = wallPolygons(sheet.walls);
  const pts = ws.flatMap((w) => polys.get(w.id) ?? [w.a, w.b]);
  const rect = {
    x0: Math.min(...pts.map((p) => p.x)),
    y0: Math.min(...pts.map((p) => p.y)),
    x1: Math.max(...pts.map((p) => p.x)),
    y1: Math.max(...pts.map((p) => p.y)),
  };
  if (rect.x1 - rect.x0 < 500 || rect.y1 - rect.y0 < 500) return null;
  const tE = Math.max(...ws.map((w) => w.thicknessMm));
  // Ligger alle ydervægge langs omridset? Ellers er bygningen ikke rektangulær.
  const tol = tE + 5;
  const onEdge = (p: Point) => p.x - rect.x0 < tol || rect.x1 - p.x < tol || p.y - rect.y0 < tol || rect.y1 - p.y < tol;
  const notRectangular = ext.length > 0 && ext.some((w) => !onEdge(w.a) || !onEdge(w.b));
  const axis = roof.ridge === 'auto' ? (rect.x1 - rect.x0 >= rect.y1 - rect.y0 ? 'x' : 'y') : roof.ridge;
  const [a0, a1, c0, c1] = axis === 'x' ? [rect.x0, rect.x1, rect.y0, rect.y1] : [rect.y0, rect.y1, rect.x0, rect.x1];
  const L = a1 - a0;
  const W = c1 - c0;
  const rad = (Math.min(60, Math.max(5, roof.pitchDeg)) * Math.PI) / 180;
  const tan = Math.tan(rad);
  const cos = Math.cos(rad);
  const wallTop = exteriorWallTopMm(sheet, settings);
  const Hb = roofBearingMm(roof, sheet, settings);
  // Spærene fordeles jævnt mellem gavlvæggenes midte.
  const span = Math.max(1, L - tE);
  const n = Math.max(1, Math.ceil(span / Math.max(300, roof.trussSpacingMm) - 1e-6));
  const spacing = span / n;
  const trusses = Array.from({ length: n + 1 }, (_, i) => a0 + tE / 2 + i * spacing);
  const geo: RoofGeom = {
    roof,
    rect,
    axis,
    a0,
    a1,
    c0,
    c1,
    L,
    W,
    tE,
    wallTop,
    Hb,
    tan,
    cos,
    topV: roof.topChordMm / cos,
    e: Math.max(0, roof.eaveOverhangMm),
    g: Math.max(0, roof.gableOverhangMm),
    trusses,
    spacing,
    zSoffit: 0,
    ridgeTop: 0,
    notRectangular,
  };
  geo.zSoffit = zU(geo, -geo.e) - SOFFIT_DROP_MM;
  geo.ridgeTop = zRoof(geo, W / 2);
  return geo;
}

// --- Koordinater -----------------------------------------------------------------------

export function toLocal(g: RoofGeom, p: Point): { a: number; c: number } {
  return g.axis === 'x' ? { a: p.x, c: p.y } : { a: p.y, c: p.x };
}

export function fromLocal(g: RoofGeom, a: number, c: number): Point {
  return g.axis === 'x' ? { x: a, y: c } : { x: c, y: a };
}

/** Vandret afstand ind fra nærmeste tagfods murflade (negativ i udhænget). */
export function crossU(g: RoofGeom, c: number): number {
  return Math.min(c - g.c0, g.c1 - c);
}

export function zoneAt(g: RoofGeom, p: Point): RoofZone {
  const { a, c } = toLocal(g, p);
  const inA = a >= g.a0 && a <= g.a1;
  const inC = c >= g.c0 && c <= g.c1;
  if (inA && inC) return 'inde';
  if (a < g.a0 - g.g || a > g.a1 + g.g || c < g.c0 - g.e || c > g.c1 + g.e) return 'ude';
  return inC ? 'gavl' : 'tagfod';
}

/** Tagfodens omrids (tagets yderkant) i planen. */
export function roofOutline(g: RoofGeom): Point[] {
  const A0 = g.a0 - g.g;
  const A1 = g.a1 + g.g;
  const C0 = g.c0 - g.e;
  const C1 = g.c1 + g.e;
  return [fromLocal(g, A0, C0), fromLocal(g, A1, C0), fromLocal(g, A1, C1), fromLocal(g, A0, C1)];
}

// --- Udhænget ------------------------------------------------------------------------------

/** Undersiden af udhænget (hvor en spot/sensor sidder) i punktet p. */
export function soffitHeightAt(g: RoofGeom, p: Point): number {
  const { c } = toLocal(g, p);
  const u = crossU(g, c);
  const zone = zoneAt(g, p);
  if (zone === 'tagfod') {
    if (g.roof.soffit === 'vandret') return g.zSoffit;
    if (g.roof.soffit === 'skrå') return zU(g, u) - SOFFIT_BOARD_MM;
    return zU(g, u);
  }
  // Gavludhæng: beklædningen følger taghældningen.
  return zU(g, Math.max(u, 0)) - SOFFIT_BOARD_MM;
}

/** Plads over udhængsbeklædningen til indbygning (spots), mm. 0 = ingen beklædning. */
export function recessSpaceAt(g: RoofGeom, p: Point): number {
  const zone = zoneAt(g, p);
  if (zone === 'gavl') return g.roof.topChordMm;
  if (zone !== 'tagfod') return 0;
  if (g.roof.soffit === 'åben') return 0;
  if (g.roof.soffit === 'skrå') return g.roof.topChordMm;
  const u = crossU(g, toLocal(g, p).c);
  return Math.max(0, zU(g, u) - g.zSoffit - SOFFIT_BOARD_MM);
}

// --- Spærene -------------------------------------------------------------------------------

/** Nærmeste spær (indeks) langs kippen. */
export function nearestTruss(g: RoofGeom, a: number): number {
  let best = 0;
  for (let i = 1; i < g.trusses.length; i++) if (Math.abs(g.trusses[i] - a) < Math.abs(g.trusses[best] - a)) best = i;
  return best;
}

/** Afstand fra spærets midte til en dåse på siden af spæret, mm. */
export const BOX_SIDE_MM = 45;

/** Flyt et punkt ind på siden af nærmeste spær (inden for ydervæggene). */
export function snapToTruss(g: RoofGeom, p: Point): Point {
  const { a, c } = toLocal(g, p);
  const t = g.trusses[nearestTruss(g, a)];
  const side = a >= t ? 1 : -1;
  const off = g.roof.chordWidthMm / 2 + BOX_SIDE_MM / 2;
  let aa = t + side * off;
  // Gavlspærene: dåsen sidder på indersiden.
  if (aa < g.a0 + g.tE) aa = t + off;
  if (aa > g.a1 - g.tE) aa = t - off;
  const cc = Math.min(g.c1 - g.tE - 50, Math.max(g.c0 + g.tE + 50, c));
  return fromLocal(g, Math.round(aa), Math.round(cc));
}

/** Højden (midten) for en dåse på underflangen eller overflangen i punktet p. */
export function trussMountHeight(g: RoofGeom, p: Point, on: 'underflange' | 'overflange'): number {
  if (on === 'underflange') return g.Hb + g.roof.bottomChordMm / 2;
  const u = Math.max(g.tE, crossU(g, toLocal(g, p).c));
  return zU(g, u) + g.topV / 2;
}

/** Fri højde i loftrummet (fra underflangens overside til overflangens underside) i punktet p. */
export function atticHeadroomAt(g: RoofGeom, p: Point): number {
  const u = crossU(g, toLocal(g, p).c);
  return Math.max(0, zU(g, u) - g.Hb - g.roof.bottomChordMm);
}

/** Antal spær og deres samlede længder (vejledende) – til oversigten. */
export function trussSummary(g: RoofGeom) {
  const topLen = (g.W / 2 + g.e) / g.cos;
  return { count: g.trusses.length, spacing: g.spacing, topChordM: (2 * topLen) / 1000, bottomChordM: g.W / 1000, ridgeHeight: g.ridgeTop };
}

// --- Kabler under taget ----------------------------------------------------------------

/**
 * Kablets vandrette forløb under taget: punkter, hvor det krydser murfladerne, indsættes, og højden
 * holdes under spærenes underside (fx ud over muren og ud i udhænget).
 */
export function roofCableRun(g: RoofGeom, plan: Point[], route: number): { p: Point; h: number }[] {
  const pts: Point[] = [];
  const lines: { key: 'a' | 'c'; v: number }[] = [
    { key: 'c', v: g.c0 },
    { key: 'c', v: g.c1 },
    { key: 'a', v: g.a0 },
    { key: 'a', v: g.a1 },
  ];
  for (let i = 0; i < plan.length; i++) {
    if (i > 0) {
      const p = toLocal(g, plan[i - 1]);
      const q = toLocal(g, plan[i]);
      const cuts: { t: number; pt: Point }[] = [];
      for (const ln of lines) {
        const pv = p[ln.key];
        const qv = q[ln.key];
        if ((pv - ln.v) * (qv - ln.v) < 0) {
          const t = (ln.v - pv) / (qv - pv);
          cuts.push({ t, pt: fromLocal(g, p.a + (q.a - p.a) * t, p.c + (q.c - p.c) * t) });
        }
      }
      cuts.sort((x, y) => x.t - y.t).forEach((x) => pts.push(x.pt));
    }
    pts.push(plan[i]);
  }
  return pts.map((p) => {
    if (zoneAt(g, p) === 'ude') return { p, h: route };
    const u = crossU(g, toLocal(g, p).c);
    return { p, h: Math.min(route, zU(g, u) - 20) };
  });
}
