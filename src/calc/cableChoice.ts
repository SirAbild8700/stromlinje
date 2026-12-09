/**
 * Kabelvalg (v0.30): prøv andre tværsnit på en gruppes kabelstykker og se spændingsfaldet, tabet i kablerne og om det
 * kan betale sig. Rene funktioner – siden er `pages/CableChoicePage.tsx`.
 *
 * - Spændingsfaldet regnes som i gruppeskemaet (hele gruppens strøm ud til det fjerneste symbol), så kravet er det samme
 *   som i gruppeskemaet og regeltjekket. Kun stykkerne på vejen til det fjerneste symbol tæller.
 * - Tabet regnes pr. kabelstykke med den strøm, der faktisk løber i stykket: summen af den typiske last bagved (set fra
 *   tavlen). Tab = antal belastede ledere × ρ × L / S × I² (enfaset: fase og nul; 3-faset: tre faser).
 * - Energi pr. år = tab × driftstimer (tabellen 'kabelvalg' efter kredsart, gruppens egne timer, eller gruppens kWh
 *   omregnet ved den typiske effekt). Kroner = kWh × elpris (inkl. moms), så kabelpriserne regnes også med moms.
 */
import { sheetUnits, unitDevice } from '../assembly/units';
import { allItems, itemForKey, type Catalog } from '../catalog/catalog';
import { cableSpecLabel } from '../model/catalog';
import { cableLength } from '../model/cable';
import type { CableSpec, Group, Project } from '../model/types';
import { pickQuote, priceFor, type PriceBook, type SupplierId } from '../prices/pricebook';
import { BOARD_SYMBOLS, cableIz, groupSheetTree, loadedConductors, overloadOk, phaseCurrent, typicalPowerW, vdropPctFor, type GroupCalc } from './dimension';
import { CC, CC_KIND_ROW, PARAM, type Tables } from './tables';

/** Tværsnit, der kan prøves (mm²). */
export const CHOICE_SIZES = [1.5, 2.5, 4, 6, 10, 16, 25];

export interface Piece {
  cableId: string;
  sheetId: string;
  fromId?: string;
  toId?: string;
  spec: CableSpec;
  /** Elektrisk længde (m), uden spild – til spændingsfald og tab. */
  lengthM: number;
  /** Længde til indkøb (m), med spild – til prisen. */
  buyM: number;
  /** Typisk strøm i stykket (A). */
  currentA: number;
  /** Lederens modstand (Ω·mm²/m) ved driftstemperatur. */
  rho: number;
  /** Stykket ligger på vejen til det fjerneste symbol og tæller i spændingsfaldet. */
  onPath: boolean;
  /** Stykket har forbindelse til tavlen gennem gruppens kabler. */
  connected: boolean;
  /** Mindste tværsnit, hvor gruppens sikring beskytter kablet (In ≤ Iz og I2 ≤ 1,45 × Iz); null: kan ikke findes. */
  minSize: number | null;
}

export interface ChoiceModel {
  group: Group;
  base: GroupCalc;
  pieces: Piece[];
  loaded: 2 | 3;
  U0: number;
  /** Strømmen, spændingsfaldet regnes med (Ib, ellers In) – som i gruppeskemaet. */
  vdCurrentA: number;
  /** Timer pr. år ved typisk effekt (null: kan ikke regnes). */
  hours: number | null;
  hoursFrom: 'tabel' | 'gruppe' | 'kwh';
  /** Tabellens forslag til driftstimer for gruppens kredsart. */
  tableHours: number;
  /** Gruppens typiske effekt (W) – til omregning af kWh. */
  groupW: number;
  notes: string[];
}

export interface CablePrice {
  /** Materialelistens nøgle for kablet. */
  key: string;
  name: string;
  el: string;
  /** Pris pr. m (kr. ekskl. moms) eller null. */
  perM: number | null;
  source: 'grossist' | 'katalog' | 'projekt' | null;
  supplier: SupplierId | null;
  old: boolean;
  /** Grossistens enhed, når den ikke er meter (fx RL). Prisen bruges så ikke. */
  unitMismatch: string | null;
}

