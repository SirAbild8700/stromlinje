import { FadeBanner } from './panels/Fade';
import { FilterBanner, FilterPanel } from './panels/FilterPanel';
import { Suspense, lazy, useEffect } from 'react';
import { usePrices } from './prices/store';
import { useCatalog } from './catalog/store';
import { flushAllData } from './userdata/actions';
import { installCatalogSync, syncProjectToCatalog } from './catalog/wire';
import { unifyItems } from './catalog/migrate';
import { ItemsPage } from './pages/ItemsPage';
import { confirmDiscard, loadProjectIntoEditor, openProjectPath } from './app/commands';
import { installKeyboard } from './app/keyboard';
import { DrawingCanvas, zoomToFit } from './canvas/DrawingCanvas';
import { parseProjectFile, serializeProject } from './io/projectFile';
import { BoardPage } from './pages/BoardPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { QuotePage } from './pages/QuotePage';
import { VerifyPage } from './pages/VerifyPage';
import { DirectoryPage } from './pages/DirectoryPage';
import { CableChoicePage } from './pages/CableChoicePage';
import { DocumentsPage } from './pages/DocumentsPage';
import { BoardDesignPage } from './pages/BoardDesignPage';
import { RulesPage } from './pages/RulesPage';
import { TablesPage } from './pages/TablesPage';
import { DataPage } from './pages/DataPage';
import { CircuitsPage } from './pages/CircuitsPage';
import { HelpDialog } from './panels/HelpDialog';
import { WiringDialog } from './panels/WiringDialog';
import { MenuBar, SubNav } from './panels/MenuBar';
import { PageMessage } from './panels/DocBar';
import { installBadges } from './app/badges';
import { RightPanel } from './panels/RightPanel';
import { SearchPalette } from './panels/SearchPalette';
import { WhatsNewDialog } from './panels/WhatsNewDialog';
import { PlanRoomDialog } from './panels/PlanRoomDialog';
import { BuilderDialog } from './panels/BuilderDialog';
import { AutoPricesDialog } from './panels/AutoPricesDialog';
import { StatusBar } from './panels/StatusBar';
import { SymbolPalette } from './panels/SymbolPalette';
import { Toolbar } from './panels/Toolbar';
import { ToolOptions } from './panels/ToolOptions';
import { platform } from './platform/platform';
import { PrintDialog, PrintHost } from './print/PrintDialog';
import { useProject } from './store/projectStore';
import { useEditor } from './store/editorStore';
import { choose } from './ui/dialogs';
import { Guard } from './app/ErrorBoundary';
import { usePlanDialog } from './plan/actions';
import { useBuilder } from './canvas/tools/builder';
import { useAutoPrices } from './prices/autoRun';
import { HelpScope } from './help/HelpTip';

const View3D = lazy(() => import('./view3d/View3D'));

const AUTOSAVE_MS = 15_000;

/** Luk alle vinduer (bruges af fejlskærmen, hvis et vindue fejler). */
function closeWindows() {
  useEditor.getState().set({ wiringDeviceId: null, showHelp: false, showSearch: false, showPrint: false, showWhatsNew: false });
  usePlanDialog.getState().close();
  useBuilder.getState().close();
  useAutoPrices.setState({ dialog: false });
}
let bridgeListenersInstalled = false;

