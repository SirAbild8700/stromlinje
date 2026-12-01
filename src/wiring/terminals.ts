/**
 * Klemmer pr. symboltype, ledernes standardfarver og Shelly-modulernes klemmer.
 * Klemme-id'er er korte ('L', 'N', 'PE', '1', 'C' …); tavlen har klemmer pr. gruppe ('<gruppe>:L').
 */
import type { Cable, CableCore, CoreColor, Device, Group, Project, SmartModule } from '../model/types';
import { getProduct } from '../smart/catalog';
import { getSymbol } from '../symbols/library';
import { extraUnits, FN_SHORT, unitId } from '../assembly/units';

export type Profile =
  | 'socket'
  | 'socket-noearth'
  | 'socket3'
  | 'appliance'
  | 'appliance3'
  | 'lamp'
  | 'switch1'
  | 'dimmer'
  | 'push'
  | 'pir'
  | 'switch2pol'
  | 'korr'
  | 'kryds'
  | 'krone'
  | 'board'
  | 'box'
  | 'pe';

const PROFILE: Record<string, Profile> = {
  'stik-1': 'socket-noearth',
  'stik-1j': 'socket',
  'stik-2j': 'socket',
  'stik-3j': 'socket',
  'stik-1j-ip44': 'socket',
  'stik-2j-ip44': 'socket',
  'stik-usb': 'socket',
  shaver: 'socket',
  'stik-1j-afb': 'socket',
  'stik-cee': 'socket3',
  komfur: 'appliance3',
  elbil: 'appliance3',
  'afb-1': 'switch1',
  'afb-1-ip44': 'switch1',
  'afb-2': 'switch2pol',
  sikkerhedsafbryder: 'switch2pol',
  'afb-korr': 'korr',
  'afb-kryds': 'kryds',
  'afb-krone': 'krone',
  'afb-dim': 'dimmer',
  'afb-tryk': 'push',
  'afb-pir': 'pir',
  lampe: 'lamp',
  'lampe-vaeg': 'lamp',
  spot: 'lamp',
  'armatur-led': 'lamp',
  'lampe-ude': 'lamp',
  noedlys: 'lamp',
  tavle: 'board',
  'tavle-under': 'board',
  daase: 'box',
  'daase-forgrening': 'box',
  potentialudligning: 'pe',
};

/** Symboler uden for 230 V-forbindelserne (data, antenne, lavvolt, bruser …). */
const EXCLUDED = new Set(['data', 'antenne', 'wifi', 'ringeklokke', 'ringetryk', 'doertelefon', 'bruser', 'maaler']);

export function profileOf(d: Device): Profile | null {
  const p = PROFILE[d.symbolId];
  if (p) return p;
  const sym = getSymbol(d.symbolId);
  if (sym.lowVoltage || EXCLUDED.has(d.symbolId) || sym.noMaterial === true && !sym.defaults?.powerW) return null;
  return 'appliance';
}

export const isSwitchProfile = (p: Profile | null) =>
  p === 'switch1' || p === 'dimmer' || p === 'push' || p === 'pir' || p === 'switch2pol' || p === 'korr' || p === 'kryds' || p === 'krone';
export const isLoadProfile = (p: Profile | null) => p === 'lamp' || p === 'appliance' || p === 'appliance3';
export const isSocketProfile = (p: Profile | null) => p === 'socket' || p === 'socket-noearth' || p === 'socket3';

export interface TerminalDef {
  id: string;
  label: string;
  /** Hvad klemmen normalt skal have. */
  role: 'L' | 'N' | 'PE' | 'ud' | 'ind' | 'fælles' | 'trappe';
  /** Klemmen skal være forbundet (ellers fejl/advarsel). */
  required?: boolean;
  /** Enheden (symbolets id eller '<id>/<uid>' for en ekstra indsats). */
  unit?: string;
}

