// Shared PDF helpers for the pdf spec module. pdf-lib edits documents, pdf.js renders and reads text.
// Both load on demand, so nothing here costs anything until a PDF tool is opened.
import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';
import type { Field, T } from './types.ts';
import { parsePages } from '../pages.ts';

export const pdfField = (multiple = false, label: [string, string] = multiple ? ['Pilih PDF', 'Choose PDFs'] : ['Pilih PDF', 'Choose a PDF']): Field => ({ id: 'files', kind: 'file', label, accept: 'application/pdf,.pdf', multiple });
export const stem = (name = 'dokumen') => name.replace(/\.[^.]+$/, '') || 'dokumen';
export const bytesOf = async (f: Blob) => new Uint8Array(await f.arrayBuffer());
export const pdfBlob = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'application/pdf' });
export const sizeKB = (n: number) => n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';

export async function loadDoc(file: Blob, t: T, opts: { ignoreEncryption?: boolean } = {}): Promise<PDFDocument> {
  const { PDFDocument } = await import('pdf-lib');
  try { return await PDFDocument.load(await bytesOf(file), { updateMetadata: false, ...opts }) }
  catch (e) {
    if (/encrypted/i.test(String((e as Error)?.message))) throw new Error(t('PDF ini dilindungi kata sandi. Buka kuncinya dulu di aplikasi lain.', 'This PDF is password-protected. Unlock it in another app first.'));
    throw new Error(t('PDF tidak bisa dibaca. File mungkin rusak.', 'The PDF could not be read. The file may be damaged.'));
  }
}
/** "1-3, 5" -> indices; empty = every page. */
export function pickPages(spec: string | undefined, count: number, t: T) {
  if (!spec?.trim()) return Array.from({ length: count }, (_, i) => i);
  const r = parsePages(spec, count);
  if (!r) throw new Error(t(`Halaman tidak valid. Pakai contoh 1-3, 5 (PDF ini ${count} halaman).`, `Invalid pages. Use e.g. 1-3, 5 (this PDF has ${count} pages).`));
  return r;
}
export const pagesField: Field = { id: 'pages', label: ['Halaman (kosong = semua)', 'Pages (empty = all)'], kind: 'text', placeholder: '1-3, 5' };

// ---------- pdf.js ----------
export async function openJs(file: Blob, t: T) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  try { return await pdfjs.getDocument({ data: await bytesOf(file), useWasm: false }).promise }
  catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new Error(t('PDF ini dilindungi kata sandi.', 'This PDF is password-protected.'));
    throw new Error(t('PDF tidak bisa dibaca. File mungkin rusak.', 'The PDF could not be read. The file may be damaged.'));
  }
}
/** Renders pages one at a time so memory stays flat; fn gets the page canvas and must finish with it. */
export async function eachPage<R>(file: Blob, t: T, pages: number[] | null, scale: number, fn: (c: HTMLCanvasElement, n: number, size: [number, number]) => Promise<R>) {
  const doc = await openJs(file, t), out: R[] = [];
  try {
    const list = pages ?? Array.from({ length: doc.numPages }, (_, i) => i);
    for (const i of list) {
      const page = await doc.getPage(i + 1), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      c.getContext('2d')!.fillStyle = '#fff'; c.getContext('2d')!.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      out.push(await fn(c, i + 1, [base.width, base.height])); c.width = 0; page.cleanup();
    }
  } finally { void doc.loadingTask.destroy() }
  return out;
}
export const toBlob = (c: HTMLCanvasElement, type = 'image/png', q = .92) => new Promise<Blob>((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('encode')), type, q));
export async function pageCount(file: Blob, t: T) { const d = await openJs(file, t); const n = d.numPages; void d.loadingTask.destroy(); return n }
export async function textOf(file: Blob, t: T) {
  const doc = await openJs(file, t), pages: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent(); let line = '', y: number | null = null, out = '';
      for (const it of tc.items as { str: string; transform: number[]; hasEOL?: boolean }[]) {
        if (y !== null && Math.abs(it.transform[5] - y) > 2) { out += line.trimEnd() + '\n'; line = '' }
        line += it.str; y = it.transform[5]; if (it.hasEOL) { out += line.trimEnd() + '\n'; line = '' }
      }
      pages.push((out + line).trim());
    }
  } finally { void doc.loadingTask.destroy() }
  return pages;
}