export interface ChoiceOptions {
  /** 'nyt': kun merprisen (kablerne er ikke trukket); 'udskiftning': hele prisen for det nye kabel + andre udgifter. */
  mode: 'nyt' | 'udskiftning';
  /** Andre udgifter ved udskiftning (kr. inkl. moms), regnes én gang, når mindst ét stykke skiftes. */
  extraKr: number;
  /** Elpris (kr./kWh inkl. moms). */
  pricePerKwh: number;
  /** Periode (år) til "sparet i alt". */
  years: number;
  /** Moms på kabelpriserne (%). */
  vatPct: number;
}

export interface PieceResult {
  piece: Piece;
  size: number;
  changed: boolean;
  lossBeforeW: number;
  lossAfterW: number;
  /** Sparet pr. år (kr.), null uden driftstid. */
  saveKrYear: number | null;
  /** Udgift (kr. inkl. moms), null når en pris mangler. */
  costKr: number | null;
  paybackYears: number | null;
}

export interface ChoiceResult {
  sizes: Record<string, number>;
  changed: number;
  vdLimit: number;
  vdropBefore: number | null;
  vdropAfter: number | null;
  lossBeforeW: number;
  lossAfterW: number;
  kwhBefore: number | null;
  kwhAfter: number | null;
  krBefore: number | null;
  krAfter: number | null;
  saveKrYear: number | null;
  /** Samlet udgift (kr. inkl. moms) eller null, når en pris mangler. */
  costKr: number | null;
  /** Kabeltyper uden pris (navne). */
  missingPrices: string[];
  paybackYears: number | null;
  /** Sparet i alt over perioden minus udgiften (kr.). */
  netKr: number | null;
  pieces: PieceResult[];
}

const NON_LOAD = (symbolId: string) => symbolId.startsWith('afb-') || symbolId === 'daase' || BOARD_SYMBOLS.has(symbolId);

/** Indstillingerne fra tabellen 'kabelvalg' (elpris, periode, moms). */
export function choiceDefaults(T: Tables): Omit<ChoiceOptions, 'mode' | 'extraKr'> {
  const v = (i: number) => T.get('kabelvalg').values[i][0];
  return { pricePerKwh: v(CC.price), years: v(CC.years), vatPct: v(CC.vat) };
}

/** Tabellens driftstimer for en kredsart. */
export function tableHoursFor(kind: string, T: Tables): number {
  return T.get('kabelvalg').values[CC.hoursFirst + (CC_KIND_ROW[kind] ?? CC_KIND_ROW.andet)][0];
}

