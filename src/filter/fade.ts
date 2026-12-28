/**
 * Dæmp og skjul (v0.40): det, der er markeret på tegningen, kan dæmpes (vises svagt) eller skjules helt. Det er kun
 * visningen – projektet, beregningerne og materialelisten ændres ikke, og alt vises igen, når projektet åbnes.
 *
 * Her regnes også ud, hvor tydeligt hvert element vises, når filteret og det dæmpede lægges sammen (`itemView`).
 * Modulet er rent og uden afhængigheder, så både editorStore, 2D, 3D og udskrift kan bruge det.
 */
import type { ItemKind, ItemRef } from '../model/types';
import type { FilterMatch } from './filter';

export type FadeMode = 'dim' | 'hide';
/** Ét arks dæmpede og skjulte elementer: '<slags>:<id>' → måde. */
export type SheetFade = Readonly<Record<string, FadeMode>>;

export interface FadeState {
  /** Pr. ark: et kopieret ark har elementer med de samme id'er. */
  sheets: Readonly<Record<string, SheetFade>>;
  /** Udskriv tegningen, som den vises (ellers er alt med på udskriften). */
  inPrint: boolean;
}

export const NO_FADE: FadeState = { sheets: {}, inPrint: false };

/** Gennemsigtighed for det, der er filtreret fra, og for det, der er dæmpet i hånden. */
export const FILTER_DIM = 0.14;
export const FADE_DIM = 0.3;

const key = (r: ItemRef) => `${r.kind}:${r.id}`;

/** Sæt eller fjern (null) måden for nogle elementer på et ark. */
export function setFade(f: FadeState, sheetId: string, refs: readonly ItemRef[], mode: FadeMode | null): FadeState {
  const sheet: Record<string, FadeMode> = { ...f.sheets[sheetId] };
  for (const r of refs)
    if (mode) sheet[key(r)] = mode;
    else delete sheet[key(r)];
  return withSheet(f, sheetId, sheet);
}

/** Vis alt på arket igen. Er der ikke mere dæmpet eller skjult nogen steder, glemmes også valget til udskriften. */
export const clearFade = (f: FadeState, sheetId: string): FadeState => withSheet(f, sheetId, {});

function withSheet(f: FadeState, sheetId: string, sheet: Record<string, FadeMode>): FadeState {
  const { [sheetId]: _old, ...others } = f.sheets;
  if (Object.keys(sheet).length) return { ...f, sheets: { ...others, [sheetId]: sheet } };
  return Object.keys(others).length ? { ...f, sheets: others } : NO_FADE;
}

/** De skjulte kommer frem igen, når noget beder om at vise dem (søgning, "Vis", en fejl). Uden ændring: samme objekt. */
export function reveal(f: FadeState, sheetId: string | null, refs: readonly ItemRef[]): FadeState {
  const sheet = sheetId ? f.sheets[sheetId] : undefined;
  if (!sheet) return f;
  const hidden = refs.filter((r) => sheet[key(r)] === 'hide');
  return hidden.length ? setFade(f, sheetId!, hidden, null) : f;
}

/** Elementerne med en bestemt måde (også slettede – brug `pruneSelection` til at tælle dem, der findes). */
export function fadeRefs(sheet: SheetFade | undefined, mode: FadeMode): ItemRef[] {
  return Object.entries(sheet ?? {})
    .filter(([, m]) => m === mode)
    .map(([k]) => {
      const i = k.indexOf(':');
      return { kind: k.slice(0, i) as ItemKind, id: k.slice(i + 1) };
    });
}

export const allFaded = (sheet: SheetFade | undefined, refs: readonly ItemRef[], mode: FadeMode): boolean => !!sheet && refs.length > 0 && refs.every((r) => sheet[key(r)] === mode);

/**
 * Hvor tydeligt et element vises: 1 = normalt, 0 = skjult, ellers gennemsigtigheden.
 * `handOnly` ser bort fra filteret (områderne i baderum følger badekarret eller bruseren, men ikke filteret).
 */
export type ItemView = (kind: ItemKind, id: string, handOnly?: boolean) => number;

/** Filteret (kun symboler og kabler) og det dæmpede lagt sammen. Undefined = alt vises normalt. */
export function itemView(filter: FilterMatch | null | undefined, sheet: SheetFade | undefined): ItemView | undefined {
  if (!filter && !sheet) return undefined;
  const out = filter?.mode === 'hide' ? 0 : FILTER_DIM;
  return (kind, id, handOnly) => {
    const m = sheet?.[`${kind}:${id}`];
    const hand = m === 'hide' ? 0 : m === 'dim' ? FADE_DIM : 1;
    if (!filter || handOnly || (kind !== 'device' && kind !== 'cable')) return hand;
    return (kind === 'device' ? filter.devices : filter.cables).has(id) ? hand : Math.min(hand, out);
  };
}

/** En dør eller et vindue ses kun, når væggen ses. */
export const openingView = (view: ItemView, o: { id: string; wallId: string }): number => (view('wall', o.wallId) === 0 ? 0 : view('opening', o.id));

/** Del elementerne op efter tydelighed: svagest først (tegnes nederst), de normale sidst, de skjulte slet ikke. */
export function byView<T extends { id: string }>(view: ItemView | undefined, kind: ItemKind, items: readonly T[]): { strength: number; items: T[] }[] {
  if (!view) return [{ strength: 1, items: [...items] }];
  const out = new Map<number, T[]>();
  for (const x of items) {
    const s = view(kind, x.id);
    if (s === 0) continue;
    const list = out.get(s);
    if (list) list.push(x);
    else out.set(s, [x]);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([strength, list]) => ({ strength, items: list }));
}
