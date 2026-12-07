/**
 * Katalog over smarthome-produkter (Shelly, Zigbee, Hue/IKEA).
 *
 * Mærkedata er vejledende og skal tjekkes mod producentens datablad. Ejerens rettelser
 * og "verificeret"-status gemmes lokalt (gælder alle projekter) – se Tabelværdier.
 */
import { readDataSync, writeData } from '../userdata/io';
import { create } from 'zustand';

export type SmartKind = 'relæ' | 'dimmer' | 'indgange' | 'energimåler' | 'pære';
export type SmartMount = 'indbygning' | 'din' | 'pære';
export type SmartRadio = 'Wi-Fi' | 'Zigbee';

export interface SmartProduct {
  id: string;
  name: string;
  brand: 'Shelly' | 'Zigbee' | 'Philips Hue' | 'IKEA';
  kind: SmartKind;
  mount: SmartMount;
  radio: SmartRadio;
  outputs: number;
  inputs: number;
  /** Største strøm pr. kanal (A). */
  maxA?: number;
  /** Største samlede strøm for modulet (A). */
  totalA?: number;
  /** Dimmer: største effekt pr. kanal (W), resistiv/glødelampe. */
  maxW?: number;
  /** Dimmer: største LED-effekt pr. kanal (W). */
  ledMaxW?: number;
  needsNeutral: boolean;
  powerMetering: boolean;
  /** Potentialfrit relæ (tørt kontaktsæt). */
  dryContact?: boolean;
  /** Energimåler: antal strømtransformere og deres max (A). */
  ctCount?: number;
  ctMaxA?: number;
  phases?: 1 | 3;
  /** Forsynes fra en lavvolt-forsyning (fx 12–24 V DC) – indgangene er lavvolt. */
  lowVoltage?: boolean;
  note?: string;
}

