/**
 * Fælles prisbog: nettopriser (ekskl. moms) pr. EL-nr. og forhandler med dato.
 * Gemmes på computeren og bruges i alle projekter.
 *
 * Forhandlere (v0.31): grossisterne LM, Solar og Dahl er med fra start; ejeren kan oprette egne (byggemarked, webshop …),
 * og alle er ligestillede: priser, import, "billigste" og ordren pr. forhandler. En skjult forhandler vises ikke og
 * bruges ikke som billigste – dens priser bevares.
 */

/** Forhandlerens id ('lm', 'solar', 'dahl' eller et id for en egen forhandler). */
export type SupplierId = string;

export type SupplierKind = 'grossist' | 'byggemarked' | 'webshop' | 'andet';
export const SUPPLIER_KINDS: SupplierKind[] = ['grossist', 'byggemarked', 'webshop', 'andet'];
export const SUPPLIER_KIND_LABEL: Record<SupplierKind, string> = { grossist: 'Grossist', byggemarked: 'Byggemarked', webshop: 'Webshop', andet: 'Andet' };

export interface Supplier {
  id: SupplierId;
  name: string;
  short: string;
  /** Link til søgning på varen. {elnr} erstattes med EL-nummeret (eller EAN/betegnelsen). */
  urlTemplate: string;
  /** Skjult: vises ikke og bruges ikke som billigste. Priserne bevares. */
  hidden?: boolean;
  /** Farve i lister og knapper (#rrggbb). */
  color?: string;
  /** Oprettet af ejeren (kan slettes). */
  custom?: boolean;
  kind?: SupplierKind;
  /** Hent priser automatisk fra butikkens offentlige hjemmeside (v0.34; kun byggemarkeder/webshops – aldrig grossisterne). */
  autoPrices?: boolean;
  /** Varelinks på søgesiden indeholder denne tekst (fx "/p/"); tom = gæt ud fra adressen. */
  productPattern?: string;
  /** Sidst rettet (ISO) – til fletning af Mine data. */
  changed?: string;
}

/** Søgeadresserne er et bedste bud – de kan rettes under Varer → Forhandlere, hvis en grossist ændrer sin hjemmeside. */
export const DEFAULT_SUPPLIERS: Supplier[] = [
  { id: 'lm', name: 'Lemvigh-Müller', short: 'LM', urlTemplate: 'https://www.lemu.dk/da/search?q={elnr}', color: '#2f6db5', kind: 'grossist' },
  { id: 'solar', name: 'Solar', short: 'Solar', urlTemplate: 'https://www.solar.dk/search/?text={elnr}', color: '#d9822b', kind: 'grossist' },
  { id: 'dahl', name: 'Brdr. Dahl', short: 'Dahl', urlTemplate: 'https://www.dahl.dk/search?q={elnr}', color: '#2f8f5b', kind: 'grossist' },
];

/** Farver til nye forhandlere (den første, der ikke er brugt). */
export const SUPPLIER_COLORS = ['#7a4fb5', '#c0392b', '#16879c', '#b5862f', '#5b6b7a', '#c2508a', '#4f8a2f', '#8a5a2f'];

/** Forhandlere, der vises (og bruges som billigste). */
export const visibleSuppliers = (book: Pick<PriceBook, 'suppliers'>): Supplier[] => book.suppliers.filter((s) => !s.hidden);

export const supplierById = (book: Pick<PriceBook, 'suppliers'>, id: string | null | undefined): Supplier | undefined =>
  id ? book.suppliers.find((s) => s.id === id) : undefined;

/** Kort navn på en forhandler (også en slettet: id'et). */
export const supplierShort = (book: Pick<PriceBook, 'suppliers'>, id: string | null | undefined): string => (id ? (supplierById(book, id)?.short ?? id) : '');
export const supplierName = (book: Pick<PriceBook, 'suppliers'>, id: string | null | undefined): string => (id ? (supplierById(book, id)?.name ?? id) : '');

/** En ny forhandler med et id, der ikke er brugt. */
export function newSupplier(existing: Supplier[], name: string, now = new Date().toISOString()): Supplier {
  const base =
    name
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'oe')
      .replace(/å/g, 'aa')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'forhandler';
  let id = `f-${base}`;
  for (let i = 2; existing.some((s) => s.id === id); i++) id = `f-${base}-${i}`;
  const used = new Set(existing.map((s) => s.color));
  const color = SUPPLIER_COLORS.find((c) => !used.has(c)) ?? SUPPLIER_COLORS[existing.length % SUPPLIER_COLORS.length];
  const short = name.trim().split(/\s+/)[0]?.slice(0, 10) || 'Ny';
  return { id, name: name.trim() || 'Ny forhandler', short, urlTemplate: '', color, custom: true, kind: 'byggemarked', changed: now };
}

