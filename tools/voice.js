// Speech to text on this device. Audio is posted in as 16 kHz mono samples and never leaves the browser.
import { env, pipeline } from '@huggingface/transformers';
const here = new URL('./', self.location.href).href;
env.cacheKey = 'daybook-voice'; // other sites on github.io share this storage
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = { mjs: here + 'ort.mjs?v=' + ORT, wasm: here + 'ort.wasm?v=' + ORT };
env.backends.onnx.wasm.numThreads = 1; // threads need headers that GitHub Pages cannot send
let ready, model;
let line = Promise.resolve();
self.onmessage = ({ data }) => { line = line.then(() => job(data)); }; // one at a time, in order
async function job({ id, samples, small }) {
  const name = small ? 'onnx-community/whisper-tiny' : 'onnx-community/whisper-base';
  try {
    if (model !== name) {
      if (ready) await ready.then((p) => p.dispose()).catch(() => {}); // free the other size first
      model = name;
      const files = {};
      ready = pipeline('automatic-speech-recognition', name, { device: 'wasm', dtype: 'q8', progress_callback: (p) => {
        if (p.status !== 'progress' || !p.total) return;
        files[p.file] = [p.loaded, p.total];
        const [a, b] = Object.values(files).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
        self.postMessage({ id, loaded: a, total: b });
      } });
    }
    const run = await ready;
    if (samples.length <= 1600) return self.postMessage({ id, text: '' }); // only asked to load
    self.postMessage({ id, working: true });
    const out = await run(samples, { chunk_length_s: 30, stride_length_s: 5, language: 'en', task: 'transcribe' });
    self.postMessage({ id, text: (out.text || '').trim() });
  } catch (e) {
    model = null;
    self.postMessage({ id, error: String(e?.message || e) });
  }
}