/** En funktion i et symbol: symbolets egen eller en ekstra indsats med funktion (v0.19). */
export interface Unit {
  /** Symbolets id (hovedenheden) eller '<symbol-id>/<uid>'. */
  id: string;
  device: Device;
  profile: Profile;
  /** Foran klemmernes id: '' for hovedenheden, '<uid>/' for en ekstra indsats. */
  prefix: string;
  uid?: string;
  /** Navn foran klemmerne, når symbolet har flere enheder (ellers tomt). */
  label: string;
}

const PROFILE_SHORT: Partial<Record<Profile, string>> = { ...FN_SHORT, appliance: 'Udtag', lamp: 'Lampe', box: 'Dåse', socket3: 'Stik' };

/** Symbolets enheder: dets egen funktion + indsatser med funktion. */
export function unitsOf(d: Device): Unit[] {
  const extra = extraUnits(d);
  const out: Unit[] = [];
  const p = profileOf(d);
  if (p) out.push({ id: d.id, device: d, profile: p, prefix: '', label: extra.length ? (PROFILE_SHORT[p] ?? getSymbol(d.symbolId).name) : '' });
  for (const u of extra) out.push({ id: unitId(d.id, u.uid), device: d, profile: u.fn, prefix: `${u.uid}/`, uid: u.uid, label: FN_SHORT[u.fn] });
  return out;
}

const T = (id: string, label: string, role: TerminalDef['role'], required = true): TerminalDef => ({ id, label, role, required });

/** Grupper, tavlen har klemmer til (alle projektets grupper). */
export function boardPhases(g: Group): string[] {
  if (g.phase === '3-faset') return ['L1', 'L2', 'L3'];
  if (g.phase === '2-faset') return ['L1', 'L2'];
  return ['L'];
}

/** Alle klemmer i symbolet (alle enheder). */
export function deviceTerminals(d: Device, project: Project): TerminalDef[] {
  return unitsOf(d).flatMap((u) =>
    profileTerminals(u.profile, project).map((t) => ({ ...t, id: u.prefix + t.id, label: u.label ? `${u.label}: ${t.label}` : t.label, unit: u.id })),
  );
}

/** Klemmerne for én funktion. */
export function profileTerminals(profile: Profile | null, project: Project): TerminalDef[] {
  switch (profile) {
    case 'socket':
    case 'appliance':
    case 'lamp':
      return [T('L', 'L (fase)', 'L'), T('N', 'N (nul)', 'N'), T('PE', 'PE (jord)', 'PE')];
    case 'socket-noearth':
      return [T('L', 'L (fase)', 'L'), T('N', 'N (nul)', 'N')];
    case 'socket3':
    case 'appliance3':
      return [T('L1', 'L1', 'L'), T('L2', 'L2', 'L'), T('L3', 'L3', 'L'), T('N', 'N (nul)', 'N'), T('PE', 'PE (jord)', 'PE')];
    case 'switch1':
    case 'dimmer':
    case 'push':
      return [T('L', 'L (fase ind)', 'ind'), T('1', '1 (tilbageleder)', 'ud')];
    case 'pir':
      return [T('L', 'L (fase ind)', 'ind'), T('N', 'N (nul)', 'N'), T('1', '1 (tilbageleder)', 'ud')];
    case 'switch2pol':
      return [T('L', 'L ind', 'ind'), T('N', 'N ind', 'N'), T('1', 'L ud', 'ud'), T('2', 'N ud', 'ud')];
    case 'korr':
      return [T('C', 'C (fælles)', 'fælles'), T('1', '1 (trappeleder)', 'trappe'), T('2', '2 (trappeleder)', 'trappe')];
    case 'kryds':
      return [T('1', '1 (ind)', 'trappe'), T('2', '2 (ind)', 'trappe'), T('3', '3 (ud)', 'trappe'), T('4', '4 (ud)', 'trappe')];
    case 'krone':
      return [T('L', 'L (fase ind)', 'ind'), T('1', '1 (tilbageleder 1)', 'ud'), T('2', '2 (tilbageleder 2)', 'ud', false)];
    case 'board': {
      const out: TerminalDef[] = [];
      for (const g of project.groups) {
        for (const ph of boardPhases(g)) out.push({ id: `${g.id}:${ph}`, label: `Gr. ${g.number} ${ph}`, role: 'L', required: false });
        out.push({ id: `${g.id}:N`, label: `Gr. ${g.number} N`, role: 'N', required: false });
      }
      out.push({ id: 'PE', label: 'PE-skinne', role: 'PE', required: false });
      return out;
    }
    case 'pe':
      return [T('PE', 'PE (jord)', 'PE')];
    default:
      return [];
  }
}

