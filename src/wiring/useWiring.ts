import { useMemo } from 'react';
import type { Sheet } from '../model/types';
import { findSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { planWiring, type WiringPlan } from './auto';
import { simulate, type SimResult } from './simulate';

const planCache = new WeakMap<object, Map<string, WiringPlan>>();

/** Forbindelsesplanen for et ark (gemmes pr. projekt-version). */
export function wiringPlanFor(project: ReturnType<typeof useProject.getState>['project'], sheet: Sheet): WiringPlan {
  let m = planCache.get(project);
  if (!m) planCache.set(project, (m = new Map()));
  let p = m.get(sheet.id);
  if (!p) m.set(sheet.id, (p = planWiring(project, sheet)));
  return p;
}

export function useWiringPlan(sheetId?: string | null): { sheet: Sheet | undefined; plan: WiringPlan | null } {
  const project = useProject((s) => s.project);
  const active = useEditor((s) => s.activeSheetId);
  const sheet = findSheet(project, sheetId ?? active);
  const plan = useMemo(() => (sheet ? wiringPlanFor(project, sheet) : null), [project, sheet]);
  return { sheet, plan };
}

/** Simuleringen af arket med editorens afbryderstillinger (null, når simuleringen er slået fra og `always` ikke er sat). */
export function useSimulation(sheetId?: string | null, always = false): { sheet: Sheet | undefined; plan: WiringPlan | null; sim: SimResult | null } {
  const project = useProject((s) => s.project);
  const simState = useEditor((s) => s.sim);
  const { sheet, plan } = useWiringPlan(sheetId);
  const sim = useMemo(
    () => (sheet && plan && (simState.on || always) ? simulate(project, sheet, plan, { switches: simState.on ? simState.switches : {}, mcbOff: simState.on ? simState.mcbOff : [] }) : null),
    [project, sheet, plan, simState, always],
  );
  return { sheet, plan, sim };
}

/** Skift en afbryders stilling (krone: 0 → 1 → 3 → 2 → 0). */
export function toggleSwitch(id: string, krone = false) {
  const ed = useEditor.getState();
  const cur = ed.sim.switches[id] ?? 0;
  const next = krone ? ({ 0: 1, 1: 3, 3: 2, 2: 0 } as Record<number, number>)[cur] ?? 0 : cur ? 0 : 1;
  ed.set({ sim: { ...ed.sim, switches: { ...ed.sim.switches, [id]: next } } });
}

export function toggleMcb(groupId: string) {
  const ed = useEditor.getState();
  const off = ed.sim.mcbOff.includes(groupId) ? ed.sim.mcbOff.filter((x) => x !== groupId) : [...ed.sim.mcbOff, groupId];
  ed.set({ sim: { ...ed.sim, mcbOff: off } });
}
