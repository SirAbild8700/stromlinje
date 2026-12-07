import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { mergePdfs, pageCount } from '../electron/pdfMerge';

async function pdf(pages: [number, number][]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (const size of pages) d.addPage(size);
  return d.save();
}

describe('samlet PDF-mappe (v0.29)', () => {
  it('forsiden først, papir pr. del og sidetal på alle sider undtagen forsiden', async () => {
    const A4: [number, number] = [595, 842];
    const A3L: [number, number] = [1191, 842];
    const cover = await pdf([A4]);
    const merged = await mergePdfs([await pdf([A4, A4]), await pdf([A3L])], { cover, footer: 'Huset på Bakken – dokumentation', numbering: true });
    expect(await pageCount(merged)).toBe(4);
    const doc = await PDFDocument.load(merged);
    expect(doc.getPages().map((p) => Math.round(p.getWidth()))).toEqual([595, 595, 595, 1191]);
    expect(doc.getTitle()).toBe('Huset på Bakken – dokumentation');
    // Forsiden har intet indhold (ingen sidetal); de andre har fået tekst
    const contents = doc.getPages().map((p) => p.node.Contents());
    expect(contents[0]).toBeUndefined();
    expect(contents.slice(1).every((c) => c !== undefined)).toBe(true);
  });

  it('tegn uden for standardskriften erstattes i stedet for at fejle', async () => {
    const merged = await mergePdfs([await pdf([[595, 842]])], { footer: 'Rum ≤ 2 m² → ok', numbering: true });
    expect(await pageCount(merged)).toBe(1);
  });
});
