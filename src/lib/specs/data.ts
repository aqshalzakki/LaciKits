import type { Spec, T, Field } from './types.ts';
import { parseCsv } from './web.ts';
import { toSchema } from '../json-views.ts';

const csvField: Field = { id: 'csv', label: ['CSV', 'CSV'], kind: 'area' };
const delimField: Field = { id: 'delim', label: ['Pemisah input', 'Input delimiter'], kind: 'seg', value: '', options: [['', 'Auto'], [',', ','], [';', ';'], ['\t', 'Tab'], ['|', '|']] };
const sample = 'nama,kota,umur,gaji\nAndi,Bandung,29,8500000\nSari,Jakarta,34,12000000\nBudi,Bandung,,7000000\nSari,Jakarta,34,12000000\nDewi,Surabaya,41,15000000';
function cell(x: unknown, d: string) { const s = x == null ? '' : String(x); return s.includes(d) || /["\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s }
const write = (rows: (string | number)[][], d = ',') => rows.map(r => r.map(c => cell(c, d)).join(d)).join('\n');
function table(v: Record<string, any>, t: T) {
  const { rows, delimiter } = parseCsv(v.csv ?? '', v.delim ?? '');
  if (!rows.length) throw new Error(t('Tempel data CSV.', 'Paste CSV data.'));
  const width = Math.max(...rows.map(r => r.length));
  const head = rows[0].map((h, i) => h.trim() || `col${i + 1}`);
  while (head.length < width) head.push(`col${head.length + 1}`);
  return { head, body: rows.slice(1).map(r => head.map((_, i) => r[i] ?? '')), delimiter };
}
const colIndex = (head: string[], name: string, t: T) => { const want = String(name).trim(); let i = head.findIndex(h => h === want); if (i < 0) i = head.findIndex(h => h.toLowerCase() === want.toLowerCase()); if (i < 0 && /^\d+$/.test(want)) i = +want - 1; if (i < 0 || i >= head.length) throw new Error(t(`Kolom tidak ada: ${want}. Kolom: ${head.join(', ')}`, `No such column: ${want}. Columns: ${head.join(', ')}`)); return i };
const isNum = (s: string) => s.trim() !== '' && Number.isFinite(Number(s.replace(/,(?=\d{3}\b)/g, '')));
const toNum = (s: string) => Number(String(s).replace(/,(?=\d{3}\b)/g, ''));
function typeOf(values: string[]) {
  const filled = values.filter(x => x.trim() !== '');
  if (!filled.length) return 'empty';
  if (filled.every(x => /^-?\d+$/.test(x.trim()))) return 'integer';
  if (filled.every(isNum)) return 'number';
  if (filled.every(x => /^(true|false|ya|tidak|yes|no)$/i.test(x.trim()))) return 'boolean';
  if (filled.every(x => !Number.isNaN(Date.parse(x)) && /\d{4}|\d{1,2}[/-]\d{1,2}/.test(x))) return 'date';
  return 'text';
}
const compare = (a: string, b: string) => isNum(a) && isNum(b) ? toNum(a) - toNum(b) : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const show = (head: string[], body: string[][]) => ({ table: { head, rows: body.slice(0, 1000) }, text: write([head, ...body]), file: 'csv' });

// JSON Schema (draft-07 core subset): type, enum, const, properties, required, additionalProperties, items,
// min/max(Length|Items|imum), exclusive bounds, pattern, format (email, date, date-time, uri, uuid), anyOf/oneOf/allOf/not.
function validate(value: any, schema: any, path: string, errs: string[], root: any) {
  if (schema === true || schema === undefined) return;
  if (schema === false) { errs.push(`${path}: not allowed`); return }
  if (schema.$ref) { const target = String(schema.$ref).replace(/^#\/?/, '').split('/').filter(Boolean).reduce((o: any, k: string) => o?.[decodeURIComponent(k)], root); return validate(value, target, path, errs, root) }
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (schema.type) {
    const types = [].concat(schema.type);
    const ok = types.some((tp: string) => tp === type || (tp === 'integer' && Number.isInteger(value)) || (tp === 'number' && type === 'number'));
    if (!ok) { errs.push(`${path}: expected ${types.join('|')}, got ${type}`); return }
  }
  if (schema.enum && !schema.enum.some((e: any) => JSON.stringify(e) === JSON.stringify(value))) errs.push(`${path}: must be one of ${JSON.stringify(schema.enum)}`);
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) errs.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  if (type === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${path}: must be ≥ ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${path}: must be ≤ ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) errs.push(`${path}: must be > ${schema.exclusiveMinimum}`);
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) errs.push(`${path}: must be < ${schema.exclusiveMaximum}`);
    if (schema.multipleOf && Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf)) > 1e-9) errs.push(`${path}: must be a multiple of ${schema.multipleOf}`);
  }
  if (type === 'string') {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) errs.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errs.push(`${path}: does not match ${schema.pattern}`);
    const formats: Record<string, RegExp> = { email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, date: /^\d{4}-\d{2}-\d{2}$/, 'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/, uri: /^[a-z][\w+.-]*:\S+$/i, uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, ipv4: /^(\d{1,3}\.){3}\d{1,3}$/ };
    if (schema.format && formats[schema.format] && !formats[schema.format].test(value)) errs.push(`${path}: not a valid ${schema.format}`);
  }
  if (type === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) errs.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errs.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.uniqueItems && new Set(value.map((x: any) => JSON.stringify(x))).size !== value.length) errs.push(`${path}: items must be unique`);
    if (schema.items) value.forEach((x: any, i: number) => validate(x, Array.isArray(schema.items) ? schema.items[i] : schema.items, `${path}[${i}]`, errs, root));
  }
  if (type === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) errs.push(`${path}: missing required "${k}"`);
    for (const [k, x] of Object.entries(value)) {
      if (schema.properties?.[k] !== undefined) validate(x, schema.properties[k], `${path}.${k}`, errs, root);
      else if (schema.additionalProperties === false) errs.push(`${path}: unexpected property "${k}"`);
      else if (typeof schema.additionalProperties === 'object') validate(x, schema.additionalProperties, `${path}.${k}`, errs, root);
    }
  }
  for (const s of schema.allOf ?? []) validate(value, s, path, errs, root);
  if (schema.anyOf && !schema.anyOf.some((s: any) => { const e: string[] = []; validate(value, s, path, e, root); return !e.length })) errs.push(`${path}: matches none of anyOf`);
  if (schema.oneOf && schema.oneOf.filter((s: any) => { const e: string[] = []; validate(value, s, path, e, root); return !e.length }).length !== 1) errs.push(`${path}: must match exactly one of oneOf`);
  if (schema.not) { const e: string[] = []; validate(value, schema.not, path, e, root); if (!e.length) errs.push(`${path}: must not match "not"`) }
}
const palette = ['#174bd6', '#e11d48', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];
const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function chart(kind: string, labels: string[], series: [string, number[]][], title: string) {
  const W = 720, H = 400, L = 64, R = 20, Tp = 40, B = 70, w = W - L - R, h = H - Tp - B;
  const all = series.flatMap(s => s[1]).filter(Number.isFinite);
  const max = Math.max(0, ...all), min = Math.min(0, ...all), span = max - min || 1;
  const y = (v: number) => Tp + h - (v - min) / span * h;
  const ticks = Array.from({ length: 5 }, (_, i) => min + span * i / 4);
  let body = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${+v.toPrecision(4)}</text>`).join('');
  if (kind === 'pie') {
    const vals = series[0][1].map(v => Math.max(0, v || 0)), total = vals.reduce((a, b) => a + b, 0) || 1;
    let a = -Math.PI / 2;
    body = vals.map((v, i) => { const a2 = a + v / total * Math.PI * 2, large = a2 - a > Math.PI ? 1 : 0, cx = 260, cy = 210, r = 150; const p = `M${cx} ${cy}L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}A${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a2)} ${cy + r * Math.sin(a2)}Z`; a = a2; return `<path d="${p}" fill="${palette[i % palette.length]}" stroke="#fff"/><rect x="460" y="${60 + i * 22}" width="12" height="12" fill="${palette[i % palette.length]}"/><text x="480" y="${71 + i * 22}" font-size="12">${escXml(labels[i] ?? '')} (${(v / total * 100).toFixed(1)}%)</text>` }).join('');
  } else {
    const slot = w / Math.max(1, labels.length);
    series.forEach(([, vals], si) => {
      if (kind === 'line') body += `<polyline fill="none" stroke="${palette[si % palette.length]}" stroke-width="2.5" points="${vals.map((v, i) => `${L + slot * (i + .5)},${y(v || 0)}`).join(' ')}"/>` + vals.map((v, i) => `<circle cx="${L + slot * (i + .5)}" cy="${y(v || 0)}" r="3.5" fill="${palette[si % palette.length]}"/>`).join('');
      else { const bw = slot * .8 / series.length; body += vals.map((v, i) => `<rect x="${L + slot * (i + .1) + bw * si}" y="${Math.min(y(v || 0), y(0))}" width="${bw}" height="${Math.abs(y(v || 0) - y(0))}" fill="${palette[si % palette.length]}" rx="2"/>`).join('') }
    });
    const every = Math.ceil(labels.length / 16);
    body += labels.map((l, i) => i % every ? '' : `<text x="${L + slot * (i + .5)}" y="${H - B + 16}" font-size="11" text-anchor="end" transform="rotate(-35 ${L + slot * (i + .5)} ${H - B + 16})" fill="#374151">${escXml(l.slice(0, 18))}</text>`).join('');
    body += series.map(([name], i) => `<rect x="${L + i * 140}" y="${H - 18}" width="12" height="12" fill="${palette[i % palette.length]}"/><text x="${L + 18 + i * 140}" y="${H - 8}" font-size="12">${escXml(name.slice(0, 16))}</text>`).join('');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui,sans-serif"><rect width="${W}" height="${H}" fill="#fff"/><text x="${L}" y="24" font-size="15" font-weight="700">${escXml(title)}</text>${body}</svg>`;
}

