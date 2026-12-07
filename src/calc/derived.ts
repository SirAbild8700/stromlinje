/**
 * Regeltjek og materialeliste, regnet én gang pr. projektversion og delt af siderne, tallene ved fanerne, filteret og
 * gem (v0.27). Bygger på cachen i `cache.ts`; resultatet genbruges, så længe projektet, tabellerne, varekataloget,
 * standardsættene og smarthome-rettelserne er de samme objekter.
 */
import { useKits } from '../assembly/catalog';
import type { Catalog } from '../catalog/catalog';
import { currentCatalog } from '../catalog/store';
import type { Project } from '../model/types';
import { useSmartProducts } from '../smart/catalog';
import { memo, stageProject } from './cache';
import { buildMaterials, type MaterialLine } from './materials';
import { runRules, type RuleRun } from './rules';
import { currentTables, type Tables } from './tables';

const shared = () => [useSmartProducts.getState().overrides, useKits.getState().kits] as const;

/** Alle regler i regeltjekket med fund. */
export function rulesFor(project: Project, T: Tables = currentTables(), C: Catalog = currentCatalog()): RuleRun[] {
  return memo(project, 'rules', [T, C, ...shared()], () => runRules(project, T));
}

/** Materialelistens udsnit: '' / null = hele projektet, et ark-id, eller `stageScope(etape)` for én etape (v0.28). */
export function materialsFor(project: Project, scope: string | null = null, T: Tables = currentTables(), C: Catalog = currentCatalog()): MaterialLine[] {
  return memo(project, 'materials:' + (scope ?? ''), [T, C, ...shared()], () =>
    scope?.startsWith(STAGE_SCOPE) ? buildMaterials(stageProject(project, scope.slice(STAGE_SCOPE.length)), null, T, C) : buildMaterials(project, scope || null, T, C),
  );
}

/** Udsnit for én etape i `materialsFor` ('faelles' = det fælles). */
export const STAGE_SCOPE = 'etape:';
export const stageScope = (stageId: string) => STAGE_SCOPE + stageId;
