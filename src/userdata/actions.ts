/** Mine data (v0.22): eksport, indlæsning (flet), gendannelse fra backup og skift af datamappe. */
import { create } from 'zustand';
import type { DataInfo } from '../platform/bridge';
import { platform } from '../platform/platform';
import { useTables } from '../calc/tables';
import { useSmartProducts } from '../smart/catalog';
import { flushPrices, usePrices } from '../prices/store';
import { flushCatalog, useCatalog } from '../catalog/store';
import { flushSender, useSender } from '../quote/sender';
import { choose, alertDialog } from '../ui/dialogs';
import { DATA_LABEL, DATA_NAMES, dataInfo, flushWrites, hasDataFolder, readData, type DataName } from './io';
import { addOldKits, describeData, makeBundle, mergeDataSets, parseDataFile, PARSERS, statsText, type DataSet } from './merge';

/** Oplysninger om datamappen til siden "Mine data". */
export const useDataInfo = create<{ info: DataInfo | null; busy: string; refresh: () => Promise<void> }>((set) => ({
  info: null,
  busy: '',
  refresh: async () => set({ info: await dataInfo() }),
}));

const busy = (busy: string) => useDataInfo.setState({ busy });

/** Alt, som det er nu (prisbog og katalog indlæses først, hvis de ikke er det). */
export async function currentDataSet(): Promise<DataSet> {
  await Promise.all([usePrices.getState().load(), useCatalog.getState().load()]);
  const t = useTables.getState();
  const s = useSmartProducts.getState();
  return {
    prisbog: usePrices.getState().book,
    katalog: useCatalog.getState().catalog,
    tabelvaerdier: { values: t.values, verified: t.verified, changed: t.changed ?? {} },
    smarthome: { overrides: s.overrides, verified: s.verified, changed: s.changed },
    oplysninger: useSender.getState().sender,
  };
}

/** Læg data ind i programmet og gem dem. */
export async function applyDataSet(set: Partial<DataSet>) {
  if (set.prisbog) usePrices.getState().replace(set.prisbog);
  if (set.katalog) useCatalog.getState().replace(set.katalog);
  if (set.tabelvaerdier) useTables.getState().replace(set.tabelvaerdier);
  if (set.smarthome) useSmartProducts.getState().replace(set.smarthome);
  if (set.oplysninger) useSender.getState().replace(set.oplysninger);
  await flushAllData();
}

