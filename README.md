# Daybook

A daily planner that runs in the browser, installs on a phone or computer, and works offline.

Site: https://iamazurecore.github.io/daybook/

- `site/` is the app in plain HTML, CSS and JavaScript. `site/notes.js` is the notes page.
- `npm ci && npm run build` bundles the libraries the notes page uses into `site/vendor` and `site/voice`: Tiptap (MIT) for rich text, perfect-freehand (MIT) for pen strokes, Transformers.js and ONNX Runtime (Apache 2.0, MIT) for speech to text, and five note fonts (OFL). PDF.js (Apache 2.0) shows PDFs attached to the wish list.
- Dictation (`site/dictate.js`) types as you speak, either with the browser's own recogniser, which sends audio to the browser maker, or with Whisper on the device.
- Recordings are transcribed on the device. The first use downloads a Whisper model from Hugging Face. Audio is never uploaded.
- Planner data, drawings and recordings stay in the browser's IndexedDB on each device. Nothing is uploaded, so devices do not sync. Use Settings > Backup to move data.
- Reminders appear only while the app is running. For alerts when it is closed, export the plan to a calendar from Settings.
- Every push to `main` deploys to GitHub Pages and shows installed copies an update prompt.

## Test

```bash
pip install playwright && playwright install chromium
npm ci && npm run build
python3 tests/test_app.py
python3 tests/test_notes.py
python3 tests/test_dictate.py
python3 tests/test_wish.py
```

`scripts/icons.py` redraws the icons (needs `cairocffi`). The bundled Inter font is under the SIL Open Font License, in `site/fonts/LICENSE.txt`.
