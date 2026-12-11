/**
 * Varekatalog (v0.18): ejerens egne varer med EL-nr., priser og data. Gemmes på computeren og bruges i alle projekter.
 *
 * - Materiel (stik, afbrydere, lamper …) hører til et symbol. Symbolet kobles til varen (`Device.catalogId`), og varens
 *   data og dele slår igennem, når varen rettes – undtagen felter, der er rettet i hånden på symbolet (`catalogLocal`).
 * - Tavle, kabler, smarthome og føringsveje kobles til materialelinjer (nøgler som 'mcb:B13:1' eller 'kanal:40×60');
 *   linjen får varens navn, EL-nr. og pris.
 */
import { hasAssembly, standardKit } from '../assembly/catalog';
import { cableSpecLabel } from '../model/catalog';
import type { AssemblyPart, CatalogItem, CatalogKind, CatalogPropKey, CatalogProtection, Device, Group, Project } from '../model/types';
import { CATEGORY_VERSION, DEFAULT_CATEGORIES, parseCategories, type CatalogCategory } from './categories';

export interface Catalog {
  format: 'stromlinje-katalog';
  version: 1;
  items: CatalogItem[];
  /** Standardvare pr. symbol: bruges, når symbolet sættes ind. */
  standard: Record<string, string>;
  /** Kategoritræet (v0.31). Mangler i ældre kataloger → programmets træ. */
  categories: CatalogCategory[];
  /** Kategoritræets udgave (v0.32): nye standardkategorier lægges ind én gang. */
  catVersion?: number;
}

export const emptyCatalog = (): Catalog => ({
  format: 'stromlinje-katalog',
  version: 1,
  items: [],
  standard: {},
  categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
  catVersion: CATEGORY_VERSION,
});

/** Varer uden EL-nr. med én pris og en forhandler (før v0.31) får prisen som forhandlerens pris. */
function upgradeItem(it: CatalogItem): CatalogItem {
  if (it.price !== undefined && it.supplier && !it.elNumber?.trim() && !it.parts?.length && !it.quotes) {
    const date = (it.updatedAt ?? new Date().toISOString()).slice(0, 10);
    const { price, ...rest } = it;
    return { ...rest, quotes: { [it.supplier]: { price, date, source: 'manuel' } } };
  }
  return it;
}

export function parseCatalog(text: string | null): Catalog {
  if (!text) return emptyCatalog();
  try {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.items)) return emptyCatalog();
    return {
      format: 'stromlinje-katalog',
      version: 1,
      items: j.items.filter((x: CatalogItem) => x && x.id && x.kind).map(upgradeItem),
      standard: j.standard ?? {},
      categories: parseCategories(j.categories, typeof j.catVersion === 'number' ? j.catVersion : 1),
      catVersion: CATEGORY_VERSION,
    };
  } catch {
    return emptyCatalog();
  }
}

export const KIND_LABEL: Record<CatalogKind, string> = {
  materiel: 'Materiel (stik, afbrydere, lamper …)',
  tavle: 'Tavle (sikringer, fejlstrømsafbrydere …)',
  kabel: 'Kabler',
  smart: 'Smarthome',
  foering: 'Føringsveje og fastgørelse',
  andet: 'Andet',
};
export const KIND_SHORT: Record<CatalogKind, string> = { materiel: 'Materiel', tavle: 'Tavle', kabel: 'Kabler', smart: 'Smarthome', foering: 'Føringsveje', andet: 'Andet' };
export const KINDS: CatalogKind[] = ['materiel', 'tavle', 'kabel', 'smart', 'foering', 'andet'];

