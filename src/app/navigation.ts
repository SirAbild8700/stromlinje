/**
 * Navigation efter arbejdsgangen (v0.24): fire hovedfaner – Tegning, Tavle, Kontrol og Indkøb – med underfaner.
 * Siderne er stadig `editorStore.section`; et område er en gruppe af sider. Tabelværdier og Mine data ligger under
 * Fil (området "Indstillinger" vises kun som underfaner, når man er der).
 */
import { useEditor, type Section } from '../store/editorStore';

export type AreaId = 'tegning' | 'tavle' | 'kontrol' | 'indkoeb' | 'indstillinger';

export interface NavPage {
  id: Section;
  label: string;
  /** Andre sider, der hører til samme underfane (fx Varer → Alle priser). */
  also?: Section[];
  title?: string;
}

export interface Area {
  id: AreaId;
  label: string;
  pages: NavPage[];
  /** Vises ikke som hovedfane (kun underfaner, når man er der). */
  hidden?: boolean;
  title?: string;
}

export const AREAS: Area[] = [
  { id: 'tegning', label: 'Tegning', pages: [{ id: 'tegning', label: 'Tegning' }], title: 'Tegn huset, installationen og kablerne (2D og 3D)' },
  {
    id: 'tavle',
    label: 'Tavle',
    title: 'Gruppeskema og dimensionering, kabelvalg, tavledesign, strømveje og gruppefortegnelse',
    pages: [
      { id: 'tavle', label: 'Gruppeskema', title: 'Grupper, beskyttelse, dimensionering og belastning pr. fase' },
      { id: 'kabelvalg', label: 'Kabelvalg', title: 'Prøv andre tværsnit: spændingsfald, tab i kablerne og om det betaler sig' },
      { id: 'tavledesign', label: 'Tavledesign', title: 'Pladsen i tavlen, ledere og varme' },
      { id: 'stroemveje', label: 'Strømveje', title: 'Skema pr. gruppe og simuleret strøm' },
      { id: 'fortegnelse', label: 'Gruppefortegnelse', title: 'Liste til tavlelågen og strimler til DIN-skinnerne' },
    ],
  },
  {
    id: 'kontrol',
    label: 'Kontrol',
    title: 'Regeltjek, måleskema og dokumentation til aflevering',
    pages: [
      { id: 'regler', label: 'Regeltjek', title: 'Regeltjek efter BEK 1082 og DS/HD 60364 samt tjekliste' },
      { id: 'maaleskema', label: 'Måleskema', title: 'Slutkontrol: eftersyn og afprøvning, ét skema pr. etape' },
      { id: 'dokumentation', label: 'Dokumentation', title: 'Brugervejledning til huset og samlet PDF-mappe' },
    ],
  },
  {
    id: 'indkoeb',
    label: 'Indkøb',
    title: 'Materialeliste, varer og priser, budget og tilbud',
    pages: [
      { id: 'materialer', label: 'Materialeliste' },
      { id: 'katalog', label: 'Varer', also: ['priser', 'sammenlign'], title: 'Mine varer, alle priser og sammenligning af forhandlerne' },
      { id: 'tilbud', label: 'Budget og tilbud', title: 'Pris pr. etape og tilbud med avance og faste linjer' },
    ],
  },
  {
    id: 'indstillinger',
    label: 'Indstillinger',
    hidden: true,
    pages: [
      { id: 'tabeller', label: 'Tabelværdier', title: 'Tabelværdier til dimensionering og regeltjek' },
      { id: 'data', label: 'Mine data', title: 'Prisbog, katalog, tabelværdier, mine oplysninger og backup' },
    ],
  },
];

export const pageMatches = (p: NavPage, s: Section) => p.id === s || !!p.also?.includes(s);

export function areaOf(section: Section): Area {
  return AREAS.find((a) => a.pages.some((p) => pageMatches(p, section))) ?? AREAS[0];
}

/** Sidst viste side pr. område (hovedfanen åbner den). */
const last: Partial<Record<AreaId, Section>> = {};
useEditor.subscribe((s, p) => {
  if (s.section !== p.section) last[areaOf(s.section).id] = s.section;
});

export function goToArea(id: AreaId) {
  const a = AREAS.find((x) => x.id === id)!;
  const cur = useEditor.getState().section;
  if (areaOf(cur).id === id) return;
  useEditor.getState().set({ section: last[id] ?? a.pages[0].id });
}
