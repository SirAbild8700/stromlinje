import { describe, expect, it } from 'vitest';
import {
  cablePrice,
  choiceDefaults,
  choiceModel,
  evaluateChoice,
  pieceLossW,
  projectWithSizes,
  suggestForLimit,
  suggestPayback,
  type ChoiceOptions,
  type PriceOf,
} from '../src/calc/cableChoice';
import { calcGroup } from '../src/calc/dimension';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog, type Catalog } from '../src/catalog/catalog';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { CableSpec, Device, Project } from '../src/model/types';
import { applyImport, emptyPriceBook } from '../src/prices/pricebook';

const T = defaultTables();

const dev = (id: string, symbolId: string, x: number, groupId?: string, props: Device['props'] = {}): Device => ({
  id,
  symbolId,
  x,
  y: 0,
  rotationDeg: 0,
  mirrored: false,
  label: '',
  groupId,
  props: { mountingHeightMm: 300, ...props },
});

/** Tavle → a (30 m) → b (10 m), og a → c (5 m) som sidegren. Varmepanel 2300 W i b, 115 W i c. B13 på PVIK 3G1,5. */
function house(): Project {
  const p = newProject('Kabelvalg');
  p.settings.wastePercent = 0;
  const g = newGroup([]);
  g.id = 'g1';
  g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
  g.cosPhi = 1;
  p.groups.push(g);
  const s = p.sheets[0];
  s.devices.push(
    dev('t', 'tavle', 0),
    dev('a', 'daase', 30000, 'g1'),
    dev('b', 'varmepanel', 40000, 'g1', { powerW: 2300, typicalPowerW: 2300 }),
    dev('c', 'varmepanel', 35000, 'g1', { powerW: 115, typicalPowerW: 115 }),
  );
  const cab = (id: string, from: string, to: string, x0: number, x1: number) => {
    const c = newCable(
      [
        { x: x0, y: 0 },
        { x: x1, y: 0 },
      ],
      'pvik-3g1.5',
    );
    c.id = id;
    c.fromDeviceId = from;
    c.toDeviceId = to;
    c.groupId = 'g1';
    c.verticalAllowanceMm = 0;
    return c;
  };
  s.cables.push(cab('c1', 't', 'a', 0, 30000), cab('c2', 'a', 'b', 30000, 40000), cab('c3', 'a', 'c', 30000, 35000));
  return p;
}

const opts = (o: Partial<ChoiceOptions> = {}): ChoiceOptions => ({ mode: 'nyt', extraKr: 0, ...choiceDefaults(T), ...o });

/** Priser pr. m (ekskl. moms) efter tværsnit. */
const priceTable = (perM: Record<number, number>): PriceOf => (spec: CableSpec) => ({
  key: `kabel:${spec.crossSectionMm2}`,
  name: `PVIK 3G${String(spec.crossSectionMm2).replace('.', ',')}`,
  el: '',
  perM: perM[spec.crossSectionMm2] ?? null,
  source: perM[spec.crossSectionMm2] === undefined ? null : 'katalog',
  supplier: null,
  old: false,
  unitMismatch: null,
});
const PRICES = priceTable({ 1.5: 5, 2.5: 8, 4: 13, 6: 20, 10: 33 });

function model(p = house()) {
  const g = p.groups[0];
  return choiceModel(p, g, calcGroup(p, g, T), T);
}

