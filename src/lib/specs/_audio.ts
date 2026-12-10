// Audio toolkit shared by the media spec modules: PCM helpers, WAV codec, resampling, time stretching, FFT.
// Pure functions except decodePcm (needs the browser's decoder), so the generators can be tested in Node.
import type { Field, T } from './types.ts';

export type Pcm = { rate: number; ch: Float32Array[] };
export const audioAccept = 'audio/*,.wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba,.webm,.mp4';
export const audioField = (multiple = false, label: [string, string] = multiple ? ['Pilih file audio', 'Choose audio files'] : ['Pilih file audio', 'Choose an audio file']): Field => ({ id: 'files', kind: 'file', label, accept: audioAccept, multiple });
export const videoField = (): Field => ({ id: 'files', kind: 'file', label: ['Pilih video', 'Choose a video'], accept: 'video/*,.mp4,.webm,.mov,.m4v,.ogv,.mkv' });
export const wavName = (name: string | undefined, suffix: string) => `${(name ?? 'audio').replace(/\.[^.]+$/, '') || 'audio'}-${suffix}.wav`;

/** Decodes any format the browser supports. Output is resampled to 44.1 kHz by the decoder. */
export async function decodePcm(file: Blob, t: T): Promise<Pcm> {
  const data = await file.arrayBuffer();
  try {
    const Offline = (globalThis as any).OfflineAudioContext ?? (globalThis as any).webkitOfflineAudioContext;
    if (!Offline) throw new Error(t('Browser ini tidak mendukung Web Audio.', 'This browser does not support Web Audio.'));
    const buf: AudioBuffer = await new Offline(2, 1, 44100).decodeAudioData(data.slice(0));
    return { rate: buf.sampleRate, ch: Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).slice()) };
  } catch (e) { throw e instanceof Error && /Web Audio/.test(e.message) ? e : new Error(t('File ini tidak bisa didekode. Coba WAV, MP3, M4A, OGG atau FLAC.', 'This file could not be decoded. Try WAV, MP3, M4A, OGG or FLAC.')) }
}
export const frames = (p: Pcm) => p.ch[0]?.length ?? 0;
export const seconds = (p: Pcm) => frames(p) / p.rate;
export const mapCh = (p: Pcm, fn: (c: Float32Array) => Float32Array): Pcm => ({ rate: p.rate, ch: p.ch.map(fn) });

/** 16/24-bit PCM or 32-bit float WAV. */
export function encodeWav(p: Pcm, bits: 16 | 24 | 32 = 16): Blob {
  const n = frames(p), c = p.ch.length, bytes = bits / 8, size = n * c * bytes, buf = new ArrayBuffer(44 + size), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) };
  str(0, 'RIFF'); v.setUint32(4, 36 + size, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, c, true); v.setUint32(24, p.rate, true); v.setUint32(28, p.rate * c * bytes, true); v.setUint16(32, c * bytes, true); v.setUint16(34, bits, true);
  str(36, 'data'); v.setUint32(40, size, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) {
    const x = Math.max(-1, Math.min(1, p.ch[k][i]));
    if (bits === 32) { v.setFloat32(o, p.ch[k][i], true); o += 4 }
    else if (bits === 24) { const s = Math.round(x * 8388607); v.setUint8(o, s & 255); v.setUint8(o + 1, s >> 8 & 255); v.setUint8(o + 2, s >> 16 & 255); o += 3 }
    else { v.setInt16(o, Math.round(x < 0 ? x * 32768 : x * 32767), true); o += 2 }
  }
  return new Blob([buf], { type: 'audio/wav' });
}
/** Reads the header of a WAV file (null when it is not one). */
export function wavInfo(b: Uint8Array) {
  if (b.length < 44 || String.fromCharCode(...b.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...b.subarray(8, 12)) !== 'WAVE') return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let o = 12; o + 8 <= b.length;) {
    const id = String.fromCharCode(...b.subarray(o, o + 4)), len = v.getUint32(o + 4, true);
    if (id === 'fmt ') return { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    o += 8 + len + (len & 1);
  }
  return null;
}

