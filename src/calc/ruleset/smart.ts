/** Regeltjek: smarthome (flyttet fra rules.ts i v0.27). */
import { unitDevice } from '../../assembly/units';
import type { Device } from '../../model/types';
import { isLowVoltageSymbol } from '../dc';
import { getSymbol } from '../../symbols/library';
import { getProduct } from '../../smart/catalog';
import { channelLimitW, channelLoad } from '../../smart/check';
import type { Finding } from '../rules';
import type { RuleCtx } from './context';
import { dev } from './helpers';

export function smartRules(ctx: RuleCtx) {
  const { project, groups, allDevices, run } = ctx;
  // --- Smarthome -------------------------------------------------------------------------
  const hosts = allDevices.filter(({ d }) => (d.smart?.length ?? 0) > 0);
  const modules = hosts.flatMap(({ s, d }) => (d.smart ?? []).map((m) => ({ s, d, m, p: getProduct(m.productId) })));
  const noSmart = { na: 'Ingen smarthome-moduler.' };
  const mName = (x: { d: Device; m: { name?: string }; p: { name: string } }) =>
    `${x.p.name}${x.m.name ? ` "${x.m.name}"` : ''} i ${getSymbol(x.d.symbolId).name.toLowerCase()}`;

  run('smart-load', () => {
    const relays = modules.filter((x) => x.p.outputs > 0);
    if (relays.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of relays) {
      let total = 0;
      x.m.channels.forEach((_, i) => {
        const l = channelLoad(x.s, x.m, i);
        total += l.watts;
        const lim = channelLimitW(x.p, l.lighting);
        const items = [dev(x.s, x.d), ...l.devices.map((d) => dev(x.s, d))];
        if (l.devices.length === 0) return;
        if (lim !== null && l.watts > lim)
          f.push({ level: 'fejl', items, message: `${mName(x)}, kanal ${i + 1}: ${l.watts} W > ${Math.round(lim)} W${x.p.kind === 'dimmer' && l.lighting ? ' (LED)' : ''}.` });
        else if (l.unknown.length)
          f.push({ level: 'info', items, message: `${mName(x)}, kanal ${i + 1}: ${l.unknown.length} last(er) uden angivet effekt – angiv effekt for at tjekke belastningen.` });
        else f.push({ level: 'ok', items, message: `${mName(x)}, kanal ${i + 1}: ${l.watts} W${lim !== null ? ` af ${Math.round(lim)} W` : ''}.` });
      });
      if (x.p.totalA && total > x.p.totalA * 230)
        f.push({ level: 'fejl', items: [dev(x.s, x.d)], message: `${mName(x)}: samlet ${total} W > ${x.p.totalA * 230} W (${x.p.totalA} A i alt).` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen kanaler har laster endnu.' }];
  });

  run('smart-fuse', () => {
    const relays = modules.filter((x) => x.p.outputs > 0 && x.p.maxA);
    if (relays.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of relays) {
      // Gruppen: værtens gruppe, ellers lasternes.
      const gids = new Set<string>();
      if (x.d.groupId) gids.add(x.d.groupId);
      for (const ch of x.m.channels) for (const id of ch.loadDeviceIds) {
        const g = x.s.devices.find((d) => d.id === id)?.groupId;
        if (g) gids.add(g);
      }
      if (gids.size === 0) {
        f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: ingen gruppe – sikringen kan ikke tjekkes.` });
        continue;
      }
      for (const gid of gids) {
        const g = groups.get(gid);
        if (!g) continue;
        const limit = x.p.dryContact ? x.p.maxA! : Math.min(x.p.maxA!, x.p.totalA ?? Infinity);
        if (g.protection.ratingA > limit)
          f.push({
            level: 'advarsel',
            groupId: gid,
            items: [dev(x.s, x.d)],
            message: `${mName(x)}: gruppe ${g.number} er sikret med ${g.protection.ratingA} A, men modulet tåler ${limit} A. Brug mindre sikring, eller sørg for at belastningen ikke kan overstige modulets data.`,
          });
        else f.push({ level: 'ok', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: ${g.protection.ratingA} A ≤ ${limit} A.` });
      }
    }
    return f;
  });

  run('smart-neutral', () => {
    const need = modules.filter((x) => x.p.needsNeutral && x.p.mount === 'indbygning');
    if (need.length === 0) return noSmart;
    return need.map((x) =>
      x.m.neutralAvailable
        ? { level: 'ok' as const, items: [dev(x.s, x.d)], message: `${mName(x)}: nul er ført frem.` }
        : {
            level: x.d.symbolId.startsWith('afb-') ? ('advarsel' as const) : ('info' as const),
            items: [dev(x.s, x.d)],
            message: `${mName(x)} kræver nul – markér "Der er nul (N) i dåsen", når det er sikret${x.d.symbolId.startsWith('afb-') ? ' (afbryderdåser har ofte ikke N)' : ''}.`,
          },
    );
  });

  run('smart-links', () => {
    if (modules.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of modules) {
      if (x.p.kind === 'energimåler') {
        if (!x.m.measuresSupply && !(x.m.measuresGroupIds?.length))
          f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: angiv, hvad energimåleren måler.` });
        continue;
      }
      // Lavvoltsensorer på 230 V-indgange
      for (const inp of x.m.inputs) {
        const sw = inp.switchDeviceId ? x.s.devices.find((d) => d.id === unitDevice(inp.switchDeviceId!)) : undefined;
        if (sw && isLowVoltageSymbol(sw.symbolId) && !x.p.lowVoltage)
          f.push({
            level: 'fejl',
            items: [dev(x.s, x.d), dev(x.s, sw)],
            message: `${getSymbol(sw.symbolId).name} er indgang på ${mName(x)}, hvis indgange har 230 V. Brug en lavvolt-indgang (fx Shelly Plus Uni eller i4 DC), så sensorkredsen forbliver SELV.`,
          });
      }
      const empty = x.m.channels.filter((c) => c.loadDeviceIds.length === 0).length;
      if (empty) f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: ${empty} kanal(er) uden last.` });
      else if (x.p.outputs > 0) f.push({ level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: alle kanaler har last.` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle moduler er forbundet.' }];
  });

  run('smart-bulb', () => {
    const bulbs = modules.filter((x) => x.p.kind === 'pære');
    if (bulbs.length === 0) return { na: 'Ingen smarte pærer.' };
    const f: Finding[] = [];
    for (const x of bulbs) {
      const sw = x.s.cables
        .filter((c) => c.fromDeviceId === x.d.id || c.toDeviceId === x.d.id)
        .map((c) => (c.fromDeviceId === x.d.id ? c.toDeviceId : c.fromDeviceId))
        .map((id) => x.s.devices.find((d) => d.id === id))
        .filter((d): d is Device => !!d && d.symbolId.startsWith('afb-') && !(d.smart?.length));
      f.push(
        sw.length
          ? { level: 'advarsel', items: [dev(x.s, x.d), ...sw.map((d) => dev(x.s, d))], message: `${mName(x)} er forbundet til en almindelig afbryder – pæren mister forbindelsen, når der slukkes.` }
          : { level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: ingen almindelig afbryder i forbindelsen.` },
      );
    }
    return f;
  });

  run('smart-hub', () => {
    const zig = modules.filter((x) => x.p.radio === 'Zigbee');
    const zigSymbols = allDevices.filter(({ d }) => d.symbolId === 'smart-kontakt');
    if (zig.length + zigSymbols.length === 0) return { na: 'Ingen Zigbee-enheder.' };
    const hubs = allDevices.filter(({ d }) => d.symbolId === 'smart-hub');
    return hubs.length
      ? [{ level: 'ok', items: hubs.map(({ s, d }) => dev(s, d)), message: `${zig.length + zigSymbols.length} Zigbee-enhed(er) og ${hubs.length} hub(s).` }]
      : [{ level: 'advarsel', items: [], message: `${zig.length + zigSymbols.length} Zigbee-enhed(er), men ingen hub på tegningen.` }];
  });

  run('smart-em', () => {
    const ems = modules.filter((x) => x.p.kind === 'energimåler');
    if (ems.length === 0) return { na: 'Ingen energimålere.' };
    const f: Finding[] = [];
    for (const x of ems) {
      const ct = x.p.ctMaxA ?? 0;
      if (x.m.measuresSupply) {
        const main = project.settings.supply.mainFuseA;
        if (!main) f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: angiv stikledningssikringen på tavlesiden for at tjekke strømtransformerne.` });
        else if (main > ct) f.push({ level: 'fejl', items: [dev(x.s, x.d)], message: `${mName(x)}: stikledningen er sikret med ${main} A, men strømtransformerne måler højst ${ct} A.` });
        else f.push({ level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: ${main} A ≤ ${ct} A.` });
        if (x.p.phases === 1 && project.settings.supply.phases === 3)
          f.push({ level: 'advarsel', items: [dev(x.s, x.d)], message: `${mName(x)} er enfaset, men forsyningen er trefaset – brug en trefaset måler (fx Pro 3EM) til hovedforsyningen.` });
      }
      for (const gid of x.m.measuresGroupIds ?? []) {
        const g = groups.get(gid);
        if (!g) continue;
        f.push(
          g.protection.ratingA > ct
            ? { level: 'fejl', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: gruppe ${g.number} (${g.protection.ratingA} A) er større end strømtransformernes ${ct} A.` }
            : { level: 'ok', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: gruppe ${g.number} (${g.protection.ratingA} A) ≤ ${ct} A.` },
        );
      }
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Energimålerne har ingen angivne målepunkter.' }];
  });
}
