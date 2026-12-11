/**
 * Måleskema (v0.29): slutkontrol med eftersyn og afprøvning – ét pr. etape (uden etaper ét for hele projektet).
 *
 * Programmet udfylder gruppernes data og de krævede værdier (Ik, isolation, udløsetider, spændingsfald) ud fra
 * gruppeskemaet og tabellen 'maaleskema'. De målte værdier tastes ind og markeres OK, advarsel eller fejl. Punkter,
 * som tegningen viser ikke findes (fx SPD eller baderum), foreslås som "Ikke aktuelt"; afprøvningspunkter kan
 * udledes af målingerne. Rene funktioner – bruges af siden, udskriften og tests.
 */
import { deviceGroupIds } from '../assembly/units';
import { groupCalcs, stageIdx } from '../calc/cache';
import { iaFor, type GroupCalc } from '../calc/dimension';
import { MS, PARAM, type Tables } from '../calc/tables';
import type { Cable, Group, GroupMeasure, OkFail, Project, RcdMeasure, Verification, VerifyAnswer } from '../model/types';
import { ZONE_ROOM_TYPES } from '../model/catalog';
import { polygonCentroid } from '../model/geometry';
import { cableStageOf, deviceStageOf, FAELLES, roomAt, stagesOf } from '../stages/stages';
import { rcdKey } from '../wiring/simulate';
import { VERIFY_ITEMS, type MeasureKey, type VerifyFacts } from './items';

/** Hele projektet. */
export const WHOLE = '';

export interface VerifyScope {
  id: string;
  name: string;
}

/** Måleskemaerne, der kan vælges: én pr. etape og hele projektet. */
export function verifyScopes(p: Project): VerifyScope[] {
  return [...stagesOf(p).map((s) => ({ id: s.id, name: s.name })), { id: WHOLE, name: 'Hele projektet' }];
}

export const scopeName = (p: Project, id: string) => verifyScopes(p).find((s) => s.id === id)?.name ?? 'Hele projektet';

/**
 * Grupperne i et måleskema. En etape får de grupper, der har symboler eller kabler i etapen (en gruppe kan derfor
 * være med i flere etaper og måles hver gang). Grupper uden noget i nogen etape kommer med i den første.
 */
export function scopeGroups(p: Project, scopeId: string): Group[] {
  if (scopeId === WHOLE || !stagesOf(p).some((s) => s.id === scopeId)) return p.groups;
  const idx = stageIdx(p);
  const touched = new Map<string, Set<string>>();
  const touch = (g: string | undefined, st: string) => {
    if (g) (touched.get(g) ?? touched.set(g, new Set()).get(g)!).add(st);
  };
  for (const s of p.sheets) {
    for (const d of s.devices) if (!d.symbolId.startsWith('tavle')) for (const g of deviceGroupIds(d)) touch(g, deviceStageOf(idx, s, d.id));
    for (const c of s.cables) touch(c.groupId, cableStageOf(idx, s, c.id));
  }
  const first = stagesOf(p)[0]?.id;
  return p.groups.filter((g) => {
    const st = touched.get(g.id);
    if (st?.has(scopeId)) return true;
    const inNone = !st || [...st].every((x) => x === FAELLES);
    return inNone && scopeId === first;
  });
}

// --- Gruppernes data og krav ------------------------------------------------------------------------

export function protectionLabel(g: Group): string {
  const p = g.protection;
  if (p.type === 'ingen') return '–';
  if (p.type === 'MCB') return `${p.curve}${p.ratingA}`;
  if (p.type === 'RCBO') return `${p.curve}${p.ratingA} RCBO`;
  if (p.type === 'smeltesikring') return `${p.curve || 'gG'} ${p.ratingA} A`;
  return `Motorværn ${p.ratingA} A`;
}

export const groupLabel = (g: Group) => `${g.number}${g.name ? ' ' + g.name : ''}`;

