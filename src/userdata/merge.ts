/**
 * Mine data (v0.22): samlet eksportfil og fletning ved indlæsning. Det nyeste vinder: priser efter prisdato,
 * varer efter "rettet", tabeller/smarthome-produkter efter tidspunktet for rettelsen. Det, der kun findes
 * i filen, kommer med; det, der kun findes på computeren, bliver. Standardsæt (v0.22) i en fil eller backup lægges
 * ind i kataloget som varer (v0.23).
 */
import { parseTableState, type TableState } from '../calc/tables';
import { emptyCatalog, parseCatalog, type Catalog } from '../catalog/catalog';
import { parseKits } from '../assembly/catalog';
import { kitsIntoCatalog } from '../catalog/unify';
import { parseSmart, type SmartState } from '../smart/catalog';
import { mergeCategories } from '../catalog/categories';
import { DEFAULT_SUPPLIERS, parsePriceBook, type PriceBook, type SupplierId } from '../prices/pricebook';
import { mergeSender, parseSender, type SenderInfo } from '../quote/sender';
import type { DataName } from './io';

export interface DataSet {
  prisbog: PriceBook;
  katalog: Catalog;
  tabelvaerdier: TableState;
  smarthome: SmartState;
  /** Mine oplysninger (v0.28). */
  oplysninger: SenderInfo;
}

export interface DataBundle {
  format: 'stromlinje-data';
  version: 1;
  exportedAt: string;
  appVersion?: string;
  data: Partial<DataSet>;
}

export interface MergeStats {
  /** Findes kun i filen – tilføjet. */
  added: number;
  /** Findes begge steder, filens er nyere – opdateret. */
  updated: number;
  /** Findes begge steder, computerens er nyest eller den samme – beholdt. */
  kept: number;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const zero = (): MergeStats => ({ added: 0, updated: 0, kept: 0 });

export function makeBundle(set: Partial<DataSet>, appVersion?: string): DataBundle {
  return { format: 'stromlinje-data', version: 1, exportedAt: new Date().toISOString(), ...(appVersion ? { appVersion } : {}), data: set };
}

/** Parsere pr. datafil (tekst → normaliseret indhold). */
export const PARSERS: { [K in DataName]: (text: string | null) => DataSet[K] } = {
  prisbog: parsePriceBook,
  katalog: parseCatalog,
  tabelvaerdier: parseTableState,
  smarthome: parseSmart,
  oplysninger: parseSender,
};

/** Standardsæt fra v0.22 (tekst eller indhold) lagt ind i katalogdelen af et datasæt. Giver antal sæt. */
export function addOldKits(set: Partial<DataSet>, kits: unknown): number {
  if (kits == null) return 0;
  const ks = parseKits(typeof kits === 'string' ? kits : JSON.stringify(kits));
  if (!Object.keys(ks.kits).length) return 0;
  const cat = set.katalog ? clone(set.katalog) : emptyCatalog();
  kitsIntoCatalog(cat, ks);
  set.katalog = cat;
  return Object.keys(ks.kits).length;
}

/**
 * Læs en fil med data: en samlet eksport fra "Mine data" eller en enkelt datafil (fx prisbog.json fra en backup).
 * Giver null, hvis filen ikke er Strømlinje-data.
 */
export function parseDataFile(text: string): Partial<DataSet> | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(text);
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;
  const part = <K extends DataName>(k: K, v: unknown): Partial<DataSet> => ({ [k]: PARSERS[k](JSON.stringify(v)) }) as Partial<DataSet>;
  if (d.format === 'stromlinje-data' && d.data && typeof d.data === 'object') {
    const out: Partial<DataSet> = {};
    const data = d.data as Record<string, unknown>;
    for (const [k, v] of Object.entries(data)) if (k in PARSERS && v) Object.assign(out, part(k as DataName, v));
    addOldKits(out, data.standardsaet);
    return out;
  }
  if (d.format === 'stromlinje-katalog') return part('katalog', d);
  if (d.format === 'stromlinje-tabeller') return part('tabelvaerdier', d);
  if (d.format === 'stromlinje-standardsaet') {
    const out: Partial<DataSet> = {};
    return addOldKits(out, d) ? out : null;
  }
  if (d.format === 'stromlinje-smarthome') return part('smarthome', d);
  if (d.format === 'stromlinje-oplysninger') return part('oplysninger', d);
  if (d.items && typeof d.items === 'object' && !Array.isArray(d.items) && Array.isArray(d.suppliers)) return part('prisbog', d);
  return null;
}

// --- Prisbog -----------------------------------------------------------------------------------------

