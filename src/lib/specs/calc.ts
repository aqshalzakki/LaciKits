import type { Spec, T, Field, Row } from './types.ts';

type L = [string, string];
const n = (id: string, label: L, value: number | string = '', extra: Partial<Field> = {}): Field => ({ id, label, kind: 'number', value: value as number, ...extra });
const cur: Field = { id: 'cur', label: ['Mata uang', 'Currency'], kind: 'select', value: 'IDR', options: [['IDR', 'IDR (Rp)'], ['USD', 'USD ($)'], ['EUR', 'EUR (€)'], ['SGD', 'SGD'], ['MYR', 'MYR'], ['GBP', 'GBP (£)'], ['JPY', 'JPY (¥)'], ['AUD', 'AUD'], ['INR', 'INR (₹)']] };
const money = (x: number, c = 'IDR') => Number.isFinite(x) ? new Intl.NumberFormat(c === 'IDR' ? 'id-ID' : 'en-US', { style: 'currency', currency: c, maximumFractionDigits: ['IDR', 'JPY'].includes(c) ? 0 : 2 }).format(x) : '—';
const num = (x: number, d = 4) => Number.isFinite(x) ? (+x.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d }) : '—';
const pct = (x: number, d = 2) => Number.isFinite(x) ? num(x, d) + '%' : '—';
function need(t: T, ...vals: unknown[]) { if (vals.some(v => v === '' || v === null || v === undefined || !Number.isFinite(Number(v)))) throw new Error(t('Isi semua angka.', 'Fill in all numbers.')) }
const list = (s: string) => String(s).split(/[\s,;]+/).map(x => x.trim()).filter(Boolean).map(Number).filter(Number.isFinite);
const day = 864e5;
const parseDate = (s: string, t: T) => { const d = new Date(s.length <= 10 ? s + 'T00:00:00' : s); if (Number.isNaN(+d)) throw new Error(t('Tanggal tidak valid.', 'Invalid date.')); return d };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());

// Safe expression evaluator: numbers, + - * / ^ % !, parentheses, functions, constants and variables.
const fns: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, min: Math.min, max: Math.max, hypot: Math.hypot, pow: Math.pow, nroot: (x, r) => x < 0 && r % 2 ? -((-x) ** (1 / r)) : x ** (1 / r),
};
const trig = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan'];
function factorial(x: number) { if (!Number.isInteger(x) || x < 0) return NaN; if (x > 170) return Infinity; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r }
export function evaluate(src: string, vars: Record<string, number> = {}, deg = false): number {
  const toks = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z_]\w*|\*\*|[-+*/^%!(),]/gi);
  if (!toks || toks.join('') !== src.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi')) throw new Error('syntax');
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  const expect = (s: string) => { if (take() !== s) throw new Error('syntax') };
  function primary(): number {
    const tok = take();
    if (tok === undefined) throw new Error('syntax');
    if (tok === '(') { const v = expr(); expect(')'); return v }
    if (tok === '-') return -power();
    if (tok === '+') return power();
    if (/^\d|^\./.test(tok)) return parseFloat(tok);
    const name = tok.toLowerCase();
    if (peek() === '(') {
      take();
      const args: number[] = [];
      if (peek() !== ')') { args.push(expr()); while (peek() === ',') { take(); args.push(expr()) } }
      expect(')');
      if (trig.includes(name)) { const x = args[0]; return name.startsWith('a') ? (deg ? (Math as any)[name](x) * 180 / Math.PI : (Math as any)[name](x)) : (Math as any)[name](deg ? x * Math.PI / 180 : x) }
      if (fns[name]) return fns[name](...args);
      throw new Error('fn:' + tok);
    }
    if (name === 'pi') return Math.PI;
    if (name === 'e') return Math.E;
    if (name === 'phi') return (1 + Math.sqrt(5)) / 2;
    if (tok in vars) return vars[tok];
    throw new Error('var:' + tok);
  }
  function postfix(): number { let v = primary(); while (peek() === '!' || peek() === '%') { take() === '!' ? v = factorial(v) : v = v / 100 } return v }
  function power(): number { const b = postfix(); if (peek() === '^' || peek() === '**') { take(); return b ** unary() } return b }
  function unary(): number { if (peek() === '-') { take(); return -unary() } if (peek() === '+') { take(); return unary() } return power() }
  function term(): number {
    let v = unary();
    for (;;) {
      const op = peek();
      if (op === '*' || op === '/') { take(); const r = unary(); v = op === '*' ? v * r : v / r }
      else if (op === 'mod') { take(); v = v % unary() }
      else if (op === '(' || (op && /^[a-z_\d.]/i.test(op))) v = v * unary(); // implicit multiplication: 2pi, 3(4)
      else return v;
    }
  }
  function expr(): number { let v = term(); while (peek() === '+' || peek() === '-') { const op = take(); const r = term(); v = op === '+' ? v + r : v - r } return v }
  const v = expr();
  if (i < toks.length) throw new Error('syntax');
  return v;
}
const calcError = (e: unknown, t: T) => { const m = (e as Error).message; return new Error(m.startsWith('fn:') ? t(`Fungsi tidak dikenal: ${m.slice(3)}`, `Unknown function: ${m.slice(3)}`) : m.startsWith('var:') ? t(`Nama tidak dikenal: ${m.slice(4)}`, `Unknown name: ${m.slice(4)}`) : t('Ekspresi tidak valid.', 'Invalid expression.')) };
function gcd(a: number, b: number): number { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a }
function words(x: number, lang: 'id' | 'en'): string {
  if (!Number.isFinite(x)) return '';
  if (x < 0) return (lang === 'id' ? 'minus ' : 'minus ') + words(-x, lang);
  const i = Math.floor(x);
  if (lang === 'id') {
    const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    const f = (n: number): string => n < 12 ? s[n] : n < 20 ? f(n - 10) + ' belas' : n < 100 ? f(Math.floor(n / 10)) + ' puluh' + (n % 10 ? ' ' + f(n % 10) : '') : n < 200 ? 'seratus' + (n % 100 ? ' ' + f(n % 100) : '') : n < 1000 ? f(Math.floor(n / 100)) + ' ratus' + (n % 100 ? ' ' + f(n % 100) : '') : n < 2000 ? 'seribu' + (n % 1000 ? ' ' + f(n % 1000) : '') : n < 1e6 ? f(Math.floor(n / 1000)) + ' ribu' + (n % 1000 ? ' ' + f(n % 1000) : '') : n < 1e9 ? f(Math.floor(n / 1e6)) + ' juta' + (n % 1e6 ? ' ' + f(n % 1e6) : '') : n < 1e12 ? f(Math.floor(n / 1e9)) + ' miliar' + (n % 1e9 ? ' ' + f(n % 1e9) : '') : f(Math.floor(n / 1e12)) + ' triliun' + (n % 1e12 ? ' ' + f(n % 1e12) : '');
    return i === 0 ? 'nol' : f(i);
  }
  const s = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const f = (n: number): string => n < 20 ? s[n] : n < 100 ? tens[Math.floor(n / 10)] + (n % 10 ? '-' + s[n % 10] : '') : n < 1000 ? s[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + f(n % 100) : '')
    : [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']].map(([v, w]) => n >= (v as number) ? f(Math.floor(n / (v as number))) + ' ' + w + (n % (v as number) ? ' ' + f(n % (v as number)) : '') : '').find(Boolean)!;
  return i === 0 ? 'zero' : f(i);
}
const romanTable: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function amortize(principal: number, ratePct: number, months: number) {
  const r = ratePct / 100 / 12;
  const pay = r ? principal * r / (1 - (1 + r) ** -months) : principal / months;
  let bal = principal;
  const rows: (string | number)[][] = [];
  for (let m = 1; m <= months; m++) { const int = bal * r, prin = pay - int; bal = Math.max(0, bal - prin); rows.push([m, int, prin, bal]) }
  return { pay, rows, total: pay * months };
}
function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b), N = s.length, mean = s.reduce((a, b) => a + b, 0) / N;
  const q = (p: number) => { const h = (N - 1) * p, lo = Math.floor(h); return s[lo] + (s[Math.min(N - 1, lo + 1)] - s[lo]) * (h - lo) };
  const freq = new Map<number, number>(); s.forEach(x => freq.set(x, (freq.get(x) ?? 0) + 1));
  const top = Math.max(...freq.values());
  const varP = s.reduce((a, x) => a + (x - mean) ** 2, 0) / N, varS = N > 1 ? varP * N / (N - 1) : NaN;
  return { s, N, mean, q, sum: s.reduce((a, b) => a + b, 0), min: s[0], max: s[N - 1], median: q(0.5), mode: top > 1 ? [...freq].filter(([, c]) => c === top).map(([x]) => x).join(', ') : '—', varP, varS, sdP: Math.sqrt(varP), sdS: Math.sqrt(varS) };
}
const names = { id: ['Andi', 'Budi', 'Citra', 'Dewi', 'Eka', 'Fajar', 'Gita', 'Hadi', 'Indah', 'Joko', 'Kartika', 'Lukman', 'Maya', 'Nanda', 'Oki', 'Putri', 'Raka', 'Sari', 'Teguh', 'Utami', 'Wahyu', 'Yuni', 'Zahra', 'Bayu', 'Dimas', 'Laras', 'Nadia', 'Rizky', 'Tari', 'Wulan'],
  en: ['Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Oliver', 'Sophia', 'Elijah', 'Mia', 'James', 'Amelia', 'Lucas', 'Harper', 'Mason', 'Ella', 'Ethan', 'Aria', 'Logan', 'Chloe', 'Jack', 'Grace', 'Leo', 'Zoe', 'Henry', 'Nora', 'Owen', 'Lily', 'Ezra', 'Ruby', 'Caleb'] };
