/** Kataloget og det åbne projekt: når en vare rettes, opdateres symbolerne, der bruger den. */
import { useProject } from '../store/projectStore';
import type { Project } from '../model/types';
import { syncCatalogDevices } from './catalog';
import { syncBoardItems } from '../board/parts';
import { useCatalog } from './store';

/** Hent katalogets data ind i projektet (ved åbning: uden at markere projektet som ændret). */
export function syncProjectToCatalog(markDirty: boolean) {
  const cat = useCatalog.getState().catalog;
  useProject.getState().syncExternal((d) => {
    syncCatalogDevices(d as Project, null, cat);
    syncBoardItems(d as Project, cat);
  }, markDirty);
}

let installed = false;
export function installCatalogSync() {
  if (installed) return;
  installed = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  useCatalog.subscribe((s, p) => {
    if (s.catalog === p.catalog) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      syncProjectToCatalog(true);
    }, 250);
  });
}
