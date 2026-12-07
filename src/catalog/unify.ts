/**
 * Ét varekatalog (v0.23): standardsæt og rettelser i materialelisten samles i kataloget.
 *  - Standardsæt er varer (sæt af dele), der er standard for deres symbol.
 *  - Navn, EL-nr., EAN, links og pris (uden EL-nr.) på en materialelinje gemmes i kataloget og gælder alle projekter –
 *    medmindre linjen er sat til "kun dette projekt" (`MaterialLineOverride.local`). Skjul og låst grossist hører til projektet.
 * Funktionerne her er rene: de retter et katalog (immer-draft) og giver en ændring til projektet.
 */
import type { MaterialLine } from '../calc/materials';
import type { AssemblyPart, CatalogItem, CatalogProtection, Device, DeviceAssembly, MaterialLineOverride, Project, SupplierKey } from '../model/types';
import { getSymbol } from '../symbols/library';
import { SERIES, type KitState } from '../assembly/catalog';
import { cableKey, groupProtectionKey, itemForKey, itemFromDevice, kindForKey, linkDevice, type Catalog } from './catalog';

type Links = Partial<Record<SupplierKey, string>>;

/** Varedata på en materialelinje. `null`/'' fjerner feltet. */
export interface LineData {
  elNumber?: string;
  name?: string;
  price?: number | null;
  links?: Links | null;
  ean?: string | null;
}

export const LINE_DATA_FIELDS = ['elNumber', 'name', 'price', 'links', 'ean'] as const;
type DataField = (typeof LINE_DATA_FIELDS)[number];

const FIELD_LABEL: Record<DataField, string> = { elNumber: 'EL-nr.', name: 'betegnelse', price: 'pris', links: 'varelinks', ean: 'EAN' };

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const seriesName = (id: string | undefined) => SERIES.find((s) => s.id === id)?.label ?? 'Generisk';

/** Dine standardsæt ud fra kataloget: standardvaren pr. symbol, når den er et sæt af dele. */
export function kitsFromCatalog(c: Catalog): Record<string, DeviceAssembly> {
  const out: Record<string, DeviceAssembly> = {};
  for (const [sym, id] of Object.entries(c.standard)) {
    const it = c.items.find((x) => x.id === id);
    if (it?.parts?.length) out[sym] = { series: it.series ?? 'generisk', parts: clone(it.parts) };
  }
  return out;
}

// --- Standardsæt → kataloget ---------------------------------------------------------------

/**
 * Læg gamle standardsæt (standardsaet.json) ind i kataloget som varer. Et sæt bliver standard for sit symbol, hvis
 * symbolet ikke allerede har en standardvare (den vandt også før). Et sæt, der allerede findes som vare, springes over.
 */
export function kitsIntoCatalog(c: Catalog, ks: KitState, now = new Date().toISOString()): { report: string[]; added: number } {
  const report: string[] = [];
  let added = 0;
  for (const [symbolId, kit] of Object.entries(ks.kits)) {
    if (!kit?.parts?.length) continue;
    const symName = getSymbol(symbolId).name;
    const parts = kit.parts.map((p) => {
      const x = clone(p);
      delete x.column;
      return x;
    });
    const existing = c.items.find((x) => x.symbolId === symbolId && x.parts?.length && same(x.parts, parts) && (x.series ?? 'generisk') === (kit.series ?? 'generisk'));
    let id = existing?.id;
    if (!existing) {
      id = c.items.some((x) => x.id === `saet-${symbolId}`) ? `saet-${symbolId}-${c.items.length}` : `saet-${symbolId}`;
      c.items.push({
        id,
        kind: 'materiel',
        name: `${symName} – ${seriesName(kit.series)}`,
        unit: 'stk',
        symbolId,
        series: kit.series,
        parts,
        updatedAt: ks.changed[symbolId] ?? now,
      });
      added++;
    }
    const std = c.standard[symbolId];
    if (!std || !c.items.some((x) => x.id === std)) {
      c.standard[symbolId] = id!;
      report.push(`${symName}: dit standardsæt er nu en vare i kataloget og standard for symbolet.`);
    } else if (std !== id) {
      const other = c.items.find((x) => x.id === std)!;
      report.push(`${symName}: dit standardsæt er lagt i kataloget, men "${other.name}" er fortsat standard (den blev også brugt før).`);
    }
  }
  return { report, added };
}

