/**
 * Automatisk forbindelse af ledere: hvilke "signaler" hver leder skal bære, og hvor den forbindes.
 *
 * Signaler: 'L' (fase, 'L1'–'L3' ved flerfasede grupper), 'N', 'PE', 'S:<afbryder>:<udgang>' (tilbageleder),
 * 'T:<afbryder>:<1|2>' (trappeledere ved korrespondance/kryds) og 'O:<modul>:<kanal>' (Shelly-udgang).
 * Signalerne føres ad korteste vej gennem kablerne (fase/nul/jord ad gruppens egne kabler), tildeles ledere
 * efter farve (PE → gul/grøn, N → blå, L → brun, øvrige → sort/grå/brun, ellers blå ommærket) og forbindes
 * i hvert symbol til den rigtige klemme – eller en samleklemme, hvis signalet bare skal videre.
 * Har brugeren rettet forbindelserne i et symbol (`Device.wiring`), bruges de i stedet.
 */
import { pointInPolygon } from '../model/geometry';
import type { Cable, CableCore, Device, Project, Sheet, WireJunction } from '../model/types';
import { controllersOf } from '../smart/links';
import { getProduct } from '../smart/catalog';
import { getSymbol } from '../symbols/library';
import { boardPhases, cableCores, isPowerCable, isSwitchProfile, moduleTerminals, profileOf, unitsOf, type Unit } from './terminals';
import { unitDevice, unitGroupId } from '../assembly/units';

export type Signal = string;

export interface CoreInfo extends CableCore {
  signal?: Signal;
}

export interface WiringProblem {
  level: 'fejl' | 'advarsel' | 'info';
  message: string;
  deviceIds?: string[];
  cableIds?: string[];
}

export interface WiringPlan {
  /** Ledere pr. kabel (farve, ommærkning, reserve og det signal, lederen bærer). */
  cores: Map<string, CoreInfo[]>;
  /** Pr. symbol: lederende ('kabel:leder') → mål ('T:…', 'J:…', 'M:…', 'X'). */
  ends: Map<string, Map<string, string>>;
  junctions: Map<string, WireJunction[]>;
  /** Lus i symbolet mellem to mål ('T:…'/'M:…'/'J:…'). */
  bridges: Map<string, [string, string][]>;
  /** Ledere mellem symboler i samme ramme/dåse (uden kabel) – behandles som kabler uden længde. */
  links: Cable[];
  /** Afbryderens lamper (udgang 1 og 2). */
  controls: Map<string, { out1: string[]; out2: string[] }>;
  /** Trappekredse: rækkefølgen af afbrydere fra tavle-siden. */
  stairs: string[][];
  /** Symbolets gruppe (udledt, hvis den ikke er sat). */
  groupOf: Map<string, string | undefined>;
  problems: WiringProblem[];
}

export const endKey = (cableId: string, core: number) => `${cableId}:${core}`;
/** Klemme-id → mål ('L' → 'T:L'; moduler er allerede 'M:…'). */
const toTarget = (t: string) => (t.startsWith('M:') || t.startsWith('J:') || t.startsWith('T:') ? t : `T:${t}`);

/** Signalets art, til farvevalg og tjek. */
export function signalKind(s: Signal): 'PE' | 'N' | 'L' | 'S' {
  if (s === 'PE') return 'PE';
  if (s === 'N' || s.endsWith(':N')) return 'N';
  if (s === 'L' || /^L[123]$/.test(s)) return 'L';
  return 'S';
}

export function signalLabel(s: Signal, name: (id: string) => string): string {
  if (s === 'PE' || s === 'N' || s === 'L' || /^L[123]$/.test(s)) return s;
  const [k, id, x] = s.split(':');
  if (k === 'S') return x === 'N' ? `Brudt nul (${name(id)})` : `Tilbageleder ${x === '1' || x === 'C' ? '' : x + ' '}(${name(id)})`.replace('  ', ' ');
  if (k === 'T') return `Trappeleder ${x} (${name(id)})`;
  if (k === 'O') return `Udgang ${x} (${name(id)})`;
  return s;
}

const roomOf = (sheet: Sheet, d: Device) => {
  const p = { x: d.x, y: d.y };
  return sheet.rooms.find((r) => r.points.length >= 3 && pointInPolygon(p, r.points))?.id;
};