/** Symbolets data, som en vare kan give (i den rækkefølge, de vises). */
export const PROP_KEYS: CatalogPropKey[] = ['ipRating', 'powerW', 'typicalPowerW', 'ratedCurrentA', 'recessDepthMm', 'currentMa', 'minVoltageV', 'controllerType'];
export const PROP_LABEL: Record<CatalogPropKey, string> = {
  ipRating: 'IP-klasse',
  powerW: 'Effekt, maks. (W)',
  typicalPowerW: 'Typisk effekt (W)',
  ratedCurrentA: 'Mærkestrøm (A)',
  recessDepthMm: 'Indbygningsdybde (mm)',
  currentMa: 'Strømforbrug (mA, lavvolt)',
  minVoltageV: 'Mindste spænding (V, lavvolt)',
  controllerType: 'Styringstype',
  quantity: 'Antal',
};

// --- Nøgler til materialelinjer -------------------------------------------------------

/** Tavlevarens materialelinjer (samme nøgler som i materialelisten). */
export function protectionKeys(p: CatalogProtection): string[] {
  const poles = p.poles ?? 1;
  switch (p.type) {
    case 'MCB':
      return p.curve && p.ratingA ? [`mcb:${p.curve}${p.ratingA}:${poles}`] : [];
    case 'RCBO':
      return p.curve && p.ratingA && p.ratingMa && p.rcdType ? [`rcbo:${p.curve}${p.ratingA}:${poles}:${p.ratingMa}:${p.rcdType}`] : [];
    case 'RCD': {
      if (!p.ratingMa || !p.rcdType) return [];
      const out = [`rcd-egen:${p.ratingMa}:${p.rcdType}`];
      if (p.ratingA) out.push(`rcd:${p.ratingA}:${p.ratingMa}:${p.rcdType}:${p.poles ?? 2}`);
      return out;
    }
    case 'smeltesikring':
      return p.ratingA ? [`fuse:${p.ratingA}:${p.curve || 'gG'}`] : [];
    case 'motorværn':
      return p.ratingA ? [`motor:${p.ratingA}`] : [];
  }
}

export const cableKey = (spec: NonNullable<CatalogItem['cable']>) => `kabel:${cableSpecLabel(spec)}:${spec.conductor}`;

/** Alle materialelinjer, varen bruges til. */
export function itemKeys(it: CatalogItem): string[] {
  const out = [...(it.matchKeys ?? [])];
  if (it.kind === 'kabel' && it.cable) out.push(cableKey(it.cable));
  if (it.kind === 'tavle' && it.protection) out.push(...protectionKeys(it.protection));
  if (it.kind === 'smart' && it.smartProductId) out.push(`smart:${it.smartProductId}`);
  return [...new Set(out)];
}

/** Varen for en materialelinje (den første i kataloget, der passer). */
export function itemForKey(items: CatalogItem[], key: string): CatalogItem | undefined {
  return items.find((it) => it.kind !== 'materiel' && itemKeys(it).includes(key));
}

/** Varen med dette id: kataloget på computeren først, ellers projektets kopi. */
export function resolveItem(cat: Catalog, project: Pick<Project, 'catalogCopy'> | undefined, id: string | undefined): CatalogItem | undefined {
  if (!id) return undefined;
  return cat.items.find((x) => x.id === id) ?? project?.catalogCopy?.find((x) => x.id === id);
}

/** Alle varer: kataloget plus varer fra projektets kopi, som ikke findes i kataloget. */
export function allItems(cat: Catalog, project?: Pick<Project, 'catalogCopy'>): CatalogItem[] {
  const ids = new Set(cat.items.map((x) => x.id));
  return [...cat.items, ...(project?.catalogCopy ?? []).filter((x) => !ids.has(x.id))];
}

// --- Varen på et symbol ---------------------------------------------------------------

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const stripPart = (p: AssemblyPart) => ({
  role: p.role,
  name: p.name,
  el: p.elNumber ?? '',
  qty: p.qty ?? 1,
  modules: p.modules ?? null,
  face: p.face ?? null,
  mount: p.mount ?? null,
  positions: p.positions ?? null,
  fn: p.fn ?? null,
  uid: p.uid ?? null,
});

