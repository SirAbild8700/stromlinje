/**
 * Tavlekomponenter i projektet (v0.32): overspændingsbeskyttelse (SPD), bimålere og omskiftere 1-0-2.
 *
 * - `newPart`: ny komponent med typiske data.
 * - `applyCatalogToPart`: læg varens data (bredde, type, mærkestrøm …) på komponenten.
 * - `syncBoardItems`: holder komponenterne i tavlerne ajour med projektet og kataloget (poler, ekstra klemmer og
 *   klemmeplanen fra varen). Køres efter hver ændring ligesom taget og inventaret.
 * Ren kode – kataloget gives med.
 */
import type { BoardItem, BoardPart, BoardPartKind, CatalogItem, Project } from '../model/types';
import { newId } from '../model/ids';
import { allItems, groupProtectionKey, itemForKey, type Catalog } from '../catalog/catalog';
import { PART_ITEM_KIND, PART_PREFIX, partAux, partPoles, partWidth } from './catalog';
import { canPlace, findFree } from './autoplace';

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Ny tavlekomponent med typiske data (3-faset, når forsyningen er 3-faset). */
export function newPart(kind: BoardPartKind, project: Pick<Project, 'boardParts' | 'settings'>): BoardPart {
  const three = (project.settings.supply.phases ?? 1) === 3;
  const used = new Set((project.boardParts ?? []).map((p) => p.name));
  let n = (project.boardParts ?? []).filter((p) => p.kind === kind).length + 1;
  while (used.has(`${PART_PREFIX[kind]}${n}`)) n++;
  const base = { id: newId('tp'), kind, name: `${PART_PREFIX[kind]}${n}` };
  if (kind === 'spd') return { ...base, spdType: '2', phases: three ? 3 : 1, signal: false };
  if (kind === 'maaler') return { ...base, phases: 1, ratingA: 45, output: 'S0', groupIds: [] };
  return { ...base, poles: three ? 4 : 2, ratingA: three ? 63 : 40, source2: 'Generator', groupIds: [] };
}

/** Varer i kataloget, der kan bruges til en tavlekomponent af denne type. */
export function catalogChoicesFor(items: CatalogItem[], kind: BoardItem['kind']): CatalogItem[] {
  return items.filter((x) => x.board?.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'da'));
}

/** Varens data på komponenten (kaldes, når varen vælges). */
export function applyCatalogToPart(p: BoardPart, it: CatalogItem | undefined) {
  if (!it) {
    delete p.catalogId;
    return;
  }
  p.catalogId = it.id;
  const b = it.board;
  if (!b) return;
  if (b.width) p.width = b.width;
  if (b.ratingA) p.ratingA = b.ratingA;
  if (b.phases && p.kind !== 'omskifter') p.phases = b.phases;
  if (b.spdType && p.kind === 'spd') p.spdType = b.spdType;
  if (b.poles && p.kind === 'omskifter') p.poles = b.poles;
  if (p.kind === 'spd' && b.aux) p.signal = b.aux.includes('meld');
  if (p.kind === 'maaler' && b.aux) p.output = b.aux.includes('Modbus') ? 'Modbus' : b.aux.includes('S0') ? 'S0' : 'ingen';
}

/** Varen i kataloget, en komponent i tavlen bruger (komponentens egen, tavlekomponentens eller gruppens værn). */
export function boardItemCatalog(project: Project, it: BoardItem, items: CatalogItem[]): CatalogItem | undefined {
  const byId = (id: string | undefined) => (id ? items.find((x) => x.id === id) : undefined);
  if (it.partId) return byId(project.boardParts?.find((x) => x.id === it.partId)?.catalogId);
  if (it.catalogId) return byId(it.catalogId);
  if (it.groupId) {
    const g = project.groups.find((x) => x.id === it.groupId);
    if (!g) return undefined;
    const key = it.kind === 'rcd' ? `rcd-egen:${g.rcd.ratingMa}:${g.rcd.type}` : groupProtectionKey(g);
    return key ? itemForKey(items, key) : undefined;
  }
  if (it.rcdUnitId) {
    const u = project.rcdUnits?.find((x) => x.id === it.rcdUnitId);
    return u ? itemForKey(items, `rcd:${u.ratingA}:${u.ratingMa}:${u.type}:${u.poles}`) : undefined;
  }
  return undefined;
}