/** Læs forhandlerlisten fra en gemt prisbog: gemt rækkefølge og egne forhandlere; grossisterne er der altid. */
export function parseSuppliers(raw: unknown): Supplier[] {
  const list = Array.isArray(raw) ? (raw as Partial<Supplier>[]) : [];
  const out: Supplier[] = [];
  for (const x of list) {
    if (!x || typeof x.id !== 'string' || !x.id || out.some((s) => s.id === x.id)) continue;
    const def = DEFAULT_SUPPLIERS.find((s) => s.id === x.id);
    if (def) out.push({ ...def, ...x, id: def.id, custom: undefined } as Supplier);
    else if (typeof x.name === 'string') out.push({ urlTemplate: '', short: x.name.slice(0, 10), ...x, custom: true } as Supplier);
  }
  for (const def of DEFAULT_SUPPLIERS) if (!out.some((s) => s.id === def.id)) out.push({ ...def });
  for (const s of out) if (s.custom === undefined) delete s.custom;
  return out;
}

export interface PriceQuote {
  /** Nettopris ekskl. moms pr. enhed (kr.). */
  price: number;
  /** Dato for prisen (ÅÅÅÅ-MM-DD). */
  date: string;
  /** 'auto' = hentet automatisk fra butikkens hjemmeside (v0.34). */
  source: 'manuel' | 'import' | 'auto';
  /** Grossistens enhed, hvis den er kendt (fx STK, M, RL). */
  unit?: string;
}

export interface PriceItem {
  /** EL-nummer (kun cifre). */
  el: string;
  name: string;
  unit?: string;
  quotes: Partial<Record<SupplierId, PriceQuote>>;
  /** Direkte links til varen hos forhandlerne (sat ind af ejeren). */
  links?: Partial<Record<SupplierId, string>>;
  /** EAN-nummer – samme hos alle grossister. */
  ean?: string;
}

/** Hvilke kolonner i en prisfil der er hvad (huskes pr. forhandler). */
export interface ImportMapping {
  /** Overskrifterne i filen (til genkendelse). */
  headers: string[];
  headerRow: number;
  el: number;
  name: number | null;
  unit: number | null;
  price: number;
}

/** Hvordan en automatisk kontrol af én vare hos én butik gik (v0.34). */
export type AutoStatus = 'ny' | 'ændret' | 'uændret' | 'forslag' | 'ikke-fundet' | 'afviger' | 'blokeret' | 'robots' | 'fejl';

export interface AutoEntry {
  itemId: string;
  /** Varens navn (som det var ved kontrollen). */
  name: string;
  supplier: SupplierId;
  status: AutoStatus;
  /** Ekskl. moms. */
  from?: number;
  to?: number;
  /** Butikkens pris inkl. moms. */
  shopPrice?: number;
  url?: string;
  /** Kort forklaring (fx "stor ændring – tjek varen"). */
  note?: string;
}

/** Fundet på navn (ikke på EAN) – ejeren godkender, før prisen og linket gemmes. */
export interface AutoSuggestion {
  /** '<vare-id>|<butik>'. */
  key: string;
  itemId: string;
  supplier: SupplierId;
  url: string;
  foundName: string;
  /** Inkl. moms. */
  shopPrice: number;
  /** Ekskl. moms. */
  price: number;
  /** Hvor godt navnet passer (0–1). */
  score: number;
  date: string;
}

export interface AutoRun {
  started: string;
  finished?: string;
  stopped?: boolean;
  /** "Opdater nu" (alle varer) i stedet for kun dem, der var forfaldne. */
  forced?: boolean;
  entries: AutoEntry[];
  /** Varer, der ikke kontrolleres: sæt (prisen er summen af delene) og metervarer. */
  skipped: { sets: number; meters: number };
  /** Ejeren har set oversigten. */
  seen?: boolean;
}

