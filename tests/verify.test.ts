import { describe, expect, it } from 'vitest';
import { defaultTables } from '../src/calc/tables';
import type { Project, Verification } from '../src/model/types';
import { emptySender } from '../src/quote/sender';
import {
  evalGroup,
  evalRcd,
  evaluateVerification,
  groupRows,
  newVerification,
  rcdRows,
  scopeGroups,
  verifyContext,
  verifyScopes,
  WHOLE,
} from '../src/verify/verify';
import { house } from './stageHouse';

const T = defaultTables();

/** Testhuset med kablerne lagt i grupperne. */
function wired(): Project {
  const p = house();
  const s = p.sheets[0];
  const grp: Record<string, string> = { c1: 'g1', c2: 'g1', c3: 'g2', c4: 'g2', c5: 'g3' };
  s.cables = s.cables.map((c) => ({ ...c, groupId: grp[c.id] }));
  return p;
}

const blank = (): Verification => ({ ...newVerification(wired(), emptySender()), answers: {}, groups: {}, rcds: {}, supply: {} });

describe('måleskema (v0.29)', () => {
  it('ét skema pr. etape + hele projektet; en gruppe i to etaper er med i begge', () => {
    const p = wired();
    expect(verifyScopes(p).map((s) => s.id)).toEqual(['e1', 'e2', WHOLE]);
    expect(scopeGroups(p, 'e1').map((g) => g.id)).toEqual(['g1', 'g3']);
    expect(scopeGroups(p, 'e2').map((g) => g.id)).toEqual(['g2', 'g3']);
    expect(scopeGroups(p, WHOLE).map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(verifyScopes({ ...p, stages: [] }).map((s) => s.id)).toEqual([WHOLE]);
  });

  it('gruppernes data og krav: værn, tværsnit, krævet Ik = Ia, forventet gennemgang', () => {
    const p = wired();
    const [r1] = groupRows(p, scopeGroups(p, WHOLE), T);
    expect(r1.protection).toBe('B13');
    expect(r1.crossSection).toBe(1.5);
    expect(r1.ikReq).toBe(65); // B: 5 × 13 A
    expect(r1.rcd).toBe('egen:g1');
    expect(r1.rpeExpected).toBeGreaterThan(0);
    // Σ L/S for PE-lederen × ledermodstanden ved 30 °C (anneks A)
    expect(r1.rpeExpected).toBeCloseTo(r1.calc!.path!.lOverSPe * 0.01886, 3);
  });

  it('målte værdier: isolation, Ik (også fra Zs), margen for varme ledere og gennemgang', () => {
    const p = wired();
    const rows = groupRows(p, p.groups, T);
    const r = rows[0];
    expect(evalGroup(p, r, { insMOhm: 0.5 }, T).ins?.level).toBe('fejl');
    expect(evalGroup(p, r, { insMOhm: 200 }, T).ins?.level).toBe('ok');
    // Med RCD er for lav Ik en advarsel (fejlbeskyttelsen klares af RCD'en), uden RCD en fejl
    expect(evalGroup(p, r, { ikA: 50 }, T).ik?.level).toBe('advarsel');
    expect(evalGroup(p, { ...r, rcd: null }, { ikA: 50 }, T).ik?.level).toBe('fejl');
    expect(evalGroup(p, r, { ikA: 80 }, T).ik?.level).toBe('advarsel'); // < 1,5 × 65 A
    expect(evalGroup(p, r, { ikA: 500 }, T).ik?.level).toBe('ok');
    const fromZs = evalGroup(p, r, { zsOhm: 0.5 }, T);
    expect(fromZs.ikA).toBe(460);
    expect(fromZs.ik?.level).toBe('ok');
    expect(evalGroup(p, r, { rpeOhm: 0.05 }, T).rpe?.level).toBe('ok');
    expect(evalGroup(p, r, { rpeOhm: 3 }, T).rpe?.level).toBe('advarsel');
    expect(evalGroup(p, r, { vdropPct: 9 }, T).vd?.level).toBe('fejl');
    expect(evalGroup(p, r, {}, T).missing).toEqual(['gennemgang', 'isolation', 'Ik/Zs', 'polaritet']);
  });

  it('RCD: grænsen for 1 × IΔn følger systemet (TN 300 ms, TT 200 ms), 5 × IΔn 40 ms, pulserende kun for type A', () => {
    const p = wired();
    const [rcd] = rcdRows(p, p.groups, true);
    expect(rcd).toMatchObject({ key: 'egen:g1', ratingMa: 30, type: 'A' });
    expect(evalRcd(p, rcd, { t1: 25, t5: 12 }, T)).toMatchObject({ t1: { level: 'ok' }, t5: { level: 'ok' }, limit1: 300 });
    expect(evalRcd(p, rcd, { t1: 250, t5: 45 }, T)).toMatchObject({ t1: { level: 'ok' }, t5: { level: 'fejl' } });
    const tt: Project = { ...p, settings: { ...p.settings, supply: { ...p.settings.supply, system: 'TT' } } };
    expect(evalRcd(tt, rcd, { t1: 250 }, T)).toMatchObject({ t1: { level: 'fejl' }, limit1: 200 });
    expect(evalRcd(p, { ...rcd, type: 'AC' }, { p1: 20 }, T).p1).toBeUndefined();
    expect(evalRcd(p, rcd, { p1: 20 }, T).p1?.level).toBe('ok');
    expect(evalRcd(p, rcd, {}, T).missing).toEqual(['udløsetid', 'prøveknap']);
  });

  it('forslag: "Ikke aktuelt" ud fra tegningen og ja/nej ud fra målingerne; status', () => {
    const p = wired();
    const k = verifyContext(p, 'e1', T);
    const b = verifyContext(p, 'e2', T);
    // Ingen SPD, ingen lavvolt; badet er kun i etape 2
    const rk = evaluateVerification(p, k, blank(), T);
    expect(rk.suggestions['e-spd']?.answer).toBe('ia');
    expect(rk.suggestions['s-bad']?.answer).toBe('ia');
    expect(rk.suggestions['s-lavvolt']?.answer).toBe('ia');
    expect(rk.suggestions['a-gulv']?.answer).toBe('ia');
    expect(rk.suggestions['e-tvaersnit']).toBeUndefined();
    expect(evaluateVerification(p, b, blank(), T).suggestions['s-bad']).toBeUndefined();
    expect(rk.status).toBe('ikke færdig');

    // Alle grupper isolationsmålt og OK → "Ja"; én fejl → "Nej" og status fejl
    const ins = (v: number) => ({ ...blank(), groups: { g1: { insMOhm: 200 }, g3: { insMOhm: v } } });
    expect(evaluateVerification(p, k, ins(200), T).suggestions['a-isolation']?.answer).toBe('ja');
    const bad = evaluateVerification(p, k, ins(0.3), T);
    expect(bad.suggestions['a-isolation']?.answer).toBe('nej');
    expect(bad.status).toBe('fejl');
    expect(bad.fejl).toBe(1);

    // Alt målt og besvaret → godkendt
    const all = blank();
    for (const g of ['g1', 'g3']) all.groups[g] = { insMOhm: 200, ikA: 500, rpeOhm: 0.05, polarity: 'ok', func: 'ok' };
    all.rcds = { 'egen:g1': { t1: 20, t5: 10, half: 'ok', button: 'ok' }, 'egen:g3': { t1r: 22, t5: 11, half: 'ok', button: 'ok' } };
    const first = evaluateVerification(p, k, all, T);
    expect(first.missing).toBe(0);
    for (const [id, s] of Object.entries(first.suggestions)) all.answers[id] = s.answer;
    for (const id of ['g-egenkontrol', 'g-bruger', 'e-stoed', 'e-brand', 'e-tvaersnit', 'e-vaern', 'e-adskil', 'e-ydre', 'e-farver', 'e-diagram', 'e-maerkning', 'e-forbindelser', 'e-jording', 'e-adgang', 'e-udsatte', 'e-kabler'])
      all.answers[id] ??= 'ja';
    const done = evaluateVerification(p, k, all, T);
    expect(done.unanswered).toBe(0);
    expect(done.status).toBe('godkendt');
  });

  it('nyt skema: adresse fra tilbuddet, navne fra Mine oplysninger og instrumentet fra et andet skema', () => {
    const p = wired();
    p.quote = { title: '', number: '1', date: '2026-12-07', validDays: 30, customer: { name: 'Kunde', address: 'Vejen 1\n8000 Aarhus C' }, stageIds: null, markupPct: 0, lines: [], detail: 'total' };
    p.verifications = { e1: { ...blank(), instrument: 'Tester 123' } };
    const v = newVerification(p, { ...emptySender(), name: 'Jensens El', contact: 'Ole' }, new Date(2026, 11, 7));
    expect(v).toMatchObject({ date: '2026-12-07', address: 'Vejen 1, 8000 Aarhus C', installer: 'Jensens El', inspector: 'Ole', instrument: 'Tester 123' });
  });
});
