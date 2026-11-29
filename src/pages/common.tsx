import type { CheckLevel } from '../calc/dimension';
import { useEditor } from '../store/editorStore';

export const LEVEL_LABEL: Record<CheckLevel, string> = { ok: 'OK', advarsel: 'Advarsel', fejl: 'Fejl', info: 'Info' };
const LEVEL_ICON: Record<CheckLevel, string> = { ok: '✓', advarsel: '!', fejl: '✕', info: 'i' };

export function StatusBadge({ level, text }: { level: CheckLevel; text?: string }) {
  return (
    <span className={'badge badge-' + level} title={LEVEL_LABEL[level]}>
      <span className="badge-icon">{LEVEL_ICON[level]}</span>
      {text ?? LEVEL_LABEL[level]}
    </span>
  );
}

export function UnverifiedBanner({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="banner warn-banner">
      <b>Tabelværdierne er ikke verificeret.</b> Beregningerne bruger værdier fra DS/HD 60364 indtastet efter bedste viden ({count} tabel
      {count === 1 ? '' : 'ler'} mangler). Tjek dem mod din udgave af standarden under{' '}
      <button className="link" onClick={() => useEditor.getState().set({ section: 'tabeller' })}>
        Tabelværdier
      </button>
      . Resultaterne er en hjælp – den faglige vurdering er din.
    </div>
  );
}

export const fmt = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined || Number.isNaN(n) ? '–' : n.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });
