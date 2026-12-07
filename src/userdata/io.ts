/**
 * Mine data (v0.22): læs og skriv de fælles datafiler. I Electron ligger de i datamappen (standard
 * Dokumenter\Strømlinje); i en almindelig browser (udvikling/test) i browserens lager under de gamle nøgler.
 * Data, der før lå i browserlageret i Electron (tabelværdier, standardsæt, smarthome), flyttes til filer første gang.
 */
import type { DataInfo } from '../platform/bridge';

export type DataName = 'prisbog' | 'katalog' | 'tabelvaerdier' | 'smarthome' | 'oplysninger';
export const DATA_NAMES: DataName[] = ['prisbog', 'katalog', 'tabelvaerdier', 'smarthome', 'oplysninger'];
/** Datafiler, inkl. standardsaet.json fra v0.22 (læses kun for at flytte sættene ind i kataloget). */
export type FileName = DataName | 'standardsaet';

export const DATA_LABEL: Record<FileName, string> = {
  prisbog: 'Prisbog',
  katalog: 'Varekatalog (også standardsæt)',
  tabelvaerdier: 'Tabelværdier og verificering',
  standardsaet: 'Standardsæt (v0.22)',
  smarthome: 'Smarthome-produkter',
  oplysninger: 'Mine oplysninger (afsender på tilbud)',
};

/** Nøglerne i browserlageret (før v0.22 også i Electron for tabeller, standardsæt og smarthome). */
export const LEGACY_KEY: Record<FileName, string> = {
  prisbog: 'stromlinje.prisbog.v1',
  katalog: 'stromlinje.katalog.v1',
  tabelvaerdier: 'stromlinje.tabeller.v1',
  standardsaet: 'stromlinje.standardsaet.v1',
  smarthome: 'stromlinje.smartprodukter.v1',
  oplysninger: 'stromlinje.oplysninger.v1',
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
function migrateFromStorage(name: FileName): string | null {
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
export function readDataSync(name: FileName): string | null {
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

export async function readData(name: FileName): Promise<string | null> {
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
export function writeData(name: FileName, content: string): Promise<void> {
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

/** Læg en datafil, der ikke bruges længere, til side (filen omdøbes; i browseren omdøbes nøglen). */
export async function retireData(name: 'standardsaet'): Promise<void> {
  await flushWrites();
  const b = bridge();
  if (b?.retireData) return b.retireData(name).catch(() => {});
  const v = lsGet(LEGACY_KEY[name]);
  if (v == null) return;
  lsSet(LEGACY_KEY[name] + '.flyttet', v);
  try {
    localStorage.removeItem(LEGACY_KEY[name]);
  } catch {
    /* ignorer */
  }
}

export async function dataInfo(): Promise<DataInfo | null> {
  const b = bridge();
  return b?.dataInfo ? b.dataInfo() : null;
}
