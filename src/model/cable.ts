import { polylineLength } from './geometry';
import { cableRouteHeight, deviceHeight } from './heights';
import type { Cable, ProjectSettings, Sheet } from './types';

export interface CableLength {
  /** Længde målt på tegningen (mm). */
  planMm: number;
  /** Lodret tillæg (mm). */
  verticalMm: number;
  /** Om det lodrette tillæg er beregnet ud fra højder (føringshøjde og montagehøjder). */
  verticalFromHeights: boolean;
  /** Spild/reserve (mm). */
  wasteMm: number;
  /** Samlet længde (mm). */
  totalMm: number;
  overridden: boolean;
}

/**
 * Lodret længde: fra føringshøjden op/ned til hvert tilsluttet symbols montagehøjde.
 * Ender uden symbol får projektets standardtillæg pr. ende.
 */
export function verticalFromHeights(cable: Cable, settings: ProjectSettings, sheet: Sheet): number {
  const route = cableRouteHeight(cable, settings, sheet);
  let v = 0;
  for (const id of [cable.fromDeviceId, cable.toDeviceId]) {
    const d = id ? sheet.devices.find((x) => x.id === id) : undefined;
    v += d ? Math.abs(route - deviceHeight(d, settings)) : settings.verticalAllowancePerEndMm;
  }
  return v;
}

export function cableLength(cable: Cable, settings: ProjectSettings, sheet?: Sheet): CableLength {
  const planMm = polylineLength(cable.points);
  if (cable.lengthOverrideM !== undefined && cable.lengthOverrideM !== null && !Number.isNaN(cable.lengthOverrideM)) {
    const totalMm = cable.lengthOverrideM * 1000;
    return { planMm, verticalMm: 0, verticalFromHeights: false, wasteMm: 0, totalMm, overridden: true };
  }
  let verticalMm: number;
  let fromHeights = false;
  if (cable.verticalAllowanceMm !== undefined) verticalMm = cable.verticalAllowanceMm;
  else if (sheet) {
    verticalMm = verticalFromHeights(cable, settings, sheet);
    fromHeights = true;
  } else verticalMm = settings.verticalAllowancePerEndMm * 2;
  const wasteMm = ((planMm + verticalMm) * settings.wastePercent) / 100;
  return { planMm, verticalMm, verticalFromHeights: fromHeights, wasteMm, totalMm: planMm + verticalMm + wasteMm, overridden: false };
}
