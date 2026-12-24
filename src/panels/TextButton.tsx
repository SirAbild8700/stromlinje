/** Knappen "Tekst ▾" i statuslinjen (v0.36): vis/skjul teksterne på tegningen, og vælg hvilke. */
import { useEffect, useRef } from 'react';
import { DEFAULT_TEXT, TEXT_KINDS, anyText } from '../store/drawText';
import { setDrawText, toggleDrawText, useEditor } from '../store/editorStore';
import { useLayer } from '../ui/layers';

export function TextButton() {
  const text = useEditor((s) => s.text);
  const open = useEditor((s) => s.textMenu);
  const ref = useRef<HTMLSpanElement>(null);
  const setOpen = (textMenu: boolean) => useEditor.getState().set({ textMenu });
  const on = anyText(text);
  useLayer(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [open]);
  return (
    <span className="text-button" ref={ref}>
      <button
        className={'toggle' + (on ? ' on' : '')}
        aria-pressed={on}
        onClick={toggleDrawText}
        title={`${on ? 'Skjul' : 'Vis'} tekst på tegningen: navne, gruppenumre, rumnavne … (Shift+T). Udskriften viser altid teksterne.`}
        data-testid="text-toggle"
      >
        Tekst
      </button>
      <button
        className={'toggle text-more' + (open ? ' on' : '')}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Vælg hvilke tekster der vises"
        title="Vælg hvilke tekster der vises"
        onClick={() => setOpen(!open)}
        data-testid="text-menu-button"
      >
        ▴
      </button>
      {open && (
        <div className="text-menu" role="group" aria-label="Tekst på tegningen" data-testid="text-menu">
          <div className="text-menu-head">Tekst på tegningen</div>
          {TEXT_KINDS.map((k) => (
            <label key={k.id} className="check" title={k.hint}>
              <input type="checkbox" checked={text[k.id]} onChange={(e) => setDrawText({ [k.id]: e.target.checked })} data-testid={`text-${k.id}`} />
              <span>{k.label}</span>
            </label>
          ))}
          <div className="text-menu-foot">
            <button className="small" onClick={() => setDrawText(DEFAULT_TEXT)} data-testid="text-default">
              Standard
            </button>
            <span className="muted small">Hold musen over et symbol for at se et skjult navn. Udskriften viser altid navnene.</span>
          </div>
        </div>
      )}
    </span>
  );
}
