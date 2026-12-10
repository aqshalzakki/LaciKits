import type { Spec, Field, Row, T } from './types.ts';
import type { PDFDocument } from 'pdf-lib';
import { pdfField, pagesField, posField, loadDoc, pickPages, stem, bytesOf, pdfBlob, sizeKB, eachPage, toBlob, textOf, openJs, place, hexColor, cleaner, markdownBlocks, htmlBlocks, layout, sizeName, PAGE_SIZES, pageSizeOptions, type Pos } from './_pdf.ts';

type L = [string, string];
type Lib = typeof import('pdf-lib');
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const num = (id: string, label: L, value: number, min?: number, max?: number): Field => ({ id, label, kind: 'number', value, min, max });
const color = (id: string, label: L, value: string): Field => ({ id, label, kind: 'color', value });
const text = (id: string, label: L, value = ''): Field => ({ id, label, kind: 'text', value });
const mm = (pt: number) => +(pt * 25.4 / 72).toFixed(1);
const out = (name: string, bytes: Uint8Array) => ({ name, blob: pdfBlob(bytes) });
const pageRows = (before: number, after: number, b: number, a: number): Row[] => [[['Halaman', 'Pages'], before === after ? after : `${before} → ${after}`], [['Ukuran file', 'File size'], `${sizeKB(b)} → ${sizeKB(a)}`]];

/** One PDF in, one PDF out. fn edits the document in place or returns a new one. */
function edit(suffix: string, fields: Field[], fn: (doc: PDFDocument, v: Record<string, any>, t: T, c: { lib: Lib; idx: number[]; file: File }) => Promise<PDFDocument | void> | PDFDocument | void, withPages = true): Spec {
  return {
    browser: true, fields: [pdfField(), ...(withPages ? [pagesField] : []), ...fields],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const file: File = v.files[0], lib = await import('pdf-lib'), doc = await loadDoc(file, t), before = doc.getPageCount(), idx = pickPages(v.pages, before, t);
      const res = (await fn(doc, v, t, { lib, idx, file })) ?? doc, bytes = await res.save();
      return { output: [out(`${stem(file.name)}-${suffix}.pdf`, bytes)], rows: pageRows(before, res.getPageCount(), file.size, bytes.length) };
    },
  };
}
const stampFields = (size = 11): Field[] => [posField('bc'), range('size', ['Ukuran huruf', 'Font size'], size, 6, 48), range('margin', ['Jarak dari tepi', 'Edge margin'], 28, 8, 120), color('color', ['Warna', 'Color'], '#333333')];
async function stamp(doc: PDFDocument, lib: Lib, v: Record<string, any>, idx: number[], label: (i: number, n: number) => string) {
  const font = await doc.embedFont(lib.StandardFonts.Helvetica), c = cleaner(font), pages = doc.getPages();
  idx.forEach(i => place(pages[i], c.fix(label(i, pages.length)), v.pos as Pos, font, +v.size, +v.margin, hexColor(v.color), lib.rgb));
}
const fmtNum = (n: number, kind: string) => kind === 'roman' ? roman(n) : kind === 'alpha' ? alpha(n) : String(n);
const roman = (n: number) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= +v) { s += r; n -= +v } return s }, '');
const alpha = (n: number) => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26) } return s };

