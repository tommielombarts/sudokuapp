{
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rc=s=>{const m=/R(-?\d+)C(-?\d+)/i.exec(s);return m?[m[1]-1,m[2]-1]:null};
const plural=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
const clockText=t=>{t=t|0;const h=t/3600|0,m=(t/60|0)%60,s=t%60,p=x=>String(x).padStart(2,'0');return h?`${h}:${p(m)}:${p(s)}`:`${p(m)}:${p(s)}`};
let settings=store.get('sp_settings',{}),editing=false,lib=[],cur=null,st=null,sel=new Set(),bad=new Set(),mode='digit',hist={},filters=new Set(),levels=new Set(),wonFlash=false,pushed=false;

// ---- decoding ----
const lzj=d=>{const j=LZString.decompressFromBase64(decodeURIComponent(d));if(!j)throw Error('Puzzle data did not decompress');return j};
const fpuz=d=>JSON.parse(lzj(d));
// SudokuPad's packed scl JSON: unquoted keys, single quotes, short key names and colours without '#'.
const SCLKEYS={c:'color',ca:'cages',ct:'center',c1:'borderColor',c2:'backgroundColor',ce:'cells',cs:'cellSize',a:'arrows',o:'overlays',u:'underlays',w:'width',h:'height',v:'value',vd:'videos',l:'lines',r:'rounded',re:'regions',fs:'fontSize',th:'thickness',hl:'headLength',wp:'wayPoints',t:'title',te:'text',d:'duration',d2:'d'};
function sclJson(s){
  try{return JSON.parse(s)}catch{}
  if(!s.includes('"'))s=s.replace(/\\'/g,'’').replace(/'/g,'"').replace(/’/g,"'");
  const strs=[];s=s.replace(/"(?:[^"\\]|\\.)*"/g,m=>(strs.push(m),`"\u0000${strs.length-1}"`));
  s=s.replace(/([,{[])([a-zA-Z0-9]+):/g,'$1"$2":').replace(/([,[])(?=[,\]])/g,'$1{}')
    .replace(/:f(?=[,}\]])/g,':false').replace(/:t(?=[,}\]])/g,':true').replace(/:#0(?=[,}\]])/g,':"#000000"').replace(/:#F(?=[,}\]])/g,':"#FFFFFF"')
    .replace(/:([0-9a-fA-F]{6})(?=[,}\]])/g,':"#$1"').replace(/"\u0000(\d+)"/g,(_,i)=>strs[i]);
  const fix=o=>{if(Array.isArray(o))return o.map(fix);if(o&&typeof o==='object'){const r={};for(const k in o)r[SCLKEYS[k]||k]=fix(o[k]);return r}return typeof o==='string'&&/^[0-9a-fA-F]{6}$/.test(o)?'#'+o:o};
  return fix(JSON.parse(s));
}
const scl=d=>({...sclJson(lzj(d)),_scl:1});
// A puzzle is stored as its data string: fpuz<lz>, scl<lz>, or json<raw JSON> for grids typed in by digits.
async function decode(link){
  if(/^[0-9.]{81}$/.test(link)){const g=[...Array(9)].map((_,r)=>[...Array(9)].map((_,c)=>{const v=+link[r*9+c]||0;return v?{value:v,given:true}:{}}));return 'json'+JSON.stringify({size:9,title:'Pasted grid',grid:g})}
  let m=/[?&]load=([^&\s]+)/.exec(link)||/sudokupad\.app\/(?:sudoku\/)?fpuzzles([^?\s#]+)/.exec(link);
  if(m)return 'fpuz'+m[1];
  m=/sudokupad\.app\/(?:sudoku\/)?(?:scl|ctc)([^?\s#]+)/.exec(link);
  if(m)return 'scl'+m[1];
  m=/sudokupad\.app\/(?:sudoku\/)?([^?\s#]+)/.exec(link);
  if(m){let r;try{r=await fetch('api/puzzle/'+m[1])}catch{const e=Error(navigator.onLine?'Could not reach SudokuPad':'You’re offline: short links need a connection');e.offline=true;throw e}
    if(r.status===404)throw Error(`SudokuPad has no puzzle at ${m[1]}`);
    if(!r.ok)throw Error(`SudokuPad did not answer for ${m[1]}`);
    const t=(await r.text()).trim();
    if(/^(fpuz|scl)/.test(t))return t;
    throw Error(`Unknown data format for ${m[1]}`)}
  const host=/^https?:\/\/([^/\s]+)/.exec(link)?.[1];
  if(/(^|\.)(tinyurl\.com|bit\.ly|t\.co|tiny\.cc|is\.gd|shorturl\.at|rb\.gy)$/i.test(host||''))throw Error(`shortened ${host} links can’t be added`);
  throw Error(host?`${host} is not a SudokuPad or f-puzzles link`:'not a link or 81-digit grid');
}
const rawOf=d=>d.startsWith('fpuz')?fpuz(d.slice(4)):d.startsWith('scl')?scl(d.slice(3)):JSON.parse(d.slice(4));

// ---- puzzle model ----
// Both formats become {R,C,given,play,reg,groups,chk,u,o,vb,labels,...}: groups never repeat a digit, chk holds the variant checks by type,
// u and o are the static SVG drawn under and over the grid lines.
const KEYF={killercage:'Killer',thermometer:'Thermo',arrow:'Arrow',renban:'Renban',palindrome:'Palindrome',betweenline:'Between lines',difference:'Kropki',ratio:'Kropki',xv:'XV',littlekillersum:'Little killer',odd:'Odd/even',even:'Odd/even',antiking:'Anti-king',antiknight:'Anti-knight',nonconsecutive:'Nonconsecutive',regionsumline:'Region sum',entropicline:'Entropic',sandwichsum:'Sandwich',xsum:'X-sums',quadruple:'Quadruple','diagonal+':'Diagonal','diagonal-':'Diagonal',extraregion:'Extra region',clone:'Clone',modularline:'Modular'};
const RULEF=[[/killer/i,'Killer'],[/thermo/i,'Thermo'],[/\barrows?\b/i,'Arrow'],[/kropki|white dot|black dot/i,'Kropki'],[/renban/i,'Renban'],[/\bXV\b|\bX and V\b/,'XV'],[/little killer/i,'Little killer'],[/between line/i,'Between lines'],[/palindrom/i,'Palindrome'],[/\bodd\b[^.]*\beven\b|\beven\b[^.]*\bodd\b/i,'Odd/even'],[/parity/i,'Parity'],
  [/region sum/i,'Region sum'],[/sequence line/i,'Sequence lines'],[/\boutside\b/i,'Outside'],[/sandwich/i,'Sandwich'],[/skyscraper/i,'Skyscraper'],[/entropic/i,'Entropic'],[/zipper/i,'Zipper'],[/nabner/i,'Nabner'],[/modular/i,'Modular'],[/x-?sums?\b/i,'X-sums'],[/quadruple/i,'Quadruple'],
  [/anti-?king/i,'Anti-king'],[/anti-?knight/i,'Anti-knight'],[/nonconsecutive|non-consecutive/i,'Nonconsecutive'],[/irregular/i,'Irregular']];
const NEED=[[/\bfog\b/i,'fog of war'],[/schr(ö|o)dinger/i,'two digits in one cell'],[/chaos construction|divide the grid into/i,'drawing regions'],[/\bdraw\b[^.]{0,60}\b(loops?|paths?|snakes?|lines?|regions?|walls?|fences?)\b/i,'drawing lines'],[/\bshade (some|each|one|a|an|the|every|\d+)\b/i,'shading cells']];
const NOROWCOL=/(sudoku )?rules (do not|don['’]t) apply|somedoku|suguru|(may|can) repeat in (rows|columns)/i,NOREG=/latin square|chaos construction|divide the grid into/i;
// The cell and its neighbours, the area a correct digit clears of fog.
const near=(i,R,C)=>{const r=i/C|0,c=i%C,a=[];for(let y=r-1;y<=r+1;y++)for(let x=c-1;x<=c+1;x++)if(y>=0&&x>=0&&y<R&&x<C)a.push(y*C+x);return a};
const META=/^\s*(title|author|rules|solution|msgcorrect|msgincorrect|msgpartial)\s*:\s*([\s\S]*)$/i;
// ---- whisper lines ----
// The rules say how far neighbouring digits on a whisper line are apart; the data often holds only a coloured line. A rule is
// {name, max: at most instead of at least, k, colour, all: every line in the grid}.
const HUE={red:[340,15],orange:[12,48],gold:[35,60],yellow:[45,72],green:[70,165],teal:[155,200],turquoise:[155,200],cyan:[170,200],blue:[185,255],purple:[255,320],pink:[290,350]};
const HUES=new RegExp(`\\b(${Object.keys(HUE).join('|')}|gr[ae]y|black)\\b`,'gi'),WNAME=/\b(german|dutch|chinese)\s+whisper/gi,NUMW={one:1,two:2,three:3,four:4,five:5,six:6};
const WGAP=/adjacent digits\b[^.\n]{0,90}?(?:(at least|at most|no more than)\s+(\d|one|two|three|four|five|six)\b|\bby\s+(\d)\s+or\s+(more|less|fewer)|\bof\s+(\d)\s+or\s+(more|less|fewer))/gi;
function whisperRules(t){
  const out=[];let from=0;
  for(const m of t.matchAll(WGAP)){
    // The rule's own paragraph up to the number, with the paragraph before it when that is only a heading.
    let a=Math.max(from,t.lastIndexOf('\n',m.index)+1);if(a>from&&!/\blines?\b|whisper/i.test(t.slice(a,m.index)))a=Math.max(from,t.lastIndexOf('\n',a-2)+1);
    const end=m.index+m[0].length,s=t.slice(a,end),w=(m[2]||m[3]||m[5]).toLowerCase();from=end;
    out.push({name:[...s.matchAll(WNAME)].at(-1)?.[1].toLowerCase(),word:/whisper/i.test(s),max:/most|no more|less|fewer/i.test(m[1]||m[4]||m[6]),k:NUMW[w]||+w,
      colour:/\blines?\b/i.test(s)?[...s.matchAll(HUES)].at(-1)?.[1].toLowerCase().replace('gray','grey'):undefined,all:/\ball lines\b|\blines (in|on) the grid\b/i.test(s)})}
  return out;
}
function hasColour(hex,name){
  let h=/^#([0-9a-f]{3,8})$/i.exec(hex||'')?.[1];if(!h)return false;if(h.length<6)h=[...h].map(x=>x+x).join('');
  const [r,g,b]=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)),mx=Math.max(r,g,b),d=mx-Math.min(r,g,b);
  if(name==='black')return mx<60;if(name==='white')return d<30&&mx>=240;if(name==='grey')return d<30&&mx>=60&&mx<240;if(d<30)return false;
  const u=((mx===r?(g-b)/d:mx===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360,[lo,hi]=HUE[name];return lo<hi?u>=lo&&u<=hi:u>=lo||u<=hi;
}
const apart=(a,b,w)=>w.max?Math.abs(a-b)<=w.k:Math.abs(a-b)>=w.k;
// Cells along a drawn line, given as [row, column] points in cell units; null when it doesn't run from centre to centre.
function lineCells(P,R,C){
  const out=[];for(const [y,x] of P){const r=Math.floor(y),c=Math.floor(x);if(!(r>=0&&c>=0&&r<R&&c<C)||Math.hypot(y-r-.5,x-c-.5)>.3)return null;
    if(!out.length){out.push([r,c]);continue}
    const [r0,c0]=out.at(-1),dr=r-r0,dc=c-c0,n=Math.max(Math.abs(dr),Math.abs(dc));if(dr&&dc&&Math.abs(dr)!==Math.abs(dc))return null;
    for(let k=1;k<=n;k++)out.push([r0+dr/n*k,c0+dc/n*k])}
  return out.length>1?out.map(([r,c])=>r*C+c):null;
}
// Adds the whisper checks and tags. own: lines the data itself calls whispers; drawn: [{c: cells, colour}], which count only when
// the rules name their colour (or all lines) and the solution fits the rule on every one of them.
function whispers(p,rules,feats,own,drawn){
  const W=whisperRules(rules),sol=p.solution,fits=(c,w)=>c.every((i,x)=>!x||!sol?.[i]||!sol[c[x-1]]||apart(sol[i]%10,sol[c[x-1]]%10,w));
  const N=sol?Math.max(...sol.map(x=>x%10)):Math.min(p.C,9),kind=w=>w.max?w.k===2&&'Chinese':w.k===Math.ceil(N/2)?'German':w.k===Math.ceil(N/2)-1&&'Dutch',L=p.chk.whisper=[];
  const main=W.find(w=>w.word)||W[0]||{k:Math.ceil(N/2)};own.forEach(c=>L.push({c,w:W.find(w=>w.word&&sol&&fits(c,w))||main}));
  let tagged=false;const tag=(name,w)=>{const n=name?name[0].toUpperCase()+name.slice(1):w&&kind(w);feats.add(n?n+' whispers':'Whispers');tagged=true};
  for(const w of W){
    const ls=drawn.filter(l=>w.colour?hasColour(l.colour,w.colour):w.all&&!hasColour(l.colour,'white'));
    const on=sol&&ls.length>0&&ls.every(l=>fits(l.c,w));if(on)ls.forEach(l=>L.push({c:l.c,w}));
    if(w.word||on)tag(w.name,w)}
  for(const m of rules.matchAll(WNAME))tag(m[1].toLowerCase());
  if(!tagged&&(own.length||/whisper/i.test(rules)))tag('',own.length&&main);
}
function finish(p,rules,feats,need){
  rules=rules.normalize('NFKC');
  RULEF.forEach(([re,l])=>re.test(rules)&&feats.add(l));
  // Fog is playable when the puzzle carries fog data and a solution to tell correct digits by.
  const fogOk=p.fog&&p.solution;if(p.fog)feats.add('Fog');
  // Shading and drawn regions only help reach the digits, so with a solution to check against they are done with colours.
  const COLOUR={'drawing regions':['Regions','Mark the regions with colours.'],'shading cells':['Shading','Shade cells with colours.']};p.tip='';
  for(const [re,l] of NEED){if(!re.test(rules)||fogOk&&l==='fog of war')continue;
    if(COLOUR[l]&&p.solution){feats.add(COLOUR[l][0]);p.tip=p.tip||COLOUR[l][1];continue}
    if(!need)need=l}
  if(!need&&p.fog&&!p.solution)need='fog of war';
  let r0=1e9,r1=-1,c0=1e9,c1=-1;const hasReg=p.reg.some(g=>g!=null);p.play.forEach((x,i)=>{if(!(hasReg?p.reg[i]!=null:x))return;const r=i/p.C|0,c=i%p.C;r0=Math.min(r0,r);r1=Math.max(r1,r);c0=Math.min(c0,c);c1=Math.max(c1,c)});
  const sz=`${r1-r0+1}×${c1-c0+1}`;
  const G={};p.reg.forEach((g,i)=>{if(g==null)return;const r=i/p.C|0,c=i%p.C,x=G[g]=G[g]||{n:0,r0:r,r1:r,c0:c,c1:c};x.n++;x.r0=Math.min(x.r0,r);x.r1=Math.max(x.r1,r);x.c0=Math.min(x.c0,c);x.c1=Math.max(x.c1,c)});
  if(Object.values(G).some(x=>x.n!==(x.r1-x.r0+1)*(x.c1-x.c0+1)))feats.add('Irregular');
  if(p.zero)feats.add('Digit 0');
  if(need)feats.add('Needs SudokuPad');
  p.rules=rules;p.need=need||'';p.feats=[sz,...[...feats].filter(f=>!/×/.test(f))];
  return p;
}
const solArr=(a,N)=>{if(!a||a.length!==N)return {sol:null};const s=[...a].map(x=>String(x));
  const sol=s.map(x=>/^[1-9]$/.test(x)?+x:x==='0'?10:0);return {sol:sol.some(Boolean)?sol:null,opt:s.includes('?')?s.map(x=>x==='?'):null,zero:s.includes('0'),letters:s.some(x=>/^[a-z]$/i.test(x))}};
function norm(p){
  const n=p.size||(p.grid&&p.grid.length)||9,N=n*n,C=n;
  const given=[],reg=[];
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){const x=p.grid?.[r]?.[c]||{};given.push(x.given&&x.value?+x.value:0);reg.push(x.region??null)}
  const box=n===9?[3,3]:n===6?[2,3]:n===4?[2,2]:n===8?[2,4]:[n,1];
  for(let i=0;i<N;i++)if(reg[i]===null){const r=i/n|0,c=i%n;reg[i]=(r/box[0]|0)*(n/box[1])+(c/box[1]|0)}
  const cells=a=>(a||[]).map(rc).filter(Boolean),inG=([r,c])=>r>=0&&c>=0&&r<n&&c<n,id=([r,c])=>r*n+c,ids=a=>cells(a).filter(inG).map(id);
  const lines=k=>(p[k]||[]).flatMap(o=>(o.lines||[]).map(cells));
  const meta={};const gcages=(p.cage||[]).filter(o=>{const m=META.exec(String(o.value??''));if(m){meta[m[1].toLowerCase()]=m[2];return false}return true});
  const known=['size','title','author','ruleset','grid','solution','killercage','thermometer','arrow','renban','whispers','palindrome','betweenline','difference','ratio','xv','littlekillersum','odd','even','text','line','antiking','antiknight','nonconsecutive','disabledlogic','truecandidatesoptions','_scl',
    'cage','circle','rectangle','diagonal+','diagonal-','quadruple','sandwichsum','xsum','regionsumline','entropicline','modularline','doublearrow','extraregion','clone','negative','disjointgroups','successMessage','foglight','fogofwar'];
  const lk=(p.littlekillersum||[]).map(o=>({at:rc(o.cell||''),dir:o.direction||'',v:o.value||'',c:cells(o.cells)})).filter(o=>o.at);
  const outs=[...(p.sandwichsum||[]),...(p.xsum||[])].map(o=>[rc(o.cell||''),o.value||'']).filter(o=>o[0]);
  const texts=(p.text||[]).flatMap(o=>cells(o.cells).map(c=>[c,o.value||'',o.size||.5,o.fontC||'#000']));
  const outside=[...lk.map(o=>o.at),...outs.map(o=>o[0]),...texts.map(t=>t[0])].some(c=>!inG(c));
  const rules=p.ruleset||meta.rules||'';
  const feats=new Set();
  for(const k in KEYF)if(p[k]===true||p[k]?.length)feats.add(KEYF[k]);
  const S=solArr(p.solution||(meta.solution&&[...meta.solution.replace(/\s/g,'')]),N);
  const cages=(p.killercage||[]).map(o=>({c:cells(o.cells),v:o.value||''}));
  const rows=[...Array(n)].map((_,r)=>[...Array(n)].map((_,c)=>r*n+c)),cols=rows.map((_,c)=>rows.map((_,r)=>r*n+c));
  const R={};reg.forEach((g,i)=>(R[g]=R[g]||[]).push(i));
  const rulesN=rules.normalize('NFKC'),plain=(p.line||[]).flatMap(o=>(o.lines||[]).map(cells));
  const L=k=>lines(k).map(l=>l.filter(inG).map(id));
  const chk={
    killer:cages.map(o=>({c:o.c.filter(inG).map(id),v:o.v})),lk:lk.map(o=>({c:o.c.filter(inG).map(id),v:o.v})),
    thermo:L('thermometer'),arrow:(p.arrow||[]).map(o=>({b:ids(o.cells),l:(o.lines||[]).map(l=>ids(l))})),
    kropki:[...(p.difference||[]).map(o=>[...ids(o.cells),0,+o.value||1]),...(p.ratio||[]).map(o=>[...ids(o.cells),1,+o.value||2])].filter(a=>a.length===4),
    xv:(p.xv||[]).map(o=>[...ids(o.cells),o.value||'']).filter(a=>a.length===3&&/^[XV]$/.test(a[2])),
    odd:ids((p.odd||[]).map(o=>o.cell)),even:ids((p.even||[]).map(o=>o.cell)),between:L('betweenline'),
    renban:L('renban'),pal:L('palindrome'),
    seq:/sequence line/i.test(rulesN)?plain.map(l=>l.filter(inG).map(id)):[],
    rsum:[...L('regionsumline'),...(/region sum/i.test(rulesN)?plain.map(l=>l.filter(inG).map(id)):[])],
    king:!!p.antiking||/anti-?king/i.test(rulesN),knight:!!p.antiknight||/anti-?knight/i.test(rulesN),noncon:!!p.nonconsecutive,
    diag:[p['diagonal+']&&rows.map((_,r)=>(n-1-r)*n+r),p['diagonal-']&&rows.map((_,r)=>r*n+r)].filter(Boolean),
    extra:(p.extraregion||[]).map(o=>ids(o.cells))};
  const P=outside?1:.05;
  const q={fmt:'fpuz',R:n,C,n,given,reg,play:Array(N).fill(true),title:p.title||meta.title||'Untitled',author:p.author||meta.author||'',
    vb:[-P,-P,n+2*P,n+2*P],solution:S.sol,cages,chk,
    sums:[...cages,...gcages.map(o=>({c:cells(o.cells),v:o.value}))].filter(o=>/^\d+$/.test(String(o.v??''))).map(o=>({c:o.c.filter(inG).map(id),v:+o.v})),
    groups:[...(NOROWCOL.test(rulesN)?[]:[...rows,...cols]),...(NOREG.test(rulesN)?[]:Object.values(R).filter(g=>g.length===n)),...chk.killer.map(o=>o.c)],
    unsupported:Object.keys(p).filter(k=>!known.includes(k)&&p[k]&&(!Array.isArray(p[k])||p[k].length))};
  fpuzLayers(q,p,{cells,lk,outs,texts,gcages});
  // f-puzzles fog: foglight cells start lit, fogofwar cells are light sources that light their neighbours too.
  if(p.foglight||p.fogofwar)q.fog={init:[...new Set([...ids(p.foglight),...ids(p.fogofwar).flatMap(i=>near(i,n,n))])],trig:null};
  whispers(q,rulesN,feats,L('whispers'),(p.line||[]).flatMap(o=>(o.lines||[]).map(l=>({c:lineCells(cells(l).map(([r,c])=>[r+.5,c+.5]),n,n),colour:o.outlineC}))).filter(l=>l.c));
  q.zero=!!S.zero;q.opt=S.opt;return finish(q,rules,feats,S.letters?'letters':'');
}
function normScl(j,src=''){
  const R=j.cells?.length||9,C=Math.max(1,...(j.cells||[]).map(r=>r?.length||0)),N=R*C,cs=+j.cellSize||64;
  const ok=a=>Array.isArray(a)&&a.length===2&&Number.isFinite(+a[0])&&Number.isFinite(+a[1]),inG=([r,c])=>r>=0&&c>=0&&r<R&&c<C,id=([r,c])=>r*C+c;
  const meta={...(j.metadata||{})},cages=[],fogC=[];let fogCage=false;
  (j.cages||[]).forEach(cg=>{if(/^foglight$/i.test(String(cg.value??'').trim())){fogCage=true;fogC.push(...(cg.cells||[]).filter(ok).filter(inG).map(id));return}
    if(!(cg.cells||[]).some(ok)){const m=META.exec(String(cg.value??''));if(m&&meta[m[1].toLowerCase()]===undefined)meta[m[1].toLowerCase()]=m[2];return}cages.push({...cg,ids:cg.cells.filter(ok).filter(inG).map(id)})});
  const given=Array(N).fill(0),texts=[];
  (j.cells||[]).forEach((row,r)=>(row||[]).forEach((x,c)=>{const v=x?.value;if(v==null||v==='')return;/^[1-9]$/.test(String(v))?given[r*C+c]=+v:texts.push([r,c,v])}));
  const regs=(j.regions||[]).map(g=>(g||[]).filter(ok).filter(inG).map(id)).filter(g=>g.length);
  const reg=Array(N).fill(null);regs.forEach((g,k)=>g.forEach(i=>reg[i]=k));
  const rowcol=cages.filter(c=>c.type==='rowcol').map(c=>c.ids);
  const solS=String(meta.solution||'').replace(/\s/g,''),S=solArr(solS.length===N?[...solS]:null,N);
  const play=Array(N).fill(false);
  if(S.sol)[...solS].forEach((ch,i)=>{if(/[0-9]/.test(ch))play[i]=true});
  regs.flat().forEach(i=>play[i]=true);rowcol.flat().forEach(i=>play[i]=true);
  if(!play.some(Boolean))play.fill(true);
  const rulesN=String(meta.rules||'').normalize('NFKC'),inRC=regs.length?i=>reg[i]!=null:i=>play[i];
  const groups=[...(NOREG.test(rulesN)?[]:regs),...cages.filter(c=>c.unique&&c.type!=='rowcol').map(c=>c.ids)];
  if(rowcol.length)groups.push(...rowcol);
  else if(!meta.norowcol&&!NOROWCOL.test(rulesN))for(let k=0;k<Math.max(R,C);k++){const a=[],b=[];for(let x=0;x<Math.max(R,C);x++){if(k<R&&x<C&&inRC(k*C+x))a.push(k*C+x);if(x<R&&k<C&&inRC(x*C+k))b.push(x*C+k)}a.length>1&&groups.push(a);b.length>1&&groups.push(b)}
  const vis=cages.filter(c=>!c.hidden&&!c.type&&c.ids.length);
  const chk={killer:vis.filter(c=>/^\d+$/.test(String(c.value??''))).map(c=>({c:c.ids,v:+c.value})),king:!!meta.antiking,knight:!!meta.antiknight};
  const q={fmt:'scl',R,C,given,reg,play,groups,chk,sums:chk.killer,title:meta.title||'Untitled',author:meta.author||'',solution:S.sol,cages:[],unsupported:[],nogrid:/setting-nogrid=(1|true)/.test(src)};
  sclLayers(q,j,cs,vis,texts);
  // Fog: foglight cells (a list or cages) start lit. With trigger effects, correct digits light only what the triggers
  // name, each once all its trigger cells are correct; without them a correct digit lights its own neighbourhood.
  const rcs=s=>[...String(s||'').matchAll(/r(-?\d+)c(-?\d+)/gi)].map(m=>[m[1]-1,m[2]-1]).filter(inG).map(id);
  const te=(j.triggereffect||[]).filter(o=>o.trigger?.type==='cellvalue'&&o.effect?.type==='foglight');
  if(Array.isArray(j.foglight)||fogCage||te.length){const trig=te.length?te.map(o=>({t:rcs(o.trigger.cell),e:rcs(o.effect.cells)})).filter(o=>o.t.length):null;
    q.fog={init:[...new Set([...(j.foglight||[]).filter(ok).filter(inG).map(id),...fogC])],trig}}
  const feats=new Set();whispers(q,rulesN,feats,[],(j.lines||[]).filter(l=>Array.isArray(l?.wayPoints)).map(l=>({c:lineCells(l.wayPoints.filter(ok).map(a=>a.map(Number)),R,C),colour:l.color})).filter(l=>l.c));
  q.zero=!!S.zero;q.opt=S.opt;return finish(q,String(meta.rules||''),feats,'');
}
// Fit the rules to the puzzle's own solution: a no-repeat group that repeats in the solution is not one, and a variant
// check type that flags the solution reads this puzzle's rules differently, so it is switched off for the puzzle.
const TYPES=['killer','lk','thermo','arrow','kropki','xv','odd','even','between','renban','whisper','pal','seq','rsum','diag','extra','king','knight','noncon'];
function calibrate(p){
  p.off=[];const v=p.solution;if(!v)return p;
  p.groups=p.groups.filter(g=>{const s=new Set();return g.every(i=>!v[i]||!s.has(v[i])&&s.add(v[i]))});
  p.off=TYPES.filter(k=>checks(p,v,x=>x===k).size);
  return p;
}
const parse=(raw,src)=>calibrate(raw._scl?normScl(raw,src):norm(raw));
const numOf=x=>x.n!==undefined?x.n:(x.n=+(/\/adventure\/(\d+)-/.exec(x.src||'')||[])[1]||null);
// Difficulty is estimated from the length of the series host's solve video: under 7 minutes is easy, 10 or more is hard.
const LEVELS=['','Easy','Medium','Hard'];
const lenOf=x=>window.LENGTHS?.[(/\/adventure\/([^?#]+)/.exec(x.src||'')||[])[1]?.toLowerCase()]||0;
const levelOf=x=>{const t=lenOf(x);return t?t<420?1:t<600?2:3:0};
const bars=l=>`<svg class="bars" viewBox="0 0 14 12" aria-hidden="true">${[1,2,3].map(k=>`<rect x="${k*5-5}" y="${12-k*4}" width="4" height="${k*4}" rx="1" fill="currentColor"${k>l?' opacity=".25"':''}/>`).join('')}</svg>`;
const fresh=N=>({v:cur.p.given.slice(),cr:Array(N).fill(''),ce:Array(N).fill(''),co:Array(N).fill(''),t:0});

// ---- drawing ----
const COLS=['','#ff9a9a','#ffd27a','#fff27a','#9be89b','#8fd3ff','#c8a8ff','#ffb3e6','#bdbdbd','#555'];
// A cell's colours as a string of colour keys; x is the "no colour" slice. Older progress kept one colour number.
const colsOf=x=>typeof x==='number'?(x?String(x):''):x||'';
// Several colours split the cell into slices around its centre, starting from the top right corner.
function slices(c,r,ks){if(ks.length===1)return ks[0]==='x'?'':`<rect x="${c}" y="${r}" width="1" height="1" fill="${COLS[ks[0]]}" opacity=".6"/>`;
  const pt=a=>{const dx=Math.cos(a),dy=Math.sin(a),m=Math.max(Math.abs(dx),Math.abs(dy));return `${num(c+.5+.5*dx/m)},${num(r+.5+.5*dy/m)}`};
  const n=ks.length,a0=-Math.PI/4,step=2*Math.PI/n;let h='';
  ks.forEach((k,j)=>{if(k==='x')return;const s=a0+j*step,e=s+step,P=[`${c+.5},${r+.5}`,pt(s)];
    for(let q=Math.ceil((s-a0)/(Math.PI/2)+1e-9);a0+q*Math.PI/2<e-1e-9;q++)P.push(pt(a0+q*Math.PI/2));P.push(pt(e));
    h+=`<polygon points="${P.join(' ')}" fill="${COLS[k]}" opacity=".6"/>`});return h}
const POS=[[.24,.34],[.76,.34],[.24,.86],[.76,.86],[.5,.34],[.5,.86],[.24,.6],[.76,.6],[.5,.6]];
const POSL=[...POS.slice(1),POS[0]];
// Black and white in puzzle data follow the theme, so puzzles stay readable in dark mode.
const col=c=>{if(c==null||c==='none'||c==='')return 'none';c=String(c);if(/^#0{3}(0{3})?(f{1,2})?$/i.test(c))return 'currentColor';if(/^#f{3}(f{3})?(f{1,2})?$/i.test(c))return 'var(--bg)';return esc(c)};
const num=x=>Math.round(x*1000)/1000;
function cageSvg(cs,C,R,v,lineC,fontC,labels){
  const S=new Set(cs.map(([r,c])=>r*C+c)),d=.1;let e='';
  cs.forEach(([r,c])=>{const has=(a,b)=>a>=0&&b>=0&&a<R&&b<C&&S.has(a*C+b);
    // An edge ends inset at an outer corner, on the cell side where the cage goes on, and past it at an inner corner.
    const end=(on,turn)=>on?(turn?-d:0):d;
    if(!has(r-1,c))e+=`M${c+end(has(r,c-1),has(r-1,c-1))} ${r+d}H${c+1-end(has(r,c+1),has(r-1,c+1))}`;
    if(!has(r+1,c))e+=`M${c+end(has(r,c-1),has(r+1,c-1))} ${r+1-d}H${c+1-end(has(r,c+1),has(r+1,c+1))}`;
    if(!has(r,c-1))e+=`M${c+d} ${r+end(has(r-1,c),has(r-1,c-1))}V${r+1-end(has(r+1,c),has(r+1,c-1))}`;
    if(!has(r,c+1))e+=`M${c+1-d} ${r+end(has(r-1,c),has(r-1,c+1))}V${r+1-end(has(r+1,c),has(r+1,c+1))}`});
  let h=`<path d="${e}" fill="none" style="stroke:${col(lineC||'#000')}" stroke-width=".025" stroke-dasharray=".08 .06"/>`;
  if(v!==''&&v!=null&&cs.length){const [r,c]=cs.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0];labels.add(r*C+c);
    h+=`<rect x="${c+.04}" y="${r+.04}" width="${.08+.11*String(v).length}" height=".24" style="fill:var(--bg)"/><text x="${c+.07}" y="${r+.24}" font-size=".2" style="fill:${col(fontC||'#000')}">${esc(v)}</text>`}
  return h;
}
function fpuzLayers(q,p,{cells,lk,outs,texts,gcages}){
  const n=q.n,ctr=([r,c])=>`${c+.5},${r+.5}`,labels=new Set();let u='',o='';
  const L=k=>(p[k]||[]).flatMap(x=>(x.lines||[]).map(cells));
  const poly=(l,colr,w,op=.8)=>`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="${esc(colr)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  // Cell colours (cArray, older puzzles c): several colours split the cell into vertical strips.
  (p.grid||[]).forEach((row,r)=>(row||[]).forEach((x,c)=>{const a=(x?.cArray||(x?.c?[x.c]:[])).filter(Boolean);
    a.forEach((k,i)=>u+=`<rect x="${c+i/a.length}" y="${r}" width="${1/a.length}" height="1" style="fill:${col(k)}"/>`)}));
  cells((p.odd||[]).map(x=>x.cell)).forEach(([r,c])=>u+=`<circle cx="${c+.5}" cy="${r+.5}" r=".38" fill="#9aa5b1" opacity=".45"/>`);
  cells((p.even||[]).map(x=>x.cell)).forEach(([r,c])=>u+=`<rect x="${c+.14}" y="${r+.14}" width=".72" height=".72" fill="#9aa5b1" opacity=".45"/>`);
  (p.extraregion||[]).forEach(x=>cells(x.cells).forEach(([r,c])=>u+=`<rect x="${c}" y="${r}" width="1" height="1" fill="#9aa5b1" opacity=".3"/>`));
  (p.clone||[]).forEach(x=>[...cells(x.cells),...cells(x.cloneCells)].forEach(([r,c])=>u+=`<rect x="${c}" y="${r}" width="1" height="1" fill="#9aa5b1" opacity=".3"/>`));
  if(p['diagonal+'])u+=`<line x1="0" y1="${n}" x2="${n}" y2="0" stroke="#4b8ec8" stroke-width=".04" opacity=".7"/>`;
  if(p['diagonal-'])u+=`<line x1="0" y1="0" x2="${n}" y2="${n}" stroke="#4b8ec8" stroke-width=".04" opacity=".7"/>`;
  L('betweenline').forEach(l=>{u+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#9aa5b1" stroke-width=".06"/>`;[l[0],l[l.length-1]].forEach(([r,c])=>u+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#9aa5b1" stroke-width=".05"/>`)});
  L('thermometer').forEach(l=>{u+=`<circle cx="${l[0][1]+.5}" cy="${l[0][0]+.5}" r=".36" fill="#b8c2cc"/>`+poly(l,'#b8c2cc',.26,1)});
  L('renban').forEach(l=>u+=poly(l,'#c77dff',.14));L('whispers').forEach(l=>u+=poly(l,'#45c46b',.14));L('palindrome').forEach(l=>u+=poly(l,'#9aa5b1',.14));
  L('regionsumline').forEach(l=>u+=poly(l,'#2ea3ff',.12));L('entropicline').forEach(l=>u+=poly(l,'#ff9a3c',.14));L('modularline').forEach(l=>u+=poly(l,'#5fd3c7',.14));L('doublearrow').forEach(l=>u+=poly(l,'#9aa5b1',.08));
  (p.line||[]).forEach(x=>(x.lines||[]).forEach(l=>u+=poly(cells(l),x.outlineC||'#9aa5b1',+x.width||.14)));
  (p.arrow||[]).forEach(a=>{cells(a.cells).forEach(([r,c])=>u+=`<circle cx="${c+.5}" cy="${r+.5}" r=".4" fill="none" stroke="#8a96a3" stroke-width=".05"/>`);
    (a.lines||[]).map(cells).forEach(l=>{if(l.length<2)return;const [r1,c1]=l[l.length-2],[r2,c2]=l[l.length-1],ang=Math.atan2(r2-r1,c2-c1),x=c2+.5,y=r2+.5,k=.22;
      u+=`<polyline points="${l.map(ctr).join(' ')}" fill="none" stroke="#8a96a3" stroke-width=".05"/><polyline points="${num(x-k*Math.cos(ang-.6))},${num(y-k*Math.sin(ang-.6))} ${x},${y} ${num(x-k*Math.cos(ang+.6))},${num(y-k*Math.sin(ang+.6))}" fill="none" stroke="#8a96a3" stroke-width=".05"/>`})});
  q.cages.forEach(cg=>u+=cageSvg(cg.c,n,n,cg.v,'#000','#000',labels));
  gcages.forEach(cg=>u+=cageSvg(cells(cg.cells),n,n,cg.value??'',cg.outlineC,cg.fontC,labels));
  const shape=(x,round)=>{const cs=cells(x.cells);if(!cs.length)return;const r=cs.reduce((a,b)=>a+b[0],0)/cs.length,c=cs.reduce((a,b)=>a+b[1],0)/cs.length,w=+x.width||.6,h=+x.height||.6,cx=c+.5,cy=r+.5,tr=x.angle?` transform="rotate(${+x.angle} ${cx} ${cy})"`:'';
    o+=round?`<ellipse cx="${cx}" cy="${cy}" rx="${w/2}" ry="${h/2}" style="fill:${col(x.baseC||'none')};stroke:${col(x.outlineC||'#000')}" stroke-width=".03"/>`
      :`<rect x="${cx-w/2}" y="${cy-h/2}" width="${w}" height="${h}"${tr} style="fill:${col(x.baseC||'none')};stroke:${col(x.outlineC||'#000')}" stroke-width=".03"/>`;
    if(x.value)o+=`<text x="${cx}" y="${cy}" font-size="${Math.min(.4,h*.6)}" text-anchor="middle" dy=".35em" style="fill:${col(x.fontC||'#000')}">${esc(x.value)}</text>`};
  (p.circle||[]).forEach(x=>shape(x,1));(p.rectangle||[]).forEach(x=>shape(x,0));
  (p.difference||[]).forEach(x=>{const cs=cells(x.cells);if(cs.length===2)o+=`<circle cx="${(cs[0][1]+cs[1][1])/2+.5}" cy="${(cs[0][0]+cs[1][0])/2+.5}" r=".13" style="fill:var(--bg)" stroke="currentColor" stroke-width=".03"/>`});
  (p.ratio||[]).forEach(x=>{const cs=cells(x.cells);if(cs.length===2)o+=`<circle cx="${(cs[0][1]+cs[1][1])/2+.5}" cy="${(cs[0][0]+cs[1][0])/2+.5}" r=".13" fill="currentColor" stroke="currentColor" stroke-width=".03"/>`});
  (p.xv||[]).forEach(x=>{const cs=cells(x.cells);if(cs.length<2)return;const X=(cs[0][1]+cs[1][1])/2+.5,Y=(cs[0][0]+cs[1][0])/2+.5;o+=`<rect x="${X-.16}" y="${Y-.17}" width=".32" height=".34" style="fill:var(--bg)"/><text x="${X}" y="${Y+.13}" font-size=".36" font-weight="600" text-anchor="middle" fill="currentColor">${esc(x.value||'')}</text>`});
  (p.quadruple||[]).forEach(x=>{const cs=cells(x.cells);if(cs.length!==4)return;const X=Math.max(...cs.map(c=>c[1])),Y=Math.max(...cs.map(c=>c[0])),v=(x.values||[]).join(' ');
    o+=`<circle cx="${X}" cy="${Y}" r=".36" style="fill:var(--bg)" stroke="currentColor" stroke-width=".03"/><text x="${X}" y="${Y}" font-size="${v.length>5?.19:.24}" text-anchor="middle" dy=".35em" fill="currentColor">${esc(v)}</text>`});
  lk.forEach(({at:[r,c],dir,v})=>{const dx=dir.includes('L')?-1:dir.includes('R')?1:0,dy=dir.includes('U')?-1:dir.includes('D')?1:0,x=c+.5,y=r+.5,x2=x+.46*dx,y2=y+.46*dy,a=Math.atan2(dy,dx),k=.12;
    o+=`<text x="${x-.08*dx}" y="${y+.12-.08*dy}" font-size=".34" text-anchor="middle" fill="currentColor">${esc(v)}</text><polyline points="${x+.28*dx},${y+.28*dy} ${x2},${y2}" fill="none" stroke="currentColor" stroke-width=".03"/><polyline points="${num(x2-k*Math.cos(a-.6))},${num(y2-k*Math.sin(a-.6))} ${x2},${y2} ${num(x2-k*Math.cos(a+.6))},${num(y2-k*Math.sin(a+.6))}" fill="none" stroke="currentColor" stroke-width=".03"/>`});
  outs.forEach(([[r,c],v])=>o+=`<text x="${c+.5}" y="${r+.5}" font-size=".4" text-anchor="middle" dy=".35em" fill="currentColor">${esc(v)}</text>`);
  texts.forEach(([[r,c],v,sz,fc])=>o+=`<text x="${c+.5}" y="${r+.5}" font-size="${sz*.8}" text-anchor="middle" dy=".35em" style="fill:${col(fc)}">${esc(v)}</text>`);
  q.u=u?`<g class="ul">${u}</g>`:'';q.o=o;q.labels=labels;
}
function sclLayers(q,j,cs,vis,texts){
  const {R,C}=q,pts=w=>(w||[]).filter(a=>Array.isArray(a)&&a.length===2).map(a=>a.map(Number));
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const ext=(x,y)=>{if(!isFinite(x)||!isFinite(y))return;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)};
  q.play.forEach((p,i)=>{if(p){const r=i/C|0,c=i%C;ext(c,r);ext(c+1,r+1)}});
  const px=v=>num((+v||0)/cs);
  const shape=o=>{const [r,c]=(o.center||[0,0]).map(Number),w=+o.width||0,h=+o.height||0,op=o.opacity??o.opactiy;let s='';
    if(!isFinite(r)||!isFinite(c))return '';ext(c-w/2,r-h/2);ext(c+w/2,r+h/2);
    const fill=col(o.backgroundColor),stroke=col(o.borderColor),sw=o.borderColor?px(o.thickness??o.borderSize??2):0;
    const tr=o.angle?` transform="rotate(${+o.angle} ${c} ${r})"`:'',sty=`fill:${fill};stroke:${stroke}`;
    if((fill!=='none'||stroke!=='none')&&w&&h)s+=`<rect x="${num(c-w/2)}" y="${num(r-h/2)}" width="${w}" height="${h}"${o.rounded?` rx="${num(Math.min(w,h)/2)}"`:''}${tr} style="${sty}" stroke-width="${sw}"/>`;
    if(o.text!=null&&o.text!==''){const fs=px(o.fontSize??16),tw=fs*.32*String(o.text).length;ext(c-tw,r-fs*.5);ext(c+tw,r+fs*.5);const tc=col(o.color||'#000'),ts=o.stroke&&o.stroke!=='none'?`;stroke:${col(o.stroke)};stroke-width:${px(o['stroke-width']??2)};paint-order:stroke`:'';
      s+=`<text x="${c}" y="${r}" font-size="${fs}" text-anchor="middle" dy=".35em"${tr} style="fill:${tc}${ts}">${esc(o.text)}</text>`}
    return op!=null?`<g opacity="${+op}">${s}</g>`:s};
  let u='',o='';
  (j.underlays||[]).forEach(x=>u+=shape(x));
  o+='<g class="ln">';(j.lines||[]).forEach(l=>{const w=+l.thickness||2,sty=`stroke:${col(l.color||'#000')};fill:${l.fill?col(l.fill):'none'}`,cap=l['stroke-linecap']||'round',join=l['stroke-linejoin']||'round',dash=l['stroke-dasharray']?` stroke-dasharray="${esc(l['stroke-dasharray'])}"`:'';
    if(l.d)o+=`<path d="${esc(l.d)}" transform="scale(${num(1/cs)})" style="${sty}" stroke-width="${w}" stroke-linecap="${esc(cap)}" stroke-linejoin="${esc(join)}"${dash}/>`;
    else{const P=pts(l.wayPoints);if(P.length<2)return;P.forEach(([r,c])=>ext(c,r));o+=`<polyline points="${P.map(([r,c])=>`${c},${r}`).join(' ')}" style="${sty}" stroke-width="${num(w/cs)}" stroke-linecap="${esc(cap)}" stroke-linejoin="${esc(join)}"${dash}/>`}});
  o+='</g>';
  (j.arrows||[]).forEach(a=>{const P=pts(a.wayPoints);if(P.length<2)return;P.forEach(([r,c])=>ext(c,r));const w=num((+a.thickness||2)/cs),cl=col(a.color||'#000'),k=+a.headLength||.3;
    const [r1,c1]=P[P.length-2],[r2,c2]=P[P.length-1],an=Math.atan2(r2-r1,c2-c1);
    o+=`<polyline points="${P.map(([r,c])=>`${c},${r}`).join(' ')}" fill="none" style="stroke:${cl}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${num(c2-k*Math.cos(an-.7))},${num(r2-k*Math.sin(an-.7))} ${c2},${r2} ${num(c2-k*Math.cos(an+.7))},${num(r2-k*Math.sin(an+.7))}" fill="none" style="stroke:${cl}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`});
  const labels=new Set();
  vis.forEach(cg=>o+=cageSvg(cg.ids.map(i=>[i/C|0,i%C]),C,R,cg.value??'',cg.outlineC,cg.fontC,labels));
  (j.overlays||[]).forEach(x=>o+=shape(x));
  texts.forEach(([r,c,v])=>o+=`<text x="${c+.5}" y="${r+.5}" font-size=".55" text-anchor="middle" dy=".35em" fill="currentColor">${esc(v)}</text>`);
  q.u=u?`<g class="ul">${u}</g>`:'';q.o=o;q.labels=labels;
  const P=.06;q.vb=[num(x0-P),num(y0-P),num(x1-x0+2*P),num(y1-y0+2*P)];
}
// Thin lines inside regions, thick lines between regions and around them, and a faint grid over cells outside any region
// (outside-clue rings), which the SudokuPad setting "nogrid" hides.
function gridSvg(p){
  if(p._g!=null)return p._g;
  const {R,C,reg,play}=p,box=reg.some(g=>g!=null)?i=>reg[i]!=null:i=>play[i];let thin='',thick='',edge='',faint='';
  const add=(a,b,d)=>{const A=a>=0&&box(a),B=b>=0&&box(b);if(A&&B)reg[a]!==reg[b]?thick+=d:thin+=d;else if(A||B)edge+=d;else if(!p.nogrid)faint+=d};
  for(let r=0;r<R;r++)for(let c=0;c<C;c++){const i=r*C+c;
    add(i,c+1<C?i+1:-1,`M${c+1} ${r}V${r+1}`);add(i,r+1<R?i+C:-1,`M${c} ${r+1}H${c+1}`);
    if(!c)add(-1,i,`M0 ${r}V${r+1}`);if(!r)add(-1,i,`M${c} 0H${c+1}`)}
  return p._g=(faint?`<path d="${faint}" stroke="currentColor" stroke-width=".015" opacity=".5"/>`:'')+(thin?`<path d="${thin}" stroke="currentColor" stroke-width=".015"/>`:'')+(thick?`<path d="${thick}" stroke="currentColor" stroke-width=".06" stroke-linecap="square"/>`:'')+(edge?`<path d="${edge}" stroke="currentColor" stroke-width=".08" stroke-linecap="square"/>`:'');
}
// Lit cells of a fog puzzle: its starting light, what earlier digits lit (fog stays cleared after an erase) and the light of
// every placed digit that matches the solution. Givens light nothing.
function litOf(p,s){const f=p.fog,L=new Set([...f.init,...(s?.lit||[])]),sol=p.solution,add=j=>L.add(j);if(!s||!sol)return L;
  const ok=i=>s.v[i]&&!p.given[i]&&s.v[i]===sol[i];
  if(f.trig)f.trig.forEach(o=>{if(o.t.every(ok))o.e.forEach(add)});else s.v.forEach((x,i)=>{if(ok(i))near(i,p.R,p.C).forEach(add)});return L}
const fogOf=(p,s)=>{if(!p.fog)return null;const L=litOf(p,s),F=new Set();for(let i=0;i<p.R*p.C;i++)if(!L.has(i))F.add(i);return F.size?F:null};
let fogN=0;
function svg(p,s,o={}){
  const {R,C,given,labels}=p,N=R*C;let h='';
  const S=o.sel||new Set(),B=o.bad||new Set(),F=fogOf(p,s);
  // Fog: grey under everything the player adds, and a mask that hides clues and givens in fogged cells.
  let mk='',mo='',mc='';
  if(F){const id='fog'+ ++fogN,[x,y,w,hh]=p.vb,d=[...F].map(i=>`M${num(i%C-.005)} ${num((i/C|0)-.005)}h1.01v1.01h-1.01z`).join('');
    h+=`<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${hh}"><rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="#fff"/><path d="${d}" fill="#000"/></mask></defs><path d="${d}" style="fill:var(--fog)"/>`;
    mo=`<g mask="url(#${id})">`;mc='</g>'}
  for(let i=0;i<N;i++){const r=i/C|0,c=i%C;
    if(s){const k=colsOf(s.co[i]);if(k)h+=slices(c,r,[...k])}
    if(B.has(i))h+=`<rect x="${c}" y="${r}" width="1" height="1" fill="#ff4d4d" opacity=".35"/>`;
    if(S.has(i))h+=`<rect x="${c}" y="${r}" width="1" height="1" style="fill:var(--selc)"/>`}
  let gv='';for(let i=0;i<N;i++)if(given[i]&&(!s||s.v[i]))gv+=`<text x="${i%C+.5}" y="${(i/C|0)+.72}" font-size=".62" text-anchor="middle" fill="currentColor" font-weight="600">${given[i]%10}</text>`;
  h+=(p.u&&mo+p.u+mc)+gridSvg(p)+mo+p.o+gv+mc;
  if(S.size){let e='';const w=.035;S.forEach(i=>{const r=i/C|0,c=i%C,has=(a,b)=>a>=0&&b>=0&&a<R&&b<C&&S.has(a*C+b);
    if(!has(r-1,c))e+=`M${c} ${r+w}H${c+1}`;if(!has(r+1,c))e+=`M${c} ${r+1-w}H${c+1}`;if(!has(r,c-1))e+=`M${c+w} ${r}V${r+1}`;if(!has(r,c+1))e+=`M${c+1-w} ${r}V${r+1}`});
    h+=`<path d="${e}" fill="none" style="stroke:var(--sell)" stroke-width=".07"/>`}
  for(let i=0;i<N;i++){const r=i/C|0,c=i%C,v=s?s.v[i]:given[i];
    if(v){if(!given[i])h+=`<text x="${c+.5}" y="${r+.72}" font-size=".62" text-anchor="middle" class="ud" style="fill:${B.has(i)?'var(--bad)':'var(--user)'}">${v%10}</text>`}
    else if(s&&!o.thumb){const pos=labels.has(i)?POSL:POS;
      [...s.cr[i]].forEach((d,k)=>h+=`<text x="${c+pos[k][0]}" y="${r+pos[k][1]-.04}" font-size=".22" text-anchor="middle" class="um" style="fill:var(--user)">${d}</text>`);
      if(s.ce[i])h+=`<text x="${c+.5}" y="${r+.57}" font-size="${s.ce[i].length>4?.17:.24}" text-anchor="middle" class="um" style="fill:var(--user)">${s.ce[i]}</text>`}}
  if(o.won)for(let i=0;i<N;i++){if(!p.play[i])continue;const r=i/C|0,c=i%C;h+=`<rect class="won" x="${c}" y="${r}" width="1" height="1" fill="#45c46b" style="animation-delay:${(r+c)*45}ms"/>`}
  return {vb:p.vb.join(' '),h};
}
function draw(){
  if(!cur)return;const {vb,h}=svg(cur.p,st,{sel,bad,won:wonFlash});
  const b=$('board'),[,,w,hh]=cur.p.vb;b.setAttribute('viewBox',vb);b.innerHTML=h;b.style.aspectRatio=`${w}/${hh}`;b.parentNode.style.setProperty('--ar',w/hh);fadeKeys();kcAuto();
}
// Digit keys fade: strongly for a digit the solution never uses (7-9 on 6×6), lightly once a digit is placed as often as
// the solution has it, or once per row in a full square grid without a solution. Faded keys still work.
function fadeKeys(){
  const p=cur?.p,s=p?.solution,is=d=>x=>x&&x%10===d,full=p&&p.R===p.C&&p.play.every(Boolean);
  document.querySelectorAll('#pad [data-k]').forEach(b=>{const d=+b.dataset.k,dig=p&&st&&mode!=='colour'&&/^\d$/.test(b.dataset.k);
    const want=dig?s?s.filter(is(d)).length:full?p.R:0:0;
    b.classList.toggle('off',!!(dig&&s&&!want));b.classList.toggle('done',!!(want&&st.v.filter(is(d)).length>=want))});
}

// ---- killer calculator ----
// A card over the keypad lists every set of different digits with the given sum and size. A tap fades a set; fades are
// kept per sum and size with the puzzle's progress. Selecting cells inside one numbered cage fills in its sum and size.
let kcOpen=false,kcCage=null,kcWhole=false;
const kcDigits=()=>{const p=cur.p,s=p.solution;if(s&&s.some(Boolean))return [...new Set(s.filter(Boolean).map(x=>x%10))].sort((a,b)=>a-b);
  const m=Math.min(9,Math.max(p.R,p.C));return [...(p.zero?[0]:[]),...Array.from({length:m},(_,i)=>i+1)]};
function kcCombos(sum,n,D,rp){const out=[],pick=(k,left,acc)=>{if(acc.length===n){if(!left)out.push(acc.join(''));return}
  for(let i=k;i<D.length;i++){if(D[i]>left)break;pick(rp?i:i+1,left-D[i],[...acc,D[i]])}};pick(0,sum,[]);return out}
// Repeats lets a set use a digit more than once. It starts on when the rules say digits can repeat; a tap sets it for the puzzle.
const kcRep=()=>st.krep??/\b(can|may)\s+(be\s+)?repeat/i.test((cur.p.rules||'').normalize('NFKC'));
const kcKey=()=>$('ksum').value+'/'+$('kn').value+(kcRep()?'r':'');
function kcShow(on){kcOpen=on;$('krep').setAttribute('aria-pressed',kcRep());$('kc').hidden=!on;$('calc').classList.toggle('on',on);$('calc').setAttribute('aria-expanded',on);if(on){kcCage=null;kcAuto();kcRender()}}
function kcRender(){if(!kcOpen)return;const sum=+$('ksum').value,n=+$('kn').value,l=$('kl');
  if(!$('ksum').value||!n){l.innerHTML='<p>Enter a sum and a number of cells, or select a cage.</p>';return}
  const cs=kcCombos(sum,n,kcDigits(),kcRep()),x=(st.kx||{})[kcKey()]||[];
  // Sets read down in columns, three for up to five digits and two for longer sets, as many rows as fit before the list scrolls.
  const k=n>5?2:3,fit=Math.max(1,Math.floor((l.clientHeight+6)/42));l.style.gridTemplateColumns=`repeat(${k},minmax(0,1fr))`;l.style.gridTemplateRows=`repeat(${Math.max(Math.min(cs.length,fit),Math.ceil(cs.length/k))},36px)`;
  l.innerHTML=cs.length?cs.map(c=>`<button data-kc="${c}" class="${x.includes(c)?'x':''}" aria-pressed="${x.includes(c)}">${c}</button>`).join(''):'<p>No combinations.</p>'}
function kcToggle(c){const k=kcKey(),kx=st.kx=st.kx||{},x=kx[k]=kx[k]||[];
  x.includes(c)?x.splice(x.indexOf(c),1):x.push(c);if(!x.length)delete kx[k];save();kcRender()}
function kcAuto(){if(!kcOpen||!sel.size)return;
  // In fog only lit cells pick a cage; its sum shows once that cell is lit, its number of cells once the whole cage is.
  const F=fogOf(cur.p,st),cg=(cur.p.sums||[]).find(o=>[...sel].every(i=>o.c.includes(i)&&!F?.has(i)));if(!cg||F?.has(Math.min(...cg.c)))return;
  const whole=!cg.c.some(i=>F?.has(i));if(cg===kcCage&&(kcWhole||!whole))return;
  kcCage=cg;kcWhole=whole;$('ksum').value=cg.v;$('kn').value=whole?cg.c.length:'';kcRender()}
['ksum','kn'].forEach(k=>$(k).addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'');kcCage=null;kcRender()}));
// Sum and Cells are also drag selectors: dragging up or down steps the value (one step per 10px), a tap without moving types.
['ksum','kn'].forEach(k=>{const el=$(k);let g=null,tap=false;
  const max=()=>{const D=kcDigits(),m=Math.max(cur.p.R,cur.p.C);if(kcRep())return k==='kn'?m:D[D.length-1]*m;return k==='kn'?D.length:D.reduce((a,b)=>a+b,0)};
  el.addEventListener('touchstart',e=>{if(document.activeElement!==el)e.preventDefault()},{passive:false});
  el.addEventListener('pointerdown',e=>{if(document.activeElement===el)return;e.preventDefault();tap=false;g={id:e.pointerId,y:e.clientY,v:+el.value||0,moved:false};el.setPointerCapture(e.pointerId)});
  el.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.id)return;const d=Math.trunc((g.y-e.clientY)/10);if(!d&&!g.moved)return;
    g.moved=true;el.classList.add('stepping');const v=String(Math.min(max(),Math.max(1,g.v+d)));if(v!==el.value){el.value=v;kcCage=null;kcRender()}});
  const end=e=>{if(!g||e.pointerId!==g.id)return;tap=!g.moved&&e.type==='pointerup';g=null;el.classList.remove('stepping');if(tap){el.focus();el.select()}};
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
  el.addEventListener('touchend',()=>{if(tap){tap=false;el.focus();el.select()}})});
// While Sum or Cells has the keyboard open, the puzzle screen scrolls the card above it: iOS doesn't always do so for a field focused in code.
{const vv=window.visualViewport,pv=$('pv');let pad=0;
  const lift=()=>{if(!vv||![$('ksum'),$('kn')].includes(document.activeElement))return;
    const over=$('kc').getBoundingClientRect().bottom+8-(vv.offsetTop+vv.height);if(over<=1)return;
    pad+=over;pv.style.paddingBottom=`calc(16px + env(safe-area-inset-bottom) + ${pad}px)`;pv.scrollTop+=over};
  vv?.addEventListener('resize',lift);vv?.addEventListener('scroll',lift);
  ['ksum','kn'].forEach(k=>{$(k).addEventListener('focus',()=>setTimeout(lift,350));
    $(k).addEventListener('blur',()=>setTimeout(()=>{if([$('ksum'),$('kn')].includes(document.activeElement))return;pad=0;pv.style.paddingBottom=''},0))})}

// ---- storage ----
// Puzzle data lives in IndexedDB; localStorage keeps the small index (sp_idx) and each puzzle's progress (sp_s_<id>).
const db=new Promise((ok,no)=>{const r=indexedDB.open('sudokuapp',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const idb=async(mode,fn)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction('data',mode),q=fn(t.objectStore('data'));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})};
const saveIdx=()=>store.set('sp_idx',lib.map(({id,src,added,m})=>({id,src,added,m})));
const metaOf=p=>({t:p.title,a:p.author,f:p.feats,ng:p.given.filter(Boolean).length,nf:p.given.filter((g,i)=>!g&&p.play[i]&&!p.opt?.[i]).length});
// Each parse refreshes the puzzle's index entry, so better badges or counts reach puzzles imported earlier.
let idxTimer=0;
const refresh=(x,p)=>{const m=metaOf(p);if(JSON.stringify(m)!==JSON.stringify(x.m)){x.m=m;clearTimeout(idxTimer);idxTimer=setTimeout(saveIdx,500)}return p};
async function loadP(x){if(!x.p){const d=await idb('readonly',s=>s.get(x.id));if(!d)throw Error('Puzzle data missing');x.p=refresh(x,parse(rawOf(d),x.src))}return x.p}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// Runs once per TAGV over the whole library in small steps, so puzzles from before a badge change get their new badges.
const TAGV=1;
async function retag(){
  if(settings.tagv===TAGV)return;let ch=false;
  for(const x of lib.slice()){if(!x.p)try{const d=await idb('readonly',s=>s.get(x.id)),m=x.m;if(d){refresh(x,parse(rawOf(d),x.src));ch=ch||x.m!==m}}catch{}
    await new Promise(r=>setTimeout(r))}
  settings.tagv=TAGV;store.set('sp_settings',settings);if(ch&&!$('lv').hidden&&!openRow)renderLib();
}
async function init(){
  const old=store.get('sp_lib',null);
  try{if(old){const xs=old.filter(x=>x.raw);
    await idb('readwrite',s=>{xs.forEach(x=>s.put('json'+JSON.stringify(x.raw),x.id))});
    store.set('sp_idx',xs.map(x=>({id:x.id,src:x.src,added:x.added,m:metaOf(parse(x.raw,x.src))})));
    xs.forEach(x=>{if(x.s)store.set('sp_s_'+x.id,x.s)});localStorage.removeItem('sp_lib')}}
  catch{say('This browser blocks offline storage, so puzzles can’t be saved.')}
  const S={};Object.keys(localStorage).forEach(k=>{if(k.startsWith('sp_s_'))S[k.slice(5)]=store.get(k,null)});
  lib=store.get('sp_idx',[]).map(x=>({...x,s:S[x.id]||null}));
  route();
  setTimeout(retag,1500);
}

// ---- appearance ----
// System, Light or Dark. light-dark() in the CSS follows color-scheme; the dark class covers what it can't, like opacity.
const darkQ=matchMedia('(prefers-color-scheme: dark)');
function theme(t){if(t){settings.theme=t;store.set('sp_settings',settings)}t=settings.theme||'auto';const d=t==='dark'||t==='auto'&&darkQ.matches,r=document.documentElement;
  r.classList.add('theme-switching');r.style.colorScheme=t==='auto'?'light dark':t;r.classList.toggle('dark',d);
  document.querySelectorAll('meta[name=theme-color]').forEach(m=>m.content=d?'#000000':'#f2f2f7');
  document.querySelectorAll('.theme').forEach(e=>e.innerHTML=[['auto','System'],['light','Light'],['dark','Dark']].map(([k,l])=>`<button data-th="${k}" class="${t===k?'on':''}" aria-pressed="${t===k}">${l}</button>`).join(''));
  requestAnimationFrame(()=>requestAnimationFrame(()=>r.classList.remove('theme-switching')))}
darkQ.addEventListener('change',()=>theme());
document.addEventListener('click',e=>{const k=e.target.closest('[data-th]')?.dataset.th;if(k)theme(k)});
theme();


// ---- sheets ----
// Sheets slide back down before they close.
const shut=d=>{if(!d.open||d.dataset.closing)return;if(reduced())return d.close();d.dataset.closing=1;const o={duration:220,easing:'cubic-bezier(.4,0,1,1)'};
  try{d.animate([{opacity:1},{opacity:0}],{...o,pseudoElement:'::backdrop'})}catch{}
  d.animate([{translate:'0 0'},{translate:'0 100%'}],o).onfinish=()=>{delete d.dataset.closing;d.close()}};
// A tap on the dim backdrop closes a sheet only when the press also began there: the tap that opened it must not close it.
const onBackdrop=(d,fn)=>{let down=false;d.addEventListener('pointerdown',e=>down=e.target===d);d.addEventListener('click',e=>{if(down&&e.target===d)fn();down=false})};
onBackdrop($('asheet'),()=>shut($('asheet')));
// An iOS action sheet with Cancel and one red action, or two plain actions when alt is given; resolves true for the
// first action, 'alt' for the second and false for Cancel.
function ask(title,action,alt){const d=$('asheet'),a=$('aalt');$('atitle').textContent=title;$('aok').textContent=action;$('aok').classList.toggle('plain',!!alt);a.hidden=!alt;a.textContent=alt||'';
  return new Promise(ok=>{let r=false;$('aok').onclick=()=>{r=true;shut(d)};a.onclick=()=>{r='alt';shut(d)};$('ano').onclick=()=>shut(d);d.onclose=()=>ok(r);d.showModal();d.focus()})}

// ---- library ----
let toastT=0;
function say(t){const e=$('toast');clearTimeout(toastT);if(!t)return e.hidePopover?.();e.textContent=t;
  try{e.hidePopover();e.showPopover()}catch{}toastT=setTimeout(()=>e.hidePopover?.(),Math.min(8000,2500+t.length*45))}
$('toast').onclick=()=>say('');
let query='';
const solved=x=>!!x.s?.done,SF={all:()=>true,todo:x=>!solved(x),done:solved};
const baseList=()=>lib.filter(x=>badged(x)&&(!query||(/^\d+$/.test(query)?numOf(x)===+query:(x.m.t+' '+x.m.a).toLowerCase().includes(query.toLowerCase()))))
  .sort((a,b)=>(numOf(a)??1e9)-(numOf(b)??1e9)||a.added-b.added);
// The third entry says which puzzles a sort ranks. A solve without a recorded time goes last.
const SORT={fast:['Fastest first',(a,b)=>(a.s.t||1e9)-(b.s.t||1e9),solved],slow:['Slowest first',(a,b)=>(b.s.t||0)-(a.s.t||0),solved],
  easy:['Easiest first',(a,b)=>lenOf(a)-lenOf(b),levelOf],hard:['Hardest first',(a,b)=>lenOf(b)-lenOf(a),levelOf]};
const shownList=()=>{const xs=baseList().filter(SF[settings.sf]||SF.all),by=SORT[settings.sort];return by?xs.filter(by[2]).sort(by[1]):xs};
// Sections follow the Adventure numbers (1–100, 101–200, …); puzzles without a number follow in sections of 100.
function sectionsOf(xs){const P=[],by={},rest=xs.filter(x=>!numOf(x));
  xs.forEach(x=>{const n=numOf(x);if(!n)return;const k=Math.ceil(n/100);if(!by[k])P.push(by[k]={key:'n'+k,label:`${k*100-99}–${k*100}`,items:[]});by[k].items.push(x)});
  const other=P.length?'Other':'';
  for(let j=0;j<rest.length;j+=100)P.push({key:'o'+j/100,label:other&&rest.length<=100?other:`${other} ${j+1}–${Math.min(j+100,rest.length)}`.trim(),items:rest.slice(j,j+100)});
  return P}
// Previews draw when their card scrolls near the screen; the result is kept until the puzzle's progress changes.
const sig=x=>x.s?x.s.v.join('')+x.s.co.join(''):'';
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){io.unobserve(e.target);thumb(e.target)}}),{root:$('lv'),rootMargin:'600px 0px'});
async function thumb(el){const x=lib.find(y=>y.id===el.dataset.t);if(!x)return;
  if(x.th?.sig!==sig(x)){try{const p=x.p||refresh(x,parse(rawOf(await idb('readonly',s=>s.get(x.id))),x.src));x.th={sig:sig(x),...svg(p,x.s,{thumb:1})}}catch{return}}
  el.dataset.t='';el.setAttribute('viewBox',x.th.vb);el.innerHTML=x.th.h}
function renderLib(){
  const B=baseList(),n={all:B.length,todo:B.filter(SF.todo).length,done:B.filter(SF.done).length},sf=SF[settings.sf]?settings.sf:'all',by=SORT[settings.sort];
  const all={};lib.forEach(x=>x.m.f.forEach(f=>all[f]=(all[f]||0)+1));
  [...filters].forEach(f=>{if(!all[f])filters.delete(f)});
  const keys=Object.keys(all).sort((a,b)=>(/×/.test(b)-/×/.test(a))||all[b]-all[a]||a.localeCompare(b));
  const lk=[0,0,0,0];lib.forEach(x=>lk[levelOf(x)]++);const rated=lk[1]+lk[2]+lk[3]>0;if(!rated)levels.clear();
  const item=(attr,on,label,k,role)=>`<button ${attr} role="${role}" aria-checked="${on}"><svg class="ck" viewBox="0 0 16 16" aria-hidden="true"><path d="m2.5 8.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${label}</span><small>${k}</small></button>`;
  $('fmenu').innerHTML='<div class="fh">Show</div>'+[['all','All puzzles'],['todo','Unsolved'],['done','Solved']].map(([k,l])=>item(`data-sf="${k}"`,sf===k,l,n[k],'menuitemradio')).join('')
    +'<div class="fh">Sort</div>'+[['num','Number'],...Object.entries(SORT).filter(([,v])=>rated||v[2]!==levelOf).map(([k,v])=>[k,v[0]])].map(([k,l])=>item(`data-so="${k}"`,k===(by?settings.sort:'num'),l,'','menuitemradio')).join('')
    +(rated?'<div class="fh">Difficulty, from video length</div>'+[1,2,3].map(l=>item(`data-lv="${l}"`,levels.has(l),LEVELS[l]+bars(l),lk[l],'menuitemcheckbox')).join(''):'')
    +(keys.length>1?'<div class="fh">Badges</div>'+keys.map(f=>item(`data-f="${esc(f)}"`,filters.has(f),esc(f),all[f],'menuitemcheckbox')).join(''):'');
  const act=sf!=='all'||!!by||filters.size>0||levels.size>0;$('filt').hidden=$('tools').hidden=lib.length<2;$('filt').classList.toggle('act',act);
  $('fsum').hidden=!act;$('fsumt').textContent=[{todo:'Unsolved',done:'Solved'}[sf],by?.[0],[...levels].sort().map(l=>LEVELS[l]).join(' or '),...filters].filter(Boolean).join(' · ');
  const nx=sf==='done'||by?null:upNext();$('conth').hidden=$('contl').hidden=!nx||!!query;
  if(nx){$('conth').textContent=nx.id===settings.last?'Continue':'Up Next';$('contl').innerHTML=card(nx,1)}
  const xs=shownList(),P=by?xs.length?[{label:'',items:xs}]:[]:sectionsOf(xs),one=P.length<2;io.disconnect();
  $('welcome').hidden=lib.length>0&&!job?.adv;advUI();
  $('list').innerHTML=P.length?P.map((p,k)=>(one?'':`<h3 class="ghead sec" id="sec${k}">${p.label}</h3>`)+`<ul class="list">${p.items.map(x=>card(x)).join('')}</ul>`).join('')
    :lib.length?`<p class="empty">${(settings.sf==='done'||by?.[2]===solved)&&!query&&!filters.size&&!levels.size?'No solved puzzles yet.':'No puzzles match.'}</p>`:'';
  $('lv').querySelectorAll('.list svg[data-t]:not([data-t=""])').forEach(el=>io.observe(el));
  $('idx').hidden=P.length<3;$('lv').classList.toggle('idx',P.length>=3);
  $('idx').innerHTML=P.map((p,k)=>`<b data-s="${k}" aria-label="${p.label}">${/^\d/.test(p.label)?p.label.split('–')[0]:'#'}</b>`).join('');
}
{let on=false;const jump=e=>{const k=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('#idx [data-s]')?.dataset.s;if(k!==undefined)$('sec'+k)?.scrollIntoView({block:'start'})};
  $('idx').addEventListener('pointerdown',e=>{on=true;$('idx').setPointerCapture(e.pointerId);jump(e)});
  $('idx').addEventListener('pointermove',e=>{if(on)jump(e)});
  $('idx').addEventListener('pointerup',()=>on=false);$('idx').addEventListener('pointercancel',()=>on=false)}
{const lv=$('lv'),nav=lv.querySelector('.nav'),h=$('h1');lv.addEventListener('scroll',()=>nav.classList.toggle('solid',lv.scrollTop>h.offsetTop+h.offsetHeight-nav.offsetHeight),{passive:true})}
// Among puzzles with the chosen badges and difficulty: the one last opened while unsolved, else the first started one, else the first unsolved one this app can play.
const badged=x=>[...filters].every(f=>x.m.f.includes(f))&&(!levels.size||levels.has(levelOf(x)));
const upNext=()=>{const l=lib.find(x=>x.id===settings.last);if(l&&!l.s?.done&&badged(l))return l;const xs=baseOrder().filter(x=>!x.s?.done&&badged(x)&&!x.m.f.includes('Needs SudokuPad'));return xs.find(x=>x.s?.started)||xs[0]};
const baseOrder=()=>lib.slice().sort((a,b)=>(numOf(a)??1e9)-(numOf(b)??1e9)||a.added-b.added);
const fmenu=on=>{$('fmenu').hidden=!on;$('filt').classList.toggle('on',on);$('filt').setAttribute('aria-expanded',on)};
$('filt').onclick=()=>fmenu($('fmenu').hidden);
$('fmenu').onclick=e=>{const b=e.target.closest('button');if(!b)return;const {sf,so,f,lv}=b.dataset;
  if(lv){levels.has(+lv)?levels.delete(+lv):levels.add(+lv);return renderLib()}
  // Unsolved puzzles have no solve time, so Unsolved and a time sort switch each other off.
  if(sf||so){if(sf)settings.sf=sf;else settings.sort=so;if(settings.sf==='todo'&&SORT[settings.sort]?.[2]===solved)sf?settings.sort='num':settings.sf='all';store.set('sp_settings',settings)}else filters.has(f)?filters.delete(f):filters.add(f);renderLib()};
$('fclear').onclick=()=>{settings.sf='all';settings.sort='num';store.set('sp_settings',settings);filters.clear();levels.clear();renderLib()};
$('contl').onclick=e=>{if(eat){eat=false;return}const o=e.target.closest('[data-o]')?.dataset.o;if(o){pushed=true;location.hash=o}};
// A row: title, then setter and badges in grey; a green tick when solved or the filled count when started.
const TICK='<svg class="tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/><path d="m5.6 10.3 3 3 5.8-6.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV='<svg class="chev" viewBox="0 0 8 14" aria-hidden="true"><path d="m1.5 1.5 5 5.5-5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const filled=x=>x.s?x.s.v.filter(Boolean).length-x.m.ng:0;
function trail(x){if(x.s?.done)return `<span class="trail done" aria-label="Solved in ${clockText(x.s.t)}">${TICK}${clockText(x.s.t)}</span>`;const f=Math.min(filled(x),x.m.nf);return f?`<span class="trail" aria-label="${f} of ${x.m.nf} cells filled">${Math.max(1,Math.round(f/x.m.nf*100))}%</span>`:''}
const card=(x,plain)=>{const num=numOf(x),th=x.th?.sig===sig(x)?x.th:null,f=x.m.f.filter(f=>!/×/.test(f)).sort((a,b)=>(b==='Needs SudokuPad')-(a==='Needs SudokuPad'));
  // The setter in grey text, the tags as small capsules after it.
  const l=levelOf(x),sub=(l?`<span class="lvl" role="img" aria-label="${LEVELS[l]}">${bars(l)}</span>`:'')+(x.m.a?`<span class="au">${esc(x.m.a)}</span>`:'')+f.map(t=>`<i${t==='Needs SudokuPad'?' class="need"':''}>${esc(t)}</i>`).join('');
  const acts=plain?'':`<span class="acts">${editing?`${x.s?`<button class="rb" data-r="${x.id}">Reset</button>`:''}<button class="db" data-d="${x.id}">Delete</button>`:`<button class="sb" data-sh="${x.id}">Share</button>`}</span>`;
  return `<li><div class="rowc">${editing&&!plain?`<button class="minus" data-x aria-label="${x.s?'Reset or delete':'Delete'} ${esc(x.m.t)}"></button>`:''}<button class="open" data-o="${x.id}"><svg viewBox="${th?th.vb:'0 0 1 1'}" data-t="${th?'':x.id}" aria-hidden="true">${th?th.h:''}</svg><span><b>${num?num+' · ':''}${esc(x.m.t)}</b>${sub?`<span class="sub">${sub}</span>`:''}</span>${trail(x)}${editing&&!plain?'':CHEV}</button></div>${acts}</li>`};
$('q').oninput=e=>{query=e.target.value.trim();renderLib()};
$('list').onclick=e=>{const o=e.target.closest('[data-o]')?.dataset.o,d=e.target.closest('[data-d]')?.dataset.d,r=e.target.closest('[data-r]')?.dataset.r,sh=e.target.closest('[data-sh]')?.dataset.sh;
  if(eat){eat=false;return}
  if(e.target.closest('[data-x]')){const c=e.target.closest('.rowc');return slideRow(c,-c.nextElementSibling.offsetWidth)}
  if(o&&!editing){pushed=true;location.hash=o}
  if(r)resetLib(r);if(d)delLib(d);if(sh)shareLib(sh)};
// Rows slide left to show Share, by a swipe; in Edit mode the red button slides out Reset and Delete. A tap anywhere else slides an open row back.
let openRow=null,eat=false;
function slideRow(c,to,v=0){c._stop?.();c._stop=spring(parseFloat(c.style.translate)||0,to,v,x=>c.style.translate=Math.abs(x)<.5?'':`${x}px 0`);openRow=to?c:openRow===c?null:openRow}
addEventListener('pointerdown',e=>{eat=false;if(openRow&&!e.target.closest('.acts')){if(!openRow.contains(e.target))slideRow(openRow,0);eat=true}},true);
{let g=null;const L=$('list');
  L.addEventListener('pointerdown',e=>{const c=e.target.closest('.rowc');if(c&&!e.target.closest('.minus'))g={id:e.pointerId,c,x:e.clientX,y:e.clientY,base:parseFloat(c.style.translate)||0,on:false,tr:tracker(),w:c.nextElementSibling.offsetWidth}});
  L.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.id)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.on){if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){g=null;return}if(Math.abs(dx)<10)return;if(dx>0&&!g.base){g=null;return}g.on=true;g.c.setPointerCapture(e.pointerId);g.c._stop?.()}
    g.tr.add(e,dx);let x=Math.min(0,g.base+dx);if(x<-g.w)x=-g.w+(x+g.w)*.3;g.c.style.translate=`${x}px 0`});
  const end=e=>{if(!g||e.pointerId!==g.id)return;const s=g;g=null;
    if(!s.on){if(s.c===openRow)slideRow(s.c,0);return}
    eat=true;const x=parseFloat(s.c.style.translate)||0,v=s.tr.v();slideRow(s.c,v<-.3||v<.3&&x<-s.w/2?-s.w:0,v)};
  L.addEventListener('pointerup',end);L.addEventListener('pointercancel',end)}