export function App() {
  const name = useProject((s) => s.project.name);
  const dirty = useProject((s) => s.dirty);
  const fileName = useProject((s) => s.fileName);
  const viewMode = useEditor((s) => s.viewMode);
  const section = useEditor((s) => s.section);

  // Opstart
  useEffect(() => {
    const ed = useEditor.getState();
    const p = useProject.getState().project;
    if (!ed.activeSheetId) ed.setActiveSheet(p.sheets[0].id);
    requestAnimationFrame(() => zoomToFit());
    const off = installKeyboard();
    void usePrices.getState().load();
    installCatalogSync();
    installBadges();
    void useCatalog
      .getState()
      .load()
      .then(() => {
        syncProjectToCatalog(false);
        void unifyItems();
      });

    (async () => {
      const initial = await platform.getInitialFile();
      if (initial) {
        await openProjectPath(initial);
        return;
      }
      const rec = await platform.readRecovery();
      if (rec?.content) {
        try {
          const parsed = parseProjectFile(rec.content);
          const proj = parsed.project;
          const when = new Date(rec.savedAt).toLocaleString('da-DK');
          const r = await choose(
            'Gendan arbejde?',
            `Der blev fundet ikke-gemt arbejde fra ${when} ("${proj.name}"). Vil du gendanne det?`,
            [
              { id: 'no', label: 'Kassér' },
              { id: 'yes', label: 'Gendan', primary: true },
            ],
          );
          if (r === 'yes') {
            loadProjectIntoEditor(proj, null, null, parsed);
            useProject.setState({ dirty: true });
          } else if (r === 'no') await platform.clearRecovery();
        } catch {
          await platform.clearRecovery();
        }
      }
    })();

    if (!bridgeListenersInstalled) {
      bridgeListenersInstalled = true;
      window.stromlinje?.onOpenFile((path) => void openProjectPath(path));
      window.stromlinje?.onCloseRequest(async () => {
        if (await confirmDiscard()) {
          await flushAllData();
          await platform.clearRecovery();
          window.stromlinje?.confirmClose();
        }
      });
    }
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!window.stromlinje && useProject.getState().dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      off();
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, []);

  // Løbende gendannelses-kopi
  useEffect(() => {
    const t = setInterval(() => {
      const s = useProject.getState();
      if (s.dirty) void platform.writeRecovery(serializeProject(s.project));
    }, AUTOSAVE_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.title = `${dirty ? '• ' : ''}${fileName ?? name} – Strømlinje`;
  }, [name, dirty, fileName]);

  return (
    <div className="app">
      <MenuBar />
      <SubNav />
      <Guard area="siden">
      {section === 'tavle' && (
        <div className="main page-wrap">
          <HelpScope place="tavle">
            <BoardPage />
          </HelpScope>
        </div>
      )}
      {section === 'kabelvalg' && (
        <div className="main page-wrap">
          <HelpScope place="kabelvalg">
            <CableChoicePage />
          </HelpScope>
        </div>
      )}
      {section === 'tavledesign' && (
        <div className="main">
          <HelpScope place="tavledesign">
            <BoardDesignPage />
          </HelpScope>
        </div>
      )}
      {section === 'fortegnelse' && (
        <div className="main page-wrap">
          <HelpScope place="tavle">
            <DirectoryPage />
          </HelpScope>
        </div>
      )}
      {section === 'materialer' && (
        <div className="main page-wrap">
          <MaterialsPage />
        </div>
      )}
      {section === 'tilbud' && (
        <div className="main page-wrap">
          <HelpScope place="tilbud">
            <QuotePage />
          </HelpScope>
        </div>
      )}
      {(section === 'priser' || section === 'katalog' || section === 'sammenlign') && (
        <div className="main page-wrap">
          <ItemsPage />
        </div>
      )}
      {section === 'dokumentation' && (
        <div className="main page-wrap">
          <HelpScope place="dokumentation">
            <DocumentsPage />
          </HelpScope>
        </div>
      )}
      {section === 'maaleskema' && (
        <div className="main page-wrap">
          <HelpScope place="maaleskema">
            <VerifyPage />
          </HelpScope>
        </div>
      )}
      {section === 'regler' && (
        <div className="main page-wrap">
          <HelpScope place="regler">
            <RulesPage />
          </HelpScope>
        </div>
      )}
      {section === 'stroemveje' && (
        <div className="main page-wrap">
          <CircuitsPage />
        </div>
      )}
      {section === 'tabeller' && (
        <div className="main page-wrap">
          <TablesPage />
        </div>
      )}
      {section === 'data' && (
        <div className="main page-wrap">
          <DataPage />
        </div>
      )}
      </Guard>
      <div className="main" style={section === 'tegning' ? undefined : { display: 'none' }}>
        <aside className="left-panel">
          <Guard area="værktøjerne">
            <Toolbar />
            <SymbolPalette />
          </Guard>
        </aside>
        <div className="center">
          <Guard area="værktøjslinjen">
            <ToolOptions />
            <FilterBanner />
            <FadeBanner />
          </Guard>
          <div className={'views mode-' + viewMode}>
            <Guard area="tegningen">
              <FilterPanel />
              {viewMode !== '3d' && <DrawingCanvas />}
              {viewMode !== '2d' && (
                <Suspense fallback={<div className="view3d loading">Indlæser 3D…</div>}>
                  <View3D />
                </Suspense>
              )}
            </Guard>
          </div>
        </div>
        <Guard area="panelet til højre">
          <RightPanel />
        </Guard>
      </div>
      {section === 'tegning' && (
        <Guard area="statuslinjen">
          <StatusBar />
        </Guard>
      )}
      <PageMessage />
      <Guard area="vinduet" overlay onClose={closeWindows}>
        <PlanRoomDialog />
        <BuilderDialog />
        <AutoPricesDialog />
        <HelpDialog />
        <SearchPalette />
        <WhatsNewDialog />
        <WiringDialog />
        <PrintDialog />
      </Guard>
      <PrintHost />
    </div>
  );
}