/** Gem alt med det samme (før lukning, backup og skift af mappe). */
export async function flushAllData() {
  await flushPrices();
  await flushCatalog();
  flushSender();
  await flushWrites();
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Eksportér alle data til én fil. */
export async function exportData(): Promise<string | null> {
  const set = await currentDataSet();
  const bundle = makeBundle(set, await platform.getVersion());
  return platform.saveText(JSON.stringify(bundle, null, 1), `Strømlinje-data ${today()}`, 'json');
}

/** En ekstra backup nu. Giver backupmappens navn (null i browseren eller uden data). */
export async function backupNow(label: string): Promise<string | null> {
  if (!hasDataFolder()) return null;
  await flushAllData();
  const name = await window.stromlinje!.backupData(label);
  await useDataInfo.getState().refresh();
  return name;
}

/** Indlæs en fil og flet den ind (det nyeste vinder). Der tages backup først. */
export async function importData(): Promise<boolean> {
  const f = await platform.openDataBundle();
  if (!f) return false;
  const inc = parseDataFile(f.content);
  const names = inc ? DATA_NAMES.filter((n) => inc[n]) : [];
  if (!inc || !names.length) {
    await alertDialog('Indlæs data', `"${f.name}" er ikke en fil med Strømlinje-data (eksport fra Mine data eller en datafil som prisbog.json).`);
    return false;
  }
  const cur = await currentDataSet();
  const { result, stats } = mergeDataSets(cur, inc);
  const lines = names.map((n) => `• ${DATA_LABEL[n]}: ${statsText(stats[n]!)}`).join('\n');
  const r = await choose(
    'Indlæs og flet data',
    `Fra "${f.name}":\n${lines}\n\nDet, der kun findes i filen, kommer med. Findes noget begge steder, vinder det nyeste. Intet slettes.` +
      (hasDataFolder() ? '\nDer tages en backup af dine nuværende data først.' : ''),
    [
      { id: 'cancel', label: 'Annuller' },
      { id: 'ok', label: 'Indlæs og flet', primary: true },
    ],
  );
  if (r !== 'ok') return false;
  busy('Indlæser …');
  try {
    await backupNow('før indlæsning');
    const changed: Partial<DataSet> = {};
    for (const n of names) Object.assign(changed, { [n]: result[n] });
    await applyDataSet(changed);
  } finally {
    busy('');
  }
  await useDataInfo.getState().refresh();
  return true;
}

/** Datafilerne i en backup. */
export async function readBackupSet(name: string): Promise<Partial<DataSet>> {
  const files = (await window.stromlinje?.readBackup(name)) ?? {};
  const out: Partial<DataSet> = {};
  for (const n of DATA_NAMES) if (files[n] != null) Object.assign(out, { [n]: PARSERS[n](files[n]) });
  if (files.standardsaet != null) addOldKits(out, files.standardsaet);
  return out;
}

/** Gendan de valgte datafiler fra en backup (de erstatter de nuværende; der tages backup først). */
export async function restoreBackup(name: string, which: DataName[]): Promise<boolean> {
  const set = await readBackupSet(name);
  const pick = which.filter((n) => set[n]);
  if (!pick.length) return false;
  busy('Gendanner …');
  try {
    await backupNow('før gendannelse');
    const part: Partial<DataSet> = {};
    for (const n of pick) Object.assign(part, { [n]: set[n] });
    await applyDataSet(part);
  } finally {
    busy('');
  }
  await useDataInfo.getState().refresh();
  return true;
}

/** Læs alle datafiler igen (efter skift af mappe). */
async function readAll(): Promise<DataSet> {
  const out = {} as DataSet;
  for (const n of DATA_NAMES) Object.assign(out, { [n]: PARSERS[n](await readData(n)) });
  return out;
}

/**
 * Skift datamappe (dir = null: standardmappen). Er mappen tom, flyttes dine data med. Har den allerede data, spørges
 * der: flet dine data ind (det nyeste vinder) eller brug kun mappens. Den gamle mappe røres ikke.
 */
export async function changeDataFolder(dir: string | null): Promise<boolean> {
  if (!hasDataFolder()) return false;
  const before = await dataInfo();
  if (!before) return false;
  await flushAllData();
  const cur = await currentDataSet();
  busy('Skifter mappe …');
  try {
    const after = await window.stromlinje!.setDataFolder(dir);
    if (after.dir === before.dir) return false;
    let mode: 'merge' | 'use' = 'merge';
    if (after.files.length) {
      busy('');
      const c = await choose(
        'Mappen har allerede data',
        `Der ligger allerede Strømlinje-data i "${after.dir}" (fx fra en anden computer).\n\nVil du flette dine nuværende data ind (det nyeste vinder), eller kun bruge dataene i mappen? Dine nuværende data bliver liggende i "${before.dir}".`,
        [
          { id: 'cancel', label: 'Annuller' },
          { id: 'use', label: 'Brug kun mappens data' },
          { id: 'merge', label: 'Flet mine data ind', primary: true },
        ],
      );
      if (!c || c === 'cancel') {
        await window.stromlinje!.setDataFolder(before.isDefault ? null : before.dir);
        return false;
      }
      mode = c === 'use' ? 'use' : 'merge';
      busy('Skifter mappe …');
    }
    const there = await readAll();
    if (mode === 'use') {
      // Læg kun mappens data ind i programmet (de ligger der allerede)
      usePrices.setState({ book: there.prisbog, loaded: true });
      useCatalog.setState({ catalog: there.katalog, loaded: true });
      useTables.setState({ ...there.tabelvaerdier });
      useSmartProducts.setState({ ...there.smarthome });
      useSender.setState({ sender: there.oplysninger });
    } else {
      if (after.files.length) await backupNow('før flet');
      await applyDataSet(mergeDataSets(there, cur).result);
    }
    // Standardsæt fra v0.22 i den nye mappe bliver til varer i kataloget
    void import('../catalog/migrate').then((m) => m.unifyItems({ kits: 'again' }));
    return true;
  } finally {
    busy('');
    await useDataInfo.getState().refresh();
  }
}

/** Vælg en ny mappe i en dialog og skift til den. */
export async function chooseDataFolder(): Promise<boolean> {
  if (!hasDataFolder()) return false;
  const dir = await window.stromlinje!.chooseDataFolder();
  return dir ? changeDataFolder(dir) : false;
}

/** Kort oversigt pr. datafil (bruges på siden). */
export async function dataSummary(): Promise<Record<DataName, string>> {
  const set = await currentDataSet();
  return Object.fromEntries(DATA_NAMES.map((n) => [n, describeData(n, set)])) as Record<DataName, string>;
}
