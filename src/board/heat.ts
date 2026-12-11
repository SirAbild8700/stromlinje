/**
 * Varme i tavlen: effekttab fra komponenter og ledere og et vejledende bud på temperaturstigningen.
 * Forenklet metode: ΔT = P / (k · A_eff), hvor A_eff er tavlens overflade vægtet efter montage.
 */
import { dcCalcs, groupCalc } from '../calc/cache';
import { type CheckLevel } from '../calc/dimension';
import { BH, BL, TT, type Tables } from '../calc/tables';
import type { BoardDesign, BoardItem, Project } from '../model/types';
import { itemLabel } from './catalog';
import { boardGeom, routeAll } from './layout';

export interface ItemLoss {
  itemId: string;
  label: string;
  /** Strøm pr. pol (A), hvis kendt. */
  currentA: number | null;
  ratingA: number | null;
  lossW: number;
  /** Strømmen er anslået med belastningsgraden. */
  estimated: boolean;
}

export interface BoardHeat {
  items: ItemLoss[];
  wiresW: number;
  totalW: number;
  maxLossW: number | null;
  /** Effektiv overflade (m²). */
  areaM2: number;
  k: number;
  deltaT: number;
  insideC: number;
  limitC: number;
  level: CheckLevel;
  messages: string[];
  /** Strøm pr. pol for hver komponent (bruges også til ledernes tab). */
  currents: Map<string, number>;
  size: { w: number; h: number; d: number };
}