/** Gruppens kabelstykker med strøm pr. stykke, vejen til det fjerneste symbol og driftstiden. */
export function choiceModel(project: Project, g: Group, base: GroupCalc, T: Tables): ChoiceModel {
  const U0 = project.settings.supply.voltageV || 230;
  const notes: string[] = [];
  // Lasten pr. symbol (typisk effekt; indsatser i gruppen tæller på deres symbol).
  const entries: { sheetId: string; deviceId: string; symbolId: string; w: number }[] = [];
  for (const sheet of project.sheets)
    for (const u of sheetUnits(sheet))
      if (u.groupId === g.id && !BOARD_SYMBOLS.has(u.symbolId)) entries.push({ sheetId: sheet.id, deviceId: unitDevice(u.id), symbolId: u.symbolId, w: typicalPowerW(u, T) });
  const typW = entries.reduce((s, e) => s + e.w, 0);
  const amps = new Map<(typeof entries)[number], number>();
  if (g.designCurrentA !== undefined) {
    // Ib angivet i hånden: fordelt efter effekten, ellers ligeligt på udtag og apparater.
    if (typW > 0) for (const e of entries) amps.set(e, (g.designCurrentA * e.w) / typW);
    else {
      const loads = entries.filter((e) => !NON_LOAD(e.symbolId));
      const list = loads.length ? loads : entries;
      for (const e of list) amps.set(e, g.designCurrentA / list.length);
      if (list.length) notes.push(`Ib = ${fmt(g.designCurrentA)} A er angivet på gruppen og fordelt ligeligt på ${list.length} ${list.length === 1 ? 'symbol' : 'symboler'}.`);
    }
  } else for (const e of entries) amps.set(e, phaseCurrent(e.w, g, U0));
  if (base.ib === null) notes.push('Belastningen er ukendt: angiv effekt på symbolerne eller Ib på gruppen for at regne tabet. Spændingsfaldet regnes med sikringens mærkestrøm.');

  const pathCables = new Set(base.path?.connected ? (base.path.cableIds ?? []) : []);
  const allOnPath = !!base.path && !base.path.connected;
  const pieces: Piece[] = [];
  let unconnected = false;
  for (const sheet of project.sheets) {
    const tree = groupSheetTree(project, sheet, g.id);
    if (!tree) continue;
    const current = new Map<string, number>();
    let unreached = 0;
    for (const [e, a] of amps) {
      if (e.sheetId !== sheet.id || !a) continue;
      if (!tree.dist.has(e.deviceId)) {
        unreached += a;
        continue;
      }
      let n = e.deviceId;
      for (let guard = 0; guard < 10000; guard++) {
        const p = tree.prev.get(n);
        if (!p) break;
        current.set(p.cableId, (current.get(p.cableId) ?? 0) + a);
        n = p.node;
      }
    }
    for (const c of tree.cables) {
      let minSize: number | null = null;
      for (const s of sizeChoices(c.spec.crossSectionMm2)) {
        const iz = cableIz({ ...c, spec: withSize(c.spec, s) }, sheet.id, g, T).iz;
        if (iz !== null && overloadOk(iz, g, T)) {
          minSize = s;
          break;
        }
      }
      const connected = (!!c.fromDeviceId && tree.dist.has(c.fromDeviceId)) || (!!c.toDeviceId && tree.dist.has(c.toDeviceId));
      let currentA = current.get(c.id) ?? 0;
      // Uden forbindelse til tavlen: regn forsigtigt med strømmen fra de symboler, der ikke kan nås.
      if (!connected && unreached > 0) {
        currentA = unreached;
        unconnected = true;
      }
      pieces.push({
        cableId: c.id,
        sheetId: sheet.id,
        fromId: c.fromDeviceId,
        toId: c.toDeviceId,
        spec: c.spec,
        lengthM: tree.lengthM.get(c.id)!,
        buyM: cableLength(c, project.settings, sheet).totalMm / 1000,
        currentA,
        rho: T.param(c.spec.conductor === 'Al' ? PARAM.rhoAlVd : PARAM.rhoCuVd),
        onPath: allOnPath || pathCables.has(c.id),
        connected,
        minSize,
      });
    }
  }
  if (unconnected) notes.push('Nogle kabler har ikke forbindelse til tavlen gennem gruppens kabler. De er regnet med strømmen fra de symboler, der ikke kan nås (forsigtigt skøn).');

  const groupW = base.typicalW > 0 ? base.typicalW : base.ib ? base.ib * U0 * (g.cosPhi ?? 1) * (g.phase === '3-faset' ? 3 : g.phase === '2-faset' ? 2 : 1) : 0;
  const tableHours = tableHoursFor(base.kind, T);
  let hours: number | null = tableHours;
  let hoursFrom: ChoiceModel['hoursFrom'] = 'tabel';
  if (g.usage?.kind === 'kwh' && g.usage.value !== undefined) {
    // Uden tal bruges tabellens timer (som ved "timer").
    hoursFrom = 'kwh';
    if (groupW > 0) hours = (g.usage.value * 1000) / groupW;
    else {
      hours = null;
      notes.push('Forbruget i kWh kan kun bruges, når gruppens effekt kendes.');
    }
  } else if (g.usage?.value !== undefined) {
    hours = g.usage.value;
    hoursFrom = 'gruppe';
  }
  return {
    group: g,
    base,
    pieces,
    loaded: loadedConductors(g),
    U0,
    vdCurrentA: base.ib ?? base.inA,
    hours,
    hoursFrom,
    tableHours,
    groupW,
    notes,
  };
}

/** Tværsnit, der kan vælges for et kabel: listen plus det nuværende. */
export function sizeChoices(current: number): number[] {
  return [...new Set([...CHOICE_SIZES, current])].sort((a, b) => a - b);
}

/** Det mindste tværsnit, stykket skal have: det nuværende, eller større hvis sikringen ellers ikke beskytter kablet. */
export function requiredSize(p: Piece): number {
  return Math.max(p.spec.crossSectionMm2, p.minSize ?? p.spec.crossSectionMm2);
}

