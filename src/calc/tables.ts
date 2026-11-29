/**
 * Tabelværdier til dimensionering.
 *
 * Værdierne er indtastet efter IEC 60364-5-52 / DS/HD 60364-5-52 (anneks B) og
 * IEC 60364-4-41, så godt som de kendes uden adgang til standardteksten.
 * De står som "ikke verificeret", indtil ejeren har tjekket dem mod sin udgave
 * af standarden. Ejerens rettelser gemmes lokalt på computeren (gælder alle projekter).
 */
import { create } from 'zustand';

export interface NumTable {
  id: string;
  title: string;
  /** Henvisning til kilde (afsnit/tabel). */
  source: string;
  description?: string;
  rowLabel: string;
  rows: string[];
  cols: string[];
  /** values[r][c]; NaN = ingen værdi. */
  values: number[][];
  unit?: string;
}

export const IZ_METHODS = ['A1', 'A2', 'B1', 'B2', 'C', 'D', 'E'] as const;
export type IzMethodCol = (typeof IZ_METHODS)[number];
const CS = ['1,5', '2,5', '4', '6', '10', '16', '25', '35', '50', '70', '95', '120'];
export const CS_VALUES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120];

const izTable = (id: string, title: string, source: string, cols: number[][]): NumTable => ({
  id,
  title,
  source,
  rowLabel: 'mm² Cu',
  rows: CS,
  cols: [...IZ_METHODS],
  // cols er givet pr. metode; vend til rækker pr. tværsnit
  values: CS.map((_, r) => cols.map((c) => c[r])),
  unit: 'A',
});

// Strømværdier, kobber, omgivelse 30 °C (luft) / 20 °C (jord, metode D).
const PVC2 = izTable('iz-pvc-2', 'Strømværdi – PVC-isolation, 2 belastede ledere', 'DS/HD 60364-5-52, tabel B.52.2 (A1–D) og B.52.10 (E)', [
  [14.5, 19.5, 26, 34, 46, 61, 80, 99, 119, 151, 182, 210],
  [14, 18.5, 25, 32, 43, 57, 75, 92, 110, 139, 167, 192],
  [17.5, 24, 32, 41, 57, 76, 101, 125, 151, 192, 232, 269],
  [16.5, 23, 30, 38, 52, 69, 90, 111, 133, 168, 201, 232],
  [19.5, 27, 36, 46, 63, 85, 112, 138, 168, 213, 258, 299],
  [22, 29, 38, 47, 63, 81, 104, 125, 148, 183, 216, 246],
  [22, 30, 40, 51, 70, 94, 119, 148, 180, 232, 282, 328],
]);
const PVC3 = izTable('iz-pvc-3', 'Strømværdi – PVC-isolation, 3 belastede ledere', 'DS/HD 60364-5-52, tabel B.52.4 (A1–D) og B.52.10 (E)', [
  [13.5, 18, 24, 31, 42, 56, 73, 89, 108, 136, 164, 188],
  [13, 17.5, 23, 29, 39, 52, 68, 83, 99, 125, 150, 172],
  [15.5, 21, 28, 36, 50, 68, 89, 110, 134, 171, 207, 239],
  [15, 20, 27, 34, 46, 62, 80, 99, 118, 149, 179, 206],
  [17.5, 24, 32, 41, 57, 76, 96, 119, 144, 184, 223, 259],
  [18, 24, 31, 39, 52, 67, 86, 103, 122, 151, 179, 203],
  [18.5, 25, 34, 43, 60, 80, 101, 126, 153, 196, 238, 276],
]);
const XLPE2 = izTable('iz-xlpe-2', 'Strømværdi – PEX/XLPE-isolation, 2 belastede ledere', 'DS/HD 60364-5-52, tabel B.52.3 (A1–D) og B.52.12 (E)', [
  [19, 26, 35, 45, 61, 81, 106, 131, 158, 200, 241, 278],
  [18.5, 25, 33, 42, 57, 76, 99, 121, 145, 183, 220, 253],
  [23, 31, 42, 54, 75, 100, 133, 164, 198, 253, 306, 354],
  [22, 30, 40, 51, 69, 91, 119, 146, 175, 221, 265, 305],
  [24, 33, 45, 58, 80, 107, 138, 171, 209, 269, 328, 382],
  [26, 34, 44, 56, 73, 95, 121, 146, 173, 213, 252, 287],
  [26, 36, 49, 63, 86, 115, 149, 185, 225, 289, 352, 410],
]);
const XLPE3 = izTable('iz-xlpe-3', 'Strømværdi – PEX/XLPE-isolation, 3 belastede ledere', 'DS/HD 60364-5-52, tabel B.52.5 (A1–D) og B.52.12 (E)', [
  [17, 23, 31, 40, 54, 73, 95, 117, 141, 179, 216, 249],
  [16.5, 22, 30, 38, 51, 68, 89, 109, 130, 164, 197, 227],
  [20, 28, 37, 48, 66, 88, 117, 144, 175, 222, 269, 312],
  [19.5, 26, 35, 44, 60, 80, 105, 128, 154, 194, 233, 268],
  [22, 30, 40, 52, 71, 96, 119, 147, 179, 229, 278, 322],
  [22, 29, 37, 46, 61, 79, 101, 122, 144, 178, 211, 240],
  [23, 32, 42, 54, 75, 100, 127, 158, 192, 246, 298, 346],
]);