export function boardHeat(board: BoardDesign, project: Project, T: Tables): BoardHeat {
  const L = (i: number) => T.get('tavle-effekttab').values[i][0];
  const H = (i: number) => T.get('tavle-varme').values[i][0];
  const rdf = H(BH.rdf);
  const groupI = new Map<string, { i: number; est: boolean; inA: number; phase: string }>();
  for (const g of project.groups) {
    const c = groupCalc(project, g.id, T)!;
    const inA = g.protection.ratingA || 16;
    groupI.set(g.id, c.ib !== null ? { i: c.ib, est: false, inA, phase: g.phase } : { i: inA * rdf, est: true, inA, phase: g.phase });
  }
  // Strøm pr. fase for et sæt grupper → strømmen i den mest belastede pol.
  const perPole = (ids: string[]) => {
    const ph = { L1: 0, L2: 0, L3: 0 };
    let est = false;
    for (const id of ids) {
      const x = groupI.get(id);
      if (!x) continue;
      est ||= x.est;
      if (x.phase === '3-faset' || x.phase === '2-faset') (ph.L1 += x.i), (ph.L2 += x.i), (ph.L3 += x.i);
      else ph[(x.phase as 'L1' | 'L2' | 'L3') in ph ? (x.phase as 'L1') : 'L1'] += x.i;
    }
    return { i: Math.max(ph.L1, ph.L2, ph.L3), est };
  };
  const dc = dcCalcs(project, T);
  const items: ItemLoss[] = [];
  const currents = new Map<string, number>();
  const scaled = (perPoleW: number, poles: number, i: number, inA: number) => perPoleW * poles * Math.pow(i / Math.max(inA, 0.1), 2);
  for (const it of board.items) {
    let lossW = 0;
    let cur: number | null = null;
    let rating: number | null = it.ratingA ?? null;
    let est = false;
    const g = it.groupId ? project.groups.find((x) => x.id === it.groupId) : undefined;
    switch (it.kind) {
      case 'mcb':
      case 'rcbo':
      case 'rcd': {
        if (it.kind === 'rcd' && it.rcdUnitId) {
          const u = project.rcdUnits?.find((x) => x.id === it.rcdUnitId);
          const r = perPole(project.groups.filter((x) => x.rcdUnitId === it.rcdUnitId).map((x) => x.id));
          cur = r.i;
          est = r.est;
          rating = u?.ratingA ?? rating ?? 40;
        } else if (g) {
          const x = groupI.get(g.id)!;
          cur = x.i;
          est = x.est;
          rating = it.kind === 'rcd' ? Math.max(25, x.inA) : x.inA;
        } else if (rating) {
          cur = rating * rdf;
          est = true;
        }
        const per = it.kind === 'mcb' ? L(BL.mcb) : it.kind === 'rcbo' ? L(BL.rcbo) : L(BL.rcd);
        if (cur !== null && rating) lossW = it.lossW !== undefined ? it.lossW * Math.pow(cur / rating, 2) : scaled(per, it.poles, cur, rating);
        break;
      }
      case 'hovedafbryder': {
        const r = perPole(project.groups.map((x) => x.id));
        cur = r.i;
        est = r.est;
        rating = it.ratingA ?? project.settings.supply.mainFuseA ?? 63;
        lossW = it.lossW !== undefined ? it.lossW * Math.pow(cur / rating, 2) : scaled(L(BL.main), it.poles, cur, rating);
        break;
      }
      case 'psu': {
        const s = project.dcSupplies?.find((x) => x.id === it.dcSupplyId);
        if (s) {
          const out = (dc.get(s.id)?.loadA ?? 0) * s.outputV;
          const eff = s.efficiency && s.efficiency > 0 ? s.efficiency : 0.88;
          lossW = it.lossW ?? out * (1 / eff - 1) + L(BL.psuIdle);
          cur = dc.get(s.id)?.loadA ?? 0;
          rating = s.ratedA;
        } else lossW = it.lossW ?? L(BL.psuIdle);
        break;
      }
      case 'smart':
        lossW = it.lossW ?? L(BL.smart);
        break;
      case 'overspænding':
        lossW = it.lossW ?? L(BL.surge);
        break;
      case 'måler':
        lossW = it.lossW ?? T.get('tavle-tjek').values[TT.meterW][0];
        break;
      case 'omskifter': {
        // Strømmen gennem omskifteren: hele tavlen eller de valgte grupper.
        const part = project.boardParts?.find((x) => x.id === it.partId);
        const ids = part?.groupIds?.length ? part.groupIds : project.groups.map((x) => x.id);
        const r = perPole(ids);
        cur = r.i;
        est = r.est;
        rating = part?.ratingA ?? it.ratingA ?? 40;
        lossW = it.lossW !== undefined ? it.lossW * Math.pow(cur / rating, 2) : scaled(T.get('tavle-tjek').values[TT.switchPoleW][0], it.poles, cur, rating);
        break;
      }
      case 'stik':
        lossW = it.lossW ?? L(BL.socket);
        break;
      case 'andet':
        lossW = it.lossW ?? L(BL.other);
        break;
      default:
        lossW = it.lossW ?? 0;
    }
    if (cur !== null) currents.set(it.id, cur);
    items.push({ itemId: it.id, label: itemLabel(it, project), currentA: cur, ratingA: rating, lossW: Math.round(lossW * 100) / 100, estimated: est });
  }
  // Ledere: I²·R med strømmen fra komponenten i den ene ende.
  const rho = H(BH.rho);
  const routes = routeAll(board);
  let wiresW = 0;
  // Strøm i en leder: komponenten længst ude bestemmer (den mindste af endernes strømme).
  // Jordledere fører ikke strøm i normal drift; nulledere ud til en gruppe har gruppens strøm.
  const byNumber = new Map(project.groups.map((x) => [`Gr. ${x.number}`, groupI.get(x.id)?.i ?? 0]));
  for (const w of board.wires) {
    const r = routes.get(w.id);
    if (!r || w.kind === 'PE') continue;
    const ends = [w.from, w.to].map((t) => ('itemId' in t ? currents.get(t.itemId) : t.label ? byNumber.get(t.label) : undefined)).filter((x): x is number => x !== undefined && x > 0);
    if (!ends.length) continue;
    const i = Math.min(...ends);
    wiresW += i * i * ((rho * r.length) / 1000 / Math.max(w.crossSectionMm2, 0.1));
  }
  wiresW = Math.round(wiresW * 100) / 100;
  const totalW = Math.round((items.reduce((s, x) => s + x.lossW, 0) + wiresW) * 10) / 10;
  // Overflade
  const geom = boardGeom(board);
  const w = geom.W / 1000;
  const h = geom.H / 1000;
  const d = board.depthMm / 1000;
  const areaM2 =
    board.mounting === 'indbygget'
      ? H(BH.fFront) * w * h
      : H(BH.fFront) * w * h + H(BH.fSide) * 2 * d * h + H(BH.fTop) * w * d + H(BH.fBottom) * w * d;
  const k = board.material === 'metal' ? H(BH.kMetal) : H(BH.kPlast);
  const deltaT = areaM2 > 0 ? totalW / (k * areaM2) : 0;
  const insideC = board.ambientC + deltaT;
  const limitC = H(BH.limitC);
  const messages: string[] = [];
  let level: CheckLevel = 'ok';
  const max = board.maxLossW ?? null;
  if (max !== null) {
    if (totalW > max) {
      level = 'fejl';
      messages.push(`Effekttabet ${fmt(totalW)} W er større end tavlens ${fmt(max)} W.`);
    } else if (totalW > 0.9 * max) {
      level = 'advarsel';
      messages.push(`Effekttabet ${fmt(totalW)} W er tæt på tavlens ${fmt(max)} W.`);
    }
  } else messages.push('Skriv tavlens største effekttab fra databladet for at sammenligne.');
  if (insideC > limitC) {
    if (level === 'ok') level = 'advarsel';
    messages.push(
      `Ca. ${fmt(insideC)} °C inde i tavlen (over ${fmt(limitC)} °C). Automatsikringer er normalt kalibreret ved 30 °C, og strømforsyninger skal ofte nedskrives ved høj temperatur – se databladene, eller vælg en større tavle.`,
    );
  }
  if (items.some((x) => x.estimated)) messages.push(`Nogle strømme er anslået med belastningsgrad ${fmt(rdf * 100)} % (Ib ukendt).`);
  return { items, wiresW, totalW, maxLossW: max, areaM2, k, deltaT, insideC, limitC, level, messages, currents, size: { w: geom.W, h: geom.H, d: board.depthMm } };
}

const fmt = (n: number) => n.toLocaleString('da-DK', { maximumFractionDigits: 1 });

/** Plads på skinnerne. */
export function boardSpace(board: BoardDesign) {
  const total = board.rows * board.modulesPerRow;
  const used = board.items.reduce((s, i) => s + i.width, 0);
  return { total, used, free: total - used, reservePct: total ? ((total - used) / total) * 100 : 0 };
}

export type { BoardItem };
