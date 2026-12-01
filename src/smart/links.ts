import { unitDevice } from '../assembly/units';
import type { Device, Sheet, SmartModule } from '../model/types';

export interface SmartLink {
  hostId: string;
  moduleId: string;
  kind: 'last' | 'indgang';
  index: number;
  targetId: string;
}

export function smartLinks(sheet: Sheet): SmartLink[] {
  const out: SmartLink[] = [];
  for (const d of sheet.devices)
    for (const m of d.smart ?? []) {
      m.channels.forEach((ch, i) => ch.loadDeviceIds.forEach((t) => out.push({ hostId: d.id, moduleId: m.id, kind: 'last', index: i, targetId: t })));
      m.inputs.forEach((inp, i) => inp.switchDeviceId && out.push({ hostId: d.id, moduleId: m.id, kind: 'indgang', index: i, targetId: unitDevice(inp.switchDeviceId) }));
    }
  return out;
}

/** Moduler (med vært), der styrer et symbol. */
export function controllersOf(sheet: Sheet, deviceId: string): { host: Device; module: SmartModule; channel: number }[] {
  const out: { host: Device; module: SmartModule; channel: number }[] = [];
  for (const d of sheet.devices)
    for (const m of d.smart ?? []) m.channels.forEach((ch, i) => ch.loadDeviceIds.includes(deviceId) && out.push({ host: d, module: m, channel: i }));
  return out;
}
