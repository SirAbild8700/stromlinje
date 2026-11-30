/**
 * Læs prisfiler fra grossisterne: CSV/tekst (semikolon, tabulator eller komma) og Excel (.xlsx).
 * Resultatet er en tabel af celler; kolonnerne vælges bagefter (og huskes pr. grossist).
 */
import { unzipSync, strFromU8 } from 'fflate';
import { normEl, parsePrice, type ImportMapping, type ImportRow } from './pricebook';

export type Cell = string | number;
export type Table = Cell[][];

/** Afkod tekst: UTF-8, ellers Windows-1252 (almindeligt i danske eksportfiler). */
export function decodeText(data: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder('windows-1252').decode(data);
  }
  return text.replace(/^﻿/, '');
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"' && cur === '') q = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Del i linjer, men ikke inde i anførselstegn. */
function splitRecords(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') q = !q;
    if (!q && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export function parseCsv(text: string): Table {
  const lines = splitRecords(text).filter((l) => l.trim() !== '');
  const sample = lines.slice(0, 20);
  let best = ';';
  let bestScore = -1;
  for (const sep of [';', '\t', ',', '|']) {
    const counts = sample.map((l) => splitLine(l, sep).length);
    const max = Math.max(...counts, 0);
    if (max < 2) continue;
    // Flest linjer med samme antal kolonner (> 1) vinder.
    const same = counts.filter((c) => c === max).length;
    const score = same * 10 + max;
    if (score > bestScore) {
      bestScore = score;
      best = sep;
    }
  }
  return lines.map((l) => splitLine(l, best));
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function xmlText(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Første ark i en .xlsx-fil som tabel. */
export function parseXlsx(data: Uint8Array): Table {
  const files = unzipSync(data);
  const get = (name: string) => (files[name] ? strFromU8(files[name]) : null);
  // Find første ark via workbook.xml og dens relationer.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  const firstSheet = wb ? /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1] : undefined;
  if (firstSheet && rels) {
    const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${firstSheet}"[^>]*\\bTarget="([^"]+)"`).exec(rels) ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${firstSheet}"`).exec(rels);
    if (rel) sheetPath = rel[1].startsWith('/') ? rel[1].slice(1) : 'xl/' + rel[1].replace(/^\.\//, '');
  }
  if (!files[sheetPath]) {
    const any = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
    if (!any) throw new Error('Excel-filen har ingen ark.');
    sheetPath = any;
  }
  const shared: string[] = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const sheet = get(sheetPath)!;
  const rows: Table = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rNum = Number(/\br="(\d+)"/.exec(rm[1])?.[1] ?? rows.length + 1) - 1;
    const row: Cell[] = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const body = cm[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val: Cell = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = xmlText([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else if (t === 'str' || t === 'e') val = xmlText(v ?? '');
      else if (t === 'b') val = v === '1' ? 'SAND' : 'FALSK';
      else if (v !== undefined) {
        const n = Number(v);
        val = Number.isFinite(n) ? n : xmlText(v);
      }
      row[ref ? colIndex(ref) : row.length] = val;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
    rows[rNum] = row;
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

export function readTable(name: string, data: Uint8Array): Table {
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  // xlsx er en zip-fil (starter med "PK").
  if (ext === 'xlsx' || (data[0] === 0x50 && data[1] === 0x4b)) return parseXlsx(data);
  if (ext === 'xls') throw new Error('Gamle Excel-filer (.xls) kan ikke læses. Gem filen som .xlsx eller CSV først.');
  return parseCsv(decodeText(data));
}

const isText = (c: Cell) => typeof c === 'string' && c.trim() !== '' && parsePrice(c) === null && !normEl(c);

/** Find overskriftsrækken: første række med mindst to tekstceller. */
export function guessHeaderRow(t: Table): number {
  for (let r = 0; r < Math.min(t.length, 15); r++) if (t[r].filter(isText).length >= 2) return r;
  return 0;
}

/** Gæt kolonnerne ud fra overskrifterne og indholdet. */
export function guessMapping(t: Table, headerRow: number): Omit<ImportMapping, 'headers' | 'headerRow'> {
  const head = (t[headerRow] ?? []).map((c) => String(c).toLowerCase());
  const data = t.slice(headerRow + 1, headerRow + 60);
  const ncol = Math.max(0, ...t.slice(headerRow, headerRow + 60).map((r) => r.length));
  const find = (re: RegExp, not?: RegExp) => head.findIndex((h) => re.test(h) && !(not && not.test(h)));
  const share = (c: number, ok: (x: Cell) => boolean) => (data.length ? data.filter((r) => ok(r[c] ?? '')).length / data.length : 0);

  let el = find(/\bel[\s.\-]*(nr|nummer|no)\b|^elnr|el-nr/);
  if (el < 0) el = find(/varenr|vare nr|varenummer|art(ikel)?\.?\s*nr/);
  if (el < 0) {
    let best = -1;
    for (let c = 0; c < ncol; c++) {
      const s = share(c, (x) => normEl(x).length === 7);
      if (s > 0.6 && (best < 0 || s > share(best, (x) => normEl(x).length === 7))) best = c;
    }
    el = best;
  }
  let price = find(/netto|din pris|nettopris|kundepris|net price/);
  if (price < 0) price = find(/pris|price|beløb/, /liste|brutto|vejl|udsalg/);
  if (price < 0) {
    for (let c = ncol - 1; c >= 0; c--)
      if (c !== el && share(c, (x) => typeof x === 'number' || (parsePrice(x) !== null && /[,.]\d{1,2}$/.test(String(x)))) > 0.6) {
        price = c;
        break;
      }
  }
  let name = find(/betegnelse|beskrivelse|varetekst|varenavn|tekst|navn|description/);
  if (name < 0) {
    let best = -1;
    let bestLen = 0;
    for (let c = 0; c < ncol; c++) {
      if (c === el || c === price) continue;
      const len = data.reduce((s, r) => s + (typeof r[c] === 'string' ? String(r[c]).length : 0), 0);
      if (len > bestLen) (bestLen = len), (best = c);
    }
    name = best;
  }
  const unit = find(/enhed|unit|salgsenhed|\bme\b/);
  return { el, price, name: name >= 0 ? name : null, unit: unit >= 0 ? unit : null };
}

/** Lav importrækker ud fra kolonnevalget. */
export function rowsFromTable(t: Table, m: Pick<ImportMapping, 'headerRow' | 'el' | 'name' | 'unit' | 'price'>): { rows: ImportRow[]; skipped: number } {
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const r of t.slice(m.headerRow + 1)) {
    const el = normEl(r[m.el]);
    const price = parsePrice(r[m.price]);
    if (!el || price === null) {
      skipped++;
      continue;
    }
    rows.push({
      el,
      price,
      name: m.name !== null ? String(r[m.name] ?? '').trim() : '',
      unit: m.unit !== null ? String(r[m.unit] ?? '').trim() || undefined : undefined,
    });
  }
  return { rows, skipped };
}
