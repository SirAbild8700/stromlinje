/**
 * Brugervejledning til huset (v0.29) – A4 stående via `printDocument`, og som forhåndsvisning på siden Dokumentation.
 * Teksterne er skrevet til beboerne i almindeligt sprog.
 */
import type { GuideSection } from '../model/types';
import { longDate } from '../quote/budget';
import { GUIDE_SECTION_LABEL, type GuideData } from './guide';

const nums = (xs: string[]) => (xs.length ? xs.join(', ') : '–');

function Note({ data, section }: { data: GuideData; section: GuideSection }) {
  const t = data.notes[section]?.trim();
  return t ? <p className="g-note">{t}</p> : null;
}

function Groups({ data }: { data: GuideData }) {
  return (
    <>
      <p>
        Hver gruppe har sin egen sikring i tavlen. Gruppens nummer står ved sikringen og på gruppefortegnelsen i tavlelågen. Sluk for gruppens sikring (eller
        hovedafbryderen), før der skiftes en lampe eller en stikkontakt.
      </p>
      <table className="doc-table g-groups">
        <thead>
          <tr>
            <th style={{ width: '8%' }}>Gruppe</th>
            <th style={{ width: '13%' }}>Sikring</th>
            <th style={{ width: '20%' }}>Fejlstrømsafbryder</th>
            <th>Forsyner</th>
          </tr>
        </thead>
        <tbody>
          {data.groups.map((r) => (
            <tr key={r.group.id}>
              <td className="g-no">{r.group.number}</td>
              <td>{r.protection}</td>
              <td>{r.rcd}</td>
              <td>
                <b>{r.group.name}</b>
                {r.text !== r.group.name && <div>{r.text}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.rooms.length > 0 && (
        <>
          <h3>Rum for rum</h3>
          <table className="doc-table g-rooms">
            <thead>
              <tr>
                <th>Rum</th>
                <th>Lys – gruppe</th>
                <th>Stik – gruppe</th>
                <th>Apparater – gruppe</th>
              </tr>
            </thead>
            <tbody>
              {data.rooms.map((r) => (
                <tr key={r.room}>
                  <td>{r.room}</td>
                  <td>{nums(r.light)}</td>
                  <td>{nums(r.sockets)}</td>
                  <td>{nums(r.other)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>Hvis en sikring slår fra</h3>
      <ol>
        <li>Sluk for eller tag stikket ud af det apparat, der blev tændt, lige før sikringen slog fra.</li>
        <li>Slå sikringen til igen – vippen skal helt op.</li>
        <li>Slår den fra igen med det samme, er der en fejl i et apparat eller i installationen. Lad sikringen være slået fra, og kontakt en elinstallatør.</li>
        <li>Slår den kun fra, når mange ting kører på samme tid, er gruppen overbelastet. Flyt nogle af apparaterne til stik på en anden gruppe.</li>
      </ol>
      <Note data={data} section="grupper" />
    </>
  );
}

function Rcds({ data }: { data: GuideData }) {
  const hasKombi = data.rcds.some((r) => r.kind === 'kombi');
  return (
    <>
      <p>
        En fejlstrømsafbryder (også kaldet HPFI eller RCD) slår strømmen fra, hvis der løber strøm et sted, hvor den ikke skal – fx gennem en person eller et
        defekt apparat. Den beskytter mod elektrisk stød og mod brand.{' '}
        {data.boardRoom ? `Fejlstrømsafbryderne sidder i tavlen (${data.boardRoom}).` : 'Fejlstrømsafbryderne sidder i tavlen.'}
      </p>
      {data.rcds.length > 0 && (
        <table className="doc-table">
          <thead>
            <tr>
              <th style={{ width: '24%' }}>Fejlstrømsafbryder</th>
              <th style={{ width: '18%' }}>Mærkning</th>
              <th>Beskytter grupperne</th>
            </tr>
          </thead>
          <tbody>
            {data.rcds.map((r) => (
              <tr key={r.name}>
                <td>
                  <b>{r.name}</b>
                </td>
                <td>{r.rating}</td>
                <td>{r.groups.length ? r.groups.map((g) => `${g.number} ${g.name}`).join(', ') : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {hasKombi && <p className="g-small">En kombiafbryder er sikring og fejlstrømsafbryder i én og beskytter kun sin egen gruppe.</p>}
      {data.noRcd.length > 0 && (
        <p className="g-warn">
          Disse grupper er ikke beskyttet af en fejlstrømsafbryder: {data.noRcd.map((g) => `${g.number} ${g.name}`).join(', ')}.
        </p>
      )}
      <h3>Afprøv den jævnligt</h3>
      <p>
        Tryk på prøveknappen (mærket T eller »Test«) mindst to gange om året, eller så ofte som producenten anbefaler. Afbryderen skal slå fra med det samme, og
        strømmen går på de grupper, den beskytter. Slå den til igen bagefter. Slår den ikke fra, når du trykker, virker den ikke – kontakt en elinstallatør.
      </p>
      <h3>Hvis den slår fra</h3>
      <ol>
        <li>Prøv at slå den til igen.</li>
        <li>Slår den fra igen, så slå alle sikringer under den fra (se tabellen), slå fejlstrømsafbryderen til, og slå sikringerne til igen én ad gangen.</li>
        <li>
          Når den slår fra, er fejlen på den gruppe, du sidst slog til. Lad den sikring være slået fra, og tag stikkene ud af apparaterne på gruppen. Sæt dem i
          igen ét ad gangen – det apparat, der får den til at slå fra, er defekt.
        </li>
        <li>Slår den fra, selv om ingen apparater er sat i, er fejlen i installationen. Kontakt en elinstallatør.</li>
      </ol>
      <Note data={data} section="rcd" />
    </>
  );
}

function Smart({ data }: { data: GuideData }) {
  return (
    <>
      {data.smart.length > 0 && (
        <>
          <p>
            Smarthome-modulerne sidder skjult bag afbrydere, i dåser eller i tavlen og styres fra appen. Sluk for gruppen, før et modul skiftes eller flyttes.
          </p>
          <table className="doc-table">
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Modul</th>
                <th style={{ width: '24%' }}>Sidder</th>
                <th>Styrer</th>
                <th style={{ width: '22%' }}>Afbryder på indgangen</th>
              </tr>
            </thead>
            <tbody>
              {data.smart.map((m, i) => (
                <tr key={i}>
                  <td>
                    {m.name ? (
                      <>
                        <b>{m.name}</b>
                        <div className="g-small">{m.product}</div>
                      </>
                    ) : (
                      m.product
                    )}
                  </td>
                  <td>{m.where}</td>
                  <td>{m.controls.length ? m.controls.map((c, j) => <div key={j}>{c}</div>) : '–'}</td>
                  <td>{m.inputs.length ? m.inputs.map((c, j) => <div key={j}>{c}</div>) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {data.dc.length > 0 && (
        <>
          <h3>Lavvolt</h3>
          <p>
            Sensorer og styringer får strøm fra en lavvolt-forsyning i tavlen (ufarlig spænding). Lavvolt-kablerne skal holdes adskilt fra 230 V, og der må
            kun sluttes udstyr til forsyningen, som passer til spændingen.
          </p>
          <table className="doc-table">
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Forsyning</th>
                <th style={{ width: '24%' }}>Spænding</th>
                <th>Tilsluttet</th>
              </tr>
            </thead>
            <tbody>
              {data.dc.map((d) => (
                <tr key={d.supply.id}>
                  <td>
                    <b>{d.supply.name}</b>
                    {d.group && <div className="g-small">Fødes fra gruppe {d.group.number}</div>}
                  </td>
                  <td>
                    {d.supply.outputV} V DC, højst {d.supply.ratedA} A
                  </td>
                  <td>{d.devices.length ? d.devices.map((c, j) => <div key={j}>{c}</div>) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <Note data={data} section="smart" />
    </>
  );
}

function Drawings({ data, inFolder }: { data: GuideData; inFolder: boolean }) {
  const rows: [string, string][] = [
    ['Tavle', data.places.board || 'Ikke angivet'],
    ['Hovedafbryder', data.places.mainSwitch || 'Ikke angivet'],
    ['Elmåler', data.places.meter || 'Ikke angivet'],
    ['Forsyning', data.places.supply],
  ];
  return (
    <>
      <table className="doc-table g-places">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Tegningerne viser installationen: stikkontakter, lamper, afbrydere, tavle og kabler. Kig på tegningen, før du borer eller slår søm i vægge og lofter, og
        hold afstand til kablerne.
      </p>
      <p>
        Tegninger: {data.sheets.join(', ')}
        {inFolder ? ' – de ligger i denne mappe.' : '.'}
      </p>
      <Note data={data} section="tegninger" />
    </>
  );
}

export function GuidePrint({ data, date, inFolder = false }: { data: GuideData; date: string; inFolder?: boolean }) {
  return (
    <div className="guide-doc">
      <h1 className="doc-title">El-installationen – vejledning til huset</h1>
      <p className="doc-sub">
        {data.title}
        {data.address ? ` · ${data.address}` : ''} · {longDate(date)}
      </p>
      {data.intro && <p className="g-intro">{data.intro}</p>}
      <div className="g-box">
        <div>
          <b>Tavlen:</b> {data.places.board || 'ikke angivet'}
        </div>
        {data.places.mainSwitch && (
          <div>
            <b>Hovedafbryder:</b> {data.places.mainSwitch}
          </div>
        )}
        {data.contact && (
          <div>
            <b>Ved fejl:</b> {data.contact}
          </div>
        )}
      </div>
      {data.sections.map((s, i) => (
        <section key={s} className="g-section">
          <h2>
            {i + 1}. {GUIDE_SECTION_LABEL[s]}
          </h2>
          {s === 'grupper' && <Groups data={data} />}
          {s === 'rcd' && <Rcds data={data} />}
          {s === 'smart' && <Smart data={data} />}
          {s === 'tegninger' && <Drawings data={data} inFolder={inFolder} />}
        </section>
      ))}
      {data.madeBy.length > 0 && <p className="doc-note">Installationen er udført af {data.madeBy.join(', ')}.</p>}
    </div>
  );
}