/** Symbolets "vare" (EL-nr./navn eller dele) som tekst til sammenligning. I en fælles ramme tæller kun indsatser og tangenter. */
export function productValue(d: Device): string {
  const a = d.assembly;
  const inCombo = !!a?.combo;
  const parts = a ? a.parts.filter((p) => !inCombo || p.role === 'indsats' || p.role === 'tangent').map(stripPart) : [];
  return JSON.stringify({ el: d.props.elNumber ?? '', name: d.props.productName ?? '', series: a?.series ?? '', complete: !!a?.complete && !inCombo, parts });
}

/** Læg varens EL-nr./navn eller dele på symbolet. */
export function applyProduct(d: Device, item: CatalogItem) {
  const has = hasAssembly(d.symbolId);
  const a = d.assembly;
  let parts: AssemblyPart[] = item.parts?.length ? clone(item.parts) : [];
  // Én vare på en stikkontakt/afbryder: én "indsats" (komplet med ramme og dåse)
  if (!parts.length && has) {
    const std = standardKit(d.symbolId)?.parts.find((p) => p.role === 'indsats');
    parts = [{ role: 'indsats', name: item.name, ...(item.elNumber ? { elNumber: item.elNumber } : {}), qty: 1, ...(std?.modules ? { modules: std.modules } : {}), ...(std?.face ? { face: std.face } : {}) }];
  }
  if (!parts.length) {
    // Én vare på et symbol uden dele (fx lampeudtag, apparat)
    if (item.elNumber) d.props.elNumber = item.elNumber;
    else delete d.props.elNumber;
    d.props.productName = item.name;
    if (a && !has) delete d.assembly;
    return;
  }
  delete d.props.elNumber;
  delete d.props.productName;
  const series = item.series ?? a?.series ?? (has ? 'fuga' : 'generisk');
  if (a?.combo) {
    // Fælles ramme: kun indsatser og tangenter – rammen og dåsen styres af den fælles ramme
    const keep = a.parts.filter((p) => p.role !== 'indsats' && p.role !== 'tangent');
    a.parts = [...parts.filter((p) => p.role === 'indsats' || p.role === 'tangent'), ...keep];
    a.series = series;
    delete a.complete;
    return;
  }
  d.assembly = {
    ...(a?.insertDir ? { insertDir: a.insertDir } : {}),
    ...(a?.arrange ? { arrange: a.arrange } : {}),
    series,
    parts,
    ...(item.parts?.length ? {} : { complete: true }),
  };
}

const desiredProduct = (d: Device, item: CatalogItem) => {
  const c = clone(d) as Device;
  applyProduct(c, item);
  return productValue(c);
};

/**
 * Hold symbolet i takt med varen. `prev` er symbolet før ændringen: er et felt ændret fra varens værdi til noget andet,
 * er det rettet i hånden og følger ikke varen længere.
 */
export function syncDevice(d: Device, prev: Device | undefined, item: CatalogItem) {
  const local = new Set(d.catalogLocal ?? []);
  const fresh = !prev || prev.catalogId !== d.catalogId;
  const props = item.props ?? {};
  if (!fresh) {
    for (const k of PROP_KEYS) {
      if (props[k] === undefined || local.has(k)) continue;
      if (prev.props[k] !== d.props[k] && prev.props[k] === props[k]) local.add(k);
    }
    const sameCombo = !!prev.assembly?.combo === !!d.assembly?.combo;
    if (!local.has('product') && sameCombo) {
      const was = productValue(prev);
      if (was !== productValue(d) && was === desiredProduct(prev, item)) local.add('product');
    }
  }
  for (const k of PROP_KEYS) {
    const v = props[k];
    if (v === undefined || local.has(k) || d.props[k] === v) continue;
    (d.props as Record<string, unknown>)[k] = v;
  }
  if (!local.has('product') && productValue(d) !== desiredProduct(d, item)) applyProduct(d, item);
  const arr = [...local].sort();
  const cur = d.catalogLocal ?? [];
  if (arr.length !== cur.length || arr.some((x, i) => x !== cur[i])) {
    if (arr.length) d.catalogLocal = arr;
    else delete d.catalogLocal;
  }
}

