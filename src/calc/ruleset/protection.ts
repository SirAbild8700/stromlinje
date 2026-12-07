/** Regeltjek: beskyttelse, tavle, dimensionering og belastning (flyttet fra rules.ts i v0.27). */
import { deviceHeight } from '../../model/heights';
import { maxOf, PHASES, supplyLoad } from '../supply';
import { getSymbol } from '../../symbols/library';
import { calcGroup } from '../dimension';
import { RP } from '../tables';
import type { Finding } from '../rules';
import type { RuleCtx } from './context';
import { isSocket, isBoard, ZONE1_ALLOWED, dev, uniqItems, fmt, hasRcd30, isDwelling } from './helpers';

export function protectionRules(ctx: RuleCtx) {
  const { project, T, b, allDevices, allUnits, run } = ctx;
  // RCD ≤ 30 mA
  run('rcd-30', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const f: Finding[] = [];
    for (const g of project.groups) {
      if (g.protection.ratingA > 32 || g.protection.type === 'ingen') continue;
      const r = hasRcd30(project, g);
      const items = uniqItems(allUnits.filter(({ d }) => d.groupId === g.id).map(({ s, d }) => dev(s, d)));
      const devs = allUnits.filter(({ d }) => d.groupId === g.id).map(({ d }) => d);
      const sockets = devs.some((d) => isSocket(d) && (d.props.ratedCurrentA ?? 13) <= 20);
      const lighting = devs.some((d) => ZONE1_ALLOWED.has(d.symbolId) && getSymbol(d.symbolId).category === 'Belysning');
      if (r.ok) continue;
      if (r.ma !== null) {
        f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number}: RCD på ${r.ma} mA – højst 30 mA er tilladt.` });
        continue;
      }
      if (sockets) f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number} (${g.name}) har stikkontakter, men ingen RCD ≤ 30 mA.` });
      else if (lighting && b.kind === 'enfamiliehus')
        f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number} (${g.name}) forsyner belysning i et enfamiliehus uden RCD ≤ 30 mA (411.3.4).` });
      else
        f.push({
          level: 'advarsel',
          groupId: g.id,
          items,
          message: `Gruppe ${g.number} (${g.name}) har sikring ≤ 32 A uden RCD ≤ 30 mA. Kun tilladt ved undtagelserne i § 35, stk. 5 (fx kun fast tilsluttet klasse II).`,
        });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle grupper op til 32 A har RCD ≤ 30 mA.' }];
  });

  // RCD type AC
  run('rcd-ac', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const f: Finding[] = [];
    for (const u of project.rcdUnits ?? []) if (u.type === 'AC') f.push({ level: 'fejl', items: [], message: `${u.name} er type AC.` });
    for (const g of project.groups)
      if (!g.rcdUnitId && (g.rcd.present || g.protection.type === 'RCBO') && g.rcd.type === 'AC')
        f.push({ level: 'fejl', groupId: g.id, items: [], message: `Gruppe ${g.number} har RCD type AC.` });
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen RCD af type AC.' }];
  });

  // Tavlens placering
  run('board-height', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const boards = allDevices.filter(({ d }) => isBoard(d));
    if (boards.length === 0) return { na: 'Ingen tavle på tegningen.' };
    const f: Finding[] = [];
    const max = T.rule(RP.boardMaxHeight);
    const lock = T.rule(RP.boardLockedBelow);
    for (const { s, d } of boards) {
      const h = deviceHeight(d, project.settings);
      if (h > max) f.push({ level: 'fejl', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm – beskyttelsesudstyret må højst sidde ${fmt(max)} mm over gulv.` });
      else if (h < lock) f.push({ level: 'advarsel', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm (under ${fmt(lock)} mm) – den skal være i et aflåseligt skab.` });
      else f.push({ level: 'ok', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm over gulv.` });
    }
    f.push({ level: 'info', items: [], message: 'Montagehøjden på tavlesymbolet bruges. Tjek højden på det øverste og nederste beskyttelsesudstyr.' });
    return f;
  });

  // Dimensionering
  run('dimensioning', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const f: Finding[] = [];
    let zeWarned = false;
    for (const g of project.groups) {
      const c = calcGroup(project, g, T);
      for (const ch of c.checks) {
        if (ch.id === 'rcd') continue; // dækkes af rcd-30
        if (ch.level !== 'fejl' && ch.level !== 'advarsel') continue;
        if (ch.id === 'ze') {
          if (zeWarned) continue;
          zeWarned = true;
          f.push({ level: 'advarsel', items: [], message: 'Ze er ikke angivet – Zs regnes kun for installationens kabler.' });
          continue;
        }
        const items = c.cables.map((x) => ({ sheetId: x.sheetId, ref: { kind: 'cable' as const, id: x.cableId } }));
        f.push({ level: ch.level, groupId: g.id, items, message: `Gruppe ${g.number}: ${ch.title}. ${ch.detail}` });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen fejl eller advarsler i dimensioneringen.' }];
  });

  // Samlet belastning pr. fase mod stikledningen
  run('supply-load', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const calcs = new Map(project.groups.map((g) => [g.id, calcGroup(project, g, T)]));
    const L = supplyLoad(project, calcs);
    const f: Finding[] = [];
    const main = L.mainFuseA;
    const used = L.phases === 1 ? (['L1'] as const) : PHASES;
    if (!main) f.push({ level: 'info', items: [], message: 'Angiv stikledningssikringen under Tavle → Forsyning for at tjekke den samlede belastning.' });
    for (const p of used) {
      const t = L.typical[p];
      const m = L.max[p];
      const both = m > t + 0.05 ? ` (${fmt(m, 1)} A hvis alt kører maks.)` : '';
      const name = L.phases === 1 ? 'Samlet' : p;
      if (main && t > main) f.push({ level: 'advarsel', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both} > stikledning ${main} A – overvej laststyring eller en større stikledning.` });
      else if (main) f.push({ level: 'ok', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both} ≤ stikledning ${main} A.` });
      else f.push({ level: 'info', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both}.` });
    }
    if (L.suggestion) {
      const names = L.suggestion.moves.map((mv) => `gruppe ${project.groups.find((g) => g.id === mv.groupId)?.number ?? '?'} ${mv.from} → ${mv.to}`);
      f.push({
        level: 'info',
        items: [],
        message: `Bedre fasefordeling: flyt ${names.join(', ')}. Største fase bliver ${fmt(maxOf(L.suggestion.after), 1)} A i stedet for ${fmt(maxOf(L.typical), 1)} A (kan gøres på tavlesiden).`,
      });
    }
    if (L.twoPhase) f.push({ level: 'info', items: [], message: `${L.twoPhase} tofaset(e) gruppe(r) er regnet på L1 og L2.` });
    if (L.unknown.length)
      f.push({ level: 'info', items: [], message: `${L.unknown.length} gruppe(r) uden kendt belastning er ikke med (${L.unknown.map((g) => g.number).join(', ')}) – angiv effekt på symbolerne eller Ib på gruppen.` });
    return f;
  });
}