const resetLib=async id=>{const x=lib.find(y=>y.id===id);if(x&&await ask(`All progress and the timer for “${x.m.t}” will be cleared.`,'Reset Puzzle')){x.s=null;localStorage.removeItem('sp_s_'+x.id);delete hist[x.id];renderLib()}else if(openRow)slideRow(openRow,0)};
// Share sends the link the puzzle came from; a pasted grid gets a SudokuPad link that carries its digits.
const shareLib=async id=>{const x=lib.find(y=>y.id===id);if(!x)return;if(openRow)slideRow(openRow,0);
  let url=x.src;if(!/^https?:/.test(url)){try{url='https://sudokupad.app/fpuzzles'+LZString.compressToBase64((await decode(url)).slice(4))}catch{return say('This puzzle has no link to share.')}}
  if(navigator.share){try{await navigator.share({title:x.m.t,url});return}catch(e){if(e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(url);say('Link copied.')}catch{say(url)}};
const delLib=async id=>{const x=lib.find(y=>y.id===id);if(x&&(!filled(x)&&!x.s?.t||await ask(`“${x.m.t}” and its progress will be deleted from this device.`,'Delete Puzzle'))){lib=lib.filter(y=>y.id!==id);saveIdx();localStorage.removeItem('sp_s_'+id);idb('readwrite',s=>s.delete(id));renderLib()}else if(openRow)slideRow(openRow,0)};
const impPanel=open=>{const d=$('imppanel');if(open&&!d.open){advUI();d.showModal();d.focus()}else if(!open)shut(d);$('impbtn').setAttribute('aria-expanded',open)};
$('impbtn').onclick=()=>impPanel(true);$('impdone').onclick=()=>impPanel(false);
onBackdrop($('imppanel'),()=>impPanel(false));$('imppanel').onclose=()=>$('impbtn').setAttribute('aria-expanded',false);
// The sheet follows a finger pulled down by its top bar and closes past a third of its height or on a flick.
function dragClose(d,close){let g=null;
  d.addEventListener('pointerdown',e=>{if(e.target.closest('.drag')&&!e.target.closest('button'))g={id:e.pointerId,y:e.clientY,on:false,tr:tracker(),h:d.offsetHeight}});
  d.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.id)return;const dy=e.clientY-g.y;
    if(!g.on){if(dy<8)return;g.on=true;d.setPointerCapture(e.pointerId)}
    g.tr.add(e,dy);d.style.translate=`0 ${Math.max(0,dy)}px`});
  const end=e=>{if(!g||e.pointerId!==g.id)return;const s=g;g=null;if(!s.on)return;const y=Math.max(0,e.clientY-s.y),v=s.tr.v(),go=e.type==='pointerup'&&(y>s.h/3||v>.5)&&v>-.2;
    spring(y,go?s.h:0,v,x=>d.style.translate=`0 ${x}px`,()=>{if(go){d.close();close()}d.style.translate=''})};
  d.addEventListener('pointerup',end);d.addEventListener('pointercancel',end)}