export const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
export const fromDb = (d: number) => 10 ** (d / 20);
export const peak = (p: Pcm) => { let m = 0; for (const c of p.ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a } return m };
export function rms(p: Pcm) { let s = 0, n = 0; for (const c of p.ch) { for (let i = 0; i < c.length; i++) s += c[i] * c[i]; n += c.length } return n ? Math.sqrt(s / n) : 0 }
export const gain = (p: Pcm, g: number) => mapCh(p, c => c.map(x => x * g));
export const slice = (p: Pcm, from: number, to: number) => mapCh(p, c => c.slice(Math.max(0, Math.round(from * p.rate)), Math.min(c.length, Math.round(to * p.rate))));
export const reverse = (p: Pcm) => mapCh(p, c => c.slice().reverse());
export const toMono = (p: Pcm): Pcm => { const n = frames(p), m = new Float32Array(n); for (const c of p.ch) for (let i = 0; i < n; i++) m[i] += c[i] / p.ch.length; return { rate: p.rate, ch: [m] } };
export const toStereo = (p: Pcm): Pcm => p.ch.length >= 2 ? { rate: p.rate, ch: p.ch.slice(0, 2) } : { rate: p.rate, ch: [p.ch[0], p.ch[0].slice()] };

/** speed > 1 plays faster (higher pitch). Linear interpolation. */
export function resample(p: Pcm, speed: number): Pcm {
  return mapCh(p, c => {
    const n = Math.max(1, Math.floor(c.length / speed)), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * speed, k = Math.floor(x), f = x - k; out[i] = c[k] + ((c[Math.min(c.length - 1, k + 1)] ?? 0) - c[k]) * f }
    return out;
  });
}
/** Changes duration by `factor` (2 = twice as long) without changing pitch: WSOLA with a Hann window. */
export function stretch(p: Pcm, factor: number): Pcm {
  if (Math.abs(factor - 1) < 1e-3) return p;
  const n = frames(p), N = Math.round(p.rate * 0.04) & ~1, Hs = N / 2, Ha = Hs / factor, seek = Math.round(p.rate * 0.006);
  const w = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const outLen = Math.ceil(n * factor) + N, out = p.ch.map(() => new Float32Array(outLen)), ref = p.ch[0];
  let prev = 0;
  for (let k = 0; ; k++) {
    const ideal = Math.round(k * Ha);
    if (ideal >= n) break;
    let pos = ideal;
    if (k > 0) {
      const tpl = prev + Hs; let best = -Infinity;
      for (let d = -seek; d <= seek; d += 2) {
        const c = ideal + d; if (c < 0 || c + N > n || tpl + N > n) continue;
        let s = 0; for (let i = 0; i < N; i += 8) s += ref[tpl + i] * ref[c + i];
        if (s > best) { best = s; pos = c }
      }
    }
    const o = k * Hs;
    for (let ch = 0; ch < out.length; ch++) { const src = p.ch[ch], dst = out[ch]; for (let i = 0; i < N && pos + i < n && o + i < outLen; i++) dst[o + i] += src[pos + i] * w[i] }
    prev = pos;
  }
  const len = Math.floor(n * factor);
  return { rate: p.rate, ch: out.map(c => c.subarray(0, len)) };
}
export const pitchShift = (p: Pcm, semitones: number) => { const r = 2 ** (semitones / 12); return resample(stretch(p, r), r) };

