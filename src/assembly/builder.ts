/**
 * "Byg stikkontakt/afbryder" (v0.33): komponenten bygges fag for fag (fx 1 modul afbryder over 1½ modul stikkontakt),
 * og programmet finder selv delene: indsatser, tangenter, blindafdækning, ramme, dåse/underlag og evt. teknikramme.
 * Delene tages fra Mine varer, når der findes en vare med samme navn (i et sæt i samme serie eller en vare koblet til
 * delens linje i materialelisten); ellers står delen med navn, så den kan få et EL-nr. (huskes til næste gang).
 * Resultatet er ét symbol ("Én måde", v0.26): den første indsats er symbolets egen, de øvrige med funktion får egne klemmer.
 * Ren: ingen stores – kataloget og standardsættene gives med.
 */
import type { AssemblyPart, AssemblyRole, CatalogItem, DeviceAssembly, InsertFace, InsertFn, MountKind, SeriesId } from '../model/types';
import { itemForKey } from '../catalog/catalog';
import { DEFAULT_KITS, fmtMod, MOUNT_LABEL, NEEDS_COVER, SERIES } from './catalog';
import { FN_SHORT, FN_SYMBOL, newUid } from './units';

export type BuilderMount = Exclude<MountKind, 'påvæg'>;
export const BUILDER_MOUNTS: BuilderMount[] = ['indmuring', 'forfra', 'hulmur', 'panel'];

export type BuilderCompId = 'stik-jord' | 'stik' | 'stik-usb' | 'afb-1' | 'afb-2' | 'korr' | 'kryds' | 'krone' | 'tryk' | 'daemper' | 'data' | 'antenne' | 'blind';

export interface BuilderComp {
  id: BuilderCompId;
  label: string;
  /** Kort navn til oversigter. */
  short: string;
  fn?: InsertFn;
  face?: InsertFace;
  /** Symbolet, hvis standardsæt giver indsatsens og tangentens navn (og symbolet, når den er den første). */
  symbolId?: string;
  /** Mulige bredder i moduler; den første er standard. */
  modules: number[];
  kind: 'stik' | 'afbryder' | 'andet';
}

export const BUILDER_COMPS: BuilderComp[] = [
  { id: 'stik-jord', label: 'Stikkontakt m/jord', short: 'Stik m/jord', fn: 'socket', face: 'stik-jord', symbolId: 'stik-1j', modules: [1.5], kind: 'stik' },
  { id: 'stik', label: 'Stikkontakt uden jord', short: 'Stik u/jord', fn: 'socket-noearth', face: 'stik', symbolId: 'stik-1', modules: [1.5], kind: 'stik' },
  { id: 'stik-usb', label: 'Stikkontakt m/USB', short: 'Stik m/USB', fn: 'socket', face: 'stik-usb', symbolId: 'stik-usb', modules: [1.5], kind: 'stik' },
  { id: 'afb-1', label: 'Afbryder 1-polet', short: 'Afbryder', fn: 'switch1', face: 'afbryder', symbolId: 'afb-1', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'afb-2', label: 'Afbryder 2-polet', short: '2-pol. afbryder', fn: 'switch2pol', face: 'afbryder', symbolId: 'afb-2', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'korr', label: 'Korrespondance', short: 'Korr.', fn: 'korr', face: 'afbryder', symbolId: 'afb-korr', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'kryds', label: 'Krydsafbryder', short: 'Kryds', fn: 'kryds', face: 'afbryder', symbolId: 'afb-kryds', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'krone', label: 'Krone-/serieafbryder', short: 'Krone', fn: 'krone', face: 'afbryder', symbolId: 'afb-krone', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'tryk', label: 'Trykknap', short: 'Tryk', fn: 'push', face: 'tryk', symbolId: 'afb-tryk', modules: [1, 1.5], kind: 'afbryder' },
  { id: 'daemper', label: 'Lysdæmper', short: 'Dæmper', fn: 'dimmer', face: 'dæmper', symbolId: 'afb-dim', modules: [1.5, 1], kind: 'afbryder' },
  { id: 'data', label: 'Datastik', short: 'Data', face: 'data', symbolId: 'data', modules: [1, 1.5], kind: 'andet' },
  { id: 'antenne', label: 'Antennestik', short: 'Antenne', face: 'antenne', symbolId: 'antenne', modules: [1.5], kind: 'andet' },
  { id: 'blind', label: 'Blindafdækning', short: 'Blind', modules: [0.5, 1, 1.5], kind: 'andet' },
];
export const builderComp = (id: BuilderCompId) => BUILDER_COMPS.find((c) => c.id === id)!;

