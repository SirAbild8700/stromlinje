/**
 * Mine data (v0.22): de fælles data (prisbog, katalog, tabelværdier, standardsæt, smarthome-produkter) i én mappe,
 * med daglig backup, gendannelse, eksport og indlæsning med fletning.
 */
import { useEffect, useState } from 'react';
import { useTables } from '../calc/tables';
import { useKits } from '../assembly/catalog';
import { useSmartProducts } from '../smart/catalog';
import { usePrices } from '../prices/store';
import { useCatalog } from '../catalog/store';
import { useEditor, type Section } from '../store/editorStore';
import { confirmDialog } from '../ui/dialogs';
import { DATA_LABEL, DATA_NAMES, hasDataFolder, onWriteError, type DataName } from '../userdata/io';
import { describeData, type DataSet } from '../userdata/merge';
import { useSender } from '../quote/sender';
import { SenderForm } from '../panels/SenderForm';
import { backupNow, changeDataFolder, chooseDataFolder, dataSummary, exportData, importData, readBackupSet, restoreBackup, useDataInfo } from '../userdata/actions';

const GOTO: Partial<Record<DataName, { section: Section; label: string }>> = {
  prisbog: { section: 'priser', label: 'Varer → Alle priser' },
  katalog: { section: 'katalog', label: 'Varer → Mine varer' },
  tabelvaerdier: { section: 'tabeller', label: 'Tabelværdier' },
  smarthome: { section: 'tabeller', label: 'Tabelværdier' },
};

const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

/** "2026-12-07" → "mandag 7. dec. 2026"; "2026-12-07 14.32.10 før indlæsning" → "7. dec. 2026 kl. 14.32 · før indlæsning". */
export function backupLabel(name: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2})\.(\d{2})(?:\.\d{2})?)?(?: (.*))?$/.exec(name);
  if (!m) return name;
  const [, y, mo, d, h, mi, rest] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  const day = `${Number(d)}. ${MONTHS[Number(mo) - 1]} ${y}`;
  if (!h) return `${WEEKDAYS[date.getDay()]} ${day}`;
  return `${day} kl. ${h}.${mi}${rest ? ' · ' + rest : ''}`;
}

const when = (iso: string) => new Date(iso).toLocaleString('da-DK', { dateStyle: 'medium', timeStyle: 'short' });

