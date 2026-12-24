/* ---------- Факторы формирования ликвидности ---------- */
const FAC={mode:'def',view:'cum',rp:'compact'};
const FAC_LINK={d:'по дням',m:'по месяцам',q:'по кварталам',y:'по годам',last:'на дату',avg:'среднее по дням периода'};
const F_EFF=new Map();
let FEFF_FIRST=null;
(function(){
  let bi=0;
  for(const r of F){
    while(bi<B.length && B[bi][0]<=r[0]) bi++;
    if(bi<B.length){
      F_EFF.set(B[bi][0],r);
      if(!FEFF_FIRST) FEFF_FIRST=B[bi][0];
    }
  }
})();
const OLDF=__OLDF__.map(l=>{const p=l.split('|'); const eff=p[0], date=p[1]; const n=p.slice(2).map(Number);
  // date|cash|rp|debt|dep|repo|minfin|cbrfx|cbops|reserve_reg|d_rr|int_f
  // -> same shape as F row: [date,v0..v7] with v0 cash, v1 rp, v2 debt, v3 dep, v4 repo, v5 minfin, v6 cbrfx, v7 cbops
  return {eff:eff,row:[date,n[0],n[1],n[2],n[3],n[4],n[5],n[6],n[7]],extra:{rr:n[9],int:n[10]}};
});
OLDF.forEach(o=>{ F_EFF.set(o.eff,o.row); if(!FEFF_FIRST || o.eff<FEFF_FIRST) FEFF_FIRST=o.eff; });
const NEWF=__NEWF__;
const NEW_EFF=new Map();
OLDF.forEach(o=>NEW_EFF.set(o.eff,o.extra));
NEWF.forEach(r=>NEW_EFF.set(r[0],{rr:r[1],int:r[2]}));
function facSign(mode){ return mode==='def'?-1:1; }
function facComps(mode){
  const arr=[{id:'cash',name:'Наличные деньги',short:'Наличные',c:'#ff5a3c',calc:f=>f[1]}];
  if(FAC.rp==='expanded'){
    arr.push(
      {id:'fx',name:'Операции с валютой (Минфин + ЦБ)',short:'Валюта',c:'#ffb020',calc:f=>f[6]+f[7]},
      {id:'fk',name:'Средства Федерального казначейства',short:'Средства ФК',c:'#0fb5a5',calc:f=>f[4]+f[5]},
      {id:'debt',name:'Госдолг (внутренний)',short:'Госдолг',c:'#7a5cff',calc:f=>f[3]},
      {id:'budget',name:'Бюджетный канал (прочие операции бюджета)',short:'Бюджетный канал',c:'#8b93a8',calc:f=>f[2]-f[3]-f[4]-f[5]-f[6]}
    );
  }else{
    arr.push(
      {id:'rp',name:'Остатки бюджета и прочие операции',short:'Остатки бюджета',c:'#2447ff',calc:f=>f[2]},
      {id:'cbrfx',name:'Операции ЦБ на валютном рынке',short:'ЦБ на валюте',c:'#ffb020',calc:f=>f[7]}
    );
  }
  if(mode==='def'){
    arr.push(
      {id:'rr',name:'Рост требований к обязательным резервам',short:'Обязательные резервы',c:'#2fa84f',calc:(f,x)=>-(x?x.rr:0)},
      {id:'interest',name:'Оценка расходов банков по операциям с ЦБ',short:'Проценты по операциям с ЦБ',c:'#d94f8a',calc:(f,x)=>-(x?x.int:0)}
    );
  }else{
    arr.push({id:'cb',name:'Операции ЦБ по предоставлению/абсорбированию',short:'Операции ЦБ',c:'#8ecb00',calc:f=>f[8]});
  }
  return arr;
}
function weightFn(idxs,agg){
  const n=idxs.length;
  if(agg==='last'){
    const L=idxs[n-1];
    return s=> s<=L ? 1 : 0;
  }
  return s=>{
    let lo=0, hi=n;
    while(lo<hi){ const mid=(lo+hi)>>1; if(idxs[mid]<s) lo=mid+1; else hi=mid; }
    return (n-lo)/n;
  };
}
function buildFacModelFrom(mode,comps){
  const sign=facSign(mode);
  const N=B.length;
  const dc=comps.map(()=>new Float64Array(N));
  const actual=new Float64Array(N), resid=new Float64Array(N);
  const ti=mode==='def'?1:13;
  for(let i=1;i<N;i++){
    const f=F_EFF.get(B[i][0]);
    const x=NEW_EFF.get(B[i][0]);
    const a=B[i][ti]-B[i-1][ti];
    actual[i]=a;
    let sum=0;
    for(let ci=0;ci<comps.length;ci++){
      const v=f?sign*comps[ci].calc(f,x):0;
      dc[ci][i]=v; sum+=v;
    }
    resid[i]=a-sum;
  }
  return {comps:comps,dailyComp:dc,dailyRes:resid,dailyActual:actual};
}
const FAC_MODELS={};
function facModel(mode){
  const key=mode+'|'+FAC.rp;
  if(!FAC_MODELS[key]) FAC_MODELS[key]=buildFacModelFrom(mode, facComps(mode));
  return FAC_MODELS[key];
}
function facTableDefs(mode){
  const defs=[
    {id:'cash',label:'Наличные',level:0,calc:f=>f[1]},
    {id:'budget',label:'Бюджетный канал',level:1,group:'budgetOps',calc:f=>f[2]-f[3]-f[4]-f[5]-f[6]},
    {id:'fk',label:'ФК',level:1,group:'budgetOps',calc:f=>f[4]+f[5]},
    {id:'debt',label:'Госдолг',level:1,group:'budgetOps',calc:f=>f[3]},
    {id:'minfin',label:'Операции с валютой',level:1,group:'budgetOps',calc:f=>f[6]},
    {id:'cbrfx',label:'Операции с валютой ЦБ',level:0,calc:f=>f[7]}
  ];
  if(mode==='def'){
    defs.push(
      {id:'rr',label:'Рост требований к обязательным резервам',level:0,calc:(f,x)=>-(x?x.rr:0)},
      {id:'interest',label:'Оценка расходов банков по операциям с ЦБ',level:0,calc:(f,x)=>-(x?x.int:0)}
    );
  }else{
    defs.push({id:'cb',label:'Операции ЦБ по предоставлению/абсорбированию',level:0,calc:f=>f[8]});
  }
  return defs;
}
const FAC_TBL_MODELS={};
function facTableModel(mode){
  if(!FAC_TBL_MODELS[mode]) FAC_TBL_MODELS[mode]=buildFacModelFrom(mode, facTableDefs(mode));
  return FAC_TBL_MODELS[mode];
}

function facPrevBucketIdxs(firstBucket){
  const gran=MAIN.gran, firstKey=firstBucket.key, firstIdx=firstBucket.idxs[0];
  if(firstIdx<=0) return null;
  if(gran==='d') return [firstIdx-1];
  let p=firstIdx-1;
  while(p>=0 && bucketKey(B[p][0],gran)===firstKey) p--;
  if(p<0) return null;
  const pk=bucketKey(B[p][0],gran);
  let start=p;
  while(start>0 && bucketKey(B[start-1][0],gran)===pk) start--;
  const a=[]; for(let j=start;j<=p;j++) a.push(j);
  return a;
}
function factorCalcFor(model){
  let a=MAIN.from, b=MAIN.to;
  if(a>b){ const t=a; a=b; b=t; }
  const selected=[];
  for(let i=0;i<B.length;i++){ if(B[i][0]>=a && B[i][0]<=b) selected.push(i); }
  if(!selected.length) return {buckets:[]};
  const groups=[], map=new Map();
  for(const i of selected){
    const key=bucketKey(B[i][0],MAIN.gran);
    let g=map.get(key);
    if(!g){ g={key:key,idxs:[]}; map.set(key,g); groups.push(g); }
    g.idxs.push(i);
  }
  const fb=groups.filter(g=>B[g.idxs[g.idxs.length-1]][0]>=FEFF_FIRST);
  if(!fb.length) return {buckets:[]};
  const out=[];
  let prevIdxs=facPrevBucketIdxs(fb[0]);
  for(let bi=0; bi<fb.length; bi++){
    const g=fb[bi], curIdxs=g.idxs;
    const wCur=weightFn(curIdxs,MAIN.agg);
    const wPrev=prevIdxs?weightFn(prevIdxs,MAIN.agg):null;
    const sMin=prevIdxs?Math.max(1,prevIdxs[0]):Math.max(1,curIdxs[0]);
    const sMax=curIdxs[curIdxs.length-1];
    const comps=new Array(model.comps.length).fill(0);
    let resid=0, actualSum=0;
    for(let s=sMin;s<=sMax;s++){
      const c=wCur(s)-(wPrev?wPrev(s):0);
      if(!c) continue;
      actualSum+=c*model.dailyActual[s];
      for(let ci=0;ci<comps.length;ci++) comps[ci]+=c*model.dailyComp[ci][s];
      resid+=c*model.dailyRes[s];
    }
    out.push({key:g.key,n:curIdxs.length,start:B[curIdxs[0]][0],end:B[curIdxs[curIdxs.length-1]][0],comps:comps,resid:resid,actual:actualSum});
    prevIdxs=curIdxs;
  }
  return {buckets:out};
}
function factorCalc(){ return factorCalcFor(facModel(FAC.mode)); }

