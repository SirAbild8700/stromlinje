/** Regeltjek: tag og udhæng (flyttet fra rules.ts i v0.27). */
import { RT } from '../tables';
import { atticHeadroomAt, recessSpaceAt, roofGeom, soffitHeightAt, zoneAt as zoneAtRoof } from '../../roof/geometry';
import { getSymbol } from '../../symbols/library';
import type { Finding } from '../rules';
import type { RuleCtx } from './context';
import { dev, ipWater } from './helpers';

export function roofRules(ctx: RuleCtx) {
  const { project, T, run } = ctx;
  // --- Tag og udhæng ------------------------------------------------------------------
  const roofSheets = project.sheets.map((s) => ({ s, g: roofGeom(s, project.settings) })).filter((x) => x.g);
  const rt = (i: number) => T.get('tag').values[i][0];
  run('roof-outdoor', () => {
    if (!roofSheets.length) return { na: 'Der er ikke lagt tag på tegningen.' };
    const f: Finding[] = [];
    const minIp = rt(RT.ipWater);
    let n = 0;
    for (const { s, g } of roofSheets) {
      for (const d of s.devices) {
        const sym = getSymbol(d.symbolId);
        const name = d.label || sym.name;
        const inSoffit = d.roofMount === 'udhæng';
        const zone = zoneAtRoof(g!, d);
        const onFacade = sym.wallMounted && (zone === 'tagfod' || zone === 'gavl');
        if (!inSoffit && !onFacade) continue;
        if (sym.noMaterial) continue;
        n++;
        const w = ipWater(d.props.ipRating);
        if (w === null) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} sidder udendørs ${inSoffit ? 'i udhænget' : 'under udhænget'} uden angivet kapslingsklasse – vejledende mindst IPX${minIp}.` });
        else if (w < minIp) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} har ${d.props.ipRating} udendørs – vejledende mindst IPX${minIp}.` });
        if (inSoffit) {
          const depth = d.props.recessDepthMm ?? (d.symbolId === 'spot' ? rt(RT.recessMm) : undefined);
          if (depth !== undefined) {
            const space = recessSpaceAt(g!, d);
            if (space <= 0) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name}: åbent udhæng uden beklædning – spotten kan ikke bygges ind (vælg en påbygningsspot eller beklæd udhænget).` });
            else if (depth > space)
              f.push({ level: 'fejl', items: [dev(s, d)], message: `${name}: skal bruge ${Math.round(depth)} mm til indbygning, men der er kun ${Math.round(space)} mm over beklædningen her – flyt den tættere på muren.` });
            else f.push({ level: 'ok', items: [dev(s, d)], message: `${name}: ${Math.round(space)} mm over beklædningen (skal bruge ${Math.round(depth)} mm).` });
          }
        } else {
          const top = (d.props.mountingHeightMm ?? 0) + (sym.category === 'Belysning' ? rt(RT.lampTopMm) : 50);
          const under = soffitHeightAt(g!, d);
          if (top > under - rt(RT.lampGapMm))
            f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} når op i udhænget: toppen ca. ${Math.round(top)} mm, udhængets underside ${Math.round(under)} mm over gulv.` });
        }
      }
    }
    if (!n) return { na: 'Intet udstyr i eller under udhænget.' };
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: `${n} stk. udstyr i/under udhænget er i orden.` });
    return f;
  });
  run('roof-attic', () => {
    const on = roofSheets.flatMap(({ s, g }) => s.devices.filter((d) => d.roofMount === 'underflange' || d.roofMount === 'overflange').map((d) => ({ s, g: g!, d })));
    if (!on.length) return { na: 'Ingen dåser på spær.' };
    const f: Finding[] = [];
    const min = rt(RT.headroomMm);
    for (const { s, g, d } of on) {
      if (d.roofMount !== 'overflange') continue;
      const free = atticHeadroomAt(g, d);
      if (free < min)
        f.push({ level: 'advarsel', items: [dev(s, d)], message: `${d.label || getSymbol(d.symbolId).name} på skråspæret: kun ${Math.round(free)} mm fri højde i loftrummet her – svær at komme til.` });
    }
    if (!f.length) f.push({ level: 'ok', items: on.map((x) => dev(x.s, x.d)), message: `${on.length} dåse(r) på spær kan nås fra loftrummet.` });
    return f;
  });
}
