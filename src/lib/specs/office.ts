import type { Spec, Field, Result, Row, T } from './types.ts';
import { pdfBlob, layout, PAGE_SIZES, pageSizeOptions, stem, sizeKB, type Block } from './_pdf.ts';
import { zipEntries, zipRead } from './files.ts';

// DOCX and PPTX are ZIPs of XML. These converters keep the text, headings, lists and table rows and drop everything else
// (images, fonts, colors, page layout), then lay the text out with the same engine as Text to PDF.
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const runs = (xml: string, tag: 't') => [...xml.matchAll(new RegExp(`<(?:w|a):${tag}(?:\\s[^>]*)?>([^<]*)</(?:w|a):${tag}>|<w:tab/>|<w:br/>|<a:br/>`, 'g'))].map(m => m[1] !== undefined ? decode(m[1]) : m[0].includes('tab') ? '    ' : '\n').join('');
async function entry(zip: Uint8Array, name: string, t: T) { const e = zipEntries(zip, t).find(x => x.name === name); return e ? new TextDecoder().decode(await zipRead(zip, e, t)) : null }

export function docxBlocks(xml: string): Block[] {
  const out: Block[] = [], body = xml.slice(xml.indexOf('<w:body'));
  for (const m of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const chunk = m[0];
    if (chunk.startsWith('<w:tbl>')) { for (const row of chunk.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)) { const cells = [...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c => runs(c[0], 't').replace(/\n+/g, ' ').trim()); if (cells.some(Boolean)) out.push({ kind: 'p', text: cells.join('  |  ') }) } out.push({ kind: 'space', text: '' }); continue }
    const text = runs(chunk, 't').trim(), style = /<w:pStyle w:val="([^"]+)"/.exec(chunk)?.[1] ?? '';
    if (!text) continue;
    if (/^(Title|Heading ?1)$/i.test(style)) out.push({ kind: 'h1', text }); else if (/^Heading ?2$/i.test(style)) out.push({ kind: 'h2', text }); else if (/^Heading ?[3-9]$/i.test(style)) out.push({ kind: 'h3', text });
    else if (chunk.includes('<w:numPr>') || /List/i.test(style)) out.push({ kind: 'li', text }); else out.push({ kind: 'p', text });
  }
  return out;
}
export function pptxBlocks(slides: string[]): Block[] {
  const out: Block[] = [];
  slides.forEach((xml, i) => {
    if (i) out.push({ kind: 'break', text: '' });
    out.push({ kind: 'h3', text: `Slide ${i + 1}` });
    for (const sp of xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
      const title = /<p:ph[^>]*type="(?:title|ctrTitle)"/.test(sp[0]);
      for (const para of sp[0].matchAll(/<a:p>[\s\S]*?<\/a:p>/g)) { const text = runs(para[0], 't').trim(); if (text) out.push({ kind: title ? 'h1' : /<a:buChar|<a:buAutoNum/.test(para[0]) ? 'li' : 'p', text }) }
    }
  });
  return out;
}
const opts: Field[] = [{ id: 'size', label: ['Ukuran kertas', 'Paper size'], kind: 'select' as const, value: 'A4', options: pageSizeOptions }, { id: 'font', label: ['Huruf', 'Font'], kind: 'seg' as const, value: 'Helvetica', options: [['Helvetica', 'Sans'], ['TimesRoman', 'Serif']] as [string, string][] }, { id: 'nums', label: ['Nomor halaman', 'Page numbers'], kind: 'check' as const, value: true }];
async function convert(file: File, t: T, build: (zip: Uint8Array) => Promise<Block[]>, v: Record<string, any>, kind: string): Promise<Result> {
  const zip = new Uint8Array(await file.arrayBuffer());
  let blocks: Block[]; try { blocks = await build(zip) } catch (e) { throw new Error(/ZIP/i.test((e as Error).message) ? t(`Ini bukan file ${kind} yang valid.`, `This is not a valid ${kind} file.`) : (e as Error).message) }
  if (!blocks.length) throw new Error(t('Tidak ada teks yang ditemukan.', 'No text was found.'));
  const r = await layout(blocks, { size: PAGE_SIZES[v.size], margin: 56, font: v.font, fontSize: 11, lineHeight: 1.35, pageNumbers: v.nums, title: stem(file.name) });
  return { output: [{ name: `${stem(file.name)}.pdf`, blob: pdfBlob(r.bytes) }], rows: [[['Halaman', 'Pages'], r.pages], [['Ukuran file', 'File size'], sizeKB(r.bytes.length)]] as Row[], note: [`Hanya teks yang dikonversi; gambar, warna, dan tata letak asli tidak ikut${r.lost ? `, dan ${r.lost} karakter non-Latin menjadi "?"` : ''}.`, `Only the text is converted; images, colors and the original layout are not kept${r.lost ? `, and ${r.lost} non-Latin characters became "?"` : ''}.`] as [string, string] };
}
const specs: Record<string, Spec> = {
  'docx-to-pdf': { browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih file Word (.docx)', 'Choose a Word file (.docx)'], accept: '.docx' }, ...opts], run: async (v, t) => v.files?.length ? convert(v.files[0], t, async z => { const x = await entry(z, 'word/document.xml', t); if (!x) throw new Error(t('Ini bukan file .docx yang valid.', 'This is not a valid .docx file.')); return docxBlocks(x) }, v, 'DOCX') : '' },
  'pptx-to-pdf': { browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih file PowerPoint (.pptx)', 'Choose a PowerPoint file (.pptx)'], accept: '.pptx' }, ...opts], run: async (v, t) => v.files?.length ? convert(v.files[0], t, async z => { const names = zipEntries(z, t).map(e => e.name).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)![0] - +b.match(/\d+/)![0]); if (!names.length) throw new Error(t('Ini bukan file .pptx yang valid.', 'This is not a valid .pptx file.')); return pptxBlocks(await Promise.all(names.map(n => entry(z, n, t).then(x => x ?? '')))) }, v, 'PPTX') : '' },
};
export default specs;