const specs: Record<string, Spec> = {
  'csv-studio': {
    fields: [csvField, delimField, { id: 'q', label: ['Cari', 'Search'], kind: 'text' }, { id: 'sort', label: ['Urutkan kolom', 'Sort by column'], kind: 'text' }, { id: 'desc', label: ['Menurun', 'Descending'], kind: 'check' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      let rows = v.q ? body.filter(r => r.some(c => c.toLowerCase().includes(String(v.q).toLowerCase()))) : body;
      if (v.sort) { const i = colIndex(head, v.sort, t); rows = [...rows].sort((a, b) => compare(a[i], b[i]) * (v.desc ? -1 : 1)) }
      return { rows: [[['Baris', 'Rows'], rows.length + (rows.length !== body.length ? ` / ${body.length}` : '')], [['Kolom', 'Columns'], head.length], [['Tipe kolom', 'Column types'], head.map((h, i) => `${h}: ${typeOf(body.map(r => r[i]))}`).join(', ')]], ...show(head, rows) };
    },
    sample: { csv: sample, sort: 'umur', desc: true }, expect: 'Dewi\tSurabaya\t41',
  },
  'csv-analyzer': {
    fields: [csvField, delimField],
    run: (v, t) => {
      const { head, body } = table(v, t);
      const rows = head.map((h, i) => {
        const vals = body.map(r => r[i]), filled = vals.filter(x => x.trim() !== ''), nums = filled.filter(isNum).map(toNum), tp = typeOf(vals);
        const mean = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
        return [h, tp, filled.length, vals.length - filled.length, new Set(filled).size, nums.length ? Math.min(...nums) : filled.sort(compare)[0] ?? '', nums.length ? Math.max(...nums) : filled.sort(compare).at(-1) ?? '', Number.isFinite(mean) ? +mean.toFixed(4) : ''];
      });
      return { rows: [[['Baris data', 'Data rows'], body.length], [['Kolom', 'Columns'], head.length], [['Sel kosong', 'Empty cells'], body.flat().filter(x => !x.trim()).length], [['Baris duplikat', 'Duplicate rows'], body.length - new Set(body.map(r => JSON.stringify(r))).size]], table: { head: ['Column', 'Type', 'Filled', 'Empty', 'Unique', 'Min', 'Max', 'Mean'], rows } };
    },
    sample: { csv: sample }, expect: 'umur\tinteger\t4\t1',
  },
  'csv-cleaner': {
    fields: [csvField, delimField, { id: 'trim', label: ['Rapikan spasi sel', 'Trim cells'], kind: 'check', value: true }, { id: 'empty', label: ['Hapus baris kosong', 'Drop empty rows'], kind: 'check', value: true }, { id: 'emptyCols', label: ['Hapus kolom kosong', 'Drop empty columns'], kind: 'check', value: true },
      { id: 'dedupe', label: ['Hapus baris duplikat', 'Remove duplicate rows'], kind: 'check', value: true }, { id: 'headers', label: ['Header snake_case', 'snake_case headers'], kind: 'check' }, { id: 'spaces', label: ['Satukan spasi ganda', 'Collapse inner spaces'], kind: 'check', value: true }],
    run: (v, t) => {
      let { head, body } = table(v, t);
      const before = body.length;
      if (v.trim) body = body.map(r => r.map(c => c.trim()));
      if (v.spaces) body = body.map(r => r.map(c => c.replace(/\s{2,}/g, ' ')));
      if (v.empty) body = body.filter(r => r.some(c => c.trim()));
      if (v.dedupe) { const seen = new Set<string>(); body = body.filter(r => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true }) }
      if (v.emptyCols) { const keep = head.map((_, i) => body.some(r => r[i]?.trim())); head = head.filter((_, i) => keep[i]); body = body.map(r => r.filter((_, i) => keep[i])) }
      if (v.headers) head = head.map(h => h.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
      return { ...show(head, body), note: [`${before - body.length} baris dihapus.`, `${before - body.length} rows removed.`] };
    },
    sample: { csv: 'Nama Lengkap , Kota\n Andi  Saputra ,Bandung\n,\nAndi Saputra,Bandung', headers: true }, expect: 'nama_lengkap,kota\nAndi Saputra,Bandung',
  },
  'csv-chart': {
    fields: [csvField, delimField, { id: 'kind', label: ['Jenis grafik', 'Chart type'], kind: 'seg', value: 'bar', options: [['bar', ['Batang', 'Bar']], ['line', ['Garis', 'Line']], ['pie', ['Pai', 'Pie']]] },
      { id: 'label', label: ['Kolom label (kosong = pertama)', 'Label column (empty = first)'], kind: 'text' }, { id: 'values', label: ['Kolom nilai (koma; kosong = semua angka)', 'Value columns (comma; empty = all numeric)'], kind: 'text' }, { id: 'title', label: ['Judul', 'Title'], kind: 'text' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      const li = v.label ? colIndex(head, v.label, t) : 0;
      const vi = v.values ? String(v.values).split(',').map(s => colIndex(head, s, t)) : head.map((_, i) => i).filter(i => i !== li && body.some(r => isNum(r[i])) && body.every(r => !r[i].trim() || isNum(r[i])));
      if (!vi.length) throw new Error(t('Tidak ada kolom angka.', 'No numeric columns.'));
      const svg = chart(v.kind, body.map(r => r[li]), (v.kind === 'pie' ? vi.slice(0, 1) : vi).map(i => [head[i], body.map(r => isNum(r[i]) ? toNum(r[i]) : NaN)]), v.title || head[vi[0]]);
      return { svg, file: 'svg' };
    },
    sample: { csv: 'bulan,penjualan,biaya\nJan,120,80\nFeb,150,90\nMar,90,70', kind: 'bar' }, expect: '<svg',
  },
  'csv-duplicates': {
    fields: [csvField, delimField, { id: 'keys', label: ['Kolom kunci (koma; kosong = seluruh baris)', 'Key columns (comma; empty = whole row)'], kind: 'text' }, { id: 'show', label: ['Tampilkan', 'Show'], kind: 'seg', value: 'dupes', options: [['dupes', ['Duplikat', 'Duplicates']], ['unique', ['Tanpa duplikat', 'Deduplicated']]] }, { id: 'ci', label: ['Abaikan huruf besar', 'Ignore case'], kind: 'check' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      const idx = v.keys ? String(v.keys).split(',').map(s => colIndex(head, s, t)) : head.map((_, i) => i);
      const key = (r: string[]) => idx.map(i => v.ci ? r[i].trim().toLowerCase() : r[i].trim()).join('\u0000');
      const count = new Map<string, number>(); body.forEach(r => count.set(key(r), (count.get(key(r)) ?? 0) + 1));
      const seen = new Set<string>();
      const rows = v.show === 'unique' ? body.filter(r => { const k = key(r); if (seen.has(k)) return false; seen.add(k); return true }) : body.filter(r => count.get(key(r))! > 1);
      return { ...show(head, rows), note: [`${[...count.values()].filter(c => c > 1).length} kelompok duplikat, ${body.length - count.size} baris berlebih.`, `${[...count.values()].filter(c => c > 1).length} duplicate groups, ${body.length - count.size} extra rows.`] };
    },
    sample: { csv: sample, keys: 'nama' }, expect: 'Sari,Jakarta,34,12000000\nSari,Jakarta,34,12000000',
  },
  'csv-missing': {
    fields: [csvField, delimField, { id: 'fill', label: ['Isi sel kosong dengan', 'Fill empty cells with'], kind: 'select', value: 'none', options: [['none', ['Jangan isi (laporan saja)', 'Do not fill (report only)']], ['text', ['Teks tetap', 'Fixed text']], ['mean', ['Rata-rata kolom', 'Column mean']], ['median', ['Median kolom', 'Column median']], ['prev', ['Nilai di atasnya', 'Value above']], ['drop', ['Hapus baris', 'Drop the row']]] }, { id: 'text', label: ['Teks pengisi', 'Fill text'], kind: 'text', value: 'N/A', when: ['fill', ['text']] }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      const missing = head.map((_, i) => body.filter(r => !r[i].trim()).length);
      let out = body.map(r => [...r]);
      if (v.fill === 'drop') out = out.filter(r => r.every(c => c.trim()));
      else if (v.fill !== 'none') head.forEach((_, i) => {
        const nums = body.map(r => r[i]).filter(isNum).map(toNum).sort((a, b) => a - b);
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length, median = nums.length ? (nums[(nums.length - 1) >> 1] + nums[nums.length >> 1]) / 2 : NaN;
        out.forEach((r, j) => { if (!r[i].trim()) r[i] = v.fill === 'text' ? v.text : v.fill === 'prev' ? (out[j - 1]?.[i] ?? '') : String(+((v.fill === 'mean' ? mean : median) || 0).toFixed(4)) });
      });
      return { rows: [[['Sel kosong', 'Empty cells'], missing.reduce((a, b) => a + b, 0)], [['Baris tidak lengkap', 'Incomplete rows'], body.filter(r => r.some(c => !c.trim())).length], [['Per kolom', 'Per column'], head.map((h, i) => `${h}: ${missing[i]}`).join(', ')]], ...(v.fill === 'none' ? { table: { head: ['#', ...head], rows: body.map((r, i) => [i + 2, ...r]).filter(r => r.some(c => c === '')) } } : show(head, out)) };
    },
    sample: { csv: sample, fill: 'mean' }, expect: 'Budi,Bandung,34.5,7000000',
  },
  'csv-split-column': {
    fields: [csvField, delimField, { id: 'col', label: ['Kolom', 'Column'], kind: 'text', value: '' }, { id: 'sep', label: ['Pisahkan dengan', 'Split on'], kind: 'text', value: ' ' }, { id: 'names', label: ['Nama kolom baru (koma)', 'New column names (comma)'], kind: 'text' }, { id: 'keep', label: ['Simpan kolom asli', 'Keep original column'], kind: 'check' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      if (!v.col) return { note: ['Tulis nama kolom yang dipecah.', 'Enter the column to split.'] };
      const i = colIndex(head, v.col, t), sep = v.sep === '' ? ' ' : v.sep;
      const parts = body.map(r => r[i].split(sep).map(s => s.trim()));
      const given = String(v.names).split(',').map(s => s.trim()).filter(Boolean);
      // Named columns cap the split; leftover pieces stay together in the last one.
      const n = given.length || Math.max(1, ...parts.map(p => p.length));
      const names = Array.from({ length: n }, (_, k) => given[k] ?? `${head[i]}_${k + 1}`);
      const newHead = [...head.slice(0, i + (v.keep ? 1 : 0)), ...names, ...head.slice(i + 1)];
      const newBody = body.map((r, j) => [...r.slice(0, i + (v.keep ? 1 : 0)), ...names.map((_, k) => k === n - 1 ? parts[j].slice(k).join(sep) : parts[j][k] ?? ''), ...r.slice(i + 1)]);
      return show(newHead, newBody);
    },
    sample: { csv: 'nama,kota\nAndi Saputra,Bandung\nSari Dewi Lestari,Jakarta', col: 'nama', names: 'depan,belakang' }, expect: 'depan,belakang,kota\nAndi,Saputra,Bandung\nSari,Dewi Lestari,Jakarta',
  },
  'csv-merge-columns': {
    fields: [csvField, delimField, { id: 'cols', label: ['Kolom digabung (koma, urut)', 'Columns to merge (comma, in order)'], kind: 'text', value: '' }, { id: 'sep', label: ['Penghubung', 'Joiner'], kind: 'text', value: ' ' }, { id: 'name', label: ['Nama kolom baru', 'New column name'], kind: 'text', value: 'gabungan' }, { id: 'keep', label: ['Simpan kolom asli', 'Keep original columns'], kind: 'check' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      if (!v.cols) return { note: ['Tulis kolom yang digabung.', 'Enter the columns to merge.'] };
      const idx = String(v.cols).split(',').map(s => colIndex(head, s, t));
      const keep = head.map((_, i) => v.keep || !idx.includes(i));
      const at = Math.min(...idx);
      const merged = body.map(r => idx.map(i => r[i]).filter(x => x.trim()).join(v.sep));
      const h2: string[] = [], b2 = body.map(() => [] as string[]);
      head.forEach((h, i) => { if (i === at) { h2.push(v.name || 'merged'); b2.forEach((r, j) => r.push(merged[j])) } if (keep[i]) { h2.push(h); b2.forEach((r, j) => r.push(body[j][i])) } });
      return show(h2, b2);
    },
    sample: { csv: 'depan,belakang,kota\nAndi,Saputra,Bandung', cols: 'depan,belakang', name: 'nama' }, expect: 'nama,kota\nAndi Saputra,Bandung',
  },
  'csv-sort-filter': {
    fields: [csvField, delimField, { id: 'sort', label: ['Urutkan menurut', 'Sort by'], kind: 'text' }, { id: 'desc', label: ['Menurun', 'Descending'], kind: 'check' },
      { id: 'filter', label: ['Filter (mis. umur >= 30; kota = Bandung)', 'Filter (e.g. age >= 30; city = Bandung)'], kind: 'text' }, { id: 'cols', label: ['Tampilkan kolom (koma; kosong = semua)', 'Show columns (comma; empty = all)'], kind: 'text' }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      let rows = body;
      for (const cond of String(v.filter).split(/;|\band\b|\bdan\b/i).map(s => s.trim()).filter(Boolean)) {
        const m = cond.match(/^(.+?)\s*(>=|<=|!=|=|>|<|~|contains|berisi|startsWith)\s*(.*)$/i);
        if (!m) throw new Error(t(`Filter tidak dipahami: ${cond}`, `Cannot read filter: ${cond}`));
        const i = colIndex(head, m[1], t), op = m[2].toLowerCase(), want = m[3].trim().replace(/^["']|["']$/g, '');
        rows = rows.filter(r => { const x = r[i], c = compare(x, want); return op === '=' ? (isNum(x) && isNum(want) ? c === 0 : x.toLowerCase() === want.toLowerCase()) : op === '!=' ? x.toLowerCase() !== want.toLowerCase() : op === '>' ? c > 0 : op === '<' ? c < 0 : op === '>=' ? c >= 0 : op === '<=' ? c <= 0 : op === 'startswith' ? x.toLowerCase().startsWith(want.toLowerCase()) : x.toLowerCase().includes(want.toLowerCase()) });
      }
      if (v.sort) { const i = colIndex(head, v.sort, t); rows = [...rows].sort((a, b) => compare(a[i], b[i]) * (v.desc ? -1 : 1)) }
      const keep = v.cols ? String(v.cols).split(',').map(s => colIndex(head, s, t)) : head.map((_, i) => i);
      return { ...show(keep.map(i => head[i]), rows.map(r => keep.map(i => r[i]))), note: [`${rows.length} dari ${body.length} baris`, `${rows.length} of ${body.length} rows`] };
    },
    sample: { csv: sample, filter: 'kota = Bandung', sort: 'gaji', cols: 'nama,gaji' }, expect: 'nama,gaji\nBudi,7000000\nAndi,8500000',
  },
  'csv-to-json': {
    fields: [csvField, delimField, { id: 'shape', label: ['Bentuk', 'Shape'], kind: 'seg', value: 'objects', options: [['objects', ['Array objek', 'Array of objects']], ['arrays', ['Array baris', 'Array of rows']], ['keyed', ['Objek per kolom pertama', 'Keyed by first column']]] }, { id: 'types', label: ['Ubah angka & boolean', 'Convert numbers & booleans'], kind: 'check', value: true }],
    run: (v, t) => {
      const { head, body } = table(v, t);
      const conv = (s: string) => !v.types ? s : /^-?\d+(\.\d+)?$/.test(s.trim()) && !/^-?0\d/.test(s.trim()) ? Number(s) : /^(true|false)$/i.test(s.trim()) ? s.trim().toLowerCase() === 'true' : s === '' ? null : s;
      const data = v.shape === 'arrays' ? [head, ...body.map(r => r.map(conv))] : v.shape === 'keyed' ? Object.fromEntries(body.map(r => [r[0], Object.fromEntries(head.slice(1).map((h, i) => [h, conv(r[i + 1])]))])) : body.map(r => Object.fromEntries(head.map((h, i) => [h, conv(r[i])])));
      return { text: JSON.stringify(data, null, 2), file: 'json' };
    },
    sample: { csv: 'id,nama,aktif\n1,Andi,true' }, expect: '"id": 1,\n    "nama": "Andi",\n    "aktif": true',
  },
  'json-to-csv': {
    fields: [{ id: 'json', label: ['JSON (array objek)', 'JSON (array of objects)'], kind: 'area' }, { id: 'delim', label: ['Pemisah', 'Delimiter'], kind: 'seg', value: ',', options: [[',', ','], [';', ';'], ['\t', 'Tab']] }, { id: 'flat', label: ['Ratakan objek bersarang (a.b)', 'Flatten nested objects (a.b)'], kind: 'check', value: true }],
    run: (v, t) => {
      let data; try { data = JSON.parse(v.json) } catch { throw new Error(t('JSON tidak valid.', 'Invalid JSON.')) }
      const list = Array.isArray(data) ? data : [data];
      const flat = (o: any, p = '', out: Record<string, unknown> = {}) => { for (const [k, x] of Object.entries(o ?? {})) { const key = p ? p + '.' + k : k; if (v.flat && x && typeof x === 'object' && !Array.isArray(x)) flat(x, key, out); else out[key] = x && typeof x === 'object' ? JSON.stringify(x) : x } return out };
      const rows: Record<string, unknown>[] = list.map(r => r && typeof r === 'object' && !Array.isArray(r) ? flat(r) : { value: r });
      const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
      return { text: write([cols, ...rows.map(r => cols.map(c => r[c] as string ?? ''))], v.delim), file: 'csv' };
    },
    sample: { json: '[{"id":1,"user":{"name":"Laci"},"tags":["a","b"]}]' }, expect: 'id,user.name,tags\n1,Laci,"[""a"",""b""]"',
  },
  'tsv-to-csv': { fields: [{ id: 'csv', label: ['TSV', 'TSV'], kind: 'area' }], run: v => ({ text: write(parseCsv(v.csv, '\t').rows), file: 'csv' }), sample: { csv: 'a\tb, c\n1\t2' }, expect: 'a,"b, c"\n1,2' },
  'csv-to-tsv': { fields: [csvField, delimField], run: v => ({ text: write(parseCsv(v.csv, v.delim).rows, '\t'), file: 'tsv' }), sample: { csv: 'a,"b, c"\n1,2' }, expect: 'a\tb, c\n1\t2' },
  'csv-delimiter-converter': {
    fields: [csvField, delimField, { id: 'to', label: ['Pemisah output', 'Output delimiter'], kind: 'seg', value: ';', options: [[',', ','], [';', ';'], ['\t', 'Tab'], ['|', '|']] }, { id: 'decimal', label: ['Ubah desimal titik → koma', 'Decimal point → comma'], kind: 'check' }],
    run: v => { let rows = parseCsv(v.csv, v.delim).rows; if (v.decimal) rows = rows.map(r => r.map(c => /^-?\d+\.\d+$/.test(c) ? c.replace('.', ',') : c)); return { text: write(rows, v.to), file: v.to === '\t' ? 'tsv' : 'csv' } },
    sample: { csv: 'a,b\n1.5,2', to: ';', decimal: true }, expect: 'a;b\n1,5;2',
  },
  'csv-validator': {
    fields: [csvField, delimField, { id: 'header', label: ['Baris pertama header', 'First row is a header'], kind: 'check', value: true }],
    run: (v, t) => {
      const s = String(v.csv);
      if (!s.trim()) return '';
      const issues: (string | number)[][] = [];
      if ((s.match(/"/g) ?? []).length % 2) issues.push(['—', t('Tanda kutip tidak berpasangan.', 'Unbalanced quotes.')]);
      const { rows, delimiter } = parseCsv(s, v.delim);
      const width = rows[0]?.length ?? 0;
      rows.forEach((r, i) => { if (r.length !== width) issues.push([i + 1, t(`${r.length} kolom, seharusnya ${width}`, `${r.length} columns, expected ${width}`)]) });
      if (v.header && rows[0]) { const h = rows[0].map(x => x.trim()); h.forEach((x, i) => { if (!x) issues.push([1, t(`Header kolom ${i + 1} kosong`, `Header ${i + 1} is empty`)]); if (h.indexOf(x) !== i && x) issues.push([1, t(`Header ganda: ${x}`, `Duplicate header: ${x}`)]) }) }
      rows.forEach((r, i) => r.forEach((c, j) => { if (c !== c.trim()) issues.push([i + 1, t(`Spasi di tepi sel kolom ${j + 1}`, `Leading/trailing space in column ${j + 1}`)]) }));
      return { rows: [['Status', issues.length ? t(`${issues.length} masalah`, `${issues.length} issues`) : t('CSV valid ✓', 'Valid CSV ✓')], [['Baris', 'Rows'], rows.length], [['Kolom', 'Columns'], width], [['Pemisah', 'Delimiter'], delimiter === '\t' ? 'Tab' : delimiter]], table: issues.length ? { head: [t('Baris', 'Row'), t('Masalah', 'Issue')], rows: issues.slice(0, 500) } : undefined };
    },
    sample: { csv: 'a,b\n1,2,3\n4,5' }, expect: '3 columns, expected 2',
  },
  'csv-formatter': {
    fields: [csvField, delimField, { id: 'align', label: ['Format', 'Format'], kind: 'seg', value: 'csv', options: [['csv', ['CSV rapi', 'Clean CSV']], ['aligned', ['Kolom sejajar', 'Aligned columns']], ['markdown', ['Tabel Markdown', 'Markdown table']]] }, { id: 'quote', label: ['Kutip semua sel', 'Quote every cell'], kind: 'check', when: ['align', ['csv']] }],
    run: (v, t) => {
      const { rows } = parseCsv(v.csv, v.delim);
      if (!rows.length) return '';
      const width = Math.max(...rows.map(r => r.length)), norm = rows.map(r => Array.from({ length: width }, (_, i) => (r[i] ?? '').trim()));
      if (v.align === 'csv') return { text: v.quote ? norm.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n') : write(norm), file: 'csv' };
      const w = Array.from({ length: width }, (_, i) => Math.max(3, ...norm.map(r => [...r[i]].length)));
      const pad = (s: string, i: number) => s + ' '.repeat(w[i] - [...s].length);
      if (v.align === 'markdown') return { text: [norm[0], w.map(n => '-'.repeat(n)), ...norm.slice(1)].map((r, k) => '| ' + r.map((c, i) => k === 1 ? c : pad(c.replace(/\|/g, '\\|'), i)).join(' | ') + ' |').join('\n'), file: 'md' };
      return { text: norm.map(r => r.map(pad).join('  ').trimEnd()).join('\n') };
    },
    sample: { csv: 'nama,kota\nAndi,Bandung', align: 'markdown' }, expect: '| nama | kota    |\n| ---- | ------- |\n| Andi | Bandung |',
  },
  'json-schema': {
    fields: [{ id: 'json', label: ['Data JSON', 'JSON data'], kind: 'area' }, { id: 'schema', label: ['JSON Schema (kosong = buat dari data)', 'JSON Schema (empty = generate from data)'], kind: 'area' }],
    run: (v, t) => {
      let data; try { data = JSON.parse(v.json) } catch (e) { throw new Error(t('Data JSON tidak valid: ', 'Invalid JSON data: ') + (e as Error).message) }
      if (!String(v.schema).trim()) return { text: toSchema(data), file: 'json', note: ['Schema dibuat dari data. Tempel schema untuk memvalidasi.', 'Schema generated from the data. Paste a schema to validate.'] };
      let schema; try { schema = JSON.parse(v.schema) } catch (e) { throw new Error(t('Schema tidak valid: ', 'Invalid schema: ') + (e as Error).message) }
      const errs: string[] = [];
      validate(data, schema, '$', errs, schema);
      return { rows: [['Status', errs.length ? t(`${errs.length} galat`, `${errs.length} errors`) : t('Valid ✓', 'Valid ✓')]], text: errs.join('\n') || undefined };
    },
    sample: { json: '{"name":"Laci","age":-1,"email":"bukan-email"}', schema: '{"type":"object","required":["name","id"],"properties":{"name":{"type":"string"},"age":{"type":"integer","minimum":0},"email":{"type":"string","format":"email"}}}' }, expect: '$: missing required "id"',
  },
};
export default specs;
