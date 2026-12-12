/**
 * Fejlskærm (v0.35.1): går noget galt, mens en del af brugerfladen tegnes, vises en besked med
 * "Fortryd sidste ændring" og "Prøv igen" i stedet for et tomt vindue. Fejlen skrives i fejlloggen.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logError } from './errorLog';
import { saveProject, undo } from './commands';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';

interface Props {
  /** Hvor fejlen skete, fx "tegningen" eller "siden Regeltjek". */
  area: string;
  children: ReactNode;
  /** Skifter værdien (fx en anden side), prøves der igen af sig selv. */
  resetKey?: unknown;
  /** Vis beskeden som et vindue over alt andet (til dialoger). */
  overlay?: boolean;
  /** Luk vinduet, der fejlede (dialoger). */
  onClose?: () => void;
}

interface State {
  error: Error | null;
  report: string;
  copied: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, report: '', copied: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    this.setState({ report: logError(`Fejl i ${this.props.area}`, error, info.componentStack) });
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.retry();
  }

  retry = () => this.setState({ error: null, report: '', copied: false });

  undoAndRetry = () => {
    undo();
    this.retry();
  };

  copy = () => {
    void navigator.clipboard
      ?.writeText(this.state.report || String(this.state.error))
      .then(() => this.setState({ copied: true }))
      .catch(() => {});
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const canUndo = useProject.getState().past.length > 0;
    const panel = (
      <div className="error-panel" role="alert" data-testid="error-panel">
        <h3>Der skete en fejl i {this.props.area}</h3>
        <p>
          Dit projekt er ikke tabt. Prøv først <b>Fortryd sidste ændring</b> – så er du tilbage, som det var lige før fejlen. Ellers tryk <b>Prøv igen</b>.
        </p>
        <div className="error-buttons">
          {canUndo && (
            <button className="primary" onClick={this.undoAndRetry} data-testid="error-undo">
              Fortryd sidste ændring
            </button>
          )}
          <button onClick={this.retry} data-testid="error-retry">
            Prøv igen
          </button>
          <button onClick={() => void saveProject(false)} title="Gem projektet nu (Ctrl+S)">
            Gem projektet
          </button>
          {this.props.onClose && (
            <button
              onClick={() => {
                this.props.onClose?.();
                this.retry();
              }}
              data-testid="error-close"
            >
              Luk vinduet
            </button>
          )}
        </div>
        <p className="small muted">
          Fejlen er skrevet i <b>Fejllog.txt</b> i mappen Mine data. Send gerne filen eller beskeden, og skriv hvad du lige havde gjort.
        </p>
        <div className="error-buttons">
          <button className="small" onClick={this.copy} data-testid="error-copy">
            {this.state.copied ? 'Kopieret ✓' : 'Kopiér fejlbeskeden'}
          </button>
          {window.stromlinje && (
            <button className="small" onClick={() => void window.stromlinje?.openErrorLog()}>
              Vis fejlloggen
            </button>
          )}
        </div>
        <details>
          <summary className="small">Teknisk besked</summary>
          <pre className="error-detail">{error.message}</pre>
        </details>
      </div>
    );
    return this.props.overlay ? <div className="error-overlay">{panel}</div> : panel;
  }
}

/**
 * Fejlskærm, der prøver igen af sig selv, når projektet, markeringen, siden eller arket skifter
 * (fx efter Ctrl+Z eller et klik på noget andet).
 */
export function Guard({ area, children, overlay, onClose }: { area: string; children: ReactNode; overlay?: boolean; onClose?: () => void }) {
  const project = useProject((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const section = useEditor((s) => s.section);
  const sheet = useEditor((s) => s.activeSheetId);
  return (
    <ErrorBoundary area={area} overlay={overlay} onClose={onClose} resetKey={[project, selection, section, sheet]}>
      {children}
    </ErrorBoundary>
  );
}
