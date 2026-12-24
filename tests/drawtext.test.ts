/** Tekst på tegningen til/fra og "hvad blev fortrudt" (v0.36). */
import { describe, expect, it } from 'vitest';
import { anyText, DEFAULT_TEXT, NO_TEXT, readTextPrefs, toggleText } from '../src/store/drawText';
import { changedText, historyWorksOn } from '../src/app/history';
import { savedTime } from '../src/panels/DocBar';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';

describe('tekst på tegningen', () => {
  it('skjuler alt og viser præcis det samme igen', () => {
    const mine = { ...DEFAULT_TEXT, rooms: false, cables: true };
    const off = toggleText(mine, null);
    expect(off.now).toEqual(NO_TEXT);
    expect(anyText(off.now)).toBe(false);
    expect(toggleText(off.now, off.before).now).toEqual(mine);
  });

  it('uden noget at vende tilbage til vises standarden', () => {
    expect(toggleText(NO_TEXT, null).now).toEqual(DEFAULT_TEXT);
    expect(toggleText(NO_TEXT, NO_TEXT).now).toEqual(DEFAULT_TEXT);
  });

  it('husket valg tåler ødelagte og ældre data', () => {
    expect(readTextPrefs('ikke json').now).toEqual(DEFAULT_TEXT);
    expect(readTextPrefs(null)).toEqual({ now: DEFAULT_TEXT, before: null });
    expect(readTextPrefs('{"now":{"names":false,"rooms":"nej"}}').now).toEqual({ ...DEFAULT_TEXT, names: false });
  });
});

describe('hvad blev fortrudt', () => {
  const p = newProject();
  const s0 = p.sheets[0];
  const two: Project = { ...p, sheets: [{ ...s0, name: 'Stue' }, { ...s0, id: 'x', name: 'Loft' }] };

  it('nævner delene og arket, når der er flere', () => {
    const b: Project = { ...two, sheets: [{ ...two.sheets[0], devices: [], cables: [] }, two.sheets[1]] };
    expect(changedText(two, b)).toBe('symboler og kabler på Stue');
    const one: Project = { ...p, sheets: [{ ...s0, walls: [] }] };
    expect(changedText(p, one)).toBe('vægge');
  });

  it('nævner projektets øvrige dele og nye ark', () => {
    expect(changedText(p, { ...p, groups: [] })).toBe('grupper');
    expect(changedText(p, { ...p, sheets: [{ ...s0, devices: [] }], groups: [], rcdUnits: [] })).toBe('symboler, grupper og fejlstrømsafbrydere');
    expect(changedText(p, { ...p, sheets: [s0, { ...s0, id: 'ny' }] })).toBe('ark');
    expect(changedText(p, { ...p })).toBe('');
    // Kun visningen (zoom) er flyttet: intet at fortælle
    expect(changedText(p, { ...p, sheets: [{ ...s0, view: { x: 1, y: 1, zoom: 1 } }] })).toBe('');
  });

  it('fortryd er slået fra, hvor data ligger på computeren', () => {
    expect(historyWorksOn('tegning')).toBe(true);
    expect(historyWorksOn('materialer')).toBe(true);
    expect(historyWorksOn('priser')).toBe(false);
    expect(historyWorksOn('tabeller')).toBe(false);
  });

  it('gemt-tidspunktet har dato, når det ikke er i dag', () => {
    const d = new Date(2026, 11, 24, 10, 5);
    expect(savedTime(d.toISOString(), new Date(2026, 11, 24, 23, 0))).toBe('10.05');
    expect(savedTime(d.toISOString(), new Date(2026, 11, 25, 9, 0))).toBe('24.12. kl. 10.05');
  });
});
