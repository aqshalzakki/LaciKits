// AI background removal, entirely on this device: silueta (a 43 MB reduced U²-Net, from the rembg
// project) run by onnxruntime-web. Both files are served from our own origin; the picture never leaves.
import * as ort from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const SIZE = 320, MODEL = '/models/silueta.onnx';
ort.env.wasm.wasmPaths = { wasm };
ort.env.wasm.numThreads = 1; // no cross-origin isolation, so no shared memory
let session: Promise<ort.InferenceSession> | undefined;

async function load() {
  const res = await fetch(MODEL);
  if (!res.ok || !res.body) throw new Error('model ' + res.status);
  const total = Number(res.headers.get('content-length')) || 44173029, reader = res.body.getReader(), parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    postMessage({ progress: Math.min(1, got / total) });
  }
  return ort.InferenceSession.create(new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()));
}

// pixels: SIZE×SIZE RGBA. Answers with the subject mask, same size, 0-255.
onmessage = async ({ data }: MessageEvent<{ pixels: Uint8ClampedArray }>) => {
  try {
    const model = await (session ??= load()), n = SIZE * SIZE, px = data.pixels;
    // The same preparation as rembg: scale by the brightest value, then ImageNet mean and deviation.
    let max = 1;
    for (let i = 0; i < px.length; i++) if (i % 4 !== 3 && px[i] > max) max = px[i];
    const input = new Float32Array(3 * n), mean = [0.485, 0.456, 0.406], dev = [0.229, 0.224, 0.225];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / max - mean[c]) / dev[c];
    const result = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
    const raw = result[model.outputNames[0]].data as Float32Array;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { if (raw[i] < lo) lo = raw[i]; if (raw[i] > hi) hi = raw[i] }
    const mask = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) mask[i] = (raw[i] - lo) / (hi - lo || 1) * 255;
    postMessage({ mask }, { transfer: [mask.buffer] });
  } catch (error) {
    session = undefined;
    postMessage({ error: String((error as Error)?.message ?? error) });
  }
};
