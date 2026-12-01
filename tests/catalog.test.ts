import { beforeEach, describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { combine } from '../src/assembly/check';
import { assemblyIssues } from '../src/assembly/check';
import { emptyCatalog, groupProtectionKey, itemKeys, linkDevice, syncCatalogDevices, usedItems, type Catalog } from '../src/catalog/catalog';
import { useCatalog } from '../src/catalog/store';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { CatalogItem, Device, Project } from '../src/model/types';
import { useProject } from '../src/store/projectStore';

const dev = (id: string, symbolId: string, x = 0, y = 0, extra: Partial<Device> = {}): Device => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, ...extra });

const afb: CatalogItem = {
  id: 'v-afb',
  kind: 'materiel',
  name: 'LK FUGA afbryder 1-polet, hvid',
  symbolId: 'afb-1',
  props: { ipRating: 'IP20' },
  series: 'fuga',
  parts: [
    { role: 'indsats', name: 'Afbryder 1-polet 1 modul', elNumber: '1111111', modules: 1, face: 'afbryder' },
    { role: 'tangent', name: 'Tangent 1 modul hvid', elNumber: '2222222', modules: 1 },
    { role: 'ramme', name: 'Ramme 1 modul hvid', elNumber: '3333333', modules: 1, positions: 1 },
    { role: 'underlag', name: 'Indmuringsdåse', elNumber: '4444444', mount: 'indmuring' },
  ],
};
const ude: CatalogItem = { id: 'v-ude', kind: 'materiel', name: 'Påvægs stik IP44 komplet', symbolId: 'stik-1j-ip44', elNumber: '5555555', props: { ipRating: 'IP44' } };
const lampe: CatalogItem = { id: 'v-lampe', kind: 'materiel', name: 'Udendørs væglampe LED', symbolId: 'lampe-ude', elNumber: '6666666', props: { powerW: 12, ipRating: 'IP54' }, mountingHeightMm: 2100 };

function setCatalog(items: CatalogItem[], standard: Record<string, string> = {}): Catalog {
  const c: Catalog = { ...emptyCatalog(), items, standard };
  useCatalog.setState({ catalog: c });
  return c;
}

