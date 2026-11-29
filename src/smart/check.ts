import type { Device, Sheet, SmartModule } from '../model/types';
import { getSymbol } from '../symbols/library';
import { getProduct, type SmartProduct } from './catalog';

export interface ChannelLoad {
  watts: number;
  /** Laster uden angivet effekt. */
  unknown: Device[];
  devices: Device[];
  /** Mindst én last er belysning (regnes som LED ved dimmere). */
  lighting: boolean;
}

export function channelLoad(sheet: Sheet, m: SmartModule, index: number): ChannelLoad {
  const ids = m.channels[index]?.loadDeviceIds ?? [];
  const devices = ids.map((id) => sheet.devices.find((d) => d.id === id)).filter((d): d is Device => !!d);
  let watts = 0;
  const unknown: Device[] = [];
  for (const d of devices) {
    if (d.props.powerW) watts += d.props.powerW;
    else unknown.push(d);
  }
  return { watts, unknown, devices, lighting: devices.some((d) => getSymbol(d.symbolId).category === 'Belysning') };
}

/** Grænse for kanalen i W (ved 230 V). */
export function channelLimitW(p: SmartProduct, lighting: boolean): number | null {
  if (p.kind === 'dimmer') return lighting ? (p.ledMaxW ?? p.maxW ?? null) : (p.maxW ?? null);
  if (p.maxA) return p.maxA * 230;
  return null;
}

export function moduleSummary(sheet: Sheet, m: SmartModule): string {
  const p = getProduct(m.productId);
  if (p.kind === 'energimåler') return `${p.ctCount ?? 0} strømtransformere à ${p.ctMaxA ?? '?'} A`;
  const parts: string[] = [];
  m.channels.forEach((_, i) => {
    const l = channelLoad(sheet, m, i);
    parts.push(`K${i + 1}: ${l.devices.length} last${l.devices.length === 1 ? '' : 'er'}${l.watts ? `, ${l.watts} W` : ''}`);
  });
  return parts.join(' · ');
}
