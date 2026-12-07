/**
 * Samlet PDF-mappe (v0.29): forside med indholdsfortegnelse + de valgte dele (brugervejledning, tegninger, gruppeskema,
 * gruppefortegnelse, strimler, tavledesign, måleskemaer, regeltjek, materialeliste) i én PDF med sidetal.
 *
 * I programmet laves hver del for sig med printToPDF (papir og retning pr. del), og Electron samler dem med pdf-lib.
 * I browseren (udvikling) udskrives forsiden og dokumentdelene som ét dokument.
 */
import { create } from 'zustand';
import { currentTables } from '../calc/tables';
import type { Project } from '../model/types';
import { boardDesignDoc } from '../pages/BoardDesignPage';
import { groupsDoc } from '../pages/BoardPage';
import { directoryDoc, stripsDoc } from '../pages/DirectoryPage';
import { materialsDoc } from '../pages/MaterialsPage';
import { rulesDoc } from '../pages/RulesPage';
import { verifyDoc } from '../pages/VerifyPage';
import { platform } from '../platform/platform';
import { lastSheetOptions, printDocument, renderForOutput, type DocSpec, type SheetSpec } from '../print/PrintDialog';
import { longDate } from '../quote/budget';
import { senderLines, useSender } from '../quote/sender';
import { useProject } from '../store/projectStore';
import { evaluateVerification, verifyContext, verifyScopes } from '../verify/verify';
import { buildGuide, guideAddress } from './guide';
import { GuidePrint } from './GuidePrint';

export type FolderGroup = 'Til beboerne' | 'Tegninger' | 'Tavle' | 'Kontrol' | 'Indkøb';

