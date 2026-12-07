/**
 * Ét varekatalog (v0.23) – oprydning, når programmet starter og når et projekt åbnes:
 *  - dine standardsæt fra v0.22 (standardsaet.json) bliver til varer i kataloget, og filen lægges til side;
 *  - projektets rettelser i materialelisten (navn, EL-nr., EAN, links, pris) flyttes til kataloget. Har kataloget
 *    allerede en anden værdi, bliver rettelsen i projektet ("kun dette projekt").
 * Der tages en backup af Mine data først, og der vises en oversigt over, hvad der er flyttet.
 */
import { parseKits } from '../assembly/catalog';
import { buildMaterials } from '../calc/materials';
import { newId } from '../model/ids';
import type { Project } from '../model/types';
import { useProject } from '../store/projectStore';
import { alertDialog } from '../ui/dialogs';
import { hasDataFolder, readData, retireData } from '../userdata/io';
import { backupNow } from '../userdata/actions';
import type { Catalog } from './catalog';
import { flushCatalog, useCatalog } from './store';
import { kitsIntoCatalog, moveOverrides, type MoveReport } from './unify';

const now = () => new Date().toISOString();

let kitsDone: Promise<string[]> | null = null;

/** Læg gamle standardsæt ind i kataloget (én gang pr. start; igen efter skift af datamappe). Giver oversigtens linjer. */
export function absorbOldKits(again = false): Promise<string[]> {
  if (kitsDone && !again) return kitsDone;
  kitsDone = (async () => {
    await useCatalog.getState().load();
    const text = await readData('standardsaet');
    if (!text) return [];
    const ks = parseKits(text);
    if (!Object.keys(ks.kits).length) {
      await retireData('standardsaet');
      return [];
    }
    if (hasDataFolder()) await backupNow('før samling af varer');
    let report: string[] = [];
    useCatalog.getState().update((c) => void ({ report } = kitsIntoCatalog(c as Catalog, ks, now())));
    await flushCatalog();
    await retireData('standardsaet');
    return report;
  })().catch(() => [] as string[]);
  return kitsDone;
}

/** Flyt det åbne projekts rettelser ind i kataloget. Giver null, hvis der ikke var noget at flytte. */
export async function moveProjectOverrides(): Promise<MoveReport | null> {
  await useCatalog.getState().load();
  const project = useProject.getState().project;
  const o = project.materials?.overrides ?? {};
  const pending = Object.values(o).some((x) => !x.local && (x.name !== undefined || x.elNumber !== undefined || x.price !== undefined || x.links !== undefined || x.ean !== undefined));
  if (!pending) return null;
  // Prøv først på en kopi: er der noget, der ændrer kataloget?
  const cat = useCatalog.getState().catalog;
  const lines = buildMaterials(project, null, undefined, cat);
  const trial = JSON.parse(JSON.stringify(cat)) as Catalog;
  const t = moveOverrides(project, trial, lines, now(), () => newId('vare'));
  const plain = (c: Catalog) => JSON.stringify({ items: c.items.map(({ updatedAt: _u, ...x }) => x), standard: c.standard });
  const changesCatalog = plain(trial) !== plain(cat);
  if (changesCatalog && hasDataFolder()) await backupNow('før flytning af rettelser');
  let res: ReturnType<typeof moveOverrides> | null = null;
  if (changesCatalog) {
    const p2 = useProject.getState().project;
    const l2 = buildMaterials(p2, null, undefined, useCatalog.getState().catalog);
    useCatalog.getState().update((c) => void (res = moveOverrides(p2, c as Catalog, l2, now(), () => newId('vare'))));
  } else res = t;
  const r = res as ReturnType<typeof moveOverrides> | null;
  if (!r) return null;
  useProject.getState().syncExternal((d) => r.fixProject(d as Project), true);
  return changesCatalog || r.report.kept.length ? r.report : null;
}

const list = (xs: string[], max = 12) => xs.slice(0, max).map((x) => `• ${x}`).join('\n') + (xs.length > max ? `\n• … og ${xs.length - max} mere` : '');

let queue: Promise<void> = Promise.resolve();

/** Kør oprydningen og vis en oversigt, hvis noget er flyttet (én kørsel ad gangen). */
export function unifyItems(opts: { kits?: boolean | 'again'; project?: boolean } = { kits: true, project: true }): Promise<void> {
  queue = queue.then(() => runUnify(opts)).catch(() => {});
  return queue;
}

async function runUnify(opts: { kits?: boolean | 'again'; project?: boolean }) {
  const parts: string[] = [];
  if (opts.kits) {
    const kits = await absorbOldKits(opts.kits === 'again');
    if (kits.length) parts.push(`Dine standardsæt er nu varer i kataloget (Varer → Mine varer):\n${list(kits)}`);
  } else await kitsDone;
  if (opts.project) {
    const r = await moveProjectOverrides();
    if (r?.moved.length) parts.push(`Rettelser i projektets materialeliste er flyttet til kataloget, så de gælder alle projekter:\n${list(r.moved)}`);
    if (r?.kept.length)
      parts.push(
        `Disse rettelser er beholdt i projektet ("Kun dette projekt"), fordi kataloget allerede har en anden værdi:\n${list(r.kept.map((k) => `${k.name} (${k.fields})`))}`,
      );
  }
  if (!parts.length) return;
  await alertDialog(
    'Varer samlet i kataloget',
    parts.join('\n\n') + (hasDataFolder() ? '\n\nDer er taget en backup af Mine data først (Fil → Mine data).' : ''),
  );
}