/** Embeds every page; pages with no content stream (truly blank pages) get an empty one, since pdf-lib refuses them. */
async function embedAll(res: PDFDocument, doc: PDFDocument, lib: Lib) {
  doc.getPages().forEach(p => { if (!p.node.Contents()) p.node.set(lib.PDFName.of('Contents'), doc.context.register(doc.context.stream(''))) });
  return res.embedPdf(doc, [...Array(doc.getPageCount()).keys()]);
}
// ---------- low-level object scans ----------
async function scan(doc: PDFDocument) {
  const lib = await import('pdf-lib'), { PDFName, PDFDict, PDFStream, PDFArray } = lib, items: { ref: string; dict: any; stream: any | null }[] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFStream) items.push({ ref: ref.toString(), dict: obj.dict, stream: obj });
    else if (obj instanceof PDFDict) items.push({ ref: ref.toString(), dict: obj, stream: null });
  }
  const nm = (d: any, k: string) => { const x = d.lookup(PDFName.of(k)); return x ? String(x).replace(/^\//, '') : '' };
  const nameOf = (x: any): string => x instanceof PDFArray ? nameOf(x.lookup(0)) : x ? String(x).replace(/^\//, '') : '';
  const first = (d: any, k: string) => nameOf(d.lookup(PDFName.of(k)));
  const numOf = (d: any, k: string) => { const x = d.lookup(PDFName.of(k)) as any; return x?.asNumber?.() ?? 0 };
  return { lib, items, nm, first, numOf, PDFName };
}
const subsetOf = (n: string) => /^[A-Z]{6}\+/.test(n);

const render = (type: 'image/png' | 'image/jpeg' | 'image/webp', ext: string): Spec => ({
  browser: true, fields: [pdfField(), pagesField, range('dpi', ['Resolusi (DPI)', 'Resolution (DPI)'], 150, 72, 300, 6), ...(type === 'image/png' ? [] : [range('q', ['Kualitas', 'Quality'], 90, 40, 100)])],
  run: async (v, t) => {
    if (!v.files?.length) return '';
    const file: File = v.files[0], doc = await openJs(file, t), n = doc.numPages; void doc.loadingTask.destroy();
    const idx = pickPages(v.pages, n, t);
    if (idx.length > 60) throw new Error(t('Maksimal 60 halaman sekali proses. Pilih rentang halaman.', 'At most 60 pages at a time. Pick a page range.'));
    const output = await eachPage(file, t, idx, +v.dpi / 72, async (c, p) => ({ name: `${stem(file.name)}-p${String(p).padStart(3, '0')}.${ext}`, blob: await toBlob(c, type, +v.q / 100 || .92) }));
    return { output, rows: [[['Halaman', 'Pages'], output.length], [['Resolusi', 'Resolution'], `${v.dpi} DPI`], [['Total', 'Total'], sizeKB(output.reduce((a, o) => a + o.blob.size, 0))]] };
  },
});

const specs: Record<string, Spec> = {
  // ---- password (@cantoo/pdf-lib: the pdf-lib fork that can encrypt and decrypt)
  'pdf-protect': {
    browser: true, manual: true, button: ['Kunci PDF', 'Lock PDF'],
    fields: [pdfField(), { id: 'password', label: ['Kata sandi', 'Password'], kind: 'password', value: '' }, { id: 'again', label: ['Ulangi kata sandi', 'Repeat password'], kind: 'password', value: '' }],
    run: async (v, t) => {
      if (!v.files?.length || !v.password) return '';
      if (v.password !== v.again) throw new Error(t('Kata sandi tidak sama.', 'The passwords do not match.'));
      const file: File = v.files[0], { PDFDocument } = await import('@cantoo/pdf-lib');
      await loadDoc(file, t); // rejects damaged and already locked files with a clear message
      const doc = await PDFDocument.load(await bytesOf(file), { updateMetadata: false });
      doc.encrypt({ userPassword: v.password, ownerPassword: v.password });
      return { output: [out(`${stem(file.name)}-terkunci.pdf`, await doc.save())], note: ['Dikunci dengan AES-256. Kata sandi tidak bisa dipulihkan, jadi simpan baik-baik.', 'Locked with AES-256. The password cannot be recovered, so keep it safe.'] };
    },
  },
  'pdf-unlock': {
    browser: true, manual: true, button: ['Buka kunci', 'Unlock'],
    fields: [pdfField(), { id: 'password', label: ['Kata sandi PDF', 'PDF password'], kind: 'password', value: '' }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const file: File = v.files[0], { PDFDocument } = await import('@cantoo/pdf-lib');
      let doc;
      try { doc = await PDFDocument.load(await bytesOf(file), { updateMetadata: false, password: v.password ?? '' }) }
      catch (e) {
        throw new Error(/password|encrypted/i.test(String((e as Error)?.message)) ? t('Kata sandi salah atau belum diisi.', 'Wrong or missing password.') : t('PDF tidak bisa dibaca. File mungkin rusak.', 'The PDF could not be read. The file may be damaged.'));
      }
      // Copying the pages into a new document leaves every trace of the encryption behind.
      const clean = await PDFDocument.create();
      (await clean.copyPages(doc, doc.getPageIndices())).forEach(page => clean.addPage(page));
      return { output: [out(`${stem(file.name)}-terbuka.pdf`, await clean.save())], note: ['Salinan tanpa kata sandi. Bookmark dan formulir interaktif tidak ikut disalin.', 'A copy without a password. Bookmarks and interactive forms are not carried over.'] };
    },
  },
  // ---- stamps
  'pdf-page-numbers': edit('numbered', [{ id: 'fmt', label: ['Format', 'Format'], kind: 'select', value: 'n of', options: [['n', '1'], ['n of', '1 / 10'], ['page n', 'Page 1'], ['n-n', '- 1 -']] }, { id: 'style', label: ['Angka', 'Numerals'], kind: 'seg', value: 'num', options: [['num', '1 2 3'], ['roman', 'i ii iii'], ['alpha', 'a b c']] }, num('start', ['Nomor awal', 'Start at'], 1), { id: 'skipFirst', label: ['Lewati halaman pertama (sampul)', 'Skip the first page (cover)'], kind: 'check', value: false }, ...stampFields()], async (doc, v, _t, { lib, idx }) => {
    const list = v.skipFirst ? idx.filter(i => i > 0) : idx;
    await stamp(doc, lib, v, list, (i, n) => { const k = fmtNum(+v.start + list.indexOf(i), v.style), total = fmtNum(+v.start + list.length - 1, v.style); return v.fmt === 'n of' ? `${k} / ${total}` : v.fmt === 'page n' ? `Page ${k}` : v.fmt === 'n-n' ? `- ${k} -` : k; void n });
  }),
  'pdf-header-footer': edit('header-footer', [text('header', ['Header ({page}, {pages}, {date}, {file})', 'Header ({page}, {pages}, {date}, {file})'], ''), text('footer', ['Footer', 'Footer'], 'Halaman {page} dari {pages}'), { id: 'align', label: ['Rata', 'Align'], kind: 'seg', value: 'c', options: [['l', ['Kiri', 'Left']], ['c', ['Tengah', 'Center']], ['r', ['Kanan', 'Right']]] }, range('size', ['Ukuran huruf', 'Font size'], 10, 6, 32), range('margin', ['Jarak dari tepi', 'Edge margin'], 28, 8, 120), color('color', ['Warna', 'Color'], '#444444')], async (doc, v, _t, { lib, idx, file }) => {
    const date = new Date().toLocaleDateString(), fill = (s: string, i: number, n: number) => s.replace(/\{page\}/g, String(i + 1)).replace(/\{pages\}/g, String(n)).replace(/\{date\}/g, date).replace(/\{file\}/g, file.name);
    if (v.header) await stamp(doc, lib, { ...v, pos: 't' + v.align }, idx, (i, n) => fill(v.header, i, n));
    if (v.footer) await stamp(doc, lib, { ...v, pos: 'b' + v.align }, idx, (i, n) => fill(v.footer, i, n));
  }),
  'pdf-add-date': edit('dated', [{ id: 'mode', label: ['Tanggal', 'Date'], kind: 'seg', value: 'today', options: [['today', ['Hari ini', 'Today']], ['custom', ['Pilih sendiri', 'Custom']]] }, { id: 'date', label: ['Tanggal', 'Date'], kind: 'date', when: ['mode', ['custom']] }, { id: 'fmt', label: ['Format', 'Format'], kind: 'select', value: 'long', options: [['long', '12 Desember 2026'], ['iso', '2026-12-12'], ['dmy', '12/12/2026'], ['mdy', '12/12/2026 (US)']] }, text('prefix', ['Awalan', 'Prefix'], ''), ...stampFields(10).map(f => f.id === 'pos' ? { ...f, value: 'br' } : f)], async (doc, v, t, { lib, idx }) => {
    const d = v.mode === 'custom' && v.date ? new Date(v.date + 'T12:00:00') : new Date(), p2 = (n: number) => String(n).padStart(2, '0');
    const s = v.fmt === 'iso' ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : v.fmt === 'dmy' ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` : v.fmt === 'mdy' ? `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${d.getFullYear()}` : d.toLocaleDateString(t('id-ID', 'en-US'), { day: 'numeric', month: 'long', year: 'numeric' });
    await stamp(doc, lib, v, idx, () => (v.prefix ? v.prefix + ' ' : '') + s);
  }),
  'pdf-bates': edit('bates', [text('prefix', ['Awalan', 'Prefix'], 'LACI-'), num('start', ['Nomor awal', 'Start number'], 1), num('digits', ['Jumlah digit', 'Digits'], 6, 1, 10), text('suffix', ['Akhiran', 'Suffix'], ''), ...stampFields(10).map(f => f.id === 'pos' ? { ...f, value: 'br' } : f)], (doc, v, _t, { lib, idx }) => stamp(doc, lib, v, idx, (i) => `${v.prefix}${String(+v.start + idx.indexOf(i)).padStart(+v.digits, '0')}${v.suffix}`).then(() => undefined)),
  'pdf-annotate': edit('annotated', [{ id: 'mode', label: ['Jenis', 'Type'], kind: 'seg', value: 'text', options: [['text', ['Teks', 'Text']], ['highlight', ['Sorot', 'Highlight']], ['rect', ['Kotak', 'Box']]] }, text('text', ['Teks', 'Text'], 'Catatan'), range('x', ['X %', 'X %'], 10, 0, 100), range('y', ['Y % (dari atas)', 'Y % (from top)'], 10, 0, 100), range('w', ['Lebar %', 'Width %'], 40, 1, 100), range('h', ['Tinggi %', 'Height %'], 6, 1, 100), range('size', ['Ukuran huruf', 'Font size'], 14, 6, 64), color('color', ['Warna', 'Color'], '#e11d48'), range('opacity', ['Opasitas %', 'Opacity %'], 35, 5, 100)], async (doc, v, _t, { lib, idx }) => {
    const font = await doc.embedFont(lib.StandardFonts.HelveticaBold), c = cleaner(font), col = lib.rgb(...hexColor(v.color)), pages = doc.getPages();
    for (const i of idx) {
      const { width: W, height: H } = pages[i].getSize(), w = W * +v.w / 100, h = H * +v.h / 100, x = W * +v.x / 100, y = H - H * +v.y / 100 - h;
      if (v.mode === 'highlight') pages[i].drawRectangle({ x, y, width: w, height: h, color: col, opacity: +v.opacity / 100 });
      else if (v.mode === 'rect') pages[i].drawRectangle({ x, y, width: w, height: h, borderColor: col, borderWidth: 2, opacity: 1, borderOpacity: 1 });
      else pages[i].drawText(c.fix(v.text), { x, y: y + h - +v.size, size: +v.size, font, color: col, maxWidth: w, lineHeight: +v.size * 1.2 });
    }
  }),
  'pdf-sign': {
    browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih PDF dan gambar tanda tangan', 'Choose the PDF and a signature image'], accept: 'application/pdf,.pdf,image/png,image/jpeg,image/webp', multiple: true }, { id: 'where', label: ['Halaman', 'Pages'], kind: 'select', value: 'last', options: [['last', ['Terakhir', 'Last']], ['first', ['Pertama', 'First']], ['all', ['Semua', 'All']], ['custom', ['Pilih sendiri', 'Custom']]] }, { ...pagesField, label: ['Halaman', 'Pages'], when: ['where', ['custom']] }, range('x', ['Posisi X % (tengah)', 'Position X % (center)'], 78, 0, 100), range('y', ['Posisi Y % (dari atas)', 'Position Y % (from top)'], 90, 0, 100), range('w', ['Lebar % halaman', 'Width % of page'], 22, 5, 80), range('opacity', ['Opasitas %', 'Opacity %'], 100, 20, 100)],
    run: async (v, t) => {
      const list: File[] = v.files ?? []; if (!list.length) return '';
      const pdf = list.find(f => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name)), img = list.find(f => f !== pdf && /^image\//.test(f.type));
      if (!pdf || !img) throw new Error(t('Pilih satu PDF dan satu gambar tanda tangan (PNG transparan paling bagus).', 'Choose one PDF and one signature image (a transparent PNG works best).'));
      const lib = await import('pdf-lib'), doc = await loadDoc(pdf, t), n = doc.getPageCount();
      let bytes = await bytesOf(img), type = img.type;
      if (type !== 'image/png' && type !== 'image/jpeg') { const b = await createImageBitmap(img), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); bytes = await bytesOf(await toBlob(c)); type = 'image/png' }
      const pic = type === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes), idx = v.where === 'first' ? [0] : v.where === 'last' ? [n - 1] : v.where === 'all' ? [...Array(n).keys()] : pickPages(v.pages, n, t);
      for (const i of idx) { const p = doc.getPage(i), { width: W, height: H } = p.getSize(), w = W * +v.w / 100, h = w * pic.height / pic.width; p.drawImage(pic, { x: W * +v.x / 100 - w / 2, y: H - H * +v.y / 100 - h / 2, width: w, height: h, opacity: +v.opacity / 100 }) }
      const res = await doc.save();
      return { output: [out(`${stem(pdf.name)}-signed.pdf`, res)], rows: [[['Halaman ditandatangani', 'Pages signed'], idx.length], ...pageRows(n, n, pdf.size, res.length)], note: ['Ini tanda tangan gambar, bukan tanda tangan digital bersertifikat.', 'This is an image signature, not a certified digital signature.'] };
    },
  },
  // ---- page geometry
  'pdf-crop': edit('cropped', [{ id: 'unit', label: ['Satuan', 'Unit'], kind: 'seg', value: 'mm', options: [['mm', 'mm'], ['pct', '%']] }, num('top', ['Atas', 'Top'], 10, 0), num('right', ['Kanan', 'Right'], 10, 0), num('bottom', ['Bawah', 'Bottom'], 10, 0), num('left', ['Kiri', 'Left'], 10, 0)], (doc, v, t, { idx }) => {
    for (const i of idx) {
      const p = doc.getPage(i), { width: W, height: H } = p.getSize(), k = (x: number, full: number) => v.unit === 'pct' ? full * x / 100 : x * 72 / 25.4;
      const l = k(+v.left, W), r = k(+v.right, W), tp = k(+v.top, H), b = k(+v.bottom, H);
      if (l + r >= W - 10 || tp + b >= H - 10) throw new Error(t('Potongan terlalu besar; halaman habis.', 'The crop is too large; nothing would be left.'));
      p.setCropBox(l, b, W - l - r, H - tp - b); p.setMediaBox(l, b, W - l - r, H - tp - b);
    }
  }),
  'pdf-margins': edit('margins', [{ id: 'unit', label: ['Satuan', 'Unit'], kind: 'seg', value: 'mm', options: [['mm', 'mm'], ['pt', 'pt']] }, num('top', ['Atas', 'Top'], 15, 0), num('right', ['Kanan', 'Right'], 15, 0), num('bottom', ['Bawah', 'Bottom'], 15, 0), num('left', ['Kiri', 'Left'], 15, 0), color('bg', ['Warna latar margin', 'Margin color'], '#ffffff')], async (doc, v, _t, { lib }) => {
    const k = v.unit === 'mm' ? 72 / 25.4 : 1, [tp, r, b, l] = [+v.top, +v.right, +v.bottom, +v.left].map(x => x * k), res = await lib.PDFDocument.create(), emb = await embedAll(res, doc, lib);
    emb.forEach((e, i) => { const { width, height } = doc.getPage(i).getSize(), p = res.addPage([width + l + r, height + tp + b]); if (v.bg !== '#ffffff') p.drawRectangle({ x: 0, y: 0, width: width + l + r, height: height + tp + b, color: lib.rgb(...hexColor(v.bg)) }); p.drawPage(e, { x: l, y: b }) });
    return res;
  }, false),
  'pdf-resize': edit('resized', [{ id: 'size', label: ['Ukuran kertas', 'Paper size'], kind: 'select', value: 'A4', options: pageSizeOptions }, { id: 'orient', label: ['Orientasi', 'Orientation'], kind: 'seg', value: 'auto', options: [['auto', ['Ikuti halaman', 'Follow page']], ['portrait', ['Potret', 'Portrait']], ['landscape', ['Lanskap', 'Landscape']]] }, { id: 'fit', label: ['Penempatan', 'Fit'], kind: 'seg', value: 'contain', options: [['contain', ['Muat utuh', 'Fit whole']], ['cover', ['Isi penuh', 'Fill']]] }], async (doc, v, _t, { lib }) => {
    const res = await lib.PDFDocument.create(), emb = await embedAll(res, doc, lib);
    emb.forEach((e, i) => {
      const { width, height } = doc.getPage(i).getSize(); let [W, H] = PAGE_SIZES[v.size];
      if (v.orient === 'landscape' || (v.orient === 'auto' && width > height)) [W, H] = [H, W];
      const s = (v.fit === 'cover' ? Math.max : Math.min)(W / width, H / height), p = res.addPage([W, H]);
      p.drawPage(e, { x: (W - width * s) / 2, y: (H - height * s) / 2, xScale: s, yScale: s });
    });
    return res;
  }, false),
  'pdf-n-up': edit('n-up', [{ id: 'per', label: ['Halaman per lembar', 'Pages per sheet'], kind: 'seg', value: 4, options: [[2, '2'], [4, '4'], [6, '6'], [9, '9']] }, { id: 'size', label: ['Ukuran lembar', 'Sheet size'], kind: 'select', value: 'A4', options: pageSizeOptions }, { id: 'orient', label: ['Orientasi', 'Orientation'], kind: 'seg', value: 'auto', options: [['auto', ['Otomatis', 'Auto']], ['portrait', ['Potret', 'Portrait']], ['landscape', ['Lanskap', 'Landscape']]] }, range('gap', ['Jarak (pt)', 'Gap (pt)'], 8, 0, 40), { id: 'border', label: ['Garis tepi', 'Borders'], kind: 'check', value: true }, { id: 'order', label: ['Urutan', 'Order'], kind: 'seg', value: 'row', options: [['row', ['Baris dulu', 'Rows first']], ['col', ['Kolom dulu', 'Columns first']]] }], async (doc, v, _t, { lib }) => {
    const per = +v.per, [cols, rows] = ({ 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3] } as Record<number, [number, number]>)[per], land = v.orient === 'landscape' || (v.orient === 'auto' && cols > rows);
    let [W, H] = PAGE_SIZES[v.size]; if (land) [W, H] = [H, W];
    const res = await lib.PDFDocument.create(), n = doc.getPageCount(), emb = await embedAll(res, doc, lib), g = +v.gap, cw = (W - g * (cols + 1)) / cols, ch = (H - g * (rows + 1)) / rows;
    for (let s = 0; s < n; s += per) {
      const p = res.addPage([W, H]);
      for (let k = 0; k < per && s + k < n; k++) {
        const c = v.order === 'row' ? k % cols : Math.floor(k / rows), r = v.order === 'row' ? Math.floor(k / cols) : k % rows, e = emb[s + k], sc = Math.min(cw / e.width, ch / e.height), w = e.width * sc, h = e.height * sc;
        const x = g + c * (cw + g) + (cw - w) / 2, y = H - g - (r + 1) * ch - r * g + (ch - h) / 2;
        p.drawPage(e, { x, y, xScale: sc, yScale: sc }); if (v.border) p.drawRectangle({ x, y, width: w, height: h, borderColor: lib.rgb(.7, .7, .7), borderWidth: .6, opacity: 0 });
      }
    }
    return res;
  }, false),
  'pdf-booklet': edit('booklet', [{ id: 'size', label: ['Ukuran lembar (lanskap)', 'Sheet size (landscape)'], kind: 'select', value: 'A4', options: pageSizeOptions }, { id: 'rtl', label: ['Dibaca kanan ke kiri', 'Right-to-left binding'], kind: 'check', value: false }], async (doc, v, _t, { lib }) => {
    const n = doc.getPageCount(), total = Math.ceil(n / 4) * 4, [pw, ph] = PAGE_SIZES[v.size], W = Math.max(pw, ph), H = Math.min(pw, ph), res = await lib.PDFDocument.create();
    const emb = await embedAll(res, doc, lib), at = (i: number) => i < n ? emb[i] : null;
    // Saddle-stitch imposition: each sheet side carries two pages that end up back to back after folding.
    for (let s = 0; s < total / 2; s++) {
      const front = s % 2 === 0, hi = total - 1 - (s >> 1) * 2, lo = (s >> 1) * 2, pair = front ? [hi, lo] : [lo + 1, hi - 1], p = res.addPage([W, H]);
      (v.rtl ? pair.slice().reverse() : pair).forEach((pi, slot) => { const e = at(pi); if (!e) return; const sc = Math.min(W / 2 / e.width, H / e.height); p.drawPage(e, { x: slot * W / 2 + (W / 2 - e.width * sc) / 2, y: (H - e.height * sc) / 2, xScale: sc, yScale: sc }) });
    }
    return res;
  }, false),
  'pdf-interleave': {
    browser: true, fields: [pdfField(true, ['Pilih dua PDF (A lalu B)', 'Choose two PDFs (A then B)']), { id: 'reverse', label: ['Balik urutan B (untuk hasil scan depan-belakang)', 'Reverse B (for double-sided scans)'], kind: 'check', value: false }],
    run: async (v, t) => {
      const f: File[] = v.files ?? []; if (!f.length) return '';
      if (f.length !== 2) throw new Error(t('Pilih tepat dua PDF.', 'Choose exactly two PDFs.'));
      const lib = await import('pdf-lib'), [a, b] = await Promise.all(f.map(x => loadDoc(x, t))), res = await lib.PDFDocument.create(), pa = await res.copyPages(a, [...Array(a.getPageCount()).keys()]);
      let pbi = [...Array(b.getPageCount()).keys()]; if (v.reverse) pbi.reverse();
      const pb = await res.copyPages(b, pbi), n = Math.max(pa.length, pb.length);
      for (let i = 0; i < n; i++) { if (pa[i]) res.addPage(pa[i]); if (pb[i]) res.addPage(pb[i]) }
      const bytes = await res.save();
      return { output: [out('interleaved.pdf', bytes)], rows: [['A', a.getPageCount()], ['B', b.getPageCount()], [['Hasil', 'Result'], res.getPageCount()]], note: pa.length !== pb.length ? ['Jumlah halaman berbeda; sisa halaman ditaruh di akhir.', 'The page counts differ; the extra pages go at the end.'] : undefined };
    },
  },
  // ---- clean up
  'pdf-remove-metadata': edit('clean', [{ id: 'xmp', label: ['Hapus juga metadata XMP', 'Also remove XMP metadata'], kind: 'check', value: true }], async (doc, v, _t, { lib }) => {
    doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]); doc.setCreator(''); doc.setProducer('');
    const info = (doc.context.lookup(doc.context.trailerInfo.Info) as any); if (info?.keys) for (const k of info.keys()) info.delete(k);
    if (v.xmp) doc.catalog.delete(lib.PDFName.of('Metadata'));
    doc.catalog.delete(lib.PDFName.of('PieceInfo'));
  }, false),
  'pdf-flatten': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], doc = await loadDoc(f, t), form = doc.getForm(), n = form.getFields().length;
      if (!n) return { rows: [[['Kolom formulir', 'Form fields'], 0]], note: ['PDF ini tidak punya kolom formulir yang bisa diratakan.', 'This PDF has no form fields to flatten.'] };
      form.flatten(); const bytes = await doc.save();
      return { output: [out(`${stem(f.name)}-flat.pdf`, bytes)], rows: [[['Kolom diratakan', 'Fields flattened'], n], ...pageRows(doc.getPageCount(), doc.getPageCount(), f.size, bytes.length)] };
    },
  },
  'pdf-compress': {
    browser: true, fields: [pdfField(), { id: 'mode', label: ['Mode', 'Mode'], kind: 'seg', value: 'light', options: [['light', ['Ringan (teks tetap)', 'Light (keeps text)']], ['strong', ['Kuat (jadi gambar)', 'Strong (rasterize)']]] }, range('dpi', ['Resolusi (DPI)', 'Resolution (DPI)'], 110, 60, 200, 10), range('q', ['Kualitas JPEG', 'JPEG quality'], 65, 30, 95)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], lib = await import('pdf-lib'); let bytes: Uint8Array, note: L | undefined;
      if (v.mode === 'light') {
        const doc = await loadDoc(f, t); doc.setProducer('LaciKit'); doc.setCreator(''); doc.catalog.delete(lib.PDFName.of('Metadata'));
        bytes = await doc.save({ useObjectStreams: true });
      } else {
        const res = await lib.PDFDocument.create();
        await eachPage(f, t, null, +v.dpi / 72, async (c, _n, [w, h]) => { const img = await res.embedJpg(await bytesOf(await toBlob(c, 'image/jpeg', +v.q / 100))); res.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h }) });
        bytes = await res.save(); note = ['Mode kuat mengubah halaman jadi gambar: teks tidak bisa dipilih/dicari lagi.', 'Strong mode turns pages into images: text can no longer be selected or searched.'];
      }
      if (bytes.length >= f.size) return { rows: [[['Ukuran asli', 'Original size'], sizeKB(f.size)], [['Hasil', 'Result'], sizeKB(bytes.length)]], note: ['Tidak ada penghematan; file asli sudah efisien. Coba mode Kuat.', 'No saving: the original is already efficient. Try Strong mode.'] };
      return { output: [out(`${stem(f.name)}-small.pdf`, bytes)], rows: [[['Sebelum', 'Before'], sizeKB(f.size)], [['Sesudah', 'After'], sizeKB(bytes.length)], [['Hemat', 'Saved'], (100 - bytes.length / f.size * 100).toFixed(1) + '%']], note };
    },
  },
  'pdf-delete-blank': {
    browser: true, fields: [pdfField(), range('ink', ['Batas "kosong" (% piksel bertinta)', 'Blank threshold (% inked pixels)'], 0.1, 0, 3, 0.05)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], doc = await loadDoc(f, t), n = doc.getPageCount();
      const blank = (await eachPage(f, t, null, .3, async (c, p) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 700) ink++; return ink / (c.width * c.height) * 100 <= +v.ink ? p - 1 : -1 })).filter(x => x >= 0);
      if (!blank.length) return { rows: [[['Halaman', 'Pages'], n], [['Halaman kosong', 'Blank pages'], 0]], note: ['Tidak ada halaman kosong. Naikkan batas jika ada halaman hampir kosong.', 'No blank pages. Raise the threshold for nearly blank pages.'] };
      if (blank.length === n) throw new Error(t('Semua halaman terdeteksi kosong. Turunkan batas.', 'Every page looks blank. Lower the threshold.'));
      blank.slice().reverse().forEach(i => doc.removePage(i));
      const bytes = await doc.save();
      return { output: [out(`${stem(f.name)}-no-blank.pdf`, bytes)], rows: [[['Dihapus', 'Removed'], blank.map(i => i + 1).join(', ')], ...pageRows(n, doc.getPageCount(), f.size, bytes.length)] };
    },
  },
  'pdf-redact': {
    browser: true, fields: [pdfField(), { ...pagesField, label: ['Halaman yang disensor', 'Pages to redact'], value: '1' }, range('x', ['X %', 'X %'], 10, 0, 100), range('y', ['Y % (dari atas)', 'Y % (from top)'], 10, 0, 100), range('w', ['Lebar %', 'Width %'], 40, 1, 100), range('h', ['Tinggi %', 'Height %'], 6, 1, 100), range('dpi', ['Resolusi halaman', 'Page resolution (DPI)'], 150, 100, 220, 10), color('color', ['Warna kotak', 'Box color'], '#000000')],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], lib = await import('pdf-lib'), src = await loadDoc(f, t), n = src.getPageCount(), sel = pickPages(v.pages || '1', n, t), res = await lib.PDFDocument.create();
      const done = new Map<number, Uint8Array>();
      await eachPage(f, t, sel, +v.dpi / 72, async (c, p) => {
        const x = c.getContext('2d')!; x.fillStyle = v.color; x.fillRect(c.width * +v.x / 100, c.height * +v.y / 100, c.width * +v.w / 100, c.height * +v.h / 100);
        done.set(p - 1, await bytesOf(await toBlob(c, 'image/png')));
      });
      for (let i = 0; i < n; i++) {
        if (done.has(i)) { const { width, height } = src.getPage(i).getSize(), img = await res.embedPng(done.get(i)!); res.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height }) }
        else res.addPage((await res.copyPages(src, [i]))[0]);
      }
      const bytes = await res.save();
      return { output: [out(`${stem(f.name)}-redacted.pdf`, bytes)], rows: [[['Halaman disensor', 'Pages redacted'], sel.length], ...pageRows(n, n, f.size, bytes.length)], note: ['Halaman yang disensor diubah menjadi gambar, jadi teks di bawah kotak benar-benar hilang. Halaman lain tidak berubah.', 'Redacted pages become images, so the text under the box is truly gone. Other pages are unchanged.'] };
    },
  },
  // ---- analysis
  'pdf-inspector': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], bytes = await bytesOf(f), head = new TextDecoder().decode(bytes.subarray(0, 1024)), doc = await loadDoc(f, t), s = await scan(doc), cat = doc.catalog, has = (k: string) => !!cat.get(s.lib.PDFName.of(k));
      const d = (x?: Date) => x ? x.toLocaleString() : '—', pg = doc.getPage(0).getSize(), xmp = new TextDecoder().decode(bytes).includes('pdfaid:part');
      const fonts = new Set(s.items.filter(i => s.nm(i.dict, 'Type') === 'Font' && s.nm(i.dict, 'BaseFont')).map(i => s.nm(i.dict, 'BaseFont'))), images = s.items.filter(i => i.stream && s.nm(i.dict, 'Subtype') === 'Image').length;
      const rows: Row[] = [[['Nama file', 'File name'], f.name], [['Ukuran', 'Size'], sizeKB(f.size)], [['Versi PDF', 'PDF version'], (/%PDF-(\d\.\d)/.exec(head)?.[1] ?? '?')], [['Halaman', 'Pages'], doc.getPageCount()], [['Ukuran halaman 1', 'Page 1 size'], `${mm(pg.width)} × ${mm(pg.height)} mm ${sizeName(pg.width, pg.height)}`.trim()], [['Judul', 'Title'], doc.getTitle() || '—'], [['Penulis', 'Author'], doc.getAuthor() || '—'], [['Subjek', 'Subject'], doc.getSubject() || '—'], [['Kata kunci', 'Keywords'], doc.getKeywords() || '—'], [['Pembuat', 'Creator'], doc.getCreator() || '—'], ['Producer', doc.getProducer() || '—'], [['Dibuat', 'Created'], d(doc.getCreationDate())], [['Diubah', 'Modified'], d(doc.getModificationDate())], [['Font', 'Fonts'], fonts.size], [['Gambar', 'Images'], images], [['Kolom formulir', 'Form fields'], doc.getForm().getFields().length], [['Linearized (web cepat)', 'Linearized (fast web view)'], /\/Linearized/.test(head) ? 'Ya / Yes' : 'Tidak / No'], [['Tagged (aksesibel)', 'Tagged (accessible)'], has('StructTreeRoot') ? 'Ya / Yes' : 'Tidak / No'], ['PDF/A', xmp ? 'Ya / Yes' : 'Tidak / No'], [['Bookmark/Outline', 'Outline'], has('Outlines') ? 'Ya / Yes' : 'Tidak / No'], [['Objek', 'Objects'], s.items.length]];
      return { rows };
    },
  },
  'pdf-structure': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const doc = await loadDoc(v.files[0], t), s = await scan(doc), tally: Record<string, number> = {};
      for (const i of s.items) { const k = s.nm(i.dict, 'Type') || (i.stream ? 'Stream' : 'Dict'), sub = s.nm(i.dict, 'Subtype'); const key = sub && k !== sub ? `${k}/${sub}` : k; tally[key] = (tally[key] ?? 0) + 1 }
      const keys = [...doc.catalog.keys()].map(k => String(k).replace(/^\//, ''));
      return { rows: [[['Kunci katalog', 'Catalog keys'], keys.join(', ')], [['Halaman', 'Pages'], doc.getPageCount()], [['Objek tidak langsung', 'Indirect objects'], s.items.length], [['Stream', 'Streams'], s.items.filter(i => i.stream).length]], table: { head: [t('Tipe objek', 'Object type'), t('Jumlah', 'Count')], rows: Object.entries(tally).sort((a, b) => b[1] - a[1]) } };
    },
  },
  'pdf-version': {
    browser: true, fields: [pdfField(true)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const rows = await Promise.all((v.files as File[]).map(async f => { const b = new TextDecoder().decode((await bytesOf(f.slice(0, 1024)))), m = /%PDF-(\d\.\d)/.exec(b); return [f.name, m ? m[1] : t('bukan PDF', 'not a PDF'), /\/Linearized/.test(b) ? 'Ya / Yes' : 'Tidak / No'] }));
      return { table: { head: ['File', t('Versi PDF', 'PDF version'), 'Linearized'], rows } };
    },
  },
  'pdf-page-counter': {
    browser: true, fields: [pdfField(true)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const rows: (string | number)[][] = []; let total = 0;
      for (const f of v.files as File[]) { const d = await loadDoc(f, t); total += d.getPageCount(); rows.push([f.name, d.getPageCount(), sizeKB(f.size)]) }
      return { rows: [[['Total halaman', 'Total pages'], total], [['File', 'Files'], rows.length]], table: { head: ['File', t('Halaman', 'Pages'), t('Ukuran', 'Size')], rows } };
    },
  },
  'pdf-page-dimensions': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const doc = await loadDoc(v.files[0], t), rows = doc.getPages().map((p, i) => { const { width, height } = p.getSize(), r = p.getRotation().angle, cb = p.getCropBox(), mb = p.getMediaBox(); return [i + 1, `${width.toFixed(1)} × ${height.toFixed(1)}`, `${mm(width)} × ${mm(height)}`, `${(width / 72).toFixed(2)} × ${(height / 72).toFixed(2)}`, sizeName(width, height) || '—', width > height ? t('Lanskap', 'Landscape') : width < height ? t('Potret', 'Portrait') : t('Persegi', 'Square'), r + '°', cb.width !== mb.width || cb.height !== mb.height ? t('beda', 'differs') : '—'] });
      const same = new Set(rows.map(r => r[1])).size === 1;
      return { rows: [[['Halaman', 'Pages'], rows.length], [['Ukuran seragam', 'Uniform size'], same ? 'Ya / Yes' : 'Tidak / No']], table: { head: [t('Hal.', 'Page'), 'pt', 'mm', 'inci / in', t('Nama', 'Name'), t('Orientasi', 'Orientation'), t('Putar', 'Rotation'), 'CropBox'], rows } };
    },
  },
  'pdf-fonts': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const doc = await loadDoc(v.files[0], t), s = await scan(doc), seen = new Map<string, (string | number)[]>();
      for (const i of s.items) {
        if (s.nm(i.dict, 'Type') !== 'Font') continue;
        const base = s.nm(i.dict, 'BaseFont'); if (!base) continue;
        let fd = i.dict.lookup(s.PDFName.of('FontDescriptor')); const desc = i.dict.lookup(s.PDFName.of('DescendantFonts')) as any; if (!fd && desc?.lookup) fd = desc.lookup(0)?.lookup?.(s.PDFName.of('FontDescriptor'));
        const embedded = !!fd && ['FontFile', 'FontFile2', 'FontFile3'].some(k => fd.lookup?.(s.PDFName.of(k)));
        seen.set(base, [base.replace(/^[A-Z]{6}\+/, ''), s.nm(i.dict, 'Subtype'), embedded ? t('Ya', 'Yes') : t('Tidak', 'No'), subsetOf(base) ? t('Ya', 'Yes') : t('Tidak', 'No'), s.nm(i.dict, 'Encoding') || '—']);
      }
      if (!seen.size) return { rows: [[['Font', 'Fonts'], 0]], note: ['Tidak ada font (halaman gambar saja).', 'No fonts (image-only pages).'] };
      const rows = [...seen.values()], notEmb = rows.filter(r => r[2] === t('Tidak', 'No')).length;
      return { rows: [[['Font', 'Fonts'], rows.length], [['Tidak tertanam', 'Not embedded'], notEmb]], table: { head: [t('Nama', 'Name'), t('Tipe', 'Type'), t('Tertanam', 'Embedded'), 'Subset', 'Encoding'], rows }, note: notEmb ? ['Font yang tidak tertanam bisa tampil berbeda di komputer lain.', 'Fonts that are not embedded can look different on other computers.'] : undefined };
    },
  },
  'pdf-color-space': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const doc = await loadDoc(v.files[0], t), s = await scan(doc), tally: Record<string, number> = {};
      for (const i of s.items) {
        const cs = i.dict.lookup(s.PDFName.of('ColorSpace')) as any;
        if (i.stream && s.nm(i.dict, 'Subtype') === 'Image') { const k = s.first(i.dict, 'ColorSpace') || 'ImageMask'; tally['image · ' + k] = (tally['image · ' + k] ?? 0) + 1 }
        else if (cs?.entries) for (const [, val] of cs.entries()) { const x = val instanceof s.lib.PDFArray ? val.lookup(0) : doc.context.lookup(val); const k = String(x).replace(/^\//, ''); tally['page · ' + k] = (tally['page · ' + k] ?? 0) + 1 }
      }
      const rows = Object.entries(tally).sort((a, b) => b[1] - a[1]), cmyk = rows.some(r => /CMYK/.test(r[0])), gray = rows.some(r => /Gray/.test(r[0])), spot = rows.some(r => /Separation|DeviceN/.test(r[0]));
      return { rows: [[['CMYK (cetak)', 'CMYK (print)'], cmyk ? 'Ya / Yes' : 'Tidak / No'], [['Abu-abu', 'Grayscale'], gray ? 'Ya / Yes' : 'Tidak / No'], [['Warna spot', 'Spot colors'], spot ? 'Ya / Yes' : 'Tidak / No']], table: rows.length ? { head: [t('Ruang warna', 'Color space'), t('Jumlah', 'Count')], rows } : undefined, note: rows.length ? undefined : ['Tidak ada ruang warna eksplisit; halaman memakai DeviceGray/RGB bawaan.', 'No explicit color spaces; pages use the default DeviceGray/RGB.'] };
    },
  },
  'pdf-images': {
    browser: true, fields: [pdfField(), { id: 'extract', label: ['Ekstrak gambar JPEG', 'Extract JPEG images'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], doc = await loadDoc(f, t), s = await scan(doc), imgs = s.items.filter(i => i.stream && s.nm(i.dict, 'Subtype') === 'Image'), output: { name: string; blob: Blob }[] = [];
      const rows = imgs.map((i, k) => { const filter = s.first(i.dict, 'Filter') || 'raw', w = s.numOf(i.dict, 'Width'), h = s.numOf(i.dict, 'Height'); if (v.extract && filter === 'DCTDecode') output.push({ name: `${stem(f.name)}-img${k + 1}.jpg`, blob: new Blob([i.stream.getContents() as BlobPart], { type: 'image/jpeg' }) }); return [k + 1, `${w} × ${h}`, s.first(i.dict, 'ColorSpace') || '—', filter, sizeKB(i.stream.getContentsSize())] });
      if (!rows.length) return { rows: [[['Gambar', 'Images'], 0]], note: ['Tidak ada gambar tertanam.', 'No embedded images.'] };
      return { output: output.length ? output : undefined, rows: [[['Gambar', 'Images'], rows.length], [['JPEG yang bisa diekstrak', 'Extractable JPEGs'], output.length]], table: { head: ['#', t('Ukuran', 'Size'), t('Ruang warna', 'Color space'), t('Filter', 'Filter'), t('Berat', 'Weight')], rows }, note: rows.length > output.length ? ['Gambar non-JPEG (Flate dsb.) hanya didaftar. Pakai "PDF ke PNG" untuk halamannya.', 'Non-JPEG images (Flate etc.) are only listed. Use "PDF to PNG" for the pages.'] : undefined };
    },
  },
  'pdf-attachments': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const doc = await loadDoc(v.files[0], t), s = await scan(doc), { PDFName, PDFDict, PDFArray, PDFStream, decodePDFRawStream } = s.lib, found: { name: string; bytes: Uint8Array }[] = [];
      const walk = (node: any) => {
        if (!(node instanceof PDFDict)) return;
        const names = node.lookup(PDFName.of('Names')); if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) { const spec = names.lookup(i + 1); if (spec instanceof PDFDict) { const ef = spec.lookup(PDFName.of('EF')); const st = ef instanceof PDFDict ? ef.lookup(PDFName.of('F')) : null; const nm = String(spec.lookup(PDFName.of('UF')) ?? spec.lookup(PDFName.of('F')) ?? names.lookup(i)).replace(/^\(|\)$/g, '') || 'attachment'; if (st instanceof PDFStream) { try { found.push({ name: nm, bytes: decodePDFRawStream(st as any).decode() }) } catch { found.push({ name: nm, bytes: new Uint8Array() }) } } } }
        const kids = node.lookup(PDFName.of('Kids')); if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i));
      };
      const names = doc.catalog.lookup(PDFName.of('Names')); if (names instanceof PDFDict) walk(names.lookup(PDFName.of('EmbeddedFiles')));
      if (!found.length) return { rows: [[['Lampiran', 'Attachments'], 0]], note: ['PDF ini tidak punya file lampiran.', 'This PDF has no file attachments.'] };
      return { output: found.filter(x => x.bytes.length).map(x => ({ name: x.name, blob: new Blob([x.bytes as BlobPart]) })), rows: [[['Lampiran', 'Attachments'], found.length]], table: { head: [t('Nama', 'Name'), t('Ukuran', 'Size')], rows: found.map(x => [x.name, sizeKB(x.bytes.length)]) } };
    },
  },
  'pdf-size-analyzer': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], doc = await loadDoc(f, t), s = await scan(doc), cat: Record<string, number> = {}; let streams = 0;
      for (const i of s.items) {
        if (!i.stream) continue; const sz = i.stream.getContentsSize(), type = s.nm(i.dict, 'Type'), sub = s.nm(i.dict, 'Subtype'); streams += sz;
        const k = sub === 'Image' ? t('Gambar', 'Images') : (i.dict.has(s.PDFName.of('Length1')) || /FontFile|CIDFontType0C|OpenType/.test(sub)) ? t('Font', 'Fonts') : type === 'ObjStm' ? t('Objek terkompresi', 'Object streams') : type === 'Metadata' ? 'Metadata' : type === 'XRef' ? 'XRef' : sub === 'Form' ? t('Form XObject', 'Form XObjects') : t('Konten halaman & lain', 'Page content & other');
        cat[k] = (cat[k] ?? 0) + sz;
      }
      cat[t('Struktur & objek', 'Structure & objects')] = Math.max(0, f.size - streams);
      const rows = Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, sizeKB(n), (n / f.size * 100).toFixed(1) + '%']);
      return { rows: [[['Ukuran file', 'File size'], sizeKB(f.size)], [['Halaman', 'Pages'], doc.getPageCount()], [['Rata-rata per halaman', 'Average per page'], sizeKB(f.size / doc.getPageCount())]], table: { head: [t('Kategori', 'Category'), t('Ukuran', 'Size'), '%'], rows } };
    },
  },
  'pdf-word-counter': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const pages = await textOf(v.files[0], t), all = pages.join('\n'), words = all.match(/[\p{L}\p{N}'’-]+/gu)?.length ?? 0;
      if (!words) return { rows: [[['Kata', 'Words'], 0]], note: ['Tidak ada teks (PDF hasil scan atau gambar).', 'No text found (a scanned or image-only PDF).'] };
      return { rows: [[['Kata', 'Words'], words], [['Karakter', 'Characters'], all.replace(/\n/g, '').length], [['Karakter tanpa spasi', 'Characters without spaces'], all.replace(/\s/g, '').length], [['Halaman', 'Pages'], pages.length], [['Waktu baca (230 wpm)', 'Reading time (230 wpm)'], `${Math.max(1, Math.round(words / 230))} min`]], table: { head: [t('Hal.', 'Page'), t('Kata', 'Words'), t('Karakter', 'Characters')], rows: pages.map((p, i) => [i + 1, p.match(/[\p{L}\p{N}'’-]+/gu)?.length ?? 0, p.length]) } };
    },
  },
  'pdf-compare': {
    browser: true, fields: [pdfField(true, ['Pilih dua PDF (lama lalu baru)', 'Choose two PDFs (old then new)']), range('tol', ['Toleransi warna', 'Color tolerance'], 24, 0, 120), range('dpi', ['Resolusi (DPI)', 'Resolution (DPI)'], 72, 48, 150, 6)],
    run: async (v, t) => {
      const f: File[] = v.files ?? []; if (!f.length) return '';
      if (f.length !== 2) throw new Error(t('Pilih tepat dua PDF.', 'Choose exactly two PDFs.'));
      const k = +v.dpi / 72, grab = async (x: File) => eachPage(x, t, null, k, async c => ({ w: c.width, h: c.height, d: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data })), [A, B] = [await grab(f[0]), await grab(f[1])], n = Math.min(A.length, B.length), rows: (string | number)[][] = [], output: { name: string; blob: Blob }[] = [];
      const [ta, tb] = await Promise.all([textOf(f[0], t), textOf(f[1], t)]);
      for (let p = 0; p < n; p++) {
        const a = A[p], b = B[p], w = Math.max(a.w, b.w), h = Math.max(a.h, b.h), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!, img = x.createImageData(w, h); let changed = 0;
        for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
          const i = (y * w + xx) * 4, ia = (y * a.w + xx) * 4, ib = (y * b.w + xx) * 4, inA = xx < a.w && y < a.h, inB = xx < b.w && y < b.h, ra = inA ? a.d[ia] : 255, ga = inA ? a.d[ia + 1] : 255, ba = inA ? a.d[ia + 2] : 255, rb = inB ? b.d[ib] : 255, gb = inB ? b.d[ib + 1] : 255, bb = inB ? b.d[ib + 2] : 255;
          if (Math.max(Math.abs(ra - rb), Math.abs(ga - gb), Math.abs(ba - bb)) > +v.tol) { changed++; img.data.set([ra + rb > 400 ? 255 : 220, 0, 60, 255], i) } else { const l = (ra + ga + ba) / 3 * .35 + 165; img.data.set([l, l, l, 255], i) }
        }
        const pct = changed / (w * h) * 100, la = new Set(ta[p].split('\n')), lb = new Set(tb[p].split('\n')), added = [...lb].filter(l => l && !la.has(l)).length, removed = [...la].filter(l => l && !lb.has(l)).length;
        rows.push([p + 1, pct.toFixed(2) + '%', added, removed, pct > 0 ? t('Berbeda', 'Different') : t('Sama', 'Same')]);
        if (pct > 0 && output.length < 30) { x.putImageData(img, 0, 0); output.push({ name: `diff-page-${String(p + 1).padStart(3, '0')}.png`, blob: await toBlob(c) }) }
      }
      const diffPages = rows.filter(r => r[4] === t('Berbeda', 'Different')).length;
      return { output: output.length ? output : undefined, rows: [[['Halaman A / B', 'Pages A / B'], `${A.length} / ${B.length}`], [['Halaman berbeda', 'Different pages'], diffPages]], table: { head: [t('Hal.', 'Page'), t('Piksel beda', 'Changed pixels'), t('Baris baru', 'Lines added'), t('Baris hilang', 'Lines removed'), 'Status'], rows }, note: A.length !== B.length ? [`Jumlah halaman beda; hanya ${n} halaman pertama dibandingkan.`, `The page counts differ; only the first ${n} pages were compared.`] : undefined };
    },
  },
  // ---- render and text
  'pdf-to-png': render('image/png', 'png'),
  'pdf-to-images': render('image/png', 'png'),
  'pdf-to-jpg': render('image/jpeg', 'jpg'),
  'pdf-to-webp': render('image/webp', 'webp'),
  'pdf-screenshot': {
    browser: true, fields: [pdfField(), num('page', ['Halaman', 'Page'], 1, 1), range('dpi', ['Resolusi (DPI)', 'Resolution (DPI)'], 200, 72, 400, 8), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], d = await openJs(f, t), n = d.numPages; void d.loadingTask.destroy(); const p = Math.round(+v.page);
      if (!(p >= 1 && p <= n)) throw new Error(t(`Halaman 1–${n}.`, `Page 1–${n}.`));
      const output = await eachPage(f, t, [p - 1], +v.dpi / 72, async c => ({ name: `${stem(f.name)}-p${p}.${v.format === 'jpeg' ? 'jpg' : v.format}`, blob: await toBlob(c, 'image/' + v.format) }));
      return { output, rows: [[['Halaman', 'Page'], `${p} / ${n}`]] };
    },
  },
  'pdf-viewer': {
    browser: true, fields: [pdfField(), { ...pagesField, label: ['Halaman (kosong = 30 pertama)', 'Pages (empty = first 30)'] }, range('zoom', ['Zoom %', 'Zoom %'], 100, 50, 200, 10)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], d = await openJs(f, t), n = d.numPages; void d.loadingTask.destroy();
      const idx = pickPages(v.pages, n, t).slice(0, 30), output = await eachPage(f, t, idx, +v.zoom / 100 * 1.2, async (c, p) => ({ name: `halaman-${p}.png`, blob: await toBlob(c, 'image/jpeg', .85) }));
      return { output: output.map(o => ({ ...o, name: o.name.replace('.png', '.jpg') })), rows: [[['Total halaman', 'Total pages'], n], [['Ditampilkan', 'Shown'], output.length]] };
    },
  },
  'pdf-presentation': {
    browser: true, fields: [pdfField(), { ...pagesField, value: '' }, range('cols', ['Kolom', 'Columns'], 2, 1, 4)],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], d = await openJs(f, t), n = d.numPages; void d.loadingTask.destroy(); const idx = pickPages(v.pages, n, t).slice(0, 40);
      const output = await eachPage(f, t, idx, 1, async (c, p) => ({ name: `slide-${String(p).padStart(2, '0')}.jpg`, blob: await toBlob(c, 'image/jpeg', .85) }));
      return { output, rows: [[['Slide', 'Slides'], output.length]], note: ['Tiap halaman tampil sebagai slide. Unduh ZIP untuk memakainya di aplikasi presentasi.', 'Each page shows as a slide. Download the ZIP to use them in a presentation app.'] };
    },
  },
  'pdf-to-text': {
    browser: true, fields: [pdfField(), { id: 'marks', label: ['Tanda pemisah halaman', 'Page separators'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const pages = await textOf(v.files[0], t), all = pages.join('\n');
      if (!all.trim()) return { text: '', note: ['Tidak ada teks. PDF hasil scan perlu OCR.', 'No text found. A scanned PDF needs OCR.'] };
      return { text: v.marks ? pages.map((p, i) => `--- ${t('Halaman', 'Page')} ${i + 1} ---\n${p}`).join('\n\n') : pages.join('\n\n'), file: 'txt' };
    },
  },
  'pdf-to-html': {
    browser: true, fields: [pdfField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const pages = await textOf(v.files[0], t), esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (!pages.join('').trim()) return { text: '', note: ['Tidak ada teks. PDF hasil scan perlu OCR.', 'No text found. A scanned PDF needs OCR.'] };
      const body = pages.map((p, i) => `<section id="page-${i + 1}">\n<h2>${t('Halaman', 'Page')} ${i + 1}</h2>\n${p.split(/\n{2,}/).map(x => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('\n')}\n</section>`).join('\n');
      const html = `<!doctype html>\n<html lang="${t('id', 'en')}">\n<meta charset="utf-8">\n<title>${esc(stem(v.files[0].name))}</title>\n<body>\n${body}\n</body>\n</html>`;
      return { text: html, file: 'html', note: ['Hanya teks. Tata letak, gambar, dan tabel tidak ikut.', 'Text only. Layout, images and tables are not kept.'] };
    },
  },
};

// ---- documents from text
const docFields = (extra: Field[] = []): Field[] => [{ id: 'size', label: ['Ukuran kertas', 'Paper size'], kind: 'select', value: 'A4', options: pageSizeOptions }, { id: 'font', label: ['Huruf', 'Font'], kind: 'seg', value: 'Helvetica', options: [['Helvetica', 'Sans'], ['TimesRoman', 'Serif'], ['Courier', 'Mono']] }, range('fs', ['Ukuran huruf', 'Font size'], 11, 8, 20), range('margin', ['Margin (pt)', 'Margin (pt)'], 56, 24, 120, 4), { id: 'nums', label: ['Nomor halaman', 'Page numbers'], kind: 'check', value: true }, ...extra];
const make = (name: string, blocks: (v: Record<string, any>) => Awaited<ReturnType<typeof htmlBlocks>>): Spec['run'] => async (v, t) => {
  const b = blocks(v); if (!b.length) return '';
  const r = await layout(b, { size: PAGE_SIZES[v.size], margin: +v.margin, font: v.font, fontSize: +v.fs, lineHeight: 1.35, pageNumbers: v.nums, title: v.title || undefined });
  return { output: [out(name, r.bytes)], rows: [[['Halaman', 'Pages'], r.pages], [['Ukuran file', 'File size'], sizeKB(r.bytes.length)]], note: r.lost ? [`${r.lost} karakter di luar Latin (mis. emoji, huruf non-Latin) diganti "?". Font PDF bawaan hanya mendukung Latin.`, `${r.lost} non-Latin characters (e.g. emoji, other scripts) became "?". Built-in PDF fonts only cover Latin.`] : undefined };
};
specs['text-to-pdf'] = { browser: true, fields: [{ id: 'src', label: ['Teks', 'Text'], kind: 'area' }, text('title', ['Judul dokumen', 'Document title'], ''), ...docFields()], run: make('text.pdf', v => String(v.src).trim() ? String(v.src).replace(/\r/g, '').split(/\n{2,}/).map(p => ({ kind: 'p' as const, text: p.replace(/\n/g, ' ').trim() })).filter(b => b.text) : []), sample: { src: 'Halo LaciKit\n\nParagraf kedua.' }, expect: 'Pages: 1' };
specs['markdown-to-pdf'] = { browser: true, fields: [{ id: 'src', label: ['Markdown', 'Markdown'], kind: 'area', value: '# Judul\n\nIni **dokumen** dari Markdown.\n\n- satu\n- dua\n\n> kutipan\n\n```\nkode\n```' }, text('title', ['Judul dokumen', 'Document title'], ''), ...docFields()], run: make('markdown.pdf', v => markdownBlocks(String(v.src))), sample: { src: '# A\n\ntext' }, expect: 'Pages: 1' };
specs['html-to-pdf'] = { browser: true, fields: [{ id: 'src', label: ['HTML', 'HTML'], kind: 'area', value: '<h1>Judul</h1><p>Paragraf pertama.</p><ul><li>satu</li><li>dua</li></ul>' }, text('title', ['Judul dokumen', 'Document title'], ''), ...docFields()], run: make('html.pdf', v => htmlBlocks(String(v.src))) };
export default specs;
