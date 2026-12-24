/**
 * Simuleret strøm: ledere og lukkede kontakter samles i net (union-find). Tavlen leverer fase, nul og jord
 * pr. gruppe. Et net med fase og nul/jord uden en last imellem er en kortslutning/jordfejl → sikringen
 * eller RCD'en slår fra. En lampe lyser, når dens L-klemme har fase og N-klemmen nul.
 * Statiske tjek: løse ledere, klemmer uden leder, farver brugt forkert, afbryder i nullen, Shelly uden nul.
 */
import type { Device, Group, Project, Sheet } from '../model/types';
import { getProduct } from '../smart/catalog';
import { getSymbol } from '../symbols/library';
import { endKey, type WiringPlan, type WiringProblem } from './auto';
import { COLOR_LABEL, boardPhases, deviceTerminals, effectiveColor, isPowerCable, isSocketProfile, isSwitchProfile, moduleTerminals, profileOf, unitsOf } from './terminals';
import { unitDevice } from '../assembly/units';

export interface SimState {
  /** Afbrydernes stilling (0/1; krone: bitmaske 0–3). */
  switches: Record<string, number>;
  /** Grupper, hvor sikringen er slået fra i hånden. */
  mcbOff: string[];
}

export interface SimResult {
  lamps: Map<string, boolean>;
  loads: Map<string, boolean>;
  sockets: Map<string, { live: boolean; swapped: boolean; pe: boolean }>;
  /** Grupper, hvor sikringen er udløst, og hvorfor. */
  tripped: Map<string, string>;
  /** Ledernes tilstand: 'L' (fase), 'N', 'PE' eller null (død). */
  conductors: Map<string, 'L' | 'N' | 'PE' | null>;
  /** Klemmer/samleklemmer med fase: '<symbol>|<mål>'. */
  liveTargets: Set<string>;
  shellyOn: Set<string>;
  issues: WiringProblem[];
}

class UF {
  p = new Map<string, string>();
  find(a: string): string {
    let r = this.p.get(a) ?? a;
    if (r === a) {
      this.p.set(a, a);
      return a;
    }
    r = this.find(r);
    this.p.set(a, r);
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.p.set(ra, rb);
  }
}

const node = (dev: string, to: string) => `${dev}|${to}`;
const T = (dev: string, t: string) => node(dev, `T:${t}`);

export const rcdKey = (g: Group) => g.rcdUnitId ?? (g.rcd.present || g.protection.type === 'RCBO' ? `egen:${g.id}` : null);

interface Ctx {
  project: Project;
  sheet: Sheet;
  plan: WiringPlan;
  devById: Map<string, Device>;
}