dragClose($('imppanel'),()=>impPanel(false));
const setPanel=open=>{const d=$('setpanel');if(open&&!d.open){d.showModal();d.focus()}else if(!open)shut(d);$('setbtn').setAttribute('aria-expanded',open)};
$('setbtn').onclick=()=>setPanel(true);$('setdone').onclick=()=>setPanel(false);
onBackdrop($('setpanel'),()=>setPanel(false));$('setpanel').onclose=()=>$('setbtn').setAttribute('aria-expanded',false);dragClose($('setpanel'),()=>setPanel(false));
$('pastebtn').onclick=()=>{impPanel(true);$('links').focus()};
$('editbtn').onclick=()=>{editing=!editing;$('lv').classList.toggle('editing',editing);$('editbtn').textContent=editing?'Done':'Edit';$('editbtn').style.fontWeight=editing?600:'';$('editbtn').setAttribute('aria-pressed',editing);renderLib()};
// SudokuPad links are kept in one form, so the same puzzle is never added twice: no beta host, no query except the nogrid setting.
const canon=l=>/^https?:\/\/(beta\.)?sudokupad\.app\//.test(l)?l.replace('://beta.sudokupad.app','://sudokupad.app').replace(/\?(?![^#]*setting-nogrid)[^#]*/,''):l;
// The Sudoku Adventure list ships with the app; its rows show how much of it is on this device.
let busy=false,job=null,advList=null;
const advLoad=async()=>advList||(advList=[...new Set((await (await fetch('adventure.txt')).text()).split(/\s+/).filter(Boolean).map(canon))]);
function advUI(){
  let h;if(!advList)h='<p>The puzzle list needs a connection the first time.</p>';
  else{const N=advList.length,have=new Set(lib.map(x=>x.src)),k=advList.filter(l=>have.has(l)).length,mb=n=>Math.max(1,Math.round(n*1.6/1000)),fmt=n=>n.toLocaleString('en');
    h=job?.adv?`<p>Downloading ${fmt(job.n)} of ${fmt(job.of)}…</p><progress value="${job.n}" max="${job.of}"></progress>`
     :k===N?`<p class="ok">All ${fmt(N)} puzzles are on this device and play offline.</p>`
     :k?`<p>${fmt(k)} of ${fmt(N)} puzzles downloaded.</p><button class="advgo on"${busy?' disabled':''}>Download the other ${fmt(N-k)}</button>`
     :`<p>The full series: ${fmt(N)} puzzles, about ${mb(N)} MB. Download once, then play offline.</p><button class="advgo on"${busy?' disabled':''}>Download all</button>`}
  document.querySelectorAll('.adv').forEach(e=>e.innerHTML=h)}
