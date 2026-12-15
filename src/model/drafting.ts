import { isDraft } from 'immer';

/**
 * Mellemlagre (cache) må ikke gemme noget, der er regnet midt i en ændring af projektet (en
 * immer-kladde). Når ændringen er færdig, bliver kladderne ugyldige, men den gemte værdi kan stadig
 * blive fundet igen – fx når et nyt array, der blev lagt ind i kladden, bliver det færdige array.
 * Så peger resultatet ind i kladden, og programmet fejler, næste gang det læses ("proxy that has
 * been revoked"). Det gav nedbrud ved sletning på et ark med tag (v0.35.2).
 */
let depth = 0;

/** Kør `fn` som en ændring af projektet: imens gemmer mellemlagrene ingenting. */
export function drafting<T>(fn: () => T): T {
  depth++;
  try {
    return fn();
  } finally {
    depth--;
  }
}

/** Er vi midt i en ændring af projektet? */
export const isDrafting = () => depth > 0;

/** Må et resultat, der er regnet ud fra disse værdier, gemmes til senere? */
export function cacheable(...values: readonly unknown[]): boolean {
  if (depth > 0) return false;
  for (const v of values) if (isDraft(v)) return false;
  return true;
}
