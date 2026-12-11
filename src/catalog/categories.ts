/**
 * Kategorier i varekataloget (v0.31): et træ med to niveauer (fx Materiel → Stikkontakter). Ejeren kan oprette, omdøbe,
 * flytte og slette kategorier, og en kategori kan have egne felter (farve, lysfarve …), som underkategorierne arver.
 *
 * En vare uden valgt kategori lægges automatisk i den kategori, der passer bedst til symbolet/typen (`auto`-reglerne).
 * Ren kode – ingen stores.
 */
import type { CatalogItem, CatalogKind } from '../model/types';
import { getSymbol, SYMBOLS } from '../symbols/library';

export type FieldType = 'tekst' | 'tal' | 'valg';
export const FIELD_TYPE_LABEL: Record<FieldType, string> = { tekst: 'Tekst', tal: 'Tal', valg: 'Valg på liste' };

/** Et eget felt på varerne i en kategori. */
export interface CatalogField {
  id: string;
  name: string;
  type: FieldType;
  /** Enhed vist efter tal (fx K, lm, mm). */
  unit?: string;
  /** Valgmuligheder (type 'valg'). */
  options?: string[];
}

export interface CatalogCategory {
  id: string;
  name: string;
  /** Hovedkategorien (mangler = hovedkategori). Kun to niveauer. */
  parentId?: string;
  /** Hovedkategori: varetypen for nye varer (underkategorier arver). */
  kind?: CatalogKind;
  /** Hvad der lægger en vare her automatisk: 'kind:<type>', 'symcat:<symbolgruppe>', 'sym:<symbol>', 'prot:<værn>'. */
  auto?: string[];
  fields?: CatalogField[];
  /** Sidst rettet (ISO) – til fletning af Mine data. */
  changed?: string;
}

export const DEFAULT_CATEGORIES: CatalogCategory[] = [
  {
    id: 'k-materiel',
    name: 'Materiel',
    kind: 'materiel',
    auto: ['kind:materiel'],
    fields: [{ id: 'f-farve', name: 'Farve', type: 'valg', options: ['Hvid', 'Sort', 'Grå', 'Aluminium', 'Rustfri'] }],
  },
  { id: 'k-stik', name: 'Stikkontakter', parentId: 'k-materiel', auto: ['symcat:Stikkontakter'] },
  { id: 'k-afb', name: 'Afbrydere', parentId: 'k-materiel', auto: ['symcat:Afbrydere'] },
  {
    id: 'k-lys',
    name: 'Belysning',
    parentId: 'k-materiel',
    auto: ['symcat:Belysning'],
    fields: [
      { id: 'f-kelvin', name: 'Lysfarve', type: 'tal', unit: 'K' },
      { id: 'f-lumen', name: 'Lysstrøm', type: 'tal', unit: 'lm' },
    ],
  },
  { id: 'k-daaser', name: 'Dåser og tavleskabe', parentId: 'k-materiel', auto: ['symcat:Tavler og dåser'] },
  { id: 'k-data', name: 'Data og svagstrøm', parentId: 'k-materiel', auto: ['symcat:Data og svagstrøm'] },
  { id: 'k-varme', name: 'Varme og apparater', parentId: 'k-materiel', auto: ['symcat:Varme og apparater'] },
  { id: 'k-sikkerhed', name: 'Sikkerhed', parentId: 'k-materiel', auto: ['symcat:Sikkerhed'] },
  { id: 'k-bad', name: 'Bad og vådrum', parentId: 'k-materiel', auto: ['symcat:Bad og vådrum'] },
  { id: 'k-lavvolt', name: 'Lavvolt og styring', parentId: 'k-materiel', auto: ['symcat:Lavvolt og styring'] },
  { id: 'k-tavle', name: 'Tavle', kind: 'tavle', auto: ['kind:tavle'] },
  { id: 'k-mcb', name: 'Automatsikringer', parentId: 'k-tavle', auto: ['prot:MCB'] },
  { id: 'k-rcbo', name: 'Kombiafbrydere', parentId: 'k-tavle', auto: ['prot:RCBO'] },
  { id: 'k-rcd', name: 'Fejlstrømsafbrydere', parentId: 'k-tavle', auto: ['prot:RCD'] },
  { id: 'k-sikring', name: 'Sikringer og motorværn', parentId: 'k-tavle', auto: ['prot:smeltesikring', 'prot:motorværn'] },
  { id: 'k-spd', name: 'Overspænding', parentId: 'k-tavle', auto: ['board:overspænding'] },
  { id: 'k-maaler', name: 'Elmålere', parentId: 'k-tavle', auto: ['board:måler'] },
  { id: 'k-omskifter', name: 'Omskiftere og hovedafbrydere', parentId: 'k-tavle', auto: ['board:omskifter', 'board:hovedafbryder'] },
  { id: 'k-kabel', name: 'Kabler', kind: 'kabel', auto: ['kind:kabel'] },
  { id: 'k-smart', name: 'Smarthome', kind: 'smart', auto: ['kind:smart', 'symcat:Smarthome'] },
  { id: 'k-foering', name: 'Føringsveje og fastgørelse', kind: 'foering', auto: ['kind:foering'] },
  { id: 'k-andet', name: 'Andet', kind: 'andet', auto: ['kind:andet'] },
];

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Kategoritræets udgave: kategorier, programmet er kommet med senere, lægges ind én gang (v0.32: tavlekomponenter). */
export const CATEGORY_VERSION = 2;
const ADDED_IN: Record<number, string[]> = { 2: ['k-spd', 'k-maaler', 'k-omskifter'] };