export interface GroupRow {
  group: Group;
  calc: GroupCalc | undefined;
  protection: string;
  /** Mindste tværsnit i gruppen (mm²). */
  crossSection: number | null;
  /** RCD'en, gruppen sidder under ('<rcd-id>' eller 'egen:<gruppe>'). */
  rcd: string | null;
  /** Forventet gennemgang af beskyttelseslederen til fjerneste punkt ved 30 °C (Ω). */
  rpeExpected: number | null;
  /** Krævet Ik = Ia for værnet (A). */
  ikReq: number | null;
  /** Beregnet Ik (varme ledere) fra gruppeskemaet (A). */
  ikCalc: number | null;
  vdLimit: number;
  vdCalc: number | null;
  threePhase: boolean;
}

const U0 = (p: Project) => p.settings.supply.voltageV || 230;
const isTn = (p: Project) => p.settings.supply.system.startsWith('TN');
/** Tid for afbrydelse af en gruppe (s) efter forsyningssystemet. */
const finalTime = (p: Project, T: Tables) => T.param(isTn(p) ? PARAM.tTnFinal : PARAM.tTtFinal);

function cableIndex(p: Project): Map<string, Cable> {
  const m = new Map<string, Cable>();
  for (const s of p.sheets) for (const c of s.cables) m.set(`${s.id}|${c.id}`, c);
  return m;
}

export function groupRows(p: Project, groups: Group[], T: Tables): GroupRow[] {
  const calcs = groupCalcs(p, T);
  const cables = cableIndex(p);
  const rho30 = (al: boolean) => T.get('maaleskema').values[al ? MS.rhoAl30 : MS.rhoCu30][0];
  return groups.map((g) => {
    const calc = calcs.get(g.id);
    const cs = (calc?.cables ?? []).map((r) => cables.get(`${r.sheetId}|${r.cableId}`)?.spec.crossSectionMm2).filter((x): x is number => !!x);
    const path = calc?.path;
    const rpe = path && path.lOverSPe > 0 ? Math.round(path.lOverSPe * rho30(path.conductor === 'Al') * 1000) / 1000 : null;
    return {
      group: g,
      calc,
      protection: protectionLabel(g),
      crossSection: cs.length ? Math.min(...cs) : null,
      rcd: rcdKey(g),
      rpeExpected: rpe,
      ikReq: calc?.iaA ?? (g.protection.type === 'ingen' ? null : iaFor(g, T, finalTime(p, T))),
      ikCalc: calc?.ikMinA ?? null,
      vdLimit: calc?.vdropLimitPct ?? 0,
      vdCalc: calc?.vdropPct ?? null,
      threePhase: g.phase === '3-faset' || g.protection.poles >= 3,
    };
  });
}

export interface RcdRow {
  key: string;
  name: string;
  ratingMa: number;
  type: 'AC' | 'A' | 'F' | 'B';
  groups: Group[];
}

/** Fejlstrømsafbryderne for grupperne (fælles RCD'er og gruppernes egne). Hele projektet: også fælles uden grupper. */
export function rcdRows(p: Project, groups: Group[], whole: boolean): RcdRow[] {
  const rows = new Map<string, RcdRow>();
  if (whole) for (const u of p.rcdUnits ?? []) rows.set(u.id, { key: u.id, name: u.name, ratingMa: u.ratingMa, type: u.type, groups: [] });
  for (const g of groups) {
    const key = rcdKey(g);
    if (!key) continue;
    let row = rows.get(key);
    if (!row) {
      const u = p.rcdUnits?.find((x) => x.id === key);
      row = u
        ? { key, name: u.name, ratingMa: u.ratingMa, type: u.type, groups: [] }
        : { key, name: `Gr. ${g.number} (${g.protection.type === 'RCBO' ? 'RCBO' : 'egen RCD'})`, ratingMa: g.rcd.ratingMa, type: g.rcd.type, groups: [] };
      rows.set(key, row);
    }
    row.groups.push(g);
  }
  return [...rows.values()];
}

/** Har RCD'en en prøve med pulserende jævnstrøm (type A, F og B)? */
export const hasPulseTest = (r: RcdRow) => r.type !== 'AC';

// --- Kontrol af de målte værdier ----------------------------------------------------------------------

export type MarkLevel = 'ok' | 'advarsel' | 'fejl';
export interface Mark {
  level: MarkLevel;
  text: string;
}

