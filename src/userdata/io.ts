/**
 * Mine data (v0.22): læs og skriv de fælles datafiler. I Electron ligger de i datamappen (standard
 * Dokumenter\Strømlinje); i en almindelig browser (udvikling/test) i browserens lager under de gamle nøgler.
 * Data, der før lå i browserlageret i Electron (tabelværdier, standardsæt, smarthome), flyttes til filer første gang.
 */
import type { DataInfo } from '../platform/bridge';

export type DataName = 'prisbog' | 'katalog' | 'tabelvaerdier' | 'standardsaet' | 'smarthome';
export const DATA_NAMES: DataName[] = ['prisbog', 'katalog', 'tabelvaerdier', 'standardsaet', 'smarthome'];

export const DATA_LABEL: Record<DataName, string> = {
  prisbog: 'Prisbog',
  katalog: 'Varekatalog',
  tabelvaerdier: 'Tabelværdier og verificering',
  standardsaet: 'Standardsæt (dele pr. symbol)',
  smarthome: 'Smarthome-produkter',
};

/** Nøglerne i browserlageret (før v0.22 også i Electron for de tre sidste). */
export const LEGACY_KEY: Record<DataName, string> = {
  prisbog: 'stromlinje.prisbog.v1',
  katalog: 'stromlinje.katalog.v1',
  tabelvaerdier: 'stromlinje.tabeller.v1',
  standardsaet: 'stromlinje.standardsaet.v1',
  smarthome: 'stromlinje.smartprodukter.v1',
};

const bridge = () => (typeof window !== 'undefined' ? window.stromlinje : undefined);
/** Ligger data i filer (Electron)? */
export const hasDataFolder = () => !!bridge()?.writeData;

function lsGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, v: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, v);
  } catch {
    /* fuld eller blokeret */
  }
}

/** Data fra browserlageret flyttes til en fil; den gamle nøgle omdøbes (gemmes som sikkerhed, læses ikke igen). */
function migrateFromStorage(name: DataName): string | null {
  const legacy = lsGet(LEGACY_KEY[name]);
  if (!legacy) return null;
  void writeData(name, legacy).then(() => {
    lsSet(LEGACY_KEY[name] + '.flyttet', legacy);
    try {
      localStorage.removeItem(LEGACY_KEY[name]);
    } catch {
      /* ignorer */
    }
  });
  return legacy;
}

/** Læs en datafil med det samme (bruges ved start til små filer, så beregningerne har dem fra begyndelsen). */
export function readDataSync(name: DataName): string | null {
  const b = bridge();
  if (b?.readDataSync) {
    let text: string | null = null;
    try {
      text = b.readDataSync(name);
    } catch {
      text = null;
    }
    return text ?? migrateFromStorage(name);
  }
  return lsGet(LEGACY_KEY[name]);
}

export async function readData(name: DataName): Promise<string | null> {
  const b = bridge();
  if (b?.readData) {
    const text = await b.readData(name).catch(() => null);
    return text ?? migrateFromStorage(name);
  }
  return lsGet(LEGACY_KEY[name]);
}

const pending = new Set<Promise<void>>();
let lastError = '';
const errorListeners = new Set<(msg: string) => void>();

/** Gem en datafil. Fejl meldes til lytterne (vises i brugerfladen). */
export function writeData(name: DataName, content: string): Promise<void> {
  const b = bridge();
  const p = (b?.writeData ? b.writeData(name, content) : Promise.resolve(lsSet(LEGACY_KEY[name], content)))
    .then(() => {
      if (lastError) {
        lastError = '';
        errorListeners.forEach((f) => f(''));
      }
    })
    .catch((e: unknown) => {
      lastError = `${DATA_LABEL[name]} kunne ikke gemmes: ${(e as Error)?.message ?? e}`;
      errorListeners.forEach((f) => f(lastError));
    });
  pending.add(p);
  void p.finally(() => pending.delete(p));
  return p;
}

export function onWriteError(f: (msg: string) => void): () => void {
  errorListeners.add(f);
  if (lastError) f(lastError);
  return () => void errorListeners.delete(f);
}

/** Vent på, at alle skrivninger er færdige (fx før programmet lukker). */
export async function flushWrites() {
  while (pending.size) await Promise.all([...pending]);
}

export async function dataInfo(): Promise<DataInfo | null> {
  const b = bridge();
  return b?.dataInfo ? b.dataInfo() : null;
}
