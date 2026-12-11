/**
 * Automatiske priser fra byggemarkeder (v0.34): kørslen. Henter i baggrunden (én side ad gangen pr. butik, med
 * pause og efter robots.txt), gemmer priserne ekskl. moms og husker, hvornår hver vare sidst blev kontrolleret.
 *
 * Rækkefølge pr. vare og butik: gemt varelink → søgning på EAN (varen godkendes kun, hvis EAN passer) → søgning på
 * navnet, som kun giver et forslag, ejeren skal godkende. Et fundet/godkendt link gemmes, så næste gang hentes siden
 * direkte. Kun i programmet (Electron) – browseren må ikke hente fra andre hjemmesider.
 */
import { create } from 'zustand';
import { useCatalog } from '../catalog/store';
import type { CatalogItem } from '../model/types';
import { kr, normEl, supplierHost, today, type AutoEntry, type AutoRun, type AutoSuggestion, type Supplier, type SupplierId } from './pricebook';
import { usePrices } from './store';
import { autoItems, dueChecks, itemRefs, pairKey, priceStatus, runSummaryText, type AutoCheck } from './autoPlan';
import { exVat, looksBlocked, nameQuery, nameScore, parseProducts, productWithEan, robotsAllows, sameEan, searchCandidates, searchUrlFor, type PageSnapshot, type ProductInfo } from './scrape';

export interface Fetcher {
  page(url: string, slot: string): Promise<PageSnapshot>;
  text(url: string): Promise<{ status: number; text: string; error?: string }>;
  done(slot?: string): Promise<void>;
  /** Mindste pause mellem to sider hos samme butik (sekunder). */
  minPause: number;
}

let testFetcher: Fetcher | null = null;
/** Kun til automatiske tests: en falsk "hjemmeside". */
export function setTestFetcher(f: Fetcher | null) {
  testFetcher = f;
  useAutoPrices.setState({ available: !!fetcher() });
}

export function fetcher(): Fetcher | null {
  if (testFetcher) return testFetcher;
  const b = typeof window !== 'undefined' ? window.stromlinje : undefined;
  if (b?.pricePage) return { page: (u, s) => b.pricePage(u, s), text: (u) => b.priceText(u), done: (s) => b.priceDone(s), minPause: 2 };
  return null;
}

interface AutoUi {
  /** Kan programmet hente (Electron eller test)? */
  available: boolean;
  running: boolean;
  stop: boolean;
  done: number;
  total: number;
  current: string;
  dialog: boolean;
  /** Resultat af "Test" pr. butik. */
  test: Record<SupplierId, { busy: boolean; lines: string[] }>;
}

export const useAutoPrices = create<AutoUi>(() => ({ available: !!fetcher(), running: false, stop: false, done: 0, total: 0, current: '', dialog: false, test: {} }));

export const openAutoSummary = () => {
  useAutoPrices.setState({ dialog: true });
  const last = usePrices.getState().book.auto.last;
  if (last && !last.seen) usePrices.getState().update((b) => void (b.auto.last && (b.auto.last.seen = true)));
};

export const stopAutoPrices = () => useAutoPrices.setState({ stop: true });

const stopped = () => useAutoPrices.getState().stop;

async function sleep(ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end && !stopped()) await new Promise((r) => setTimeout(r, Math.min(250, end - Date.now())));
}

type Got = { snap: PageSnapshot; status?: undefined } | { snap?: undefined; status: 'robots' | 'blokeret' | 'fejl'; note?: string };

/** Én butik: robots.txt (husket pr. kørsel), pause mellem siderne og blokering. */
class StoreSession {
  private last = 0;
  constructor(
    readonly s: Supplier,
    private f: Fetcher,
    private robots: Map<string, Promise<string | null | 'fejl'>>,
  ) {}

