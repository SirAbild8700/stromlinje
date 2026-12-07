/**
 * Brugervejledning til huset (v0.29): det, beboerne skal vide om el-installationen – grupper og hvad de forsyner,
 * fejlstrømsafbrydere (hvor, hvilke grupper, afprøvning, når den slår fra), smarthome og lavvolt, og hvor tavlen,
 * hovedafbryderen og måleren sidder. Indholdet findes på tegningen; egne tekster ligger i `Project.guide`.
 * Rene funktioner – bruges af siden, udskriften, PDF-mappen og tests.
 */
import { deviceGroupIds } from '../assembly/units';
import { directoryBoard, directoryRows, isBoardDevice, supplyWord, type DirectoryRow } from '../board/directory';
import { ZONE_ROOM_TYPES } from '../model/catalog';
import type { DcSupply, Device, Group, GuideSection, HouseGuide, Project, RcdUnit, Sheet } from '../model/types';
import type { SenderInfo } from '../quote/sender';
import { getProduct } from '../smart/catalog';
import { roomAt } from '../stages/stages';
import { getSymbol } from '../symbols/library';

export const GUIDE_SECTIONS: GuideSection[] = ['grupper', 'rcd', 'smart', 'tegninger'];

export const GUIDE_SECTION_LABEL: Record<GuideSection, string> = {
  grupper: 'Grupper og hvad de forsyner',
  rcd: 'Fejlstrømsafbrydere',
  smart: 'Smarthome og lavvolt',
  tegninger: 'Tegninger og placering',
};

/** Hvor et symbol sidder: rummet (og arket, når der er flere ark). */
export function placeOf(p: Project, s: Sheet, d: Device): string {
  const room = roomAt(s, d)?.name?.trim();
  const multi = p.sheets.length > 1;
  if (room) return multi ? `${room} (${s.name})` : room;
  return multi ? s.name : '';
}

/** Symbolets navn i teksten, fx "Loftlampe" eller "Afbryder (S1)". */
export function deviceName(d: Device): string {
  const name = getSymbol(d.symbolId).name;
  return d.label?.trim() ? `${name} (${d.label.trim()})` : name;
}

export interface GuideRoom {
  room: string;
  /** Grupper (numre) til lys, stik og apparater i rummet. */
  light: string[];
  sockets: string[];
  other: string[];
}

export interface GuideRcd {
  name: string;
  /** "30 mA, type A". */
  rating: string;
  kind: 'faelles' | 'kombi' | 'egen';
  groups: Group[];
}

export interface GuideSmart {
  product: string;
  /** Navnet i appen. */
  name: string;
  /** Hvor modulet sidder, fx "Bag Afbryder i Køkken". */
  where: string;
  /** Hvad det styrer (kanaler) og hvad der er sluttet til indgangene. */
  controls: string[];
  inputs: string[];
}

export interface GuideDc {
  supply: DcSupply;
  group?: Group;
  /** Sensorer, styringer og andet på forsyningen med placering. */
  devices: string[];
}

export interface GuideData {
  title: string;
  address: string;
  /** Den, der har lavet installationen (Mine oplysninger), linje for linje. */
  madeBy: string[];
  contact: string;
  intro: string;
  places: { board: string; mainSwitch: string; meter: string; supply: string };
  groups: DirectoryRow[];
  rooms: GuideRoom[];
  rcds: GuideRcd[];
  /** Grupper uden fejlstrømsafbryder. */
  noRcd: Group[];
  boardRoom: string;
  smart: GuideSmart[];
  dc: GuideDc[];
  sheets: string[];
  /** Afsnit, der kommer med (slået til og med indhold). */
  sections: GuideSection[];
  notes: Partial<Record<GuideSection, string>>;
}

const uniqSorted = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'da', { numeric: true }));