// --- Materialelinjer → kataloget -------------------------------------------------------------

/** Tavledata ud fra en materialelinjes nøgle (fra en gruppe eller RCD i projektet). */
export function protectionForKey(project: Project, key: string): CatalogProtection | undefined {
  for (const g of project.groups) {
    if (groupProtectionKey(g) === key) {
      const p = g.protection;
      if (p.type === 'ingen') continue;
      return {
        type: p.type,
        curve: p.curve,
        ratingA: p.ratingA,
        poles: p.poles,
        ...(p.type === 'RCBO' ? { ratingMa: g.rcd.ratingMa, rcdType: g.rcd.type } : {}),
      };
    }
    if (`rcd-egen:${g.rcd.ratingMa}:${g.rcd.type}` === key) return { type: 'RCD', ratingMa: g.rcd.ratingMa, rcdType: g.rcd.type };
  }
  for (const r of project.rcdUnits ?? [])
    if (`rcd:${r.ratingA}:${r.ratingMa}:${r.type}:${r.poles}` === key) return { type: 'RCD', ratingA: r.ratingA, ratingMa: r.ratingMa, rcdType: r.type, poles: r.poles };
  return undefined;
}

export type LineTarget =
  /** Varen passer på linjens nøgle (tavle, kabel, føringsvej, smarthome eller en gemt linje). */
  | { mode: 'key'; item: CatalogItem }
  /** Linjen er symbolernes vare (én vare med EL-nr. og navn). */
  | { mode: 'device'; item: CatalogItem }
  /** Linjen er en eller flere dele i symbolernes sæt. */
  | { mode: 'set'; item: CatalogItem; parts: number[] }
  /** En vare med samme EL-nr. – den kobles til linjen. */
  | { mode: 'attach'; item: CatalogItem }
  | null;

function lineDevices(project: Project, l: MaterialLine): Device[] {
  return (l.refs ?? [])
    .filter((r) => r.kind === 'device')
    .map((r) => project.sheets.find((s) => s.id === r.sheetId)?.devices.find((d) => d.id === r.id))
    .filter((d): d is Device => !!d);
}

/** Delene i et sæt, som en linje kommer fra (samme nøgle som i materialelisten). */
function partsForKey(parts: AssemblyPart[], key: string): number[] {
  const out: number[] = [];
  parts.forEach((p, i) => {
    const el = p.elNumber?.trim() ?? '';
    if ((el ? `el:${el}` : `del:${p.role}:${p.name}`) === key) out.push(i);
  });
  return out;
}

/** Hvor linjens varedata ligger i kataloget (kun varer i kataloget på computeren). */
export function lineTarget(project: Project, items: CatalogItem[], l: MaterialLine): LineTarget {
  const byKey = itemForKey(items, l.key);
  if (byKey) return { mode: 'key', item: byKey };
  const devs = lineDevices(project, l);
  const ids = [...new Set(devs.map((d) => d.catalogId ?? ''))];
  if (devs.length && ids.length === 1 && ids[0]) {
    const it = items.find((x) => x.id === ids[0]);
    if (it?.parts?.length) {
      const parts = partsForKey(it.parts, l.key);
      if (parts.length) return { mode: 'set', item: it, parts };
    } else if (it) return { mode: 'device', item: it };
  }
  const el = l.elNumber?.trim();
  if (el) {
    const it = items.find((x) => x.kind !== 'materiel' && x.elNumber?.trim() === el);
    if (it) return { mode: 'attach', item: it };
  }
  return null;
}