const fmt = (n: number, d = 2) => n.toLocaleString('da-DK', { maximumFractionDigits: d });
const ok = (text: string): Mark => ({ level: 'ok', text });
const bad = (text: string): Mark => ({ level: 'fejl', text });
const warn = (text: string): Mark => ({ level: 'advarsel', text });
const okFail = (v: OkFail | undefined, what: string): Mark | undefined => (v === 'ok' ? ok(`${what} OK`) : v === 'fejl' ? bad(`${what} fejlede`) : undefined);
const has = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

export interface GroupEval {
  rpe?: Mark;
  ins?: Mark;
  ik?: Mark;
  vd?: Mark;
  polarity?: Mark;
  func?: Mark;
  /** Ik ud fra den målte Ik eller Zs (A). */
  ikA: number | null;
  /** Målinger, der mangler (navne). */
  missing: string[];
}

export function evalGroup(p: Project, row: GroupRow, m: GroupMeasure | undefined, T: Tables): GroupEval {
  const t = T.get('maaleskema').values;
  const e: GroupEval = { ikA: null, missing: [] };
  const mm = m ?? {};
  // Gennemgang (anneks A: ledermodstand ved 30 °C)
  if (has(mm.rpeOhm)) {
    if (row.rpeExpected === null) e.rpe = ok(`${fmt(mm.rpeOhm)} Ω målt`);
    else {
      const limit = row.rpeExpected * t[MS.rpeFactor][0] + t[MS.rpeOffset][0];
      e.rpe =
        mm.rpeOhm > limit
          ? warn(`${fmt(mm.rpeOhm)} Ω er mere end forventet (ca. ${fmt(row.rpeExpected)} Ω) – tjek forbindelserne`)
          : ok(`${fmt(mm.rpeOhm)} Ω (forventet ca. ${fmt(row.rpeExpected)} Ω)`);
    }
  } else e.missing.push('gennemgang');
  // Isolation (tabel 6.1)
  const insMin = t[MS.insMin][0];
  if (has(mm.insMOhm)) e.ins = mm.insMOhm < insMin ? bad(`${fmt(mm.insMOhm)} MΩ < ${fmt(insMin)} MΩ`) : ok(`${fmt(mm.insMOhm)} MΩ ≥ ${fmt(insMin)} MΩ`);
  else e.missing.push('isolation');
  // Ik (målt eller fra Zs)
  const ik = has(mm.ikA) ? mm.ikA : has(mm.zsOhm) && mm.zsOhm > 0 ? Math.round(U0(p) / mm.zsOhm) : null;
  e.ikA = ik;
  if (ik !== null) {
    if (row.ikReq === null) e.ik = ok(`Ik ${fmt(ik, 0)} A`);
    else if (ik < row.ikReq) {
      const txt = `Ik ${fmt(ik, 0)} A < krævet ${fmt(row.ikReq, 0)} A`;
      e.ik = row.rcd ? warn(`${txt} – fejlbeskyttelsen klares af RCD'en, men vurder kortslutningsbeskyttelsen`) : bad(txt);
    } else {
      const margin = row.ikReq * t[MS.ikMargin][0];
      e.ik =
        ik < margin
          ? warn(`Ik ${fmt(ik, 0)} A ≥ ${fmt(row.ikReq, 0)} A, men under ${fmt(margin, 0)} A (margen for varme ledere, anneks D)`)
          : ok(`Ik ${fmt(ik, 0)} A ≥ ${fmt(row.ikReq, 0)} A`);
    }
  } else e.missing.push('Ik/Zs');
  // Spændingsfald: målt eller beregnet (6.4.3.11)
  if (has(mm.vdropPct) && row.vdLimit > 0)
    e.vd = mm.vdropPct > row.vdLimit ? bad(`ΔU ${fmt(mm.vdropPct, 1)} % > ${fmt(row.vdLimit, 1)} %`) : ok(`ΔU ${fmt(mm.vdropPct, 1)} % ≤ ${fmt(row.vdLimit, 1)} %`);
  else if (row.vdCalc !== null && row.vdLimit > 0)
    e.vd = row.vdCalc > row.vdLimit ? bad(`Beregnet ΔU ${fmt(row.vdCalc, 1)} % > ${fmt(row.vdLimit, 1)} %`) : ok(`Beregnet ΔU ${fmt(row.vdCalc, 1)} % ≤ ${fmt(row.vdLimit, 1)} %`);
  e.polarity = okFail(mm.polarity, 'Polaritet');
  if (!mm.polarity) e.missing.push('polaritet');
  e.func = okFail(mm.func, 'Funktion');
  return e;
}