/** Læg nye standardkategorier ind i et ældre træ (kun hvis hovedkategorien findes, og id'et er ledigt). */
export function upgradeCategories(cats: CatalogCategory[], from: number): CatalogCategory[] {
  const out = [...cats];
  for (let v = from + 1; v <= CATEGORY_VERSION; v++)
    for (const id of ADDED_IN[v] ?? []) {
      const c = DEFAULT_CATEGORIES.find((x) => x.id === id);
      if (!c || out.some((x) => x.id === id) || (c.parentId && !out.some((x) => x.id === c.parentId))) continue;
      out.push(clone(c));
    }
  return out;
}

/** Læs kategorierne fra kataloget; mangler de (ældre katalog), bruges programmets træ. */
export function parseCategories(raw: unknown, version = CATEGORY_VERSION): CatalogCategory[] {
  if (!Array.isArray(raw)) return clone(DEFAULT_CATEGORIES);
  const out: CatalogCategory[] = [];
  for (const x of raw as Partial<CatalogCategory>[]) {
    if (!x || typeof x.id !== 'string' || typeof x.name !== 'string' || out.some((c) => c.id === x.id)) continue;
    out.push({ ...(x as CatalogCategory), fields: Array.isArray(x.fields) ? x.fields.filter((f) => f && f.id && f.name) : undefined });
    if (!out[out.length - 1].fields) delete out[out.length - 1].fields;
  }
  // To niveauer: en underkategori under en underkategori (eller en ukendt) bliver hovedkategori
  for (const c of out) {
    const p = c.parentId ? out.find((x) => x.id === c.parentId) : undefined;
    if (c.parentId && (!p || p.parentId)) delete c.parentId;
  }
  return version < CATEGORY_VERSION ? upgradeCategories(out, version) : out;
}

export const topCategories = (cats: CatalogCategory[]) => cats.filter((c) => !c.parentId);
export const childrenOf = (cats: CatalogCategory[], id: string) => cats.filter((c) => c.parentId === id);
export const categoryById = (cats: CatalogCategory[], id: string | null | undefined) => (id ? cats.find((c) => c.id === id) : undefined);

/** Hovedkategorien (sig selv, hvis det er en hovedkategori). */
export function topOf(cats: CatalogCategory[], id: string | null | undefined): CatalogCategory | undefined {
  const c = categoryById(cats, id);
  return c?.parentId ? (categoryById(cats, c.parentId) ?? c) : c;
}

/** Varetypen for nye varer i kategorien. */
export const categoryKind = (cats: CatalogCategory[], id: string | null | undefined): CatalogKind => topOf(cats, id)?.kind ?? 'andet';