$('lv').addEventListener('click',async e=>{if(!e.target.closest('.advgo'))return;try{add((await advLoad()).join('\n'),true)}catch{say('Could not load the Sudoku Adventure list.')}});
async function add(text,adv){
  if(busy)return;const msg=say;
  const have=new Set(lib.map(x=>x.src)),all=[...new Set(text.split(/\s+/).filter(Boolean).map(canon))],todo=all.filter(l=>!have.has(l));
  if(!todo.length)return msg(all.length?'Already in your library.':'');
  busy=true;$('imp').disabled=true;
  let ok=0,off=false,batch=[],flushes=0;const bad=[],q=todo.slice(),show=()=>{job={adv,n:ok+bad.length,of:todo.length};if(!adv)$('imp').textContent=`Adding ${job.n} of ${job.of}…`;advUI()};
  const flush=async()=>{if(!batch.length)return;const b=batch;batch=[];await idb('readwrite',s=>{b.forEach(([x,d])=>s.put(d,x.id))});lib.push(...b.map(([x])=>x));saveIdx();if(++flushes%4===0&&!$('lv').hidden)renderLib()};
  const work=async()=>{while(q.length&&!off){const l=q.shift();
    try{const d=await decode(l),p=parse(rawOf(d),l);batch.push([{id:newId(),src:l,added:Date.now(),m:metaOf(p),s:null},d]);ok++;if(batch.length>=25)await flush()}
    catch(e){if(e.offline){off=true;q.unshift(l)}else bad.push(e.message)}
    show()}};
  show();
  try{await Promise.all([work(),work(),work(),work()]);await flush()}catch{bad.push('could not save to this device')}
  busy=false;job=null;$('imp').disabled=false;$('imp').textContent='Add links';if(off&&!adv)$('links').value=q.join('\n');renderLib();
  msg([ok&&`Added ${ok.toLocaleString('en')}.`,todo.length<all.length&&`${all.length-todo.length} already in your library.`,bad.length&&`Failed ${bad.length}: ${[...new Set(bad)].slice(0,3).join('; ')}`,off&&(adv?`Connection lost with ${q.length.toLocaleString('en')} still to download.`:`Connection lost with ${q.length} to go. They are back in the box: tap Add links again.`)].filter(Boolean).join(' '));
}
$('imp').onclick=()=>{const v=$('links').value;$('links').value='';add(v)};
$('exp').onclick=async()=>{
  const keys=await idb('readonly',s=>s.getAllKeys()),vals=await idb('readonly',s=>s.getAll()),data={};keys.forEach((k,i)=>data[k]=vals[i]);
  const name=`sudoku-library-${new Date().toISOString().slice(0,10)}.json`,file=new File([JSON.stringify({app:'sudokuapp',v:2,lib:lib.map(({id,src,added,s})=>({id,src,added,s})),data})],name,{type:'application/json'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('rst').onclick=()=>$('rstfile').click();
$('rstfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text()),ids=new Set(lib.map(x=>x.id)),add=[];
    for(const x of d.lib||[]){const data=d.data?.[x.id]??(x.raw&&'json'+JSON.stringify(x.raw));if(!x.id||ids.has(x.id)||!data)continue;
      add.push([{id:x.id,src:x.src,added:x.added||Date.now(),m:metaOf(parse(rawOf(data),x.src)),s:x.s||null},data])}
    await idb('readwrite',s=>{add.forEach(([x,v])=>s.put(v,x.id))});
    add.forEach(([x])=>{lib.push(x);if(x.s)store.set('sp_s_'+x.id,x.s)});saveIdx();renderLib();say(`Restored ${plural(add.length,'puzzle')}.`)}
  catch{say('That file is not a library backup.')}};

// ---- views ----
// Screens slide like iOS: a puzzle pushes in from the right over the library, which moves a third of the way left under a shade.
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE='cubic-bezier(.32,.72,0,1)',DUR=350;
let lvTop=0,noAnim=true;
const place=x=>{const W=innerWidth;$('pv').style.translate=`${x}px 0`;$('lv').style.translate=`${(x/W-1)*W*.3}px 0`;$('shade').style.opacity=.1*(1-x/W)};
// A screen change always wins over an edge swipe still in progress: iOS can navigate back on its own during the gesture.
let swStop=null,dropSwipe=()=>{};
const clearPlace=()=>{$('pv').style.translate=$('lv').style.translate='';$('shade').style.opacity=0};
function showView(v){const a=$('lv'),b=$('pv'),toPuz=v==='puz';
  swStop?.();swStop=null;dropSwipe();clearPlace();
  if(toPuz?a.hidden&&!b.hidden:b.hidden&&!a.hidden)return;
  if(toPuz&&!a.hidden)lvTop=a.scrollTop;
  a.hidden=b.hidden=false;if(toPuz)b.scrollTop=0;else a.scrollTop=lvTop;
  const done=()=>{(toPuz?a:b).hidden=true;a.style.translate=b.style.translate='';$('shade').style.opacity=0};
  if(noAnim||reduced()){noAnim=false;return done()}
  const W=innerWidth,o={duration:DUR,easing:EASE};
  b.animate([{translate:`${toPuz?W:0}px 0`},{translate:`${toPuz?0:W}px 0`}],o);
  $('shade').animate([{opacity:toPuz?0:.1},{opacity:toPuz?.1:0}],o);
  a.animate([{translate:`${toPuz?0:-W*.3}px 0`},{translate:`${toPuz?-W*.3:0}px 0`}],o).onfinish=done}
// A damped spring with no bounce, seeded with the release velocity (px/ms).
function spring(from,to,v,step,done){let x=from,vel=v*1000,last=performance.now(),stop=false;const k=400,c=2*Math.sqrt(k);
  const f=t=>{if(stop)return;const dt=Math.min(.032,(t-last)/1000);last=t;vel+=(-k*(x-to)-c*vel)*dt;x+=vel*dt;
    if(Math.abs(x-to)<.5&&Math.abs(vel)<20){step(to);done?.();return}step(x);requestAnimationFrame(f)};requestAnimationFrame(f);return ()=>stop=true}
// Velocity over the last 100 ms of moves.
const tracker=()=>{const pts=[];return{add(e,x){pts.push([e.timeStamp,x]);while(pts.length>2&&e.timeStamp-pts[0][0]>100)pts.shift()},v(){const a=pts[0],b=pts.at(-1);return a&&b&&b[0]>a[0]?(b[1]-a[1])/(b[0]-a[0]):0}}};
// In the home-screen app a swipe from the left edge goes back, following the finger. Safari tabs keep their own edge swipe.
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
{let sw=null;const pv=$('pv');dropSwipe=()=>{sw=null};
  pv.addEventListener('pointerdown',e=>{if(standalone&&e.pointerType!=='mouse'&&e.clientX<=20&&!sw)sw={id:e.pointerId,x:e.clientX,y:e.clientY,on:false,tr:tracker()}});
  pv.addEventListener('pointermove',e=>{if(!sw||e.pointerId!==sw.id)return;const dx=e.clientX-sw.x,dy=e.clientY-sw.y;
    if(!sw.on){if(Math.abs(dy)>10&&Math.abs(dy)>dx){sw=null;return}if(dx<10)return;sw.on=true;pv.setPointerCapture(e.pointerId);menu(false);$('lv').hidden=false;$('lv').scrollTop=lvTop}
    sw.tr.add(e,dx);place(Math.max(0,dx))});
  const end=e=>{if(!sw||e.pointerId!==sw.id)return;const s=sw;sw=null;if(!s.on)return;
    const W=innerWidth,x=Math.max(0,e.clientX-s.x),v=s.tr.v(),go=e.type==='pointerup'&&(x>W*.4||v>.4)&&v>-.2;
    const n=routeN;swStop=spring(x,go?W:0,v,place,()=>{swStop=null;if(n!==routeN)return clearPlace();if(go){noAnim=true;back()}else{$('lv').hidden=true;clearPlace()}})};
  pv.addEventListener('pointerup',end);pv.addEventListener('pointercancel',end)}
let routeN=0;
async function route(){
  const n=++routeN,x=lib.find(y=>y.id===location.hash.slice(1));
  if(cur&&cur!==x){save();delete cur.p}
  if(x){try{await loadP(x)}catch{return location.replace('#')}if(n===routeN)openPuzzle(x)}
  else{cur=null;st=null;renderLib();showView('lib')}
}
addEventListener('hashchange',route);
const back=()=>{if(pushed){pushed=false;history.back()}else location.replace('#')};

function openPuzzle(x){
  const N=x.p.R*x.p.C;cur=x;if(settings.last!==x.id){settings.last=x.id;store.set('sp_settings',settings)}st=x.s||fresh(N);if(!st.cr||st.v.length!==N)st=fresh(N);
  hist[x.id]=hist[x.id]||{u:[],r:[]};sel=new Set();wonFlash=false;lift();live();
  const num=numOf(x);$('ttl').textContent=(num?num+' · ':'')+x.p.title;$('by').textContent=x.p.author?'by '+x.p.author:'';
  const l=levelOf(x);$('ctags').innerHTML=(l?`<i>${bars(l)}${LEVELS[l]}</i>`:'')+x.m.f.map(t=>`<i${t==='Needs SudokuPad'?' class="need"':''}>${esc(t)}</i>`).join('');
  $('rulestxt').textContent=x.p.rules||'Normal sudoku rules apply.';
  $('needtxt').hidden=!x.p.need&&!x.p.tip;$('needtxt').textContent=x.p.need?`This puzzle needs ${x.p.need}, which this app can’t do yet. Open it in SudokuPad to play it fully.`:x.p.tip||'';
  const link=/^https?:/.test(x.src||'')?x.src:'';$('splink').hidden=!link;if(link)$('splink').href=link;
  menu(false);kcShow(false);showWon(false);setMsg();showCard(!st.started);renderModes();showClock();draw();showView('puz');
}
function showCard(on){$('card').hidden=!on;$('info').classList.toggle('on',on);$('start').textContent=st.started?'Continue':'Start'}
const start=()=>{st.started=true;save();showCard(false)};
$('cshare').onclick=()=>shareLib(cur.id);
const reset=async()=>{if(!await ask('All digits, marks, colours and the timer for this puzzle will be cleared.','Reset Puzzle'))return;
  showWon(false);pushUndo();st=fresh(cur.p.R*cur.p.C);st.started=true;bad.clear();save();setMsg();showClock();draw();showCard(false)};
function setMsg(t,cls=''){const m=$('msg');
  if(t===undefined){if(st.done){t=`Solved in ${clockText(st.t)}`;cls='done'}else if(cur.p.unsupported.length){t='Not drawn yet: '+cur.p.unsupported.join(', ');cls='warn'}else t=''}
  m.textContent=t;m.className=cls}
const save=()=>{if(!cur)return;cur.s=st;store.set('sp_s_'+cur.id,st)};

// ---- timer ----
function showClock(){$('clock').textContent=st?clockText(st.t||0):''}
setInterval(()=>{if(cur&&st.started&&!st.done&&!$('pv').hidden&&$('card').hidden&&document.visibilityState==='visible'){st.t=(st.t||0)+1;showClock();if(st.t%5===0)save()}},1000);
document.addEventListener('visibilitychange',()=>{if(cur)save()});

// ---- input ----
const arrow=f=>`<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"${f}><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 4 9l5 5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></g></svg>`;
const MODES=[['digit','Digit'],['corner','Corner'],['centre','Centre'],['colour','Colour']];
const T=(x,y,t,s=6.5,w=500)=>`<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" text-anchor="middle" fill="currentColor">${t}</text>`;
const ICONS={digit:T(12,16.6,'5',12,600),corner:T(7.4,9.6,'1')+T(16.6,9.6,'2')+T(7.4,18.6,'3'),centre:T(12,14.3,'123'),
  colour:'<path d="M4 4h8v8H4z" fill="#ff9a9a"/><path d="M12 4h8v8h-8z" fill="#ffd27a"/><path d="M4 12h8v8H4z" fill="#8fd3ff"/><path d="M12 12h8v8h-8z" fill="#9be89b"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">${ICONS[k]}<rect x="3.5" y="3.5" width="17" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
function renderModes(){
  $('modes').innerHTML=MODES.map(([k,l])=>`<button data-m="${k}" class="${mode===k?'on':''}" aria-label="${l}" title="${l}">${icon(k)}</button>`).join('');
  // Colour mode shows eight colours and No colour, a slice that means "or something else".
  const NOCOL='<button data-k="x" class="sw nocol" aria-label="No colour" title="No colour: this cell may also be another colour"><i></i></button>';
  const dk=d=>mode==='colour'?d===9?NOCOL:`<button data-k="${d}" class="sw" style="--c:${COLS[d]}" aria-label="Colour ${d}"><i></i></button>`:`<button data-k="${d}">${d}</button>`;
  const side=['<button data-k="del" class="side" aria-label="Erase" title="Erase"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 5H20a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H8.5L2.5 12z"/><path d="m11.5 9.5 5 5m0-5-5 5"/></g></svg></button>',`<button data-a="undo" class="side" aria-label="Undo" title="Undo">${arrow('')}</button>`,`<button data-a="redo" class="side" aria-label="Redo" title="Redo">${arrow(' style="scale:-1 1"')}</button>`];
  // Puzzles that use the digit 0 get a 0 key on top of the side column, so the board keeps its size.
  const extra=mode!=='colour'&&cur?.p.zero?'<button data-k="0">0</button>':'';
  $('pad').innerHTML=`<div class="keys">${[1,2,3,4,5,6,7,8,9].map(dk).join('')}</div><div class="sidec${extra?' four':''}">${extra}${side.join('')}</div>`;fadeKeys();
}
const setMode=m=>{mode=m;renderModes()};
// Buttons act on pointerup: after a drag on the board (touch-action:none) Chromium drops the next tap's click.
function press(b){const d=b.dataset;if(d.m)setMode(d.m);else if(d.k)key(d.k);else if(d.a)key(d.a);else if(b.id==='back')back();else if(b.id==='info')key('rules');else if(b.id==='chk')key('check');else if(b.id==='calc')kcShow(!kcOpen);else if(b.id==='kcx')kcShow(false);else if(b.id==='krep'){st.krep=!kcRep();save();b.setAttribute('aria-pressed',st.krep);kcRender()}else if(d.kc)kcToggle(d.kc);else if(b.id==='start')start();else if(b.id==='more')menu($('menu').hidden);else if(b.id==='mreset'){menu(false);reset()}else if(b.id==='wonview')showWon(false);else if(b.id==='wonlib'){showWon(false);back()}else if(b.id==='wonnext'){showWon(false);location.replace('#'+b.dataset.id)}}
const menu=on=>{if(on){const ns=!cur?.p.solution;$('wrong').disabled=ns;$('wrongnote').hidden=!ns}$('menu').hidden=!on;$('more').setAttribute('aria-expanded',on);$('more').classList.toggle('on',on)};
// Three switches for all puzzles: rule conflicts, digits that differ from the solution, and removing pencil marks a placed digit rules out (on unless switched off).
$('live').checked=!!settings.live;$('wrong').checked=!!settings.wrong;$('auto').checked=settings.auto!==false;
['live','wrong','auto'].forEach(k=>$(k).onchange=e=>{settings[k]=e.target.checked;store.set('sp_settings',settings);if(cur){live();draw()}});
// A tap outside an open menu only closes it, as on iOS: the tap goes no further.
let swallow=false;
addEventListener('pointerdown',e=>{swallow=false;const m=!$('menu').hidden&&!e.target.closest('#menu,#more'),f=!$('fmenu').hidden&&!e.target.closest('#fmenu,#filt');
  if(m||f){if(m)menu(false);if(f)fmenu(false);swallow=true;e.stopPropagation()}},true);
addEventListener('pointerup',e=>{if(swallow)e.stopPropagation()},true);
addEventListener('click',e=>{if(swallow){swallow=false;e.stopPropagation();e.preventDefault()}},true);
{let down=null;const pv=$('pv');
  pv.addEventListener('pointerdown',e=>{down=e.target.closest('button')});
  pv.addEventListener('pointerup',e=>{const b=e.target.closest('button');if(b&&b===down&&(e.pointerType!=='mouse'||e.button===0))press(b);down=null});
  pv.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&e.detail===0)press(b)})}
