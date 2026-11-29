import { useEditor, type RightPanelTab } from '../store/editorStore';
import { GroupsPanel } from './GroupsPanel';
import { ProjectPanel } from './ProjectPanel';
import { PlanPanel } from './PlanPanel';
import { PropertiesPanel } from './PropertiesPanel';

const TABS: { id: RightPanelTab; label: string }[] = [
  { id: 'egenskaber', label: 'Egenskaber' },
  { id: 'rumplan', label: 'Rumplan' },
  { id: 'grupper', label: 'Grupper' },
  { id: 'projekt', label: 'Projekt' },
];

export function RightPanel() {
  const tab = useEditor((s) => s.rightTab);
  return (
    <aside className="right-panel">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => useEditor.getState().set({ rightTab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="tab-body">
        {tab === 'egenskaber' && <PropertiesPanel />}
        {tab === 'rumplan' && <PlanPanel />}
        {tab === 'grupper' && <GroupsPanel />}
        {tab === 'projekt' && <ProjectPanel />}
      </div>
    </aside>
  );
}
