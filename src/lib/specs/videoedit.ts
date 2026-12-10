import type { Spec, Field, Result, RunCtx, Row, T } from './types.ts';
import { videoField } from './_audio.ts';

// Video editing without ffmpeg: the video plays onto a canvas and MediaRecorder re-encodes the result.
// That runs in real time (a 60 s clip takes about 60 s) and writes WebM, or MP4 where the browser can.
type L = [string, string];
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const num = (id: string, label: L, value: number, min = 0): Field => ({ id, label, kind: 'number', value, min });
const MAX_SECONDS = 20 * 60;

type Opts = { start: number; end: number; speed: number; crop: [number, number, number, number]; rotate: number; flipH: boolean; width: number; audio: boolean; bitrate: number; fps: number; format: string };
const MIMES: Record<string, string[]> = { webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'], mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'] };
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

async function reencode(file: File, o: Opts, t: T, ctx?: RunCtx) {
  if (typeof MediaRecorder === 'undefined') throw new Error(t('Browser ini tidak mendukung perekaman video (MediaRecorder).', 'This browser does not support video recording (MediaRecorder).'));
  // Without sound, drop the audio codec from the MIME type: some browsers record nothing when it is declared but absent.
  const list = (o.format === 'auto' ? [...MIMES.webm, ...MIMES.mp4] : MIMES[o.format]).map(m => o.audio ? m : m.replace(/,(opus|mp4a[^,]*)/, ''));
  const mime = list.find(m => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error(t(`Browser ini tidak bisa menulis ${o.format.toUpperCase()}. Pilih WebM.`, `This browser cannot write ${o.format.toUpperCase()}. Choose WebM.`));
  const url = URL.createObjectURL(file), v = document.createElement('video'); v.src = url; v.playsInline = true; v.preload = 'auto'; v.muted = !o.audio;
  let actx: AudioContext | undefined;
  const cleanup = () => { v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); void actx?.close() };
  try {
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error('decode')); setTimeout(() => rej(new Error('timeout')), 15000) })
      .catch(() => { throw new Error(t('Video ini tidak bisa dibuka browser. Coba MP4 (H.264) atau WebM.', 'The browser cannot open this video. Try MP4 (H.264) or WebM.')) });
    const dur = v.duration; if (!Number.isFinite(dur)) throw new Error(t('Durasi video tidak terbaca.', 'The video duration could not be read.'));
    const start = Math.min(Math.max(0, o.start), dur), end = o.end > 0 ? Math.min(o.end, dur) : dur;
    if (end - start < 0.1) throw new Error(t('Rentang waktu terlalu pendek atau melewati akhir video.', 'The time range is too short or past the end of the video.'));
    if ((end - start) / o.speed > MAX_SECONDS) throw new Error(t('Hasil lebih dari 20 menit; terlalu lama untuk dikodekan real-time. Potong dulu.', 'The result is over 20 minutes; too long to encode in real time. Trim it first.'));
    // Output geometry: crop (percent of the source), rotate, then scale to the target width.
    const [cx, cy, cw, ch] = o.crop, sx = v.videoWidth * cx / 100, sy = v.videoHeight * cy / 100, sw = Math.max(2, v.videoWidth * cw / 100), sh = Math.max(2, v.videoHeight * ch / 100), swap = o.rotate % 180 !== 0;
    const nativeW = swap ? sh : sw, nativeH = swap ? sw : sh, W = even(o.width > 0 ? Math.min(o.width, nativeW) : nativeW), H = even(nativeH * W / nativeW);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d', { alpha: false })!;
    const draw = () => { g.save(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.rotate(o.rotate * Math.PI / 180); if (o.flipH) g.scale(-1, 1); const dw = swap ? H : W, dh = swap ? W : H; g.drawImage(v, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh); g.restore() };
    const stream = canvas.captureStream(o.fps);
    if (o.audio) { try { actx = new AudioContext(); const dest = actx.createMediaStreamDestination(); actx.createMediaElementSource(v).connect(dest); dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr)) } catch { /* the video still records without sound */ } }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.bitrate * 1000 }), chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) };
    const stopped = new Promise<void>(res => { rec.onstop = () => res() });
    v.currentTime = start; await new Promise<void>(res => { const d = () => { v.removeEventListener('seeked', d); res() }; v.addEventListener('seeked', d); setTimeout(d, 5000) });
    v.playbackRate = Math.min(16, Math.max(0.0625, o.speed));
    draw(); rec.start(500); await v.play();
    ctx?.onPause?.(paused => {
      if (paused) { v.pause(); if (rec.state === 'recording') rec.pause() }
      else { if (rec.state === 'paused') rec.resume(); void v.play() }
    });
    await new Promise<void>((res, rej) => {
      let timer = 0, vfc = 0, over = false;
      const finish = (err?: Error) => { over = true; clearInterval(timer); if ((v as any).cancelVideoFrameCallback) (v as any).cancelVideoFrameCallback(vfc); err ? rej(err) : res() };
      const tick = () => { if (ctx?.signal.aborted) return finish(new Error('abort')); draw(); ctx?.progress(Math.min(1, (v.currentTime - start) / (end - start))); if (v.currentTime >= end - 0.02 || v.ended) finish() };
      if ('requestVideoFrameCallback' in v) { const loop = () => { if (over) return; tick(); vfc = (v as any).requestVideoFrameCallback(loop) }; vfc = (v as any).requestVideoFrameCallback(loop); timer = window.setInterval(tick, 250) } // the interval keeps ending/abort checks alive if frames stall
      else timer = window.setInterval(tick, 1000 / o.fps);
    });
    v.pause();
    // One last frame, requested explicitly: a recorder with no new frames after the clip ends may not flush (seen in Firefox).
    draw(); (stream.getVideoTracks()[0] as any)?.requestFrame?.();
    if (rec.state !== 'inactive') rec.stop();
    await Promise.race([stopped, new Promise<void>(r => setTimeout(r, 5000))]);
    if (ctx?.signal.aborted) throw new Error('abort');
    if (!chunks.length) throw new Error(t('Pengodean video gagal di browser ini. Coba WebM atau browser lain.', 'Video encoding failed in this browser. Try WebM or another browser.'));
    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    return { blob, W, H, seconds: (end - start) / o.speed, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm', mime };
  } finally { cleanup() }
}

