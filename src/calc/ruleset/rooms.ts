/** Regeltjek: stikkontakter, grupper, rum og køkken (flyttet fra rules.ts i v0.27). */
import { sheetUnits } from '../../assembly/units';
import { ZONE_ROOM_TYPES } from '../../model/catalog';
import { pointInPolygon, polygonArea } from '../../model/geometry';
import type { Device } from '../../model/types';
import { RI } from '../tables';
import { hasWorktop, runFrame, runLength, runPoint, runsAtDevice, worktopTop } from '../../furniture/geometry';
import { CONTENT_LABEL, isAppliance } from '../../furniture/catalog';
import { getSymbol } from '../../symbols/library';
import { RP } from '../tables';
import type { Finding } from '../rules';
import { groupCalc } from '../cache';
import type { RuleCtx } from './context';
import { isSocket, DWELLING_EXCLUDED_ROOMS, AREA_EXCLUDED_ROOMS, dev, uniqItems, fmt, roomOf, isDwelling } from './helpers';

export function roomsRules(ctx: RuleCtx) {
  const { project, T, b, groups, allUnits, run } = ctx;
  // Stikkontakter ved inventaret
  run('kitchen-furniture', () => {
    const P = (i: number) => T.get('inventar').values[i][0];
    const keep = P(RI.keepAway);
    const below = P(RI.belowWallCab);
    const f: Finding[] = [];
    let n = 0;
    for (const s of project.sheets) {
      if (!s.furniture?.length) continue;
      for (const d of sheetUnits(s)) {
        if (!isSocket(d) && d.symbolId !== 'komfur') continue;
        const here = runsAtDevice(s, d, project.settings);
        if (!here.length) continue;
        n++;
        const name = d.label || getSymbol(d.symbolId).name;
        const h = d.props.mountingHeightMm ?? 0;
        const item = [dev(s, d)];
        for (const { run, s: pos, module } of here) {
          if (hasWorktop(run) && h >= worktopTop(run)) {
            // Over bordpladen: ikke lige over kogeplade eller vask
            const fr = runFrame(run);
            run.modules.forEach((m, i) => {
              if (m.content !== 'kogeplade' && m.content !== 'vask') return;
              if (pos >= fr.starts[i] - keep && pos <= fr.starts[i] + m.widthMm + keep)
                f.push({ level: 'advarsel', items: item, message: `${name} sidder over ${m.content === 'vask' ? 'vasken' : 'kogepladen'} – flyt den mindst ${keep} mm til siden.` });
            });
          }
          if (run.kind === 'overskab' && h < run.bottomMm && h > run.bottomMm - below - 40 && d.furniturePlace === 'over-bord')
            f.push({ level: 'advarsel', items: item, message: `${name} sidder kun ${Math.round(run.bottomMm - h)} mm under overskabet – mindst ${below} mm (stikket skal kunne bruges).` });
          if (run.kind === 'overskab' && h >= run.bottomMm && h <= run.topMm && d.furniturePlace === 'over-bord')
            f.push({ level: 'advarsel', items: item, message: `${name} sidder bag overskabet (${h} mm, overskabet starter ${run.bottomMm} mm).` });
          // Bag en indbygget hvidevare
          if (module >= 0 && h < (hasWorktop(run) ? run.topMm : run.topMm - 400)) {
            const c = run.modules[module].content;
            if (isAppliance(c) && c !== 'kogeplade' && d.symbolId !== 'komfur')
              f.push({
                level: 'advarsel',
                items: item,
                message: `${name} sidder bag hvidevaren (${CONTENT_LABEL[c].toLowerCase()}) i modul ${module + 1} – sæt den i nabo-skabet, så den kan nås (eller brug flerpolet afbryder).`,
              });
          }
        }
      }
      // Hvidevarer uden stik/udtag i nærheden
      for (const run of s.furniture) {
        const fr = runFrame(run);
        run.modules.forEach((m, i) => {
          if (!isAppliance(m.content)) return;
          const s0 = fr.starts[i] - 700;
          const s1 = fr.starts[i] + m.widthMm + 700;
          const near = s.devices.some((d) => {
            if (!isSocket(d) && d.symbolId !== 'komfur') return false;
            return runsAtDevice(s, d, project.settings).some((x) => x.run.id === run.id && x.s >= s0 && x.s <= s1);
          });
          if (!near)
            f.push({
              level: 'info',
              items: [{ sheetId: s.id, ref: { kind: 'furniture', id: run.id } }],
              message: `${CONTENT_LABEL[m.content]} i modul ${i + 1}: ingen stikkontakt/udtag i nærheden – brug "Foreslå el" på inventaret.`,
            });
        });
      }
    }
    if (!n && !f.length) return { na: 'Ingen stikkontakter ved inventar.' };
    if (!f.some((x) => x.level === 'advarsel' || x.level === 'fejl')) f.unshift({ level: 'ok', items: [], message: `${n} stikkontakter/udtag ved inventaret sidder fornuftigt.` });
    return f;
  });

  // Sikring foran stikkontakter
  run('socket-fuse', () => {
    const sockets = allUnits.filter(({ d }) => isSocket(d));
    if (sockets.length === 0) return { na: 'Ingen stikkontakter.' };
    const f: Finding[] = [];
    for (const { s, d } of sockets) {
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      if (!g) {
        f.push({ level: 'info', items: [dev(s, d)], message: `${getSymbol(d.symbolId).name} har ingen gruppe – kan ikke tjekkes.` });
        continue;
      }
      const rated = d.props.ratedCurrentA ?? 13;
      const max = rated <= 13 ? 13 : rated <= 16 ? 16 : rated;
      if (g.protection.ratingA > max)
        f.push({
          level: 'fejl',
          groupId: g.id,
          items: [dev(s, d)],
          message: `Stikkontakt (${rated} A${d.props.ratedCurrentA ? '' : ', antaget'}) i gruppe ${g.number} har ${g.protection.ratingA} A foran sig – højst ${max} A.`,
        });
    }
    const assumed = sockets.some(({ d }) => d.props.ratedCurrentA === undefined);
    if (assumed) f.push({ level: 'info', items: [], message: 'Stikkontakter uden angivet mærkestrøm regnes som 13 A. Angiv 16 A under Egenskaber, hvis det er 16 A-stikkontakter.' });
    if (!f.some((x) => x.level === 'fejl')) f.unshift({ level: 'ok', items: [], message: 'Sikringerne foran stikkontakterne er ikke større end tilladt.' });
    return f;
  });

  // Stikkontakter med jord
  run('socket-earth', () => {
    const bad = allUnits.filter(({ d }) => d.symbolId === 'stik-1' && !d.props.selv);
    if (!allUnits.some(({ d }) => isSocket(d))) return { na: 'Ingen stikkontakter.' };
    if (bad.length === 0) return [{ level: 'ok', items: [], message: 'Alle stikkontakter har jord (eller er SELV).' }];
    return [
      {
        level: b.installation === 'ændring' ? 'advarsel' : 'fejl',
        items: bad.map(({ s, d }) => dev(s, d)),
        message: `${bad.length} stikkontakt(er) uden jord.${b.installation === 'ændring' ? ' Ved ændringer skal stikkontakter med beskyttelseskontakt tilsluttes virksom PE (§ 64); § 63 tillader i visse tilfælde at udelade PE.' : ''}`,
      },
    ];
  });

  // Antal grupper (§ 56)
  run('groups-count', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    if (b.installation === 'ændring') return { na: 'Ved ændringer gælder kravet kun for de ændrede dele – vurder selv.' };
    const roomArea =
      project.sheets.flatMap((s) => s.rooms).filter((r) => !AREA_EXCLUDED_ROOMS.has(r.type)).reduce((sum, r) => sum + polygonArea(r.points), 0) / 1e6;
    const area = b.dwellingAreaM2 ?? roomArea;
    if (area <= 0) return { na: 'Boligarealet kendes ikke – angiv BBR-areal eller tegn rummene.' };
    const per = T.rule(RP.m2PerGroup);
    const min = T.rule(RP.minGroups);
    const required = Math.max(min, Math.ceil(area / per - 1e-9));
    const counted = project.groups.filter((g) => {
      const c = groupCalc(project, g.id, T)!;
      return c.kind === 'stikkontakter' || c.kind === 'belysning';
    });
    const src = b.dwellingAreaM2 !== undefined ? 'BBR-areal' : 'summen af de tegnede rum (angiv BBR-areal for et præcist tjek)';
    const msg = `${counted.length} grupper til stikkontakter/belysning; ${fmt(area, 1)} m² (${src}) kræver mindst ${required}.`;
    return [{ level: counted.length >= required ? 'ok' : 'fejl', items: [], message: msg }];
  });

  // Stikkontakter pr. rum (§ 57)
  run('sockets-per-room', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const rooms = project.sheets.flatMap((s) => s.rooms.filter((r) => !ZONE_ROOM_TYPES.has(r.type) && r.points.length >= 3).map((r) => ({ s, r })));
    if (rooms.length === 0) return { na: 'Ingen rum tegnet.' };
    const per = T.rule(RP.m2PerSocket);
    const max = T.rule(RP.maxSocketsPerRoom);
    const dbl = T.rule(RP.doubleSocketCount);
    const f: Finding[] = [];
    for (const { s, r } of rooms) {
      if (DWELLING_EXCLUDED_ROOMS.has(r.type)) continue;
      const sockets = sheetUnits(s).filter((d) => isSocket(d) && roomOf(s, d)?.id === r.id);
      const count = sockets.reduce((n, d) => n + (dbl > 1 ? (getSymbol(d.symbolId).defaults?.quantity ?? 1) : 1), 0);
      const roomItem = { sheetId: s.id, ref: { kind: 'room' as const, id: r.id } };
      if (r.type === 'baderum' || r.type === 'vådrum') {
        f.push({
          level: count >= 1 ? 'ok' : 'advarsel',
          items: [roomItem],
          message: count >= 1 ? `${r.name}: ${count} stikkontakt(er).` : `${r.name}: ingen stikkontakt – kræves, medmindre rummet er for lille til at andre krav kan overholdes (stk. 4).`,
        });
        continue;
      }
      const area = polygonArea(r.points) / 1e6;
      const required = Math.min(max, Math.ceil(area / per - 1e-9));
      f.push({
        level: count >= required ? 'ok' : 'fejl',
        items: [roomItem],
        message: `${r.name} (${fmt(area, 1)} m²): ${count} ${count === 1 ? 'stikkontakt' : 'stikkontakter'}, kræver ${required}.`,
      });
    }
    return f.length ? f : { na: 'Ingen rum omfattet.' };
  });

  // Køkken (§ 57, stk. 2)
  run('kitchen', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const kitchens = project.sheets.flatMap((s) => s.rooms.filter((r) => r.type === 'køkken').map((r) => ({ s, r })));
    if (kitchens.length === 0) return { na: 'Intet rum af typen køkken.' };
    const f: Finding[] = [];
    const need = T.rule(RP.kitchenSockets);
    const needGroups = T.rule(RP.kitchenGroups);
    for (const { s, r } of kitchens) {
      // Med bordplade i køkkenet tælles kun stik ved bordpladen (køkkenregionen).
      const worktops = (s.furniture ?? []).filter((f) => hasWorktop(f) && f.kind !== 'vaskeskab' && pointInPolygon(runPoint(f, runLength(f) / 2, f.depthMm / 2), r.points));
      const atWorktop = (d: Device) => {
        const here = runsAtDevice(s, d, project.settings).map((x) => x.run);
        return here.some((f) => worktops.includes(f)) && (d.props.mountingHeightMm ?? 0) >= Math.min(...worktops.map((f) => f.topMm));
      };
      const sockets = sheetUnits(s).filter((d) => isSocket(d) && roomOf(s, d)?.id === r.id && (!worktops.length || atWorktop(d)));
      const dbl = T.rule(RP.doubleSocketCount);
      const count = sockets.reduce((n, d) => n + (dbl > 1 ? (getSymbol(d.symbolId).defaults?.quantity ?? 1) : 1), 0);
      const grp = new Set(sockets.map((d) => d.groupId).filter(Boolean));
      const items = uniqItems([{ sheetId: s.id, ref: { kind: 'room' as const, id: r.id } }, ...sockets.map((d) => dev(s, d))]);
      if (count < need)
        f.push({ level: 'fejl', items, message: `${r.name}: ${count} stikkontakter${worktops.length ? ' ved bordpladen' : ''} – mindst ${need} i køkkenregionen.` });
      if (grp.size < needGroups)
        f.push({
          level: b.installation === 'ændring' ? 'advarsel' : 'fejl',
          items,
          message: `${r.name}: stikkontakterne er på ${grp.size} ${grp.size === 1 ? 'gruppe' : 'grupper'} – mindst ${needGroups}.${b.installation === 'ændring' ? ' Ved ændringer må op til to nye stikkontakter dog tilføjes uden fordeling (§ 66).' : ''}`,
        });
      if (count >= need && grp.size >= needGroups)
        f.push({ level: 'ok', items, message: `${r.name}: ${count} stikkontakter${worktops.length ? ' ved bordpladen' : ''} på ${grp.size} grupper.` });
      if (!worktops.length) f.push({ level: 'info', items: [], message: `${r.name}: tegn bordpladen (Inventar), så tælles kun stikkontakterne ved bordpladen.` });
    }
    return f;
  });
}
