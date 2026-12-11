/** Materialeliste udledt af tegningen og tavlen. */
import { cableLength } from '../model/cable';
import { hasAssembly, ROLE_LABEL } from '../assembly/catalog';
import { clipCount, conduitFor, ductPlan, RF, trayPlan } from './routes';
import { tablesFrom, useTables, type Tables } from './tables';
import { KIND_LABEL, partMaterialName } from '../board/catalog';
import { boardGeom, ductRects, routeAll } from '../board/layout';
import { cableSpecLabel } from '../model/catalog';
import type { CatalogItem, ItemQuote, SupplierKey, ExtraMaterial, MaterialLineOverride, Project } from '../model/types';
import { allItems, itemForKey, resolveItem, type Catalog } from '../catalog/catalog';
import { currentCatalog } from '../catalog/store';
import { getSymbol } from '../symbols/library';
import { getProduct } from '../smart/catalog';

export type MaterialCategory = 'Materiel' | 'Smarthome' | 'Lavvolt og styring' | 'Kabler' | 'Føringsveje' | 'Fastgørelse' | 'Tavle' | 'Andet';
export const MATERIAL_CATEGORIES: MaterialCategory[] = ['Materiel', 'Smarthome', 'Lavvolt og styring', 'Kabler', 'Føringsveje', 'Fastgørelse', 'Tavle', 'Andet'];

export interface MaterialLine {
  /** Stabil nøgle (bruges til rettelser og senere priser). */
  key: string;
  category: MaterialCategory;
  elNumber: string;
  name: string;
  quantity: number;
  unit: string;
  /** Hvad linjen er beregnet ud fra. */
  basis: string;
  hidden: boolean;
  extraId?: string;
  /** Linjen er rettet i hånden (EL-nr eller navn). */
  edited: boolean;
  /** Rettelserne gælder kun dette projekt (ellers ligger de i kataloget). */
  local?: boolean;
  /** Låst forhandler (fase 4). */
  supplier?: SupplierKey;
  /** Pris uden forhandler, når linjen ikke har EL-nr. (rettet i projektet eller varens "pris uden forhandler"). */
  manualPrice?: number;
  /** Priser pr. forhandler fra varen i kataloget (linjer uden EL-nr., v0.31). */
  quotes?: Partial<Record<SupplierKey, ItemQuote>>;
  /** Varen, priserne i `quotes` hører til (der rettes de). */
  quoteItemId?: string;
  /** Direkte varelinks og EAN gemt på linjen (linjer uden EL-nr.). */
  links?: Partial<Record<SupplierKey, string>>;
  ean?: string;
  /** Kabler og symboler på tegningen, som linjen kommer fra (til "Vis på tegningen"). */
  refs?: MaterialRef[];
  /** Varen i kataloget, som linjen bruger (navn, EL-nr. og pris kommer derfra, hvis de ikke er rettet i projektet). */
  catalogId?: string;
}

/** Et element på et ark, som en materialelinje kommer fra. */
export interface MaterialRef {
  sheetId: string;
  kind: 'device' | 'cable';
  id: string;
}

interface Acc {
  key: string;
  category: MaterialCategory;
  elNumber: string;
  name: string;
  quantity: number;
  unit: string;
  basis: Map<string, number>;
  refs: MaterialRef[];
  refKeys: Set<string>;
  /** Katalogvarer på de symboler, linjen kommer fra. */
  catIds: Set<string>;
  /** Linjen har også symboler uden vare (så varens pris gælder ikke hele linjen). */
  uncat?: boolean;
}


