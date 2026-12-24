/** Fortryd og Gentag på alle sider (v0.36): hvad der blev ændret, og hvor de ikke giver mening. */
import type { Project, Sheet } from '../model/types';
import type { Section } from '../store/editorStore';

/** Her rettes data, der ligger på computeren og ikke i projektet – de er ikke med i Fortryd. */
const NO_HISTORY: ReadonlySet<Section> = new Set<Section>(['katalog', 'priser', 'sammenlign', 'tabeller', 'data']);

export const historyWorksOn = (section: Section): boolean => !NO_HISTORY.has(section);

const SHEET_PARTS: [keyof Sheet, string][] = [
  ['devices', 'symboler'],
  ['cables', 'kabler'],
  ['walls', 'vægge'],
  ['openings', 'døre og vinduer'],
  ['rooms', 'rum'],
  ['furniture', 'inventar'],
  ['roof', 'tag'],
  ['texts', 'tekster'],
  ['dimensions', 'mål'],
  ['underlay', 'plantegning'],
];

const PROJECT_PARTS: [keyof Project, string][] = [
  ['groups', 'grupper'],
  ['rcdUnits', 'fejlstrømsafbrydere'],
  ['boardParts', 'tavlekomponenter'],
  ['boards', 'tavledesign'],
  ['dcSupplies', 'lavvolt-forsyninger'],
  ['materials', 'materialelisten'],
  ['checklist', 'tjeklisten'],
  ['ruleOverrides', 'regler'],
  ['verifications', 'måleskema'],
  ['stages', 'etaper'],
  ['quote', 'tilbud'],
  ['guide', 'brugervejledning'],
  ['settings', 'projektets indstillinger'],
];

const joinDa = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} og ${xs[xs.length - 1]}`);

/** Hvad er forskelligt mellem to udgaver af projektet, fx "symboler og kabler på Stueetage". Tom, når intet kendt er ændret. */
export function changedText(a: Project, b: Project): string {
  const drawn = new Set<string>();
  const sheets: string[] = [];
  let sheetList = a.sheets.length !== b.sheets.length;
  for (const s of b.sheets) {
    const old = a.sheets.find((x) => x.id === s.id);
    if (!old) {
      sheetList = true;
      continue;
    }
    if (old === s) continue;
    const parts = SHEET_PARTS.filter(([k]) => old[k] !== s[k]).map(([, name]) => name);
    if (old.name !== s.name) sheetList = true;
    if (!parts.length) continue;
    for (const p of parts) drawn.add(p);
    sheets.push(s.name);
  }
  const where = drawn.size && b.sheets.length > 1 && sheets.length === 1 ? ` på ${sheets[0]}` : '';
  const other = PROJECT_PARTS.filter(([k]) => a[k] !== b[k]).map(([, name]) => name);
  if (sheetList) other.unshift('ark');
  const list = SHEET_PARTS.map(([, n]) => n).filter((n) => drawn.has(n));
  if (!other.length) return list.length ? joinDa(list) + where : '';
  return joinDa(where ? [joinDa(list) + where, ...other] : [...list, ...other]);
}