const H=()=>hist[cur.id];
function pushUndo(){H().u.push(JSON.stringify(st));H().r=[];if(H().u.length>500)H().u.shift()}
function restore(from,to){if(!from.length)return;to.push(JSON.stringify(st));const t=st.t,started=st.started,kx=st.kx,lit=st.lit;st=JSON.parse(from.pop());st.t=t;st.started=started;st.kx=kx;st.lit=lit;lift();live();save();setMsg();draw()}
const wrongCells=()=>{const s=cur.p.solution;return s?st.v.map((x,i)=>x&&s[i]&&x!==s[i]?i:-1).filter(i=>i>=0):[]};
const live=()=>{bad=settings.live?conflicts():new Set();if(settings.wrong)wrongCells().forEach(i=>bad.add(i))};
// Cells that can't share a digit with cell i: its rows, columns, regions, no-repeat cages and extra regions.
function peers(i){const p=cur.p;if(!p._peers){p._peers=[];const add=g=>g.forEach(a=>g.forEach(b=>{if(a!==b)(p._peers[a]=p._peers[a]||new Set()).add(b)}));
  p.groups.forEach(add);(p.chk.diag||[]).forEach(add);(p.chk.extra||[]).forEach(add)}return p._peers[i]||new Set()}
// Fog cleared by play is kept with the progress, so it stays cleared after an erase or undo.
const lift=()=>{if(cur.p.fog)st.lit=[...litOf(cur.p,st)]};
function edit(fn){if(!st.started){st.started=true;showCard(false)}pushUndo();fn();lift();live();if(st.done&&!complete())st.done=false;save();autoSolve();setMsg();draw()}
// The last digit placement that cleared pencil marks, so an erase straight after it can offer undo instead.
let placed=null;
const selKey=()=>[...sel].filter(i=>!cur.p.given[i]).sort((a,b)=>a-b).join();
function apply(d){
  if(!cur||!sel.size)return;const G=cur.p.given,cells=[...sel].filter(i=>!G[i]);let cut=0;
  // A digit typed into several empty cells at once becomes a centre mark in each.
  const m=mode==='digit'&&cells.filter(i=>!st.v[i]).length>1?'centre':mode;
  edit(()=>{
    if(m==='digit'){const all=cells.every(i=>st.v[i]===d);cells.forEach(i=>st.v[i]=all?0:d);
      if(!all&&settings.auto!==false){const ch=String(d%10);cells.forEach(i=>peers(i).forEach(j=>{const n=st.cr[j].length+st.ce[j].length;st.cr[j]=st.cr[j].replace(ch,'');st.ce[j]=st.ce[j].replace(ch,'');cut+=n-st.cr[j].length-st.ce[j].length}))}}
    else if(m==='colour'){const ch=String(d),all=[...sel].every(i=>colsOf(st.co[i]).includes(ch));
      [...sel].forEach(i=>{let k=colsOf(st.co[i]).replace(ch,'');if(!all)k=[...k+ch].sort((a,b)=>(a==='x')-(b==='x')||a.localeCompare(b)).join('');st.co[i]=k})}
    else{const f=m==='corner'?'cr':'ce',emp=cells.filter(i=>!st.v[i]),all=emp.every(i=>st[f][i].includes(String(d%10)));
      const ch=String(d%10);emp.forEach(i=>{let s=st[f][i].replace(ch,'');if(!all)s=[...s+ch].sort().join('');st[f][i]=s})}});
  placed=cut?{id:cur.id,n:H().u.length,cells:selKey(),cut}:null;
}
const erase=()=>edit(()=>sel.forEach(i=>{if(mode==='colour'){st.co[i]='';return}if(cur.p.given[i])return;if(st.v[i])st.v[i]=0;else if(st.cr[i]||st.ce[i]){st.cr[i]='';st.ce[i]=''}else st.co[i]=''}));
function key(k){
  if(!cur)return;
  if(mode==='colour'&&k==='9')k='x';
  if(/^[1-9]$/.test(k))return apply(+k);
  if(k==='0'&&cur.p.zero&&mode!=='colour')return apply(10);
  if(k==='x'&&mode==='colour')return apply('x');
  if(k==='del'&&sel.size){const P=placed;
    if(P&&mode!=='colour'&&P.id===cur.id&&P.n===H().u.length&&P.cells===selKey())
      return ask(`Placing this digit also removed it from ${plural(P.cut,'pencil mark')}.`,'Undo and Restore Marks','Erase Only').then(r=>{if(r===true)key('undo');else if(r==='alt')erase()});
    erase()}
  if(k==='undo')restore(H().u,H().r);
  if(k==='redo')restore(H().r,H().u);
  if(k==='check'){menu(false);check()}
  if(k==='rules')showCard($('card').hidden);
}
// Cells the solution marks '?' (stars in star battle sudokus) hold no digit and may stay empty.
const complete=()=>st.v.every((x,i)=>x||!cur.p.play[i]||cur.p.opt?.[i]);
// Rule checks by type over a grid of values v (0 = empty). base is rows, columns, regions and no-repeat cages; the rest are variant types.
function checks(p,v,use=k=>!p.off?.includes(k)){
  // The digit 0 is stored as 10, so 0 can still mean an empty cell; n gives a cell's number.
  const b=new Set(),C=p.C,K=p.chk,n=i=>v[i]%10,mn=p.zero?0:1,mark=a=>a.forEach(i=>b.add(i)),val=a=>a.map(n);
  const sum=a=>a.reduce((s,i)=>s+n(i),0),full=a=>a.every(i=>v[i]);
  const dup=g=>{const seen={};g.forEach(i=>{if(!v[i])return;if(seen[v[i]]!==undefined){b.add(i);b.add(seen[v[i]])}seen[v[i]]=i})};
  const total=(ids,t)=>{if(t===''||isNaN(t=+t)||!ids.length)return;const f=ids.filter(i=>v[i]),s=sum(f);if(full(ids)?s!=t:s+(ids.length-f.length)*mn>t)mark(f)};
  const pair=(a,c,ok)=>{if(v[a]&&v[c]&&!ok(n(a),n(c))){b.add(a);b.add(c)}};
  const on=k=>{const x=K[k];return (Array.isArray(x)?x.length:x)&&use(k)};
  if(use('base'))p.groups.forEach(dup);
  if(on('killer'))K.killer.forEach(o=>total(o.c,o.v));
  if(on('lk'))K.lk.forEach(o=>total(o.c,o.v));
  if(on('thermo'))K.thermo.forEach(ids=>ids.forEach((i,x)=>ids.forEach((j,y)=>{if(y>x&&v[i]&&v[j]&&n(j)-n(i)<y-x){b.add(i);b.add(j)}})));
  if(on('arrow'))K.arrow.forEach(a=>{if(!a.b.length||!full(a.b))return;const t=+val(a.b).join('');
    a.l.forEach(l=>{const ids=l.filter(i=>!a.b.includes(i)),f=ids.filter(i=>v[i]),s=sum(f);if(full(ids)?s!==t:s+(ids.length-f.length)*mn>t)mark([...a.b,...f])})});
  if(on('kropki'))K.kropki.forEach(([a,c,k,d])=>pair(a,c,(x,y)=>k?Math.max(x,y)===d*Math.min(x,y):Math.abs(x-y)===d));
  if(on('xv'))K.xv.forEach(([a,c,t])=>pair(a,c,(x,y)=>x+y===(t==='X'?10:5)));
  if(on('odd'))K.odd.forEach(i=>{if(v[i]&&n(i)%2===0)b.add(i)});
  if(on('even'))K.even.forEach(i=>{if(v[i]&&n(i)%2)b.add(i)});
  if(on('between'))K.between.forEach(ids=>{const e=[ids[0],ids.at(-1)];if(ids.length<3||!full(e))return;const lo=Math.min(...val(e)),hi=Math.max(...val(e));
    ids.slice(1,-1).forEach(i=>{if(v[i]&&(n(i)<=lo||n(i)>=hi))mark([i,...e])})});
  if(on('renban'))K.renban.forEach(ids=>{dup(ids);const f=ids.filter(i=>v[i]);if(f.length&&Math.max(...val(f))-Math.min(...val(f))>=ids.length)mark(f)});
  if(on('whisper'))K.whisper.forEach(({c:ids,w})=>ids.forEach((i,x)=>x&&pair(ids[x-1],i,(a,c)=>apart(a,c,w))));
  if(on('pal'))K.pal.forEach(ids=>ids.forEach((i,x)=>pair(i,ids[ids.length-1-x],(a,c)=>a===c)));
  if(on('seq'))K.seq.forEach(ids=>{const f=ids.map((i,x)=>[x,i]).filter(([,i])=>v[i]);if(f.length<2)return;
    const [[x0,i0],[x1,i1]]=f,d=(n(i1)-n(i0))/(x1-x0);if(!Number.isInteger(d)||!d||f.some(([x,i])=>n(i)!==n(i0)+d*(x-x0)))mark(f.map(([,i])=>i))});
  if(on('rsum'))K.rsum.forEach(ids=>{const seg=[];ids.forEach((i,x)=>{if(!x||p.reg[i]!==p.reg[ids[x-1]])seg.push([]);seg.at(-1).push(i)});
    const done=seg.filter(full);if(new Set(done.map(sum)).size>1)done.forEach(mark)});
  if(on('diag'))K.diag.forEach(dup);
  if(on('extra'))K.extra.forEach(dup);
  const near=(dr,dc,bad)=>{for(let i=0;i<v.length;i++){if(!v[i])continue;const r=i/C|0,c=i%C;
    for(const[x,y]of[[dr,dc],[dc,-dr],[-dr,-dc],[-dc,dr]]){const r2=r+x,c2=c+y,j=r2*C+c2;if(r2>=0&&c2>=0&&r2<p.R&&c2<C&&v[j]&&bad(n(i),n(j))){b.add(i);b.add(j)}}}};
  const same=(x,y)=>x===y;
  if(on('king'))near(1,1,same);
  if(on('knight')){near(1,2,same);near(2,1,same)}
  if(on('noncon'))near(0,1,(x,y)=>Math.abs(x-y)===1);
  return b;
}
const conflicts=()=>checks(cur.p,st.v);
const wrongCount=()=>{const s=cur.p.solution;return s?st.v.filter((x,i)=>x&&s[i]&&x!==s[i]).length:0};
// After a solve: the time, the next puzzle to play and a way back to the grid.
function showWon(on){const w=$('won');w.hidden=!on;if(!on)return;$('wontime').textContent=`in ${clockText(st.t)}`;const n=upNext();$('wonnext').hidden=!n||n===cur;$('wonnext').dataset.id=n?.id||''}
function autoSolve(){
  if(st.done||!complete()||conflicts().size||wrongCount())return;
  st.done=true;st.at=Date.now();save();wonFlash=true;const x=cur;setTimeout(()=>{wonFlash=false;if(cur===x&&st.done)showWon(true)},1200);
  if(navigator.vibrate)navigator.vibrate(30);
}
// Check marks in red, until the next change, the digits that differ from the solution, or rule conflicts when the puzzle has no solution, and sums up in the banner.
function check(){
  const p=cur.p,filled=st.v.filter((x,i)=>x&&!p.given[i]&&p.play[i]&&!p.opt?.[i]).length,open=p.play.filter((x,i)=>x&&!p.given[i]&&!p.opt?.[i]).length;
  bad=p.solution?new Set(wrongCells()):conflicts();draw();
  if(st.done)return say(`Solved in ${clockText(st.t)}.`);
  if(!filled)return say('Nothing to check yet.');
  const n=bad.size;
  if(p.solution)return say(n?`${n} ${n===1?'digit is':'digits are'} wrong, marked in red.`:`All correct so far: ${filled} of ${open} cells filled.`);
  say(n?`${plural(n,'cell')} ${n===1?'breaks':'break'} a rule, marked in red. This puzzle has no solution to compare with.`:`No rule conflicts so far: ${filled} of ${open} cells filled. This puzzle has no solution to compare with.`);
}
// selection by pointer drag
const sv=$('board');let drag=false,adding=true,lastTap={i:-1,t:0};
const cellAt=e=>{const b=sv.getBoundingClientRect(),{R,C,vb:[vx,vy,vw,vh],play}=cur.p,x=Math.floor(vx+(e.clientX-b.left)/b.width*vw),y=Math.floor(vy+(e.clientY-b.top)/b.height*vh);
  return x>=0&&y>=0&&x<C&&y<R&&play[y*C+x]?y*C+x:null};
