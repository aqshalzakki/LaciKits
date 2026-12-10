import type { Spec, T } from './types.ts';
import { base32, unbase32 } from './dev.ts';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s) };
const b64url = (b: ArrayBuffer | Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const pem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${b64(der).match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----`;

// MD5 (RFC 1321). Kept for checksums; not for security.
export function md5(bytes: Uint8Array) {
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const len = bytes.length, total = ((len + 8 >> 6) + 1) * 64;
  const m = new Uint8Array(total); m.set(bytes); m[len] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, (len * 8) >>> 0, true); dv.setUint32(total - 4, Math.floor(len / 2 ** 29), true);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < total; o += 64) {
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      let f: number, g: number;
      if (r === 0) { f = (b & c) | (~b & d); g = i } else if (r === 1) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16 } else if (r === 2) { f = b ^ c ^ d; g = (3 * i + 5) % 16 } else { f = c ^ (b | ~d); g = (7 * i) % 16 }
      const tmp = d; d = c; c = b;
      const x = (a + f + K[i] + dv.getUint32(o + g * 4, true)) >>> 0, s = S[r * 4 + (i % 4)];
      b = (b + ((x << s) | (x >>> (32 - s)))) >>> 0; a = tmp;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  const out = new DataView(new ArrayBuffer(16));
  [a0, b0, c0, d0].forEach((v, i) => out.setUint32(i * 4, v, true));
  return new Uint8Array(out.buffer);
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 });
export const crc32 = (bytes: Uint8Array) => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 };
export async function digests(bytes: Uint8Array, upper = false, form = 'hex') {
  const out: [string, string][] = [];
  const show = (b: Uint8Array) => form === 'base64' ? b64(b) : upper ? hex(b).toUpperCase() : hex(b);
  out.push(['MD5', show(md5(bytes))]);
  for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) out.push([alg, show(new Uint8Array(await crypto.subtle.digest(alg, bytes as BufferSource)))]);
  const crc = crc32(bytes).toString(16).padStart(8, '0');
  out.push(['CRC32', upper ? crc.toUpperCase() : crc]);
  return out;
}
async function hmac(alg: string, key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: alg }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data as BufferSource));
}
function decodeJwt(token: string, t: T) {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length < 2) throw new Error(t('Token JWT punya 3 bagian dipisah titik.', 'A JWT has 3 dot-separated parts.'));
  const part = (s: string, name: string) => { try { return JSON.parse(new TextDecoder().decode(fromB64url(s))) } catch { throw new Error(t(`Bagian ${name} tidak valid.`, `Invalid ${name}.`)) } };
  return { header: part(parts[0], 'header'), payload: part(parts[1], 'payload'), parts };
}
const claimNames: Record<string, [string, string]> = { iss: ['Penerbit', 'Issuer'], sub: ['Subjek', 'Subject'], aud: ['Audiens', 'Audience'], exp: ['Kedaluwarsa', 'Expires'], nbf: ['Berlaku mulai', 'Not before'], iat: ['Diterbitkan', 'Issued at'], jti: ['ID token', 'Token ID'] };
function claimRows(payload: Record<string, any>, t: T): [string, string][] {
  return Object.entries(payload).map(([k, v]) => [claimNames[k] ? `${k} · ${t(...claimNames[k])}` : k,
    ['exp', 'nbf', 'iat', 'auth_time'].includes(k) && typeof v === 'number' ? `${v} → ${new Date(v * 1000).toISOString().replace('.000', '')}` : typeof v === 'object' ? JSON.stringify(v) : String(v)]);
}
async function verifyHs(token: string, alg: string, secret: string) {
  const [h, p, s] = token.trim().split('.');
  const hash = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[alg];
  if (!hash) return undefined;
  return b64url(await hmac(hash, enc.encode(secret), enc.encode(h + '.' + p))) === s;
}
function jwtWarnings(header: any, payload: any, t: T): string[] {
  const now = Date.now() / 1000, w: string[] = [];
  if (String(header.alg).toLowerCase() === 'none') w.push(t('alg "none": token tanpa tanda tangan, jangan dipercaya.', 'alg "none": unsigned token, never trust it.'));
  if (/^HS/.test(header.alg)) w.push(t('HMAC: siapa pun yang tahu secret bisa membuat token.', 'HMAC: anyone with the secret can mint tokens.'));
  if (payload.exp === undefined) w.push(t('Tidak ada exp: token tidak pernah kedaluwarsa.', 'No exp: the token never expires.'));
  else if (payload.exp < now) w.push(t('Token sudah kedaluwarsa.', 'The token has expired.'));
  else if (payload.iat && payload.exp - payload.iat > 86400 * 30) w.push(t('Masa berlaku lebih dari 30 hari.', 'Lifetime is longer than 30 days.'));
  if (payload.nbf && payload.nbf > now) w.push(t('Token belum berlaku (nbf).', 'The token is not valid yet (nbf).'));
  if (!payload.aud) w.push(t('Tidak ada aud: token bisa dipakai di layanan lain.', 'No aud: the token may be accepted by other services.'));
  const sensitive = Object.keys(payload).filter(k => /pass|secret|ssn|nik|card|cvv|pin/i.test(k));
  if (sensitive.length) w.push(t('Klaim sensitif terlihat: ', 'Sensitive-looking claims: ') + sensitive.join(', '));
  if (header.jku || header.x5u) w.push(t('Header jku/x5u: pastikan URL kunci diizinkan.', 'jku/x5u header: make sure the key URL is allow-listed.'));
  if (header.kid && /[/\\.]{2}|['";]/.test(header.kid)) w.push(t('kid mencurigakan (path traversal/injeksi).', 'Suspicious kid (path traversal/injection).'));
  return w;
}
async function totp(secret: Uint8Array, alg: string, digits: number, period: number, at: number) {
  const counter = Math.floor(at / 1000 / period), msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter >>> 0); new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const mac = await hmac(alg, secret, msg), o = mac[mac.length - 1] & 15;
  const code = ((mac[o] & 0x7f) << 24 | mac[o + 1] << 16 | mac[o + 2] << 8 | mac[o + 3]) % 10 ** digits;
  return String(code).padStart(digits, '0');
}
// OpenSSH wire helpers.
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b };
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out };
const sshStr = (b: Uint8Array | string) => { const x = typeof b === 'string' ? enc.encode(b) : b; return cat(u32(x.length), x) };
const mpint = (b: Uint8Array) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; const x = b.slice(i); return sshStr(x[0] & 0x80 ? cat(new Uint8Array([0]), x) : x) };
function opensshPrivate(type: string, pubBlob: Uint8Array, priv: Uint8Array, comment: string) {
  const check = crypto.getRandomValues(new Uint8Array(4));
  let body = cat(check, check, sshStr(type), priv, sshStr(comment));
  const pad = (8 - body.length % 8) % 8;
  body = cat(body, Uint8Array.from({ length: pad }, (_, i) => i + 1));
  const blob = cat(enc.encode('openssh-key-v1\0'), sshStr('none'), sshStr('none'), sshStr(''), u32(1), sshStr(pubBlob), sshStr(body));
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64(blob).match(/.{1,70}/g)!.join('\n')}\n-----END OPENSSH PRIVATE KEY-----`;
}
async function sshKeys(kind: string, comment: string, t: T) {
  if (kind === 'ed25519') {
    let pair: CryptoKeyPair;
    try { pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair } catch { throw new Error(t('Browser ini belum mendukung Ed25519. Pilih RSA.', 'This browser does not support Ed25519 yet. Choose RSA.')) }
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const seed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).slice(-32);
    const blob = cat(sshStr('ssh-ed25519'), sshStr(pub));
    return { pub: `ssh-ed25519 ${b64(blob)} ${comment}`.trim(), priv: opensshPrivate('ssh-ed25519', blob, cat(sshStr(pub), sshStr(cat(seed, pub))), comment), blob };
  }
  const bits = kind === 'rsa4096' ? 4096 : kind === 'rsa3072' ? 3072 : 2048;
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const j = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const [n, e, d, p, q, qi] = [j.n!, j.e!, j.d!, j.p!, j.q!, j.qi!].map(fromB64url);
  const blob = cat(sshStr('ssh-rsa'), mpint(e), mpint(n));
  return { pub: `ssh-rsa ${b64(blob)} ${comment}`.trim(), priv: opensshPrivate('ssh-rsa', blob, cat(mpint(n), mpint(e), mpint(d), mpint(qi), mpint(p), mpint(q)), comment), blob };
}
const fingerprint = async (blob: Uint8Array) => 'SHA256:' + b64(await crypto.subtle.digest('SHA-256', blob as BufferSource)).replace(/=+$/, '');
const keyNote: [string, string] = ['Kunci dibuat di browser ini dan tidak disimpan. Simpan kunci privat di tempat aman.', 'Keys are made in this browser and never stored. Keep the private key somewhere safe.'];