/** Rum for rum: hvilke grupper forsyner lys, stik og apparater. Kun rum med symboler, der forsynes. */
export function guideRooms(p: Project): GuideRoom[] {
  const out: GuideRoom[] = [];
  const multi = p.sheets.length > 1;
  for (const s of p.sheets) {
    const map = new Map<string, GuideRoom>();
    for (const r of s.rooms) {
      if (r.points.length < 3 || ZONE_ROOM_TYPES.has(r.type)) continue;
      const name = r.name?.trim() || 'Rum uden navn';
      map.set(r.id, { room: multi ? `${name} (${s.name})` : name, light: [], sockets: [], other: [] });
    }
    for (const d of s.devices) {
      if (!supplyWord(d.symbolId)) continue;
      const r = roomAt(s, d);
      const e = r && map.get(r.id);
      if (!e) continue;
      const nums = deviceGroupIds(d)
        .map((id) => p.groups.find((g) => g.id === id)?.number)
        .filter((n): n is string => n !== undefined);
      const cat = getSymbol(d.symbolId).category;
      const list = cat === 'Belysning' ? e.light : cat === 'Stikkontakter' ? e.sockets : e.other;
      list.push(...nums);
    }
    for (const e of map.values()) {
      e.light = uniqSorted(e.light);
      e.sockets = uniqSorted(e.sockets);
      e.other = uniqSorted(e.other);
      if (e.light.length || e.sockets.length || e.other.length) out.push(e);
    }
  }
  return out;
}

const rcdRating = (u: { ratingMa: number; type: RcdUnit['type'] }) => `${u.ratingMa} mA, type ${u.type}`;

/** Fejlstrømsafbryderne og deres grupper – fælles RCD'er, kombiafbrydere og grupper med egen RCD. */
export function guideRcds(p: Project): { rcds: GuideRcd[]; noRcd: Group[] } {
  const rcds: GuideRcd[] = [];
  for (const u of p.rcdUnits ?? []) {
    const groups = p.groups.filter((g) => g.rcdUnitId === u.id);
    rcds.push({ name: u.name, rating: rcdRating(u), kind: 'faelles', groups });
  }
  const noRcd: Group[] = [];
  for (const g of p.groups) {
    if (g.rcdUnitId && p.rcdUnits?.some((u) => u.id === g.rcdUnitId)) continue;
    if (g.protection.type === 'RCBO') rcds.push({ name: `Kombiafbryder gr. ${g.number}`, rating: rcdRating(g.rcd), kind: 'kombi', groups: [g] });
    else if (g.rcd.present) rcds.push({ name: `Fejlstrømsafbryder gr. ${g.number}`, rating: rcdRating(g.rcd), kind: 'egen', groups: [g] });
    else if (g.protection.type !== 'ingen') noRcd.push(g);
  }
  return { rcds, noRcd };
}

/** Smarthome-moduler med placering, hvad de styrer, og hvad der sidder på indgangene. */
export function guideSmart(p: Project): GuideSmart[] {
  const out: GuideSmart[] = [];
  for (const s of p.sheets) {
    const byId = new Map(s.devices.map((d) => [d.id, d]));
    const describe = (id: string) => {
      const d = byId.get(id.split('/')[0]);
      if (!d) return null;
      const where = placeOf(p, s, d);
      return where ? `${deviceName(d)} i ${where}` : deviceName(d);
    };
    for (const host of s.devices)
      for (const m of host.smart ?? []) {
        const prod = getProduct(m.productId);
        const where = placeOf(p, s, host);
        const hostName = getSymbol(host.symbolId).name;
        const inBoard = isBoardDevice(host);
        const controls = m.channels.flatMap((ch, i) => {
          const loads = ch.loadDeviceIds.map(describe).filter((x): x is string => !!x);
          if (!loads.length) return [];
          const label = ch.label?.trim() || (m.channels.length > 1 ? `Kanal ${i + 1}` : '');
          return [`${label ? label + ': ' : ''}${loads.join(', ')}`];
        });
        if (m.measuresSupply) controls.push('Måler hele husets forbrug');
        if (m.measuresGroupIds?.length) {
          const nums = m.measuresGroupIds.map((id) => p.groups.find((g) => g.id === id)?.number).filter((n) => n !== undefined);
          if (nums.length) controls.push(`Måler forbruget på gruppe ${nums.join(', ')}`);
        }
        const inputs = m.inputs.map((inp) => (inp.switchDeviceId ? describe(inp.switchDeviceId) : null)).filter((x): x is string => !!x);
        out.push({
          product: prod.name,
          name: m.name?.trim() ?? '',
          where: inBoard ? `I tavlen${where ? ` (${where})` : ''}` : `${hostName === 'Samledåse' ? 'I samledåse' : `Bag ${hostName.toLowerCase()}`}${where ? ` i ${where}` : ''}`,
          controls,
          inputs,
        });
      }
  }
  return out;
}

