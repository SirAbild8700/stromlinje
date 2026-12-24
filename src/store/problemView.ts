/**
 * Fejl og advarsler på tegningen (v0.37): vis mærkerne, og er listen foldet ud. Valget huskes på computeren (kun en
 * bekvemmelighed – virker også uden).
 */
export interface ProblemView {
  /** Mærker på symboler og kabler (og listen). */
  on: boolean;
  /** Listen "Problemer på dette ark" er foldet ud; ellers vises kun tallene. */
  list: boolean;
}

export const DEFAULT_PROBLEM_VIEW: ProblemView = { on: true, list: true };

const KEY = 'stromlinje.fejl.v1';

export function readProblemView(raw?: string | null): ProblemView {
  try {
    const v = JSON.parse((raw !== undefined ? raw : localStorage.getItem(KEY)) ?? '{}');
    return { on: typeof v?.on === 'boolean' ? v.on : true, list: typeof v?.list === 'boolean' ? v.list : true };
  } catch {
    return DEFAULT_PROBLEM_VIEW;
  }
}

export function saveProblemView(v: ProblemView) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* ikke vigtigt */
  }
}