/** Læg felterne på en vare (tomme felter fjernes). */
function patchItem(it: CatalogItem, patch: LineData, now: string) {
  if (patch.name !== undefined && patch.name.trim()) it.name = patch.name.trim();
  if (patch.elNumber !== undefined) {
    if (patch.elNumber.trim()) it.elNumber = patch.elNumber.trim();
    else delete it.elNumber;
  }
  if (patch.price !== undefined) {
    if (patch.price === null) delete it.price;
    else it.price = patch.price;
  }
  if (patch.links !== undefined) {
    if (patch.links && Object.keys(patch.links).length) it.links = clone(patch.links);
    else delete it.links;
  }
  if (patch.ean !== undefined) {
    if (patch.ean) it.ean = patch.ean;
    else delete it.ean;
  }
  it.updatedAt = now;
}

const fieldsOf = (patch: LineData) => LINE_DATA_FIELDS.filter((k) => patch[k] !== undefined);

/** Fjern linjens varedata fra projektets rettelser (de ligger nu i kataloget). */
function clearOverride(p: Project, key: string, fields: readonly DataField[]) {
  const o = p.materials?.overrides[key];
  if (!o) return;
  for (const k of fields) delete o[k];
  delete o.local;
  if (!Object.keys(o).length) delete p.materials!.overrides[key];
}

/**
 * Gem varedata fra en materialelinje i kataloget. Retter `c` (et draft af kataloget) og giver en funktion, der retter
 * projektet bagefter (fjerner rettelserne fra projektet og kobler symbolerne til en ny vare). Giver varens id.
 */
export function writeLineData(
  project: Project,
  c: Catalog,
  l: MaterialLine,
  patch: LineData,
  now: string,
  newItemId: () => string,
): { itemId: string; fixProject: (p: Project) => void } {
  const fields = fieldsOf(patch);
  const t = lineTarget(project, c.items, l);
  const item = t && c.items.find((x) => x.id === t.item.id);
  if (t && item && t.mode !== 'set') {
    if (t.mode === 'attach') {
      item.matchKeys = [...new Set([...(item.matchKeys ?? []), l.key])];
      item.matchLabel ??= l.name;
    }
    patchItem(item, patch, now);
    return { itemId: item.id, fixProject: (p) => clearOverride(p, l.key, fields) };
  }
  if (t && item && t.mode === 'set' && patch.price === undefined && patch.links === undefined && patch.ean === undefined) {
    for (const i of t.parts) {
      const part = item.parts![i];
      if (patch.name !== undefined && patch.name.trim()) part.name = patch.name.trim();
      if (patch.elNumber !== undefined) {
        if (patch.elNumber.trim()) part.elNumber = patch.elNumber.trim();
        else delete part.elNumber;
      }
    }
    item.updatedAt = now;
    return { itemId: item.id, fixProject: (p) => clearOverride(p, l.key, fields) };
  }
  // Ny vare ud fra linjen (med rettelsen)
  const name = (patch.name?.trim() || l.name).trim();
  const elNumber = patch.elNumber !== undefined ? patch.elNumber.trim() : l.elNumber;
  const price = patch.price !== undefined ? patch.price : l.manualPrice;
  const links = patch.links !== undefined ? patch.links : l.links;
  const ean = patch.ean !== undefined ? patch.ean : l.ean;
  const base: Omit<CatalogItem, 'id'> = {
    kind: kindForKey(l.key),
    name,
    unit: l.unit,
    ...(elNumber ? { elNumber } : {}),
    ...(price !== undefined && price !== null ? { price } : {}),
    ...(links && Object.keys(links).length ? { links: clone(links) } : {}),
    ...(ean ? { ean } : {}),
    updatedAt: now,
  };
  const devs = lineDevices(project, l);
  const symbols = [...new Set(devs.map((d) => d.symbolId))];
  const fromSymbol =
    (l.key.startsWith('sym:') || l.key.startsWith('el:')) && symbols.length === 1 && devs.every((d) => !d.catalogId && !d.assembly?.parts.length && !d.smart?.length);
  const id = newItemId();
  let it: CatalogItem;
  if (fromSymbol) {
    it = { ...itemFromDevice(devs[0], name), ...base, kind: 'materiel', symbolId: symbols[0], id };
    delete it.favorite;
  } else {
    it = { ...base, id, matchKeys: [l.key], matchLabel: name };
    if (it.kind === 'kabel') {
      const cab = project.sheets.flatMap((s) => s.cables).find((x) => cableKey(x.spec) === l.key);
      if (cab) it.cable = clone(cab.spec);
    }
    if (it.kind === 'tavle') {
      const pr = protectionForKey(project, l.key);
      if (pr) it.protection = pr;
    }
    if (it.kind === 'smart') it.smartProductId = l.key.slice('smart:'.length);
  }
  c.items.push(it);
  if (fromSymbol && !c.standard[symbols[0]]) c.standard[symbols[0]] = id;
  const linkIds = new Set(fromSymbol ? devs.map((d) => d.id) : []);
  const snapshot = clone(it);
  return {
    itemId: id,
    fixProject: (p) => {
      clearOverride(p, l.key, LINE_DATA_FIELDS);
      if (linkIds.size) for (const s of p.sheets) for (const d of s.devices) if (linkIds.has(d.id) && !d.catalogId) linkDevice(d, snapshot);
    },
  };
}