export function fade(p: Pcm, inSec: number, outSec: number, curve: 'linear' | 'exp' | 'sine' = 'linear'): Pcm {
  const shape = (x: number) => curve === 'exp' ? x * x : curve === 'sine' ? Math.sin(x * Math.PI / 2) : x;
  return mapCh(p, c => {
    const o = c.slice(), a = Math.min(c.length, Math.round(inSec * p.rate)), b = Math.min(c.length, Math.round(outSec * p.rate));
    for (let i = 0; i < a; i++) o[i] *= shape(i / a);
    for (let i = 0; i < b; i++) o[c.length - 1 - i] *= shape(i / b);
    return o;
  });
}
/** Removes runs of silence longer than minMs, keeping keepMs of padding on each side. */
export function removeSilence(p: Pcm, thresholdDb: number, minMs: number, keepMs: number) {
  const n = frames(p), win = Math.max(1, Math.round(p.rate * 0.01)), th = fromDb(thresholdDb), quiet: boolean[] = [];
  for (let i = 0; i < n; i += win) { let m = 0; for (const c of p.ch) for (let j = i; j < Math.min(n, i + win); j++) m = Math.max(m, Math.abs(c[j])); quiet.push(m < th) }
  const minW = Math.max(1, Math.round(minMs / 10)), keepW = Math.round(keepMs / 10), drop = new Uint8Array(quiet.length);
  for (let i = 0; i < quiet.length;) {
    if (!quiet[i]) { i++; continue }
    let j = i; while (j < quiet.length && quiet[j]) j++;
    if (j - i >= minW) for (let k = i + keepW; k < j - keepW; k++) drop[k] = 1;
    i = j;
  }
  const keep: number[] = []; let removed = 0;
  for (let i = 0; i < quiet.length; i++) { if (drop[i]) { removed++; continue } for (let j = i * win; j < Math.min(n, (i + 1) * win); j++) keep.push(j) }
  return { pcm: mapCh(p, c => Float32Array.from(keep, j => c[j])), removedSec: removed * win / p.rate };
}
export function concat(parts: Pcm[], gapSec = 0, crossSec = 0): Pcm {
  const rate = parts[0].rate, chs = Math.max(...parts.map(x => x.ch.length)), list = parts.map(x => chs > 1 ? toStereo(x) : toMono(x));
  const gap = Math.round(gapSec * rate);
  // Overlap with the previous part (a gap and an overlap are exclusive: a gap wins).
  const over = list.map((x, i) => i && !gap ? Math.min(Math.round(crossSec * rate), frames(x), frames(list[i - 1])) : 0);
  const starts: number[] = []; let at = 0;
  list.forEach((x, i) => { if (i) at += gap - over[i]; starts.push(at); at += frames(x) });
  const ch = Array.from({ length: chs }, () => new Float32Array(at));
  list.forEach((x, i) => {
    const n = frames(x), head = over[i], tail = over[i + 1] ?? 0;
    for (let k = 0; k < chs; k++) for (let j = 0; j < n; j++) {
      const f = (head && j < head ? (j + 1) / head : 1) * (tail && j >= n - tail ? (n - j) / tail : 1);
      ch[k][starts[i] + j] += x.ch[k][j] * f;
    }
  });
  return { rate, ch };
}

// ---------- FFT / spectrogram ----------
export function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
/** Magnitude spectrogram in dB: rows = frames, each `size / 2` bins. */
export function spectrogram(mono: Float32Array, size: number, hop: number) {
  const win = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size)), rows: Float32Array[] = [], re = new Float32Array(size), im = new Float32Array(size);
  for (let s = 0; s + size <= mono.length; s += hop) {
    for (let i = 0; i < size; i++) { re[i] = mono[s + i] * win[i]; im[i] = 0 }
    fft(re, im);
    rows.push(Float32Array.from({ length: size / 2 }, (_, k) => db(Math.hypot(re[k], im[k]) * 4 / size)));
  }
  return rows;
}
export const heat = (x: number): [number, number, number] => {
  const stops: [number, number, number][] = [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]];
  const f = Math.max(0, Math.min(1, x)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), k = f - i;
  return [0, 1, 2].map(c => stops[i][c] + (stops[i + 1][c] - stops[i][c]) * k) as [number, number, number];
};

// ---------- Generators ----------
export const wave = (kind: string, ph: number) => { const x = ph - Math.floor(ph); return kind === 'square' ? (x < .5 ? 1 : -1) : kind === 'saw' ? 2 * x - 1 : kind === 'triangle' ? 4 * Math.abs(x - .5) - 1 : Math.sin(2 * Math.PI * ph) };
export function noise(kind: 'white' | 'pink' | 'brown', n: number, seed = 1) {
  let s = seed >>> 0 || 1; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1, out = new Float32Array(n);
  if (kind === 'white') for (let i = 0; i < n; i++) out[i] = rnd();
  else if (kind === 'pink') { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < n; i++) { const w = rnd(); b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926 } }
  else { let last = 0; for (let i = 0; i < n; i++) { last = (last + .02 * rnd()) / 1.02; out[i] = last * 3.5 } }
  return out;
}
