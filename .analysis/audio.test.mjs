// DSP checks for the audio toolkit: measured frequency and duration, not just "it ran".
import assert from 'node:assert/strict'
import { encodeWav, wavInfo, resample, stretch, pitchShift, removeSilence, concat, fft, spectrogram, fade, gain, peak, frames, seconds, noise, db } from '../src/lib/specs/_audio.ts'
const R = 44100
const sine = (f, s, a = .8) => ({ rate: R, ch: [Float32Array.from({ length: Math.round(s * R) }, (_, i) => Math.sin(2 * Math.PI * f * i / R) * a)] })
// Frequency from rising zero crossings over the middle of the signal (edges have fades and window ramps).
const freq = p => { const c = p.ch[0], a = Math.floor(c.length * .25), b = Math.floor(c.length * .75); let z = 0; for (let i = a + 1; i < b; i++) if (c[i - 1] < 0 && c[i] >= 0) z++; return z / ((b - a) / p.rate) }
const near = (x, y, tol, msg) => assert(Math.abs(x - y) <= tol, `${msg}: ${x} vs ${y} (±${tol})`)
let n = 0; const ok = m => { n++; console.log('ok', m) }

// WAV round trip in all three depths
for (const bits of [16, 24, 32]) {
  const p = sine(440, .5), blob = encodeWav(p, bits), b = new Uint8Array(await blob.arrayBuffer()), h = wavInfo(b)
  assert.deepEqual(h, { format: bits === 32 ? 3 : 1, channels: 1, rate: R, bits })
  const v = new DataView(b.buffer), size = bits / 8; let worst = 0
  for (let i = 0; i < 2000; i++) { const o = 44 + i * size; const x = bits === 16 ? v.getInt16(o, true) / 32768 : bits === 24 ? ((v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16) / 8388608) : v.getFloat32(o, true); worst = Math.max(worst, Math.abs(x - p.ch[0][i])) }
  assert(worst < (bits === 16 ? 1e-4 : 1e-6), `wav ${bits} error ${worst}`)
  assert.equal(b.length, 44 + frames(p) * size)
  ok(`wav ${bits}-bit round trip`)
}
// Speed: half the length, double the pitch
{ const o = resample(sine(440, 2), 2); near(seconds(o), 1, .01, 'speed duration'); near(freq(o), 880, 6, 'speed pitch'); ok('speed x2') }
// Tempo: longer but same pitch
for (const f of [.75, 1.5, 2]) { const o = stretch(sine(440, 3), f); near(seconds(o), 3 * f, .06, `stretch ${f} duration`); near(freq(o), 440, 8, `stretch ${f} pitch`); ok(`time stretch x${f} keeps pitch`) }
// Pitch: +12 semitones doubles frequency, keeps duration. -5 semitones = 0.7491x
{ const o = pitchShift(sine(440, 3), 12); near(seconds(o), 3, .06, 'pitch duration'); near(freq(o), 880, 12, 'pitch +12'); ok('pitch +12 semitones') }
{ const o = pitchShift(sine(440, 3), -5); near(freq(o), 440 * 2 ** (-5 / 12), 8, 'pitch -5'); ok('pitch -5 semitones') }
// Stereo stays phase aligned
{ const s = sine(300, 2), st = { rate: R, ch: [s.ch[0], s.ch[0].slice()] }, o = stretch(st, 1.3); let d = 0; for (let i = 0; i < o.ch[0].length; i++) d = Math.max(d, Math.abs(o.ch[0][i] - o.ch[1][i])); assert.equal(d, 0); ok('stereo channels stay identical after stretch') }
// Silence removal
{ const a = sine(440, 1), z = { rate: R, ch: [new Float32Array(R)] }, b = sine(440, 1), all = concat([a, z, b]); const { pcm, removedSec } = removeSilence(all, -50, 400, 100); near(seconds(pcm), 2.2, .03, 'silence kept'); near(removedSec, .8, .03, 'silence removed'); ok('remove silence keeps padding') }
{ const { pcm } = removeSilence(sine(440, 1), -50, 400, 100); near(seconds(pcm), 1, .001, 'no silence'); ok('remove silence leaves clean audio alone') }
// Concat: gap and crossfade
{ const a = sine(440, 1, .5), b = sine(440, 1, .5); near(seconds(concat([a, b], .5)), 2.5, .001, 'gap'); const x = concat([a, b], 0, .25); near(seconds(x), 1.75, .001, 'crossfade length'); assert(peak(x) < .75, 'crossfade stays level'); ok('concat gap and crossfade') }
{ const mono = sine(440, .5), st = { rate: R, ch: [mono.ch[0], mono.ch[0]] }, o = concat([mono, st]); assert.equal(o.ch.length, 2); ok('concat mono+stereo upmixes') }
// Fade
{ const o = fade(sine(440, 1, 1), .5, .5); assert(Math.abs(o.ch[0][10]) < .01); assert(Math.abs(o.ch[0][o.ch[0].length - 10]) < .01); assert(peak(o) > .95); ok('fade in/out') }
// FFT finds the right bin
{ const size = 2048, p = sine(1000, 1), rows = spectrogram(p.ch[0], size, 1024), row = rows[3]; let best = 0; for (let k = 1; k < row.length; k++) if (row[k] > row[best]) best = k; near(best * R / size, 1000, R / size, 'fft bin'); ok('spectrogram peak at 1 kHz') }
{ const re = Float32Array.from({ length: 8 }, (_, i) => i === 0 ? 1 : 0), im = new Float32Array(8); fft(re, im); assert(re.every(x => Math.abs(x - 1) < 1e-6)); ok('fft of an impulse is flat') }
// Noise: bounded, and pink has more low-frequency energy than white
{ const w = noise('white', 1 << 15), k = noise('pink', 1 << 15), band = (x, lo, hi) => { const re = Float32Array.from(x), im = new Float32Array(x.length); fft(re, im); let s = 0; for (let i = lo; i < hi; i++) s += re[i] ** 2 + im[i] ** 2; return s }
  const wr = band(w, 8, 64) / band(w, 4096, 8192), pr = band(k, 8, 64) / band(k, 4096, 8192); assert(pr > wr * 20, `pink tilt ${pr} vs ${wr}`); assert(Math.max(...w.map(Math.abs)) <= 1); ok('pink noise is low-heavy; white is bounded') }
{ const o = gain(sine(440, .1, .5), 2); near(db(peak(o)), 0, .1, 'gain +6dB'); ok('gain') }
console.log(`${n} audio checks passed`)