/** Projektets rettelse som LineData (kun varedata). */
export function overrideData(o: MaterialLineOverride | undefined): LineData {
  const out: LineData = {};
  if (!o) return out;
  if (o.elNumber !== undefined) out.elNumber = o.elNumber;
  if (o.name !== undefined) out.name = o.name;
  if (o.price !== undefined) out.price = o.price;
  if (o.links !== undefined) out.links = o.links;
  if (o.ean !== undefined) out.ean = o.ean;
  return out;
}

/** Kataloget har allerede en anden værdi for et af felterne? */
function conflictFields(t: LineTarget, items: CatalogItem[], data: LineData): DataField[] {
  if (!t) return [];
  const it = items.find((x) => x.id === t.item.id);
  if (!it) return [];
  const out: DataField[] = [];
  for (const k of fieldsOf(data)) {
    let cur: unknown;
    if (t.mode === 'set') {
      if (k !== 'name' && k !== 'elNumber') {
        out.push(k);
        continue;
      }
      cur = it.parts?.[t.parts[0]]?.[k];
    } else cur = it[k];
    if (cur !== undefined && cur !== '' && !same(cur, data[k])) out.push(k);
  }
  return out;
}

export interface MoveReport {
  /** Linjer, hvis rettelser er flyttet til kataloget. */
  moved: string[];
  /** Linjer, der beholder rettelserne i projektet (kataloget har en anden værdi). */
  kept: { name: string; fields: string }[];
}

/**
 * Flyt projektets rettelser (navn, EL-nr., EAN, links, pris) ind i kataloget. Har kataloget allerede en anden værdi,
 * bliver rettelsen i projektet ("kun dette projekt"). Linjer, der ikke findes længere, røres ikke.
 */
export function moveOverrides(
  project: Project,
  c: Catalog,
  lines: MaterialLine[],
  now: string,
  newItemId: () => string,
): { report: MoveReport; fixProject: (p: Project) => void } {
  const report: MoveReport = { moved: [], kept: [] };
  const fixes: ((p: Project) => void)[] = [];
  const overrides = project.materials?.overrides ?? {};
  for (const l of lines) {
    if (l.extraId) continue;
    const o = overrides[l.key];
    if (!o || o.local) continue;
    const data = overrideData(o);
    if (!fieldsOf(data).length) continue;
    const t = lineTarget(project, c.items, l);
    const conflicts = conflictFields(t, c.items, data);
    if (conflicts.length) {
      report.kept.push({ name: l.name, fields: conflicts.map((k) => FIELD_LABEL[k]).join(', ') });
      fixes.push((p) => {
        const x = p.materials?.overrides[l.key];
        if (x) x.local = true;
      });
      continue;
    }
    const r = writeLineData(project, c, l, data, now, newItemId);
    fixes.push(r.fixProject);
    report.moved.push(l.name);
  }
  return { report, fixProject: (p) => fixes.forEach((f) => f(p)) };
}
