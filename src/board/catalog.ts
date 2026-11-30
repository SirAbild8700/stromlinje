/** Komponenter i tavledesigneren: bredder (moduler á 17,5 mm), poler og navne. Bredderne er vejledende. */
import type { BoardItem, BoardItemKind, BoardWireKind, Group, Project } from '../model/types';
import { getProduct } from '../smart/catalog';

export const MODULE_MM = 17.5;

export const KIND_LABEL: Record<BoardItemKind, string> = {
  hovedafbryder: 'Hovedafbryder',
  mcb: 'Automatsikring',
  rcbo: 'Kombiafbryder (RCBO)',
  rcd: 'Fejlstrømsafbryder',
  psu: 'Strømforsyning',
  smart: 'Smarthome-modul',
  stik: 'Stikkontakt til DIN-skinne',
  overspænding: 'Overspændingsbeskyttelse',
  klemme: 'Klemrække',
  'n-skinne': 'Nulskinne',
  'pe-skinne': 'Jordskinne',
  blind: 'Blindmodul',
  andet: 'Andet',
};

/** Komponenter, der kan tilføjes i hånden (bredde, poler). */
export const MANUAL_KINDS: { kind: BoardItemKind; width: number; poles: number }[] = [
  { kind: 'hovedafbryder', width: 4, poles: 4 },
  { kind: 'mcb', width: 1, poles: 1 },
  { kind: 'rcbo', width: 1, poles: 2 },
  { kind: 'rcd', width: 4, poles: 4 },
  { kind: 'stik', width: 3, poles: 2 },
  { kind: 'overspænding', width: 4, poles: 4 },
  { kind: 'klemme', width: 1, poles: 1 },
  { kind: 'n-skinne', width: 2, poles: 4 },
  { kind: 'pe-skinne', width: 2, poles: 4 },
  { kind: 'blind', width: 1, poles: 0 },
  { kind: 'andet', width: 2, poles: 2 },
];

/** Vejledende bredder for Shelly Pro-moduler (moduler). */
const SMART_WIDTH: Record<string, number> = {
  'shelly-pro-1pm': 1,
  'shelly-pro-2pm': 2,
  'shelly-pro-3': 3,
  'shelly-pro-4pm': 2,
  'shelly-pro-dimmer-1pm': 2,
  'shelly-pro-dimmer-2pm': 2,
  'shelly-pro-3em': 3,
  'shelly-pro-em-50': 1,
  'shelly-em-gen3': 1,
};
export const smartWidth = (productId: string) => SMART_WIDTH[productId] ?? 2;

/** Strømforsyningens bredde ud fra effekten (typiske DIN-forsyninger). */
export function psuWidth(watt: number): number {
  if (watt <= 15) return 1;
  if (watt <= 30) return 2;
  if (watt <= 60) return 3;
  if (watt <= 100) return 4;
  return 6;
}

/** Pol-funktion: hvilken leder sidder på klemmen. */
export function poleKind(item: BoardItem, side: 'top' | 'bottom', pole: number, phase?: string): BoardWireKind {
  if (item.kind === 'n-skinne') return 'N';
  if (item.kind === 'pe-skinne') return 'PE';
  if (item.kind === 'psu') return side === 'bottom' ? (pole === 0 ? 'DC+' : 'DC-') : pole === 0 ? 'L' : 'N';
  if (item.kind === 'smart' || item.kind === 'klemme' || item.kind === 'andet' || item.kind === 'blind') return 'L';
  const p = item.poles;
  // Enheder med nul har N på sidste pol (2-polet: L+N, 4-polet: L1 L2 L3 N).
  const hasN = item.kind === 'rcd' || item.kind === 'rcbo' || item.kind === 'hovedafbryder' || item.kind === 'stik' || item.kind === 'overspænding';
  if (hasN && pole === p - 1 && p >= 2) return 'N';
  if (p >= 3) return (['L1', 'L2', 'L3'] as const)[Math.min(pole, 2)];
  if (phase === 'L1' || phase === 'L2' || phase === 'L3') return phase;
  return 'L';
}

export const WIRE_COLORS: Record<BoardWireKind, string> = {
  L: '#7a4a1e',
  L1: '#7a4a1e',
  L2: '#1d1d1d',
  L3: '#8a8d91',
  N: '#1f5fbf',
  PE: '#2e9b3a',
  'DC+': '#c62828',
  'DC-': '#24292f',
  styring: '#e07b00',
};

export const WIRE_KIND_LABEL: Record<BoardWireKind, string> = {
  L: 'Fase (L)',
  L1: 'L1',
  L2: 'L2',
  L3: 'L3',
  N: 'Nul (N)',
  PE: 'Jord (PE)',
  'DC+': 'DC +',
  'DC-': 'DC −',
  styring: 'Styring/signal',
};

/** Tegnet bredde af en leder (mm): kobber + isolation. */
export const wireWidthMm = (cs: number) => 2 * Math.sqrt(Math.max(cs, 0.1) / Math.PI) + 1.6;

export const groupPoles = (g: Group) => Math.max(1, g.protection.poles || 1);

/** Navn på komponenten, som det vises i tavlen (følger projektet for koblede komponenter). */
export function itemLabel(item: BoardItem, project: Project): string {
  if (item.groupId) {
    const g = project.groups.find((x) => x.id === item.groupId);
    if (g) {
      const p = g.protection;
      if (item.kind === 'rcd') return `RCD ${g.rcd.ratingMa}mA`;
      return `${g.number} ${p.type === 'smeltesikring' ? `${p.ratingA}A` : `${p.curve}${p.ratingA}`}`;
    }
  }
  if (item.rcdUnitId) {
    const u = project.rcdUnits?.find((x) => x.id === item.rcdUnitId);
    if (u) return `${u.name} ${u.ratingA}A ${u.ratingMa}mA`;
  }
  if (item.dcSupplyId) {
    const s = project.dcSupplies?.find((x) => x.id === item.dcSupplyId);
    if (s) return `${s.name} ${s.outputV}V`;
  }
  if (item.smart) {
    const d = project.sheets.flatMap((s) => s.devices).find((x) => x.id === item.smart!.deviceId);
    const m = d?.smart?.find((x) => x.id === item.smart!.moduleId);
    if (m) return m.name || getProduct(m.productId).name.replace('Shelly ', '');
  }
  return item.label || KIND_LABEL[item.kind];
}
