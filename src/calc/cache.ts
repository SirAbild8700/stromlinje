/**
 * Fælles cache for beregninger, som mange steder bruger (v0.27): gruppeberegning, lavvolt, badezoner, forbindelsesplan
 * og simulering uden afbryderstillinger.
 *
 * Immer giver et nyt projekt-/arkobjekt ved hver ændring, så et resultat gemmes sammen med objektet og de øvrige ting,
 * det afhænger af (tabeller, smarthome-rettelser …). Er de de samme objekter, genbruges resultatet; ellers regnes der
 * igen. Pr. nøgle huskes kun de seneste få resultater. Funktionerne ændrer intet – de kan kaldes fra sider, regler,
 * tavlen og 3D uden forskel.
 */
import { cacheable } from '../model/drafting';
import { labelOffsetOf, placeRoomLabels, roomLabelAt, type LabelSettings, type RoomLabel } from '../model/roomLabels';
import type { Project, Sheet } from '../model/types';
import { useSmartProducts } from '../smart/catalog';
import { planWiring, type WiringPlan } from '../wiring/auto';
import { simulate, type SimResult } from '../wiring/simulate';
import { calcAllDc, type DcSupplyCalc } from './dc';
import { calcGroup, type GroupCalc } from './dimension';
import type { Tables } from './tables';
import { bathZones, type BathZone } from './zones';
import { projectForStage, stageIndex, type StageIndex } from '../stages/stages';

interface Entry {
  owner: object;
  deps: readonly unknown[];
  value: unknown;
}
/** De seneste resultater pr. nøgle (få, så fortryd-historikkens gamle projekter ikke holdes i hukommelsen). */
const store = new Map<string, Entry[]>();
const KEEP = 3;

/** Tællere til test og fejlsøgning (`window.__strl.cacheStats`). */
export const cacheStats = { hits: 0, misses: 0 };

/** Gem resultatet af `compute` for `owner` + `key`, så længe `deps` er de samme objekter/værdier. */
export function memo<V>(owner: object, key: string, deps: readonly unknown[], compute: () => V): V {
  // Midt i en ændring (immer-kladde) regnes der uden at gemme – se model/drafting.ts.
  if (!cacheable(owner, ...deps)) {
    cacheStats.misses++;
    return compute();
  }
  let list = store.get(key);
  if (!list) store.set(key, (list = []));
  const i = list.findIndex((e) => e.owner === owner && e.deps.length === deps.length && e.deps.every((d, j) => d === deps[j]));
  if (i >= 0) {
    cacheStats.hits++;
    const e = list[i];
    if (i > 0) list.splice(i, 1), list.unshift(e);
    return e.value as V;
  }
  cacheStats.misses++;
  const value = compute();
  list.unshift({ owner, deps, value });
  if (list.length > KEEP) list.length = KEEP;
  return value;
}

/** Glem alt (bruges i test). */
export function clearCache() {
  store.clear();
  cacheStats.hits = cacheStats.misses = 0;
}

const smartOverrides = () => useSmartProducts.getState().overrides;

/** Dimensionering af alle grupper (Ib, Iz, spændingsfald, Zs …). */
export function groupCalcs(project: Project, T: Tables): Map<string, GroupCalc> {
  return memo(project, 'groups', [T], () => new Map(project.groups.map((g) => [g.id, calcGroup(project, g, T)])));
}

/** Én gruppes beregning (fra den fælles beregning af alle grupper). */
export function groupCalc(project: Project, groupId: string, T: Tables): GroupCalc | undefined {
  return groupCalcs(project, T).get(groupId);
}

/** Alle lavvolt-forsyninger. */
export function dcCalcs(project: Project, T: Tables): Map<string, DcSupplyCalc> {
  return memo(project, 'dc', [T], () => calcAllDc(project, T));
}

/** Badezonerne på et ark (afhænger kun af arket, bygningens indstillinger og tabellerne). */
export function sheetZones(project: Project, sheet: Sheet, T: Tables): BathZone[] {
  return memo(sheet, 'zones:' + sheet.id, [project.settings, T], () => bathZones(project, sheet, T));
}

/**
 * Rumnavnenes plads på et ark (v0.37) – den samme på skærm og udskrift. `base`: arket, som det så ud, før der blev
 * trukket i noget; navnene bliver stående i rummet under trækket og finder først ny plads bagefter.
 */
export function roomLabels(sheet: Sheet, set: LabelSettings, base?: Sheet): Map<string, RoomLabel> {
  const placed = (s: Sheet) => memo(s, 'roomLabels:' + s.id, [set.textSizeMm, set.symbolSizeMm], () => placeRoomLabels(s, set));
  if (!base || base === sheet) return placed(sheet);
  const old = placed(base);
  return new Map(
    sheet.rooms
      .filter((r) => r.points.length >= 3)
      .map((r) => {
        const l = old.get(r.id);
        const before = base.rooms.find((x) => x.id === r.id);
        return [r.id, roomLabelAt(r, r.labelOffset ?? (l && before ? labelOffsetOf(before, l) : { x: 0, y: 0 }), set, l?.short)];
      }),
  );
}

/** Forbindelsesplanen for et ark (ledere, klemmer, lus). */
export function wiringPlan(project: Project, sheet: Sheet): WiringPlan {
  return memo(sheet, 'wiring:' + sheet.id, [project.groups, smartOverrides()], () => planWiring(project, sheet));
}

/** Simulering af arket med alle afbrydere i grundstilling (bruges af regeltjekket). */
export function baseSimulation(project: Project, sheet: Sheet): SimResult {
  return memo(project, 'sim:' + sheet.id, [sheet, smartOverrides()], () => simulate(project, sheet, wiringPlan(project, sheet), { switches: {}, mcbOff: [] }));
}

/** Hvilken etape hvert symbol, kabel og hver gruppe hører til (v0.28). */
export function stageIdx(project: Project): StageIndex {
  return memo(project, 'stages', [], () => stageIndex(project));
}

/** Projektet skåret til én etape ('faelles' = det fælles). */
export function stageProject(project: Project, stageId: string): Project {
  return memo(project, 'stage:' + stageId, [], () => projectForStage(project, stageId, stageIdx(project)));
}
