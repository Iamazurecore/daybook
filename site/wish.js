'use strict';
// Wish list attachments: photos and documents, kept in the file store as file/<id>, with a small thumb/<id> for photos.
// The wish itself is wish/<id> in the main store and lists its files: {id, name, type, size, img}.
self.DaybookWish=({$,esc,ic,uid,files,say,saveFile,refresh})=>{
const MAX=60e6,urls=new Map();let busy=0;
const size=n=>n<1e6?Math.max(1,Math.round(n/1e3))+' KB':(n/1e6).toFixed(1)+' MB';
const kind=f=>f.type||({pdf:'application/pdf',txt:'text/plain',csv:'text/csv',md:'text/plain'})[f.name.split('.').pop().toLowerCase()]||'application/octet-stream';

// ---- adding. Photos are redrawn at a sensible size, which also removes the location stored in them
const decode=async f=>{try{return await createImageBitmap(f,{imageOrientation:'from-image'})}catch{const u=URL.createObjectURL(f);try{const i=new Image();i.src=u;await i.decode();return i}finally{setTimeout(()=>URL.revokeObjectURL(u),1000)}}};
const shrink=(src,max,q)=>new Promise((ok,no)=>{const w=src.width||src.naturalWidth,h=src.height||src.naturalHeight,k=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(src,0,0,c.width,c.height);c.toBlob(b=>{c.width=0;b?ok(b.arrayBuffer()):no(Error('encode'))},'image/jpeg',q)});
async function add(list,into){for(const f of list){busy++;refresh();
    try{const id=uid(),type=kind(f),at=Date.now();
      if(f.size>MAX){say(`${f.name} is over 60 MB, so it was not added`);continue}
      let pic=null;if(type.startsWith('image/'))pic=await decode(f).catch(()=>null);
      if(pic){const buf=await shrink(pic,2200,.86),th=await shrink(pic,520,.8);pic.close?.();await files.put('file/'+id,{type:'image/jpeg',buf,at});await files.put('thumb/'+id,{type:'image/jpeg',buf:th,at});into.push({id,name:f.name.replace(/\.\w+$/,'')+'.jpg',type:'image/jpeg',size:buf.byteLength,img:true})}
      else{await files.put('file/'+id,{type,buf:await f.arrayBuffer(),at});into.push({id,name:f.name,type,size:f.size,img:false})}
    }catch{say('That file could not be saved. This device may be out of space.')}finally{busy--;refresh()}}}

// ---- showing
const thumb=f=>`<img data-th="${esc(f.id)}" alt="">`;
function fill(root){root.querySelectorAll('img[data-th]:not([src])').forEach(async i=>{const id=i.dataset.th;if(!urls.has(id)){const v=await files.get('thumb/'+id).catch(()=>null)||await files.get('file/'+id).catch(()=>null);if(!v)return;if(!urls.has(id))urls.set(id,URL.createObjectURL(new Blob([v.buf],{type:v.type})))}i.src=urls.get(id)})}
const ext=n=>(n.includes('.')?n.split('.').pop():'file').slice(0,4).toUpperCase();
function form(f){const l=f.files||[],p=l.filter(x=>x.img),d=l.filter(x=>!x.img);
  return`<div><div class="lbl">Photos</div><div class="wshots">${p.map(x=>`<span><button data-a="wview" data-id="${esc(x.id)}" aria-label="View ${esc(x.name)}">${thumb(x)}</button><button class="rm" data-a="wrm" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">${ic('minus')}</button></span>`).join('')}<button class="wadd" data-a="wphoto">${ic('plus')}<span>Add photos</span></button></div></div>
  <div><div class="lbl">Documents</div><div class="card">${d.map(x=>`<div class="f"><button class="rm" data-a="wrm" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">${ic('minus')}</button><button class="wdoc" data-a="wview" data-id="${esc(x.id)}"><b>${esc(x.name)}</b><small>${esc(ext(x.name))}, ${size(x.size)}</small></button></div>`).join('')}<div class="f"><button class="link" data-a="wfile">Add document</button>${busy?'<span class="sub">Saving</span>':''}</div></div></div>`}

// ---- viewer
const box=$('view'),body=$('vbody');let clean=[],now=null,lib=null;
const pdfjs=()=>lib||=import('./vendor/pdf/pdf.min.mjs').then(m=>{m.GlobalWorkerOptions.workerSrc=new URL('vendor/pdf/pdf.worker.min.mjs',document.baseURI).href;return m},e=>{lib=null;throw e});
const note=t=>{body.innerHTML=`<div class="empty"><h2>${esc(t)}</h2><p>You can still open it in another app.</p><button class="btn" data-a="wsave">Share or save</button></div>`};
async function view(list,id){const f=list.find(x=>x.id===id);if(!f)return;now=f;const mine=()=>now===f&&box.open;$('vt').textContent=f.name;body.className='';body.innerHTML='<div class="empty">Loading</div>';if(!box.open)box.showModal();body.scrollTop=0;
  try{if(f.img){const p=list.filter(x=>x.img);body.className='pics';body.innerHTML=p.map(x=>`<div data-id="${esc(x.id)}"><img alt="${esc(x.name)}"></div>`).join('');
      for(const x of[f,...p.filter(x=>x!==f)]){const v=await files.get('file/'+x.id);if(!mine()&&!p.includes(now))return;const el=[...body.children].find(e=>e.dataset.id===x.id);if(!v||!el)continue;const u=URL.createObjectURL(new Blob([v.buf],{type:v.type}));clean.push(()=>URL.revokeObjectURL(u));el.firstChild.src=u;if(x===f)el.scrollIntoView({inline:'center',block:'nearest'})}
      const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){const x=p.find(x=>x.id===e.target.dataset.id);if(x&&box.open){now=x;$('vt').textContent=p.length>1?`${p.indexOf(x)+1} of ${p.length}`:x.name}}}),{root:body,threshold:.6});[...body.children].forEach(e=>io.observe(e));clean.push(()=>io.disconnect());return}
    const v=await files.get('file/'+f.id);if(!mine())return;if(!v)throw Error('missing');
    if(f.type==='application/pdf')return await pdf(v.buf,mine);
    if(/^text\/|json$/.test(f.type)){const e=document.createElement('pre');e.textContent=new TextDecoder().decode(v.buf.slice(0,400000));body.replaceChildren(e);return}
    note('This type of file can’t be shown here')
  }catch(e){if(mine())note(e?.name==='PasswordException'?'This PDF needs a password':'This file could not be shown')}}
async function pdf(buf,mine){const m=await pdfjs(),dir=new URL('vendor/pdf/',document.baseURI).href,task=m.getDocument({data:new Uint8Array(buf.slice(0)),wasmUrl:dir+'wasm/',standardFontDataUrl:dir+'fonts/',cMapUrl:dir+'cmaps/',cMapPacked:true,enableXfa:false});clean.push(()=>task.destroy().catch(()=>{}));
  const doc=await task.promise;if(!mine())return;const first=(await doc.getPage(1)).getViewport({scale:1});if(!mine())return;body.className='pages';
  body.innerHTML=Array.from({length:doc.numPages},(_,i)=>`<div class="page" data-p="${i+1}" style="aspect-ratio:${first.width}/${first.height}"><canvas role="img" aria-label="Page ${i+1} of ${doc.numPages}"></canvas></div>`).join('');
  // Only pages near the screen keep a drawing, because tablets have little memory for them
  const jobs=new Map(),draw=async el=>{if(jobs.has(el))return;const j={};jobs.set(el,j);try{const p=await doc.getPage(+el.dataset.p),one=p.getViewport({scale:1});el.style.aspectRatio=one.width+'/'+one.height;const w=el.clientWidth,r=Math.min(devicePixelRatio||1,2),vp=p.getViewport({scale:w*r/one.width}),c=el.firstChild;if(jobs.get(el)!==j||!mine())return;c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);j.task=p.render({canvas:c,viewport:vp});await j.task.promise}catch{}},drop=el=>{const j=jobs.get(el);if(!j)return;jobs.delete(el);j.task?.cancel();el.firstChild.width=0};
  const io=new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting?draw(e.target):drop(e.target)),{root:body,rootMargin:'900px 0px'});body.querySelectorAll('.page').forEach(e=>io.observe(e));
  let wide=body.clientWidth;const ro=new ResizeObserver(()=>{if(Math.abs(body.clientWidth-wide)<8)return;wide=body.clientWidth;const l=[...jobs.keys()];l.forEach(drop);l.forEach(draw)});ro.observe(body);clean.push(()=>{io.disconnect();ro.disconnect();[...jobs.keys()].forEach(drop)})}
box.addEventListener('close',()=>{clean.forEach(f=>f());clean=[];now=null;body.innerHTML=''});
const save=async()=>{const f=now;if(!f)return;const v=await files.get('file/'+f.id).catch(()=>null);v?saveFile(f.name,v.type,v.buf):say('This file could not be read')};
return{add,form,fill,view,save,thumb,size,close:()=>box.close(),busy:()=>busy>0};
};