export function mergePriceBooks(cur: PriceBook, inc: PriceBook): { result: PriceBook; stats: MergeStats } {
  const out = clone(cur);
  const st = zero();
  for (const [el, it] of Object.entries(inc.items)) {
    const c = out.items[el];
    if (!c) {
      out.items[el] = clone(it);
      st.added++;
      continue;
    }
    let changed = false;
    for (const [sup, q] of Object.entries(it.quotes) as [SupplierId, NonNullable<(typeof it.quotes)[SupplierId]>][]) {
      const cq = c.quotes[sup];
      if (q && (!cq || q.date > cq.date)) {
        c.quotes[sup] = { ...q };
        changed = true;
      }
    }
    if ((!c.name || c.name === c.el) && it.name && it.name !== it.el) {
      c.name = it.name;
      changed = true;
    }
    if (!c.unit && it.unit) {
      c.unit = it.unit;
      changed = true;
    }
    if (!c.ean && it.ean) {
      c.ean = it.ean;
      changed = true;
    }
    for (const [sup, url] of Object.entries(it.links ?? {}) as [SupplierId, string][]) {
      if (url && !c.links?.[sup]) {
        (c.links ??= {})[sup] = url;
        changed = true;
      }
    }
    if (changed) st.updated++;
    else st.kept++;
  }
  // Forhandlere: egne forhandlere fra filen kommer med; den senest rettede vinder. Ældre filer uden tidsstempel:
  // en rettet søgeadresse i filen bruges, hvis computerens er programmets standard.
  for (const i of inc.suppliers) {
    const k = out.suppliers.findIndex((x) => x.id === i.id);
    if (k < 0) {
      out.suppliers.push(clone(i));
      continue;
    }
    const s = out.suppliers[k];
    if ((i.changed ?? '') > (s.changed ?? '')) out.suppliers[k] = { ...clone(i), ...(s.custom ? { custom: true } : {}) };
    else if (!i.changed && !s.changed) {
      const def = DEFAULT_SUPPLIERS.find((x) => x.id === s.id);
      if (def && s.urlTemplate === def.urlTemplate && i.urlTemplate && i.urlTemplate !== def.urlTemplate) s.urlTemplate = i.urlTemplate;
    }
  }
  for (const [sup, m] of Object.entries(inc.mappings) as [SupplierId, PriceBook['mappings'][SupplierId]][]) if (m && !out.mappings[sup]) out.mappings[sup] = clone(m);
  return { result: out, stats: st };
}

// --- Katalog -----------------------------------------------------------------------------------------

export function mergeCatalogs(cur: Catalog, inc: Catalog): { result: Catalog; stats: MergeStats } {
  const out = clone(cur);
  const st = zero();
  const sameItem = (a: Catalog['items'][number], b: Catalog['items'][number]) =>
    a.kind === b.kind && a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && (a.elNumber ?? '') === (b.elNumber ?? '');
  for (const it of inc.items) {
    const i = out.items.findIndex((x) => x.id === it.id);
    if (i < 0) {
      // Samme vare oprettet hver for sig (andet id): ikke to gange
      if (out.items.some((x) => sameItem(x, it))) st.kept++;
      else {
        out.items.push(clone(it));
        st.added++;
      }
      continue;
    }
    if ((it.updatedAt ?? '') > (out.items[i].updatedAt ?? '')) {
      out.items[i] = clone(it);
      st.updated++;
    } else st.kept++;
  }
  const ids = new Set(out.items.map((x) => x.id));
  for (const [sym, id] of Object.entries(inc.standard)) if ((!out.standard[sym] || !ids.has(out.standard[sym])) && ids.has(id)) out.standard[sym] = id;
  out.categories = mergeCategories(out.categories ?? [], inc.categories ?? []);
  return { result: out, stats: st };
}

// --- Rettelser med tidsstempel (tabeller, smarthome) -------------------------------------------------

/** Fælles regel: filens udgave vinder, hvis den er rettet senere (eller kun findes i filen). */
function stampedWinners(
  ids: Iterable<string>,
  has: (side: 'cur' | 'inc', id: string) => boolean,
  stamp: (side: 'cur' | 'inc', id: string) => string,
): { take: string[]; stats: MergeStats } {
  const st = zero();
  const take: string[] = [];
  for (const id of new Set(ids)) {
    const c = has('cur', id);
    const i = has('inc', id);
    const sc = stamp('cur', id);
    const si = stamp('inc', id);
    if (si > sc || (si === sc && !c && i)) {
      if (c === i && !c) continue; // ingen af dem har noget
      take.push(id);
      if (c) st.updated++;
      else st.added++;
    } else if (i) st.kept++;
  }
  return { take, stats: st };
}

export function mergeTables(cur: TableState, inc: TableState): { result: TableState; stats: MergeStats } {
  const S = { cur, inc };
  const ids = [cur, inc].flatMap((s) => [...Object.keys(s.values), ...Object.keys(s.verified), ...Object.keys(s.changed ?? {})]);
  const { take, stats } = stampedWinners(
    ids,
    (k, id) => id in S[k].values || id in S[k].verified,
    (k, id) => S[k].changed?.[id] ?? S[k].verified[id] ?? '',
  );
  const out: TableState = { values: { ...cur.values }, verified: { ...cur.verified }, changed: { ...(cur.changed ?? {}) } };
  for (const id of take) {
    if (inc.values[id]) out.values[id] = clone(inc.values[id]);
    else delete out.values[id];
    if (inc.verified[id]) out.verified[id] = inc.verified[id];
    else delete out.verified[id];
    const s = inc.changed?.[id] ?? inc.verified[id];
    if (s) out.changed![id] = s;
  }
  return { result: out, stats };
}

