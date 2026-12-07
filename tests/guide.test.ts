import { describe, expect, it } from 'vitest';
import { buildGuide, emptyGuideSections, guidePlaces, guideRcds, guideRooms, guideSmart, guideDc } from '../src/docs/guide';
import { dev, house, rect, room } from './stageHouse';

const sender = { name: 'Jensens El', contact: 'Per Jensen', phone: '12 34 56 78', email: '', authNo: '1234' };

describe('brugervejledning til huset (v0.29)', () => {
  it('rum for rum: grupper til lys, stik og apparater', () => {
    const p = house();
    const [g1, g2, g3] = p.groups;
    g1.number = '1';
    g2.number = '2';
    g3.number = '10';
    const rooms = guideRooms(p);
    expect(rooms.map((r) => r.room)).toEqual(['Køkken', 'Bad']);
    expect(rooms[0]).toMatchObject({ light: ['10'], sockets: ['1'], other: [] });
    // Lampen over badekarret tæller med i badet; numrene sorteres som tal
    expect(rooms[1]).toMatchObject({ light: ['2', '10'], sockets: ['2'] });
  });

  it('fejlstrømsafbrydere: fælles, kombi og egen – og grupper uden', () => {
    const p = house();
    const [g1, g2, g3] = p.groups;
    p.rcdUnits = [{ id: 'rcd1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
    g1.rcdUnitId = 'rcd1';
    g2.rcdUnitId = 'rcd1';
    g3.rcd.present = false;
    let r = guideRcds(p);
    expect(r.rcds.map((x) => [x.name, x.rating, x.groups.length])).toEqual([['RCD1', '30 mA, type A', 2]]);
    expect(r.noRcd.map((g) => g.id)).toEqual(['g3']);
    g3.protection = { ...g3.protection, type: 'RCBO' };
    r = guideRcds(p);
    expect(r.rcds[1]).toMatchObject({ kind: 'kombi', name: `Kombiafbryder gr. ${g3.number}` });
    expect(r.noRcd).toEqual([]);
  });

  it('smarthome og lavvolt med placering', () => {
    const p = house();
    const s = p.sheets[0];
    const sw = dev('a1', 'afb-1', 300, 2800, 'g3');
    sw.smart = [{ id: 'm1', productId: 'shelly-1pm-mini', name: 'Køkken loft', channels: [{ loadDeviceIds: ['k3'] }], inputs: [{ switchDeviceId: 'a1' }] }];
    const pir = dev('pir', 'sensor-pir', 5500, 2800);
    pir.dcSupplyId = 'psu';
    s.devices.push(sw, pir);
    p.dcSupplies = [{ id: 'psu', name: 'PSU1', outputV: 24, ratedA: 2.5, color: '#000', system: 'SELV', groupId: 'g3' }];
    const sm = guideSmart(p);
    expect(sm).toHaveLength(1);
    expect(sm[0]).toMatchObject({ name: 'Køkken loft', product: 'Shelly 1PM Mini Gen3' });
    expect(sm[0].where).toMatch(/^Bag afbryder .* i Køkken$/);
    expect(sm[0].controls[0]).toMatch(/ i Køkken$/);
    expect(sm[0].inputs[0]).toMatch(/^Afbryder .* i Køkken$/);
    const dc = guideDc(p);
    expect(dc[0].group?.id).toBe('g3');
    expect(dc[0].devices[0]).toMatch(/ i Bad$/);
  });

  it('placeringer fra tegningen – egne tekster vinder; tomme afsnit kommer ikke med', () => {
    const p = house();
    const s = p.sheets[0];
    s.rooms.push(room('r-g', 'Bryggers', rect(-2000, 0, 2000, 3000)));
    s.devices.push(dev('m', 'maaler', -1500, 200));
    expect(guidePlaces(p)).toMatchObject({ board: 'Bryggers', meter: 'Bryggers', mainSwitch: '' });
    p.guide = { boardPlace: 'I skabet bag døren', omit: ['tegninger'] };
    const g = buildGuide(p, sender);
    expect(g.places.board).toBe('I skabet bag døren');
    expect(g.contact).toBe('Per Jensen, tlf. 12 34 56 78');
    expect(g.madeBy).toEqual(['Jensens El', 'Per Jensen', 'Aut.-nr. 1234']);
    // Ingen smarthome/lavvolt: afsnittet er tomt; tegninger er slået fra
    expect(g.sections).toEqual(['grupper', 'rcd']);
    expect(emptyGuideSections(p)).toEqual(['smart']);
  });
});
