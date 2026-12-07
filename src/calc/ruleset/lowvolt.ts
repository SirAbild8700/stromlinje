/** Regeltjek: lavvolt (selv/pelv) (flyttet fra rules.ts i v0.27). */
import { isLowVoltageSymbol, parallelLengthMm } from '../dc';
import { LV } from '../tables';
import { getSymbol } from '../../symbols/library';
import type { Finding } from '../rules';
import { dcCalcs } from '../cache';
import type { RuleCtx } from './context';
import { isLvCable, dev, fmt } from './helpers';

export function lowvoltRules(ctx: RuleCtx) {
  const { project, T, groups, allDevices, allCables, run } = ctx;
  // --- Lavvolt (SELV/PELV) ---------------------------------------------------------
  const supplies = project.dcSupplies ?? [];
  const lvDevices = allDevices.filter(({ d }) => d.dcSupplyId || isLowVoltageSymbol(d.symbolId));
  const dc = dcCalcs(project, T);
  const lvT = T.get('lavvolt');
  const devById = new Map(allDevices.map((x) => [x.d.id, x]));
  const dName = (id: string) => {
    const x = devById.get(id);
    return x ? x.d.label || getSymbol(x.d.symbolId).name : '?';
  };
  const lvNa = { na: 'Ingen lavvolt-forsyninger eller -enheder.' };

  run('lv-supply', () => {
    if (!supplies.length && !lvDevices.length) return lvNa;
    const f: Finding[] = [];
    if (!supplies.length) f.push({ level: 'advarsel', items: lvDevices.map(({ s, d }) => dev(s, d)), message: `${lvDevices.length} lavvolt-enhed(er), men ingen forsyning. Opret en under Grupper → Lavvolt-forsyninger.` });
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      if (!x.groupId) f.push({ level: 'advarsel', items: [], message: `${x.name}: angiv hvilken 230 V-gruppe der føder forsyningen.` });
      else if (!groups.has(x.groupId)) f.push({ level: 'advarsel', items: [], message: `${x.name}: gruppen, der fødte forsyningen, findes ikke længere.` });
      if (c.devices.length && !c.boardFound) f.push({ level: 'advarsel', items: [], message: `${x.name}: der er ingen tavle på tegningen at regne fra – sæt tavlesymbolet ind.` });
      if (x.outputV > 120) f.push({ level: 'fejl', items: [], message: `${x.name}: ${fmt(x.outputV)} V DC er over grænsen for ekstra lav spænding (120 V ripplefri DC).` });
      else if (x.outputV > 60)
        f.push({ level: 'advarsel', items: [], message: `${x.name}: over 60 V DC skal de spændingsførende dele have grundbeskyttelse (isolation eller kapsling) – 414.4.5.` });
    }
    const missing = lvDevices.filter(({ d }) => !d.dcSupplyId || !supplies.some((x) => x.id === d.dcSupplyId));
    if (missing.length && supplies.length)
      f.push({ level: 'advarsel', items: missing.map(({ s, d }) => dev(s, d)), message: `${missing.length} lavvolt-enhed(er) har ingen forsyning angivet.` });
    if (supplies.length)
      f.push({ level: 'info', items: [], message: 'Tjek at forsyningerne er sikkerhedstransformere/SELV-strømforsyninger (fx mærket EN 61558-2-6 eller -2-16) – se tjeklisten.' });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: `${supplies.length} forsyning(er) med gruppe og tavle.` });
    return f;
  });

  run('lv-load', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    const warnPct = lvT.values[LV.loadWarnPct][0];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      const items = c.devices.map((d) => ({ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } }));
      const txt = `${x.name}: ${fmt(c.loadA, 2)} A af ${fmt(x.ratedA, 2)} A (${fmt(c.loadPct)} %)`;
      if (!c.devices.length) f.push({ level: 'info', items: [], message: `${x.name}: ingen enheder tilknyttet endnu.` });
      else if (c.loadPct > 100) f.push({ level: 'fejl', items, message: `${txt} – forsyningen er overbelastet.` });
      else if (c.loadPct > warnPct) f.push({ level: 'advarsel', items, message: `${txt} – lidt reserve tilbage.` });
      else f.push({ level: 'ok', items, message: `${txt}.` });
      const unknown = c.devices.filter((d) => d.currentA === 0 && !(devById.get(d.deviceId)?.d.symbolId === 'sensor-door'));
      if (unknown.length)
        f.push({ level: 'info', items: unknown.map((d) => ({ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } })), message: `${x.name}: ${unknown.length} enhed(er) uden strømforbrug angivet.` });
    }
    return f;
  });

  run('lv-voltage', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    const maxDrop = lvT.values[LV.maxDropPct][0];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      for (const d of c.devices) {
        const it = [{ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } }];
        if (d.voltageV === null) {
          f.push({ level: 'advarsel', items: it, message: `${dName(d.deviceId)} (${x.name}) er ikke forbundet til tavlen med et kabel fra forsyningen – spændingen kan ikke regnes.` });
          continue;
        }
        const drop = ((x.outputV - d.voltageV) / x.outputV) * 100;
        const vTxt = `${fmt(d.voltageV, 2)} V (fald ${fmt(drop, 1)} %, ${fmt(d.pathLengthM, 1)} m kabel)`;
        if (d.minV !== null) {
          if (d.voltageV < d.minV) f.push({ level: 'fejl', items: it, message: `${dName(d.deviceId)}: ${vTxt} – under enhedens mindste spænding ${fmt(d.minV, 1)} V.` });
          else if (drop > 0.0001) f.push({ level: 'ok', items: it, message: `${dName(d.deviceId)}: ${vTxt} ≥ ${fmt(d.minV, 1)} V.` });
        } else if (drop > maxDrop) f.push({ level: 'advarsel', items: it, message: `${dName(d.deviceId)}: ${vTxt} – mere end ${fmt(maxDrop)} %. Angiv enhedens mindste spænding, eller brug større tværsnit.` });
      }
      if (c.lowest && !f.some((y) => y.items.some((i) => i.ref.id === c.lowest!.deviceId)))
        f.push({ level: 'ok', items: [{ sheetId: c.lowest.sheetId, ref: { kind: 'device', id: c.lowest.deviceId } }], message: `${x.name}: laveste spænding ${fmt(c.lowest.voltageV!, 2)} V ved ${dName(c.lowest.deviceId)}.` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen enheder tilknyttet forsyningerne endnu.' }];
  });

  run('lv-cable', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      const limit = x.fuseA ?? x.ratedA;
      for (const r of c.cables) {
        const it = [{ sheetId: r.sheetId, ref: { kind: 'cable' as const, id: r.cableId } }];
        const cab = allCables.find((y) => y.c.id === r.cableId)!.c;
        const label = `${cab.spec.type} ${fmt(cab.spec.crossSectionMm2, 2)} mm²`;
        if (r.capacityA === null) {
          f.push({ level: 'info', items: it, message: `${label}: ingen strømværdi for tværsnittet – tjek kablets datablad.` });
          continue;
        }
        if (r.currentA > r.capacityA) f.push({ level: 'fejl', items: it, message: `${label} fører ${fmt(r.currentA, 2)} A – mere end de ca. ${fmt(r.capacityA, 1)} A, lederen tåler.` });
        else if (limit > r.capacityA)
          f.push({
            level: 'advarsel',
            items: it,
            message: `${label} tåler ca. ${fmt(r.capacityA, 1)} A, men ${x.name} kan levere ${fmt(limit, 1)} A${x.fuseA ? ' (DC-sikring)' : ''}. Sæt en mindre DC-sikring, brug større tværsnit, eller sørg for at forsyningen begrænser strømmen.`,
          });
      }
      if (c.cables.length && !f.some((y) => y.items.some((i) => c.cables.some((r) => r.cableId === i.ref.id))))
        f.push({ level: 'ok', items: [], message: `${x.name}: kablerne kan bære forsyningens strøm (${fmt(limit, 1)} A).` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen lavvoltkabler endnu.' }];
  });

  run('lv-separation', () => {
    const lv = allCables.filter(({ c }) => isLvCable(c));
    if (!lv.length) return { na: 'Ingen lavvoltkabler.' };
    const f: Finding[] = [];
    const near = lvT.values[LV.nearMm][0];
    const minLen = lvT.values[LV.nearLenMm][0];
    const shared = new Set(['i installationsrør', 'i kabelkanal', 'på kabelbakke']);
    for (const { s, c } of lv) {
      for (const p of s.cables) {
        if (p.spec.kind !== 'stærkstrøm' || p.dcSupplyId) continue;
        const len = parallelLengthMm(c.points, p.points, near);
        if (len < minLen) continue;
        const it = [
          { sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } },
          { sheetId: s.id, ref: { kind: 'cable' as const, id: p.id } },
        ];
        const what = `${c.spec.type} (lavvolt) og ${p.spec.type} (230 V)`;
        if (shared.has(c.routing) && c.routing === p.routing)
          f.push({
            level: 'advarsel',
            items: it,
            message: `${what} ligger ${c.routing} sammen over ca. ${fmt(len / 1000, 1)} m. Lavvoltlederne skal være isoleret for 230 V (fx et 300/500 V-kabel med kappe), eller kredsene skal adskilles med skillevæg eller eget rør/kanal.`,
          });
        else
          f.push({
            level: 'info',
            items: it,
            message: `${what} følges ad over ca. ${fmt(len / 1000, 1)} m. Hold dem adskilt i dåser og føringer, eller brug lavvoltkabel med kappe og isolation for 230 V.`,
          });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen lavvoltkabler ligger tæt op ad 230 V-kabler på tegningen.' }];
  });
}
