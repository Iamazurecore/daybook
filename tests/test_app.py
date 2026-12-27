"""End-to-end checks, served under /daybook/ as on GitHub Pages.  Run: python3 tests/test_app.py
Needs: pip install playwright && playwright install chromium"""
import asyncio, functools, http.server, json, pathlib, shutil, tempfile, threading
from playwright.async_api import async_playwright, expect

SITE = pathlib.Path(__file__).parent.parent / 'site'
SHOTS = pathlib.Path(tempfile.gettempdir()) / 'daybook-shots'; SHOTS.mkdir(exist_ok=True)
root = pathlib.Path(tempfile.mkdtemp()); app = root / 'daybook'

def release(v):
    shutil.copytree(SITE, app, dirs_exist_ok=True)
    for f in ('sw.js', 'app.js'):
        (app / f).write_text((SITE / f).read_text().replace('__VERSION__', v))
    js = (app / 'app.js').read_text().rstrip(); assert js.endswith('}')  # test copy only: expose a few functions
    (app / 'app.js').write_text(js[:-1] + 'self.T={write,remind,VER};}')

class Pages(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_error(self, code, *a, **k):
        body = (app / '404.html').read_bytes()
        self.send_response(code); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=600'); super().end_headers()

def ok(name): print('PASS', name)

async def main():
    release('one')
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Pages, directory=str(root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://localhost:{srv.server_port}/daybook/'
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium')  # the headless shell has no notifications
        c = await b.new_context(viewport={'width': 390, 'height': 844}, locale='en-GB', timezone_id='Europe/London', accept_downloads=True)
        errors = []
        async def page():
            g = await c.new_page(); g.set_default_timeout(6000)
            g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: m.type == 'error' and errors.append(m.text))
            return g
        await c.add_init_script("const r=Notification.requestPermission;window.asked=0;Notification.requestPermission=()=>{window.asked++;return r.call(Notification)}")
        g = await page()
        await g.clock.install(time='2026-12-30T07:30:00Z')
        await g.goto(url); await expect(g.locator('#plan')).to_contain_text('Set up your day')
        assert await g.evaluate('window.asked') == 0; ok('first load, no permission prompt')
        await g.evaluate('navigator.serviceWorker.ready'); assert (await g.evaluate('navigator.serviceWorker.ready.then(r=>r.scope)')) == url; ok('service worker scope')

        await g.click('text=Use a starter plan'); await g.click('.tick[aria-label="Read"]')
        await g.click('#tabs [data-go=tasks]'); await g.fill('#q', '<img src=x onerror=alert(1)>'); await g.press('#q', 'Enter')
        await g.click('#tabs .add'); await g.fill('#f-title', 'Dentist, 2nd visit; bring card'); await g.locator('#f-times').check(); await g.fill('#f-time', '08:00'); await g.click('#save')
        await g.click('#tabs [data-go=more]'); await g.click('[data-v=money]')
        await g.click('#mright [data-n=bill]'); await g.fill('#f-title', 'Rent'); await g.fill('#f-amount', '850'); await g.fill('#f-day', '31'); await g.click('#save')
        await g.click('#v-money .back'); await g.click('[data-v=notes]'); await g.click('#notelist .btn'); await g.fill('#f-title', 'Idea'); await g.click('#save')
        await g.reload(); await expect(g.locator('#notelist')).to_contain_text('Idea'); ok('data and current page survive a reload')
        await g.go_back(); await expect(g.locator('#v-more')).to_be_visible(); ok('back button')

        # reminders
        await g.click('#morelist [data-a=settings]'); await g.screenshot(path=SHOTS / 'settings.png'); await g.click('[data-a=rem]')
        await c.grant_permissions(['notifications'], origin=url[:-9])
        for k in ('on', 'task', 'bill', 'eve'): await g.locator('#m-' + k).check()
        await g.wait_for_timeout(100); await g.screenshot(path=SHOTS / 'reminders.png', full_page=True); await g.click('#save'); await g.click('#save')
        await g.clock.set_fixed_time('2026-12-30T08:01:00Z'); await g.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        await expect(g.locator('#toast')).to_contain_text('Dentist'); ok('timed reminder while open')
        await g.evaluate("Object.defineProperty(document,'hidden',{get:()=>true,configurable:true})")
        await g.clock.set_fixed_time('2026-12-30T18:01:00Z'); await g.evaluate('T.remind()'); await g.wait_for_timeout(200)
        n = await g.evaluate('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(l=>l.map(n=>n.title+"|"+n.body))')
        print('  notifications', n); assert 'Bill due tomorrow|Rent' in n and not any('850' in x for x in n)
        await g.evaluate('T.remind()'); await g.wait_for_timeout(100)
        assert len(await g.evaluate('navigator.serviceWorker.ready.then(r=>r.getNotifications())')) == len(n); ok('system notification in background, sent once, no amount')
        await g.evaluate("delete document.hidden")
        await g.evaluate("T.write('up','meta/rem',{quiet:true,from:'19:00',to:'07:00'})"); await g.clock.set_fixed_time('2026-12-30T20:01:00Z')
        await g.evaluate("document.getElementById('toast').hidden=true;T.remind()"); assert await g.locator('#toast').is_hidden(); ok('quiet hours')

        # calendar and backup files
        await g.click('#morelist [data-a=settings]')
        async with g.expect_download() as d: await g.click('[data-a=ics]')
        ics = pathlib.Path(await (await d.value).path()).read_bytes().decode()
        assert all(len(l.encode()) <= 75 for l in ics.split('\r\n')); flat = ics.replace('\r\n ', '')
        for x in ('SUMMARY:Dentist\\, 2nd visit\\; bring card', 'BYDAY=MO,WE,FR', 'BYMONTHDAY=28,29,30,31;BYSETPOS=-1', 'DTSTART;VALUE=DATE:20261231', 'TRIGGER:-PT360M', 'SUMMARY:Evening check'): assert x in flat, x
        (SHOTS / 'daybook.ics').write_text(ics, newline=''); ok('calendar file')
        async with g.expect_download() as d: await g.click('[data-a=backup]')
        path = await (await d.value).path(); docs = json.loads(pathlib.Path(path).read_text())['docs']; assert 'meta/rem' not in docs; ok(f'backup has {len(docs)} entries')
        c2 = await b.new_context(viewport={'width': 1280, 'height': 800}); h = await c2.new_page(); await h.goto(url + '#notes')
        await h.set_input_files('#file', path); await expect(h.locator('#notelist')).to_contain_text('Idea')
        await h.set_input_files('#file', {'name': 'x.json', 'mimeType': 'application/json', 'buffer': b'{"app":"x"}'}); await expect(h.locator('#toast')).to_contain_text('not a Daybook backup'); ok('restore on a second device, bad file refused')
        await c2.close(); await g.click('#save')

        # second tab, offline, update
        t = await page(); await t.goto(url + '#notes'); await expect(t.locator('#notelist')).to_contain_text('Idea')
        await g.evaluate("T.write('set','notes/zz',{title:'From tab one',body:'',up:1})"); await expect(t.locator('#notelist')).to_contain_text('From tab one'); await t.close(); ok('two tabs stay in step')
        await c.set_offline(True); await g.goto(url + '#money'); await g.reload(); await expect(g.locator('#mright')).to_contain_text('Rent'); await g.evaluate("T.write('set','notes/off',{title:'Offline note',body:'',up:2})"); await g.goto(url + '#notes'); await expect(g.locator('#notelist')).to_contain_text('Offline note'); ok('works offline')
        errors[:] = [e for e in errors if 'ERR_INTERNET_DISCONNECTED' not in e]
        await c.set_offline(False); release('two'); await g.evaluate('caches.open("other-app")'); await g.evaluate('navigator.serviceWorker.ready.then(r=>r.update())')
        await expect(g.locator('#toast')).to_contain_text('Update available')
        async with g.expect_navigation(): await g.click('#toast button')
        await expect(g.locator('#notelist')).to_contain_text('Offline note'); assert await g.evaluate('T.VER') == 'two'; keys = await g.evaluate('caches.keys()'); assert sorted(keys) == ['daybook-two', 'other-app'], keys; ok('update prompt, data kept, other caches untouched')

        for w, ht in ((360, 740), (390, 844), (768, 1024), (1280, 800)):
            await g.set_viewport_size({'width': w, 'height': ht})
            for v in ('today', 'calendar', 'tasks', 'routines', 'groceries', 'notes', 'money', 'more'):
                await g.goto(url + '#' + v); assert await g.evaluate('document.documentElement.scrollWidth') <= w, (w, v)
        ok('no overflow at 360, 390, 768, 1280')
        r = await c.request.get(url + 'nope/deep'); assert r.status == 404 and 'Open Daybook' in await r.text(); ok('404 page')

        m = await (await c.request.get(url + 'manifest.webmanifest')).json()
        for i in m['icons']:
            s = await g.evaluate('async u=>{const b=await createImageBitmap(await(await fetch(u)).blob());return b.width+"x"+b.height}', url + i['src']); assert s == i['sizes']
        ok('manifest icons')
        i = await b.new_context(**p.devices['iPhone 13']); k = await i.new_page(); await k.goto(url); await expect(k.locator('#hint')).to_contain_text('Add to Home Screen'); await k.screenshot(path=SHOTS / 'iphone.png'); await k.click('#hint button'); assert not await k.locator('#hint .pad').count(); ok('iPhone install steps, dismissible')
        assert not errors, errors; ok('no console errors'); await b.close()
asyncio.run(main())