  private robotsFor(origin: string): Promise<string | null | 'fejl'> {
    let p = this.robots.get(origin);
    if (!p) {
      p = this.f.text(origin + '/robots.txt').then((r) => (r.status >= 200 && r.status < 300 ? r.text : r.status >= 400 && r.status < 500 ? null : 'fejl'));
      this.robots.set(origin, p);
    }
    return p;
  }

  async get(url: string): Promise<Got> {
    let origin = '';
    try {
      origin = new URL(url).origin;
    } catch {
      return { status: 'fejl', note: 'Ugyldig adresse' };
    }
    const txt = await this.robotsFor(origin);
    if (txt === 'fejl') return { status: 'fejl', note: 'Butikkens robots.txt kunne ikke hentes – prøver igen næste gang' };
    const ra = robotsAllows(txt, url);
    if (!ra.allowed) return { status: 'robots', note: 'Butikken tillader ikke automatisk hentning af denne side (robots.txt)' };
    const pause = Math.max(usePrices.getState().book.auto.pauseSec, this.f.minPause, Math.min(ra.delay ?? 0, 60)) * 1000;
    const wait = this.last + pause - Date.now();
    if (this.last && wait > 0) await sleep(wait);
    if (stopped()) return { status: 'fejl', note: 'Stoppet' };
    const snap = await this.f.page(url, this.s.id);
    this.last = Date.now();
    if (snap.error) return { status: 'fejl', note: snap.error };
    if (looksBlocked(snap)) return { status: 'blokeret', note: 'Butikken afviste hentningen (fx captcha eller "for mange forespørgsler")' };
    return { snap };
  }
}