describe('varekatalog', () => {
  beforeEach(() => setCatalog([]));

  it('vare på et symbol: sæt af dele, én komplet vare og én vare uden dele', () => {
    const a = dev('a', 'afb-1');
    linkDevice(a, afb, true);
    expect(a.catalogId).toBe('v-afb');
    expect(a.props.ipRating).toBe('IP20');
    expect(a.assembly?.parts.map((p) => p.elNumber)).toEqual(['1111111', '2222222', '3333333', '4444444']);
    const s = dev('s', 'stik-1j-ip44');
    linkDevice(s, ude, true);
    expect(s.assembly?.complete).toBe(true);
    expect(s.assembly?.parts).toHaveLength(1);
    expect(s.assembly?.parts[0].elNumber).toBe('5555555');
    const p = newProject('t');
    p.sheets[0].devices.push(s);
    expect(assemblyIssues(s, p.sheets[0])).toEqual([]);
    const l = dev('l', 'lampe-ude');
    linkDevice(l, lampe, true);
    expect(l.props).toMatchObject({ elNumber: '6666666', productName: 'Udendørs væglampe LED', powerW: 12, mountingHeightMm: 2100 });
  });

  it('rettelser i kataloget slår igennem – undtagen felter rettet i hånden', () => {
    const cat = setCatalog([lampe]);
    const p = newProject('t');
    const l1 = dev('l1', 'lampe-ude');
    const l2 = dev('l2', 'lampe-ude');
    linkDevice(l1, lampe);
    linkDevice(l2, lampe);
    p.sheets[0].devices.push(l1, l2);
    useProject.getState().load(p, null, null);
    // Ret effekten på l2 i hånden
    useProject.getState().mutate((d) => void (d.sheets[0].devices[1].props.powerW = 20));
    expect(useProject.getState().project.sheets[0].devices[1].catalogLocal).toEqual(['powerW']);
    // Varen rettes i kataloget
    const changed: Catalog = { ...cat, items: [{ ...lampe, props: { powerW: 9, ipRating: 'IP65' }, elNumber: '7777777' }] };
    useCatalog.setState({ catalog: changed });
    useProject.getState().syncExternal((d) => syncCatalogDevices(d as Project, null, changed));
    const [a, b] = useProject.getState().project.sheets[0].devices;
    expect(a.props).toMatchObject({ powerW: 9, ipRating: 'IP65', elNumber: '7777777' });
    expect(b.props).toMatchObject({ powerW: 20, ipRating: 'IP65', elNumber: '7777777' });
    // Brug varens værdier igen
    useProject.getState().mutate((d) => void delete d.sheets[0].devices[1].catalogLocal);
    expect(useProject.getState().project.sheets[0].devices[1].props.powerW).toBe(9);
  });

  it('fælles ramme: varens dele på et medlem rører ikke den fælles ramme', () => {
    setCatalog([afb]);
    const p = newProject('t');
    const s = p.sheets[0];
    const k = dev('k', 'afb-korr', 0, 0, { props: { mountingHeightMm: 1100 } });
    const a = dev('a', 'afb-1', 0, 0, { props: { mountingHeightMm: 1000 } });
    s.devices.push(k, a);
    useProject.getState().load(p, null, null);
    useProject.getState().mutate((d) => {
      const sh = d.sheets[0];
      for (const x of sh.devices) x.assembly = { series: 'fuga', parts: [{ role: 'indsats', name: 'x', modules: 1, face: 'afbryder' }, { role: 'tangent', name: 't', modules: 1 }] };
      combine(sh, ['k', 'a']);
      linkDevice(sh.devices[1] as Device, afb);
    });
    const [kk, aa] = useProject.getState().project.sheets[0].devices;
    expect(kk.assembly?.parts.some((x) => x.role === 'ramme')).toBe(true);
    expect(aa.assembly?.parts.filter((x) => x.role === 'ramme' || x.role === 'underlag')).toEqual([]);
    expect(aa.assembly?.parts.map((x) => x.elNumber)).toEqual(['1111111', '2222222']);
    expect(aa.catalogLocal).toBeUndefined();
  });

  it('materialelisten: tavle, kabel og føringsvej fra kataloget', () => {
    const p = newProject('t');
    const g = newGroup([]);
    g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
    p.groups.push(g);
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle'), dev('x', 'stik-2j', 3000, 0));
    const c = newCable([{ x: 0, y: 0 }, { x: 3000, y: 0 }], 'pvik-3g1.5');
    Object.assign(c, { fromDeviceId: 't', toDeviceId: 'x', groupId: g.id });
    s.cables.push(c);
    const mcb: CatalogItem = { id: 'v-mcb', kind: 'tavle', name: 'ABB S201 B13', elNumber: '1234567', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 } };
    const kab: CatalogItem = { id: 'v-kab', kind: 'kabel', name: 'PVIK 3G1,5 grå (100 m)', elNumber: '7654321', cable: { ...c.spec } };
    const clips: CatalogItem = { id: 'v-clips', kind: 'foering', name: 'Kabelclips 7-10 mm hvid', price: 0.35, matchKeys: ['fast:kabelclips:PVIK 3G1,5'] };
    expect(itemKeys(mcb)).toEqual([groupProtectionKey(g)]);
    const cat = setCatalog([mcb, kab, clips]);
    const lines = buildMaterials(p, null, undefined, cat);
    const m = lines.find((l) => l.key === 'mcb:B13:1')!;
    expect(m).toMatchObject({ name: 'ABB S201 B13', elNumber: '1234567', catalogId: 'v-mcb' });
    expect(lines.find((l) => l.key.startsWith('kabel:'))).toMatchObject({ name: 'PVIK 3G1,5 grå (100 m)', elNumber: '7654321' });
    const cl = lines.find((l) => l.key.startsWith('fast:'));
    if (cl) expect(cl).toMatchObject({ name: 'Kabelclips 7-10 mm hvid', manualPrice: 0.35 });
    // Projektets egne rettelser vinder
    p.materials = { overrides: { 'mcb:B13:1': { elNumber: '999' } }, extra: [] };
    expect(buildMaterials(p, null, undefined, cat).find((l) => l.key === 'mcb:B13:1')?.elNumber).toBe('999');
    // Kopien i projektet: de brugte varer
    expect(usedItems(p, cat, lines.map((l) => l.key)).map((x) => x.id).sort()).toEqual(['v-kab', 'v-mcb', ...(cl ? ['v-clips'] : [])].sort());
  });

  it('projektets kopi bruges, når varen ikke findes i kataloget', () => {
    const p = newProject('t');
    const l = dev('l', 'lampe-ude', 0, 0, { catalogId: 'v-lampe' });
    p.sheets[0].devices.push(l);
    p.catalogCopy = [lampe];
    syncCatalogDevices(p, null, emptyCatalog());
    expect(p.sheets[0].devices[0].props.elNumber).toBe('6666666');
  });
});
