/** Komponenter i tavledesigneren: bredder (moduler á 17,5 mm), poler og navne. Bredderne er vejledende. */
import type { BoardItem, BoardItemKind, BoardPart, BoardPartKind, BoardWireKind, Group, Project } from '../model/types';
import { getProduct } from '../smart/catalog';
import { defAt } from './terminals';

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
  måler: 'Elmåler (bimåler)',
  omskifter: 'Omskifter 1-0-2',
};

/** Tavlekomponenternes type i tavlen. */
export const PART_ITEM_KIND: Record<BoardPartKind, BoardItemKind> = { spd: 'overspænding', maaler: 'måler', omskifter: 'omskifter' };
export const PART_LABEL: Record<BoardPartKind, string> = { spd: 'Overspændingsbeskyttelse (SPD)', maaler: 'Elmåler (bimåler)', omskifter: 'Omskifter 1-0-2' };
export const PART_SHORT: Record<BoardPartKind, string> = { spd: 'SPD', maaler: 'Elmåler', omskifter: 'Omskifter' };
export const PART_PREFIX: Record<BoardPartKind, string> = { spd: 'SPD', maaler: 'M', omskifter: 'Q' };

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

/** Antal poler i tavlen for en tavlekomponent. */
export function partPoles(p: Pick<BoardPart, 'kind' | 'phases' | 'poles'>): number {
  if (p.kind === 'omskifter') return Math.max(1, Math.min(4, Math.round(p.poles ?? 2)));
  return (p.phases ?? 1) === 3 ? 4 : 2;
}

/** Typisk bredde i moduler. */
export function partWidth(p: Pick<BoardPart, 'kind' | 'phases' | 'poles' | 'width'>): number {
  if (p.width) return p.width;
  if (p.kind === 'omskifter') return Math.max(2, partPoles(p));
  return (p.phases ?? 1) === 3 ? 4 : 2;
}

/** Ekstra klemmer i den typiske plan. */
export function partAux(p: Pick<BoardPart, 'kind' | 'signal' | 'output'>): ('meld' | 'S0' | 'Modbus')[] | undefined {
  if (p.kind === 'spd') return p.signal ? ['meld'] : undefined;
  if (p.kind === 'maaler') return p.output === 'S0' || p.output === 'Modbus' ? [p.output] : undefined;
  return undefined;
}

/** Navn til materialelisten (uden vare i kataloget). */
export function partMaterialName(p: BoardPart): string {
  if (p.kind === 'spd') return `Overspændingsbeskyttelse type ${p.spdType ?? '2'}, ${(p.phases ?? 1) === 3 ? '3+1' : '1+1'}${p.signal ? ', med meldekontakt' : ''}`;
  if (p.kind === 'maaler')
    return `Elmåler til DIN-skinne, ${(p.phases ?? 1) === 3 ? '3-faset' : '1-faset'}${p.ratingA ? ` ${p.ratingA} A` : ''}${p.output === 'S0' ? ', S0-udgang' : p.output === 'Modbus' ? ', Modbus' : ''}`;
  return `Omskifter 1-0-2, ${partPoles(p)}-polet${p.ratingA ? ` ${p.ratingA} A` : ''}`;
}

/** Kort betegnelse i tavlen, fx "SPD1 T2" eller "M1 kWh". */
export function partLabel(p: BoardPart): string {
  if (p.kind === 'spd') return `${p.name} T${p.spdType ?? '2'}`;
  if (p.kind === 'maaler') return `${p.name} kWh`;
  return `${p.name} I-0-II`;
}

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

/** Pol-funktion: hvilken leder sidder på klemmen (ud fra klemmeplanen; en fri klemme giver gruppens fase). */
export function poleKind(item: BoardItem, side: 'top' | 'bottom', pole: number, phase?: string): BoardWireKind {
  const fn = defAt(item, side, pole)?.fn;
  const ph = phase === 'L1' || phase === 'L2' || phase === 'L3' ? phase : null;
  if (fn && fn !== 'L') return fn;
  return ph ?? 'L';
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
  if (item.partId) {
    const p = project.boardParts?.find((x) => x.id === item.partId);
    if (p) return partLabel(p);
  }
  if (item.smart) {
    const d = project.sheets.flatMap((s) => s.devices).find((x) => x.id === item.smart!.deviceId);
    const m = d?.smart?.find((x) => x.id === item.smart!.moduleId);
    if (m) return m.name || getProduct(m.productId).name.replace('Shelly ', '');
  }
  return item.label || KIND_LABEL[item.kind];
}
