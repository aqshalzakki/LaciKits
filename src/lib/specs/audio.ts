import type { Spec, Field, Row, T } from './types.ts';
import { canvas } from './_img.ts';
import { audioField, decodePcm, encodeWav, wavInfo, wavName, frames, seconds, peak, rms, db, fromDb, gain, slice, reverse, toMono, resample, stretch, pitchShift, fade, removeSilence, concat, spectrogram, heat, noise, wave, mapCh, type Pcm } from './_audio.ts';

type L = [string, string];
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const bitsField: Field = { id: 'bits', label: ['Kedalaman bit', 'Bit depth'], kind: 'seg', value: 16, options: [[16, '16-bit'], [24, '24-bit'], [32, '32-bit float']] };
const RATE = 44100;
const mm = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
const wav = (p: Pcm, name: string, bits = 16) => ({ name, blob: encodeWav(p, bits as 16) });
const summary = (p: Pcm): Row[] => [[['Durasi', 'Duration'], mm(seconds(p))], [['Saluran', 'Channels'], p.ch.length], [['Sample rate', 'Sample rate'], `${p.rate} Hz`], [['Puncak', 'Peak'], `${db(peak(p)).toFixed(1)} dBFS`]];

/** One audio file in, one WAV out. */
function process(suffix: string, fields: Field[], fn: (p: Pcm, v: Record<string, any>, t: T) => Pcm | Promise<Pcm>, extra?: (before: Pcm, after: Pcm, v: Record<string, any>) => Row[]): Spec {
  return {
    browser: true, fields: [audioField(), ...fields, bitsField],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const src = await decodePcm(v.files[0], t), res = await fn(src, v, t);
      if (!frames(res)) throw new Error(t('Hasilnya kosong. Ubah pengaturan.', 'The result is empty. Change the settings.'));
      return { output: [wav(res, wavName(v.files[0].name, suffix), +v.bits)], rows: [...summary(res), ...(extra?.(src, res, v) ?? [])] };
    },
  };
}
function waveformSvgPng(p: Pcm, w: number, h: number, color: string, bg: string, sel?: [number, number]) {
  const [c, x] = canvas(w, h), m = toMono(p).ch[0], step = Math.max(1, Math.floor(m.length / w));
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (sel) { x.fillStyle = 'rgba(23,75,214,.18)'; x.fillRect(sel[0] / seconds(p) * w, 0, (sel[1] - sel[0]) / seconds(p) * w, h) }
  x.fillStyle = color;
  for (let px = 0; px < w; px++) { let lo = 0, hi = 0; for (let i = px * step; i < Math.min(m.length, (px + 1) * step); i++) { if (m[i] < lo) lo = m[i]; if (m[i] > hi) hi = m[i] } x.fillRect(px, h / 2 - hi * h / 2, 1, Math.max(1, (hi - lo) * h / 2)) }
  x.fillStyle = 'rgba(128,128,128,.4)'; x.fillRect(0, h / 2, w, 1);
  return c.convertToBlob({ type: 'image/png' });
}
const genSpec = (fields: Field[], make: (v: Record<string, any>, t: T) => Pcm, name: string): Spec['run'] => (v, t) => {
  const p = make(v, t);
  return { output: [wav(p, name, +v.bits)], rows: summary(p) };
};
const dur = (v: Record<string, any>, t: T, max = 600) => { const d = +v.duration; if (!(d > 0 && d <= max)) throw new Error(t(`Durasi 0–${max} detik.`, `Duration must be 0–${max} seconds.`)); return Math.round(d * RATE) };
const envelope = (c: Float32Array, ms: number) => { const f = Math.min(c.length >> 1, Math.round(ms * RATE / 1000)); for (let i = 0; i < f; i++) { const k = i / f; c[i] *= k; c[c.length - 1 - i] *= k } return c };

const DTMF: Record<string, [number, number]> = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], A: [697, 1633], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], B: [770, 1633], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], C: [852, 1633], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477], D: [941, 1633] };

