"""Dictation, with a stand-in for the browser's recogniser, and a fake microphone plus stand-in model for the on-device engine."""
import asyncio, functools, http.server, math, pathlib, struct, sys, tempfile, threading, wave
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import test_app as T
from test_app import expect, ok, async_playwright

wav = pathlib.Path(tempfile.gettempdir()) / 'speechlike.wav'  # 1 s sound, 1.5 s quiet, 2 s sound, 2.5 s quiet, repeating
with wave.open(str(wav), 'wb') as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(48000)
    f.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(i * .05) * math.sin(i * .0007)) if (i / 48000) % 7 < 1 or 2.5 <= (i / 48000) % 7 < 4.5 else 0) for i in range(48000 * 7)))
LIVE = """self.recs=[];self.webkitSpeechRecognition=self.SpeechRecognition=class{constructor(){recs.push(this);this.list=[]}start(){this.on=1;setTimeout(()=>this.onaudiostart?.(),5)}stop(){if(this.on){this.on=0;setTimeout(()=>this.onend?.(),20)}}
say(t,f){const l=this.list,x=[{transcript:t}];x.isFinal=!!f;if(l.length&&!l.at(-1).isFinal)l.pop();l.push(x);this.onresult({results:l,resultIndex:l.length-1})}fail(e){this.on=0;this.onerror?.({error:e});this.onend?.()}};self.hear=(t,f)=>recs.at(-1).say(t,f)"""
MODEL = """const W=self.Worker;self.sent=[];self.Worker=class{postMessage(d){const n=d.samples.length;if(n>1600){sent.push(n);self.hint=d.words;self.peak=d.samples.reduce((m,v)=>Math.max(m,Math.abs(v)),0)};setTimeout(()=>{this.onmessage({data:n<=1600?{id:d.id,loaded:5,total:10}:{id:d.id,working:true}});setTimeout(()=>this.onmessage({data:{id:d.id,text:n<=1600?'':' Phrase '+(n/16000).toFixed(1)+' [BLANK_AUDIO]'}}),120)},10)}terminate(){}};delete self.SpeechRecognition;delete self.webkitSpeechRecognition;"""

