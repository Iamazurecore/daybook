'use strict';
// Dictation: speech becomes text while you talk. Two engines give the same callbacks.
//  live:   the browser's own recogniser. Words appear at once. Audio goes to the browser maker's service.
//  device: Whisper in a worker. Text appears after each pause. Audio stays on the device.
self.DaybookDictate=({speech,small,words=()=>'',lang=()=>''})=>{
const API=self.SpeechRecognition||self.webkitSpeechRecognition,android=/Android/.test(navigator.userAgent);
const maker=/Edg\//.test(navigator.userAgent)?'Microsoft':/Chrome|CriOS/.test(navigator.userAgent)?'Google':/Safari/.test(navigator.userAgent)?'Apple':'your browser’s maker';
// cb: state(name, detail), interim(text), final(text), fail(code), done()
function live(cb){let r=null,accent=lang(),stopped=false,tail='',quick=0,heard=false,quiet=0,over=false;
  const watch=()=>{clearTimeout(quiet);quiet=setTimeout(()=>{if(!stopped&&!heard)cb.state('silent')},9000)};
  const settle=()=>{const t=tail;tail='';cb.interim('');if(t.trim())cb.final(t)};
  const finish=()=>{if(over)return;over=true;clearTimeout(quiet);settle();cb.done()};
  const go=()=>{r=new API();r.lang=accent||(/^en/i.test(navigator.language)?navigator.language:'en-GB');r.interimResults=true;r.continuous=!android;r.maxAlternatives=1;const began=Date.now();let used=0,err='';
    r.onaudiostart=()=>{if(!stopped)cb.state('listening')};
    r.onresult=e=>{heard=true;quick=0;cb.state('listening');let t='';for(let i=used;i<e.results.length;i++){const x=e.results[i];if(x.isFinal){used=i+1;tail='';t='';if(x[0].transcript.trim())cb.final(x[0].transcript)}else t+=x[0].transcript}tail=t;cb.interim(t)};
    r.onerror=e=>{err=e.error};
    // Browsers end a session after silence or about a minute, so start another until told to stop
    r.onend=()=>{if(over)return;settle();if(stopped)return finish();
      if(err==='not-allowed'||err==='audio-capture'){over=true;clearTimeout(quiet);return cb.fail(err)}
      if(err==='language-not-supported'&&accent){accent='';return setTimeout(go,60)}
      quick=Date.now()-began<1500?quick+1:0;
      if(['service-not-allowed','network','language-not-supported'].includes(err)||quick>4){over=true;clearTimeout(quiet);return cb.fail('service')}
      setTimeout(()=>{if(stopped)finish();else go()},quick>2?400:60)};
    try{r.start()}catch{over=true;cb.fail('service')}};
  cb.state('starting');watch();go();
  return{stop(){if(stopped)return;stopped=true;clearTimeout(quiet);cb.state('finishing');try{r.stop()}catch{}setTimeout(finish,1500)},now(){stopped=true;finish();try{r.stop()}catch{}}}}

function device(cb){let ctx,stream,node,stopped=false,over=false,pending=0,seg=null,pre=[],floor=.002,hush=0,loud=0,fast=true,asked=0;const wants=[];
  // Joins the blocks, removes any constant offset and brings quiet speech up to a normal level
  const join=l=>{const o=new Float32Array(l.length*480);l.forEach((b,i)=>o.set(b,i*480));let m=0;for(const v of o)m+=v;m/=o.length;let p=0;for(let i=0;i<o.length;i++){o[i]-=m;p=Math.max(p,Math.abs(o[i]))}const g=Math.min(40,.7/(p||1));if(g>1)for(let i=0;i<o.length;i++)o[i]*=g;return o};
  const bare=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const clean=t=>t.replace(/\[[^\]]*\]|\([^)]*\)|♪/g,'').trim();
  const shut=()=>{stream?.getTracks().forEach(t=>t.stop());node?.disconnect();ctx?.close().catch(()=>{});stream=node=ctx=null};
  const end=()=>{if(!over&&stopped&&!pending){over=true;cb.interim('');cb.done()}};
  // Finished phrases are written in order. A draft of the current phrase shows only when the device keeps up
  function write(blocks,last,voiced=99){pending++;const t=Date.now();if(last)cb.state(stopped?'finishing':'writing');
    const hint=words();speech(join(blocks),{small,words:hint,progress:p=>cb.state('loading',p)}).then(x=>{const ms=Date.now()-t;if(!last)fast=ms<1600;else if(ms>2500)fast=false;x=clean(x);if(over)return;if(hint&&bare(x).length>12&&bare(hint).includes(bare(x)))x='';/* only echoed the list */if(voiced<14&&/^(thank you|thanks|thanks for watching|thank you for watching|you|bye|okay)$/.test(bare(x)))x='';/* what Whisper writes for a cough or a click */if(last){cb.interim('');if(x&&/[\p{L}\p{N}]/u.test(x))cb.final(x)}else if(seg)cb.interim(x)},()=>{if(!over){over=true;shut();cb.fail('engine')}}).then(()=>{pending--;if(!stopped&&!pending&&!over)cb.state('listening');end()})}
  const cut=()=>{const s=seg;seg=null;hush=0;if(s&&loud>=8)write(s,true,loud);loud=0};
  function block(b){if(stopped)return;let e=0;for(const v of b)e+=v*v;e=Math.sqrt(e/b.length);const on=e>Math.max(.0025,floor*2.6);if(!on)floor=floor*.97+e*.03;
    if(!seg){pre.push(b);if(pre.length>16)pre.shift();if(on&&++hush>=2){seg=pre;pre=[];loud=2;hush=0;asked=seg.length}else if(!on)hush=0;return}
    seg.push(b);if(on){loud++;hush=0}else hush++;
    if(hush>=24||seg.length>=800)return cut(); // a 0.7 s pause, or 24 s without one
    if(fast&&!pending&&seg.length-asked>50){asked=seg.length;write(seg.slice(),false)}}
  (async()=>{cb.state('starting');
    try{ctx=new(self.AudioContext||self.webkitAudioContext)();const woke=ctx.resume();stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:true}});await woke}catch(e){shut();if(!over){over=true;cb.fail(e.name==='NotAllowedError'?'not-allowed':'audio-capture')}return}
    try{await ctx.audioWorklet.addModule('dictate-mic.js');if(stopped){shut();return end()}node=new AudioWorkletNode(ctx,'mic',{numberOfOutputs:0});node.port.onmessage=e=>block(e.data);ctx.createMediaStreamSource(stream).connect(node);stream.getAudioTracks()[0].onended=()=>{if(!stopped)self_.stop()}}catch{shut();over=true;return cb.fail('engine')}
    // Loads the model straight away, so the first words do not wait for it
    pending++;speech(new Float32Array(1600),{small,progress:p=>cb.state('loading',p)}).then(()=>{},()=>{if(!over){over=true;shut();cb.fail('engine')}}).then(()=>{pending--;if(!stopped&&!over)cb.state('listening');end()});
  })();
  const self_={stop(){if(stopped)return;cut();stopped=true;shut();cb.state('finishing');end()},now(){this.stop()}};return self_}
return{live:API?live:null,device:self.AudioWorkletNode&&navigator.mediaDevices?.getUserMedia?device:null,maker};
};
