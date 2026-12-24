import { describe, expect, it } from 'vitest';
import { dayText, hasInstallation, projectIsEmpty, sheetIsEmpty } from '../src/app/start';
import { newProject } from '../src/model/defaults';
import { SYMBOLS } from '../src/symbols/library';
import { shortName, tileName } from '../src/symbols/shortNames';
import { parseFolds } from '../src/store/folds';
import { itemKey, MAX_RECENT, noteUsed, parseRecent, type RecentSymbol } from '../src/store/recentSymbols';
import { filledCableFields, filledDeviceFields } from '../src/panels/filledFields';
import type { Cable, Device } from '../src/model/types';

describe('Hvordan vil du begynde? (v0.38)', () => {
  it('et nyt projekt er tomt, og én ting på arket er nok til, at det ikke er', () => {
    const p = newProject();
    expect(sheetIsEmpty(p.sheets[0])).toBe(true);
    expect(projectIsEmpty(p)).toBe(true);
    expect(hasInstallation(p)).toBe(false);
    p.sheets[0].walls.push({ id: 'v', a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, thicknessMm: 100, kind: 'indervæg' });
    expect(sheetIsEmpty(p.sheets[0])).toBe(false);
    expect(projectIsEmpty(p)).toBe(false);
    // Kun vægge: der er stadig ikke noget el at tjekke
    expect(hasInstallation(p)).toBe(false);
  });

  it('en gruppe er nok til at have noget at tjekke', () => {
    const p = newProject();
    p.groups.push({ id: 'g' } as (typeof p.groups)[number]);
    expect(projectIsEmpty(p)).toBe(false);
    expect(hasInstallation(p)).toBe(true);
  });

  it('datoen står, som man siger den', () => {
    const now = new Date(2026, 11, 24, 9, 0);
    expect(dayText(new Date(2026, 11, 24, 0, 5).toISOString(), now)).toBe('i dag');
    expect(dayText(new Date(2026, 11, 23, 23, 55).toISOString(), now)).toBe('i går');
    expect(dayText(new Date(2026, 11, 12, 12, 0).toISOString(), now)).toBe('12. december');
    expect(dayText(new Date(2025, 2, 3, 12, 0).toISOString(), now)).toBe('3. marts 2025');
  });
});

describe('Paletten (v0.38)', () => {
  it('alle symboler har et kort navn, som er deres eget', () => {
    const names = SYMBOLS.map((s) => [s.id, shortName(s.id)] as const);
    expect(names.filter(([, n]) => !n).map(([id]) => id)).toEqual([]);
    expect(names.filter(([, n]) => n!.length > 18)).toEqual([]);
    expect(new Set(names.map(([, n]) => n)).size).toBe(SYMBOLS.length);
  });

  it('orddelingen er usynlig, og "1-polet" deles ikke', () => {
    expect(shortName('afb-kryds')).toBe('Krydsafbryder');
    expect(tileName('afb-kryds')).toBe('Kryds\u00adafbryder');
    expect(tileName('afb-1')).toBe('Afbryder 1\u2011polet');
    expect(tileName('findes-ikke', 'Hele navnet')).toBe('Hele navnet');
  });

  it('senest brugt: pladserne ligger fast, og et nyt symbol tager den ældste plads', () => {
    let list: RecentSymbol[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) list = noteUsed(list, id);
    expect(list.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    list = noteUsed(list, 'a'); // bliver stående
    expect(list.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    list = noteUsed(list, 'g'); // b er nu længst siden
    expect(list.map((r) => r.id)).toEqual(['a', 'g', 'c', 'd', 'e', 'f']);
    expect(list).toHaveLength(MAX_RECENT);
    expect(itemKey('x1')).toBe('vare:x1');
  });

  it('ødelagte gemte valg giver en tom liste', () => {
    expect(parseRecent('ikke json')).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent('[{"id":"a","used":1},{"id":"a","used":2},{"id":3},null]')).toEqual([{ id: 'a', used: 1 }]);
    expect(parseFolds('nej')).toEqual([]);
    expect(parseFolds('["a","a",1]')).toEqual(['a']);
  });
});

describe('Flere felter viser, hvad der er udfyldt (v0.38)', () => {
  const device = (o: Partial<Device> = {}, props: Device['props'] = {}): Device => ({ id: 'd', symbolId: 'spot', x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props, ...o }) as Device;
  const cable = (o: Partial<Cable> = {}): Cable =>
    ({ id: 'k', points: [], spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, conductor: 'Cu', kind: 'stærkstrøm', hasEarth: true }, routing: 'skjult i loft', installMethod: 'A2', fastening: { method: 'kabelclips' }, label: '', ...o }) as Cable;

  it('symbol: kun det, der afviger', () => {
    expect(filledDeviceFields([device()])).toEqual([]);
    expect(filledDeviceFields([device({ rotationDeg: 90, mirrored: true }, { ipRating: 'IP44', notes: 'x' })])).toEqual(['IP44', 'Drejet 90°', 'Spejlvendt', 'Noter']);
    // På væg drejer væggen symbolet
    expect(filledDeviceFields([device({ symbolId: 'stik-1j', rotationDeg: 90 })])).toEqual([]);
  });

  it('flere valgte: kun det, de har fælles', () => {
    expect(filledDeviceFields([device({}, { ipRating: 'IP44', selv: true }), device({}, { ipRating: 'IP44' })])).toEqual(['IP44']);
  });

  it('kabel: afstande, længde og noter nævnes', () => {
    const normal = cable();
    const base = filledCableFields([normal]);
    const own = filledCableFields([cable({ lengthOverrideM: 12, inThermalInsulation: true, fastening: { ...normal.fastening, horizontalSpacingMm: 200 } })]);
    expect(own.filter((x) => !base.includes(x))).toEqual(['Egen afstand', 'I isolering', 'Fast længde']);
  });
});