export function DataPage() {
  const { info, busy, refresh } = useDataInfo();
  const electron = hasDataFolder();
  const [summary, setSummary] = useState<Record<DataName, string> | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [restore, setRestore] = useState<{ name: string; set: Partial<DataSet>; pick: DataName[] } | null>(null);
  const book = usePrices((s) => s.book);
  const catalog = useCatalog((s) => s.catalog);
  const tables = useTables();
  const kits = useKits((s) => s.kits);
  const smart = useSmartProducts();
  const sender = useSender((s) => s.sender);

  useEffect(() => {
    void refresh();
    return onWriteError(setErr);
  }, [refresh]);
  useEffect(() => {
    let live = true;
    void dataSummary().then((s) => live && setSummary(s));
    const t = setTimeout(() => void refresh(), 800); // når filerne er gemt
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [book, catalog, tables.values, tables.verified, kits, smart.overrides, smart.verified, sender, refresh]);

  const run = async (f: () => Promise<string | null | boolean | void>, ok: (r: string) => string) => {
    setMsg('');
    try {
      const r = await f();
      if (r) setMsg(ok(typeof r === 'string' ? r : ''));
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    }
  };

  const fileInfo = (n: DataName) => info?.files.find((f) => f.name === n);

  const openRestore = async (name: string) => {
    const set = await readBackupSet(name);
    setRestore({ name, set, pick: DATA_NAMES.filter((n) => set[n]) });
  };

  const doRestore = async () => {
    if (!restore || !restore.pick.length) return;
    const list = restore.pick.map((n) => DATA_LABEL[n].toLowerCase()).join(', ');
    if (
      !(await confirmDialog(
        'Gendan fra backup',
        `${list[0].toUpperCase() + list.slice(1)} erstattes af udgaven fra ${backupLabel(restore.name)}.\n\nDine nuværende data gemmes først som en backup ("før gendannelse"), så du kan fortryde.`,
        'Gendan',
      ))
    )
      return;
    const name = restore.name;
    await run(
      () => restoreBackup(name, restore.pick),
      () => `Gendannet fra ${backupLabel(name)}.`,
    );
    setRestore(null);
  };

  return (
    <div className="page data-page" data-testid="data-page">
      <div className="page-head">
        <h2>Mine data</h2>
        {busy && <span className="muted small">{busy}</span>}
      </div>
      <p className="muted small">
        Data, der bruges i alle dine projekter: prisbog, varekatalog (med standardsæt), tabelværdier, smarthome-produkter og dine oplysninger til tilbud. Projekterne (.strl) gemmes for
        sig, der hvor du vælger.
      </p>
      {err && <div className="banner warn-banner">{err}</div>}
      {msg && (
        <div className="banner ok-banner" data-testid="data-msg">
          {msg}
        </div>
      )}

      <section className="card">
        <h3>Mappe</h3>
        {electron ? (
          <>
            {info?.warning && <div className="banner warn-banner">{info.warning}</div>}
            <div className="data-path" data-testid="data-dir">
              {info?.dir ?? '…'}
            </div>
            <div className="btn-row">
              <button onClick={() => void window.stromlinje?.openDataFolder()}>Åbn mappen</button>
              <button onClick={() => void run(chooseDataFolder, () => 'Datamappen er skiftet.')} disabled={!!busy}>
                Skift mappe…
              </button>
              {info && !info.isDefault && (
                <button onClick={() => void run(() => changeDataFolder(null), () => 'Standardmappen bruges igen.')} disabled={!!busy}>
                  Brug standardmappen ({info.defaultDir})
                </button>
              )}
            </div>
            <p className="muted small">
              Skifter du mappe, flyttes dine data med. Ligger der allerede data i den nye mappe (fx en fælles mappe i OneDrive), kan du flette dem
              sammen. Den gamle mappe røres ikke.
            </p>
          </>
        ) : (
          <p className="muted small">I browseren gemmes data i browserens eget lager. Brug "Eksportér alt" for at gemme en kopi.</p>
        )}
      </section>

      <section className="card">
        <h3>Indhold</h3>
        <table className="grid-table" data-testid="data-files">
          <thead>
            <tr>
              <th>Data</th>
              <th>Indhold</th>
              {electron && <th>Sidst gemt</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {DATA_NAMES.map((n) => {
              const f = fileInfo(n);
              const go = GOTO[n];
              return (
                <tr key={n}>
                  <th className="row-head">{DATA_LABEL[n]}</th>
                  <td>{summary?.[n] ?? '…'}</td>
                  {electron && <td className="muted small">{f ? when(f.modified) : 'ikke gemt endnu'}</td>}
                  <td>
                    {go ? (
                      <button className="link" onClick={() => useEditor.getState().set({ section: go.section })}>
                        {go.label} →
                      </button>
                    ) : (
                      <button className="link" onClick={() => document.getElementById('mine-oplysninger')?.scrollIntoView({ behavior: 'smooth' })}>
                        Ret nedenfor ↓
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card" id="mine-oplysninger">
        <h3>Mine oplysninger</h3>
        <p className="muted small">
          Står som afsender på tilbud og dokumenter. Avance, gyldighed og teksterne bruges, når du laver et nyt tilbud (de kan rettes i hvert tilbud).
        </p>
        <SenderForm />
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h3>Backup</h3>
            <p className="muted small">
              Den første ændring hver dag gemmer en kopi af alle filerne. De seneste 30 dage beholdes. Der tages også en kopi før hver indlæsning,
              gendannelse og fletning. Projekter fra en ældre udgave kopieres til Backup\Projekter, første gang de gemmes i det nye format.
            </p>
          </div>
          {electron && (
            <div className="btn-row">
              <button onClick={() => void run(() => backupNow('i hånden'), (r) => `Backup gemt: ${backupLabel(r)}.`)} disabled={!!busy}>
                Tag backup nu
              </button>
              <button onClick={() => void window.stromlinje?.openDataFolder('backup')}>Åbn backupmappen</button>
              <button onClick={() => void window.stromlinje?.openDataFolder('projekter')} title="Kopier af projektfiler fra ældre udgaver">
                Gamle projekter
              </button>
            </div>
          )}
        </div>
        {!electron ? (
          <p className="muted small">Automatisk backup findes kun i programmet på computeren.</p>
        ) : !info?.backups.length ? (
          <p className="muted small">Ingen backup endnu – den første tages, næste gang du ændrer noget på en ny dag.</p>
        ) : (
          <table className="grid-table compact" data-testid="data-backups">
            <thead>
              <tr>
                <th>Backup</th>
                <th>Filer</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {info.backups.map((b) => (
                <BackupRow
                  key={b.name}
                  name={b.name}
                  files={b.files}
                  open={restore?.name === b.name ? restore : null}
                  onOpen={() => void openRestore(b.name)}
                  onClose={() => setRestore(null)}
                  onPick={(pick) => setRestore((r) => (r ? { ...r, pick } : r))}
                  onRestore={() => void doRestore()}
                  busy={!!busy}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h3>Eksport og indlæsning</h3>
        <p className="muted small">
          <b>Eksportér alt</b> gemmer alle data i én fil – fx til en anden computer eller som ekstra sikkerhed. <b>Indlæs og flet</b> lægger en fil
          sammen med dine data: det, der kun findes i filen, kommer med; findes noget begge steder, vinder det nyeste (priser efter prisdatoen, varer og
          rettelser efter hvornår de blev rettet). Intet slettes. Du kan også indlæse en enkelt datafil, fx prisbog.json fra en backup.
        </p>
        <div className="btn-row">
          <button onClick={() => void run(exportData, (r) => `Eksporteret: ${r}`)} disabled={!!busy} data-testid="data-export">
            Eksportér alt…
          </button>
          <button className="primary" onClick={() => void run(importData, () => 'Indlæst og flettet.')} disabled={!!busy} data-testid="data-import">
            Indlæs og flet…
          </button>
        </div>
      </section>
    </div>
  );
}

function BackupRow(p: {
  name: string;
  files: string[];
  open: { set: Partial<DataSet>; pick: DataName[] } | null;
  onOpen: () => void;
  onClose: () => void;
  onPick: (pick: DataName[]) => void;
  onRestore: () => void;
  busy: boolean;
}) {
  const names = DATA_NAMES.filter((n) => p.files.includes(n));
  return (
    <>
      <tr>
        <td>{backupLabel(p.name)}</td>
        <td className="muted small">{names.length === DATA_NAMES.length ? 'alle' : names.map((n) => DATA_LABEL[n].split(' ')[0].toLowerCase()).join(', ')}</td>
        <td className="btn-row">
          <button className="small" onClick={p.open ? p.onClose : p.onOpen} disabled={p.busy}>
            {p.open ? 'Luk' : 'Gendan…'}
          </button>
        </td>
      </tr>
      {p.open && (
        <tr className="restore-row">
          <td colSpan={3}>
            <div className="restore-box">
              <div className="muted small">Vælg, hvad der skal gendannes. Det erstatter dine nuværende data (de gemmes som backup først).</div>
              {names.map((n) => (
                <label key={n} className="check">
                  <input
                    type="checkbox"
                    checked={p.open!.pick.includes(n)}
                    onChange={(e) => p.onPick(e.target.checked ? [...p.open!.pick, n] : p.open!.pick.filter((x) => x !== n))}
                  />
                  {DATA_LABEL[n]} <span className="muted small">({describeData(n, p.open!.set)})</span>
                </label>
              ))}
              <div className="btn-row">
                <button className="primary" disabled={!p.open.pick.length || p.busy} onClick={p.onRestore}>
                  Gendan valgte
                </button>
                <button onClick={p.onClose}>Annuller</button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Lille link til "Mine data" (bruges på Varer og Tabelværdier). */
export function DataLink({ children = 'Mine data' }: { children?: string }) {
  return (
    <button className="link" onClick={() => useEditor.getState().set({ section: 'data' })} title={useDataInfo.getState().info?.dir}>
      {children}
    </button>
  );
}