const TEMP_AIR: NumTable = {
  id: 'k-temp-luft',
  title: 'Korrektionsfaktor for omgivelsestemperatur (luft, reference 30 °C)',
  source: 'DS/HD 60364-5-52, tabel B.52.14',
  rowLabel: '°C',
  rows: ['10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60'],
  cols: ['PVC', 'XLPE'],
  values: [
    [1.22, 1.15],
    [1.17, 1.12],
    [1.12, 1.08],
    [1.06, 1.04],
    [1, 1],
    [0.94, 0.96],
    [0.87, 0.91],
    [0.79, 0.87],
    [0.71, 0.82],
    [0.61, 0.76],
    [0.5, 0.71],
  ],
};

const TEMP_GROUND: NumTable = {
  id: 'k-temp-jord',
  title: 'Korrektionsfaktor for jordtemperatur (reference 20 °C)',
  source: 'DS/HD 60364-5-52, tabel B.52.15',
  rowLabel: '°C',
  rows: ['10', '15', '20', '25', '30', '35', '40'],
  cols: ['PVC', 'XLPE'],
  values: [
    [1.1, 1.07],
    [1.05, 1.04],
    [1, 1],
    [0.95, 0.96],
    [0.89, 0.93],
    [0.84, 0.89],
    [0.77, 0.85],
  ],
};

const GROUPING: NumTable = {
  id: 'k-samlet',
  title: 'Korrektionsfaktor for samlet førte kredse (bundtet i luft, på overflade, indstøbt eller i rør)',
  source: 'DS/HD 60364-5-52, tabel B.52.17, punkt 1',
  rowLabel: 'Antal kredse',
  rows: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '12', '16', '20'],
  cols: ['Faktor'],
  values: [[1], [0.8], [0.7], [0.65], [0.6], [0.57], [0.54], [0.52], [0.5], [0.45], [0.41], [0.38]],
};

const MCB_IA: NumTable = {
  id: 'ia-mcb',
  title: 'Momentan udløsning for automatsikringer (multiplum af In)',
  source: 'DS/EN 60898-1 (B: 3–5 In, C: 5–10 In, D: 10–20 In) – øvre grænse bruges',
  rowLabel: 'Karakteristik',
  rows: ['B', 'C', 'D'],
  cols: ['× In'],
  values: [[5], [10], [20]],
};

const GG_IA: NumTable = {
  id: 'ia-gg',
  title: 'Udløsestrøm Ia for smeltesikringer gG',
  source: 'DS/EN 60269-1 / tid-strøm-kurver; bruges til DS/HD 60364-4-41, 411.4.4',
  description: 'Strøm, der giver udkobling inden for den angivne tid. Aflæs fra producentens kurver eller standarden.',
  rowLabel: 'In (A)',
  rows: ['6', '10', '13', '16', '20', '25', '32', '35', '40', '50', '63', '80', '100'],
  cols: ['0,4 s', '5 s'],
  values: [
    [47, 28],
    [82, 46],
    [95, 55],
    [107, 65],
    [145, 85],
    [180, 110],
    [265, 150],
    [285, 165],
    [310, 190],
    [460, 250],
    [550, 320],
    [735, 425],
    [1050, 580],
  ],
  unit: 'A',
};