/** Tabet i et kabelstykke (W) ved et tværsnit. */
export function pieceLossW(p: Piece, sizeMm2: number, loaded: 2 | 3): number {
  return (loaded * p.rho * p.lengthM * p.currentA * p.currentA) / sizeMm2;
}

const sizeOf = (p: Piece, sizes: Record<string, number>) => sizes[p.cableId] ?? p.spec.crossSectionMm2;

/** Spændingsfaldet (%) med tværsnittene – samme formel og vej som gruppeskemaet. null uden kabler. */
export function vdropWith(m: ChoiceModel, sizes: Record<string, number>, T: Tables): number | null {
  const path = m.base.path;
  if (!path) return null;
  const lOverS = m.pieces.filter((p) => p.onPath).reduce((s, p) => s + p.lengthM / sizeOf(p, sizes), 0);
  return vdropPctFor({ lOverS, lengthM: path.lengthM, conductor: path.conductor }, m.group, m.vdCurrentA, m.U0, T);
}

/** Samme kabel med et andet tværsnit. */
export const withSize = (spec: CableSpec, sizeMm2: number): CableSpec => ({ ...spec, crossSectionMm2: sizeMm2 });

/** Pris pr. meter for en kabeltype – samme opslag som materialelisten (projektets rettelse, kataloget, prisbogen). */
export function cablePrice(project: Project, spec: CableSpec, book: PriceBook, C: Catalog): CablePrice {
  const label = cableSpecLabel(spec);
  const key = `kabel:${label}:${spec.conductor}`;
  const o = project.materials?.overrides?.[key] ?? {};
  const it = itemForKey(allItems(C, project), key);
  const name = o.name ?? it?.name ?? label;
  const el = (o.elNumber ?? it?.elNumber ?? '').trim();
  if (el) {
    const p = priceFor(book, el, (o.supplier ?? it?.supplier) as SupplierId | undefined);
    const unit = (p.quote?.unit || p.item?.unit || '').trim().toLowerCase().replace(/\.$/, '');
    const unitMismatch = unit && !['m', 'mtr', 'meter'].includes(unit) ? p.quote?.unit || p.item?.unit || unit : null;
    const perM = p.quote && !unitMismatch ? p.quote.price : null;
    return { key, name, el, perM, source: perM !== null ? 'grossist' : null, supplier: p.supplier, old: perM !== null && p.old, unitMismatch };
  }
  // Varen uden EL-nr. med priser pr. forhandler (v0.31)
  if (o.price === undefined && it?.quotes && Object.keys(it.quotes).length) {
    const p = pickQuote(book, it.quotes, (o.supplier ?? it.supplier) as SupplierId | undefined);
    if (p.quote) return { key, name, el: '', perM: p.quote.price, source: 'katalog', supplier: p.supplier, old: p.old, unitMismatch: null };
  }
  const manual = o.price ?? it?.price;
  return {
    key,
    name,
    el: '',
    perM: manual ?? null,
    source: manual === undefined ? null : o.price !== undefined ? 'projekt' : 'katalog',
    supplier: (o.supplier ?? it?.supplier ?? null) as SupplierId | null,
    old: false,
    unitMismatch: null,
  };
}

export type PriceOf = (spec: CableSpec) => CablePrice;

/** Udgiften for et stykke (kr. inkl. moms) ved skift til et tværsnit, eller null når en pris mangler. */
function pieceCost(p: Piece, size: number, priceOf: PriceOf, opt: ChoiceOptions): number | null {
  if (size === p.spec.crossSectionMm2) return 0;
  const vat = 1 + opt.vatPct / 100;
  const next = priceOf(withSize(p.spec, size)).perM;
  if (next === null) return null;
  if (opt.mode === 'udskiftning') return p.buyM * next * vat;
  const now = priceOf(p.spec).perM;
  if (now === null) return null;
  return p.buyM * (next - now) * vat;
}

