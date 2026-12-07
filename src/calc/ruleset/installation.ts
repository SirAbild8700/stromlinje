/** Regeltjek: kabler, føring, fastgørelse, jordkabler, elbil og gulvvarme (flyttet fra rules.ts i v0.27). */
import { cableLength } from '../../model/cable';
import { cableSpecLabel } from '../../model/catalog';
import { angleDeg, projectOnSegment } from '../../model/geometry';
import type { Cable } from '../../model/types';
import { cableOuterDiameter, conduitFor, ductPlan, RF } from '../routes';
import { RP } from '../tables';
import type { Finding } from '../rules';
import type { RuleCtx } from './context';
import { isBoard, dev, fmt, hasRcd30 } from './helpers';

export function installationRules(ctx: RuleCtx) {
  const { project, T, groups, allDevices, allCables, run } = ctx;
  // Mindste tværsnit
  run('min-cs', () => {
    if (allCables.length === 0) return { na: 'Ingen kabler.' };
    const f: Finding[] = [];
    const minCu = T.rule(RP.minCrossSection);
    for (const { s, c } of allCables) {
      const sp = c.spec;
      const min = sp.kind === 'stærkstrøm' ? (sp.conductor === 'Al' ? 10 : minCu) : sp.kind === 'svagstrøm' ? 0.5 : 0;
      if (min && sp.crossSectionMm2 < min)
        f.push({ level: 'fejl', items: [{ sheetId: s.id, ref: { kind: 'cable', id: c.id } }], message: `${cableSpecLabel(sp)}: ${fmt(sp.crossSectionMm2, 2)} mm² er under ${fmt(min, 1)} mm².` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle kabler har mindst det krævede tværsnit.' }];
  });

  // Skjult føring i væg
  run('wall-routing', () => {
    const inWall = allCables.filter(({ c }) => c.routing === 'skjult i væg');
    if (inWall.length === 0) return { na: 'Ingen kabler angivet som skjult i væg.' };
    const tol = T.rule(RP.wallAngleTolerance);
    const f: Finding[] = [];
    for (const { s, c } of inWall) {
      for (let i = 1; i < c.points.length; i++) {
        const a = c.points[i - 1];
        const p = c.points[i];
        if (Math.hypot(p.x - a.x, p.y - a.y) < 50) continue;
        const mid = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 };
        let best: { d: number; ang: number } | null = null;
        for (const w of s.walls) {
          const pr = projectOnSegment(mid, w.a, w.b);
          if (!best || pr.distance < best.d) best = { d: pr.distance, ang: angleDeg(w.a, w.b) };
        }
        const ref = best && best.d < 2000 ? best.ang : 0;
        let dev = Math.abs(((angleDeg(a, p) - ref) % 90 + 90) % 90);
        dev = Math.min(dev, 90 - dev);
        if (dev > tol) {
          f.push({
            level: 'fejl',
            items: [{ sheetId: s.id, ref: { kind: 'cable', id: c.id } }],
            message: `${c.label || cableSpecLabel(c.spec)}: et stykke går skråt (${fmt(dev)}° i forhold til væggen) – skjulte kabler i vægge skal føres vandret, lodret eller parallelt med rummets kanter.`,
          });
          break;
        }
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: `${inWall.length} kabler skjult i væg følger væggenes retning.` }];
  });

  // Fastgørelse
  run('fastening', () => {
    const needSupport = allCables.filter(({ c }) => ['på overflade', 'i fri luft', 'skjult i loft', 'skjult i væg', 'skjult i gulv'].includes(c.routing));
    if (needSupport.length === 0) return { na: 'Ingen kabler, der kræver fastgørelse.' };
    const maxH = T.rule(RP.fixMaxHorizontal);
    const maxV = T.rule(RP.fixMaxVertical);
    const f: Finding[] = [];
    for (const { s, c } of needSupport) {
      const item = [{ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } }];
      const name = c.label || cableSpecLabel(c.spec);
      const fx = c.fastening;
      if (fx.method === 'ingen (i rør/kanal)') {
        f.push({ level: c.routing === 'på overflade' || c.routing === 'i fri luft' ? 'fejl' : 'advarsel', items: item, message: `${name} (${c.routing}): ingen fastgørelse angivet.` });
        continue;
      }
      if (fx.method === 'indmuret/indstøbt') continue;
      const len = cableLength(c, project.settings, s);
      if (!fx.horizontalSpacingMm)
        f.push({ level: 'info', items: item, message: `${name}: ingen afstand angivet – materialelisten regner med ${fmt(maxH)} mm vandret og ${fmt(maxV)} mm lodret.` });
      else if (fx.horizontalSpacingMm > maxH)
        f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(fx.horizontalSpacingMm)} mm mellem fastgørelser vandret – højst ${fmt(maxH)} mm.` });
      if (len.verticalMm > 0) {
        if (!fx.verticalSpacingMm) {
          if (fx.horizontalSpacingMm) f.push({ level: 'info', items: item, message: `${name}: har lodrette stykker – materialelisten regner med ${fmt(maxV)} mm lodret.` });
        } else if (fx.verticalSpacingMm > maxV)
          f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(fx.verticalSpacingMm)} mm mellem fastgørelser lodret – højst ${fmt(maxV)} mm.` });
      }
    }
    f.push({ level: 'info', items: [], message: `Grænserne (${fmt(maxH)} mm vandret, ${fmt(maxV)} mm lodret) er vejledende – ret dem under Fil → Tabelværdier til producentens anvisning.` });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: 'Alle kabler, der kræver det, har fastgørelse inden for grænserne.' });
    return f;
  });

  // Kabler i kanal og rør: fyldning, samlet førte kredse og rørets størrelse
  run('duct-fill', () => {
    const F = (i: number) => T.get('foeringsveje').values[i][0];
    const maxFill = F(RF.ductFillPct);
    const maxRatio = F(RF.conduitRatioPct);
    const f: Finding[] = [];
    let n = 0;
    for (const s of project.sheets) {
      const plan = ductPlan(s, project.settings, T);
      const item = (c: Cable) => ({ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } });
      for (const net of plan.networks) {
        if (net.fillPct > maxFill) {
          const over = s.cables.filter((c) => {
            const p = plan.perCable.get(c.id);
            return p && p.size === net.size && p.fillPct > maxFill;
          });
          f.push({
            level: 'advarsel',
            items: over.map(item),
            message: `Kabelkanal ${net.size}: fyldt op til ${fmt(net.fillPct)} % – højst ${fmt(maxFill)} %. Vælg en større kanal (eller "Automatisk").`,
          });
        }
      }
      for (const c of s.cables) {
        const p = plan.perCable.get(c.id);
        if (p) {
          n++;
          if (c.spec.kind === 'stærkstrøm' && p.circuits > (c.groupedCircuits ?? 1))
            f.push({
              level: 'advarsel',
              items: [item(c)],
              message: `${c.label || cableSpecLabel(c.spec)}: ${p.circuits} kredse i samme kanal – sæt "samlet førte kredse" til ${p.circuits}, så strømværdien korrigeres.`,
            });
        }
        const cond = conduitFor(c, project.settings, s, T);
        if (cond) {
          n++;
          if (cond.ratioPct > maxRatio)
            f.push({
              level: 'advarsel',
              items: [item(c)],
              message: `${c.label || cableSpecLabel(c.spec)}: kablet (ca. Ø${fmt(cableOuterDiameter(c.spec), 1)} mm) fylder ${fmt(cond.ratioPct)} % af rørets indvendige Ø (rør Ø${cond.d}) – vælg et større rør.`,
            });
        }
      }
    }
    if (!n) return { na: 'Ingen kabler i kabelkanal eller installationsrør.' };
    if (!f.length) f.push({ level: 'ok', items: [], message: `${n} kabler i kanal/rør har plads nok.` });
    return f;
  });

  // Jordkabler
  run('ground-cable', () => {
    const ground = allCables.filter(({ c }) => c.routing === 'i jord');
    if (ground.length === 0) return { na: 'Ingen kabler i jord.' };
    const minD = T.rule(RP.groundMinDepth);
    const freeD = T.rule(RP.groundUnprotectedDepth);
    const f: Finding[] = [];
    for (const { s, c } of ground) {
      const item = [{ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } }];
      const name = c.label || cableSpecLabel(c.spec);
      const d = c.burialDepthMm;
      const prot = c.groundProtection;
      if (d === undefined) {
        f.push({ level: 'advarsel', items: item, message: `${name}: angiv nedgravningsdybde og beskyttelse.` });
        continue;
      }
      if (d < minD) f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(d)} mm dybde – mindst ${fmt(minD)} mm.` });
      else if (d < freeD && !(prot === 'rør' || prot === 'U-profil' || prot === 'dækplade'))
        f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(d)} mm dybde kræver beskyttelse med rør, U-profil eller dækplade.` });
      else if (d >= freeD && (!prot || prot === 'ingen'))
        f.push({ level: 'fejl', items: item, message: `${name}: uden beskyttelse kræves markeringsbånd ca. 200 mm over kablet.` });
      else f.push({ level: 'ok', items: item, message: `${name}: ${fmt(d)} mm, ${prot}.` });
    }
    return f;
  });

  // Elbil
  run('ev', () => {
    const chargers = allDevices.filter(({ d }) => d.symbolId === 'elbil');
    if (chargers.length === 0) return { na: 'Ingen ladestander.' };
    const f: Finding[] = [];
    for (const { s, d } of chargers) {
      const it = [dev(s, d)];
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      if (!g) {
        f.push({ level: 'advarsel', items: it, message: 'Ladestanderen har ingen gruppe.' });
        continue;
      }
      const others = allDevices.filter(({ d: x }) => x.groupId === g.id && x.id !== d.id && !isBoard(x));
      if (others.length) f.push({ level: 'fejl', groupId: g.id, items: it, message: `Gruppe ${g.number} forsyner også andet materiel – hvert tilslutningspunkt skal have sin egen RCD.` });
      const r = hasRcd30(project, g);
      if (r.unitId && project.groups.some((x) => x.id !== g.id && x.rcdUnitId === r.unitId))
        f.push({ level: 'fejl', groupId: g.id, items: it, message: 'RCD’en deles med andre grupper – ladestanderen skal have sin egen RCD.' });
      if (!r.ok) f.push({ level: 'fejl', groupId: g.id, items: it, message: `Gruppe ${g.number} mangler RCD ≤ 30 mA.` });
      else if (r.type === 'AC') f.push({ level: 'fejl', groupId: g.id, items: it, message: 'RCD type AC er ikke tilladt – mindst type A.' });
      else if (r.type === 'A' || r.type === 'F')
        f.push({ level: 'advarsel', groupId: g.id, items: it, message: `RCD type ${r.type}: kræver beskyttelse mod DC-fejlstrøm (RCD-DD efter IEC 62955), medmindre den er indbygget i ladestanderen.` });
      else f.push({ level: 'ok', groupId: g.id, items: it, message: 'RCD type B ≤ 30 mA.' });
    }
    return f;
  });

  // Gulvvarme
  run('heating', () => {
    const heat = allDevices.filter(({ d }) => d.symbolId === 'gulvvarme');
    if (heat.length === 0) return { na: 'Ingen gulv-/loftvarme.' };
    const f: Finding[] = [];
    for (const { s, d } of heat) {
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      const r = hasRcd30(project, g);
      f.push(
        !g
          ? { level: 'advarsel', items: [dev(s, d)], message: 'Gulvvarmen har ingen gruppe.' }
          : r.ok
            ? { level: 'ok', groupId: g.id, items: [dev(s, d)], message: `Gruppe ${g.number} har RCD ≤ 30 mA (må ikke være tidsforsinket).` }
            : { level: 'fejl', groupId: g.id, items: [dev(s, d)], message: `Gruppe ${g.number} til gulvvarme mangler RCD ≤ 30 mA.` },
      );
    }
    return f;
  });
}