const P: SmartProduct[] = [
  // Shelly – indbygning
  { id: 'shelly-1', name: 'Shelly 1 (Gen3/Gen4)', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 1, maxA: 16, needsNeutral: true, powerMetering: false, dryContact: true },
  { id: 'shelly-1pm', name: 'Shelly 1PM (Gen3/Gen4)', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 1, maxA: 16, needsNeutral: true, powerMetering: true },
  { id: 'shelly-1-mini', name: 'Shelly 1 Mini Gen3', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 1, maxA: 8, needsNeutral: true, powerMetering: false },
  { id: 'shelly-1pm-mini', name: 'Shelly 1PM Mini Gen3', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 1, maxA: 8, needsNeutral: true, powerMetering: true },
  { id: 'shelly-2pm', name: 'Shelly 2PM (Gen3/Gen4)', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 2, inputs: 2, maxA: 10, totalA: 16, needsNeutral: true, powerMetering: true, note: 'Kan også styre rullegardin/persienne.' },
  { id: 'shelly-1l', name: 'Shelly 1L Gen3 (uden nul)', brand: 'Shelly', kind: 'relæ', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 2, maxA: 4.1, needsNeutral: false, powerMetering: false, note: 'Kræver minimumsbelastning eller bypass ved små LED-laster.' },
  { id: 'shelly-dimmer', name: 'Shelly Dimmer Gen3', brand: 'Shelly', kind: 'dimmer', mount: 'indbygning', radio: 'Wi-Fi', outputs: 1, inputs: 2, maxW: 200, ledMaxW: 110, needsNeutral: true, powerMetering: true },
  { id: 'shelly-plus-uni', name: 'Shelly Plus Uni (lavvolt, 2 indgange, 1-Wire)', brand: 'Shelly', kind: 'indgange', mount: 'indbygning', radio: 'Wi-Fi', outputs: 0, inputs: 2, needsNeutral: false, powerMetering: false, lowVoltage: true, note: 'Forsynes med lavvolt DC (tjek spændingsområdet i databladet). Har også 1-Wire/DHT22 og analog indgang. Udgangene er små potentialfri kontakter.' },
  { id: 'shelly-i4-dc', name: 'Shelly i4 DC (4 indgange, lavvolt)', brand: 'Shelly', kind: 'indgange', mount: 'indbygning', radio: 'Wi-Fi', outputs: 0, inputs: 4, needsNeutral: false, powerMetering: false, lowVoltage: true, note: 'Forsynes med lavvolt DC (tjek spændingsområdet i databladet).' },
  { id: 'shelly-i4', name: 'Shelly i4 Gen3 (4 indgange)', brand: 'Shelly', kind: 'indgange', mount: 'indbygning', radio: 'Wi-Fi', outputs: 0, inputs: 4, needsNeutral: true, powerMetering: false },
  // Shelly Pro – DIN
  { id: 'shelly-pro-1pm', name: 'Shelly Pro 1PM', brand: 'Shelly', kind: 'relæ', mount: 'din', radio: 'Wi-Fi', outputs: 1, inputs: 2, maxA: 16, needsNeutral: true, powerMetering: true },
  { id: 'shelly-pro-2pm', name: 'Shelly Pro 2PM', brand: 'Shelly', kind: 'relæ', mount: 'din', radio: 'Wi-Fi', outputs: 2, inputs: 2, maxA: 16, needsNeutral: true, powerMetering: true },
  { id: 'shelly-pro-3', name: 'Shelly Pro 3 (potentialfri)', brand: 'Shelly', kind: 'relæ', mount: 'din', radio: 'Wi-Fi', outputs: 3, inputs: 3, maxA: 16, needsNeutral: true, powerMetering: false, dryContact: true },
  { id: 'shelly-pro-4pm', name: 'Shelly Pro 4PM', brand: 'Shelly', kind: 'relæ', mount: 'din', radio: 'Wi-Fi', outputs: 4, inputs: 4, maxA: 16, totalA: 40, needsNeutral: true, powerMetering: true },
  { id: 'shelly-pro-dimmer-1pm', name: 'Shelly Pro Dimmer 1PM', brand: 'Shelly', kind: 'dimmer', mount: 'din', radio: 'Wi-Fi', outputs: 1, inputs: 2, maxW: 400, ledMaxW: 400, needsNeutral: true, powerMetering: true },
  { id: 'shelly-pro-dimmer-2pm', name: 'Shelly Pro Dimmer 2PM', brand: 'Shelly', kind: 'dimmer', mount: 'din', radio: 'Wi-Fi', outputs: 2, inputs: 4, maxW: 200, ledMaxW: 200, needsNeutral: true, powerMetering: true },
  // Shelly – energimåling
  { id: 'shelly-pro-3em', name: 'Shelly Pro 3EM (3-faset)', brand: 'Shelly', kind: 'energimåler', mount: 'din', radio: 'Wi-Fi', outputs: 0, inputs: 0, ctCount: 3, ctMaxA: 120, phases: 3, needsNeutral: true, powerMetering: true },
  { id: 'shelly-pro-em-50', name: 'Shelly Pro EM-50', brand: 'Shelly', kind: 'energimåler', mount: 'din', radio: 'Wi-Fi', outputs: 0, inputs: 0, ctCount: 2, ctMaxA: 50, phases: 1, needsNeutral: true, powerMetering: true },
  { id: 'shelly-em-gen3', name: 'Shelly EM Gen3', brand: 'Shelly', kind: 'energimåler', mount: 'din', radio: 'Wi-Fi', outputs: 0, inputs: 0, ctCount: 2, ctMaxA: 50, phases: 1, needsNeutral: true, powerMetering: true },
  // Zigbee
  { id: 'zb-relay', name: 'Zigbee-relæ, indbygning (fx Sonoff ZBMINI)', brand: 'Zigbee', kind: 'relæ', mount: 'indbygning', radio: 'Zigbee', outputs: 1, inputs: 1, maxA: 10, needsNeutral: true, powerMetering: false },
  { id: 'zb-relay-nn', name: 'Zigbee-relæ uden nul (fx Sonoff ZBMINI-L2)', brand: 'Zigbee', kind: 'relæ', mount: 'indbygning', radio: 'Zigbee', outputs: 1, inputs: 1, maxA: 6, needsNeutral: false, powerMetering: false },
  { id: 'zb-dimmer', name: 'Zigbee-dimmer, indbygning', brand: 'Zigbee', kind: 'dimmer', mount: 'indbygning', radio: 'Zigbee', outputs: 1, inputs: 1, maxW: 200, ledMaxW: 150, needsNeutral: true, powerMetering: false },
  { id: 'hue-bulb', name: 'Philips Hue pære (E27/GU10)', brand: 'Philips Hue', kind: 'pære', mount: 'pære', radio: 'Zigbee', outputs: 0, inputs: 0, needsNeutral: false, powerMetering: false },
  { id: 'ikea-bulb', name: 'IKEA smart pære (TRÅDFRI/DIRIGERA)', brand: 'IKEA', kind: 'pære', mount: 'pære', radio: 'Zigbee', outputs: 0, inputs: 0, needsNeutral: false, powerMetering: false },
];

// --- Ejerens rettelser ------------------------------------------------------------------

export interface ProductOverride {
  maxA?: number;
  totalA?: number;
  maxW?: number;
  ledMaxW?: number;
  ctMaxA?: number;
  needsNeutral?: boolean;
}

export interface SmartState {
  overrides: Record<string, ProductOverride>;
  verified: Record<string, string>;
  /** Hvornår hvert produkt sidst blev rettet/verificeret – bruges ved fletning (v0.22). */
  changed: Record<string, string>;
}

