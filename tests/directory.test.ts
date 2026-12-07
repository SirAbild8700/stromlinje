import { describe, expect, it } from 'vitest';
import { boardStrips, directoryBoard, directoryRows, groupSupplies, modulesPerLine, splitStrips } from '../src/board/directory';
import type { BoardDesign } from '../src/model/types';
import { house } from './stageHouse';

describe('gruppefortegnelse (v0.29)', () => {
  it('beskriver, hvad gruppen forsyner, pr. rum – og egen tekst vinder', () => {
    const p = house();
    const [g1, g2, g3] = p.groups;
    expect(groupSupplies(p, g1)).toBe('Køkken (2 stik)');
    // Lampen over badekarret hører til badet (det almindelige rum)
    expect(groupSupplies(p, g2)).toBe('Bad (1 stik, 1 lampe)');
    expect(groupSupplies(p, g3)).toBe('Køkken (1 lampe), Bad (1 lampe)');
    g1.directoryText = 'Stik ved bordpladen';
    const rows = directoryRows(p);
    expect(rows[0]).toMatchObject({ text: 'Stik ved bordpladen', auto: 'Køkken (2 stik)', protection: 'B13', rcd: 'Egen (30 mA)' });
  });

  it('strimler pr. skinne i moduler; lange skinner deles ved en grænse mellem komponenter', () => {
    const p = house();
    const board: BoardDesign = {
      ...directoryBoard(p).board,
      rows: 3,
      modulesPerRow: 18,
      items: [
        { id: 'h', kind: 'hovedafbryder', row: 0, pos: 0, width: 4, poles: 4, label: '' },
        { id: 'a', kind: 'mcb', row: 0, pos: 4, width: 1, poles: 1, label: '', groupId: 'g1' },
        { id: 'b', kind: 'mcb', row: 0, pos: 12, width: 4, poles: 1, label: '', groupId: 'g2' },
        { id: 'c', kind: 'mcb', row: 2, pos: 0, width: 1, poles: 1, label: '', groupId: 'g3' },
      ],
    };
    const strips = boardStrips(p, board);
    // Skinne 2 er tom og får ingen strimmel
    expect(strips.map((s) => s.row)).toEqual([0, 2]);
    const s0 = strips[0];
    expect(s0.cells.reduce((a, c) => a + c.width, 0)).toBe(18);
    expect(s0.cells[1]).toMatchObject({ pos: 4, title: '1 B13', sub: 'Gruppe 1' });
    expect(s0.cells.filter((c) => c.empty)).toHaveLength(7 + 2);
    // A4 på langs: 15 moduler pr. linje; komponenten på modul 13–16 skæres ikke over
    expect(modulesPerLine('A4')).toBe(15);
    expect(modulesPerLine('A3')).toBe(22);
    const parts = splitStrips(strips, 15).filter((s) => s.row === 0);
    expect(parts.map((s) => [s.from, s.to, s.part, s.parts])).toEqual([
      [0, 12, 1, 2],
      [12, 18, 2, 2],
    ]);
  });

  it('uden tavledesign placeres komponenterne automatisk', () => {
    const p = house();
    const { board, auto } = directoryBoard(p);
    expect(auto).toBe(true);
    expect(board.items.some((i) => i.groupId === 'g1')).toBe(true);
  });
});
