/**
 * Færdige varer (v0.35): tavlekomponenter, som programmet kender fra databladene, ejeren har sendt.
 *
 * Varerne ligger ikke i Mine varer fra start – ejeren lægger dem ind med ét klik ("Ny vare" → "Færdige varer",
 * eller i rullelisten "Vare fra kataloget" ved en tavlekomponent). Derefter er de almindelige varer, der kan
 * rettes. Data er tastet af fra databladene (tekniske data, egne ord); selve databladene ligger ikke i programmet.
 * Ren kode – ingen stores.
 */
import type { BoardItemKind, BoardTerminalDef, BoardTermRole, BoardWireKind, CatalogItem } from '../model/types';
import { normEl } from '../prices/pricebook';

export interface ReadyItem {
  id: string;
  /** Kort beskrivelse til listen. */
  summary: string;
  /** Hvor data kommer fra. */
  source: string;
  /** Det, programmet har gættet eller antaget – skal tjekkes på komponenten. */
  check: string[];
  item: Omit<CatalogItem, 'id'>;
}

const t = (label: string, side: 'top' | 'bottom', fn: BoardWireKind, role: BoardTermRole, link?: string, maxMm2?: number): BoardTerminalDef => ({
  label,
  side,
  fn,
  role,
  ...(link ? { link } : {}),
  ...(maxMm2 ? { maxMm2 } : {}),
});

/** Schneider Acti9 iPRD 40r 3P+N: N, L1, L2, L3 foroven, jord og meldekontakt forneden. */
const IPRD_TERMINALS: BoardTerminalDef[] = [
  ...(['N', 'L1', 'L2', 'L3'] as const).map((c) => t(c, 'top', c, 'ind', undefined, 35)),
  t('PE', 'bottom', 'PE', 'jord', undefined, 35),
  t('11', 'bottom', 'styring', 'signal', 'meld'),
  t('12', 'bottom', 'styring', 'signal', 'meld'),
  t('14', 'bottom', 'styring', 'signal', 'meld'),
];

/**
 * ABB OT…F3C/F4C: to afbrydere side om side med fælles greb. Venstre halvdel = forsyning I, højre = forsyning II,
 * hver med forsyning foroven og udgang forneden. Udgangene under I og II forbindes med broer – de regnes som
 * forbundne (samme `link`). F4C har den ekstra pol yderst i hver side; den bruges til N.
 */
function otTerminals(fourPole: boolean): BoardTerminalDef[] {
  const half: BoardWireKind[] = ['L1', 'L2', 'L3'];
  const left = fourPole ? (['N', ...half] as BoardWireKind[]) : half;
  const right = fourPole ? ([...half, 'N'] as BoardWireKind[]) : half;
  const link = (c: BoardWireKind) => `p-${c}`;
  return [
    ...left.map((c) => t(c, 'top', c, 'kilde1', link(c), 35)),
    ...right.map((c) => t(c, 'top', c, 'kilde2', link(c), 35)),
    ...left.map((c) => t(c, 'bottom', c, 'fælles', link(c), 35)),
    ...right.map((c) => t(c, 'bottom', c, 'fælles', link(c), 35)),
  ];
}

const OT_SOURCE = 'ABB målskitse 34OT63-125F3-4C (rev. E)';

