/**
 * Automatiske priser fra byggemarkeder (v0.34) – den rene del: robots.txt, varesider, søgeresultater og match.
 *
 * Programmet henter siderne i et skjult vindue (Electron) og får et "øjebliksbillede" (`PageSnapshot`) tilbage:
 * strukturerede data (JSON-LD), meta-felter, links og sidens tekst. Her findes varen, EAN og prisen i det.
 * Kun offentlige sider, én ad gangen pr. butik med pause, og robots.txt respekteres. Grossisterne hentes IKKE.
 */
import { normEan, parsePrice, supplierHost, type Supplier } from './pricebook';

/** Det, det skjulte vindue sender tilbage fra en side. */
export interface PageSnapshot {
  /** Den adresse, der blev bedt om. */
  url: string;
  /** Adressen efter evt. omdirigering (fx søgning på EAN → direkte til varen). */
  finalUrl: string;
  /** HTTP-status (0 = ukendt). */
  status: number;
  title: string;
  /** Indholdet af <script type="application/ld+json">. */
  jsonld: string[];
  /** meta property/name/itemprop → indhold (det første). */
  metas: Record<string, string>;
  links: { href: string; text: string }[];
  /** Sidens synlige tekst (forkortet). */
  text: string;
  /** Fejl ved hentning (net, tidsgrænse …). */
  error?: string;
}

/** En vare fundet på en side. Prisen er butikkens (inkl. moms). */
export interface ProductInfo {
  name: string;
  eans: string[];
  price: number | null;
  currency: string;
  url: string;
  sku?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// robots.txt

/** Navnet, programmet præsenterer sig med (User-Agent) og leder efter i robots.txt. */
export const BOT_TOKEN = 'Stromlinje-prischeck';

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
  delay?: number;
}

function robotsGroups(txt: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === 'allow' || key === 'disallow') {
      if (val) cur.rules.push({ allow: key === 'allow', path: val });
    } else if (key === 'crawl-delay') {
      const d = parseFloat(val.replace(',', '.'));
      if (Number.isFinite(d) && d >= 0) cur.delay = d;
    }
  }
  return groups;
}

function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + re + (anchored ? '$' : '')).test(path);
}

/**
 * Må adressen hentes efter robots.txt? Gruppen for vores navn bruges, ellers '*'. Den længste regel, der passer, vinder
 * (ved lige lange vinder Allow). Uden robots.txt (null) er alt tilladt. `delay` = Crawl-delay i sekunder.
 */
