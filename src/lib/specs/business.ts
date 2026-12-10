import type { Spec, Field, Row, T } from './types.ts';
import { PAGE_SIZES, cleaner, hexColor, pdfBlob, sizeKB } from './_pdf.ts';

// Invoice-style documents rendered as PDF with pdf-lib. Everything stays in the browser: no template server, no upload.
type L = [string, string];
const area = (id: string, label: L, value = ''): Field => ({ id, label, kind: 'area', value });
const text = (id: string, label: L, value = ''): Field => ({ id, label, kind: 'text', value });
const num = (id: string, label: L, value: number, min = 0, max = 100): Field => ({ id, label, kind: 'number', value, min, max });

type Kind = { title: L; no: L; prices: boolean; date2?: L; stamp?: L; party: [L, L]; tax: boolean; items: L; expense?: boolean; negative?: boolean; sample: string };
const KINDS: Record<string, Kind> = {
  'invoice-generator': { title: ['FAKTUR', 'INVOICE'], no: ['No. faktur', 'Invoice no.'], prices: true, date2: ['Jatuh tempo', 'Due date'], party: [['Dari', 'From'], ['Tagihan untuk', 'Bill to']], tax: true, items: ['Barang/jasa', 'Items'], sample: 'Desain logo | 2 | 500000\nHosting tahunan | 1 | 1200000' },
  'receipt-generator': { title: ['KUITANSI', 'RECEIPT'], no: ['No. kuitansi', 'Receipt no.'], prices: true, stamp: ['LUNAS', 'PAID'], party: [['Diterima oleh', 'Received by'], ['Diterima dari', 'Received from']], tax: true, items: ['Rincian pembayaran', 'Payment details'], sample: 'Pembayaran jasa desain | 1 | 1000000' },
  'quote-generator': { title: ['PENAWARAN', 'QUOTE'], no: ['No. penawaran', 'Quote no.'], prices: true, date2: ['Berlaku sampai', 'Valid until'], party: [['Dari', 'From'], ['Untuk', 'Prepared for']], tax: true, items: ['Barang/jasa', 'Items'], sample: 'Pembuatan website | 1 | 7500000\nPerawatan 3 bulan | 3 | 500000' },
  'bill-generator': { title: ['TAGIHAN', 'BILL'], no: ['No. tagihan', 'Bill no.'], prices: true, date2: ['Jatuh tempo', 'Due date'], party: [['Dari', 'From'], ['Kepada', 'To']], tax: true, items: ['Rincian tagihan', 'Charges'], sample: 'Sewa bulan Januari | 1 | 2500000\nListrik | 1 | 350000' },
  'proforma-invoice': { title: ['PROFORMA INVOICE', 'PROFORMA INVOICE'], no: ['No. proforma', 'Proforma no.'], prices: true, date2: ['Berlaku sampai', 'Valid until'], party: [['Penjual', 'Seller'], ['Pembeli', 'Buyer']], tax: true, items: ['Barang', 'Goods'], sample: 'Kursi kantor | 10 | 850000\nMeja kerja | 5 | 1750000' },
  'credit-note': { title: ['NOTA KREDIT', 'CREDIT NOTE'], no: ['No. nota kredit', 'Credit note no.'], prices: true, party: [['Dari', 'From'], ['Untuk', 'To']], tax: true, negative: true, items: ['Barang/jasa yang dikreditkan', 'Credited items'], sample: 'Pengembalian barang rusak | 2 | 150000' },
  'purchase-order': { title: ['PESANAN PEMBELIAN', 'PURCHASE ORDER'], no: ['No. PO', 'PO no.'], prices: true, date2: ['Tanggal kirim', 'Delivery date'], party: [['Pembeli', 'Buyer'], ['Pemasok', 'Supplier']], tax: true, items: ['Barang dipesan', 'Ordered items'], sample: 'Kertas A4 80gr | 20 | 55000\nTinta printer | 4 | 120000' },
  'packing-slip': { title: ['SURAT JALAN', 'PACKING SLIP'], no: ['No. surat jalan', 'Slip no.'], prices: false, date2: ['Tanggal kirim', 'Ship date'], party: [['Pengirim', 'Ship from'], ['Penerima', 'Ship to']], tax: false, items: ['Isi paket (barang | jumlah)', 'Contents (item | quantity)'], sample: 'Kursi kantor | 10\nMeja kerja | 5' },
  'expense-report': { title: ['LAPORAN BIAYA', 'EXPENSE REPORT'], no: ['No. laporan', 'Report no.'], prices: true, expense: true, party: [['Karyawan', 'Employee'], ['Departemen / keperluan', 'Department / purpose']], tax: false, items: ['Biaya (tanggal | kategori | keterangan | jumlah)', 'Expenses (date | category | description | amount)'], sample: '2026-01-05 | Transport | Taksi ke klien | 85000\n2026-01-06 | Makan | Makan siang tim | 240000' },
};
const CURRENCIES = ['IDR', 'USD', 'EUR', 'SGD', 'MYR', 'GBP', 'AUD', 'JPY'];

