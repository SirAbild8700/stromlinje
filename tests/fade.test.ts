/** Dæmp og skjul (v0.40): hvor tydeligt hvert element vises, og hvad der kan markeres. */
import { describe, expect, it } from 'vitest';
import { byView, clearFade, fadeRefs, FADE_DIM, FILTER_DIM, itemView, NO_FADE, openingView, reveal, setFade } from '../src/filter/fade';
import { itemsText } from '../src/model/itemLabels';
import { hitTest, itemsInRect, type HitOptions } from '../src/model/hittest';
import { newProject } from '../src/model/defaults';
import type { ItemKind, ItemRef, Sheet } from '../src/model/types';
import { useEditor } from '../src/store/editorStore';

const dev = (id: string): ItemRef => ({ kind: 'device', id });
const cab = (id: string): ItemRef => ({ kind: 'cable', id });

describe('dæmp og skjul: tilstanden', () => {
  it('sættes, skiftes og fjernes pr. ark, uden at det gamle ændres', () => {
    const a = setFade(NO_FADE, 's1', [dev('l'), cab('c')], 'dim');
    const b = setFade(a, 's1', [cab('c')], 'hide');
    expect(NO_FADE.sheets).toEqual({});
    expect(fadeRefs(a.sheets.s1, 'dim')).toEqual([dev('l'), cab('c')]);
    expect(fadeRefs(b.sheets.s1, 'dim')).toEqual([dev('l')]);
    expect(fadeRefs(b.sheets.s1, 'hide')).toEqual([cab('c')]);
    // Et kopieret ark har de samme id'er, men sin egen visning
    expect(fadeRefs(b.sheets.s2, 'hide')).toEqual([]);
    expect(clearFade(setFade(b, 's2', [dev('l')], 'dim'), 's1').sheets).toEqual({ s2: { 'device:l': 'dim' } });
  });

  it('når alt vises igen, glemmes valget til udskriften også', () => {
    const f = { ...setFade(NO_FADE, 's1', [dev('l')], 'hide'), inPrint: true };
    expect(setFade(f, 's1', [dev('l')], null)).toBe(NO_FADE);
    expect(clearFade(f, 's1')).toBe(NO_FADE);
  });

  it('det skjulte kommer frem, når noget beder om at vise det; det dæmpede bliver dæmpet', () => {
    const f = setFade(setFade(NO_FADE, 's1', [dev('l'), dev('a')], 'hide'), 's1', [dev('k')], 'dim');
    const r = reveal(f, 's1', [dev('l'), dev('k')]);
    expect(r.sheets.s1).toEqual({ 'device:a': 'hide', 'device:k': 'dim' });
    // Intet at gøre: samme objekt, så intet tegnes igen
    expect(reveal(f, 's1', [dev('k')])).toBe(f);
    expect(reveal(f, null, [dev('l')])).toBe(f);
    // Sådan bruges det, når noget markeres
    useEditor.getState().set({ activeSheetId: 's1', fade: f });
    useEditor.getState().setSelection([dev('l')]);
    expect(useEditor.getState().fade.sheets.s1).toEqual({ 'device:a': 'hide', 'device:k': 'dim' });
    useEditor.getState().set({ activeSheetId: null, fade: NO_FADE, selection: [] });
  });
});