describe('kabelvalg: strøm og tab pr. kabelstykke', () => {
  it('fordeler den typiske last på stykkerne set fra tavlen', () => {
    const m = model();
    const byId = Object.fromEntries(m.pieces.map((x) => [x.cableId, x]));
    expect(byId.c1.currentA).toBeCloseTo(10.5, 5); // (2300 + 115) / 230
    expect(byId.c2.currentA).toBeCloseTo(10, 5);
    expect(byId.c3.currentA).toBeCloseTo(0.5, 5);
    // Vejen til det fjerneste symbol (b): c1 og c2, ikke sidegrenen
    expect(byId.c1.onPath && byId.c2.onPath && !byId.c3.onPath).toBe(true);
    expect(byId.c1.lengthM).toBeCloseTo(30, 5);
  });

  it('tab = 2 × ρ × L / S × I² for en enfaset gruppe', () => {
    const m = model();
    const c1 = m.pieces.find((x) => x.cableId === 'c1')!;
    expect(m.loaded).toBe(2);
    expect(pieceLossW(c1, 1.5, 2)).toBeCloseTo((2 * c1.rho * 30 * 10.5 ** 2) / 1.5, 6);
    expect(pieceLossW(c1, 2.5, 2)).toBeCloseTo((2 * c1.rho * 30 * 10.5 ** 2) / 2.5, 6);
  });

  it('spændingsfaldet med andre tværsnit er det samme, som gruppeskemaet giver for den ændrede tegning', () => {
    const p = house();
    const m = model(p);
    const sizes = { c1: 2.5, c3: 4 };
    const r = evaluateChoice(m, sizes, PRICES, opts(), T);
    const g = p.groups[0];
    expect(r.vdropBefore).toBe(calcGroup(p, g, T).vdropPct);
    expect(r.vdropAfter).toBe(calcGroup(projectWithSizes(p, sizes), g, T).vdropPct);
    expect(r.vdropAfter!).toBeLessThan(r.vdropBefore!);
  });

  it('regner kWh, kroner, merpris inkl. moms og tilbagebetaling', () => {
    const m = model();
    expect(m.hoursFrom).toBe('tabel');
    expect(m.hours).toBe(m.tableHours);
    const o = opts({ pricePerKwh: 2, years: 30, vatPct: 25 });
    const r = evaluateChoice(m, { c1: 2.5 }, PRICES, o, T);
    const c1 = r.pieces.find((x) => x.piece.cableId === 'c1')!;
    const savedW = c1.lossBeforeW - c1.lossAfterW;
    expect(r.saveKrYear!).toBeCloseTo((savedW * m.hours! * 2) / 1000, 6);
    expect(r.costKr!).toBeCloseTo(30 * (8 - 5) * 1.25, 6);
    expect(r.paybackYears!).toBeCloseTo(r.costKr! / r.saveKrYear!, 6);
    expect(r.netKr!).toBeCloseTo(r.saveKrYear! * 30 - r.costKr!, 6);
    // Udskiftning: hele prisen for det nye kabel + andre udgifter
    const u = evaluateChoice(m, { c1: 2.5 }, PRICES, { ...o, mode: 'udskiftning', extraKr: 200 }, T);
    expect(u.costKr!).toBeCloseTo(30 * 8 * 1.25 + 200, 6);
  });

  it('driftstid fra gruppen: egne timer eller kWh ved den typiske effekt', () => {
    const p = house();
    p.groups[0].usage = { kind: 'timer', value: 3000 };
    expect(model(p).hours).toBe(3000);
    p.groups[0].usage = { kind: 'kwh', value: 2415 };
    const m = model(p);
    expect(m.hoursFrom).toBe('kwh');
    expect(m.hours!).toBeCloseTo(1000, 6); // 2415 kWh / 2,415 kW
  });

  it('mangler en pris, er udgiften ukendt og kabeltypen nævnes', () => {
    const m = model();
    const r = evaluateChoice(m, { c1: 16 }, PRICES, opts(), T);
    expect(r.costKr).toBeNull();
    expect(r.missingPrices).toContain('PVIK 3G16');
  });

  it('Ib angivet på gruppen fordeles efter effekten', () => {
    const p = house();
    p.groups[0].designCurrentA = 6;
    const byId = Object.fromEntries(model(p).pieces.map((x) => [x.cableId, x.currentA]));
    expect(byId.c1).toBeCloseTo(6, 5);
    expect(byId.c2).toBeCloseTo((6 * 2300) / 2415, 5);
  });
});