/** Resultatet for en variant (tværsnit pr. kabel-id; mangler = som på tegningen). */
export function evaluateChoice(m: ChoiceModel, sizes: Record<string, number>, priceOf: PriceOf, opt: ChoiceOptions, T: Tables): ChoiceResult {
  const kwh = (w: number) => (m.hours === null ? null : (w * m.hours) / 1000);
  const missing = new Set<string>();
  const pieces: PieceResult[] = m.pieces.map((p) => {
    const size = sizeOf(p, sizes);
    const changed = size !== p.spec.crossSectionMm2;
    const lossBeforeW = pieceLossW(p, p.spec.crossSectionMm2, m.loaded);
    const lossAfterW = pieceLossW(p, size, m.loaded);
    const k = kwh(lossBeforeW - lossAfterW);
    const saveKrYear = k === null ? null : k * opt.pricePerKwh;
    const costKr = pieceCost(p, size, priceOf, opt);
    if (changed && costKr === null) {
      for (const s of opt.mode === 'nyt' ? [p.spec, withSize(p.spec, size)] : [withSize(p.spec, size)]) {
        const pr = priceOf(s);
        if (pr.perM === null) missing.add(pr.name);
      }
    }
    const paybackYears = changed && costKr !== null && saveKrYear !== null && saveKrYear > 0 ? Math.max(0, costKr) / saveKrYear : null;
    return { piece: p, size, changed, lossBeforeW, lossAfterW, saveKrYear, costKr, paybackYears };
  });
  const changed = pieces.filter((x) => x.changed).length;
  const lossBeforeW = pieces.reduce((s, x) => s + x.lossBeforeW, 0);
  const lossAfterW = pieces.reduce((s, x) => s + x.lossAfterW, 0);
  const kwhBefore = kwh(lossBeforeW);
  const kwhAfter = kwh(lossAfterW);
  const krBefore = kwhBefore === null ? null : kwhBefore * opt.pricePerKwh;
  const krAfter = kwhAfter === null ? null : kwhAfter * opt.pricePerKwh;
  const saveKrYear = krBefore === null || krAfter === null ? null : krBefore - krAfter;
  const costs = pieces.filter((x) => x.changed).map((x) => x.costKr);
  const costKr = costs.some((c) => c === null) ? null : costs.reduce((s: number, c) => s + c!, 0) + (opt.mode === 'udskiftning' && changed ? opt.extraKr : 0);
  return {
    sizes,
    changed,
    vdLimit: m.base.vdropLimitPct,
    vdropBefore: vdropWith(m, {}, T),
    vdropAfter: vdropWith(m, sizes, T),
    lossBeforeW,
    lossAfterW,
    kwhBefore,
    kwhAfter,
    krBefore,
    krAfter,
    saveKrYear,
    costKr,
    missingPrices: [...missing],
    paybackYears: changed && costKr !== null && saveKrYear !== null && saveKrYear > 0 ? Math.max(0, costKr) / saveKrYear : null,
    netKr: changed && costKr !== null && saveKrYear !== null ? saveKrYear * opt.years - costKr : null,
    pieces,
  };
}

/** Tværsnit, et stykke kan prøve opad: det krævede (det nuværende eller større for strømværdien) og op til tre trin større. */
function upSizes(p: Piece): number[] {
  const req = requiredSize(p);
  return [req, ...CHOICE_SIZES.filter((s) => s > req).slice(0, 3)];
}

export interface LimitSuggestion {
  sizes: Record<string, number>;
  /** Kravet kan overholdes (ellers er det det bedste, der kan nås med tre trin større). */
  ok: boolean;
  /** Stykker, der skal være større for strømværdiens skyld (In ≤ Iz). */
  forIz: string[];
  /** Hvad "billigst" er målt i: kabelpriserne eller mængden af kobber, når de nødvendige priser mangler. */
  basis: 'pris' | 'kobber';
  /** Kabeltyper uden pris, som derfor ikke er prøvet (ved 'pris'), eller som manglede (ved 'kobber'). */
  unpriced: string[];
  /** Gruppen overholder allerede kravet. */
  already: boolean;
}

/**
 * Den billigste måde at klare kravene: først det tværsnit, hvor sikringen beskytter kablet (In ≤ Iz), og derefter
 * større tværsnit på stykkerne på vejen til det fjerneste symbol, til spændingsfaldet er klaret. Alle kombinationer
 * af op til tre trin større prøves (grådigt, hvis vejen har mange stykker). Størrelser uden pris springes over; kan
 * kravet kun klares med dem, regnes der i mindst kobber i stedet.
 */