describe('dæmp og skjul: visningen', () => {
  const fade = setFade(setFade(NO_FADE, 's', [dev('l'), { kind: 'wall', id: 'w1' }], 'dim'), 's', [cab('c'), { kind: 'wall', id: 'w2' }], 'hide').sheets.s;

  it('uden filter og uden noget dæmpet er der intet at regne på', () => {
    expect(itemView(null, undefined)).toBeUndefined();
    expect(byView(undefined, 'device', [{ id: 'a' }])).toEqual([{ strength: 1, items: [{ id: 'a' }] }]);
  });

  it('lægges sammen med filteret: det svageste vinder, og filteret gælder kun symboler og kabler', () => {
    const only = itemView(null, fade)!;
    expect([only('device', 'l'), only('cable', 'c'), only('device', 'x'), only('wall', 'w1')]).toEqual([FADE_DIM, 0, 1, FADE_DIM]);
    const dim = itemView({ devices: new Set(['l', 'y']), cables: new Set(['c']), mode: 'dim' }, fade)!;
    expect([dim('device', 'l'), dim('device', 'x'), dim('device', 'y'), dim('cable', 'c'), dim('room', 'r')]).toEqual([FADE_DIM, FILTER_DIM, 1, 0, 1]);
    const hide = itemView({ devices: new Set(['y']), cables: new Set(), mode: 'hide' }, fade)!;
    expect([hide('device', 'l'), hide('device', 'x'), hide('device', 'y'), hide('wall', 'w1')]).toEqual([0, 0, 1, FADE_DIM]);
    // Områderne i baderum følger bruseren, men ikke filteret
    expect([hide('device', 'x', true), hide('device', 'l', true)]).toEqual([1, FADE_DIM]);
  });

  it('en dør skjules med sin væg', () => {
    const view = itemView(null, setFade({ sheets: { s: fade }, inPrint: false }, 's', [{ kind: 'opening', id: 'd' }], 'dim').sheets.s)!;
    expect(openingView(view, { id: 'o', wallId: 'w2' })).toBe(0);
    expect(openingView(view, { id: 'o', wallId: 'w1' })).toBe(1);
    expect(openingView(view, { id: 'd', wallId: 'w3' })).toBe(FADE_DIM);
  });

  it('tegnes svagest først, de normale øverst, og de skjulte slet ikke', () => {
    const view = itemView({ devices: new Set(['l', 'n1', 'n2', 'h']), cables: new Set(), mode: 'dim' }, { 'device:l': 'dim', 'device:h': 'hide' })!;
    const groups = byView(view, 'device', ['n1', 'l', 'h', 'x', 'n2'].map((id) => ({ id })));
    expect(groups.map((g) => [g.strength, g.items.map((i) => i.id).join(' ')])).toEqual([
      [FILTER_DIM, 'x'],
      [FADE_DIM, 'l'],
      [1, 'n1 n2'],
    ]);
  });
});

describe('dæmp og skjul: markering med musen', () => {
  function sheet(): Sheet {
    const s = newProject('t').sheets[0];
    s.walls = [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 100, kind: 'indervæg' }];
    s.openings = [{ id: 'd', wallId: 'w', kind: 'dør', offsetMm: 2000, widthMm: 900, hingeRight: false, swingRight: true } as Sheet['openings'][number]];
    s.rooms = [{ id: 'r', name: 'Stue', type: 'almindeligt', points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }] } as Sheet['rooms'][number]];
    s.devices = [{ id: 'l', symbolId: 'lampe', x: 2000, y: 2000, rotationDeg: 0, mirrored: false, label: '', props: {} }];
    s.texts = [{ id: 't', x: 1000, y: 3000, text: 'Husk', sizeMm: 200, rotationDeg: 0 }];
    return s;
  }
  const opts = (hidden: string[]): HitOptions => ({
    tolerance: 20,
    symbolSize: 300,
    layers: { underlay: true, grid: true, rooms: true, zones: true, walls: true, furniture: true, roof: true, cables: true, devices: true, texts: true, dimensions: true },
    hidden: (kind: ItemKind, id) => hidden.includes(`${kind}:${id}`),
  });

  it('et klik går igennem det skjulte', () => {
    const s = sheet();
    const at = (x: number, y: number, ...hidden: string[]) => hitTest(s, { x, y }, opts(hidden))?.id ?? null;
    expect([at(2000, 2000), at(2000, 2000, 'device:l'), at(2000, 2000, 'device:l', 'room:r')]).toEqual(['l', 'r', null]);
    expect([at(1000, 3000), at(1000, 3000, 'text:t')]).toEqual(['t', 'r']);
    // Skjult dør: væggen bagved. Skjult væg: døren kan heller ikke rammes.
    expect([at(2000, 0), at(2000, 0, 'opening:d'), at(2000, 0, 'wall:w', 'room:r')]).toEqual(['d', 'w', null]);
  });

  it('en ramme tager ikke det skjulte med', () => {
    const ids = (...hidden: string[]) => itemsInRect(sheet(), { x: -500, y: -500 }, { x: 5000, y: 5000 }, opts(hidden)).map((r) => r.id).sort();
    expect(ids()).toEqual(['l', 'r', 't', 'w']);
    expect(ids('device:l', 'wall:w', 'text:t')).toEqual(['r']);
  });
});

it('elementerne nævnes med antal', () => {
  expect(itemsText([dev('a'), dev('b'), cab('c'), { kind: 'wall', id: 'w' }])).toBe('2 symboler, 1 kabel, 1 væg');
});