export interface BuilderItem {
  comp: BuilderCompId;
  modules: number;
}

export interface BuilderConfig {
  series: SeriesId;
  /** Fagene (dåserne) med indsatserne oppefra og ned. */
  fag: BuilderItem[][];
  /** Flere fag: ved siden af hinanden eller under hinanden. */
  arrange: 'vandret' | 'lodret';
  mount: BuilderMount;
  /** Teknikramme i hvert fag. */
  technic: boolean;
}

export const DEFAULT_BUILDER: BuilderConfig = { series: 'fuga', fag: [[{ comp: 'stik-jord', modules: 1.5 }]], arrange: 'vandret', mount: 'indmuring', technic: false };

/** Hvor delen kom fra: standardsættet, en vare koblet til linjen, et sæt i Mine varer – eller ingen (mangler EL-nr.). */
export type PartSource = 'kit' | 'key' | 'set' | null;

export interface BuiltPartInfo {
  /** Indeks i `assembly.parts`. */
  index: number;
  role: AssemblyRole;
  name: string;
  qty: number;
  /** Materialelistens nøgle for en del uden EL-nr. */
  key: string;
  elNumber?: string;
  source: PartSource;
  /** Varen i Mine varer (når delen er fundet via linjens nøgle). */
  itemId?: string;
  itemName?: string;
}

export interface BuildResult {
  symbolId: string;
  assembly: DeviceAssembly;
  parts: BuiltPartInfo[];
  /** Fagenes størrelse i moduler. */
  sizes: number[];
  /** Hvad symbolet består af (til teksten i dialogen). */
  units: string[];
  warnings: string[];
  error?: string;
}

export interface BuilderContext {
  /** Varerne i Mine varer (inkl. projektets kopi). */
  items: CatalogItem[];
  /** Ejerens standardsæt pr. symbol (fra kataloget). */
  kits: Record<string, DeviceAssembly>;
}

const SERIES_PARTS = new Set<AssemblyRole>(['indsats', 'tangent', 'ramme', 'blind', 'teknik']);

/** Delens navn i en anden serie end standard (FUGA): "Ramme 1½ modul (Opus)". Dåser er fælles for serierne. */
export function seriesPartName(name: string, role: AssemblyRole, series: SeriesId): string {
  if (!SERIES_PARTS.has(role) || series === 'fuga' || series === 'generisk') return name;
  const short = SERIES.find((s) => s.id === series)?.short;
  return short && !name.includes(`(${short})`) ? `${name} (${short})` : name;
}