export interface RcdEval {
  t1?: Mark;
  t1r?: Mark;
  t5?: Mark;
  half?: Mark;
  p1?: Mark;
  p1r?: Mark;
  button?: Mark;
  /** Største tid ved 1 × IΔn (ms). */
  limit1: number;
  limit5: number;
  missing: string[];
}

export function rcdLimits(p: Project, T: Tables) {
  const t = T.get('maaleskema').values;
  return { limit1: Math.min(t[MS.rcdT1][0], Math.round(finalTime(p, T) * 1000)), limit5: t[MS.rcdT5][0] };
}

export function evalRcd(p: Project, row: RcdRow, m: RcdMeasure | undefined, T: Tables): RcdEval {
  const { limit1, limit5 } = rcdLimits(p, T);
  const mm = m ?? {};
  const time = (v: number | undefined, limit: number, what: string) =>
    has(v) ? (v > limit ? bad(`${what}: ${fmt(v, 0)} ms > ${fmt(limit, 0)} ms`) : ok(`${what}: ${fmt(v, 0)} ms ≤ ${fmt(limit, 0)} ms`)) : undefined;
  const e: RcdEval = {
    t1: time(mm.t1, limit1, '1 × IΔn 0°'),
    t1r: time(mm.t1r, limit1, '1 × IΔn 180°'),
    t5: time(mm.t5, limit5, '5 × IΔn'),
    half: mm.half === 'ok' ? ok('Udløser ikke ved ½ × IΔn') : mm.half === 'fejl' ? bad('Udløser ved ½ × IΔn') : undefined,
    p1: hasPulseTest(row) ? time(mm.p1, limit1, 'Pulserende 0°') : undefined,
    p1r: hasPulseTest(row) ? time(mm.p1r, limit1, 'Pulserende 180°') : undefined,
    button: okFail(mm.button, 'Prøveknap'),
    limit1,
    limit5,
    missing: [],
  };
  if (!has(mm.t1) && !has(mm.t1r)) e.missing.push('udløsetid');
  if (!mm.button) e.missing.push('prøveknap');
  return e;
}

export interface SupplyEval {
  ra?: Mark;
  ins?: Mark;
  phaseSeq?: Mark;
  bonding?: Mark;
  /** Største tilladte RA (Ω) ud fra den største IΔn – null uden RCD. */
  raMax: number | null;
}

export function evalSupply(p: Project, v: Verification, rcds: RcdRow[], T: Tables): SupplyEval {
  const t = T.get('maaleskema').values;
  const maxMa = Math.max(0, ...rcds.map((r) => r.ratingMa));
  const raMax = maxMa > 0 ? Math.round((t[MS.ul][0] / (maxMa / 1000)) * 10) / 10 : null;
  const s = v.supply;
  const e: SupplyEval = { raMax };
  if (has(s.raOhm) && raMax !== null) {
    const txt = `RA ${fmt(s.raOhm, 1)} Ω`;
    e.ra = s.raOhm <= raMax ? ok(`${txt} ≤ ${fmt(raMax, 1)} Ω`) : isTn(p) ? warn(`${txt} > ${fmt(raMax, 1)} Ω (vejledende i TN)`) : bad(`${txt} > ${fmt(raMax, 1)} Ω`);
  } else if (has(s.raOhm)) e.ra = ok(`RA ${fmt(s.raOhm, 1)} Ω målt`);
  const insMin = t[MS.insMin][0];
  if (has(s.insMOhm)) e.ins = s.insMOhm < insMin ? bad(`${fmt(s.insMOhm)} MΩ < ${fmt(insMin)} MΩ`) : ok(`${fmt(s.insMOhm)} MΩ ≥ ${fmt(insMin)} MΩ`);
  e.phaseSeq = okFail(s.phaseSeq, 'Fasefølge');
  e.bonding = okFail(s.bonding, 'Hovedudligning');
  return e;
}

