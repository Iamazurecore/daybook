'use strict';
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ic=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><use href="#${n}"/></svg>`;
document.querySelectorAll('svg.i').forEach(s=>s.setAttribute('viewBox','0 0 24 24'));
// ---- dates: local calendar days as YYYY-MM-DD
const pad=n=>String(n).padStart(2,'0'),key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const day=k=>{const[a,b,c]=k.split('-').map(Number);return new Date(a,b-1,c)};
const plus=(k,n)=>{const d=day(k);d.setDate(d.getDate()+n);return key(d)};
const wd=k=>(day(k).getDay()+6)%7,today=()=>key(new Date());
const fmt=(k,o)=>day(k).toLocaleDateString('en-GB',o);
const clock=t=>{const[h,m]=t.split(':');return new Date(2000,0,1,h,m).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
const D=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],DL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],ALL=[0,1,2,3,4,5,6];
const near=k=>{const t=today();return k===t?'Today':k===plus(t,1)?'Tomorrow':k===plus(t,-1)?'Yesterday':fmt(k,{weekday:'short',day:'numeric',month:'short'})};
const repeat=a=>a.length===7?'Every day':a.join()==='0,1,2,3,4'?'Weekdays':a.join()==='5,6'?'Weekends':a.map(i=>D[i]).join(', ');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// ---- data: documents keyed by path, kept in IndexedDB on this device
const VER='__VERSION__';
let M=new Map(),loaded=false,bad=false,idb=null,asked=false;
const chan='BroadcastChannel' in self?new BroadcastChannel('daybook'):null; // other tabs of this app
const soft=p=>/^(days|meta)\//.test(p); // may be created by an update
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const merge=(a,b)=>{const r={...a};for(const k in b)r[k]=obj(b[k])&&obj(r[k])?merge(r[k],b[k]):b[k];return r};
const next=(cur,t,p,d)=>t==='del'?undefined:t==='set'?d:cur||soft(p)?merge(cur||{},d):undefined;
const openDb=()=>new Promise((ok,no)=>{const r=indexedDB.open('daybook',1);r.onupgradeneeded=()=>r.result.createObjectStore('docs');r.onerror=()=>no(r.error);r.onsuccess=()=>{r.result.onclose=()=>{idb=null};ok(r.result)}});
const tx=(mode,run)=>new Promise((ok,no)=>{const x=idb.transaction('docs',mode);let v;x.oncomplete=()=>ok(v);x.onerror=x.onabort=()=>no(x.error);run(x.objectStore('docs'),y=>v=y)});
// iOS can drop the connection while the app is in the background, so reopen once and retry
const db=async(mode,run)=>{for(let i=0;;i++)try{idb||=await openDb();return await tx(mode,run)}catch(e){idb=null;if(i)throw e}};
let edits=0;
const load=async()=>{let n;do{n=edits;const m=await db('readonly',(s,done)=>{const m=new Map(),c=s.openCursor();c.onsuccess=()=>{const x=c.result;if(!x)return done(m);m.set(x.key,x.value);x.continue()}});if(n===edits)M=m}while(n!==edits)};
// starts the transaction at once and commits it early, so a save survives the app being closed straight after
const commit=l=>db('readwrite',s=>{l.forEach(([p,v])=>v===undefined?s.delete(p):s.put(v,p));s.transaction.commit?.()});
const persist=l=>{edits++;return commit(l).then(()=>{bad=false;chan?.postMessage(1)},()=>{bad=true;say('Your last change could not be saved on this device')}).then(status)};
function write(t,p,d){const v=next(M.get(p),t,p,d);if(v===undefined&&t!=='del')return;v===undefined?M.delete(p):M.set(p,v);
  if(!asked){asked=true;navigator.storage?.persist?.().catch(()=>{})}persist([[p,v]]);draw()}
if(chan)chan.onmessage=()=>load().then(draw,()=>{});
function status(){const t=bad?'Not saved':loaded?'Saved on this device':'Loading';document.querySelectorAll('.status').forEach(e=>{if(e.textContent!==t)e.textContent=t})}
const all=c=>[...M].filter(([p])=>p.startsWith(c+'/')).map(([p,d])=>({...d,id:p.slice(c.length+1)})),items=()=>all('items');
const one=(c,id)=>{const d=M.get(c+'/'+id);return d&&{...d,id}};
const get=id=>{const d=M.get('items/'+id);return d&&{...d,id}};
const log=k=>M.get('days/'+k)||{},conf=()=>({water:8,check:true,cur:'GBP',labels:{},...M.get('meta/settings')});
// ---- rules. Past days keep the schedule they had: see hist
const rule=(it,k)=>(it.hist||[]).find(h=>h.until>=k)||it;
const steps=(it,k)=>(rule(it,k).steps||[]).filter(s=>!s.days||s.days.includes(wd(k)));
const due=(it,k)=>{if(it.kind==='task'||k<it.start||(it.end&&k>=it.end))return false;const r=rule(it,k);return(r.days||ALL).includes(wd(k))&&(it.kind!=='routine'||!r.steps?.length||steps(it,k).length>0)};
const part=(it,k)=>{if(it.kind==='task')return it.done?1:0;const g=log(k).done||{},s=it.kind==='routine'?steps(it,k):[];return s.length?s.filter(x=>g[it.id+'_'+x.id]).length/s.length:g[it.id]?1:0};
const plan=k=>items().filter(i=>i.kind==='task'?i.date===k:due(i,k));
const score=k=>{const p=plan(k);return{n:p.length,done:p.filter(i=>part(i,k)===1).length,f:p.length?p.reduce((a,i)=>a+part(i,k),0)/p.length:0}};
const streak=it=>{let n=0,k=today();if(due(it,k)&&part(it,k)===1)n++;for(let i=0;i<365;i++){k=plus(k,-1);if(k<it.start)break;if(!due(it,k))continue;if(part(it,k)<1)break;n++}return n};
const order=(a,b)=>(a.time||'99').localeCompare(b.time||'99')||(a.at||0)-(b.at||0);
// ---- drawing: a slot is rewritten only when its markup changed
let view='today',sel=today(),last=today(),open=new Set(),old=false,pop='',ed=null,undo=null,tt=0;
const seen={};
const put=(id,h)=>{if(seen[id]===h)return;seen[id]=h;const e=$(id),a=document.activeElement,f=e.contains(a)&&a.dataset.f;e.innerHTML=h;if(f)[...e.querySelectorAll('[data-f]')].find(x=>x.dataset.f===f)?.focus({preventScroll:true})};
const ring=(f,t,r=17,b=40)=>{const c=2*Math.PI*r;return`<span class="ring"><svg viewBox="0 0 ${b} ${b}" aria-hidden="true"><circle cx="${b/2}" cy="${b/2}" r="${r}" stroke="var(--line)"/>${f>0?`<circle cx="${b/2}" cy="${b/2}" r="${r}" stroke="var(--green)" stroke-dasharray="${c*f} ${c}"/>`:''}</svg><span>${t}</span></span>`};
const tick=(id,f,name,k,step='')=>`<button class="tick${pop===id+step?' pop':''}" role="checkbox" aria-checked="${f===1?'true':f>0?'mixed':'false'}" aria-label="${esc(name)}" data-a="tick" data-id="${esc(id)}" data-s="${esc(step)}" data-d="${k}" data-f="t${esc(id+step)}"><i>${ic('ok')}</i></button>`;
function row(it,k,o={}){const f=part(it,k),s=it.kind==='routine'?steps(it,k):[],x=open.has(it.id),p=['','!','!!','!!!'][it.pri||0];
  const n=[s.length?`${s.filter(z=>(log(k).done||{})[it.id+'_'+z.id]).length} of ${s.length} steps`:'',o.date&&it.date?`<span class="${!it.done&&it.date<today()?'late':''}">${near(it.date)}${it.time?', '+clock(it.time):''}</span>`:'',esc(it.note)].filter(Boolean).join(' · ');
  return`<div class="row${f===1?' done':''}">${tick(it.id,f,it.title,k)}<button class="main" data-a="edit" data-id="${esc(it.id)}" data-f="e${esc(it.id)}"><b>${p?`<span class="pri" aria-label="Priority ${p.length} of 3">${p}</span> `:''}${esc(it.title)}</b>${n?`<small>${n}</small>`:''}</button>${it.time&&!o.date?`<span class="time">${clock(it.time)}</span>`:''}${s.length?`<button class="chev" data-a="open" data-id="${esc(it.id)}" data-f="o${esc(it.id)}" aria-expanded="${x}" aria-label="Show steps for ${esc(it.title)}">${ic('r')}</button>`:''}</div>`+(s.length&&x?`<div class="steps">${s.map(z=>{const y=(log(k).done||{})[it.id+'_'+z.id]?1:0;return`<div class="row${y?' done':''}">${tick(it.id,y,z.title,k,z.id)}<span class="main"><b>${esc(z.title)}</b></span></div>`}).join('')}</div>`:'')}
const group=(t,l,k,o,x='')=>l.length?`<div class="sec"><h2>${t}</h2>${x}</div><div class="card">${l.map(i=>row(i,k||today(),o)).join('')}</div>`:'';
function drawToday(){drawHint();const t=today(),m=plus(sel,-wd(sel));
  $('title').textContent=sel===t?'Today':fmt(sel,{weekday:'long'});$('date').textContent=fmt(sel,sel===t?{weekday:'long',day:'numeric',month:'long'}:{day:'numeric',month:'long',year:'numeric'});$('now').hidden=sel===t;const lb=label(sel);if(lb)$('date').textContent+=' · '+lb;
  put('week',ALL.map(i=>{const k=plus(m,i),s=score(k);return`<button data-a="day" data-d="${k}" data-f="${k}" aria-pressed="${k===sel}" aria-label="${fmt(k,{weekday:'long',day:'numeric',month:'long'})}, ${s.done} of ${s.n} complete">${D[i]}${ring(s.f,`<span class="${k===t?'now':''}">${day(k).getDate()}</span>`)}</button>`}).join(''));
  if(!loaded){put('plan',`<div class="card empty" style="margin-top:18px">${bad?'This browser is blocking storage, so Daybook can’t open your planner. Turn off private browsing, then reload.':'Loading'}</div>`);return}
  const p=plan(sel).sort(order),late=sel===t?items().filter(i=>i.kind==='task'&&!i.done&&i.date&&i.date<t).sort((a,b)=>a.date.localeCompare(b.date)):[],s=score(sel);
  let h=group('Schedule',p.filter(i=>i.time),sel)+group('Any time',p.filter(i=>!i.time&&i.kind!=='task'),sel)+group('Tasks',p.filter(i=>!i.time&&i.kind==='task'),sel)+group('Overdue',late,t,{date:1},'<button class="link" data-a="move">Move to today</button>');
  if(!h){const none=!items().length;h=`<div class="card empty" style="margin-top:18px"><h2>${none?'Set up your day':'Nothing planned'}</h2><p>${none?'Add activities, routines and tasks. They appear here on the days you choose.':'Items scheduled for this day appear here.'}</p><button class="btn" data-a="new">Add item</button>${none?' <button class="btn alt" data-a="starter">Use a starter plan</button>':''}</div>`}
  put('plan',h);$('sum').hidden=!s.n;$('sum').style.marginTop=innerWidth>=1040?'62px':'';
  put('sum',ring(s.f,Math.round(s.f*100)+'%',32,72)+`<div><h2>${s.done} of ${s.n} complete</h2><p class="sub">${s.done===s.n?'Everything is done':`${s.n-s.done} remaining`}</p></div>`);
  const up=sel===t?ALL.flatMap(i=>{const k=plus(t,i+1);return[...items().filter(x=>x.kind==='task'&&!x.done&&x.date===k).sort(order).map(x=>line2({t:x.title,s:near(k)+(x.time?', '+clock(x.time):''),a:'edit',id:x.id,f:'u'})),...billsOn(k).filter(b=>!paid(b,k.slice(0,7))).map(b=>line2({t:b.title,s:near(k),r:cash(amtIn(b,k.slice(0,7))),a:'form',n:'bill',id:b.id,f:'u'}))]}):[];put('soon',up.length?`<div class="sec"><h2>Coming up</h2></div><div class="card">${up.join('')}</div>`:'');
  {const n=log(sel).note;put('daynote',`<div class="sec"><h2>Notes</h2><button class="link" data-a="form" data-n="day" data-id="${sel}" data-f="dn">${n||lb?'Edit':'Add'}</button></div>${n?`<div class="card pad" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(n)}</div>`:''}`)}
  const c=conf(),g=log(sel),w=Number(g.water)||0,md=['Bad','Low','Okay','Good','Great'];
  put('check',!c.check||sel>t?'':`<div class="sec"><h2>Check-in</h2></div><div class="card log"><div><div class="lab">Mood</div><div class="seg">${md.map((n,i)=>`<button data-a="log" data-n="mood" data-v="${i+1}" data-f="m${i}" aria-pressed="${g.mood===i+1}">${n}</button>`).join('')}</div></div><div><div class="lab">Energy<span>${g.energy?g.energy+' of 5':'Not set'}</span></div><div class="seg">${md.map((n,i)=>`<button data-a="log" data-n="energy" data-v="${i+1}" data-f="n${i}" aria-pressed="${g.energy===i+1}" aria-label="Energy ${i+1} of 5">${i+1}</button>`).join('')}</div></div><div class="water"><div>Water<div class="sub">${w} of ${Number(c.water)} glasses</div></div><div class="step"><button data-a="water" data-n="-1" data-f="w-" aria-label="Remove a glass" ${w?'':'disabled'}>${ic('minus')}</button><button data-a="water" data-n="1" data-f="w+" aria-label="Add a glass">${ic('plus')}</button></div></div></div>`)}
function drawTasks(){const t=today(),a=items().filter(i=>i.kind==='task'),o=a.filter(i=>!i.done).sort((x,y)=>(x.date||'9').localeCompare(y.date||'9')||(y.pri||0)-(x.pri||0)||order(x,y)),d=a.filter(i=>i.done).sort((x,y)=>(y.doneAt||0)-(x.doneAt||0));
  put('tasklist',(group('Overdue',o.filter(i=>i.date&&i.date<t),t,{date:1},'<button class="link" data-a="move">Move to today</button>')+group('Today',o.filter(i=>i.date===t),t)+group('Upcoming',o.filter(i=>i.date>t),t,{date:1})+group('No date',o.filter(i=>!i.date),t)||`<div class="card empty" style="margin-top:18px"><h2>No open tasks</h2><p>Tasks you add appear here, sorted by date.</p></div>`)+(d.length?`<div class="sec"><h2>Completed</h2><button class="link" data-a="old" data-f="old">${old?'Hide':'Show '+d.length}</button></div>`+(old?`<div class="card">${d.slice(0,100).map(i=>row(i,t,{date:1})).join('')}</div>`:''):''))}
function drawRoutines(){const t=today(),a=items().filter(i=>i.kind!=='task'&&!(i.end&&i.end<=t)).sort(order);
  const line=i=>{const n=streak(i),m=(i.steps||[]).length;return`<div class="row" style="padding-left:16px"><button class="main" data-a="edit" data-id="${esc(i.id)}" data-f="r${esc(i.id)}"><b>${esc(i.title)}</b><small>${[repeat(i.days||ALL),i.time?clock(i.time):'',m?m+(m===1?' step':' steps'):''].filter(Boolean).join(' · ')}</small></button>${n>1?`<span class="time">${n} in a row</span>`:''}<span class="chev" style="width:20px;margin-right:12px" aria-hidden="true">${ic('r')}</span></div>`};
  const g=(h,l,e,k)=>`<div class="sec"><h2>${h}</h2><button class="link" data-a="new" data-k="${k}">Add</button></div><div class="card">${l.length?l.map(line).join(''):`<p class="empty">${e}</p>`}</div>`;
  put('routinelist',g('Routines',a.filter(i=>i.kind==='routine'),'A routine is a list of steps, such as a morning or evening routine.','routine')+g('Activities',a.filter(i=>i.kind==='activity'),'An activity is a single thing you repeat, such as exercise or reading.','activity'))}
// ---- calendar, groceries, notes, money
const label=k=>log(k).label||conf().labels?.[wd(k)]||'';
const ymOf=k=>k.slice(0,7),ymAdd=(m,n)=>{const[a,b]=m.split('-').map(Number);return key(new Date(a,b-1+n,1)).slice(0,7)},ymName=m=>fmt(m+'-01',{month:'long',year:'numeric'});
const cash=p=>new Intl.NumberFormat('en-GB',{style:'currency',currency:['GBP','USD','EUR','NGN'].includes(conf().cur)?conf().cur:'GBP',currencyDisplay:'narrowSymbol',minimumFractionDigits:p%100?2:0,maximumFractionDigits:2}).format((p||0)/100);
const pence=t=>{let x=String(t).trim();x=/^[^.]*,\d{1,2}$/.test(x)?x.replace(',','.'):x.replace(/,/g,'');const n=parseFloat(x.replace(/[^\d.]/g,''));return n>0&&n<1e9?Math.round(n*100):0};
const CATS=[['Groceries','#34c759'],['Housing','#007aff'],['Bills','#af52de'],['Transport','#ff9500'],['Loans','#5ac8c8'],['Leisure','#ff2d55'],['Clothing','#a2845e'],['Other','#8e8e93']],col=c=>(CATS.find(x=>x[0]===c)||CATS[7])[1],dot=c=>`<span class="dot" style="--c:${c}"></span>`;
const live=(x,m)=>x.start<=m&&(!x.end||m<x.end),dueDay=(x,m)=>{const[a,b]=m.split('-').map(Number);return m+'-'+pad(Math.min(+x.day||1,new Date(a,b,0).getDate()))};
const paid=(b,m)=>b.paid?.[m]||0,amtIn=(x,m)=>paid(x,m)||(x.amts||[]).find(h=>h.until>=m)?.amt||x.amt;
const billsOn=k=>all('money').filter(b=>b.kind==='bill'&&live(b,ymOf(k))&&dueDay(b,ymOf(k))===k);
const line2=o=>`<div class="row${o.k?'':' in'}${o.x?' done':''}"${o.k?'':' style="padding-left:16px"'}>${o.k||''}<button class="main" data-a="${o.a}" data-n="${o.n||''}" data-id="${esc(o.id)}" data-f="${o.f||'l'}${esc(o.id)}"><b>${esc(o.t)}</b>${o.s?`<small class="clip">${o.s}</small>`:''}</button>${o.r?`<span class="amt">${o.r}</span>`:''}</div>`;
const box=(a,on,n,id,x='')=>`<button class="tick" role="checkbox" aria-checked="${!!on}" aria-label="${esc(n)}" data-a="${a}" data-id="${esc(id)}" data-v="${x}" data-f="${a}${esc(id)}"><i>${ic('ok')}</i></button>`;
let csel=today(),cal=ymOf(csel),mwk=plus(csel,-wd(csel)),mon=ymOf(csel);
const MEAL=[['b','Breakfast'],['l','Lunch'],['d','Dinner'],['s','Snack']];
function drawCalendar(){const t=today(),a=cal+'-01',s=plus(a,-wd(a)),n=Math.ceil((wd(a)+new Date(+cal.slice(0,4),+cal.slice(5),0).getDate())/7)*7;
  $('caltitle').textContent=ymName(cal);$('cnow').hidden=cal===ymOf(t)&&csel===t;const T=items().filter(i=>i.kind==='task');
  const on=k=>[...(label(k)?[[label(k),'#8e8e93']]:[]),...T.filter(i=>i.date===k).sort(order).map(i=>[i.title,i.done?'#34c759':'#007aff']),...billsOn(k).map(b=>[b.title,'#af52de'])];
  put('grid',D.map(d=>`<span>${d}</span>`).join('')+Array.from({length:n},(_,i)=>{const k=plus(s,i),l=on(k);return`<button data-a="cday" data-d="${k}" data-f="${k}" class="${ymOf(k)===cal?'':'dim'}${k===t?' t':''}" aria-pressed="${k===csel}" aria-label="${fmt(k,{day:'numeric',month:'long'})}, ${l.length} ${l.length===1?'item':'items'}"><b>${day(k).getDate()}</b><div>${l.slice(0,3).map(([x,c])=>`<em style="--c:${c}">${esc(x)}</em>`).join('')}</div></button>`}).join(''));
  const l=T.filter(i=>i.date===csel).sort(order),b=billsOn(csel),m=ymOf(csel);
  put('agenda',`<div class="sec"><h2>${near(csel)}${label(csel)?' · '+esc(label(csel)):''}</h2><button class="link" data-a="goday">Open day</button></div><div class="card">${l.map(i=>row(i,csel)).join('')+b.map(x=>line2({k:box('pay',paid(x,m),'Paid: '+x.title,x.id,m),t:x.title,s:'Bill',r:cash(amtIn(x,m)),a:'form',n:'bill',id:x.id})).join('')||'<p class="empty">No tasks or bills on this day.</p>'}</div>`)}
function drawGroceries(){const a=all('groc').sort((x,y)=>(x.at||0)-(y.at||0)),g=l=>`<div class="card">${l.map(i=>line2({x:i.got,k:box('got',i.got,i.title,i.id),t:i.title,r:esc(i.qty),a:'form',n:'groc',id:i.id})).join('')}</div>`,o=a.filter(i=>!i.got),d=a.filter(i=>i.got);
  put('groclist',(o.length?`<div class="sec"><h2>To buy</h2><span class="sub">${o.length}</span></div>`+g(o):d.length?'':'<div class="card empty" style="margin-top:16px">Your list is empty.</div>')+(d.length?`<div class="sec"><h2>In the basket</h2><button class="link" data-a="cleargot">Clear</button></div>`+g(d):''));
  const e=plus(mwk,6);$('mt').textContent='Meals, '+fmt(mwk,{day:'numeric',month:'short'})+' – '+fmt(e,{day:'numeric',month:'short'});
  put('meals',ALL.map(i=>{const k=plus(mwk,i),m=log(k).meals||{},l=MEAL.filter(([x])=>m[x]);return`<button data-a="form" data-n="meal" data-id="${k}" data-f="m${k}"><b class="${k===today()?'now':''}" style="font-weight:600">${D[i]} ${day(k).getDate()}</b><span>${l.map(([x,n])=>`<span><small>${n}</small>${esc(m[x])}</span>`).join('')||'<span class="sub">Not planned</span>'}</span></button>`}).join(''))}
function drawNotes(){const q=$('ns').value.trim().toLowerCase(),a=all('notes').sort((x,y)=>(y.up||0)-(x.up||0)),l=a.filter(n=>!q||(n.title+' '+n.body).toLowerCase().includes(q));
  put('notelist',`<div class="card">${l.map(n=>line2({t:n.title||'Untitled',s:near(key(new Date(n.up||0)))+(n.body?' · '+esc(n.body.slice(0,160)):''),a:'form',n:'note',id:n.id})).join('')||(a.length?'<p class="empty">No matching notes.</p>':'<div class="empty"><h2>No notes</h2><p>Notes you write are saved here.</p><button class="btn" data-a="new">New note</button></div>')}</div>`)}
function drawMoney(){const a=all('money'),m=mon,b=a.filter(x=>x.kind==='bill'&&live(x,m)).sort((x,y)=>x.day-y.day),e=a.filter(x=>x.kind==='expense'&&ymOf(x.date)===m).sort((x,y)=>y.date.localeCompare(x.date)||(y.at||0)-(x.at||0)),n=a.filter(x=>x.kind==='income'&&(x.monthly?live(x,m):ymOf(x.date)===m)),sum=(l,f)=>l.reduce((s,x)=>s+f(x),0);
  const inc=sum(n,x=>amtIn(x,m)),pd=sum(b,x=>paid(x,m)),due=sum(b.filter(x=>!paid(x,m)),x=>amtIn(x,m)),sp=sum(e,x=>x.amt),left=inc-pd-due-sp;
  $('montitle').textContent=ymName(m);
  put('mover',`<p class="sub">${left<0?'Over budget by':'Left after all bills'}</p><p class="big${left<0?' late':''}">${cash(Math.abs(left))}</p><div class="stats">${[['Income',inc],['Bills paid',pd],['Bills to pay',due],['Spending',sp]].map(([t,v])=>`<div><span class="sub">${t}</span><b>${cash(v)}</b></div>`).join('')}</div>`);
  const by=CATS.map(([c,k])=>[c,k,sum(e.filter(x=>x.cat===c),x=>x.amt)+sum(b.filter(x=>x.cat===c),x=>amtIn(x,m))]).filter(x=>x[2]).sort((x,y)=>y[2]-x[2]),mx=by[0]?.[2]||1;
  const g=(t,k,h,no)=>`<div class="sec"><h2>${t}</h2>${k?`<button class="link" data-a="form" data-n="${k}">Add</button>`:''}</div><div class="card">${h||`<p class="empty">${no}</p>`}</div>`;
  put('mleft',g('Spending','expense',e.map(x=>line2({t:x.title||x.cat,s:dot(col(x.cat))+esc(x.cat)+' · '+near(x.date),r:cash(x.amt),a:'form',n:'expense',id:x.id})).join(''),'No spending this month.')+(by.length?g('By category','',by.map(([c,k,v])=>`<div class="cat"><p>${c}<span>${cash(v)}</span></p><i style="--c:${k};--w:${v/mx*100}%"></i></div>`).join('')):''));
  put('mright',g('Bills','bill',b.map(x=>line2({k:box('pay',paid(x,m),'Paid: '+x.title,x.id,m),t:x.title,s:dot(col(x.cat))+esc(x.cat)+' · Due '+fmt(dueDay(x,m),{day:'numeric',month:'short'}),r:cash(amtIn(x,m)),a:'form',n:'bill',id:x.id})).join(''),'Add bills that repeat every month.')+g('Income','income',n.map(x=>line2({t:x.title,s:x.monthly?'Every month':near(x.date),r:cash(amtIn(x,m)),a:'form',n:'income',id:x.id})).join(''),'No income this month.'))}
const drawMore=()=>put('morelist',['groceries','notes','money'].map(v=>`<button class="row" data-a="view" data-v="${v}" style="width:100%;padding:0 16px"><span style="color:var(--blue)">${ic(v)}</span><span class="main">${cap(v)}</span><span style="color:var(--sub)">${ic('r')}</span></button>`).join('')+`<button class="row" data-a="settings" style="width:100%;padding:0 16px"><span style="color:var(--blue)">${ic('g')}</span><span class="main">Settings</span><span style="color:var(--sub)">${ic('r')}</span></button>`);
const cap=v=>v[0].toUpperCase()+v.slice(1),VIEWS={today:drawToday,calendar:drawCalendar,tasks:drawTasks,routines:drawRoutines,groceries:drawGroceries,notes:drawNotes,money:drawMoney,more:drawMore};
// simple forms: fields are [key, label, type]
const moneySave=(e,b)=>{const m=ymOf(today()),o=e.id&&one('money',e.id);if(o){if((o.kind==='bill'||o.monthly)&&o.start<m&&o.amt!==b.amt){const u=ymAdd(m,-1),h=o.amts||[];if(!h.length||h[h.length-1].until<u)b.amts=[...h,{until:u,amt:o.amt}]}write('up','money/'+e.id,b)}else write('set','money/'+uid(),{...b,at:Date.now()})};
const FORMS={
 day:{t:e=>near(e.id),f:e=>[['label','Day label, such as Office day','text'],...(e.f.label?[['every','Every '+DL[wd(e.id)],'sw']]:[]),['note','Notes','area']],ok:()=>1,save:e=>{const l=e.f.label.trim(),w=wd(e.id),c=conf();write('up','days/'+e.id,{date:e.id,note:e.f.note.trim(),label:e.f.every?'':l});if((c.labels?.[w]||'')!==(e.f.every?l:'')&&(e.f.every||e.f.was))write('up','meta/settings',{labels:{[w]:e.f.every?l:''}})}},
 meal:{t:e=>near(e.id),f:()=>MEAL.map(([k,n])=>[k,n,'text']),ok:()=>1,save:e=>write('up','days/'+e.id,{date:e.id,meals:Object.fromEntries(MEAL.map(([k])=>[k,(e.f[k]||'').trim()]))})},
 groc:{c:'groc',n:'item',f:()=>[['title','Item','text'],['qty','Quantity','text']],ok:f=>f.title.trim(),save:e=>{const b={title:e.f.title.trim(),qty:e.f.qty.trim()};e.id?write('up','groc/'+e.id,b):write('set','groc/'+uid(),{...b,got:false,at:Date.now()})}},
 note:{c:'notes',n:'note',f:()=>[['title','Title','text'],['body','Write here','long']],ok:f=>f.title.trim()||f.body.trim(),save:e=>{const b={title:e.f.title.trim(),body:e.f.body,up:Date.now()};write(e.id?'up':'set','notes/'+(e.id||uid()),b)}},
 expense:{c:'money',n:'expense',f:()=>[['amount','Amount','money'],['title','Description','text'],['date','Date','date'],['cat','Category','cat']],ok:f=>pence(f.amount)&&f.date,save:e=>moneySave(e,{kind:'expense',amt:pence(e.f.amount),title:e.f.title.trim(),date:e.f.date,cat:e.f.cat})},
 bill:{c:'money',n:'bill',f:()=>[['title','Name','text'],['amount','Amount','money'],['day','Day of the month','day'],['cat','Category','cat']],ok:f=>f.title.trim()&&pence(f.amount)&&+f.day>=1&&+f.day<=31,save:e=>moneySave(e,{kind:'bill',title:e.f.title.trim(),amt:pence(e.f.amount),day:Math.round(+e.f.day),cat:e.f.cat,...(e.id?{}:{start:mon<ymOf(today())?mon:ymOf(today())})})},
 income:{c:'money',n:'income',f:e=>[['title','Name','text'],['amount','Amount','money'],['monthly','Every month','sw'],...(e.f.monthly?[]:[['date','Date','date']])],ok:f=>f.title.trim()&&pence(f.amount)&&(f.monthly||f.date),save:e=>moneySave(e,{kind:'income',title:e.f.title.trim(),amt:pence(e.f.amount),monthly:!!e.f.monthly,date:e.f.date||today(),...(e.f.start?{}:{start:mon<ymOf(today())?mon:ymOf(today())})})}
};
function openForm(n,id){const F=FORMS[n],c=conf(),dt=mon===ymOf(today())?today():mon+'-01';let f={title:'',qty:'',body:'',amount:'',date:dt,cat:n==='bill'?'Bills':'Groceries',day:1,monthly:true};
  if(n==='day'){const w=c.labels?.[wd(id)]||'',l=log(id).label;f={label:l||w,every:!l&&!!w,was:!l&&!!w,note:log(id).note||''}}else if(n==='meal')f={b:'',l:'',d:'',s:'',...log(id).meals};
  else if(id){const o=one(F.c,id);if(!o)return;f={...f,...JSON.parse(JSON.stringify(o)),amount:o.amt?(o.amt/100).toFixed(o.amt%100?2:0):''}}
  const first=n==='expense'?'f-amount':'f-'+F.f({id,f})[0][0];start({g:n,id,f},id?'':first)}
function genForm(){const F=FORMS[ed.g],f=ed.f,cur={GBP:'£',USD:'$',EUR:'€',NGN:'₦'}[conf().cur]||'£';$('st').textContent=F.t?F.t(ed):(ed.id?'Edit ':'New ')+F.n;
  const l=F.f(ed),h=l.filter(x=>x[2]!=='cat').map(([k,t,y])=>y==='area'||y==='long'?`<div class="f"><textarea id="f-${k}" class="${y==='long'?'long':''}" rows="${y==='long'?12:5}" data-b="${k}" placeholder="${t}" aria-label="${t}" maxlength="50000">${esc(f[k])}</textarea></div>`:y==='sw'?`<label class="f">${t}<input type="checkbox" class="sw" id="f-${k}" data-b="${k}" data-r="1" ${f[k]?'checked':''}></label>`:y==='date'?`<div class="f"><label for="f-${k}">${t}</label><input type="date" id="f-${k}" data-b="${k}" value="${esc(f[k])}"></div>`:`<div class="f"><label for="f-${k}"${y==='text'&&!['meal','groc'].includes(ed.g)?' hidden':' style="flex:none;min-width:112px"'}>${t}</label>${y==='money'?`<span class="sub">${cur}</span>`:''}<input id="f-${k}" data-b="${k}" value="${esc(f[k])}" ${y==='money'?'inputmode="decimal" placeholder="0.00"':y==='day'?'type="number" min="1" max="31" inputmode="numeric"':`placeholder="${ed.g==='meal'?'Not planned':t}"`} aria-label="${t}" maxlength="200" autocomplete="off"></div>`).join('');
  $('form').innerHTML=`<div class="card">${h}</div>`+(l.some(x=>x[2]==='cat')?`<div><div class="lbl">Category</div><div class="chips">${CATS.map(([c,k])=>`<button data-a="set" data-n="cat" data-v="${c}" aria-pressed="${f.cat===c}">${dot(k)}${c}</button>`).join('')}</div></div>`:'')+(ed.id&&F.c?`<div class="card"><button class="del" data-a="del">Delete ${F.n}</button></div>`:'');valid()}
function draw(){Object.keys(VIEWS).forEach(v=>$('v-'+v).hidden=v!==view);const t=today(),n=items().filter(i=>i.kind==='task'&&!i.done&&i.date&&i.date<=t).length;
  document.querySelectorAll('[data-go]').forEach(b=>{const v=b.dataset.go,h=ic(v)+cap(v)+(v==='tasks'&&n&&b.closest('#side')?`<em>${n}</em>`:'');if(b._h!==h)b.innerHTML=b._h=h;v===view||(v==='more'&&['groceries','notes','money'].includes(view))?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
  VIEWS[view]();pop='';status()}
function say(t,u,l='Undo',stay){undo=u||null;$('toast').firstElementChild.textContent=t;$('toast').lastElementChild.textContent=l;$('toast').lastElementChild.hidden=!u;$('toast').style.paddingRight=u?'':'20px';$('toast').hidden=false;clearTimeout(tt);if(!stay)tt=setTimeout(()=>{$('toast').hidden=true;if(waiting&&!$('sheet').open)offer()},6000)}
// ---- editor sheet
const blank=k=>({kind:k,title:'',note:'',time:'',date:k==='task'?(view==='calendar'?csel:sel<today()?today():sel):'',pri:0,days:[...ALL],steps:[]});
const seg=(n,l,v)=>`<div class="seg">${l.map(([k,t])=>`<button type="button" data-a="set" data-n="${n}" data-v="${k}" aria-pressed="${String(v)===String(k)}">${t}</button>`).join('')}</div>`;
const pick=(a,s='')=>`<div class="days">${ALL.map(i=>`<button type="button" data-a="wd" data-v="${i}" data-s="${s}" aria-pressed="${a.includes(i)}" aria-label="${DL[i]}">${D[i][0]}</button>`).join('')}</div>`;
function sheet(focus){const f=ed.f,k=f.kind;$('st').textContent=ed.set==='rem'?'Reminders':ed.set?'Settings':(ed.id?'Edit ':'New ')+k;$('save').textContent=ed.set?'Done':'Save';document.querySelector('[data-a=cancel]').hidden=!!ed.set;if(ed.g){genForm();if(focus)$(focus)?.focus();return}
  if(ed.set==='rem')return remForm();if(ed.set){$('form').innerHTML=`<div><div class="card"><label class="f">Daily check-in<input type="checkbox" class="sw" id="s-check" data-b="check" ${f.check?'checked':''}></label><div class="f">Water goal<span style="display:flex;align-items:center;gap:12px"><span id="wg">${Number(f.water)} glasses</span><span class="step"><button data-a="goal" data-n="-1" aria-label="Lower goal">${ic('minus')}</button><button data-a="goal" data-n="1" aria-label="Raise goal">${ic('plus')}</button></span></span></div></div></div><div><div class="lbl">Currency</div>${seg('cur',[['GBP','£'],['USD','$'],['EUR','€'],['NGN','₦']],f.cur)}</div><div class="card"><button class="row" data-a="rem" style="width:100%;padding:0 16px"><span class="main">Reminders</span><span class="sub">${rem().on?'On':'Off'}</span><span style="color:var(--sub)">${ic('r')}</span></button><div class="f">Add plan to calendar<button class="link" data-a="ics">Export</button></div></div><p class="note" style="margin-top:-12px">Your phone’s calendar can alert you when Daybook is closed. Export again after you change your plan.</p><div><div class="lbl">Backup</div><div class="card"><div class="f">Save a copy<button class="link" data-a="backup">Export</button></div><div class="f">Load a copy<button class="link" data-a="restore">Import</button></div></div><p class="note" style="margin-top:7px">Your planner is stored only on this device. Export a copy regularly, or to move it to another device. Loading a copy replaces matching entries and keeps the rest.</p></div><div class="card">${standalone()?'':`<div class="f">Install app${prompt_?'<button class="link" data-a="install">Install</button>':`<span class="sub" style="text-align:right">${ios?'In Safari, tap Share, then Add to Home Screen':'Use your browser’s menu'}</span>`}</div>`}<div class="f">Storage<span class="sub status"></span></div><div class="f">Version<span class="sub">${waiting?'<button class="link" data-a="update">Update</button>':VER.startsWith('__')?'Development':VER}</span></div></div>`;status();$('save').disabled=false;return}
  const sw=(n,t,ty)=>`<div class="f"><label for="f-${n}s">${t}</label><span style="display:flex;gap:10px;align-items:center">${f[n]?`<input type="${ty}" id="f-${n}" data-b="${n}" value="${esc(f[n])}" aria-label="${t}">`:''}<input type="checkbox" class="sw" id="f-${n}s" data-w="${n}" ${f[n]?'checked':''}></span></div>`;
  $('form').innerHTML=(ed.id?'':seg('kind',[['task','Task'],['activity','Activity'],['routine','Routine']],k))+`<div class="card"><div class="f"><input id="f-title" data-b="title" placeholder="Title" aria-label="Title" value="${esc(f.title)}" maxlength="200" autocomplete="off"></div><div class="f"><textarea id="f-note" data-b="note" rows="2" placeholder="Notes" aria-label="Notes" maxlength="2000">${esc(f.note)}</textarea></div></div>`
  +(k==='task'?`<div class="card">${sw('date','Date','date')}${f.date?sw('time','Time','time'):''}</div><div><div class="lbl">Priority</div>${seg('pri',[[0,'None'],[1,'Low'],[2,'Medium'],[3,'High']],f.pri)}</div>`
  :`<div><div class="lbl">Repeat<span>${f.days.length?repeat(f.days):'Choose at least one day'}</span></div><div class="card">${pick(f.days)}${sw('time','Time','time').replace('class="f"','class="f" style="border-top:1px solid var(--line)"')}</div></div>`)
  +(k==='routine'?`<div><div class="lbl">Steps</div><div class="card">${f.steps.map((s,i)=>`<div class="f"><button class="rm" data-a="rm" data-v="${i}" aria-label="Remove step ${i+1}">${ic('minus')}</button><input id="s-${i}" data-st="${i}" value="${esc(s.title)}" placeholder="Step ${i+1}" aria-label="Step ${i+1}" maxlength="200" autocomplete="off" enterkeyhint="next"><button class="dl" data-a="sd" data-v="${i}" aria-expanded="${ed.sd===i}" aria-label="Days for step ${i+1}">${!s.days?'Always':s.days.length>3?s.days.length+' days':s.days.map(d=>D[d]).join(' ')}</button><button class="mv" data-a="mv" data-v="${i}" ${i?'':'disabled'} aria-label="Move step ${i+1} up">${ic('up')}</button></div>${ed.sd===i?pick(s.days||ALL,i):''}`).join('')}<div class="f"><button class="link" data-a="addstep">Add step</button></div></div></div>`:'')
  +(ed.id?`<div class="card"><button class="del" data-a="del">Delete ${k}</button></div>`:'');
  valid();if(focus)$(focus)?.focus()}
const valid=()=>$('save').disabled=ed.g?!FORMS[ed.g].ok(ed.f):!ed.set&&(!ed.f.title.trim()||(ed.f.kind!=='task'&&!ed.f.days.length));
function start(e,focus){ed=e;sheet();if(!$('sheet').open)$('sheet').showModal();$('sheet').scrollTop=0;if(focus)$(focus)?.focus()}
const shut=()=>{ed=null;if($('sheet').open)$('sheet').close()};
function save(){if($('save').disabled)return;const f=ed.f,t=today();
  if(ed.g){FORMS[ed.g].save(ed);return shut()}
  if(ed.set==='rem')return act.settings();
  if(ed.set){const c=conf();if(c.water!==f.water||c.check!==f.check||c.cur!==f.cur)write('up','meta/settings',{water:f.water,check:f.check,cur:f.cur});return shut()}
  const b={kind:f.kind,title:f.title.trim(),note:f.note.trim(),time:f.time||''};
  if(f.kind==='task')Object.assign(b,{date:f.date||'',pri:+f.pri,time:f.date?b.time:''});
  else{b.days=[...f.days].sort();b.steps=f.kind==='routine'?f.steps.filter(s=>s.title.trim()).map(s=>({id:s.id,title:s.title.trim(),days:s.days&&s.days.length&&s.days.length<7?[...s.days].sort():null})):[]}
  if(ed.id){const o=get(ed.id);if(o&&o.kind!=='task'&&o.start<t&&JSON.stringify([o.days,o.steps])!==JSON.stringify([b.days,b.steps])){const y=plus(t,-1),h=o.hist||[];if(!h.length||h[h.length-1].until<y)b.hist=[...h,{until:y,days:o.days,steps:o.steps||[]}].slice(-60)}write('up','items/'+ed.id,b)}
  else{b.at=Date.now();if(f.kind==='task')b.done=false;else b.start=sel<t?sel:t;write('set','items/'+uid(),b)}
  shut()}
// ---- install and updates
const ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let prompt_=null,reg=null,waiting=null,wanted=false;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt_=e;draw()});addEventListener('appinstalled',()=>{prompt_=null;draw()});
const offer=()=>say('Update available',()=>act.update(),'Reload',true);
function drawHint(){let no;try{no=localStorage.getItem('daybook.hint')}catch{}
  put('hint',no||standalone()||!(ios||prompt_)?'':`<div class="card pad"><h2>Install Daybook</h2><p class="sub">${ios?'In Safari, tap Share, then Add to Home Screen. Do this before you add your plan, because the installed app keeps its own copy of your data.':'Open it from your desktop or Home Screen, in its own window.'}</p>${ios?'':'<button class="btn" data-a="install">Install</button>'}<button class="btn alt" data-a="hint">Not now</button></div>`)}
// ---- reminders: only while the app is running. There is no server to wake a closed app
const rem=()=>({on:false,task:false,bill:false,eve:false,billAt:'18:00',eveAt:'20:00',quiet:false,from:'22:00',to:'07:00',...M.get('meta/rem')});
const mins=t=>{const[h,m]=String(t).split(':');return h*60+ +m};
const perm=()=>!('Notification' in self&&'serviceWorker' in navigator)?(ios&&!standalone()?'install':'none'):ios&&!standalone()?'install':Notification.permission;
const PERM={install:'Add to Home Screen first',none:'Not supported in this browser',default:'Not allowed yet',granted:'Allowed',denied:'Blocked'};
async function setRem(k,v){if(v==='')return;write('up','meta/rem',{[k]:v});if(k==='on'&&v&&perm()==='default')try{await Notification.requestPermission()}catch{}if(ed?.set==='rem')sheet('m-'+k)}
function remForm(){const c=rem(),p=perm(),sw=(k,t)=>`<label class="f">${t}<input type="checkbox" class="sw" id="m-${k}" data-m="${k}" ${c[k]?'checked':''}></label>`,at=(k,t)=>`<div class="f"><label for="m-${k}">${t}</label><input type="time" id="m-${k}" data-m="${k}" value="${esc(c[k])}"></div>`;
  document.querySelector('[data-a=cancel]').hidden=true;$('save').disabled=false;
  $('form').innerHTML=`<div><div class="card">${sw('on','Reminders')}<div class="f">Notifications<span class="sub">${PERM[p]}</span></div></div><p class="note" style="margin-top:7px">Reminders appear while Daybook is running. When you turn them on, your device asks to allow notifications.${p==='denied'?' To allow them again, open your device or browser settings for Daybook.':''}</p></div>`
  +(c.on?`<div class="card">${sw('task','Timed tasks and routines')}${sw('bill','Bills due tomorrow')}${c.bill?at('billAt','Remind at'):''}${sw('eve','Evening check')}${c.eve?at('eveAt','Remind at'):''}</div><p class="note" style="margin-top:-12px">The evening check appears only if something is unfinished.</p><div class="card">${sw('quiet','Quiet hours')}${c.quiet?at('from','From')+at('to','To'):''}</div><div class="card"><div class="f"><button class="link" data-a="test" ${p==='granted'?'':'disabled style="opacity:.4"'}>Send a test notification</button></div></div>`:'')
  +`<div><div class="card"><div class="f">Add plan to calendar<button class="link" data-a="ics">Export</button></div></div><p class="note" style="margin-top:7px">For alerts when Daybook is closed, export your plan and open the file in your calendar.</p></div>`}
async function notify(title,body,tag,to){const r=await navigator.serviceWorker.ready;return r.showNotification(title,{body,tag,icon:'icons/icon-192.png',data:{path:'./#'+to}})}
const test=()=>notify('Daybook','Notifications are working.','test','today').catch(()=>say('The notification could not be shown'));
const isQuiet=(c,n)=>{if(!c.quiet)return false;const a=mins(c.from),b=mins(c.to);return a<b?n>=a&&n<b:n>=a||n<b};
function remind(){const c=rem();if(!loaded||!c.on)return;const d=new Date(),n=d.getHours()*60+d.getMinutes(),t=key(d);if(isQuiet(c,n))return;
  let sent={};try{sent=JSON.parse(localStorage.getItem('daybook.sent'))||{}}catch{}if(sent.day!==t)sent={day:t,ids:[]};
  const l=[];if(c.task)plan(t).filter(i=>i.time&&part(i,t)<1).forEach(i=>l.push([i.id+i.time,i.time,i.title,'Scheduled for '+clock(i.time),'today']));
  if(c.bill)billsOn(plus(t,1)).filter(b=>!paid(b,ymOf(plus(t,1)))).forEach(b=>l.push([b.id,c.billAt,'Bill due tomorrow',b.title,'money']));
  if(c.eve){const s=score(t),k=s.n-s.done;if(k)l.push(['eve',c.eveAt,'Evening check',k===1?'1 item is unfinished':k+' items are unfinished','today'])}
  const now=l.filter(([id,at])=>{const x=n-mins(at);return x>=0&&x<30&&!sent.ids.includes(id)});if(!now.length)return;
  sent.ids.push(...now.map(x=>x[0]));try{localStorage.setItem('daybook.sent',JSON.stringify(sent))}catch{}
  if(!document.hidden)say(now[0][2]+(now.length>1?` and ${now.length-1} more`:now[0][0]==='eve'||c.bill&&now[0][4]==='money'?': '+now[0][3]:''),()=>go(now[0][4]),'Open');
  else if(perm()==='granted')now.forEach(([id,,a,b,to])=>notify(a,b,id,to).catch(()=>{}))}
// ---- files: calendar export, backup
async function saveFile(name,type,text){const f=new File([text],name,{type});
  if(matchMedia('(pointer: coarse)').matches&&navigator.canShare?.({files:[f]}))try{return await navigator.share({files:[f]})}catch(e){if(e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function icsText(){const t=today(),c=rem(),W=['MO','TU','WE','TH','FR','SA','SU'],enc=new TextEncoder(),q=x=>String(x).replace(/[\\;,]/g,m=>'\\'+m).replace(/\r?\n/g,'\\n'),dt=k=>k.replace(/-/g,''),tm=x=>x.replace(':','')+'00';
  const fold=l=>{let o='',n=0;for(const ch of l){const b=enc.encode(ch).length;if(n+b>73){o+='\r\n ';n=1}o+=ch;n+=b}return o},stamp=new Date().toISOString().replace(/[-:]|\.\d+/g,'');
  const ev=(id,title,when,rule_,trig,len)=>['BEGIN:VEVENT','UID:'+id+'@daybook','DTSTAMP:'+stamp,'DTSTART'+when,...(len?['DURATION:PT15M']:[]),...(rule_?['RRULE:'+rule_]:[]),'SUMMARY:'+q(title),'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+q(title),'TRIGGER:'+trig,'END:VALARM','END:VEVENT'],out=[];
  items().filter(i=>i.time).forEach(i=>{if(i.kind==='task'){if(!i.done&&i.date>=t)out.push(ev(i.id,i.title,':'+dt(i.date)+'T'+tm(i.time),'','PT0M',1));return}
    if(i.end&&i.end<=t)return;let k=t;for(let n=0;n<8&&!due(i,k);n++)k=plus(k,1);if(due(i,k))out.push(ev(i.id,i.title,':'+dt(k)+'T'+tm(i.time),'FREQ=WEEKLY;BYDAY='+(i.days||ALL).map(x=>W[x]).join(),'PT0M',1))});
  all('money').filter(b=>b.kind==='bill'&&!b.end).forEach(b=>{let m=ymOf(t);if(dueDay(b,m)<=t)m=ymAdd(m,1);const g=+b.day,by=g>28?Array.from({length:g-27},(_,i)=>28+i).join()+';BYSETPOS=-1':g;out.push(ev(b.id,b.title+' due',';VALUE=DATE:'+dt(dueDay(b,m)),'FREQ=MONTHLY;BYMONTHDAY='+by,`-PT${1440-mins(c.billAt)}M`))});
  if(c.on&&c.eve)out.push(ev('evening','Evening check',':'+dt(t)+'T'+tm(c.eveAt),'FREQ=DAILY','PT0M',1));
  return out.length?['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Daybook//EN','X-WR-CALNAME:Daybook',...out.flat(),'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n':''}
const calendar=()=>{const x=icsText();x?saveFile('daybook.ics','text/calendar',x):say('Add a time or a bill first, then export')};
const backup=()=>saveFile('daybook-backup-'+today()+'.json','application/json',JSON.stringify({app:'daybook',version:1,saved:new Date().toISOString(),docs:Object.fromEntries([...M].filter(([p])=>p!=='meta/rem'))}));
async function restore(f){try{const x=JSON.parse(await f.text());if(x.app!=='daybook'||x.version!==1||!obj(x.docs))throw 0;const l=Object.entries(x.docs).filter(([p,d])=>/^(items|days|groc|notes|money|meta)\/[\w.~:@+-]{1,200}$/.test(p)&&p!=='meta/rem'&&obj(d));if(!l.length)throw 0;
    await persist(l);if(bad)return;await load();shut();draw();say(l.length+(l.length===1?' entry':' entries')+' loaded')}catch{say('This file is not a Daybook backup')}}
// ---- actions
const act={
 day:e=>{sel=e.d;draw()},wk:e=>{sel=plus(sel,+e.n);draw()},now:()=>{sel=today();draw()},
 open:e=>{open.has(e.id)?open.delete(e.id):open.add(e.id);draw()},old:()=>{old=!old;draw()},
 tick:e=>{const it=get(e.id);if(!it)return;pop=e.id+e.s;const k=e.d;
  if(it.kind==='task')return write('up','items/'+it.id,{done:!it.done,doneAt:it.done?0:Date.now()});
  const g=log(k).done||{},s=it.kind==='routine'?steps(it,k):[],v=part(it,k)<1,d={};
  if(e.s)d[it.id+'_'+e.s]=!g[it.id+'_'+e.s];else if(s.length)s.forEach(x=>d[it.id+'_'+x.id]=v);else d[it.id]=v;
  write('up','days/'+k,{date:k,done:d})},
 log:e=>write('up','days/'+sel,{date:sel,[e.n]:log(sel)[e.n]===+e.v?0:+e.v}),
 water:e=>write('up','days/'+sel,{date:sel,water:Math.max(0,(log(sel).water||0)+ +e.n)}),
 move:()=>{const t=today(),l=items().filter(i=>i.kind==='task'&&!i.done&&i.date&&i.date<t);l.forEach(i=>write('up','items/'+i.id,{date:t}));say(l.length===1?'Task moved to today':l.length+' tasks moved to today',()=>l.forEach(i=>write('up','items/'+i.id,{date:i.date})))},
 new:e=>{const n=!e.k&&{groceries:'groc',notes:'note',money:'expense'}[view];n?openForm(n):act.add(e)},form:e=>openForm(e.n,e.id),back:()=>act.view({v:'more'}),view:e=>go(e.v),
 cday:e=>{csel=e.d;cal=ymOf(csel);draw()},cm:e=>{cal=ymAdd(cal,+e.n);csel=cal===ymOf(today())?today():cal+'-01';draw()},cnow:()=>{csel=today();cal=ymOf(csel);draw()},goday:()=>{sel=csel;act.view({v:'today'})},
 mw:e=>{mwk=plus(mwk,+e.n);draw()},mm:e=>{mon=ymAdd(mon,+e.n);draw()},
 got:e=>{const i=one('groc',e.id);if(i)write('up','groc/'+e.id,{got:!i.got})},
 cleargot:()=>{const l=all('groc').filter(i=>i.got);l.forEach(i=>write('del','groc/'+i.id));say(l.length+(l.length===1?' item':' items')+' cleared',()=>l.forEach(({id,...b})=>write('set','groc/'+id,b)))},
 pay:e=>{const b=one('money',e.id);if(b)write('up','money/'+e.id,{paid:{[e.v]:paid(b,e.v)?0:amtIn(b,e.v)}})},
 copyweek:()=>{let n=0;const was=[];ALL.forEach(i=>{const k=plus(mwk,i),a=log(plus(k,-7)).meals||{},b=log(k).meals||{},d={};MEAL.forEach(([x])=>{if(a[x]&&!b[x])d[x]=a[x]});if(Object.keys(d).length){n++;was.push([k,Object.fromEntries(Object.keys(d).map(x=>[x,'']))]);write('up','days/'+k,{date:k,meals:d})}});say(n?'Last week copied into empty meals':'Nothing to copy from last week',n?()=>was.forEach(([k,m])=>write('up','days/'+k,{date:k,meals:m})):null)},
 add:e=>start({f:blank(e.k||(view==='routines'?'routine':'task'))},'f-title'),
 edit:e=>{const i=get(e.id);if(i)start({id:i.id,f:{...blank(i.kind),date:'',...JSON.parse(JSON.stringify(i))}})},
 settings:()=>start({set:1,f:conf()}),cancel:shut,save,
 set:e=>{ed.f[e.n]=e.v;ed.dirty=1;if(e.n==='kind'&&e.v==='routine'&&!ed.f.steps.length)ed.f.steps.push({id:uid(),title:'',days:null});sheet()},
 wd:e=>{const v=+e.v,s=e.s!==''?ed.f.steps[+e.s]:ed.f,a=s.days||[...ALL];let n=a.includes(v)?a.filter(x=>x!==v):[...a,v].sort();if(e.s!==''&&(!n.length||n.length===7))n=null;s.days=n;ed.dirty=1;sheet()},
 sd:e=>{ed.sd=ed.sd===+e.v?null:+e.v;sheet()},rm:e=>{ed.f.steps.splice(+e.v,1);ed.sd=null;ed.dirty=1;sheet()},
 mv:e=>{const s=ed.f.steps,i=+e.v;[s[i-1],s[i]]=[s[i],s[i-1]];ed.sd=null;ed.dirty=1;sheet()},
 addstep:()=>{ed.f.steps.push({id:uid(),title:'',days:null});ed.sd=null;sheet('s-'+(ed.f.steps.length-1))},
 goal:e=>{ed.f.water=Math.min(20,Math.max(1,ed.f.water+ +e.n));$('wg').textContent=ed.f.water+' glasses'},
 del:()=>{if(ed.g){const F=FORMS[ed.g],id=ed.id,o=one(F.c,id),m=ymOf(today());shut();if(!o)return;const{id:_,...b}=o,soft=(o.kind==='bill'||o.monthly)&&o.start<m,p=F.c+'/'+id;soft?write('up',p,{end:paid(o,m)?ymAdd(m,1):m}):write('del',p);return say(cap(F.n)+' deleted',()=>soft?write('up',p,{end:''}):write('set',p,b))}
  const o=get(ed.id),id=ed.id;shut();if(!o)return;const{id:_,...b}=o,t=today();
  if(o.kind==='task'||o.start>=t)write('del','items/'+id);else write('up','items/'+id,{end:t});
  say(o.kind[0].toUpperCase()+o.kind.slice(1)+' deleted',()=>o.kind==='task'||o.start>=t?write('set','items/'+id,b):write('up','items/'+id,{end:''}))},
 undo:()=>{$('toast').hidden=true;undo?.();undo=null},
 install:async()=>{const p=prompt_;if(!p)return;prompt_=null;p.prompt();await p.userChoice.catch(()=>{});draw();if(ed?.set)sheet()},
 hint:()=>{try{localStorage.setItem('daybook.hint','1')}catch{}draw()},update:()=>{wanted=true;waiting?.postMessage('update')},
 rem:()=>{act.keepset();start({set:'rem',f:{}})},keepset:()=>{const c=conf(),f=ed.f;if(c.water!==f.water||c.check!==f.check||c.cur!==f.cur)write('up','meta/settings',{water:f.water,check:f.check,cur:f.cur})},
 ics:()=>calendar(),backup:()=>backup(),restore:()=>$('file').click(),test:()=>test(),
 starter:()=>{const t=today(),a=Date.now(),s=l=>l.map(x=>({id:uid(),title:x,days:null}));
  [{kind:'routine',title:'Morning routine',time:'07:00',days:ALL,steps:s(['Make the bed','Brush teeth','Wash face','Breakfast'])},{kind:'activity',title:'Exercise',time:'18:00',days:[0,2,4],steps:[]},{kind:'routine',title:'Evening routine',time:'22:00',days:ALL,steps:s(['Plan tomorrow','Brush teeth','Wash face'])},{kind:'activity',title:'Read',time:'',days:ALL,steps:[]}].forEach((x,i)=>write('set','items/'+uid(),{note:'',...x,start:t,at:a+i}))}
};
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(!loaded)return;if(g)return go(g.dataset.go);const b=e.target.closest('[data-a]');if(b&&!b.disabled)act[b.dataset.a](b.dataset)});
$('form').addEventListener('input',e=>{const x=e.target.dataset;ed.dirty=1;if(x.b){const lb=ed.g==='day'&&x.b==='label'&&!ed.f.label!==!e.target.value;ed.f[x.b]=e.target.type==='checkbox'?e.target.checked:e.target.value;if(x.r)sheet('f-'+x.b);else if(lb){const p=e.target.selectionStart;sheet('f-label');$('f-label').setSelectionRange(p,p)}}if(x.st)ed.f.steps[+x.st].title=e.target.value;
  if(x.w){ed.f[x.w]=e.target.checked?(x.w==='date'?today():'09:00'):'';sheet('f-'+x.w+'s')}valid()});
$('form').addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing)return;if(e.target.dataset.st){e.preventDefault();act.addstep()}else if(e.target.id==='f-title'||(ed.g&&e.target.tagName==='INPUT'&&e.target.type!=='checkbox')){e.preventDefault();save()}});
$('form').addEventListener('change',e=>{const x=e.target;if(x.dataset.m)setRem(x.dataset.m,x.type==='checkbox'?x.checked:x.value)});
$('file').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)restore(f)});
$('sheet').addEventListener('cancel',e=>{if(ed?.dirty&&!ed.set)e.preventDefault()});$('sheet').addEventListener('close',()=>ed=null);
$('ns').addEventListener('input',()=>drawNotes());$('gi').addEventListener('input',e=>$('gb').hidden=!e.target.value.trim());
$('gquick').addEventListener('submit',e=>{e.preventDefault();const v=$('gi').value.trim();if(!v)return;write('set','groc/'+uid(),{title:v,qty:$('gq').value.trim(),got:false,at:Date.now()});$('gi').value=$('gq').value='';$('gb').hidden=true;$('gi').focus()});
$('q').addEventListener('input',e=>$('qb').hidden=!e.target.value.trim());
$('quick').addEventListener('submit',e=>{e.preventDefault();const v=$('q').value.trim();if(!v)return;$('q').value='';$('qb').hidden=true;write('set','items/'+uid(),{kind:'task',title:v,note:'',time:'',date:today(),pri:0,done:false,at:Date.now()})});
document.addEventListener('keydown',e=>{if(e.key==='n'&&loaded&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!ed&&!/INPUT|TEXTAREA/.test(e.target.tagName)){e.preventDefault();act.new({})}});
const roll=()=>{const t=today();if(t!==last){if(sel===last)sel=t;if(csel===last){csel=t;cal=ymOf(t)}last=t;draw()}};setInterval(roll,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){roll();remind();reg?.update().catch(()=>{})}});addEventListener('resize',draw);
// ---- start
const from=()=>{const v=location.hash.slice(1);return VIEWS[v]?v:'today'};
const go=v=>{if(from()===v&&view===v){draw();scrollTo(0,0)}else location.hash=v};
addEventListener('hashchange',()=>{view=from();if($('sheet').open&&!ed?.dirty)shut();draw();scrollTo(0,0)});
async function boot(){view=from();draw();try{await load();loaded=true}catch{bad=true}draw();remind();setInterval(remind,20000)}
boot();
if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(wanted)location.reload()});
  navigator.serviceWorker.register('sw.js').then(r=>{reg=r;const ready=w=>{if(!w||!navigator.serviceWorker.controller)return;waiting=w;offer()};
    ready(r.waiting);r.addEventListener('updatefound',()=>{const w=r.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')ready(w)})})}).catch(()=>{})}
}
