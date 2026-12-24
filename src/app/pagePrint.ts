/** Ctrl+P og Fil → Udskriv (v0.36): udskriver den side, man står på. På Tegning åbnes tegningens udskrift. */
import { useEffect, useRef } from 'react';
import { useEditor } from '../store/editorStore';

let current: { run: () => void } | null = null;

/** Siden fortæller, hvordan den udskrives (samme som sidens knap "Udskriv / PDF…"). */
export function usePagePrint(run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const entry = { run: () => latest.current() };
    current = entry;
    return () => {
      if (current === entry) current = null;
    };
  }, []);
}

/** Kan siden udskrives? */
export function canPrintPage(): boolean {
  return useEditor.getState().section === 'tegning' || current !== null;
}

export function printPage() {
  const ed = useEditor.getState();
  if (ed.section === 'tegning') ed.set({ showPrint: true });
  else if (current) current.run();
  else ed.set({ statusMessage: 'Denne side har ingen udskrift. Tegningen udskrives med Fil → Udskriv tegningen.' });
}
