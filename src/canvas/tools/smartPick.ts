/** Tegneværktøj: Smarthome: valg på tegningen (vært, last, indgang, styring) (flyttet fra controller.ts i v0.27). */
import { hitTest } from '../../model/hittest';
import type { Device } from '../../model/types';
import { useEditor } from '../../store/editorStore';
import { getSymbol } from '../../symbols/library';
import { isControllableLoad, isSwitchInput } from '../../smart/catalog';
import { isControllerSymbol, isLowVoltageSymbol } from '../../calc/dc';
import { switchUnitAt } from '../../wiring/useWiring';
import type { PointerInfo, ToolController } from '../controller';

export function smartPickClick(tc: ToolController, e: PointerInfo) {
  const pick = tc.ed.smartPick!;
  const sheet = tc.sheet;
  if (!sheet) return;
  const hit = hitTest(sheet, e.world, { ...tc.hitOpts(), layers: { ...tc.ed.layers, cables: false, walls: false, rooms: false, texts: false, dimensions: false } });
  if (!hit || hit.kind !== 'device') {
    tc.setStatus('Klik på et symbol (Esc annullerer).');
    return;
  }
  const target = sheet.devices.find((d) => d.id === hit.id)!;
  const name = getSymbol(target.symbolId).name;
  if (pick.target === 'styring' || pick.target === 'sensor') {
    // Sensor ↔ styring
    const wantController = pick.target === 'styring';
    if (wantController ? !isControllerSymbol(target.symbolId) : !isLowVoltageSymbol(target.symbolId) || isControllerSymbol(target.symbolId)) {
      tc.setStatus(wantController ? `${name} er ikke en styring. Klik på en styring (STY).` : `${name} er ikke en lavvolt-enhed. Klik på en sensor.`);
      return;
    }
    let added = true;
    tc.mutateSheet((s) => {
      const sensor = s.devices.find((d) => d.id === (wantController ? pick.hostId : target.id));
      const ctl = wantController ? target.id : pick.hostId;
      if (!sensor) return;
      if (!wantController && sensor.controllerId === ctl) {
        sensor.controllerId = undefined;
        added = false;
      } else sensor.controllerId = ctl;
    });
    useEditor.getState().set({ smartPick: null });
    useEditor.getState().setSelection([{ kind: 'device', id: pick.hostId }]);
    tc.setStatus(wantController ? `Tilsluttet ${name}.` : `${name} ${added ? 'er tilsluttet styringen' : 'er fjernet fra styringen'}.`);
    return;
  }
  if (pick.target === 'last' && !isControllableLoad(target.symbolId)) {
    tc.setStatus(`${name} kan ikke styres af en kanal. Vælg fx en lampe eller et udtag.`);
    return;
  }
  if (pick.target === 'indgang' && !isSwitchInput(target.symbolId)) {
    tc.setStatus(`${name} kan ikke være indgang. Vælg en afbryder eller et tryk.`);
    return;
  }
  let added = true;
  tc.mutateSheet((s) => {
    const host = s.devices.find((d) => d.id === pick.hostId);
    const m = host?.smart?.find((x) => x.id === pick.moduleId);
    if (!m) return;
    if (pick.target === 'last') {
      const ch = m.channels[pick.index];
      if (!ch) return;
      if (ch.loadDeviceIds.includes(target.id)) {
        ch.loadDeviceIds = ch.loadDeviceIds.filter((x) => x !== target.id);
        added = false;
      } else ch.loadDeviceIds.push(target.id);
    } else {
      const inp = m.inputs[pick.index];
      // Samlet komponent: den afbryder i symbolet, der er klikket på
      if (inp) inp.switchDeviceId = switchUnitAt(target as Device, tc.proj.settings.symbolSizeMm, e.world)?.id ?? target.id;
    }
  });
  useEditor.getState().set({ smartPick: null });
  useEditor.getState().setSelection([{ kind: 'device', id: pick.hostId }]);
  tc.setStatus(
    pick.target === 'last'
      ? `${name} ${added ? 'styres nu af' : 'er fjernet fra'} kanal ${pick.index + 1}.`
      : `${name} er nu indgang ${pick.index + 1}.`,
  );
}
