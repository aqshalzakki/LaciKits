import type { Spec, T, Field } from './types.ts';

const area = (id = 'text', label: [string, string] = ['Input', 'Input']) => ({ id, label, kind: 'area' as const });
function parseUrl(s: string, t: T) {
  const raw = s.trim();
  try { return new URL(/^[a-z][\w+.-]*:/i.test(raw) ? raw : 'https://' + raw) } catch { throw new Error(t('URL tidak valid.', 'Invalid URL.')) }
}
const tracking = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|si|yclid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|spm|scid|ttclid|twclid|li_fat_id|vero_id|oly_enc_id|oly_anon_id|rb_clickid|s_cid|_openstat|wickedid|__s|zanpid|cmpid|campaign_id|ad_id)$/i;

// One request model shared by the curl parser and the code generators.
type Req = { method: string; url: string; headers: [string, string][]; body: string };
function shellWords(cmd: string) {
  const out: string[] = [];
  let cur = '', quote = '', any = false;
  const s = cmd.replace(/\\\r?\n/g, ' ');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ''; else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i]; else cur += c; continue }
    if (c === "'" || c === '"') { quote = c; any = true; continue }
    if (c === '$' && s[i + 1] === "'") { quote = "'"; any = true; i++; continue }
    if (c === '\\' && i + 1 < s.length) { cur += s[++i]; any = true; continue }
    if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; continue }
    cur += c;
  }
  if (cur || any) out.push(cur);
  return out;
}
export function parseCurl(cmd: string, t: T): Req {
  const w = shellWords(cmd.trim());
  if (w[0] !== 'curl') throw new Error(t('Perintah harus diawali "curl".', 'The command must start with "curl".'));
  const req: Req = { method: '', url: '', headers: [], body: '' };
  const data: string[] = [];
  for (let i = 1; i < w.length; i++) {
    const a = w[i], next = () => w[++i] ?? '';
    if (a === '-X' || a === '--request') req.method = next().toUpperCase();
    else if (a === '-H' || a === '--header') { const h = next(); const k = h.indexOf(':'); if (k > 0) req.headers.push([h.slice(0, k).trim(), h.slice(k + 1).trim()]) }
    else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii'].includes(a)) data.push(next());
    else if (a === '--data-urlencode') data.push(next().replace(/=(.*)$/, (_, v) => '=' + encodeURIComponent(v)));
    else if (a === '--json') { data.push(next()); req.headers.push(['Content-Type', 'application/json'], ['Accept', 'application/json']) }
    else if (a === '-u' || a === '--user') req.headers.push(['Authorization', 'Basic ' + btoa(next())]);
    else if (a === '-A' || a === '--user-agent') req.headers.push(['User-Agent', next()]);
    else if (a === '-b' || a === '--cookie') req.headers.push(['Cookie', next()]);
    else if (a === '-e' || a === '--referer') req.headers.push(['Referer', next()]);
    else if (a === '-I' || a === '--head') req.method = 'HEAD';
    else if (a === '--url') req.url = next();
    else if (/^-[oweEKmT]$|^--(output|connect-timeout|max-time|retry|proxy|cert|key|cacert)$/.test(a)) next();
    else if (!a.startsWith('-') && !req.url) req.url = a;
  }
  req.body = data.join('&');
  req.method ||= req.body ? 'POST' : 'GET';
  if (!req.url) throw new Error(t('URL tidak ditemukan di perintah.', 'No URL found in the command.'));
  if (req.body && !req.headers.some(([k]) => /^content-type$/i.test(k)) && !/^\s*[{[]/.test(req.body)) req.headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
  return req;
}
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const js = (s: string) => JSON.stringify(s);
const isJson = (body: string) => { try { JSON.parse(body); return /^\s*[{[]/.test(body) } catch { return false } };
const emit: Record<string, (r: Req) => string> = {
  curl: r => ['curl' + (r.method !== 'GET' ? ` -X ${r.method}` : '') + ` ${q(r.url)}`, ...r.headers.map(([k, v]) => `  -H ${q(`${k}: ${v}`)}`), ...(r.body ? [`  --data-raw ${q(r.body)}`] : [])].join(' \\\n'),
  fetch: r => {
    const opts = [r.method !== 'GET' ? `  method: ${js(r.method)},` : '', r.headers.length ? `  headers: {\n${r.headers.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n')}\n  },` : '',
      r.body ? `  body: ${isJson(r.body) ? `JSON.stringify(${JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ')})` : js(r.body)},` : ''].filter(Boolean);
    return `const response = await fetch(${js(r.url)}${opts.length ? `, {\n${opts.join('\n')}\n}` : ''});\nconst data = await response.${r.headers.some(([k, v]) => /accept/i.test(k) && /json/.test(v)) || isJson(r.body) ? 'json' : 'text'}();`;
  },
  axios: r => {
    const lines = [`  method: ${js(r.method.toLowerCase())},`, `  url: ${js(r.url)},`];
    if (r.headers.length) lines.push(`  headers: {\n${r.headers.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n')}\n  },`);
    if (r.body) lines.push(`  data: ${isJson(r.body) ? JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ') : js(r.body)},`);
    return `import axios from 'axios';\n\nconst { data } = await axios({\n${lines.join('\n')}\n});`;
  },
  httpie: r => {
    const parts = ['http', r.method, q(r.url), ...r.headers.map(([k, v]) => q(`${k}:${v}`))];
    if (r.body && isJson(r.body) && !Array.isArray(JSON.parse(r.body))) Object.entries(JSON.parse(r.body)).forEach(([k, v]) => parts.push(typeof v === 'string' ? q(`${k}=${v}`) : q(`${k}:=${JSON.stringify(v)}`)));
    else if (r.body) return `echo ${q(r.body)} | ` + parts.join(' ');
    return parts.join(' ');
  },
  python: r => {
    const args = [js(r.url)];
    if (r.headers.length) args.push(`headers={\n${r.headers.map(([k, v]) => `        ${js(k)}: ${js(v)},`).join('\n')}\n    }`);
    if (r.body) args.push(isJson(r.body) ? `json=${JSON.stringify(JSON.parse(r.body)).replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')}` : `data=${js(r.body)}`);
    return `import requests\n\nresponse = requests.${r.method.toLowerCase()}(\n    ${args.join(',\n    ')},\n)\nprint(response.status_code)`;
  },
};
const reqFields = [
  { id: 'method', label: ['Metode', 'Method'] as [string, string], kind: 'select' as const, value: 'GET', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map(m => [m, m] as [string, string]) },
  { id: 'url', label: ['URL', 'URL'] as [string, string], kind: 'text' as const, value: 'https://api.example.com/items' },
  { id: 'headers', label: ['Header (satu per baris, Nama: nilai)', 'Headers (one per line, Name: value)'] as [string, string], kind: 'area' as const, value: 'Accept: application/json' },
  { id: 'body', label: ['Body', 'Body'] as [string, string], kind: 'area' as const, value: '' },
];
const toReq = (v: Record<string, any>): Req => ({ method: v.method, url: v.url, body: v.body, headers: String(v.headers).split('\n').map(l => l.split(/:(.*)/s)).filter(p => p[0].trim() && p[1] !== undefined).map(([k, val]) => [k.trim(), val.trim()]) });
const generator = (lang: string): Spec => ({ fields: reqFields, run: v => ({ text: emit[lang](toReq(v)), file: lang === 'python' ? 'py' : lang === 'fetch' || lang === 'axios' ? 'js' : 'sh' }),
  sample: { method: 'POST', url: 'https://api.example.com/items', headers: 'Content-Type: application/json\nAuthorization: Bearer TOKEN', body: '{"name":"Laci","qty":2}' },
  expect: { curl: "curl -X POST 'https://api.example.com/items'", fetch: 'method: "POST"', axios: 'method: "post"', httpie: "http POST 'https://api.example.com/items'" }[lang] });

const statuses: [number, string, string, string][] = [
  [100, 'Continue', 'Lanjutkan, kirim sisa permintaan.', 'Send the rest of the request.'], [101, 'Switching Protocols', 'Server berganti protokol (mis. WebSocket).', 'The server switches protocol (e.g. WebSocket).'], [103, 'Early Hints', 'Petunjuk awal untuk preload.', 'Early hints for preloading.'],
  [200, 'OK', 'Berhasil.', 'Success.'], [201, 'Created', 'Sumber daya baru dibuat.', 'A new resource was created.'], [202, 'Accepted', 'Diterima, diproses nanti.', 'Accepted for later processing.'], [204, 'No Content', 'Berhasil tanpa isi.', 'Success with no body.'], [206, 'Partial Content', 'Sebagian isi (Range).', 'Partial content (Range).'],
  [301, 'Moved Permanently', 'Pindah permanen; perbarui tautan.', 'Moved permanently; update links.'], [302, 'Found', 'Pindah sementara.', 'Temporary redirect.'], [303, 'See Other', 'Lihat URL lain dengan GET.', 'See another URL with GET.'], [304, 'Not Modified', 'Pakai salinan cache.', 'Use the cached copy.'], [307, 'Temporary Redirect', 'Pindah sementara, metode sama.', 'Temporary redirect, same method.'], [308, 'Permanent Redirect', 'Pindah permanen, metode sama.', 'Permanent redirect, same method.'],
  [400, 'Bad Request', 'Permintaan tidak valid.', 'The request is malformed.'], [401, 'Unauthorized', 'Perlu autentikasi.', 'Authentication required.'], [402, 'Payment Required', 'Perlu pembayaran.', 'Payment required.'], [403, 'Forbidden', 'Tidak diizinkan.', 'Not allowed.'], [404, 'Not Found', 'Tidak ditemukan.', 'Not found.'], [405, 'Method Not Allowed', 'Metode tidak didukung.', 'Method not supported.'],
  [406, 'Not Acceptable', 'Format respons tidak tersedia.', 'No acceptable response format.'], [408, 'Request Timeout', 'Permintaan terlalu lama.', 'The request took too long.'], [409, 'Conflict', 'Konflik dengan keadaan saat ini.', 'Conflicts with the current state.'], [410, 'Gone', 'Sudah dihapus permanen.', 'Permanently removed.'], [411, 'Length Required', 'Perlu Content-Length.', 'Content-Length required.'],
  [412, 'Precondition Failed', 'Prasyarat header gagal.', 'A precondition header failed.'], [413, 'Content Too Large', 'Body terlalu besar.', 'The body is too large.'], [414, 'URI Too Long', 'URL terlalu panjang.', 'The URL is too long.'], [415, 'Unsupported Media Type', 'Tipe konten tidak didukung.', 'Unsupported content type.'], [416, 'Range Not Satisfiable', 'Range tidak valid.', 'Invalid range.'],
  [418, "I'm a teapot", 'Lelucon RFC 2324.', 'An RFC 2324 joke.'], [422, 'Unprocessable Content', 'Data valid tapi tidak bisa diproses.', 'Well-formed but invalid data.'], [425, 'Too Early', 'Terlalu dini (replay).', 'Too early (replay risk).'], [426, 'Upgrade Required', 'Perlu protokol lain.', 'Switch protocols.'], [428, 'Precondition Required', 'Perlu header kondisional.', 'Conditional header required.'],
  [429, 'Too Many Requests', 'Terlalu banyak permintaan; tunggu.', 'Rate limited; slow down.'], [431, 'Request Header Fields Too Large', 'Header terlalu besar.', 'Headers too large.'], [451, 'Unavailable For Legal Reasons', 'Diblokir karena hukum.', 'Blocked for legal reasons.'],
  [500, 'Internal Server Error', 'Galat di server.', 'Server error.'], [501, 'Not Implemented', 'Belum didukung server.', 'Not supported by the server.'], [502, 'Bad Gateway', 'Server hulu memberi respons buruk.', 'Bad upstream response.'], [503, 'Service Unavailable', 'Layanan sedang tidak tersedia.', 'Service unavailable.'], [504, 'Gateway Timeout', 'Server hulu terlalu lama.', 'Upstream timed out.'], [505, 'HTTP Version Not Supported', 'Versi HTTP tidak didukung.', 'HTTP version not supported.'], [507, 'Insufficient Storage', 'Penyimpanan server penuh.', 'Server storage full.'], [511, 'Network Authentication Required', 'Perlu login jaringan (captive portal).', 'Network login required (captive portal).'],
];
const headers: [string, string, string, string][] = [
  ['Accept', 'Request', 'Tipe respons yang diterima', 'Response types the client accepts'], ['Accept-Encoding', 'Request', 'Kompresi yang didukung (gzip, br)', 'Supported compression (gzip, br)'], ['Accept-Language', 'Request', 'Bahasa yang disukai', 'Preferred languages'],
  ['Authorization', 'Request', 'Kredensial (Bearer, Basic)', 'Credentials (Bearer, Basic)'], ['Cache-Control', 'Both', 'Aturan cache', 'Caching rules'], ['Connection', 'Both', 'Kelola koneksi', 'Connection management'], ['Content-Disposition', 'Response', 'Tampil atau unduh sebagai file', 'Inline or download as a file'],
  ['Content-Encoding', 'Both', 'Kompresi body', 'Body compression'], ['Content-Length', 'Both', 'Ukuran body dalam byte', 'Body size in bytes'], ['Content-Security-Policy', 'Response', 'Sumber yang boleh dimuat', 'Allowed content sources'], ['Content-Type', 'Both', 'Tipe MIME body', 'Body MIME type'],
  ['Cookie', 'Request', 'Cookie yang dikirim', 'Cookies sent by the client'], ['Cross-Origin-Opener-Policy', 'Response', 'Isolasi jendela', 'Window isolation'], ['Cross-Origin-Embedder-Policy', 'Response', 'Isolasi sumber tersemat', 'Embedded resource isolation'], ['Date', 'Both', 'Waktu pesan', 'Message time'],
  ['ETag', 'Response', 'Versi sumber daya', 'Resource version'], ['Expires', 'Response', 'Kedaluwarsa cache', 'Cache expiry'], ['Host', 'Request', 'Nama host tujuan', 'Target host name'], ['If-Modified-Since', 'Request', 'Ambil jika berubah sejak', 'Fetch if changed since'], ['If-None-Match', 'Request', 'Ambil jika ETag berbeda', 'Fetch if the ETag differs'],
  ['Last-Modified', 'Response', 'Waktu perubahan terakhir', 'Last change time'], ['Location', 'Response', 'Tujuan redirect', 'Redirect target'], ['Origin', 'Request', 'Asal permintaan (CORS)', 'Request origin (CORS)'], ['Permissions-Policy', 'Response', 'Fitur browser yang diizinkan', 'Allowed browser features'],
  ['Range', 'Request', 'Ambil sebagian body', 'Request part of the body'], ['Referer', 'Request', 'Halaman asal', 'Referring page'], ['Referrer-Policy', 'Response', 'Kapan Referer dikirim', 'When Referer is sent'], ['Retry-After', 'Response', 'Kapan coba lagi', 'When to retry'], ['Server', 'Response', 'Perangkat lunak server', 'Server software'],
  ['Set-Cookie', 'Response', 'Simpan cookie', 'Store a cookie'], ['Strict-Transport-Security', 'Response', 'Wajib HTTPS (HSTS)', 'Force HTTPS (HSTS)'], ['User-Agent', 'Request', 'Identitas klien', 'Client identity'], ['Vary', 'Response', 'Header yang memengaruhi cache', 'Headers that affect caching'],
  ['Access-Control-Allow-Origin', 'Response', 'Asal yang diizinkan (CORS)', 'Allowed origins (CORS)'], ['Access-Control-Allow-Methods', 'Response', 'Metode yang diizinkan (CORS)', 'Allowed methods (CORS)'], ['Access-Control-Allow-Headers', 'Response', 'Header yang diizinkan (CORS)', 'Allowed headers (CORS)'], ['Access-Control-Allow-Credentials', 'Response', 'Izinkan cookie lintas asal', 'Allow cross-origin cookies'],
  ['X-Content-Type-Options', 'Response', 'Matikan tebak MIME (nosniff)', 'Disable MIME sniffing (nosniff)'], ['X-Frame-Options', 'Response', 'Larang dimuat dalam frame', 'Block framing'], ['X-Forwarded-For', 'Request', 'IP klien asli di balik proxy', 'Original client IP behind proxies'], ['X-Request-ID', 'Both', 'ID pelacakan permintaan', 'Request tracing ID'],
];

const KW = 'SELECT|FROM|WHERE|AND|OR|ORDER BY|GROUP BY|HAVING|LIMIT|OFFSET|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|LEFT JOIN|RIGHT JOIN|INNER JOIN|FULL JOIN|CROSS JOIN|JOIN|ON|UNION ALL|UNION|CREATE TABLE|ALTER TABLE|DROP TABLE|WITH|AS|IN|NOT|NULL|IS|LIKE|BETWEEN|CASE|WHEN|THEN|ELSE|END|DISTINCT|COUNT|SUM|AVG|MIN|MAX|ASC|DESC|RETURNING|PRIMARY KEY|FOREIGN KEY|REFERENCES|DEFAULT|EXISTS';
function sqlTokens(sql: string) { return sql.match(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|\w+|\s+|<>|!=|<=|>=|::|[^\s\w]/g) ?? [] }
export function formatSql(sql: string, indent: string, upper: boolean) {
  const clause = /^(SELECT|FROM|WHERE|ORDER BY|GROUP BY|HAVING|LIMIT|OFFSET|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|LEFT JOIN|RIGHT JOIN|INNER JOIN|FULL JOIN|CROSS JOIN|JOIN|UNION ALL|UNION|WITH|RETURNING)$/i;
  const keyword = new RegExp(`^(${KW})$`, 'i');
  const toks = sqlTokens(sql).filter(x => !/^\s+$/.test(x));
  const merged: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const pair = toks[i] + ' ' + (toks[i + 1] ?? '');
    if (/^(ORDER BY|GROUP BY|INSERT INTO|DELETE FROM|LEFT JOIN|RIGHT JOIN|INNER JOIN|FULL JOIN|CROSS JOIN|UNION ALL|PRIMARY KEY|FOREIGN KEY|CREATE TABLE|ALTER TABLE|DROP TABLE)$/i.test(pair)) { merged.push(pair); i++ } else merged.push(toks[i]);
  }
  const out: string[] = [];
  let line = '', paren = 0, level = 0;
  const flush = () => { if (line.trim()) out.push(indent.repeat(level) + line.trim()); line = '' };
  const add = (tok: string) => { line = line ? (/[(.]$/.test(line) ? line + tok : line + ' ' + tok) : tok };
  for (const raw of merged) {
    const tok = upper && keyword.test(raw) ? raw.toUpperCase() : raw;
    if (clause.test(tok)) { flush(); out.push(indent.repeat(paren) + tok); level = paren + 1; continue }
    if (/^(AND|OR)$/i.test(tok)) { flush(); line = tok; continue }
    if (tok === ',') { line += ','; flush(); continue }
    if (tok === '(') { line = line ? (/\w$/.test(line) ? line + '(' : line + ' (') : '('; paren++; continue }
    if (tok === ')') { paren = Math.max(0, paren - 1); line += ')'; continue }
    if (tok === '.') { line += '.'; continue }
    if (tok === ';') { line += ';'; flush(); out.push(''); level = paren = 0; continue }
    if (tok.startsWith('--')) { add(tok); flush(); continue }
    add(tok);
  }
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const minifySql = (sql: string) => sqlTokens(sql).filter(x => !x.startsWith('--') && !x.startsWith('/*')).map(x => /^\s+$/.test(x) ? ' ' : x).join('').replace(/\s*([(),;=<>+*/-])\s*/g, '$1').replace(/\s+/g, ' ').trim();

const voidTags = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|!doctype)$/i;
export function formatMarkup(src: string, indent: string, xml: boolean) {
  const raw0 = src.replace(/>\s+</g, '><').match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?[^>]+>|[^<]+/g) ?? [];
  // HTML inline elements stay on the line with their text.
  const inlineTag = /^<\/?(a|abbr|b|bdi|bdo|cite|code|data|dfn|em|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var)\b/i;
  const tokens: string[] = [];
  for (const tok of raw0) {
    const flowing = !xml && (!tok.startsWith('<') || inlineTag.test(tok));
    const prev = tokens[tokens.length - 1];
    if (flowing && prev !== undefined && (!prev.startsWith('<') || inlineTag.test(prev))) tokens[tokens.length - 1] = prev + tok; else tokens.push(tok);
  }
  let depth = 0;
  const out: string[] = [];
  let raw = '';
  for (const tok of tokens) {
    if (raw) { if (new RegExp(`^</${raw}`, 'i').test(tok)) { raw = ''; depth--; out.push(indent.repeat(depth) + tok) } else out.push(tok.trim() ? indent.repeat(depth) + tok.trim() : ''); continue }
    if (!xml && inlineTag.test(tok)) { out.push(indent.repeat(depth) + tok.trim()); continue }
    if (/^<\//.test(tok)) { depth = Math.max(0, depth - 1); const last = out[out.length - 1]; if (last && !last.trim().startsWith('<') && out.length > 1 && /^\s*<[^/!?][^>]*>$/.test(out[out.length - 2]) && last.length < 80) { out.pop(); out[out.length - 1] += last.trim() + tok } else out.push(indent.repeat(depth) + tok); continue }
    if (/^<[!?]/.test(tok)) { out.push(indent.repeat(depth) + tok); continue }
    if (/^</.test(tok)) {
      out.push(indent.repeat(depth) + tok);
      const name = tok.match(/^<([\w:-]+)/)?.[1] ?? '';
      if (!tok.endsWith('/>') && !(!xml && voidTags.test(name))) { depth++; if (!xml && /^(script|style|pre|textarea)$/i.test(name)) raw = name }
      continue;
    }
    if (tok.trim()) out.push(indent.repeat(depth) + tok.trim());
  }
  return out.join('\n');
}
export const minifyHtml = (s: string) => s.replace(/<!--(?!\[if)[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
export function formatCss(css: string, indent: string) {
  let depth = 0;
  return css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[{};]/g, c => `\u0000${c.charCodeAt(0)}\u0000`)).replace(/\s+/g, ' ')
    .replace(/\s*([{};])\s*/g, '$1').split(/(?<=[{};])/).map(part => {
      const p = part.trim();
      if (!p) return '';
      if (p === '}') { depth = Math.max(0, depth - 1); return indent.repeat(depth) + '}\n' + (depth ? '' : '\n') }
      if (p.endsWith('{')) { const line = indent.repeat(depth) + p.slice(0, -1).trim().replace(/\s*,\s*/g, ', ') + ' {'; depth++; return line + '\n' }
      if (p.endsWith('}')) { const body = p.slice(0, -1); depth = Math.max(0, depth - 1); return (body ? indent.repeat(depth + 1) + body.replace(/:\s*/, ': ') + ';\n' : '') + indent.repeat(depth) + '}\n' }
      return indent.repeat(depth) + p.replace(/^([\w-]+)\s*:\s*/, '$1: ') + '\n';
    }).join('').replace(/\u0000(\d+)\u0000/g, (_, c) => String.fromCharCode(+c)).replace(/\n{3,}/g, '\n\n').trim();
}
export const minifyCss = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>~+])\s*/g, '$1').replace(/;}/g, '}').replace(/(^|[^\w.-])0(px|em|rem|%)/g, '$10').trim();

const cronNames: Record<string, string[]> = { month: ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], dow: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] };
function cronField(spec: string, min: number, max: number, names?: string[]) {
  const set = new Set<number>();
  for (const part of spec.toUpperCase().split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS ? +stepS : 1;
    let lo = min, hi = max;
    const n = (x: string) => { const i = names?.indexOf(x) ?? -1; return i >= 0 ? i : Number(x) };
    if (range !== '*' && range !== '?') { const [a, b] = range.split('-'); lo = n(a); hi = b !== undefined ? n(b) : stepS ? max : lo }
    if (![lo, hi, step].every(Number.isInteger) || lo < min || hi > max || step < 1 || lo > hi) throw new Error(part);
    for (let i = lo; i <= hi; i += step) set.add(i);
  }
  return set;
}
export function cronNext(expr: string, from: Date, count: number, t: T) {
  const parts = expr.trim().split(/\s+/);
  const macros: Record<string, string> = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  const p = macros[parts[0]] ? macros[parts[0]].split(' ') : parts;
  if (p.length !== 5) throw new Error(t('Cron perlu 5 bagian: menit jam tanggal bulan hari.', 'Cron needs 5 fields: minute hour day month weekday.'));
  let f;
  try { f = [cronField(p[0], 0, 59), cronField(p[1], 0, 23), cronField(p[2], 1, 31), cronField(p[3], 1, 12, cronNames.month), cronField(p[4].replace(/\b7\b/, '0'), 0, 6, cronNames.dow)] }
  catch (e) { throw new Error(t('Bagian cron tidak valid: ', 'Invalid cron field: ') + (e as Error).message) }
  const [mins, hours, days, months, dows] = f;
  const domAny = p[2] === '*' || p[2] === '?', dowAny = p[4] === '*' || p[4] === '?';
  const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  const out: Date[] = [];
  for (let guard = 0; out.length < count && guard < 600000; guard++) {
    if (!months.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0); continue }
    const dayOk = domAny && dowAny ? true : domAny ? dows.has(d.getDay()) : dowAny ? days.has(d.getDate()) : days.has(d.getDate()) || dows.has(d.getDay());
    if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0); continue }
    if (!hours.has(d.getHours())) { d.setHours(d.getHours() + 1, 0); continue }
    if (!mins.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1); continue }
    out.push(new Date(d)); d.setMinutes(d.getMinutes() + 1);
  }
  return out;
}
function cronText(expr: string, id: boolean) {
  const p = expr.trim().split(/\s+/);
  if (p.length !== 5) return '';
  const [m, h, dom, mon, dow] = p;
  const time = /^\d+$/.test(m) && /^\d+$/.test(h) ? (id ? `pukul ${h.padStart(2, '0')}:${m.padStart(2, '0')}` : `at ${h.padStart(2, '0')}:${m.padStart(2, '0')}`)
    : m.startsWith('*/') ? (id ? `setiap ${m.slice(2)} menit` : `every ${m.slice(2)} minutes`) : m === '*' ? (id ? 'setiap menit' : 'every minute') : (id ? `menit ${m}` : `at minute ${m}`) + (h === '*' ? '' : (id ? ` jam ${h}` : ` past hour ${h}`));
  const days = dow !== '*' ? (id ? `, hari ${dow} (0 = Minggu)` : `, on weekday ${dow} (0 = Sunday)`) : '';
  const dates = dom !== '*' ? (id ? `, tanggal ${dom}` : `, on day ${dom}`) : '';
  const months = mon !== '*' ? (id ? `, bulan ${mon}` : `, in month ${mon}`) : '';
  return time + dates + months + days;
}
// Small seeded generator so mock data is reproducible per seed.
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) }
const first = ['Andi', 'Budi', 'Citra', 'Dewi', 'Eka', 'Fajar', 'Gita', 'Hadi', 'Indah', 'Joko', 'Kartika', 'Lina', 'Maya', 'Nina', 'Oka', 'Putri', 'Rina', 'Sari', 'Tono', 'Wati', 'Alex', 'Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Mia', 'Lucas', 'Sofia', 'Ethan'];
const last = ['Saputra', 'Wijaya', 'Santoso', 'Pratama', 'Lestari', 'Hidayat', 'Kusuma', 'Siregar', 'Nasution', 'Halim', 'Smith', 'Johnson', 'Brown', 'Taylor', 'Lee', 'Martin', 'Garcia', 'Clark'];
const cities = ['Jakarta', 'Bandung', 'Surabaya', 'Yogyakarta', 'Medan', 'Makassar', 'Denpasar', 'Semarang', 'Singapore', 'Tokyo', 'London', 'Berlin', 'New York', 'Sydney'];
const words = ['laci', 'cepat', 'aman', 'ringan', 'lokal', 'pintar', 'rapi', 'hemat', 'jelas', 'mudah'];
type Gen = (r: () => number, i: number) => string | number | boolean;
const gens: Record<string, Gen> = {
  id: (_, i) => i + 1, uuid: r => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const n = Math.floor(r() * 16); return (c === 'x' ? n : (n & 3) | 8).toString(16) }),
  firstName: r => first[Math.floor(r() * first.length)], lastName: r => last[Math.floor(r() * last.length)],
  name: r => `${first[Math.floor(r() * first.length)]} ${last[Math.floor(r() * last.length)]}`,
  email: r => `${first[Math.floor(r() * first.length)].toLowerCase()}.${last[Math.floor(r() * last.length)].toLowerCase()}${Math.floor(r() * 90 + 10)}@example.com`,
  phone: r => '+62 8' + String(Math.floor(r() * 1e10)).padStart(10, '0').replace(/(\d{2})(\d{4})(\d{4})/, '$1-$2-$3'), city: r => cities[Math.floor(r() * cities.length)],
  age: r => Math.floor(r() * 60) + 18, price: r => Math.round(r() * 1000000) / 100, quantity: r => Math.floor(r() * 50) + 1, active: r => r() > 0.3,
  date: r => new Date(Date.UTC(2024, 0, 1) + Math.floor(r() * 730) * 864e5).toISOString().slice(0, 10), word: r => words[Math.floor(r() * words.length)],
  sentence: r => { const n = 5 + Math.floor(r() * 6); const s = Array.from({ length: n }, () => words[Math.floor(r() * words.length)]).join(' '); return s[0].toUpperCase() + s.slice(1) + '.' },
  url: r => `https://example.com/${words[Math.floor(r() * words.length)]}/${Math.floor(r() * 1000)}`, color: r => '#' + Math.floor(r() * 0xffffff).toString(16).padStart(6, '0'),
  ip: r => Array.from({ length: 4 }, () => Math.floor(r() * 256)).join('.'), company: r => `PT ${words[Math.floor(r() * words.length)][0].toUpperCase() + words[Math.floor(r() * words.length)].slice(1)} ${last[Math.floor(r() * last.length)]}`,
};
const genFields: Field[] = [
  { id: 'fields', label: ['Kolom (nama:tipe, satu per baris)', 'Fields (name:type, one per line)'] as [string, string], kind: 'area' as const, value: 'id:id\nname:name\nemail:email\ncity:city\nactive:active' },
  { id: 'count', label: ['Jumlah baris', 'Rows'], kind: 'number' as const, value: 10, min: 1, max: 5000 }, { id: 'seed', label: ['Seed', 'Seed'] as [string, string], kind: 'number' as const, value: 42 },
];
function mockRows(v: Record<string, any>, t: T) {
  const cols = String(v.fields).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [name, type = name] = l.split(':').map(s => s.trim()); if (!gens[type]) throw new Error(t(`Tipe tidak dikenal: ${type}. Pilihan: `, `Unknown type: ${type}. Options: `) + Object.keys(gens).join(', ')); return [name, gens[type]] as const });
  const r = rng(Math.floor(+v.seed) || 1);
  return { cols, rows: Array.from({ length: Math.min(5000, Math.max(1, Math.floor(+v.count) || 1)) }, (_, i) => Object.fromEntries(cols.map(([n, g]) => [n, g(r, i)]))) };
}
const sqlValue = (x: unknown) => x === null || x === undefined || x === '' ? 'NULL' : typeof x === 'number' ? String(x) : typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : `'${String(x).replace(/'/g, "''")}'`;
const ident = (s: string, style: string) => style === 'mysql' ? '`' + s.replace(/`/g, '``') + '`' : style === 'mssql' ? `[${s.replace(/]/g, ']]')}]` : /^[a-z_][a-z0-9_]*$/.test(s) ? s : `"${s.replace(/"/g, '""')}"`;
function inserts(table: string, rows: Record<string, unknown>[], style: string, batch: boolean) {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const head = `INSERT INTO ${ident(table, style)} (${cols.map(c => ident(c, style)).join(', ')}) VALUES`;
  const vals = rows.map(r => `(${cols.map(c => sqlValue(typeof r[c] === 'object' && r[c] !== null ? JSON.stringify(r[c]) : r[c])).join(', ')})`);
  return batch ? `${head}\n  ${vals.join(',\n  ')};` : vals.map(x => `${head} ${x};`).join('\n');
}
function createTable(table: string, rows: Record<string, unknown>[], style: string) {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const type = (c: string) => { const vals = rows.map(r => r[c]).filter(x => x !== null && x !== undefined && x !== ''); return vals.every(x => typeof x === 'boolean') ? 'BOOLEAN' : vals.every(x => Number.isInteger(Number(x)) && String(x).trim() !== '') ? 'INTEGER' : vals.every(x => !Number.isNaN(Number(x)) && String(x).trim() !== '') ? 'NUMERIC' : 'TEXT' };
  return `CREATE TABLE ${ident(table, style)} (\n${cols.map(c => `  ${ident(c, style)} ${type(c)}`).join(',\n')}\n);`;
}
export function parseCsv(text: string, delim = '') {
  const s = text.replace(/^﻿/, '');
  const d = delim || ([',', ';', '\t', '|'].map(c => [c, (s.split('\n')[0].match(new RegExp(c === '|' ? '\\|' : c, 'g')) ?? []).length] as const).sort((a, b) => b[1] - a[1])[0][1] ? [',', ';', '\t', '|'].map(c => [c, (s.split('\n')[0].match(new RegExp(c === '|' ? '\\|' : c, 'g')) ?? []).length] as const).sort((a, b) => b[1] - a[1])[0][0] : ',');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c; continue }
    if (c === '"' && !cell) quoted = true;
    else if (c === d) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return { rows: rows.filter(r => r.some(x => x !== '')), delimiter: d };
}