/** Planlæg alle forbindelser på et ark. */
export function planWiring(project: Project, sheet: Sheet): WiringPlan {
  const problems: WiringProblem[] = [];
  const devById = new Map(sheet.devices.map((d) => [d.id, d]));
  const units = sheet.devices.flatMap(unitsOf);
  const unitById = new Map<string, Unit>(units.map((u) => [u.id, u]));
  const name = (id: string) => {
    const u = unitById.get(id);
    if (u && u.uid) return `${u.device.label || getSymbol(u.device.symbolId).name} (${u.label.toLowerCase()})`;
    const d = devById.get(id);
    if (d) return d.label || getSymbol(d.symbolId).name;
    for (const x of sheet.devices) for (const m of x.smart ?? []) if (m.id === id) return m.name || getProduct(m.productId).name;
    return '?';
  };
  const realCables = sheet.cables.filter((c) => isPowerCable(c) && c.points.length >= 2);
  // Symboler i samme ramme sidder i samme dåse: korte ledere (lus) imellem dem, som et kabel uden længde.
  const links: Cable[] = [];
  const combos = new Map<string, Device[]>();
  for (const d of sheet.devices) {
    const id = d.assembly?.combo?.id;
    if (id) (combos.get(id) ?? combos.set(id, []).get(id)!).push(d);
  }
  for (const ms of combos.values()) {
    const sorted = [...ms].sort((a, b) => (a.assembly!.combo!.index ?? 0) - (b.assembly!.combo!.index ?? 0));
    for (let i = 1; i < sorted.length; i++) links.push(boxLink(sorted[0], sorted[i]));
  }
  const cables = [...realCables, ...links];
  // --- Graf: symboler forbundet af kabler -------------------------------------------------
  const adj = new Map<string, { cable: Cable; other: string }[]>();
  const link = (a: string, b: string, c: Cable) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ cable: c, other: b });
  };
  for (const c of cables) if (c.fromDeviceId && c.toDeviceId && c.fromDeviceId !== c.toDeviceId) (link(c.fromDeviceId, c.toDeviceId, c), link(c.toDeviceId, c.fromDeviceId, c));
  const cableGroup = (c: Cable) => c.groupId ?? (c.fromDeviceId && devById.get(c.fromDeviceId)?.groupId) ?? (c.toDeviceId && devById.get(c.toDeviceId)?.groupId) ?? undefined;
  /** Korteste vej (kabler) fra a til b; `onlyGroup` holder vejen i gruppens kabler, hvis muligt. */
  const path = (a: string, b: string, onlyGroup?: string): Cable[] | null => {
    if (a === b) return [];
    const run = (filter: (c: Cable) => boolean) => {
      const prev = new Map<string, { from: string; cable: Cable }>();
      const q = [a];
      const seen = new Set([a]);
      while (q.length) {
        const x = q.shift()!;
        for (const e of adj.get(x) ?? []) {
          if (seen.has(e.other) || !filter(e.cable)) continue;
          seen.add(e.other);
          prev.set(e.other, { from: x, cable: e.cable });
          if (e.other === b) {
            const out: Cable[] = [];
            let cur = b;
            while (cur !== a) {
              const p = prev.get(cur)!;
              out.unshift(p.cable);
              cur = p.from;
            }
            return out;
          }
          q.push(e.other);
        }
      }
      return null;
    };
    if (onlyGroup) {
      const r = run((c) => {
        const g = cableGroup(c);
        return g === onlyGroup || g === undefined;
      });
      if (r) return r;
    }
    return run(() => true);
  };
  const boards = sheet.devices.filter((d) => profileOf(d) === 'board');
  const hops = (a: string, b: string) => path(a, b)?.length ?? Infinity;

  // --- Hvem styrer hvad ----------------------------------------------------------------------
  const lamps = sheet.devices.filter((d) => profileOf(d) === 'lamp');
  /** Afbrydere: hver enhed (også ekstra indsatser) er sin egen afbryder. */
  const switches = units.filter((u) => isSwitchProfile(u.profile));
  const dev = (id: string) => unitById.get(id)?.device.id ?? unitDevice(id);
  /** Lamper valgt i hånden for afbryderen. */
  const ctlOf = (u: Unit) => (u.uid ? u.device.unitControls?.[u.uid] : u.device) ?? {};
  const shellyLoad = new Map<string, { host: Device; moduleId: string; channel: number }>();
  for (const l of lamps) {
    const c = controllersOf(sheet, l.id)[0];
    if (c) shellyLoad.set(l.id, { host: c.host, moduleId: c.module.id, channel: c.channel });
  }
  const shellyInputs = new Set<string>();
  for (const d of sheet.devices) for (const m of d.smart ?? []) for (const inp of m.inputs) if (inp.switchDeviceId) shellyInputs.add(inp.switchDeviceId);
  const controls = new Map<string, { out1: string[]; out2: string[] }>();
  const explicit = new Set<string>();
  for (const s of switches) {
    const c = ctlOf(s);
    if (c.controls || c.controls2) [...(c.controls ?? []), ...(c.controls2 ?? [])].forEach((id) => explicit.add(id));
  }
  for (const s of switches) {
    const c = ctlOf(s);
    if (c.controls || c.controls2) {
      controls.set(s.id, { out1: (c.controls ?? []).filter((id) => devById.has(id)), out2: (c.controls2 ?? []).filter((id) => devById.has(id)) });
      continue;
    }
    if (shellyInputs.has(s.id) || s.profile === 'kryds') {
      controls.set(s.id, { out1: [], out2: [] });
      continue;
    }
    // Flere afbrydere i samme symbol: kun den første får lamperne automatisk
    if (s.uid && switches.some((o, j) => o.device === s.device && j < switches.indexOf(s))) {
      controls.set(s.id, { out1: [], out2: [] });
      continue;
    }
    const sd = s.device;
    const sg = unitGroupId(sd, s.uid);
    const free = lamps.filter((l) => !shellyLoad.has(l.id) && !explicit.has(l.id) && (!sg || !l.groupId || l.groupId === sg));
    const room = roomOf(sheet, sd);
    let pick = room ? free.filter((l) => roomOf(sheet, l) === room) : [];
    if (!pick.length) {
      const dist = free.map((l) => ({ l, h: hops(sd.id, l.id) })).filter((x) => x.h < Infinity);
      const min = Math.min(...dist.map((x) => x.h));
      pick = dist.filter((x) => x.h === min).map((x) => x.l);
    }
    if (s.profile === 'krone' && pick.length >= 2) {
      const sorted = [...pick].sort((a, b) => a.x - b.x || a.y - b.y);
      const half = Math.ceil(sorted.length / 2);
      controls.set(s.id, { out1: sorted.slice(0, half).map((l) => l.id), out2: sorted.slice(half).map((l) => l.id) });
    } else controls.set(s.id, { out1: pick.map((l) => l.id), out2: [] });
  }
  // Trappekredse: korrespondanceafbrydere, der styrer samme lampe
  const stairs: string[][] = [];
  const korrs = switches.filter((s) => s.profile === 'korr');
  const usedInStair = new Set<string>();
  for (const k of korrs) {
    if (usedInStair.has(k.id)) continue;
    const mine = new Set(controls.get(k.id)?.out1 ?? []);
    if (!mine.size) continue;
    const mates = korrs.filter((o) => o.id !== k.id && !usedInStair.has(o.id) && (controls.get(o.id)?.out1 ?? []).some((id) => mine.has(id)));
    if (!mates.length) continue;
    const other = mates[0];
    const krydses = switches.filter(
      (s) =>
        s.profile === 'kryds' &&
        !usedInStair.has(s.id) &&
        ((ctlOf(s).controls ?? []).some((id) => mine.has(id)) || (!ctlOf(s).controls && hops(dev(s.id), dev(k.id)) + hops(dev(s.id), dev(other.id)) <= hops(dev(k.id), dev(other.id)))),
    );
    // Rækkefølge: korrespondancen tættest på tavlen først
    const root = boards[0]?.id;
    const dRoot = (id: string) => (root ? hops(root, dev(id)) : 0);
    const [a, b] = dRoot(k.id) <= dRoot(other.id) ? [k, other] : [other, k];
    const mid = krydses.sort((x, y) => hops(dev(a.id), dev(x.id)) - hops(dev(a.id), dev(y.id)));
    const chain = [a.id, ...mid.map((x) => x.id), b.id];
    chain.forEach((id) => usedInStair.add(id));
    stairs.push(chain);
    // Begge korrespondancer styrer de samme lamper
    const lampsOf = [...new Set([...(controls.get(a.id)?.out1 ?? []), ...(controls.get(b.id)?.out1 ?? [])])];
    for (const id of chain) controls.set(id, { out1: lampsOf, out2: [] });
  }

  // --- Gruppe pr. symbol ------------------------------------------------------------------------
  const groupOf = new Map<string, string | undefined>();
  for (const d of sheet.devices) {
    let g = d.groupId;
    if (!g) {
      const ctl = [...controls].find(([id]) => dev(id) === d.id)?.[1];
      const lamp = ctl?.out1[0] ?? ctl?.out2[0];
      g = lamp ? devById.get(lamp)?.groupId : undefined;
    }
    if (!g) g = (adj.get(d.id) ?? []).map((e) => cableGroup(e.cable)).find(Boolean);
    groupOf.set(d.id, g);
  }

  // --- Behov: hvilke signaler skal hvert symbol have (klemme), og hvad producerer det ------
  type Need = { device: string; signal: Signal; term: string };
  const needs: Need[] = [];
  const producers = new Map<Signal, { device: string; term: string }>();
  const lampSignal = new Map<string, { L: Signal; N: Signal }>();
  const phaseSig = (g: string | undefined, ph: string) => (g ? `${ph}@${g}` : ph);
  for (const l of lamps) {
    let L: Signal = phaseSig(groupOf.get(l.id), 'L');
    let N: Signal = phaseSig(groupOf.get(l.id), 'N');
    const sh = shellyLoad.get(l.id);
    if (sh) L = `O:${sh.moduleId}:${sh.channel + 1}`;
    else {
      for (const [sid, c] of controls) {
        const prof = unitById.get(sid)?.profile;
        if (c.out1.includes(l.id)) {
          const chain = stairs.find((ch) => ch.includes(sid));
          if (chain) L = `S:${chain[chain.length - 1]}:C`;
          else L = `S:${sid}:1`;
          if (prof === 'switch2pol') N = `S:${sid}:N`;
        }
        if (c.out2.includes(l.id)) L = `S:${sid}:2`;
      }
    }
    lampSignal.set(l.id, { L, N });
  }
  for (const d of sheet.devices) {
    const gDev = groupOf.get(d.id);
    const devUnits = unitsOf(d);
    if (!devUnits.length) continue;
    const need = (signal: Signal, term: string) => needs.push({ device: d.id, signal, term });
    const prod = (signal: Signal, term: string) => producers.set(signal, { device: d.id, term });
    // Hver enhed (symbolets egen funktion og indsatser med funktion) med egne klemmer – og evt. egen gruppe (v0.26)
    for (const u of devUnits) {
      const g = (u.uid && d.assembly?.parts.find((p) => p.uid === u.uid)?.groupId) || gDev;
      const grp = g ? project.groups.find((x) => x.id === g) : undefined;
      const phases = grp ? boardPhases(grp) : ['L'];
      const prof = u.profile;
      const t = (x: string) => u.prefix + x;
      const sid = u.id;
      switch (prof) {
        case 'socket':
        case 'appliance':
          need(phaseSig(g, phases.length > 1 && prof === 'appliance' ? phases[0] : 'L'), t('L'));
          need(phaseSig(g, 'N'), t('N'));
          need('PE', t('PE'));
          break;
        case 'socket-noearth':
          need(phaseSig(g, 'L'), t('L'));
          need(phaseSig(g, 'N'), t('N'));
          break;
        case 'socket3':
        case 'appliance3': {
          const ph = phases.length === 3 ? phases : ['L', 'L', 'L'];
          ['L1', 'L2', 'L3'].forEach((x, i) => need(phaseSig(g, ph[i] === 'L' ? 'L' : ph[i]), t(x)));
          need(phaseSig(g, 'N'), t('N'));
          need('PE', t('PE'));
          break;
        }
        case 'lamp': {
          const sl = lampSignal.get(d.id)!;
          need(sl.L, t('L'));
          need(sl.N, t('N'));
          need('PE', t('PE'));
          break;
        }
        case 'switch1':
        case 'dimmer':
        case 'push':
          need(phaseSig(g, 'L'), t('L'));
          prod(`S:${sid}:1`, t('1'));
          break;
        case 'pir':
          need(phaseSig(g, 'L'), t('L'));
          need(phaseSig(g, 'N'), t('N'));
          prod(`S:${sid}:1`, t('1'));
          break;
        case 'switch2pol':
          need(phaseSig(g, 'L'), t('L'));
          need(phaseSig(g, 'N'), t('N'));
          prod(`S:${sid}:1`, t('1'));
          prod(`S:${sid}:N`, t('2'));
          break;
        case 'krone':
          need(phaseSig(g, 'L'), t('L'));
          prod(`S:${sid}:1`, t('1'));
          prod(`S:${sid}:2`, t('2'));
          break;
        case 'korr':
        case 'kryds': {
          const chain = stairs.find((ch) => ch.includes(sid));
          if (!chain) {
            if (prof === 'korr') {
              need(phaseSig(g, 'L'), t('C'));
              prod(`S:${sid}:1`, t('1'));
            }
            break;
          }
          const i = chain.indexOf(sid);
          const prev = chain[i - 1];
          if (i === 0) {
            need(phaseSig(g, 'L'), t('C'));
            prod(`T:${sid}:1`, t('1'));
            prod(`T:${sid}:2`, t('2'));
          } else if (i === chain.length - 1) {
            need(`T:${prev}:1`, t('1'));
            need(`T:${prev}:2`, t('2'));
            prod(`S:${sid}:C`, t('C'));
          } else {
            need(`T:${prev}:1`, t('1'));
            need(`T:${prev}:2`, t('2'));
            prod(`T:${sid}:1`, t('3'));
            prod(`T:${sid}:2`, t('4'));
          }
          break;
        }
        case 'board':
          break;
      }
    }
    // Moduler i symbolet (Shelly m.fl.)
    for (const m of d.smart ?? []) {
      const p = getProduct(m.productId);
      if (!moduleTerminals(m).length) continue;
      need(phaseSig(gDev, 'L'), `M:${m.id}:L`);
      if (p.needsNeutral) need(phaseSig(gDev, 'N'), `M:${m.id}:N`);
      m.inputs.forEach((inp, i) => {
        if (!inp.switchDeviceId) return;
        const sw = unitById.get(inp.switchDeviceId);
        if (!sw) return;
        need(`S:${sw.id}:1`, `M:${m.id}:SW${i + 1}`);
      });
      for (let i = 1; i <= p.outputs; i++) {
        prod(`O:${m.id}:${i}`, `M:${m.id}:O${i}`);
        if (p.dryContact) need(phaseSig(gDev, 'L'), `M:${m.id}:I${i}`);
      }
    }
  }
  // Tavlerne producerer fase, nul og jord for hver gruppe
  const boardFor = (g: string | undefined, consumer: string) => {
    if (!boards.length) return undefined;
    // Tavlen med kortest vej (helst ad gruppens kabler)
    return boards.map((b) => ({ b, h: path(b.id, consumer, g)?.length ?? Infinity })).sort((x, y) => x.h - y.h)[0].b;
  };

  // --- Føring: signaler gennem kablerne ---------------------------------------------------------
  const cableSignals = new Map<string, Set<Signal>>();
  /** Pr. symbol: signal → klemmer (forbrug/produktion). Flere klemmer i samme symbol forbindes med en lus. */
  const termAt = new Map<string, Map<Signal, string[]>>();
  const setTerm = (dev: string, sig: Signal, term: string) => {
    if (!termAt.has(dev)) termAt.set(dev, new Map());
    const m = termAt.get(dev)!;
    const list = m.get(sig) ?? [];
    if (!list.includes(term)) list.push(term);
    m.set(sig, list);
  };
  const noRoute = new Set<string>();
  for (const n of needs) {
    setTerm(n.device, n.signal, n.term);
    let from: string | undefined;
    let fromTerm: string | undefined;
    let group: string | undefined;
    const base = n.signal.split('@')[0];
    if (n.signal === 'PE' || /^(L[123]?|N)(@|$)/.test(n.signal)) {
      group = n.signal.split('@')[1] ?? groupOf.get(n.device);
      const b = boardFor(group, n.device);
      if (!b) {
        noRoute.add(`Ingen tavle på arket – ${name(n.device)} kan ikke få ${base}.`);
        continue;
      }
      from = b.id;
      const grp = group ? project.groups.find((x) => x.id === group) : undefined;
      const phs = grp ? boardPhases(grp) : ['L'];
      const ph = base === 'L' && !phs.includes('L') ? phs[0] : base;
      fromTerm = base === 'PE' ? 'PE' : group ? `${group}:${ph}` : ph;
    } else {
      const p = producers.get(n.signal);
      if (!p) continue;
      from = p.device;
      fromTerm = p.term;
    }
    setTerm(from, n.signal, fromTerm!);
    const route = path(from, n.device, group);
    if (!route) {
      noRoute.add(`${name(n.device)} er ikke forbundet med kabler til ${name(from)} (mangler ${signalLabel(base, name)}).`);
      continue;
    }
    for (const c of route) {
      if (!cableSignals.has(c.id)) cableSignals.set(c.id, new Set());
      cableSignals.get(c.id)!.add(n.signal);
    }
  }
  for (const m of noRoute) problems.push({ level: 'advarsel', message: m });

  // --- Ledere pr. kabel ------------------------------------------------------------------------
  const cores = new Map<string, CoreInfo[]>();
  for (const c of cables) {
    const base = cableCores(c);
    const out: CoreInfo[] = base.map((k) => ({ ...k }));
    const sigs = [...(cableSignals.get(c.id) ?? [])];
    const manual = !!c.cores;
    const free = (i: number) => !out[i].spare && out[i].signal === undefined;
    const take = (sig: Signal, prefs: string[]) => {
      for (const col of prefs) {
        const i = out.findIndex((k, j) => free(j) && (k.mark ?? k.color) === col && k.color !== 'gulgrøn');
        if (i >= 0) {
          out[i].signal = sig;
          return true;
        }
      }
      return false;
    };
    const sorted = sigs.sort((a, b) => order(a) - order(b));
    const missing: Signal[] = [];
    for (const sig of sorted) {
      const k = signalKind(sig.split('@')[0]);
      const ph = sig.split('@')[0];
      let ok = false;
      if (k === 'PE') {
        const i = out.findIndex((x, j) => free(j) && x.color === 'gulgrøn');
        if (i >= 0) (out[i].signal = sig), (ok = true);
      } else if (k === 'N') ok = take(sig, ['blå']) || take(sig, ['grå', 'sort', 'brun', 'hvid']);
      else if (ph === 'L' || ph === 'L1') ok = take(sig, ['brun', 'sort', 'grå', 'hvid', 'rød']) || take(sig, ['blå']);
      else if (ph === 'L2') ok = take(sig, ['sort', 'brun', 'grå']) || take(sig, ['blå']);
      else if (ph === 'L3') ok = take(sig, ['grå', 'sort', 'brun']) || take(sig, ['blå']);
      else ok = take(sig, ['sort', 'grå', 'brun', 'hvid', 'rød', 'orange']) || take(sig, ['blå']);
      if (!ok) missing.push(sig);
      // Ommærkning: blå brugt som andet end nul → brun; anden farve brugt som nul → blå.
      if (ok && !manual) {
        const x = out.find((y) => y.signal === sig)!;
        if (k !== 'N' && k !== 'PE' && x.color === 'blå' && !x.mark) x.mark = 'brun';
        if (k === 'N' && x.color !== 'blå' && !x.mark) x.mark = 'blå';
      }
    }
    if (!manual) for (const k of out) if (k.signal === undefined && k.color !== 'gulgrøn') k.spare = true;
    if (!manual) for (const k of out) if (k.signal === undefined && k.color === 'gulgrøn' && !sigs.includes('PE')) k.spare = true;
    if (missing.length)
      problems.push({
        deviceIds: [c.fromDeviceId, c.toDeviceId].filter((x): x is string => !!x),
        level: missing.includes('PE') ? 'fejl' : 'advarsel',
        message: `Kablet mellem ${c.fromDeviceId ? name(c.fromDeviceId) : '?'} og ${c.toDeviceId ? name(c.toDeviceId) : '?'} har for få ledere – mangler ${missing
          .map((s) => signalLabel(s.split('@')[0], name))
          .join(', ')}. Brug et kabel med flere ledere.`,
        cableIds: [c.id],
      });
    cores.set(c.id, out);
  }

  // --- Forbindelser i hvert symbol ---------------------------------------------------------
  const ends = new Map<string, Map<string, string>>();
  const junctions = new Map<string, WireJunction[]>();
  const sigLabel = (s: Signal) => signalLabel(s.split('@')[0], name);
  const junctionId = (s: Signal) => s.replace(/[^A-Za-z0-9æøåÆØÅ_-]/g, '_');
  for (const c of cables) {
    for (const dev of [c.fromDeviceId, c.toDeviceId]) {
      if (!dev || !devById.has(dev)) continue;
      if (!ends.has(dev)) ends.set(dev, new Map());
      const m = ends.get(dev)!;
      (cores.get(c.id) ?? []).forEach((k, i) => {
        if (k.spare || !k.signal) {
          m.set(endKey(c.id, i), 'X');
          return;
        }
        const t = termAt.get(dev)?.get(k.signal)?.[0];
        if (t) m.set(endKey(c.id, i), toTarget(t));
        else {
          const jid = junctionId(k.signal);
          m.set(endKey(c.id, i), `J:${jid}`);
          if (!junctions.has(dev)) junctions.set(dev, []);
          const js = junctions.get(dev)!;
          if (!js.some((j) => j.id === jid)) js.push({ id: jid, label: sigLabel(k.signal) });
        }
      });
    }
  }
  // Lus: samme signal på flere klemmer i samme symbol
  const bridges = new Map<string, [string, string][]>();
  for (const [dev, m] of termAt)
    for (const list of m.values())
      if (list.length > 1) {
        if (!bridges.has(dev)) bridges.set(dev, []);
        for (let i = 1; i < list.length; i++) bridges.get(dev)!.push([toTarget(list[0]), toTarget(list[i])]);
      }
  // Rettet i hånden: brug symbolets egne forbindelser
  for (const d of sheet.devices) {
    if (!d.wiring) continue;
    const m = new Map<string, string>();
    const valid = new Set<string>();
    for (const c of cables) if (c.fromDeviceId === d.id || c.toDeviceId === d.id) (cores.get(c.id) ?? []).forEach((_, i) => valid.add(endKey(c.id, i)));
    for (const e of d.wiring.ends) if (valid.has(endKey(e.cableId, e.core))) m.set(endKey(e.cableId, e.core), e.to);
    ends.set(d.id, m);
    junctions.set(d.id, [...d.wiring.junctions]);
    bridges.set(d.id, [...(d.wiring.bridges ?? [])]);
  }

  // Oplysninger om styring
  for (const s of switches) {
    const c = controls.get(s.id);
    if (c && !c.out1.length && !c.out2.length && !shellyInputs.has(s.id) && !stairs.some((ch) => ch.includes(s.id)))
      problems.push({ level: 'info', message: `${name(s.id)} styrer ingen lampe – vælg lamperne under symbolets egenskaber.`, deviceIds: [s.device.id] });
  }
  return { cores, ends, junctions, bridges, links, controls, stairs, groupOf, problems };
}

