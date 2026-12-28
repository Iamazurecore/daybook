"""Monthly groceries and the wish list: photos, documents, viewer, backup, and layout at phone, tablet and desktop sizes."""
import asyncio, functools, http.server, io, json, pathlib, sys, tempfile, threading
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import test_app as T
from test_app import expect, ok, async_playwright
from PIL import Image, ImageDraw
tmp = pathlib.Path(tempfile.mkdtemp())
def photo(name, colour, size=(4032, 3024)):
    i = Image.new('RGB', size, colour); d = ImageDraw.Draw(i); d.ellipse((size[0]*.25, size[1]*.2, size[0]*.75, size[1]*.8), fill='white'); e = Image.Exif(); e[0x010F] = 'SecretCam'; e.get_ifd(0x8825)[2] = (51.0, 30.0, 0.0); i.save(tmp / name, exif=e, quality=92); return str(tmp / name)
SIZES = [(320, 568), (360, 780), (375, 667), (402, 874), (440, 956), (874, 402), (599, 900), (600, 900), (744, 1133), (820, 1180), (859, 1100), (860, 1100), (1180, 820), (1032, 1376), (1376, 1032), (1366, 768), (1920, 1080)]

async def main():
    T.release('one'); srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(T.Pages, directory=str(T.root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://localhost:{srv.server_port}/daybook/'
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium'); mk = await b.new_page()
        await mk.set_content('<style>div{page-break-after:always;font:40px serif}</style>' + ''.join(f'<div>Sofa quote page {i}</div>' for i in range(1, 13))); await mk.pdf(path=str(tmp / 'Sofa quote.pdf')); await mk.close()
        (tmp / 'sizes.txt').write_text('Width 210 cm\n<b>not bold</b>'); (tmp / 'spec.docx').write_bytes(b'PK\x03\x04 fake'); (tmp / 'broken.pdf').write_bytes(b'nope')
        c = await b.new_context(viewport={'width': 820, 'height': 1180}, has_touch=True, locale='en-GB', timezone_id='Europe/London', device_scale_factor=2, accept_downloads=True); errors = []
        g = await c.new_page(); g.set_default_timeout(8000); g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: m.type == 'error' and errors.append(m.text)); wait = g.wait_for_timeout
        shot = lambda n: g.screenshot(path=T.SHOTS / f'{n}.png')
        await g.clock.install(time='2026-12-28T12:00:00Z'); await g.goto(url + '#groceries')

        # groceries by month
        await expect(g.locator('#gm')).to_have_text('December 2026')
        await g.evaluate("""()=>{const w=(i,o)=>T.write('set','groc/'+i,{title:i,qty:'',got:false,at:+new Date('2026-12-02'),...o});w('Rice',{got:true});w('Milk',{got:true});w('Garri',{at:+new Date('2026-11-05')});w('Yam',{got:true,at:+new Date('2026-11-05')})}""")
        await expect(g.locator('#groclist')).to_contain_text('Garri'); t = await g.inner_text('#groclist'); assert 'Rice' in t and 'Yam' not in t; ok('older items: unbought ones carry over, bought ones stay in their month')
        assert await g.inner_text('#gcopy') == 'Add 1 from November'; await g.click('[aria-label="Previous month"] >> visible=true'); await expect(g.locator('#groclist')).to_contain_text('Yam'); assert 'Garri' not in await g.inner_text('#groclist'); await g.click('#gnow')
        await g.click('[aria-label="Next month"] >> visible=true'); await expect(g.locator('#gm')).to_have_text('January 2027'); assert await g.inner_text('#gcopy') == 'Add 3 from December'; await g.click('#gcopy'); assert await g.locator('#groclist .tick[aria-checked=false]').count() == 3; await g.fill('#gi', 'Oats'); await g.press('#gi', 'Enter')
        await g.click('#gnow'); assert 'Oats' not in await g.inner_text('#groclist'); ok('next month planned separately, last month added in one tap')
        # meals: a list to add to and tick, with the old day plan moved in once
        await g.evaluate("T.write('up','days/2026-12-07',{date:'2026-12-07',meals:{d:'Jollof rice',l:''}});T.write('up','days/2026-12-30',{date:'2026-12-30',meals:{l:'Egusi soup',d:'Jollof rice'}})"); await wait(200); await g.reload(); await expect(g.locator('#meals')).to_contain_text('Egusi soup')
        m = "[...document.querySelectorAll('#meals .row')].map(r=>[r.querySelector('b').textContent,r.querySelector('.tick').getAttribute('aria-checked')].join())"; assert await g.evaluate(m) == ['Egusi soup,false', 'Jollof rice,true'], await g.evaluate(m)
        for x in ('Pasta bake', 'Yam and egg'): await g.fill('#mi', x); await g.press('#mi', 'Enter')
        await g.click('#meals [aria-label="Pasta bake"]'); assert (await g.evaluate(m))[-1] == 'Pasta bake,true' or 'Pasta bake,true' in (await g.evaluate(m))[2:]; await g.click('#meals [aria-label="Pasta bake"]'); assert 'Pasta bake,false' in await g.evaluate(m); await shot('g-month')
        await g.click('#meals >> text=Yam and egg'); await g.fill('#f-title', 'Yam and eggs'); await g.click('#save'); await g.click('#meals >> text=Egusi soup'); await g.click('[data-a=del]'); await g.reload(); await expect(g.locator('#meals')).to_contain_text('Yam and eggs'); assert 'Egusi' not in await g.inner_text('#meals'); ok('meals are a list: add, tick, untick, edit, delete; old plans moved in once')
        await g.click('[aria-label="Next month"] >> visible=true'); assert await g.inner_text('#mcopy') == 'Add 3 from December'; await g.click('#mcopy'); assert await g.locator('#meals .tick[aria-checked=false]').count() == 3; await g.click('#gnow'); await g.click('#mclear'); assert 'Jollof' not in await g.inner_text('#meals'); await g.click('#toast button'); await expect(g.locator('#meals')).to_contain_text('Jollof'); ok('meals repeat into next month, ticked ones clear with undo')

        # wish list
        await g.goto(url + '#more'); await g.click('#morelist >> text=Wish list'); await expect(g.locator('#wishlist')).to_contain_text('Nothing on your wish list'); await g.click('#wishlist .btn')
        await g.fill('#f-title', 'Sofa'); await g.fill('#f-price', '£450'); await g.fill('#f-link', 'example.com/sofa')
        await g.set_input_files('#wpic', [photo('IMG_1.jpg', '#b5523b'), photo('IMG_2.jpg', '#3b6fb5', (3024, 4032))]); await expect(g.locator('.wshots img[src]')).to_have_count(2); assert await g.input_value('#f-title') == 'Sofa'
        await g.set_input_files('#wdoc', [str(tmp / 'Sofa quote.pdf'), str(tmp / 'sizes.txt'), str(tmp / 'spec.docx'), str(tmp / 'broken.pdf')]); await expect(g.locator('.wdoc')).to_have_count(4); await wait(200); await shot('w-form'); await g.click('#save')
        await expect(g.locator('.wcard img[src]')).to_have_count(1); assert '6 files' in await g.inner_text('.wcard')
        info = await g.evaluate("(async()=>{const w=T.M.get([...T.M.keys()].find(k=>k.startsWith('wish/'))),v=await T.files.get('file/'+w.files[0].id),b=await createImageBitmap(new Blob([v.buf]));return[b.width,b.height,v.buf.byteLength,new TextDecoder('latin1').decode(v.buf).includes('SecretCam')]})()"); assert info[0] == 2200 and not info[3], info; ok(f'photos saved at a sensible size, without location data ({info[2]//1000} KB)')
        await g.click('.wmain'); assert await g.get_attribute('#form a', 'href') == 'https://example.com/sofa'; await g.click('.wshots button >> nth=0'); await expect(g.locator('#vt')).to_have_text('1 of 2'); await wait(200); await shot('w-photo'); await g.evaluate("document.getElementById('vbody').scrollTo(9999,0)"); await expect(g.locator('#vt')).to_have_text('2 of 2'); await g.click('[data-a=wclose]')
        await g.click('.wdoc >> text=Sofa quote.pdf'); await expect(g.locator('.page')).to_have_count(12); await wait(900); ink = "(n=>{const c=document.querySelectorAll('.page canvas')[n];if(!c.width||c.width===300)return 0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=0;i<d.length;i+=4)if(d[i]<90)k++;return k})"
        assert await g.evaluate(ink + '(0)') > 200; assert await g.evaluate(ink + '(11)') == 0; await shot('w-pdf'); await g.evaluate("document.getElementById('vbody').scrollTo(0,1e6)"); await wait(900); assert await g.evaluate(ink + '(11)') > 200 and await g.evaluate("document.querySelector('.page canvas').width") == 0; await g.click('[data-a=wclose]'); ok('PDF opens in the app; only nearby pages are kept in memory')
        await g.click('.wdoc >> text=sizes.txt'); await expect(g.locator('#vbody pre')).to_contain_text('<b>not bold</b>'); await g.click('[data-a=wclose]')
        await g.click('.wdoc >> text=spec.docx'); await expect(g.locator('#vbody')).to_contain_text('can’t be shown here')
        async with g.expect_download() as d: await g.click('#vbody .btn')
        assert (await d.value).suggested_filename == 'spec.docx'; await g.click('[data-a=wclose]'); await g.click('.wdoc >> text=broken.pdf'); await expect(g.locator('#vbody')).to_contain_text('could not be shown'); await g.click('[data-a=wclose]'); ok('text shown; Word files shared or saved; a broken file explained')
        await g.click('[aria-label="Remove broken.pdf"]'); await g.fill('#f-link', 'javascript:alert(1)'); await g.click('#save'); await g.click('.wmain'); await expect(g.locator('#form a')).to_have_count(0); assert await g.locator('.wdoc').count() == 3; await g.click('[data-a=cancel]')
        for n, x in (('Headphones for the train that block out noise', '£99'), ('Desk lamp', ''), ('Air fryer', '£70')):
            await g.click('#tabs .add'); await g.fill('#f-title', n); await g.fill('#f-price', x); await g.click('#save')
        await g.click('[aria-label="Bought: Desk lamp"]'); await expect(g.locator('#wishlist h2')).to_have_text('Bought'); assert await g.evaluate("[...document.querySelectorAll('.wcard')].every(c=>Math.abs(c.getBoundingClientRect().top-c.querySelector('.wph').getBoundingClientRect().top)<1)"); await shot('w-list')
        await g.evaluate('T.N.sweep(-1)'); left = await g.evaluate('T.files.list()'); assert len(left) == 7, left; ok('clean-up keeps files in use and removes the deleted one')
        await g.click('.wmain >> text=Air fryer'); await g.click('[data-a=del]'); await expect(g.locator('#toast')).to_contain_text('deleted'); await g.click('#toast button'); await expect(g.locator('#wishlist')).to_contain_text('Air fryer')
        await g.reload(); await expect(g.locator('.wcard img[src]')).to_have_count(1); ok('add, edit, tick, delete, undo, reload')

        # backup to a new device, then offline
        await g.goto(url + '#more'); await g.click('#morelist [data-a=settings]')
        async with g.expect_download() as d: await g.click('[data-a=backup]')
        path = await (await d.value).path(); await g.click('#save'); c2 = await b.new_context(viewport={'width': 402, 'height': 874}, color_scheme='dark', device_scale_factor=2); h = await c2.new_page(); h.on('pageerror', lambda e: errors.append(str(e))); await h.goto(url + '#wish'); await h.set_input_files('#file', path); await expect(h.locator('.wcard img[src]')).to_have_count(1); await h.screenshot(path=T.SHOTS / 'w-phone.png'); await h.click('.wmain >> text=Sofa'); await h.wait_for_timeout(350); await h.screenshot(path=T.SHOTS / 'w-phone-form.png'); await h.click('.wdoc >> text=Sofa quote.pdf'); await expect(h.locator('.page')).to_have_count(12); await h.goto(url + '#groceries'); await h.reload(); await h.screenshot(path=T.SHOTS / 'g-phone.png', full_page=True); await c2.close(); ok('backup carries photos and documents')
        await g.evaluate('navigator.serviceWorker.ready'); await c.set_offline(True); await g.goto(url + '#wish'); await g.reload(); await g.click('.wmain >> text=Sofa'); await g.click('.wdoc >> text=Sofa quote.pdf'); await expect(g.locator('.page')).to_have_count(12); await g.click('[data-a=wclose]'); await g.click('[data-a=cancel]'); await c.set_offline(False); ok('works offline')

        for w, ht in ((1180, 820), (874, 402)):
            await g.set_viewport_size({'width': w, 'height': ht}); await g.goto(url + '#groceries'); await g.evaluate('scrollTo(0,1e6)'); await wait(100); q = await g.evaluate("[scrollY,document.getElementById('side').getBoundingClientRect().top]"); assert q[0] > 50 and abs(q[1]) < 1, q
        ok('sidebar stays put on long pages')
        for w, ht in SIZES:
            await g.set_viewport_size({'width': w, 'height': ht})
            for v in ('today', 'groceries', 'wish', 'more', 'calendar'):
                await g.goto(url + '#' + v); r = await g.evaluate("[document.documentElement.scrollWidth,[...document.querySelectorAll('main section:not([hidden]) button,main section:not([hidden]) h1')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&!e.closest('.hs')&&(r.right>innerWidth+1||r.left<-1)}).map(e=>e.outerHTML.slice(0,90))]"); assert r[0] <= w and not r[1], (w, v, r)
            await g.goto(url + '#wish'); await g.click('.wmain >> text=Sofa'); r = await g.evaluate("(()=>{const s=document.getElementById('sheet'),b=document.getElementById('save').getBoundingClientRect(),r=document.getElementById('form').getBoundingClientRect();return[s.scrollWidth-s.clientWidth,b.bottom<=innerHeight,r.width]})()"); assert r[0] <= 0 and r[1] and r[2] <= 600, (w, ht, r); await g.click('[data-a=cancel]')
            if w in (874, 1376, 744): await shot(f'w-{w}'); await g.goto(url + '#groceries'); await shot(f'g-{w}')
        ok(f'layout at {len(SIZES)} sizes, 320 to 1920'); errors[:] = [e for e in errors if 'ERR_INTERNET' not in e]; assert not errors, errors; ok('no console errors'); await b.close()
asyncio.run(main())
