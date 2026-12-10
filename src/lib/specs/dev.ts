import type { Spec, Row } from './types.ts';

const area = (id = 'text', label: [string, string] = ['Input', 'Input']) => ({ id, label, kind: 'area' as const });
const dir = (encode: [string, string] = ['Enkode', 'Encode'], decode: [string, string] = ['Dekode', 'Decode']) =>
  ({ id: 'dir', label: ['Arah', 'Direction'] as [string, string], kind: 'seg' as const, value: 'enc', options: [['enc', encode], ['dec', decode]] as [string, [string, string]][] });
const utf8 = (s: string) => new TextEncoder().encode(s);
const fromUtf8 = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b);
function bytesFrom(text: string, base: number, t: (a: string, b: string) => string) {
  const width = base === 2 ? 8 : base === 8 ? 3 : 2;
  const clean = text.replace(/0x|0b|0o|\\x/gi, ' ').trim();
  const parts = /[\s,]/.test(clean) ? clean.split(/[\s,]+/) : clean.match(new RegExp(`.{1,${width}}`, 'g')) ?? [];
  const bytes = parts.filter(Boolean).map(p => { const n = parseInt(p, base); if (Number.isNaN(n) || n > 255) throw new Error(t(`Nilai tidak valid: ${p}`, `Invalid value: ${p}`)); return n });
  try { return fromUtf8(Uint8Array.from(bytes)) } catch { throw new Error(t('Bukan teks UTF-8 yang valid.', 'Not valid UTF-8 text.')) }
}
const byteTool = (base: number, width: number, sample: string): Spec => ({
  fields: [area(), dir(), { id: 'sep', label: ['Pemisah', 'Separator'], kind: 'seg', value: ' ', options: [[' ', ['Spasi', 'Space']], ['', ['Tanpa', 'None']], [',', ',']] }],
  run: (v, t) => v.dir === 'enc' ? [...utf8(v.text)].map(b => b.toString(base).padStart(width, '0')).join(v.sep) : bytesFrom(v.text, base, t),
  sample: { text: sample }, expect: [...utf8(sample)].map(b => b.toString(base).padStart(width, '0')).join(' '),
});
const morseTable: Record<string, string> = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.', '$': '...-..-', '@': '.--.-.' };
const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes: Uint8Array) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += b32[(value >>> (bits - 5)) & 31]; bits -= 5 } }
  if (bits) out += b32[(value << (5 - bits)) & 31];
  return out + '='.repeat((8 - out.length % 8) % 8);
}
export function unbase32(s: string) {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) { const i = b32.indexOf(c); if (i < 0) throw new Error(c); value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 } }
  return Uint8Array.from(out);
}
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', ' ': '&nbsp;', '©': '&copy;', '®': '&reg;', '™': '&trade;', '€': '&euro;', '£': '&pound;', '¥': '&yen;', '—': '&mdash;', '–': '&ndash;', '…': '&hellip;', '°': '&deg;', '×': '&times;', '÷': '&divide;', '«': '&laquo;', '»': '&raquo;' };
const named: Record<string, string> = Object.fromEntries(Object.entries(entities).map(([c, e]) => [e.slice(1, -1), c]));
const decodeEntities = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : named[e] ?? m);
function flatten(value: any, prefix: string, sep: string, out: Record<string, any>, arrays: boolean) {
  if (value && typeof value === 'object' && (arrays || !Array.isArray(value)) && Object.keys(value).length) {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? prefix + (Array.isArray(value) && sep === '.' ? `[${k}]` : sep + k) : (Array.isArray(value) ? `[${k}]` : k), sep, out, arrays);
  } else out[prefix] = value;
  return out;
}
function unflatten(obj: Record<string, any>, sep: string) {
  const root: any = {};
  for (const [path, value] of Object.entries(obj)) {
    const keys = path.replace(/\[(\d+)\]/g, sep + '$1').split(sep).filter(k => k !== '');
    let node = root;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) node[k] = value;
      else node = node[k] ??= /^\d+$/.test(keys[i + 1]) ? [] : {};
    });
  }
  return root;
}
const parseJson = (s: string, t: (a: string, b: string) => string) => { try { return JSON.parse(s) } catch (e) { throw new Error(t('JSON tidak valid: ', 'Invalid JSON: ') + (e as Error).message) } };
// JSONPath subset: $, .key, ['key'], [n], [*], .*, ..key, [a,b], [start:end], [?(@.key op value)].
export function jsonPath(root: any, path: string): any[] {
  let nodes = [root];
  const tokens = path.trim().replace(/^\$/, '').match(/\.\.[\w$-]+|\.\.\*|\.[\w$-]+|\.\*|\[[^\]]*\]/g) ?? [];
  const all = (v: any): any[] => v && typeof v === 'object' ? [v, ...Object.values(v).flatMap(all)] : [v];
  for (const tok of tokens) {
    const next: any[] = [];
    for (const n of nodes) {
      if (tok.startsWith('..')) { const k = tok.slice(2); for (const d of all(n)) if (d && typeof d === 'object') { if (k === '*') next.push(...Object.values(d)); else if (k in d) next.push(d[k]) } continue }
      if (n == null || typeof n !== 'object') continue;
      if (tok === '.*' || tok === '[*]') { next.push(...Object.values(n)); continue }
      if (tok[0] === '.') { if (tok.slice(1) in n) next.push(n[tok.slice(1)]); continue }
      const inner = tok.slice(1, -1).trim();
      const filter = inner.match(/^\?\(@\.?([\w$.-]*)\s*(==|!=|>=|<=|>|<)?\s*(.*)\)$/);
      if (filter) {
        const [, key, op, raw] = filter;
        const want = raw ? (/^['"]/.test(raw) ? raw.slice(1, -1) : Number(raw)) : undefined;
        for (const item of Object.values(n)) {
          const got = key ? key.split('.').reduce((o: any, k) => o?.[k], item) : item;
          const ok = !op ? got !== undefined : op === '==' ? got == want : op === '!=' ? got != want : op === '>' ? got > want! : op === '<' ? got < want! : op === '>=' ? got >= want! : got <= want!;
          if (ok) next.push(item);
        }
        continue;
      }
      const slice = inner.match(/^(-?\d*):(-?\d*)$/);
      if (slice && Array.isArray(n)) { next.push(...n.slice(slice[1] ? +slice[1] : 0, slice[2] ? +slice[2] : undefined)); continue }
      for (const part of inner.split(',')) {
        const k = part.trim().replace(/^['"]|['"]$/g, '');
        const idx = /^-?\d+$/.test(k) && Array.isArray(n) ? (+k < 0 ? n.length + +k : +k) : k;
        if (idx in n) next.push(n[idx as any]);
      }
    }
    nodes = next;
  }
  return nodes;
}
function tsType(value: any, name: string, out: string[], seen: Map<string, string>): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    const types = [...new Set(value.map((v, i) => tsType(v, name.replace(/s$/, '') || name + 'Item', out, seen)))];
    return types.length ? (types.length === 1 ? types[0] : `(${types.join(' | ')})`) + '[]' : 'unknown[]';
  }
  if (typeof value === 'object') {
    const body = Object.entries(value).map(([k, v]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${tsType(v, k[0].toUpperCase() + k.slice(1).replace(/[^\w]/g, ''), out, seen)};`).join('\n');
    const key = body;
    if (seen.has(key)) return seen.get(key)!;
    let type = name || 'Root';
    while (out.some(o => o.startsWith(`export interface ${type} `))) type += '_';
    seen.set(key, type);
    out.push(`export interface ${type} {\n${body}\n}`);
    return type;
  }
  return typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
}
const regexFlags = { id: 'flags', label: ['Flag', 'Flags'] as [string, string], kind: 'text' as const, value: 'g' };
const makeRegex = (p: string, f: string, t: (a: string, b: string) => string) => { try { return new RegExp(p, f) } catch (e) { throw new Error(t('Regex tidak valid: ', 'Invalid regex: ') + (e as Error).message) } };
const library: [string, string, string, string][] = [
  ['Email', 'Email', '^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$', 'laci@example.com'],
  ['URL', 'URL', '^https?:\\/\\/[\\w.-]+(?:\\.[\\w.-]+)+[\\w\\-._~:/?#[\\]@!$&\'()*+,;=%]*$', 'https://example.com/a?b=1'],
  ['Nomor HP Indonesia', 'Indonesian mobile', '^(\\+62|62|0)8[1-9][0-9]{6,10}$', '081234567890'],
  ['Telepon internasional (E.164)', 'International phone (E.164)', '^\\+[1-9]\\d{6,14}$', '+6281234567890'],
  ['Alamat IPv4', 'IPv4 address', '^((25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1?\\d?\\d)$', '192.168.1.1'],
  ['Alamat IPv6', 'IPv6 address', '^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(([0-9a-fA-F]{1,4}:){0,7}[0-9a-fA-F]{0,4})?::(([0-9a-fA-F]{1,4}:){0,7}[0-9a-fA-F]{0,4})?)$', '2001:db8::1'],
  ['Tanggal ISO', 'ISO date', '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$', '2026-12-09'],
  ['Jam 24 jam', '24-hour time', '^([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d)?$', '23:59'],
  ['Warna hex', 'Hex color', '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$', '#174bd6'],
  ['UUID', 'UUID', '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$', '123e4567-e89b-42d3-a456-426614174000'],
  ['Slug', 'Slug', '^[a-z0-9]+(?:-[a-z0-9]+)*$', 'editor-foto'],
  ['Username', 'Username', '^[a-zA-Z0-9_]{3,16}$', 'laci_kit'],
  ['Sandi kuat', 'Strong password', '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{12,}$', 'Laci-Kit-2026!'],
  ['Kode pos Indonesia', 'Indonesian postal code', '^[1-9]\\d{4}$', '40115'],
  ['NIK (16 digit)', 'Indonesian ID (NIK)', '^\\d{16}$', '3273012345678901'],
  ['Kartu kredit', 'Credit card', '^(?:4\\d{12}(?:\\d{3})?|5[1-5]\\d{14}|3[47]\\d{13}|6(?:011|5\\d{2})\\d{12})$', '4111111111111111'],
  ['Versi semver', 'Semantic version', '^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-[\\da-zA-Z-]+(?:\\.[\\da-zA-Z-]+)*)?(?:\\+[\\da-zA-Z-]+(?:\\.[\\da-zA-Z-]+)*)?$', '1.4.0-beta.2'],
  ['Tag HTML', 'HTML tag', '<\\/?([a-z][a-z0-9]*)\\b[^>]*>', '<div class="x">'],
  ['Spasi berlebih', 'Repeated spaces', ' {2,}', 'a  b'],
  ['Angka desimal', 'Decimal number', '^-?\\d+(?:[.,]\\d+)?$', '-12.5'],
  ['Hashtag', 'Hashtag', '#[\\p{L}\\p{N}_]+', '#laci'],
  ['MAC address', 'MAC address', '^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$', '00:1A:2B:3C:4D:5E'],
];

const specs: Record<string, Spec> = {
  'regex-tester': {
    fields: [{ id: 'pattern', label: ['Pola', 'Pattern'], kind: 'text', value: '' }, regexFlags, area('text', ['Teks uji', 'Test text']), { id: 'replace', label: ['Ganti dengan (opsional)', 'Replace with (optional)'], kind: 'text' }],
    run: (v, t) => {
      if (!v.pattern) return { note: ['Tulis pola regex.', 'Type a regex pattern.'] };
      const flags = String(v.flags).includes('g') ? v.flags : v.flags + 'g';
      const re = makeRegex(v.pattern, flags, t);
      const matches = [...String(v.text).matchAll(re)].slice(0, 500);
      const rows = matches.map((m, i) => [i + 1, m.index, m[0], m.slice(1).map((g, j) => `$${j + 1}=${g ?? ''}`).join(' ') + (m.groups ? ' ' + Object.entries(m.groups).map(([k, g]) => `${k}=${g}`).join(' ') : '')]);
      return { rows: [[['Kecocokan', 'Matches'], matches.length]], table: { head: ['#', 'Index', 'Match', 'Groups'], rows }, text: v.replace ? String(v.text).replace(re, v.replace) : undefined };
    },
    sample: { pattern: '(\\w+)@(\\w+)\\.com', flags: 'g', text: 'ani@mail.com, budi@kerja.com' }, expect: 'Matches: 2',
  },
  'regex-library': {
    fields: [{ id: 'name', label: ['Pola', 'Pattern'], kind: 'select', value: 0, options: library.map((l, i) => [i, [l[0], l[1]]]) }, area('text', ['Teks uji', 'Test text'])],
    run: (v, t) => {
      const [, , pattern, example] = library[+v.name];
      const re = new RegExp(pattern, 'u');
      const tests = (v.text || example).split('\n');
      return { rows: [[['Regex', 'Regex'], pattern], [['Contoh', 'Example'], example]], table: { head: ['Input', 'Match'], rows: tests.map((s: string) => [s, re.test(s) ? '✓' : '✗']) } };
    },
    sample: { name: 0, text: 'laci@example.com\nbukan email' }, expect: 'laci@example.com\t✓',
  },
  'regex-escape': { fields: [area()], run: v => String(v.text).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&'), sample: { text: 'harga (Rp) 1.000+?' }, expect: 'harga \\(Rp\\) 1\\.000\\+\\?' },
  'regex-splitter': {
    fields: [area(), { id: 'pattern', label: ['Pisah dengan regex', 'Split on regex'], kind: 'text', value: '[,;]\\s*' }, { id: 'trim', label: ['Rapikan & buang kosong', 'Trim and drop empty'], kind: 'check', value: true }],
    run: (v, t) => { let parts = String(v.text).split(makeRegex(v.pattern, 'u', t)); if (v.trim) parts = parts.map(p => p.trim()).filter(Boolean); return { text: parts.join('\n'), note: [`${parts.length} bagian`, `${parts.length} parts`] } },
    sample: { text: 'apel, jeruk; mangga,  pisang' }, expect: 'apel\njeruk\nmangga\npisang',
  },
  'regex-match-extractor': {
    fields: [area(), { id: 'pattern', label: ['Pola', 'Pattern'], kind: 'text', value: '\\d+' }, regexFlags, { id: 'group', label: ['Ambil grup (0 = semua)', 'Capture group (0 = whole)'], kind: 'number', value: 0 }, { id: 'unique', label: ['Hanya unik', 'Unique only'], kind: 'check' }],
    run: (v, t) => { let list = [...String(v.text).matchAll(makeRegex(v.pattern, String(v.flags).includes('g') ? v.flags : v.flags + 'g', t))].map(m => m[+v.group || 0] ?? ''); if (v.unique) list = [...new Set(list)]; return { text: list.join('\n'), note: [`${list.length} hasil`, `${list.length} results`] } },
    sample: { text: 'Order 12, 7 dan 12', pattern: '\\d+', unique: true }, expect: '12\n7',
  },
  'html-entities': {
    fields: [area(), dir(), { id: 'all', label: ['Semua non-ASCII jadi &#...;', 'All non-ASCII as &#...;'], kind: 'check' }],
    run: v => v.dir === 'dec' ? decodeEntities(v.text) : String(v.text).replace(/[&<>"']/g, c => entities[c]).replace(/[^\x00-\x7f]/gu, c => v.all ? `&#${c.codePointAt(0)};` : (entities[c] ?? c)),
    sample: { text: '<a href="x">Tom & Jerry © 2026</a>' }, expect: '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry &copy; 2026&lt;/a&gt;',
  },
  'html-decode': { fields: [area()], run: v => decodeEntities(v.text), sample: { text: '&lt;b&gt;Hai&lt;/b&gt; &amp; &#128512; &copy;' }, expect: '<b>Hai</b> & 😀 ©' },
  'hex-encoder': byteTool(16, 2, 'Halo'),
  'hex-decoder': { fields: [area()], run: (v, t) => bytesFrom(v.text, 16, t), sample: { text: '48 61 6c 6f' }, expect: 'Halo' },
  'binary-converter': byteTool(2, 8, 'Hi'),
  'octal-converter': byteTool(8, 3, 'Hi'),
  'ascii-converter': {
    fields: [area(), dir(['Teks → kode', 'Text → codes'], ['Kode → teks', 'Codes → text'])],
    run: (v, t) => v.dir === 'enc' ? [...String(v.text)].map(c => c.codePointAt(0)).join(' ') : String(v.text).trim().split(/[\s,]+/).filter(Boolean).map(n => { const c = Number(n); if (!Number.isInteger(c) || c < 0 || c > 0x10ffff) throw new Error(t(`Kode tidak valid: ${n}`, `Invalid code: ${n}`)); return String.fromCodePoint(c) }).join(''),
    sample: { text: 'ABC' }, expect: '65 66 67',
  },
  'unicode-converter': {
    fields: [area(), { id: 'style', label: ['Format', 'Format'], kind: 'select', value: 'js', options: [['js', '\\uXXXX (JS)'], ['es6', '\\u{X} (ES6)'], ['css', '\\X (CSS)'], ['html', '&#xX; (HTML)'], ['u', 'U+XXXX'], ['py', '\\UXXXXXXXX (Python)']] }, dir()],
    run: v => {
      if (v.dir === 'dec') return String(v.text).replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})|\\U([\da-f]{8})|&#x([\da-f]+);|U\+([\da-f]{4,6})|\\([\da-f]{1,6})\s?/gi, (_m, a, b, c, d, e, f) => String.fromCodePoint(parseInt(a ?? b ?? c ?? d ?? e ?? f, 16)))
        .replace(/(\\u[\da-f]{4})+/gi, m => JSON.parse('"' + m + '"'));
      return [...String(v.text)].map(c => {
        const cp = c.codePointAt(0)!, hex = cp.toString(16).toUpperCase();
        if (v.style === 'js') return c.split('').map(u => '\\u' + u.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');
        return v.style === 'es6' ? `\\u{${hex}}` : v.style === 'css' ? `\\${hex} ` : v.style === 'html' ? `&#x${hex};` : v.style === 'py' ? '\\U' + hex.padStart(8, '0') : 'U+' + hex.padStart(4, '0') + ' ';
      }).join('').trim();
    },
    sample: { text: 'Hé😀' }, expect: '\\u0048\\u00E9\\uD83D\\uDE00',
  },
  'code-point-converter': {
    fields: [area(), dir(['Teks → code point', 'Text → code points'], ['Code point → teks', 'Code points → text'])],
    run: (v, t) => v.dir === 'enc' ? [...String(v.text)].map(c => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(' ')
      : String(v.text).trim().split(/[\s,]+/).filter(Boolean).map(s => { const n = parseInt(s.replace(/^U\+|^0x/i, ''), /^U\+|^0x|[a-f]/i.test(s) ? 16 : 10); if (!(n >= 0 && n <= 0x10ffff)) throw new Error(t(`Tidak valid: ${s}`, `Invalid: ${s}`)); return String.fromCodePoint(n) }).join(''),
    sample: { text: 'A€' }, expect: 'U+0041 U+20AC',
  },
  'base32-encoder': {
    fields: [area(), dir()],
    run: (v, t) => { if (v.dir === 'enc') return base32(utf8(v.text)); try { return fromUtf8(unbase32(v.text)) } catch { throw new Error(t('Base32 tidak valid.', 'Invalid Base32.')) } },
    sample: { text: 'Halo' }, expect: 'JBQWY3Y=',
  },
  rot13: {
    fields: [area(), { id: 'n', label: ['Geser', 'Shift'], kind: 'number', value: 13 }],
    run: v => { const n = ((Math.round(+v.n) % 26) + 26) % 26; return String(v.text).replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + n) % 26 + b) }) },
    sample: { text: 'Halo Dunia' }, expect: 'Unyb Qhavn',
  },
  'morse-code': {
    fields: [area(), dir(['Teks → Morse', 'Text → Morse'], ['Morse → teks', 'Morse → text'])],
    run: v => {
      if (v.dir === 'enc') return String(v.text).toUpperCase().split(/\s+/).filter(Boolean).map(w => [...w].map(c => morseTable[c] ?? '').filter(Boolean).join(' ')).join(' / ');
      const back = Object.fromEntries(Object.entries(morseTable).map(([k, m]) => [m, k]));
      return String(v.text).trim().split(/\s*[/|]\s*|\s{3,}/).map(w => w.split(/\s+/).map(c => back[c.replace(/[•·]/g, '.').replace(/[–—_]/g, '-')] ?? '').join('')).join(' ');
    },
    sample: { text: 'SOS help' }, expect: '... --- ... / .... . .-.. .--.',
  },
  'unicode-inspector': {
    fields: [area()],
    run: v => {
      const chars = [...String(v.text)].slice(0, 2000);
      const cat = (c: string) => /\p{Lu}/u.test(c) ? 'Lu' : /\p{Ll}/u.test(c) ? 'Ll' : /\p{L}/u.test(c) ? 'L' : /\p{N}/u.test(c) ? 'N' : /\p{P}/u.test(c) ? 'P' : /\p{S}/u.test(c) ? 'S' : /\p{Z}/u.test(c) ? 'Z' : /\p{M}/u.test(c) ? 'M' : /\p{C}/u.test(c) ? 'C' : '?';
      return { table: { head: ['Char', 'Code point', 'Dec', 'UTF-8', 'UTF-16', 'Category'], rows: chars.map(c => [/\p{C}|\p{Z}/u.test(c) ? '·' : c, 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'), c.codePointAt(0)!, [...utf8(c)].map(b => b.toString(16).padStart(2, '0')).join(' '), c.split('').map(u => u.charCodeAt(0).toString(16).padStart(4, '0')).join(' '), cat(c)]) },
        rows: [[['Karakter', 'Characters'], chars.length], [['Unit UTF-16', 'UTF-16 units'], String(v.text).length], [['Byte UTF-8', 'UTF-8 bytes'], utf8(v.text).length]] };
    },
    sample: { text: 'Aé😀' }, expect: 'U+1F600',
  },
  'json-flatten': {
    fields: [area('json', ['JSON', 'JSON']), { id: 'sep', label: ['Pemisah', 'Separator'], kind: 'seg', value: '.', options: [['.', '.'], ['/', '/'], ['_', '_']] }, { id: 'arrays', label: ['Ratakan array', 'Flatten arrays'], kind: 'check', value: true }],
    run: (v, t) => ({ text: JSON.stringify(flatten(parseJson(v.json, t), '', v.sep, {}, v.arrays), null, 2), file: 'json' }),
    sample: { json: '{"user":{"name":"Laci","tags":["a","b"]}}' }, expect: '"user.tags[1]": "b"',
  },
  'json-unflatten': {
    fields: [area('json', ['JSON datar', 'Flat JSON']), { id: 'sep', label: ['Pemisah', 'Separator'], kind: 'seg', value: '.', options: [['.', '.'], ['/', '/'], ['_', '_']] }],
    run: (v, t) => ({ text: JSON.stringify(unflatten(parseJson(v.json, t), v.sep), null, 2), file: 'json' }),
    sample: { json: '{"user.name":"Laci","user.tags[0]":"a"}' }, expect: '"tags": [\n      "a"',
  },
  'json-escape': { fields: [area()], run: v => JSON.stringify(String(v.text)).slice(1, -1), sample: { text: 'baris "satu"\nbaris\tdua' }, expect: 'baris \\"satu\\"\\nbaris\\tdua' },
  'json-unescape': {
    fields: [area()],
    run: (v, t) => { const s = String(v.text).trim(); try { return JSON.parse(/^".*"$/s.test(s) ? s : '"' + s.replace(/(?<!\\)"/g, '\\"') + '"') } catch { throw new Error(t('Escape tidak valid.', 'Invalid escape sequence.')) } },
    sample: { text: 'baris \\"satu\\"\\nbaris dua' }, expect: 'baris "satu"\nbaris dua',
  },
  'json-path': {
    fields: [area('json', ['JSON', 'JSON']), { id: 'path', label: ['Ekspresi JSONPath', 'JSONPath expression'], kind: 'text', value: '$..name' }],
    run: (v, t) => { const r = jsonPath(parseJson(v.json, t), v.path); return { text: JSON.stringify(r, null, 2), note: [`${r.length} hasil`, `${r.length} results`], file: 'json' } },
    sample: { json: '{"store":{"book":[{"title":"A","price":8},{"title":"B","price":12}]}}', path: '$.store.book[?(@.price > 10)].title' }, expect: '"B"',
  },
  'json-to-typescript': {
    fields: [area('json', ['JSON', 'JSON']), { id: 'name', label: ['Nama tipe', 'Type name'], kind: 'text', value: 'Root' }],
    run: (v, t) => { const out: string[] = []; const root = tsType(parseJson(v.json, t), v.name || 'Root', out, new Map()); if (!out.length) out.push(`export type ${v.name || 'Root'} = ${root};`); return { text: out.join('\n\n'), file: 'ts' } },
    sample: { json: '{"id":1,"name":"Laci","tags":["a"],"owner":{"email":"x@y.z"}}' }, expect: 'export interface Root {\n  id: number;',
  },
  'yaml-json': {
    fields: [area('src', ['YAML atau JSON', 'YAML or JSON']), dir(['YAML → JSON', 'YAML → JSON'], ['JSON → YAML', 'JSON → YAML']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: 2, options: [[2, '2'], [4, '4']] }],
    run: async (v, t) => {
      const YAML = await import('yaml');
      try {
        if (v.dir === 'enc') return { text: JSON.stringify(YAML.parse(v.src), null, +v.indent), file: 'json' };
        return { text: YAML.stringify(JSON.parse(v.src), { indent: +v.indent }), file: 'yaml' };
      } catch (e) { throw new Error((v.dir === 'enc' ? 'YAML: ' : 'JSON: ') + (e as Error).message.split('\n')[0]) }
    },
    sample: { src: 'nama: LaciKit\nalat:\n  - qr\n  - pdf\nlokal: true' }, expect: '"nama": "LaciKit"',
  },
  'yaml-formatter': {
    fields: [area('src', ['YAML', 'YAML']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: 2, options: [[2, '2'], [4, '4']] }, { id: 'sort', label: ['Urutkan kunci', 'Sort keys'], kind: 'check' }],
    run: async v => {
      const YAML = await import('yaml');
      const docs = YAML.parseAllDocuments(v.src);
      const bad = docs.flatMap(d => d.errors);
      if (bad.length) throw new Error('YAML: ' + bad[0].message.split('\n')[0]);
      // Sorting rebuilds each document from data, so comments are dropped only when sorting.
      return { text: docs.map(d => v.sort ? YAML.stringify(d.toJS(), { indent: +v.indent, sortMapEntries: true }) : d.toString({ indent: +v.indent })).join('---\n'), file: 'yaml' };
    },
    sample: { src: 'b:   2\na:\n    - x\n    - y' }, expect: 'a:\n  - x',
  },
  'number-base-converter': {
    fields: [{ id: 'value', label: ['Angka', 'Number'], kind: 'text', value: '255' }, { id: 'from', label: ['Dari basis', 'From base'], kind: 'select', value: 10, options: [[2, '2 (bin)'], [8, '8 (oct)'], [10, '10 (dec)'], [16, '16 (hex)'], [32, '32'], [36, '36']] }],
    run: (v, t) => {
      const s = String(v.value).trim().toLowerCase().replace(/^0[xbo]/, '').replace(/[_\s]/g, '');
      const digits = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, +v.from);
      const neg = s.startsWith('-');
      const body = neg ? s.slice(1) : s;
      if (!body || [...body].some(c => !digits.includes(c))) throw new Error(t('Digit tidak valid untuk basis ini.', 'Invalid digit for this base.'));
      const n = [...body].reduce((acc, c) => acc * BigInt(+v.from) + BigInt(digits.indexOf(c)), 0n) * (neg ? -1n : 1n);
      return { rows: [[['Biner (2)', 'Binary (2)'], n.toString(2)], [['Oktal (8)', 'Octal (8)'], n.toString(8)], [['Desimal (10)', 'Decimal (10)'], n.toString(10)], [['Heksadesimal (16)', 'Hexadecimal (16)'], n.toString(16).toUpperCase()], ['Base 32', n.toString(32)], ['Base 36', n.toString(36)]] };
    },
    sample: { value: 'ff', from: 16 }, expect: 'Decimal (10): 255',
  },
  'mime-lookup': {
    fields: [{ id: 'q', label: ['Ekstensi atau tipe MIME', 'Extension or MIME type'], kind: 'text', value: 'pdf' }],
    run: v => {
      const q = String(v.q).trim().toLowerCase().replace(/^\./, '');
      const rows = mimes.filter(([ext, type]) => !q || ext === q || type === q || ext.includes(q) || type.includes(q)).slice(0, 60);
      return { table: { head: ['Extension', 'MIME type', 'Description'], rows: rows.map(([e, m, d]) => ['.' + e, m, d]) } };
    },
    sample: { q: 'webp' }, expect: 'image/webp',
  },
};
const mimes: [string, string, string][] = [
  ['html', 'text/html', 'HTML'], ['css', 'text/css', 'CSS'], ['js', 'text/javascript', 'JavaScript'], ['mjs', 'text/javascript', 'JavaScript module'], ['json', 'application/json', 'JSON'], ['jsonld', 'application/ld+json', 'JSON-LD'],
  ['xml', 'application/xml', 'XML'], ['txt', 'text/plain', 'Plain text'], ['csv', 'text/csv', 'CSV'], ['tsv', 'text/tab-separated-values', 'TSV'], ['md', 'text/markdown', 'Markdown'], ['ics', 'text/calendar', 'iCalendar'], ['vcf', 'text/vcard', 'vCard'],
  ['png', 'image/png', 'PNG image'], ['jpg', 'image/jpeg', 'JPEG image'], ['jpeg', 'image/jpeg', 'JPEG image'], ['gif', 'image/gif', 'GIF image'], ['webp', 'image/webp', 'WebP image'], ['avif', 'image/avif', 'AVIF image'], ['svg', 'image/svg+xml', 'SVG image'],
  ['ico', 'image/vnd.microsoft.icon', 'Icon'], ['bmp', 'image/bmp', 'Bitmap'], ['tif', 'image/tiff', 'TIFF image'], ['tiff', 'image/tiff', 'TIFF image'], ['heic', 'image/heic', 'HEIC image'], ['heif', 'image/heif', 'HEIF image'],
  ['mp3', 'audio/mpeg', 'MP3 audio'], ['wav', 'audio/wav', 'WAV audio'], ['ogg', 'audio/ogg', 'Ogg audio'], ['oga', 'audio/ogg', 'Ogg audio'], ['opus', 'audio/opus', 'Opus audio'], ['flac', 'audio/flac', 'FLAC audio'], ['aac', 'audio/aac', 'AAC audio'], ['m4a', 'audio/mp4', 'MPEG-4 audio'], ['weba', 'audio/webm', 'WebM audio'], ['mid', 'audio/midi', 'MIDI'],
  ['mp4', 'video/mp4', 'MPEG-4 video'], ['webm', 'video/webm', 'WebM video'], ['ogv', 'video/ogg', 'Ogg video'], ['mov', 'video/quicktime', 'QuickTime video'], ['avi', 'video/x-msvideo', 'AVI video'], ['mkv', 'video/x-matroska', 'Matroska video'], ['mpeg', 'video/mpeg', 'MPEG video'],
  ['pdf', 'application/pdf', 'PDF document'], ['zip', 'application/zip', 'ZIP archive'], ['gz', 'application/gzip', 'Gzip archive'], ['tar', 'application/x-tar', 'Tar archive'], ['7z', 'application/x-7z-compressed', '7-Zip archive'], ['rar', 'application/vnd.rar', 'RAR archive'],
  ['doc', 'application/msword', 'Word 97-2003'], ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word document'], ['xls', 'application/vnd.ms-excel', 'Excel 97-2003'], ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel workbook'],
  ['ppt', 'application/vnd.ms-powerpoint', 'PowerPoint 97-2003'], ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint presentation'], ['odt', 'application/vnd.oasis.opendocument.text', 'OpenDocument text'], ['ods', 'application/vnd.oasis.opendocument.spreadsheet', 'OpenDocument spreadsheet'],
  ['rtf', 'application/rtf', 'Rich Text'], ['epub', 'application/epub+zip', 'EPUB e-book'], ['woff', 'font/woff', 'WOFF font'], ['woff2', 'font/woff2', 'WOFF2 font'], ['ttf', 'font/ttf', 'TrueType font'], ['otf', 'font/otf', 'OpenType font'],
  ['wasm', 'application/wasm', 'WebAssembly'], ['webmanifest', 'application/manifest+json', 'Web app manifest'], ['yaml', 'application/yaml', 'YAML'], ['yml', 'application/yaml', 'YAML'], ['sh', 'application/x-sh', 'Shell script'], ['bin', 'application/octet-stream', 'Binary data'], ['exe', 'application/vnd.microsoft.portable-executable', 'Windows executable'], ['apk', 'application/vnd.android.package-archive', 'Android package'],
];
export default specs;