/** Hold tavlernes komponenter ajour med tavlekomponenterne og klemmeplanerne i kataloget. */
export function syncBoardItems(d: Project, C: Catalog) {
  if (!d.boards?.length) return;
  let items: CatalogItem[] | null = null;
  for (const b of d.boards)
    for (const it of b.items) {
      if (it.partId) {
        const p = d.boardParts?.find((x) => x.id === it.partId);
        if (p) {
          const poles = partPoles(p);
          if (it.poles !== poles) it.poles = poles;
          const aux = partAux(p);
          if (!same(it.aux, aux)) {
            if (aux) it.aux = aux;
            else delete it.aux;
          }
          if (it.kind !== PART_ITEM_KIND[p.kind]) it.kind = PART_ITEM_KIND[p.kind];
        }
      }
      // Kun komponenter, der kan have en vare, behøver kataloget.
      if (!it.partId && !it.catalogId && !it.groupId && !it.rcdUnitId) {
        if (it.terminals) delete it.terminals;
        continue;
      }
      items ??= allItems(C, d);
      const ci = boardItemCatalog(d, it, items);
      const plan = ci?.board?.terminals?.length ? ci.board.terminals : undefined;
      if (plan) {
        if (!same(it.terminals, plan)) it.terminals = clone(plan);
      } else if (it.terminals) delete it.terminals;
      if (!it.partId && it.catalogId && ci?.board) {
        if (ci.board.poles && it.poles !== ci.board.poles) it.poles = ci.board.poles;
        if (!same(it.aux, ci.board.aux)) {
          if (ci.board.aux?.length) it.aux = clone(ci.board.aux);
          else delete it.aux;
        }
      }
    }
}

/** Ny bredde for tavlernes komponenter efter en ændring af tavlekomponenten (hvis der er plads). */
export function resizePartItems(d: Project, partId: string) {
  const p = d.boardParts?.find((x) => x.id === partId);
  if (!p) return;
  const w = partWidth(p);
  for (const b of d.boards ?? [])
    for (const it of b.items)
      if (it.partId === partId && it.width !== w && canPlace(b, it.id, it.row, it.pos, w)) it.width = w;
}

/** Sæt tavlekomponenten i tavlen på første ledige plads. Giver komponentens id, eller null uden plads. */
export function placePart(d: Project, boardId: string, partId: string): string | null {
  const b = d.boards?.find((x) => x.id === boardId);
  const p = d.boardParts?.find((x) => x.id === partId);
  if (!b || !p) return null;
  const width = partWidth(p);
  const at = findFree(b, width);
  if (!at) return null;
  const aux = partAux(p);
  const it: BoardItem = { id: newId('tk'), kind: PART_ITEM_KIND[p.kind], width, poles: partPoles(p), label: '', partId: p.id, ...at, ...(aux ? { aux } : {}) };
  b.items.push(it);
  return it.id;
}

/** Slet tavlekomponenten og dens komponenter og ledere i tavlerne. */
export function removePart(d: Project, partId: string) {
  d.boardParts = (d.boardParts ?? []).filter((x) => x.id !== partId);
  for (const b of d.boards ?? []) {
    const ids = new Set(b.items.filter((i) => i.partId === partId).map((i) => i.id));
    if (!ids.size) continue;
    b.items = b.items.filter((i) => !ids.has(i.id));
    b.wires = b.wires.filter((w) => !('itemId' in w.from && ids.has(w.from.itemId)) && !('itemId' in w.to && ids.has(w.to.itemId)));
  }
}
