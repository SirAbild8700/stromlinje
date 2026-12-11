/**
 * Regeltjek: tavlens forbindelser (v0.32) – ledere på de rigtige klemmer, overspændingsbeskyttelse (SPD),
 * bimålere og omskiftere mellem to forsyninger. Grænserne står i tabellen 'tavle-tjek'.
 */
import { itemLabel, partPoles, WIRE_KIND_LABEL } from '../../board/catalog';
import { routeAll } from '../../board/layout';
import { buildNet, exitsIn, itemNodes, nodeKey, pathItems, reach, suppliesIn, wiresAt, type BoardNet } from '../../board/net';
import { conductorClass, defAt, fitsTerminal, FN_LABEL, sideDefs } from '../../board/terminals';
import type { BoardDesign, BoardItem, BoardPart, Group } from '../../model/types';
import type { Finding } from '../rules';
import { TT } from '../tables';
import type { RuleCtx } from './context';
import { fmt } from './helpers';

const isPhase = (fn: string | undefined) => !!fn && conductorClass(fn as never) === 'fase';

export function boardRules(ctx: RuleCtx) {
  const { project, T, run } = ctx;
  const boards = project.boards ?? [];
  const parts = project.boardParts ?? [];
  const tt = (i: number) => T.get('tavle-tjek').values[i][0];
  const nets = new Map<string, BoardNet>();
  const netOf = (b: BoardDesign) => nets.get(b.id) ?? (nets.set(b.id, buildNet(b, project)), nets.get(b.id)!);
  const routes = new Map<string, ReturnType<typeof routeAll>>();
  const routesOf = (b: BoardDesign) => routes.get(b.id) ?? (routes.set(b.id, routeAll(b)), routes.get(b.id)!);
  const placedOf = (p: BoardPart) => boards.flatMap((b) => b.items.filter((i) => i.partId === p.id).map((it) => ({ b, it })));
  const at = (b: BoardDesign, it: BoardItem) => ({ boardId: b.id, itemId: it.id });
  const connected = (net: BoardNet, k: string) => (net.adj.get(k) ?? []).some((v) => v.kind !== 'link');
  const groupsOf = (ids: string[] | undefined) => (ids ?? []).map((id) => project.groups.find((g) => g.id === id)).filter((g): g is Group => !!g);
  const notPlaced = (p: BoardPart): Finding => ({ level: 'info', items: [], message: `${p.name}: ikke sat i et tavledesign endnu – så kan forbindelserne ikke tjekkes (Tavle → Tavledesign).` });

  run('board-terminals', () => {
    const withWires = boards.filter((b) => b.wires.length);
    if (!withWires.length) return { na: 'Ingen ledere tegnet i et tavledesign.' };
    const f: Finding[] = [];
    let checked = 0;
    for (const b of withWires)
      for (const w of b.wires)
        for (const t of [w.from, w.to]) {
          if (!('itemId' in t)) continue;
          const it = b.items.find((i) => i.id === t.itemId);
          if (!it) continue;
          const name = `${b.name}: ${itemLabel(it, project)}`;
          const d = defAt(it, t.side, t.pole);
          if (!d) {
            f.push({ level: 'advarsel', items: [], board: { boardId: b.id, wireId: w.id }, message: `${name}: en leder sidder på en klemme, der ikke findes i klemmeplanen – tegn den om.` });
            continue;
          }
          if (d.fn) checked++;
          if (!fitsTerminal(d, w.kind))
            f.push({
              level: 'fejl',
              items: [],
              board: { boardId: b.id, wireId: w.id },
              message: `${name}: ${WIRE_KIND_LABEL[w.kind]} sidder på klemme ${d.label}, som er til ${FN_LABEL[d.fn!]}.`,
            });
          if (d.maxMm2 && w.crossSectionMm2 > d.maxMm2)
            f.push({
              level: 'advarsel',
              items: [],
              board: { boardId: b.id, wireId: w.id },
              message: `${name}: ${fmt(w.crossSectionMm2)} mm² er større, end klemme ${d.label} tager (${fmt(d.maxMm2)} mm²).`,
            });
        }
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: `${checked} lederender sidder på klemmer med den rigtige funktion.` });
    return f;
  });

  run('board-spd', () => {
    const spdParts = parts.filter((p) => p.kind === 'spd');
    const placed = boards.flatMap((b) => b.items.filter((i) => i.kind === 'overspænding').map((it) => ({ b, it, p: parts.find((x) => x.id === it.partId) })));
    if (!spdParts.length && !placed.length) return { na: 'Ingen overspændingsbeskyttelse i projektet.' };
    const f: Finding[] = [];
    for (const p of spdParts) if (!placedOf(p).length) f.push(notPlaced(p));
    for (const { b, it, p } of placed) {
      const name = `${b.name}: ${itemLabel(it, project)}`;
      const type1 = p?.spdType === '1' || p?.spdType === '1+2';
      const tName = `type ${p?.spdType ?? '2'}`;
      const net = netOf(b);
      const r = routesOf(b);
      const lenM = (ws: { id: string }[]) => Math.max(0, ...ws.map((w) => r.get(w.id)?.length ?? 0)) / 1000;
      const prot = sideDefs(it, 'top')
        .map((d, i) => ({ d, i, ws: wiresAt(b, it.id, 'top', i) }))
        .filter((x) => x.d.fn && (isPhase(x.d.fn) || x.d.fn === 'N'));
      const open = prot.filter((x) => !x.ws.length);
      if (open.length === prot.length) {
        f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${name}: ingen ledere til faser og nul – SPD'en beskytter ikke noget endnu.` });
        continue;
      }
      if (open.length) f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${name}: klemme ${open.map((x) => x.d.label).join(', ')} er ikke forbundet.` });
      const peDefs = sideDefs(it, 'bottom')
        .map((d, i) => ({ d, i }))
        .filter((x) => x.d.fn === 'PE' || x.d.role === 'jord');
      const peWs = peDefs.flatMap((x) => wiresAt(b, it.id, 'bottom', x.i));
      if (!peWs.length) f.push({ level: 'fejl', items: [], board: at(b, it), message: `${name}: ingen forbindelse til jord (PE) – uden jord kan SPD'en ikke lede overspændingen væk.` });
      const minPe = tt(type1 ? TT.spdPe1 : TT.spdPe2);
      const minLine = tt(type1 ? TT.spdLine1 : TT.spdLine2);
      for (const w of peWs)
        if (w.crossSectionMm2 < minPe)
          f.push({ level: 'fejl', items: [], board: { boardId: b.id, wireId: w.id }, message: `${name}: jordlederen er ${fmt(w.crossSectionMm2)} mm² – mindst ${fmt(minPe)} mm² for ${tName}.` });
      for (const x of prot)
        for (const w of x.ws)
          if (w.crossSectionMm2 < minLine)
            f.push({
              level: 'fejl',
              items: [],
              board: { boardId: b.id, wireId: w.id },
              message: `${name}: lederen til ${x.d.label} er ${fmt(w.crossSectionMm2)} mm² – mindst ${fmt(minLine)} mm² for ${tName}.`,
            });
      if (peWs.length) {
        const a = Math.max(0, ...prot.map((x) => lenM(x.ws)));
        const c = lenM(peWs);
        const max = tt(TT.spdLeadM);
        const txt = `ca. ${fmt(a + c, 2)} m (${fmt(a, 2)} m til faserne/nullen + ${fmt(c, 2)} m til jord)`;
        if (a + c > max)
          f.push({
            level: 'advarsel',
            items: [],
            board: at(b, it),
            message: `${name}: tilslutningslederne er ${txt} – hold dem under ${fmt(max, 1)} m, fx ved at sætte SPD'en tæt ved hovedafbryderen og jordskinnen.`,
          });
        else f.push({ level: 'ok', items: [], board: at(b, it), message: `${name}: forbundet med jord, tilslutningslederne er ${txt}.` });
      }
      // Sidder SPD'en efter en fejlstrømsafbryder?
      const starts = prot.filter((x) => x.ws.length && isPhase(x.d.fn)).map((x) => nodeKey({ itemId: it.id, side: 'top', pole: x.i }));
      if (starts.length) {
        const rr = reach(net, starts, { block: new Set([it.id]) });
        const sup = suppliesIn(net, rr);
        const rcds = sup.length ? pathItems(rr, sup[0]).map((id) => net.items.get(id)).filter((x) => x && (x.kind === 'rcd' || x.kind === 'rcbo')) : [];
        if (rcds.length)
          f.push(
            type1
              ? { level: 'advarsel', items: [], board: at(b, it), message: `${name}: en SPD ${tName} efter en fejlstrømsafbryder anbefales ikke – flyt den foran (534.4.7).` }
              : { level: 'info', items: [], board: at(b, it), message: `${name}: sidder efter en fejlstrømsafbryder, som så skal tåle stødstrøm på mindst 3 kA (fx type S) – se databladet (534.4.7).` },
          );
      }
    }
    return f;
  });

  run('board-meter', () => {
    const ms = parts.filter((p) => p.kind === 'maaler');
    if (!ms.length) return { na: 'Ingen bimålere i projektet.' };
    const f: Finding[] = [];
    for (const p of ms) {
      const gs = groupsOf(p.groupIds);
      if (!gs.length) f.push({ level: 'info', items: [], message: `${p.name}: vælg hvilke grupper måleren måler (Tavle → Overspænding, målere og omskiftere).` });
      for (const g of gs) {
        if ((p.phases ?? 1) === 1 && (g.phase === '3-faset' || g.phase === '2-faset'))
          f.push({ level: 'fejl', items: [], groupId: g.id, message: `${p.name} er 1-faset, men gruppe ${g.number} er ${g.phase} – vælg en 3-faset måler.` });
        if (p.ratingA && g.protection.ratingA > p.ratingA)
          f.push({ level: 'fejl', items: [], groupId: g.id, message: `${p.name} tåler ${fmt(p.ratingA)} A, men gruppe ${g.number} er sikret med ${fmt(g.protection.ratingA)} A.` });
      }
      const placed = placedOf(p);
      if (!placed.length) f.push(notPlaced(p));
      for (const { b, it } of placed) {
        const net = netOf(b);
        const ins = itemNodes(it, (d) => d.role === 'ind' && isPhase(d.fn)).filter((k) => connected(net, k));
        const outs = itemNodes(it, (d) => d.role === 'ud' && isPhase(d.fn)).filter((k) => connected(net, k));
        if (!ins.length && !outs.length) {
          f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${b.name}: ${p.name} har ingen ledere på faserne endnu.` });
          continue;
        }
        const block = new Set([it.id]);
        const rIn = reach(net, ins, { block });
        const rOut = reach(net, outs, { block });
        const inSup = ins.length > 0 && suppliesIn(net, rIn).length > 0;
        const outSup = outs.length > 0 && suppliesIn(net, rOut).length > 0;
        if (!inSup && outSup)
          f.push({ level: 'fejl', items: [], board: at(b, it), message: `${b.name}: ${p.name} vender forkert – forsyningen kommer ind på udgangen. Byt ind og ud, ellers tæller måleren forkert.` });
        else if (inSup && outSup) f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${b.name}: strømmen kan gå uden om ${p.name} – en leder forbinder ind- og udgangen.` });
        else if (!inSup) f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${b.name}: ${p.name} er ikke forbundet til forsyningen.` });
        else f.push({ level: 'ok', items: [], board: at(b, it), message: `${b.name}: ${p.name} vender rigtigt (forsyning ind foroven).` });
        if (inSup && gs.length && b.wires.some((w) => [w.from, w.to].some((t) => 'edge' in t && t.label?.startsWith('Gr. ')))) {
          const exits = exitsIn(net, rOut);
          const missing = gs.filter((g) => !exits.has(`Gr. ${g.number}`));
          if (missing.length)
            f.push({
              level: 'advarsel',
              items: [],
              board: at(b, it),
              message: `${b.name}: gruppe ${missing.map((g) => g.number).join(', ')} går ikke gennem ${p.name}. Tegn lederne om i tavledesigneren – en automatsikring på en fælles kamskinne skal have sin egen fødning for at kunne måles alene.`,
            });
          const extra = project.groups.filter((g) => exits.has(`Gr. ${g.number}`) && !gs.includes(g));
          if (extra.length) f.push({ level: 'info', items: [], board: at(b, it), message: `${b.name}: ${p.name} måler også gruppe ${extra.map((g) => g.number).join(', ')}.` });
        }
      }
    }
    return f;
  });

  run('board-changeover', () => {
    const cs = parts.filter((p) => p.kind === 'omskifter');
    if (!cs.length) return { na: 'Ingen omskifter i projektet.' };
    const f: Finding[] = [];
    const three = (project.settings.supply.phases ?? 1) === 3;
    for (const p of cs) {
      const src2 = p.source2 || 'forsyning II';
      const placed = placedOf(p);
      // Afbryder den alle spændingsførende ledere (også nullen)?
      const switchesN = placed.length ? placed.every(({ it }) => sideDefs(it, 'bottom').some((d) => d.fn === 'N' && d.role === 'fælles')) : partPoles(p) === 2 || partPoles(p) === 4;
      const enough = three ? partPoles(p) >= 4 || (placed.length > 0 && placed.every(({ it }) => sideDefs(it, 'bottom').filter((d) => d.role === 'fælles').length >= 4)) : switchesN;
      if (!switchesN || !enough)
        f.push({
          level: 'fejl',
          items: [],
          message: `${p.name}: skal afbryde alle spændingsførende ledere inkl. nul (${three ? '4-polet' : '2-polet'}), så nettet og ${src2} ikke hænger sammen gennem nullen (463.1.4 og 551.6.2).`,
        });
      const sel = groupsOf(p.groupIds);
      const need = sel.length ? Math.max(...sel.map((g) => g.protection.ratingA || 0)) : (project.settings.supply.mainFuseA ?? 0);
      if (p.ratingA && need && p.ratingA < need)
        f.push({
          level: 'advarsel',
          items: [],
          message: `${p.name}: mærkestrømmen ${fmt(p.ratingA)} A er mindre end ${sel.length ? 'sikringen på de valgte grupper' : 'stikledningssikringen'} (${fmt(need)} A).`,
        });
      if (!placed.length) f.push(notPlaced(p));
      for (const { b, it } of placed) {
        const net = netOf(b);
        const nodes = (role: string, pred: (fn?: string) => boolean = () => true) => itemNodes(it, (d) => d.role === role && pred(d.fn));
        const i1 = nodes('kilde1');
        const i2 = nodes('kilde2');
        const com = nodes('fælles');
        const loose = [
          !i1.some((k) => connected(net, k)) && 'forsyning I (nettet)',
          !i2.some((k) => connected(net, k)) && `forsyning II (${src2})`,
          !com.some((k) => connected(net, k)) && 'udgangen',
        ].filter(Boolean);
        if (loose.length) f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${b.name}: ${p.name} – ${loose.join(', ')} er ikke tilsluttet.` });
        // Kan de to forsyninger komme sammen uden om omskifteren?
        const open = { switchPos: 'open' as const };
        const rII = reach(net, i2.filter((k) => connected(net, k)), open);
        const rI = reach(net, i1.filter((k) => connected(net, k)), open);
        const ph = (ks: string[]) => ks.filter((k) => isPhase(defOf(it, k)?.fn));
        if (i1.some((k) => rII.seen.has(k)) || ph(com).some((k) => rII.seen.has(k)))
          f.push({ level: 'fejl', items: [], board: at(b, it), message: `${b.name}: ${src2} er forbundet uden om ${p.name} – nettet og ${src2} kan komme i parallel.` });
        else if (ph(com).some((k) => rI.seen.has(k)))
          f.push({ level: 'fejl', items: [], board: at(b, it), message: `${b.name}: udgangen på ${p.name} er forbundet direkte til nettet – omskifteren er kortsluttet.` });
        else if (com.some((k) => rI.seen.has(k) || rII.seen.has(k)))
          f.push({ level: 'advarsel', items: [], board: at(b, it), message: `${b.name}: nullen går uden om ${p.name} – før nul til grupperne gennem omskifteren.` });
        else if (!loose.length) f.push({ level: 'ok', items: [], board: at(b, it), message: `${b.name}: ${p.name} holder nettet og ${src2} adskilt.` });
        // Hvilke grupper skifter den?
        const exitsAll = new Set(b.wires.flatMap((w) => [w.from, w.to]).flatMap((t) => ('edge' in t && t.label?.startsWith('Gr. ') ? [t.label] : [])));
        if (exitsAll.size && com.some((k) => connected(net, k))) {
          const fed = exitsIn(net, reach(net, ph(com), open));
          const want = sel.length ? sel : project.groups.filter((g) => exitsAll.has(`Gr. ${g.number}`));
          const missing = want.filter((g) => !fed.has(`Gr. ${g.number}`));
          if (missing.length)
            f.push({
              level: 'advarsel',
              items: [],
              board: at(b, it),
              message: `${b.name}: gruppe ${missing.map((g) => g.number).join(', ')} fødes ikke over ${p.name}. Tegn lederne om i tavledesigneren – en gruppe under en fælles fejlstrømsafbryder kan kun skiftes sammen med de andre grupper under den.`,
            });
          const extra = sel.length ? project.groups.filter((g) => fed.has(`Gr. ${g.number}`) && !sel.includes(g)) : [];
          if (extra.length) f.push({ level: 'info', items: [], board: at(b, it), message: `${b.name}: ${p.name} skifter også gruppe ${extra.map((g) => g.number).join(', ')}.` });
        }
      }
      f.push({ level: 'info', items: [], message: `${p.name}: en omskifter 1-0-2, der bryder før den slutter, adskiller forsyningerne (551.6.1) – tjek det i databladet.` });
    }
    return f;
  });
}

/** Klemmen for en knude ('<komponent>:<side>:<nr>'). */
function defOf(it: BoardItem, key: string) {
  const [, side, n] = key.split(':');
  return defAt(it, side as 'top' | 'bottom', Number(n));
}
