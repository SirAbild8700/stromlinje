/** Materialeliste udledt af tegningen og tavlen. */
import { cableLength } from '../model/cable';
import { hasAssembly, ROLE_LABEL } from '../assembly/catalog';
import { KIND_LABEL } from '../board/catalog';
import { boardGeom, ductRects, routeAll } from '../board/layout';
import { cableSpecLabel } from '../model/catalog';
import type { SupplierKey, ExtraMaterial, MaterialLineOverride, Project } from '../model/types';
import { getSymbol } from '../symbols/library';
import { getProduct } from '../smart/catalog';

export type MaterialCategory = 'Materiel' | 'Smarthome' | 'Lavvolt og styring' | 'Kabler' | 'Fastgørelse' | 'Tavle' | 'Andet';
export const MATERIAL_CATEGORIES: MaterialCategory[] = ['Materiel', 'Smarthome', 'Lavvolt og styring', 'Kabler', 'Fastgørelse', 'Tavle', 'Andet'];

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
  /** Låst grossist (fase 4). */
  supplier?: SupplierKey;
  /** Pris i hånden, når linjen ikke har EL-nr. (kun i projektet). */
  manualPrice?: number;
  /** Direkte varelinks og EAN gemt på linjen (linjer uden EL-nr.). */
  links?: Partial<Record<SupplierKey, string>>;
  ean?: string;
}

interface Acc {
  key: string;
  category: MaterialCategory;
  elNumber: string;
  name: string;
  quantity: number;
  unit: string;
  basis: Map<string, number>;
}

const CLIP_METHODS = new Set(['kabelclips', 'sømclips', 'kabelbøjle', 'kabelbinder']);

const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export function buildMaterials(project: Project, sheetId: string | null = null): MaterialLine[] {
  const acc = new Map<string, Acc>();
  const add = (key: string, category: MaterialCategory, name: string, qty: number, unit: string, basisLabel: string, elNumber = '') => {
    let a = acc.get(key);
    if (!a) {
      a = { key, category, elNumber, name, quantity: 0, unit, basis: new Map() };
      acc.set(key, a);
    }
    a.quantity += qty;
    a.basis.set(basisLabel, (a.basis.get(basisLabel) ?? 0) + 1);
  };
  const sheets = project.sheets.filter((s) => !sheetId || s.id === sheetId);
  for (const sheet of sheets) {
    for (const d of sheet.devices) {
      const sym = getSymbol(d.symbolId);
      if (sym.noMaterial) continue;
      // Komponenter med dele: indsats, tangent, ramme og underlag som hver sin linje.
      if (d.assembly && hasAssembly(d.symbolId)) {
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
        const p = getProduct(m.productId);
        add(`smart:${p.id}`, 'Smarthome', p.name, 1, 'stk', p.mount === 'din' ? 'i tavlen' : `i ${getSymbol(d.symbolId).name.toLowerCase()}`);
      }
    for (const c of sheet.cables) {
      const label = cableSpecLabel(c.spec);
      const len = cableLength(c, project.settings, sheet).totalMm / 1000;
      add(`kabel:${label}:${c.spec.conductor}`, 'Kabler', label, len, 'm', 'kabel');
      const f = c.fastening;
      if (CLIP_METHODS.has(f.method) && (f.horizontalSpacingMm || f.verticalSpacingMm)) {
        const l = cableLength(c, project.settings, sheet);
        let n = 0;
        if (f.horizontalSpacingMm) n += Math.ceil(l.planMm / f.horizontalSpacingMm) + 1;
        if (f.verticalSpacingMm) n += Math.ceil(l.verticalMm / f.verticalSpacingMm);
        else if (f.horizontalSpacingMm) n += Math.ceil(l.verticalMm / f.horizontalSpacingMm);
        add(`fast:${f.method}:${label}`, 'Fastgørelse', `${f.method[0].toUpperCase()}${f.method.slice(1)} til ${label}`, n, 'stk', 'kabel');
      }
    }
  }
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
        if (it.groupId || it.rcdUnitId || it.dcSupplyId || it.smart) continue;
        const name =
          it.kind === 'hovedafbryder'
            ? `Hovedafbryder ${it.poles}-polet${it.ratingA ? ` ${it.ratingA} A` : ''}`
            : it.kind === 'n-skinne' || it.kind === 'pe-skinne'
              ? `${KIND_LABEL[it.kind]} til DIN-skinne, ${it.poles} klemmer`
              : it.label || KIND_LABEL[it.kind];
        if (it.kind === 'mcb' || it.kind === 'rcbo' || it.kind === 'rcd') continue; // kommer fra grupperne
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
  }
  const overrides = project.materials?.overrides ?? {};
  const lines: MaterialLine[] = [...acc.values()].map((a) => {
    const o: MaterialLineOverride = overrides[a.key] ?? {};
    const quantity = a.unit === 'm' ? Math.ceil(a.quantity) : a.quantity;
    const basis = [...a.basis.entries()]
      .map(([k, n]) =>
        a.key.startsWith('ledning:') ? `${n} ${n === 1 ? 'leder' : 'ledere'} i ${k.replace('tavle: ', '')}` : a.key.startsWith('kabel:') ? `${n} ${n === 1 ? 'kabel' : 'kabler'}` : `${n} × ${k}`,
      )
      .join(', ');
    return {
      key: a.key,
      category: a.category,
      elNumber: o.elNumber ?? a.elNumber,
      name: o.name ?? a.name,
      quantity,
      unit: a.unit,
      basis,
      hidden: !!o.hidden,
      edited: o.elNumber !== undefined || o.name !== undefined,
      supplier: o.supplier,
      manualPrice: o.price,
      links: o.links,
      ean: o.ean,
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
