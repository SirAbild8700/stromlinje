import { HOUSE_TOOLS, houseModeOf, useEditor, type HouseMode, type ToolId } from '../store/editorStore';
import { ICONS } from './icons';

/** Alle værktøjer med genvejstast. Rumplan, rum, væg og kalibrér ligger under knappen "Hus" (v0.26). */
export const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'select', label: 'Vælg og flyt', key: 'V' },
  { id: 'pan', label: 'Panorér', key: 'H' },
  { id: 'wall', label: 'Væg', key: 'W' },
  { id: 'door', label: 'Dør', key: 'D' },
  { id: 'window', label: 'Vindue', key: 'N' },
  { id: 'room', label: 'Rum', key: 'U' },
  { id: 'plan', label: 'Rumplan (indvendige mål)', key: 'P' },
  { id: 'device', label: 'Symbol', key: 'S' },
  { id: 'builder', label: 'Stik/afbryder (byg sammen)', key: 'B' },
  { id: 'furniture', label: 'Inventar (skabe og bordplader)', key: 'I' },
  { id: 'cable', label: 'Kabel', key: 'K' },
  { id: 'text', label: 'Tekst', key: 'T' },
  { id: 'dimension', label: 'Mål', key: 'M' },
  { id: 'calibrate', label: 'Kalibrér plantegning', key: 'L' },
];

export const TOOL_KEYS: Record<string, ToolId> = Object.fromEntries(TOOLS.map((t) => [t.key.toLowerCase(), t.id]));

/** Måderne under "Hus" med få ord (vises øverst, når Hus er valgt) og hele forklaringen (bag "?" og ved hover). */
export const HOUSE_MODES: { id: HouseMode; label: string; key: string; brief: string; help: string }[] = [
  {
    id: 'plan',
    label: 'Indvendige mål',
    key: 'P',
    brief: 'Tast målene rum for rum',
    help: 'Rumplan: tast rummenes indvendige mål rum for rum – væggene regnes ud og lægges selv. Bedst til et helt hus.',
  },
  {
    id: 'fri',
    label: 'Rum i fri hånd',
    key: 'U',
    brief: 'Til skæve rum og tilbygninger',
    help: 'Klik eller tast rummets indvendige hjørner (fx 3,6m<30) – væggene lægges udenom. Til skæve rum og tilbygninger, også op ad rumplanen.',
  },
  { id: 'vaegge', label: 'Vægge', key: 'W', brief: 'Tegn væg for væg', help: 'Tegn væggene én ad gangen eller som rektangel, målt til midten eller indersiden.' },
  {
    id: 'underlag',
    label: 'Over en plantegning',
    key: 'L',
    brief: 'Tegn ovenpå en PDF eller et billede',
    help: 'Indlæs en plantegning (PDF eller billede), kalibrér målestokken ud fra et kendt mål, og tegn væggene ovenpå.',
  },
  { id: 'rum', label: 'Rum ved klik', key: 'U', brief: 'Giv rummene navn og type', help: 'Klik i et rum mellem væggene for at give det navn og type (fx bad eller køkken).' },
];

export const HOUSE_LABEL = 'Hus';

export function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const houseActive = useEditor((s) => houseModeOf(s) !== null);
  const buttons: ({ kind: 'tool'; id: ToolId; label: string; key: string } | { kind: 'house' })[] = [];
  for (const t of TOOLS) {
    if (!HOUSE_TOOLS.has(t.id)) buttons.push({ kind: 'tool', ...t });
    else if (!buttons.some((b) => b.kind === 'house')) buttons.push({ kind: 'house' });
  }
  return (
    <div className="toolbar" role="toolbar" aria-label="Værktøjer">
      {buttons.map((t) =>
        t.kind === 'house' ? (
          <button
            key="house"
            className={'tool-btn' + (houseActive ? ' active' : '')}
            title="Hus: tegn huset – indvendige mål (P), rum i fri hånd (U), vægge (W) eller over en plantegning (L)"
            aria-label={HOUSE_LABEL}
            aria-pressed={houseActive}
            onClick={() => {
              const ed = useEditor.getState();
              if (houseModeOf(ed) === null) ed.setHouseMode(ed.houseMode);
            }}
            data-tool="house"
          >
            <svg width="22" height="22" viewBox="0 0 24 24">
              {ICONS.house}
            </svg>
            <span>{HOUSE_LABEL}</span>
          </button>
        ) : (
          <button
            key={t.id}
            className={'tool-btn' + (tool === t.id ? ' active' : '')}
            title={`${t.label} (${t.key})`}
            aria-label={t.label}
            aria-pressed={tool === t.id}
            onClick={() => setTool(t.id)}
            data-tool={t.id}
          >
            <svg width="22" height="22" viewBox="0 0 24 24">
              {ICONS[t.id]}
            </svg>
            <span>{t.label.split(' ')[0]}</span>
          </button>
        ),
      )}
    </div>
  );
}
