"""Groceries and notes: categories, rich text, stylus drawing, recording, backup.  Run after: npm run build"""
import asyncio, functools, http.server, json, pathlib, sys, threading
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import test_app as T
from test_app import expect, ok, async_playwright

# Sends pointer events as a browser does for an Apple Pencil (real input tools cannot fake one)
PEN = """(async([sel,pts,type,opt])=>{const el=document.querySelector(sel),r=el.getBoundingClientRect(),mk=(n,[x,y,p],b)=>new PointerEvent(n,{bubbles:true,cancelable:true,pointerId:77,pointerType:type,isPrimary:true,clientX:r.left+x,clientY:r.top+y,pressure:p??.5,button:n==='pointermove'?-1:0,buttons:b});
el.setPointerCapture=()=>{};const hit=opt?.hit?document.querySelector(opt.hit):el;hit.dispatchEvent(mk('pointerdown',pts[0],1));const to=opt?.hit?[...document.querySelectorAll('.sketch')].pop():el;for(const p of pts.slice(1)){to.dispatchEvent(mk('pointermove',p,1));await new Promise(r=>setTimeout(r,4))}to.dispatchEvent(mk('pointerup',pts.at(-1),0));await new Promise(r=>setTimeout(r,60))})"""

async def main():
    T.release('one')
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(T.Pages, directory=str(T.root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://localhost:{srv.server_port}/daybook/'
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
        c = await b.new_context(viewport={'width': 1180, 'height': 820}, has_touch=True, locale='en-GB', device_scale_factor=2, accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
        errors = []; g = await c.new_page(); g.set_default_timeout(6000)
        g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        shot = lambda n: g.screenshot(path=T.SHOTS / f'{n}.png'); wait = g.wait_for_timeout
        note = lambda: g.evaluate("(()=>{const id=location.hash.split('/')[1];return T.M.get('notes/'+id)})()")

        # groceries
        await g.goto(url + '#groceries'); await expect(g.locator('#gfilter')).to_contain_text('Household Essentials')
        want = {'Chicken thighs': 'meat', 'Eggs': 'protein', 'Tomatoes': 'produce', 'Coconut milk': 'dairy', 'Black pepper': 'spices', 'Red pepper': 'produce', 'Toilet rolls': 'home', 'Orange juice': 'drinks', 'Basmati rice': 'grains', 'Birthday card': 'other', 'Peanut butter': 'protein', 'Ice cream': 'dairy', 'Yams': 'grains', 'Washing-up liquid': 'home', 'Plantains': 'produce', 'Maggi cubes': 'spices', 'Potatoes': 'produce', 'Strawberries': 'produce', 'Fresh fish': 'meat', 'Price tag': 'other'}
        got = {k: await g.evaluate('T.guess', k) for k in want}; bad = {k: (got[k], want[k]) for k in want if got[k] != want[k]}; assert not bad, bad
        for i in ('Chicken thighs', 'Eggs', 'Orange juice', 'Birthday card'): await g.fill('#gi', i); await g.press('#gi', 'Enter')
        await g.fill('#gi', 'Quorn'); await g.select_option('#gc', 'meat'); await g.press('#gi', 'Enter')
        assert await g.evaluate("T.guess('quorn')") == 'meat'; ok('categories: guessed, chosen and remembered')
        await g.click('#gfilter [data-v=meat]'); assert await g.locator('#groclist .row').count() == 2; await shot('g-filter'); await g.click('#gfilter [data-v=""]')
        await g.click('#groclist >> text=Birthday card'); await g.fill('#f-note', 'For <b>Ada</b>'); await g.click('#form [data-v=home]'); await g.click('#save')
        await expect(g.locator('#groclist')).to_contain_text('For <b>Ada</b>'); await shot('groceries')
        await g.click('#groclist >> text=Eggs'); await g.click('[data-a=del]'); assert not await g.locator('#groclist >> text=Eggs').count(); await g.click('#toast button'); await expect(g.locator('#groclist')).to_contain_text('Eggs')
        await g.click('[data-a=gcats]'); await g.click('[data-a=catadd]'); await g.keyboard.type('Snacks'); await g.fill('#c-1', 'Meat & Fish'); await g.click('[aria-label="Remove Beverages"]'); await g.click('#save')
        t = await g.inner_text('#gfilter'); assert 'Snacks' in t and 'Meat & Fish' in t and 'Beverages' not in t; await expect(g.locator('#groclist')).to_contain_text('Others'); ok('categories: add, rename, remove; edit, delete, undo item')

        # an old plain-text note opens in the new editor
        await g.evaluate("T.write('set','notes/old1',{title:'Old note',body:'Line one\\nLine two',up:Date.now()-3*864e5})")
        await g.click('#side [data-go=notes]'); await expect(g.locator('.tiptap')).to_contain_text('Line two'); assert await g.locator('.tiptap p').count() >= 2; ok('older notes open')

        # rich text
        await g.click('#nl [data-x=new]'); await g.wait_for_timeout(200); await g.keyboard.type('Project plan'); await g.keyboard.press('Enter'); await g.keyboard.type('Bold words'); await g.keyboard.press('Shift+Home')
        await g.click('#ntools [aria-label=Bold]'); await g.click('#ntools [data-x=format]'); await g.click('.fonts >> text=Lora'); await g.click('#npop [aria-label=Larger]'); await g.click('#npop [aria-label="red text"]'); await g.click('#npop [aria-label="green highlight"]'); await g.click('#npop [aria-label=Centre]'); await shot('format')
        await g.keyboard.press('Escape'); await g.keyboard.press('End'); await g.keyboard.press('Enter'); await g.click('#ntools [data-x=format]'); await g.click('#npop [aria-label="Align left"]'); await g.click('#npop [aria-label="Clear formatting"]'); await g.click('.styles >> text=Subheading'); await g.keyboard.press('Escape'); await g.keyboard.type('To do'); await g.keyboard.press('Enter')
        await g.click('#ntools [aria-label=Checklist]'); await g.keyboard.type('First'); await g.keyboard.press('Enter'); await g.keyboard.type('Second'); await g.keyboard.press('Enter'); await g.keyboard.press('Enter')
        await g.click('#ntools [aria-label="Bullet list"]'); await g.keyboard.type('Point'); await g.keyboard.press('Enter'); await g.keyboard.press('Enter'); await g.click('#ntools [aria-label="Numbered list"]'); await g.keyboard.type('Step'); await g.keyboard.press('Enter'); await g.keyboard.press('Enter')
        await g.locator('.tiptap li input').first.check(); await wait(700); n = await note(); j = json.dumps(n['doc']); print('  marks', json.dumps(n['doc']['content'][0])[:420])
        for x in ('"bold"', 'Lora', '20px', 'var(--t-red)', 'var(--h-green)', '"textAlign": "center"', '"heading"', '"checked": true', 'bulletList', 'orderedList'): assert x in j, x
        assert n['title'] == 'Project plan'; ok('rich text saved by itself')
        await g.click('#ntools [data-x=format]'); await g.click('#npop [data-x=link]'); await g.fill('#f-title', 'javascript:alert(1)'); await g.click('#save'); await expect(g.locator('#toast')).to_contain_text('not supported')
        await g.click('#ntools [data-x=format]'); await g.click('#npop [data-x=link]'); await g.fill('#f-title', 'example.com'); await g.click('#save'); await wait(200); assert await g.locator('.tiptap a').get_attribute('href') == 'https://example.com'; ok('links, unsafe address refused')
        await g.reload(); await expect(g.locator('.tiptap')).to_contain_text('Second'); assert await g.input_value('#ntitle') == 'Project plan'; ok('note reopens after reload')
        fam = await g.evaluate("document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family))"); assert any('Lora' in f for f in fam), fam; ok('note fonts load')

        # Apple Pencil
        await g.evaluate(PEN, ['#nbody', [[60, 500, .2], [90, 520, .5], [140, 510, .9], [200, 540, .6], [260, 505, .3]], 'pen', {'hit': '#npage'}])
        assert await g.locator('.sketch').count() == 1; ink = lambda: g.evaluate("(async()=>{const id=document.querySelector('.sketch')._v.node.attrs.id;return (await T.files.get('ink/'+id))?.s.length||0})()")
        await wait(200); assert await ink() == 1; ok('Pencil on the blank page starts a drawing')
        for k in range(3): await g.evaluate(PEN, ['.sketch', [[40 + i * 9, 60 + k * 40 + (i % 5) * 6, .3 + (i % 5) / 8] for i in range(40)], 'pen'])
        await g.click('#ntools [aria-label=Highlighter]'); await g.evaluate(PEN, ['.sketch', [[40, 100], [200, 101], [380, 100]], 'pen']); await g.click('#ntools [aria-label=Pen]'); await g.click('#ntools [aria-label=blue]'); await g.evaluate(PEN, ['.sketch', [[450, 60], [520, 140], [450, 140], [450, 60]], 'pen'])
        await wait(200); assert await ink() == 6; await g.click('#ntools [data-x=paper]'); await g.click('#npop >> text=Lined'); await g.locator('.sketch').scroll_into_view_if_needed(); await wait(200); await shot('sketch')
        await g.click('#nundo'); await wait(100); assert await ink() == 5; await g.click('#nredo'); await wait(100); assert await ink() == 6
        await g.click('#ntools [aria-label=Eraser]'); await g.evaluate(PEN, ['.sketch', [[480, 80], [490, 110]], 'pen']); await wait(100); await g.evaluate(PEN, ['.sketch', [[300, 90], [300, 110]], 'pen']); await wait(150); left = await ink(); assert left < 6, left; ok(f'pen, highlighter, eraser, undo, redo, paper ({left} strokes left)')
        before = await ink(); await g.click('#ntools [aria-label=Pen]'); await g.evaluate(PEN, ['.sketch', [[40, 200], [200, 220]], 'touch']); assert await ink() == before; ok('fingers and palms do not draw once a Pencil is used')
        await g.click('#ntools [data-x=finger]'); await g.evaluate(PEN, ['.sketch', [[40, 200], [120, 230], [200, 220]], 'touch']); await wait(100); assert await ink() == before + 1; ok('finger drawing when switched on')
        prevented = await g.evaluate("""()=>{const s=document.querySelector('.sketch'),t=new Touch({identifier:1,target:s,clientX:5,clientY:5});Object.defineProperty(t,'touchType',{value:'stylus'});const e=new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[t],changedTouches:[t]});s.dispatchEvent(e);return e.defaultPrevented}"""); assert prevented; ok('Scribble and scrolling are held off for Pencil strokes')
        h0 = (await g.evaluate("document.querySelector('.sketch')._v.node.attrs.h")); await g.evaluate(PEN, ['.sketch', [[40, h0 - 40], [90, h0 - 30]], 'pen']); await wait(100); assert await g.evaluate("document.querySelector('.sketch')._v.node.attrs.h") > h0; ok('drawing grows as you reach the bottom')
        await g.click('#ntools [data-x=drawdone]'); await g.reload(); await expect(g.locator('.sketch')).to_be_visible(); await wait(400); dark = await g.evaluate("(()=>{const c=document.querySelector('.sketch canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>40)n++;return n})()"); assert dark > 500, dark; ok('drawing is there after reload')

        # voice
        await g.locator('.tiptap p').first.click(); await g.click('#ntools [data-x=rec]'); await expect(g.locator('#nrec')).to_contain_text('Recording'); await wait(1600); await g.click('[data-x=recpause]'); await expect(g.locator('#nrec')).to_contain_text('Paused'); t1 = await g.inner_text('#rectime'); await wait(1200); assert await g.inner_text('#rectime') == t1; await shot('recording'); await g.click('[data-x=recpause]'); await wait(900)
        home = (await g.evaluate('location.hash')); await g.click('.nrow >> text=Old note'); await wait(300); await g.click('[data-x=recstop]'); await expect(g.locator('#toast')).to_contain_text('saved in its note'); assert not await g.locator('.voice').count()
        await g.click('.nrow >> text=Project plan'); await expect(g.locator('.voice')).to_be_visible(); assert await g.evaluate('location.hash') == home; ok('record, pause, resume; kept with the note it was started in')
        await g.click('.voice .play'); await wait(900); assert await g.evaluate("document.querySelector('.voice .play').getAttribute('aria-label')") == 'Pause'; tm = await g.inner_text('.voice small'); print('  playing', tm); await g.click('.voice .play'); ok('playback')
        pcm = await g.evaluate("""(async()=>{const id=document.querySelector('.voice')._v.node.attrs.id,f=await T.files.get('audio/'+id),c=new AudioContext(),a=await c.decodeAudioData(f.buf.slice(0));return[f.type,f.buf.byteLength,a.duration]})()"""); print('  audio', pcm); assert pcm[2] > 1.5
        await g.click('.voice .sx'); await g.click('#npop >> text=Rename'); await g.fill('#f-title', 'Kick-off call'); await g.click('#save'); await expect(g.locator('.voice b')).to_have_text('Kick-off call'); await wait(600); await g.locator('.voice').scroll_into_view_if_needed(); await shot('voice')
        await g.click('.voice .sx'); await g.click('#npop >> text=Transcribe'); await expect(g.locator('#npop')).to_contain_text('never uploaded'); await g.keyboard.press('Escape')

        # copy and paste gives a drawing its own copy
        await g.evaluate("document.querySelector('.tiptap').focus()"); await g.keyboard.press('Control+a'); await g.keyboard.press('Control+c'); await g.click('#nl [data-x=new]'); await wait(200); await g.keyboard.type('Copy'); await g.keyboard.press('Enter'); await g.keyboard.press('Control+v'); await wait(900)
        ids = await g.evaluate("[...T.M].filter(([k,v])=>k.startsWith('notes/')&&v.doc).flatMap(([k,v])=>v.doc.content.filter(n=>n.type==='sketch').map(n=>n.attrs.id))"); assert len(ids) == 2 and len(set(ids)) == 2, ids; assert await g.evaluate("(async i=>(await T.files.get('ink/'+i)).s.length)", ids[1]) > 0; ok('pasted drawings are separate copies')

        # organise
        await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Move to folder'); await g.click('#npop >> text=New folder'); await g.fill('#f-title', 'Work'); await g.click('#save'); await wait(100); await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Pin to top'); await expect(g.locator('#notelist')).to_contain_text('Pinned')
        await g.click('#nfold'); await shot('folders'); await g.click('#npop >> text=Work'); assert await g.locator('.nrow').count() == 1; await g.click('#nfold'); await g.click('#npop >> text=All notes'); await g.fill('#ns', 'line two'); assert await g.locator('.nrow').count() == 1; await g.fill('#ns', '')
        await g.click('.nrow >> text=Copy'); await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Delete note'); assert not await g.locator('.nrow >> text=Copy').count(); await g.click('#toast button'); await expect(g.locator('#notelist')).to_contain_text('Copy')
        await g.click('.nrow >> text=Copy'); await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Delete note'); await g.click('#nfold'); await g.click('#npop >> text=Recently deleted'); await expect(g.locator('.nrow')).to_have_count(1); assert await g.locator('#ntools').is_hidden(); await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Delete for good'); await g.click('#npop .btn'); await expect(g.locator('.nrow')).to_have_count(0); await g.click('#nfold'); await g.click('#npop >> text=All notes'); ok('folders, pin, search, delete, undo, recently deleted')
        await g.click('#nl [data-x=new]'); await wait(150); await g.click('.nrow >> text=Project plan'); await wait(300); assert await g.locator('.nrow').count() == 2; ok('an empty new note is not kept')
        n0 = await g.evaluate("(async()=>{const a=(await T.files.list()).length;await T.N.sweep(-1);return[a,(await T.files.list()).length]})()"); print('  files before and after clean-up', n0); assert n0[1] == 2; ok('unused files are cleaned up, used ones kept')

        # backup and restore, with drawing and audio
        await g.click('[data-x=list]'); await shot('full'); await g.click('[data-x=list]')
        await g.evaluate("document.querySelector('#side [data-a=settings]').click()")
        async with g.expect_download() as d: await g.click('[data-a=backup]')
        path = await (await d.value).path(); await g.click('#save'); data = json.loads(pathlib.Path(path).read_text()); assert len(data['files']) == 2
        c2 = await b.new_context(**{**p.devices['iPhone 13'], 'color_scheme': 'dark'}); h = await c2.new_page(); h.on('pageerror', lambda e: errors.append('phone ' + str(e))); await h.goto(url + '#notes'); await h.set_input_files('#file', path); await expect(h.locator('#notelist')).to_contain_text('Project plan'); await h.screenshot(path=T.SHOTS / 'p-list.png')
        await h.tap('.nrow >> text=Project plan'); await expect(h.locator('.sketch')).to_be_visible(); assert await h.locator('#nl').is_hidden() and await h.locator('#tabs').is_hidden(); await h.wait_for_timeout(500); await h.screenshot(path=T.SHOTS / 'p-note.png'); await h.tap('.voice .play'); await h.wait_for_timeout(400); assert await h.get_attribute('.voice .play', 'aria-label') == 'Pause'
        await h.tap('#ntools [data-x=format]'); await h.wait_for_timeout(200); await h.screenshot(path=T.SHOTS / 'p-format.png'); await h.touchscreen.tap(200, 60); await h.tap('.nback'); await expect(h.locator('#nl')).to_be_visible(); assert await h.locator('#tabs').is_visible(); await h.tap('#tabs .add'); await expect(h.locator('#ntitle')).to_be_focused(); await h.keyboard.type('From phone'); await h.wait_for_timeout(700); await h.go_back(); await expect(h.locator('#notelist')).to_contain_text('From phone'); ok('backup with drawing and audio opens on a phone; full-page editor and back')
        await h.goto(url + '#groceries'); await h.screenshot(path=T.SHOTS / 'p-groc.png'); await c2.close()

        # offline, and an iPad held upright
        await g.evaluate('navigator.serviceWorker.ready'); await c.set_offline(True); await g.reload(); await expect(g.locator('.tiptap')).to_be_visible(); await g.locator('.tiptap p').last.click(); await g.keyboard.type('Offline words'); await wait(700); assert 'Offline words' in (await note())['body']; await c.set_offline(False); ok('notes work offline')
        for w, ht in ((820, 1180), (744, 1133), (1366, 1024)):
            await g.set_viewport_size({'width': w, 'height': ht}); await wait(150); await shot(f'ipad-{w}'); assert await g.evaluate('document.documentElement.scrollWidth') <= w and await g.locator('.tiptap').is_visible() and await g.locator('#nl').is_visible()
        ok('iPad sizes, upright and sideways'); errors[:] = [e for e in errors if 'ERR_INTERNET' not in e]; assert not errors, errors; ok('no console errors'); await b.close()
asyncio.run(main())
