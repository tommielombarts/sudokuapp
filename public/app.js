{
const SAMPLES={"classic":"https://f-puzzles.com/?load=N4IgzglgXgpiBcBOANCALhNAbO8QGEsBDMSAYwAIAKMIgWwAccBKEVIgVzQAsB7AJwTh6TOKgDm/CABMEAbTmgAbkSwdcAVgkQlMAHYI0/dQF9ky1eoQBmbboPwjp82eCuQKtbgDsd/YeMYV2CXFwBdZEUPS1wANj8HJyDQt3NorwQARgSA5wsMpBzHQPdPK3gtEHEdf2K8kLcIxVKYhBQqmsSStLLcAA4ipIbhntb4eI77XOTGyPzygcnaoZSG9PKJ6qm6mZH53FslrtMm/YQAFkHu1Jv1/qv60YLDreXrtd6sh6DTu4RfI7TPYtAoAJm+wKeGwhpxB0MBO0ht0+8HBCJWZ3gi1ex12sNWUNwl3R1z+8GyJLyZPaOKBBMxlVpiPxNw+Y2xnTprMJ/whPMKlJ+EXAvDUGF4DjkWlsl3ivgGKGy4LlyHB2RQ0uQlwG6uQAxlquQWhVAy0KF88Wyl3BBuVeqNyFsvkVyF82VsKHB2od8RQlodTsNA2t9t8l118VsmsuWnBA39zrCJiAA==","variant":"https://sudokupad.app/fpuzzlesN4IgzglgXgpiBcBOANCALhNAbO8QDUBDAJwkIDs0ACYmcgExmKrRjGoApyB7awmmISxUADgFcoUHAEoQqQmLQALbsQThCAWxE45IAOal6CANonQANyFjcAVlT6IFugjTEbAX2TAvP774D/IJ8AXWRzQL8oyJiwiOCYhIS46KTU9I8UxKiQKywbBHsDJxd4N080gKzKmujqjNqq8IaW2ObsjuDc61wUYudyV3cYTLCQAGsILBxiAGNCfVxzEFmYabBTEAAlAEYAYQAmPV29gGZjg7OQMbyCvB3bEF8VtawN+BNtgDY9r+OfgDsxwBv2BeyBNx66gOAAYnmNlExNNxNDBWGoPqAsBByGxTJ8tqc9jtjgAWQ7HWxXVBbKmk64hTLyYjEbgAd1MoFW602W0ufzG2Nx7zM235xyJQJp5IAHAymSBaOQAEYUTkgIV4j4EmXE466o403XnGmIPb0kKMsZspQQMAiJgirE4rWik5SsV7OU0omIeVjegQABmQaYdFW6u5b15VL+NKpEIVxEIGG4kdeIu2Zu9Wb2fqtHiAA==="};
const ADVENTURE=['1-which-way','2-auitw','3-snap-shot','4-ali','5-akau','6-auiac','7-collision','8-eoau','9-vi-x-vi-xv','10-btl','11-xventure','12-kaa','13-poau','14-caesium','15-sbsau'].map(s=>'https://sudokupad.app/adventure/'+s);
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
let lib=store.get('sp_lib',[]),cur=null,st=null,sel=new Set(),mode='digit',undo=[];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rc=s=>{const m=/R(\d+)C(\d+)/i.exec(s);return m?[m[1]-1,m[2]-1]:null};

// ---- decoding ----
const fpuz=d=>{const j=LZString.decompressFromBase64(decodeURIComponent(d));if(!j)throw Error('f-puzzles data did not decompress');return JSON.parse(j)};
const scl=d=>{const j=LZString.decompressFromBase64(decodeURIComponent(d));
  if(j){try{return {...JSON.parse(j),_scl:1}}catch{}}
  throw Error('SudokuPad native (scl) puzzle: its compact format is not supported yet')};
async function decode(link){
  link=link.trim(); if(!link)return null;
  if(/^[0-9.]{81}$/.test(link)){const g=[...Array(9)].map((_,r)=>[...Array(9)].map((_,c)=>{const v=+link[r*9+c]||0;return v?{value:v,given:true}:{}}));return {size:9,title:'Pasted grid',grid:g}}
  let m=/[?&]load=([^&\s]+)/.exec(link)||/sudokupad\.app\/(?:sudoku\/)?fpuzzles([^?\s#]+)/.exec(link);
  if(m)return fpuz(m[1]);
  m=/sudokupad\.app\/(?:sudoku\/)?scl([^?\s#]+)/.exec(link);
  if(m)return scl(m[1]);
  m=/sudokupad\.app\/(?:sudoku\/)?([^?\s#]+)/.exec(link);
  if(m){let r;try{r=await fetch('api/puzzle/'+m[1])}catch{throw Error('Short link: needs a connection to fetch from SudokuPad')}
    if(!r.ok)throw Error(`SudokuPad has no puzzle at ${m[1]}`);
    const t=(await r.text()).trim();
    if(t.startsWith('fpuz'))return fpuz(t.slice(4));
    if(t.startsWith('scl'))return scl(t.slice(3));
    throw Error(`Unknown data format for ${m[1]}`)}
  throw Error('Unrecognised link');
}
function norm(p){
  const n=p.size||(p.grid&&p.grid.length)||9;
  const given=[],reg=[];
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){const x=p.grid?.[r]?.[c]||{};given.push(x.given&&x.value?x.value:0);reg.push(x.region??null)}
  const box=n===9?[3,3]:n===6?[2,3]:n===4?[2,2]:[n,1];
  for(let i=0;i<n*n;i++)if(reg[i]===null){const r=i/n|0,c=i%n;reg[i]=(r/box[0]|0)*(n/box[1])+(c/box[1]|0)}
  const cells=a=>(a||[]).map(rc).filter(Boolean);
  const lines=(k)=>(p[k]||[]).flatMap(o=>(o.lines||[]).map(cells));
  const known=['size','title','author','ruleset','grid','solution','killercage','thermometer','arrow','renban','whispers','palindrome','betweenline','difference','ratio','xv','littlekillersum','odd','even','text','line','disabledlogic','truecandidatesoptions','_scl'];
  const lk=(p.littlekillersum||[]).map(o=>({at:rc(o.cell||''),dir:o.direction||'',v:o.value||''})).filter(o=>o.at);
  const texts=(p.text||[]).flatMap(o=>cells(o.cells).map(c=>[c,o.value||'',o.size||.5,/^#0{3}(0{3})?$/.test(o.fontC||'#000')?'currentColor':o.fontC]));
  const outside=[...lk.map(o=>o.at),...texts.map(t=>t[0])].some(([r,c])=>r<0||c<0||r>=n||c>=n);
  return {n,given,reg,title:p.title||'Untitled',author:p.author||'',rules:p.ruleset||'',pad:outside?1:.05,solution:p.solution&&p.solution.length===n*n?p.solution:null,
    cages:(p.killercage||[]).map(o=>({c:cells(o.cells),v:o.value||''})),
    thermos:lines('thermometer'),betweens:lines('betweenline'),arrows:(p.arrow||[]).map(o=>({b:cells(o.cells),l:(o.lines||[]).map(cells)})),
    lns:[...lines('renban').map(l=>[l,'#c77dff']),...lines('whispers').map(l=>[l,'#45c46b']),...lines('palindrome').map(l=>[l,'#9aa5b1']),...(p.line||[]).flatMap(o=>(o.lines||[]).map(l=>[cells(l),o.outlineC||'#9aa5b1',o.width]))],
    dots:[...(p.difference||[]).map(o=>[cells(o.cells),0]),...(p.ratio||[]).map(o=>[cells(o.cells),1])],
    xv:(p.xv||[]).map(o=>[cells(o.cells),o.value||'']),
    odd:cells((p.odd||[]).map(o=>o.cell)),even:cells((p.even||[]).map(o=>o.cell)),lk,texts,
    unsupported:Object.keys(p).filter(k=>!known.includes(k)&&p[k]&&(!Array.isArray(p[k])||p[k].length))};
}

// ---- library ----
lib.forEach(x=>{if(x.raw)x.p=norm(x.raw)});
async function add(links){
  const ok=[],bad=[],all=links.split(/\s+/).filter(Boolean);
  $('impmsg').textContent=`Importing ${all.length}…`;
  for(const l of all){
    try{const raw=await decode(l),p=norm(raw);const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);lib.push({id,src:l,raw,p,s:null,added:Date.now()});ok.push(p.title)}
    catch(e){bad.push(e.message)}
  }
  store.set('sp_lib',lib);renderList();
  $('impmsg').textContent=(ok.length?`Imported ${ok.length}. `:'')+(bad.length?`Failed ${bad.length}: ${bad.join('; ')}`:'');
  if(ok.length&&!cur)open(lib[lib.length-1].id);
}
function renderList(){
  $('list').innerHTML=lib.length?lib.map(x=>{const f=x.s?x.s.v.filter((v,i)=>v&&!x.p.given[i]).length:0,t=x.p.given.filter(v=>!v).length;
    return `<li><span>${esc(x.p.title)}<small>${x.s?.done?'Solved':f?`${f}/${t} filled`:'Not started'}${x.p.unsupported.length?' · some features not drawn':''}</small></span><button data-o="${x.id}">Open</button><button data-d="${x.id}" aria-label="Delete">✕</button></li>`}).join(''):'<li><span>Empty. Import links or add the samples.</span></li>';
}
$('list').onclick=e=>{const o=e.target.dataset.o,d=e.target.dataset.d;if(o)open(o);if(d){lib=lib.filter(x=>x.id!==d);if(cur?.id===d){cur=null;st=null;draw()}store.set('sp_lib',lib);renderList()}};
$('imp').onclick=()=>{add($('links').value);$('links').value=''};
$('samp').onclick=()=>add(SAMPLES.classic+'\n'+SAMPLES.variant);
$('adv').onclick=()=>{const have=new Set(lib.map(x=>x.src)),todo=ADVENTURE.filter(u=>!have.has(u));if(todo.length)add(todo.join('\n'));else $('impmsg').textContent='All Sudoku Adventure puzzles are already in your library.'};

function open(id){
  cur=lib.find(x=>x.id===id);const N=cur.p.n*cur.p.n;
  st=cur.s||{v:cur.p.given.slice(),cr:Array(N).fill(''),ce:Array(N).fill(''),co:Array(N).fill(0),t:0};
  sel=new Set();undo=[];$('ttl').textContent=cur.p.title;
  $('msg').innerHTML=cur.p.unsupported.length?`<span class="warn">Not drawn yet: ${esc(cur.p.unsupported.join(', '))}</span>`:'';
  $('rules').hidden=!cur.p.rules;$('rulestxt').textContent=cur.p.rules||'';
  const P=cur.p.pad??.05;$('board').setAttribute('viewBox',`${-P} ${-P} ${cur.p.n+2*P} ${cur.p.n+2*P}`);draw();
}
const save=()=>{cur.s=st;store.set('sp_lib',lib);renderList()};

// ---- drawing ----
const COLS=['','#ff9a9a','#ffd27a','#fff27a','#9be89b','#8fd3ff','#c8a8ff','#ffb3e6','#bdbdbd','#555'];
function draw(){
  const sv=$('board');if(!cur){sv.innerHTML='';return}
  const {n,given,reg,cages,thermos,arrows,lns,dots,betweens=[],xv=[],odd=[],even=[],lk=[],texts=[]}=cur.p,ctr=([r,c])=>`${c+.5},${r+.5}`;let h='';
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n;
    if(st.co[i])h+=`<rect x="${c}" y="${r}" width="1" height="1" fill="${COLS[st.co[i]]}" opacity=".6"/>`;
    if(sel.has(i))h+=`<rect x="${c}" y="${r}" width="1" height="1" style="fill:var(--sel)" opacity=".8"/>`}
  odd.forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".38" fill="#9aa5b1" opacity=".45"/>`);
  even.forEach(([r,c])=>h+=`<rect x="${c+.14}" y="${r+.14}" width=".72" height=".72" fill="#9aa5b1" opacity=".45"/>`);
  betweens.forEach(l=>{h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#9aa5b1" stroke-width=".06"/>`;[l[0],l[l.length-1]].forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#9aa5b1" stroke-width=".05"/>`)});
  thermos.forEach(l=>{h+=`<circle cx="${l[0][1]+.5}" cy="${l[0][0]+.5}" r=".36" fill="#b8c2cc"/><polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#b8c2cc" stroke-width=".26" stroke-linecap="round" stroke-linejoin="round"/>`});
  lns.forEach(([l,col,w])=>h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="${esc(col)}" stroke-width="${+w||.14}" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>`);
  arrows.forEach(a=>{a.b.forEach(([r,c])=>h+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#8a96a3" stroke-width=".05"/>`);
    a.l.forEach(l=>{if(l.length<2)return;const [r1,c1]=l[l.length-2],[r2,c2]=l[l.length-1],ang=Math.atan2(r2-r1,c2-c1),x=c2+.5,y=r2+.5,k=.22;
      h+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#8a96a3" stroke-width=".05"/><polyline points="${x-k*Math.cos(ang-.6)},${y-k*Math.sin(ang-.6)} ${x},${y} ${x-k*Math.cos(ang+.6)},${y-k*Math.sin(ang+.6)}" fill="none" stroke="#8a96a3" stroke-width=".05"/>`})});
  cages.forEach(({c:cs,v})=>{const S=new Set(cs.map(([r,c])=>r*n+c)),d=.1;
    cs.forEach(([r,c])=>{const has=(a,b)=>S.has(a*n+b)&&a>=0&&b>=0&&a<n&&b<n;
      if(!has(r-1,c))h+=`<line x1="${c+(has(r,c-1)?0:d)}" y1="${r+d}" x2="${c+1-(has(r,c+1)?0:d)}" y2="${r+d}"/>`;
      if(!has(r+1,c))h+=`<line x1="${c+(has(r,c-1)?0:d)}" y1="${r+1-d}" x2="${c+1-(has(r,c+1)?0:d)}" y2="${r+1-d}"/>`;
      if(!has(r,c-1))h+=`<line x1="${c+d}" y1="${r+(has(r-1,c)?0:d)}" x2="${c+d}" y2="${r+1-(has(r+1,c)?0:d)}"/>`;
      if(!has(r,c+1))h+=`<line x1="${c+1-d}" y1="${r+(has(r-1,c)?0:d)}" x2="${c+1-d}" y2="${r+1-(has(r+1,c)?0:d)}"/>`});
    if(v!==''){const [r,c]=cs.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0];h+=`<rect x="${c+.04}" y="${r+.04}" width=".3" height=".24" style="fill:var(--bg)"/><text x="${c+.07}" y="${r+.24}" font-size=".2" fill="currentColor">${esc(v)}</text>`}});
  h=h.replace(/<line /g,'<line stroke="currentColor" stroke-width=".025" stroke-dasharray=".08 .06" ');
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n;
    if(c<n-1)h+=`<line x1="${c+1}" y1="${r}" x2="${c+1}" y2="${r+1}" stroke="currentColor" stroke-width="${reg[i]!==reg[i+1]?.06:.015}"/>`;
    if(r<n-1)h+=`<line x1="${c}" y1="${r+1}" x2="${c+1}" y2="${r+1}" stroke="currentColor" stroke-width="${reg[i]!==reg[i+n]?.06:.015}"/>`}
  h+=`<rect x="0" y="0" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width=".08"/>`;
  dots.forEach(([cs,black])=>{if(cs.length<2)return;const x=(cs[0][1]+cs[1][1])/2+.5,y=(cs[0][0]+cs[1][0])/2+.5;h+=`<circle cx="${x}" cy="${y}" r=".13" style="fill:${black?'currentColor':'var(--bg)'}" stroke="currentColor" stroke-width=".03"/>`});
  xv.forEach(([cs,v])=>{if(cs.length<2)return;const x=(cs[0][1]+cs[1][1])/2+.5,y=(cs[0][0]+cs[1][0])/2+.5;h+=`<rect x="${x-.16}" y="${y-.17}" width=".32" height=".34" style="fill:var(--bg)"/><text x="${x}" y="${y+.13}" font-size=".36" font-weight="600" text-anchor="middle" fill="currentColor">${esc(v)}</text>`});
  lk.forEach(({at:[r,c],dir,v})=>{const dx=dir.includes('L')?-1:dir.includes('R')?1:0,dy=dir.includes('U')?-1:dir.includes('D')?1:0,x=c+.5,y=r+.5,x2=x+.46*dx,y2=y+.46*dy,a=Math.atan2(dy,dx),k=.12;
    h+=`<text x="${x-.08*dx}" y="${y+.12-.08*dy}" font-size=".34" text-anchor="middle" fill="currentColor">${esc(v)}</text><polyline points="${x+.28*dx},${y+.28*dy} ${x2},${y2}" fill="none" stroke="currentColor" stroke-width=".03"/><polyline points="${x2-k*Math.cos(a-.6)},${y2-k*Math.sin(a-.6)} ${x2},${y2} ${x2-k*Math.cos(a+.6)},${y2-k*Math.sin(a+.6)}" fill="none" stroke="currentColor" stroke-width=".03"/>`});
  texts.forEach(([[r,c],v,sz,col])=>h+=`<text x="${c+.5}" y="${r+.5+sz*.3}" font-size="${sz*.8}" text-anchor="middle" fill="${esc(col)}">${esc(v)}</text>`);
  const pos=[[.18,.26],[.82,.26],[.18,.9],[.82,.9],[.5,.26],[.5,.9],[.18,.58],[.82,.58],[.5,.58]];
  for(let i=0;i<n*n;i++){const r=i/n|0,c=i%n,v=st.v[i];
    if(v)h+=`<text x="${c+.5}" y="${r+.72}" font-size=".62" text-anchor="middle" fill="${given[i]?'currentColor':'#1f7ae0'}" font-weight="${given[i]?600:400}">${v}</text>`;
    else{ [...st.cr[i]].forEach((d,k)=>h+=`<text x="${c+pos[k][0]}" y="${r+pos[k][1]-.04}" font-size=".22" text-anchor="middle" fill="#1f7ae0">${d}</text>`);
      if(st.ce[i])h+=`<text x="${c+.5}" y="${r+.57}" font-size="${st.ce[i].length>4?.17:.24}" text-anchor="middle" fill="#1f7ae0">${st.ce[i]}</text>`}}
  sv.innerHTML=h;
}

// ---- input ----
const MODES=[['digit','Digit'],['corner','Corner'],['centre','Centre'],['colour','Colour']];
function renderModes(){$('modes').innerHTML=MODES.map(([k,l])=>`<button data-m="${k}" class="${mode===k?'on':''}">${l}</button>`).join('')}
$('modes').onclick=e=>{if(e.target.dataset.m){mode=e.target.dataset.m;renderModes()}};
$('pad').innerHTML=[1,2,3,4,5,6,7,8,9].map(d=>`<button data-k="${d}">${d}</button>`).join('')+'<button data-k="del">⌫</button><button data-k="undo">Undo</button><button data-k="check">Check</button><button data-k="restart">Reset</button><button data-k="clr">Desel.</button>';
$('pad').onclick=e=>{const k=e.target.dataset.k;if(k)key(k)};
function apply(d){
  if(!cur||!sel.size)return;const N=cur.p.given;undo.push(JSON.stringify(st));
  const cells=[...sel].filter(i=>!N[i]);
  if(mode==='digit'){const all=cells.every(i=>st.v[i]===d);cells.forEach(i=>st.v[i]=all?0:d)}
  else if(mode==='colour'){const all=[...sel].every(i=>st.co[i]===d);[...sel].forEach(i=>st.co[i]=all?0:d)}
  else{const f=mode==='corner'?'cr':'ce',emp=cells.filter(i=>!st.v[i]),all=emp.every(i=>st[f][i].includes(d));
    emp.forEach(i=>{let s=st[f][i].replace(String(d),'');if(!all)s=[...s+d].sort().join('');st[f][i]=s})}
  save();draw();
}
function key(k){
  if(!cur)return;
  if(/^[1-9]$/.test(k))return apply(+k);
  if(k==='del'){undo.push(JSON.stringify(st));sel.forEach(i=>{if(cur.p.given[i])return;if(st.v[i])st.v[i]=0;else{st.cr[i]='';st.ce[i]='';st.co[i]=0}});save();draw()}
  if(k==='undo'&&undo.length){st=JSON.parse(undo.pop());save();draw()}
  if(k==='clr'){sel.clear();draw()}
  if(k==='restart'){undo.push(JSON.stringify(st));const N=st.v.length;st={v:cur.p.given.slice(),cr:Array(N).fill(''),ce:Array(N).fill(''),co:Array(N).fill(0)};save();draw()}
  if(k==='check')check();
}
function check(){
  const {n,reg,solution,cages}=cur.p,v=st.v,bad=new Set();
  const groups=[];for(let r=0;r<n;r++){groups.push([...Array(n)].map((_,c)=>r*n+c));groups.push([...Array(n)].map((_,c)=>c*n+r))}
  const R={};reg.forEach((g,i)=>(R[g]=R[g]||[]).push(i));groups.push(...Object.values(R));
  cages.forEach(cg=>groups.push(cg.c.map(([r,c])=>r*n+c)));
  groups.forEach(g=>{const seen={};g.forEach(i=>{if(!v[i])return;if(seen[v[i]]!==undefined){bad.add(i);bad.add(seen[v[i]])}seen[v[i]]=i})});
  cages.forEach(cg=>{const ids=cg.c.map(([r,c])=>r*n+c);if(cg.v!==''&&ids.every(i=>v[i])&&ids.reduce((s,i)=>s+v[i],0)!=cg.v)ids.forEach(i=>bad.add(i))});
  const full=v.every(Boolean);let wrong=0;if(solution)v.forEach((x,i)=>{if(x&&x!==solution[i])wrong++});
  sel=bad;draw();
  const m=bad.size?`${bad.size} conflicting cells highlighted.`:full?(solution?(wrong?`${wrong} wrong digits.`:'Solved!'):'Complete, no rule conflicts found (no solution in link to compare).'):solution&&wrong?`No conflicts, but ${wrong} digits don't match the solution.`:'No conflicts so far.';
  $('msg').textContent=m;if(full&&!bad.size&&!wrong){st.done=true;save()}
}
// selection by pointer drag
const sv=$('board');let drag=false,adding=true;
const cellAt=e=>{const b=sv.getBoundingClientRect(),n=cur.p.n,P=cur.p.pad??.05,x=Math.floor((e.clientX-b.left)/b.width*(n+2*P)-P),y=Math.floor((e.clientY-b.top)/b.height*(n+2*P)-P);return x>=0&&y>=0&&x<n&&y<n?y*n+x:null};
sv.addEventListener('pointerdown',e=>{if(!cur)return;const i=cellAt(e);if(i===null)return;drag=true;sv.setPointerCapture(e.pointerId);
  if(!(e.ctrlKey||e.metaKey||e.shiftKey)){if(sel.size===1&&sel.has(i)){sel.clear();drag=false;draw();return}sel.clear()}
  adding=!sel.has(i)||!(e.ctrlKey||e.metaKey);adding?sel.add(i):sel.delete(i);draw()});
sv.addEventListener('pointermove',e=>{if(!drag)return;const i=cellAt(e);if(i!==null&&sel.has(i)!==adding){adding?sel.add(i):sel.delete(i);draw()}});
addEventListener('pointerup',()=>drag=false);
addEventListener('keydown',e=>{if(e.target.tagName==='TEXTAREA'||!cur)return;
  if(/^[1-9]$/.test(e.key)){apply(+e.key);e.preventDefault()}
  else if(e.key==='Backspace'||e.key==='Delete')key('del');
  else if((e.ctrlKey||e.metaKey)&&e.key==='z'){key('undo');e.preventDefault()}
  else if(e.key===' '){const i=MODES.findIndex(m=>m[0]===mode);mode=MODES[(i+1)%4][0];renderModes();e.preventDefault()}
  else if(e.key.startsWith('Arrow')&&sel.size){const n=cur.p.n,last=[...sel].pop(),r=last/n|0,c=last%n,d={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];
    const j=((r+d[0]+n)%n)*n+(c+d[1]+n)%n;if(!e.shiftKey)sel.clear();sel.add(j);draw();e.preventDefault()}});
renderModes();renderList();if(lib.length)open(lib[lib.length-1].id);else draw();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
}
