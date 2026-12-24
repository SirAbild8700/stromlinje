/** Kom i gang (v0.38): er arket eller projektet tomt, og hvornår blev et projekt sidst åbnet (ren – testes for sig). */
import type { Project, Sheet } from '../model/types';

/** Intet tegnet på arket endnu – så viser tegningen kortet "Hvordan vil du begynde?". */
export function sheetIsEmpty(s: Sheet): boolean {
  return (
    !s.underlay &&
    !s.roof &&
    !s.plan?.rooms.length &&
    !s.furniture?.length &&
    [s.walls, s.openings, s.rooms, s.devices, s.cables, s.texts, s.dimensions].every((x) => x.length === 0)
  );
}

/** Helt nyt projekt: tomme ark og ingen grupper (så giver det også mening at åbne et andet projekt i stedet). */
export const projectIsEmpty = (p: Project): boolean => p.groups.length === 0 && p.sheets.every(sheetIsEmpty);

/** Noget at regne på: symboler, kabler eller grupper. Uden dem er regeltjek, materialer og strømveje tomme. */
export const hasInstallation = (p: Project): boolean => p.groups.length > 0 || p.sheets.some((s) => s.devices.length > 0 || s.cables.length > 0);

/** "i dag", "i går", "12. december" – og med årstal, når det ikke er i år. */
export function dayText(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return 'i dag';
  if (days === 1) return 'i går';
  return d.toLocaleDateString('da-DK', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
