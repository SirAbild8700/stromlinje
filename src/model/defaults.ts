import { CABLE_PRESETS, GROUP_COLORS, ROUTING_DEFAULT_FASTENING, ROUTING_DEFAULT_METHOD } from './catalog';
import { newId } from './ids';
import type { Cable, DcSupply, Group, Point, Project, ProjectSettings, Sheet } from './types';
import { PROJECT_FORMAT_VERSION } from './types';

export function defaultSettings(): ProjectSettings {
  return {
    symbolSizeMm: 300,
    textSizeMm: 200,
    ceilingHeightMm: 2500,
    verticalAllowancePerEndMm: 1000,
    wastePercent: 10,
    gridMm: 100,
    supply: { system: 'TN-C-S', voltageV: 230, phases: 3 },
    building: { installation: 'ny', kind: 'enfamiliehus' },
  };
}

export function newSheet(name: string): Sheet {
  return {
    id: newId('sheet'),
    name,
    walls: [],
    openings: [],
    rooms: [],
    devices: [],
    cables: [],
    texts: [],
    dimensions: [],
  };
}

export function newProject(name = 'Nyt projekt'): Project {
  const now = new Date().toISOString();
  return {
    format: 'stromlinje-project',
    formatVersion: PROJECT_FORMAT_VERSION,
    id: newId('proj'),
    name,
    createdAt: now,
    modifiedAt: now,
    settings: defaultSettings(),
    sheets: [newSheet('Stueetage')],
    groups: [],
    rcdUnits: [],
    dcSupplies: [],
    boards: [],
    materials: { overrides: {}, extra: [] },
    checklist: {},
    ruleOverrides: {},
  };
}

export function newGroup(existing: Group[]): Group {
  const used = new Set(existing.map((g) => g.number));
  let n = existing.length + 1;
  while (used.has(String(n))) n++;
  return {
    id: newId('grp'),
    number: String(n),
    name: `Gruppe ${n}`,
    color: GROUP_COLORS[(n - 1) % GROUP_COLORS.length],
    protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 },
    rcd: { present: true, ratingMa: 30, type: 'A' },
    phase: 'L1',
  };
}

const DC_COLORS = ['#7b3fb3', '#0f8b7d', '#b4531f', '#3355aa', '#a03070'];

export function newDcSupply(existing: DcSupply[]): DcSupply {
  const used = new Set(existing.map((s) => s.name));
  let n = existing.length + 1;
  while (used.has(`PSU${n}`)) n++;
  return { id: newId('psu'), name: `PSU${n}`, outputV: 24, ratedA: 2.5, color: DC_COLORS[(n - 1) % DC_COLORS.length], system: 'SELV', efficiency: 0.88 };
}

export function newCable(points: Point[], presetId = 'pvik-3g1.5'): Cable {
  const preset = CABLE_PRESETS.find((p) => p.id === presetId) ?? CABLE_PRESETS[0];
  const routing = 'skjult i væg' as const;
  return {
    id: newId('cab'),
    points,
    spec: { ...preset.spec },
    routing,
    installMethod: ROUTING_DEFAULT_METHOD[routing],
    fastening: { method: ROUTING_DEFAULT_FASTENING[routing] },
    label: '',
  };
}