// --- Hele skemaet -----------------------------------------------------------------------------------

export interface VerifyContext {
  scopeId: string;
  groups: GroupRow[];
  rcds: RcdRow[];
  facts: VerifyFacts;
}

/** Hvad tegningen viser for omfanget (til forslag om "Ikke aktuelt"). */
export function verifyFacts(p: Project, scopeId: string, groups: Group[], rcds: RcdRow[]): VerifyFacts {
  const stage = stagesOf(p).find((s) => s.id === scopeId);
  const idx = stage ? stageIdx(p) : null;
  const inScope = (sheetIdx: number, id: string, kind: 'd' | 'c') => {
    if (!stage || !idx) return true;
    const s = p.sheets[sheetIdx];
    return (kind === 'd' ? deviceStageOf(idx, s, id) : cableStageOf(idx, s, id)) === stage.id;
  };
  const roomIds = stage ? new Set(stage.roomIds) : null;
  // Badekar/brusebassin hører til det rum, de ligger i
  const rooms = p.sheets.flatMap((s) =>
    s.rooms.filter((r) => {
      if (!roomIds || roomIds.has(r.id)) return true;
      if (!ZONE_ROOM_TYPES.has(r.type) || r.points.length < 3) return false;
      const host = roomAt(s, polygonCentroid(r.points));
      return !!host && roomIds.has(host.id);
    }),
  );
  const devices = p.sheets.flatMap((s, i) => s.devices.filter((d) => inScope(i, d.id, 'd')));
  const cables = p.sheets.flatMap((s, i) => s.cables.filter((c) => inScope(i, c.id, 'c')));
  const extraSpd = (p.materials?.extra ?? []).some((e) => /overspænd|\bspd\b/i.test(e.name));
  return {
    hasSpd: (p.boardParts ?? []).some((x) => x.kind === 'spd') || (p.boards ?? []).some((b) => b.items.some((i) => i.kind === 'overspænding')) || extraSpd,
    hasBath: rooms.some((r) => r.type === 'baderum' || r.type === 'vådrum' || r.type === 'badekar' || r.type === 'brusebassin'),
    hasOutdoor:
      rooms.some((r) => r.type === 'udendørs') ||
      devices.some((d) => d.symbolId === 'lampe-ude' || d.roofMount === 'udhæng') ||
      cables.some((c) => c.routing === 'i jord' || c.routing === 'i fri luft'),
    hasLv: (p.dcSupplies?.length ?? 0) > 0 || p.sheets.some((s) => s.devices.some((d) => d.dcSupplyId)),
    hasBus: p.sheets.some((s) => s.cables.some((c) => !!c.bus)),
    threePhase: groups.some((g) => g.phase === '3-faset' || g.protection.poles >= 3),
    isChange: p.settings.building?.installation === 'ændring',
    hasRcd: rcds.length > 0,
  };
}

export function verifyContext(p: Project, scopeId: string, T: Tables): VerifyContext {
  const groups = scopeGroups(p, scopeId);
  const rcds = rcdRows(p, groups, scopeId === WHOLE || !stagesOf(p).some((s) => s.id === scopeId));
  return { scopeId, groups: groupRows(p, groups, T), rcds, facts: verifyFacts(p, scopeId, groups, rcds) };
}

export interface Suggestion {
  answer: VerifyAnswer;
  reason: string;
}

export interface VerifyResult {
  groups: Map<string, GroupEval>;
  rcds: Map<string, RcdEval>;
  supply: SupplyEval;
  /** Forslag pr. punkt (kun hvor der ikke er svaret). */
  suggestions: Record<string, Suggestion>;
  fejl: number;
  advarsel: number;
  /** Punkter uden svar (forslag tæller ikke som svar). */
  unanswered: number;
  /** Punkter besvaret med "Nej". */
  nej: number;
  /** Målinger, der mangler. */
  missing: number;
  status: 'godkendt' | 'fejl' | 'ikke færdig';
}

const marksOf = (o: object) => Object.values(o).filter((x): x is Mark => !!x && typeof x === 'object' && 'level' in x);