export function robotsAllows(txt: string | null, url: string, agent = BOT_TOKEN): { allowed: boolean; delay?: number } {
  if (!txt) return { allowed: true };
  let path = '/';
  try {
    const u = new URL(url);
    path = (u.pathname || '/') + u.search;
  } catch {
    return { allowed: false };
  }
  const groups = robotsGroups(txt);
  const me = agent.toLowerCase();
  let chosen = groups.filter((g) => g.agents.some((a) => a !== '*' && a && me.includes(a)));
  if (!chosen.length) chosen = groups.filter((g) => g.agents.includes('*'));
  let best: { allow: boolean; len: number } | null = null;
  let delay: number | undefined;
  for (const g of chosen) {
    if (g.delay !== undefined) delay = Math.max(delay ?? 0, g.delay);
    for (const r of g.rules) {
      let decoded = path;
      try {
        decoded = decodeURI(path);
      } catch {
        /* behold */
      }
      if (!patternMatches(r.path, path) && !patternMatches(r.path, decoded)) continue;
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { allow: r.allow, len };
    }
  }
  return { allowed: best ? best.allow : true, ...(delay !== undefined ? { delay } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Varesider

function parseJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    try {
      // Nogle sider har linjeskift/tabulatorer inde i strenge eller et komma til sidst.
      return JSON.parse(s.replace(/[\u0000-\u001f]+/g, ' ').replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

const typeOf = (o: Record<string, unknown>): string[] => {
  const t = o['@type'];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === 'string').map((x) => x.replace(/^.*[/#]/, ''));
};

/** Alle objekter i JSON-LD (gennem @graph, lister, mainEntity, hasVariant og itemListElement). */
function walkLd(v: unknown, out: Record<string, unknown>[], depth = 0) {
  if (!v || depth > 6) return;
  if (Array.isArray(v)) {
    for (const x of v) walkLd(x, out, depth + 1);
    return;
  }
  if (typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  out.push(o);
  for (const k of ['@graph', 'mainEntity', 'hasVariant', 'itemListElement', 'item']) if (o[k]) walkLd(o[k], out, depth + 1);
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

function offerPrice(offers: unknown): { price: number | null; currency: string } {
  const list = (Array.isArray(offers) ? offers : [offers]).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
  for (const o of list) {
    let p = parsePrice(str(o.price) || str(o.lowPrice));
    let cur = str(o.priceCurrency);
    if (p === null && o.priceSpecification) {
      const specs = (Array.isArray(o.priceSpecification) ? o.priceSpecification : [o.priceSpecification]) as Record<string, unknown>[];
      const spec = specs.find((s) => s && s.valueAddedTaxIncluded !== false && s.valueAddedTaxIncluded !== 'false') ?? specs[0];
      if (spec) {
        p = parsePrice(str(spec.price));
        cur ||= str(spec.priceCurrency);
      }
    }
    if (p !== null && p > 0) return { price: p, currency: cur };
  }
  return { price: null, currency: '' };
}

function ldEans(o: Record<string, unknown>): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    const e = normEan(str(v).replace(/^(ean|gtin)[:\s]*/i, ''));
    if (e && !out.includes(e)) out.push(e);
  };
  for (const k of ['gtin13', 'gtin', 'gtin12', 'gtin14', 'gtin8', 'ean', 'productID']) add(o[k]);
  const offers = (Array.isArray(o.offers) ? o.offers : [o.offers]) as Record<string, unknown>[];
  for (const of of offers) if (of && typeof of === 'object') for (const k of ['gtin13', 'gtin', 'gtin14']) add(of[k]);
  return out;
}

/** EAN-numre nævnt i teksten ("EAN: 5701234567890", "EAN-nr. …", "GTIN …"). */
export function textEans(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:EAN|GTIN)(?:[\s-]*(?:nr|nummer|kode|code|13))?\.?\s*[:.]?\s*(\d[\d ]{6,16}\d)/gi)) {
    const e = normEan(m[1].replace(/\s/g, ''));
    if (e && !out.includes(e)) out.push(e);
  }
  return out;
}

function absUrl(href: string, base: string): string {
  try {
    return new URL(href, base).toString();
  } catch {
    return '';
  }
}

/** Alle varer på siden fra JSON-LD; uden JSON-LD bruges meta-felter (product:price:amount, itemprop=price …). */
export function parseProducts(snap: PageSnapshot): ProductInfo[] {
  const objs: Record<string, unknown>[] = [];
  for (const s of snap.jsonld) walkLd(parseJson(s), objs);
  const out: ProductInfo[] = [];
  for (const o of objs) {
    const types = typeOf(o);
    if (!types.includes('Product') && !types.includes('IndividualProduct') && !types.includes('ProductModel')) continue;
    const { price, currency } = offerPrice(o.offers);
    const offers = (Array.isArray(o.offers) ? o.offers[0] : o.offers) as Record<string, unknown> | undefined;
    const url = absUrl(str(o.url) || str(offers?.url) || snap.finalUrl, snap.finalUrl);
    out.push({ name: str(o.name), eans: ldEans(o), price, currency, url, ...(str(o.sku) ? { sku: str(o.sku) } : {}) });
  }
  const fromText = textEans(snap.text);
  if (out.length === 1 && fromText.length) for (const e of fromText) if (!out[0].eans.includes(e)) out[0].eans.push(e);
  if (!out.some((p) => p.price !== null)) {
    const m = snap.metas;
    const price = parsePrice(m['product:price:amount'] ?? m['og:price:amount'] ?? m['price'] ?? '');
    if (price !== null && price > 0) {
      const eans = [m['gtin13'], m['gtin'], m['product:ean'], m['ean']].map((x) => normEan(x)).filter(Boolean);
      for (const e of fromText) if (!eans.includes(e)) eans.push(e);
      const name = out[0]?.name || m['og:title'] || m['name'] || snap.title;
      out.splice(0, out.length, {
        name: name.trim(),
        eans: [...new Set([...(out[0]?.eans ?? []), ...eans])],
        price,
        currency: m['product:price:currency'] ?? m['og:price:currency'] ?? m['pricecurrency'] ?? '',
        url: snap.finalUrl,
      });
    }
  }
  return out.filter((p) => !p.currency || /^dkk$/i.test(p.currency) || /^kr/i.test(p.currency));
}

/** Samme EAN? (UPC-12/EAN-13/GTIN-14 med foranstillede nuller regnes som ens.) */
export const sameEan = (a: string, b: string) => !!a && !!b && a.replace(/^0+/, '') === b.replace(/^0+/, '');

/** Varen på siden med netop denne EAN (også når EAN'en kun står i sidens tekst, og der er én vare). */
export function productWithEan(snap: PageSnapshot, ean: string): ProductInfo | null {
  const products = parseProducts(snap).filter((p) => p.price !== null);
  const hit = products.find((p) => p.eans.some((e) => sameEan(e, ean)));
  if (hit) return hit;
  if (products.length === 1 && snap.text.replace(/\s/g, '').includes(ean.replace(/^0+/, ''))) return products[0];
  return null;
}

/** Ser siden ud som en blokering (captcha, "adgang nægtet", for mange forespørgsler)? */
export function looksBlocked(snap: PageSnapshot): boolean {
  if (snap.status === 403 || snap.status === 429) return true;
  const t = `${snap.title} ${snap.text.slice(0, 2000)}`.toLowerCase();
  return /captcha|access denied|just a moment|attention required|are you a robot|er du en robot|adgang nægtet|request blocked|too many requests|unusual traffic/.test(t);
}

// ---------------------------------------------------------------------------------------------------------------
// Søgeresultater

const NOT_PRODUCT =
  /(^|[/?#=&_-])(search|soeg|søg|sog|catalogsearch|kurv|cart|basket|checkout|login|log-ind|konto|account|kundeservice|kundecenter|kontakt|contact|butik(ker)?|stores?|varehuse|inspiration|guide|blog|kategori(er)?|category|categories|brand|brands|maerker|mærker|nyhedsbrev|newsletter|privatliv|privacy|cookie|faq|tilbud|kampagne|ønskeliste|wishlist|sammenlign|compare|om-os|about|job|presse|vilkaar|handelsbetingelser)([/?#=&_.-]|$)/i;

/**
 * Links til varer på en søgeside, i sidens rækkefølge. Med `pattern` (fx "/p/") skal linket indeholde teksten;
 * ellers gættes ud fra adressen (/p/, /produkt, varenummer i adressen …). Links, hvor EAN'en står, kommer først.
 */
export function searchCandidates(snap: PageSnapshot, opts: { host?: string; pattern?: string; ean?: string; max?: number } = {}): string[] {
  const max = opts.max ?? 3;
  const base = snap.finalUrl || snap.url;
  let host = opts.host ?? '';
  if (!host) {
    try {
      host = new URL(base).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }
  }
  const scored: { url: string; score: number; first: boolean; order: number }[] = [];
  const seen = new Set<string>();
  const add = (href: string, text: string, fromLd: boolean) => {
    const url = absUrl(href, base);
    if (!url) return;
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    if (!/^https?:$/.test(u.protocol)) return;
    const h = u.hostname.replace(/^www\./, '');
    if (host && h !== host && !h.endsWith('.' + host)) return;
    u.hash = '';
    const key = u.origin + u.pathname;
    if (seen.has(key) || key === absUrl(base, base).split(/[?#]/)[0]) return;
    const path = decodeURIComponent(u.pathname);
    if (path === '/' || !path.replace(/\/+$/, '')) return;
    let score = 0;
    if (opts.pattern) {
      if (!url.includes(opts.pattern)) return;
      score = 5;
    } else {
      if (NOT_PRODUCT.test(path)) return;
      if (/\/(p|produkt|produkter|product|products|vare|varer|item|artikel)\//i.test(path)) score += 3;
      if (/[-_/]\d{4,}(\/|\.html?|$)/.test(path) || /\d{6,}/.test(path)) score += 2;
      if (/\.html?$/.test(path)) score += 1;
      if (text.trim().length > 10) score += 1;
      if (fromLd) score += 3;
      if (path.split('/').filter(Boolean).length <= 1 && !/\d/.test(path)) score -= 2;
      if (score < 2) return;
    }
    seen.add(key);
    const first = !!opts.ean && (url.includes(opts.ean) || text.replace(/\s/g, '').includes(opts.ean));
    scored.push({ url: u.toString(), score, first, order: scored.length });
  };
  const objs: Record<string, unknown>[] = [];
  for (const s of snap.jsonld) walkLd(parseJson(s), objs);
  for (const o of objs) if (typeOf(o).includes('Product') || typeOf(o).includes('ListItem')) {
    const u = str(o.url) || str((o.item as Record<string, unknown> | undefined)?.url) || (typeof o.item === 'string' ? o.item : '');
    if (u) add(u, str(o.name), true);
  }
  for (const l of snap.links) add(l.href, l.text, false);
  return scored
    .sort((a, b) => Number(b.first) - Number(a.first) || a.order - b.order)
    .slice(0, max)
    .map((x) => x.url);
}

// ---------------------------------------------------------------------------------------------------------------
// Navne, moms og søgeadresser

/** Små bogstaver, æøå → ae/oe/aa, accenter væk. */
export function foldText(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const STOP = new Set(['og', 'med', 'til', 'for', 'af', 'i', 'pa', 'paa', 'the', 'and', 'x', 'stk', 'pk', 'hvid', 'sort']);

export function nameTokens(s: string): string[] {
  return [
    ...new Set(
      foldText(s)
        .replace(/(\d),(\d)/g, '$1.$2')
        .split(/[^a-z0-9.]+/)
        .map((t) => t.replace(/^\.+|\.+$/g, ''))
        .filter((t) => t.length >= 2 && !STOP.has(t)),
    ),
  ];
}

/** Hvor stor en del af vores navns ord står i det fundne navn (0–1). Tal (fx "16a", "2,5") vejer dobbelt. */
export function nameScore(ours: string, found: string): number {
  const a = nameTokens(ours);
  const b = new Set(nameTokens(found));
  if (!a.length || !b.size) return 0;
  let hit = 0;
  let total = 0;
  for (const t of a) {
    const w = /\d/.test(t) ? 2 : 1;
    total += w;
    if (b.has(t)) hit += w;
  }
  return hit / total;
}

/** Søgeord ud fra varens navn (højst 6 ord, uden tegn, der forvirrer søgningen). */
export function nameQuery(name: string): string {
  return name
    .replace(/[()[\]{}"'«»,;:/\\|+*]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(' ');
}

/** Butikkens pris (inkl. moms) omregnet til ekskl. moms, afrundet til øre. */
export const exVat = (incl: number, vatPct: number) => Math.round((incl / (1 + vatPct / 100)) * 100) / 100;

/** Søgeadressen for en butik ({elnr} erstattes med EAN eller søgeord). Tom, hvis butikken ikke har en. */
export function searchUrlFor(s: Pick<Supplier, 'urlTemplate'>, query: string): string {
  const t = s.urlTemplate.trim();
  if (!t || !t.includes('{elnr}')) return '';
  return t.replace(/\{elnr\}/g, encodeURIComponent(query));
}

/** Hører adressen til butikken (samme domæne som søgeadressen)? */
export function onStore(s: Pick<Supplier, 'urlTemplate'>, url: string): boolean {
  const h = supplierHost(s);
  if (!h) return false;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return host === h || host.endsWith('.' + h);
  } catch {
    return false;
  }
}