export function suggestForLimit(m: ChoiceModel, priceOf: PriceOf, opt: ChoiceOptions, T: Tables): LimitSuggestion {
  const limit = m.base.vdropLimitPct;
  const path = m.pieces.filter((p) => p.onPath);
  const forced: Record<string, number> = {};
  for (const p of m.pieces) if (requiredSize(p) !== p.spec.crossSectionMm2) forced[p.cableId] = requiredSize(p);
  const forIz = Object.keys(forced);
  const vd = (sizes: Record<string, number>) => vdropWith(m, sizes, T) ?? 0;
  const vdOk = vd(forced) <= limit;
  if (vdOk && !forIz.length) return { sizes: {}, ok: true, basis: 'pris', unpriced: [], already: true, forIz };

  const missing = (p: Piece, s: number): string[] => {
    if (pieceCost(p, s, priceOf, opt) !== null) return [];
    const names = [priceOf(withSize(p.spec, s))];
    if (opt.mode === 'nyt') names.push(priceOf(p.spec));
    return names.filter((x) => x.perM === null).map((x) => x.name);
  };
  const all = path.map(upSizes);
  const forcedMissing = m.pieces.flatMap((p) => (forced[p.cableId] === undefined ? [] : missing(p, forced[p.cableId])));
  const skipped = new Set<string>();
  // Med priser: kun størrelser med pris (det krævede tværsnit er altid med).
  const pricedOptions = all.map((opts, i) =>
    opts.filter((s, j) => {
      const miss = missing(path[i], s);
      for (const n of miss) skipped.add(n);
      return j === 0 || !miss.length;
    }),
  );
  const copper = (p: Piece, s: number) => p.buyM * (s - p.spec.crossSectionMm2);
  const money = (p: Piece, s: number) => (s === p.spec.crossSectionMm2 ? 0 : (pieceCost(p, s, priceOf, opt) ?? copper(p, s)));

  const solve = (options: number[][], cost: (p: Piece, s: number) => number): Record<string, number> | null => {
    if (vdOk) return { ...forced };
    let best: { sizes: Record<string, number>; cost: number; changes: number } | null = null;
    if (path.length <= 8) {
      const cur: Record<string, number> = { ...forced };
      const walk = (i: number, c: number, changes: number) => {
        if (best && (c > best.cost + 1e-9 || (Math.abs(c - best.cost) < 1e-9 && changes >= best.changes))) return;
        if (i === path.length) {
          if (vd(cur) <= limit) best = { sizes: { ...cur }, cost: c, changes };
          return;
        }
        const p = path[i];
        for (const s of options[i]) {
          if (s === p.spec.crossSectionMm2) delete cur[p.cableId];
          else cur[p.cableId] = s;
          walk(i + 1, c + cost(p, s), changes + (s === p.spec.crossSectionMm2 ? 0 : 1));
        }
        delete cur[p.cableId];
      };
      walk(0, 0, 0);
      return best ? (best as { sizes: Record<string, number> }).sizes : null;
    }
    // Grådigt: tag hele tiden det trin, der giver mest spændingsfald for pengene.
    const cur: Record<string, number> = { ...forced };
    for (let guard = 0; guard < 100 && vd(cur) > limit; guard++) {
      let pick: { p: Piece; s: number; score: number } | null = null;
      for (const [i, p] of path.entries()) {
        const s0 = cur[p.cableId] ?? p.spec.crossSectionMm2;
        const s = options[i].find((x) => x > s0);
        if (s === undefined) continue;
        const gain = p.lengthM / s0 - p.lengthM / s;
        const dc = Math.max(1e-6, cost(p, s) - cost(p, s0));
        if (!pick || gain / dc > pick.score) pick = { p, s, score: gain / dc };
      }
      if (!pick) break;
      cur[pick.p.cableId] = pick.s;
    }
    return vd(cur) <= limit ? cur : null;
  };

  if (!forcedMissing.length) {
    const sizes = solve(pricedOptions, money);
    if (sizes) return { sizes, ok: true, basis: 'pris', unpriced: [...skipped], already: false, forIz };
  }
  const sizes = solve(all, copper);
  const unpriced = [...new Set([...forcedMissing, ...skipped])];
  if (sizes) return { sizes, ok: true, basis: 'kobber', unpriced, already: false, forIz };
  const max: Record<string, number> = { ...forced };
  path.forEach((p, i) => (max[p.cableId] = all[i][all[i].length - 1]));
  return { sizes: max, ok: false, basis: forcedMissing.length || skipped.size ? 'kobber' : 'pris', unpriced, already: false, forIz };
}

