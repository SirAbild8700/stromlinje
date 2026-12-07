/**
 * CHANGELOG.md læst ind i programmet (v0.25): afsnit pr. version og en lille markdown-læser til "Hvad er nyt".
 * Ren kode uden afhængigheder, så den kan testes.
 */

export interface ChangeEntry {
  version: string;
  /** Overskriften efter versionsnummeret ("fire hovedfaner, …"). */
  title: string;
  /** Afsnittets linjer (uden overskriften). */
  lines: string[];
}

/** Sammenlign "0.24.0" og "0.25.1" (negativ: a før b). Ukendte dele tæller som 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Afsnittene "## 0.24.0 – titel" i rækkefølge (nyeste først, som i filen). */
export function parseChangelog(md: string): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  let cur: ChangeEntry | null = null;
  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const h = /^##\s+v?(\d+\.\d+(?:\.\d+)?)\s*(?:[–—-]\s*(.*))?$/.exec(raw.trim());
    if (h && raw.startsWith('##') && !raw.startsWith('###')) {
      cur = { version: h[1], title: (h[2] ?? '').trim(), lines: [] };
      out.push(cur);
    } else if (cur) cur.lines.push(raw);
  }
  for (const e of out) {
    while (e.lines.length && !e.lines[0].trim()) e.lines.shift();
    while (e.lines.length && !e.lines[e.lines.length - 1].trim()) e.lines.pop();
  }
  return out;
}

/** Afsnit for versioner nyere end `seen` og højst `current` (nyeste først). */
export function newerThan(entries: ChangeEntry[], seen: string, current?: string): ChangeEntry[] {
  return entries.filter((e) => compareVersions(e.version, seen) > 0 && (!current || compareVersions(e.version, current) <= 0));
}

/** "0.25.0" → "0.25"; "0.25.2" beholdes. */
export function shortVersion(v: string): string {
  return v.replace(/^(\d+\.\d+)\.0$/, '$1');
}

// --- Lille markdown-læser: punktlister med indrykning, fed, kode og afsnit --------------------------------------

export type Inline = { t: 'text' | 'b' | 'code'; s: string };
export type Block = { kind: 'p'; text: Inline[] } | { kind: 'ul'; items: ListItem[] };
export interface ListItem {
  text: Inline[];
  children: ListItem[];
}

/** **fed** og `kode`; resten er tekst. */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ t: 'text', s: s.slice(last, m.index) });
    out.push(m[1] !== undefined ? { t: 'b', s: m[1] } : { t: 'code', s: m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', s: s.slice(last) });
  return out;
}

/** Linjerne i et afsnit → blokke. Indrykning med 2 mellemrum (eller mere) giver underpunkter. */
export function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let list: { kind: 'ul'; items: ListItem[] } | null = null;
  let stack: { indent: number; items: ListItem[] }[] = [];
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'p', text: parseInline(para.join(' ')) });
    para = [];
  };
  for (const raw of lines) {
    const m = /^(\s*)[-*]\s+(.*)$/.exec(raw);
    if (m) {
      flushPara();
      const indent = m[1].replace(/\t/g, '  ').length;
      const item: ListItem = { text: parseInline(m[2]), children: [] };
      if (!list) {
        list = { kind: 'ul', items: [] };
        blocks.push(list);
        stack = [{ indent, items: list.items }];
      }
      while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
      const top = stack[stack.length - 1];
      if (indent > top.indent && top.items.length) {
        const parent = top.items[top.items.length - 1];
        stack.push({ indent, items: parent.children });
        parent.children.push(item);
      } else top.items.push(item);
    } else if (!raw.trim()) {
      flushPara();
    } else if (list && /^\s+/.test(raw)) {
      // Fortsat tekst til det seneste punkt.
      const items = stack[stack.length - 1].items;
      const it = items[items.length - 1];
      if (it) it.text.push(...parseInline(' ' + raw.trim()));
    } else {
      list = null;
      para.push(raw.trim());
    }
  }
  flushPara();
  return blocks;
}