const specs: Record<string, Spec> = {
  'url-parser': {
    fields: [{ id: 'url', label: ['URL', 'URL'], kind: 'text', value: '' }],
    run: (v, t) => {
      if (!String(v.url).trim()) return { note: ['Tempel URL untuk diurai.', 'Paste a URL to parse.'] };
      const u = parseUrl(v.url, t);
      return { rows: [[['Protokol', 'Protocol'], u.protocol], [['Host', 'Host'], u.hostname], [['Port', 'Port'], u.port || '—'], [['Path', 'Path'], decodeURIComponent(u.pathname)], [['Query', 'Query'], u.search || '—'], [['Fragmen', 'Fragment'], u.hash || '—'], [['Origin', 'Origin'], u.origin], ...(u.username ? [[['Pengguna', 'User'], u.username] as [[string, string], string]] : [])],
        table: { head: ['Parameter', 'Value'], rows: [...u.searchParams].map(([k, x]) => [k, x]) } };
    },
    sample: { url: 'https://user@shop.example.com:8080/produk/sepatu?warna=merah&ukuran=42#ulasan' }, expect: 'Host: shop.example.com',
  },
  'url-cleaner': {
    fields: [{ id: 'urls', label: ['URL (satu per baris)', 'URLs (one per line)'], kind: 'area' }, { id: 'all', label: ['Hapus semua parameter', 'Remove every parameter'], kind: 'check' }, { id: 'hash', label: ['Hapus fragmen #', 'Remove # fragment'], kind: 'check' }],
    run: (v, t) => {
      let removed = 0;
      const out = String(v.urls).split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const u = parseUrl(l, t);
        for (const k of [...u.searchParams.keys()]) if (v.all || tracking.test(k)) { u.searchParams.delete(k); removed++ }
        if (v.hash) u.hash = '';
        return u.toString().replace(/\?$/, '');
      });
      return { text: out.join('\n'), note: [`${removed} parameter pelacak dihapus.`, `${removed} tracking parameters removed.`] };
    },
    sample: { urls: 'https://example.com/artikel?id=7&utm_source=ig&fbclid=abc' }, expect: 'https://example.com/artikel?id=7',
  },
  'utm-cleaner': {
    fields: [{ id: 'urls', label: ['URL (satu per baris)', 'URLs (one per line)'], kind: 'area' }],
    run: (v, t) => String(v.urls).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const u = parseUrl(l, t); for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k)) u.searchParams.delete(k); return u.toString().replace(/\?$/, '') }).join('\n'),
    sample: { urls: 'https://example.com/?utm_source=x&utm_medium=y&page=2' }, expect: 'https://example.com/?page=2',
  },
  'utm-builder': {
    fields: [{ id: 'url', label: ['URL tujuan', 'Website URL'], kind: 'text', value: 'https://example.com/promo' }, { id: 'source', label: ['Sumber (utm_source)', 'Source (utm_source)'], kind: 'text', value: '' }, { id: 'medium', label: ['Medium (utm_medium)', 'Medium (utm_medium)'], kind: 'text', value: '' },
      { id: 'campaign', label: ['Kampanye (utm_campaign)', 'Campaign (utm_campaign)'], kind: 'text', value: '' }, { id: 'term', label: ['Kata kunci (utm_term)', 'Term (utm_term)'], kind: 'text' }, { id: 'content', label: ['Konten (utm_content)', 'Content (utm_content)'], kind: 'text' }, { id: 'lower', label: ['Huruf kecil', 'Lowercase values'], kind: 'check', value: true }],
    run: (v, t) => {
      const u = parseUrl(v.url, t);
      for (const k of ['source', 'medium', 'campaign', 'term', 'content']) { const x = String(v[k] ?? '').trim().replace(/\s+/g, '_'); if (x) u.searchParams.set('utm_' + k, v.lower ? x.toLowerCase() : x) }
      return u.toString();
    },
    sample: { url: 'https://example.com/promo', source: 'Instagram', medium: 'social', campaign: 'Harbolnas 12' }, expect: 'utm_source=instagram&utm_medium=social&utm_campaign=harbolnas_12',
  },
  'query-string-parser': {
    fields: [{ id: 'q', label: ['Query string atau URL', 'Query string or URL'], kind: 'area' }],
    run: v => {
      const s = String(v.q).trim(), params = new URLSearchParams(s.includes('?') ? s.slice(s.indexOf('?') + 1).split('#')[0] : s.replace(/^[?#]/, ''));
      const obj: Record<string, string | string[]> = {};
      for (const [k, x] of params) obj[k] = k in obj ? [...([] as string[]).concat(obj[k]), x] : x;
      return { table: { head: ['Key', 'Value'], rows: [...params] }, text: JSON.stringify(obj, null, 2), file: 'json' };
    },
    sample: { q: '?q=sepatu+lari&tag=a&tag=b&harga=%3C500k' }, expect: '"q": "sepatu lari"',
  },
  'query-string-builder': {
    fields: [{ id: 'json', label: ['Parameter (JSON atau key=value per baris)', 'Parameters (JSON or key=value per line)'], kind: 'area' }, { id: 'base', label: ['URL dasar (opsional)', 'Base URL (optional)'], kind: 'text' }, { id: 'space', label: ['Spasi sebagai', 'Encode spaces as'], kind: 'seg', value: '+', options: [['+', '+'], ['%20', '%20']] }],
    run: (v, t) => {
      const src = String(v.json).trim();
      let pairs: [string, string][];
      if (/^[{[]/.test(src)) { try { pairs = Object.entries(JSON.parse(src)).flatMap(([k, x]) => Array.isArray(x) ? x.map(y => [k, String(y)] as [string, string]) : [[k, typeof x === 'object' ? JSON.stringify(x) : String(x)] as [string, string]]) } catch { throw new Error(t('JSON tidak valid.', 'Invalid JSON.')) } }
      else pairs = src.split('\n').filter(l => l.trim()).map(l => { const i = l.indexOf('='); return i < 0 ? [l.trim(), ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()] });
      let qs = new URLSearchParams(pairs).toString();
      if (v.space === '%20') qs = qs.replace(/\+/g, '%20');
      return v.base ? String(v.base).replace(/[?#].*$/, '') + '?' + qs : qs;
    },
    sample: { json: '{"q":"sepatu lari","tag":["a","b"],"page":2}' }, expect: 'q=sepatu+lari&tag=a&tag=b&page=2',
  },
  'github-url-parser': {
    fields: [{ id: 'url', label: ['URL GitHub', 'GitHub URL'], kind: 'text', value: '' }],
    run: (v, t) => {
      const s = String(v.url).trim();
      if (!s) return { note: ['Tempel URL repositori, file, issue atau PR.', 'Paste a repository, file, issue or PR URL.'] };
      const ssh = s.match(/^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/);
      const u = ssh ? null : parseUrl(s, t);
      const parts = ssh ? [ssh[1], ssh[2]] : u!.pathname.split('/').filter(Boolean);
      if ((!ssh && !/github(usercontent)?\.com$/.test(u!.hostname)) || parts.length < 2) throw new Error(t('Bukan URL GitHub.', 'Not a GitHub URL.'));
      const raw = u?.hostname === 'raw.githubusercontent.com';
      const [owner, repo0, kind, ...rest] = parts, repo = repo0.replace(/\.git$/, '');
      const ref = raw ? kind : ['blob', 'tree', 'commit', 'releases'].includes(kind) ? (kind === 'releases' ? rest[1] : rest[0]) : '';
      const path = raw ? [...rest].join('/') : ['blob', 'tree'].includes(kind) ? rest.slice(1).join('/') : '';
      const rows: [[string, string], string][] = [[['Pemilik', 'Owner'], owner], [['Repositori', 'Repository'], repo], [['Jenis', 'Type'], raw ? 'raw file' : kind ? ({ blob: 'file', tree: 'folder', issues: 'issue', pull: 'pull request', commit: 'commit', releases: 'release' } as any)[kind] ?? kind : 'repository']];
      if (ref) rows.push([['Ref / cabang', 'Ref / branch'], ref]);
      if (path) rows.push([['Path', 'Path'], path]);
      if (['issues', 'pull'].includes(kind)) rows.push([['Nomor', 'Number'], rest[0]]);
      rows.push([['Clone HTTPS', 'Clone HTTPS'], `https://github.com/${owner}/${repo}.git`], [['Clone SSH', 'Clone SSH'], `git@github.com:${owner}/${repo}.git`]);
      if (path && ref && !raw) rows.push([['URL raw', 'Raw URL'], `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`]);
      return { rows };
    },
    sample: { url: 'https://github.com/sveltejs/kit/blob/main/packages/kit/package.json' }, expect: 'Raw URL: https://raw.githubusercontent.com/sveltejs/kit/main/packages/kit/package.json',
  },
  'curl-converter': {
    fields: [area('cmd', ['Perintah curl', 'curl command']), { id: 'to', label: ['Ubah ke', 'Convert to'], kind: 'seg', value: 'fetch', options: [['fetch', 'fetch'], ['axios', 'axios'], ['python', 'Python'], ['httpie', 'HTTPie']] }],
    run: (v, t) => ({ text: String(v.cmd).trim() ? emit[v.to](parseCurl(v.cmd, t)) : '', file: v.to === 'python' ? 'py' : v.to === 'httpie' ? 'sh' : 'js' }),
    sample: { cmd: `curl 'https://api.example.com/items' -H 'Content-Type: application/json' -d '{"name":"Laci"}'`, to: 'fetch' }, expect: 'method: "POST"',
  },
  'curl-generator': generator('curl'),
  'fetch-generator': generator('fetch'),
  'axios-generator': generator('axios'),
  'httpie-generator': generator('httpie'),
  'http-status': {
    fields: [{ id: 'q', label: ['Kode atau kata', 'Code or keyword'], kind: 'text', value: '' }],
    run: (v, t) => { const q = String(v.q).trim().toLowerCase(); const rows = statuses.filter(s => !q || String(s[0]).startsWith(q) || s[1].toLowerCase().includes(q) || t(s[2], s[3]).toLowerCase().includes(q)); return { table: { head: ['Code', 'Name', t('Arti', 'Meaning')], rows: rows.map(s => [s[0], s[1], t(s[2], s[3])]) } } },
    sample: { q: '429' }, expect: 'Too Many Requests',
  },
  'http-headers-reference': {
    fields: [{ id: 'q', label: ['Cari header', 'Search headers'], kind: 'text', value: '' }, { id: 'kind', label: ['Jenis', 'Kind'], kind: 'seg', value: 'all', options: [['all', ['Semua', 'All']], ['Request', 'Request'], ['Response', 'Response']] }],
    run: (v, t) => { const q = String(v.q).trim().toLowerCase(); return { table: { head: ['Header', t('Jenis', 'Kind'), t('Fungsi', 'Purpose')], rows: headers.filter(h => (v.kind === 'all' || h[1] === v.kind || h[1] === 'Both') && (!q || h[0].toLowerCase().includes(q) || t(h[2], h[3]).toLowerCase().includes(q))).map(h => [h[0], h[1], t(h[2], h[3])]) } } },
    sample: { q: 'cors' }, expect: 'Access-Control-Allow-Origin',
  },
  'user-agent': {
    fields: [{ id: 'ua', label: ['User agent (kosong = browser ini)', 'User agent (empty = this browser)'], kind: 'area' }],
    run: v => {
      const ua = String(v.ua).trim() || (typeof navigator !== 'undefined' ? navigator.userAgent : '');
      // Most specific token first: Edge and Opera also say Chrome, Chrome also says Safari.
      const browser = ['Edg', 'OPR', 'SamsungBrowser', 'FxiOS', 'CriOS', 'Firefox', 'Chrome', 'Version'].map(n => ua.match(new RegExp(`(${n})\\/([\\d.]+)`))).find(Boolean);
      const name = browser ? ({ Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung Internet', FxiOS: 'Firefox (iOS)', CriOS: 'Chrome (iOS)', Version: /Safari/.test(ua) ? 'Safari' : 'Browser' } as any)[browser[1]] ?? browser[1] : '—';
      const os = /Windows NT 10/.test(ua) ? 'Windows 10/11' : /Windows NT/.test(ua) ? 'Windows' : /Android ([\d.]+)/.test(ua) ? 'Android ' + ua.match(/Android ([\d.]+)/)![1] : /(iPhone|iPad).*OS ([\d_]+)/.test(ua) ? 'iOS ' + ua.match(/OS ([\d_]+)/)![1].replace(/_/g, '.') : /Mac OS X ([\d_]+)/.test(ua) ? 'macOS ' + ua.match(/Mac OS X ([\d_]+)/)![1].replace(/_/g, '.') : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '—';
      const engine = /Gecko\/\d/.test(ua) && /Firefox/.test(ua) ? 'Gecko' : /AppleWebKit/.test(ua) && !/Chrome|Chromium/.test(ua) ? 'WebKit' : /Chrome|Chromium/.test(ua) ? 'Blink' : '—';
      return { rows: [['Browser', name], [['Versi', 'Version'], browser?.[2] ?? '—'], [['Mesin', 'Engine'], engine], [['Sistem operasi', 'Operating system'], os], [['Perangkat', 'Device'], /Mobi|iPhone|Android(?!.*Tablet)/.test(ua) ? 'Mobile' : /iPad|Tablet/.test(ua) ? 'Tablet' : 'Desktop'], [['Bot', 'Bot'], /bot|crawl|spider|slurp/i.test(ua) ? '✓' : '✗']], text: ua };
    },
    sample: { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0' }, expect: 'Browser: Edge',
  },
  'browser-info': {
    fields: [],
    run: () => {
      if (typeof window === 'undefined') return '';
      const n = navigator as any, s = screen;
      return { rows: [['User agent', n.userAgent], [['Bahasa', 'Language'], n.languages?.join(', ') ?? n.language], [['Zona waktu', 'Time zone'], Intl.DateTimeFormat().resolvedOptions().timeZone], [['Layar', 'Screen'], `${s.width}×${s.height} @${devicePixelRatio}x`],
        [['Jendela', 'Viewport'], `${innerWidth}×${innerHeight}`], [['Kedalaman warna', 'Color depth'], s.colorDepth + ' bit'], [['Inti CPU', 'CPU cores'], n.hardwareConcurrency ?? '—'], [['Memori (perkiraan)', 'Memory (approx.)'], n.deviceMemory ? n.deviceMemory + ' GB' : '—'],
        [['Sentuh', 'Touch'], n.maxTouchPoints > 0 ? `✓ (${n.maxTouchPoints})` : '✗'], [['Mode gelap', 'Dark mode'], matchMedia('(prefers-color-scheme: dark)').matches ? '✓' : '✗'], [['Kurangi gerak', 'Reduced motion'], matchMedia('(prefers-reduced-motion: reduce)').matches ? '✓' : '✗'],
        [['Cookie aktif', 'Cookies enabled'], n.cookieEnabled ? '✓' : '✗'], [['Online', 'Online'], n.onLine ? '✓' : '✗'], ['WebGL', (() => { try { return document.createElement('canvas').getContext('webgl2') ? 'WebGL 2' : 'WebGL 1' } catch { return '—' } })()], ['WebGPU', 'gpu' in n ? '✓' : '✗']] };
    },
  },
  'html-formatter': { fields: [area('src', ['HTML', 'HTML']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: '  ', options: [['  ', '2'], ['    ', '4'], ['\t', 'Tab']] }], run: v => ({ text: formatMarkup(v.src, v.indent, false), file: 'html' }), sample: { src: '<div><p>Halo <b>dunia</b></p><img src="a.png"><ul><li>Satu</li></ul></div>' }, expect: '<div>\n  <p>Halo <b>dunia</b></p>' },
  'html-minifier': { fields: [area('src', ['HTML', 'HTML'])], run: v => { const out = minifyHtml(v.src); return { text: out, note: [`${v.src.length} → ${out.length} karakter`, `${v.src.length} → ${out.length} characters`], file: 'html' } }, sample: { src: '<div>\n  <!-- catatan -->\n  <p>Halo</p>\n</div>' }, expect: '<div><p>Halo</p></div>' },
  'css-formatter': { fields: [area('src', ['CSS', 'CSS']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: '  ', options: [['  ', '2'], ['    ', '4'], ['\t', 'Tab']] }], run: v => ({ text: formatCss(v.src, v.indent), file: 'css' }), sample: { src: 'a{color:red;margin:0}@media (max-width:600px){a{color:blue}}' }, expect: 'a {\n  color: red;' },
  'css-minifier': { fields: [area('src', ['CSS', 'CSS'])], run: v => { const out = minifyCss(v.src); return { text: out, note: [`${v.src.length} → ${out.length} karakter`, `${v.src.length} → ${out.length} characters`], file: 'css' } }, sample: { src: 'a {\n  color: red;\n  margin: 0px;\n}\n/* catatan */' }, expect: 'a{color:red;margin:0}' },
  'html-playground': {
    fields: [area('html', ['HTML', 'HTML']), area('css', ['CSS', 'CSS'])],
    run: v => ({ html: `<!doctype html><meta charset="utf-8"><style>${v.css}</style>${v.html}`, note: ['Pratinjau tanpa JavaScript, terisolasi dari halaman.', 'Preview without JavaScript, isolated from the page.'] }),
    sample: { html: '<h1 class="judul">Halo</h1><p>Edit HTML dan CSS.</p>', css: '.judul{color:#174bd6;font-family:sans-serif}' }, expect: '<h1 class="judul">',
  },
  'css-playground': {
    fields: [area('css', ['CSS', 'CSS']), area('html', ['HTML uji', 'Test HTML'])],
    run: v => ({ html: `<!doctype html><meta charset="utf-8"><style>${v.css}</style>${v.html || '<div class="box">Box</div>'}` }),
    sample: { css: '.box{width:160px;height:100px;border-radius:16px;background:linear-gradient(135deg,#174bd6,#e11d48);color:#fff;display:grid;place-items:center;font:700 20px sans-serif}', html: '<div class="box">LaciKit</div>' }, expect: 'linear-gradient',
  },
  'sql-formatter': { fields: [area('sql', ['SQL', 'SQL']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: '  ', options: [['  ', '2'], ['    ', '4']] }, { id: 'upper', label: ['Kata kunci huruf besar', 'Uppercase keywords'], kind: 'check', value: true }], run: v => ({ text: formatSql(v.sql, v.indent, v.upper), file: 'sql' }), sample: { sql: "select id, name from users u left join orders o on o.user_id = u.id where u.active = 1 and o.total > 100 order by name;" }, expect: 'SELECT\n  id,\n  name\nFROM' },
  'sql-minifier': { fields: [area('sql', ['SQL', 'SQL'])], run: v => ({ text: minifySql(v.sql), file: 'sql' }), sample: { sql: "SELECT id,\n  name -- nama\nFROM users\nWHERE id = 1;" }, expect: 'SELECT id,name FROM users WHERE id=1;' },
  'xml-formatter': { fields: [area('src', ['XML', 'XML']), { id: 'indent', label: ['Indentasi', 'Indent'], kind: 'seg', value: '  ', options: [['  ', '2'], ['    ', '4'], ['\t', 'Tab']] }], run: v => ({ text: formatMarkup(v.src, v.indent, true), file: 'xml' }), sample: { src: '<?xml version="1.0"?><catalog><book id="1"><title>Laci</title></book></catalog>' }, expect: '<catalog>\n  <book id="1">\n    <title>Laci</title>' },
  'xml-validator': {
    fields: [area('src', ['XML', 'XML'])],
    run: (v, t) => {
      const s = String(v.src);
      if (!s.trim()) return '';
      const stack: string[] = [];
      const tags = s.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/g, '').matchAll(/<(\/?)([\w:.-]+)([^>]*?)(\/?)>|<|&(?!(\w+|#\d+|#x[\da-f]+);)/gi);
      for (const m of tags) {
        const line = s.slice(0, m.index).split('\n').length;
        if (m[0] === '<') throw new Error(t(`Baris ${line}: "<" tanpa tag.`, `Line ${line}: stray "<".`));
        if (m[0] === '&') throw new Error(t(`Baris ${line}: "&" harus ditulis &amp;.`, `Line ${line}: "&" must be written as &amp;.`));
        const attrs = m[3].match(/[\w:.-]+(\s*=\s*("[^"]*"|'[^']*'))?/g) ?? [];
        if (attrs.some(a => !a.includes('='))) throw new Error(t(`Baris ${line}: atribut tanpa nilai di <${m[2]}>.`, `Line ${line}: attribute without a value in <${m[2]}>.`));
        if (m[1]) { const open = stack.pop(); if (open !== m[2]) throw new Error(t(`Baris ${line}: </${m[2]}> tidak cocok dengan <${open ?? '?'}>.`, `Line ${line}: </${m[2]}> does not match <${open ?? '?'}>.`)) }
        else if (!m[4]) stack.push(m[2]);
      }
      if (stack.length) throw new Error(t(`Tag <${stack.pop()}> belum ditutup.`, `Tag <${stack.pop()}> is not closed.`));
      return { rows: [['Status', t('XML valid ✓', 'Valid XML ✓')]] };
    },
    sample: { src: '<a><b x="1">teks</b><c/></a>' }, expect: 'Valid XML',
  },
  'cron-helper': {
    fields: [{ id: 'expr', label: ['Ekspresi cron', 'Cron expression'], kind: 'text', value: '*/15 9-17 * * 1-5' }, { id: 'count', label: ['Jadwal berikutnya', 'Next runs'], kind: 'number', value: 8 }],
    run: (v, t) => {
      const next = cronNext(v.expr, new Date(), Math.min(50, Math.max(1, +v.count || 8)), t);
      return { rows: [[['Arti', 'Meaning'], cronText(v.expr, t('id', 'en') === 'id') || '—']], table: { head: ['#', t('Waktu lokal', 'Local time')], rows: next.map((d, i) => [i + 1, d.toLocaleString()]) } };
    },
    sample: { expr: '0 9 * * 1' }, expect: 'at 09:00',
  },
  'json-to-sql': {
    fields: [area('json', ['JSON (array objek)', 'JSON (array of objects)']), { id: 'table', label: ['Nama tabel', 'Table name'], kind: 'text', value: 'items' }, { id: 'style', label: ['Dialek', 'Dialect'], kind: 'seg', value: 'pg', options: [['pg', 'PostgreSQL'], ['mysql', 'MySQL'], ['mssql', 'SQL Server'], ['sqlite', 'SQLite']] }, { id: 'create', label: ['Sertakan CREATE TABLE', 'Include CREATE TABLE'], kind: 'check', value: true }, { id: 'batch', label: ['Satu INSERT banyak baris', 'One multi-row INSERT'], kind: 'check', value: true }],
    run: (v, t) => { let data; try { data = JSON.parse(v.json) } catch { throw new Error(t('JSON tidak valid.', 'Invalid JSON.')) } const rows = (Array.isArray(data) ? data : [data]).filter(r => r && typeof r === 'object'); return { text: (v.create ? createTable(v.table, rows, v.style) + '\n\n' : '') + inserts(v.table, rows, v.style, v.batch), file: 'sql' } },
    sample: { json: '[{"id":1,"name":"Laci","price":9.5},{"id":2,"name":"O\'Brien","price":null}]' }, expect: "(2, 'O''Brien', NULL)",
  },
  'csv-to-sql': {
    fields: [area('csv', ['CSV', 'CSV']), { id: 'table', label: ['Nama tabel', 'Table name'], kind: 'text', value: 'items' }, { id: 'style', label: ['Dialek', 'Dialect'], kind: 'seg', value: 'pg', options: [['pg', 'PostgreSQL'], ['mysql', 'MySQL'], ['mssql', 'SQL Server'], ['sqlite', 'SQLite']] }, { id: 'create', label: ['Sertakan CREATE TABLE', 'Include CREATE TABLE'], kind: 'check', value: true }],
    run: v => { const { rows } = parseCsv(v.csv); const [head, ...body] = rows; if (!head) return ''; const objs = body.map(r => Object.fromEntries(head.map((h, i) => { const x = r[i] ?? ''; return [h, x !== '' && !Number.isNaN(Number(x)) && !/^0\d/.test(x) ? Number(x) : x] }))); return { text: (v.create ? createTable(v.table, objs, v.style) + '\n\n' : '') + inserts(v.table, objs, v.style, true), file: 'sql' } },
    sample: { csv: 'id,name,city\n1,Andi,Bandung\n2,Sari,"Jakarta, ID"' }, expect: "(2, 'Sari', 'Jakarta, ID')",
  },
  'sql-insert-generator': {
    fields: [{ id: 'table', label: ['Nama tabel', 'Table name'], kind: 'text', value: 'users' }, ...genFields, { id: 'style', label: ['Dialek', 'Dialect'], kind: 'seg', value: 'pg', options: [['pg', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite']] }],
    run: (v, t) => ({ text: inserts(v.table, mockRows({ ...v, count: Math.min(+v.count || 1, 1000) }, t).rows, v.style, true), file: 'sql' }),
    sample: { count: 3 }, expect: 'INSERT INTO users (id, name, email, city, active) VALUES',
  },
  'sql-in-clause': {
    fields: [area('list', ['Nilai (satu per baris atau koma)', 'Values (one per line or comma)']), { id: 'quote', label: ['Kutip', 'Quote'], kind: 'seg', value: 'auto', options: [['auto', 'Auto'], ['always', ["Selalu '", "Always '"]], ['never', ['Tanpa', 'None']]] }, { id: 'unique', label: ['Hapus duplikat', 'Remove duplicates'], kind: 'check', value: true }, { id: 'column', label: ['Kolom (opsional)', 'Column (optional)'], kind: 'text' }],
    run: v => { let items = String(v.list).split(/[\n,]+/).map(s => s.trim()).filter(Boolean); if (v.unique) items = [...new Set(items)]; const vals = items.map(x => v.quote === 'never' || (v.quote === 'auto' && /^-?\d+(\.\d+)?$/.test(x)) ? x : `'${x.replace(/'/g, "''")}'`); return { text: `${v.column ? v.column + ' ' : ''}IN (${vals.join(', ')})`, note: [`${vals.length} nilai`, `${vals.length} values`], file: 'sql' } },
    sample: { list: '10\n20\nO\'Neil\n10', column: 'id' }, expect: "id IN (10, 20, 'O''Neil')",
  },
  'mock-data-generator': {
    fields: [...genFields, { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'json', options: [['json', 'JSON'], ['csv', 'CSV'], ['sql', 'SQL']] }],
    run: (v, t) => { const { rows } = mockRows(v, t); return v.format === 'csv' ? { text: toCsvText(rows), file: 'csv' } : v.format === 'sql' ? { text: inserts('mock', rows, 'pg', true), file: 'sql' } : { text: JSON.stringify(rows, null, 2), file: 'json' } },
    sample: { count: 2, seed: 7 }, expect: '"id": 1',
  },
  'mock-json': { fields: genFields, run: (v, t) => ({ text: JSON.stringify(mockRows(v, t).rows, null, 2), file: 'json' }), sample: { count: 2 }, expect: '"email":' },
  'mock-csv': { fields: genFields, run: (v, t) => ({ text: toCsvText(mockRows(v, t).rows), file: 'csv' }), sample: { count: 2 }, expect: 'id,name,email,city,active' },
};
export function toCsvText(rows: Record<string, unknown>[], d = ',') {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = (x: unknown) => { const s = x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x); return /[",\n\r;\t|]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s };
  return [cols.join(d), ...rows.map(r => cols.map(c => cell(r[c])).join(d))].join('\n');
}
export default specs;
