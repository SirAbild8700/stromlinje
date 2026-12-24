/** Hvad er udfyldt i de foldede felter? Kun det, der afviger fra det normale, og som er ens for alle de valgte. */
import { ROUTING_DEFAULT_FASTENING, ROUTING_DEFAULT_METHOD } from '../model/catalog';
import { formatNumber } from '../model/geometry';
import type { Cable, Device } from '../model/types';
import { getSymbol } from '../symbols/library';

const shared = <T>(items: T[], one: (x: T) => string[]): string[] => {
  const [first, ...rest] = items.map(one);
  return (first ?? []).filter((x) => rest.every((r) => r.includes(x)));
};

export const filledDeviceFields = (items: Device[]): string[] =>
  shared(items, (d) => {
    const { props: p } = d;
    const sym = getSymbol(d.symbolId);
    const out: string[] = [];
    if (p.quantity !== undefined && p.quantity !== (sym.defaults?.quantity ?? 1)) out.push(`Antal ${p.quantity}`);
    if (p.ipRating) out.push(p.ipRating);
    if (p.typicalPowerW !== undefined) out.push(`Typisk ${formatNumber(p.typicalPowerW, 0)} W`);
    // Symboler på væg drejes af væggen, så dér siger vinklen ikke noget
    if (!sym.wallMounted && d.rotationDeg) out.push(`Drejet ${formatNumber(d.rotationDeg, 0)}°`);
    if (d.mirrored) out.push('Spejlvendt');
    if (p.ratedCurrentA) out.push(`${p.ratedCurrentA} A`);
    if (p.selv) out.push('SELV/PELV');
    if (p.notes) out.push('Noter');
    return out;
  });

export const filledCableFields = (items: Cable[]): string[] =>
  shared(items, (c) => {
    const out: string[] = [];
    if (c.installMethod !== ROUTING_DEFAULT_METHOD[c.routing]) out.push(`Metode ${c.installMethod}`);
    if (c.fastening.method !== ROUTING_DEFAULT_FASTENING[c.routing]) out.push(c.fastening.method);
    if (c.fastening.horizontalSpacingMm !== undefined || c.fastening.verticalSpacingMm !== undefined) out.push('Egen afstand');
    if (c.routeHeightMm !== undefined) out.push(`Højde ${formatNumber(c.routeHeightMm, 0)} mm`);
    if (c.inThermalInsulation) out.push('I isolering');
    if (c.ambientTempC !== undefined) out.push(`${formatNumber(c.ambientTempC, 0)} °C`);
    if (c.groupedCircuits !== undefined) out.push(`${c.groupedCircuits} kredse sammen`);
    if (c.spec.outerDiameterMm !== undefined) out.push(`Ø ${formatNumber(c.spec.outerDiameterMm, 1)} mm`);
    if (c.spec.insulation) out.push(c.spec.insulation === 'XLPE' ? 'PEX' : 'PVC');
    if (c.verticalAllowanceMm !== undefined) out.push('Fast lodret tillæg');
    if (c.lengthOverrideM !== undefined) out.push('Fast længde');
    if (c.label) out.push('Betegnelse');
    if (c.notes) out.push('Noter');
    return out;
  });