/** Byg nettene for en given tilstand. */
function build(ctx: Ctx, state: SimState, opts: { off: Set<string>; maxState?: boolean; minState?: boolean; shellyOn: Set<string> }) {
  const { sheet, plan, project } = ctx;
  const uf = new UF();
  // Ledere (kabler og ledere i dåsen mellem symboler i samme ramme)
  for (const c of [...sheet.cables, ...plan.links]) {
    if (!isPowerCable(c)) continue;
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      if (k.spare) return;
      const end = (dev: string | undefined, which: number) => {
        const to = dev ? plan.ends.get(dev)?.get(endKey(c.id, i)) : undefined;
        if (!dev || !to) return `løs|${c.id}|${i}|${which}`;
        if (to === 'X') return `iso|${c.id}|${i}|${which}`;
        return node(dev, to);
      };
      uf.union(end(c.fromDeviceId, 0), end(c.toDeviceId, 1));
    });
  }
  // Lus i dåserne
  for (const [dev, list] of plan.bridges) for (const [a, b] of list) uf.union(node(dev, a), node(dev, b));
  // Kontakter i afbryderne (hver enhed – også afbrydere i en samlet komponent)
  for (const u of sheet.devices.flatMap(unitsOf)) {
    const p = u.profile;
    if (!isSwitchProfile(p)) continue;
    const d = u.device;
    const pos = state.switches[u.id] ?? 0;
    const closed = (a: string, b: string) => uf.union(T(d.id, u.prefix + a), T(d.id, u.prefix + b));
    if (opts.maxState) {
      if (p === 'korr') (closed('C', '1'), closed('C', '2'));
      else if (p === 'kryds') (closed('1', '3'), closed('2', '4'), closed('1', '4'));
      else if (p === 'krone') (closed('L', '1'), closed('L', '2'));
      else if (p === 'switch2pol') (closed('L', '1'), closed('N', '2'));
      else closed('L', '1');
      continue;
    }
    if (p === 'korr') closed('C', pos ? '2' : '1');
    else if (p === 'kryds') pos ? (closed('1', '4'), closed('2', '3')) : (closed('1', '3'), closed('2', '4'));
    else if (p === 'krone') {
      if (!opts.minState && pos & 1) closed('L', '1');
      if (!opts.minState && pos & 2) closed('L', '2');
    } else if (p === 'switch2pol') {
      if (!opts.minState && pos) (closed('L', '1'), closed('N', '2'));
    } else if (!opts.minState && pos) closed('L', '1');
  }
  // Shelly-relæer
  for (const d of sheet.devices)
    for (const m of d.smart ?? []) {
      const p = getProduct(m.productId);
      for (let i = 1; i <= p.outputs; i++) {
        if (!(opts.maxState || opts.shellyOn.has(`${m.id}:${i}`))) continue;
        uf.union(node(d.id, `M:${m.id}:${p.dryContact ? `I${i}` : 'L'}`), node(d.id, `M:${m.id}:O${i}`));
      }
    }
  // Kilder i tavlen
  const boards = sheet.devices.filter((d) => profileOf(d) === 'board');
  for (const g of project.groups) {
    if (opts.off.has(g.id)) continue;
    const phases = boardPhases(g);
    const letter = (ph: string) => (ph === 'L' ? (g.phase === 'L2' || g.phase === 'L3' ? g.phase : 'L1') : ph);
    for (const b of boards) {
      for (const ph of phases) uf.union(T(b.id, `${g.id}:${ph}`), `SRC|${letter(ph)}|${g.id}`);
      uf.union(T(b.id, `${g.id}:N`), `SRC|N|${g.id}`);
    }
  }
  for (const b of boards) uf.union(T(b.id, 'PE'), 'SRC|PE|');
  // Kilder pr. net
  const src = new Map<string, { phases: Set<string>; neutrals: Set<string>; pe: boolean }>();
  for (const key of uf.p.keys()) {
    if (!key.startsWith('SRC|')) continue;
    const r = uf.find(key);
    if (!src.has(r)) src.set(r, { phases: new Set(), neutrals: new Set(), pe: false });
    const [, kind, g] = key.split('|');
    const s = src.get(r)!;
    if (kind === 'PE') s.pe = true;
    else if (kind === 'N') s.neutrals.add(g);
    else s.phases.add(`${kind}|${g}`);
  }
  const at = (n: string) => src.get(uf.find(n));
  return { uf, src, at };
}

