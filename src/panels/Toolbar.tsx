import { useEditor, type ToolId } from '../store/editorStore';
import { ICONS } from './icons';

export const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'select', label: 'Vælg og flyt', key: 'V' },
  { id: 'pan', label: 'Panorér', key: 'H' },
  { id: 'wall', label: 'Væg', key: 'W' },
  { id: 'door', label: 'Dør', key: 'D' },
  { id: 'window', label: 'Vindue', key: 'N' },
  { id: 'room', label: 'Rum', key: 'U' },
  { id: 'plan', label: 'Rumplan (indvendige mål)', key: 'P' },
  { id: 'device', label: 'Symbol', key: 'S' },
  { id: 'furniture', label: 'Inventar (skabe og bordplader)', key: 'I' },
  { id: 'cable', label: 'Kabel', key: 'K' },
  { id: 'text', label: 'Tekst', key: 'T' },
  { id: 'dimension', label: 'Mål', key: 'M' },
  { id: 'calibrate', label: 'Kalibrér plantegning', key: 'L' },
];

export const TOOL_KEYS: Record<string, ToolId> = Object.fromEntries(TOOLS.map((t) => [t.key.toLowerCase(), t.id]));

export function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  return (
    <div className="toolbar" role="toolbar" aria-label="Værktøjer">
      {TOOLS.map((t) => (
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
      ))}
    </div>
  );
}
