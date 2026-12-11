/**
 * Automatiske priser (v0.34): henter offentlige butikssider i et skjult vindue og sender et øjebliksbillede tilbage
 * (JSON-LD, meta-felter, links og tekst). Selve tolkningen sker i programmet (src/prices/scrape.ts).
 *
 * Hensyn: egen session uden cookies fra programmet, ingen billeder/lyd/downloads/pop-ups/tilladelser, ærlig
 * User-Agent med programmets navn, én side ad gangen pr. butik (programmet holder pause imellem).
 */
import { app, BrowserWindow, session, type Session } from 'electron';

export interface PageSnapshotOut {
  url: string;
  finalUrl: string;
  status: number;
  title: string;
  jsonld: string[];
  metas: Record<string, string>;
  links: { href: string; text: string }[];
  text: string;
  error?: string;
}

const PARTITION = 'prischeck';
const TIMEOUT_MS = 30000;
const IDLE_CLOSE_MS = 120000;

let ses: Session | null = null;
const windows = new Map<string, { win: BrowserWindow; idle: ReturnType<typeof setTimeout> | null }>();

function priceSession(): Session {
  if (ses) return ses;
  ses = session.fromPartition(PARTITION);
  const ua = app.userAgentFallback.replace(/[^\x20-\x7e]/g, 'o').replace(/\s*Electron\/\S+/, '').replace(/\s*stromlinje\/\S+/i, '');
  ses.setUserAgent(`${ua} Stromlinje-prischeck/${app.getVersion()} (privat brug)`);
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (e, item) => {
    e.preventDefault();
    item.cancel();
  });
  return ses;
}

export const priceUserAgent = () => priceSession().getUserAgent();

function windowFor(slot: string): BrowserWindow {
  const cur = windows.get(slot);
  if (cur && !cur.win.isDestroyed()) {
    if (cur.idle) clearTimeout(cur.idle);
    cur.idle = null;
    return cur.win;
  }
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 1000,
    webPreferences: {
      session: priceSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      javascript: true,
      images: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());
  windows.set(slot, { win, idle: null });
  return win;
}

function idleClose(slot: string) {
  const cur = windows.get(slot);
  if (!cur) return;
  if (cur.idle) clearTimeout(cur.idle);
  cur.idle = setTimeout(() => closeSlot(slot), IDLE_CLOSE_MS);
}

export function closeSlot(slot?: string) {
  for (const [k, v] of [...windows.entries()]) {
    if (slot && k !== slot) continue;
    if (v.idle) clearTimeout(v.idle);
    if (!v.win.isDestroyed()) v.win.destroy();
    windows.delete(k);
  }
}

/** Køres i siden: strukturerede data, meta-felter, links og tekst. */
const EXTRACT = `(() => {
  const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => (s.textContent || '').slice(0, 300000)).filter(Boolean).slice(0, 40);
  const metas = {};
  for (const m of document.querySelectorAll('meta[content]')) {
    const k = (m.getAttribute('property') || m.getAttribute('name') || m.getAttribute('itemprop') || '').toLowerCase();
    if (k && !(k in metas)) metas[k] = m.getAttribute('content') || '';
  }
  for (const el of document.querySelectorAll('[itemprop]')) {
    const k = (el.getAttribute('itemprop') || '').toLowerCase();
    if (['price', 'pricecurrency', 'gtin13', 'gtin', 'gtin12', 'gtin14', 'gtin8', 'sku', 'name'].includes(k) && !(k in metas))
      metas[k] = el.getAttribute('content') || (el.textContent || '').trim().slice(0, 300);
  }
  const links = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href]')) {
    const h = a.href;
    if (!h || seen.has(h) || !/^https?:/.test(h)) continue;
    seen.add(h);
    links.push({ href: h, text: (a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200) });
    if (links.length >= 500) break;
  }
  const text = (document.body ? document.body.innerText || '' : '').slice(0, 50000);
  return { finalUrl: location.href, title: document.title || '', jsonld, metas, links, text };
})()`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const looksDone = (s: Omit<PageSnapshotOut, 'url' | 'status'>) => s.jsonld.some((j) => /"Product"|"ItemList"/.test(j)) || s.links.length >= 40;

/** Hent én side i butikkens skjulte vindue. `allowData` kun til selvtesten. */
export async function snapshotPage(url: string, slot: string, allowData = false): Promise<PageSnapshotOut> {
  const empty: PageSnapshotOut = { url, finalUrl: url, status: 0, title: '', jsonld: [], metas: {}, links: [], text: '' };
  if (!/^https?:\/\//i.test(url) && !(allowData && url.startsWith('data:'))) return { ...empty, error: 'Kun http(s)-adresser' };
  const win = windowFor(slot);
  const wc = win.webContents;
  let status = 0;
  const onNav = (_e: unknown, _u: string, code: number) => {
    if (code) status = code;
  };
  wc.on('did-navigate', onNav);
  try {
    await Promise.race([
      wc.loadURL(url),
      sleep(TIMEOUT_MS).then(() => {
        throw new Error('Siden svarede ikke inden for 30 sekunder');
      }),
    ]).catch((e: Error & { code?: string; errno?: number }) => {
      // Omdirigeringer i siden (fx efter en cookie-side) giver ERR_ABORTED – siden er der alligevel.
      if (e?.code === 'ERR_ABORTED' || e?.errno === -3) return;
      throw e;
    });
    await sleep(1500);
    let snap = (await wc.executeJavaScript(EXTRACT, true)) as Omit<PageSnapshotOut, 'url' | 'status'>;
    if (!looksDone(snap)) {
      // Sider, der bygges med JavaScript, får lidt længere tid.
      await sleep(3000);
      snap = (await wc.executeJavaScript(EXTRACT, true)) as Omit<PageSnapshotOut, 'url' | 'status'>;
    }
    return { url, status, ...snap };
  } catch (e) {
    return { ...empty, status, error: String((e as Error)?.message ?? e).slice(0, 300) };
  } finally {
    wc.off('did-navigate', onNav);
    idleClose(slot);
  }
}

/** Hent en tekst (robots.txt) med samme session og User-Agent. */
export async function fetchText(url: string): Promise<{ status: number; text: string } | { status: 0; text: ''; error: string }> {
  if (!/^https?:\/\//i.test(url)) return { status: 0, text: '', error: 'Kun http(s)-adresser' };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    const r = await priceSession().fetch(url, { redirect: 'follow', signal: ctrl.signal });
    const text = r.ok ? (await r.text()).slice(0, 500000) : '';
    clearTimeout(t);
    return { status: r.status, text };
  } catch (e) {
    return { status: 0, text: '', error: String((e as Error)?.message ?? e).slice(0, 300) };
  }
}