const toneFields: Field[] = [range('freq', ['Frekuensi (Hz)', 'Frequency (Hz)'], 440, 20, 20000, 1), { id: 'wave', label: ['Bentuk gelombang', 'Waveform'], kind: 'seg', value: 'sine', options: [['sine', 'Sine'], ['square', 'Square'], ['saw', 'Saw'], ['triangle', 'Triangle']] }, range('duration', ['Durasi (detik)', 'Duration (s)'], 3, 1, 60), range('volume', ['Volume %', 'Volume %'], 50, 1, 100), bitsField];
const specs: Record<string, Spec> = {
  'tone-generator': {
    fields: toneFields,
    run: genSpec(toneFields, (v, t) => { const n = dur(v, t), f = +v.freq, c = new Float32Array(n), a = +v.volume / 100; for (let i = 0; i < n; i++) c[i] = wave(v.wave, i * f / RATE) * a; return { rate: RATE, ch: [envelope(c, 10)] } }, 'tone.wav'),
    sample: { freq: 1000, duration: 2 }, expect: 'Duration: 0:02.00',
  },
  'noise-generator': {
    fields: [{ id: 'kind', label: ['Jenis', 'Type'], kind: 'seg', value: 'pink', options: [['white', ['Putih', 'White']], ['pink', ['Pink', 'Pink']], ['brown', ['Brown', 'Brown']]] }, range('duration', ['Durasi (detik)', 'Duration (s)'], 30, 1, 600), range('volume', ['Volume %', 'Volume %'], 30, 1, 100), { id: 'stereo', label: ['Stereo', 'Stereo'], kind: 'check', value: true }, bitsField],
    run: genSpec([], (v, t) => { const n = dur(v, t), a = +v.volume / 100; const mk = (seed: number) => { const c = noise(v.kind, n, seed); let m = 0; for (const x of c) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) c[i] = c[i] / (m || 1) * a; return envelope(c, 30) }; return { rate: RATE, ch: v.stereo ? [mk(1), mk(2)] : [mk(1)] } }, 'noise.wav'),
    sample: { kind: 'brown', duration: 2 }, expect: 'Channels: 2',
  },
  'frequency-sweep': {
    fields: [range('from', ['Dari (Hz)', 'From (Hz)'], 20, 20, 20000), range('to', ['Sampai (Hz)', 'To (Hz)'], 20000, 20, 20000), range('duration', ['Durasi (detik)', 'Duration (s)'], 10, 1, 120), { id: 'curve', label: ['Kurva', 'Curve'], kind: 'seg', value: 'log', options: [['log', ['Logaritmik', 'Logarithmic']], ['lin', ['Linear', 'Linear']]] }, range('volume', ['Volume %', 'Volume %'], 40, 1, 100), bitsField],
    run: genSpec([], (v, t) => {
      const n = dur(v, t, 120), f0 = +v.from, f1 = +v.to, a = +v.volume / 100, c = new Float32Array(n); let ph = 0;
      for (let i = 0; i < n; i++) { const k = i / n, f = v.curve === 'log' ? f0 * (f1 / f0) ** k : f0 + (f1 - f0) * k; ph += f / RATE; c[i] = Math.sin(2 * Math.PI * ph) * a }
      return { rate: RATE, ch: [envelope(c, 20)] };
    }, 'sweep.wav'),
    sample: { from: 100, to: 2000, duration: 2 }, expect: 'Sample rate: 44100 Hz',
  },
  'binaural-beats': {
    fields: [range('base', ['Frekuensi dasar (Hz)', 'Carrier (Hz)'], 200, 60, 500), range('beat', ['Beat (Hz)', 'Beat (Hz)'], 10, 0.5, 40, 0.5), range('duration', ['Durasi (detik)', 'Duration (s)'], 60, 5, 600), range('volume', ['Volume %', 'Volume %'], 30, 1, 100), { id: 'bed', label: ['Tambah noise pink lembut', 'Add soft pink noise'], kind: 'check', value: false }, bitsField],
    run: (v, t) => {
      const n = dur(v, t), a = +v.volume / 100, L = new Float32Array(n), R = new Float32Array(n), fl = +v.base - +v.beat / 2, fr = +v.base + +v.beat / 2, bed = v.bed ? noise('pink', n, 5) : null;
      for (let i = 0; i < n; i++) { const b = bed ? bed[i] * .25 : 0; L[i] = (Math.sin(2 * Math.PI * fl * i / RATE) + b) * a; R[i] = (Math.sin(2 * Math.PI * fr * i / RATE) + b) * a }
      const p = { rate: RATE, ch: [envelope(L, 500), envelope(R, 500)] };
      return { output: [wav(p, 'binaural.wav', +v.bits)], rows: [...summary(p), [['Telinga kiri / kanan', 'Left / right ear'], `${fl} Hz / ${fr} Hz`], [['Band otak', 'Brainwave band'], +v.beat < 4 ? 'Delta' : +v.beat < 8 ? 'Theta' : +v.beat < 13 ? 'Alpha' : +v.beat < 30 ? 'Beta' : 'Gamma']], note: ['Pakai headphone. Efek ini bukan terapi medis.', 'Use headphones. This is not a medical treatment.'] };
    },
    sample: { base: 200, beat: 10, duration: 5 }, expect: 'Left / right ear: 195 Hz / 205 Hz',
  },
  'dtmf-generator': {
    fields: [{ id: 'digits', label: ['Nomor (0-9 * # A-D)', 'Digits (0-9 * # A-D)'], kind: 'text', value: '081234567890' }, range('tone', ['Lama nada (ms)', 'Tone (ms)'], 120, 40, 500, 10), range('gap', ['Jeda (ms)', 'Gap (ms)'], 80, 20, 500, 10), range('volume', ['Volume %', 'Volume %'], 50, 5, 100), bitsField],
    run: (v, t) => {
      const keys = [...String(v.digits).toUpperCase().replace(/[\s-]/g, '')];
      if (!keys.length) return '';
      const bad = keys.find(k => !DTMF[k]); if (bad) throw new Error(t(`Karakter "${bad}" tidak valid.`, `Invalid character "${bad}".`));
      const tn = Math.round(+v.tone * RATE / 1000), gp = Math.round(+v.gap * RATE / 1000), c = new Float32Array(keys.length * (tn + gp)), a = +v.volume / 200;
      keys.forEach((k, j) => { const [lo, hi] = DTMF[k], o = j * (tn + gp), part = new Float32Array(tn); for (let i = 0; i < tn; i++) part[i] = (Math.sin(2 * Math.PI * lo * i / RATE) + Math.sin(2 * Math.PI * hi * i / RATE)) * a; envelope(part, 3); c.set(part, o) });
      const p = { rate: RATE, ch: [c] };
      return { output: [wav(p, 'dtmf.wav', +v.bits)], rows: summary(p), table: { head: [t('Tombol', 'Key'), t('Rendah', 'Low'), t('Tinggi', 'High')], rows: [...new Set(keys)].map(k => [k, DTMF[k][0] + ' Hz', DTMF[k][1] + ' Hz']) } };
    },
    sample: { digits: '123#' }, expect: '1\t697 Hz\t1209 Hz',
  },
  'metronome': {
    fields: [range('bpm', ['Tempo (BPM)', 'Tempo (BPM)'], 100, 30, 300), range('beats', ['Ketukan per bar', 'Beats per bar'], 4, 1, 12), range('bars', ['Jumlah bar', 'Bars'], 8, 1, 64), { id: 'sub', label: ['Subdivisi', 'Subdivision'], kind: 'seg', value: 1, options: [[1, '♩'], [2, '♪♪'], [3, '3'], [4, '♬♬']] }, { id: 'sound', label: ['Suara', 'Sound'], kind: 'seg', value: 'click', options: [['click', 'Click'], ['wood', 'Wood'], ['beep', 'Beep']] }, range('volume', ['Volume %', 'Volume %'], 70, 5, 100), bitsField],
    run: (v, t) => {
      const spb = 60 / +v.bpm, step = spb / +v.sub, total = spb * +v.beats * +v.bars;
      if (total > 600) throw new Error(t('Maksimal 10 menit.', 'Maximum 10 minutes.'));
      const n = Math.round(total * RATE), c = new Float32Array(n), a = +v.volume / 100, ticks = Math.round(+v.beats * +v.bars * +v.sub);
      for (let k = 0; k < ticks; k++) {
        const down = k % (+v.beats * +v.sub) === 0, main = k % +v.sub === 0, f = v.sound === 'wood' ? (down ? 1000 : 700) : v.sound === 'beep' ? (down ? 1568 : 1046) : (down ? 1800 : 1200), len = Math.round(RATE * (v.sound === 'beep' ? .09 : .035)), amp = (down ? 1 : main ? .7 : .35) * a, o = Math.round(k * step * RATE);
        for (let i = 0; i < len && o + i < n; i++) { const e = Math.exp(-i / (len / (v.sound === 'beep' ? 2.5 : 5))); c[o + i] += (v.sound === 'click' ? Math.sin(2 * Math.PI * f * i / RATE) * .8 + (i < 40 ? (Math.random() * 2 - 1) * .4 : 0) : Math.sin(2 * Math.PI * f * i / RATE)) * e * amp }
      }
      const p = { rate: RATE, ch: [c] };
      return { output: [wav(p, `metronome-${v.bpm}bpm.wav`, +v.bits)], rows: [...summary(p), [['Ketukan', 'Beats'], ticks], [['Jarak ketukan', 'Beat interval'], `${(spb * 1000).toFixed(0)} ms`]] };
    },
    sample: { bpm: 120, beats: 4, bars: 2 }, expect: 'Beat interval: 500 ms',
  },

  'audio-inspector': {
    browser: true, fields: [audioField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], bytes = new Uint8Array(await f.arrayBuffer()), head = wavInfo(bytes), p = await decodePcm(f, t), len = frames(p);
      let clip = 0, silent = 0, dc = 0; const th = fromDb(-60);
      for (const c of p.ch) { for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a >= .999) clip++; if (a < th) silent++; dc += c[i] } }
      const total = len * p.ch.length, r = rms(p);
      const rows: [L | string, string | number][] = [[['Nama', 'Name'], f.name], [['Ukuran', 'Size'], (f.size / 1024).toFixed(1) + ' KB'], [['MIME', 'MIME'], f.type || '—'], ...summary(p), [['Bitrate rata-rata', 'Average bitrate'], `${Math.round(f.size * 8 / seconds(p) / 1000)} kbps`], ['RMS', `${db(r).toFixed(1)} dBFS`], [['Crest factor', 'Crest factor'], `${(db(peak(p)) - db(r)).toFixed(1)} dB`], [['Offset DC', 'DC offset'], (dc / total).toExponential(2)], [['Sampel clipping', 'Clipped samples'], clip], [['Senyap (< −60 dB)', 'Silence (< −60 dB)'], (silent / total * 100).toFixed(1) + '%']];
      if (head) rows.push([['Header WAV', 'WAV header'], `${head.format === 3 ? 'float' : 'PCM'} · ${head.bits}-bit · ${head.channels} ch · ${head.rate} Hz`]);
      return { rows, note: ['Sample rate di atas adalah hasil dekode browser (44,1 kHz); header WAV menunjukkan nilai asli file.', 'The sample rate above is the browser decode (44.1 kHz); the WAV header shows the file\'s own value.'] };
    },
  },
  'audio-waveform': {
    browser: true, fields: [audioField(), range('w', ['Lebar', 'Width'], 1200, 300, 3000, 100), range('h', ['Tinggi', 'Height'], 300, 80, 800, 20), { id: 'color', label: ['Warna', 'Color'], kind: 'color', value: '#174bd6' }, { id: 'bg', label: ['Latar', 'Background'], kind: 'color', value: '#ffffff' }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const p = await decodePcm(v.files[0], t);
      return { output: [{ name: wavName(v.files[0].name, 'waveform').replace('.wav', '.png'), blob: await waveformSvgPng(p, +v.w, +v.h, v.color, v.bg) }], rows: summary(p) };
    },
  },
  'audio-spectrogram': {
    browser: true, fields: [audioField(), { id: 'size', label: ['Resolusi frekuensi', 'Frequency resolution'], kind: 'seg', value: 2048, options: [[1024, 'Low'], [2048, 'Mid'], [4096, 'High']] }, range('floor', ['Lantai dB', 'Floor dB'], -90, -140, -40, 5), { id: 'log', label: ['Sumbu frekuensi logaritmik', 'Logarithmic frequency axis'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const p = await decodePcm(v.files[0], t), mono = toMono(p).ch[0], size = +v.size, cols = Math.min(1600, Math.max(1, Math.floor((mono.length - size) / (size / 4)) + 1)), hop = Math.max(size / 4, Math.floor((mono.length - size) / Math.max(1, cols - 1)));
      const rows = spectrogram(mono, size, hop), bins = size / 2, H = 512, L = 54, B = 26, W = rows.length + L, [c, x] = canvas(W + 10, H + B + 10);
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      const img = x.createImageData(rows.length, H), nyq = p.rate / 2, fmin = 30, binAt = (y: number) => { const k = 1 - y / (H - 1), f = v.log ? fmin * (nyq / fmin) ** k : k * nyq; return Math.min(bins - 1, Math.round(f / nyq * bins)) };
      for (let y = 0; y < H; y++) { const b = binAt(y); for (let col = 0; col < rows.length; col++) { const [r, g, bl] = heat((rows[col][b] - +v.floor) / (0 - +v.floor)); img.data.set([r, g, bl, 255], (y * rows.length + col) * 4) } }
      x.putImageData(img, L, 5);
      x.fillStyle = '#fff'; x.font = '11px sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle';
      for (const f of [100, 500, 1000, 2000, 5000, 10000, 20000].filter(f => f < nyq)) { const k = v.log ? Math.log(f / fmin) / Math.log(nyq / fmin) : f / nyq, y = 5 + (1 - k) * (H - 1); x.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), L - 6, y); x.fillRect(L - 3, y, 3, 1) }
      x.textAlign = 'center'; x.textBaseline = 'top';
      const total = seconds(p), step = total > 120 ? 30 : total > 30 ? 10 : total > 10 ? 2 : 1;
      for (let s = 0; s <= total; s += step) { const px = L + s / total * rows.length; x.fillRect(px, H + 5, 1, 4); x.fillText(String(s) + 's', px, H + 11) }
      return { output: [{ name: wavName(v.files[0].name, 'spectrogram').replace('.wav', '.png'), blob: await c.convertToBlob({ type: 'image/png' }) }], rows: summary(p) };
    },
  },
  'audio-trimmer': {
    browser: true, fields: [audioField(), { id: 'start', label: ['Mulai (detik)', 'Start (s)'], kind: 'number', value: 0, min: 0 }, { id: 'end', label: ['Selesai (detik, 0 = akhir)', 'End (s, 0 = end)'], kind: 'number', value: 0, min: 0 }, range('fadeMs', ['Fade tepi (ms)', 'Edge fade (ms)'], 10, 0, 500, 5), bitsField],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const p = await decodePcm(v.files[0], t), total = seconds(p), s = Math.max(0, +v.start || 0), e = +v.end > 0 ? Math.min(total, +v.end) : total;
      if (s >= e) throw new Error(t('Waktu mulai harus lebih kecil dari selesai.', 'Start must be before end.'));
      const out = fade(slice(p, s, e), +v.fadeMs / 1000, +v.fadeMs / 1000);
      return { output: [{ name: 'trim-preview.png', blob: await waveformSvgPng(p, 1000, 120, '#174bd6', '#ffffff', [s, e]) }, wav(out, wavName(v.files[0].name, 'trim'), +v.bits)], rows: [[['Total', 'Total'], mm(total)], [['Dipotong', 'Kept'], `${mm(s)} → ${mm(e)} (${mm(e - s)})`]] };
    },
  },
  'audio-volume': process('volume', [range('db', ['Penguat (dB)', 'Gain (dB)'], 6, -40, 40, 0.5), { id: 'limit', label: ['Cegah clipping (limiter lembut)', 'Prevent clipping (soft limiter)'], kind: 'check', value: true }], (p, v) => { const g = fromDb(+v.db), o = gain(p, g); return v.limit ? mapCh(o, c => c.map(x => Math.tanh(x))) : o }, (a, b) => [[['Puncak sebelum → sesudah', 'Peak before → after'], `${db(peak(a)).toFixed(1)} → ${db(peak(b)).toFixed(1)} dBFS`]]),
  'normalize-audio': process('normalized', [{ id: 'mode', label: ['Mode', 'Mode'], kind: 'seg', value: 'peak', options: [['peak', ['Puncak', 'Peak']], ['rms', 'RMS']] }, range('target', ['Target (dBFS)', 'Target (dBFS)'], -1, -30, 0, 0.5)], (p, v) => {
    const cur = v.mode === 'rms' ? rms(p) : peak(p); if (!cur) return p;
    let o = gain(p, fromDb(+v.target) / cur);
    // RMS targets can push peaks over full scale; scale back instead of clipping.
    const pk = peak(o); if (pk > 1) o = gain(o, 1 / pk);
    return o;
  }, (a, b) => [[['Puncak sebelum → sesudah', 'Peak before → after'], `${db(peak(a)).toFixed(1)} → ${db(peak(b)).toFixed(1)} dBFS`], ['RMS', `${db(rms(a)).toFixed(1)} → ${db(rms(b)).toFixed(1)} dBFS`]]),
  'audio-fade': process('fade', [range('inS', ['Fade in (detik)', 'Fade in (s)'], 2, 0, 30, 0.1), range('outS', ['Fade out (detik)', 'Fade out (s)'], 3, 0, 30, 0.1), { id: 'curve', label: ['Kurva', 'Curve'], kind: 'seg', value: 'linear', options: [['linear', 'Linear'], ['exp', 'Exp'], ['sine', 'Sine']] }], (p, v) => fade(p, +v.inS, +v.outS, v.curve)),
  'audio-speed': process('speed', [range('speed', ['Kecepatan', 'Speed'], 1.25, 0.25, 4, 0.05)], (p, v) => resample(p, +v.speed), (a, b) => [[['Durasi', 'Duration'], `${mm(seconds(a))} → ${mm(seconds(b))}`]]),
  'audio-tempo': process('tempo', [range('tempo', ['Tempo', 'Tempo'], 1.25, 0.5, 2, 0.05)], (p, v) => stretch(p, 1 / +v.tempo), (a, b) => [[['Durasi', 'Duration'], `${mm(seconds(a))} → ${mm(seconds(b))}`], [['Nada', 'Pitch'], 'unchanged']]),
  'audio-pitch': process('pitch', [range('semi', ['Semiton', 'Semitones'], 3, -12, 12, 0.5)], (p, v) => pitchShift(p, +v.semi), (a, b, v) => [[['Rasio frekuensi', 'Frequency ratio'], (2 ** (+v.semi / 12)).toFixed(4)], [['Durasi', 'Duration'], `${mm(seconds(a))} → ${mm(seconds(b))}`]]),
  'reverse-audio': process('reversed', [], p => reverse(p)),
  'stereo-to-mono': process('mono', [{ id: 'mode', label: ['Cara', 'Method'], kind: 'seg', value: 'mix', options: [['mix', ['Campur L+R', 'Mix L+R']], ['left', ['Kiri saja', 'Left only']], ['right', ['Kanan saja', 'Right only']]] }], (p, v) => v.mode === 'mix' || p.ch.length < 2 ? toMono(p) : { rate: p.rate, ch: [p.ch[v.mode === 'left' ? 0 : 1]] }),
  'remove-silence': process('trimmed', [range('th', ['Ambang senyap (dB)', 'Silence threshold (dB)'], -45, -80, -10), range('min', ['Senyap minimal (ms)', 'Minimum silence (ms)'], 400, 50, 3000, 50), range('keep', ['Sisakan (ms)', 'Keep (ms)'], 100, 0, 500, 10)], (p, v) => removeSilence(p, +v.th, +v.min, +v.keep).pcm, (a, b) => [[['Durasi', 'Duration'], `${mm(seconds(a))} → ${mm(seconds(b))}`], [['Dibuang', 'Removed'], `${(seconds(a) - seconds(b)).toFixed(2)} s`]]),
  'audio-converter': process('converted', [{ id: 'ch', label: ['Saluran', 'Channels'], kind: 'seg', value: 'keep', options: [['keep', ['Asli', 'Keep']], ['mono', 'Mono']] }, { id: 'rate', label: ['Sample rate', 'Sample rate'], kind: 'select', value: 44100, options: [[44100, '44.1 kHz'], [32000, '32 kHz'], [22050, '22.05 kHz'], [16000, '16 kHz'], [11025, '11.025 kHz'], [8000, '8 kHz']] }], (p, v) => {
    let o = v.ch === 'mono' ? toMono(p) : p; const r = +v.rate;
    if (r !== o.rate) { const k = o.rate / r; o = { rate: r, ch: resample(o, k).ch } }
    return o;
  }),
  'audio-joiner': {
    browser: true, fields: [audioField(true, ['Pilih file audio (urutan = urutan gabung)', 'Choose audio files (order = join order)']), range('gap', ['Jeda antar file (detik)', 'Gap between files (s)'], 0, 0, 10, 0.1), range('cross', ['Crossfade (detik)', 'Crossfade (s)'], 0, 0, 10, 0.1), bitsField],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      if (v.files.length < 2) throw new Error(t('Pilih minimal dua file.', 'Choose at least two files.'));
      const parts = []; for (const f of v.files as File[]) parts.push(await decodePcm(f, t));
      const out = concat(parts, +v.gap, +v.cross);
      return { output: [wav(out, 'joined.wav', +v.bits)], rows: [...summary(out), [['File', 'Files'], parts.length]] };
    },
  },
};
export default specs;
