/**
 * Mine oplysninger (v0.28): afsenderen på tilbud og dokumenter – navn/firma, adresse, CVR, telefon, mail, aut.-nr. og
 * standardtekster til tilbud. Gemmes i Mine data som `oplysninger.json` (backup, eksport og fletning som de andre filer;
 * ved fletning vinder den senest rettede udgave).
 */
import { create } from 'zustand';
import { readDataSync, writeData } from '../userdata/io';

export interface SenderInfo {
  /** Firmanavn eller eget navn. */
  name: string;
  /** Kontaktperson (hvis firmanavnet står øverst). */
  contact: string;
  /** Adresse, gerne over flere linjer. */
  address: string;
  cvr: string;
  phone: string;
  email: string;
  web: string;
  /** Autorisationsnummer (Sikkerhedsstyrelsen). */
  authNo: string;
  /** Bank: reg.- og kontonummer til betaling. */
  bank: string;
  /** Standardtekst øverst i et nyt tilbud. */
  quoteIntro: string;
  /** Standardbetingelser nederst i et nyt tilbud. */
  terms: string;
  /** Avance i procent til nye tilbud. */
  markupPct: number;
  /** Gyldighed i dage til nye tilbud. */
  validDays: number;
  /** Næste tilbudsnummer (tælles op, når et tilbud får nummer). */
  nextQuoteNo: number;
  /** Hvornår oplysningerne sidst blev rettet (til fletning). */
  changed?: string;
}

export const DEFAULT_TERMS = [
  'Priserne er i danske kroner. Materialer er regnet ud fra tegningen og kan afvige, hvis arbejdet ændres undervejs.',
  'Ekstraarbejde aftales, før det udføres.',
  'Betaling senest 8 dage efter faktura.',
].join('\n');

export function emptySender(): SenderInfo {
  return {
    name: '',
    contact: '',
    address: '',
    cvr: '',
    phone: '',
    email: '',
    web: '',
    authNo: '',
    bank: '',
    quoteIntro: 'Tak for henvendelsen. Hermed tilbud på el-arbejdet som beskrevet nedenfor.',
    terms: DEFAULT_TERMS,
    markupPct: 0,
    validDays: 30,
    nextQuoteNo: 1,
  };
}

const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number, min = 0) => (typeof v === 'number' && isFinite(v) && v >= min ? v : d);

export function parseSender(text: string | null): SenderInfo {
  const def = emptySender();
  if (!text) return def;
  try {
    const d = JSON.parse(text);
    const s = d && typeof d === 'object' && d.sender && typeof d.sender === 'object' ? d.sender : d;
    return {
      name: str(s.name, def.name),
      contact: str(s.contact, def.contact),
      address: str(s.address, def.address),
      cvr: str(s.cvr, def.cvr),
      phone: str(s.phone, def.phone),
      email: str(s.email, def.email),
      web: str(s.web, def.web),
      authNo: str(s.authNo, def.authNo),
      bank: str(s.bank, def.bank),
      quoteIntro: str(s.quoteIntro, def.quoteIntro),
      terms: str(s.terms, def.terms),
      markupPct: num(s.markupPct, def.markupPct),
      validDays: Math.round(num(s.validDays, def.validDays, 1)),
      nextQuoteNo: Math.round(num(s.nextQuoteNo, def.nextQuoteNo, 1)),
      ...(typeof s.changed === 'string' ? { changed: s.changed } : {}),
    };
  } catch {
    return def;
  }
}

export const serializeSender = (s: SenderInfo) => JSON.stringify({ format: 'stromlinje-oplysninger', version: 1, sender: s }, null, 1);

/** Er der skrevet noget (ud over standardteksterne)? */
export const hasSender = (s: SenderInfo) => !!(s.name.trim() || s.address.trim() || s.cvr.trim() || s.phone.trim() || s.email.trim());

/** Fletning: den senest rettede udgave vinder. */
export function mergeSender(cur: SenderInfo, inc: SenderInfo): { result: SenderInfo; stats: { added: number; updated: number; kept: number } } {
  if (!hasSender(inc) && !inc.changed) return { result: cur, stats: { added: 0, updated: 0, kept: 0 } };
  if ((inc.changed ?? '') > (cur.changed ?? '')) {
    // Tilbudsnummeret må aldrig gå baglæns
    const result = { ...inc, nextQuoteNo: Math.max(inc.nextQuoteNo, cur.nextQuoteNo) };
    return { result, stats: hasSender(cur) || cur.changed ? { added: 0, updated: 1, kept: 0 } : { added: 1, updated: 0, kept: 0 } };
  }
  return { result: { ...cur, nextQuoteNo: Math.max(inc.nextQuoteNo, cur.nextQuoteNo) }, stats: { added: 0, updated: 0, kept: 1 } };
}

/** Afsenderen som linjer til et dokument (tomme felter springes over). */
export function senderLines(s: SenderInfo): string[] {
  const out: string[] = [];
  if (s.name.trim()) out.push(s.name.trim());
  if (s.contact.trim()) out.push(s.contact.trim());
  out.push(...s.address.split('\n').map((l) => l.trim()).filter(Boolean));
  const contact = [s.phone.trim() && `Tlf. ${s.phone.trim()}`, s.email.trim()].filter(Boolean).join(' · ');
  if (contact) out.push(contact);
  if (s.web.trim()) out.push(s.web.trim());
  const ids = [s.cvr.trim() && `CVR ${s.cvr.trim()}`, s.authNo.trim() && `Aut.-nr. ${s.authNo.trim()}`].filter(Boolean).join(' · ');
  if (ids) out.push(ids);
  return out;
}

interface SenderStore {
  sender: SenderInfo;
  update: (patch: Partial<SenderInfo>) => void;
  /** Giv det næste tilbudsnummer og tæl op. */
  takeQuoteNo: () => number;
  replace: (s: SenderInfo) => void;
}

const save = (s: SenderInfo) => void writeData('oplysninger', serializeSender(s));
let timer: ReturnType<typeof setTimeout> | null = null;
/** Gem lidt efter sidste tastetryk (felterne gemmes ved hvert tegn). */
function saveSoon() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    save(useSender.getState().sender);
  }, 400);
}

export const useSender = create<SenderStore>((set, get) => ({
  sender: typeof window !== 'undefined' ? parseSender(readDataSync('oplysninger')) : emptySender(),
  update: (patch) => {
    const sender = { ...get().sender, ...patch, changed: new Date().toISOString() };
    set({ sender });
    saveSoon();
  },
  takeQuoteNo: () => {
    const n = get().sender.nextQuoteNo;
    const sender = { ...get().sender, nextQuoteNo: n + 1, changed: new Date().toISOString() };
    set({ sender });
    save(sender);
    return n;
  },
  replace: (s) => {
    if (timer) clearTimeout(timer);
    timer = null;
    save(s);
    set({ sender: s });
  },
}));

/** Gem med det samme (før lukning, backup og skift af mappe). */
export function flushSender() {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  save(useSender.getState().sender);
}
