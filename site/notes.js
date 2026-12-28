'use strict';
// Notes: list, rich text editor, handwriting, voice recordings.
// A note is notes/<id> in the main store: {title, body (plain text), doc (editor JSON), folder, pin, trash, at, up}.
// Handwriting and audio live in the file store, as ink/<id> and audio/<id>, and the doc refers to them by id.
self.DaybookNotes=app=>{
const {$,esc,ic,uid,write,all,one,say,files,put,ask}=app;
const sec=$('v-notes'),wide=()=>innerWidth>=700,get=id=>one('notes',id);
const pref=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('daybook.'+k));localStorage.setItem('daybook.'+k,JSON.stringify(v))}catch{return null}};
let cur=null,isNew=false,editor=null,dirty=false,timer=0,stamp=0,kit=null,folder=pref('folder')||'',full=false,on=false;

// ---- list
const conf=()=>({folders:[],...one('meta','notes')});
const TRASH='#deleted',DAY=864e5;
const plain=n=>(n.body||'').replace(/\s+/g,' ').trim();
const has=(d,t)=>!!d&&(d.type===t||(d.content||[]).some(x=>has(x,t)));
const sub=n=>plain(n).slice(0,120)||(has(n.doc,'voice')?'Voice recording':has(n.doc,'sketch')?'Handwritten note':'No additional text');
const stampText=t=>{const d=new Date(t),k=app.key(d);return k===app.today()?d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):k===app.plus(app.today(),-1)?'Yesterday':d.toLocaleDateString([],{day:'numeric',month:'short',year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric'})};
const shown=()=>{const q=$('ns').value.trim().toLowerCase();return all('notes').filter(n=>(folder===TRASH?n.trash:!n.trash&&(!folder||n.folder===folder))&&(!q||(n.title+' '+n.body).toLowerCase().includes(q))).sort((a,b)=>(b.up||0)-(a.up||0))};
function list(){
  if(folder&&folder!==TRASH&&!conf().folders.includes(folder))folder='';
  $('nfname').textContent=folder===TRASH?'Recently deleted':folder||'All notes';
  const l=shown(),t=new Date();t.setHours(0,0,0,0);const age=n=>(t-(n.up||0))/DAY;
  const groups=folder===TRASH?[['',()=>true]]:[['Pinned',n=>n.pin],['Today',n=>age(n)<=0],['Yesterday',n=>age(n)<=1],['Previous 7 days',n=>age(n)<=7],['Previous 30 days',n=>age(n)<=30],['Older',()=>true]],left=new Set(l);
  const h=groups.map(([g,f])=>{const x=l.filter(n=>left.has(n)&&f(n));x.forEach(n=>left.delete(n));return x.length?(g?`<h3>${g}</h3>`:'')+`<div class="card">${x.map(n=>`<button class="nrow" data-x="open" data-id="${esc(n.id)}" data-f="n${esc(n.id)}" ${n.id===cur?'aria-current="true"':''}><b>${esc(n.title||plain(n).slice(0,60)||'New note')}</b><small><span>${stampText(n.up||0)}</span> ${esc(sub(n))}</small>${!folder&&n.folder?`<small>${esc(n.folder)}</small>`:''}</button>`).join('')}</div>`:''}).join('');
  put('notelist',(folder===TRASH&&l.length?'<p class="nhint">Notes are deleted for good after 30 days.</p>':'')+(h||`<div class="empty"><h2>${$('ns').value.trim()?'No matching notes':folder===TRASH?'Nothing here':'No notes'}</h2>${$('ns').value.trim()||folder===TRASH?'':'<p>Tap the pencil button to write one.</p>'}</div>`))}

// ---- saving
const empty=()=>editor&&!$('ntitle').value.trim()&&!editor.getText().trim()&&!has(editor.getJSON(),'sketch')&&!has(editor.getJSON(),'voice');
function save(){clearTimeout(timer);if(!dirty||!cur||!editor)return;dirty=false;const o=get(cur);
  if(!o&&(!isNew||empty()))return;
  isNew=false;const{id:_,...b}=o||{at:Date.now(),folder:folder===TRASH?'':folder,pin:false};
  stamp=Date.now();write('set','notes/'+cur,{...b,title:$('ntitle').value.trim(),body:editor.getText({blockSeparator:'\n'}),doc:editor.getJSON(),up:stamp})}
const touch=()=>{dirty=true;clearTimeout(timer);timer=setTimeout(save,500)};
function leave(){if(!cur)return;endDictation(true);pen.stop();save();const o=get(cur);if(o&&empty()&&dict?.note!==cur)write('del','notes/'+cur);editor?.destroy();editor=null;cur=null;isNew=false;pop()}

// ---- opening
let loading=null;
const loadKit=()=>loading||=new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/editor.js';s.onload=()=>{kit=self.NoteKit;ok()};s.onerror=()=>{loading=null;s.remove();no()};document.head.append(s)});
const fromText=t=>({type:'doc',content:String(t||'').split('\n').map(l=>l?{type:'paragraph',content:[{type:'text',text:l}]}:{type:'paragraph'})});
let turn=0,pushed=false;
async function show(id,fresh){const me=++turn;leave();cur=id;isNew=!!fresh;placed=false;layout();list();
  try{await loadKit()}catch{if(me===turn){cur=null;layout();say('The editor could not load. Check your connection and try again.')}return}
  if(me!==turn)return;const n=get(id)||{title:'',body:''};stamp=n.up||0;const trash=!!n.trash;
  $('ntitle').value=n.title||'';$('ntitle').readOnly=trash;$('ndate').textContent=new Date(n.up||Date.now()).toLocaleString([],{day:'numeric',month:'long',year:'numeric',hour:'numeric',minute:'2-digit'});
  $('nbody').textContent='';sec.classList.toggle('trash',trash);
  const make=content=>new kit.Editor({element:$('nbody'),content,editable:!trash,extensions:extensions(),enableContentCheck:true,editorProps:{attributes:{'aria-label':'Note','role':'textbox','aria-multiline':'true'},transformPasted:renew},onUpdate:touch,onFocus:()=>{placed=true},onTransaction:()=>tools()});
  try{editor=make(n.doc||fromText(n.body))}catch{$('nbody').textContent='';editor=make(fromText(n.body))}
  grow();tools();$('nscroll').scrollTop=0;if(fresh)$('ntitle').focus()}
function layout(){const two=wide();sec.classList.toggle('two',two);sec.classList.toggle('open',!!cur);sec.classList.toggle('full',full&&two);
  document.body.classList.toggle('nv',on);document.body.classList.toggle('nopen',on&&!!cur&&!two);fit()}
const grow=()=>{const t=$('ntitle');t.style.height='auto';t.style.height=t.scrollHeight+'px'};
// The page follows the visible area, so the toolbar sits above the on-screen keyboard
const vv=self.visualViewport;
function fit(){if(!on||!vv||vv.scale>1.05)return;sec.style.top=vv.offsetTop+'px';sec.style.height=vv.height+'px';sec.classList.toggle('kb',innerHeight-vv.height>120)}
vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);
const go=id=>{const h='#notes'+(id?'/'+id:'');if(wide()||(!id&&!cur)){history.replaceState(null,'',h);route()}else if(location.hash===h)route();else{pushed=!!id;location.hash=h}};
function route(){const id=location.hash.split('/')[1]||'';if(!on)return;
  if(id&&id!==cur){if(get(id))show(id);else if(!isNew){history.replaceState(null,'','#notes');route()}}
  else if(!id){const f=wide()&&shown()[0];if(f)return go(f.id);leave();layout();list()}
  else{layout();list()}}
function create(){const id=uid();if(folder===TRASH){folder='';pref('folder','')}$('ns').value='';
  if(wide())history.replaceState(null,'','#notes/'+id);else{history.pushState(null,'','#notes/'+id);pushed=true}show(id,true)}

// ---- editor
const SERIF="'Lora Variable',serif",FONTS=[['Default',''],['Inter','Inter,sans-serif'],['Nunito Sans',"'Nunito Sans Variable',sans-serif"],['Atkinson',"'Atkinson Hyperlegible Next Variable',sans-serif"],['Lora',SERIF],['Source Serif',"'Source Serif 4 Variable',serif"],['JetBrains Mono',"'JetBrains Mono Variable',monospace"]];
const COLOURS=['red','orange','yellow','green','blue','purple','grey'],SIZES=[13,15,17,20,24,28,34,42];
const waits=new Map(); // copies still being written
function renew(slice){const fix=f=>kit.Fragment.fromArray([...Array(f.childCount).keys()].map(i=>{const n=f.child(i);if(n.type.name==='sketch'||n.type.name==='voice'){const id=uid(),k=n.type.name==='sketch'?'ink/':'audio/';waits.set(id,(async()=>{await waits.get(n.attrs.id);const v=await files.get(k+n.attrs.id);if(v)await files.put(k+id,v)})().catch(()=>{}));return n.type.create({...n.attrs,id})}return n.childCount?n.copy(fix(n.content)):n}));
  return new kit.Slice(fix(slice.content),slice.openStart,slice.openEnd)}
function extensions(){const K=kit,attr=(name,def,num)=>({default:def,parseHTML:e=>{const v=e.getAttribute('data-'+name);return num?+v||def:v??def},renderHTML:a=>({['data-'+name]:a[name]})});
  const block=(name,attrs,view)=>K.Node.create({name,group:'block',atom:true,selectable:true,draggable:false,addAttributes:()=>attrs,parseHTML:()=>[{tag:`div[data-node=${name}]`}],renderHTML:({HTMLAttributes:h})=>['div',{'data-node':name,...h}],renderText:()=>'',addNodeView:()=>view});
  return[K.StarterKit.configure({heading:{levels:[1,2,3]},link:{openOnClick:true,autolink:true,defaultProtocol:'https',HTMLAttributes:{rel:'noopener noreferrer',target:'_blank'}}}),K.TextStyleKit.configure({backgroundColor:false,lineHeight:false}),K.TextAlign.configure({types:['heading','paragraph']}),K.Highlight.configure({multicolor:true}),K.TaskList,K.TaskItem.configure({nested:true}),K.Placeholder.configure({placeholder:'Start writing'}),K.Extension.create({name:'interim',addProseMirrorPlugins:()=>[new K.Plugin({props:{decorations:st=>dict?.words&&dict.note===cur?K.DecorationSet.create(st.doc,[K.Decoration.widget(st.selection.to,()=>{const e=document.createElement('span');e.className='interim';e.textContent=(gap(st)?' ':'')+dict.words;return e},{side:1,key:dict.words})]):null}})]}),
    block('sketch',{id:attr('id',''),h:attr('h',320,true),paper:attr('paper','plain')},sketchView),
    block('voice',{id:attr('id',''),dur:attr('dur',0,true),name:attr('name','Recording')},voiceView)]}
// Changes one block's attributes without adding an undo step
const setAttrs=(getPos,a)=>{if(!editor)return;const p=getPos();if(p===undefined)return;const n=editor.state.doc.nodeAt(p);if(n)editor.view.dispatch(editor.state.tr.setNodeMarkup(p,undefined,{...n.attrs,...a}).setMeta('addToHistory',false))};
const drop=getPos=>{const p=getPos();if(p===undefined||!editor)return;editor.view.dispatch(editor.state.tr.delete(p,p+editor.state.doc.nodeAt(p).nodeSize));say('Removed from note',()=>editor?.commands.undo())};
const blockEnd=()=>{const{$to}=editor.state.selection;return $to.depth?$to.after(1):$to.pos};
const findId=id=>{let r=-1;editor.state.doc.forEach((n,o)=>{if(n.attrs.id===id)r=o+n.nodeSize});return r};
// Adds blocks to a note, whether or not it is the one on screen
function insert(note,blocks,after){
  if(note===cur&&editor){const p=after?findId(after):-1;editor.commands.insertContentAt(p>=0?p:blockEnd(),blocks);dirty=true;save();return}
  const n=get(note);if(!n)return;const{id:_,...b}=n,doc=n.doc||fromText(n.body),c=[...doc.content],i=after?c.findIndex(x=>x.attrs?.id===after):-1;c.splice(i>=0?i+1:c.length,0,...blocks);
  const text=blocks.flatMap(x=>x.content||[]).map(x=>x.text).filter(Boolean).join('\n');write('set','notes/'+note,{...b,doc:{...doc,content:c},body:text?(b.body?b.body+'\n':'')+text:b.body||'',up:Date.now()})}

// ---- toolbar
const btn=(x,icon,label,o={})=>`<button data-x="${x}" ${o.v!==undefined?`data-v="${esc(o.v)}"`:''} aria-label="${label}" title="${label}" ${o.is!==undefined?`aria-pressed="${!!o.is}"`:''} ${o.off?'disabled':''}>${icon.length>12?icon:ic(icon)}</button>`;
const txt=(t,s='')=>`<span class="tx" style="${s}">${t}</span>`;
function tools(){if(!editor)return;const is=(...a)=>editor.isActive(...a),sep='<i class="sp"></i>';
  if(pen.active)put('ntools',pen.bar());
  else put('ntools',btn('format',txt('Aa'),'Text style, font and colour')+btn('list','n-check','Checklist',{v:'taskList',is:is('taskList')})+btn('draw','n-pen','Draw or handwrite')+btn('dictate','n-mic','Dictate: type by speaking',{is:!!dict,off:!!rec})+sep+btn('mark',txt('B','font-weight:700'),'Bold',{v:'bold',is:is('bold')})+btn('mark',txt('I','font-style:italic;font-family:'+esc(SERIF)),'Italic',{v:'italic',is:is('italic')})+btn('mark',txt('U','text-decoration:underline'),'Underline',{v:'underline',is:is('underline')})+btn('hl','n-hl','Highlight',{v:'yellow',is:is('highlight')})+sep+btn('list','n-ul','Bullet list',{v:'bulletList',is:is('bulletList')})+btn('list','n-ol','Numbered list',{v:'orderedList',is:is('orderedList')})+sep+btn('rec','n-wave','Record audio',{off:!!rec||!!dict}));
  const c=editor.can();$('nundo').disabled=pen.active?!pen.canUndo():!c.undo();$('nredo').disabled=pen.active?!pen.canRedo():!c.redo();
  if(!$('npop').hidden&&$('npop').dataset.k==='format')put('npop',format())}
let whole=false;
function format(){const is=(...a)=>editor.isActive(...a),st=editor.getAttributes('textStyle'),size=parseInt(st.fontSize)||17,al=['left','center','right','justify'].find(a=>editor.isActive({textAlign:a}))||'left',hc=editor.getAttributes('highlight').color||'';
  const style=(n,t,s,a)=>`<button data-x="block" data-v="${n}" aria-pressed="${a}" style="${s}">${t}</button>`;
  return`<div class="styles">${style('1','Title','font-size:24px;font-weight:700',is('heading',{level:1}))}${style('2','Heading','font-size:20px;font-weight:600',is('heading',{level:2}))}${style('3','Subheading','font-size:17px;font-weight:600',is('heading',{level:3}))}${style('0','Body','',is('paragraph')&&!is('blockquote'))}${style('quote','Quote','color:var(--sub)',is('blockquote'))}${style('code','Code',"font-family:'JetBrains Mono Variable',monospace;font-size:15px",is('codeBlock'))}</div>
  <div class="grp">${btn('mark',txt('B','font-weight:700'),'Bold',{v:'bold',is:is('bold')})}${btn('mark',txt('I','font-style:italic;font-family:'+esc(SERIF)),'Italic',{v:'italic',is:is('italic')})}${btn('mark',txt('U','text-decoration:underline'),'Underline',{v:'underline',is:is('underline')})}${btn('mark',txt('S','text-decoration:line-through'),'Strikethrough',{v:'strike',is:is('strike')})}${btn('link','n-link','Link',{is:is('link')})}${btn('clear','n-clear','Clear formatting')}</div>
  <div class="grp">${['left','center','right','justify'].map(a=>btn('align','n-'+a,{left:'Align left',center:'Centre',right:'Align right',justify:'Justify'}[a],{v:a,is:al===a})).join('')}${btn('indent','n-out','Move list item out',{v:-1})}${btn('indent','n-in','Move list item in',{v:1})}${btn('rule','minus','Divider')}</div>
  <div class="seg">${[['','Selected text'],['1','Whole note']].map(([v,t])=>`<button data-x="scope" data-v="${v}" aria-pressed="${whole===!!v}">${t}</button>`).join('')}</div>
  <div class="fonts">${FONTS.map(([n,f])=>`<button data-x="font" data-v="${esc(f)}" aria-pressed="${(st.fontFamily||'').replace(/["'\s]/g,'')===f.replace(/["'\s]/g,'')}" style="font-family:${esc(f||'inherit')}">${n}</button>`).join('')}</div>
  <div class="frow"><span>Size</span><span class="step"><button data-x="size" data-v="-1" aria-label="Smaller">${ic('minus')}</button><b>${size}</b><button data-x="size" data-v="1" aria-label="Larger">${ic('plus')}</button></span></div>
  <div class="frow"><span>Text</span><span class="sw2"><button data-x="colour" data-v="" class="ink" aria-label="Default colour" aria-pressed="${!st.color}"></button>${COLOURS.map(c=>`<button data-x="colour" data-v="${c}" style="--c:var(--t-${c})" aria-label="${c} text" aria-pressed="${st.color===`var(--t-${c})`}"></button>`).join('')}</span></div>
  <div class="frow"><span>Highlight</span><span class="sw2"><button data-x="hl" data-v="" class="none" aria-label="No highlight" aria-pressed="${!is('highlight')}"></button>${COLOURS.map(c=>`<button data-x="hl" data-v="${c}" style="--c:var(--h-${c})" aria-label="${c} highlight" aria-pressed="${hc===`var(--h-${c})`}"></button>`).join('')}</span></div>`}
let popAt=null;
function pop(k,h,at){const p=$('npop');if(!k){p.hidden=true;p.dataset.k='';popAt=null;return}
  if(!p.hidden&&p.dataset.k===k)return pop();p.dataset.k=k;p.hidden=false;put('npop',h);popAt=at;place()}
function place(){const p=$('npop');if(p.hidden||!popAt?.isConnected)return;const r=popAt.getBoundingClientRect(),s=sec.getBoundingClientRect(),w=p.offsetWidth,up=r.top-s.top>s.height/2;
  p.style.left=Math.max(8,Math.min(r.left-s.left,s.width-w-8))+'px';p.style.top=up?'auto':r.bottom-s.top+6+'px';p.style.bottom=up?s.bottom-r.top+6+'px':'auto';p.style.maxHeight=(up?r.top-s.top:s.bottom-r.bottom)-14+'px'}
const menu=l=>l.filter(Boolean).map(([x,t,o={}])=>`<button class="mi${o.red?' late':''}" data-x="${x}" ${o.v!==undefined?`data-v="${esc(o.v)}"`:''} ${o.id?`data-id="${esc(o.id)}"`:''}>${esc(t)}${o.on?ic('ok'):''}</button>`).join('');
// Runs a font or size command on the selection, or on the whole note
const styled=f=>{if(!whole){focus();return f(editor.chain()).run()};const{from,to}=editor.state.selection;f(editor.chain().selectAll()).setTextSelection({from,to}).run()};

// ---- handwriting
const W=768,MAXH=6000; // sketches use a fixed 768-unit width, so they look the same on every screen
const INK={ink:['#1c1c1e','#f2f2f7'],red:['#d70015','#ff6961'],orange:['#c04c00','#ffb340'],yellow:['#d6a400','#ffd426'],green:['#248a3d','#30db5b'],blue:['#0071e3','#409cff'],purple:['#8944ab','#da8fff']};
const PEN_W=[2,4,7],HL_W=[14,22,34],views=new Set();
const dark=()=>getComputedStyle(sec).colorScheme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
const pen={active:null,tool:'pen',c:'ink',hc:'yellow',w:1,finger:null,...pref('pen'),
  start(v){if(pen.active===v)return;pen.active?.dom.classList.remove('on');pen.active=v;v.dom.classList.add('on');editor.commands.blur();pop();if(pen.finger===null)pen.finger=!pref('stylus');tools()},
  stop(){if(!pen.active)return;pen.active.dom.classList.remove('on');pen.active=null;tools()},
  keep(){pref('pen',{tool:pen.tool,c:pen.c,hc:pen.hc,w:pen.w,finger:pen.finger})},
  canUndo:()=>pen.active.undo.length>0,canRedo:()=>pen.active.redo.length>0,
  bar(){const hl=pen.tool==='hl',c=hl?pen.hc:pen.c;return btn('tool','n-pen','Pen',{v:'pen',is:pen.tool==='pen'})+btn('tool','n-hl','Highlighter',{v:'hl',is:hl})+btn('tool','n-er','Eraser',{v:'er',is:pen.tool==='er'})+'<i class="sp"></i>'
    +(pen.tool==='er'?'':[0,1,2].map(i=>btn('width',`<span class="wd" style="--w:${[4,8,14][i]}px"></span>`,['Thin','Medium','Thick'][i],{v:i,is:pen.w===i})).join('')+'<i class="sp"></i>'+Object.keys(INK).filter(k=>!hl||k!=='ink').map(k=>`<button class="ic" data-x="ink" data-v="${k}" style="--c:${INK[k][dark()?1:0]}" aria-label="${k==='ink'?'Black or white':k}" aria-pressed="${c===k}"></button>`).join('')+'<i class="sp"></i>')
    +btn('finger','n-hand','Draw with finger',{is:pen.finger})+btn('paper','n-paper','Paper style')+btn('drawdone',txt('Done','font-weight:600;color:var(--blue)'),'Finish drawing')}};
const cache=new WeakMap();
function outline(s,live){let p=!live&&cache.get(s);if(p)return p;const a=[];for(let i=0;i<s.p.length;i+=3)a.push([s.p[i],s.p[i+1],s.p[i+2]]);
  const o=kit.getStroke(a,s.t==='h'?{size:s.w,thinning:0,smoothing:.5,streamline:.5,simulatePressure:false,last:!live}:{size:s.w*1.6,thinning:.55,smoothing:.5,streamline:.35,simulatePressure:!!s.m,last:!live});
  p=new Path2D();if(o.length){p.moveTo(o[0][0],o[0][1]);for(let i=0;i<o.length;i++){const[x,y]=o[i],[u,v]=o[(i+1)%o.length];p.quadraticCurveTo(x,y,(x+u)/2,(y+v)/2)}p.closePath()}
  if(!live)cache.set(s,p);return p}
const paint=(c,s,live)=>{c.globalAlpha=s.t==='h'?.38:1;c.fillStyle=(INK[s.c]||INK.ink)[dark()?1:0];c.fill(outline(s,live));c.globalAlpha=1};
const hits=(s,x,y,r)=>{const p=s.p,d=(r+s.w/2)**2;for(let i=0;i<p.length;i+=3){const ax=p[i],ay=p[i+1],j=Math.min(i+3,p.length-3),dx=p[j]-ax,dy=p[j+1]-ay,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l)):0;if((ax+t*dx-x)**2+(ay+t*dy-y)**2<=d)return true}return false};
const seen=new IntersectionObserver(l=>l.forEach(e=>{const v=[...views].find(v=>v.dom===e.target);if(v){v.vis=e.isIntersecting;v.size()}}),{root:$('nscroll'),rootMargin:'600px'});
const wideWatch=new ResizeObserver(l=>l.forEach(e=>[...views].find(v=>v.dom===e.target)?.size()));
function sketchView({node,getPos}){
  const dom=document.createElement('div');dom.className='sketch';dom.contentEditable='false';dom.innerHTML=`<canvas></canvas><canvas></canvas><button class="sx" data-x="sketchmenu" aria-label="Drawing options">${ic('more')}</button>`;
  const[base,top]=dom.querySelectorAll('canvas'),b=base.getContext('2d'),t=top.getContext('2d');
  const v={dom,ink:[],undo:[],redo:[],vis:true,ok:false,get node(){return node},getPos,size,render,commit,begin};
  let k=1,live=null,gone=null,raf=0,pid=null,saving=Promise.resolve(),pan=null;
  function size(){const w=dom.clientWidth;if(!w)return;const h=w*node.attrs.h/W;dom.style.height=h+'px';if(!v.vis){base.width=top.width=0;return}
    const r=Math.min(devicePixelRatio||1,Math.sqrt(12e6/(w*h)));k=w/W*r;const x=Math.round(w*r),y=Math.round(h*r);if(base.width!==x||base.height!==y){base.width=top.width=x;base.height=top.height=y}render()}
  function render(){if(!base.width)return;b.setTransform(1,0,0,1,0,0);b.clearRect(0,0,base.width,base.height);b.setTransform(k,0,0,k,0,0);for(const s of v.ink)if(s.t==='h')paint(b,s);for(const s of v.ink)if(s.t!=='h')paint(b,s)}
  const wipe=()=>{t.setTransform(1,0,0,1,0,0);t.clearRect(0,0,top.width,top.height)};
  const flush=()=>{const id=node.attrs.id,data={v:1,s:v.ink.slice(),at:Date.now()};saving=saving.then(()=>files.put('ink/'+id,data)).catch(()=>say('Your drawing could not be saved. This device may be out of space.'));touch()};
  function commit(op,back){ // op: {add:[strokes], del:[strokes]}
    const{add=[],del=[]}=op,d=new Set(del);v.ink=v.ink.filter(s=>!d.has(s)).concat(add);if(!back){v.undo.push(op);v.redo=[]}render();flush();tools()}
  v.back=()=>{const o=v.undo.pop();if(o){v.redo.push(o);commit({add:o.del,del:o.add},true)}};v.forth=()=>{const o=v.redo.pop();if(o){v.undo.push(o);commit(o,true)}};
  const at=e=>{const r=dom.getBoundingClientRect();return[(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*W/r.width]};
  const r1=x=>Math.round(x*10)/10;
  function add(e){const[x,y]=at(e);
    if(gone){for(const s of v.ink)if(!gone.has(s)&&hits(s,x,y,10)){gone.add(s)}const keep=v.ink;v.ink=keep.filter(s=>!gone.has(s));render();v.ink=keep;return}
    const p=live.p,n=p.length;if(n&&Math.abs(p[n-3]-x)<.4&&Math.abs(p[n-2]-y)<.4)return;p.push(r1(x),r1(Math.max(0,y)),live.m?.5:Math.round((e.pressure||.5)*100)/100)}
  const frame=()=>{raf=0;if(!live)return;wipe();t.setTransform(k,0,0,k,0,0);paint(t,live,true)};
  function begin(e){if(!v.ok||!editor?.isEditable)return;pen.start(v);pid=e.pointerId;try{dom.setPointerCapture(pid)}catch{}
    const er=pen.tool==='er'||e.buttons&32;gone=er?new Set():null;live=er?null:{t:pen.tool==='hl'?'h':'p',c:pen.tool==='hl'?pen.hc:pen.c,w:(pen.tool==='hl'?HL_W:PEN_W)[pen.w],p:[],...(e.pointerType==='pen'?{}:{m:1})};add(e);if(live)raf||=requestAnimationFrame(frame)}
  function end(cancel){if(pid===null)return;pid=null;const s=live,g=gone;live=gone=null;cancelAnimationFrame(raf);raf=0;wipe();
    if(cancel){render();return}if(g){if(g.size)commit({del:[...g]});else render();return}if(!s?.p.length)return;
    let low=0;for(let i=1;i<s.p.length;i+=3)low=Math.max(low,s.p[i]);commit({add:[s]});if(low>node.attrs.h-90&&node.attrs.h<MAXH)setAttrs(getPos,{h:Math.min(MAXH,Math.ceil(low+260))})}
  const draws=e=>e.pointerType==='pen'||(pen.active===v&&(pen.finger||e.pointerType==='mouse'));
  dom.addEventListener('pointerdown',e=>{if(e.target.closest('.sx')||e.button>0&&!(e.buttons&32))return;if(e.pointerType==='pen')stylus();if(pid!==null||!draws(e)){if(pid===null&&pen.active!==v)tap=[e.clientX,e.clientY];return}begin(e)});
  let tap=null;
  dom.addEventListener('pointermove',e=>{if(e.pointerId!==pid)return;(e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]).forEach(add);if(live)raf||=requestAnimationFrame(frame)});
  dom.addEventListener('pointerup',e=>{if(e.pointerId===pid)end();else if(tap&&Math.hypot(e.clientX-tap[0],e.clientY-tap[1])<8&&editor?.isEditable)pen.start(v);tap=null});
  dom.addEventListener('pointercancel',e=>{if(e.pointerId===pid)end(true);tap=null});
  // Stops scrolling and iPadOS Scribble from taking the Pencil's strokes. Two fingers still scroll while drawing with a finger
  const hold=e=>{if(e.target.closest?.('.sx'))return;const st=[...e.changedTouches].some(x=>x.touchType==='stylus')||(pid!==null&&!pen.finger);
    if(st)return e.cancelable&&e.preventDefault();if(pen.active!==v||!pen.finger)return;e.cancelable&&e.preventDefault();
    if(e.touches.length>1){if(pid!==null)end(true);const y=(e.touches[0].clientY+e.touches[1].clientY)/2;if(pan!==null)$('nscroll').scrollTop-=y-pan;pan=y}};
  dom.addEventListener('touchstart',hold,{passive:false});dom.addEventListener('touchmove',hold,{passive:false});dom.addEventListener('touchend',()=>pan=null);
  const paper=()=>dom.dataset.paper=node.attrs.paper;paper();views.add(v);seen.observe(dom);wideWatch.observe(dom);dom._v=v;
  (async()=>{await waits.get(node.attrs.id);const d=await files.get('ink/'+node.attrs.id).catch(()=>null);if(Array.isArray(d?.s))v.ink=d.s.filter(s=>Array.isArray(s?.p)&&s.w>0).concat(v.ink);v.ok=true;size();v.ready?.()})();
  return{dom,update(n){if(n.type.name!=='sketch'||n.attrs.id!==node.attrs.id)return false;node=n;paper();size();return true},stopEvent:()=>true,ignoreMutation:()=>true,destroy(){if(pen.active===v)pen.stop();views.delete(v);seen.unobserve(dom);wideWatch.unobserve(dom)}}}
function stylus(){if(pref('stylus'))return;pref('stylus',true);pen.finger=false;pen.keep()} // as in Notes: once a Pencil is used, fingers scroll
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{views.forEach(v=>v.render());tools()});
const lastSketch=()=>{const d=editor.state.doc;let i=d.childCount-1;while(i>=0&&d.child(i).type.name==='paragraph'&&!d.child(i).childCount)i--;return i>=0&&d.child(i).type.name==='sketch'?[...views].find(v=>v.node.attrs.id===d.child(i).attrs.id):null};
function newSketch(h=320,end){const id=uid();let pos=blockEnd();if(end){const d=editor.state.doc;pos=d.content.size;if(d.childCount&&d.lastChild.type.name==='paragraph'&&!d.lastChild.childCount)pos-=d.lastChild.nodeSize}
  editor.commands.insertContentAt(pos,{type:'sketch',attrs:{id,h,paper:pref('paper')||'plain'}});const v=[...views].find(v=>v.node.attrs.id===id);if(v)v.ok=true;return v}
// A Pencil touching the empty part of the page starts writing there
const blank=e=>editor?.isEditable&&(e.target===$('nscroll')||e.target===$('npage')||e.target===$('nbody'));
$('nscroll').addEventListener('pointerdown',e=>{if(!blank(e))return;if(e.pointerType!=='pen'){if(pen.active)pen.stop();else if(e.target!==$('nscroll')||e.offsetY>80)setTimeout(()=>editor&&focus('end'));return}
  stylus();e.preventDefault();let v=lastSketch();const under=v&&e.clientY>v.dom.getBoundingClientRect().top;if(!under)v=newSketch(320,true);if(!v)return;
  v.size();const r=v.dom.getBoundingClientRect(),y=(e.clientY-r.top)*W/r.width;if(y>v.node.attrs.h-60)setAttrs(v.getPos,{h:Math.min(MAXH,Math.ceil(y+260))});v.begin(e)});
for(const n of['touchstart','touchmove'])$('nscroll').addEventListener(n,e=>{if(blank(e)&&e.cancelable&&[...e.changedTouches].some(x=>x.touchType==='stylus'))e.preventDefault()},{passive:false});

// ---- voice
let rec=null,playing=null,worker=null,jobs=new Map();
const mmss=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600);return(h?h+':'+String(Math.floor(s/60)%60).padStart(2,'0'):Math.floor(s/60))+':'+String(s%60).padStart(2,'0')};
const recTime=()=>rec?(rec.ms+(rec.since?Date.now()-rec.since:0))/1000:0;
const MIC={NotAllowedError:'Microphone access is off. Allow it for Daybook in your device or browser settings, then try again.',NotFoundError:'No microphone was found.',NotReadableError:'Another app is using the microphone.'};
async function record(){if(rec||dict||!cur)return;if(!navigator.mediaDevices?.getUserMedia||!self.MediaRecorder)return say('This browser cannot record audio');
  const note=cur;rec={note,ms:0,since:0,parts:[],id:uid()};tools();let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}catch(e){rec=null;tools();return say(MIC[e.name]||'Recording could not start')}
  const type=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  try{const m=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:64000}),r=rec;Object.assign(r,{m,stream});if(isNew&&cur===note){dirty=true;keepNew(note)}
    m.ondataavailable=e=>{if(e.data.size)r.parts.push(e.data)};m.onstop=()=>finish(r);m.onerror=()=>stop();
    stream.getAudioTracks()[0].onended=()=>stop(); // a call or another app took the microphone
    m.start(1000);r.since=Date.now();navigator.wakeLock?.request('screen').then(l=>{if(rec===r)r.lock=l;else l.release()}).catch(()=>{})}
  catch{stream.getTracks().forEach(t=>t.stop());rec=null;say('Recording could not start')}
  playing?.pause();recBar();tools()}
// A recording needs a saved note to belong to, even an empty one
const keepNew=id=>{if(!get(id)){isNew=false;stamp=Date.now();write('set','notes/'+id,{at:stamp,folder:folder===TRASH?'':folder,pin:false,title:$('ntitle').value.trim(),body:'',doc:editor.getJSON(),up:stamp})}};
const pauseRec=()=>{if(!rec?.m)return;if(rec.since){rec.ms+=Date.now()-rec.since;rec.since=0;try{rec.m.pause()}catch{}}else{rec.since=Date.now();try{rec.m.resume()}catch{}}recBar()};
const stop=bin=>{if(!rec?.m||rec.ended)return;rec.ended=true;rec.bin=bin===true;if(rec.since){rec.ms+=Date.now()-rec.since;rec.since=0}try{rec.m.state==='inactive'?finish(rec):rec.m.stop()}catch{finish(rec)}};
async function finish(r){if(r.done)return;r.done=true;r.ended=true;if(r.since){r.ms+=Date.now()-r.since;r.since=0}r.stream.getTracks().forEach(t=>t.stop());r.lock?.release().catch(()=>{});if(rec===r)rec=null;recBar();tools();
  if(r.bin||!r.parts.length){if(!r.bin)say('Nothing was recorded');return}
  const type=(r.m.mimeType||r.parts[0].type||'audio/mp4').split(';')[0];
  try{await files.put('audio/'+r.id,{type,buf:await new Blob(r.parts,{type}).arrayBuffer(),at:Date.now()})}catch{return say('The recording could not be saved. This device may be out of space.')}
  if(!get(r.note))return say('The note for this recording was deleted');
  const name='Recording, '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});insert(r.note,[{type:'voice',attrs:{id:r.id,dur:Math.round(r.ms/100)/10,name}}]);if(r.note!==cur)say('Recording saved in its note')}
function recBar(){$('nrec').classList.toggle('dict',!!dict);if(dict)return dictBar();$('nrec').hidden=!rec?.m;if(!rec?.m)return;put('nrec',`<span class="dotr${rec.since?' live':''}"></span><b id="rectime">${mmss(recTime())}</b><span class="sub">${rec.since?'Recording':'Paused'}</span><span style="flex:1"></span><button class="link" data-x="recbin">Discard</button><button class="link" data-x="recpause">${rec.since?'Pause':'Resume'}</button><button class="btn" data-x="recstop">Stop</button>`)}
setInterval(()=>{const e=$('rectime');if(e&&rec)e.textContent=mmss(recTime())},250);
function voiceView({node,getPos}){const dom=document.createElement('div');dom.className='voice';dom.contentEditable='false';let audio=null,url='',busy=false,drag=false;
  dom.innerHTML=`<button class="play" aria-label="Play">${ic('n-play')}</button><div class="vmid"><b></b><input type="range" min="0" max="1000" value="0" aria-label="Position"><small></small></div><button class="sx" data-x="voicemenu" aria-label="Recording options">${ic('more')}</button><p class="vst" hidden></p>`;
  const[play,range,small,name,st]=['.play','input','small','b','.vst'].map(q=>dom.querySelector(q)),dur=()=>node.attrs.dur||(isFinite(audio?.duration)?audio.duration:0);
  const draw=()=>{name.textContent=node.attrs.name;const c=audio?.currentTime||0;if(!drag)range.value=dur()?c/dur()*1000:0;range.style.setProperty('--p',range.value/10+'%');small.textContent=audio&&c?mmss(c)+' / '+mmss(dur()):mmss(dur());const p=audio&&!audio.paused;if(play._p!==p){play._p=p;play.innerHTML=ic(p?'n-pause':'n-play');play.setAttribute('aria-label',p?'Pause':'Play')}};
  async function open(){if(audio)return audio;await waits.get(node.attrs.id);const f=await files.get('audio/'+node.attrs.id);if(!f)throw 0;url=URL.createObjectURL(new Blob([f.buf],{type:f.type}));audio=new Audio(url);audio.preload='auto';for(const n of['timeupdate','play','pause','ended'])audio.addEventListener(n,draw);audio.addEventListener('ended',()=>{audio.currentTime=0});return audio}
  play.onclick=async()=>{if(busy)return;busy=true;try{const a=await open();if(a.paused){if(playing&&playing!==a)playing.pause();playing=a;await a.play()}else a.pause()}catch(e){if(e?.name!=='AbortError')say('This recording could not be played')}busy=false;draw()};
  range.oninput=()=>{drag=true;range.style.setProperty('--p',range.value/10+'%');small.textContent=mmss(range.value/1000*dur())+' / '+mmss(dur())};range.onchange=async()=>{try{(await open()).currentTime=range.value/1000*dur()}catch{}drag=false;draw()};
  dom._v={get node(){return node},getPos,state(t){st.hidden=!t;st.textContent=t||''}};const j=jobs.get(node.attrs.id);if(j)dom._v.state(j.text);draw();
  return{dom,update(n){if(n.type.name!=='voice'||n.attrs.id!==node.attrs.id)return false;node=n;draw();return true},stopEvent:()=>true,ignoreMutation:()=>true,destroy(){audio?.pause();if(playing===audio)playing=null;if(url)URL.revokeObjectURL(url)}}}
const jobText=(id,t)=>{const j=jobs.get(id);if(j)j.text=t;const e=[...document.querySelectorAll('.voice')].find(d=>d._v?.node.attrs.id===id);e?._v.state(t)};
async function samples(f){const C=self.AudioContext||self.webkitAudioContext,c=new C();try{const a=await c.decodeAudioData(f.buf.slice(0)),o=new OfflineAudioContext(1,Math.max(1,Math.ceil(a.duration*16000)),16000),s=o.createBufferSource();s.buffer=a;s.connect(o.destination);s.start();return(await o.startRendering()).getChannelData(0)}finally{c.close().catch(()=>{})}}
async function transcribe(id){if(jobs.has(id)||!cur)return;const note=cur;jobs.set(id,{note,text:''});jobText(id,'Preparing');
  const fail=t=>{jobText(id,'');jobs.delete(id);say(t)};let pcm;
  try{pcm=await samples(await files.get('audio/'+id))}catch{return fail('This recording could not be read')}
  speech(pcm,{small:phone,words:'',progress:p=>jobText(id,`Downloading speech model, ${p}%`),working:()=>jobText(id,'Writing out the recording')}).then(t=>{jobText(id,'');jobs.delete(id);if(t)insert(note,[{type:'paragraph',content:[{type:'text',text:t}]}],id);else say('No speech was found')},()=>fail('Transcription failed. Check your connection and free space, then try again.'))}
const phone=/iPhone|Android/.test(navigator.userAgent),asks=new Map();
function speech(samples,{small,progress,working,words=''}={}){return new Promise((ok,no)=>{const id=uid();asks.set(id,{ok,no,progress,working});
  if(!worker){worker=new Worker('voice/voice.js',{type:'module'});worker.onerror=()=>{worker=null;const l=[...asks.values()];asks.clear();l.forEach(a=>a.no(Error('worker')))};
    worker.onmessage=({data:d})=>{const a=asks.get(d.id);if(!a)return;if(d.total)a.progress?.(Math.round(d.loaded/d.total*100));else if(d.working)a.working?.();else{asks.delete(d.id);if(d.error!==undefined)a.no(Error(d.error));else{pref('voice-'+(small?'s':'b'),true);a.ok(d.text)}}}}
  worker.postMessage({id,samples,small,words},[samples.buffer])})}

// ---- dictation
let dict=null,placed=false; // placed: you have put the cursor somewhere in this note
const touch_=navigator.maxTouchPoints>1&&matchMedia('(pointer: coarse)').matches,engines=self.DaybookDictate({speech,small:false,words:()=>words().length?'Names: '+words().map(x=>x.w).join(', ')+'.':'',lang:()=>pref('accent')||''});
// ---- your words: names the recogniser should know, and what it tends to hear instead
const words=()=>one('meta','words')?.list||[],keepWords=list=>write('up','meta/words',{list});
const rx=t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),letters=t=>t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu,'');
const bones=t=>letters(t).replace(/ph/g,'f').replace(/(?:ck|[cq])/g,'k').replace(/j/g,'g').replace(/d/g,'t').replace(/b/g,'p').replace(/v/g,'f').replace(/z/g,'s').replace(/[aeiouyhw]/g,'').replace(/(.)\1+/g,'$1');
const like=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=q}return 1-p[b.length]/Math.max(a.length,b.length)};
function fixWords(t){for(const{w,h}of words()){
    for(const x of(h||'').split(',').map(x=>x.trim()).filter(Boolean))t=t.replace(new RegExp('(?<![\\p{L}\\p{N}])'+rx(x).replace(/['’]/g,"['’]?")+"(['’]?s)?(?![\\p{L}\\p{N}])",'giu'),(m,s)=>w+(s?"'s":''));
    const n=w.split(/\s+/).length,a=letters(w),b=bones(w);if(a.length<4)continue;
    for(const k of[n+1,n])t=t.replace(new RegExp(`(?<![\\p{L}\\p{N}'’])[\\p{L}\\p{N}]+(?:[ -][\\p{L}\\p{N}]+){${k-1}}(?=['’]|[^\\p{L}\\p{N}]|$)`,'gu'),m=>{const c=letters(m);if(c===a)return w;const v=like(a,c);if(c.endsWith('s')&&!a.endsWith('s')&&c.length>a.length){const d=c.slice(0,-1),u=like(a,d);if(bones(d)===b&&u>=.66)return w+"'s"}if(bones(m)===b&&v>=.66||v>=.85)return w;return m})}
  return t}
const wordForm=(x,title,h)=>app.form('word',{title:title||'',heard:h||''},(t,g)=>{const l=words().filter(y=>y!==x&&y.w.toLowerCase()!==t.toLowerCase()),o=words().find(y=>y.w.toLowerCase()===t.toLowerCase());keepWords([...l,{w:t,h:[...new Set([...(x?'':o?.h||'').split(','),...g.split(',')].map(s=>s.trim()).filter(Boolean))].join(', ')}]);if(!x&&g&&editor&&!editor.state.selection.empty&&letters(editor.state.doc.textBetween(editor.state.selection.from,editor.state.selection.to,' '))===letters(g))chain().insertContent(t).run();say(`Daybook will listen for ${t}`)});
const gap=st=>{const{$to}=st.selection,b=$to.parent.isTextblock?$to.parent.textBetween(0,$to.parentOffset,'\n','\n'):'';return b&&!/[\s(“"'‘]$/.test(b)};
const CUES=[[/\s*[,.]?\s*\bnew paragraph\b[,.]?\s*/gi,'\n\n'],[/\s*[,.]?\s*\b(?:new line|newline|next line)\b[,.]?\s*/gi,'\n']],MARKS=[[/\s*\bfull stop\b\.?/gi,'.'],[/\s*\bcomma\b,?/gi,','],[/\s*\bquestion mark\b\??/gi,'?'],[/\s*\bexclamation (?:mark|point)\b!?/gi,'!']];
const cues=t=>{t=fixWords(t);for(const[a,b]of[...MARKS,...CUES])t=t.replace(a,b);return t.replace(/[^\S\n]+/g,' ').replace(/^ +| +$/g,'')};
function typeText(raw){const t=cues(raw);if(!t)return;
  if(dict.note!==cur||!editor){const l=t.split(/\n+/).filter(Boolean).map(x=>({type:'paragraph',content:[{type:'text',text:x}]}));if(l.length)insert(dict.note,l);return}
  if(!editor.state.selection.$to.parent.isTextblock)editor.commands.insertContentAt(blockEnd(),{type:'paragraph'});
  t.split('\n').forEach((part,i)=>{if(i)editor.commands.keyboardShortcut('Enter');if(!part)return;const{to,$to,empty:e}=editor.state.selection;if(!e)editor.commands.setTextSelection(to);
    const before=$to.parent.textBetween(0,$to.parentOffset,'\n','\n').trimEnd();let s=part.trim();if(!before||/[.!?]$/.test(before))s=s.replace(/^\p{Ll}/u,c=>c.toUpperCase());s=s.replace(/([.!?] )(\p{Ll})/gu,(m,a,c)=>a+c.toUpperCase());
    if(gap(editor.state)&&!/^[.,!?;:]/.test(s))s=' '+s;editor.view.dispatch(editor.state.tr.insertText(s).scrollIntoView())})}
const redrawWords=()=>{if(editor&&!editor.isDestroyed)editor.view.dispatch(editor.state.tr.setMeta('addToHistory',false).scrollIntoView())};
const DSTATE={starting:'Starting',listening:'Listening',writing:'Writing',finishing:'Finishing',silent:'Not hearing anything yet'};
function dictBar(){$('nrec').hidden=!dict;if(!dict)return;const s=dict.state,busy=s==='loading';put('nrec',`<span class="dotr${s==='listening'||s==='writing'?' live':''}"></span><b>${busy?`Downloading speech model, ${dict.pct||0}%`:DSTATE[s]}</b><span style="flex:1"></span>${s==='silent'&&engines.device?'<button class="link" data-x="dictswitch">Switch method</button>':'<button class="link" data-x="dictopts">Options</button>'}<button class="btn" data-x="dictstop">Done</button>`)}
function endDictation(now){if(!dict)return;now?dict.run?.now():dict.run?.stop()}
function dictate(kind){if(dict||rec||!editor?.isEditable)return;const make=engines[kind];if(!make)return choose();pref('dictate',kind);pen.stop();pop();playing?.pause();
  if(isNew)keepNew(cur);if(!placed){editor.commands.setTextSelection(editor.state.doc.content.size);placed=true}if(touch_){document.activeElement?.blur()}else focus();
  const me=dict={note:cur,kind,words:'',state:'starting',run:null},mine=f=>(...a)=>{if(dict===me)f(...a)};
  const over=()=>{const had=me.words;me.words='';dict=null;me.lock?.release().catch(()=>{});if(had)redrawWords();save();recBar();tools()};
  navigator.wakeLock?.request('screen').then(l=>{if(dict===me)me.lock=l;else l.release()}).catch(()=>{});
  me.run=make({state:mine((s,p)=>{me.state=s;if(s==='loading')me.pct=p;recBar()}),interim:mine(t=>{t=cues(t).replace(/\n+/g,' ');if(t===me.words)return;me.words=t;redrawWords()}),final:mine(t=>{me.words='';typeText(t)}),done:mine(over),
    fail:mine(c=>{over();if(c==='not-allowed')say(MIC.NotAllowedError);else if(c==='audio-capture')say(MIC.NotFoundError);else if(c==='service'&&engines.device){say('Live dictation is not available here right now');choose()}else say('Dictation could not start. Check your connection and free space, then try again.')})});
  recBar();tools()}
// Asked once, because the two methods treat your voice differently
// The device's own dictation types into the note like any keyboard, and already knows your contacts' names
const useKeys=()=>{pref('dictate','keys');dict?.run.now();if(!placed){editor.commands.setTextSelection(editor.state.doc.content.size);placed=true}focus();say('Tap the microphone on the keyboard',()=>choose(),'Options')};
const ACCENTS=[['','Same as this device'],['en-GB','British'],['en-US','American'],['en-NG','Nigerian'],['en-GH','Ghanaian'],['en-KE','Kenyan'],['en-ZA','South African'],['en-IN','Indian'],['en-IE','Irish'],['en-AU','Australian']];
const apple=/iP(hone|ad)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function choose(){const at=document.querySelector('#ntools [data-x=dictate]')||$('ntools'),now=dict?.kind||pref('dictate'),opt=(v,t,d)=>`<button class="mi" data-x="dictgo" data-v="${v}"><span><b>${t}</b><small>${d}</small></span>${now===v?ic('ok'):''}</button>`;
  const K=touch_&&opt('keys',apple?'Apple keyboard':'Keyboard microphone',`Most accurate on a ${phone?'phone':'tablet'}. Tap the microphone on the on-screen keyboard and speak.`),
    L=engines.live&&opt('live','Live',`Words appear as you speak. Your voice is sent to ${engines.maker}, and it needs internet.${apple?' Unreliable on some recent iPhone and iPad versions.':''}`),
    V=engines.device&&opt('device','On this device',`Private. Text appears after each pause.${pref('voice-b')?'':' Downloads about 95 MB the first time, so use Wi-Fi.'}`);
  if(!K&&!L&&!V)return say('This browser cannot take dictation');if($('npop').dataset.k==='dictate')pop();
  pop('dictate',`<p class="nhint" style="border:0">How should Daybook hear you?</p>`+(touch_?[K,V,L]:[L,V]).filter(Boolean).join('')+'<hr>'+menu([['words','Names and words'+(words().length?`  ${words().length}`:'')],L&&['accents','Accent for Live: '+(ACCENTS.find(a=>a[0]===(pref('accent')||''))||ACCENTS[0])[1]]]),at)}

// ---- actions
// The editor's own focus command waits a frame, which can lose fast typing
const focus=at=>{if(at)editor.commands.setTextSelection(at==='start'?1:editor.state.doc.content.size);editor.view.focus()};
const chain=()=>{focus();return editor.chain()};
const target=b=>b.closest('.sketch,.voice')?._v||picked;let picked=null;
const X={
 home:()=>{leave();app.go(innerWidth<860?'more':'today')},new:create,open:b=>go(b.dataset.id),list:()=>{full=!full;layout()},back:()=>{if(pushed){pushed=false;history.back()}else{history.replaceState(null,'','#notes');leave();route()}},
 undo:()=>pen.active?pen.active.back():editor.commands.undo(),redo:()=>pen.active?pen.active.forth():editor.commands.redo(),
 format:b=>pop('format',format(),b),scope:b=>{whole=!!b.dataset.v;tools()},
 mark:b=>chain().toggleMark(b.dataset.v).run(),list_:b=>({taskList:c=>c.toggleTaskList(),bulletList:c=>c.toggleBulletList(),orderedList:c=>c.toggleOrderedList()}[b.dataset.v](chain()).run()),
 hl:b=>{const c=b.dataset.v;!c||(b.closest('#ntools')&&editor.isActive('highlight'))?chain().unsetHighlight().run():chain().setHighlight({color:`var(--h-${c})`}).run()},
 colour:b=>b.dataset.v?chain().setColor(`var(--t-${b.dataset.v})`).run():chain().unsetColor().run(),
 font:b=>styled(c=>b.dataset.v?c.setFontFamily(b.dataset.v):c.unsetFontFamily()),
 size:b=>{const s=parseInt(editor.getAttributes('textStyle').fontSize)||17,d=+b.dataset.v,n=d>0?SIZES.find(x=>x>s)||s:[...SIZES].reverse().find(x=>x<s)||s;styled(c=>n===17?c.unsetFontSize():c.setFontSize(n+'px'))},
 block:b=>{const v=b.dataset.v,c=chain();(v==='quote'?c.toggleBlockquote():v==='code'?c.toggleCodeBlock():+v?c.toggleHeading({level:+v}):c.clearNodes()).run()},
 align:b=>chain().setTextAlign(b.dataset.v).run(),indent:b=>{const t=editor.isActive('taskList')?'taskItem':'listItem';+b.dataset.v>0?chain().sinkListItem(t).run():chain().liftListItem(t).run()},
 rule:()=>chain().setHorizontalRule().run(),clear:()=>chain().unsetAllMarks().clearNodes().run(),
 link:()=>{const h=editor.getAttributes('link').href||'';pop();ask('Link',h,'Address, such as example.com',v=>{if(!v)return chain().extendMarkRange('link').unsetLink().run();const u=/^[a-z][\w+.-]*:/i.test(v)?v:'https://'+v;if(!/^(https?|mailto|tel):/i.test(u))return say('That address is not supported');editor.state.selection.empty&&!h?chain().insertContent({type:'text',text:v,marks:[{type:'link',attrs:{href:u}}]}).run():chain().extendMarkRange('link').setLink({href:u}).run()},true)},
 draw:()=>{const n=editor.state.selection.node,v=n?.type.name==='sketch'?[...views].find(v=>v.node.attrs.id===n.attrs.id):newSketch();if(v){pen.start(v);v.dom.scrollIntoView({block:'center',behavior:'smooth'})}},
 tool:b=>{pen.tool=b.dataset.v;pen.keep();tools()},width:b=>{pen.w=+b.dataset.v;pen.keep();tools()},ink:b=>{pen.tool==='hl'?pen.hc=b.dataset.v:pen.c=b.dataset.v;pen.keep();tools()},
 finger:()=>{pen.finger=!pen.finger;pen.keep();tools();say(pen.finger?'Draw with a finger or Pencil. Scroll with two fingers.':'Fingers scroll. Draw with a Pencil or mouse.')},drawdone:()=>pen.stop(),
 paper:b=>{const p=pen.active?.node.attrs.paper;picked=pen.active;pop('paper',menu([['plain','Plain'],['lines','Lined'],['grid','Grid'],['dots','Dots']].map(([v,t])=>['setpaper',t,{v,on:p===v}])),b)},setpaper:b=>{pref('paper',b.dataset.v);if(picked)setAttrs(picked.getPos,{paper:b.dataset.v});pop()},
 sketchmenu:b=>{picked=target(b);pop('sk'+picked.node.attrs.id,menu([['sketchimg','Save as image'],picked.ink.length&&editor.isEditable&&['sketchclear','Clear drawing'],editor.isEditable&&['remove','Delete drawing',{red:1}]]),b)},
 sketchclear:()=>{pop();picked.commit({del:picked.ink.slice()});const v=picked;say('Drawing cleared',()=>v.back())},remove:()=>{pop();drop(picked.getPos)},
 sketchimg:()=>{const v=picked;pop();const c=document.createElement('canvas'),x=c.getContext('2d');c.width=W*2;c.height=v.node.attrs.h*2;x.fillStyle=dark()?'#1c1c1e':'#fff';x.fillRect(0,0,c.width,c.height);x.scale(2,2);for(const s of[...v.ink].sort((a,b)=>(a.t==='h'?0:1)-(b.t==='h'?0:1)))paint(x,s);c.toBlob(f=>f?app.saveFile('drawing.png','image/png',f):say('The image could not be saved'))},
 dictate:()=>{if(dict)return endDictation();const k=pref('dictate');k==='keys'?useKeys():engines[k]&&pref('dictate-v')===2?dictate(k):choose()},
 words:()=>{if(dict)endDictation();put('npop','<p class="nhint" style="border:0">Add names and words Daybook gets wrong. It will listen for them.</p>'+menu([...words().map((x,i)=>['word',x.w+(x.h?`  (hears “${x.h}”)`:''),{v:i}]),['wordadd','Add a name or word']]));place()},word:b=>{const v=b.dataset.v;put('npop',menu([['wordedit','Edit',{v}],['worddel','Remove',{v,red:1}]]));place()},wordedit:b=>{const x=words()[+b.dataset.v];pop();wordForm(x,x.w,x.h)},worddel:b=>{const l=words();pop();keepWords(l.filter((x,i)=>i!==+b.dataset.v));say('Removed',()=>keepWords(l))},wordadd:()=>{pop();wordForm()},
 fixword:()=>{const{from,to}=editor.state.selection,t=editor.state.doc.textBetween(from,to,' ').trim();pop();wordForm(null,'',t.split(/\s+/).length<=6?t.replace(/['’]s$/,''):'')},accents:()=>{put('npop',menu(ACCENTS.map(([v,t])=>['accent',t,{v,on:(pref('accent')||'')===v}])));place()},accent:b=>{pref('accent',b.dataset.v);pop();choose()},
 dictgo:b=>{const k=b.dataset.v;pop();pref('dictate-v',2);if(k==='keys')return useKeys();if(dict){const o=dict;o.run.now();const t=Date.now(),go=()=>dict?Date.now()-t<8000&&setTimeout(go,60):dictate(k);go()}else dictate(k)},dictstop:()=>endDictation(),dictopts:()=>choose(),dictswitch:()=>choose(),
 rec:()=>record(),recpause:pauseRec,recstop:()=>stop(),recbin:()=>{stop(true);say('Recording discarded')},
 voicemenu:b=>{picked=target(b);const id=picked.node.attrs.id;pop('vo'+id,menu([editor.isEditable&&!jobs.has(id)&&['transcribe','Transcribe to text'],editor.isEditable&&['rename','Rename'],['voicesave','Save audio file'],editor.isEditable&&['remove','Delete recording',{red:1}]]),b)},
 transcribe:b=>{const id=picked.node.attrs.id;if(pref('voice-'+(phone?'s':'b'))){pop();return transcribe(id)}put('npop',`<div class="ask"><b>Transcribe on this device</b><p>The first time, Daybook downloads a free speech model from Hugging Face. It is ${phone?'about 60':'about 95'} MB, so use Wi-Fi. Your recording is never uploaded.</p><button class="btn" data-x="transcribego">Download and transcribe</button></div>`);place()},transcribego:()=>{pop();transcribe(picked.node.attrs.id)},
 rename:()=>{const v=picked;pop();ask('Rename recording',v.node.attrs.name,'Name',t=>t&&setAttrs(v.getPos,{name:t}))},
 voicesave:async()=>{const v=picked;pop();const f=await files.get('audio/'+v.node.attrs.id).catch(()=>null);f?app.saveFile('recording.'+(f.type.includes('mp4')?'m4a':'webm'),f.type,f.buf):say('This recording could not be read')},
 more:b=>{const n=get(cur)||{};save();pop('more',n.trash?menu([['recover','Recover note'],['purge','Delete for good',{red:1}]]):menu([['pin',n.pin?'Unpin':'Pin to top'],['move','Move to folder'],['fixword','Fix a dictated word'],['copy','Copy text'],navigator.share&&['share','Share text'],['trash','Delete note',{red:1}]])+`<p class="nhint">${(editor.getText().match(/\S+/g)||[]).length} words</p>`,b)},
 pin:()=>{pop();keepNew(cur);write('up','notes/'+cur,{pin:!get(cur).pin})},
 move:()=>{put('npop',menu([['moveto','No folder',{v:'',on:!get(cur)?.folder}],...conf().folders.map(f=>['moveto',f,{v:f,on:get(cur)?.folder===f}]),['movenew','New folder']]));place()},moveto:b=>{pop();keepNew(cur);write('up','notes/'+cur,{folder:b.dataset.v})},movenew:()=>{pop();const id=cur;newFolder(f=>{keepNew(id);write('up','notes/'+id,{folder:f})})},
 copy:()=>{pop();navigator.clipboard?.writeText(($('ntitle').value+'\n'+editor.getText({blockSeparator:'\n'})).trim()).then(()=>say('Text copied'),()=>say('The text could not be copied'))},share:()=>{pop();navigator.share({title:$('ntitle').value,text:editor.getText({blockSeparator:'\n'})}).catch(()=>{})},
 trash:()=>{const id=cur;pop();if(rec?.note===id)stop(true);save();if(!get(id)){isNew=false;return close()}write('up','notes/'+id,{trash:Date.now(),pin:false});close();say('Note deleted',()=>{write('up','notes/'+id,{trash:0});go(id)})},
 recover:()=>{const id=cur;pop();write('up','notes/'+id,{trash:0});folder='';pref('folder','');show(id)},purge:()=>{const id=cur;put('npop',`<div class="ask"><b>Delete this note for good?</b><p>This can’t be undone.</p><button class="btn redb" data-x="purgego">Delete</button></div>`);place()},purgego:()=>{const id=cur;pop();dirty=false;close();write('del','notes/'+id);sweep()},
 folders:b=>{const n=f=>all('notes').filter(x=>f===TRASH?x.trash:!x.trash&&(!f||x.folder===f)).length;pop('folders',menu([['folder',`All notes  ${n('')}`,{v:'',on:!folder}],...conf().folders.map(f=>['folder',`${f}  ${n(f)}`,{v:f,on:folder===f}]),['folder',`Recently deleted  ${n(TRASH)}`,{v:TRASH,on:folder===TRASH}]])+'<hr>'+menu([['foldernew','New folder'],folder&&folder!==TRASH&&['foldername','Rename this folder'],folder&&folder!==TRASH&&['folderdel','Delete this folder',{red:1}]]),b)},
 folder:b=>{folder=b.dataset.v;pref('folder',folder);pop();if(wide()){leave();history.replaceState(null,'','#notes');route()}list()},foldernew:()=>{pop();newFolder(f=>{folder=f;pref('folder',f);if(wide()){leave();history.replaceState(null,'','#notes');route()}list()})},
 foldername:()=>{const o=folder;pop();ask('Rename folder',o,'Name',v=>{if(!v||v===o)return;if(conf().folders.includes(v)||v===TRASH)return say('That folder already exists');folder=v;pref('folder',v);write('up','meta/notes',{folders:conf().folders.map(f=>f===o?v:f)});all('notes').filter(n=>n.folder===o).forEach(n=>write('up','notes/'+n.id,{folder:v}))})},
 folderdel:()=>{const o=folder,l=conf().folders,m=all('notes').filter(n=>n.folder===o);pop();folder='';pref('folder','');write('up','meta/notes',{folders:l.filter(f=>f!==o)});m.forEach(n=>write('up','notes/'+n.id,{folder:''}));say('Folder deleted. Its notes were kept.',()=>{write('up','meta/notes',{folders:l});m.forEach(n=>write('up','notes/'+n.id,{folder:o}))})}
};
const newFolder=f=>ask('New folder','','Name',v=>{if(!v)return;if(v===TRASH)return;if(!conf().folders.includes(v))write('up','meta/notes',{folders:[...conf().folders,v]});f(v)});
function close(){endDictation(true);dirty=false;editor?.destroy();editor=null;cur=null;isNew=false;dirty=false;pen.active=null;pop();history.replaceState(null,'','#notes');route()}
// Removes drawings and recordings that no note uses any more, and notes deleted over 30 days ago
async function sweep(old=DAY){all('notes').filter(n=>n.trash&&Date.now()-n.trash>30*DAY).forEach(n=>write('del','notes/'+n.id));
  const used=new Set(),walk=d=>{if(d?.attrs?.id)used.add(d.attrs.id);d?.content?.forEach(walk)};all('notes').forEach(n=>walk(n.doc));if(editor)walk(editor.getJSON());app.usedFiles().forEach(id=>used.add(id));
  for(const[k,at]of await files.list())if(!used.has(k.split('/')[1])&&Date.now()-(at||0)>old&&rec?.id!==k.split('/')[1])await files.del(k)}

sec.addEventListener('mousedown',e=>{if(e.target.closest('#ntools,#npop,#nundo,#nredo')&&!e.target.closest('input'))e.preventDefault()}); // keeps the selection and the keyboard
sec.addEventListener('click',e=>{const b=e.target.closest('[data-x]');if(!b||b.disabled)return;const k=b.dataset.x;if(b.closest('#ntools')&&k==='list')return X.list_(b);if(['undo','redo'].includes(k)||b.closest('#ntools,#npop,.sketch,.voice')){if(!editor)return}X[k](b)});
document.addEventListener('pointerdown',e=>{if(!$('npop').hidden&&!e.target.closest('#npop')&&!(popAt&&popAt.contains(e.target)))pop()},true);
$('nscroll').addEventListener('scroll',()=>{if(!$('npop').hidden&&popAt?.closest('.sketch,.voice'))pop()},{passive:true});
$('ns').addEventListener('input',list);$('ntitle').addEventListener('input',()=>{grow();touch()});$('ntitle').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(editor)focus('start')}});
document.addEventListener('keydown',e=>{if(!on||!editor)return;if(e.key==='Escape'){if(!$('npop').hidden)pop();else if(dict)endDictation();else pen.stop()}
  if(pen.active&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?pen.active.forth():pen.active.back()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){endDictation(true);save()}else if(rec?.m&&rec.m.state==='inactive')stop()});addEventListener('pagehide',save);
addEventListener('resize',()=>{if(on){layout();place();if(wide()&&!cur&&!isNew)route()}});
return{
 save,fix:fixWords,
 enter(){on=true;route()},exit(){if(on){leave();on=false;layout()}},create,sweep,recording:()=>!!rec||!!dict,
 // called after any change to the store, including one made in another tab
 draw(){if(!on)return this.enter();list();const n=cur&&get(cur);if(cur&&!isNew&&!n&&editor&&!dirty)return close();if(n&&!dirty&&n.up>stamp&&editor&&!pen.active){stamp=n.up;$('ntitle').value=n.title||'';grow();try{editor.commands.setContent(n.doc||fromText(n.body),{emitUpdate:false})}catch{}}}
}};
