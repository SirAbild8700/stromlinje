import { defaultSettings } from '../model/defaults';
import { ROOF_DEFAULTS } from '../roof/geometry';
import type { Project } from '../model/types';
import { PROJECT_FORMAT_VERSION } from '../model/types';
import { migrateProject, type MigrationNote } from './migrate';

export function serializeProject(p: Project): string {
  return JSON.stringify(p);
}

export class ProjectFileError extends Error {}

/** Et åbnet projekt og hvad der er lavet om (fra en ældre fil). */
export interface ParsedProject {
  project: Project;
  /** Filens formatversion før åbning. */
  from: number;
  /** Programversionen, filen blev gemt med (mangler i filer fra før v0.27). */
  savedWith: string | null;
  /** Oversigt over, hvad der er lavet om. */
  notes: MigrationNote[];
}

/** Læs og valider et projekt; udfyld manglende felter fra ældre versioner. */
export function parseProject(text: string): Project {
  return parseProjectFile(text).project;
}

/** Som `parseProject`, men fortæller også, om filen var i et ældre format, og hvad der er lavet om. */
export function parseProjectFile(text: string): ParsedProject {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectFileError('Filen er ikke et gyldigt Strømlinje-projekt (kunne ikke læses).');
  }
  if (!data || data.format !== 'stromlinje-project') {
    throw new ProjectFileError('Filen er ikke et Strømlinje-projekt.');
  }
  if (typeof data.formatVersion !== 'number' || data.formatVersion > PROJECT_FORMAT_VERSION) {
    const by = typeof data.savedWith === 'string' ? ` (${data.savedWith})` : '';
    throw new ProjectFileError(`Projektet er gemt med en nyere version af Strømlinje${by}. Opdater programmet for at åbne det.`);
  }
  const from: number = data.formatVersion;
  const savedWith: string | null = typeof data.savedWith === 'string' ? data.savedWith : null;
  const def = defaultSettings();
  const p: Project = {
    ...data,
    settings: {
      ...def,
      ...(data.settings ?? {}),
      supply: { ...def.supply, ...(data.settings?.supply ?? {}) },
      building: { ...def.building!, ...(data.settings?.building ?? {}) },
    },
    checklist: data.checklist && typeof data.checklist === 'object' ? data.checklist : {},
    ruleOverrides: data.ruleOverrides && typeof data.ruleOverrides === 'object' ? data.ruleOverrides : {},
    groups: Array.isArray(data.groups) ? data.groups : [],
    rcdUnits: Array.isArray(data.rcdUnits) ? data.rcdUnits : [],
    dcSupplies: Array.isArray(data.dcSupplies) ? data.dcSupplies : [],
    boards: Array.isArray(data.boards) ? data.boards : [],
    materials: {
      overrides: data.materials?.overrides && typeof data.materials.overrides === 'object' ? data.materials.overrides : {},
      extra: Array.isArray(data.materials?.extra) ? data.materials.extra : [],
    },
    sheets: (Array.isArray(data.sheets) ? data.sheets : []).map((s: any) => {
      const sheet = {
        walls: [],
        openings: [],
        rooms: [],
        devices: [],
        cables: [],
        texts: [],
        dimensions: [],
        ...s,
      };
      // Rumplan (v0.6): skal have lister; ellers fjernes den.
      if (sheet.plan) {
        const pl = sheet.plan;
        if (!pl || typeof pl !== 'object' || !Array.isArray(pl.rooms)) delete sheet.plan;
        else {
          pl.links = Array.isArray(pl.links) ? pl.links : [];
          pl.wallIds = Array.isArray(pl.wallIds) ? pl.wallIds : [];
          pl.origin = pl.origin && typeof pl.origin.x === 'number' ? pl.origin : { x: 0, y: 0 };
          pl.interiorMm = typeof pl.interiorMm === 'number' ? pl.interiorMm : 110;
          pl.exteriorMm = typeof pl.exteriorMm === 'number' ? pl.exteriorMm : 350;
          pl.rectangular = pl.rectangular !== false;
        }
      }
      // Tag (v0.12): manglende mål udfyldes med standardværdier.
      if (sheet.roof) {
        if (typeof sheet.roof !== 'object' || sheet.roof.kind !== 'saddeltag') delete sheet.roof;
        else {
          const r = { ...ROOF_DEFAULTS, ...sheet.roof };
          for (const k of Object.keys(ROOF_DEFAULTS) as (keyof typeof ROOF_DEFAULTS)[])
            if (typeof r[k] !== typeof ROOF_DEFAULTS[k]) (r as any)[k] = ROOF_DEFAULTS[k];
          sheet.roof = r;
        }
      }
      // Inventar (v0.15): rækker skal have moduler.
      if (sheet.furniture !== undefined) {
        sheet.furniture = (Array.isArray(sheet.furniture) ? sheet.furniture : []).filter(
          (f: any) => f && typeof f.x === 'number' && typeof f.y === 'number' && Array.isArray(f.modules) && f.modules.length > 0,
        );
        for (const f of sheet.furniture) {
          f.modules = f.modules.filter((m: any) => m && typeof m.widthMm === 'number' && m.widthMm > 0);
          if (f.side !== 1 && f.side !== -1) f.side = 1;
        }
      }
      // Komponenternes dele (v0.11): skal have en liste af dele; ellers fjernes de.
      sheet.devices = (Array.isArray(sheet.devices) ? sheet.devices : []).map((d: any) => {
        if (d?.assembly && (typeof d.assembly !== 'object' || !Array.isArray(d.assembly.parts))) {
          const { assembly: _drop, ...rest } = d;
          return rest;
        }
        if (d?.assembly) d.assembly.parts = d.assembly.parts.filter((x: any) => x && typeof x.role === 'string' && typeof x.name === 'string');
        return d;
      });
      return sheet;
    }),
  };
  if (p.sheets.length === 0) throw new ProjectFileError('Projektet indeholder ingen ark.');
  const notes = from < PROJECT_FORMAT_VERSION ? migrateProject(p, from) : [];
  p.formatVersion = PROJECT_FORMAT_VERSION;
  return { project: p, from, savedWith, notes };
}
