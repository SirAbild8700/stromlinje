/**
 * Trinvise ændringer af projektfilen (v0.27). Hver gang formatet ændres, så ældre filer skal laves om, tilføjes et
 * trin her og `PROJECT_FORMAT_VERSION` tælles én op. Trinnene køres i rækkefølge fra filens version, når et projekt
 * åbnes, og hvert trin kan give linjer til en oversigt.
 *
 * Små tilføjelser (nye valgfrie felter) kræver ikke et trin – de udfyldes af `parseProject`.
 */
import { mergeAllCombos } from '../assembly/convert';
import type { Project } from '../model/types';

export interface MigrationNote {
  title: string;
  lines: string[];
  /** Kort forklaring efter listen. */
  after?: string;
}

interface Migration {
  /** Versionen, trinnet laver filen om til. */
  to: number;
  run: (p: Project) => MigrationNote | null;
}

export const MIGRATIONS: Migration[] = [
  {
    // v0.26/v0.27: flere funktioner i én ramme er altid ét symbol
    to: 2,
    run: (p) => {
      const lines = mergeAllCombos(p);
      if (!lines.length) return null;
      return {
        title: lines.length === 1 ? 'En fælles ramme er nu ét symbol' : `${lines.length} fælles rammer er nu ét symbol`,
        lines,
        after:
          'Flere funktioner i samme ramme er nu altid ét symbol med en indsats pr. funktion. Kabler, styring, Shelly-indgange og grupper er flyttet med. En indsats kan deles ud igen med "Gør til eget symbol" under Egenskaber → Komponenter.',
      };
    },
  },
];

/** Kør trinnene fra version `from`. Ændrer projektet og giver oversigtens afsnit. */
export function migrateProject(p: Project, from: number): MigrationNote[] {
  const notes: MigrationNote[] = [];
  for (const m of MIGRATIONS) {
    if (m.to <= from) continue;
    const n = m.run(p);
    if (n) notes.push(n);
  }
  return notes;
}