/** Lavvolt-forsyninger med det, der er sluttet til dem. */
export function guideDc(p: Project): GuideDc[] {
  return (p.dcSupplies ?? []).map((supply) => {
    const devices: string[] = [];
    for (const s of p.sheets)
      for (const d of s.devices) {
        if (d.dcSupplyId !== supply.id || isBoardDevice(d)) continue;
        const where = placeOf(p, s, d);
        const type = d.symbolId === 'styring' ? d.props.controllerType?.trim() : '';
        const name = type ? `Styring (${type})${d.label?.trim() ? ` ${d.label.trim()}` : ''}` : deviceName(d);
        devices.push(`${name}${where ? ` i ${where}` : ''}`);
      }
    return { supply, group: p.groups.find((g) => g.id === supply.groupId), devices };
  });
}

/** Tavlens, hovedafbryderens og målerens placering fundet på tegningen (eller skrevet i hånden). */
export function guidePlaces(p: Project, guide: HouseGuide = p.guide ?? {}) {
  const boards: { name: string; where: string }[] = [];
  let meter = '';
  for (const s of p.sheets)
    for (const d of s.devices) {
      if (isBoardDevice(d)) boards.push({ name: `${d.symbolId === 'tavle-under' ? 'Undertavle' : 'Gruppetavle'}${d.label?.trim() ? ` ${d.label.trim()}` : ''}`, where: placeOf(p, s, d) });
      if (d.symbolId === 'maaler' && !meter) meter = placeOf(p, s, d);
    }
  const { board, auto } = directoryBoard(p);
  const main = !auto && board.items.find((i) => i.kind === 'hovedafbryder');
  const sup = p.settings.supply;
  // Én tavle: bare rummet. Flere: navn og rum for hver.
  const boardAuto = boards.length === 1 ? boards[0].where || boards[0].name : boards.map((b) => (b.where ? `${b.name}: ${b.where}` : b.name)).join('; ');
  return {
    board: guide.boardPlace?.trim() || boardAuto,
    mainSwitch: guide.mainSwitchPlace?.trim() || (main ? `I tavlen (${main.label?.trim() || 'hovedafbryder'}, skinne ${main.row + 1})` : ''),
    meter: guide.meterPlace?.trim() || meter,
    supply: `${sup.system}, ${sup.voltageV || 230} V, ${sup.phases}-faset${sup.mainFuseA ? `, stikledningssikring ${sup.mainFuseA} A` : ''}`,
    boardRoom: guide.boardPlace?.trim() || boards.find((b) => b.where)?.where || '',
  };
}

export function guideAddress(p: Project): string {
  return (p.quote?.customer.address ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(', ');
}

/** Hele vejledningen ud fra projektet og Mine oplysninger. */
export function buildGuide(p: Project, sender: Pick<SenderInfo, 'name' | 'contact' | 'phone' | 'email' | 'authNo'>): GuideData {
  const guide = p.guide ?? {};
  const places = guidePlaces(p, guide);
  const { rcds, noRcd } = guideRcds(p);
  const smart = guideSmart(p);
  const dc = guideDc(p);
  const madeBy = [sender.name.trim(), sender.contact.trim(), sender.authNo.trim() && `Aut.-nr. ${sender.authNo.trim()}`].filter(Boolean);
  const contactAuto = [sender.contact.trim() || sender.name.trim(), sender.phone.trim() && `tlf. ${sender.phone.trim()}`, sender.email.trim()].filter(Boolean).join(', ');
  const omit = new Set(guide.omit ?? []);
  const has: Record<GuideSection, boolean> = {
    grupper: p.groups.length > 0,
    rcd: rcds.length > 0 || noRcd.length > 0,
    smart: smart.length > 0 || dc.length > 0,
    tegninger: true,
  };
  return {
    title: p.name,
    address: guideAddress(p),
    madeBy,
    contact: guide.contact?.trim() || contactAuto,
    intro: guide.intro?.trim() ?? '',
    places: { board: places.board, mainSwitch: places.mainSwitch, meter: places.meter, supply: places.supply },
    groups: directoryRows(p),
    rooms: guideRooms(p),
    rcds,
    noRcd,
    boardRoom: places.boardRoom,
    smart,
    dc,
    sheets: p.sheets.map((s) => s.name),
    sections: GUIDE_SECTIONS.filter((s) => has[s] && !omit.has(s)),
    notes: guide.notes ?? {},
  };
}

/** Afsnit uden indhold (vises som "kommer ikke med" på siden). */
export function emptyGuideSections(p: Project): GuideSection[] {
  const g = buildGuide(p, { name: '', contact: '', phone: '', email: '', authNo: '' });
  const omit = new Set(p.guide?.omit ?? []);
  return GUIDE_SECTIONS.filter((s) => !g.sections.includes(s) && !omit.has(s));
}