/** "Materiel › Stikkontakter". */
export function categoryPath(cats: CatalogCategory[], id: string | null | undefined): string {
  const c = categoryById(cats, id);
  if (!c) return '';
  const p = c.parentId ? categoryById(cats, c.parentId) : undefined;
  return p ? `${p.name} › ${c.name}` : c.name;
}

/** Varens kendetegn til de automatiske regler. */
function itemTokens(it: Pick<CatalogItem, 'kind' | 'symbolId' | 'protection' | 'board'>): Map<string, number> {
  const t = new Map<string, number>([[`kind:${it.kind}`, 1]]);
  if (it.symbolId) {
    t.set(`sym:${it.symbolId}`, 3);
    t.set(`symcat:${getSymbol(it.symbolId).category}`, 2);
  }
  if (it.protection) t.set(`prot:${it.protection.type}`, 2);
  else if (it.board?.kind) t.set(`board:${it.board.kind}`, 2);
  return t;
}

/** Den kategori, der passer bedst til varen (ud fra symbol, værn og type). */
export function autoCategory(it: Pick<CatalogItem, 'kind' | 'symbolId' | 'protection' | 'board'>, cats: CatalogCategory[]): CatalogCategory | undefined {
  const tokens = itemTokens(it);
  let best: CatalogCategory | undefined;
  let bestScore = 0;
  for (const c of cats) {
    // En underkategori slår sin hovedkategori ved samme vægt
    const score = Math.max(0, ...(c.auto ?? []).map((a) => tokens.get(a) ?? 0)) + (c.parentId ? 0.5 : 0);
    if (score >= 1 && score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/** Varens kategori: den valgte (hvis den findes), ellers den automatiske. */
export function categoryOf(it: CatalogItem, cats: CatalogCategory[]): CatalogCategory | undefined {
  return categoryById(cats, it.categoryId) ?? autoCategory(it, cats);
}

/** Ligger varen i kategorien (eller en af dens underkategorier)? */
export function inCategory(it: CatalogItem, cats: CatalogCategory[], id: string): boolean {
  const c = categoryOf(it, cats);
  return !!c && (c.id === id || c.parentId === id);
}

/** Felterne i kategorien: hovedkategoriens først, så kategoriens egne. */
export function fieldsFor(cats: CatalogCategory[], id: string | null | undefined): CatalogField[] {
  const c = categoryById(cats, id);
  if (!c) return [];
  const p = c.parentId ? categoryById(cats, c.parentId) : undefined;
  return [...(p?.fields ?? []), ...(c.fields ?? [])];
}

/** Felterne for en vare (dens kategori). */
export const itemFields = (it: CatalogItem, cats: CatalogCategory[]) => fieldsFor(cats, categoryOf(it, cats)?.id);

export function newCategoryId(cats: CatalogCategory[], name: string): string {
  const base =
    'k-' +
    (name
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'oe')
      .replace(/å/g, 'aa')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'kategori');
  let id = base;
  for (let i = 2; cats.some((c) => c.id === id); i++) id = `${base}-${i}`;
  return id;
}

export function newFieldId(cats: CatalogCategory[], name: string): string {
  const used = new Set(cats.flatMap((c) => (c.fields ?? []).map((f) => f.id)));
  const base =
    'f-' +
    (name
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'oe')
      .replace(/å/g, 'aa')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'felt');
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  return id;
}

/**
 * Slet en kategori (og dens underkategorier). Varerne i den flyttes til hovedkategorien (ved en underkategori) eller
 * får automatisk kategori igen. Ændrer listerne; giver antallet af varer, der er flyttet.
 */
export function removeCategory(cats: CatalogCategory[], items: CatalogItem[], id: string): { cats: CatalogCategory[]; moved: number } {
  const c = categoryById(cats, id);
  if (!c) return { cats, moved: 0 };
  const gone = new Set([id, ...childrenOf(cats, id).map((x) => x.id)]);
  let moved = 0;
  for (const it of items) {
    if (!it.categoryId || !gone.has(it.categoryId)) continue;
    if (c.parentId) it.categoryId = c.parentId;
    else delete it.categoryId;
    moved++;
  }
  return { cats: cats.filter((x) => !gone.has(x.id)), moved };
}

/** Hvor mange varer der ligger i kategorien (inkl. underkategorier). */
export function countIn(items: CatalogItem[], cats: CatalogCategory[], id: string): number {
  return items.filter((it) => inCategory(it, cats, id)).length;
}

/** Skabelon til en ny vare i kategorien: varetype, symbol og værn ud fra kategoriens regler. */
export function templateFor(cats: CatalogCategory[], id: string | null | undefined): Omit<CatalogItem, 'id'> {
  const c = categoryById(cats, id);
  const kind = categoryKind(cats, id);
  const auto = [...(c?.auto ?? []), ...(c?.parentId ? (categoryById(cats, c.parentId)?.auto ?? []) : [])];
  const base: Omit<CatalogItem, 'id'> = { kind, name: c ? `Ny vare (${c.name.toLowerCase()})` : 'Ny vare', unit: kind === 'kabel' ? 'm' : 'stk' };
  if (c) base.categoryId = c.id;
  if (kind === 'materiel') {
    const sym = auto.find((a) => a.startsWith('sym:'))?.slice(4);
    const symcat = auto.find((a) => a.startsWith('symcat:'))?.slice(7);
    const symbolId = sym ?? SYMBOLS.find((s) => s.category === symcat)?.id ?? 'afb-1';
    return { ...base, symbolId, favorite: true };
  }
  if (kind === 'tavle') {
    // Tavlekomponent uden værn (v0.32): SPD, elmåler, omskifter …
    const boardKind = auto.find((a) => a.startsWith('board:'))?.slice(6) as NonNullable<CatalogItem['board']>['kind'] | undefined;
    if (boardKind) {
      const spec: NonNullable<CatalogItem['board']> =
        boardKind === 'overspænding'
          ? { kind: boardKind, width: 4, poles: 4, spdType: '2' }
          : boardKind === 'måler'
            ? { kind: boardKind, width: 2, poles: 2, ratingA: 45, aux: ['S0'] }
            : boardKind === 'omskifter'
              ? { kind: boardKind, width: 2, poles: 2, ratingA: 40 }
              : { kind: boardKind, width: 4, poles: 4 };
      return { ...base, board: spec };
    }
    const type = (auto.find((a) => a.startsWith('prot:'))?.slice(5) ?? 'MCB') as NonNullable<CatalogItem['protection']>['type'];
    const protection: NonNullable<CatalogItem['protection']> =
      type === 'RCD'
        ? { type, ratingA: 40, ratingMa: 30, rcdType: 'A', poles: 4 }
        : type === 'RCBO'
          ? { type, curve: 'B', ratingA: 13, poles: 1, ratingMa: 30, rcdType: 'A' }
          : type === 'smeltesikring'
            ? { type, ratingA: 13, curve: 'gG' }
            : type === 'motorværn'
              ? { type, ratingA: 10 }
              : { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
    return { ...base, protection };
  }
  return base;
}

/** Mærker brugt i kataloget (til forslag). */
export function brandsOf(items: CatalogItem[]): string[] {
  return [...new Set(items.map((x) => x.brand?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'da'));
}

/** Feltets værdi som tekst (tal med dansk komma og enhed). */
export function fieldText(f: CatalogField, v: string | number | undefined): string {
  if (v === undefined || v === '') return '';
  if (f.type === 'tal' && typeof v === 'number') return `${v.toLocaleString('da-DK')}${f.unit ? ` ${f.unit}` : ''}`;
  return String(v);
}

/** Flet kategorier: begge siders kategorier kommer med; samme id → den senest rettede. */
export function mergeCategories(cur: CatalogCategory[], inc: CatalogCategory[]): CatalogCategory[] {
  const out = clone(cur);
  for (const c of inc) {
    const i = out.findIndex((x) => x.id === c.id);
    if (i < 0) out.push(clone(c));
    else if ((c.changed ?? '') > (out[i].changed ?? '')) out[i] = clone(c);
  }
  return parseCategories(out);
}
