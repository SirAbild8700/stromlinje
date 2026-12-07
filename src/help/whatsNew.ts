import { create } from 'zustand';
import changelogText from '../../CHANGELOG.md?raw';
import { compareVersions, newerThan, parseChangelog, type ChangeEntry } from './changelog';

/**
 * "Hvad er nyt" (v0.25): efter en opdatering vises en lille besked i statuslinjen. Den forsvinder af sig selv,
 * og ændringerne kan altid ses under Hjælp → Hvad er nyt. Sidst sete version huskes i localStorage.
 */

const SEEN_KEY = 'stromlinje.whatsnew.v1';
const HIDE_AFTER_MS = 45_000;

export const CHANGES: ChangeEntry[] = parseChangelog(changelogText);
/** Programmets version = det øverste afsnit i CHANGELOG.md (det følger med i programmet). */
export const CURRENT_VERSION = CHANGES[0]?.version ?? '0.0.0';

interface WhatsNewState {
  /** Beskeden i statuslinjen: versionen og antal nye udgaver siden sidst. */
  notice: { version: string; since: string | null; count: number } | null;
  /** Versioner, der er nye for brugeren (vises udfoldet i vinduet). */
  fresh: string[];
}

export const useWhatsNew = create<WhatsNewState>(() => ({ notice: null, fresh: [] }));

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* kun en bekvemmelighed */
  }
}

/** Har programmet været brugt før på denne computer (fra før beskeden fandtes)? */
function usedBefore(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('stromlinje.') && k !== SEEN_KEY) return true;
    }
  } catch {
    /* ingen adgang */
  }
  return false;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Køres én gang ved start. Første installation: ingen besked, kun versionen huskes. */
export function initWhatsNew() {
  const seen = read(SEEN_KEY);
  write(SEEN_KEY, CURRENT_VERSION);
  let since: string | null = seen;
  if (!seen) {
    if (!usedBefore()) return;
    // Opdateret fra en version uden "Hvad er nyt": vis den nyeste udgave.
    since = CHANGES[1]?.version ?? null;
  }
  if (!since || compareVersions(CURRENT_VERSION, since) <= 0) return;
  const fresh = newerThan(CHANGES, since, CURRENT_VERSION).map((e) => e.version);
  if (!fresh.length) return;
  useWhatsNew.setState({ notice: { version: CURRENT_VERSION, since: seen, count: fresh.length }, fresh });
  clearTimeout(timer);
  timer = setTimeout(hideNotice, HIDE_AFTER_MS);
}

export function hideNotice() {
  clearTimeout(timer);
  useWhatsNew.setState({ notice: null });
}