async def main():
    T.release('one'); srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(T.Pages, directory=str(T.root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://localhost:{srv.server_port}/daybook/'
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-audio-capture={wav}'])
        errors = []
        async def page(init, **k):
            c = await b.new_context(locale='en-GB', **k); await c.add_init_script(init); g = await c.new_page(); g.set_default_timeout(6000)
            g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: m.type == 'error' and errors.append(m.text)); await g.goto(url + '#notes'); return g
        text = lambda g: g.evaluate("[...document.querySelectorAll('.tiptap p,.tiptap h1,.tiptap h2')].map(p=>[...p.childNodes].filter(n=>!n.classList?.contains('interim')).map(n=>n.textContent).join(''))")

        g = await page(LIVE, viewport={'width': 1180, 'height': 820}); wait = g.wait_for_timeout
        await g.evaluate("T.write('set','notes/a',{title:'Existing',body:'Some words',up:Date.now()})"); await g.click('.nrow'); await expect(g.locator('.tiptap')).to_contain_text('Some words')
        await g.click('#ntools [data-x=dictate]'); await expect(g.locator('#npop')).to_contain_text('Your voice is sent to Google'); await g.screenshot(path=T.SHOTS / 'd-choose.png'); await g.click('#npop >> text=Live')
        await expect(g.locator('#nrec')).to_contain_text('Listening'); await g.evaluate("hear('this is')"); await expect(g.locator('.interim')).to_have_text(' this is'); t = await text(g); assert t[0] == 'Some words', (t, await g.inner_html('.tiptap'))
        await g.evaluate("hear('this is typed as I speak')"); await g.screenshot(path=T.SHOTS / 'd-live.png'); await g.evaluate("hear('this is typed as I speak full stop',true)"); assert (await text(g))[0] == 'Some words this is typed as I speak.', await text(g); assert not await g.locator('.interim').count(); ok('words show while speaking, then are typed at the end of the note')
        await g.evaluate("hear('it carries on comma like this question mark new line next line starts here',true)"); t = await text(g); assert t[0].endswith('speak. It carries on, like this?') and t[1] == 'Starts here' or t[1:3] == ['', 'Starts here'], t; ok(f'spoken punctuation and new lines')
        await g.evaluate("recs.at(-1).stop()"); await wait(200); assert await g.evaluate('recs.length') == 2; await g.evaluate("hear('after a restart')"); await g.evaluate("recs.at(-1).stop()"); await wait(150); assert 'after a restart' in ' '.join(await text(g)); ok('keeps going when the browser ends a session; unfinished words are kept')
        await g.locator('.tiptap p').first.click(); await g.keyboard.press('Home'); await g.keyboard.type('Typed '); await g.evaluate("hear('spoken',true)"); assert (await text(g))[0].startswith('Typed spoken'), await text(g); ok('typing and speaking work together, at the cursor')
        await g.click('#ntools [aria-label=Bold]'); await g.evaluate("hear('loud',true)"); assert 'loud' in await g.inner_text('.tiptap strong'); await g.click('#ntools [aria-label=Bold]')
        await g.evaluate("hear('last words')"); await g.click('[data-x=dictstop]'); await expect(g.locator('#nrec')).to_be_hidden(); assert 'last words' in ' '.join(await text(g)); n = await g.evaluate('recs.length'); await wait(300); assert await g.evaluate('recs.length') == n; ok('Done stops, and keeps the last words')
        await wait(600); assert 'last words' in await g.evaluate("T.M.get('notes/a').body"); before = await text(g); await g.click('#nundo'); assert await text(g) != before; ok('saved, and can be undone')
        # names and words
        await g.locator('.tiptap p').first.click(); await g.keyboard.press('Control+End'); await g.keyboard.press('Enter'); await g.keyboard.type("Guardian's journal"); await g.keyboard.press('Shift+Home'); await g.click('#ne [data-x=more]'); await g.click('#npop >> text=Fix a dictated word'); assert await g.input_value('#f-heard') == "Guardian's journal"; await g.fill('#f-heard', 'Guardian'); await g.fill('#f-title', 'Gideon'); await g.click('#save'); await wait(150)
        await g.evaluate("T.write('up','meta/words',{list:[...T.M.get('meta/words').list,{w:'Momah',h:''},{w:'Grace',h:''},{w:'Jollof',h:''}]})")
        want = {"guardian's journal": "Gideon's journal", 'giddy on is here': 'Gideon is here', 'gideons journal': "Gideon's journal", 'Gidian said': 'Gideon said', 'call moma now': 'call Momah now', 'mommah rang': 'Momah rang', 'jolof rice': 'Jollof rice', 'gideon and grace': 'Gideon and Grace'}
        same = ['the grass is green', 'my grade was good', 'getting on with it', 'a garden and a guard', 'mama is home', 'he is giving it', 'jelly for lunch', "I'm good at this", 'the guide is long']
        got = {k: await g.evaluate('T.N.fix', k) for k in [*want, *same]}; bad = {k: v for k, v in got.items() if v != want.get(k, k)}; assert not bad, bad; ok('your names are put right, ordinary words are left alone')
        await g.click('#ntools [data-x=dictate]'); await wait(50); await g.evaluate("hear('new line guardians journal',true)"); assert "Gideon's journal" in ' '.join(await text(g)); await g.click('[data-x=dictopts]'); await expect(g.locator('#npop')).to_contain_text('Names and words'); await g.click('#npop >> text=Accent for Live'); await g.click('#npop >> text=Nigerian'); await g.keyboard.press('Escape'); await g.click('[data-x=dictstop]'); await wait(200)
        await g.click('#ntools [data-x=dictate]'); await wait(80); assert await g.evaluate('recs.at(-1).lang') == 'en-NG'; await g.evaluate("recs.at(-1).fail('language-not-supported')"); await wait(150); assert await g.evaluate('recs.at(-1).lang') == 'en-GB'; await g.click('[data-x=dictstop]'); await wait(200); ok('accent choice, with a fallback')
        await g.click('#nl [data-x=new]'); await wait(150); await g.click('#ntools [data-x=dictate]'); await wait(50); await g.evaluate("hear('half a thought')"); await g.click('.nrow >> text=Existing'); await wait(200); assert any('Half a thought' in (v or '') for v in await g.evaluate("[...T.M].filter(([k])=>k.startsWith('notes/')).map(([k,v])=>v.body)")); assert await g.locator('#nrec').is_hidden(); ok('changing note keeps the words in the right note')
        await g.click('#ntools [data-x=dictate]'); await wait(50); await g.evaluate("recs.at(-1).fail('network')"); await expect(g.locator('#npop')).to_contain_text('On this device'); await g.keyboard.press('Escape')
        await g.click('#ntools [data-x=dictate]'); await wait(50); await g.evaluate("recs.at(-1).fail('not-allowed')"); await expect(g.locator('#toast')).to_contain_text('Microphone access is off'); ok('clear messages when the service or microphone is unavailable')

        h = await page(MODEL, viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        await h.evaluate("T.write('set','meta/words',{list:[{w:'Gideon',h:''}]})"); await h.tap('#nl [data-x=new]'); await h.wait_for_timeout(200); await h.tap('#ntools [data-x=dictate]'); await expect(h.locator('#npop')).to_contain_text('Private'); await h.screenshot(path=T.SHOTS / 'd-phone.png'); await h.tap('#npop >> text=On this device')
        await expect(h.locator('#nrec')).to_contain_text('Listening'); await expect(h.locator('.tiptap p').first).to_contain_text('Phrase', timeout=15000); await h.wait_for_timeout(9000); await h.screenshot(path=T.SHOTS / 'd-phone2.png'); await h.tap('[data-x=dictstop]'); await expect(h.locator('#nrec')).to_be_hidden()
        t = ' '.join(await text(h)); sizes = await h.evaluate('sent.map(n=>+(n/16000).toFixed(1))'); print('  typed:', t, '\n  sent (s):', sizes); assert await h.evaluate('hint') == 'Names: Gideon.' and .6 < await h.evaluate('peak') < .75; assert t.count('Phrase') >= 2 and 'BLANK' not in t and max(sizes) < 5; ok('on this device: phrases split at pauses and typed in order')
        await h.evaluate("localStorage.setItem('daybook.dictate','\"keys\"')"); await h.tap('#ntools [data-x=dictate]'); await expect(h.locator('#toast')).to_contain_text('microphone on the keyboard'); assert await h.evaluate("document.activeElement.classList.contains('tiptap')"); await h.tap('#toast button'); await expect(h.locator('#npop')).to_contain_text('Private'); ok('keyboard option opens the keyboard')
        assert not errors, errors; ok('no console errors'); await b.close()
asyncio.run(main())