/** Rækkefølge ved farvevalg: PE, N, faser, øvrige. */
function order(s: Signal): number {
  const b = s.split('@')[0];
  if (b === 'PE') return 0;
  if (signalKind(b) === 'N' && b === 'N') return 1;
  if (b === 'L' || b === 'L1') return 2;
  if (b === 'L2') return 3;
  if (b === 'L3') return 4;
  if (signalKind(b) === 'N') return 5;
  return 6;
}

/** Symboler i samme ramme: korte ledere i dåsen (ikke et rigtigt kabel, tæller ikke i materialelisten). */
function boxLink(a: Device, b: Device): Cable {
  return {
    id: `dåse:${a.id}:${b.id}`,
    points: [
      { x: a.x, y: a.y },
      { x: b.x, y: b.y },
    ],
    fromDeviceId: a.id,
    toDeviceId: b.id,
    groupId: a.groupId ?? b.groupId,
    spec: { type: 'Ledning i dåsen', cores: 9, crossSectionMm2: 1.5, hasEarth: true, conductor: 'Cu', kind: 'stærkstrøm' },
    routing: 'skjult i væg',
    installMethod: 'B2',
    fastening: { method: 'ingen (i rør/kanal)' },
    label: 'I samme dåse',
  };
}

export const isBoxLink = (c: Cable) => c.id.startsWith('dåse:');
