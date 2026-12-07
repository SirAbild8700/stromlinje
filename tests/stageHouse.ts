/** Testhus til etaper, budget og tilbud (v0.28). */
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project, Room } from '../src/model/types';

export const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
export const room = (id: string, name: string, pts: { x: number; y: number }[], type: Room['type'] = 'almindeligt'): Room => ({ id, name, type, points: pts });
export const dev = (id: string, symbolId: string, x: number, y: number, groupId?: string): Device => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', groupId, props: {} });

/** Køkken (0–4 m) og bad (4–7 m), tavlen i gangen udenfor. Gruppe 1 i køkkenet, 2 i badet, 3 i begge. */
export function house(): Project {
  const p = newProject('Etaper');
  for (const id of ['g1', 'g2', 'g3']) {
    const g = newGroup(p.groups);
    g.id = id;
    p.groups.push(g);
  }
  const s = p.sheets[0];
  s.rooms.push(room('r-k', 'Køkken', rect(0, 0, 4000, 3000)), room('r-b', 'Bad', rect(4000, 0, 3000, 3000)), room('r-kar', 'Badekar', rect(6000, 2000, 900, 900), 'badekar'));
  s.devices.push(
    dev('t', 'tavle', -1000, 1500),
    dev('k1', 'stik-1j', 1000, 100, 'g1'),
    dev('k2', 'stik-1j', 3000, 100, 'g1'),
    dev('b1', 'stik-1j', 5000, 100, 'g2'),
    dev('b2', 'lampe', 6500, 2500, 'g2'),
    dev('k3', 'lampe', 2000, 1500, 'g3'),
    dev('b3', 'lampe', 5500, 1500, 'g3'),
  );
  const cab = (id: string, from: string, to: string) => ({ ...newCable([{ x: 0, y: 0 }, { x: 1000, y: 0 }]), id, fromDeviceId: from, toDeviceId: to });
  s.cables.push(cab('c1', 't', 'k1'), cab('c2', 'k2', 'k1'), cab('c3', 't', 'b1'), cab('c4', 'b1', 'b2'), cab('c5', 'k3', 't'));
  p.stages = [
    { id: 'e1', name: '1: Køkken', roomIds: ['r-k'] },
    { id: 'e2', name: '2: Bad', roomIds: ['r-b'] },
  ];
  return p;
}
