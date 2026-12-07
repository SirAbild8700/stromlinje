/** Udskrift af gruppefortegnelsen (v0.29): liste til tavlelågen (A4) og strimler til DIN-skinnerne i 1:1. */
import type { Project } from '../model/types';
import { longDate } from '../quote/budget';
import { MODULE_MM, directoryRows, type Strip } from './directory';

const today = () => {
  const d = new Date();
  return longDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
};

export function DirectoryPrint({ project, boardName }: { project: Project; boardName: string }) {
  const rows = directoryRows(project);
  const supply = project.settings.supply;
  const address = (project.quote?.customer.address ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join(', ');
  return (
    <div className="dir-doc">
      <h1 className="doc-title">Gruppefortegnelse</h1>
      <p className="doc-sub">
        {project.name}
        {address ? ` · ${address}` : ''} · {boardName} · {today()}
      </p>
      <table className="doc-table dir-table">
        <thead>
          <tr>
            <th style={{ width: '8%' }}>Gruppe</th>
            <th style={{ width: '14%' }}>Sikring</th>
            <th style={{ width: '18%' }}>Fejlstrømsafbryder</th>
            <th style={{ width: '8%' }}>Fase</th>
            <th>Forsyner</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group.id}>
              <td className="dir-no">{r.group.number}</td>
              <td>{r.protection}</td>
              <td>{r.rcd}</td>
              <td>{r.phase}</td>
              <td>
                <b>{r.group.name}</b>
                {r.text !== r.group.name && <div>{r.text}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(project.rcdUnits?.length ?? 0) > 0 && (
        <>
          <h2>Fejlstrømsafbrydere</h2>
          <table className="doc-table">
            <tbody>
              {project.rcdUnits!.map((u) => (
                <tr key={u.id}>
                  <td style={{ width: '20%' }}>{u.name}</td>
                  <td style={{ width: '30%' }}>
                    {u.ratingA} A, {u.ratingMa} mA, type {u.type}
                  </td>
                  <td>Grupper: {project.groups.filter((g) => g.rcdUnitId === u.id).map((g) => g.number).join(', ') || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {(project.dcSupplies?.length ?? 0) > 0 && (
        <>
          <h2>Lavvolt-forsyninger</h2>
          <table className="doc-table">
            <tbody>
              {project.dcSupplies!.map((s) => {
                const g = project.groups.find((x) => x.id === s.groupId);
                return (
                  <tr key={s.id}>
                    <td style={{ width: '20%' }}>{s.name}</td>
                    <td style={{ width: '30%' }}>
                      {s.outputV} V DC, {s.ratedA} A ({s.system})
                    </td>
                    <td>{g ? `Forsynes fra gruppe ${g.number}` : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <p className="doc-note">
        Forsyning: {supply.system}, {supply.voltageV || 230} V, {supply.phases}-faset{supply.mainFuseA ? `, stikledningssikring ${supply.mainFuseA} A` : ''}. Sluk for
        den relevante gruppe (eller hovedafbryderen), før der arbejdes på installationen.
      </p>
    </div>
  );
}

/** Strimlerne i virkelig størrelse (mm). Bruges både på skærmen og på papir. */
export function StripsView({ strips, heightMm, colors, boardName }: { strips: Strip[]; heightMm: number; colors: boolean; boardName?: string }) {
  return (
    <div className="strips">
      {boardName && <div className="strips-head">Strimler til {boardName} – udskriv i 100 % (ingen tilpasning), og klip langs stregerne.</div>}
      {strips.map((s) => (
        <div key={`${s.row}-${s.part}`} className="strip-block">
          <div className="strip-label">
            Skinne {s.row + 1}
            {s.parts > 1 ? ` – del ${s.part} af ${s.parts} (moduler ${s.from + 1}–${s.to})` : ''}
          </div>
          <div className="strip" style={{ height: `${heightMm}mm`, width: `${(s.to - s.from) * MODULE_MM}mm` }} data-testid={`strip-${s.row}-${s.part}`}>
            {s.cells.map((c) => (
              <div
                key={c.pos}
                className={'strip-cell' + (c.empty ? ' empty' : '')}
                style={{ width: `${c.width * MODULE_MM}mm`, borderTopColor: colors && c.color ? c.color : undefined, borderTopWidth: colors && c.color ? '1.2mm' : undefined }}
                title={c.sub ? `${c.title} – ${c.sub}` : c.title}
              >
                {c.title && <div className="strip-title">{c.title}</div>}
                {c.sub && heightMm >= 9 && <div className="strip-sub">{c.sub}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