/** Shelly-/Zigbee-modulets klemmer (relæ, dimmer, indgange). */
export function moduleTerminals(m: SmartModule): TerminalDef[] {
  const p = getProduct(m.productId);
  if (p.kind === 'pære' || p.kind === 'energimåler' || p.lowVoltage) return [];
  const out: TerminalDef[] = [T('L', 'L', 'L')];
  if (p.needsNeutral) out.push(T('N', 'N', 'N'));
  for (let i = 1; i <= p.inputs; i++) out.push(T(`SW${i}`, `SW${p.inputs > 1 ? i : ''} (indgang)`, 'ind', false));
  for (let i = 1; i <= p.outputs; i++) {
    if (p.dryContact) out.push(T(`I${i}`, `I${p.outputs > 1 ? i : ''} (relæ ind)`, 'ind', false));
    out.push(T(`O${i}`, `O${p.outputs > 1 ? i : ''} (udgang)`, 'ud', false));
  }
  return out;
}

// --- Ledernes farver ---------------------------------------------------------------------

export const COLOR_LABEL: Record<CoreColor, string> = {
  brun: 'brun',
  blå: 'blå',
  gulgrøn: 'gul/grøn',
  sort: 'sort',
  grå: 'grå',
  hvid: 'hvid',
  rød: 'rød',
  orange: 'orange',
};

export const COLOR_HEX: Record<CoreColor, string> = {
  brun: '#7a4a24',
  blå: '#1f5fbf',
  gulgrøn: '#5aa02c',
  sort: '#1d1f22',
  grå: '#8d939b',
  hvid: '#e9e9e4',
  rød: '#c62828',
  orange: '#e07b18',
};

/** Standardfarver efter antal ledere (harmoniserede farver). */
export function defaultCoreColors(cores: number, hasEarth: boolean): CoreColor[] {
  const n = Math.max(1, Math.round(cores));
  const live = n - (hasEarth ? 1 : 0);
  let base: CoreColor[];
  if (live <= 1) base = ['brun'];
  else if (live === 2) base = ['brun', 'blå'];
  else if (live === 3) base = hasEarth ? ['brun', 'sort', 'grå'] : ['brun', 'sort', 'grå'];
  else if (live === 4) base = ['brun', 'sort', 'grå', 'blå'];
  else base = Array.from({ length: live }, (_, i) => (i === live - 1 ? 'blå' : (['brun', 'sort', 'grå'] as CoreColor[])[i % 3]));
  // 3G: brun, blå, gul/grøn; 4G: brun, sort, grå, gul/grøn; 5G: brun, sort, grå, blå, gul/grøn
  if (hasEarth && live === 2) base = ['brun', 'blå'];
  return hasEarth ? [...base, 'gulgrøn'] : base;
}

/** Kabler, der indgår i 230 V-forbindelserne. */
export const isPowerCable = (c: Cable) => c.spec.kind === 'stærkstrøm' && !c.dcSupplyId;

/** Kablets ledere (rettede farver eller standard). */
export function cableCores(c: Cable): CableCore[] {
  const def = defaultCoreColors(c.spec.cores, c.spec.hasEarth).map((color) => ({ color }));
  if (!c.cores || c.cores.length !== def.length) return def;
  return c.cores.map((x, i) => ({ ...def[i], ...x }));
}

/** Farven, lederen fungerer som (ommærket eller egen). */
export const effectiveColor = (k: CableCore) => k.mark ?? k.color;
