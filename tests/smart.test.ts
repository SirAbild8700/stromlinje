import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { runRules } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import { copyItems, deleteItems, pasteItems } from '../src/model/ops';
import type { Device, Project } from '../src/model/types';
import { newModuleFor, productsForHost } from '../src/smart/catalog';
import { channelLoad } from '../src/smart/check';

const T = defaultTables();
const dev = (id: string, symbolId: string, groupId?: string, props: Device['props'] = {}): Device => ({
  id,
  symbolId,
  x: 0,
  y: 0,
  rotationDeg: 0,
  mirrored: false,
  label: '',
  groupId,
  props,
});
const rule = (p: Project, id: string) => runRules(p, T).find((r) => r.rule.id === id)!;

function project(productId = 'shelly-1pm'): Project {
  const p = newProject('Smart');
  const g = newGroup([]);
  g.id = 'g1';
  g.protection.ratingA = 13;
  p.groups.push(g);
  const s = p.sheets[0];
  const sw = dev('sw', 'afb-1', 'g1');
  sw.smart = [{ ...newModuleFor(productId, 'm1') }];
  s.devices.push(sw, dev('l1', 'lampe', 'g1', { powerW: 60 }), dev('l2', 'spot', 'g1', { powerW: 100 }));
  sw.smart[0].channels[0].loadDeviceIds = ['l1', 'l2'];
  return p;
}

describe('smarthome', () => {
  it('foreslår kun produkter, der passer til værten', () => {
    expect(productsForHost('afb-1').every((p) => p.mount === 'indbygning')).toBe(true);
    expect(productsForHost('tavle').every((p) => p.mount === 'din')).toBe(true);
    expect(productsForHost('lampe').some((p) => p.kind === 'pære')).toBe(true);
  });

  it('summerer belastningen pr. kanal og tjekker dimmerens LED-grænse', () => {
    const p = project('shelly-dimmer');
    const l = channelLoad(p.sheets[0], p.sheets[0].devices[0].smart![0], 0);
    expect(l.watts).toBe(160);
    expect(l.lighting).toBe(true);
    expect(rule(p, 'smart-load').status).toBe('fejl'); // 160 W > 110 W LED
    const r = rule(project('shelly-1pm'), 'smart-load');
    expect(r.status).toBe('ok');
  });

  it('advarer om sikring større end modulets mærkestrøm og manglende nul', () => {
    const p = project('shelly-1pm-mini');
    expect(rule(p, 'smart-fuse').status).toBe('advarsel'); // 13 A > 8 A
    expect(rule(p, 'smart-neutral').status).toBe('advarsel');
    p.sheets[0].devices[0].smart![0].neutralAvailable = true;
    expect(rule(p, 'smart-neutral').status).toBe('ok');
  });

  it('opdager smart pære bag almindelig afbryder og Zigbee uden hub', () => {
    const p = newProject();
    const s = p.sheets[0];
    const lamp = dev('l', 'lampe');
    lamp.smart = [newModuleFor('hue-bulb', 'b')];
    s.devices.push(lamp, dev('sw', 'afb-1'));
    const c = newCable([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    c.fromDeviceId = 'sw';
    c.toDeviceId = 'l';
    s.cables.push(c);
    expect(rule(p, 'smart-bulb').status).toBe('advarsel');
    expect(rule(p, 'smart-hub').status).toBe('advarsel');
    s.devices.push(dev('hub', 'smart-hub'));
    expect(rule(p, 'smart-hub').status).toBe('ok');
  });

  it('tjekker energimålerens strømtransformere', () => {
    const p = newProject();
    p.settings.supply.mainFuseA = 125;
    const board = dev('t', 'tavle');
    board.smart = [{ ...newModuleFor('shelly-pro-3em', 'e'), measuresSupply: true }];
    p.sheets[0].devices.push(board);
    expect(rule(p, 'smart-em').status).toBe('fejl'); // 125 A > 120 A
    p.settings.supply.mainFuseA = 63;
    expect(rule(p, 'smart-em').status).toBe('ok');
  });

  it('rydder forbindelser ved sletning og flytter dem med ved kopi', () => {
    const p = project();
    const s1 = produce(p.sheets[0], (d) => deleteItems(d, [{ kind: 'device', id: 'l1' }]));
    expect(s1.devices[0].smart![0].channels[0].loadDeviceIds).toEqual(['l2']);
    const clip = copyItems(p.sheets[0], [
      { kind: 'device', id: 'sw' },
      { kind: 'device', id: 'l1' },
    ]);
    const s2 = produce(p.sheets[0], (d) => void pasteItems(d, clip, 100, 100, new Set(['g1'])));
    const copy = s2.devices[3];
    const ids = copy.smart![0].channels[0].loadDeviceIds;
    expect(ids).toContain(s2.devices[4].id); // kopien af l1
    expect(ids).toContain('l2'); // ikke kopieret – peger stadig på originalen
    expect(copy.smart![0].id).not.toBe('m1');
  });

  it('kommer med i materialelisten', () => {
    const lines = buildMaterials(project());
    expect(lines.find((l) => l.category === 'Smarthome')?.name).toContain('Shelly 1PM');
  });
});