export interface PaybackSuggestion {
  sizes: Record<string, number>;
  /** Stykker, hvor et større kabel betaler sig over perioden. */
  paying: number;
  /** Kabeltyper uden pris, der derfor ikke kunne vurderes. */
  missingPrices: string[];
  noHours: boolean;
}

/**
 * Det, der betaler sig: pr. stykke det tværsnit (fra `start` og op til tre trin større), der giver mest tilbage over
 * perioden (sparet strøm minus udgiften). Tabet i et stykke afhænger kun af stykkets eget tværsnit, så stykkerne kan
 * vælges hver for sig. `start` er fx forslaget, der klarer spændingsfaldet – det bliver aldrig mindre.
 */
export function suggestPayback(m: ChoiceModel, start: Record<string, number>, priceOf: PriceOf, opt: ChoiceOptions): PaybackSuggestion {
  const missing = new Set<string>();
  if (m.hours === null) return { sizes: { ...start }, paying: 0, missingPrices: [], noHours: true };
  const hours = m.hours;
  const sizes: Record<string, number> = { ...start };
  let paying = 0;
  for (const p of m.pieces) {
    const s0 = start[p.cableId] ?? p.spec.crossSectionMm2;
    const value = (s: number): number | null => {
      const c = pieceCost(p, s, priceOf, opt);
      if (c === null) {
        const pr = priceOf(withSize(p.spec, s));
        if (pr.perM === null) missing.add(pr.name);
        if (opt.mode === 'nyt' && priceOf(p.spec).perM === null) missing.add(priceOf(p.spec).name);
        return null;
      }
      const save = ((pieceLossW(p, p.spec.crossSectionMm2, m.loaded) - pieceLossW(p, s, m.loaded)) * hours * opt.pricePerKwh) / 1000;
      return save * opt.years - c;
    };
    const baseValue = value(s0);
    let bestS = s0;
    let bestV = baseValue ?? 0;
    for (const s of CHOICE_SIZES.filter((x) => x > s0).slice(0, 3)) {
      const v = value(s);
      if (v !== null && v > bestV + 0.5) {
        bestS = s;
        bestV = v;
      }
    }
    if (bestS !== s0) {
      sizes[p.cableId] = bestS;
      paying++;
    }
  }
  // Ved udskiftning koster det "andre udgifter" at gå i gang – betaler det samlede sig ikke, bliver det ved start.
  if (opt.mode === 'udskiftning' && paying > 0 && Object.keys(start).length === 0) {
    let gain = -opt.extraKr;
    for (const p of m.pieces) {
      const s = sizes[p.cableId];
      if (s === undefined) continue;
      const c = pieceCost(p, s, priceOf, opt) ?? 0;
      gain += ((pieceLossW(p, p.spec.crossSectionMm2, m.loaded) - pieceLossW(p, s, m.loaded)) * hours * opt.pricePerKwh * opt.years) / 1000 - c;
    }
    if (gain <= 0) return { sizes: { ...start }, paying: 0, missingPrices: [...missing], noHours: false };
  }
  return { sizes, paying, missingPrices: [...missing], noHours: false };
}

/** Projektet med andre tværsnit på kablerne (til gruppeskemaets kontrol af varianten). */
export function projectWithSizes(project: Project, sizes: Record<string, number>): Project {
  if (!Object.keys(sizes).length) return project;
  return {
    ...project,
    sheets: project.sheets.map((s) =>
      s.cables.some((c) => sizes[c.id] !== undefined && sizes[c.id] !== c.spec.crossSectionMm2)
        ? { ...s, cables: s.cables.map((c) => (sizes[c.id] !== undefined && sizes[c.id] !== c.spec.crossSectionMm2 ? { ...c, spec: withSize(c.spec, sizes[c.id]) } : c)) }
        : s,
    ),
  };
}

function fmt(n: number, d = 1): string {
  return n.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });
}
