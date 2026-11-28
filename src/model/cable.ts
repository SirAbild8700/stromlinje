import { polylineLength } from './geometry';
import type { Cable, ProjectSettings } from './types';

export interface CableLength {
  /** Længde målt på tegningen (mm). */
  planMm: number;
  /** Lodret tillæg (mm). */
  verticalMm: number;
  /** Spild/reserve (mm). */
  wasteMm: number;
  /** Samlet længde (mm). */
  totalMm: number;
  overridden: boolean;
}

export function cableLength(cable: Cable, settings: ProjectSettings): CableLength {
  const planMm = polylineLength(cable.points);
  if (cable.lengthOverrideM !== undefined && cable.lengthOverrideM !== null && !Number.isNaN(cable.lengthOverrideM)) {
    const totalMm = cable.lengthOverrideM * 1000;
    return { planMm, verticalMm: 0, wasteMm: 0, totalMm, overridden: true };
  }
  const verticalMm = cable.verticalAllowanceMm ?? settings.verticalAllowancePerEndMm * 2;
  const wasteMm = ((planMm + verticalMm) * settings.wastePercent) / 100;
  return { planMm, verticalMm, wasteMm, totalMm: planMm + verticalMm + wasteMm, overridden: false };
}
