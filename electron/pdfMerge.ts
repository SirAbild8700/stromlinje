/**
 * Samlet PDF-mappe (v0.29): delene (tegninger, skemaer, vejledning …) laves hver for sig med printToPDF og samles
 * her til én fil med forsiden først og sidetal nederst på hver side (undtagen forsiden). Ren funktion uden Electron,
 * så den kan testes.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const MM = 72 / 25.4;

export async function pageCount(pdf: Uint8Array): Promise<number> {
  return (await PDFDocument.load(pdf)).getPageCount();
}

/** Tegn, som standardskriften (WinAnsi) ikke kan vise, byttes ud, så teksten altid kan skrives. */
function winAnsi(s: string): string {
  return s.replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[^\x20-\x7e -ÿ–—‘’“”•…€]/g, '?');
}

export interface MergeOptions {
  /** Forsiden (sættes først). */
  cover?: Uint8Array;
  /** Tekst nederst til venstre, fx projektets navn. */
  footer?: string;
  /** Sidetal "Side x af y" nederst til højre. */
  numbering?: boolean;
}

export async function mergePdfs(parts: Uint8Array[], opts: MergeOptions = {}): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const all = opts.cover ? [opts.cover, ...parts] : parts;
  for (const bytes of all) {
    const src = await PDFDocument.load(bytes);
    const pages = await out.copyPages(src, src.getPageIndices());
    for (const p of pages) out.addPage(p);
  }
  if (opts.numbering || opts.footer) {
    const font = await out.embedFont(StandardFonts.Helvetica);
    const size = 7;
    const color = rgb(0.4, 0.4, 0.4);
    const pages = out.getPages();
    const total = pages.length;
    const footer = winAnsi(opts.footer ?? '');
    pages.forEach((page, i) => {
      if (opts.cover && i === 0) return;
      const { width } = page.getSize();
      const y = 4.5 * MM;
      if (footer) page.drawText(footer, { x: 12 * MM, y, size, font, color });
      if (opts.numbering) {
        const text = `Side ${i + 1} af ${total}`;
        page.drawText(text, { x: width - 12 * MM - font.widthOfTextAtSize(text, size), y, size, font, color });
      }
    });
  }
  out.setTitle(winAnsi(opts.footer ?? 'Dokumentation'));
  out.setCreator('Strømlinje');
  out.setProducer('Strømlinje');
  return out.save();
}