const common: Opts = { start: 0, end: 0, speed: 1, crop: [0, 0, 100, 100], rotate: 0, flipH: false, width: 0, audio: true, bitrate: 2500, fps: 30, format: 'webm' };
const formatField: Field = { id: 'format', label: ['Format hasil', 'Output format'], kind: 'seg', value: 'webm', options: [['webm', 'WebM'], ['mp4', 'MP4']] };
const qualityField: Field = { id: 'bitrate', label: ['Bitrate (kbps)', 'Bitrate (kbps)'], kind: 'select', value: 2500, options: [[800, '800 · small'], [1500, '1500'], [2500, '2500 · balanced'], [5000, '5000 · high'], [8000, '8000 · max']] };
const run = (extra: (v: Record<string, any>) => Partial<Opts>, suffix: string) => async (v: Record<string, any>, t: T, ctx?: RunCtx): Promise<Result> => {
  if (!v.files?.length) return '';
  const f: File = v.files[0], r = await reencode(f, { ...common, format: v.format ?? 'webm', bitrate: +v.bitrate || common.bitrate, ...extra(v) }, t, ctx);
  return { output: [{ name: `${f.name.replace(/\.[^.]+$/, '') || 'video'}-${suffix}.${r.ext}`, blob: r.blob }], rows: [[['Ukuran', 'Size'], `${r.W} × ${r.H}`], [['Durasi', 'Duration'], `${r.seconds.toFixed(1)} s`], [['Ukuran file', 'File size'], `${(f.size / 1048576).toFixed(2)} MB → ${(r.blob.size / 1048576).toFixed(2)} MB`], [['Format', 'Format'], r.mime]] as Row[], note: ['Video dikodekan ulang di browser secara real-time. Kualitas sedikit turun dibanding file asli.', 'The video was re-encoded in the browser in real time. Quality drops slightly versus the original.'] as L };
};
const tool = (fields: Field[], suffix: string, extra: (v: Record<string, any>) => Partial<Opts>): Spec => ({ browser: true, manual: true, button: ['Proses video', 'Process video'], fields: [videoField(), ...fields], run: run(extra, suffix) });
const cropBox: Field[] = [range('x', ['X %', 'X %'], 10, 0, 90), range('y', ['Y %', 'Y %'], 10, 0, 90), range('w', ['Lebar %', 'Width %'], 80, 10, 100), range('h', ['Tinggi %', 'Height %'], 80, 10, 100)];

const specs: Record<string, Spec> = {
  'video-trim': tool([num('start', ['Mulai (detik)', 'Start (s)'], 0), num('end', ['Selesai (detik, 0 = akhir)', 'End (s, 0 = end)'], 0), formatField], 'trim', v => ({ start: +v.start || 0, end: +v.end || 0 })),
  'video-crop': tool([...cropBox, formatField], 'crop', v => ({ crop: [+v.x, +v.y, Math.min(+v.w, 100 - +v.x), Math.min(+v.h, 100 - +v.y)] })),
  'video-resize': tool([num('width', ['Lebar baru (px)', 'New width (px)'], 640, 64), formatField, qualityField], 'resized', v => ({ width: +v.width })),
  'video-rotate': tool([{ id: 'rotate', label: ['Putar', 'Rotate'], kind: 'seg', value: 90, options: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']] }, { id: 'flip', label: ['Cerminkan horizontal', 'Mirror horizontally'], kind: 'check', value: false }, formatField], 'rotated', v => ({ rotate: +v.rotate, flipH: !!v.flip })),
  'video-speed': tool([range('speed', ['Kecepatan', 'Speed'], 2, 0.25, 4, 0.25), formatField], 'speed', v => ({ speed: +v.speed })),
  'mute-video': tool([formatField], 'muted', () => ({ audio: false })),
  'video-compress': tool([range('width', ['Lebar maks (px, 0 = asli)', 'Max width (px, 0 = original)'], 854, 0, 1920, 2), { ...qualityField, value: 1500 }, range('fps', ['Frame per detik', 'Frames per second'], 24, 10, 60), formatField], 'small', v => ({ width: +v.width, fps: +v.fps })),
  'video-converter': tool([formatField, qualityField, { id: 'audio', label: ['Sertakan suara', 'Keep audio'], kind: 'check', value: true }], 'converted', v => ({ audio: !!v.audio })),
};
export default specs;
