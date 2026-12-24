/**
 * Lyst eller mørkt tema (v0.39, Vis → Tema). Farverne står i styles/base.css (`html[data-theme='dark']`); her vælges,
 * hvilken udgave der bruges. Huskes på computeren. Udskrift og PDF er altid lyse (klassen `.light`).
 */
export type Theme = 'light' | 'dark' | 'system';

export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'lyst' },
  { id: 'dark', label: 'mørkt' },
  { id: 'system', label: 'som Windows' },
];

export interface ThemePrefs {
  theme: Theme;
  /** Hold tegningen hvid, selv om resten er mørkt. */
  whitePaper: boolean;
}

const KEY = 'stromlinje.tema.v1';

export function parseTheme(raw: string | null | undefined): ThemePrefs {
  try {
    const o = JSON.parse(raw ?? '{}') as Partial<ThemePrefs> | null;
    return { theme: THEMES.find((t) => t.id === o?.theme)?.id ?? 'light', whitePaper: o?.whitePaper === true };
  } catch {
    return { theme: 'light', whitePaper: false };
  }
}

export function readTheme(): ThemePrefs {
  try {
    return parseTheme(localStorage.getItem(KEY));
  } catch {
    return parseTheme(null);
  }
}

export function saveTheme(p: ThemePrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ikke vigtigt */
  }
}

const systemDark = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export const isDark = (theme: Theme): boolean => theme === 'dark' || (theme === 'system' && !!systemDark()?.matches);

/** Sæt temaet på vinduet (kaldes også, før programmet tegnes første gang). Giver, om det blev mørkt. */
export function applyTheme(theme: Theme): boolean {
  const dark = isDark(theme);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  // Titellinje, dialoger og baggrund i Windows-vinduet følger med
  window.stromlinje?.setTheme?.(theme);
  return dark;
}

/** Windows skiftede mellem lyst og mørkt, mens programmet kørte. */
export function onSystemTheme(changed: () => void) {
  systemDark()?.addEventListener('change', changed);
}