function facLegend(mode){
  const comps=facModel(mode).comps;
  let h=comps.map(c=>'<span><i style="background:'+c.c+'"></i>'+c.name+'</span>').join('');
  if(FAC.view==='cum'){
    h+='<span><span style="display:inline-block;width:22px;border-top:2.5px dashed #101014;vertical-align:middle"></span>Необъяснённый фактор</span>';
    h+='<span><span style="display:inline-block;width:22px;border-top:2.5px solid #101014;vertical-align:middle"></span>Итого (фактическое изменение)</span>';
  }else{
    h+='<span><i style="background:repeating-linear-gradient(45deg,#101014 0 2px,#e6e6ea 2px 5px)"></i>Необъяснённый фактор</span>';
  }
  document.getElementById('facLegend').innerHTML=h;
}
function facTipInfo(mode){
  return mode==='def'?'изменение дефицита':'изменение корсчетов';
}
function mountFac(svgHtml,comps,buckets,yOf,hoverHtml){
  const box=document.getElementById('chartFac');
  box.innerHTML=svgHtml;
  const svg=box.querySelector('svg'), hit=box.querySelector('#facHit'), hov=box.querySelector('#facHover');
  const n=buckets.length;
  function move(clientX,clientY){
    const rect=svg.getBoundingClientRect();
    const sx=(clientX-rect.left)*(960/rect.width);
    let idx, xx;
    if(FAC.view==='cum'){
      const padL=64, plotW=960-64-28;
      idx=n===1?0:Math.round((sx-padL)/plotW*(n-1));
      idx=Math.max(0,Math.min(n-1,idx));
      xx=n===1?padL+plotW/2:padL+idx*plotW/(n-1);
    }else{
      const padL=64, plotW=960-64-24, slot=plotW/n;
      idx=Math.floor((sx-padL)/slot);
      idx=Math.max(0,Math.min(n-1,idx));
      xx=padL+slot*(idx+0.5);
    }
    const b=buckets[idx];
    const yy=yOf(idx);
    hov.innerHTML='<line x1="'+xx.toFixed(1)+'" y1="28" x2="'+xx.toFixed(1)+'" y2="'+(28+360-28-46).toFixed(1)+'" stroke="#101014" stroke-width="1" opacity=".35"/><circle cx="'+xx.toFixed(1)+'" cy="'+yy.toFixed(1)+'" r="3.8" fill="#101014" stroke="#fff" stroke-width="1.4"/>';
    let h;
    if(hoverHtml){
      h=hoverHtml(idx);
    }else{
      const note=MAIN.agg==='avg'?('среднее за период ('+b.n+' торг. дн.)'):(MAIN.gran==='d'?'на дату':'последняя дата периода — '+ruDate(b.end));
      h='<b>'+bucketTitle(b)+'</b><br><span style="opacity:.8">'+note+'</span><br>'+facTipInfo(FAC.mode)+': <b>'+sgn(b.actual)+'</b> млрд ₽<br>';
      comps.forEach((c,ci)=>{ h+=sq(c.c)+' '+c.name+': '+sgn(b.comps[ci])+'<br>'; });
      h+='<span style="color:#101014">■</span> Необъяснённый фактор: <b>'+sgn(b.resid)+'</b>';
    }
    placeTip(h,clientX,clientY);
  }
  function hide(){ hov.innerHTML=''; tip.style.opacity='0'; }
  hit.addEventListener('mousemove',e=>move(e.clientX,e.clientY));
  hit.addEventListener('mouseleave',hide);
  hit.addEventListener('touchstart',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchmove',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchend',()=>setTimeout(hide,2500),{passive:true});
}
function facBarChart(buckets){
  const comps=facModel(FAC.mode).comps;
  const n=buckets.length;
  let maxPos=0, maxNeg=0;
  buckets.forEach(b=>{
    let pos=0, neg=0;
    b.comps.forEach(v=>{ if(v>0) pos+=v; else neg-=v; });
    if(b.resid>0) pos+=b.resid; else neg-=b.resid;
    if(pos>maxPos) maxPos=pos;
    if(neg>maxNeg) maxNeg=neg;
  });
  maxPos=Math.max(maxPos,1e-6); maxNeg=Math.max(maxNeg,1e-6);
  const topRange=maxPos*1.1, botRange=maxNeg*1.1;
  const ticksP=niceTicks(0,topRange,4), ticksN=niceTicks(0,botRange,4);
  const W=960,H=360,padL=64,padR=24,padT=28,padB=46;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const totalR=topRange+botRange;
  const y0=padT+plotH*topRange/totalR;
  const scale=plotH/totalR;
  const slot=plotW/n;
  const bw=Math.max(0.6,Math.min(42,slot*0.64));
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Факторы формирования ликвидности">';
  out+='<defs><pattern id="facHatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#e6e6ea"/><line x1="0" y1="0" x2="0" y2="6" stroke="#101014" stroke-width="2"/></pattern></defs>';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">млрд ₽</text>';
  ticksP.forEach((t,i)=>{
    const yy=y0-scale*t;
    out+='<line x1="'+padL+'" y1="'+yy.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+yy.toFixed(1)+'" stroke="'+(i===0?'#101014':'#f0f0f3')+'" stroke-width="1"'+(i===0?' stroke-dasharray="3 3"':'')+'/>';
    if(t>0) out+='<text x="'+(padL-8)+'" y="'+(yy+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+fmt(t,0)+'</text>';
  });
  ticksN.forEach(t=>{
    if(t<=0) return;
    const yy=y0+scale*t;
    out+='<line x1="'+padL+'" y1="'+yy.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+yy.toFixed(1)+'" stroke="#f0f0f3" stroke-width="1"/>';
    out+='<text x="'+(padL-8)+'" y="'+(yy+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+num(-t,0)+'</text>';
  });
  buckets.forEach((b,bi)=>{
    const xc=padL+slot*(bi+0.5), xl=xc-bw/2;
    let acc=0;
    for(let ci=0;ci<comps.length;ci++){
      const v=b.comps[ci];
      if(v>0){ out+='<rect x="'+xl.toFixed(2)+'" y="'+(y0-scale*(acc+v)).toFixed(2)+'" width="'+bw.toFixed(2)+'" height="'+Math.max(0.3,scale*v).toFixed(2)+'" fill="'+comps[ci].c+'"/>'; acc+=v; }
    }
    if(b.resid>0){
      out+='<rect x="'+xl.toFixed(2)+'" y="'+(y0-scale*(acc+b.resid)).toFixed(2)+'" width="'+bw.toFixed(2)+'" height="'+Math.max(0.4,scale*b.resid).toFixed(2)+'" fill="url(#facHatch)" stroke="#101014" stroke-width="0.5"/>';
    }
    acc=0;
    for(let ci=0;ci<comps.length;ci++){
      const v=b.comps[ci];
      if(v<0){ const av=-v; out+='<rect x="'+xl.toFixed(2)+'" y="'+(y0+scale*acc).toFixed(2)+'" width="'+bw.toFixed(2)+'" height="'+Math.max(0.3,scale*av).toFixed(2)+'" fill="'+comps[ci].c+'"/>'; acc+=av; }
    }
    if(b.resid<0){
      const av=-b.resid;
      out+='<rect x="'+xl.toFixed(2)+'" y="'+(y0+scale*acc).toFixed(2)+'" width="'+bw.toFixed(2)+'" height="'+Math.max(0.4,scale*av).toFixed(2)+'" fill="url(#facHatch)" stroke="#101014" stroke-width="0.5"/>';
    }
    if(n<=80){
      out+='<circle cx="'+xc.toFixed(2)+'" cy="'+(y0-scale*b.actual).toFixed(2)+'" r="3.3" fill="#101014" stroke="#fff" stroke-width="1.3"/>';
    }
  });
  const idxs=tickIdxs(n);
  idxs.forEach(idx=>{
    const anchor=idx===0?'start':(idx===n-1?'end':'middle');
    out+='<text x="'+(padL+slot*(idx+0.5)).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+anchor+'" font-size="10" fill="#74747c">'+bucketTick(buckets[idx])+'</text>';
  });
  out+='<line x1="'+padL+'" y1="'+y0.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+y0.toFixed(1)+'" stroke="#101014" stroke-width="1.2"/>';
  out+='<rect id="facHit" x="'+padL+'" y="'+padT+'" width="'+plotW+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>';
  out+='<g id="facHover" pointer-events="none"></g>';
  out+='</svg>';
  mountFac(out,comps,buckets,idx=>y0-scale*buckets[idx].actual,null);
}
function facCumChart(buckets){
  const comps=facModel(FAC.mode).comps;
  const n=buckets.length;
  const cum=comps.map(()=>[]);
  const cumRes=[], cumAct=[];
  const s=comps.map(()=>0);
  let sr=0, sa=0;
  buckets.forEach(b=>{
    b.comps.forEach((v,ci)=>{ s[ci]+=v; cum[ci].push(s[ci]); });
    sr+=b.resid; sa+=b.actual;
    cumRes.push(sr); cumAct.push(sa);
  });
  let mn=0, mx=0;
  for(let i=0;i<n;i++){
    for(let ci=0;ci<comps.length;ci++){ const v=cum[ci][i]; if(v<mn)mn=v; if(v>mx)mx=v; }
    if(cumRes[i]<mn)mn=cumRes[i]; if(cumRes[i]>mx)mx=cumRes[i];
    if(cumAct[i]<mn)mn=cumAct[i]; if(cumAct[i]>mx)mx=cumAct[i];
  }
  const pad=(mx-mn)*0.08; mn-=pad; mx+=pad;
  const ticks=niceTicks(mn,mx,6);
  const W=960,H=360,padL=64,padR=28,padT=28,padB=46;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const x=i=> n===1 ? padL+plotW/2 : padL+i*plotW/(n-1);
  const y=v=>padT+(mx-v)/(mx-mn)*plotH;
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Накопленные факторы формирования ликвидности">';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">млрд ₽</text>';
  ticks.forEach(t=>{
    const yy=y(t).toFixed(1);
    const zero=Math.abs(t)<1e-9;
    out+='<line x1="'+padL+'" y1="'+yy+'" x2="'+(W-padR)+'" y2="'+yy+'" stroke="'+(zero?'#101014':'#f0f0f3')+'" stroke-width="1"'+(zero?' stroke-dasharray="3 3"':'')+'/>';
    out+='<text x="'+(padL-8)+'" y="'+(y(t)+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+num(t,0)+'</text>';
  });
  if(n>=2){
    comps.forEach((c,ci)=>{
      let d='';
      for(let i=0;i<n;i++) d+=(i?' L':'M')+x(i).toFixed(1)+' '+y(cum[ci][i]).toFixed(1);
      out+='<path d="'+d+'" fill="none" stroke="'+c.c+'" stroke-width="2"/>';
    });
    let dr='';
    for(let i=0;i<n;i++) dr+=(i?' L':'M')+x(i).toFixed(1)+' '+y(cumRes[i]).toFixed(1);
    out+='<path d="'+dr+'" fill="none" stroke="#101014" stroke-width="2" stroke-dasharray="5 3"/>';
    let da='';
    for(let i=0;i<n;i++) da+=(i?' L':'M')+x(i).toFixed(1)+' '+y(cumAct[i]).toFixed(1);
    out+='<path d="'+da+'" fill="none" stroke="#101014" stroke-width="2.6"/>';
  }else{
    comps.forEach((c,ci)=>{ out+='<circle cx="'+x(0).toFixed(1)+'" cy="'+y(cum[ci][0]).toFixed(1)+'" r="3.2" fill="'+c.c+'"/>'; });
    out+='<circle cx="'+x(0).toFixed(1)+'" cy="'+y(cumAct[0]).toFixed(1)+'" r="4" fill="#101014"/>';
  }
  const lx=x(n-1);
  out+='<circle cx="'+lx.toFixed(1)+'" cy="'+y(cumAct[n-1]).toFixed(1)+'" r="4.2" fill="#101014" stroke="#fff" stroke-width="1.5"/>';
  out+='<text x="'+(lx-8).toFixed(1)+'" y="'+(y(cumAct[n-1])-9).toFixed(1)+'" text-anchor="end" font-size="11" font-weight="700" fill="#101014">'+sgn(cumAct[n-1])+'</text>';
  const idxs=tickIdxs(n);
  idxs.forEach(idx=>{
    const anchor=idx===0?'start':(idx===n-1?'end':'middle');
    out+='<text x="'+x(idx).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+anchor+'" font-size="10" fill="#74747c">'+bucketTick(buckets[idx])+'</text>';
  });
  out+='<rect id="facHit" x="'+padL+'" y="'+padT+'" width="'+plotW+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>';
  out+='<g id="facHover" pointer-events="none"></g>';
  out+='</svg>';
  const hover=function(idx){
    const b=buckets[idx];
    let h='<b>'+bucketTitle(b)+'</b><br><span style="opacity:.8">накопленно с начала периода</span><br>'+facTipInfo(FAC.mode)+': <b>'+sgn(cumAct[idx])+'</b> млрд ₽<br>';
    comps.forEach((c,ci)=>{ h+=sq(c.c)+' '+c.name+': '+sgn(cum[ci][idx])+'<br>'; });
    h+='<span style="color:#101014">■</span> Необъяснённый фактор: <b>'+sgn(cumRes[idx])+'</b>';
    return h;
  };
  mountFac(out,comps,buckets,idx=>y(cumAct[idx]),hover);
}
function renderFacTable(mode){
  const wrap=document.getElementById('facTableWrap');
  const noteEl=document.getElementById('facTblNote');
  const headEl=document.getElementById('facTblHead');
  const model=facTableModel(mode);
  const buckets=factorCalcFor(model).buckets;
  if(!buckets.length){
    wrap.innerHTML='';
    noteEl.textContent='';
    headEl.textContent='Детализация по периодам';
    return;
  }
  const defs=model.comps;
  const idx={};
  defs.forEach((c,i)=>{ idx[c.id]=i; });
  const childIdx=defs.map((c,i)=>c.group==='budgetOps'?i:-1).filter(i=>i>=0);
  const totalLabel=mode==='def'?'Изменение индикатора ликвидности':'Изменение корсчетов';
  const sums={comps:defs.map(()=>0),resid:0,actual:0};
  buckets.forEach(b=>{
    b.comps.forEach((v,ci)=>{ sums.comps[ci]+=v; });
    sums.resid+=b.resid; sums.actual+=b.actual;
  });
  const cum=FAC.view==='cum';
  let shown=[], truncated=false;
  if(cum){
    shown=[{label:'Накопленный итог за период',sums:sums}];
  }else{
    if(buckets.length>48){ shown=buckets.slice(-48); truncated=true; } else { shown=buckets; }
  }
  function rowHtml(label,getter,cls){
    let cells='';
    if(cum){
      const v=getter(sums);
      cells='<td class="num"><b>'+sgn(v)+'</b></td>';
      return '<tr class="'+(cls||'')+'"><td>'+label+'</td>'+cells+'</tr>';
    }
    let total=0;
    shown.forEach(b=>{
      const v=getter(b); total+=v;
      cells+='<td class="num">'+sgn(v)+'</td>';
    });
    cells+='<td class="num"><b>'+sgn(total)+'</b></td>';
    return '<tr class="'+(cls||'')+'"><td>'+label+'</td>'+cells+'</tr>';
  }
  const getSum=(id)=>(src)=>src.comps?src.comps[idx[id]]:0;
  let h;
  if(cum){
    h='<table class="fac-tbl fac-cum" aria-label="Накопленный итог факторов ликвидности"><thead><tr><th>Показатель</th><th class="num">Итог за период</th></tr></thead><tbody>';
  }else{
    h='<table class="fac-tbl fac-periods" aria-label="Детализация факторов ликвидности по периодам"><colgroup><col style="width:210px">'+shown.map(()=>'<col style="width:84px">').join('')+'<col style="width:84px"></colgroup><thead><tr><th>Показатель</th>';
    shown.forEach(b=>{ h+='<th class="num">'+bucketTick(b)+'</th>'; });
    h+='<th class="num">Итого</th></tr></thead><tbody>';
  }
  h+=rowHtml(totalLabel,b=>b.actual,'row-total');
  h+=rowHtml('Наличные',getSum('cash'),'');
  h+=rowHtml('Операции бюджета',b=>childIdx.reduce((a,i)=>a+(b.comps?b.comps[i]:0),0),'row-group');
  const children=defs.filter(c=>c.group==='budgetOps');
  children.forEach(c=>{ h+=rowHtml(c.label,getSum(c.id),'row-child'); });
  h+=rowHtml('Операции с валютой ЦБ',getSum('cbrfx'),'');
  if(mode==='def'){
    h+=rowHtml('Рост требований к обязательным резервам',getSum('rr'),'');
    h+=rowHtml('Оценка расходов банков по операциям с ЦБ',getSum('interest'),'');
  }else{
    h+=rowHtml('Операции ЦБ по предоставлению/абсорбированию',getSum('cb'),'');
  }
  h+=rowHtml('Необъясненные факторы',b=>b.resid,'row-unexp');
  h+='</tbody></table>';
  wrap.innerHTML=h;
  const sc=wrap.closest('.tbl-scroll');
  if(sc){
    if(cum){
      sc.scrollLeft=0;
    }else if(window.innerWidth<=760){
      const run=()=>{ sc.scrollLeft=sc.scrollWidth; };
      requestAnimationFrame(run); setTimeout(run,80);
    }else{
      sc.scrollLeft=0;
    }
  }
  headEl.textContent=cum?'Детализация итогов за выбранный период · млрд ₽'
    :('Детализация по периодам · '+FAC_LINK[MAIN.gran]+' · '+FAC_LINK[MAIN.agg]+' · млрд ₽');
  let note='';
  if(cum){
    note='Показан один столбец — накопленный итог всех вкладов за выбранный период; строки «Операции бюджета» и вложенные в неё сохраняют разбивку по источникам. ';
  }else{
    if(truncated) note+='Показаны последние 48 периодов из '+buckets.length+'. ';
    note+='Строки «Операции бюджета» и вложенные в неё «Бюджетный канал», «ФК», «Госдолг», «Операции с валютой» показываются всегда, независимо от переключателя «Операции бюджета». Значения — по периодам, млрд ₽. ';
  }
  note+='До 09.01.2017 архивный ряд ЦБ не содержит разбивки бюджета — такие суммы целиком отнесены к бюджетному каналу.';
  if(mode==='acc') note+='В режиме объяснения корсчетов добавлена строка операций ЦБ по предоставлению/абсорбированию, чтобы сумма строк сходилась с итогом.';
  noteEl.textContent=note;
}

function renderFac(){
  const mode=FAC.mode;
  document.querySelectorAll('#segFacMode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.fm===mode?'true':'false'));
  document.querySelectorAll('#segFacView button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.fv===FAC.view?'true':'false'));
  document.querySelectorAll('#segFacRp button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.rp===FAC.rp?'true':'false'));
  renderSeason();
  const data=factorCalc(), buckets=data.buckets;
  const comps=facModel(mode).comps;
  document.getElementById('facHint').textContent=mode==='def'?'объясняем изменение дефицита ликвидности, млрд ₽':'объясняем изменение корсчетов, млрд ₽';
  facLegend(mode);
  let aa=MAIN.from, bb=MAIN.to; if(aa>bb){ const t=aa; aa=bb; bb=t; }
  const truncated=aa<FEFF_FIRST;
  document.getElementById('facLinkNote').textContent='Настройки основного графика: шаг — '+FAC_LINK[MAIN.gran]+', значение — '+FAC_LINK[MAIN.agg]+', период '+ruDate(aa)+'–'+ruDate(bb)+'.'+(truncated?' Факторы доступны с '+ruDate(FEFF_FIRST)+', поэтому более ранние периоды не показаны.':'');
  const noteEl=document.getElementById('facNote');
  const rpTxt=FAC.rp==='expanded'
    ? 'Бюджетные операции разложены: «Средства ФК» = депозиты и «репо» Федерального казначейства; «Госдолг» = движение средств по государственному внутреннему долгу; «Операции с валютой» = операции Минфина с валютой и операции ЦБ на внутреннем валютном рынке; «Бюджетный канал» = остатки бюджета и прочие операции минус госдолг, средства ФК и операции Минфина с валютой. '
    : 'Бюджетные операции показаны одним фактором («Остатки бюджета и прочие операции»); операции ЦБ на валютном рынке выделены отдельно. ';
  if(mode==='def'){
    noteEl.textContent='Все компоненты показаны с обратным знаком: приток ликвидности сокращает дефицит, отток — увеличивает (вклад = −фактор). '+rpTxt+'Операции Банка России по предоставлению и абсорбированию ликвидности не учитываются: они одновременно меняют требования/обязательства и корсчета. По тождеству ИЛБС дополнительно выделены: «Рост требований к обязательным резервам» — Δ(УОР + резервы на счетах для учёта) по ряду RReserves с развёрнутым периодом усреднения; «Оценка расходов банков по операциям с ЦБ» — модельные проценты по остаткам инструментов ЦБ (ставки КС, КС + 1 п.п. для ОД, КС − 1 п.п. для депозитов ОД, календарные дни / 365), liq_factor = расходы − доходы. Необъяснённые факторы = остаток после вычета резервов и процентов (прочие операции, праздничные стыки, разовые выбросы).';
  }else{
    noteEl.textContent='Знак факторов — как в таблице ЦБ (положительный фактор увеличивает корсчета). '+rpTxt+'Учитываются все факторы, включая операции ЦБ по предоставлению и абсорбированию ликвидности. Необъяснённый фактор = фактическое изменение корсчетов − сумма факторов (прочие операции, округления и пропуски дат). Разложение на обязательные резервы и проценты относится к режиму «изменение дефицита ликвидности» (тождество ИЛБС) и в этом режиме не применяется.';
  }
  noteEl.textContent+=' История факторов: архивные ряды ЦБ за 2011–2020 годы (в дашборде с 09.01.2014, где начинаются данные по ликвидности) и текущий ряд с 11.01.2021; до 09.01.2017 бюджетные операции в архиве даны без разбивки. Шаг и значение унаследованы от основного графика; для «среднее» вклад каждого фактора взвешивается по числу дней, чтобы сумма вкладов и необъяснённого остатка точно равнялась изменению среднего значения между периодами.';
  const sumEl=document.getElementById('facSummary');
  if(!buckets.length){
    document.getElementById('chartFac').innerHTML='<p class="muted" style="padding:24px 0">Нет данных: выбранный период не пересекается с рядом факторов ликвидности (доступен с '+ruDate(FEFF_FIRST)+').</p>';
    sumEl.innerHTML='Нет данных за выбранный период.';
    document.getElementById('facTableWrap').innerHTML='';
    document.getElementById('facTblNote').textContent='';
    return;
  }
  if(FAC.view==='cum') facCumChart(buckets); else facBarChart(buckets);
  const tot={comps:comps.map(()=>0),resid:0,actual:0};
  buckets.forEach(b=>{ for(let ci=0;ci<comps.length;ci++) tot.comps[ci]+=b.comps[ci]; tot.resid+=b.resid; tot.actual+=b.actual; });
  const parts=comps.map((c,ci)=>c.short+' <b>'+sgn(tot.comps[ci])+'</b>').join(' · ');
  sumEl.innerHTML=(FAC.view==='cum'?'Накопленный итог за выбранный период — ':'')+(mode==='def'?'изменение дефицита ликвидности':'изменение корсчетов')+': <b>'+sgn(tot.actual)+'</b> млрд ₽ = объяснено факторами <b>'+sgn(tot.actual-tot.resid)+'</b> ('+parts+') + необъяснённый фактор <b>'+sgn(tot.resid)+'</b>.';
  renderFacTable(mode);
  if(window.innerWidth<=760){
    const sc=document.getElementById('chartFac').closest('.chart-scroll');
    if(sc){ const run=()=>{ sc.scrollLeft=sc.scrollWidth; }; requestAnimationFrame(run); setTimeout(run,100); }
  }
}
document.querySelectorAll('#segFacMode button').forEach(b=>{
  b.addEventListener('click',()=>{ FAC.mode=b.dataset.fm; renderFac(); });
});
document.querySelectorAll('#segFacView button').forEach(b=>{
  b.addEventListener('click',()=>{ FAC.view=b.dataset.fv; renderFac(); });
});
document.querySelectorAll('#segFacRp button').forEach(b=>{
  b.addEventListener('click',()=>{ FAC.rp=b.dataset.rp; renderFac(); });
});


/* ---------- Сезонность факторов ---------- */
const SEA={mode:'month',month:+LAST.slice(5,7),factor:'cash',cum:true,years:null,unit:'abs'};
const SEA_CACHE={};

function seasonFactors(mode){
  const comps=facModel(mode).comps;
  const arr=comps.map((c,i)=>({id:c.id,label:c.name,kind:'comp',ci:i}));
  arr.push({id:'resid',label:'Необъяснённый фактор',kind:'resid'});
  arr.push({id:'actual',label:mode==='def'?'Изменение дефицита ликвидности (итого)':'Изменение корсчетов (итого)',kind:'actual'});
  return arr;
}
function seasonRows(){
  const key=FAC.mode+'|'+FAC.rp+'|'+SEA.factor;
  if(SEA_CACHE[key]) return SEA_CACHE[key];
  const model=facModel(FAC.mode);
  const defs=seasonFactors(FAC.mode);
  const def=defs.find(d=>d.id===SEA.factor)||defs[0];
  const rows=[];
  for(let i=1;i<B.length;i++){
    const date=B[i][0];
    let v=null;
    if(def.kind==='comp'){
      const c=model.comps[def.ci];
      const needX=(c.id==='rr'||c.id==='interest');
      const has=F_EFF.has(date) && (!needX || NEW_EFF.has(date));
      if(has) v=model.dailyComp[def.ci][i];
    }else if(def.kind==='resid'){
      if(F_EFF.has(date) && NEW_EFF.has(date)) v=model.dailyRes[i];
    }else{
      v=model.dailyActual[i];
    }
    if(v!==null && isFinite(v)) rows.push({date:date,y:+date.slice(0,4),m:+date.slice(5,7),d:+date.slice(8,10),v:v});
  }
  const out={def:def,rows:rows};
  SEA_CACHE[key]=out;
  return out;
}
function seasonRowsView(){
  const rr=seasonRows();
  if(!seaIsPct()) return rr;
  const key=FAC.mode+'|'+FAC.rp+'|'+SEA.factor+'|'+SEA.unit;
  if(SEA_CACHE[key]) return SEA_CACHE[key];
  const denLatest=relLatest(SEA.unit);
  const rows=rr.rows.map(r=>{
    const den=relAsof(SEA.unit, r.date) || relFirst(SEA.unit);
    return {date:r.date,y:r.y,m:r.m,d:r.d,v: den ? r.v/den*100 : null};
  }).filter(r=>r.v!==null && isFinite(r.v));
  const out={def:rr.def,rows:rows};
  SEA_CACHE[key]=out;
  return out;
}
function seaDaysInMonth(y,m){ return new Date(Date.UTC(y,m,0)).getUTCDate(); }
function seaMonthPartialYM(ym){
  const y=+ym.slice(0,4), m=+ym.slice(5,7);
  const end=ym+'-'+String(seaDaysInMonth(y,m)).padStart(2,'0');
  if(ym===FEFF_FIRST.slice(0,7) && +FEFF_FIRST.slice(8,10)>1) return true;
  if(ym===LAST.slice(0,7) && LAST<end) return true;
  return false;
}
function seaStyleSeries(lines){
  const n=lines.length;
  return lines.map((l,i)=>{
    const last=i===n-1;
    return Object.assign({},l,{color:last?'#2447ff':'#aeb9d4',width:last?3:1.4,isLast:last});
  });
}
function seaAvgStyle(avg){
  return Object.assign({},avg,{color:'#101014',width:2.2,dashed:true});
}
function seaAvailableYears(){
  const rr=seasonRows();
  const seen={}, out=[];
  rr.rows.forEach(r=>{ if(!seen[r.y]){ seen[r.y]=1; out.push(r.y); } });
  out.sort((a,b)=>a-b);
  return out;
}
function seaAvgLineDay(lines,maxDays){
  const vals=new Array(maxDays+1).fill(null);
  const full=lines.filter(l=>!l.partial);
  const base=full.length?full:lines;
  for(let d=1;d<=maxDays;d++){
    let s=0,n=0;
    base.forEach(l=>{ const v=l.values[d]; if(v!==null && v!==undefined){ s+=v; n++; } });
    if(n) vals[d]=s/n;
  }
  return vals;
}
function seaBuildMonth(month,selected){
  const rr=seasonRowsView();
  const byY=new Map();
  rr.rows.forEach(r=>{ if(r.m!==month) return; let a=byY.get(r.y); if(!a){ a=[]; byY.set(r.y,a); } a.push(r); });
  let years=[...byY.keys()].sort((a,b)=>a-b);
  if(selected && selected.length) years=years.filter(y=>selected.indexOf(y)>=0);
  const maxDays=31;
  let lines=years.map((y,i)=>{
    const arr=new Array(maxDays+1).fill(null);
    byY.get(y).forEach(r=>{ arr[r.d]=r.v; });
    const partial=seaMonthPartialYM(y+'-'+String(month).padStart(2,'0'));
    return {key:String(y),label:String(y),short:String(y),values:arr,partial:partial};
  });
  lines=seaStyleSeries(lines);
  const avg=seaAvgStyle({label:'Среднее',values:seaAvgLineDay(lines,maxDays)});
  return {rows:rr,lines:lines,avg:avg,maxDays:maxDays,month:month,years:years};
}
function seaBuildLast12(){
  const rr=seasonRowsView();
  const seen=new Set(), keys=[];
  rr.rows.forEach(r=>{ const k=r.date.slice(0,7); if(!seen.has(k)){ seen.add(k); keys.push(k); } });
  keys.sort();
  const use=keys.slice(-12);
  const maxDays=31;
  const months=use.map(k=>({key:k,label:MONTHS[+k.slice(5,7)-1]+' '+k.slice(2,4)}));
  let lines=use.map((k,i)=>{
    const arr=new Array(maxDays+1).fill(null);
    rr.rows.forEach(r=>{ if(r.date.slice(0,7)===k) arr[r.d]=r.v; });
    return {key:k,label:months[i].label,short:months[i].label,values:arr,partial:seaMonthPartialYM(k)};
  });
  lines=seaStyleSeries(lines);
  const avg=seaAvgStyle({label:'Среднее',values:seaAvgLineDay(lines,maxDays)});
  return {rows:rr,lines:lines,avg:avg,maxDays:maxDays,months:months};
}
function seaBuildYear(selected){
  const rr=seasonRowsView();
  const byY=new Map();
  rr.rows.forEach(r=>{
    let y=byY.get(r.y); if(!y){ y={vals:new Array(13).fill(null),part:new Set()}; byY.set(r.y,y); }
    if(y.vals[r.m]===null) y.vals[r.m]=0;
    y.vals[r.m]+=r.v;
    if(seaMonthPartialYM(r.date.slice(0,7))) y.part.add(r.m);
  });
  let years=[...byY.keys()].sort((a,b)=>a-b);
  if(selected && selected.length) years=years.filter(y=>selected.indexOf(y)>=0);
  let lines=years.map((y,i)=>{
    const o=byY.get(y);
    return {key:String(y),label:String(y),short:String(y),values:o.vals,partialMonths:o.part};
  });
  lines=seaStyleSeries(lines);
  const avg=seaAvgStyle({label:'Среднее',values:new Array(13).fill(null)});
  for(let m=1;m<=12;m++){
    const full=lines.filter(l=>l.values[m]!==null && !l.partialMonths.has(m));
    const use=full.length?full:lines.filter(l=>l.values[m]!==null);
    if(use.length){ let s=0; use.forEach(l=>{ s+=l.values[m]; }); avg.values[m]=s/use.length; }
  }
  return {rows:rr,lines:lines,avg:avg,years:years};
}
function seaCumValues(vals,maxK){
  const out=new Array(vals.length).fill(null);
  let run=0;
  for(let k=1;k<=maxK;k++){
    const v=vals[k];
    if(v===null||v===undefined||!isFinite(v)) continue;
    run+=v;
    out[k]=run;
  }
  return out;
}
function seaCumSeries(lines,avg,maxK){
  return {
    lines:lines.map(l=>{
      const o=Object.assign({},l);
      o.values=seaCumValues(l.values,maxK);
      return o;
    }),
    avg:avg?Object.assign({},avg,{values:seaCumValues(avg.values,maxK)}):null
  };
}
function seaLegendHtml(lines,avg){
  let h='';
  lines.forEach(l=>{
    const w=l.isLast?3:1.5;
    const st='display:inline-block;width:18px;height:0;border-top:'+w+'px solid '+l.color+';vertical-align:middle';
    h+='<span><span style="'+st+'"></span>'+(l.isLast?'<b>'+l.label+'</b>':l.label)+(l.partial?'*':'')+'</span>';
  });
  if(avg) h+='<span><span style="display:inline-block;width:18px;height:0;border-top:2.4px dashed #101014;vertical-align:middle"></span><b>'+avg.label+'</b></span>';
  return h;
}
function seaCap(s){ return s.charAt(0).toUpperCase()+s.slice(1); }
function seaIsPct(){ return SEA.factor==='cash' && (SEA.unit==='m1' || SEA.unit==='m2'); }
function seaUnitName(){ return seaIsPct() ? '% '+SEA.unit.toUpperCase() : 'млрд ₽'; }
function seaUnitAfter(){ return seaIsPct() ? ' от '+SEA.unit.toUpperCase() : ' млрд ₽'; }
function seaFmt(v){ return seaIsPct() ? sgn(v,3)+'%' : sgn(v); }
function seaRenderTable(lines,avg,rowKeys,rowLabel,firstCol){
  const wrap=document.getElementById('seaTableWrap');
  let h='<table class="sea-tbl"><thead><tr><th>'+firstCol+'</th>';
  lines.forEach(l=>{ h+='<th>'+l.label+(l.partial?'*':'')+'</th>'; });
  if(avg) h+='<th>'+avg.label+'</th>';
  h+='</tr></thead><tbody>';
  rowKeys.forEach(k=>{
    h+='<tr><td>'+rowLabel(k)+'</td>';
    lines.forEach(l=>{
      const v=l.values[k];
      h+='<td>'+(v===null||v===undefined?'—':seaFmt(v))+'</td>';
    });
    if(avg){
      const av=avg.values[k];
      h+='<td><b>'+(av===null||av===undefined?'—':seaFmt(av))+'</b></td>';
    }
    h+='</tr>';
  });
  h+='</tbody></table>';
  wrap.innerHTML=h;
}
function seaEmpty(msg){
  document.getElementById('chartSea').innerHTML='<p class="muted" style="padding:24px 0">'+msg+'</p>';
  document.getElementById('seaLegend').innerHTML='';
  document.getElementById('seaTableWrap').innerHTML='';
  document.getElementById('seaNote').textContent='Нет данных за выбранный период.';
  document.getElementById('seaTblHead').textContent='Детализация';
}
function seaDrawDay(cfg){
  const lines=cfg.lines, avg=cfg.avg, maxDays=cfg.maxDays||31;
  if(!lines.length){ seaEmpty('Нет данных для выбранного месяца.'); return; }
  let mn=0,mx=0;
  function consider(v){ if(v!==null && v!==undefined && isFinite(v)){ if(v<mn)mn=v; if(v>mx)mx=v; } }
  lines.forEach(l=>l.values.forEach(consider));
  if(avg) avg.values.forEach(consider);
  if(mx-mn<1e-9){ mx=mn+1; mn-=1; }
  const pad=(mx-mn)*0.08; mn-=pad; mx+=pad;
  const ticks=niceTicks(mn,mx,6);
  const W=960,H=360,padL=64,padR=24,padT=28,padB=46;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const x=d=>maxDays===1?padL+plotW/2:padL+(d-1)*plotW/(maxDays-1);
  const y=v=>padT+(mx-v)/(mx-mn)*plotH;
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">'+(cfg.axisUnit||'млрд ₽')+'</text>';
  out+='<text x="'+(W-padR)+'" y="13" text-anchor="end" font-size="10" fill="#74747c">'+(cfg.axisLabel||'день месяца')+'</text>';
  ticks.forEach(t=>{
    const yy=y(t).toFixed(1), zero=Math.abs(t)<1e-9;
    out+='<line x1="'+padL+'" y1="'+yy+'" x2="'+(W-padR)+'" y2="'+yy+'" stroke="'+(zero?'#101014':'#f0f0f3')+'" stroke-width="1"'+(zero?' stroke-dasharray="3 3"':'')+'/>';
    out+='<text x="'+(padL-8)+'" y="'+(y(t)+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+(cfg.tickFmt?cfg.tickFmt(t):num(t,0))+'</text>';
  });
  function path(vals,color,width,dashed){
    let d='';
    for(let k=1;k<=maxDays;k++){
      const v=vals[k];
      if(v===null||v===undefined||!isFinite(v)) continue;
      d+=(d?' L':'M')+x(k).toFixed(1)+' '+y(v).toFixed(1);
    }
    if(!d) return '';
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"'+(dashed?' stroke-dasharray="6 3"':'')+' stroke-linejoin="round" stroke-linecap="round"/>';
  }
  lines.forEach((l,li)=>{
    const w = (li===lines.length-1 ? 2.8 : 1.4) * (lines.length>8 && li!==lines.length-1 ? 0.85 : 1);
    out+=path(l.values,l.color,w,l.dashed);
  });
  if(avg) out+=path(avg.values,avg.color,avg.width||1.8,true);
  const last=lines[lines.length-1];
  for(let k=1;k<=maxDays;k++){
    const v=last.values[k];
    if(v!==null && v!==undefined) out+='<circle cx="'+x(k).toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="2.6" fill="'+last.color+'" stroke="#fff" stroke-width="1"/>';
  }
  const tickDays=[1,5,10,15,20,25,maxDays].filter((d,i,a)=>a.indexOf(d)===i);
  tickDays.forEach(d=>{
    const anchor=d===1?'start':(d===maxDays?'end':'middle');
    out+='<text x="'+x(d).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+anchor+'" font-size="10" fill="#74747c">'+d+'</text>';
  });
  out+='<rect id="seaHit" x="'+padL+'" y="'+padT+'" width="'+plotW+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>';
  out+='<g id="seaHover" pointer-events="none"></g>';
  out+='</svg>';
  const box=document.getElementById('chartSea');
  box.innerHTML=out;
  const svg=box.querySelector('svg'), hit=box.querySelector('#seaHit'), hov=box.querySelector('#seaHover');
  const present=[];
  for(let d=1;d<=maxDays;d++){
    if(lines.some(l=>l.values[d]!==null && l.values[d]!==undefined) || (avg && avg.values[d]!==null && avg.values[d]!==undefined)) present.push(d);
  }
  function move(clientX,clientY){
    const rect=svg.getBoundingClientRect();
    const sx=(clientX-rect.left)*(W/rect.width);
    const raw=1+(sx-padL)/plotW*(maxDays-1);
    let day=present[0];
    if(!present.length) return;
    let best=1e9;
    present.forEach(d=>{ const diff=Math.abs(d-raw); if(diff<best){ best=diff; day=d; } });
    const xx=x(day);
    let hv='<line x1="'+xx.toFixed(1)+'" y1="'+padT+'" x2="'+xx.toFixed(1)+'" y2="'+(padT+plotH)+'" stroke="#101014" stroke-width="1" opacity=".35"/>';
    let h='<b>'+cfg.tipTitle(day)+'</b><br><span style="opacity:.8">'+(cfg.unitText||'вклад фактора, млрд ₽ за день')+'</span><br>';
    const rev=lines.slice().reverse();
    rev.forEach(l=>{
      const v=l.values[day];
      if(v===null||v===undefined) return;
      hv+='<circle cx="'+xx.toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="'+(l===last?4:2.8)+'" fill="'+l.color+'" stroke="#fff" stroke-width="1.2"/>';
      h+=sq(l.color)+' '+l.label+(l.partial?'*':'')+': '+seaFmt(v)+'<br>';
    });
    if(avg){
      const av=avg.values[day];
      if(av!==null && av!==undefined){
        hv+='<circle cx="'+xx.toFixed(1)+'" cy="'+y(av).toFixed(1)+'" r="3.2" fill="#101014" stroke="#fff" stroke-width="1"/>';
        h+='<span style="color:#101014">┄</span> '+avg.label+': '+seaFmt(av)+'<br>';
      }
    }
    hov.innerHTML=hv;
    placeTip(h,clientX,clientY);
  }
  function hide(){ hov.innerHTML=''; tip.style.opacity='0'; }
  hit.addEventListener('mousemove',e=>move(e.clientX,e.clientY));
  hit.addEventListener('mouseleave',hide);
  hit.addEventListener('touchstart',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchmove',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchend',()=>setTimeout(hide,2500),{passive:true});
}
function seaDrawYear(cfg){
  const lines=cfg.lines, avg=cfg.avg;
  if(!lines.length){ seaEmpty('Нет данных для выбранного года.'); return; }
  let mn=0,mx=0;
  function consider(v){ if(v!==null && v!==undefined && isFinite(v)){ if(v<mn)mn=v; if(v>mx)mx=v; } }
  lines.forEach(l=>l.values.forEach(consider));
  if(avg) avg.values.forEach(consider);
  if(mx-mn<1e-9){ mx=mn+1; mn-=1; }
  const pad=(mx-mn)*0.08; mn-=pad; mx+=pad;
  const ticks=niceTicks(mn,mx,6);
  const W=960,H=360,padL=64,padR=24,padT=28,padB=46;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const slot=plotW/12;
  const x=m=>padL+slot*(m-0.5);
  const y=v=>padT+(mx-v)/(mx-mn)*plotH;
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">'+(cfg.axisUnit||'млрд ₽')+'</text>';
  out+='<text x="'+(W-padR)+'" y="13" text-anchor="end" font-size="10" fill="#74747c">'+(cfg.axisLabel||'месяц года')+'</text>';
  ticks.forEach(t=>{
    const yy=y(t).toFixed(1), zero=Math.abs(t)<1e-9;
    out+='<line x1="'+padL+'" y1="'+yy+'" x2="'+(W-padR)+'" y2="'+yy+'" stroke="'+(zero?'#101014':'#f0f0f3')+'" stroke-width="1"'+(zero?' stroke-dasharray="3 3"':'')+'/>';
    out+='<text x="'+(padL-8)+'" y="'+(y(t)+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+(cfg.tickFmt?cfg.tickFmt(t):num(t,0))+'</text>';
  });
  function path(vals,color,width,dashed){
    let d='';
    for(let m=1;m<=12;m++){
      const v=vals[m];
      if(v===null||v===undefined||!isFinite(v)) continue;
      d+=(d?' L':'M')+x(m).toFixed(1)+' '+y(v).toFixed(1);
    }
    if(!d) return '';
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"'+(dashed?' stroke-dasharray="6 3"':'')+' stroke-linejoin="round" stroke-linecap="round"/>';
  }
  lines.forEach((l,li)=>{
    const w = (li===lines.length-1 ? 2.8 : 1.4) * (lines.length>8 && li!==lines.length-1 ? 0.85 : 1);
    out+=path(l.values,l.color,w,l.dashed);
  });
  if(avg) out+=path(avg.values,avg.color,avg.width||1.8,true);
  const last=lines[lines.length-1];
  for(let m=1;m<=12;m++){
    const v=last.values[m];
    if(v!==null && v!==undefined) out+='<circle cx="'+x(m).toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="2.6" fill="'+last.color+'" stroke="#fff" stroke-width="1"/>';
  }
  for(let m=1;m<=12;m++){
    out+='<text x="'+x(m).toFixed(1)+'" y="'+(H-12)+'" text-anchor="middle" font-size="10" fill="#74747c">'+MONTHS[m-1]+'</text>';
  }
  out+='<rect id="seaHit" x="'+padL+'" y="'+padT+'" width="'+plotW+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>';
  out+='<g id="seaHover" pointer-events="none"></g>';
  out+='</svg>';
  const box=document.getElementById('chartSea');
  box.innerHTML=out;
  const svg=box.querySelector('svg'), hit=box.querySelector('#seaHit'), hov=box.querySelector('#seaHover');
  function move(clientX,clientY){
    const rect=svg.getBoundingClientRect();
    const sx=(clientX-rect.left)*(W/rect.width);
    let m=Math.floor((sx-padL)/slot)+1;
    m=Math.max(1,Math.min(12,m));
    const xx=x(m);
    let hv='<line x1="'+xx.toFixed(1)+'" y1="'+padT+'" x2="'+xx.toFixed(1)+'" y2="'+(padT+plotH)+'" stroke="#101014" stroke-width="1" opacity=".35"/>';
    let h='<b>'+seaCap(FULLM[m-1])+'</b><br><span style="opacity:.8">'+(cfg.unitText||'вклад фактора, млрд ₽ за месяц')+'</span><br>';
    const rev=lines.slice().reverse();
    rev.forEach(l=>{
      const v=l.values[m];
      if(v===null||v===undefined) return;
      hv+='<circle cx="'+xx.toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="'+(l===last?4:2.8)+'" fill="'+l.color+'" stroke="#fff" stroke-width="1.2"/>';
      h+=sq(l.color)+' '+l.label+(l.partialMonths && l.partialMonths.has(m)?'*':'')+': '+seaFmt(v)+'<br>';
    });
    if(avg){
      const av=avg.values[m];
      if(av!==null && av!==undefined){
        hv+='<circle cx="'+xx.toFixed(1)+'" cy="'+y(av).toFixed(1)+'" r="3.2" fill="#101014" stroke="#fff" stroke-width="1"/>';
        h+='<span style="color:#101014">┄</span> '+avg.label+': '+seaFmt(av)+'<br>';
      }
    }
    hov.innerHTML=hv;
    placeTip(h,clientX,clientY);
  }
  function hide(){ hov.innerHTML=''; tip.style.opacity='0'; }
  hit.addEventListener('mousemove',e=>move(e.clientX,e.clientY));
  hit.addEventListener('mouseleave',hide);
  hit.addEventListener('touchstart',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchmove',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchend',()=>setTimeout(hide,2500),{passive:true});
}
function renderSeason(){
  if(SEA.mode==='last12') SEA.mode='month';
  const defs=seasonFactors(FAC.mode);
  if(!defs.some(d=>d.id===SEA.factor)) SEA.factor='cash';
  if(!defs.some(d=>d.id===SEA.factor)) SEA.factor=defs[0].id;
  const sel=document.getElementById('seaFactor');
  sel.innerHTML=defs.map(d=>'<option value="'+d.id+'">'+d.label+'</option>').join('');
  sel.value=SEA.factor;
  const ms=document.getElementById('seaMonth');
  if(!ms.options.length) ms.innerHTML=FULLM.map((m,i)=>'<option value="'+(i+1)+'">'+seaCap(m)+'</option>').join('');
  ms.value=String(SEA.month);
  document.querySelectorAll('#segSeaMode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.sm===SEA.mode?'true':'false'));
  document.querySelectorAll('#segSeaCum button').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.sc==='cum')===SEA.cum?'true':'false'));
  const isCash=SEA.factor==='cash';
  document.getElementById('seaUnitRow').style.display=isCash?'':'none';
  document.querySelectorAll('#segSeaUnit button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.su===SEA.unit?'true':'false'));
  document.getElementById('seaMonthRow').style.display=SEA.mode==='month'?'':'none';
  const hint=document.getElementById('seaHint');
  const rr=seasonRows();
  const avail=seaAvailableYears();
  if(!avail.length){
    seaEmpty('Нет данных по выбранному фактору.');
    return;
  }
  if(!SEA.years || !SEA.years.length){
    SEA.years=avail.slice(-5);
  }else{
    SEA.years=SEA.years.filter(y=>avail.indexOf(y)>=0);
    if(!SEA.years.length) SEA.years=avail.slice(-5);
  }
  const yearsRow=document.getElementById('seaYearsRow');
  yearsRow.style.display='';
  document.getElementById('seaYears').innerHTML=avail.map(y=>{
    const on=SEA.years.indexOf(y)>=0;
    return '<button type="button" class="year-chip'+(on?' active':'')+'" data-y="'+y+'" aria-pressed="'+on+'">'+y+'</button>';
  }).join('');
  const factorName=rr.def.label;
  const signTxt=FAC.mode==='def'
    ? 'вклад в изменение дефицита ликвидности (обратный знак фактора ЦБ)'
    : 'вклад в изменение корсчетов (знак как в таблице ЦБ)';
  document.getElementById('seaLinkNote').textContent='Показан один фактор: «'+factorName+'» — '+signTxt+', млрд ₽. Ряд факторов доступен с '+ruDate(FEFF_FIRST)+'; до 09.01.2017 бюджетные операции в архиве даны без разбивки.';
  document.getElementById('seaLinkNote').textContent+=' Среднее рассчитывается только по выбранным годам.';
  if(seaIsPct()) document.getElementById('seaLinkNote').textContent+=' Единицы: '+seaUnitName()+' — дневной вклад делится на последнее доступное месячное значение '+SEA.unit.toUpperCase()+' на дату.';
  document.getElementById('seaNoteText').textContent='Значения — вклад выбранного фактора (млрд ₽). Переключатель «Значения»: «по периодам» показывает дневной (для вида «год» — месячный) вклад, «накопленно» — накопленный итог с начала месяца (для вида «год» — с начала года). Вид «месяц» сопоставляет один и тот же календарный месяц за выбранные годы по дням месяца. Вид «год» суммирует дневные значения внутри каждого месяца. Для фактора «Наличные деньги» доступны единицы «% M1» и «% M2»: дневной вклад делится на последнее доступное месячное значение M1 или M2 на дату и умножается на 100. Годы выбираются чипами: на графике и в таблице остаются только отмеченные годы, и среднее считается только по ним; неполные месяцы (начало ряда в январе 2014 года и текущий неполный месяц) отмечены звёздочкой. Цвета: выбранный последний год — синий, предыдущие выбранные годы — приглушённые серо-синие, среднее — жирная пунктирная тёмная линия.';
  if(!rr.rows.length){
    seaEmpty('Нет данных по выбранному фактору.');
    return;
  }
  const mode=SEA.mode;
  const cumWord=SEA.cum?'накопленным итогом ':'';
  if(mode==='month'){
    const flow=seaBuildMonth(SEA.month, SEA.years);
    const view=SEA.cum?seaCumSeries(flow.lines,flow.avg,31):{lines:flow.lines,avg:flow.avg};
    hint.textContent='вид «месяц» · выбранный месяц по годам'+(SEA.cum?' · накопленный итог':'')+' · '+seaUnitName();
    document.getElementById('seaTblHead').textContent='Детализация '+cumWord+'по дням месяца · '+seaCap(FULLM[SEA.month-1])+' · '+seaUnitName();
    seaDrawDay({
      lines:view.lines,avg:view.avg,maxDays:31,
      tipTitle:d=>'День '+d+' · '+FULLM[SEA.month-1],
      unitText:SEA.cum?'накопленный вклад, '+seaUnitName()+' с начала месяца':'вклад фактора, '+seaUnitName()+' за день',
      axisLabel:'день месяца'+(SEA.cum?' · накопленно':''),
      axisUnit:seaUnitName(),
      tickFmt:seaIsPct()?function(v){return num(v,2)+'%';}:function(v){return num(v,0);},
      aria:'Сезонность фактора по дням месяца '+FULLM[SEA.month-1]
    });
    document.getElementById('seaLegend').innerHTML=seaLegendHtml(view.lines,view.avg);
    const rowKeys=Array.from({length:31},(_,i)=>i+1);
    seaRenderTable(view.lines,view.avg,rowKeys,k=>String(k),'День месяца');
    const sums=flow.lines.map(l=>{
      let s=0; for(let d=1;d<=31;d++){ const v=l.values[d]; if(v!==null && v!==undefined) s+=v; } return s;
    });
    const fullSums=sums.filter((v,i)=>!flow.lines[i].partial);
    const use=fullSums.length?fullSums:sums;
    const avgSum=use.reduce((a,b)=>a+b,0)/use.length;
    const li=flow.lines.length-1, lastL=flow.lines[li], lastSum=sums[li];
    document.getElementById('seaNote').innerHTML='<b>'+seaCap(FULLM[SEA.month-1])+'</b> · сумма фактора «'+factorName+'» за месяц: в среднем по '+(fullSums.length?'полным годам':'годам')+' <b>'+seaFmt(avgSum)+'</b>'+seaUnitAfter()+'; в '+lastL.label+' году — <b>'+seaFmt(lastSum)+'</b>'+seaUnitAfter()+(lastL.partial?' (неполный месяц, данные по '+ruDate(LAST)+')':'')+'.';
  }else{
    const flow=seaBuildYear(SEA.years);
    const view=SEA.cum?seaCumSeries(flow.lines,flow.avg,12):{lines:flow.lines,avg:flow.avg};
    hint.textContent='вид «год» · месяцы года по годам'+(SEA.cum?' · накопленный итог':'')+' · '+seaUnitName();
    document.getElementById('seaTblHead').textContent='Детализация '+cumWord+'по месяцам года · '+seaUnitName();
    seaDrawYear({
      lines:view.lines,avg:view.avg,
      tipTitle:m=>seaCap(FULLM[m-1]),
      unitText:SEA.cum?'накопленный вклад, '+seaUnitName()+' с начала года':'вклад фактора, '+seaUnitName()+' за месяц',
      axisLabel:'месяц года'+(SEA.cum?' · накопленно':''),
      axisUnit:seaUnitName(),
      tickFmt:seaIsPct()?function(v){return num(v,2)+'%';}:function(v){return num(v,0);},
      aria:'Сезонность фактора по месяцам года'
    });
    document.getElementById('seaLegend').innerHTML=seaLegendHtml(view.lines,view.avg);
    const rowKeys=Array.from({length:12},(_,i)=>i+1);
    seaRenderTable(view.lines,view.avg,rowKeys,k=>seaCap(FULLM[k-1]),'Месяц');
    let sumAvg=0, maxM=-1, minM=-1;
    for(let m=1;m<=12;m++){
      const v=flow.avg.values[m];
      if(v===null||v===undefined) continue;
      sumAvg+=v;
      if(maxM<0 || v>flow.avg.values[maxM]) maxM=m;
      if(minM<0 || v<flow.avg.values[minM]) minM=m;
    }
    const last=flow.lines[flow.lines.length-1];
    let lastTotal=0;
    for(let m=1;m<=12;m++){ const v=last.values[m]; if(v!==null && v!==undefined) lastTotal+=v; }
    let txt='Среднее за год по полным месяцам: <b>'+seaFmt(sumAvg)+'</b>'+seaUnitAfter();
    if(maxM>0) txt+='; максимум — '+FULLM[maxM-1]+' ('+seaFmt(flow.avg.values[maxM])+'), минимум — '+FULLM[minM-1]+' ('+seaFmt(flow.avg.values[minM])+')';
    txt+='; '+last.label+': <b>'+seaFmt(lastTotal)+'</b>'+seaUnitAfter()+(last.partialMonths.size?' (включая неполный месяц)':'')+'.';
    document.getElementById('seaNote').innerHTML=txt;
  }
  const sc=document.getElementById('chartSea').closest('.chart-scroll');
  if(sc) sc.scrollLeft=0;
}
document.getElementById('seaYears').addEventListener('click',e=>{
  const b=e.target.closest?e.target.closest('button[data-y]'):null;
  if(!b) return;
  const y=+b.dataset.y;
  const cur=SEA.years?SEA.years.slice():[];
  const at=cur.indexOf(y);
  if(at>=0){ if(cur.length<=1) return; cur.splice(at,1); } else cur.push(y);
  cur.sort((a,b)=>a-b);
  SEA.years=cur;
  renderSeason();
});
document.getElementById('seaYearsAll').addEventListener('click',()=>{ SEA.years=seaAvailableYears(); renderSeason(); });
document.getElementById('seaYearsLast5').addEventListener('click',()=>{ SEA.years=seaAvailableYears().slice(-5); renderSeason(); });
document.getElementById('seaFactor').addEventListener('change',e=>{ SEA.factor=e.target.value; renderSeason(); });
document.getElementById('seaMonth').addEventListener('change',e=>{ SEA.month=+e.target.value; renderSeason(); });
document.querySelectorAll('#segSeaMode button').forEach(b=>{
  b.addEventListener('click',()=>{ SEA.mode=b.dataset.sm; renderSeason(); });
});
document.querySelectorAll('#segSeaCum button').forEach(b=>{
  b.addEventListener('click',()=>{ SEA.cum=b.dataset.sc==='cum'; renderSeason(); });
});
document.querySelectorAll('#segSeaUnit button').forEach(b=>{
  b.addEventListener('click',()=>{ SEA.unit=b.dataset.su; renderSeason(); });
});

/* ---------- общий тултип ---------- */
document.addEventListener('mouseover',e=>{
  const t=e.target.closest?e.target.closest('[data-tip]'):null;
  if(t){ tip.innerHTML=t.getAttribute('data-tip'); tip.style.opacity='1'; }
});
document.addEventListener('mousemove',e=>{
  if(tip.style.opacity==='1'){
    tip.style.left=Math.min(e.clientX+14,window.innerWidth-284)+'px';
    tip.style.top=Math.min(e.clientY+16,window.innerHeight-120)+'px';
  }
});
document.addEventListener('mouseout',e=>{
  const t=e.target.closest?e.target.closest('[data-tip]'):null;
  if(t) tip.style.opacity='0';
});
document.addEventListener('touchstart',e=>{
  const t=e.target.closest?e.target.closest('[data-tip]'):null;
  if(t && e.touches[0]){
    placeTip(t.getAttribute('data-tip'),e.touches[0].clientX,e.touches[0].clientY-120);
  }
},{passive:true});
document.addEventListener('touchend',()=>{ setTimeout(()=>{ tip.style.opacity='0'; },2500); },{passive:true});

renderSnapshot();
fromEl.value=MAIN.from; toEl.value=MAIN.to;
syncRangeBtns();
renderMain();
scrollMainEnd();
renderFac();

/* ---------- меню разделов: подсветка активного пункта ---------- */
(function(){
  const links=[...document.querySelectorAll('#toc a')];
  const secs=links.map(a=>document.getElementById(a.dataset.t)).filter(Boolean);
  if(!links.length || !secs.length) return;
  let cur='';
  function setActive(id){
    if(id===cur) return;
    cur=id;
    links.forEach(a=>a.classList.toggle('active',a.dataset.t===id));
  }
  function update(){
    const y=window.scrollY+90;
    let id=secs[0].id;
    secs.forEach(s=>{ if(s.getBoundingClientRect().top+window.scrollY<=y) id=s.id; });
    setActive(id);
  }
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update);
  update();
})();
</script>
<a class="back-cat" href="index.html" aria-label="Вернуться в каталог">← Каталог</a>
<style>
.back-cat{position:fixed;left:18px;bottom:18px;z-index:100;display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;background:#fff;border:1.5px solid #101014;color:#101014;font-family:inherit;font-size:12.5px;font-weight:700;line-height:1;text-decoration:none;letter-spacing:.02em;box-shadow:0 8px 20px rgba(0,0,0,.10);transition:background .15s,color .15s}
.back-cat:hover{background:#101014;color:#fff}
@media (max-width:620px){.back-cat{left:12px;bottom:12px;padding:9px 14px}}
@media print{.back-cat{display:none}}
</style>
</body>
</html>