interface SmartStore extends SmartState {
  setOverride: (id: string, o: ProductOverride) => void;
  setVerified: (id: string, on: boolean) => void;
  reset: (id: string) => void;
  replace: (s: SmartState) => void;
}

export function parseSmart(text: string | null): SmartState {
  try {
    if (text) {
      const d = JSON.parse(text);
      return { overrides: d.overrides ?? {}, verified: d.verified ?? {}, changed: d.changed ?? {} };
    }
  } catch {
    /* ødelagt – start forfra */
  }
  return { overrides: {}, verified: {}, changed: {} };
}

export const serializeSmart = (s: SmartState) =>
  JSON.stringify({ format: 'stromlinje-smarthome', version: 1, overrides: s.overrides, verified: s.verified, changed: s.changed });

const save = (s: SmartState) => void writeData('smarthome', serializeSmart(s));
const stamp = (s: SmartState, id: string) => ({ ...s.changed, [id]: new Date().toISOString() });

export const useSmartProducts = create<SmartStore>((set, get) => ({
  ...(typeof window !== 'undefined' ? parseSmart(readDataSync('smarthome')) : { overrides: {}, verified: {}, changed: {} }),
  setOverride: (id, o) => {
    const next = { overrides: { ...get().overrides, [id]: { ...get().overrides[id], ...o } }, verified: get().verified, changed: stamp(get(), id) };
    save(next);
    set(next);
  },
  setVerified: (id, on) => {
    const verified = { ...get().verified };
    if (on) verified[id] = new Date().toISOString();
    else delete verified[id];
    const next = { overrides: get().overrides, verified, changed: stamp(get(), id) };
    save(next);
    set(next);
  },
  reset: (id) => {
    const overrides = { ...get().overrides };
    delete overrides[id];
    const next = { overrides, verified: get().verified, changed: stamp(get(), id) };
    save(next);
    set(next);
  },
  replace: (s) => {
    save(s);
    set({ overrides: s.overrides, verified: s.verified, changed: s.changed });
  },
}));

export const SMART_PRODUCTS = P;

export function getProduct(id: string, overrides: Record<string, ProductOverride> = useSmartProducts.getState().overrides): SmartProduct {
  const base = P.find((p) => p.id === id) ?? {
    id,
    name: `Ukendt produkt (${id})`,
    brand: 'Zigbee' as const,
    kind: 'relæ' as const,
    mount: 'indbygning' as const,
    radio: 'Zigbee' as const,
    outputs: 1,
    inputs: 0,
    needsNeutral: true,
    powerMetering: false,
  };
  const o = overrides[id];
  return o ? { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) } : base;
}

// --- Hvor må produkterne sidde -------------------------------------------------------------

const LAMP_HOSTS = ['lampe', 'lampe-vaeg', 'spot', 'lampe-ude', 'armatur-led', 'noedlys'];
const INWALL_HOSTS = ['afb-', 'lampe', 'spot', 'armatur-led', 'daase', 'stik-', 'emhaette', 'ventilator', 'varmepanel', 'termostat', 'vandvarmer', 'shaver', 'ringetryk'];
const DIN_HOSTS = ['tavle', 'tavle-under'];
const LV_HOSTS = ['styring', 'sensor-', 'daase'];

export function productsForHost(symbolId: string): SmartProduct[] {
  return P.filter((p) => {
    if (p.lowVoltage) return LV_HOSTS.some((h) => symbolId === h || symbolId.startsWith(h));
    if (p.mount === 'din') return DIN_HOSTS.includes(symbolId);
    if (p.mount === 'pære') return LAMP_HOSTS.includes(symbolId);
    return INWALL_HOSTS.some((h) => symbolId === h || symbolId.startsWith(h));
  });
}

/** Symboler, en kanal kan styre. */
export function isControllableLoad(symbolId: string): boolean {
  return !symbolId.startsWith('afb-') && !symbolId.startsWith('sensor-') && !['tavle', 'styring', 'tavle-under', 'maaler', 'daase', 'daase-forgrening', 'potentialudligning', 'bruser', 'smart-kontakt', 'smart-hub', 'ringetryk'].includes(symbolId);
}

/** Symboler, der kan være indgang (kontakt/tryk). */
export function isSwitchInput(symbolId: string): boolean {
  return symbolId.startsWith('afb-') || symbolId === 'ringetryk' || symbolId.startsWith('sensor-');
}

export function brandLetter(p: SmartProduct): string {
  return p.brand === 'Shelly' ? 'S' : p.brand === 'Philips Hue' ? 'H' : p.brand === 'IKEA' ? 'I' : 'Z';
}

export function newModuleFor(productId: string, id: string) {
  const p = getProduct(productId);
  return {
    id,
    productId,
    channels: Array.from({ length: p.outputs }, () => ({ loadDeviceIds: [] as string[] })),
    inputs: Array.from({ length: p.inputs }, () => ({})),
  };
}
