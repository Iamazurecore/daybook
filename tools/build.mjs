// Bundles the npm libraries into site/vendor and site/voice. Both folders are generated and not committed.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url), at = (p) => new URL(p, root).pathname;
for (const d of ['site/vendor', 'site/voice']) { await rm(at(d), { recursive: true, force: true }); await mkdir(at(d), { recursive: true }); }
const base = { bundle: true, minify: true, target: ['safari16.4', 'chrome111'], legalComments: 'none', logLevel: 'warning' };
await build({ ...base, entryPoints: [at('tools/editor.js')], outfile: at('site/vendor/editor.js'), format: 'iife', globalName: 'NoteKit' });
const ort = 'node_modules/onnxruntime-web/', version = JSON.parse(await readFile(at(ort + 'package.json'))).version;
await build({
  ...base, entryPoints: [at('tools/voice.js')], outfile: at('site/voice/voice.js'), format: 'esm',
  define: { ORT: JSON.stringify(version) },
  // The plain WASM build is half the size of the default WebGPU one.
  alias: { '@huggingface/transformers': at('node_modules/@huggingface/transformers/dist/transformers.web.js'), 'onnxruntime-web/webgpu': at(ort + 'dist/ort.wasm.min.mjs') },
});
await cp(at(ort + 'dist/ort-wasm-simd-threaded.mjs'), at('site/voice/ort.mjs'));
await cp(at(ort + 'dist/ort-wasm-simd-threaded.wasm'), at('site/voice/ort.wasm'));
const pdf = 'node_modules/pdfjs-dist/';
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) await cp(at(pdf + 'legacy/build/' + f), at('site/vendor/pdf/' + f));
await cp(at(pdf + 'standard_fonts'), at('site/vendor/pdf/fonts'), { recursive: true });
await cp(at(pdf + 'cmaps'), at('site/vendor/pdf/cmaps'), { recursive: true });
await cp(at(pdf + 'wasm'), at('site/vendor/pdf/wasm'), { recursive: true, filter: (p) => !p.includes('quickjs') });
let css = '';
for (const f of ['lora', 'source-serif-4', 'nunito-sans', 'jetbrains-mono', 'atkinson-hyperlegible-next']) for (const s of ['index', 'wght-italic']) {
  const dir = `node_modules/@fontsource-variable/${f}/`;
  for (const block of (await readFile(at(dir + s + '.css'), 'utf8')).match(/@font-face\s*{[^}]+}/g)) {
    const file = block.match(/files\/([\w-]+-latin(?:-ext)?-wght-\w+\.woff2)/)?.[1];
    if (!file) continue;
    css += block.replace(/url\([^)]+\)/, `url(${file})`).replace(/\s+/g, ' ') + '\n';
    await cp(at(dir + 'files/' + file), at('site/vendor/' + file));
  }
}
await writeFile(at('site/vendor/fonts.css'), css);
// Licence texts for everything that ships
let out = '';
for (const p of ['@tiptap/core', 'prosemirror-model', 'perfect-freehand', 'pdfjs-dist', '@huggingface/transformers', 'onnxruntime-web', '@fontsource-variable/lora', '@fontsource-variable/source-serif-4', '@fontsource-variable/nunito-sans', '@fontsource-variable/jetbrains-mono', '@fontsource-variable/atkinson-hyperlegible-next']) {
  const j = JSON.parse(await readFile(at(`node_modules/${p}/package.json`)));
  let t = ''; for (const n of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) t ||= await readFile(at(`node_modules/${p}/${n}`), 'utf8').catch(() => '');
  out += `${p} ${j.version} (${j.license})\n\n${t}\n\n${'-'.repeat(70)}\n\n`;
}
await writeFile(at('site/vendor/LICENSES.txt'), out);