/** Skift "1 modul" til "1½ modul" i et navn (eller tilføj størrelsen). */
export function resizedName(name: string, from: number | undefined, to: number): string {
  if (from !== undefined && Math.abs(from - to) < 0.01) return name;
  const b = `${fmtMod(to)} modul`;
  if (from !== undefined) {
    const a = `${fmtMod(from)} modul`;
    if (name.includes(a)) return name.replace(a, b);
  }
  return /modul/.test(name) ? name : `${name} ${b}`;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
export const partKey = (role: AssemblyRole, name: string) => `del:${role}:${name}`;

/** Dåsens/underlagets navn: standarddåsen til 1½ modul, større fag med størrelsen. */
export function mountName(mount: MountKind, size: number, fag: number): string {
  return `${MOUNT_LABEL[mount]}${size > 1.51 ? ` ${fmtMod(size)} modul` : ''}${fag > 1 ? `${size > 1.51 ? ',' : ''} ${fag}-fag` : ''}`;
}

export function frameName(size: number, fag: number): string {
  return `Ramme ${fag > 1 ? `${fag} × ` : ''}${fmtMod(size)} modul`;
}

/** Standardsættet for et symbol i serien: ejerens (samme serie), ellers programmets. `own` = ejerens. */
function kitFor(symbolId: string | undefined, series: SeriesId, ctx: BuilderContext): { kit?: DeviceAssembly; own: boolean } {
  if (!symbolId) return { own: false };
  const own = ctx.kits[symbolId];
  if (own && own.series === series) return { kit: own, own: true };
  return { kit: DEFAULT_KITS[symbolId], own: false };
}

/** Byg komponenten ud fra valgene. */
export function buildComponent(cfg: BuilderConfig, ctx: BuilderContext, uid: () => string = newUid): BuildResult {
  const warnings: string[] = [];
  const fag = cfg.fag.length ? cfg.fag : [[]];
  const all = fag.flatMap((f, k) => f.map((it) => ({ ...it, column: k, c: builderComp(it.comp) })));
  const real = all.filter((x) => x.c.id !== 'blind');
  const empty: BuildResult = { symbolId: '', assembly: { series: cfg.series, parts: [] }, parts: [], sizes: [], units: [], warnings };
  if (!real.length) return { ...empty, error: 'Vælg mindst én stikkontakt, afbryder eller andet stik.' };

  // Fagenes størrelse: ét fag = det, der sidder i det; flere fag = lige store (det største), resten lukkes med blind
  const content = fag.map((f) => f.reduce((s, it) => s + it.modules, 0));
  const P = fag.length;
  const size = Math.max(...content);
  const sizes = fag.map(() => size);
  content.forEach((c, k) => {
    if (c > 2.51) warnings.push(`Fag ${k + 1} fylder ${fmtMod(c)} modul – tjek, at der findes ramme og dåse i den størrelse.`);
    if (P > 1 && c < 0.01) warnings.push(`Fag ${k + 1} er tomt og lukkes med blindafdækning.`);
  });

  // Symbolet: kun stikkontakter med jord (op til 3) → dobbelt/tredobbelt stikkontakt; ellers den første indsats
  const onlyEarth = real.every((x) => x.c.id === 'stik-jord') && real.length <= 3;
  const symbolId = onlyEarth ? `stik-${real.length}j` : real[0].c.symbolId!;
  const units: string[] = [];

  const parts: AssemblyPart[] = [];
  const src: PartSource[] = [];
  const push = (p: AssemblyPart, s: PartSource = null) => {
    parts.push(p);
    src.push(s);
  };

  // Indsatser og blindafdækninger fag for fag, oppefra og ned
  const covers = new Map<string, { qty: number; modules: number; el?: string; own: boolean }>();
  fag.forEach((f, k) => {
    for (const it of f) {
      const c = builderComp(it.comp);
      if (c.id === 'blind') {
        push({ role: 'blind', name: seriesPartName(`Blindafdækning ${fmtMod(it.modules)} modul`, 'blind', cfg.series), modules: it.modules, ...(P > 1 ? { column: k } : {}) });
        continue;
      }
      const { kit, own } = kitFor(onlyEarth ? 'stik-1j' : c.symbolId, cfg.series, ctx);
      const ki = kit?.parts.find((p) => p.role === 'indsats');
      const same = ki?.modules === undefined || Math.abs(ki.modules - it.modules) < 0.01;
      let name = ki ? resizedName(ki.name, ki.modules, it.modules) : `${c.label} ${fmtMod(it.modules)} modul`;
      if (!own) name = seriesPartName(name, 'indsats', cfg.series);
      // Programmets EL-nr. gælder kun FUGA i samme størrelse
      const el = same && ki?.elNumber && (own || cfg.series === 'fuga') ? ki.elNumber : undefined;
      const p: AssemblyPart = { role: 'indsats', name, modules: it.modules, face: c.face, ...(el ? { elNumber: el } : {}), ...(P > 1 ? { column: k } : {}) };
      push(p, el ? 'kit' : null);
      // Tangent/knap til afbrydere
      if (c.face && NEEDS_COVER.has(c.face)) {
        const kt = kit?.parts.find((x) => x.role === 'tangent');
        let tn = kt ? resizedName(kt.name, kt.modules, it.modules) : `Tangent ${fmtMod(it.modules)} modul`;
        if (!own) tn = seriesPartName(tn, 'tangent', cfg.series);
        const tel = kt?.elNumber && (kt.modules === undefined || Math.abs(kt.modules - it.modules) < 0.01) && (own || cfg.series === 'fuga') ? kt.elNumber : undefined;
        const cur = covers.get(tn);
        if (cur) cur.qty++;
        else covers.set(tn, { qty: 1, modules: it.modules, el: tel, own });
      }
    }
    const free = size - content[k];
    if (free > 0.01) push({ role: 'blind', name: seriesPartName(`Blindafdækning ${fmtMod(free)} modul`, 'blind', cfg.series), modules: free, ...(P > 1 ? { column: k } : {}) });
  });

  // Funktioner: den første indsats er symbolets egen; de øvrige med funktion får egne klemmer (enheder)
  const inserts = parts.filter((p) => p.role === 'indsats');
  inserts.forEach((p, i) => {
    const x = real[i];
    if (i === 0) {
      units.push(onlyEarth ? (real.length > 1 ? `${real.length} × stikkontakt m/jord` : 'Stikkontakt m/jord') : x.c.label);
      return;
    }
    if (onlyEarth) return;
    if (x.c.fn) {
      p.fn = x.c.fn;
      p.uid = uid();
      if (x.c.symbolId && x.c.symbolId !== FN_SYMBOL[x.c.fn]) p.fromSymbolId = x.c.symbolId;
      units.push(`${FN_SHORT[x.c.fn].toLowerCase()} (egne klemmer)`);
    } else units.push(`${x.c.short.toLowerCase()} (kun materiel)`);
  });

  for (const [name, c] of covers) push({ role: 'tangent', name, modules: c.modules, ...(c.qty > 1 ? { qty: c.qty } : {}), ...(c.el ? { elNumber: c.el } : {}) }, c.el ? 'kit' : null);
  push({ role: 'ramme', name: seriesPartName(frameName(size, P), 'ramme', cfg.series), modules: size * P, positions: P });
  push({ role: 'underlag', name: mountName(cfg.mount, size, P), mount: cfg.mount, positions: P });
  if (cfg.technic) push({ role: 'teknik', name: seriesPartName(`Teknikramme ${fmtMod(size)} modul`, 'teknik', cfg.series), modules: size, ...(P > 1 ? { qty: P } : {}) });

  // Find delene i Mine varer
  const pool = setPool(cfg.series, ctx);
  const info: BuiltPartInfo[] = parts.map((p, index) => {
    const key = partKey(p.role, p.name);
    const base = { index, role: p.role, name: p.name, qty: p.qty ?? 1, key };
    if (p.elNumber) return { ...base, elNumber: p.elNumber, source: src[index] ?? 'kit' };
    const it = itemForKey(ctx.items, key);
    if (it) return { ...base, source: 'key' as const, itemId: it.id, itemName: it.name, ...(it.elNumber ? { elNumber: it.elNumber } : {}) };
    const el = pool.get(`${p.role}|${norm(p.name)}`);
    if (el) {
      p.elNumber = el;
      return { ...base, elNumber: el, source: 'set' as const };
    }
    return { ...base, source: null };
  });

  const assembly: DeviceAssembly = { series: cfg.series, parts, ...(P > 1 ? { arrange: cfg.arrange } : {}) };
  return { symbolId, assembly, parts: info, sizes, units, warnings };
}

/** EL-nr. pr. del (rolle + navn) fra sættene i Mine varer i serien – og programmets FUGA-sæt. */
function setPool(series: SeriesId, ctx: BuilderContext): Map<string, string> {
  const m = new Map<string, string>();
  const add = (parts: AssemblyPart[]) => {
    for (const p of parts) if (p.elNumber?.trim()) m.set(`${p.role}|${norm(p.name)}`, p.elNumber.trim());
  };
  if (series === 'fuga') for (const k of Object.values(DEFAULT_KITS)) add(k.parts);
  for (const it of ctx.items) if (it.parts?.length && (it.series ?? 'generisk') === series) add(it.parts);
  for (const k of Object.values(ctx.kits)) if (k.series === series) add(k.parts);
  return m;
}

// --- Husk og vis ----------------------------------------------------------------------

/** Kort tekst for en kombination, fx "Afbryder 1 + Stik m/jord 1½ | Stik m/jord 1½". */
export function configSummary(cfg: BuilderConfig): string {
  return cfg.fag.map((f) => f.map((it) => `${builderComp(it.comp).short} ${fmtMod(it.modules)}`).join(' + ') || 'tomt').join(cfg.arrange === 'lodret' ? ' / ' : ' | ');
}

const SERIES_IDS = new Set(SERIES.map((s) => s.id));
const COMP_IDS = new Set(BUILDER_COMPS.map((c) => c.id));

/** Læs en gemt kombination (ugyldige dele springes over). */
export function parseConfig(x: unknown): BuilderConfig | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.fag)) return null;
  const fag = (o.fag as unknown[])
    .filter(Array.isArray)
    .map((f) =>
      (f as unknown[])
        .filter((it): it is BuilderItem => !!it && typeof it === 'object' && COMP_IDS.has((it as BuilderItem).comp) && typeof (it as BuilderItem).modules === 'number')
        .map((it) => ({ comp: it.comp, modules: builderComp(it.comp).modules.includes(it.modules) ? it.modules : builderComp(it.comp).modules[0] })),
    );
  if (!fag.length || !fag.some((f) => f.length)) return null;
  return {
    series: SERIES_IDS.has(o.series as SeriesId) ? (o.series as SeriesId) : 'fuga',
    fag,
    arrange: o.arrange === 'lodret' ? 'lodret' : 'vandret',
    mount: BUILDER_MOUNTS.includes(o.mount as BuilderMount) ? (o.mount as BuilderMount) : 'indmuring',
    technic: o.technic === true,
  };
}

export const sameConfig = (a: BuilderConfig, b: BuilderConfig) => JSON.stringify(a) === JSON.stringify(b);