const specs: Record<string, Spec> = {
  'hash-generator': {
    fields: [{ id: 'text', label: ['Teks', 'Text'], kind: 'area' }, { id: 'key', label: ['Kunci HMAC (opsional)', 'HMAC key (optional)'], kind: 'text' }, { id: 'form', label: ['Format', 'Output'], kind: 'seg', value: 'hex', options: [['hex', 'Hex'], ['base64', 'Base64']] }, { id: 'upper', label: ['Huruf besar', 'Uppercase'], kind: 'check' }],
    run: async v => {
      const data = enc.encode(v.text);
      if (v.key) {
        const rows: [string, string][] = [];
        for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) { const m = await hmac(alg, enc.encode(v.key), data); rows.push(['HMAC-' + alg, v.form === 'base64' ? b64(m) : v.upper ? hex(m).toUpperCase() : hex(m)]) }
        return { rows };
      }
      return { rows: await digests(data, v.upper, v.form), note: ['MD5 dan SHA-1 hanya untuk checksum, bukan keamanan.', 'MD5 and SHA-1 are for checksums only, not security.'] };
    },
    sample: { text: 'abc' }, expect: 'SHA-256: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  },
  'jwt-decoder': {
    fields: [{ id: 'token', label: ['Token JWT', 'JWT token'], kind: 'area' }, { id: 'secret', label: ['Secret HMAC untuk verifikasi (opsional)', 'HMAC secret to verify (optional)'], kind: 'text' }],
    run: async (v, t) => {
      if (!String(v.token).trim()) return '';
      const { header, payload, parts } = decodeJwt(v.token, t);
      const ok = v.secret ? await verifyHs(v.token, header.alg, v.secret) : undefined;
      const rows: [string, string][] = [[t('Algoritma', 'Algorithm'), header.alg], [t('Tanda tangan', 'Signature'), ok === undefined ? (v.secret ? t('Verifikasi hanya untuk HS256/384/512', 'Verification supports HS256/384/512 only') : t('Belum diverifikasi', 'Not verified')) : ok ? t('Valid ✓', 'Valid ✓') : t('TIDAK valid ✗', 'NOT valid ✗')]];
      if (payload.exp) rows.push([t('Status', 'Status'), payload.exp * 1000 < Date.now() ? t('Kedaluwarsa', 'Expired') : t('Aktif', 'Active')]);
      return { rows, table: { head: ['Claim', 'Value'], rows: claimRows(payload, t) }, text: `// header\n${JSON.stringify(header, null, 2)}\n\n// payload\n${JSON.stringify(payload, null, 2)}\n\n// signature\n${parts[2] ?? ''}` };
    },
    sample: { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c', secret: 'your-256-bit-secret' }, expect: 'Signature: Valid ✓',
  },
  'jwt-inspect': {
    fields: [{ id: 'token', label: ['Token JWT', 'JWT token'], kind: 'area' }],
    run: (v, t) => {
      if (!String(v.token).trim()) return '';
      const { header, payload } = decodeJwt(v.token, t);
      const w = jwtWarnings(header, payload, t);
      return { rows: [[t('Algoritma', 'Algorithm'), header.alg], [t('Tipe', 'Type'), header.typ ?? '—'], [t('Temuan', 'Findings'), w.length]], text: w.length ? w.map(x => '⚠ ' + x).join('\n') : t('Tidak ada temuan umum.', 'No common issues found.'), table: { head: ['Claim', 'Value'], rows: claimRows(payload, t) } };
    },
    sample: { token: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiIsInBhc3N3b3JkIjoieCJ9.' }, expect: 'alg "none"',
  },
  'jwt-generator': {
    fields: [{ id: 'alg', label: ['Algoritma', 'Algorithm'], kind: 'seg', value: 'HS256', options: [['HS256', 'HS256'], ['HS384', 'HS384'], ['HS512', 'HS512']] }, { id: 'payload', label: ['Payload JSON', 'Payload JSON'], kind: 'area', value: '{\n  "sub": "123",\n  "name": "Laci"\n}' },
      { id: 'secret', label: ['Secret', 'Secret'], kind: 'text', value: '' }, { id: 'iat', label: ['Tambah iat', 'Add iat'], kind: 'check', value: true }, { id: 'exp', label: ['Berlaku (menit, 0 = tanpa exp)', 'Valid for (minutes, 0 = no exp)'], kind: 'number', value: 60 }],
    run: async (v, t) => {
      let payload;
      try { payload = JSON.parse(v.payload) } catch { throw new Error(t('Payload bukan JSON valid.', 'Payload is not valid JSON.')) }
      if (!v.secret) return { note: ['Isi secret untuk menandatangani.', 'Enter a secret to sign.'] };
      const now = Math.floor(Date.now() / 1000);
      if (v.iat) payload.iat ??= now;
      if (+v.exp > 0) payload.exp ??= now + Math.round(+v.exp * 60);
      const head = b64url(enc.encode(JSON.stringify({ alg: v.alg, typ: 'JWT' }))), body = b64url(enc.encode(JSON.stringify(payload)));
      const sig = b64url(await hmac({ HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[v.alg as 'HS256']!, enc.encode(v.secret), enc.encode(head + '.' + body)));
      return { text: `${head}.${body}.${sig}`, note: String(v.secret).length < 32 ? ['Secret pendek; pakai minimal 32 karakter acak.', 'Short secret; use at least 32 random characters.'] : undefined };
    },
    sample: { secret: 'rahasia-yang-cukup-panjang-untuk-hs256', iat: false, exp: 0 }, expect: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJuYW1lIjoiTGFjaSJ9.',
  },
  'totp-generator': {
    fields: [{ id: 'secret', label: ['Secret Base32 (kosong = buat baru)', 'Base32 secret (empty = new)'], kind: 'text' }, { id: 'digits', label: ['Digit', 'Digits'], kind: 'seg', value: 6, options: [[6, '6'], [8, '8']] },
      { id: 'period', label: ['Periode (detik)', 'Period (seconds)'], kind: 'seg', value: 30, options: [[30, '30'], [60, '60']] }, { id: 'alg', label: ['Algoritma', 'Algorithm'], kind: 'seg', value: 'SHA-1', options: [['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512']] },
      { id: 'issuer', label: ['Penerbit', 'Issuer'], kind: 'text', value: 'LaciKit' }, { id: 'account', label: ['Akun', 'Account'], kind: 'text', value: 'user@example.com' }],
    every: 1000,
    run: async (v, t) => {
      const raw = String(v.secret).trim();
      let key: Uint8Array;
      try { key = raw ? unbase32(raw) : new Uint8Array() } catch { throw new Error(t('Secret bukan Base32 yang valid.', 'The secret is not valid Base32.')) }
      if (!raw) return { note: ['Isi secret Base32, atau tempel secret baru ini:', 'Enter a Base32 secret, or use this new one:'], text: base32(crypto.getRandomValues(new Uint8Array(20))).replace(/=+$/, '') };
      const now = Date.now(), period = +v.period;
      const code = await totp(key, v.alg, +v.digits, period, now);
      const uri = `otpauth://totp/${encodeURIComponent(v.issuer)}:${encodeURIComponent(v.account)}?secret=${raw.replace(/\s|=/g, '').toUpperCase()}&issuer=${encodeURIComponent(v.issuer)}&algorithm=${v.alg.replace('-', '')}&digits=${v.digits}&period=${period}`;
      return { rows: [[t('Kode sekarang', 'Current code'), code], [t('Sisa detik', 'Seconds left'), period - Math.floor(now / 1000) % period], [t('Kode berikutnya', 'Next code'), await totp(key, v.alg, +v.digits, period, now + period * 1000)]], text: uri };
    },
    sample: { secret: 'JBSWY3DPEHPK3PXP' }, expect: /Current code: \d{6}/,
  },
  'key-pair-generator': {
    fields: [{ id: 'alg', label: ['Algoritma', 'Algorithm'], kind: 'select', value: 'P-256', options: [['P-256', 'ECDSA P-256'], ['P-384', 'ECDSA P-384'], ['Ed25519', 'Ed25519'], ['RSA-2048', 'RSA 2048'], ['RSA-4096', 'RSA 4096'], ['X25519', 'X25519 (ECDH)']] }, { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'pem', options: [['pem', 'PEM'], ['jwk', 'JWK']] }],
    button: ['Buat kunci baru', 'New key pair'],
    run: async (v, t) => {
      const a = String(v.alg);
      const params: any = a.startsWith('P-') ? { name: 'ECDSA', namedCurve: a } : a.startsWith('RSA') ? { name: 'RSASSA-PKCS1-v1_5', modulusLength: +a.slice(4), publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } : { name: a };
      let pair: CryptoKeyPair;
      try { pair = await crypto.subtle.generateKey(params, true, a === 'X25519' ? ['deriveBits'] : ['sign', 'verify']) as CryptoKeyPair } catch { throw new Error(t(`Browser ini belum mendukung ${a}.`, `This browser does not support ${a} yet.`)) }
      if (v.format === 'jwk') return { text: JSON.stringify({ publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey), privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey) }, null, 2), note: keyNote, file: 'json' };
      return { text: pem('PUBLIC KEY', await crypto.subtle.exportKey('spki', pair.publicKey)) + '\n\n' + pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey)), note: keyNote, file: 'pem' };
    },
    sample: { alg: 'P-256' }, expect: '-----BEGIN PUBLIC KEY-----',
  },
  'rsa-key-generator': {
    fields: [{ id: 'bits', label: ['Ukuran', 'Size'], kind: 'seg', value: 2048, options: [[2048, '2048'], [3072, '3072'], [4096, '4096']] }, { id: 'use', label: ['Kegunaan', 'Use'], kind: 'seg', value: 'sign', options: [['sign', ['Tanda tangan', 'Signing']], ['encrypt', ['Enkripsi (OAEP)', 'Encryption (OAEP)']]] }],
    button: ['Buat kunci baru', 'New key pair'],
    run: async v => {
      const pair = await crypto.subtle.generateKey(v.use === 'encrypt' ? { name: 'RSA-OAEP', modulusLength: +v.bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: +v.bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, v.use === 'encrypt' ? ['encrypt', 'decrypt'] : ['sign', 'verify']) as CryptoKeyPair;
      const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
      return { rows: [['Fingerprint (SHA-256)', b64(await crypto.subtle.digest('SHA-256', spki)).replace(/=+$/, '')]], text: pem('PUBLIC KEY', spki) + '\n\n' + pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey)), note: keyNote, file: 'pem' };
    },
    sample: { bits: 2048 }, expect: '-----BEGIN PRIVATE KEY-----',
  },
  'ssh-key-generator': {
    fields: [{ id: 'kind', label: ['Jenis', 'Type'], kind: 'seg', value: 'ed25519', options: [['ed25519', 'Ed25519'], ['rsa3072', 'RSA 3072'], ['rsa4096', 'RSA 4096']] }, { id: 'comment', label: ['Komentar', 'Comment'], kind: 'text', value: 'laci@laptop' }],
    button: ['Buat kunci baru', 'New key pair'],
    run: async (v, t) => {
      const k = await sshKeys(v.kind, String(v.comment).trim(), t);
      return { rows: [[t('Kunci publik', 'Public key'), k.pub], ['Fingerprint', await fingerprint(k.blob)]], text: k.priv, note: ['Simpan sebagai ~/.ssh/id_* (chmod 600). Kunci publik masuk ke authorized_keys.', 'Save as ~/.ssh/id_* (chmod 600). The public key goes into authorized_keys.'] };
    },
    sample: { kind: 'ed25519' }, expect: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5',
  },
};
export default specs;
