import { useEffect, useRef, useState } from 'react';
import { platform } from '../platform/platform';
import { useEditor } from '../store/editorStore';
import { HELP_TOPICS, KEYS } from '../help/topics';

export function HelpDialog() {
  const show = useEditor((s) => s.showHelp);
  const [version, setVersion] = useState('');
  useEffect(() => {
    void platform.getVersion().then(setVersion);
  }, []);
  const focus = useEditor((s) => (s.focusTarget?.kind === 'help' ? s.focusTarget.id : null));
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!show || !focus) return;
    // Emnet fra søgningen: rul hen til det (og fremhæv det et øjeblik).
    const el = listRef.current?.querySelector(`#help-${focus}`);
    el?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => useEditor.getState().set({ focusTarget: null }), 2500);
    return () => clearTimeout(t);
  }, [show, focus]);
  if (!show) return null;
  const close = () => useEditor.getState().set({ showHelp: false, focusTarget: null });
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal wide" role="dialog" aria-label="Hjælp">
        <h3>Strømlinje – hjælp</h3>
        <div className="help-grid">
          <div>
            <h4>Kom i gang</h4>
            <ol ref={listRef}>
              {HELP_TOPICS.map((t) => (
                <li key={t.id} id={`help-${t.id}`} className={focus === t.id ? 'help-focus' : undefined}>
                  <b>{t.title}:</b> {t.text}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h4>Tastaturgenveje</h4>
            <table className="keys">
              <tbody>
                {KEYS.map(([k, v]) => (
                  <tr key={k}>
                    <td>
                      <kbd>{k}</kbd>
                    </td>
                    <td>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="muted small">
          Version {version}. Projekter gemmes som .strl-filer på din computer. Ikke-gemte ændringer gemmes løbende til gendannelse.
        </p>
        <div className="modal-buttons">
          <button className="primary" onClick={close}>
            Luk
          </button>
        </div>
      </div>
    </div>
  );
}
