/**
 * Små tal ved fanerne (v0.24): fejl/advarsler i regeltjekket og linjer uden pris i materialelisten. Regnes lidt efter
 * hver ændring (ikke ved hvert tastetryk), så tegningen ikke bliver langsommere.
 */
import { create } from 'zustand';
import { materialsFor, rulesFor } from '../calc/derived';
import { problemsOf, type Problem } from '../calc/problems';
import { useKits } from '../assembly/catalog';
import { useTables } from '../calc/tables';
import { useCatalog } from '../catalog/store';
import { priceLines, priceTotals } from '../prices/pricing';
import { usePrices } from '../prices/store';
import { useSmartProducts } from '../smart/catalog';
import { useProject } from '../store/projectStore';

export interface Badges {
  ruleErrors: number;
  ruleWarnings: number;
  /** Synlige materialelinjer uden pris. */
  missingPrices: number;
  /** Synlige materialelinjer i alt. */
  materialLines: number;
  /** Regeltjekkets fejl og advarsler, fejl først – mærkerne og listen på tegningen (v0.37). */
  problems: Problem[];
}

export const useBadges = create<Badges>(() => ({ ruleErrors: 0, ruleWarnings: 0, missingPrices: 0, materialLines: 0, problems: [] }));

export function computeBadges(): Badges {
  const project = useProject.getState().project;
  const problems = problemsOf(rulesFor(project));
  const ruleErrors = problems.filter((p) => p.level === 'fejl').length;
  const ruleWarnings = problems.length - ruleErrors;
  const book = usePrices.getState().book;
  const lines = materialsFor(project);
  const totals = priceTotals(priceLines(lines, book), book);
  return { ruleErrors, ruleWarnings, missingPrices: totals.missing, materialLines: lines.filter((l) => !l.hidden).length, problems };
}

let installed = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule(ms = 700) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    try {
      useBadges.setState(computeBadges());
    } catch {
      /* et tal ved en fane må aldrig vælte programmet */
    }
  }, ms);
}

export function installBadges() {
  if (installed) return;
  installed = true;
  useProject.subscribe((s, p) => s.project !== p.project && schedule());
  useTables.subscribe((s, p) => (s.values !== p.values || s.verified !== p.verified) && schedule());
  useCatalog.subscribe((s, p) => s.catalog !== p.catalog && schedule());
  usePrices.subscribe((s, p) => s.book !== p.book && schedule());
  useSmartProducts.subscribe((s, p) => s.overrides !== p.overrides && schedule());
  useKits.subscribe((s, p) => s.kits !== p.kits && schedule());
  schedule(200);
}