export function simulate(project: Project, sheet: Sheet, plan: WiringPlan, state: SimState): SimResult {
  const devById = new Map(sheet.devices.map((d) => [d.id, d]));
  const ctx: Ctx = { project, sheet, plan, devById };
  const name = (id: string) => {
    const d = devById.get(id);
    return d ? d.label || getSymbol(d.symbolId).name : '?';
  };
  const groups = new Map(project.groups.map((g) => [g.id, g]));
  const off = new Set(state.mcbOff);
  const tripped = new Map<string, string>();
  const trip = (gid: string, why: string, viaRcd: boolean) => {
    const g = groups.get(gid);
    if (!g) return;
    const key = viaRcd ? rcdKey(g) : null;
    const hit = key ? project.groups.filter((x) => rcdKey(x) === key) : [g];
    for (const x of hit)
      if (!off.has(x.id)) {
        off.add(x.id);
        tripped.set(x.id, x.id === gid ? why : `${key && viaRcd ? 'fejlstrømsafbryderen' : 'sikringen'} slog fra (${why.toLowerCase()} i gruppe ${g.number})`);
      }
  };
  const loadDevs = sheet.devices.filter((d) => {
    const p = profileOf(d);
    return p === 'lamp' || p === 'appliance' || p === 'appliance3';
  });
  let net = build(ctx, state, { off, shellyOn: new Set() });
  let shellyOn = new Set<string>();
  const loadOn = (d: Device, n: typeof net) => {
    const p = profileOf(d);
    const nN = n.at(T(d.id, 'N'));
    if (!nN?.neutrals.size) return false;
    if (p === 'appliance3') return ['L1', 'L2', 'L3'].some((t) => n.at(T(d.id, t))?.phases.size);
    return !!n.at(T(d.id, 'L'))?.phases.size;
  };
  for (let iter = 0; iter < 12; iter++) {
    // Shelly: relæ trækker, når indgangen har fase og modulet har strøm
    const on = new Set<string>();
    for (const d of sheet.devices)
      for (const m of d.smart ?? []) {
        const p = getProduct(m.productId);
        if (!p.outputs) continue;
        const pw = net.at(node(d.id, `M:${m.id}:L`))?.phases.size && (!p.needsNeutral || net.at(node(d.id, `M:${m.id}:N`))?.neutrals.size);
        if (!pw) continue;
        for (let i = 1; i <= p.outputs; i++) {
          const sw = net.at(node(d.id, `M:${m.id}:SW${Math.min(i, p.inputs)}`));
          if (sw?.phases.size) on.add(`${m.id}:${i}`);
        }
      }
    const sameShelly = on.size === shellyOn.size && [...on].every((x) => shellyOn.has(x));
    shellyOn = on;
    if (!sameShelly) net = build(ctx, state, { off, shellyOn });
    // Fejl i nettene
    let changed = false;
    for (const s of net.src.values()) {
      const letters = new Set([...s.phases].map((x) => x.split('|')[0]));
      const pg = [...new Set([...s.phases].map((x) => x.split('|')[1]))];
      if (letters.size >= 2) {
        pg.forEach((g) => trip(g, 'Kortslutning mellem faser', false));
        changed = true;
      } else if (s.phases.size && s.pe) {
        pg.forEach((g) => trip(g, 'Jordfejl (fase mod jord)', true));
        changed = true;
      } else if (s.phases.size && s.neutrals.size) {
        pg.forEach((g) => trip(g, 'Kortslutning (fase mod nul)', false));
        changed = true;
      }
    }
    // Nul og jord forbundet efter tavlen: RCD'en slår fra, når en last trækker strøm gennem nullen
    if (!changed)
      for (const s of net.src.values()) {
        if (!s.pe || !s.neutrals.size || s.phases.size) continue;
        const busy = [...s.neutrals].filter((g) => loadDevs.some((d) => loadOn(d, net) && net.at(T(d.id, 'N'))?.neutrals.has(g)));
        for (const g of busy) {
          const grp = groups.get(g);
          if (grp && rcdKey(grp)) {
            trip(g, 'Fejlstrøm – nul og jord er forbundet efter tavlen', true);
            changed = true;
          }
        }
      }
    if (!changed && sameShelly) break;
    net = build(ctx, state, { off, shellyOn });
  }

  // --- Resultater ------------------------------------------------------------------------
  const lamps = new Map<string, boolean>();
  const loads = new Map<string, boolean>();
  const sockets = new Map<string, { live: boolean; swapped: boolean; pe: boolean }>();
  for (const u of sheet.devices.flatMap(unitsOf)) {
    const p = u.profile;
    const d = u.device;
    if (p === 'lamp') lamps.set(d.id, loadOn(d, net));
    else if (p === 'appliance' || p === 'appliance3') loads.set(d.id, loadOn(d, net));
    else if (isSocketProfile(p)) {
      const L = net.at(T(d.id, u.prefix + (p === 'socket3' ? 'L1' : 'L')));
      const N = net.at(T(d.id, u.prefix + 'N'));
      const PE = net.at(T(d.id, u.prefix + 'PE'));
      // Stikkets status pr. enhed (symbolets id eller '<id>/<uid>')
      sockets.set(u.id, { live: !!(L?.phases.size && N?.neutrals.size), swapped: !!(L?.neutrals.size && N?.phases.size), pe: p === 'socket-noearth' ? true : !!PE?.pe });
    }
  }
  const conductors = new Map<string, 'L' | 'N' | 'PE' | null>();
  for (const c of [...sheet.cables, ...plan.links]) {
    if (!isPowerCable(c)) continue;
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      if (k.spare) return conductors.set(endKey(c.id, i), null);
      const to = c.fromDeviceId ? plan.ends.get(c.fromDeviceId)?.get(endKey(c.id, i)) : undefined;
      const n = to && to !== 'X' ? node(c.fromDeviceId!, to) : `løs|${c.id}|${i}|0`;
      const s = net.at(n);
      conductors.set(endKey(c.id, i), s?.phases.size ? 'L' : s?.neutrals.size ? 'N' : s?.pe ? 'PE' : null);
    });
  }
  const liveTargets = new Set<string>();
  for (const k of net.uf.p.keys()) if (k.includes('|') && !k.startsWith('SRC|') && net.at(k)?.phases.size) liveTargets.add(k);

  // --- Tjek ----------------------------------------------------------------------------------
  const issues: WiringProblem[] = [...plan.problems];
  for (const [g, why] of tripped) issues.push({ level: 'fejl', message: `Gruppe ${groups.get(g)?.number ?? '?'}: ${why}.` });
  // Løse ledere og kabelender uden symbol
  for (const c of [...sheet.cables, ...plan.links]) {
    if (!isPowerCable(c)) continue;
    const cores = plan.cores.get(c.id) ?? [];
    for (const [dev, which] of [
      [c.fromDeviceId, 0],
      [c.toDeviceId, 1],
    ] as const) {
      const live = cores.filter((k) => !k.spare);
      if (!dev) {
        if (live.length) issues.push({ level: 'advarsel', message: `Kablets ${which ? 'slutning' : 'start'} er ikke ført til et symbol (${live.length} ledere uden forbindelse).`, cableIds: [c.id] });
        continue;
      }
      cores.forEach((k, i) => {
        if (k.spare) return;
        if (!plan.ends.get(dev)?.get(endKey(c.id, i)))
          issues.push({
            level: 'advarsel',
            message: `Løs leder i ${name(dev)}: ${COLOR_LABEL[effectiveColor(k)]} i kablet til ${name((which ? c.fromDeviceId : c.toDeviceId) ?? '')} er ikke forbundet.`,
            deviceIds: [dev],
            cableIds: [c.id],
          });
      });
    }
  }
  // Klemmer uden leder
  for (const d of sheet.devices) {
    const prof = profileOf(d);
    const devUnits = unitsOf(d);
    if (!devUnits.length || prof === 'board' || prof === 'box') continue;
    const hasCable = [...sheet.cables, ...plan.links].some((c) => isPowerCable(c) && (c.fromDeviceId === d.id || c.toDeviceId === d.id));
    if (!hasCable) continue;
    const used = new Set([...(plan.ends.get(d.id)?.values() ?? [])]);
    // En lus er en leder: begge klemmer, den sidder i, er forbundet
    for (const [a, b] of plan.bridges.get(d.id) ?? []) (used.add(a), used.add(b));
    const unitOf = new Map(devUnits.map((u) => [u.id, u]));
    // Én besked pr. symbol, også når flere klemmer mangler (v0.37)
    const open: { label: string; pe: boolean }[] = [];
    for (const t of deviceTerminals(d, project)) {
      if (!t.required || used.has(`T:${t.id}`)) continue;
      const u = unitOf.get(t.unit ?? d.id);
      const up = u?.profile ?? prof;
      const uid = u?.id ?? d.id;
      const local = u ? t.id.slice(u.prefix.length) : t.id;
      // Kun den første trappeafbryder har brug for 1 og 2 osv. – spring over, hvis afbryderen ikke styrer noget
      const shelly = sheet.devices.some((x) => x.smart?.some((m) => m.inputs.some((i) => i.switchDeviceId === uid)));
      if (isSwitchProfile(up) && !plan.controls.get(uid)?.out1.length && !plan.stairs.some((s) => s.includes(uid)) && !(shelly && local === '1') && t.role !== 'ind') continue;
      // Korrespondance brugt som almindelig afbryder (ingen trappekreds): klemme 2 bruges ikke
      if (up === 'korr' && local === '2' && !plan.stairs.some((s) => s.includes(uid))) continue;
      open.push({ label: t.label, pe: t.role === 'PE' });
    }
    if (open.length)
      issues.push({
        level: open.some((x) => x.pe) ? 'fejl' : 'advarsel',
        message: `${name(d.id)}: ${open.length > 1 ? 'klemmerne' : 'klemmen'} ${andList(open.map((x) => x.label))} er ikke forbundet.`,
        deviceIds: [d.id],
      });
    for (const m of d.smart ?? []) {
      const mt = moduleTerminals(m);
      for (const t of mt)
        if (t.required && !used.has(`M:${m.id}:${t.id}`))
          issues.push({ level: 'advarsel', message: `${name(d.id)}: ${m.name || getProduct(m.productId).name} – klemmen ${t.label} er ikke forbundet.`, deviceIds: [d.id] });
    }
  }
  // Farver: hvad fører lederen i det værste tilfælde (alle kontakter sluttet)?
  const max = build(ctx, { switches: {}, mcbOff: [] }, { off: new Set(), maxState: true, shellyOn: new Set() });
  for (const c of sheet.cables) {
    if (!isPowerCable(c)) continue;
    (plan.cores.get(c.id) ?? []).forEach((k, i) => {
      if (k.spare) return;
      const to = c.fromDeviceId ? plan.ends.get(c.fromDeviceId)?.get(endKey(c.id, i)) : undefined;
      const to2 = c.toDeviceId ? plan.ends.get(c.toDeviceId)?.get(endKey(c.id, i)) : undefined;
      const n = to && to !== 'X' ? node(c.fromDeviceId!, to) : to2 && to2 !== 'X' ? node(c.toDeviceId!, to2) : null;
      if (!n) return;
      const s = max.at(n);
      if (!s) return;
      const col = effectiveColor(k);
      const where = `kablet mellem ${name(c.fromDeviceId ?? '')} og ${name(c.toDeviceId ?? '')}`;
      if (k.color === 'gulgrøn' && (s.phases.size || s.neutrals.size))
        issues.push({ level: 'fejl', message: `Gul/grøn leder i ${where} bruges som ${s.phases.size ? 'fase' : 'nul'} – gul/grøn må kun være beskyttelsesleder.`, cableIds: [c.id] });
      else if (col === 'blå' && s.phases.size)
        issues.push({ level: 'advarsel', message: `Blå leder i ${where} fører fase (fx som tilbageleder) – ommærk den (brun/sort).`, cableIds: [c.id] });
      else if ((col === 'brun' || col === 'sort' || col === 'grå') && !s.phases.size && s.neutrals.size)
        issues.push({ level: 'advarsel', message: `${COLOR_LABEL[col][0].toUpperCase() + COLOR_LABEL[col].slice(1)} leder i ${where} bruges som nul – ommærk den til blå.`, cableIds: [c.id] });
      else if (k.color !== 'gulgrøn' && s.pe && !s.phases.size && !s.neutrals.size)
        issues.push({ level: 'advarsel', message: `${COLOR_LABEL[col]} leder i ${where} bruges som beskyttelsesleder – brug gul/grøn.`, cableIds: [c.id] });
    });
  }
  // Afbryder i nullen: lampen har fase, selv om alle afbrydere er slukket
  const min = build(ctx, { switches: {}, mcbOff: [] }, { off: new Set(), minState: true, shellyOn: new Set() });
  for (const d of sheet.devices) {
    if (profileOf(d) !== 'lamp') continue;
    if (plan.stairs.some((ch) => ch.some((s) => plan.controls.get(s)?.out1.includes(d.id)))) continue;
    const L = min.at(T(d.id, 'L'));
    const N = min.at(T(d.id, 'N'));
    const Nmax = max.at(T(d.id, 'N'));
    if (L?.phases.size && !N?.neutrals.size && Nmax?.neutrals.size)
      issues.push({ level: 'fejl', message: `${name(d.id)}: afbryderen bryder nullen – lampen har fase, selv om den er slukket. Afbryderen skal sidde i fasen.`, deviceIds: [d.id] });
  }
  // Nul fra flere grupper, grupper i parallel
  for (const s of net.src.values()) {
    if (s.neutrals.size >= 2 && !s.phases.size)
      issues.push({ level: 'advarsel', message: `Nul fra flere grupper er forbundet (gruppe ${[...s.neutrals].map((g) => groups.get(g)?.number).join(', ')}) – hver gruppe skal have sin egen nul.` });
    const pg = new Set([...s.phases].map((x) => x.split('|')[1]));
    if (pg.size >= 2 && new Set([...s.phases].map((x) => x.split('|')[0])).size === 1)
      issues.push({ level: 'fejl', message: `Gruppe ${[...pg].map((g) => groups.get(g)?.number).join(' og ')} er forbundet sammen – slår man den ene fra, er der stadig spænding.` });
  }
  for (const d of loadDevs) {
    const L = net.at(T(d.id, 'L'));
    const N = net.at(T(d.id, 'N'));
    if (!L?.phases.size || !N?.neutrals.size) continue;
    const lg = [...L.phases].map((x) => x.split('|')[1]);
    if (![...N.neutrals].some((g) => lg.includes(g)))
      issues.push({ level: 'advarsel', message: `${name(d.id)} får fase fra gruppe ${groups.get(lg[0])?.number} men nul fra en anden gruppe.`, deviceIds: [d.id] });
  }
  // Shelly uden nul
  for (const d of sheet.devices)
    for (const m of d.smart ?? []) {
      const p = getProduct(m.productId);
      if (!p.needsNeutral || !moduleTerminals(m).length) continue;
      if (!max.at(node(d.id, `M:${m.id}:N`))?.neutrals.size)
        issues.push({ level: 'advarsel', message: `${name(d.id)}: ${m.name || p.name} har ikke nul – modulet kræver nul.`, deviceIds: [d.id] });
    }
  // Stikkontakter: byttet fase/nul, manglende jord
  for (const [id, s] of sockets) {
    const did = unitDevice(id);
    const nm = id === did ? name(did) : `${name(did)} (stik)`;
    if (s.swapped) issues.push({ level: 'advarsel', message: `${nm}: fase og nul er byttet om.`, deviceIds: [did] });
    else if (s.live && !s.pe) issues.push({ level: 'fejl', message: `${nm}: har spænding, men jordklemmen er ikke forbundet til jord.`, deviceIds: [did] });
  }
  // Fjern dubletter (samme besked om de samme symboler og kabler)
  const seen = new Set<string>();
  const uniq = issues
    .filter((x) => {
      const k = [x.message, ...(x.deviceIds ?? []), ...(x.cableIds ?? [])].join('|');
      return seen.has(k) ? false : (seen.add(k), true);
    })
    // Ledere i dåsen (samme ramme) er ikke kabler på tegningen
    .map((x) => (x.cableIds?.some((id) => id.startsWith('dåse:')) ? { ...x, cableIds: x.cableIds.filter((id) => !id.startsWith('dåse:')) } : x));
  return { lamps, loads, sockets, tripped, conductors, liveTargets, shellyOn, issues: uniq };
}

/** "L", "L og N", "L, N og PE". */
const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} og ${xs[xs.length - 1]}` : (xs[0] ?? ''));

/** Samme besked om flere symboler (fx tre stikkontakter uden navn) bliver til én med "(3 steder)" (v0.37). */
export function mergeIssues(issues: WiringProblem[]): WiringProblem[] {
  const by = new Map<string, WiringProblem[]>();
  for (const x of issues) {
    const k = `${x.level}|${x.message}`;
    by.set(k, [...(by.get(k) ?? []), x]);
  }
  return [...by.values()].map((l) =>
    l.length === 1
      ? l[0]
      : {
          ...l[0],
          message: `${l[0].message.replace(/\.$/, '')} (${l.length} steder).`,
          deviceIds: [...new Set(l.flatMap((x) => x.deviceIds ?? []))],
          cableIds: [...new Set(l.flatMap((x) => x.cableIds ?? []))],
        },
  );
}
