/**
 * Udskrift af måleskemaet (v0.29) – A4 stående via `printDocument`. Udfyldt med svar og målinger, eller tomt til
 * papir (gruppernes data og de krævede værdier står der stadig). Eget layout.
 */
import { MS, type Tables } from '../calc/tables';
import type { OkFail, Project, Verification, VerifyAnswer } from '../model/types';
import { longDate } from '../quote/budget';
import { SECTION_LABEL, VERIFY_ITEMS, type VerifySection } from './items';
import { evaluateVerification, groupLabel, hasPulseTest, rcdLimits, type Mark, type VerifyContext } from './verify';

const SECTIONS: VerifySection[] = ['generelt', 'eftersyn', 'saerlige', 'afproevning'];
const n = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '' : v.toLocaleString('da-DK', { maximumFractionDigits: d }));
const box = (on: boolean) => (on ? '☒' : '☐');
const of = (v: OkFail | undefined) => (v === 'ok' ? 'OK' : v === 'fejl' ? 'Fejl' : '');
const cls = (m: Mark | undefined) => (m && m.level !== 'ok' ? 'vp-' + m.level : undefined);

export function VerifyPrint({ project, ctx, v, T, scopeName, blank }: { project: Project; ctx: VerifyContext; v: Verification; T: Tables; scopeName: string; blank: boolean }) {
  const res = evaluateVerification(project, ctx, v, T);
  const limits = rcdLimits(project, T);
  const supply = project.settings.supply;
  const ans = (id: string, a: VerifyAnswer) => box(v.answers[id] === a);
  const info: [string, string][] = [
    ['Installationens adresse', v.address],
    ['Sags- eller ordrenr.', v.orderNo ?? ''],
    ['Installationen udført af', v.installer],
    ['Slutkontrol udført af', v.inspector],
    ['Dato', blank ? '' : longDate(v.date)],
    ['Instrument', v.instrument ?? ''],
  ];
  const result = blank ? '' : res.status === 'godkendt' ? 'Godkendt – alle punkter er besvaret, og målingerne er i orden.' : res.status === 'fejl' ? 'Ikke godkendt – der er fejl (se ovenfor og bemærkninger).' : 'Ikke færdig – der mangler svar eller målinger.';
  return (
    <div className="verify-doc">
      <h1 className="doc-title">Måleskema – eftersyn og afprøvning</h1>
      <p className="doc-sub">
        {project.name}
        {scopeName ? ` · ${scopeName}` : ''} · {supply.system}, {supply.voltageV || 230} V, {supply.phases}-faset
      </p>
      <table className="vp-info">
        <tbody>
          {[0, 2, 4].map((i) => (
            <tr key={i}>
              <th>{info[i][0]}</th>
              <td>{info[i][1]}</td>
              <th>{info[i + 1][0]}</th>
              <td>{info[i + 1][1]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {SECTIONS.map((sec) => (
        <div key={sec} className="vp-section">
          <h2>{SECTION_LABEL[sec]}</h2>
          <table className="doc-table vp-items">
            <thead>
              <tr>
                <th style={{ width: '4%' }} />
                <th>Punkt</th>
                <th className="vp-c">Ja</th>
                <th className="vp-c">Nej</th>
                <th className="vp-c">Ikke aktuelt</th>
              </tr>
            </thead>
            <tbody>
              {VERIFY_ITEMS.filter((i) => i.section === sec).map((item) => (
                <tr key={item.id}>
                  <td>{item.letter ?? ''}</td>
                  <td>
                    {item.text} <span className="vp-ref">{item.ref}</span>
                  </td>
                  <td className="vp-c">{ans(item.id, 'ja')}</td>
                  <td className="vp-c">{ans(item.id, 'nej')}</td>
                  <td className="vp-c">{ans(item.id, 'ia')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="vp-section">
        <h2>Forsyning og jord</h2>
        <table className="doc-table">
          <tbody>
            <tr>
              <td>Overgangsmodstand for jordelektroden (RA)</td>
              <td className={cls(res.supply.ra)}>{n(v.supply.raOhm, 1)} Ω</td>
              <td className="vp-req">{res.supply.raMax !== null ? `højst ${n(res.supply.raMax, 1)} Ω` : ''}</td>
            </tr>
            <tr>
              <td>Isolationsmodstand, hele installationen (500 V)</td>
              <td className={cls(res.supply.ins)}>{n(v.supply.insMOhm)} MΩ</td>
              <td className="vp-req">mindst {n(T.get('maaleskema').values[MS.insMin][0])} MΩ</td>
            </tr>
            <tr>
              <td>Kortslutningsstrøm ved tavlen</td>
              <td>{n(v.supply.ikA, 0)} A</td>
              <td />
            </tr>
            <tr>
              <td>Hovedudligning (gennemgang)</td>
              <td className={cls(res.supply.bonding)}>{of(v.supply.bonding)}</td>
              <td />
            </tr>
            {(ctx.facts.threePhase || supply.phases === 3) && (
              <tr>
                <td>Fasefølge</td>
                <td className={cls(res.supply.phaseSeq)}>{of(v.supply.phaseSeq)}</td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="vp-section vp-break">
        <h2>Grupper</h2>
        <table className="doc-table vp-measure">
          <thead>
            <tr>
              <th>Gruppe</th>
              <th>Værn</th>
              <th className="vp-r">mm²</th>
              <th className="vp-r">Gennemgang Ω</th>
              <th className="vp-r">Isolation MΩ</th>
              <th className="vp-r">Ik A (krævet)</th>
              <th className="vp-r">ΔU % (højst)</th>
              <th>Målt i punkt</th>
              <th className="vp-c">Pol.</th>
              <th className="vp-c">Funk.</th>
            </tr>
          </thead>
          <tbody>
            {ctx.groups.map((row) => {
              const m = v.groups[row.group.id] ?? {};
              const e = res.groups.get(row.group.id)!;
              return (
                <tr key={row.group.id}>
                  <td>{groupLabel(row.group)}</td>
                  <td>
                    {row.protection}
                    {row.rcd && !row.protection.includes('RCBO') && <span className="vp-req"> RCD</span>}
                  </td>
                  <td className="vp-r">{n(row.crossSection)}</td>
                  <td className={'vp-r ' + (cls(e.rpe) ?? '')}>{n(m.rpeOhm, 3)}</td>
                  <td className={'vp-r ' + (cls(e.ins) ?? '')}>{n(m.insMOhm)}</td>
                  <td className={'vp-r ' + (cls(e.ik) ?? '')}>
                    {blank ? '' : n(e.ikA, 0)} <span className="vp-req">({n(row.ikReq, 0)})</span>
                  </td>
                  <td className={'vp-r ' + (cls(e.vd) ?? '')}>
                    {n(m.vdropPct, 1)} <span className="vp-req">({n(row.vdLimit, 1)})</span>
                  </td>
                  <td>{m.point ?? ''}</td>
                  <td className={'vp-c ' + (cls(e.polarity) ?? '')}>{of(m.polarity)}</td>
                  <td className={'vp-c ' + (cls(e.func) ?? '')}>{of(m.func)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="doc-note">
          Gennemgang: beskyttelseslederen fra tavlen til gruppens fjerneste punkt. Isolation målt med 500 V, mindst {n(T.get('maaleskema').values[MS.insMin][0])} MΩ. Ik i
          gruppens yderste punkt; krævet = den strøm, der får værnet til at koble ud straks (Ia). ΔU: målt, eller beregnet når feltet er tomt.
        </p>
      </div>

      {ctx.rcds.length > 0 && (
        <div className="vp-section">
          <h2>Fejlstrømsafbrydere (RCD)</h2>
          <table className="doc-table vp-measure">
            <thead>
              <tr>
                <th>RCD</th>
                <th>Grupper</th>
                <th className="vp-r">1× 0°</th>
                <th className="vp-r">1× 180°</th>
                <th className="vp-r">5×</th>
                <th className="vp-c">½× ingen udløsning</th>
                <th className="vp-r">Puls 0°</th>
                <th className="vp-r">Puls 180°</th>
                <th className="vp-c">Prøveknap</th>
              </tr>
            </thead>
            <tbody>
              {ctx.rcds.map((r) => {
                const m = v.rcds[r.key] ?? {};
                const e = res.rcds.get(r.key)!;
                const pulse = hasPulseTest(r);
                return (
                  <tr key={r.key}>
                    <td>
                      {r.name} <span className="vp-req">{r.ratingMa} mA type {r.type}</span>
                    </td>
                    <td>{r.groups.map((g) => g.number).join(', ')}</td>
                    <td className={'vp-r ' + (cls(e.t1) ?? '')}>{n(m.t1, 0)}</td>
                    <td className={'vp-r ' + (cls(e.t1r) ?? '')}>{n(m.t1r, 0)}</td>
                    <td className={'vp-r ' + (cls(e.t5) ?? '')}>{n(m.t5, 0)}</td>
                    <td className={'vp-c ' + (cls(e.half) ?? '')}>{of(m.half)}</td>
                    <td className={'vp-r ' + (cls(e.p1) ?? '')}>{pulse ? n(m.p1, 0) : '–'}</td>
                    <td className={'vp-r ' + (cls(e.p1r) ?? '')}>{pulse ? n(m.p1r, 0) : '–'}</td>
                    <td className={'vp-c ' + (cls(e.button) ?? '')}>{of(m.button)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="doc-note">
            Udløsetider i ms. Højst {limits.limit1} ms ved 1 × IΔn (også pulserende) og {limits.limit5} ms ved 5 × IΔn. Ved ½ × IΔn må RCD'en ikke udløse.
          </p>
        </div>
      )}

      <div className="vp-section vp-end">
        <h2>Bemærkninger</h2>
        <div className="vp-notes">{blank ? '' : v.notes}</div>
        {result && (
          <p>
            <b>Resultat:</b> {result}
          </p>
        )}
        <div className="vp-sign">
          <div>
            <div className="vp-line" />
            Dato og underskrift – slutkontrol
          </div>
        </div>
      </div>
    </div>
  );
}