/** Automatiske priser fra byggemarkeder (v0.34). */
export interface AutoPriceState {
  /** Hent ved start, når det er tid. */
  enabled: boolean;
  intervalDays: number;
  /** Pause mellem to sider hos samme butik (sekunder). */
  pauseSec: number;
  /** '<vare-id>|<butik>' → dato for sidste kontrol (ÅÅÅÅ-MM-DD). */
  checked: Record<string, string>;
  /** Butik → dato, hvor den blokerede (springes over i 3 dage). */
  blocked: Record<SupplierId, string>;
  suggestions: AutoSuggestion[];
  /** '<vare-id>|<butik>' → afviste forslag (adresser). */
  rejected: Record<string, string[]>;
  last?: AutoRun;
}

export const emptyAutoState = (): AutoPriceState => ({ enabled: false, intervalDays: 14, pauseSec: 4, checked: {}, blocked: {}, suggestions: [], rejected: {} });

export function parseAutoState(raw: unknown): AutoPriceState {
  const d = emptyAutoState();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<AutoPriceState>;
  const obj = <T>(v: unknown, def: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : def);
  return {
    enabled: !!r.enabled,
    intervalDays: typeof r.intervalDays === 'number' && r.intervalDays >= 1 ? r.intervalDays : d.intervalDays,
    pauseSec: typeof r.pauseSec === 'number' && r.pauseSec >= 0 ? r.pauseSec : d.pauseSec,
    checked: obj(r.checked, {}),
    blocked: obj(r.blocked, {}),
    suggestions: Array.isArray(r.suggestions) ? r.suggestions : [],
    rejected: obj(r.rejected, {}),
    ...(r.last && typeof r.last === 'object' && Array.isArray(r.last.entries) ? { last: r.last } : {}),
  };
}

export interface PriceBook {
  version: 1;
  items: Record<string, PriceItem>;
  suppliers: Supplier[];
  settings: { maxAgeMonths: number; vatPct: number };
  mappings: Partial<Record<SupplierId, ImportMapping>>;
  /** Automatiske priser fra byggemarkeder (v0.34). */
  auto: AutoPriceState;
}

export function emptyPriceBook(): PriceBook {
  return {
    version: 1,
    items: {},
    suppliers: DEFAULT_SUPPLIERS.map((s) => ({ ...s })),
    settings: { maxAgeMonths: 3, vatPct: 25 },
    mappings: {},
    auto: emptyAutoState(),
  };
}

/** Læs en gemt prisbog og udfyld manglende felter. */
export function parsePriceBook(text: string | null): PriceBook {
  const def = emptyPriceBook();
  if (!text) return def;
  try {
    const d = JSON.parse(text);
    const suppliers = parseSuppliers(d.suppliers);
    return {
      version: 1,
      items: d.items && typeof d.items === 'object' ? d.items : {},
      suppliers,
      settings: { ...def.settings, ...(d.settings ?? {}) },
      mappings: d.mappings && typeof d.mappings === 'object' ? d.mappings : {},
      auto: parseAutoState(d.auto),
    };
  } catch {
    return def;
  }
}

/** EL-nummer uden mellemrum, punktummer og bindestreger. Tom streng, hvis det ikke ligner et EL-nr. */
export function normEl(s: string | number | null | undefined): string {
  const t = String(s ?? '').replace(/[\s.\-–]/g, '');
  return /^\d{4,10}$/.test(t) ? t : '';
}

/** "12 345 67" – sådan som EL-numre normalt skrives. */
export function formatEl(el: string): string {
  return el.length === 7 ? `${el.slice(0, 2)} ${el.slice(2, 5)} ${el.slice(5)}` : el;
}

/** Læs en pris: "1.234,56", "1234,56", "1234.56", "kr. 12,50" … */
export function parsePrice(s: string | number | null | undefined): number | null {
  if (typeof s === 'number') return Number.isFinite(s) && s >= 0 ? s : null;
  let t = String(s ?? '').trim();
  if (!t) return null;
  t = t.replace(/[^0-9,.\-]/g, '');
  if (!t || t === '-' || t.startsWith('-')) return null;
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Den sidste separator er decimaltegnet.
    t = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (lastComma >= 0) {
    t = t.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
    if ((t.match(/,/g) ?? []).length > 0) return null;
  } else if (lastDot >= 0) {
    // "1.234" og "12.345.678" er tusindtalsseparatorer; "12.5" er decimal.
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const v = parseFloat(t);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 10000) / 10000 : null;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Er prisen ældre end grænsen? */
export function isOld(q: PriceQuote, maxAgeMonths: number, now = new Date()): boolean {
  if (!maxAgeMonths) return false;
  const d = new Date(q.date + 'T00:00:00');
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() - maxAgeMonths);
  return d < limit;
}

