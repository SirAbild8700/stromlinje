/**
 * Fra v0.26 er flere funktioner i én ramme altid ét symbol. Ældre projekter kan have "fælles rammer" (flere symboler,
 * der deler ramme og dåse); de laves om til ét symbol, når projektet åbnes. Kabler, styring, Shelly-indgange og
 * grupper flyttes med (se `mergeCombo`).
 */
import type { Project } from '../model/types';
import { getSymbol } from '../symbols/library';
import { comboMembers, repairCombos } from './check';
import { mergeCombo } from './merge';

/** Antal fælles rammer i projektet (gamle projekter). */
export function countOldCombos(project: Project): number {
  let n = 0;
  for (const s of project.sheets) n += new Set(s.devices.map((d) => d.assembly?.combo?.id).filter(Boolean)).size;
  return n;
}

/** Laver alle fælles rammer om til ét symbol. Giver en linje pr. ramme til oversigten. */
export function mergeAllCombos(project: Project): string[] {
  const lines: string[] = [];
  const many = project.sheets.length > 1;
  for (const sheet of project.sheets) {
    repairCombos(sheet);
    const ids = [...new Set(sheet.devices.map((d) => d.assembly?.combo?.id).filter((x): x is string => !!x))];
    for (const id of ids) {
      const members = comboMembers(sheet, id);
      const names = members.map((m) => getSymbol(m.symbolId).name.toLowerCase());
      const labels = [...new Set(members.map((m) => m.label.trim()).filter(Boolean))];
      if (!mergeCombo(sheet, id)) continue;
      const text = names.join(' + ');
      lines.push(`${many ? `${sheet.name}: ` : ''}${text.charAt(0).toUpperCase()}${text.slice(1)}${labels.length ? ` (${labels.join(', ')})` : ''}`);
    }
  }
  return lines;
}