sv.addEventListener('pointerdown',e=>{if(!cur)return;const i=cellAt(e);if(i===null)return;drag=true;
  // A double tap on a digit selects every cell holding that digit; on an empty cell with one colour, every cell with that colour.
  const dbl=lastTap.i===i&&e.timeStamp-lastTap.t<350,d=st.v[i]%10,c=colsOf(st.co[i]).replace(/x/g,'');lastTap={i,t:e.timeStamp};
  if(dbl&&(st.v[i]||c.length===1)&&!(e.ctrlKey||e.metaKey||e.shiftKey)){sel.clear();
    if(st.v[i])st.v.forEach((x,j)=>{if(x&&x%10===d)sel.add(j)});else st.co.forEach((x,j)=>{if(colsOf(x).includes(c))sel.add(j)});
    drag=false;lastTap.i=-1;draw();return}
  if(!(e.ctrlKey||e.metaKey||e.shiftKey)){if(sel.size===1&&sel.has(i)){sel.clear();drag=false;draw();return}sel.clear()}
  adding=!sel.has(i)||!(e.ctrlKey||e.metaKey);adding?sel.add(i):sel.delete(i);draw()});
sv.addEventListener('pointermove',e=>{if(!drag)return;const i=cellAt(e);if(i!==null&&sel.has(i)!==adding){adding?sel.add(i):sel.delete(i);draw()}});
addEventListener('pointerup',()=>drag=false);addEventListener('pointercancel',()=>drag=false);
addEventListener('keydown',e=>{if(e.target.tagName==='TEXTAREA'||e.target.tagName==='INPUT'||!cur||$('pv').hidden||$('asheet').open)return;
  if(/^[0-9]$/.test(e.key)){key(e.key);e.preventDefault()}
  else if(e.key==='Backspace'||e.key==='Delete')key('del');
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){key(e.shiftKey?'redo':'undo');e.preventDefault()}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){key('redo');e.preventDefault()}
  else if(e.key===' '){const i=MODES.findIndex(m=>m[0]===mode);setMode(MODES[(i+1)%4][0]);e.preventDefault()}
  else if(e.key==='Escape'){sel.clear();draw()}
  else if(e.key.startsWith('Arrow')&&sel.size){const {R,C,play}=cur.p,d={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];let j=[...sel].pop();
    for(let k=0;k<R*C;k++){const r=j/C|0,c=j%C;j=((r+d[0]+R)%R)*C+(c+d[1]+C)%C;if(play[j])break}
    if(!e.shiftKey)sel.clear();sel.add(j);draw();e.preventDefault()}});
document.addEventListener('touchstart',()=>{},{passive:true});
renderModes();init();advLoad().then(advUI,()=>{});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
}
