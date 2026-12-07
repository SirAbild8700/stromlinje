import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareVersions, newerThan, parseBlocks, parseChangelog, parseInline, shortVersion } from '../src/help/changelog';
import { allFieldHelp, FIELD_HELP, helpFor } from '../src/help/fieldHelp';
import { HELP_TOPICS } from '../src/help/topics';
import { fold, prepare, score, search, type SearchEntry } from '../src/search/match';

const e = (id: string, kind: SearchEntry['kind'], label: string, extra: Partial<SearchEntry> = {}): SearchEntry => ({ id, kind, label, ...extra });

describe('søgning (Ctrl+K)', () => {
  it('folder æ/ø/å og accenter, så "koekken" finder "køkken"', () => {
    expect(fold('Køkken – Ældre Både')).toBe('koekken aeldre baade');
    expect(fold('Café 3,6 m')).toBe('cafe 3.6 m');
  });

  const entries = [
    e('gruppe:g3', 'gruppe', 'Gruppe 3 – Køkken stik', { keywords: 'gr 3 gr3 gruppe3 kreds' }),
    e('gruppe:g1', 'gruppe', 'Gruppe 1 – Lys stue', { keywords: 'gr 1 gr1 gruppe1 kreds' }),
    e('sym:stik', 'symbol', 'Stikkontakt med jord'),
    e('regel:dim', 'regel', 'Dimensionering af grupper', { help: 'Ib ≤ In ≤ Iz, spændingsfald og udkobling ved fejl (Zs × Ia ≤ U₀).' }),
    e('side:tavle', 'side', 'Gruppeskema', { keywords: 'tavle gruppefortegnelse' }),
    e('kommando:print', 'kommando', 'Udskriv / gem som PDF'),
  ];
  const prepared = entries.map(prepare);
  const ids = (q: string) => search(prepared, q).map((x) => x.id);

  it('alle ord skal findes; navnet tæller mest', () => {
    expect(ids('gruppe 3')[0]).toBe('gruppe:g3');
    expect(ids('gr 3')[0]).toBe('gruppe:g3');
    expect(ids('stik')[0]).toBe('sym:stik');
    expect(ids('koekken')).toEqual(['gruppe:g3']);
    expect(ids('xyzzy')).toEqual([]);
  });

  it('forklaringen findes også, men med laveste point', () => {
    expect(ids('spændingsfald')).toEqual(['regel:dim']);
    expect(ids('zs')).toEqual(['regel:dim']);
    // Ord i navnet slår ord i forklaringen.
    expect(ids('grupper')[0]).toBe('regel:dim');
    expect(score('tavle', prepared[4])).toBeGreaterThan(0);
  });

  it('seneste valg kommer først ved samme søgning', () => {
    expect(search(prepared, 'gruppe', ['gruppe:g1'])[0].id).toBe('gruppe:g1');
  });
});

describe('forklaring ved felterne', () => {
  it('stedet vinder over den generelle forklaring', () => {
    expect(helpFor('Type', 'kabel')).toBe(FIELD_HELP['kabel:Type']);
    expect(helpFor('Mærkestrøm', 'gruppe')).toBe(FIELD_HELP['gruppe:Mærkestrøm']);
    expect(helpFor('Mærkestrøm', 'dc')).toBe(FIELD_HELP['dc:Mærkestrøm']);
    expect(helpFor('Mærkestrøm')).toBe(FIELD_HELP['Mærkestrøm']);
    expect(helpFor('Montagehøjde', 'symbol')).toBe(FIELD_HELP['Montagehøjde']);
    expect(helpFor('Findes ikke', 'kabel')).toBeUndefined();
  });

  it('alle forklaringer har et navn og en tekst til søgningen', () => {
    const all = allFieldHelp();
    expect(all.length).toBe(Object.keys(FIELD_HELP).length);
    for (const f of all) {
      expect(f.label.trim()).not.toBe('');
      expect(f.text.length).toBeGreaterThan(15);
    }
    expect(all.find((f) => f.key === '§Komponenter')?.place).toBe('Afsnit');
    expect(all.find((f) => f.key === 'knap:Find alle')?.place).toBe('Knap');
    expect(all.find((f) => f.key === 'kabel:Type')?.place).toBe('Kabel');
  });

  it('hjælpeemnerne har unikke id', () => {
    const ids = HELP_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('Hvad er nyt (CHANGELOG.md)', () => {
  const md = `# Ændringer

## 0.25.0 – søgning og forklaringer

- **Søgning:** Ctrl+K
  - finder \`symboler\` og grupper
    fortsat linje
- Andet punkt

Et afsnit.

## 0.24.0 – fire hovedfaner

- Faner
`;

  it('deler filen op pr. version', () => {
    const list = parseChangelog(md);
    expect(list.map((x) => x.version)).toEqual(['0.25.0', '0.24.0']);
    expect(list[0].title).toBe('søgning og forklaringer');
    expect(list[1].lines).toEqual(['- Faner']);
  });

  it('sammenligner versioner og finder de nye', () => {
    expect(compareVersions('0.25.0', '0.24.9')).toBeGreaterThan(0);
    expect(compareVersions('0.9.0', '0.10.0')).toBeLessThan(0);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    const list = parseChangelog(md);
    expect(newerThan(list, '0.24.0').map((x) => x.version)).toEqual(['0.25.0']);
    expect(newerThan(list, '0.23.0', '0.24.0').map((x) => x.version)).toEqual(['0.24.0']);
    expect(shortVersion('0.25.0')).toBe('0.25');
    expect(shortVersion('0.25.2')).toBe('0.25.2');
  });

  it('læser punktlister med underpunkter, fed og kode', () => {
    expect(parseInline('a **b** `c` d')).toEqual([
      { t: 'text', s: 'a ' },
      { t: 'b', s: 'b' },
      { t: 'text', s: ' ' },
      { t: 'code', s: 'c' },
      { t: 'text', s: ' d' },
    ]);
    const blocks = parseBlocks(parseChangelog(md)[0].lines);
    expect(blocks.map((b) => b.kind)).toEqual(['ul', 'p']);
    const ul = blocks[0].kind === 'ul' ? blocks[0].items : [];
    expect(ul.length).toBe(2);
    expect(ul[0].children.length).toBe(1);
    expect(ul[0].children[0].text.map((x) => x.s).join('')).toBe('finder symboler og grupper fortsat linje');
  });

  it('den rigtige CHANGELOG.md: øverste version = package.json', () => {
    const list = parseChangelog(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'));
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(list[0].version).toBe(pkg.version);
    expect(list.length).toBeGreaterThan(10);
    for (let i = 1; i < list.length; i++) expect(compareVersions(list[i - 1].version, list[i].version)).toBeGreaterThan(0);
  });
});
