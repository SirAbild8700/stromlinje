/**
 * Størrelsen på programmets tekst og knapper (v0.37, Vis → Størrelse): kompakt giver plads til mere på skærmen, stor
 * forstørrer hele vinduet. Huskes på computeren. Tegningens og udskrifternes egne mål ændres ikke.
 */
export type UiSize = 'kompakt' | 'normal' | 'stor';

export const UI_SIZES: { id: UiSize; label: string; hint: string }[] = [
  { id: 'kompakt', label: 'Kompakt', hint: 'Mindre luft – mere på skærmen' },
  { id: 'normal', label: 'Normal', hint: 'Som programmet er sat op til' },
  { id: 'stor', label: 'Stor', hint: 'Hele vinduet 20 % større – godt på en bærbar ved tavlen' },
];

export const UI_ZOOM: Record<UiSize, number> = { kompakt: 1, normal: 1, stor: 1.2 };

const KEY = 'stromlinje.stoerrelse.v1';

export const parseUiSize = (raw: string | null | undefined): UiSize => UI_SIZES.find((s) => s.id === raw)?.id ?? 'normal';

export function readUiSize(): UiSize {
  try {
    return parseUiSize(localStorage.getItem(KEY));
  } catch {
    return 'normal';
  }
}

/** Sæt størrelsen på vinduet (kaldes også, før programmet tegnes første gang, så det ikke hopper). */
export function applyUiSize(size: UiSize) {
  document.documentElement.dataset.size = size;
  // Kun i programmet: i en browser har den sin egen zoom (Ctrl +)
  window.stromlinje?.setZoom?.(UI_ZOOM[size]);
}

export function saveUiSize(size: UiSize) {
  try {
    localStorage.setItem(KEY, size);
  } catch {
    /* ikke vigtigt */
  }
}