// ---------- Text placement ----------
export type Pos = 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br';
export const posField = (value: Pos = 'bc'): Field => ({ id: 'pos', label: ['Posisi', 'Position'], kind: 'select', value, options: [['tl', ['Kiri atas', 'Top left']], ['tc', ['Tengah atas', 'Top center']], ['tr', ['Kanan atas', 'Top right']], ['bl', ['Kiri bawah', 'Bottom left']], ['bc', ['Tengah bawah', 'Bottom center']], ['br', ['Kanan bawah', 'Bottom right']]] });
export function place(page: PDFPage, text: string, pos: Pos, font: PDFFont, size: number, margin: number, color: [number, number, number], rgb: typeof import('pdf-lib').rgb, opacity = 1) {
  const { width, height } = page.getSize(), w = font.widthOfTextAtSize(text, size);
  const x = pos[1] === 'l' ? margin : pos[1] === 'r' ? width - margin - w : (width - w) / 2, y = pos[0] === 't' ? height - margin - size * .8 : margin;
  page.drawText(text, { x, y, size, font, color: rgb(...color), opacity });
}
export const hexColor = (h: string): [number, number, number] => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
/** Standard PDF fonts only cover WinAnsi; unsupported characters become "?" and are counted. */
export function cleaner(font: PDFFont) {
  const ok = new Map<string, boolean>(); let lost = 0;
  const fits = (ch: string) => { let v = ok.get(ch); if (v === undefined) { try { font.encodeText(ch); v = true } catch { v = false } ok.set(ch, v) } return v };
  return { fix: (s: string) => [...s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\t/g, '    ')].map(ch => ch === '\n' || fits(ch) ? ch : (lost++, '?')).join(''), lost: () => lost };
}