const lastNames = { id: ['Saputra', 'Wijaya', 'Santoso', 'Pratama', 'Lestari', 'Hidayat', 'Kusuma', 'Siregar', 'Nasution', 'Halim', 'Gunawan', 'Setiawan', 'Rahman', 'Utomo'], en: ['Smith', 'Johnson', 'Brown', 'Taylor', 'Lee', 'Martin', 'Clark', 'Walker', 'Hall', 'Young', 'King', 'Wright'] };
const rand = (max: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor(a[0] / 2 ** 32 * max) };
const zones = ['UTC', 'Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Bangkok', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Australia/Sydney', 'Pacific/Auckland'];
const zoneOptions = zones.map(z => [z, z.replace(/_/g, ' ')] as [string, string]);
function zoned(local: string, zone: string) {
  // Interpret a wall-clock time in `zone`: guess, then correct by the zone offset (twice for DST edges).
  const [d, tm = '00:00'] = local.split('T');
  let guess = Date.parse(`${d}T${tm.length === 5 ? tm + ':00' : tm}Z`);
  for (let k = 0; k < 2; k++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(guess).map(p => [p.type, p.value]));
    const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
    guess += Date.parse(`${d}T${tm.length === 5 ? tm + ':00' : tm}Z`) - shown;
  }
  return new Date(guess);
}
const fmtZone = (d: Date, z: string, lang: string) => new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { timeZone: z, dateStyle: 'medium', timeStyle: 'short' }).format(d);
const isoWeek = (d: Date) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dow = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dow); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return [x.getUTCFullYear(), Math.ceil(((+x - +y0) / day + 1) / 7)] };
const actWeek = (d: Date) => { const s = new Date(d); s.setHours(0, 0, 0, 0); return s };
function businessDays(a: Date, b: Date, holidays: Set<string>, sat: boolean) {
  let count = 0;
  const step = a <= b ? 1 : -1;
  for (const d = actWeek(a); step > 0 ? d <= b : d >= b; d.setDate(d.getDate() + step)) { const w = d.getDay(); if (w !== 0 && (sat || w !== 6) && !holidays.has(iso(d))) count++ }
  return count * step;
}
const durationParts = (ms: number, t: T) => { const s = Math.abs(ms) / 1000; return `${Math.floor(s / 86400)} ${t('hari', 'd')} ${Math.floor(s % 86400 / 3600)} ${t('jam', 'h')} ${Math.floor(s % 3600 / 60)} ${t('menit', 'm')} ${Math.round(s % 60)} ${t('detik', 's')}` };
function parseDuration(s: string) {
  const str = s.trim();
  if (/^-?\d+(:\d+){1,2}(\.\d+)?$/.test(str)) { const p = str.split(':').map(Number); return (p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]) * (str.startsWith('-') ? -1 : 1) }
  let total = 0, found = false;
  for (const m of str.matchAll(/(-?\d+(?:\.\d+)?)\s*(d|h|j|m|min|menit|s|detik|jam|hari|day|hour|minute|second)\w*/gi)) {
    found = true;
    const u = m[2].toLowerCase(), v = +m[1];
    total += v * (/^(d|hari|day)/.test(u) ? 86400 : /^(h|j|jam|hour)/.test(u) ? 3600 : /^(m|min|menit|minute)/.test(u) ? 60 : 1);
  }
  return found ? total : NaN;
}
const hms = (sec: number) => { const s = Math.abs(Math.round(sec)); return (sec < 0 ? '-' : '') + [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(x => String(x).padStart(2, '0')).join(':') };

const specs: Record<string, Spec> = {
  'scientific-calculator': {
    fields: [{ id: 'expr', label: ['Ekspresi', 'Expression'], kind: 'text', value: '' }, { id: 'angle', label: ['Sudut', 'Angle'], kind: 'seg', value: 'deg', options: [['deg', ['Derajat', 'Degrees']], ['rad', ['Radian', 'Radians']]] }],
    run: (v, t) => {
      if (!String(v.expr).trim()) return { note: ['Contoh: 2^10, sqrt(2), sin(30), 5!, 15% * 200', 'Examples: 2^10, sqrt(2), sin(30), 5!, 15% * 200'] };
      let r: number;
      try { r = evaluate(v.expr, {}, v.angle === 'deg') } catch (e) { throw calcError(e, t) }
      return { rows: [[['Hasil', 'Result'], num(r, 12)], ['Hex', Number.isInteger(r) ? (r < 0 ? '-' : '') + Math.abs(r).toString(16).toUpperCase() : '—'], [['Ilmiah', 'Scientific'], r.toExponential(8)]] };
    },
    sample: { expr: '2^10 + sqrt(16) * sin(30)' }, expect: 'Result: 1,026',
  },
  'scientific-calculator-pro': {
    fields: [{ id: 'lines', label: ['Baris perhitungan (x = 5 menyimpan variabel, ans = hasil sebelumnya)', 'Calculation lines (x = 5 stores a variable, ans = previous result)'], kind: 'area' }, { id: 'angle', label: ['Sudut', 'Angle'], kind: 'seg', value: 'deg', options: [['deg', ['Derajat', 'Degrees']], ['rad', ['Radian', 'Radians']]] }, { id: 'digits', label: ['Digit desimal', 'Decimal places'], kind: 'number', value: 10 }],
    run: (v, t) => {
      const vars: Record<string, number> = {};
      const rows: (string | number)[][] = [];
      for (const raw of String(v.lines).split('\n')) {
        const line = raw.replace(/#.*$|\/\/.*$/, '').trim();
        if (!line) continue;
        const m = line.match(/^([a-z_]\w*)\s*=(?!=)\s*(.+)$/i);
        try {
          const value = evaluate(m ? m[2] : line, vars, v.angle === 'deg');
          vars.ans = value;
          if (m) vars[m[1]] = value;
          rows.push([raw.trim(), num(value, Math.min(15, Math.max(0, +v.digits || 10)))]);
        } catch (e) { rows.push([raw.trim(), '⚠ ' + calcError(e, t).message]) }
      }
      return { table: { head: [t('Baris', 'Line'), t('Hasil', 'Result')], rows }, text: rows.map(r => `${r[0]} = ${r[1]}`).join('\n') };
    },
    sample: { lines: 'r = 3\nluas = pi * r^2\nans * 2\nhypot(3, 4)' }, expect: 'luas = pi * r^2 = 28.2743338823',
  },
  'percentage-calculator': {
    fields: [n('a', ['Nilai A', 'Value A'], 15), n('b', ['Nilai B', 'Value B'], 200)],
    run: (v, t) => { need(t, v.a, v.b); const a = +v.a, b = +v.b; return { rows: [[[`${a}% dari ${b}`, `${a}% of ${b}`], num(a / 100 * b)], [[`${a} adalah berapa % dari ${b}`, `${a} is what % of ${b}`], pct(a / b * 100)], [[`${b} + ${a}%`, `${b} + ${a}%`], num(b * (1 + a / 100))], [[`${b} − ${a}%`, `${b} − ${a}%`], num(b * (1 - a / 100))], [[`Perubahan ${a} → ${b}`, `Change ${a} → ${b}`], pct((b - a) / Math.abs(a) * 100)]] } },
    sample: { a: 15, b: 200 }, expect: '15% of 200: 30',
  },
  'percentage-change': {
    fields: [n('from', ['Nilai awal', 'Old value'], 80), n('to', ['Nilai baru', 'New value'], 100)],
    run: (v, t) => { need(t, v.from, v.to); const a = +v.from, b = +v.to; return { rows: [[['Perubahan', 'Change'], pct((b - a) / Math.abs(a) * 100)], [['Selisih', 'Difference'], num(b - a)], [['Selisih persen (simetris)', 'Percent difference (symmetric)'], pct(Math.abs(a - b) / ((a + b) / 2) * 100)], [['Rasio baru/awal', 'Ratio new/old'], num(b / a)]] } },
    sample: { from: 80, to: 100 }, expect: 'Change: 25%',
  },
  'ratio-calculator': {
    fields: [n('a', ['A', 'A'], 1920), n('b', ['B', 'B'], 1080), n('c', ['C (opsional, cari D)', 'C (optional, solve D)'], 1280)],
    run: (v, t) => { need(t, v.a, v.b); const a = +v.a, b = +v.b, g = Number.isInteger(a) && Number.isInteger(b) ? gcd(a, b) : 1; const rows: Row[] = [[['Rasio sederhana', 'Simplified'], `${a / g}:${b / g}`], [['Desimal', 'Decimal'], num(a / b, 6)]]; if (v.c !== '' && Number.isFinite(+v.c)) rows.push([[`${a}:${b} = ${v.c}:D`, `${a}:${b} = ${v.c}:D`], num(+v.c * b / a)]); return { rows } },
    sample: { a: 1920, b: 1080, c: 1280 }, expect: 'Simplified: 16:9',
  },
  'proportion-calculator': {
    fields: [n('a', ['A', 'A'], 3), n('b', ['B', 'B'], 4), n('c', ['C', 'C'], 9)],
    run: (v, t) => { need(t, v.a, v.b, v.c); return { rows: [['A/B = C/X → X', num(+v.b * +v.c / +v.a, 8)], [['Berbanding terbalik (A·B = C·X)', 'Inverse (A·B = C·X)'], num(+v.a * +v.b / +v.c, 8)]] } },
    sample: { a: 3, b: 4, c: 9 }, expect: 'A/B = C/X → X: 12',
  },
  'compound-interest': {
    fields: [n('p', ['Modal awal', 'Principal'], 10000000), n('rate', ['Bunga per tahun (%)', 'Annual rate (%)'], 6), n('years', ['Lama (tahun)', 'Years'], 5), { id: 'freq', label: ['Bunga dihitung', 'Compounded'], kind: 'select', value: 12, options: [[1, ['Tahunan', 'Yearly']], [4, ['Kuartalan', 'Quarterly']], [12, ['Bulanan', 'Monthly']], [365, ['Harian', 'Daily']]] }, n('add', ['Setoran per bulan', 'Monthly deposit'], 0), cur],
    run: (v, t) => {
      need(t, v.p, v.rate, v.years);
      const P = +v.p, r = +v.rate / 100, k = +v.freq, Y = +v.years, add = +v.add || 0, rows: (string | number)[][] = [];
      let bal = P, deposits = P;
      for (let m = 1; m <= Math.round(Y * 12); m++) { bal *= (1 + r / k) ** (k / 12); bal += add; deposits += add; if (m % 12 === 0) rows.push([m / 12, money(deposits, v.cur), money(bal - deposits, v.cur), money(bal, v.cur)]) }
      return { rows: [[['Saldo akhir', 'Final balance'], money(bal, v.cur)], [['Total setoran', 'Total deposits'], money(deposits, v.cur)], [['Total bunga', 'Total interest'], money(bal - deposits, v.cur)], [['Hasil efektif per tahun', 'Effective annual rate'], pct(((1 + r / k) ** k - 1) * 100)]], table: { head: [t('Tahun', 'Year'), t('Setoran', 'Deposits'), t('Bunga', 'Interest'), t('Saldo', 'Balance')], rows } };
    },
    sample: { p: 1000, rate: 10, years: 2, freq: 1, cur: 'USD' }, expect: 'Final balance: $1,210.00',
  },
  'simple-interest': {
    fields: [n('p', ['Modal', 'Principal'], 10000000), n('rate', ['Bunga per tahun (%)', 'Annual rate (%)'], 5), n('years', ['Lama (tahun)', 'Years'], 3), cur],
    run: (v, t) => { need(t, v.p, v.rate, v.years); const i = +v.p * +v.rate / 100 * +v.years; return { rows: [[['Bunga', 'Interest'], money(i, v.cur)], [['Total', 'Total'], money(+v.p + i, v.cur)], [['Bunga per bulan', 'Interest per month'], money(i / (+v.years * 12), v.cur)]] } },
    sample: { p: 1000, rate: 5, years: 2, cur: 'USD' }, expect: 'Interest: $100.00',
  },
  'cagr-calculator': {
    fields: [n('start', ['Nilai awal', 'Start value'], 100), n('end', ['Nilai akhir', 'End value'], 200), n('years', ['Tahun', 'Years'], 5)],
    run: (v, t) => { need(t, v.start, v.end, v.years); return { rows: [['CAGR', pct(((+v.end / +v.start) ** (1 / +v.years) - 1) * 100, 3)], [['Pertumbuhan total', 'Total growth'], pct((+v.end / +v.start - 1) * 100)]] } },
    sample: { start: 100, end: 200, years: 5 }, expect: 'CAGR: 14.87%',
  },
  'loan-calculator': {
    fields: [n('p', ['Pinjaman', 'Loan amount'], 50000000), n('rate', ['Bunga per tahun (%)', 'Annual rate (%)'], 10), n('months', ['Tenor (bulan)', 'Term (months)'], 24), cur],
    run: (v, t) => { need(t, v.p, v.rate, v.months); const a = amortize(+v.p, +v.rate, Math.round(+v.months)); return { rows: [[['Cicilan per bulan', 'Monthly payment'], money(a.pay, v.cur)], [['Total bayar', 'Total paid'], money(a.total, v.cur)], [['Total bunga', 'Total interest'], money(a.total - +v.p, v.cur)]], table: { head: [t('Bulan', 'Month'), t('Bunga', 'Interest'), t('Pokok', 'Principal'), t('Sisa', 'Balance')], rows: a.rows.map(r => [r[0], money(+r[1], v.cur), money(+r[2], v.cur), money(+r[3], v.cur)]) } } },
    sample: { p: 10000, rate: 12, months: 12, cur: 'USD' }, expect: 'Monthly payment: $888.49',
  },
  'emi-calculator': {
    fields: [n('p', ['Pokok pinjaman', 'Principal'], 100000000), n('rate', ['Bunga per tahun (%)', 'Annual rate (%)'], 9), n('years', ['Tenor (tahun)', 'Tenure (years)'], 5), cur],
    run: (v, t) => { need(t, v.p, v.rate, v.years); const a = amortize(+v.p, +v.rate, Math.round(+v.years * 12)); return { rows: [['EMI', money(a.pay, v.cur)], [['Total bunga', 'Total interest'], money(a.total - +v.p, v.cur)], [['Total bayar', 'Total payment'], money(a.total, v.cur)], [['Porsi bunga', 'Interest share'], pct((a.total - +v.p) / a.total * 100)]] } },
    sample: { p: 1000000, rate: 10, years: 1, cur: 'INR' }, expect: 'EMI: ₹87,915.89',
  },
  'mortgage-calculator': {
    fields: [n('price', ['Harga rumah', 'Home price'], 800000000), n('down', ['Uang muka (%)', 'Down payment (%)'], 20), n('rate', ['Bunga per tahun (%)', 'Annual rate (%)'], 8), n('years', ['Tenor (tahun)', 'Term (years)'], 20), n('extra', ['Biaya lain per bulan', 'Other monthly costs'], 0), cur],
    run: (v, t) => { need(t, v.price, v.down, v.rate, v.years); const loan = +v.price * (1 - +v.down / 100), a = amortize(loan, +v.rate, Math.round(+v.years * 12)); return { rows: [[['Pinjaman', 'Loan'], money(loan, v.cur)], [['Uang muka', 'Down payment'], money(+v.price - loan, v.cur)], [['Cicilan per bulan', 'Monthly payment'], money(a.pay + (+v.extra || 0), v.cur)], [['Total bunga', 'Total interest'], money(a.total - loan, v.cur)], [['Total bayar', 'Total paid'], money(a.total + +v.price - loan, v.cur)]] } },
    sample: { price: 300000, down: 20, rate: 6, years: 30, cur: 'USD' }, expect: 'Monthly payment: $1,438.92',
  },
  'discount-calculator': {
    fields: [n('price', ['Harga', 'Price'], 250000), n('d1', ['Diskon (%)', 'Discount (%)'], 20), n('d2', ['Diskon tambahan (%)', 'Extra discount (%)'], 0), n('tax', ['Pajak (%)', 'Tax (%)'], 0), cur],
    run: (v, t) => { need(t, v.price, v.d1); const after = +v.price * (1 - +v.d1 / 100) * (1 - (+v.d2 || 0) / 100), total = after * (1 + (+v.tax || 0) / 100); return { rows: [[['Harga akhir', 'Final price'], money(total, v.cur)], [['Hemat', 'You save'], money(+v.price - after, v.cur)], [['Diskon total', 'Total discount'], pct((1 - after / +v.price) * 100)]] } },
    sample: { price: 100, d1: 20, d2: 10, cur: 'USD' }, expect: 'Total discount: 28%',
  },
  'tip-calculator': {
    fields: [n('bill', ['Tagihan', 'Bill'], 300000), n('tip', ['Tip (%)', 'Tip (%)'], 10), n('people', ['Jumlah orang', 'People'], 3), { id: 'round', label: ['Bulatkan per orang', 'Round up per person'], kind: 'check' }, cur],
    run: (v, t) => { need(t, v.bill, v.tip, v.people); const tip = +v.bill * +v.tip / 100, total = +v.bill + tip; let each = total / Math.max(1, +v.people); if (v.round) each = Math.ceil(each / (v.cur === 'IDR' ? 1000 : 1)) * (v.cur === 'IDR' ? 1000 : 1); return { rows: [[['Tip', 'Tip'], money(tip, v.cur)], [['Total', 'Total'], money(total, v.cur)], [['Per orang', 'Per person'], money(each, v.cur)]] } },
    sample: { bill: 100, tip: 15, people: 2, cur: 'USD' }, expect: 'Per person: $57.50',
  },
  'split-bill': {
    fields: [n('bill', ['Total tagihan', 'Total bill'], 450000), n('tax', ['Pajak/layanan (%)', 'Tax/service (%)'], 11), { id: 'shares', label: ['Nama dan porsi (satu per baris, mis. Andi 2)', 'Names and shares (one per line, e.g. Ann 2)'], kind: 'area', value: 'Andi 1\nBudi 1\nCitra 1' }, cur],
    run: (v, t) => {
      need(t, v.bill);
      const people = String(v.shares).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)(?:\s+([\d.]+))?$/)!; return [m[1] || '?', m[2] ? +m[2] : 1] as [string, number] });
      if (!people.length) throw new Error(t('Tambahkan minimal satu orang.', 'Add at least one person.'));
      const total = +v.bill * (1 + (+v.tax || 0) / 100), weight = people.reduce((a, p) => a + p[1], 0);
      return { rows: [[['Total + pajak', 'Total + tax'], money(total, v.cur)]], table: { head: [t('Nama', 'Name'), t('Porsi', 'Share'), t('Bayar', 'Pays')], rows: people.map(([name, w]) => [name, w, money(total * w / weight, v.cur)]) } };
    },
    sample: { bill: 90, tax: 0, shares: 'Ann 1\nBob 2', cur: 'USD' }, expect: 'Bob\t2\t$60.00',
  },
  'vat-calculator': {
    fields: [n('amount', ['Jumlah', 'Amount'], 1000000), n('rate', ['Tarif PPN/VAT (%)', 'VAT rate (%)'], 11), { id: 'mode', label: ['Jumlah adalah', 'Amount is'], kind: 'seg', value: 'net', options: [['net', ['Sebelum pajak', 'Before tax']], ['gross', ['Sudah termasuk pajak', 'Including tax']]] }, cur],
    run: (v, t) => { need(t, v.amount, v.rate); const r = +v.rate / 100, net = v.mode === 'net' ? +v.amount : +v.amount / (1 + r); return { rows: [[['Sebelum pajak (DPP)', 'Net'], money(net, v.cur)], [['Pajak', 'Tax'], money(net * r, v.cur)], [['Total', 'Gross'], money(net * (1 + r), v.cur)]] } },
    sample: { amount: 111, rate: 11, mode: 'gross', cur: 'USD' }, expect: 'Net: $100.00',
  },
  'sip-calculator': {
    fields: [n('monthly', ['Investasi per bulan', 'Monthly investment'], 1000000), n('rate', ['Imbal hasil per tahun (%)', 'Expected annual return (%)'], 12), n('years', ['Lama (tahun)', 'Years'], 10), n('stepup', ['Kenaikan setoran per tahun (%)', 'Yearly step-up (%)'], 0), cur],
    run: (v, t) => { need(t, v.monthly, v.rate, v.years); const r = +v.rate / 100 / 12; let bal = 0, inv = 0, m = +v.monthly; for (let i = 1; i <= Math.round(+v.years * 12); i++) { bal = (bal + m) * (1 + r); inv += m; if (i % 12 === 0) m *= 1 + (+v.stepup || 0) / 100 } return { rows: [[['Nilai akhir', 'Final value'], money(bal, v.cur)], [['Total investasi', 'Invested'], money(inv, v.cur)], [['Keuntungan', 'Gains'], money(bal - inv, v.cur)]] } },
    sample: { monthly: 100, rate: 12, years: 1, cur: 'USD' }, expect: 'Final value: $1,280.93',
  },
  'inflation-calculator': {
    fields: [n('amount', ['Jumlah', 'Amount'], 1000000), n('rate', ['Inflasi per tahun (%)', 'Annual inflation (%)'], 3), n('years', ['Tahun', 'Years'], 10), cur],
    run: (v, t) => { need(t, v.amount, v.rate, v.years); const f = (1 + +v.rate / 100) ** +v.years; return { rows: [[['Harga di masa depan', 'Future cost'], money(+v.amount * f, v.cur)], [['Daya beli setara hari ini', 'Today\'s buying power'], money(+v.amount / f, v.cur)], [['Kenaikan harga total', 'Total price rise'], pct((f - 1) * 100)]] } },
    sample: { amount: 100, rate: 3, years: 10, cur: 'USD' }, expect: 'Future cost: $134.39',
  },
  'savings-goal': {
    fields: [n('goal', ['Target', 'Goal'], 50000000), n('now', ['Tabungan sekarang', 'Current savings'], 5000000), n('rate', ['Bunga per tahun (%)', 'Annual return (%)'], 4), n('months', ['Waktu (bulan)', 'Time (months)'], 24), cur],
    run: (v, t) => { need(t, v.goal, v.now, v.rate, v.months); const r = +v.rate / 100 / 12, N = Math.round(+v.months), fvNow = +v.now * (1 + r) ** N, need2 = +v.goal - fvNow; const pmt = need2 <= 0 ? 0 : r ? need2 * r / ((1 + r) ** N - 1) : need2 / N; return { rows: [[['Tabung per bulan', 'Save per month'], money(pmt, v.cur)], [['Total setoran', 'Total deposits'], money(pmt * N, v.cur)], [['Dari bunga', 'From interest'], money(+v.goal - +v.now - pmt * N, v.cur)]] } },
    sample: { goal: 1200, now: 0, rate: 0, months: 12, cur: 'USD' }, expect: 'Save per month: $100.00',
  },
  'rule-of-72': {
    fields: [n('rate', ['Bunga/imbal per tahun (%)', 'Annual rate (%)'], 8)],
    run: (v, t) => { need(t, v.rate); const r = +v.rate; return { rows: [[['Rule of 72 (tahun)', 'Rule of 72 (years)'], num(72 / r, 2)], [['Tepat (tahun)', 'Exact (years)'], num(Math.log(2) / Math.log(1 + r / 100), 2)], [['Rule of 114 (3×)', 'Rule of 114 (3×)'], num(114 / r, 2)], [['Rule of 144 (4×)', 'Rule of 144 (4×)'], num(144 / r, 2)]] } },
    sample: { rate: 8 }, expect: 'Rule of 72 (years): 9',
  },
  'unit-price': {
    fields: [{ id: 'items', label: ['Produk: nama, harga, jumlah (satu per baris)', 'Items: name, price, quantity (one per line)'], kind: 'area', value: 'Kecil, 15000, 250\nBesar, 52000, 1000' }, { id: 'unit', label: ['Satuan', 'Unit'], kind: 'text', value: 'g' }, cur],
    run: (v, t) => {
      const items = String(v.items).split('\n').map(l => l.split(',').map(s => s.trim())).filter(p => p.length >= 3 && Number.isFinite(+p[1]) && +p[2] > 0).map(([name, price, qty]) => ({ name, per: +price / +qty, price: +price, qty: +qty }));
      if (!items.length) throw new Error(t('Tulis: nama, harga, jumlah.', 'Write: name, price, quantity.'));
      const best = Math.min(...items.map(i => i.per));
      return { table: { head: [t('Produk', 'Item'), t('Harga', 'Price'), t('Jumlah', 'Qty'), t('Per', 'Per') + ' ' + v.unit, t('Per 100', 'Per 100') + ' ' + v.unit, ''], rows: items.map(i => [i.name, money(i.price, v.cur), i.qty, money(i.per, v.cur), money(i.per * 100, v.cur), i.per === best ? t('Termurah', 'Best value') : `+${pct((i.per / best - 1) * 100, 1)}`]) } };
    },
    sample: { items: 'A, 10, 100\nB, 18, 200', unit: 'g', cur: 'USD' }, expect: 'B\t$18.00\t200\t$0.09\t$9.00\tBest value',
  },
  'average-calculator': {
    fields: [{ id: 'xs', label: ['Angka (pisahkan spasi/koma/baris)', 'Numbers (space, comma or line separated)'], kind: 'area' }],
    run: (v, t) => { const xs = list(v.xs); if (!xs.length) return ''; const s = stats(xs); const geo = xs.every(x => x > 0) ? Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length) : NaN, harm = xs.every(x => x > 0) ? xs.length / xs.reduce((a, x) => a + 1 / x, 0) : NaN; return { rows: [[['Rata-rata', 'Mean'], num(s.mean, 6)], ['Median', num(s.median, 6)], [['Modus', 'Mode'], s.mode], [['Rata-rata geometrik', 'Geometric mean'], num(geo, 6)], [['Rata-rata harmonik', 'Harmonic mean'], num(harm, 6)], [['Jumlah', 'Sum'], num(s.sum, 6)], [['Banyak data', 'Count'], s.N]] } },
    sample: { xs: '2 4 4 4 5 5 7 9' }, expect: 'Mean: 5',
  },
  'weighted-average': {
    fields: [{ id: 'rows', label: ['Nilai dan bobot per baris (nilai bobot)', 'Value and weight per line (value weight)'], kind: 'area', value: '85 3\n90 2\n70 4' }],
    run: (v, t) => { const pairs = String(v.rows).split('\n').map(l => l.trim().split(/[\s,;]+/).map(Number)).filter(p => p.length >= 2 && p.every(Number.isFinite)); if (!pairs.length) return ''; const w = pairs.reduce((a, p) => a + p[1], 0); return { rows: [[['Rata-rata tertimbang', 'Weighted average'], num(pairs.reduce((a, p) => a + p[0] * p[1], 0) / w, 6)], [['Total bobot', 'Total weight'], num(w)], [['Rata-rata biasa', 'Plain average'], num(pairs.reduce((a, p) => a + p[0], 0) / pairs.length, 6)]] } },
    sample: { rows: '80 1\n100 3' }, expect: 'Weighted average: 95',
  },
  'statistics-calculator': {
    fields: [{ id: 'xs', label: ['Data angka', 'Numbers'], kind: 'area' }],
    run: v => { const xs = list(v.xs); if (!xs.length) return ''; const s = stats(xs); return { rows: [[['Banyak data', 'Count'], s.N], [['Jumlah', 'Sum'], num(s.sum, 6)], [['Rata-rata', 'Mean'], num(s.mean, 6)], ['Median', num(s.median, 6)], [['Modus', 'Mode'], s.mode], ['Min', num(s.min, 6)], ['Max', num(s.max, 6)], [['Jangkauan', 'Range'], num(s.max - s.min, 6)], ['Q1', num(s.q(0.25), 6)], ['Q3', num(s.q(0.75), 6)], ['IQR', num(s.q(0.75) - s.q(0.25), 6)], [['Simpangan baku (sampel)', 'Std dev (sample)'], num(s.sdS, 6)], [['Simpangan baku (populasi)', 'Std dev (population)'], num(s.sdP, 6)], [['Varians (sampel)', 'Variance (sample)'], num(s.varS, 6)]] } },
    sample: { xs: '2 4 4 4 5 5 7 9' }, expect: 'Std dev (population): 2',
  },
  'standard-deviation': {
    fields: [{ id: 'xs', label: ['Data angka', 'Numbers'], kind: 'area' }],
    run: v => { const xs = list(v.xs); if (xs.length < 2) return ''; const s = stats(xs); return { rows: [[['Simpangan baku sampel (s)', 'Sample std dev (s)'], num(s.sdS, 8)], [['Simpangan baku populasi (σ)', 'Population std dev (σ)'], num(s.sdP, 8)], [['Varians sampel', 'Sample variance'], num(s.varS, 8)], [['Varians populasi', 'Population variance'], num(s.varP, 8)], [['Rata-rata', 'Mean'], num(s.mean, 8)], [['Galat baku', 'Standard error'], num(s.sdS / Math.sqrt(s.N), 8)], [['Koefisien variasi', 'Coefficient of variation'], pct(s.sdS / s.mean * 100)]] } },
    sample: { xs: '2 4 4 4 5 5 7 9' }, expect: 'Population std dev (σ): 2',
  },
  'percentile-calculator': {
    fields: [{ id: 'xs', label: ['Data angka', 'Numbers'], kind: 'area' }, n('p', ['Persentil (0-100)', 'Percentile (0-100)'], 90), n('x', ['Nilai untuk dicari peringkatnya (opsional)', 'Value to rank (optional)'], '')],
    run: (v, t) => { const xs = list(v.xs); if (!xs.length) return ''; const s = stats(xs); const rows: Row[] = [[[`Persentil ke-${v.p}`, `P${v.p}`], num(s.q(Math.min(100, Math.max(0, +v.p)) / 100), 6)], ['P25', num(s.q(.25), 6)], ['P50', num(s.q(.5), 6)], ['P75', num(s.q(.75), 6)], ['P90', num(s.q(.9), 6)], ['P99', num(s.q(.99), 6)]]; if (v.x !== '' && Number.isFinite(+v.x)) rows.push([[`Peringkat persentil ${v.x}`, `Percentile rank of ${v.x}`], pct(s.s.filter(x => x < +v.x).length / s.N * 100 + s.s.filter(x => x === +v.x).length / s.N * 50, 1)]); return { rows } },
    sample: { xs: '1 2 3 4 5 6 7 8 9 10', p: 90 }, expect: 'P90: 9.1',
  },
  'prime-checker': {
    fields: [n('x', ['Bilangan bulat', 'Integer'], 97)],
    run: (v, t) => {
      need(t, v.x);
      let x = Math.floor(Math.abs(+v.x));
      if (x > Number.MAX_SAFE_INTEGER) throw new Error(t('Terlalu besar.', 'Too large.'));
      const isPrime = (k: number) => { if (k < 2) return false; if (k % 2 === 0) return k === 2; for (let d = 3; d * d <= k; d += 2) if (k % d === 0) return false; return true };
      const factors: number[] = [];
      for (let d = 2, r = x; r > 1 && d * d <= r; d++) while (r % d === 0) { factors.push(d); r /= d; if (d * d > r && r > 1) { factors.push(r); r = 1 } }
      if (!factors.length && x > 1) factors.push(x);
      let next = x + 1; while (!isPrime(next)) next++;
      let prev = x - 1; while (prev > 1 && !isPrime(prev)) prev--;
      return { rows: [[['Prima?', 'Prime?'], isPrime(x) ? t('Ya ✓', 'Yes ✓') : t('Bukan', 'No')], [['Faktorisasi', 'Factorization'], factors.join(' × ') || '—'], [['Prima berikutnya', 'Next prime'], next], [['Prima sebelumnya', 'Previous prime'], prev > 1 ? prev : '—']] };
    },
    sample: { x: 84 }, expect: 'Factorization: 2 × 2 × 3 × 7',
  },
  'gcd-lcm': {
    fields: [{ id: 'xs', label: ['Bilangan bulat', 'Integers'], kind: 'text', value: '12, 18, 30' }],
    run: (v, t) => { const xs = list(v.xs).map(Math.round); if (xs.length < 2) throw new Error(t('Masukkan minimal dua bilangan.', 'Enter at least two numbers.')); const g = xs.reduce(gcd); const l = xs.reduce((a, b) => Math.abs(a * b) / gcd(a, b)); return { rows: [['FPB / GCD', g], ['KPK / LCM', l]] } },
    sample: { xs: '12, 18, 30' }, expect: 'KPK / LCM: 180',
  },
  'factorial-calculator': {
    fields: [n('x', ['n', 'n'], 20)],
    run: (v, t) => { need(t, v.x); const k = Math.floor(+v.x); if (k < 0 || k > 5000) throw new Error(t('n harus 0-5000.', 'n must be 0-5000.')); let r = 1n; for (let i = 2n; i <= BigInt(k); i++) r *= i; const s = r.toString(); return { rows: [[`${k}!`, s.length > 60 ? s.slice(0, 20) + '…' + ` (${s.length} ${t('digit', 'digits')})` : s], [['Digit', 'Digits'], s.length], [['Nol di akhir', 'Trailing zeros'], s.length - s.replace(/0+$/, '').length]], text: s } },
    sample: { x: 20 }, expect: '2432902008176640000',
  },
  'exponent-calculator': {
    fields: [n('base', ['Basis', 'Base'], 2), n('exp', ['Pangkat', 'Exponent'], 10)],
    run: (v, t) => { need(t, v.base, v.exp); const r = (+v.base) ** +v.exp; const big = Number.isInteger(+v.base) && Number.isInteger(+v.exp) && +v.exp >= 0 && +v.exp <= 10000 ? (BigInt(+v.base) ** BigInt(+v.exp)).toString() : ''; return { rows: [[`${v.base}^${v.exp}`, big && big.length <= 40 ? big : num(r, 10)], [['Notasi ilmiah', 'Scientific'], r.toExponential(10)]], text: big.length > 40 ? big : undefined } },
    sample: { base: 2, exp: 10 }, expect: '2^10: 1024',
  },
  'logarithm-calculator': {
    fields: [n('x', ['x', 'x'], 1000), n('base', ['Basis (opsional)', 'Base (optional)'], 2)],
    run: (v, t) => { need(t, v.x); const x = +v.x; if (x <= 0) throw new Error(t('x harus lebih dari 0.', 'x must be greater than 0.')); const rows: Row[] = [['log₁₀', num(Math.log10(x), 10)], ['ln', num(Math.log(x), 10)], ['log₂', num(Math.log2(x), 10)]]; if (+v.base > 0 && +v.base !== 1) rows.push([`log_${v.base}`, num(Math.log(x) / Math.log(+v.base), 10)]); return { rows } },
    sample: { x: 1000, base: 10 }, expect: 'log₁₀: 3',
  },
  'modulo-calculator': {
    fields: [n('a', ['a', 'a'], -7), n('b', ['n', 'n'], 3)],
    run: (v, t) => { need(t, v.a, v.b); const a = +v.a, b = +v.b; return { rows: [[['a mod n (matematika)', 'a mod n (mathematical)'], ((a % b) + b) % b], [['a % n (JavaScript/C)', 'a % n (JavaScript/C)'], a % b], [['Hasil bagi bulat', 'Integer quotient'], Math.floor(a / b)]] } },
    sample: { a: -7, b: 3 }, expect: 'a mod n (mathematical): 2',
  },
  'quadratic-solver': {
    fields: [n('a', ['a', 'a'], 1), n('b', ['b', 'b'], -3), n('c', ['c', 'c'], 2)],
    run: (v, t) => {
      need(t, v.a, v.b, v.c);
      const a = +v.a, b = +v.b, c = +v.c;
      if (!a) { if (!b) throw new Error(t('Bukan persamaan.', 'Not an equation.')); return { rows: [['x', num(-c / b, 10)]] } }
      const D = b * b - 4 * a * c, vx = -b / (2 * a);
      const roots: Row[] = D >= 0 ? [['x₁', num((-b + Math.sqrt(D)) / (2 * a), 10)], ['x₂', num((-b - Math.sqrt(D)) / (2 * a), 10)]] : [['x₁', `${num(vx, 8)} + ${num(Math.sqrt(-D) / (2 * a), 8)}i`], ['x₂', `${num(vx, 8)} − ${num(Math.sqrt(-D) / (2 * a), 8)}i`]];
      return { rows: [...roots, [['Diskriminan', 'Discriminant'], num(D, 10)], [['Puncak', 'Vertex'], `(${num(vx, 6)}, ${num(a * vx * vx + b * vx + c, 6)})`]] };
    },
    sample: { a: 1, b: -3, c: 2 }, expect: 'x₁: 2',
  },
  'fraction-calculator': {
    fields: [{ id: 'expr', label: ['Ekspresi pecahan', 'Fraction expression'], kind: 'text', value: '1/2 + 3/4' }],
    run: (v, t) => {
      const toks = String(v.expr).replace(/\s+/g, ' ').trim().match(/-?\d+(?:\s+\d+\/\d+|\/\d+|\.\d+)?|[-+*/×÷()]/g);
      if (!toks) return '';
      type F = [bigint, bigint];
      const norm = ([a, b]: F): F => { if (b === 0n) throw new Error(t('Pembagian dengan nol.', 'Division by zero.')); const g = (x: bigint, y: bigint): bigint => y ? g(y, x % y) : x < 0n ? -x : x; const k = g(a, b) || 1n; const s = b < 0n ? -1n : 1n; return [a / k * s, b / k * s] };
      const parse = (s: string): F => { const mixed = s.match(/^(-?)(\d+)\s+(\d+)\/(\d+)$/); if (mixed) { const w = BigInt(mixed[2]), nn = BigInt(mixed[3]), d = BigInt(mixed[4]); return norm([(w * d + nn) * (mixed[1] ? -1n : 1n), d]) } if (s.includes('/')) { const [a, b] = s.split('/'); return norm([BigInt(a), BigInt(b)]) } if (s.includes('.')) { const d = 10n ** BigInt(s.split('.')[1].length); return norm([BigInt(s.replace('.', '')), d]) } return [BigInt(s), 1n] };
      let i = 0;
      const peek = () => toks[i];
      const prim = (): F => { const tok = toks[i++]; if (tok === '(') { const r = sum(); i++; return r } if (tok === '-') { const r = prim(); return [-r[0], r[1]] } if (!tok || !/\d/.test(tok)) throw new Error(t('Ekspresi tidak valid.', 'Invalid expression.')); return parse(tok) };
      const prod = (): F => { let r = prim(); while (['*', '/', '×', '÷'].includes(peek())) { const op = toks[i++], x = prim(); r = norm(op === '*' || op === '×' ? [r[0] * x[0], r[1] * x[1]] : [r[0] * x[1], r[1] * x[0]]) } return r };
      const sum = (): F => { let r = prod(); while (peek() === '+' || peek() === '-') { const op = toks[i++], x = prod(); r = norm([r[0] * x[1] + (op === '+' ? 1n : -1n) * x[0] * r[1], r[1] * x[1]]) } return r };
      const [a, b] = sum();
      const whole = a / b, rem = (a < 0n ? -a : a) % b;
      return { rows: [[['Pecahan', 'Fraction'], b === 1n ? `${a}` : `${a}/${b}`], [['Pecahan campuran', 'Mixed number'], b === 1n || whole === 0n ? (b === 1n ? `${a}` : `${a}/${b}`) : `${whole} ${rem}/${b}`], [['Desimal', 'Decimal'], num(Number(a) / Number(b), 10)]] };
    },
    sample: { expr: '1/2 + 3/4' }, expect: 'Fraction: 5/4',
  },
  'roman-numerals': {
    fields: [{ id: 'x', label: ['Angka atau angka Romawi', 'Number or Roman numeral'], kind: 'text', value: '2026' }],
    run: (v, t) => {
      const s = String(v.x).trim().toUpperCase();
      if (/^\d+$/.test(s)) { let k = +s; if (k < 1 || k > 3999) throw new Error(t('Rentang 1-3999.', 'Range 1-3999.')); let out = ''; for (const [val, sym] of romanTable) while (k >= val) { out += sym; k -= val } return { rows: [[['Romawi', 'Roman'], out]] } }
      if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || !s) throw new Error(t('Bukan angka Romawi yang valid.', 'Not a valid Roman numeral.'));
      let k = 0, i = 0; for (const [val, sym] of romanTable) while (s.startsWith(sym, i)) { k += val; i += sym.length }
      return { rows: [[['Angka', 'Number'], k]] };
    },
    sample: { x: 'MMXXVI' }, expect: 'Number: 2026',
  },
  'number-to-words': {
    fields: [n('x', ['Angka', 'Number'], 1250), { id: 'lang', label: ['Bahasa', 'Language'], kind: 'seg', value: 'id', options: [['id', 'Indonesia'], ['en', 'English']] }],
    run: (v, t) => { need(t, v.x); const x = +v.x; if (Math.abs(x) >= 1e15) throw new Error(t('Terlalu besar.', 'Too large.')); const dec = String(v.x).split('.')[1]; return words(x, v.lang) + (dec ? (v.lang === 'id' ? ' koma ' : ' point ') + [...dec].map(d => words(+d, v.lang)).join(' ') : '') },
    sample: { x: 1250, lang: 'id' }, expect: 'seribu dua ratus lima puluh',
  },
  'amount-in-words': {
    fields: [n('x', ['Jumlah', 'Amount'], 1500000), { id: 'lang', label: ['Bahasa', 'Language'], kind: 'seg', value: 'id', options: [['id', 'Indonesia'], ['en', 'English']] }, { id: 'unit', label: ['Satuan', 'Currency word'], kind: 'text', value: 'rupiah' }],
    run: (v, t) => { need(t, v.x); const x = Math.abs(+v.x), whole = Math.floor(x), cents = Math.round((x - whole) * 100); let s = words(whole, v.lang) + ' ' + v.unit; if (cents) s += (v.lang === 'id' ? ' ' : ' and ') + words(cents, v.lang) + (v.lang === 'id' ? ' sen' : ' cents'); s = s.charAt(0).toUpperCase() + s.slice(1); return { text: s, rows: [[['Untuk kuitansi', 'For receipts'], `# ${s} #`]] } },
    sample: { x: 1500000, lang: 'id', unit: 'rupiah' }, expect: 'Satu juta lima ratus ribu rupiah',
  },
  'random-number': {
    fields: [n('min', ['Minimum', 'Minimum'], 1), n('max', ['Maksimum', 'Maximum'], 100), n('count', ['Jumlah', 'Count'], 1, { min: 1, max: 1000 }), { id: 'unique', label: ['Tanpa pengulangan', 'No repeats'], kind: 'check' }, { id: 'sort', label: ['Urutkan', 'Sort'], kind: 'check' }],
    button: ['Acak lagi', 'Generate again'],
    run: (v, t) => { need(t, v.min, v.max); const lo = Math.ceil(Math.min(+v.min, +v.max)), hi = Math.floor(Math.max(+v.min, +v.max)), c = Math.min(1000, Math.max(1, Math.floor(+v.count) || 1)); if (v.unique && c > hi - lo + 1) throw new Error(t('Rentang terlalu kecil untuk angka unik.', 'Range too small for unique numbers.')); const out: number[] = []; const seen = new Set<number>(); while (out.length < c) { const x = lo + rand(hi - lo + 1); if (v.unique && seen.has(x)) continue; seen.add(x); out.push(x) } if (v.sort) out.sort((a, b) => a - b); return out.join(c > 20 ? '\n' : ', ') },
    sample: { min: 5, max: 5, count: 3 }, expect: '5, 5, 5',
  },
  'random-color': {
    fields: [n('count', ['Jumlah', 'Count'], 6, { min: 1, max: 100 }), { id: 'mode', label: ['Gaya', 'Style'], kind: 'seg', value: 'any', options: [['any', ['Bebas', 'Any']], ['pastel', 'Pastel'], ['vivid', ['Cerah', 'Vivid']], ['dark', ['Gelap', 'Dark']]] }],
    button: ['Acak lagi', 'Generate again'],
    run: v => {
      const hsl = (h: number, s: number, l: number) => { const k = (x: number) => (x + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (x: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(x) - 3, 9 - k(x), 1)))); return '#' + [f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, '0')).join('') };
      const cols = Array.from({ length: Math.min(100, Math.max(1, +v.count || 6)) }, () => { const h = rand(360); return v.mode === 'pastel' ? hsl(h, .6 + rand(20) / 100, .8 + rand(8) / 100) : v.mode === 'vivid' ? hsl(h, .85 + rand(15) / 100, .5) : v.mode === 'dark' ? hsl(h, .4 + rand(40) / 100, .18 + rand(12) / 100) : '#' + rand(0x1000000).toString(16).padStart(6, '0') });
      return { text: cols.join('\n'), svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols.length * 60} 60">${cols.map((c, i) => `<rect x="${i * 60}" width="60" height="60" fill="${c}"/>`).join('')}</svg>` };
    },
    sample: { count: 3 }, expect: /#[0-9a-f]{6}/,
  },
  'random-name': {
    fields: [n('count', ['Jumlah', 'Count'], 10, { min: 1, max: 500 }), { id: 'lang', label: ['Asal nama', 'Name style'], kind: 'seg', value: 'id', options: [['id', 'Indonesia'], ['en', 'English'], ['mix', ['Campur', 'Mixed']]] }, { id: 'full', label: ['Dengan nama belakang', 'With last name'], kind: 'check', value: true }],
    button: ['Acak lagi', 'Generate again'],
    run: v => Array.from({ length: Math.min(500, Math.max(1, +v.count || 10)) }, () => { const l = (v.lang === 'mix' ? (rand(2) ? 'id' : 'en') : v.lang) as 'id' | 'en'; return names[l][rand(names[l].length)] + (v.full ? ' ' + lastNames[l][rand(lastNames[l].length)] : '') }).join('\n'),
    sample: { count: 2 }, expect: /\w+ \w+\n\w+ \w+/,
  },
  'random-picker': {
    fields: [{ id: 'items', label: ['Pilihan (satu per baris)', 'Options (one per line)'], kind: 'area', value: '' }, n('count', ['Ambil berapa', 'Pick how many'], 1, { min: 1 }), { id: 'mode', label: ['Mode', 'Mode'], kind: 'seg', value: 'pick', options: [['pick', ['Pilih pemenang', 'Pick winners']], ['shuffle', ['Acak urutan', 'Shuffle']], ['teams', ['Bagi tim', 'Split teams']]] }],
    button: ['Acak lagi', 'Draw again'],
    run: (v, t) => {
      const items = String(v.items).split('\n').map(s => s.trim()).filter(Boolean);
      if (!items.length) return { note: ['Tulis pilihan, satu per baris.', 'Write the options, one per line.'] };
      for (let i = items.length - 1; i > 0; i--) { const j = rand(i + 1); [items[i], items[j]] = [items[j], items[i]] }
      const k = Math.max(1, Math.floor(+v.count) || 1);
      if (v.mode === 'shuffle') return items.join('\n');
      if (v.mode === 'teams') { const teams: string[][] = Array.from({ length: Math.min(k, items.length) }, () => []); items.forEach((x, i) => teams[i % teams.length].push(x)); return teams.map((tm, i) => `${t('Tim', 'Team')} ${i + 1}: ${tm.join(', ')}`).join('\n') }
      return items.slice(0, Math.min(k, items.length)).map((x, i) => `${i + 1}. ${x}`).join('\n');
    },
    sample: { items: 'Satu', count: 1 }, expect: '1. Satu',
  },
  'dice-roller': {
    fields: [{ id: 'dice', label: ['Dadu (notasi, mis. 2d6+3)', 'Dice (notation, e.g. 2d6+3)'], kind: 'text', value: '2d6' }, n('times', ['Lempar berapa kali', 'Rolls'], 1, { min: 1, max: 100 })],
    button: ['Lempar', 'Roll'],
    run: (v, t) => {
      const m = String(v.dice).replace(/\s/g, '').toLowerCase().match(/^(\d*)d(\d+|%)([+-]\d+)?$/);
      if (!m) throw new Error(t('Pakai format seperti 3d6, d20, 2d10+4.', 'Use a format like 3d6, d20, 2d10+4.'));
      const count = Math.min(100, +(m[1] || 1)), sides = m[2] === '%' ? 100 : +m[2], mod = +(m[3] ?? 0);
      if (sides < 2) throw new Error(t('Sisi minimal 2.', 'At least 2 sides.'));
      return Array.from({ length: Math.min(100, Math.max(1, +v.times || 1)) }, () => { const r = Array.from({ length: count }, () => 1 + rand(sides)); return `${r.join(' + ')}${mod ? ` ${mod > 0 ? '+' : '−'} ${Math.abs(mod)}` : ''} = ${r.reduce((a, b) => a + b, 0) + mod}` }).join('\n');
    },
    sample: { dice: '2d6+3' }, expect: /^\d \+ \d \+ 3 = \d+$/,
  },
  'bmi-calculator': {
    fields: [n('kg', ['Berat (kg)', 'Weight (kg)'], 65), n('cm', ['Tinggi (cm)', 'Height (cm)'], 170), { id: 'asia', label: ['Batas Asia-Pasifik', 'Asia-Pacific cut-offs'], kind: 'check', value: true }],
    run: (v, t) => { need(t, v.kg, v.cm); const m = +v.cm / 100, b = +v.kg / m / m; const cut = v.asia ? [18.5, 23, 25, 30] : [18.5, 25, 30, 35]; const cat = b < cut[0] ? t('Kurus', 'Underweight') : b < cut[1] ? t('Normal', 'Normal') : b < cut[2] ? t('Berlebih', 'Overweight') : b < cut[3] ? t('Obesitas I', 'Obese I') : t('Obesitas II', 'Obese II'); return { rows: [['BMI', num(b, 1)], [['Kategori', 'Category'], cat], [['Berat ideal', 'Healthy weight'], `${num(cut[0] * m * m, 1)}–${num((cut[1] - 0.1) * m * m, 1)} kg`]], note: ['Perkiraan umum, bukan diagnosis medis.', 'A general estimate, not a medical diagnosis.'] } },
    sample: { kg: 70, cm: 175, asia: false }, expect: 'BMI: 22.9',
  },
  'calorie-calculator': {
    fields: [{ id: 'sex', label: ['Jenis kelamin', 'Sex'], kind: 'seg', value: 'm', options: [['m', ['Pria', 'Male']], ['f', ['Wanita', 'Female']]] }, n('age', ['Usia', 'Age'], 30), n('kg', ['Berat (kg)', 'Weight (kg)'], 65), n('cm', ['Tinggi (cm)', 'Height (cm)'], 170),
      { id: 'act', label: ['Aktivitas', 'Activity'], kind: 'select', value: 1.375, options: [[1.2, ['Jarang olahraga', 'Sedentary']], [1.375, ['Ringan 1-3×/minggu', 'Light 1-3×/week']], [1.55, ['Sedang 3-5×/minggu', 'Moderate 3-5×/week']], [1.725, ['Berat 6-7×/minggu', 'Hard 6-7×/week']], [1.9, ['Sangat berat', 'Very hard']]] }],
    run: (v, t) => { need(t, v.age, v.kg, v.cm); const bmr = 10 * +v.kg + 6.25 * +v.cm - 5 * +v.age + (v.sex === 'm' ? 5 : -161), tdee = bmr * +v.act; return { rows: [['BMR', Math.round(bmr) + ' kcal'], [['Kebutuhan harian (TDEE)', 'Daily needs (TDEE)'], Math.round(tdee) + ' kcal'], [['Turun berat (−500)', 'Lose weight (−500)'], Math.round(tdee - 500) + ' kcal'], [['Naik berat (+300)', 'Gain weight (+300)'], Math.round(tdee + 300) + ' kcal']], note: ['Rumus Mifflin-St Jeor. Perkiraan, bukan saran medis.', 'Mifflin-St Jeor equation. An estimate, not medical advice.'] } },
    sample: { sex: 'm', age: 30, kg: 70, cm: 175, act: 1.2 }, expect: 'BMR: 1649 kcal',
  },
  'age-calculator': {
    fields: [{ id: 'birth', label: ['Tanggal lahir', 'Birth date'], kind: 'date', value: '2000-01-15' }, { id: 'on', label: ['Pada tanggal', 'On date'], kind: 'date', value: '' }],
    run: (v, t) => {
      const b = parseDate(v.birth, t), on = v.on ? parseDate(v.on, t) : parseDate(today(), t);
      if (on < b) throw new Error(t('Tanggal lahir setelah tanggal acuan.', 'Birth date is after the reference date.'));
      let y = on.getFullYear() - b.getFullYear(), m = on.getMonth() - b.getMonth(), d = on.getDate() - b.getDate();
      if (d < 0) { m--; d += new Date(on.getFullYear(), on.getMonth(), 0).getDate() }
      if (m < 0) { y--; m += 12 }
      const next = new Date(on.getFullYear(), b.getMonth(), b.getDate()); if (next < on) next.setFullYear(next.getFullYear() + 1);
      const days = Math.round((+on - +b) / day);
      return { rows: [[['Usia', 'Age'], `${y} ${t('tahun', 'years')} ${m} ${t('bulan', 'months')} ${d} ${t('hari', 'days')}`], [['Total hari', 'Total days'], days.toLocaleString()], [['Total minggu', 'Total weeks'], Math.floor(days / 7).toLocaleString()], [['Ulang tahun berikutnya', 'Next birthday'], `${Math.round((+next - +on) / day)} ${t('hari lagi', 'days left')}`], [['Hari lahir', 'Born on'], b.toLocaleDateString(t('id-ID', 'en-US'), { weekday: 'long' })]] };
    },
    sample: { birth: '2000-01-15', on: '2026-12-09' }, expect: 'Age: 26 years 10 months 24 days',
  },
  'date-difference': {
    fields: [{ id: 'a', label: ['Dari', 'From'], kind: 'date', value: '' }, { id: 'b', label: ['Sampai', 'To'], kind: 'date', value: '' }, { id: 'inc', label: ['Hitung hari terakhir', 'Include end date'], kind: 'check' }],
    run: (v, t) => { if (!v.a || !v.b) return { note: ['Pilih dua tanggal.', 'Pick two dates.'] }; const a = parseDate(v.a, t), b = parseDate(v.b, t); const days = Math.round((+b - +a) / day) + (v.inc ? Math.sign(+b - +a || 1) : 0); return { rows: [[['Selisih hari', 'Days'], days], [['Minggu', 'Weeks'], `${Math.trunc(days / 7)} ${t('minggu', 'weeks')} ${Math.abs(days % 7)} ${t('hari', 'days')}`], [['Bulan (perkiraan)', 'Months (approx.)'], num(days / 30.4375, 2)], [['Tahun (perkiraan)', 'Years (approx.)'], num(days / 365.2425, 3)], [['Hari kerja (Sen-Jum)', 'Weekdays (Mon-Fri)'], businessDays(a, b, new Set(), false)]] } },
    sample: { a: '2026-01-01', b: '2026-12-31' }, expect: 'Days: 364',
  },
  'add-days': {
    fields: [{ id: 'start', label: ['Tanggal mulai', 'Start date'], kind: 'date', value: '' }, n('days', ['Hari (+/−)', 'Days (+/−)'], 30), n('weeks', ['Minggu', 'Weeks'], 0), n('months', ['Bulan', 'Months'], 0), n('years', ['Tahun', 'Years'], 0), { id: 'business', label: ['Hanya hari kerja', 'Business days only'], kind: 'check' }],
    run: (v, t) => {
      const d = parseDate(v.start || today(), t);
      d.setFullYear(d.getFullYear() + (+v.years || 0)); d.setMonth(d.getMonth() + (+v.months || 0));
      let left = (+v.days || 0) + 7 * (+v.weeks || 0);
      if (v.business) { const step = Math.sign(left); while (left) { d.setDate(d.getDate() + step); if (d.getDay() % 6) left -= step } } else d.setDate(d.getDate() + left);
      return { rows: [[['Tanggal hasil', 'Result date'], iso(d)], [['Hari', 'Weekday'], d.toLocaleDateString(t('id-ID', 'en-US'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]] };
    },
    sample: { start: '2026-01-30', months: 1, days: 0 }, expect: 'Result date: 2026-03-02',
  },
  'working-days': {
    fields: [{ id: 'a', label: ['Dari', 'From'], kind: 'date', value: '' }, { id: 'b', label: ['Sampai', 'To'], kind: 'date', value: '' }, { id: 'sat', label: ['Sabtu hari kerja', 'Saturday is a workday'], kind: 'check' }, { id: 'hol', label: ['Hari libur (YYYY-MM-DD, satu per baris)', 'Holidays (YYYY-MM-DD, one per line)'], kind: 'area' }],
    run: (v, t) => { if (!v.a || !v.b) return { note: ['Pilih dua tanggal.', 'Pick two dates.'] }; const a = parseDate(v.a, t), b = parseDate(v.b, t); const hol = new Set(String(v.hol).split(/\s+/).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x))); const total = Math.abs(Math.round((+b - +a) / day)) + 1, work = Math.abs(businessDays(a, b, hol, v.sat)); return { rows: [[['Hari kerja', 'Working days'], work], [['Total hari (inklusif)', 'Total days (inclusive)'], total], [['Akhir pekan & libur', 'Weekends & holidays'], total - work]] } },
    sample: { a: '2026-12-01', b: '2026-12-31', hol: '2026-12-25' }, expect: 'Working days: 22',
  },
  'week-number': {
    fields: [{ id: 'date', label: ['Tanggal', 'Date'], kind: 'date', value: '' }],
    run: (v, t) => { const d = parseDate(v.date || today(), t), [y, w] = isoWeek(d); const start = new Date(d); start.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const end = new Date(start); end.setDate(start.getDate() + 6); const doy = Math.round((+actWeek(d) - +new Date(d.getFullYear(), 0, 1)) / day) + 1; return { rows: [[['Minggu ISO', 'ISO week'], `${y}-W${String(w).padStart(2, '0')}`], [['Rentang minggu', 'Week range'], `${iso(start)} → ${iso(end)}`], [['Hari ke-', 'Day of year'], doy], [['Kuartal', 'Quarter'], 'Q' + (Math.floor(d.getMonth() / 3) + 1)]] } },
    sample: { date: '2026-12-09' }, expect: 'ISO week: 2026-W50',
  },
  'iso-8601-formatter': {
    fields: [{ id: 'input', label: ['Tanggal/waktu (kosong = sekarang)', 'Date/time (empty = now)'], kind: 'text', value: '' }, { id: 'zone', label: ['Zona waktu', 'Time zone'], kind: 'select', value: 'UTC', options: zoneOptions }],
    run: (v, t) => {
      const s = String(v.input).trim();
      const d = !s ? new Date() : /^\d{10}$/.test(s) ? new Date(+s * 1000) : /^\d{13}$/.test(s) ? new Date(+s) : new Date(s);
      if (Number.isNaN(+d)) throw new Error(t('Tanggal tidak dikenali.', 'Unrecognised date.'));
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: v.zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' }).formatToParts(d).map(p => [p.type, p.value]));
      const off = parts.timeZoneName === 'GMT' ? '+00:00' : parts.timeZoneName.replace('GMT', '');
      const local = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
      const [wy, ww] = isoWeek(new Date(+parts.year, +parts.month - 1, +parts.day));
      return { rows: [[['ISO 8601 (UTC)', 'ISO 8601 (UTC)'], d.toISOString()], [['ISO 8601 dengan offset', 'ISO 8601 with offset'], local + off], [['Tanggal', 'Date'], local.slice(0, 10)], [['Minggu ISO', 'ISO week'], `${wy}-W${String(ww).padStart(2, '0')}-${(new Date(+parts.year, +parts.month - 1, +parts.day).getDay() || 7)}`], ['RFC 2822', d.toUTCString()], ['Unix', Math.floor(+d / 1000)]] };
    },
    sample: { input: '2026-12-09T10:30:00Z', zone: 'Asia/Jakarta' }, expect: 'ISO 8601 with offset: 2026-12-09T17:30:00+07:00',
  },
  'relative-time': {
    fields: [{ id: 'when', label: ['Tanggal & jam', 'Date & time'], kind: 'datetime', value: '' }, { id: 'lang', label: ['Bahasa', 'Language'], kind: 'seg', value: 'id', options: [['id', 'Indonesia'], ['en', 'English']] }],
    every: 1000,
    run: (v, t) => {
      if (!v.when) return { note: ['Pilih tanggal dan jam.', 'Pick a date and time.'] };
      const d = parseDate(v.when, t), diff = (+d - Date.now()) / 1000;
      const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
      const [u, s] = units.find(([, s]) => Math.abs(diff) >= s) ?? units[units.length - 1];
      const rtf = new Intl.RelativeTimeFormat(v.lang, { numeric: 'auto' });
      return { rows: [[['Relatif', 'Relative'], rtf.format(Math.round(diff / s), u)], [['Tepatnya', 'Exactly'], (diff < 0 ? '−' : '+') + durationParts(diff * 1000, t)]] };
    },
    sample: { when: '2000-01-01T00:00', lang: 'en' }, expect: 'years ago',
  },
  'duration-calculator': {
    fields: [{ id: 'items', label: ['Durasi (satu per baris: 1h 30m, 45:10, 2d)', 'Durations (one per line: 1h 30m, 45:10, 2d)'], kind: 'area', value: '1h 30m\n45:10\n-20m' }],
    run: (v, t) => { const secs = String(v.items).split('\n').map(s => s.trim()).filter(Boolean).map(parseDuration); if (secs.some(Number.isNaN)) throw new Error(t('Ada durasi yang tidak dikenali.', 'Some durations are not recognised.')); const total = secs.reduce((a, b) => a + b, 0); return { rows: [[['Total', 'Total'], hms(total)], [['Rinci', 'Breakdown'], durationParts(total * 1000, t)], [['Dalam menit', 'In minutes'], num(total / 60, 2)], [['Dalam jam', 'In hours'], num(total / 3600, 4)]] } },
    sample: { items: '1h 30m\n45:10\n-20m' }, expect: 'Total: 01:55:10',
  },
  'time-calculator': {
    fields: [{ id: 'start', label: ['Waktu', 'Time'], kind: 'time', value: '09:00' }, { id: 'op', label: ['Operasi', 'Operation'], kind: 'seg', value: '+', options: [['+', ['Tambah', 'Add']], ['-', ['Kurang', 'Subtract']], ['diff', ['Selisih ke', 'Difference to']]] }, { id: 'amount', label: ['Durasi (mis. 2h 45m)', 'Duration (e.g. 2h 45m)'], kind: 'text', value: '2h 45m', when: ['op', ['+', '-']] }, { id: 'end', label: ['Waktu akhir', 'End time'], kind: 'time', value: '17:30', when: ['op', ['diff']] }],
    run: (v, t) => {
      const toSec = (s: string) => { const [h, m, sec = 0] = s.split(':').map(Number); return h * 3600 + m * 60 + sec };
      if (v.op === 'diff') { let d = toSec(v.end) - toSec(v.start); if (d < 0) d += 86400; return { rows: [[['Selisih', 'Difference'], hms(d)], [['Dalam jam', 'In hours'], num(d / 3600, 2)]] } }
      const a = parseDuration(v.amount);
      if (Number.isNaN(a)) throw new Error(t('Durasi tidak dikenali.', 'Unrecognised duration.'));
      const total = toSec(v.start) + (v.op === '+' ? a : -a), dayShift = Math.floor(total / 86400);
      return { rows: [[['Hasil', 'Result'], hms(((total % 86400) + 86400) % 86400).slice(0, 5)], [['Hari', 'Day'], dayShift ? (dayShift > 0 ? '+' : '') + dayShift + ' ' + t('hari', 'day(s)') : t('Hari yang sama', 'Same day')]] };
    },
    sample: { start: '22:30', op: '+', amount: '3h' }, expect: 'Result: 01:30',
  },
  'timezone-converter': {
    fields: [{ id: 'when', label: ['Tanggal & jam', 'Date & time'], kind: 'datetime', value: '' }, { id: 'from', label: ['Dari zona', 'From zone'], kind: 'select', value: 'Asia/Jakarta', options: zoneOptions }],
    run: (v, t) => { const base = v.when || new Date().toISOString().slice(0, 16); const d = zoned(base, v.from); const lang = t('id', 'en'); return { table: { head: [t('Zona', 'Zone'), t('Waktu', 'Time')], rows: zones.map(z => [z.replace(/_/g, ' '), fmtZone(d, z, lang)]) } } },
    sample: { when: '2026-12-09T09:00', from: 'Asia/Jakarta' }, expect: 'UTC\t9 Dec 2026, 02:00',
  },
  'world-clock': {
    fields: [{ id: 'zones', label: ['Zona (satu per baris)', 'Zones (one per line)'], kind: 'area', value: 'Asia/Jakarta\nAsia/Tokyo\nEurope/London\nAmerica/New_York' }],
    every: 1000,
    run: (v, t) => { const now = new Date(); const lang = t('id', 'en'); return { table: { head: [t('Zona', 'Zone'), t('Waktu', 'Time'), 'UTC±'], rows: String(v.zones).split('\n').map(z => z.trim()).filter(Boolean).map(z => { try { return [z, new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { timeZone: z, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now), new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'shortOffset' }).formatToParts(now).find(p => p.type === 'timeZoneName')!.value] } catch { return [z, t('Zona tidak dikenal', 'Unknown zone'), ''] } }) } } },
    sample: { zones: 'UTC' }, expect: 'UTC\t',
  },
  'resolution-calculator': {
    fields: [n('w', ['Lebar (px)', 'Width (px)'], 1920), n('h', ['Tinggi (px)', 'Height (px)'], 1080), n('diag', ['Diagonal layar (inci, opsional)', 'Screen diagonal (inches, optional)'], 24), n('newW', ['Lebar baru (skala)', 'New width (scale)'], 1280)],
    run: (v, t) => { need(t, v.w, v.h); const w = +v.w, h = +v.h, g = gcd(w, h); const rows: Row[] = [[['Rasio aspek', 'Aspect ratio'], `${w / g}:${h / g}`], [['Megapiksel', 'Megapixels'], num(w * h / 1e6, 2)], [['Total piksel', 'Total pixels'], (w * h).toLocaleString('en')]]; if (+v.diag > 0) rows.push(['PPI', num(Math.hypot(w, h) / +v.diag, 1)]); if (+v.newW > 0) rows.push([[`Tinggi untuk lebar ${v.newW}`, `Height at width ${v.newW}`], Math.round(+v.newW * h / w)]); return { rows } },
    sample: { w: 1920, h: 1080, diag: 24, newW: 1280 }, expect: 'PPI: 91.8',
  },
  'dpi-calculator': {
    fields: [n('px', ['Piksel', 'Pixels'], 3000), n('dpi', ['DPI', 'DPI'], 300), n('size', ['Ukuran cetak (cm, opsional)', 'Print size (cm, optional)'], '')],
    run: (v, t) => { need(t, v.px, v.dpi); const inch = +v.px / +v.dpi; const rows: Row[] = [[['Ukuran cetak', 'Print size'], `${num(inch * 2.54, 2)} cm · ${num(inch, 2)} in`]]; if (+v.size > 0) rows.push([[`Piksel untuk ${v.size} cm @${v.dpi} DPI`, `Pixels for ${v.size} cm @${v.dpi} DPI`], Math.round(+v.size / 2.54 * +v.dpi)], [[`DPI jika dicetak ${v.size} cm`, `DPI if printed at ${v.size} cm`], num(+v.px / (+v.size / 2.54), 0)]); return { rows } },
    sample: { px: 3000, dpi: 300 }, expect: 'Print size: 25.4 cm · 10 in',
  },
  'aspect-ratio': {
    fields: [n('w', ['Lebar', 'Width'], 1920), n('h', ['Tinggi', 'Height'], 1080), n('newW', ['Lebar baru', 'New width'], ''), n('newH', ['Tinggi baru', 'New height'], '')],
    run: (v, t) => { need(t, v.w, v.h); const w = +v.w, h = +v.h, g = Number.isInteger(w) && Number.isInteger(h) ? gcd(w, h) : 1; const rows: Row[] = [[['Rasio', 'Ratio'], `${w / g}:${h / g}`], [['Desimal', 'Decimal'], num(w / h, 4)], ['CSS', `aspect-ratio: ${w / g} / ${h / g};`], [['Padding hack', 'Padding hack'], `padding-top: ${num(h / w * 100, 4)}%;`]]; if (+v.newW > 0) rows.push([[`Tinggi untuk lebar ${v.newW}`, `Height for width ${v.newW}`], num(+v.newW * h / w, 2)]); if (+v.newH > 0) rows.push([[`Lebar untuk tinggi ${v.newH}`, `Width for height ${v.newH}`], num(+v.newH * w / h, 2)]); return { rows, css: `aspect-ratio:${w}/${h};width:${w >= h ? 220 : Math.round(220 * w / h)}px;height:auto;background:#174bd6;color:#fff;border-radius:8px` } },
    sample: { w: 1920, h: 1080, newW: 1280 }, expect: 'Height for width 1280: 720',
  },
  'fuel-cost-calculator': {
    fields: [n('km', ['Jarak (km)', 'Distance (km)'], 150), n('eff', ['Konsumsi (km per liter)', 'Efficiency (km per liter)'], 12), n('price', ['Harga per liter', 'Price per liter'], 10000), { id: 'round', label: ['Pulang-pergi', 'Round trip'], kind: 'check' }, n('people', ['Dibagi berapa orang', 'Split between'], 1), cur],
    run: (v, t) => { need(t, v.km, v.eff, v.price); const km = +v.km * (v.round ? 2 : 1), liters = km / +v.eff, cost = liters * +v.price; return { rows: [[['Liter', 'Liters'], num(liters, 2)], [['Biaya', 'Cost'], money(cost, v.cur)], [['Per orang', 'Per person'], money(cost / Math.max(1, +v.people || 1), v.cur)], [['Per km', 'Per km'], money(cost / km, v.cur)]] } },
    sample: { km: 120, eff: 12, price: 2, cur: 'USD' }, expect: 'Cost: $20.00',
  },
  'electricity-cost-calculator': {
    fields: [n('watt', ['Daya (watt)', 'Power (watts)'], 350), n('hours', ['Jam per hari', 'Hours per day'], 8), n('rate', ['Tarif per kWh', 'Price per kWh'], 1444.7), n('qty', ['Jumlah perangkat', 'Devices'], 1), cur],
    run: (v, t) => { need(t, v.watt, v.hours, v.rate); const kwh = +v.watt * +v.hours * (+v.qty || 1) / 1000; return { rows: [[['kWh per hari', 'kWh per day'], num(kwh, 3)], [['Biaya per hari', 'Cost per day'], money(kwh * +v.rate, v.cur)], [['Per bulan (30 hari)', 'Per month (30 days)'], money(kwh * +v.rate * 30, v.cur)], [['Per tahun', 'Per year'], money(kwh * +v.rate * 365, v.cur)]] } },
    sample: { watt: 1000, hours: 1, rate: 0.2, cur: 'USD' }, expect: 'Per month (30 days): $6.00',
  },
  'pace-calculator': {
    fields: [{ id: 'dist', label: ['Jarak (km)', 'Distance (km)'], kind: 'number', value: 10 }, { id: 'time', label: ['Waktu (jj:mm:dd)', 'Time (hh:mm:ss)'], kind: 'text', value: '00:55:00' }],
    run: (v, t) => { const secs = parseDuration(v.time); need(t, v.dist); if (!(secs > 0)) throw new Error(t('Waktu tidak valid.', 'Invalid time.')); const km = +v.dist, p = secs / km; return { rows: [[['Pace per km', 'Pace per km'], hms(p).replace(/^00:/, '')], [['Pace per mil', 'Pace per mile'], hms(p * 1.609344).replace(/^00:/, '')], [['Kecepatan', 'Speed'], num(km / (secs / 3600), 2) + ' km/h'], [['Perkiraan 5K', '5K estimate'], hms(p * 5)], [['Perkiraan 21K', 'Half marathon'], hms(p * 21.0975)], [['Perkiraan 42K', 'Marathon'], hms(p * 42.195)]] } },
    sample: { dist: 10, time: '00:50:00' }, expect: 'Pace per km: 05:00',
  },
  'profit-margin': {
    fields: [n('cost', ['Modal/HPP', 'Cost'], 60000), n('price', ['Harga jual', 'Selling price'], 100000), cur],
    run: (v, t) => { need(t, v.cost, v.price); const p = +v.price - +v.cost; return { rows: [[['Laba kotor', 'Gross profit'], money(p, v.cur)], [['Margin', 'Margin'], pct(p / +v.price * 100)], [['Markup', 'Markup'], pct(p / +v.cost * 100)]] } },
    sample: { cost: 60, price: 100, cur: 'USD' }, expect: 'Margin: 40%',
  },
  'markup-calculator': {
    fields: [n('cost', ['Modal/HPP', 'Cost'], 60000), n('markup', ['Markup (%)', 'Markup (%)'], 50), cur],
    run: (v, t) => { need(t, v.cost, v.markup); const price = +v.cost * (1 + +v.markup / 100); return { rows: [[['Harga jual', 'Selling price'], money(price, v.cur)], [['Laba', 'Profit'], money(price - +v.cost, v.cur)], [['Margin', 'Margin'], pct((price - +v.cost) / price * 100)]] } },
    sample: { cost: 100, markup: 25, cur: 'USD' }, expect: 'Margin: 20%',
  },
  'break-even-calculator': {
    fields: [n('fixed', ['Biaya tetap', 'Fixed costs'], 10000000), n('price', ['Harga per unit', 'Price per unit'], 50000), n('variable', ['Biaya variabel per unit', 'Variable cost per unit'], 30000), cur],
    run: (v, t) => { need(t, v.fixed, v.price, v.variable); const cm = +v.price - +v.variable; if (cm <= 0) throw new Error(t('Harga harus lebih besar dari biaya variabel.', 'Price must exceed the variable cost.')); const units = +v.fixed / cm; return { rows: [[['Unit impas', 'Break-even units'], Math.ceil(units).toLocaleString()], [['Omzet impas', 'Break-even revenue'], money(Math.ceil(units) * +v.price, v.cur)], [['Margin kontribusi', 'Contribution margin'], money(cm, v.cur) + ` (${pct(cm / +v.price * 100)})`]] } },
    sample: { fixed: 1000, price: 50, variable: 30, cur: 'USD' }, expect: 'Break-even units: 50',
  },
  'revenue-calculator': {
    fields: [n('price', ['Harga per unit', 'Price per unit'], 75000), n('units', ['Unit terjual', 'Units sold'], 400), n('cost', ['Biaya per unit', 'Cost per unit'], 45000), n('discount', ['Diskon rata-rata (%)', 'Average discount (%)'], 0), cur],
    run: (v, t) => { need(t, v.price, v.units); const rev = +v.price * (1 - (+v.discount || 0) / 100) * +v.units, cost = (+v.cost || 0) * +v.units; return { rows: [[['Omzet', 'Revenue'], money(rev, v.cur)], [['Total biaya', 'Total cost'], money(cost, v.cur)], [['Laba kotor', 'Gross profit'], money(rev - cost, v.cur)], [['Margin', 'Margin'], pct((rev - cost) / rev * 100)]] } },
    sample: { price: 10, units: 100, cost: 6, cur: 'USD' }, expect: 'Gross profit: $400.00',
  },
  'commission-calculator': {
    fields: [n('sales', ['Penjualan', 'Sales'], 50000000), n('rate', ['Komisi (%)', 'Commission (%)'], 5), n('base', ['Gaji pokok', 'Base pay'], 0), n('tier', ['Target bonus (opsional)', 'Bonus threshold (optional)'], ''), n('tierRate', ['Komisi di atas target (%)', 'Rate above threshold (%)'], ''), cur],
    run: (v, t) => { need(t, v.sales, v.rate); const s = +v.sales, cap = +v.tier > 0 ? Math.min(s, +v.tier) : s; const com = cap * +v.rate / 100 + (+v.tier > 0 && s > +v.tier ? (s - +v.tier) * (+v.tierRate || +v.rate) / 100 : 0); return { rows: [[['Komisi', 'Commission'], money(com, v.cur)], [['Total pendapatan', 'Total earnings'], money(com + (+v.base || 0), v.cur)], [['Komisi efektif', 'Effective rate'], pct(com / s * 100)]] } },
    sample: { sales: 1000, rate: 10, cur: 'USD' }, expect: 'Commission: $100.00',
  },
  'roi-calculator': {
    fields: [n('invest', ['Investasi', 'Investment'], 10000000), n('ret', ['Nilai kembali', 'Return value'], 13000000), n('years', ['Lama (tahun, opsional)', 'Years (optional)'], ''), cur],
    run: (v, t) => { need(t, v.invest, v.ret); const r = (+v.ret - +v.invest) / +v.invest; const rows: Row[] = [['ROI', pct(r * 100)], [['Laba bersih', 'Net gain'], money(+v.ret - +v.invest, v.cur)]]; if (+v.years > 0) rows.push([['ROI per tahun', 'Annualised ROI'], pct(((+v.ret / +v.invest) ** (1 / +v.years) - 1) * 100)]); return { rows } },
    sample: { invest: 100, ret: 150, cur: 'USD' }, expect: 'ROI: 50%',
  },
  'roas-calculator': {
    fields: [n('revenue', ['Omzet dari iklan', 'Ad revenue'], 15000000), n('spend', ['Biaya iklan', 'Ad spend'], 3000000), n('margin', ['Margin laba (%)', 'Profit margin (%)'], 40), cur],
    run: (v, t) => { need(t, v.revenue, v.spend); const roas = +v.revenue / +v.spend; return { rows: [['ROAS', num(roas, 2) + '×'], [['ROAS (%)', 'ROAS (%)'], pct(roas * 100, 0)], [['ROAS impas', 'Break-even ROAS'], +v.margin > 0 ? num(100 / +v.margin, 2) + '×' : '—'], [['Laba setelah iklan', 'Profit after ads'], +v.margin > 0 ? money(+v.revenue * +v.margin / 100 - +v.spend, v.cur) : '—']] } },
    sample: { revenue: 500, spend: 100, margin: 50, cur: 'USD' }, expect: 'ROAS: 5×',
  },
  'conversion-rate': {
    fields: [n('visitors', ['Pengunjung', 'Visitors'], 12000), n('conv', ['Konversi', 'Conversions'], 300), n('value', ['Nilai per konversi', 'Value per conversion'], ''), cur],
    run: (v, t) => { need(t, v.visitors, v.conv); const r = +v.conv / +v.visitors; const rows: Row[] = [[['Tingkat konversi', 'Conversion rate'], pct(r * 100)], [['Pengunjung per konversi', 'Visitors per conversion'], num(1 / r, 1)]]; if (+v.value > 0) rows.push([['Nilai per pengunjung', 'Value per visitor'], money(r * +v.value, v.cur)]); return { rows } },
    sample: { visitors: 1000, conv: 25 }, expect: 'Conversion rate: 2.5%',
  },
  'ctr-calculator': {
    fields: [n('impr', ['Impresi', 'Impressions'], 50000), n('clicks', ['Klik', 'Clicks'], 900)],
    run: (v, t) => { need(t, v.impr, v.clicks); return { rows: [['CTR', pct(+v.clicks / +v.impr * 100, 3)], [['Impresi per klik', 'Impressions per click'], num(+v.impr / +v.clicks, 1)]] } },
    sample: { impr: 10000, clicks: 150 }, expect: 'CTR: 1.5%',
  },
  'cpm-calculator': {
    fields: [n('cost', ['Biaya', 'Cost'], 2000000), n('impr', ['Impresi', 'Impressions'], 400000), cur],
    run: (v, t) => { need(t, v.cost, v.impr); return { rows: [['CPM', money(+v.cost / +v.impr * 1000, v.cur)], [['Biaya per impresi', 'Cost per impression'], money(+v.cost / +v.impr, v.cur)]] } },
    sample: { cost: 50, impr: 10000, cur: 'USD' }, expect: 'CPM: $5.00',
  },
  'cpc-calculator': {
    fields: [n('cost', ['Biaya', 'Cost'], 2000000), n('clicks', ['Klik', 'Clicks'], 1600), n('conv', ['Konversi (opsional)', 'Conversions (optional)'], ''), cur],
    run: (v, t) => { need(t, v.cost, v.clicks); const rows: Row[] = [['CPC', money(+v.cost / +v.clicks, v.cur)]]; if (+v.conv > 0) rows.push([['Biaya per konversi (CPA)', 'Cost per conversion (CPA)'], money(+v.cost / +v.conv, v.cur)], [['Konversi dari klik', 'Click conversion rate'], pct(+v.conv / +v.clicks * 100)]); return { rows } },
    sample: { cost: 100, clicks: 50, cur: 'USD' }, expect: 'CPC: $2.00',
  },
  'salary-calculator': {
    fields: [n('amount', ['Gaji', 'Salary'], 8000000), { id: 'per', label: ['Per', 'Per'], kind: 'seg', value: 'month', options: [['hour', ['Jam', 'Hour']], ['day', ['Hari', 'Day']], ['month', ['Bulan', 'Month']], ['year', ['Tahun', 'Year']]] }, n('hours', ['Jam kerja per minggu', 'Hours per week'], 40), n('days', ['Hari kerja per minggu', 'Days per week'], 5), cur],
    run: (v, t) => { need(t, v.amount, v.hours, v.days); const h = +v.hours * 52, perYear = +v.amount * ({ hour: h, day: +v.days * 52, month: 12, year: 1 } as any)[v.per]; return { rows: [[['Per jam', 'Hourly'], money(perYear / h, v.cur)], [['Per hari', 'Daily'], money(perYear / (+v.days * 52), v.cur)], [['Per minggu', 'Weekly'], money(perYear / 52, v.cur)], [['Per bulan', 'Monthly'], money(perYear / 12, v.cur)], [['Per tahun', 'Yearly'], money(perYear, v.cur)]] } },
    sample: { amount: 52000, per: 'year', hours: 40, days: 5, cur: 'USD' }, expect: 'Hourly: $25.00',
  },
  'freelance-rate-calculator': {
    fields: [n('income', ['Target pendapatan bersih per tahun', 'Target net income per year'], 180000000), n('costs', ['Biaya usaha per tahun', 'Business costs per year'], 20000000), n('tax', ['Pajak (%)', 'Tax (%)'], 10), n('weeks', ['Minggu kerja per tahun', 'Working weeks per year'], 46), n('hours', ['Jam bisa ditagih per minggu', 'Billable hours per week'], 25), n('margin', ['Cadangan (%)', 'Buffer (%)'], 10), cur],
    run: (v, t) => { need(t, v.income, v.weeks, v.hours); const gross = (+v.income / (1 - (+v.tax || 0) / 100) + (+v.costs || 0)) * (1 + (+v.margin || 0) / 100); const billable = +v.weeks * +v.hours; return { rows: [[['Tarif per jam', 'Hourly rate'], money(gross / billable, v.cur)], [['Tarif per hari (8 jam)', 'Day rate (8 h)'], money(gross / billable * 8, v.cur)], [['Omzet per tahun yang dibutuhkan', 'Required yearly revenue'], money(gross, v.cur)], [['Jam ditagih per tahun', 'Billable hours per year'], billable]] } },
    sample: { income: 90000, costs: 10000, tax: 0, weeks: 50, hours: 20, margin: 0, cur: 'USD' }, expect: 'Hourly rate: $100.00',
  },
  'invoice-hours': {
    fields: [{ id: 'entries', label: ['Entri waktu (satu per baris: tugas, durasi)', 'Time entries (one per line: task, duration)'], kind: 'area', value: 'Desain, 2h 30m\nRevisi, 45m\nRapat, 1:15' }, n('rate', ['Tarif per jam', 'Hourly rate'], 150000), { id: 'roundTo', label: ['Bulatkan ke', 'Round to'], kind: 'seg', value: 0, options: [[0, ['Tidak', 'None']], [6, '6m'], [15, '15m'], [30, '30m']] }, cur],
    run: (v, t) => {
      const rows = String(v.entries).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.lastIndexOf(','); const task = i < 0 ? l : l.slice(0, i).trim(); let s = parseDuration(i < 0 ? '' : l.slice(i + 1)); if (Number.isNaN(s)) s = 0; if (+v.roundTo) s = Math.ceil(s / (+v.roundTo * 60)) * +v.roundTo * 60; return [task, s] as [string, number] });
      const total = rows.reduce((a, r) => a + r[1], 0);
      return { table: { head: [t('Tugas', 'Task'), t('Jam', 'Hours'), t('Jumlah', 'Amount')], rows: rows.map(([task, s]) => [task, num(s / 3600, 2), money(s / 3600 * +v.rate, v.cur)]) }, rows: [[['Total jam', 'Total hours'], num(total / 3600, 2)], [['Total tagihan', 'Total amount'], money(total / 3600 * +v.rate, v.cur)]] };
    },
    sample: { entries: 'A, 1h 30m\nB, 30m', rate: 100, cur: 'USD' }, expect: 'Total amount: $200.00',
  },
};
export default specs;
