/** Regeltjek: komponenter og ledere (flyttet fra rules.ts i v0.27). */
import { hasAssembly } from '../../assembly/catalog';
import { assemblyIssues } from '../../assembly/check';
import { planWiring } from '../../wiring/auto';
import { simulate } from '../../wiring/simulate';
import { isPowerCable } from '../../wiring/terminals';
import { getSymbol } from '../../symbols/library';
import type { Finding, FindingItem } from '../rules';
import type { RuleCtx } from './context';
import { dev } from './helpers';

export function componentsRules(ctx: RuleCtx) {
  const { project, allDevices, run } = ctx;
  // --- Komponenter ------------------------------------------------------------------
  run('assembly', () => {
    const relevant = allDevices.filter(({ d }) => hasAssembly(d.symbolId));
    if (!relevant.length) return { na: 'Ingen stikkontakter, afbrydere eller udtag på tegningen.' };
    const f: Finding[] = [];
    const without: FindingItem[] = [];
    for (const { s, d } of relevant) {
      const iss = assemblyIssues(d, s);
      for (const x of iss) {
        if (x.level === 'info') {
          without.push(dev(s, d));
          continue;
        }
        f.push({ level: x.level, items: [dev(s, d)], message: `${d.label || getSymbol(d.symbolId).name}: ${x.message}` });
      }
    }
    if (without.length) f.push({ level: 'info', items: without, message: `${without.length} symbol(er) har ingen dele angivet – vælg dem og tryk "Brug standardsæt".` });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel'))
      f.unshift({ level: 'ok', items: [], message: `${relevant.length - without.length} komponent(er) har indsats, ramme og underlag.` });
    return f;
  });

  // --- Ledere og forbindelser ------------------------------------------------------------
  run('wiring', () => {
    const f: Finding[] = [];
    let any = false;
    for (const s of project.sheets) {
      if (!s.cables.some((c) => isPowerCable(c))) continue;
      any = true;
      const plan = planWiring(project, s);
      const sim = simulate(project, s, plan, { switches: {}, mcbOff: [] });
      for (const x of sim.issues)
        f.push({
          level: x.level,
          items: [...(x.deviceIds ?? []).map((id) => dev(s, s.devices.find((d) => d.id === id)!)).filter((i) => i.ref.id), ...(x.cableIds ?? []).map((id) => ({ sheetId: s.id, ref: { kind: 'cable' as const, id } }))],
          message: x.message,
        });
    }
    if (!any) return { na: 'Ingen 230 V-kabler endnu.' };
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: 'Ingen løse eller forkert forbundne ledere fundet.' });
    return f;
  });
}