function otItem(rating: 63 | 80, fourPole: boolean): ReadyItem {
  const type = `OT${rating}F${fourPole ? 4 : 3}C`;
  const poles = fourPole ? 4 : 3;
  return {
    id: `abb-ot${rating}f${poles}c`,
    summary: `Omskifter I-0-II, ${poles}-polet, ${rating} A, ${fourPole ? 140 : 105} mm (${fourPole ? 8 : 6} moduler)`,
    source: OT_SOURCE,
    check: [
      `Mærkestrømmen ${rating} A er taget fra typebetegnelsen – målskitsen har ingen strømdata. Tjek mærkepladen/databladet for den driftskategori, du bruger.`,
      'Udgangene under I og II skal forbindes med broer (tilbehør) eller ledere – programmet regner dem som forbundet.',
      ...(fourPole ? ['Nullen er lagt på den ekstra pol yderst i hver side – ret klemmeplanen, hvis du bruger en anden pol.'] : ['3-polet: nullen afbrydes ikke. Regeltjekket kræver en 4-polet omskifter på en 3-faset forsyning.']),
      'Klemmerne er navngivet efter lederen (L1, L2 …) – ret dem til numrene på komponenten, hvis du vil.',
    ],
    item: {
      kind: 'tavle',
      name: `Omskifter 1-0-2 ${poles}-polet ${rating} A (ABB ${type})`,
      brand: 'ABB',
      unit: 'stk',
      notes: [
        `ABB ${type}: omskifter I-0-II med fælles greb på fronten, til DIN-skinne.`,
        `Mål: bredde ${fourPole ? 140 : 105} mm, højde 91,5 mm, dybde 73,5 mm.`,
        'Klemmer: 1,5–35 mm² (lederen midt i klemmen), 2 Nm, PZ-skruetrækker.',
        'Forsyning I og II foroven (I til venstre, II til højre), udgang forneden under hver halvdel.',
      ].join('\n'),
      board: { kind: 'omskifter', width: fourPole ? 8 : 6, poles, ratingA: rating, terminals: otTerminals(fourPole) },
    },
  };
}

export const READY_ITEMS: ReadyItem[] = [
  {
    id: 'schneider-iprd40r-3pn',
    summary: 'Overspændingsbeskyttelse type 2, 3P+N, In 15 kA, Imax 40 kA, Up < 1,4 kV, meldekontakt',
    source: 'Schneider Electric produktdatablad A9L40601 (26. jun. 2025)',
    check: ['Meldekontakten (1 skiftekontakt) er vist som 11-12-14 forneden til højre – tjek numrene på komponenten.'],
    item: {
      kind: 'tavle',
      name: 'Overspændingsbeskyttelse type 2, 3P+N (Schneider Acti9 iPRD 40r)',
      brand: 'Schneider Electric',
      elNumber: '3368162001',
      ean: '3606480506345',
      unit: 'stk',
      notes: [
        'Schneider Acti9 iPRD 40r 3P+N 350V (ref. A9L40601): type 2, MOV + GDT, udskiftelige patroner.',
        'Net: TT og TN-S, 230/400 V. In 15 kA, Imax 40 kA, Uc 350 V (L-PE og L-N) / 260 V (N-PE), Up < 1,4 kV.',
        'Forsikring: automatsikring 40 A C (iC60H 15 kA / iC60N 10 kA) eller smeltesikring gG 63 A (15 kA) / gG 80 A (50 kA).',
        'Meldekontakt: 1 skiftekontakt, 0,25 A / 250 V AC.',
        'Mål: 72 mm (8 × 9 mm), højde 85 mm, dybde 69 mm. Klemmer 2,5–35 mm² foroven og forneden, 2,5 Nm.',
      ].join('\n'),
      board: { kind: 'overspænding', width: 4, poles: 4, spdType: '2', phases: 3, aux: ['meld'], terminals: IPRD_TERMINALS },
    },
  },
  otItem(63, false),
  otItem(63, true),
  otItem(80, false),
  otItem(80, true),
];

/** Færdige varer til en type tavlekomponent (alle uden type). */
export function readyItems(kind?: BoardItemKind): ReadyItem[] {
  return kind ? READY_ITEMS.filter((r) => r.item.board?.kind === kind) : READY_ITEMS;
}

export const readyById = (id: string) => READY_ITEMS.find((r) => r.id === id);

/** Varen i Mine varer, der er lavet ud fra den færdige vare (samme `readyId`, EL-nr. eller EAN). */
export function findReady(items: CatalogItem[], r: ReadyItem): CatalogItem | undefined {
  const el = r.item.elNumber ? normEl(r.item.elNumber) : '';
  return (
    items.find((x) => x.readyId === r.id) ??
    (el ? items.find((x) => x.elNumber && normEl(x.elNumber) === el) : undefined) ??
    (r.item.ean ? items.find((x) => x.ean === r.item.ean) : undefined)
  );
}

/** En kopi af den færdige vare til Mine varer. */
export function readyItem(r: ReadyItem): Omit<CatalogItem, 'id'> {
  return { ...(JSON.parse(JSON.stringify(r.item)) as Omit<CatalogItem, 'id'>), readyId: r.id };
}
