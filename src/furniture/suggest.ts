/**
 * Forslag til el ved en række inventar: stikkontakter over bordpladen, stik/udtag til hvidevarerne
 * (i nabo-skabet, så stikket kan nås), lys under overskabe og stik i overskabet til lyset.
 */
import type { Device, FurniturePlace, FurnitureRun, Group, Point, ProjectSettings, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { APPLIANCE_SYMBOL, CONTENT_LABEL, isAppliance } from './catalog';
import { furnitureHeight, runFrame, runPoint } from './geometry';

export interface Suggestion {
  key: string;
  symbolId: string;
  /** Symbolets midte på tegningen. */
  x: number;
  y: number;
  rotationDeg: number;
  place: FurniturePlace | null;
  heightMm?: number;
  label: string;
  reason: string;
  groupId?: string;
}

/** Rotation, så et vægsymbol vender ind mod `into`. */
const rotationFor = (into: Point) => (((Math.atan2(-into.x, into.y) * 180) / Math.PI) % 360 + 360) % 360;

export function suggestForRun(
  sheet: Sheet,
  run: FurnitureRun,
  settings: ProjectSettings,
  opts: { socketEveryMm: number; keepAwayMm: number; overWorktopMm: number; groups: Group[]; activeGroupId?: string | null },
): Suggestion[] {
  const f = runFrame(run);
  const size = settings.symbolSizeMm;
  const out: Suggestion[] = [];
  const into = { x: -f.n.x, y: -f.n.y };
  const rotWall = rotationFor(into);
  const kitchenGroups = opts.groups.filter((g) => /køk/i.test(g.name));
  const socketGroups = kitchenGroups.length >= 2 ? kitchenGroups : opts.activeGroupId ? opts.groups.filter((g) => g.id === opts.activeGroupId) : [];
  let gi = 0;
  const nextGroup = () => (socketGroups.length ? socketGroups[gi++ % socketGroups.length].id : undefined);
  /** Vægsymbol på væggen bag rækken ved s (midten ligger ½ symbol ude fra væggen). */
  const onWall = (s: number) => {
    const m = runPoint(run, s, 0);
    return { x: m.x + f.n.x * (size / 2), y: m.y + f.n.y * (size / 2) };
  };
  const add = (sg: Omit<Suggestion, 'heightMm'> & { fixedHeightMm?: number }) => {
    const probe: Device = { id: 'p', symbolId: sg.symbolId, x: sg.x, y: sg.y, rotationDeg: sg.rotationDeg, mirrored: false, label: '', props: {} };
    const h = sg.place ? furnitureHeight(sheet, probe, sg.place, settings, opts.overWorktopMm) : null;
    // Spring over, hvis der allerede står samme slags symbol tæt ved.
    const dup = sheet.devices.some((d) => d.symbolId === sg.symbolId && Math.hypot(d.x - sg.x, d.y - sg.y) < 250 && (d.furniturePlace ?? null) === sg.place);
    if (dup) return;
    const { fixedHeightMm, ...rest } = sg;
    out.push({ ...rest, heightMm: h ?? fixedHeightMm });
  };
  const neighbours = (i: number) => {
    const cand = [i - 1, i + 1].filter((j) => j >= 0 && j < run.modules.length);
    // Helst et modul uden hvidevare (vask og skuffer er fine)
    return cand.sort((a, b) => Number(isAppliance(run.modules[a].content)) - Number(isAppliance(run.modules[b].content)));
  };
  const mid = (i: number) => f.starts[i] + run.modules[i].widthMm / 2;
  const base = run.kind === 'underskab' || run.kind === 'oe';

  // Hvidevarer: symbolet (til belastningen) og stik/udtag, der kan nås.
  run.modules.forEach((m, i) => {
    const sym = APPLIANCE_SYMBOL[m.content];
    if (sym) {
      const sd = getSymbol(sym);
      const pos = sd.wallMounted ? onWall(mid(i)) : runPoint(run, mid(i), run.depthMm / 2);
      const appH = sd.wallMounted
        ? undefined
        : m.content === 'kogeplade'
          ? run.topMm + (run.worktopMm ?? 0)
          : Math.round((run.bottomMm + run.topMm) / 2);
      add({
        key: `app-${i}`,
        symbolId: sym,
        x: pos.x,
        y: pos.y,
        rotationDeg: sd.wallMounted ? rotWall : 0,
        place: null,
        fixedHeightMm: appH,
        label: CONTENT_LABEL[m.content],
        reason: `${CONTENT_LABEL[m.content]} i modul ${i + 1} (effekt til belastningen)`,
      });
    }
    if (!isAppliance(m.content)) return;
    if (m.content === 'kogeplade') {
      const p = onWall(mid(i));
      add({ key: `udtag-${i}`, symbolId: 'komfur', x: p.x, y: p.y, rotationDeg: rotWall, place: 'i-underskab', label: 'Komfurudtag', reason: 'Fast tilslutning af kogepladen under bordpladen' });
      return;
    }
    if (run.kind === 'hoejskab') {
      const p = onWall(mid(i));
      add({ key: `stik-${i}`, symbolId: 'stik-1j', x: p.x, y: p.y, rotationDeg: rotWall, place: 'i-hoejskab', label: `Stik til ${CONTENT_LABEL[m.content].toLowerCase()}`, reason: 'Øverst i højskabet, så stikket kan nås', groupId: nextGroup() });
      return;
    }
    if (run.kind === 'overskab') {
      const p = onWall(mid(i));
      add({ key: `stik-${i}`, symbolId: 'stik-1j', x: p.x, y: p.y, rotationDeg: rotWall, place: 'i-overskab', label: `Stik til ${CONTENT_LABEL[m.content].toLowerCase()}`, reason: 'I overskabet', groupId: nextGroup() });
      return;
    }
    if (base) {
      const nb = neighbours(i)[0];
      const s = nb !== undefined ? mid(nb) : mid(i);
      const p = run.kind === 'oe' ? runPoint(run, s, -size / 2) : onWall(s);
      add({
        key: `stik-${i}`,
        symbolId: 'stik-1j',
        x: p.x,
        y: p.y,
        rotationDeg: run.kind === 'oe' ? rotationFor(f.n) : rotWall,
        place: 'i-underskab',
        label: `Stik til ${CONTENT_LABEL[m.content].toLowerCase()}`,
        reason: nb !== undefined ? `I nabo-skabet (modul ${nb + 1}), så stikket kan nås, når hvidevaren er sat ind` : 'I skabet',
        groupId: nextGroup(),
      });
    }
  });

  // Stikkontakter over bordpladen – ikke over kogeplade eller vask.
  if (run.kind === 'underskab' && (run.worktopMm ?? 0) > 0) {
    const blocked = run.modules
      .map((m, i) => ({ m, s0: f.starts[i], s1: f.starts[i] + m.widthMm }))
      .filter((x) => x.m.content === 'kogeplade' || x.m.content === 'vask')
      .map((x) => [x.s0 - opts.keepAwayMm, x.s1 + opts.keepAwayMm] as [number, number]);
    // Frie stykker
    const free: [number, number][] = [];
    let cur = 0;
    for (const [a, b] of blocked.sort((p, q) => p[0] - q[0])) {
      if (a > cur) free.push([cur, a]);
      cur = Math.max(cur, b);
    }
    if (cur < f.length) free.push([cur, f.length]);
    for (const [a, b] of free) {
      const len = b - a;
      if (len < 300) continue;
      const n = Math.max(1, Math.round(len / opts.socketEveryMm));
      for (let k = 0; k < n; k++) {
        const s = a + (len * (k + 0.5)) / n;
        const p = onWall(s);
        add({
          key: `bord-${Math.round(s)}`,
          symbolId: 'stik-2j',
          x: p.x,
          y: p.y,
          rotationDeg: rotWall,
          place: 'over-bord',
          label: 'Dobbelt stikkontakt over bordpladen',
          reason: 'Køkkenregionen (BEK 1082 § 57, stk. 2) – fordelt på den frie bordplade',
          groupId: nextGroup(),
        });
      }
    }
  }

  // Overskabe: lys under skabene og stik i skabet til lyset.
  if (run.kind === 'overskab') {
    const c = runPoint(run, f.length / 2, run.depthMm * 0.7);
    add({ key: 'lys', symbolId: 'armatur-led', x: c.x, y: c.y, rotationDeg: (run.rotationDeg + 360) % 360, place: 'under-overskab', label: 'LED-lys under overskabene', reason: 'Arbejdslys over bordpladen' });
    const lightModule = run.modules.findIndex((m) => m.content !== 'emhætte');
    if (lightModule >= 0) {
      const p = onWall(mid(lightModule));
      add({ key: 'lys-stik', symbolId: 'stik-1j', x: p.x, y: p.y, rotationDeg: rotWall, place: 'i-overskab', label: 'Stik i overskab til lys', reason: 'Til driver/lys i og under overskabene', groupId: opts.activeGroupId ?? undefined });
    }
  }
  // Spejlskab: udtag til lys/stik i spejlskabet.
  if (run.kind === 'spejlskab') {
    const c = runPoint(run, f.length / 2, run.depthMm / 2);
    add({ key: 'spejl', symbolId: 'daase', x: c.x, y: c.y, rotationDeg: 0, place: 'oven-paa', label: 'Udtag til spejlskab', reason: 'Strøm til lys/stik i spejlskabet' });
  }
  return out;
}
