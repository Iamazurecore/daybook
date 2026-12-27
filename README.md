# Daybook

A daily planner that runs in the browser, installs on a phone or computer, and works offline.

Site: https://iamazurecore.github.io/daybook/

- `site/` is the whole app: plain HTML, CSS and JavaScript with no build step or dependencies.
- Planner data stays in the browser's IndexedDB on each device. Nothing is uploaded, so devices do not sync. Use Settings > Backup to move data.
- Reminders appear only while the app is running. For alerts when it is closed, export the plan to a calendar from Settings.
- Every push to `main` deploys to GitHub Pages and shows installed copies an update prompt.

## Test

```bash
pip install playwright && playwright install chromium
python3 tests/test_app.py
```

`scripts/icons.py` redraws the icons (needs `cairocffi`). The bundled Inter font is under the SIL Open Font License, in `site/fonts/LICENSE.txt`.
