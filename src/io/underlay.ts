import type { Underlay } from '../model/types';

/** 1 PDF-punkt = 1/72 tomme. */
const MM_PER_PT = 25.4 / 72;
/** Opløsning for PDF-sider (pixels pr. tomme). */
const PDF_DPI = 200;
const MAX_PIXELS = 4800;

export interface LoadedPage {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  /** Papir-mm pr. pixel (kun kendt for PDF). */
  paperMmPerPx?: number;
}

export async function pdfPageCount(data: Uint8Array): Promise<number> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: data.slice() }).promise;
  const n = doc.numPages;
  await doc.destroy();
  return n;
}

export async function renderPdfPage(data: Uint8Array, pageNumber: number): Promise<LoadedPage> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: data.slice() }).promise;
  try {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    let scale = PDF_DPI / 72;
    const longest = Math.max(base.width, base.height) * scale;
    if (longest > MAX_PIXELS) scale *= MAX_PIXELS / longest;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
    const dataUrl = canvas.toDataURL('image/png');
    return { dataUrl, widthPx: canvas.width, heightPx: canvas.height, paperMmPerPx: MM_PER_PT / scale };
  } finally {
    await doc.destroy();
  }
}

export async function loadImage(data: Uint8Array, ext: string): Promise<LoadedPage> {
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext || 'png'}`;
  const blob = new Blob([data.slice()], { type: mime });
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return { dataUrl, widthPx: img.naturalWidth, heightPx: img.naturalHeight };
}

export function makeUnderlay(page: LoadedPage, sourceName: string, scaleDenominator: number | null): Underlay {
  // Hvis tegningens målestok er kendt (fx 1:50), kan vi regne den rigtige størrelse ud med det samme.
  const calibrated = !!(page.paperMmPerPx && scaleDenominator);
  const mmPerPx = calibrated ? page.paperMmPerPx! * scaleDenominator! : 10;
  return {
    dataUrl: page.dataUrl,
    widthPx: page.widthPx,
    heightPx: page.heightPx,
    x: 0,
    y: 0,
    mmPerPx,
    rotationDeg: 0,
    opacity: 0.6,
    locked: true,
    visible: true,
    sourceName,
    calibrated,
  };
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}
