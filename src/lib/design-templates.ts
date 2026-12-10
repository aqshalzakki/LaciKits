// Starting points for the Design Studio: our own simple layouts, built from ordinary editor layers.
import { bounds, type Layer } from './annotate';

type L = [string, string]; // Indonesian, English
type Part = Omit<Layer, 'id'> & { centerAt?: number; maxWidth?: number };
export type Template = { id: string; name: L; background: string; build: (w: number, h: number, i: 0 | 1) => Layer[] };

const text = (value: string, x: number, y: number, size: number, color: string, extra: Partial<Part> = {}): Part =>
  ({ kind: 'text', text: value, x1: x, y1: y, x2: x, y2: y, size: Math.round(size), color, ...extra });
const shape = (kind: 'rect' | 'ellipse', x1: number, y1: number, x2: number, y2: number, color: string): Part =>
  ({ kind, x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), color, size: 1, fill: true });

// Shrinks text that would run off the canvas, then centres it when asked to.
function finish(parts: Part[], w: number): Layer[] {
  return parts.map(({ centerAt, maxWidth, ...layer }, index) => {
    const result: Layer = { ...layer, id: index + 1 };
    if (result.kind === 'text') {
      const room = maxWidth ?? w * 0.86, wide = bounds(result).w;
      if (wide > room) result.size = Math.max(8, Math.floor(result.size * room / wide));
      if (centerAt !== undefined) result.x1 = result.x2 = Math.round(centerAt - bounds(result).w / 2);
      result.y2 = result.y1 = Math.round(result.y1);
    }
    return result;
  });
}

export const templates: Template[] = [
  { id: 'blank', name: ['Kanvas kosong', 'Blank canvas'], background: '#ffffff', build: () => [] },
  { id: 'announce', name: ['Pengumuman', 'Announcement'], background: '#101633', build: (w, h, i) => {
    const u = Math.min(w, h);
    return finish([
      shape('rect', w * 0.38, h * 0.26, w * 0.62, h * 0.26 + u * 0.015, '#ffb700'),
      text(['PENGUMUMAN', 'ANNOUNCEMENT'][i], 0, h * 0.34, u * 0.12, '#ffffff', { centerAt: w / 2 }),
      text(['Tulis kabar penting di sini', 'Write your big news here'][i], 0, h * 0.52, u * 0.045, '#c9d4f5', { centerAt: w / 2 }),
      text(['Sabtu, 10.00 · Balai Warga', 'Saturday, 10 am · Town Hall'][i], 0, h * 0.76, u * 0.04, '#ffb700', { centerAt: w / 2 }),
    ], w);
  } },
  { id: 'sale', name: ['Promo diskon', 'Sale promo'], background: '#ffdf5d', build: (w, h, i) => {
    const u = Math.min(w, h);
    return finish([
      shape('ellipse', w / 2 - u * 0.34, h / 2 - u * 0.34, w / 2 + u * 0.34, h / 2 + u * 0.34, '#d52a45'),
      text(['DISKON', 'SALE'][i], 0, h / 2 - u * 0.17, u * 0.09, '#ffffff', { centerAt: w / 2, maxWidth: u * 0.55 }),
      text('50%', 0, h / 2 - u * 0.04, u * 0.2, '#ffffff', { centerAt: w / 2, maxWidth: u * 0.55 }),
      text(['Hanya minggu ini', 'This week only'][i], 0, h / 2 + u * 0.39, u * 0.05, '#101633', { centerAt: w / 2 }),
    ], w);
  } },
  { id: 'quote', name: ['Kutipan', 'Quote'], background: '#f4efe6', build: (w, h, i) => {
    const u = Math.min(w, h);
    return finish([
      text('“', 0, h * 0.18, u * 0.26, '#7142cf', { centerAt: w / 2 }),
      text(['Mulai dari yang kecil,\nlalu teruskan.', 'Start small,\nthen keep going.'][i], w * 0.12, h * 0.42, u * 0.07, '#101633', { maxWidth: w * 0.76 }),
      shape('rect', w * 0.12, h * 0.7, w * 0.22, h * 0.7 + u * 0.01, '#7142cf'),
      text(['Nama penulis', 'Author name'][i], w * 0.12, h * 0.73, u * 0.04, '#495570'),
    ], w);
  } },
  { id: 'slide', name: ['Judul presentasi', 'Title slide'], background: '#ffffff', build: (w, h, i) => {
    const u = Math.min(w, h);
    return finish([
      shape('rect', 0, 0, w * 0.04, h, '#164fe0'),
      text(['Judul Presentasi', 'Presentation Title'][i], w * 0.1, h * 0.38, u * 0.1, '#101633', { maxWidth: w * 0.82 }),
      text(['Subjudul singkat tentang isinya', 'A short line about what is inside'][i], w * 0.1, h * 0.56, u * 0.045, '#495570', { maxWidth: w * 0.82 }),
      text(['Nama · Tanggal', 'Name · Date'][i], w * 0.1, h * 0.84, u * 0.035, '#164fe0'),
    ], w);
  } },
];