export function mergeSmart(cur: SmartState, inc: SmartState): { result: SmartState; stats: MergeStats } {
  const S = { cur, inc };
  const ids = [cur, inc].flatMap((s) => [...Object.keys(s.overrides), ...Object.keys(s.verified), ...Object.keys(s.changed)]);
  const { take, stats } = stampedWinners(
    ids,
    (k, id) => id in S[k].overrides || id in S[k].verified,
    (k, id) => S[k].changed[id] ?? S[k].verified[id] ?? '',
  );
  const out: SmartState = { overrides: { ...cur.overrides }, verified: { ...cur.verified }, changed: { ...cur.changed } };
  for (const id of take) {
    if (inc.overrides[id]) out.overrides[id] = clone(inc.overrides[id]);
    else delete out.overrides[id];
    if (inc.verified[id]) out.verified[id] = inc.verified[id];
    else delete out.verified[id];
    const s = inc.changed[id] ?? inc.verified[id];
    if (s) out.changed[id] = s;
  }
  return { result: out, stats };
}

// --- Alt på én gang ----------------------------------------------------------------------------------

export function mergeDataSets(cur: DataSet, inc: Partial<DataSet>): { result: DataSet; stats: Partial<Record<DataName, MergeStats>> } {
  const result = { ...cur };
  const stats: Partial<Record<DataName, MergeStats>> = {};
  if (inc.prisbog) ({ result: result.prisbog, stats: stats.prisbog } = mergePriceBooks(cur.prisbog, inc.prisbog));
  if (inc.katalog) ({ result: result.katalog, stats: stats.katalog } = mergeCatalogs(cur.katalog, inc.katalog));
  if (inc.tabelvaerdier) ({ result: result.tabelvaerdier, stats: stats.tabelvaerdier } = mergeTables(cur.tabelvaerdier, inc.tabelvaerdier));
  if (inc.smarthome) ({ result: result.smarthome, stats: stats.smarthome } = mergeSmart(cur.smarthome, inc.smarthome));
  if (inc.oplysninger) ({ result: result.oplysninger, stats: stats.oplysninger } = mergeSender(cur.oplysninger, inc.oplysninger));
  return { result, stats };
}

/** Hvad en datafil indeholder – kort tekst til oversigten. */
export function describeData(name: DataName, set: Partial<DataSet>): string {
  const n = (x: number, one: string, many: string) => `${x.toLocaleString('da-DK')} ${x === 1 ? one : many}`;
  switch (name) {
    case 'prisbog': {
      const b = set.prisbog;
      if (!b) return '';
      const items = Object.values(b.items);
      const quotes = items.reduce((s, it) => s + Object.keys(it.quotes).length, 0);
      return `${n(items.length, 'vare', 'varer')}, ${n(quotes, 'pris', 'priser')}`;
    }
    case 'katalog': {
      const c = set.katalog;
      if (!c) return '';
      return `${n(c.items.length, 'vare', 'varer')}, ${n(Object.keys(c.standard).length, 'standardvare', 'standardvarer')}`;
    }
    case 'tabelvaerdier': {
      const t = set.tabelvaerdier;
      if (!t) return '';
      return `${n(Object.keys(t.values).length, 'rettet tabel', 'rettede tabeller')}, ${n(Object.keys(t.verified).length, 'verificeret', 'verificerede')}`;
    }
    case 'smarthome': {
      const s = set.smarthome;
      if (!s) return '';
      return `${n(Object.keys(s.overrides).length, 'rettet produkt', 'rettede produkter')}, ${n(Object.keys(s.verified).length, 'verificeret', 'verificerede')}`;
    }
    case 'oplysninger': {
      const o = set.oplysninger;
      if (!o) return '';
      return o.name.trim() ? `${o.name.trim()}${o.cvr.trim() ? ', CVR ' + o.cvr.trim() : ''}` : 'ikke udfyldt';
    }
  }
}

/** "12 nye, 3 opdateret, 40 beholdt" */
export function statsText(s: MergeStats): string {
  const parts = [];
  if (s.added) parts.push(`${s.added.toLocaleString('da-DK')} ${s.added === 1 ? 'ny' : 'nye'}`);
  if (s.updated) parts.push(`${s.updated.toLocaleString('da-DK')} nyere i filen`);
  if (s.kept) parts.push(`${s.kept.toLocaleString('da-DK')} uændret`);
  return parts.join(', ') || 'intet nyt';
}