export function parseItems(src: string, k: Kind, t: T) {
  const rows: { cells: string[]; qty: number; price: number; total: number }[] = [];
  src.split('\n').map(l => l.trim()).filter(Boolean).forEach((line, i) => {
    const parts = line.split(/\s*[|\t;]\s*/);
    const number = (s: string) => { const x = Number(s.replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return x };
    const bad = (what: string) => new Error(t(`Baris ${i + 1}: ${what}. Contoh: ${k.sample.split('\n')[0]}`, `Line ${i + 1}: ${what}. Example: ${k.sample.split('\n')[0]}`));
    if (k.expense) {
      if (parts.length < 4) throw bad(t('butuh 4 kolom', 'needs 4 columns'));
      const amount = number(parts[3]); if (!Number.isFinite(amount)) throw bad(t('jumlah bukan angka', 'amount is not a number'));
      rows.push({ cells: parts.slice(0, 3), qty: 1, price: amount, total: amount });
    } else if (!k.prices) {
      if (parts.length < 2) throw bad(t('butuh nama dan jumlah', 'needs a name and a quantity'));
      const q = number(parts[1]); if (!Number.isFinite(q)) throw bad(t('jumlah bukan angka', 'quantity is not a number'));
      rows.push({ cells: [parts[0]], qty: q, price: 0, total: 0 });
    } else {
      if (parts.length < 3) throw bad(t('butuh nama, jumlah, dan harga', 'needs a name, quantity and price'));
      const q = number(parts[1]), p = number(parts[2]); if (!Number.isFinite(q) || !Number.isFinite(p)) throw bad(t('jumlah atau harga bukan angka', 'quantity or price is not a number'));
      rows.push({ cells: [parts[0]], qty: q, price: p, total: q * p });
    }
  });
  return rows;
}
export function totals(sub: number, discountPct: number, taxPct: number, shipping: number) {
  const discount = sub * discountPct / 100, taxable = sub - discount, tax = taxable * taxPct / 100;
  return { sub, discount, tax, shipping, total: taxable + tax + shipping };
}

function documentSpec(slug: string): Spec {
  const k = KINDS[slug];
  const fields: Field[] = [
    area('from', k.party[0], 'PT Contoh Kreatif\nJl. Merdeka No. 1, Jakarta\nhalo@contoh.id'), area('to', k.party[1], 'Budi Santoso\nJl. Melati No. 5, Bandung'),
    text('number', k.no, slug === 'invoice-generator' ? 'INV-2026-001' : slug === 'receipt-generator' ? 'KW-001' : slug === 'quote-generator' ? 'QT-001' : slug === 'purchase-order' ? 'PO-001' : 'DOC-001'),
    { id: 'date', label: ['Tanggal (kosong = hari ini)', 'Date (empty = today)'], kind: 'date', value: '' }, ...(k.date2 ? [{ id: 'date2', label: k.date2, kind: 'date', value: '' } as Field] : []),
    { id: 'currency', label: ['Mata uang', 'Currency'], kind: 'select', value: 'IDR', options: CURRENCIES.map(c => [c, c] as [string, string]) },
    area('items', k.items, ''),
    ...(k.tax ? [num('discount', ['Diskon %', 'Discount %'], 0), num('tax', ['Pajak/PPN %', 'Tax/VAT %'], 11), num('shipping', ['Ongkos kirim / biaya lain', 'Shipping / other charges'], 0, 0, 1e12)] : []),
    ...(k.expense ? [text('period', ['Periode', 'Period'], '')] : []),
    area('notes', ['Catatan / pembayaran', 'Notes / payment details'], slug === 'invoice-generator' || slug === 'bill-generator' ? 'Transfer ke BCA 123 456 7890 a.n. PT Contoh Kreatif' : ''),
    { id: 'color', label: ['Warna aksen', 'Accent color'], kind: 'color', value: '#174bd6' }, { id: 'size', label: ['Kertas', 'Paper'], kind: 'seg', value: 'A4', options: [['A4', 'A4'], ['Letter', 'Letter']] },
    { id: 'credit', label: ['Tampilkan "dibuat dengan LaciKit"', 'Show "made with LaciKit"'], kind: 'check', value: false },
  ];
  return {
    browser: false, fields,
    run: async (v, t) => {
      if (!String(v.items).trim()) return '';
      const items = parseItems(String(v.items), k, t), lib = await import('pdf-lib'), doc = await lib.PDFDocument.create();
      const font = await doc.embedFont(lib.StandardFonts.Helvetica), bold = await doc.embedFont(lib.StandardFonts.HelveticaBold), c = cleaner(font), cb = cleaner(bold), accent = lib.rgb(...hexColor(v.color));
      const loc = t('id-ID', 'en-US'), money = (n: number) => new Intl.NumberFormat(loc, { style: 'currency', currency: v.currency, maximumFractionDigits: v.currency === 'IDR' || v.currency === 'JPY' ? 0 : 2 }).format(k.negative ? -Math.abs(n) : n);
      const sub = items.reduce((a, r) => a + r.total, 0), T = totals(sub, +v.discount || 0, +v.tax || 0, +v.shipping || 0), qtyTotal = items.reduce((a, r) => a + r.qty, 0);
      const fmtDate = (s: string) => (s ? new Date(s + 'T12:00:00') : new Date()).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
      const [W, H] = PAGE_SIZES[v.size], M = 48, right = W - M;
      let page = doc.addPage([W, H]), y = H - M;
      const text_ = (s: string, x: number, yy: number, size = 10, f = font, color = lib.rgb(.1, .1, .1), align: 'l' | 'r' = 'l') => { const str = (f === bold ? cb : c).fix(s), w = f.widthOfTextAtSize(str, size); page.drawText(str, { x: align === 'r' ? x - w : x, y: yy, size, font: f, color }) };
      const lines = (s: string, max: number, size: number, f = font) => { const out: string[] = []; for (const para of c.fix(s).split('\n')) { let line = ''; for (const w of para.split(' ')) { const test = line ? line + ' ' + w : w; if (f.widthOfTextAtSize(test, size) > max && line) { out.push(line); line = w } else line = test } out.push(line) } return out };
      // header
      text_(t(...k.title), M, y - 22, 26, bold, accent);
      let ry = y - 6; const meta = (l: string, val: string) => { text_(l, right - 120, ry, 9, font, lib.rgb(.45, .45, .45), 'r'); text_(val, right, ry, 10, bold, lib.rgb(.1, .1, .1), 'r'); ry -= 15 };
      meta(t(...k.no), v.number || '—'); meta(t('Tanggal', 'Date'), fmtDate(v.date)); if (k.date2 && v.date2) meta(t(...k.date2), fmtDate(v.date2)); if (k.expense && v.period) meta(t('Periode', 'Period'), v.period);
      y -= 70;
      const party = (label: L, body: string, x: number) => { text_(t(...label).toUpperCase(), x, y, 8, bold, accent); lines(body, (right - M) / 2 - 20, 10).forEach((ln, i) => text_(ln, x, y - 15 - i * 13)) };
      party(k.party[0], v.from, M); party(k.party[1], v.to, M + (right - M) / 2 + 10);
      y -= 15 + Math.max(lines(v.from, 200, 10).length, lines(v.to, 200, 10).length) * 13 + 24;
      // table
      const cols = k.expense ? [{ h: t('Tanggal', 'Date'), x: M + 6, w: 70 }, { h: t('Kategori', 'Category'), x: M + 80, w: 90 }, { h: t('Keterangan', 'Description'), x: M + 176, w: right - M - 176 - 100 }, { h: t('Jumlah', 'Amount'), x: right - 6, w: 90, r: true }]
        : k.prices ? [{ h: t('Deskripsi', 'Description'), x: M + 6, w: right - M - 250 }, { h: t('Jml', 'Qty'), x: right - 190, w: 40, r: true }, { h: t('Harga', 'Price'), x: right - 110, w: 90, r: true }, { h: t('Total', 'Total'), x: right - 6, w: 90, r: true }]
          : [{ h: t('Barang', 'Item'), x: M + 6, w: right - M - 100 }, { h: t('Jumlah', 'Quantity'), x: right - 6, w: 80, r: true }];
      const head = () => { page.drawRectangle({ x: M, y: y - 6, width: right - M, height: 22, color: accent }); cols.forEach(cl => text_(cl.h, cl.x, y, 9, bold, lib.rgb(1, 1, 1), cl.r ? 'r' : 'l')); y -= 24 };
      head();
      items.forEach((r, i) => {
        const cells: string[] = k.expense ? r.cells.concat(money(r.total)) : k.prices ? [r.cells[0], String(r.qty), money(r.price), money(r.total)] : [r.cells[0], String(r.qty)];
        const wrapped = cells.map((s, j) => lines(s, cols[j].w - 6, 10)), h = Math.max(...wrapped.map(w => w.length)) * 13 + 8;
        if (y - h < M + 120) { page = doc.addPage([W, H]); y = H - M; head() }
        if (i % 2) page.drawRectangle({ x: M, y: y - h + 12, width: right - M, height: h, color: lib.rgb(.96, .97, .99) });
        wrapped.forEach((w, j) => w.forEach((ln, n) => text_(ln, cols[j].x, y - n * 13, 10, font, lib.rgb(.1, .1, .1), cols[j].r ? 'r' : 'l')));
        y -= h;
      });
      y -= 6; page.drawLine({ start: { x: M, y: y + 8 }, end: { x: right, y: y + 8 }, thickness: .8, color: lib.rgb(.8, .8, .8) });
      // totals
      if (y < M + 110) { page = doc.addPage([W, H]); y = H - M }
      const line = (l: string, val: string, strong = false) => { text_(l, right - 150, y, strong ? 12 : 10, strong ? bold : font, strong ? accent : lib.rgb(.35, .35, .35), 'r'); text_(val, right, y, strong ? 12 : 10, strong ? bold : font, lib.rgb(.1, .1, .1), 'r'); y -= strong ? 20 : 15 };
      y -= 8;
      if (k.prices && !k.expense) { line(t('Subtotal', 'Subtotal'), money(T.sub)); if (T.discount) line(`${t('Diskon', 'Discount')} (${v.discount}%)`, '-' + money(T.discount)); if (T.tax) line(`${t('Pajak', 'Tax')} (${v.tax}%)`, money(T.tax)); if (T.shipping) line(t('Biaya lain', 'Other charges'), money(T.shipping)); y -= 4; line(t('TOTAL', 'TOTAL'), money(T.total), true) }
      else if (k.expense) line(t('TOTAL BIAYA', 'TOTAL EXPENSES'), money(sub), true);
      else line(t('Total barang', 'Total quantity'), String(qtyTotal), true);
      if (k.stamp) { page.drawRectangle({ x: M, y: y + 2, width: 110, height: 36, borderColor: lib.rgb(.1, .6, .3), borderWidth: 2, rotate: lib.degrees(0) }); text_(t(...k.stamp), M + 55 - bold.widthOfTextAtSize(t(...k.stamp), 18) / 2, y + 13, 18, bold, lib.rgb(.1, .6, .3)) }
      y -= 24;
      if (v.notes?.trim()) { text_(t('CATATAN', 'NOTES'), M, y, 8, bold, accent); lines(v.notes, right - M, 10).forEach((ln, i) => { if (y - 14 - i * 13 > M) text_(ln, M, y - 14 - i * 13) }) }
      if (v.credit) doc.getPages().forEach(p => { const s = t('Dibuat dengan LaciKit', 'Made with LaciKit'); p.drawText(s, { x: (W - font.widthOfTextAtSize(s, 8)) / 2, y: 24, size: 8, font, color: lib.rgb(.6, .6, .6) }) });
      doc.setTitle(`${t(...k.title)} ${v.number}`.trim()); doc.setProducer('LaciKit'); doc.setCreator('LaciKit');
      const bytes = await doc.save(), lost = c.lost() + cb.lost();
      const rows: Row[] = k.expense ? [[['Total biaya', 'Total expenses'], money(sub)]] : k.prices ? [['Subtotal', money(T.sub)], ...(T.discount ? [[['Diskon', 'Discount'], money(T.discount)] as Row] : []), ...(T.tax ? [[['Pajak', 'Tax'], money(T.tax)] as Row] : []), ['Total', money(T.total)]] : [[['Total barang', 'Total quantity'], qtyTotal]];
      rows.push([['Halaman', 'Pages'], doc.getPageCount()], [['Ukuran file', 'File size'], sizeKB(bytes.length)]);
      return { output: [{ name: `${slug.replace('-generator', '')}-${String(v.number || 'doc').replace(/[^\w-]+/g, '_')}.pdf`, blob: pdfBlob(bytes) }], rows, note: lost ? [`${lost} karakter non-Latin diganti "?" (font PDF bawaan hanya Latin).`, `${lost} non-Latin characters became "?" (built-in PDF fonts are Latin only).`] : ['Dokumen dibuat di browser ini. Tidak ada data yang dikirim.', 'The document was generated in this browser. No data was sent anywhere.'] };
    },
    sample: { items: k.sample, number: 'TEST-1', date: '2026-03-15', date2: '2026-04-15', tax: 11 },
    expect: k.expense ? '325,000' : k.prices ? (slug === 'credit-note' ? '-IDR' : slug === 'purchase-order' ? '1,580,000' : /\d/) : 'Total quantity: 15',
  };
}
const specs: Record<string, Spec> = Object.fromEntries(Object.keys(KINDS).map(s => [s, documentSpec(s)]));
export default specs;
