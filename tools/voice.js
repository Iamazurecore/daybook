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
// Whisper leans towards words it has just seen, so your names are given to it as the preceding text
async function withWords({ model, processor, tokenizer }, samples, words) {
  const one = (t) => { const l = tokenizer.encode(t, { add_special_tokens: false }); if (l.length !== 1) throw Error('token ' + t); return Number(l[0]); };
  const prompt = tokenizer.encode(' ' + words, { add_special_tokens: false }).map(Number).slice(0, 180);
  const start = [one('<|startofprev|>'), ...prompt, one('<|startoftranscript|>'), one('<|en|>'), one('<|transcribe|>'), one('<|notimestamps|>')];
  const { input_features } = await processor(samples);
  const out = await model.generate({ inputs: input_features, decoder_input_ids: start, max_new_tokens: 220 });
  const ids = out[0].tolist().map(Number).slice(start.length);
  return tokenizer.decode(ids, { skip_special_tokens: true }).trim();
}
async function job({ id, samples, small, words }) {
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
    if (words && samples.length < 28 * 16000) return self.postMessage({ id, text: await withWords(run, samples, words) });
    const out = await run(samples, { chunk_length_s: 30, stride_length_s: 5, language: 'en', task: 'transcribe' });
    self.postMessage({ id, text: (out.text || '').trim() });
  } catch (e) {
    model = null;
    self.postMessage({ id, error: String(e?.message || e) });
  }
}
