/** Udskrift af tilbud og budget (v0.28) – A4 stående via `printDocument`. */
import type { Project, Quote } from '../model/types';
import { kr } from '../prices/pricebook';
import { longDate, validUntil, type Budget, type QuoteCalc } from './budget';
import { senderLines, type SenderInfo } from './sender';

const paragraphs = (text: string | undefined) =>
  (text ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => (
      <p key={i} className="q-text">
        {p}
      </p>
    ));

const R = { textAlign: 'right' as const };

export function QuotePrint({ project, quote, calc, sender }: { project: Project; quote: Quote; calc: QuoteCalc; sender: SenderInfo }) {
  const from = senderLines(sender);
  const many = calc.sections.length > 1;
  const fixed = quote.lines.filter((l) => l.text.trim() || l.amount);
  const to = [quote.customer.name, ...quote.customer.address.split('\n'), quote.customer.phone && `Tlf. ${quote.customer.phone}`, quote.customer.email]
    .map((x) => (x ?? '').trim())
    .filter(Boolean);
  return (
    <div className="quote-doc">
      <div className="q-head">
        <div className="q-from">
          {from.map((l, i) => (
            <div key={i} className={i === 0 ? 'q-from-name' : undefined}>
              {l}
            </div>
          ))}
        </div>
        <div className="q-meta">
          <div className="q-kind">Tilbud</div>
          <table>
            <tbody>
              {quote.number && (
                <tr>
                  <td>Nr.</td>
                  <td>{quote.number}</td>
                </tr>
              )}
              <tr>
                <td>Dato</td>
                <td>{longDate(quote.date)}</td>
              </tr>
              <tr>
                <td>Gyldigt til</td>
                <td>{validUntil(quote)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {to.length > 0 && (
        <div className="q-to">
          {to.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      <h1 className="doc-title">{quote.title || `Tilbud – ${project.name}`}</h1>
      {paragraphs(quote.intro)}

      {calc.sections.length > 0 && <h2>Materialer</h2>}
      {quote.detail === 'total' ? (
        <table className="doc-table">
          <tbody>
            {calc.sections.map((s) => (
              <tr key={s.id}>
                <td>{many ? s.name : 'Materialer til installationen'}</td>
                <td style={R}>{kr(s.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        calc.sections.map((s) => (
          <div key={s.id} className="q-section">
            {many && <h3>{s.name}</h3>}
            <table className="doc-table">
              <thead>
                {quote.detail === 'linjer' ? (
                  <tr>
                    <th>Betegnelse</th>
                    <th style={{ ...R, width: '11%' }}>Antal</th>
                    <th style={{ width: '8%' }}>Enhed</th>
                    <th style={{ ...R, width: '14%' }}>Stykpris</th>
                    <th style={{ ...R, width: '15%' }}>Beløb</th>
                  </tr>
                ) : (
                  <tr>
                    <th>Kategori</th>
                    <th style={{ ...R, width: '20%' }}>Beløb</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {quote.detail === 'linjer'
                  ? s.lines.map((l) => (
                      <tr key={l.key}>
                        <td>{l.name}</td>
                        <td style={R}>{l.quantity.toLocaleString('da-DK')}</td>
                        <td>{l.unit}</td>
                        <td style={R}>{kr(l.unitPrice)}</td>
                        <td style={R}>{kr(l.amount)}</td>
                      </tr>
                    ))
                  : s.categories.map((c) => (
                      <tr key={c.name}>
                        <td>{c.name}</td>
                        <td style={R}>{kr(c.amount)}</td>
                      </tr>
                    ))}
                <tr className="q-subtotal">
                  <td colSpan={quote.detail === 'linjer' ? 4 : 1}>{many ? `I alt ${s.name}` : 'Materialer i alt'}</td>
                  <td style={R}>{kr(s.amount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ))
      )}

      {fixed.length > 0 && (
        <>
          <h2>Øvrigt</h2>
          <table className="doc-table">
            <tbody>
              {fixed.map((l) => (
                <tr key={l.id}>
                  <td>{l.text}</td>
                  <td style={{ ...R, width: '20%' }}>{kr(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <table className="q-totals">
        <tbody>
          {fixed.length > 0 && calc.sections.length > 0 && (
            <>
              <tr>
                <td>Materialer</td>
                <td>{kr(calc.materials)}</td>
              </tr>
              <tr>
                <td>Øvrigt</td>
                <td>{kr(calc.fixed)}</td>
              </tr>
            </>
          )}
          <tr className="q-net">
            <td>I alt ekskl. moms</td>
            <td>{kr(calc.net)}</td>
          </tr>
          <tr>
            <td>Moms {calc.vatPct.toLocaleString('da-DK')} %</td>
            <td>{kr(calc.vat)}</td>
          </tr>
          <tr className="q-gross">
            <td>I alt inkl. moms</td>
            <td>{kr(calc.gross)} kr.</td>
          </tr>
        </tbody>
      </table>

      {quote.terms?.trim() && (
        <div className="q-terms">
          <h2>Betingelser</h2>
          {quote.terms
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l, i) => (
              <p key={i}>{l}</p>
            ))}
        </div>
      )}
      {sender.bank.trim() && <p className="doc-note">Betaling til {sender.bank.trim()}</p>}
    </div>
  );
}

export function BudgetPrint({ project, budget }: { project: Project; budget: Budget }) {
  const inkl = (n: number) => kr(Math.round(n * (100 + budget.vatPct)) / 100);
  return (
    <div className="quote-doc">
      <h1 className="doc-title">Budget – {project.name}</h1>
      <p className="doc-sub">
        {new Date().toLocaleDateString('da-DK')} · materialer til indkøbspris
        {budget.missing ? ` · ${budget.missing} ${budget.missing === 1 ? 'linje' : 'linjer'} uden pris er ikke med` : ''}
      </p>
      <table className="doc-table">
        <thead>
          <tr>
            <th>{budget.parts.length > 1 ? 'Etape' : 'Omfang'}</th>
            <th style={{ ...R, width: '10%' }}>Linjer</th>
            <th style={{ ...R, width: '12%' }}>Uden pris</th>
            <th style={{ ...R, width: '17%' }}>Ekskl. moms</th>
            <th style={{ ...R, width: '17%' }}>Inkl. moms</th>
          </tr>
        </thead>
        <tbody>
          {budget.parts.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td style={R}>{p.priced.length}</td>
              <td style={R}>{p.missing || ''}</td>
              <td style={R}>{kr(p.net)}</td>
              <td style={R}>{inkl(p.net)}</td>
            </tr>
          ))}
          <tr className="q-subtotal">
            <td>I alt</td>
            <td style={R}>{budget.parts.reduce((a, p) => a + p.priced.length, 0)}</td>
            <td style={R}>{budget.missing || ''}</td>
            <td style={R}>{kr(budget.net)}</td>
            <td style={R}>{kr(budget.gross)}</td>
          </tr>
        </tbody>
      </table>
      {budget.parts.map((p) => {
        const byCat = new Map<string, number>();
        for (const x of p.priced) if (x.amount !== null) byCat.set(x.line.category, (byCat.get(x.line.category) ?? 0) + x.amount);
        if (!byCat.size) return null;
        return (
          <div key={p.id} className="q-section">
            <h2>{p.name}</h2>
            <table className="doc-table">
              <tbody>
                {[...byCat].map(([cat, n]) => (
                  <tr key={cat}>
                    <td>{cat}</td>
                    <td style={{ ...R, width: '20%' }}>{kr(Math.round(n * 100) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {budget.wholeNet !== null && (
        <p className="doc-note">Købes alt på én gang: {kr(budget.wholeNet)} kr. ekskl. moms (metre og antal rundes op i hver etape for sig).</p>
      )}
    </div>
  );
}
