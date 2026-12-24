/**
 * "Flere felter" i Egenskaber (v0.38): de sjældne felter er foldet sammen, og knappen viser, hvad der er udfyldt
 * i dem, så intet er gemt væk. Om de er foldet ud, huskes for symboler og kabler hver for sig.
 */
import type { ReactNode } from 'react';
import { useFold } from '../store/folds';

export function MoreFields({ id, filled, children }: { id: string; filled: string[]; children: ReactNode }) {
  const [open, toggle] = useFold(`felter:${id}`, false);
  return (
    <>
      <button className="more-fields" aria-expanded={open} onClick={toggle} data-testid={`more-${id}`}>
        <span aria-hidden>{open ? '▾' : '▸'}</span>
        <b>{open ? 'Færre felter' : 'Flere felter'}</b>
        {!open && filled.length > 0 && (
          <span className="more-filled" title={`Udfyldt: ${filled.join(' · ')}`}>
            {filled.join(' · ')}
          </span>
        )}
      </button>
      {open && children}
    </>
  );
}