/** Sæt en vare på et symbol (nyt valg): alt følger varen, montagehøjden sættes, når `placing`. */
export function linkDevice(d: Device, item: CatalogItem, placing = false) {
  d.catalogId = item.id;
  delete d.catalogLocal;
  if (placing && item.mountingHeightMm && !d.roofMount) d.props.mountingHeightMm = item.mountingHeightMm;
  syncDevice(d, undefined, item);
}

export function unlinkDevice(d: Device) {
  delete d.catalogId;
  delete d.catalogLocal;
}

/** Synkronisér alle koblede symboler i projektet. `base` er projektet før ændringen (til at opdage rettelser i hånden). */
export function syncCatalogDevices(p: Project, base: Project | null, cat: Catalog) {
  if (!p.sheets.some((s) => s.devices.some((d) => d.catalogId))) return;
  for (const s of p.sheets) {
    const bs = base?.sheets.find((x) => x.id === s.id);
    for (const d of s.devices) {
      if (!d.catalogId) continue;
      const item = resolveItem(cat, p, d.catalogId);
      if (!item) continue; // Varen findes ikke: symbolet beholder sine data
      if (item.symbolId && item.symbolId !== d.symbolId) {
        unlinkDevice(d);
        continue;
      }
      const prev = bs?.devices.find((x) => x.id === d.id);
      syncDevice(d, prev ?? d, item);
    }
  }
}

// --- Nye varer --------------------------------------------------------------------------

/** En ny vare ud fra et symbol på tegningen (data og dele). */
export function itemFromDevice(d: Device, name: string): Omit<CatalogItem, 'id'> {
  const props: CatalogItem['props'] = {};
  for (const k of PROP_KEYS) if (d.props[k] !== undefined && d.props[k] !== '') (props as Record<string, unknown>)[k] = d.props[k];
  const a = d.assembly;
  const inCombo = !!a?.combo;
  const parts = a && !a.complete ? a.parts.filter((p) => !inCombo || p.role === 'indsats' || p.role === 'tangent').map((p) => {
    const c = clone(p);
    delete c.column;
    return c;
  }) : undefined;
  const single = a?.complete ? a.parts.find((p) => p.role === 'indsats') : undefined;
  return {
    kind: 'materiel',
    name,
    favorite: true,
    symbolId: d.symbolId,
    ...(Object.keys(props).length ? { props } : {}),
    ...(d.props.mountingHeightMm ? { mountingHeightMm: d.props.mountingHeightMm } : {}),
    ...(parts?.length ? { parts, series: a!.series } : {}),
    ...(single?.elNumber ? { elNumber: single.elNumber } : d.props.elNumber ? { elNumber: d.props.elNumber } : {}),
    ...(a?.complete ? { series: a.series } : {}),
    unit: 'stk',
    updatedAt: new Date().toISOString(),
  };
}

/** Gæt varetypen ud fra en materialelinjes nøgle. */
export function kindForKey(key: string): CatalogKind {
  if (/^(mcb|rcbo|rcd|rcd-egen|fuse|motor|dcfuse|tavle|kam|ledning|tk|psu):/.test(key)) return 'tavle';
  if (key.startsWith('kabel:')) return 'kabel';
  if (key.startsWith('smart:')) return 'smart';
  if (/^(kanal|roer|roerclips|fast|bakke)/.test(key)) return 'foering';
  return 'andet';
}

