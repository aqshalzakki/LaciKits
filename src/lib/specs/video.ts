import type { Spec, Field, T } from './types.ts';
import { videoField, decodePcm, encodeWav, wavName, seconds, peak, db } from './_audio.ts';
import { encodeGif } from './_gif.ts';
import { sans, canvas } from './_img.ts';

// Video tools without ffmpeg: a <video> element decodes and seeks, a canvas grabs frames.
// They only handle what the browser can play (MP4/H.264, WebM, often MOV and Ogg); the error says so.
type L = [string, string];
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const mmss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(s % 1 ? 1 : 0).padStart(s % 1 ? 4 : 2, '0')}`;

async function open(file: Blob, t: T) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = url;
  const dispose = () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url) };
  try {
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error('decode')); setTimeout(() => rej(new Error('timeout')), 15000) });
  } catch { dispose(); throw new Error(t('Video ini tidak bisa dibuka browser. Coba MP4 (H.264) atau WebM.', 'The browser cannot open this video. Try MP4 (H.264) or WebM.')) }
  if (!Number.isFinite(v.duration) || !v.videoWidth) { dispose(); throw new Error(t('Durasi video tidak terbaca (mungkin streaming atau rusak).', 'The video duration could not be read (it may be a stream or damaged).')) }
  return { v, dispose };
}
async function seek(v: HTMLVideoElement, time: number) {
  const target = Math.min(Math.max(0, time), Math.max(0, v.duration - 0.05));
  if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return;
  await new Promise<void>(res => { const done = () => { v.removeEventListener('seeked', done); res() }; v.addEventListener('seeked', done); v.currentTime = target; setTimeout(done, 8000) });
}
const sizeFor = (v: HTMLVideoElement, width: number) => { const w = Math.min(width, v.videoWidth); return [w, Math.round(v.videoHeight * w / v.videoWidth)] };
const times = (d: number, n: number) => Array.from({ length: n }, (_, i) => n === 1 ? d / 2 : d * (i + .5) / n);
const base = (f: File) => f.name.replace(/\.[^.]+$/, '') || 'video';
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function gifSpec(): Spec {
  return {
    browser: true,
    fields: [videoField(), { id: 'start', label: ['Mulai (detik)', 'Start (s)'], kind: 'number', value: 0, min: 0 }, range('len', ['Panjang (detik)', 'Length (s)'], 3, 0.5, 30, 0.5), range('fps', ['Frame per detik', 'Frames per second'], 10, 1, 20), range('width', ['Lebar (px)', 'Width (px)'], 360, 120, 800, 20), { id: 'dither', label: ['Dithering', 'Dithering'], kind: 'check', value: false }, { id: 'loop', label: ['Ulang terus', 'Loop forever'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const { v: video, dispose } = await open(v.files[0], t);
      try {
        const start = clamp(+v.start || 0, 0, video.duration), len = Math.min(+v.len, video.duration - start), n = Math.max(1, Math.round(len * +v.fps));
        if (len <= 0) throw new Error(t('Waktu mulai melewati akhir video.', 'The start time is past the end of the video.'));
        const [w, h] = sizeFor(video, +v.width), [c, x] = canvas(w, h), list = [];
        for (let i = 0; i < n; i++) { await seek(video, start + i / +v.fps); x.drawImage(video, 0, 0, w, h); list.push({ data: x.getImageData(0, 0, w, h).data, delay: 1000 / +v.fps }) }
        const blob = encodeGif(list, w, h, { loop: v.loop ? 0 : 1, dither: v.dither });
        return { output: [{ name: `${base(v.files[0])}.gif`, blob }], rows: [[['Frame', 'Frames'], n], [['Ukuran', 'Size'], `${w} × ${h}`], [['Berat GIF', 'GIF size'], (blob.size / 1048576).toFixed(2) + ' MB']], note: blob.size > 8 * 1048576 ? ['GIF cukup besar. Kurangi lebar, fps, atau panjang.', 'This GIF is large. Reduce the width, fps or length.'] : undefined };
      } finally { dispose() }
    },
  };
}

const specs: Record<string, Spec> = {
  'video-inspector': {
    browser: true, fields: [videoField()],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0], { v: video, dispose } = await open(f, t);
      try {
        const probe = document.createElement('video'), can = ['video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="hev1.1.6.L93.B0"', 'video/webm; codecs="vp8"', 'video/webm; codecs="vp9"', 'video/webm; codecs="av01.0.05M.08"', 'video/ogg; codecs="theora"'].map(m => [m.replace(/;.*codecs="(.*)"/, ' ($1)'), probe.canPlayType(m) || 'no']);
        const d = video.duration, g = (a: number, b: number): number => b ? g(b, a % b) : a, k = g(video.videoWidth, video.videoHeight);
        const rows: [L | string, string | number][] = [[['Nama', 'Name'], f.name], [['Ukuran file', 'File size'], (f.size / 1048576).toFixed(2) + ' MB'], [['Durasi', 'Duration'], `${mmss(d)} (${d.toFixed(2)} s)`], [['Resolusi', 'Resolution'], `${video.videoWidth} × ${video.videoHeight}`], [['Rasio', 'Aspect ratio'], `${video.videoWidth / k}:${video.videoHeight / k}`], [['Bitrate rata-rata', 'Average bitrate'], `${(f.size * 8 / d / 1e6).toFixed(2)} Mbps`], [['MIME', 'MIME'], f.type || '—']];
        const tracks = (video as any).audioTracks?.length; if (tracks !== undefined) rows.push([['Trek audio', 'Audio tracks'], tracks]);
        return { rows, table: { head: [t('Codec yang bisa diputar browser ini', 'Codecs this browser can play'), t('Dukungan', 'Support')], rows: can }, note: ['Kecepatan frame dan codec asli perlu alat seperti ffprobe; browser hanya memberi ringkasan ini.', 'Exact frame rate and codec need a tool like ffprobe; the browser only exposes this summary.'] };
      } finally { dispose() }
    },
  },
  'video-frames': {
    browser: true, fields: [videoField(), { id: 'mode', label: ['Ambil', 'Take'], kind: 'seg', value: 'count', options: [['count', ['Jumlah merata', 'Evenly spaced']], ['every', ['Tiap N detik', 'Every N seconds']], ['at', ['Pada waktu', 'At a time']]] }, range('count', ['Jumlah frame', 'Frame count'], 8, 1, 60), range('every', ['Tiap (detik)', 'Every (s)'], 2, 0.5, 60, 0.5), { id: 'at', label: ['Waktu (detik)', 'Time (s)'], kind: 'number', value: 0 }, range('width', ['Lebar maks (px)', 'Max width (px)'], 1280, 160, 3840, 40), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG']] }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const { v: video, dispose } = await open(v.files[0], t);
      try {
        const d = video.duration, at = v.mode === 'at' ? [clamp(+v.at || 0, 0, d)] : v.mode === 'every' ? Array.from({ length: Math.min(120, Math.floor(d / +v.every) + 1) }, (_, i) => i * +v.every) : times(d, +v.count);
        const [w, h] = sizeFor(video, +v.width), [c, x] = canvas(w, h), output = [];
        for (const s of at) {
          await seek(video, s); x.drawImage(video, 0, 0, w, h);
          const ext = v.format === 'jpeg' ? 'jpg' : 'png';
          output.push({ name: `${base(v.files[0])}-${String(Math.round(s * 1000)).padStart(6, '0')}ms.${ext}`, blob: await c.convertToBlob({ type: 'image/' + v.format, quality: .92 }) });
        }
        return { output, rows: [[['Frame', 'Frames'], output.length], [['Ukuran', 'Size'], `${w} × ${h}`], [['Durasi video', 'Video length'], mmss(d)]] };
      } finally { dispose() }
    },
  },
  'video-thumbnails': {
    browser: true, fields: [videoField(), range('count', ['Jumlah thumbnail', 'Thumbnails'], 12, 2, 48), range('cols', ['Kolom', 'Columns'], 4, 1, 8), range('width', ['Lebar thumbnail', 'Thumbnail width'], 240, 100, 480, 10), { id: 'stamp', label: ['Tampilkan waktu', 'Show timestamps'], kind: 'check', value: true }, { id: 'bg', label: ['Latar', 'Background'], kind: 'color', value: '#0f172a' }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      const { v: video, dispose } = await open(v.files[0], t);
      try {
        const n = +v.count, cols = Math.min(+v.cols, n), rows = Math.ceil(n / cols), [w, h] = sizeFor(video, +v.width), gap = 10, head = 40, [c, x] = canvas(cols * (w + gap) + gap, head + rows * (h + gap) + gap);
        x.fillStyle = v.bg; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.font = `600 15px ${sans}`; x.textBaseline = 'middle';
        x.fillText(`${v.files[0].name} · ${mmss(video.duration)} · ${video.videoWidth}×${video.videoHeight}`, gap, head / 2 + 2);
        for (const [i, s] of times(video.duration, n).entries()) {
          await seek(video, s); const px = gap + (i % cols) * (w + gap), py = head + Math.floor(i / cols) * (h + gap);
          x.drawImage(video, px, py, w, h);
          if (v.stamp) { const label = mmss(s); x.font = `600 12px ${sans}`; const tw = x.measureText(label).width + 10; x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(px + w - tw - 4, py + h - 22, tw, 18); x.fillStyle = '#fff'; x.fillText(label, px + w - tw + 1, py + h - 13) }
        }
        return { output: [{ name: `${base(v.files[0])}-sheet.jpg`, blob: await c.convertToBlob({ type: 'image/jpeg', quality: .9 }) }], rows: [[['Thumbnail', 'Thumbnails'], n], [['Ukuran', 'Size'], `${c.width} × ${c.height}`]] };
      } finally { dispose() }
    },
  },
  'video-to-gif': gifSpec(),
  'gif-maker-media': gifSpec(),
  'extract-audio': {
    browser: true, fields: [videoField(), { id: 'bits', label: ['Kedalaman bit', 'Bit depth'], kind: 'seg', value: 16, options: [[16, '16-bit'], [24, '24-bit']] }],
    run: async (v, t) => {
      if (!v.files?.length) return '';
      if (v.files[0].size > 400 * 1048576) throw new Error(t('Video lebih dari 400 MB; dekode audio butuh banyak memori.', 'The video is over 400 MB; decoding its audio needs a lot of memory.'));
      let p; try { p = await decodePcm(v.files[0], t) } catch { throw new Error(t('Audio dari video ini tidak bisa didekode (tanpa suara atau codec tidak didukung).', 'The audio in this video could not be decoded (no audio track or an unsupported codec).')) }
      return { output: [{ name: wavName(v.files[0].name, 'audio'), blob: encodeWav(p, +v.bits as 16) }], rows: [[['Durasi', 'Duration'], mmss(seconds(p))], [['Saluran', 'Channels'], p.ch.length], [['Puncak', 'Peak'], `${db(peak(p)).toFixed(1)} dBFS`]], note: ['Hasil berupa WAV tanpa kompresi, jadi file bisa besar.', 'The result is uncompressed WAV, so the file can be large.'] };
    },
  },
};
export default specs;
