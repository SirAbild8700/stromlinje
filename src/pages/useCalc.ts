import { useMemo } from 'react';
import { dcCalcs, groupCalcs } from '../calc/cache';
import type { GroupCalc } from '../calc/dimension';
import type { DcSupplyCalc } from '../calc/dc';
import { unverifiedTables, useCurrentTables, useTables } from '../calc/tables';
import { useProject } from '../store/projectStore';

/** Dimensionering af alle grupper (fra den fælles cache), genberegnet når projektet eller tabellerne ændres. */
export function useGroupCalcs(): { calcs: Map<string, GroupCalc>; unverified: number } {
  const project = useProject((s) => s.project);
  const values = useTables((s) => s.values);
  const verified = useTables((s) => s.verified);
  const T = useCurrentTables();
  return useMemo(() => ({ calcs: groupCalcs(project, T), unverified: unverifiedTables({ values, verified }).length }), [project, T, values, verified]);
}

/** Beregning af alle lavvolt-forsyninger. */
export function useDcCalcs(): Map<string, DcSupplyCalc> {
  const project = useProject((s) => s.project);
  return dcCalcs(project, useCurrentTables());
}