export function supplierLink(s: Supplier, el: string): string {
  return s.urlTemplate.replace(/\{elnr\}/g, encodeURIComponent(el));
}

/** Domænet i en forhandlers søgeadresse uden "www." (fx 'lemu.dk'), ellers tom streng. */
export function supplierHost(s: Pick<Supplier, 'urlTemplate'>): string {
  try {
    return new URL(s.urlTemplate.replace(/\{elnr\}/g, 'x').trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Hvilken forhandler hører en vareadresse til? (ud fra domænet i forhandlernes søgeadresser) */
export function supplierFromUrl(url: string, suppliers: Supplier[] = DEFAULT_SUPPLIERS): SupplierId | null {
  let host = '';
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const s of suppliers) {
    const h = supplierHost(s);
    if (h && (host === h || host.endsWith('.' + h))) return s.id;
  }
  if (host.includes('lemvigh') && suppliers.some((s) => s.id === 'lm')) return 'lm';
  return null;
}

/** EAN-nummer (8, 12, 13 eller 14 cifre), ellers tom streng. */
export function normEan(s: string | null | undefined): string {
  const t = String(s ?? '').replace(/[\s.\-]/g, '');
  return /^(\d{8}|\d{12,14})$/.test(t) ? t : '';
}

/** Find adresser, EAN og EL-nr. i indsat tekst (fx kopieret fra en vareside). LM-nr. er det samme som EL-nr. */
export function parsePastedRefs(text: string, suppliers: Supplier[] = DEFAULT_SUPPLIERS): { links: Partial<Record<SupplierId, string>>; ean: string; el: string } {
  const links: Partial<Record<SupplierId, string>> = {};
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
    const s = supplierFromUrl(m[0], suppliers);
    if (s) links[s] = m[0];
  }
  const eanLabel = /EAN[^0-9]{0,12}(\d[\d\s]{6,16}\d)/i.exec(text)?.[1];
  let ean = normEan(eanLabel);
  if (!ean) {
    const urlsRemoved = text.replace(/https?:\/\/\S+/g, ' ');
    ean = normEan(/(?<!\d)\d{13}(?!\d)/.exec(urlsRemoved)?.[0]);
  }
  const elLabel = /\bEL[\s-]*(?:nr|nummer)\.?\s*[:.]?\s*(\d[\d\s]{2,12}\d)/i.exec(text)?.[1] ?? /\bLM[\s-]*nr\.?\s*[:.]?\s*(\d[\d\s]{2,12}\d)/i.exec(text)?.[1];
  const el = normEl(elLabel);
  return { links, ean, el: el && el !== ean ? el : '' };
}

export interface OpenTarget {
  url: string;
  /** Hvad knappen bruger: gemt varelink, EL-nr., EAN eller betegnelsen. */
  how: 'vare' | 'EL-nr.' | 'EAN' | 'betegnelse';
}

/** Hvor en forhandler-knap skal hen: gemt link → EL-nr. → EAN → betegnelse (uden søgeadresse: kun gemt link). */
export function openTarget(s: Supplier, refs: { el: string; ean?: string; name: string; links?: Partial<Record<SupplierId, string>> }): OpenTarget | null {
  const link = refs.links?.[s.id];
  if (link) return { url: link, how: 'vare' };
  if (!s.urlTemplate.trim()) return null;
  if (refs.el) return { url: supplierLink(s, refs.el), how: 'EL-nr.' };
  if (refs.ean) return { url: supplierLink(s, refs.ean), how: 'EAN' };
  const q = refs.name.trim();
  return q ? { url: supplierLink(s, q), how: 'betegnelse' } : null;
}

export interface LinePrice {
  el: string;
  item: PriceItem | null;
  /** Valgt forhandler (låst eller billigste). */
  supplier: SupplierId | null;
  quote: PriceQuote | null;
  locked: boolean;
  /** Låst til en forhandler uden pris. */
  lockedMissing: boolean;
  old: boolean;
  /** Billigste blandt de viste forhandlere. */
  cheapest: SupplierId | null;
}

export type Quotes = Partial<Record<SupplierId, PriceQuote>>;

/** Vælg pris blandt en vares priser: den låste forhandler, ellers den billigste blandt de viste forhandlere. */
export function pickQuote(book: PriceBook, quotes: Quotes | undefined, lockedSupplier?: SupplierId | null): Omit<LinePrice, 'el' | 'item'> {
  const shown = new Set(visibleSuppliers(book).map((s) => s.id));
  let cheapest: SupplierId | null = null;
  for (const [id, q] of Object.entries(quotes ?? {}) as [SupplierId, PriceQuote | undefined][]) {
    if (!q || !shown.has(id)) continue;
    if (!cheapest || q.price < quotes![cheapest]!.price) cheapest = id;
  }
  const locked = !!lockedSupplier;
  const supplier = lockedSupplier || cheapest;
  const quote = supplier ? (quotes?.[supplier] ?? null) : null;
  return {
    supplier: quote ? supplier : locked ? lockedSupplier! : null,
    quote,
    locked,
    lockedMissing: locked && !quote,
    old: quote ? isOld(quote, book.settings.maxAgeMonths) : false,
    cheapest,
  };
}

/** Find prisen for en vare: den låste forhandler, ellers den billigste kendte pris hos de viste forhandlere. */
export function priceFor(book: PriceBook, elNumber: string, lockedSupplier?: SupplierId | null): LinePrice {
  const el = normEl(elNumber);
  const item = el ? (book.items[el] ?? null) : null;
  return { el, item, ...pickQuote(book, item?.quotes, lockedSupplier) };
}

/** Fjern en forhandler og alt, der hører til den, fra prisbogen (ændrer bogen). Grossisterne kan ikke slettes. */
export function removeSupplier(book: PriceBook, id: SupplierId): boolean {
  if (DEFAULT_SUPPLIERS.some((s) => s.id === id)) return false;
  book.suppliers = book.suppliers.filter((s) => s.id !== id);
  for (const it of Object.values(book.items)) {
    delete it.quotes[id];
    if (it.links) {
      delete it.links[id];
      if (!Object.keys(it.links).length) delete it.links;
    }
  }
  delete book.mappings[id];
  return true;
}

export interface ImportRow {
  el: string;
  name: string;
  unit?: string;
  price: number;
}

export interface ImportResult {
  /** Nye varer i prisbogen. */
  added: number;
  /** Nye priser fra forhandleren på varer, der fandtes i forvejen. */
  newPrices: number;
  updated: number;
  unchanged: number;
  up: { el: string; name: string; from: number; to: number }[];
  down: { el: string; name: string; from: number; to: number }[];
  skipped: number;
}

/** Læg importerede priser ind i prisbogen (ændrer bogen). */
export function applyImport(book: PriceBook, supplier: SupplierId, rows: ImportRow[], date = today(), skipped = 0): ImportResult {
  const r: ImportResult = { added: 0, newPrices: 0, updated: 0, unchanged: 0, up: [], down: [], skipped };
  for (const row of rows) {
    let item = book.items[row.el];
    if (!item) {
      item = book.items[row.el] = { el: row.el, name: row.name || row.el, unit: row.unit, quotes: {} };
      r.added++;
    } else {
      if (!item.name || item.name === item.el) item.name = row.name || item.name;
      if (!item.unit && row.unit) item.unit = row.unit;
    }
    const prev = item.quotes[supplier];
    const isNewItem = Object.keys(item.quotes).length === 0;
    if (!prev && !isNewItem) r.newPrices++;
    else if (prev && Math.abs(prev.price - row.price) < 0.005) r.unchanged++;
    else if (prev) {
      r.updated++;
      (row.price > prev.price ? r.up : r.down).push({ el: row.el, name: item.name, from: prev.price, to: row.price });
    }
    item.quotes[supplier] = { price: row.price, date, source: 'import', unit: row.unit };
  }
  const by = (a: { from: number; to: number }, b: { from: number; to: number }) => Math.abs(b.to / b.from - 1) - Math.abs(a.to / a.from - 1);
  r.up.sort(by);
  r.down.sort(by);
  return r;
}

/** Søg i prisbogen på EL-nr. eller ord i betegnelsen. */
export function searchItems(book: PriceBook, query: string, limit = 200): PriceItem[] {
  const q = query.trim().toLowerCase();
  const items = Object.values(book.items);
  if (!q) return items.sort((a, b) => a.name.localeCompare(b.name, 'da')).slice(0, limit);
  const el = q.replace(/[\s.\-]/g, '');
  const words = q.split(/\s+/).filter(Boolean);
  const out: PriceItem[] = [];
  for (const it of items) {
    if (/^\d+$/.test(el) && it.el.startsWith(el)) out.push(it);
    else {
      const name = it.name.toLowerCase();
      if (words.every((w) => name.includes(w))) out.push(it);
    }
    if (out.length >= limit) break;
  }
  return out;
}

export const kr = (n: number) => n.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
