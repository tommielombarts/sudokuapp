{
const ADVENTURE=['1-which-way','2-auitw','3-snap-shot','4-ali','5-akau','6-auiac','7-collision','8-eoau','9-vi-x-vi-xv','10-btl','11-xventure','12-kaa','13-poau','14-caesium','15-sbsau'].map(s=>'https://sudokupad.app/adventure/'+s);
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rc=s=>{const m=/R(-?\d+)C(-?\d+)/i.exec(s);return m?[m[1]-1,m[2]-1]:null};
const plural=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
const clockText=t=>{t=t|0;const h=t/3600|0,m=(t/60|0)%60,s=t%60,p=x=>String(x).padStart(2,'0');return h?`${h}:${p(m)}:${p(s)}`:`${p(m)}:${p(s)}`};
let settings=store.get('sp_settings',{}),editing=false,lib=store.get('sp_lib',[]),cur=null,st=null,sel=new Set(),bad=new Set(),mode='digit',hist={},filters=new Set(),wonFlash=false,pushed=false;
const saveLib=()=>store.set('sp_lib',lib.map(({p,...x})=>x.raw?x:{p,...x}));

// ---- decoding ----
const fpuz=d=>{const j=LZString.decompressFromBase64(decodeURIComponent(d));if(!j)throw Error('f-puzzles data did not decompress');return JSON.parse(j)};
const scl=d=>{const j=LZString.decompressFromBase64(decodeURIComponent(d));
  if(j){try{return {...JSON.parse(j),_scl:1}}catch{}}
  throw Error('SudokuPad native (scl) puzzle: its compact format is not supported yet')};
async function decode(link){
  if(/^[0-9.]{81}$/.test(link)){const g=[...Array(9)].map((_,r)=>[...Array(9)].map((_,c)=>{const v=+link[r*9+c]||0;return v?{value:v,given:true}:{}}));return {raw:{size:9,title:'Pasted grid',grid:g},long:''}}
  let m=/[?&]load=([^&\s]+)/.exec(link)||/sudokupad\.app\/(?:sudoku\/)?fpuzzles([^?\s#]+)/.exec(link);
  if(m)return {raw:fpuz(m[1]),long:link};
  m=/sudokupad\.app\/(?:sudoku\/)?scl([^?\s#]+)/.exec(link);
  if(m)return {raw:scl(m[1]),long:link};
  m=/sudokupad\.app\/(?:sudoku\/)?([^?\s#]+)/.exec(link);
  if(m){let r;try{r=await fetch('api/puzzle/'+m[1])}catch{throw Error(navigator.onLine?'Could not reach SudokuPad':'You’re offline: short links need a connection')}
    if(r.status===404)throw Error(`SudokuPad has no puzzle at ${m[1]}`);
    if(!r.ok)throw Error(`SudokuPad did not answer for ${m[1]}`);
    const t=(await r.text()).trim();
    if(t.startsWith('fpuz'))return {raw:fpuz(t.slice(4)),long:'https://sudokupad.app/fpuzzles'+t.slice(4)};
    if(t.startsWith('scl'))return {raw:scl(t.slice(3)),long:'https://sudokupad.app/'+t};
    throw Error(`Unknown data format for ${m[1]}`)}
  throw Error('Unrecognised link');
}
const KEYF={killercage:'Killer',thermometer:'Thermo',arrow:'Arrow',renban:'Renban',whispers:'Whispers',palindrome:'Palindrome',betweenline:'Between lines',difference:'Kropki',ratio:'Kropki',xv:'XV',littlekillersum:'Little killer',odd:'Odd/even',even:'Odd/even',antiking:'Anti-king',antiknight:'Anti-knight',nonconsecutive:'Nonconsecutive'};
const RULEF=[[/region sum/i,'Region sum'],[/sequence line/i,'Sequence lines'],[/outside/i,'Outside'],[/sandwich/i,'Sandwich'],[/skyscraper/i,'Skyscraper'],[/entropic/i,'Entropic'],[/zipper/i,'Zipper'],[/nabner/i,'Nabner'],[/anti-?king/i,'Anti-king'],[/anti-?knight/i,'Anti-knight'],[/irregular/i,'Irregular']];
function norm(p){
  const n=p.size||(p.grid&&p.grid.length)||9;
  const given=[],reg=[];let irregular=false;
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){const x=p.grid?.[r]?.[c]||{};given.push(x.given&&x.value?+x.value:0);reg.push(x.region??null);if(x.region!=null)irregular=true}
  const box=n===9?[3,3]:n===6?[2,3]:n===4?[2,2]:[n,1];
  for(let i=0;i<n*n;i++)if(reg[i]===null){const r=i/n|0,c=i%n;reg[i]=(r/box[0]|0)*(n/box[1])+(c/box[1]|0)}
  const cells=a=>(a||[]).map(rc).filter(Boolean);
  const lines=(k)=>(p[k]||[]).flatMap(o=>(o.lines||[]).map(cells));
  const known=['size','title','author','ruleset','grid','solution','killercage','thermometer','arrow','renban','whispers','palindrome','betweenline','difference','ratio','xv','littlekillersum','odd','even','text','line','antiking','antiknight','nonconsecutive','disabledlogic','truecandidatesoptions','_scl'];
  const lk=(p.littlekillersum||[]).map(o=>({at:rc(o.cell||''),dir:o.direction||'',v:o.value||'',c:cells(o.cells)})).filter(o=>o.at);
  const texts=(p.text||[]).flatMap(o=>cells(o.cells).map(c=>[c,o.value||'',o.size||.5,/^#0{3}(0{3})?$/.test(o.fontC||'#000')?'currentColor':o.fontC]));
  const outside=[...lk.map(o=>o.at),...texts.map(t=>t[0])].some(([r,c])=>r<0||c<0||r>=n||c>=n);
  const rules=p.ruleset||'';
  const feats=new Set([`${n}×${n}`]);
  for(const k in KEYF)if(p[k]===true||p[k]?.length)feats.add(KEYF[k]);
  RULEF.forEach(([re,l])=>re.test(rules)&&feats.add(l));
  if(irregular)feats.add('Irregular');
  return {n,given,reg,title:p.title||'Untitled',author:p.author||'',rules,pad:outside?1:.05,feats:[...feats],
    solution:p.solution&&p.solution.length===n*n?p.solution.map(Number):null,
    cages:(p.killercage||[]).map(o=>({c:cells(o.cells),v:o.value||''})),
    thermos:lines('thermometer'),betweens:lines('betweenline'),arrows:(p.arrow||[]).map(o=>({b:cells(o.cells),l:(o.lines||[]).map(cells)})),
    lns:[...lines('renban').map(l=>[l,'#c77dff']),...lines('whispers').map(l=>[l,'#45c46b']),...lines('palindrome').map(l=>[l,'#9aa5b1']),...(p.line||[]).flatMap(o=>(o.lines||[]).map(l=>[cells(l),o.outlineC||'#9aa5b1',o.width]))],
    dots:[...(p.difference||[]).map(o=>[cells(o.cells),0,+o.value||1]),...(p.ratio||[]).map(o=>[cells(o.cells),1,+o.value||2])],
    ren:lines('renban'),wh:lines('whispers'),pal:lines('palindrome'),plain:(p.line||[]).flatMap(o=>(o.lines||[]).map(cells)),
    glob:{king:!!p.antiking||/anti-?king/i.test(rules),knight:!!p.antiknight||/anti-?knight/i.test(rules),noncon:!!p.nonconsecutive,seq:/sequence line/i.test(rules),rsum:/region sum/i.test(rules)},
    xv:(p.xv||[]).map(o=>[cells(o.cells),o.value||'']),
    odd:cells((p.odd||[]).map(o=>o.cell)),even:cells((p.even||[]).map(o=>o.cell)),lk,texts,
    unsupported:Object.keys(p).filter(k=>!known.includes(k)&&p[k]&&(!Array.isArray(p[k])||p[k].length))};
}
lib.forEach(x=>{if(x.raw)x.p=norm(x.raw)});
const numOf=x=>+(/\/adventure\/(\d+)-/.exec(x.src||'')||[])[1]||null;
const fresh=N=>({v:cur.p.given.slice(),cr:Array(N).fill(''),ce:Array(N).fill(''),co:Array(N).fill(0),t:0});

// ---- drawing ----
const COLS=['','#ff9a9a','#ffd27a','#fff27a','#9be89b','#8fd3ff','#c8a8ff','#ffb3e6','#bdbdbd','#555'];
const POS=[[.24,.34],[.76,.34],[.24,.86],[.76,.86],[.5,.34],[.5,.86],[.24,.6],[.76,.6],[.5,.6]];
const POSL=[...POS.slice(1),POS[0]];
function svg(p,s,o={}){
  const {n,given,reg,cages,thermos,arrows,lns,dots,betweens=[],xv=[],odd=[],even=[],lk=[],texts=[]}=p,ctr=([r,c])=>`${c+.5},${r+.5}`,P=p.pad??.05;let h='';
  const S=o.sel||new Set(),B=o.bad||new Set();
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n;
    if(s&&s.co[i])h+=`<rect x="${c}" y="${r}" width="1" height="1" fill="${COLS[s.co[i]]}" opacity=".6"/>`;
    if(B.has(i))h+=`<rect x="${c}" y="${r}" width="1" height="1" fill="#ff4d4d" opacity=".35"/>`;
    if(S.has(i))h+=`<rect x="${c}" y="${r}" width="1" height="1" style="fill:var(--selc)"/>`}
  odd.forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".38" fill="#9aa5b1" opacity=".45"/>`);
  even.forEach(([r,c])=>h+=`<rect x="${c+.14}" y="${r+.14}" width=".72" height=".72" fill="#9aa5b1" opacity=".45"/>`);
  betweens.forEach(l=>{h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#9aa5b1" stroke-width=".06"/>`;[l[0],l[l.length-1]].forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#9aa5b1" stroke-width=".05"/>`)});
  thermos.forEach(l=>{h+=`<circle cx="${l[0][1]+.5}" cy="${l[0][0]+.5}" r=".36" fill="#b8c2cc"/><polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#b8c2cc" stroke-width=".26" stroke-linecap="round" stroke-linejoin="round"/>`});
  lns.forEach(([l,col,w])=>h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="${esc(col)}" stroke-width="${+w||.14}" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>`);
  arrows.forEach(a=>{a.b.forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#8a96a3" stroke-width=".05"/>`);
    a.l.forEach(l=>{if(l.length<2)return;const [r1,c1]=l[l.length-2],[r2,c2]=l[l.length-1],ang=Math.atan2(r2-r1,c2-c1),x=c2+.5,y=r2+.5,k=.22;
      h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#8a96a3" stroke-width=".05"/><polyline points="${x-k*Math.cos(ang-.6)},${y-k*Math.sin(ang-.6)} ${x},${y} ${x-k*Math.cos(ang+.6)},${y-k*Math.sin(ang+.6)}" fill="none" stroke="#8a96a3" stroke-width=".05"/>`})});
  const labels=new Set();let cg='';
  cages.forEach(({c:cs,v})=>{const C=new Set(cs.map(([r,c])=>r*n+c)),d=.1;
    cs.forEach(([r,c])=>{const has=(a,b)=>C.has(a*n+b)&&a>=0&&b>=0&&a<n&&b<n;
      if(!has(r-1,c))cg+=`<line x1="${c+(has(r,c-1)?0:d)}" y1="${r+d}" x2="${c+1-(has(r,c+1)?0:d)}" y2="${r+d}"/>`;
      if(!has(r+1,c))cg+=`<line x1="${c+(has(r,c-1)?0:d)}" y1="${r+1-d}" x2="${c+1-(has(r,c+1)?0:d)}" y2="${r+1-d}"/>`;
      if(!has(r,c-1))cg+=`<line x1="${c+d}" y1="${r+(has(r-1,c)?0:d)}" x2="${c+d}" y2="${r+1-(has(r+1,c)?0:d)}"/>`;
      if(!has(r,c+1))cg+=`<line x1="${c+1-d}" y1="${r+(has(r-1,c)?0:d)}" x2="${c+1-d}" y2="${r+1-(has(r+1,c)?0:d)}"/>`});
    if(v!==''){const [r,c]=cs.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0];labels.add(r*n+c);cg+=`<rect x="${c+.04}" y="${r+.04}" width=".3" height=".24" style="fill:var(--bg)"/><text x="${c+.07}" y="${r+.24}" font-size=".2" fill="currentColor">${esc(v)}</text>`}});
  h+=cg.replace(/<line /g,'<line stroke="currentColor" stroke-width=".025" stroke-dasharray=".08 .06" ');
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n;
    if(c<n-1)h+=`<line x1="${c+1}" y1="${r}" x2="${c+1}" y2="${r+1}" stroke="currentColor" stroke-width="${reg[i]!==reg[i+1]?.06:.015}"/>`;
    if(r<n-1)h+=`<line x1="${c}" y1="${r+1}" x2="${c+1}" y2="${r+1}" stroke="currentColor" stroke-width="${reg[i]!==reg[i+n]?.06:.015}"/>`}
  h+=`<rect x="0" y="0" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width=".08"/>`;
  dots.forEach(([cs,black])=>{if(cs.length<2)return;const x=(cs[0][1]+cs[1][1])/2+.5,y=(cs[0][0]+cs[1][0])/2+.5;h+=`<circle cx="${x}" cy="${y}" r=".13" style="fill:${black?'currentColor':'var(--bg)'}" stroke="currentColor" stroke-width=".03"/>`});
  xv.forEach(([cs,v])=>{if(cs.length<2)return;const x=(cs[0][1]+cs[1][1])/2+.5,y=(cs[0][0]+cs[1][0])/2+.5;h+=`<rect x="${x-.16}" y="${y-.17}" width=".32" height=".34" style="fill:var(--bg)"/><text x="${x}" y="${y+.13}" font-size=".36" font-weight="600" text-anchor="middle" fill="currentColor">${esc(v)}</text>`});
  lk.forEach(({at:[r,c],dir,v})=>{const dx=dir.includes('L')?-1:dir.includes('R')?1:0,dy=dir.includes('U')?-1:dir.includes('D')?1:0,x=c+.5,y=r+.5,x2=x+.46*dx,y2=y+.46*dy,a=Math.atan2(dy,dx),k=.12;
    h+=`<text x="${x-.08*dx}" y="${y+.12-.08*dy}" font-size=".34" text-anchor="middle" fill="currentColor">${esc(v)}</text><polyline points="${x+.28*dx},${y+.28*dy} ${x2},${y2}" fill="none" stroke="currentColor" stroke-width=".03"/><polyline points="${x2-k*Math.cos(a-.6)},${y2-k*Math.sin(a-.6)} ${x2},${y2} ${x2-k*Math.cos(a+.6)},${y2-k*Math.sin(a+.6)}" fill="none" stroke="currentColor" stroke-width=".03"/>`});
  texts.forEach(([[r,c],v,sz,col])=>h+=`<text x="${c+.5}" y="${r+.5+sz*.3}" font-size="${sz*.8}" text-anchor="middle" fill="${esc(col)}">${esc(v)}</text>`);
  if(S.size){let e='';const w=.035;S.forEach(i=>{const r=i/n|0,c=i%n,has=(a,b)=>a>=0&&b>=0&&a<n&&b<n&&S.has(a*n+b);
    if(!has(r-1,c))e+=`M${c} ${r+w}H${c+1}`;if(!has(r+1,c))e+=`M${c} ${r+1-w}H${c+1}`;if(!has(r,c-1))e+=`M${c+w} ${r}V${r+1}`;if(!has(r,c+1))e+=`M${c+1-w} ${r}V${r+1}`});
    h+=`<path d="${e}" fill="none" style="stroke:var(--sell)" stroke-width=".07"/>`}
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n,v=s?s.v[i]:given[i];
    if(v)h+=`<text x="${c+.5}" y="${r+.72}" font-size=".62" text-anchor="middle" ${given[i]?'fill="currentColor" font-weight="600"':`style="fill:${B.has(i)?'#e03131':'var(--user)'}"`}>${v}</text>`;
    else if(s&&!o.thumb){const pos=labels.has(i)?POSL:POS;
      [...s.cr[i]].forEach((d,k)=>h+=`<text x="${c+pos[k][0]}" y="${r+pos[k][1]-.04}" font-size=".22" text-anchor="middle" style="fill:var(--user)">${d}</text>`);
      if(s.ce[i])h+=`<text x="${c+.5}" y="${r+.57}" font-size="${s.ce[i].length>4?.17:.24}" text-anchor="middle" style="fill:var(--user)">${s.ce[i]}</text>`}}
  if(o.won)for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n;h+=`<rect class="won" x="${c}" y="${r}" width="1" height="1" fill="#45c46b" style="animation-delay:${(r+c)*45}ms"/>`}
  return {vb:`${-P} ${-P} ${n+2*P} ${n+2*P}`,h};
}
function draw(){
  if(!cur)return;const {vb,h}=svg(cur.p,st,{sel,bad,won:wonFlash});
  const b=$('board');b.setAttribute('viewBox',vb);b.innerHTML=h;
}

// ---- library ----
function status(x){const s=x.s;if(s?.done)return ['done',`Solved · ${clockText(s.t)}`];
  const f=s?s.v.filter((v,i)=>v&&!x.p.given[i]).length:0,t=x.p.given.filter(v=>!v).length;
  return ['',f||s?.t?`${f}/${t} filled · ${clockText(s.t||0)}`:'Not started']}
function renderLib(){
  const all={};lib.forEach(x=>(x.p.feats||[]).forEach(f=>all[f]=(all[f]||0)+1));
  [...filters].forEach(f=>{if(!all[f])filters.delete(f)});
  const keys=Object.keys(all).sort((a,b)=>(/×/.test(b)-/×/.test(a))||all[b]-all[a]||a.localeCompare(b));
  $('chips').hidden=keys.length<2;
  $('chips').innerHTML=keys.map(f=>`<button data-f="${esc(f)}" class="${filters.has(f)?'on':''}" aria-pressed="${filters.has(f)}">${esc(f)}<small>${all[f]}</small></button>`).join('');
  const shown=lib.filter(x=>[...filters].every(f=>(x.p.feats||[]).includes(f))).sort((a,b)=>(numOf(a)??1e9)-(numOf(b)??1e9)||a.added-b.added);
  $('list').innerHTML=shown.length?shown.map(x=>{const {vb,h}=svg(x.p,x.s,{thumb:1}),[cls,txt]=status(x),num=numOf(x);
    return `<li><button class="open" data-o="${x.id}"><svg viewBox="${vb}" aria-hidden="true">${h}</svg><span><b>${num?num+' · ':''}${esc(x.p.title)}</b>${x.p.author?`<span class="by">by ${esc(x.p.author)}</span>`:''}<span class="tags">${(x.p.feats||[]).filter(f=>!/×/.test(f)).map(f=>`<i>${esc(f)}</i>`).join('')}</span><span class="st ${cls}">${txt}</span></span></button>${editing?`<span class="edits">${x.s?`<button data-r="${x.id}">Reset</button>`:''}<button class="delb" data-d="${x.id}">Delete</button></span>`:''}</li>`}).join('')
    :`<li class="empty">${lib.length?'No puzzles match these filters.':'No puzzles yet. Tap Import to add links, or load the Sudoku Adventure series.'}</li>`;
}
$('chips').onclick=e=>{const f=e.target.closest('[data-f]')?.dataset.f;if(!f)return;filters.has(f)?filters.delete(f):filters.add(f);renderLib()};
$('list').onclick=e=>{const o=e.target.closest('[data-o]')?.dataset.o,d=e.target.closest('[data-d]')?.dataset.d,r=e.target.closest('[data-r]')?.dataset.r;
  if(o&&!editing){pushed=true;location.hash=o}
  if(r){const x=lib.find(y=>y.id===r);if(x&&confirm(`Clear all progress and the timer for “${x.p.title}”?`)){x.s=null;delete hist[x.id];saveLib();renderLib()}}
  if(d){const x=lib.find(y=>y.id===d);if(x&&confirm(`Delete “${x.p.title}” and its progress?`)){lib=lib.filter(y=>y.id!==d);saveLib();renderLib()}}};
const panel=(btn,pnl)=>{const open=$(pnl).hidden;['imppanel','setpanel'].forEach(x=>$(x).hidden=true);['impbtn','setbtn'].forEach(x=>{$(x).setAttribute('aria-expanded',false);$(x).classList.remove('on')});
  if(open){$(pnl).hidden=false;$(btn).setAttribute('aria-expanded',true);$(btn).classList.add('on')}};
$('impbtn').onclick=()=>panel('impbtn','imppanel');
$('setbtn').onclick=()=>panel('setbtn','setpanel');
$('editbtn').onclick=()=>{editing=!editing;$('editbtn').textContent=editing?'Done':'Edit';$('editbtn').classList.toggle('on',editing);$('editbtn').setAttribute('aria-pressed',editing);renderLib()};
$('live').checked=!!settings.live;
$('live').onchange=e=>{settings.live=e.target.checked;store.set('sp_settings',settings)};
async function add(links){
  const have=new Set(lib.map(x=>x.src).filter(Boolean)),all=[...new Set(links.split(/\s+/).filter(Boolean))],todo=all.filter(l=>!have.has(l));
  if(!todo.length){$('impmsg').textContent=all.length?'Already in your library.':'';return}
  const ok=[],bad=[];$('impmsg').textContent=`Importing ${todo.length}…`;
  for(const l of todo){
    try{const {raw,long}=await decode(l),p=norm(raw),id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);lib.push({id,src:l,long,raw,p,s:null,added:Date.now()});ok.push(p.title)}
    catch(e){bad.push(e.message)}
  }
  saveLib();renderLib();
  $('impmsg').textContent=[ok.length&&`Imported ${ok.length}.`,todo.length<all.length&&`${all.length-todo.length} already in your library.`,bad.length&&`Failed ${bad.length}: ${[...new Set(bad)].join('; ')}`].filter(Boolean).join(' ');
}
$('imp').onclick=()=>{const v=$('links').value;$('links').value='';add(v)};
$('adv').onclick=()=>add(ADVENTURE.join('\n'));
$('exp').onclick=async()=>{
  const name=`sudoku-library-${new Date().toISOString().slice(0,10)}.json`,file=new File([JSON.stringify({app:'sudokuapp',v:1,lib:lib.map(({p,...x})=>x.raw?x:{p,...x})})],name,{type:'application/json'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('rst').onclick=()=>$('rstfile').click();
$('rstfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text()),ids=new Set(lib.map(x=>x.id));let k=0;
    for(const x of d.lib||[]){if(!x.id||ids.has(x.id)||!(x.raw||x.p))continue;if(x.raw)x.p=norm(x.raw);lib.push(x);k++}
    saveLib();renderLib();$('impmsg').textContent=`Restored ${plural(k,'puzzle')}.`}
  catch{$('impmsg').textContent='That file is not a library backup.'}};

// ---- views ----
function showView(v){const a=$('lv'),b=$('pv'),on=v==='puz'?b:a,off=v==='puz'?a:b;if(!off.hidden||on.hidden){off.hidden=true;on.hidden=false;on.classList.remove('enter-r','enter-l');void on.offsetWidth;on.classList.add(v==='puz'?'enter-r':'enter-l');scrollTo(0,0)}}
function route(){
  const x=lib.find(y=>y.id===location.hash.slice(1));
  if(x)openPuzzle(x);else{if(cur)save();cur=null;st=null;renderLib();showView('lib')}
}
addEventListener('hashchange',route);
const back=()=>{if(pushed){pushed=false;history.back()}else location.replace('#')};

function openPuzzle(x){
  cur=x;st=x.s||fresh(x.p.n*x.p.n);if(!st.cr)st=fresh(x.p.n*x.p.n);
  hist[x.id]=hist[x.id]||{u:[],r:[]};sel=new Set();wonFlash=false;live();
  const num=numOf(x);$('ttl').textContent=(num?num+' · ':'')+x.p.title;$('by').textContent=x.p.author?'by '+x.p.author:'';
  $('ctitle').textContent=$('ttl').textContent;$('cby').textContent=$('by').textContent;
  $('rulestxt').textContent=x.p.rules||'Normal sudoku rules apply.';
  $('splink').hidden=!x.long;if(x.long)$('splink').href=x.long;
  setMsg();showCard(!st.started);renderModes();showClock();draw();showView('puz');
}
function showCard(on){$('card').hidden=!on;$('info').classList.toggle('on',on);$('start').textContent=st.started?'Continue':'Start';$('reset').hidden=!st.started}
const start=()=>{st.started=true;save();showCard(false)};
const reset=()=>{if(!confirm('Clear all digits, marks, colours and the timer for this puzzle?'))return;
  pushUndo();st=fresh(cur.p.n*cur.p.n);st.started=true;bad.clear();save();setMsg();showClock();draw();showCard(false)};
function setMsg(t,cls=''){const m=$('msg');
  if(t===undefined){if(st.done){t=`Solved in ${clockText(st.t)}`;cls='done'}else if(cur.p.unsupported.length){t='Not drawn yet: '+cur.p.unsupported.join(', ');cls='warn'}else t=''}
  m.textContent=t;m.className=cls}
const save=()=>{if(!cur)return;cur.s=st;saveLib()};

// ---- timer ----
function showClock(){$('clock').textContent=st?clockText(st.t||0):''}
setInterval(()=>{if(cur&&st.started&&!st.done&&!$('pv').hidden&&$('card').hidden&&document.visibilityState==='visible'){st.t=(st.t||0)+1;showClock();if(st.t%5===0)save()}},1000);
document.addEventListener('visibilitychange',()=>{if(cur)save()});

// ---- input ----
const arrow=f=>`<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"${f}><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 4 9l5 5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></g></svg>`;
const MODES=[['digit','Digit'],['corner','Corner'],['centre','Centre'],['colour','Colour']];
const T=(x,y,t,s=6.5,w=500)=>`<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" text-anchor="middle" fill="currentColor">${t}</text>`;
const ICONS={digit:T(12,16.6,'5',12,600),corner:T(7.4,9.6,'1')+T(16.6,9.6,'2')+T(7.4,18.6,'3'),centre:T(12,14.3,'123'),
  colour:'<path d="M4 4h8v8H4z" fill="#ff9a9a"/><path d="M12 4h8v8h-8z" fill="#ffd27a"/><path d="M4 12h8v8H4z" fill="#8fd3ff"/><path d="M12 12h8v8h-8z" fill="#9be89b"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">${ICONS[k]}<rect x="3.5" y="3.5" width="17" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
function renderModes(){
  $('modes').innerHTML=MODES.map(([k,l])=>`<button data-m="${k}" class="${mode===k?'on':''}" aria-label="${l}" title="${l}">${icon(k)}</button>`).join('');
  const dk=d=>mode==='colour'?`<button data-k="${d}" class="sw" style="--c:${COLS[d]}" aria-label="Colour ${d}"><i></i></button>`:`<button data-k="${d}">${d}</button>`;
  const side=['<button data-k="del" class="side" aria-label="Erase" title="Erase">⌫</button>',`<button data-a="undo" class="side" aria-label="Undo" title="Undo">${arrow('')}</button>`,`<button data-a="redo" class="side" aria-label="Redo" title="Redo">${arrow(' style="scale:-1 1"')}</button>`];
  $('pad').innerHTML=[0,1,2].map(r=>[1,2,3].map(c=>dk(r*3+c)).join('')+side[r]).join('');
}
const setMode=m=>{mode=m;renderModes()};
// Buttons act on pointerup: after a drag on the board (touch-action:none) Chromium drops the next tap's click.
function press(b){const d=b.dataset;if(d.m)setMode(d.m);else if(d.k)key(d.k);else if(d.a)key(d.a);else if(b.id==='back')back();else if(b.id==='info')key('rules');else if(b.id==='start')start();else if(b.id==='reset')reset()}
{let down=null;const pv=$('pv');
  pv.addEventListener('pointerdown',e=>{down=e.target.closest('button')});
  pv.addEventListener('pointerup',e=>{const b=e.target.closest('button');if(b&&b===down&&(e.pointerType!=='mouse'||e.button===0))press(b);down=null});
  pv.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&e.detail===0)press(b)})}
const H=()=>hist[cur.id];
function pushUndo(){H().u.push(JSON.stringify(st));H().r=[];if(H().u.length>500)H().u.shift()}
function restore(from,to){if(!from.length)return;to.push(JSON.stringify(st));const t=st.t,started=st.started;st=JSON.parse(from.pop());st.t=t;st.started=started;live();save();setMsg();draw()}
const live=()=>{bad=settings.live?conflicts():new Set()};
function edit(fn){if(!st.started){st.started=true;showCard(false)}pushUndo();fn();live();if(st.done&&!complete())st.done=false;save();autoSolve();setMsg();draw()}
function apply(d){
  if(!cur||!sel.size)return;const G=cur.p.given,cells=[...sel].filter(i=>!G[i]);
  edit(()=>{
    if(mode==='digit'){const all=cells.every(i=>st.v[i]===d);cells.forEach(i=>st.v[i]=all?0:d)}
    else if(mode==='colour'){const all=[...sel].every(i=>st.co[i]===d);[...sel].forEach(i=>st.co[i]=all?0:d)}
    else{const f=mode==='corner'?'cr':'ce',emp=cells.filter(i=>!st.v[i]),all=emp.every(i=>st[f][i].includes(d));
      emp.forEach(i=>{let s=st[f][i].replace(String(d),'');if(!all)s=[...s+d].sort().join('');st[f][i]=s})}});
}
function key(k){
  if(!cur)return;
  if(/^[1-9]$/.test(k))return apply(+k);
  if(k==='del'&&sel.size)edit(()=>sel.forEach(i=>{if(mode==='colour'){st.co[i]=0;return}if(cur.p.given[i])return;if(st.v[i])st.v[i]=0;else if(st.cr[i]||st.ce[i]){st.cr[i]='';st.ce[i]=''}else st.co[i]=0}));
  if(k==='undo')restore(H().u,H().r);
  if(k==='redo')restore(H().r,H().u);
  if(k==='check')check();
  if(k==='rules')showCard($('card').hidden);
}
const complete=()=>st.v.every(Boolean);
function conflicts(){
  const p=cur.p,{n,reg,cages}=p,v=st.v,b=new Set(),groups=[];
  const id=([r,c])=>r*n+c,mark=a=>a.forEach(i=>b.add(i)),val=a=>a.map(i=>v[i]);
  for(let r=0;r<n;r++){groups.push([...Array(n)].map((_,c)=>r*n+c));groups.push([...Array(n)].map((_,c)=>c*n+r))}
  const R={};reg.forEach((g,i)=>(R[g]=R[g]||[]).push(i));groups.push(...Object.values(R));
  cages.forEach(cg=>groups.push(cg.c.map(id)));
  p.ren?.forEach(l=>groups.push(l.map(id)));
  groups.forEach(g=>{const seen={};g.forEach(i=>{if(!v[i])return;if(seen[v[i]]!==undefined){b.add(i);b.add(seen[v[i]])}seen[v[i]]=i})});
  const sum=a=>a.reduce((s,i)=>s+v[i],0),full=a=>a.every(i=>v[i]);
  const total=(ids,t)=>{if(t===''||isNaN(t=+t))return;const f=ids.filter(i=>v[i]),s=sum(f);if(full(ids)?s!=t:s+ids.length-f.length>t)mark(f)};
  cages.forEach(cg=>total(cg.c.map(id),cg.v));
  p.lk?.forEach(o=>o.c&&total(o.c.map(id),o.v));
  const pair=(a,ok)=>{if(v[a[0]]&&v[a[1]]&&!ok(v[a[0]],v[a[1]]))mark(a)};
  p.thermos.forEach(l=>{const ids=l.map(id);ids.forEach((i,x)=>ids.forEach((j,y)=>{if(y>x&&v[i]&&v[j]&&v[j]-v[i]<y-x){b.add(i);b.add(j)}}))});
  p.arrows.forEach(a=>{const bulb=a.b.map(id);if(!full(bulb))return;const t=+val(bulb).join('');
    a.l.forEach(l=>{const ids=l.map(id).filter(i=>!bulb.includes(i));const f=ids.filter(i=>v[i]),s=sum(f);
      if(full(ids)?s!==t:s+ids.length-f.length>t)mark([...bulb,...f])})});
  p.dots.forEach(([c,k,d])=>c.length===2&&pair(c.map(id),(x,y)=>k?Math.max(x,y)===d*Math.min(x,y):Math.abs(x-y)===d));
  p.xv?.forEach(([c,t])=>c.length===2&&(t==='X'||t==='V')&&pair(c.map(id),(x,y)=>x+y===(t==='X'?10:5)));
  p.odd?.forEach(c=>{const i=id(c);if(v[i]&&v[i]%2===0)b.add(i)});
  p.even?.forEach(c=>{const i=id(c);if(v[i]&&v[i]%2)b.add(i)});
  p.betweens.forEach(l=>{const ids=l.map(id),e=[ids[0],ids.at(-1)];if(!full(e))return;const lo=Math.min(...val(e)),hi=Math.max(...val(e));
    ids.slice(1,-1).forEach(i=>{if(v[i]&&(v[i]<=lo||v[i]>=hi))mark([i,...e])})});
  p.ren?.forEach(l=>{const f=l.map(id).filter(i=>v[i]);if(f.length&&Math.max(...val(f))-Math.min(...val(f))>=l.length)mark(f)});
  p.wh?.forEach(l=>l.map(id).forEach((i,x,ids)=>x&&pair([ids[x-1],i],(a,c)=>Math.abs(a-c)>=5)));
  p.pal?.forEach(l=>{const ids=l.map(id);ids.forEach((i,x)=>pair([i,ids[ids.length-1-x]],(a,c)=>a===c))});
  const g=p.glob||{};
  if(g.seq)p.plain.forEach(l=>{const f=l.map((c,x)=>[x,id(c)]).filter(([,i])=>v[i]);if(f.length<2)return;
    const [[x0,i0],[x1,i1]]=f,d=(v[i1]-v[i0])/(x1-x0);if(!Number.isInteger(d)||!d||f.some(([x,i])=>v[i]!==v[i0]+d*(x-x0)))mark(f.map(([,i])=>i))});
  if(g.rsum)p.plain.forEach(l=>{const seg=[];l.map(id).forEach((i,x,ids)=>{if(!x||reg[i]!==reg[ids[x-1]])seg.push([]);seg.at(-1).push(i)});
    const done=seg.filter(full);if(new Set(done.map(sum)).size>1)done.forEach(mark)});
  const near=(dr,dc,bad)=>{for(let i=0;i<n*n;i++){if(!v[i])continue;const r=i/n|0,c=i%n;
    for(const[x,y]of[[dr,dc],[dc,-dr],[-dr,-dc],[-dc,dr]]){const r2=r+x,c2=c+y,j=r2*n+c2;if(r2>=0&&c2>=0&&r2<n&&c2<n&&v[j]&&bad(v[i],v[j])){b.add(i);b.add(j)}}}};
  const same=(x,y)=>x===y;
  if(g.king)near(1,1,same);
  if(g.knight){near(1,2,same);near(2,1,same)}
  if(g.noncon)near(0,1,(x,y)=>Math.abs(x-y)===1);
  return b;
}
const wrongCount=()=>{const s=cur.p.solution;return s?st.v.filter((x,i)=>x&&s[i]&&x!==s[i]).length:0};
function autoSolve(){
  if(st.done||!complete()||conflicts().size||wrongCount())return;
  st.done=true;save();wonFlash=true;setTimeout(()=>{wonFlash=false},1200);
  if(navigator.vibrate)navigator.vibrate(30);
}
function check(){
  bad=conflicts();const w=wrongCount();draw();
  if(st.done)return setMsg();
  if(bad.size)return setMsg(`${plural(bad.size,'conflicting cell')} marked.`,'warn');
  if(w)return setMsg(`No conflicts, but ${w} ${w===1?'digit doesn’t':'digits don’t'} match the solution.`,'warn');
  setMsg(cur.p.solution?'Looks good so far.':'No conflicts so far. This puzzle has no solution to compare with.');
}
// selection by pointer drag
const sv=$('board');let drag=false,adding=true;
const cellAt=e=>{const b=sv.getBoundingClientRect(),n=cur.p.n,P=cur.p.pad??.05,x=Math.floor((e.clientX-b.left)/b.width*(n+2*P)-P),y=Math.floor((e.clientY-b.top)/b.height*(n+2*P)-P);return x>=0&&y>=0&&x<n&&y<n?y*n+x:null};
sv.addEventListener('pointerdown',e=>{if(!cur)return;const i=cellAt(e);if(i===null)return;drag=true;
  if(!(e.ctrlKey||e.metaKey||e.shiftKey)){if(sel.size===1&&sel.has(i)){sel.clear();drag=false;draw();return}sel.clear()}
  adding=!sel.has(i)||!(e.ctrlKey||e.metaKey);adding?sel.add(i):sel.delete(i);draw()});
sv.addEventListener('pointermove',e=>{if(!drag)return;const i=cellAt(e);if(i!==null&&sel.has(i)!==adding){adding?sel.add(i):sel.delete(i);draw()}});
addEventListener('pointerup',()=>drag=false);addEventListener('pointercancel',()=>drag=false);
addEventListener('keydown',e=>{if(e.target.tagName==='TEXTAREA'||!cur||$('pv').hidden)return;
  if(/^[1-9]$/.test(e.key)){apply(+e.key);e.preventDefault()}
  else if(e.key==='Backspace'||e.key==='Delete')key('del');
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){key(e.shiftKey?'redo':'undo');e.preventDefault()}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){key('redo');e.preventDefault()}
  else if(e.key===' '){const i=MODES.findIndex(m=>m[0]===mode);setMode(MODES[(i+1)%4][0]);e.preventDefault()}
  else if(e.key==='Escape'){sel.clear();draw()}
  else if(e.key.startsWith('Arrow')&&sel.size){const n=cur.p.n,last=[...sel].pop(),r=last/n|0,c=last%n,d={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];
    const j=((r+d[0]+n)%n)*n+(c+d[1]+n)%n;if(!e.shiftKey)sel.clear();sel.add(j);draw();e.preventDefault()}});
document.addEventListener('touchstart',()=>{},{passive:true});
renderModes();route();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
}