describe('kabelvalg: forslag', () => {
  it('klarer spændingsfaldet billigst – kun stykker på vejen til det fjerneste symbol', () => {
    const p = house();
    const m = model(p);
    expect(m.base.vdropPct!).toBeGreaterThan(m.base.vdropLimitPct);
    const s = suggestForLimit(m, PRICES, opts(), T);
    expect(s.ok).toBe(true);
    expect(s.already).toBe(false);
    expect(s.basis).toBe('pris');
    expect(s.sizes.c3).toBeUndefined();
    const r = evaluateChoice(m, s.sizes, PRICES, opts(), T);
    expect(r.vdropAfter!).toBeLessThanOrEqual(m.base.vdropLimitPct);
    // Ingen billigere kombination klarer kravet
    for (const a of [1.5, 2.5, 4, 6])
      for (const b of [1.5, 2.5, 4, 6]) {
        const v = evaluateChoice(m, { c1: a, c2: b }, PRICES, opts(), T);
        if (v.vdropAfter! <= m.base.vdropLimitPct) expect(v.costKr!).toBeGreaterThanOrEqual(r.costKr! - 1e-9);
      }
  });

  it('sikringen skal beskytte kablet: B16 på 1,5 mm² giver større kabel på alle stykker, også sidegrenen', () => {
    const p = house();
    p.groups[0].protection = { type: 'MCB', curve: 'B', ratingA: 16, poles: 1 };
    for (const c of p.sheets[0].cables) c.installMethod = 'A1'; // Iz 14,5 A for 1,5 mm², 19,5 A for 2,5 mm²
    const m = model(p);
    expect(m.pieces.every((x) => x.minSize === 2.5)).toBe(true);
    const s = suggestForLimit(m, PRICES, opts(), T);
    expect(s.forIz.sort()).toEqual(['c1', 'c2', 'c3']);
    expect(s.sizes.c3).toBe(2.5);
    expect(s.ok).toBe(true);
    const after = calcGroup(projectWithSizes(p, s.sizes), p.groups[0], T);
    expect(after.checks.filter((c) => c.id === 'iz' || c.id === 'i2').every((c) => c.level === 'ok' || c.level === 'info')).toBe(true);
    expect(after.vdropPct!).toBeLessThanOrEqual(after.vdropLimitPct);
    // B13 på 1,5 mm² er i orden
    const ok = house();
    for (const c of ok.sheets[0].cables) c.installMethod = 'A1';
    expect(model(ok).pieces.every((x) => x.minSize === 1.5)).toBe(true);
  });

  it('en størrelse uden pris springes over (og nævnes) i stedet for at regne i kobber', () => {
    const m = model();
    const s = suggestForLimit(m, priceTable({ 1.5: 5, 2.5: 8, 4: 13 }), opts(), T);
    expect(s.basis).toBe('pris');
    expect(s.ok).toBe(true);
    expect(s.unpriced).toContain('PVIK 3G6');
    expect(Object.values(s.sizes).every((v) => v <= 4)).toBe(true);
    // Mangler prisen på det nuværende kabel (nyt: merpris), kan intet regnes i kroner
    const k = suggestForLimit(m, priceTable({ 2.5: 8, 4: 13, 6: 20 }), opts(), T);
    expect(k.basis).toBe('kobber');
    expect(k.unpriced).toContain('PVIK 3G1,5');
  });

  it('uden priser bruges mindst kobber, og gruppen, der allerede klarer kravet, får intet forslag', () => {
    const m = model();
    expect(suggestForLimit(m, priceTable({}), opts(), T).basis).toBe('kobber');
    const p = house();
    p.sheets[0].devices.find((d) => d.id === 'b')!.props = { mountingHeightMm: 300, powerW: 200, typicalPowerW: 200 };
    p.sheets[0].devices.find((d) => d.id === 'c')!.props = { mountingHeightMm: 300, powerW: 100, typicalPowerW: 100 };
    const s = suggestForLimit(model(p), PRICES, opts(), T);
    expect(s.already).toBe(true);
    expect(s.sizes).toEqual({});
  });

  it('det, der betaler sig: større kabel på den hårdt belastede stikledning, ikke på sidegrenen med lille strøm', () => {
    const p = house();
    p.groups[0].usage = { kind: 'timer', value: 3000 };
    const m = model(p);
    const o = opts({ pricePerKwh: 2.5, years: 30 });
    const s = suggestPayback(m, {}, PRICES, o);
    expect(s.noHours).toBe(false);
    expect(s.sizes.c1).toBeGreaterThan(1.5);
    expect(s.sizes.c3).toBeUndefined();
    const r = evaluateChoice(m, s.sizes, PRICES, o, T);
    expect(r.netKr!).toBeGreaterThan(0);
    // Fra forslaget, der klarer spændingsfaldet, bliver intet mindre
    const lim = suggestForLimit(m, PRICES, o, T);
    const both = suggestPayback(m, lim.sizes, PRICES, o);
    for (const [id, size] of Object.entries(lim.sizes)) expect(both.sizes[id]).toBeGreaterThanOrEqual(size);
  });
});

describe('kabelvalg: pris pr. meter', () => {
  it('slår op som materialelisten: kataloget med EL-nr. → prisbogen, ellers katalogets egen pris', () => {
    const p = house();
    const spec = p.sheets[0].cables[0].spec;
    const C: Catalog = emptyCatalog();
    const book = emptyPriceBook();
    expect(cablePrice(p, spec, book, C).perM).toBeNull();
    C.items.push({ id: 'k1', kind: 'kabel', name: 'PVIK 3G1,5 grå', cable: spec, price: 6.5 });
    const own = cablePrice(p, spec, book, C);
    expect(own.perM).toBe(6.5);
    expect(own.source).toBe('katalog');
    C.items[0].elNumber = '7001234567';
    applyImport(book, 'lm', [{ el: '7001234567', name: 'PVIK 3G1,5', price: 4.9, unit: 'M' }]);
    const gros = cablePrice(p, spec, book, C);
    expect(gros.perM).toBe(4.9);
    expect(gros.source).toBe('grossist');
    // Pris pr. ring kan ikke bruges pr. meter
    applyImport(book, 'lm', [{ el: '7001234567', name: 'PVIK 3G1,5', price: 490, unit: 'RL' }]);
    const ring = cablePrice(p, spec, book, C);
    expect(ring.perM).toBeNull();
    expect(ring.unitMismatch).toBe('RL');
  });
});
