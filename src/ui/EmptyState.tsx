/** Tom side eller tomt kort (v0.38): én sætning og én knap, der fører videre. Brug den til alle tomme lister. */
import type { ReactNode } from 'react';
import { useEditor, type Section } from '../store/editorStore';

export interface EmptyAction {
  label: string;
  onClick: () => void;
  testId?: string;
}

export function EmptyState({ children, action, testId }: { children: ReactNode; action?: EmptyAction; testId?: string }) {
  return (
    <div className="empty-state" data-testid={testId}>
      <p>{children}</p>
      {action && (
        <button className="primary" onClick={action.onClick} data-testid={action.testId}>
          {action.label}
        </button>
      )}
    </div>
  );
}

const go = (label: string, section: Section): EmptyAction => ({ label, onClick: () => useEditor.getState().set({ section }) });

/** De to steder, næsten alt begynder. */
export const toDrawing = go('Gå til tegningen', 'tegning');
export const toGroups = go('Gå til gruppeskemaet', 'tavle');