export function evaluateVerification(p: Project, ctx: VerifyContext, v: Verification, T: Tables): VerifyResult {
  const groups = new Map(ctx.groups.map((r) => [r.group.id, evalGroup(p, r, v.groups[r.group.id], T)]));
  const rcds = new Map(ctx.rcds.map((r) => [r.key, evalRcd(p, r, v.rcds[r.key], T)]));
  const supply = evalSupply(p, v, ctx.rcds, T);
  const all = [...[...groups.values()].flatMap(marksOf), ...[...rcds.values()].flatMap(marksOf), ...marksOf(supply)];

  // Udledt af målingerne: nej ved fejl, ja når alt er målt og OK
  const g = [...groups.values()];
  const r = [...rcds.values()];
  const measure = (k: MeasureKey): VerifyAnswer | null => {
    const [marks, complete]: [(Mark | undefined)[], boolean] =
      k === 'rpe'
        ? [[...g.map((e) => e.rpe), supply.bonding], g.every((e) => !!e.rpe)]
        : k === 'ins'
          ? [[...g.map((e) => e.ins), supply.ins], g.every((e) => !!e.ins)]
          : k === 'polarity'
            ? [g.map((e) => e.polarity), g.every((e) => !!e.polarity)]
            : k === 'ik'
              ? [g.map((e) => e.ik), g.every((e) => !!e.ik)]
              : k === 'vd'
                ? [g.map((e) => e.vd), g.every((e) => !!e.vd)]
                : k === 'func'
                  ? [[...g.map((e) => e.func), ...r.map((e) => e.button)], g.some((e) => !!e.func) && r.every((e) => !!e.button)]
                  : k === 'rcd'
                    ? [r.flatMap((e) => [e.t1, e.t1r, e.t5, e.half, e.p1, e.p1r, e.button]), r.every((e) => !e.missing.length)]
                    : [[supply.phaseSeq], !!supply.phaseSeq];
    const given = marks.filter((x): x is Mark => !!x);
    if (given.some((x) => x.level === 'fejl')) return 'nej';
    return complete && given.length ? 'ja' : null;
  };

  const suggestions: Record<string, Suggestion> = {};
  let unanswered = 0;
  let nej = 0;
  for (const item of VERIFY_ITEMS) {
    const a = v.answers[item.id];
    if (a === 'nej') nej++;
    if (a) continue;
    unanswered++;
    const na = item.na?.(ctx.facts);
    if (na) {
      suggestions[item.id] = { answer: 'ia', reason: na };
      continue;
    }
    if (item.from) {
      const answers = item.from.map(measure);
      const ans = answers.includes('nej') ? 'nej' : answers.every((x) => x === 'ja') ? 'ja' : null;
      if (ans) suggestions[item.id] = { answer: ans, reason: ans === 'ja' ? 'Udledt af målingerne: alle er målt og OK.' : 'Udledt af målingerne: mindst én fejl.' };
    }
  }
  const fejl = all.filter((x) => x.level === 'fejl').length;
  const missing = [...groups.values()].reduce((a, e) => a + e.missing.length, 0) + [...rcds.values()].reduce((a, e) => a + e.missing.length, 0);
  const status = fejl || nej ? 'fejl' : unanswered || missing ? 'ikke færdig' : 'godkendt';
  return { groups, rcds, supply, suggestions, fejl, advarsel: all.filter((x) => x.level === 'advarsel').length, unanswered, nej, missing, status };
}

// --- Nyt skema -----------------------------------------------------------------------------------------

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Et nyt, tomt måleskema med adresse og navne fra tilbuddet og Mine oplysninger (instrumentet fra et andet skema). */
export function newVerification(p: Project, sender: { name: string; contact: string }, today = new Date()): Verification {
  const other = Object.values(p.verifications ?? {}).find((v) => v.instrument);
  const address = (p.quote?.customer.address ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(', ');
  return {
    date: iso(today),
    address,
    installer: sender.name,
    inspector: sender.contact || sender.name,
    instrument: other?.instrument ?? '',
    answers: {},
    groups: {},
    rcds: {},
    supply: {},
  };
}

/** Tomt skema til udskrift på papir (ingen svar eller målinger). */
export const blankVerification = (v: Verification): Verification => ({ ...v, answers: {}, groups: {}, rcds: {}, supply: {}, notes: '' });