const PARAMS: NumTable = {
  id: 'parametre',
  title: 'Parametre til beregning',
  source: 'DS/HD 60364-5-52, anneks G (spændingsfald); DS/HD 60364-4-41, tabel 41.1 (udkoblingstid)',
  rowLabel: 'Parameter',
  rows: [
    'Resistivitet Cu ved drift, spændingsfald (Ω·mm²/m)',
    'Resistivitet Al ved drift, spændingsfald (Ω·mm²/m)',
    'Resistivitet Cu ved fejl (Ω·mm²/m)',
    'Resistivitet Al ved fejl (Ω·mm²/m)',
    'Reaktans pr. leder (mΩ/m)',
    'Spændingsfaktor c_min ved Ik,min',
    'Faktor for kabel i varmeisolering',
    'Maks. spændingsfald, belysning (%)',
    'Maks. spændingsfald, øvrige (%)',
    'Maks. udkoblingstid, gruppe ≤ 32 A, TN (s)',
    'Maks. udkoblingstid, gruppe > 32 A, TN (s)',
  ],
  cols: ['Værdi'],
  values: [[0.0225], [0.036], [0.0225], [0.036], [0.08], [0.95], [0.5], [3], [5], [0.4], [5]],
};

export const DEFAULT_TABLES: NumTable[] = [PVC2, PVC3, XLPE2, XLPE3, TEMP_AIR, TEMP_GROUND, GROUPING, MCB_IA, GG_IA, PARAMS];

export const PARAM = {
  rhoCuVd: 0,
  rhoAlVd: 1,
  rhoCuFault: 2,
  rhoAlFault: 3,
  reactance: 4,
  cMin: 5,
  insulationFactor: 6,
  vdLighting: 7,
  vdOther: 8,
  tDisconnectSmall: 9,
  tDisconnectLarge: 10,
} as const;

// --- Lokale rettelser og verifikation --------------------------------------------

export interface TableState {
  /** Rettede værdier pr. tabel (hele tabellen gemmes). */
  values: Record<string, number[][]>;
  /** Dato for verifikation pr. tabel. */
  verified: Record<string, string>;
}

const STORAGE_KEY = 'stromlinje.tabeller.v1';

function load(): TableState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return { values: d.values ?? {}, verified: d.verified ?? {} };
    }
  } catch {
    /* ingen lagring tilgængelig */
  }
  return { values: {}, verified: {} };
}

function save(s: TableState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignorer */
  }
}

interface TablesStore extends TableState {
  setValue: (tableId: string, r: number, c: number, v: number) => void;
  setVerified: (tableId: string, on: boolean) => void;
  reset: (tableId: string) => void;
}

export const useTables = create<TablesStore>((set, get) => ({
  ...(typeof window !== 'undefined' ? load() : { values: {}, verified: {} }),
  setValue: (tableId, r, c, v) => {
    const base = getTable(tableId, get());
    const values = base.values.map((row) => [...row]);
    values[r][c] = v;
    const next = { values: { ...get().values, [tableId]: values }, verified: get().verified };
    save(next);
    set(next);
  },
  setVerified: (tableId, on) => {
    const verified = { ...get().verified };
    if (on) verified[tableId] = new Date().toISOString();
    else delete verified[tableId];
    const next = { values: get().values, verified };
    save(next);
    set(next);
  },
  reset: (tableId) => {
    const values = { ...get().values };
    delete values[tableId];
    const next = { values, verified: get().verified };
    save(next);
    set(next);
  },
}));

export function getTable(id: string, state: TableState = useTables.getState()): NumTable {
  const def = DEFAULT_TABLES.find((t) => t.id === id);
  if (!def) throw new Error('Ukendt tabel: ' + id);
  const ov = state.values[id];
  return ov ? { ...def, values: ov } : def;
}

export function isModified(id: string, state: TableState = useTables.getState()): boolean {
  return !!state.values[id];
}

export function unverifiedTables(state: TableState = useTables.getState()): NumTable[] {
  return DEFAULT_TABLES.filter((t) => !state.verified[t.id]);
}

/** Et øjebliksbillede af alle tabeller, som beregningerne bruger. */
export interface Tables {
  get: (id: string) => NumTable;
  param: (i: number) => number;
}

export function tablesFrom(state: TableState): Tables {
  const cache = new Map<string, NumTable>();
  const get = (id: string) => {
    let t = cache.get(id);
    if (!t) {
      t = getTable(id, state);
      cache.set(id, t);
    }
    return t;
  };
  return { get, param: (i) => get('parametre').values[i][0] };
}

export const defaultTables = (): Tables => tablesFrom({ values: {}, verified: {} });