const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export function buildMaterials(
  project: Project,
  sheetId: string | null = null,
  T: Tables = tablesFrom(useTables.getState()),
  C: Catalog = currentCatalog(),
): MaterialLine[] {
  const acc = new Map<string, Acc>();
  /** Elementet, som de næste linjer kommer fra (sættes pr. symbol/kabel). */
  let src: MaterialRef[] = [];
  let srcCatalogId: string | undefined;
  const add = (key: string, category: MaterialCategory, name: string, qty: number, unit: string, basisLabel: string, elNumber = '', from: MaterialRef[] = src) => {
    let a = acc.get(key);
    if (!a) {
      a = { key, category, elNumber, name, quantity: 0, unit, basis: new Map(), refs: [], refKeys: new Set(), catIds: new Set() };
      acc.set(key, a);
    }
    a.quantity += qty;
    a.basis.set(basisLabel, (a.basis.get(basisLabel) ?? 0) + 1);
    if (srcCatalogId && from === src) a.catIds.add(srcCatalogId);
    else if (from === src && src[0]?.kind === 'device') a.uncat = true;
    for (const r of from) {
      const k = `${r.sheetId}|${r.kind}|${r.id}`;
      if (!a.refKeys.has(k)) (a.refKeys.add(k), a.refs.push(r));
    }
  };
  const sheets = project.sheets.filter((s) => !sheetId || s.id === sheetId);
  for (const sheet of sheets) {
    const dev = (id: string): MaterialRef[] => [{ sheetId: sheet.id, kind: 'device', id }];
    const cab = (id: string): MaterialRef[] => [{ sheetId: sheet.id, kind: 'cable', id }];
    for (const d of sheet.devices) {
      const sym = getSymbol(d.symbolId);
      if (sym.noMaterial) continue;
      src = dev(d.id);
      srcCatalogId = d.catalogId;
      // Komponenter med dele: indsats, tangent, ramme og underlag som hver sin linje.
      if (d.assembly && (hasAssembly(d.symbolId) || d.assembly.parts.length > 0)) {
        for (const p of d.assembly.parts) {
          const el = p.elNumber?.trim() ?? '';
          add(el ? `el:${el}` : `del:${p.role}:${p.name}`, 'Materiel', p.name, p.qty ?? 1, 'stk', ROLE_LABEL[p.role].toLowerCase(), el);
        }
        continue;
      }
      const el = d.props.elNumber?.trim() ?? '';
      const name = d.props.productName?.trim() || sym.materialName || sym.name;
      const key = el ? `el:${el}` : `sym:${d.symbolId}:${name}`;
      const cat: MaterialCategory = sym.category === 'Smarthome' ? 'Smarthome' : sym.lowVoltage ? 'Lavvolt og styring' : 'Materiel';
      add(key, cat, name, 1, 'stk', sym.name, el);
    }
    for (const d of sheet.devices)
      for (const m of d.smart ?? []) {
        src = dev(d.id);
        srcCatalogId = undefined;
        const p = getProduct(m.productId);
        add(`smart:${p.id}`, 'Smarthome', p.name, 1, 'stk', p.mount === 'din' ? 'i tavlen' : `i ${getSymbol(d.symbolId).name.toLowerCase()}`);
      }
    srcCatalogId = undefined;
    for (const c of sheet.cables) {
      src = cab(c.id);
      const label = cableSpecLabel(c.spec);
      const len = cableLength(c, project.settings, sheet).totalMm / 1000;
      add(`kabel:${label}:${c.spec.conductor}`, 'Kabler', label, len, 'm', 'kabel');
      const f = c.fastening;
      // Kabelclips m.m.: uden afstand bruges tabellens største afstand.
      const clips = clipCount(c, project.settings, sheet, T);
      if (clips) add(`fast:${f.method}:${label}`, 'Fastgørelse', `${f.method[0].toUpperCase()}${f.method.slice(1)} til ${label}`, clips.count, 'stk', 'kabel');
      // Installationsrør pr. Ø og rørclips ved synlig føring
      const cond = conduitFor(c, project.settings, sheet, T);
      if (cond) {
        add(`roer:${cond.d}`, 'Føringsveje', `Installationsrør Ø${cond.d} mm`, cond.lengthMm / 1000, 'm', 'kabel i rør');
        if (cond.clips) add(`roerclips:${cond.d}`, 'Fastgørelse', `Rørclips Ø${cond.d} mm`, cond.clips, 'stk', 'synligt rør');
      }
    }
    // Kabelkanal: fælles løb, fittings og skruer
    const F = (i: number) => T.get('foeringsveje').values[i][0];
    const ducts = ductPlan(sheet, project.settings, T);
    for (const n of ducts.networks) {
      src = [...ducts.perCable].filter(([, x]) => x.size === n.size).flatMap(([id]) => cab(id));
      const m = n.lengthMm / 1000;
      add(`kanal:${n.size}`, 'Føringsveje', `Kabelkanal ${n.size} mm`, Math.ceil(m / F(RF.ductPieceM) - 1e-9) * F(RF.ductPieceM), 'm', `${fmtNum(m)} m i alt, længder à ${fmtNum(F(RF.ductPieceM))} m`);
      if (n.corners) add(`kanal-hjoerne:${n.size}`, 'Føringsveje', `Hjørne/vinkel til kabelkanal ${n.size}`, n.corners, 'stk', 'knæk på føringen');
      if (n.tees) add(`kanal-t:${n.size}`, 'Føringsveje', `T-stykke til kabelkanal ${n.size}`, n.tees, 'stk', 'forgrening');
      if (n.crosses) add(`kanal-kryds:${n.size}`, 'Føringsveje', `Krydsstykke til kabelkanal ${n.size}`, n.crosses, 'stk', 'kryds');
      if (n.ends) add(`kanal-ende:${n.size}`, 'Føringsveje', `Endestykke til kabelkanal ${n.size}`, n.ends, 'stk', 'åben ende');
      add('kanal-skruer', 'Fastgørelse', 'Skruer til kabelkanal', n.screws, 'stk', `ca. hver ${fmtNum(F(RF.ductScrewMm))} mm`);
      add('kanal-plugs', 'Fastgørelse', 'Rawlplugs til kabelkanal', n.screws, 'stk', 'til skruerne');
    }
    // Kabelbakke: fælles løb og ophæng
    const tray = trayPlan(sheet, T);
    src = [...tray.perCable.keys()].flatMap(cab);
    if (tray.lengthMm > 0) {
      const m = tray.lengthMm / 1000;
      add('bakke', 'Føringsveje', 'Kabelbakke', Math.ceil(m / F(RF.trayPieceM) - 1e-9) * F(RF.trayPieceM), 'm', `${fmtNum(m)} m i alt, længder à ${fmtNum(F(RF.trayPieceM))} m`);
      add('bakke-ophaeng', 'Fastgørelse', 'Ophæng/beslag til kabelbakke', tray.hangers, 'stk', `ca. hver ${fmtNum(F(RF.trayHangerMm))} mm`);
    }
  }
  src = [];
  if (!sheetId) {
    for (const g of project.groups) {
      const p = g.protection;
      const poles = p.poles > 1 ? ` ${p.poles}-polet` : ' 1-polet';
      if (p.type === 'MCB') add(`mcb:${p.curve}${p.ratingA}:${p.poles}`, 'Tavle', `Automatsikring ${p.curve}${p.ratingA}${poles}`, 1, 'stk', 'gruppe');
      else if (p.type === 'RCBO')
        add(`rcbo:${p.curve}${p.ratingA}:${p.poles}:${g.rcd.ratingMa}:${g.rcd.type}`, 'Tavle', `Kombiafbryder (RCBO) ${p.curve}${p.ratingA}${poles} ${g.rcd.ratingMa} mA type ${g.rcd.type}`, 1, 'stk', 'gruppe');
      else if (p.type === 'smeltesikring') add(`fuse:${p.ratingA}:${p.curve}`, 'Tavle', `Smeltesikring ${p.ratingA} A ${p.curve || 'gG'}`, p.poles || 1, 'stk', 'gruppe');
      else if (p.type === 'motorværn') add(`motor:${p.ratingA}`, 'Tavle', `Motorværn ${p.ratingA} A`, 1, 'stk', 'gruppe');
      if (!g.rcdUnitId && g.rcd.present && p.type !== 'RCBO')
        add(`rcd-egen:${g.rcd.ratingMa}:${g.rcd.type}`, 'Tavle', `Fejlstrømsafbryder ${g.rcd.ratingMa} mA type ${g.rcd.type}`, 1, 'stk', 'gruppe med egen RCD');
    }
    for (const x of project.dcSupplies ?? []) {
      const el = x.elNumber?.trim() ?? '';
      const name = x.productName?.trim() || `Strømforsyning ${fmtNum(x.outputV)} V DC ${fmtNum(x.ratedA)} A, DIN-skinne`;
      add(el ? `el:${el}` : `psu:${name}`, 'Tavle', name, 1, 'stk', 'lavvolt-forsyning', el);
      if (x.fuseA) add(`dcfuse:${x.fuseA}`, 'Tavle', `Sikring ${fmtNum(x.fuseA)} A til DC-side`, 1, 'stk', 'lavvolt-forsyning');
    }
    // Tavledesign: kasse, ledninger i tavlen, kamskinner, skinner, kanaler og komponenter, der ikke kommer fra grupperne.
    const COLOR: Record<string, string> = { L: 'brun', L1: 'brun', L2: 'sort', L3: 'grå', N: 'blå', PE: 'gul/grøn', 'DC+': 'rød', 'DC-': 'sort', styring: 'orange' };
    for (const b of project.boards ?? []) {
      const basis = `tavle: ${b.name}`;
      add(`tavle:${b.rows}x${b.modulesPerRow}:${b.material}`, 'Tavle', `Tavle ${b.rows} rækker × ${b.modulesPerRow} moduler (${b.material})`, 1, 'stk', basis);
      const routes = routeAll(b);
      for (const w of b.wires) {
        const len = ((routes.get(w.id)?.length ?? 0) / 1000) * 1.1;
        const cs = String(w.crossSectionMm2).replace('.', ',');
        add(`ledning:${w.crossSectionMm2}:${COLOR[w.kind]}`, 'Tavle', `Installationsledning H07V-K ${cs} mm² ${COLOR[w.kind]}`, len, 'm', basis);
      }
      for (const bb of b.busbars) {
        const n = bb.to - bb.from + 1;
        add(`kam:${bb.phases}:${n}`, 'Tavle', `Kamskinne ${bb.phases === 3 ? '3-faset' : '1-faset'}, ${n} moduler`, 1, 'stk', basis);
      }
      for (const it of b.items) {
        if (it.groupId || it.rcdUnitId || it.dcSupplyId || it.smart || it.partId) continue;
        if (it.kind === 'mcb' || it.kind === 'rcbo' || it.kind === 'rcd') continue; // kommer fra grupperne
        // Valgt vare i tavledesigneren (v0.32): navn og EL-nr. fra varen
        const ci = resolveItem(C, project, it.catalogId);
        if (ci) {
          const el = ci.elNumber?.trim() ?? '';
          srcCatalogId = ci.id;
          add(el ? `el:${el}` : `tk:vare:${ci.id}`, 'Tavle', ci.name, 1, 'stk', basis, el);
          srcCatalogId = undefined;
          continue;
        }
        const name =
          it.kind === 'hovedafbryder'
            ? `Hovedafbryder ${it.poles}-polet${it.ratingA ? ` ${it.ratingA} A` : ''}`
            : it.kind === 'n-skinne' || it.kind === 'pe-skinne'
              ? `${KIND_LABEL[it.kind]} til DIN-skinne, ${it.poles} klemmer`
              : it.label || KIND_LABEL[it.kind];
        add(`tk:${it.kind}:${name}`, 'Tavle', name, 1, 'stk', basis);
      }
      if (b.ducts) {
        const g = boardGeom(b);
        const len = ductRects(b, g).reduce((s, d) => s + Math.max(d.w, d.h), 0) / 1000;
        add(`kanal:${b.ductMm}`, 'Tavle', `Kabelkanal til tavle ${b.ductMm} mm`, len, 'm', basis);
      }
    }
    for (const r of project.rcdUnits ?? []) {
      add(`rcd:${r.ratingA}:${r.ratingMa}:${r.type}:${r.poles}`, 'Tavle', `Fejlstrømsafbryder ${r.ratingA} A ${r.ratingMa} mA type ${r.type} ${r.poles}-polet`, 1, 'stk', 'fejlstrømsafbryder');
    }
    // Tavlekomponenter (v0.32): SPD, bimålere og omskiftere – med varen fra kataloget, når den er valgt.
    const PART_BASIS = { spd: 'overspændingsbeskyttelse', maaler: 'bimåler', omskifter: 'omskifter' } as const;
    for (const p of project.boardParts ?? []) {
      const ci = resolveItem(C, project, p.catalogId);
      const el = ci?.elNumber?.trim() ?? '';
      const name = ci?.name ?? partMaterialName(p);
      srcCatalogId = ci?.id;
      add(el ? `el:${el}` : ci ? `tk:vare:${ci.id}` : `tk:${p.kind}:${name}`, 'Tavle', name, 1, 'stk', PART_BASIS[p.kind], el);
      srcCatalogId = undefined;
    }
  }
  const overrides = project.materials?.overrides ?? {};
  const items = allItems(C, project);
  const lines: MaterialLine[] = [...acc.values()].map((a) => {
    const o: MaterialLineOverride = overrides[a.key] ?? {};
    // Varen i kataloget: til tavle, kabler, smarthome og føringsveje via linjens nøgle; ellers via EL-nr.
    const viaDevice = a.catIds.size === 1 ? items.find((x) => x.id === [...a.catIds][0]) : undefined;
    const it = itemForKey(items, a.key) ?? viaDevice ?? (a.elNumber ? items.find((x) => x.elNumber === a.elNumber) : undefined);
    const ci: Partial<CatalogItem> = it && itemForKey(items, a.key) ? it : {};
    // Prisen: varen via nøglen, ellers symbolernes vare (én vare, ikke et sæt – sættets dele har egne linjer)
    const pi: Partial<CatalogItem> = ci.id ? ci : viaDevice && !viaDevice.parts?.length && !a.uncat ? viaDevice : {};
    const quantity = a.unit === 'm' ? Math.ceil(a.quantity) : a.quantity;
    const basis = [...a.basis.entries()]
      .map(([k, n]) =>
        a.key.startsWith('ledning:') ? `${n} ${n === 1 ? 'leder' : 'ledere'} i ${k.replace('tavle: ', '')}` : a.key.startsWith('kabel:') ? `${n} ${n === 1 ? 'kabel' : 'kabler'}` : `${n} × ${k}`,
      )
      .join(', ');
    const elNumber = o.elNumber ?? ci.elNumber ?? a.elNumber;
    const quotes = o.price === undefined && !elNumber.trim() && pi.quotes && Object.keys(pi.quotes).length ? pi.quotes : undefined;
    return {
      key: a.key,
      category: a.category,
      elNumber,
      name: o.name ?? ci.name ?? a.name,
      quantity,
      unit: a.unit,
      basis,
      hidden: !!o.hidden,
      edited: o.elNumber !== undefined || o.name !== undefined,
      ...(o.local ? { local: true } : {}),
      supplier: o.supplier ?? pi.supplier,
      manualPrice: o.price ?? pi.price,
      ...(quotes ? { quotes, quoteItemId: pi.id } : {}),
      links: o.links ?? ci.links,
      ean: o.ean ?? ci.ean,
      refs: a.refs,
      ...(it ? { catalogId: it.id } : {}),
    };
  });
  if (!sheetId) {
    for (const e of project.materials?.extra ?? []) lines.push(extraLine(e));
  }
  const order = (c: MaterialCategory) => MATERIAL_CATEGORIES.indexOf(c);
  return lines.sort((a, b) => order(a.category) - order(b.category) || a.name.localeCompare(b.name, 'da'));
}

