import { useMemo } from 'react';
import { calcAll, type GroupCalc } from '../calc/dimension';
import { calcAllDc, type DcSupplyCalc } from '../calc/dc';
import { tablesFrom, unverifiedTables, useTables } from '../calc/tables';
import { useProject } from '../store/projectStore';

/** Dimensionering af alle grupper, genberegnet når projektet eller tabellerne ændres. */
export function useGroupCalcs(): { calcs: Map<string, GroupCalc>; unverified: number } {
  const project = useProject((s) => s.project);
  const values = useTables((s) => s.values);
  const verified = useTables((s) => s.verified);
  return useMemo(() => {
    const state = { values, verified };
    return { calcs: calcAll(project, tablesFrom(state)), unverified: unverifiedTables(state).length };
  }, [project, values, verified]);
}

/** Beregning af alle lavvolt-forsyninger. */
export function useDcCalcs(): Map<string, DcSupplyCalc> {
  const project = useProject((s) => s.project);
  const values = useTables((s) => s.values);
  const verified = useTables((s) => s.verified);
  return useMemo(() => calcAllDc(project, tablesFrom({ values, verified })), [project, values, verified]);
}