/** Projektets brug af kataloget: varer på symbolerne og varer, der passer på materialelinjerne. */
export function usedItems(project: Project, cat: Catalog, materialKeys: string[]): CatalogItem[] {
  const out = new Map<string, CatalogItem>();
  for (const s of project.sheets)
    for (const d of s.devices) {
      const it = resolveItem(cat, project, d.catalogId);
      if (it) out.set(it.id, it);
    }
  // Tavlekomponenter og komponenter i tavlen med en vare (v0.32)
  for (const id of [...(project.boardParts ?? []).map((p) => p.catalogId), ...(project.boards ?? []).flatMap((b) => b.items.map((i) => i.catalogId))]) {
    const it = resolveItem(cat, project, id);
    if (it) out.set(it.id, it);
  }
  const items = allItems(cat, project);
  for (const k of materialKeys) {
    const it = itemForKey(items, k);
    if (it) out.set(it.id, it);
  }
  return [...out.values()];
}

// --- Kabelvalg ---------------------------------------------------------------------------

export interface CableChoice {
  id: string;
  label: string;
  spec: NonNullable<CatalogItem['cable']>;
  /** Fra kataloget. */
  mine?: boolean;
}

/** Kabelvalg til værktøjet og egenskaberne: dine katalogkabler først, derefter programmets standardkabler. */
export function cableChoices(cat: Catalog, presets: { id: string; label: string; spec: NonNullable<CatalogItem['cable']> }[]): CableChoice[] {
  const mine = cat.items
    .filter((it) => it.kind === 'kabel' && it.cable)
    .map((it) => ({ id: `vare:${it.id}`, label: `★ ${it.name}`, spec: it.cable!, mine: true }));
  return [...mine, ...presets];
}

// --- Tavle: gruppens værn -------------------------------------------------------------

/** Gruppens værn som materialelinje-nøgle (samme som i materialelisten). */
export function groupProtectionKey(g: Pick<Group, 'protection' | 'rcd'>): string | null {
  const p = g.protection;
  if (p.type === 'MCB') return `mcb:${p.curve}${p.ratingA}:${p.poles}`;
  if (p.type === 'RCBO') return `rcbo:${p.curve}${p.ratingA}:${p.poles}:${g.rcd.ratingMa}:${g.rcd.type}`;
  if (p.type === 'smeltesikring') return `fuse:${p.ratingA}:${p.curve || 'gG'}`;
  if (p.type === 'motorværn') return `motor:${p.ratingA}`;
  return null;
}

/** Læg en tavlevare på gruppen (værn og evt. fejlstrømsdata). */
export function applyProtection(g: Pick<Group, 'protection' | 'rcd'>, p: CatalogProtection) {
  if (p.type === 'RCD') {
    g.rcd.present = true;
    if (p.ratingMa) g.rcd.ratingMa = p.ratingMa;
    if (p.rcdType) g.rcd.type = p.rcdType;
    return;
  }
  g.protection.type = p.type;
  if (p.curve) g.protection.curve = p.curve;
  else if (p.type === 'smeltesikring') g.protection.curve = 'gG';
  if (p.ratingA) g.protection.ratingA = p.ratingA;
  if (p.poles) g.protection.poles = p.poles;
  if (p.type === 'RCBO') {
    if (p.ratingMa) g.rcd.ratingMa = p.ratingMa;
    if (p.rcdType) g.rcd.type = p.rcdType;
  }
}

export const protectionLabelOf = (p: CatalogProtection) =>
  p.type === 'RCD'
    ? `RCD ${p.ratingA ? `${p.ratingA} A ` : ''}${p.ratingMa ?? '?'} mA type ${p.rcdType ?? '?'}`
    : `${p.type === 'RCBO' ? 'RCBO ' : p.type === 'smeltesikring' ? 'Sikring ' : p.type === 'motorværn' ? 'Motorværn ' : ''}${p.curve ?? ''}${p.ratingA ?? '?'}${p.poles && p.poles > 1 ? ` ${p.poles}-polet` : ''}${p.type === 'RCBO' ? ` ${p.ratingMa ?? '?'} mA type ${p.rcdType ?? '?'}` : ''}`;