const sameUrl = (a: string, b: string) => a.replace(/[#?].*$/, '').replace(/\/+$/, '') === b.replace(/[#?].*$/, '').replace(/\/+$/, '');

/** Gem en pris (ekskl. moms) og evt. varelinket: med EL-nr. i prisbogen, ellers på varen i Mine varer. */
function writeQuote(itemId: string, supplier: SupplierId, price: number, link: string | null, date = today()) {
  const item = useCatalog.getState().catalog.items.find((x) => x.id === itemId);
  if (!item) return;
  const el = normEl(item.elNumber);
  if (el) {
    usePrices.getState().update((b) => {
      const it = (b.items[el] ??= { el, name: item.name, quotes: {} });
      it.quotes[supplier] = { price, date, source: 'auto' };
      if (link && !item.links?.[supplier]) (it.links ??= {})[supplier] = link;
      if (!it.ean && item.ean) it.ean = item.ean;
    });
  } else {
    useCatalog.getState().update((c) => {
      const it = c.items.find((x) => x.id === itemId);
      if (!it) return;
      (it.quotes ??= {})[supplier] = { price, date, source: 'auto' };
      if (link) (it.links ??= {})[supplier] = link;
      it.updatedAt = new Date().toISOString();
    });
  }
}

/** Gem et varelink, ejeren har sat ind (bruges fremover i stedet for søgning). */
export function saveItemLink(itemId: string, supplier: SupplierId, url: string) {
  const item = useCatalog.getState().catalog.items.find((x) => x.id === itemId);
  if (!item) return;
  const el = normEl(item.elNumber);
  const clean = url.trim();
  if (el && !item.links?.[supplier]) {
    usePrices.getState().update((b) => {
      const it = (b.items[el] ??= { el, name: item.name, quotes: {} });
      if (clean) (it.links ??= {})[supplier] = clean;
      else if (it.links) delete it.links[supplier];
    });
  } else {
    useCatalog.getState().update((c) => {
      const it = c.items.find((x) => x.id === itemId);
      if (!it) return;
      if (clean) (it.links ??= {})[supplier] = clean;
      else if (it.links) delete it.links[supplier];
      it.updatedAt = new Date().toISOString();
    });
  }
  // Et nyt link fjerner et gammelt forslag for samme vare og butik.
  const key = pairKey(itemId, supplier);
  if (usePrices.getState().book.auto.suggestions.some((s) => s.key === key))
    usePrices.getState().update((b) => void (b.auto.suggestions = b.auto.suggestions.filter((s) => s.key !== key)));
}

interface Found {
  p: ProductInfo;
  url: string;
}

/** Kontrollér én vare hos én butik. */
async function checkOne(c: AutoCheck, sess: StoreSession): Promise<{ entry: AutoEntry; suggestion?: AutoSuggestion }> {
  const { item, supplier: s } = c;
  const book = usePrices.getState().book;
  const refs = itemRefs(item, book, s.id);
  const base = { itemId: item.id, name: item.name, supplier: s.id };
  const vat = book.settings.vatPct;
  const key = pairKey(item.id, s.id);
  const host = supplierHost(s);
  const fail = (g: Exclude<Got, { snap: PageSnapshot }>, url?: string): { entry: AutoEntry } => ({
    entry: { ...base, status: g.status, ...(url ? { url } : {}), ...(g.note ? { note: g.note } : {}) },
  });
  const save = (f: Found, link: string | null): { entry: AutoEntry } => {
    const to = exVat(f.p.price!, vat);
    const from = refs.quote?.price;
    const st = priceStatus(from, to);
    writeQuote(item.id, s.id, to, link);
    return { entry: { ...base, status: st.status, ...(from !== undefined ? { from } : {}), to, shopPrice: f.p.price!, url: link ?? f.url, ...(st.note ? { note: st.note } : {}) } };
  };
  const named: Found[] = [];
  const visited = new Set<string>();
  let note = '';

  // 1. Gemt varelink.
  if (refs.link) {
    const g = await sess.get(refs.link);
    visited.add(refs.link);
    if (g.status) {
      if (g.status !== 'fejl' || !refs.ean) return fail(g, refs.link);
      note = `Det gemte link gav en fejl (${g.note ?? 'ukendt'}). `;
    } else {
      const withPrice = parseProducts(g.snap).filter((p) => p.price !== null);
      const hit = refs.ean ? productWithEan(g.snap, refs.ean) : null;
      if (hit) return save({ p: hit, url: refs.link }, null);
      if (withPrice.length) {
        const main = withPrice.find((p) => sameUrl(p.url, g.snap.finalUrl)) ?? withPrice[0];
        if (refs.ean && main.eans.length && !main.eans.some((e) => sameEan(e, refs.ean)))
          return { entry: { ...base, status: 'afviger', url: refs.link, note: `Siden viser EAN ${main.eans[0]}, varen har ${refs.ean} – tjek linket` } };
        return save({ p: main, url: refs.link }, null);
      }
      note = 'Ingen pris på det gemte link (udsolgt eller flyttet?). ';
    }
  }

  // 2. Søgning på EAN – godkendes kun, når EAN'en passer.
  const search = async (query: string, ean: string): Promise<Found | Exclude<Got, { snap: PageSnapshot }> | null> => {
    const url = searchUrlFor(s, query);
    if (!url) return null;
    const g = await sess.get(url);
    if (g.status) return g;
    if (ean) {
      const hit = productWithEan(g.snap, ean);
      if (hit) return { p: hit, url: !sameUrl(hit.url, url) ? hit.url : !sameUrl(g.snap.finalUrl, url) ? g.snap.finalUrl : '' };
    }
    // Omdirigeret direkte til en vareside?
    if (!sameUrl(g.snap.finalUrl, url)) for (const p of parseProducts(g.snap)) if (p.price !== null) named.push({ p, url: g.snap.finalUrl });
    for (const cu of searchCandidates(g.snap, { host, pattern: s.productPattern, ean, max: 2 })) {
      if (visited.has(cu)) continue;
      visited.add(cu);
      const r = await sess.get(cu);
      if (r.status === 'blokeret') return r;
      if (r.status) continue;
      if (ean) {
        const hit = productWithEan(r.snap, ean);
        if (hit) return { p: hit, url: cu };
      }
      for (const p of parseProducts(r.snap)) if (p.price !== null) named.push({ p, url: cu });
      if (stopped()) break;
    }
    return null;
  };

  if (refs.ean) {
    const r = await search(refs.ean, refs.ean);
    if (r && 'status' in r && r.status) return fail(r);
    if (r && 'p' in r) return save(r, r.url || null);
  }
  const best = () =>
    named
      .map((f) => ({ f, score: nameScore(item.name, f.p.name) }))
      .filter((x) => !(book.auto.rejected[key] ?? []).includes(x.f.url))
      .sort((a, b) => b.score - a.score)[0];
  let top = best();
  if ((!top || top.score < 0.5) && !stopped()) {
    // 3. Søgning på navnet – giver kun et forslag (eller en vare med samme EAN).
    const r = await search(nameQuery(item.name), refs.ean);
    if (r && 'status' in r && r.status === 'blokeret') return fail(r);
    if (r && 'p' in r) return save(r, r.url || null);
    top = best();
  }
  if (top && top.score >= 0.5) {
    const sug: AutoSuggestion = {
      key,
      itemId: item.id,
      supplier: s.id,
      url: top.f.url,
      foundName: top.f.p.name,
      shopPrice: top.f.p.price!,
      price: exVat(top.f.p.price!, vat),
      score: Math.round(top.score * 100) / 100,
      date: today(),
    };
    return {
      entry: { ...base, status: 'forslag', url: sug.url, shopPrice: sug.shopPrice, to: sug.price, note: `${note}Fundet på navnet: "${sug.foundName}" – godkend eller afvis` },
      suggestion: sug,
    };
  }
  return {
    entry: {
      ...base,
      status: 'ikke-fundet',
      note: note + (refs.ean ? 'Ikke fundet på EAN eller navn' : 'Varen har ingen EAN – søgt på navnet uden et sikkert match') + '. Sæt varelinket ind, så hentes prisen fremover.',
    },
  };
}

/** Gem resultatet af én kontrol (dato, blokering, forslag). */
function record(entry: AutoEntry, suggestion: AutoSuggestion | undefined, date: string) {
  usePrices.getState().update((b) => {
    const key = pairKey(entry.itemId, entry.supplier);
    if (entry.status !== 'fejl' && entry.status !== 'blokeret') b.auto.checked[key] = date;
    if (entry.status === 'blokeret') b.auto.blocked[entry.supplier] = date;
    else if (entry.status !== 'fejl' && entry.status !== 'robots') delete b.auto.blocked[entry.supplier];
    b.auto.suggestions = b.auto.suggestions.filter((x) => x.key !== key);
    if (suggestion) b.auto.suggestions.push(suggestion);
  });
}

/** Gem kørslen som "sidste oversigt"; en kørsel for enkelte varer flettes ind i den forrige. */
function persistRun(run: AutoRun, partial: boolean) {
  usePrices.getState().update((b) => {
    const prev = b.auto.last;
    if (partial && prev) {
      const keys = new Set(run.entries.map((e) => pairKey(e.itemId, e.supplier)));
      prev.entries = [...prev.entries.filter((e) => !keys.has(pairKey(e.itemId, e.supplier))), ...run.entries];
      return;
    }
    b.auto.last = run;
  });
}

/**
 * Kør de forfaldne kontroller (eller alle med `force`). Butikkerne hentes samtidig, men hver for sig én side ad
 * gangen. Giver kørslen, eller null hvis der ikke kan hentes / allerede hentes.
 */
export async function runAutoPrices(opts: { force?: boolean; supplierIds?: SupplierId[]; itemIds?: string[] } = {}): Promise<AutoRun | null> {
  const f = fetcher();
  if (!f || useAutoPrices.getState().running) return null;
  await Promise.all([usePrices.getState().load(), useCatalog.getState().load()]);
  const book = usePrices.getState().book;
  const items = useCatalog.getState().catalog.items;
  const date = today();
  const checks = dueChecks(book.auto, items, book.suppliers, date, opts);
  const { sets, meters } = autoItems(items);
  const partial = !!opts.itemIds;
  const run: AutoRun = { started: new Date().toISOString(), entries: [], skipped: { sets, meters }, ...(opts.force ? { forced: true } : {}) };
  if (!checks.length) return run;
  useAutoPrices.setState({ running: true, stop: false, done: 0, total: checks.length, current: '' });
  const bySupplier = new Map<SupplierId, AutoCheck[]>();
  for (const c of checks) bySupplier.set(c.supplier.id, [...(bySupplier.get(c.supplier.id) ?? []), c]);
  const robots = new Map<string, Promise<string | null | 'fejl'>>();
  try {
    await Promise.all(
      [...bySupplier.values()].map(async (list) => {
        const sess = new StoreSession(list[0].supplier, f, robots);
        for (let i = 0; i < list.length; i++) {
          if (stopped()) break;
          const c = list[i];
          useAutoPrices.setState({ current: `${c.supplier.short}: ${c.item.name}` });
          let res: { entry: AutoEntry; suggestion?: AutoSuggestion };
          try {
            res = await checkOne(c, sess);
          } catch (e) {
            res = { entry: { itemId: c.item.id, name: c.item.name, supplier: c.supplier.id, status: 'fejl', note: String((e as Error)?.message ?? e).slice(0, 200) } };
          }
          if (stopped() && res.entry.status === 'fejl') break;
          run.entries.push(res.entry);
          record(res.entry, res.suggestion, date);
          useAutoPrices.setState((st) => ({ done: st.done + 1 }));
          if (res.entry.status === 'blokeret') {
            // Butikken vil ikke have besøg nu – resten prøves igen om nogle dage.
            useAutoPrices.setState((st) => ({ done: st.done + list.length - i - 1 }));
            break;
          }
        }
        await f.done(list[0].supplier.id);
      }),
    );
  } finally {
    run.finished = new Date().toISOString();
    if (stopped()) run.stopped = true;
    persistRun(run, partial);
    useAutoPrices.setState({ running: false, stop: false, current: '' });
  }
  return run;
}

/** Godkend et forslag: gem prisen og linket. */
export function approveSuggestion(key: string) {
  const book = usePrices.getState().book;
  const sug = book.auto.suggestions.find((s) => s.key === key);
  if (!sug) return;
  const item = useCatalog.getState().catalog.items.find((x) => x.id === sug.itemId);
  const from = item ? itemRefs(item, book, sug.supplier).quote?.price : undefined;
  writeQuote(sug.itemId, sug.supplier, sug.price, sug.url);
  const st = priceStatus(from, sug.price);
  usePrices.getState().update((b) => {
    b.auto.suggestions = b.auto.suggestions.filter((s) => s.key !== key);
    b.auto.checked[key] = today();
    const e = b.auto.last?.entries.find((x) => pairKey(x.itemId, x.supplier) === key);
    if (e) Object.assign(e, { status: st.status, to: sug.price, ...(from !== undefined ? { from } : {}), note: 'Godkendt' + (st.note ? ` – ${st.note}` : '') });
  });
}

/** Afvis et forslag: linket foreslås ikke igen. */
export function rejectSuggestion(key: string) {
  usePrices.getState().update((b) => {
    const sug = b.auto.suggestions.find((s) => s.key === key);
    if (!sug) return;
    b.auto.suggestions = b.auto.suggestions.filter((s) => s.key !== key);
    const list = (b.auto.rejected[key] ??= []);
    if (!list.includes(sug.url)) list.push(sug.url);
    const e = b.auto.last?.entries.find((x) => pairKey(x.itemId, x.supplier) === key);
    if (e) Object.assign(e, { status: 'ikke-fundet', note: 'Forslaget blev afvist – sæt varelinket ind, hvis du finder varen' });
  });
}

/** Gem et link fra oversigten og hent prisen med det samme (hvis der ikke hentes i forvejen). */
export async function saveLinkAndFetch(itemId: string, supplier: SupplierId, url: string): Promise<'hentet' | 'gemt'> {
  saveItemLink(itemId, supplier, url);
  if (!url.trim() || useAutoPrices.getState().running || !fetcher()) return 'gemt';
  await runAutoPrices({ itemIds: [itemId], supplierIds: [supplier] });
  return 'hentet';
}

/** Prøv en butik: søg på en EAN eller et navn og fortæl, hvad programmet kunne finde. */
export async function testStore(supplierId: SupplierId, query: string): Promise<string[]> {
  const f = fetcher();
  const s = usePrices.getState().book.suppliers.find((x) => x.id === supplierId);
  const set = (busy: boolean, lines: string[]) => useAutoPrices.setState((st) => ({ test: { ...st.test, [supplierId]: { busy, lines } } }));
  if (!f || !s) return [];
  const q = query.trim();
  const url = searchUrlFor(s, q);
  if (!url) {
    const lines = ['Butikken har ingen søgeadresse med {elnr} – ret den i tabellen over.'];
    set(false, lines);
    return lines;
  }
  set(true, [`Henter ${url} …`]);
  const sess = new StoreSession(s, f, new Map());
  const lines: string[] = [`Søgning: ${url}`];
  const g = await sess.get(url);
  if (g.status) {
    lines.push(g.note ?? g.status);
  } else {
    const ean = /^\d{8,14}$/.test(q) ? q : '';
    const direct = ean ? productWithEan(g.snap, ean) : null;
    const cands = searchCandidates(g.snap, { host: supplierHost(s), pattern: s.productPattern, ean, max: 5 });
    if (!sameUrl(g.snap.finalUrl, url)) lines.push(`Sendt videre til ${g.snap.finalUrl}`);
    if (direct) lines.push(`✓ Varen fundet direkte: ${direct.name} – ${kr(direct.price!)} kr. inkl. moms`);
    else {
      lines.push(`${cands.length ? cands.length : 'Ingen'} varelinks fundet${cands.length ? ':' : ' – prøv at udfylde "Varelinks indeholder"'}`);
      for (const c of cands) lines.push('  ' + c);
    }
    if (!direct && cands[0]) {
      const r = await sess.get(cands[0]);
      if (r.status) lines.push(`Første vare: ${r.note ?? r.status}`);
      else {
        const p = parseProducts(r.snap).find((x) => x.price !== null);
        if (!p) lines.push('Første vare: ingen pris fundet på siden (siden har måske ikke varedata)');
        else {
          const match = ean ? (p.eans.some((e) => sameEan(e, ean)) || r.snap.text.includes(ean) ? ' – EAN passer ✓' : ' – EAN passer ikke') : '';
          lines.push(`Første vare: ${p.name} – ${kr(p.price!)} kr. inkl. moms${p.eans.length ? `, EAN ${p.eans.join(', ')}` : ', uden EAN i varedata'}${match}`);
        }
      }
    }
  }
  await f.done(s.id);
  set(false, lines);
  return lines;
}

/** Eksempel til "Test": den første vare med EAN, ellers den første vares navn. */
export function testQuery(items: CatalogItem[]): string {
  const list = autoItems(items).items;
  const withEan = list.find((it) => it.ean);
  return withEan?.ean ?? (list[0] ? nameQuery(list[0].name) : '');
}

/** Ved start: er det tid (og slået til), hentes de forfaldne priser i baggrunden efter et lille stykke tid. */
export function initAutoPrices(delayMs = 20000) {
  if (!fetcher()) return;
  setTimeout(async () => {
    await Promise.all([usePrices.getState().load(), useCatalog.getState().load()]);
    const b = usePrices.getState().book;
    if (!b.auto.enabled) return;
    if (dueChecks(b.auto, useCatalog.getState().catalog.items, b.suppliers, today()).length) void runAutoPrices();
  }, delayMs);
}

export { runSummaryText };