// ---------- Simple document layout (text, Markdown and HTML to PDF) ----------
export type Block = { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'code' | 'quote' | 'hr' | 'space' | 'break'; text: string; n?: number };
export function markdownBlocks(src: string): Block[] {
  const out: Block[] = [], lines = src.replace(/\r/g, '').split('\n'), plain = (s: string) => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/(\*\*|__)(.*?)\1/g, '$2').replace(/(\*|_)(.*?)\1/g, '$2').replace(/`([^`]+)`/g, '$1').replace(/~~(.*?)~~/g, '$1');
  let para: string[] = [], code: string[] | null = null;
  const flush = () => { if (para.length) { out.push({ kind: 'p', text: plain(para.join(' ')) }); para = [] } };
  for (const line of lines) {
    if (/^```/.test(line)) { if (code) { out.push({ kind: 'code', text: code.join('\n') }); code = null } else { flush(); code = [] } continue }
    if (code) { code.push(line); continue }
    let m: RegExpExecArray | null;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { flush(); out.push({ kind: m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : 'h3', text: plain(m[2]) }) }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push({ kind: 'hr', text: '' }) }
    else if ((m = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line))) { flush(); out.push({ kind: 'li', text: plain(m[2]), n: m[1] ? +m[1] : undefined }) }
    else if ((m = /^>\s?(.*)$/.exec(line))) { flush(); out.push({ kind: 'quote', text: plain(m[1]) }) }
    else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  if (code) out.push({ kind: 'code', text: code.join('\n') });
  flush();
  return out;
}
export function htmlBlocks(html: string): Block[] {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out: Block[] = [];
  doc.querySelectorAll('script,style,noscript,template').forEach(e => e.remove());
  const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      const tag = c.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) out.push({ kind: tag === 'h1' ? 'h1' : tag === 'h2' ? 'h2' : 'h3', text: text(c) });
      else if (tag === 'li') out.push({ kind: 'li', text: text(c), n: c.parentElement?.tagName === 'OL' ? Array.from(c.parentElement.children).indexOf(c) + 1 : undefined });
      else if (tag === 'pre') out.push({ kind: 'code', text: c.textContent ?? '' });
      else if (tag === 'blockquote') out.push({ kind: 'quote', text: text(c) });
      else if (tag === 'hr') out.push({ kind: 'hr', text: '' });
      else if (tag === 'p' || tag === 'td' || tag === 'th' || tag === 'figcaption' || tag === 'dt' || tag === 'dd') { const s = text(c); if (s) out.push({ kind: 'p', text: s }) }
      else if (tag === 'ul' || tag === 'ol' || tag === 'table' || tag === 'tbody' || tag === 'thead' || tag === 'tr' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'body' || tag === 'dl' || tag === 'header' || tag === 'footer' || tag === 'figure') { if (!c.querySelector('p,li,h1,h2,h3,h4,h5,h6,pre,blockquote,td,th')) { const s = text(c); if (s) out.push({ kind: 'p', text: s }) } else walk(c) }
      else { const s = text(c); if (s) out.push({ kind: 'p', text: s }) }
    }
  };
  walk(doc.body);
  return out;
}
export type LayoutOpts = { size: [number, number]; margin: number; font: 'Helvetica' | 'TimesRoman' | 'Courier'; fontSize: number; lineHeight: number; pageNumbers: boolean; title?: string };
export async function layout(blocks: Block[], o: LayoutOpts) {
  const lib = await import('pdf-lib'), doc = await lib.PDFDocument.create(), F = lib.StandardFonts;
  const names = { Helvetica: [F.Helvetica, F.HelveticaBold, F.HelveticaOblique], TimesRoman: [F.TimesRoman, F.TimesRomanBold, F.TimesRomanItalic], Courier: [F.Courier, F.CourierBold, F.CourierOblique] }[o.font];
  const [reg, bold, ital] = await Promise.all(names.map(n => doc.embedFont(n))), mono = await doc.embedFont(F.Courier), cl = cleaner(reg);
  const [W, H] = o.size, m = o.margin, maxW = W - 2 * m;
  let page = doc.addPage([W, H]), y = H - m;
  const need = (h: number) => { if (y - h < m) { page = doc.addPage([W, H]); y = H - m } };
  const wrapText = (s: string, font: PDFFont, size: number, width: number) => {
    const lines: string[] = [];
    for (const para of s.split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const test = line + word;
        if (font.widthOfTextAtSize(test.trimEnd(), size) <= width || !line) {
          // A single word wider than the line is broken by characters.
          if (font.widthOfTextAtSize(word, size) > width) { for (const ch of word) { if (font.widthOfTextAtSize(line + ch, size) > width) { lines.push(line); line = '' } line += ch } } else line = test;
        } else { lines.push(line.trimEnd()); line = word.trimStart() }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  };
  const draw = (s: string, font: PDFFont, size: number, x: number, width: number, color = lib.rgb(0, 0, 0)) => {
    for (const ln of wrapText(cl.fix(s), font, size, width)) { need(size * o.lineHeight); y -= size * o.lineHeight * .85; if (ln) page.drawText(ln, { x, y, size, font, color }); y -= size * o.lineHeight * .15 }
  };
  const fs = o.fontSize;
  for (const b of blocks) {
    if (b.kind === 'break') { if (y < H - m - 1) { page = doc.addPage([W, H]); y = H - m } continue }
    if (b.kind === 'h1') { y -= fs * .8; draw(b.text, bold, fs * 1.9, m, maxW); y -= fs * .3 }
    else if (b.kind === 'h2') { y -= fs * .6; draw(b.text, bold, fs * 1.5, m, maxW); y -= fs * .2 }
    else if (b.kind === 'h3') { y -= fs * .4; draw(b.text, bold, fs * 1.2, m, maxW); y -= fs * .1 }
    else if (b.kind === 'li') { need(fs * o.lineHeight); const bullet = b.n ? `${b.n}.` : '•'; page.drawText(cl.fix(bullet) === '?' ? '-' : cl.fix(bullet), { x: m + 6, y: y - fs * o.lineHeight * .85, size: fs, font: reg }); draw(b.text, reg, fs, m + 24, maxW - 24); y -= fs * .2 }
    else if (b.kind === 'code') { y -= 4; draw(b.text, mono, fs * .85, m + 8, maxW - 16, lib.rgb(.15, .15, .15)); y -= fs * .4 }
    else if (b.kind === 'quote') { const top = y; draw(b.text, ital, fs, m + 14, maxW - 14, lib.rgb(.3, .3, .3)); page.drawRectangle({ x: m + 2, y, width: 3, height: top - y, color: lib.rgb(.8, .8, .8) }); y -= fs * .3 }
    else if (b.kind === 'hr') { need(fs); y -= fs * .5; page.drawLine({ start: { x: m, y }, end: { x: W - m, y }, thickness: .7, color: lib.rgb(.75, .75, .75) }); y -= fs * .5 }
    else { draw(b.text, reg, fs, m, maxW); y -= fs * .6 }
  }
  const pages = doc.getPages();
  if (o.pageNumbers) pages.forEach((p, i) => { const s = `${i + 1} / ${pages.length}`; p.drawText(s, { x: (W - reg.widthOfTextAtSize(s, 9)) / 2, y: m / 2.2, size: 9, font: reg, color: lib.rgb(.45, .45, .45) }) });
  if (o.title) doc.setTitle(o.title);
  doc.setProducer('LaciKit'); doc.setCreator('LaciKit');
  return { bytes: await doc.save(), pages: pages.length, lost: cl.lost() };
}
export const PAGE_SIZES: Record<string, [number, number]> = { A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], A6: [297.64, 419.53], Letter: [612, 792], Legal: [612, 1008], Tabloid: [792, 1224] };
export const sizeName = (w: number, h: number) => { const [a, b] = w < h ? [w, h] : [h, w]; for (const [n, [pw, ph]] of Object.entries(PAGE_SIZES)) if (Math.abs(a - pw) < 3 && Math.abs(b - ph) < 3) return n; return '' };
export const pageSizeOptions: [string, string][] = Object.keys(PAGE_SIZES).map(k => [k, k]);