export interface FolderPart {
  id: string;
  title: string;
  group: FolderGroup;
  /** Kort tekst ved valget og i indholdsfortegnelsen, fx "A3 på tværs" eller "Godkendt". */
  detail: string;
  /** Hvad der udskrives. */
  job: () => ({ kind: 'doc' } & DocSpec) | ({ kind: 'sheets' } & SheetSpec);
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Brugervejledningen til udskrift. */
export function guideDoc(project: Project, inFolder = false): DocSpec {
  const data = buildGuide(project, useSender.getState().sender);
  const date = today();
  return { name: `${project.name} – brugervejledning`, paper: 'A4', landscape: false, render: () => <GuidePrint data={data} date={date} inFolder={inFolder} /> };
}

const doc = (d: DocSpec) => ({ kind: 'doc' as const, ...d });
const paperText = (paper: 'A4' | 'A3', landscape: boolean) => `${paper} ${landscape ? 'på tværs' : 'på højkant'}`;

/** Alle dele, mappen kan indeholde, i mappens rækkefølge. */
export function folderParts(p: Project): FolderPart[] {
  const parts: FolderPart[] = [];
  parts.push({ id: 'vejledning', title: 'Brugervejledning til huset', group: 'Til beboerne', detail: 'A4', job: () => doc(guideDoc(p, true)) });
  const sheetOpts = lastSheetOptions();
  for (const s of p.sheets)
    parts.push({
      id: `ark:${s.id}`,
      title: `Tegning: ${s.name}`,
      group: 'Tegninger',
      detail: paperText(sheetOpts.paper, sheetOpts.landscape),
      job: () => ({ kind: 'sheets', ...lastSheetOptions(), sheetIds: [s.id], noFilter: true }),
    });
  if (p.groups.length) {
    parts.push({ id: 'gruppeskema', title: 'Gruppeskema og dimensionering', group: 'Tavle', detail: 'A4 på tværs', job: () => doc(groupsDoc(p)) });
    parts.push({ id: 'fortegnelse', title: 'Gruppefortegnelse', group: 'Tavle', detail: 'A4 til tavlelågen', job: () => doc(directoryDoc(p)) });
    parts.push({ id: 'strimler', title: 'Strimler til DIN-skinnerne', group: 'Tavle', detail: 'i virkelig størrelse', job: () => doc(stripsDoc(p)) });
  }
  for (const b of p.boards ?? []) parts.push({ id: `tavle:${b.id}`, title: `Tavledesign: ${b.name}`, group: 'Tavle', detail: 'A4 på tværs', job: () => doc(boardDesignDoc(p, b)) });
  const scopes = verifyScopes(p);
  const T = currentTables();
  for (const sc of scopes) {
    const v = p.verifications?.[sc.id];
    let detail = 'tomt skema til papir';
    if (v) {
      const res = evaluateVerification(p, verifyContext(p, sc.id, T), v, T);
      detail = res.status === 'godkendt' ? 'godkendt' : res.status === 'fejl' ? 'med fejl' : 'ikke færdigt';
    }
    parts.push({
      id: `maaleskema:${sc.id}`,
      title: scopes.length > 1 ? `Måleskema: ${sc.name}` : 'Måleskema',
      group: 'Kontrol',
      detail,
      job: () => doc(verifyDoc(p, sc.id, false)),
    });
  }
  parts.push({ id: 'regeltjek', title: 'Regeltjek og tjekliste', group: 'Kontrol', detail: 'A4', job: () => doc(rulesDoc(p)) });
  parts.push({ id: 'materialeliste', title: 'Materialeliste', group: 'Indkøb', detail: 'A4', job: () => doc(materialsDoc(p)) });
  return parts;
}

/** Dele, der ikke er med, før der er valgt: materialelisten, strimlerne og måleskemaer, der ikke er lavet (et tomt kommer med, hvis intet er lavet). */
export function defaultOmit(p: Project): string[] {
  const omit = ['materialeliste', 'strimler'];
  const scopes = verifyScopes(p);
  const made = scopes.filter((s) => p.verifications?.[s.id]);
  for (const s of scopes) if (made.length ? !p.verifications?.[s.id] : s !== scopes[scopes.length - 1]) omit.push(`maaleskema:${s.id}`);
  return omit;
}

export const folderOmit = (p: Project): string[] => p.docFolder?.omit ?? defaultOmit(p);

export function setFolderPart(id: string, on: boolean) {
  useProject.getState().mutate((d) => {
    const omit = new Set(d.docFolder?.omit ?? defaultOmit(d as Project));
    if (on) omit.delete(id);
    else omit.add(id);
    d.docFolder = { omit: [...omit] };
  });
}

export const selectedParts = (p: Project) => {
  const omit = new Set(folderOmit(p));
  return folderParts(p).filter((x) => !omit.has(x.id));
};

// --- Forside -----------------------------------------------------------------------------------------------

export interface TocEntry {
  title: string;
  detail: string;
  page: number;
}

export function CoverPrint({ project, toc, date }: { project: Project; toc: TocEntry[]; date: string }) {
  const sender = useSender.getState().sender;
  const from = senderLines(sender);
  const address = guideAddress(project);
  return (
    <div className="cover-doc">
      <div className="cover-top">
        <div className="cover-kind">Dokumentation af el-installationen</div>
        <h1 className="cover-title">{project.name}</h1>
        {address && <div className="cover-address">{address}</div>}
        <div className="cover-date">{longDate(date)}</div>
      </div>
      <h2>Indhold</h2>
      <table className="cover-toc">
        <tbody>
          {toc.map((e, i) => (
            <tr key={i}>
              <td className="toc-title">
                {e.title}
                {e.detail && <span className="toc-detail"> – {e.detail}</span>}
              </td>
              <td className="toc-page">{e.page > 0 ? e.page : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {from.length > 0 && (
        <div className="cover-from">
          <div className="cover-from-label">Installationen er udført af</div>
          {from.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// --- Lav mappen ----------------------------------------------------------------------------------------------

interface FolderProgress {
  running: boolean;
  step: number;
  total: number;
  label: string;
}

export const useFolderProgress = create<FolderProgress>(() => ({ running: false, step: 0, total: 0, label: '' }));

export interface FolderResult {
  filePath: string;
  pages: number;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Lav den samlede PDF-mappe. Giver filen og antal sider (eller null, hvis gem-dialogen blev annulleret).
 * I browseren udskrives forsiden og dokumentdelene som ét dokument (tegningerne udskrives for sig).
 */
export async function makeFolder(project = useProject.getState().project, withCover = !folderOmit(project).includes('forside')): Promise<FolderResult | 'print' | null> {
  const parts = selectedParts(project).filter((x) => x.id !== 'forside');
  const date = today();
  const name = `${project.name} – dokumentation`;
  const api = platform.pdfFolder;
  const progress = useFolderProgress.setState;

  if (!api) {
    const docs = parts.map((x) => x.job()).filter((j): j is { kind: 'doc' } & DocSpec => j.kind === 'doc');
    const toc = parts.map((x) => ({ title: x.title, detail: x.detail, page: 0 }));
    printDocument({
      name,
      paper: 'A4',
      landscape: false,
      render: () => (
        <>
          {withCover && (
            <div className="folder-part">
              <CoverPrint project={project} toc={toc.map((e) => ({ ...e, page: 0 }))} date={date} />
            </div>
          )}
          {docs.map((d, i) => (
            <div key={i} className="folder-part">
              {d.render()}
            </div>
          ))}
        </>
      ),
    });
    return 'print';
  }

  const filePath = await api.folderStart({ suggestedName: name });
  if (!filePath) return null;
  const total = parts.length + (withCover ? 1 : 0);
  try {
    const counts: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      progress({ running: true, step: i + 1, total, label: part.title });
      const job = part.job();
      let n = 0;
      await renderForOutput(job, async () => {
        n = await api.folderPart({ pageSize: job.paper, landscape: job.landscape });
      });
      counts.push(n);
      await tick();
    }
    if (withCover) {
      progress({ running: true, step: total, total, label: 'Forside og indhold' });
      let coverPages = 1;
      for (let attempt = 0; attempt < 3; attempt++) {
        let page = coverPages + 1;
        const toc = parts.map((x, i) => {
          const e = { title: x.title, detail: x.detail, page };
          page += counts[i];
          return e;
        });
        let n = 0;
        await renderForOutput({ kind: 'doc', name, paper: 'A4', landscape: false, render: () => <CoverPrint project={project} toc={toc} date={date} /> }, async () => {
          n = await api.folderPart({ pageSize: 'A4', landscape: false, cover: true });
        });
        await tick();
        if (n === coverPages) break;
        coverPages = n;
      }
    }
    return await api.folderFinish({ footer: `${project.name} – dokumentation af el-installationen`, numbering: true });
  } catch (e) {
    await api.folderCancel();
    throw e;
  } finally {
    progress({ running: false, step: 0, total: 0, label: '' });
  }
}