function extraLine(e: ExtraMaterial): MaterialLine {
  return {
    key: `extra:${e.id}`,
    category: 'Andet',
    elNumber: e.elNumber,
    name: e.name,
    quantity: e.quantity,
    unit: e.unit,
    basis: 'tilføjet i hånden',
    hidden: false,
    extraId: e.id,
    edited: false,
    supplier: e.supplier,
    manualPrice: e.price,
    links: e.links,
    ean: e.ean,
    refs: [],
  };
}

/** CSV til regneark og grossisternes hurtigbestilling (semikolon, dansk Excel). Med priser, hvis de gives. */
export function materialsCsv(lines: MaterialLine[], prices?: Map<string, { supplier: string; unitPrice: number | null; amount: number | null }>): string {
  const q = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const n = (v: number | null | undefined) => (v === null || v === undefined ? '' : v.toFixed(2).replace('.', ','));
  const rows = [['EL-nr', 'Betegnelse', 'Antal', 'Enhed', 'Kategori', ...(prices ? ['Grossist', 'Stykpris ekskl. moms', 'Beløb ekskl. moms'] : [])]];
  for (const l of lines)
    if (!l.hidden) {
      const p = prices?.get(l.key);
      rows.push([l.elNumber, l.name, String(l.quantity).replace('.', ','), l.unit, l.category, ...(prices ? [p?.supplier ?? '', n(p?.unitPrice), n(p?.amount)] : [])]);
    }
  return '﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n') + '\r\n';
}
