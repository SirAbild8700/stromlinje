/** Regeltjek: bad og bruser (flyttet fra rules.ts i v0.27). */
import { deviceHeight, deviceMountPoint } from '../../model/heights';
import type { Device, Sheet } from '../../model/types';
import { getSymbol } from '../../symbols/library';
import { zoneAt } from '../zones';
import type { Finding } from '../rules';
import type { RuleCtx } from './context';
import { isSocket, isSwitch, ZONE1_ALLOWED, dev, fmt, ipWater, hasRcd30, roomOf } from './helpers';

export function bathRules(ctx: RuleCtx) {
  const { project, groups, zonesBySheet, allDevices, allUnits, run } = ctx;
  // Bad og bruser
  const bathRooms = project.sheets.flatMap((s) => s.rooms.filter((r) => r.type === 'baderum').map((r) => ({ s, r })));
  const anyZones = [...zonesBySheet.values()].some((z) => z.length > 0);
  run('bath-zones', () => {
    if (bathRooms.length === 0 && !anyZones) return { na: 'Intet baderum.' };
    const f: Finding[] = [];
    for (const { s, r } of bathRooms) {
      const z = (zonesBySheet.get(s.id) ?? []).filter((x) => x.roomId === r.id);
      f.push(
        z.length
          ? { level: 'ok', items: [{ sheetId: s.id, ref: { kind: 'room', id: r.id } }], message: `${r.name}: ${z.length} bad/bruser tegnet.` }
          : {
              level: 'advarsel',
              items: [{ sheetId: s.id, ref: { kind: 'room', id: r.id } }],
              message: `${r.name}: tegn badekar/brusebassin (Hus → Rum ved klik → Hjørner, type badekar/brusebassin) eller placér symbolet Bruser for at kunne tjekke områderne.`,
            },
      );
    }
    for (const [sid, zs] of zonesBySheet)
      for (const z of zs)
        if (!z.roomId)
          f.push({
            level: 'info',
            items: [{ sheetId: sid, ref: z.source.kind === 'room' ? { kind: 'room', id: z.source.id } : { kind: 'device', id: z.source.id } }],
            message: 'Et bad/en bruser ligger ikke i et rum af typen baderum – områderne afgrænses ikke af væggene.',
          });
    return f;
  });

  const zoneOfDevice = (s: Sheet, d: Device) => {
    const zs = zonesBySheet.get(s.id) ?? [];
    if (!zs.length || d.symbolId === 'bruser') return null;
    return zoneAt(zs, deviceMountPoint(d, project.settings), deviceHeight(d, project.settings));
  };

  run('bath-rcd', () => {
    const inBath = allDevices.filter(({ s, d }) => d.symbolId !== 'bruser' && (roomOf(s, d)?.type === 'baderum' || zoneOfDevice(s, d)));
    if (inBath.length === 0) return { na: 'Intet el-materiel i rum med bad eller bruser.' };
    const f: Finding[] = [];
    const byGroup = new Map<string, { s: Sheet; d: Device }[]>();
    for (const x of inBath) {
      if (x.d.props.selv || x.d.dcSupplyId) continue;
      const key = x.d.groupId ?? '';
      (byGroup.get(key) ?? byGroup.set(key, []).get(key)!).push(x);
    }
    for (const [gid, xs] of byGroup) {
      const items = xs.map(({ s, d }) => dev(s, d));
      if (!gid) {
        f.push({ level: 'advarsel', items, message: `${xs.length} symbol(er) i baderummet har ingen gruppe – RCD kan ikke tjekkes.` });
        continue;
      }
      const g = groups.get(gid)!;
      const r = hasRcd30(project, g);
      f.push(
        r.ok
          ? { level: 'ok', groupId: gid, items, message: `Gruppe ${g.number} har RCD ≤ 30 mA.` }
          : { level: 'fejl', groupId: gid, items, message: `Gruppe ${g.number} forsyner materiel i baderummet uden RCD ≤ 30 mA.` },
      );
    }
    return f;
  });

  run('bath-equipment', () => {
    if (!anyZones) return { na: 'Ingen områder tegnet.' };
    const f: Finding[] = [];
    // Pr. funktion: en stikkontakt i en afbryder-komponent vurderes som stikkontakt.
    for (const { s, d } of allUnits) {
      const z = zoneOfDevice(s, d);
      if (!z) continue;
      const name = getSymbol(d.symbolId).name;
      const it = [dev(s, d)];
      const selv = !!d.props.selv;
      const psu = d.dcSupplyId ? project.dcSupplies?.find((x) => x.id === d.dcSupplyId) : undefined;
      if (psu) {
        // Lavvolt-enhed: SELV/PELV DC fra en forsyning i tavlen (uden for område 0 og 1).
        const v = psu.outputV;
        if (z.zone === 0)
          f.push(
            psu.system === 'SELV' && v <= 30
              ? { level: 'advarsel', items: it, message: `${name} i område 0 (${psu.name}, SELV ${fmt(v)} V DC): kun fast monteret materiel, der er egnet til området.` }
              : { level: 'fejl', items: it, message: `${name} sidder i område 0 – her kræves SELV højst 30 V DC (${psu.name} er ${psu.system} ${fmt(v)} V).` },
          );
        else if (z.zone === 1)
          f.push(
            v <= 60
              ? { level: 'ok', items: it, message: `${name} i område 1 (${psu.system} ${fmt(v)} V DC, forsyning i tavlen).` }
              : { level: 'fejl', items: it, message: `${name} i område 1: lavvoltudstyr må højst have 60 V DC.` },
          );
        else f.push({ level: 'ok', items: it, message: `${name} i område 2 (${psu.system} ${fmt(v)} V DC).` });
        continue;
      }
      if (z.zone === 0) {
        f.push(selv ? { level: 'advarsel', items: it, message: `${name} i område 0: kun SELV ≤ 12 V, fast monteret og egnet til området.` } : { level: 'fejl', items: it, message: `${name} sidder i område 0 – kun SELV ≤ 12 V-materiel er tilladt.` });
      } else if (z.zone === 1) {
        if (isSocket(d) || isSwitch(d))
          f.push(selv ? { level: 'advarsel', items: it, message: `${name} i område 1: kun SELV/PELV ≤ 25 V med forsyningskilde uden for område 0 og 1.` } : { level: 'fejl', items: it, message: `${name} sidder i område 1 – stikkontakter og afbrydere er ikke tilladt.` });
        else if (d.symbolId.startsWith('daase'))
          f.push({ level: 'advarsel', items: it, message: `${name} i område 1: kun samledåser til materiel, der er tilladt i område 0 og 1.` });
        else if (!ZONE1_ALLOWED.has(d.symbolId) && !selv)
          f.push({ level: 'fejl', items: it, message: `${name} sidder i område 1 – kun fast monteret materiel som belysning, ventilation, håndklædevarmer, vandvarmer, pumper og boblebad.` });
        else f.push({ level: 'ok', items: it, message: `${name} i område 1 (tilladt materiel).` });
      } else {
        if (isSocket(d) && !selv)
          f.push({ level: 'fejl', items: it, message: `${name} sidder i område 2 – stikkontakter er ikke tilladt (undtagen SELV og shaverstikkontakter efter EN 61558-2-5).` });
        else if (d.symbolId === 'shaver') f.push({ level: 'ok', items: it, message: `${name} i område 2 (tilladt).` });
        else f.push({ level: 'ok', items: it, message: `${name} i område 2.` });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Intet materiel i område 0, 1 eller 2.' }];
  });

  run('bath-ip', () => {
    if (!anyZones) return { na: 'Ingen områder tegnet.' };
    const f: Finding[] = [];
    for (const { s, d } of allDevices) {
      const z = zoneOfDevice(s, d);
      if (!z) continue;
      const need = z.zone === 0 ? 7 : 4;
      const w = ipWater(d.props.ipRating);
      const name = getSymbol(d.symbolId).name;
      if (d.symbolId === 'shaver' && z.zone === 2) {
        f.push({ level: 'info', items: [dev(s, d)], message: `${name} i område 2: kravet om IPX4 gælder ikke, hvis den sidder, så direkte vandsprøjt fra bruseren er usandsynligt.` });
        continue;
      }
      if (w === null)
        f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} i område ${z.zone}: angiv kapslingsklasse (mindst IPX${need}).` });
      else if (w < need)
        f.push({ level: 'fejl', items: [dev(s, d)], message: `${name} i område ${z.zone} har ${d.props.ipRating} – mindst IPX${need} kræves.` });
      else f.push({ level: 'ok', items: [dev(s, d)], message: `${name} i område ${z.zone}: ${d.props.ipRating}.` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Intet materiel i område 0, 1 eller 2.' }];
  });
}
