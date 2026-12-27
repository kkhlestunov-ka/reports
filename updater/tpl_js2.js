/* ---------- Режим «Структура» ---------- */
const STRUCT_COMPS=REQ.concat(OBL);
function structCompKey(c){ return 'c'+c.i; }
function selectedStructComps(){
  const ids=MAIN.structComps;
  if(!ids) return STRUCT_COMPS;
  return STRUCT_COMPS.filter(c=>ids.has(structCompKey(c)));
}
function initStructCompUI(){
  const box=document.getElementById('structComps');
  if(!box) return;
  box.innerHTML=STRUCT_COMPS.map(c=>'<button type="button" class="year-chip" data-sc="'+structCompKey(c)+'" aria-pressed="true"><i style="background:'+c.c+'"></i>'+c.n+'</button>').join('');
  box.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
    const key=b.dataset.sc;
    if(!MAIN.structComps) MAIN.structComps=new Set(STRUCT_COMPS.map(structCompKey));
    if(MAIN.structComps.has(key)) MAIN.structComps.delete(key); else MAIN.structComps.add(key);
    if(MAIN.structComps.size===STRUCT_COMPS.length) MAIN.structComps=null;
    renderMain();
  }));
  const all=document.getElementById('structAll');
  if(all) all.addEventListener('click',()=>{ MAIN.structComps=null; renderMain(); });
}
function syncStructCompUI(){
  const box=document.getElementById('structComps');
  if(!box) return;
  const sel=new Set(selectedStructComps().map(structCompKey));
  box.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',sel.has(b.dataset.sc)?'true':'false'));
  const all=document.getElementById('structAll');
  if(all) all.style.visibility='visible';
}
function renderMainStruct(buckets){
  const n=buckets.length;
  const comps=selectedStructComps();
  const selReq=REQ.filter(c=>comps.indexOf(c)>=0);
  const selObl=OBL.filter(c=>comps.indexOf(c)>=0);
  const legend=document.getElementById('legendStruct');
  if(legend){
    legend.innerHTML=comps.map(c=>'<span><i style="background:'+c.c+'"></i>'+c.n+'</span>').join('')+
      '<span><span style="display:inline-block;width:22px;border-top:2.5px solid #101014;vertical-align:middle"></span>Дефицит (+)/профицит (−) ликвидности</span>';
  }
  let maxV=0, maxDef=0, minDef=0;
  buckets.forEach(r=>{
    let rq=0, ob=0;
    selReq.forEach(c=>rq+=r[c.i]); selObl.forEach(c=>ob+=r[c.i]);
    if(rq>maxV)maxV=rq; if(ob>maxV)maxV=ob;
    if(r[1]>maxDef)maxDef=r[1]; if(r[1]<minDef)minDef=r[1];
  });
  maxV=Math.max(maxV,maxDef,Math.abs(minDef));
  const raw=Math.max(maxV,1)*1.15/4, mag=Math.pow(10,Math.floor(Math.log10(raw))), norm=raw/mag;
  let st = norm<=1?1 : norm<=2?2 : norm<=2.5?2.5 : norm<=5?5 : 10; st*=mag;
  const maxAll=Math.ceil(Math.max(maxV,1)*1.15/st)*st;
  const W=960,H=380,padL=62,padR=100,padT=24,padB=34;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const y0=padT+plotH/2, scale=(plotH/2)/maxAll;
  const x=i=> n===1 ? padL+plotW/2 : padL+i*plotW/(n-1);
  const y=v=>y0-scale*v;
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Структура требований и обязательств Банка России">';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">'+mainUnitName()+'</text>';
  for(let t=st;t<=maxAll+1e-9;t+=st){
    const yu=y0-scale*t, yd=y0+scale*t;
    out+='<line x1="'+padL+'" y1="'+yu.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+yu.toFixed(1)+'" stroke="#f0f0f3" stroke-width="1"/>';
    out+='<line x1="'+padL+'" y1="'+yd.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+yd.toFixed(1)+'" stroke="#f0f0f3" stroke-width="1"/>';
    out+='<text x="'+(padL-8)+'" y="'+(yu+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+(mainPct()?fmt(t,1)+'%':fmt(t,0))+'</text>';
    out+='<text x="'+(padL-8)+'" y="'+(yd+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+(mainPct()?fmt(t,1)+'%':fmt(t,0))+'</text>';
  }
  out+='<line x1="'+padL+'" y1="'+y0.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+y0.toFixed(1)+'" stroke="#101014" stroke-width="1.2"/>';
  function drawStack(comps,sign){
    const cum=new Array(n).fill(0);
    comps.forEach(comp=>{
      const low=cum.slice(), high=new Array(n);
      for(let i=0;i<n;i++) high[i]=low[i]+buckets[i][comp.i];
      if(n>1){
        let d='';
        for(let i=0;i<n;i++) d+=(i?' L':'M')+x(i).toFixed(1)+' '+y(high[i]*sign).toFixed(1);
        for(let i=n-1;i>=0;i--) d+=' L'+x(i).toFixed(1)+' '+y(low[i]*sign).toFixed(1);
        d+=' Z';
        out+='<path d="'+d+'" fill="'+comp.c+'" fill-opacity="0.88"/>';
      }else{
        const xc=x(0), bw=48, ya=y(low[0]*sign), yb=y(high[0]*sign);
        out+='<rect x="'+(xc-bw/2).toFixed(1)+'" y="'+Math.min(ya,yb).toFixed(1)+'" width="'+bw+'" height="'+Math.abs(ya-yb).toFixed(1)+'" fill="'+comp.c+'" fill-opacity="0.88"/>';
      }
      for(let i=0;i<n;i++) cum[i]=high[i];
    });
    return cum;
  }
  const reqTotals=drawStack(selReq,1);
  const oblTotals=drawStack(selObl,-1);
  const idxs=tickIdxs(n);
  idxs.forEach(idx=>{
    const anchor=idx===0?'start':(idx===n-1?'end':'middle');
    out+='<text x="'+x(idx).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+anchor+'" font-size="10" fill="#74747c">'+bucketTick(buckets[idx])+'</text>';
  });
  /* Линия дефицита/профицита: разность требований и обязательств с учётом стр. 13, -корсчетов и +УОР */
  const defVals=buckets.map(r=>r[1]);
  if(n>1){
    let dd='';
    for(let i=0;i<n;i++) dd+=(i?' L':'M')+x(i).toFixed(1)+' '+y(defVals[i]).toFixed(1);
    out+='<path d="'+dd+'" fill="none" stroke="#101014" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>';
  }
  if(n<=40){
    for(let i=0;i<n;i++){
      out+='<circle cx="'+x(i).toFixed(1)+'" cy="'+y(defVals[i]).toFixed(1)+'" r="'+(n===1?6:3.4)+'" fill="#101014" stroke="#fff" stroke-width="1.5"/>';
    }
  }
  const lx=x(n-1)+9;
  if(selReq.length) out+='<text x="'+lx.toFixed(1)+'" y="'+(y(reqTotals[n-1])+3).toFixed(1)+'" font-size="11.5" font-weight="700" fill="#2447ff">'+mainFmt(reqTotals[n-1])+'</text>';
  if(selObl.length) out+='<text x="'+lx.toFixed(1)+'" y="'+(y(-oblTotals[n-1])+3).toFixed(1)+'" font-size="11.5" font-weight="700" fill="#ff5a3c">'+mainFmt(oblTotals[n-1])+'</text>';
  out+='<text x="'+lx.toFixed(1)+'" y="'+(y(defVals[n-1])+3).toFixed(1)+'" font-size="11.5" font-weight="800" fill="#101014">'+mainNum(defVals[n-1])+'</text>';
  out+='<text x="'+lx.toFixed(1)+'" y="'+(y(defVals[n-1])+16).toFixed(1)+'" font-size="9.5" fill="#74747c">дефицит</text>';
  out+='<rect id="mainHit" x="'+padL+'" y="'+padT+'" width="'+plotW+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>';
  out+='<g id="mainHover" pointer-events="none"></g>';
  out+='</svg>';
  const box=document.getElementById('chartMain');
  box.innerHTML=out;
  const svg=box.querySelector('svg'), hit=box.querySelector('#mainHit'), hov=box.querySelector('#mainHover');
  function move(clientX,clientY){
    const rect=svg.getBoundingClientRect();
    const sx=(clientX-rect.left)*(W/rect.width);
    let idx;
    if(n===1) idx=0;
    else { idx=Math.round((sx-padL)/plotW*(n-1)); idx=Math.max(0,Math.min(n-1,idx)); }
    const r=buckets[idx], xx=x(idx);
    const yReq=y(reqTotals[idx]), yObl=y(-oblTotals[idx]), yDef=y(defVals[idx]);
    hov.innerHTML='<line x1="'+xx.toFixed(1)+'" y1="'+padT+'" x2="'+xx.toFixed(1)+'" y2="'+(padT+plotH)+'" stroke="#101014" stroke-width="1" opacity=".35"/>'+
      (selReq.length?'<circle cx="'+xx.toFixed(1)+'" cy="'+yReq.toFixed(1)+'" r="4" fill="#2447ff" stroke="#fff" stroke-width="1.5"/>':'')+
      (selObl.length?'<circle cx="'+xx.toFixed(1)+'" cy="'+yObl.toFixed(1)+'" r="4" fill="#ff5a3c" stroke="#fff" stroke-width="1.5"/>':'')+
      '<circle cx="'+xx.toFixed(1)+'" cy="'+yDef.toFixed(1)+'" r="4.2" fill="#101014" stroke="#fff" stroke-width="1.5"/>';
    let html='<b>'+bucketTitle(r)+'</b><br><span style="opacity:.8">'+aggNote(r)+'</span><br>';
    if(selReq.length){
      const reqSum=selReq.reduce((a,c)=>a+r[c.i],0);
      html+='Требования'+(selReq.length<REQ.length?' (выбранные)':'')+': <b>'+mainFmt(reqSum)+'</b><br>';
      selReq.forEach(c=>{ if(r[c.i]>0) html+=sq(c.c)+' '+c.n+': '+mainFmt(r[c.i])+'<br>'; });
    }
    if(selObl.length){
      const oblSum=selObl.reduce((a,c)=>a+r[c.i],0);
      html+='Обязательства'+(selObl.length<OBL.length?' (выбранные)':'')+': <b>'+mainFmt(oblSum)+'</b><br>';
      selObl.forEach(c=>{ if(r[c.i]>0) html+=sq(c.c)+' '+c.n+': '+mainFmt(r[c.i])+'<br>'; });
    }
    html+='Дефицит ликвидности: <b>'+mainNum(r[1])+'</b><br>Операции на возвратной основе (стр. 13): '+mainFmt(r[11])+'<br>Корсчета (стр. 14): '+mainFmt(r[13])+' · УОР (стр. 15): '+mainFmt(r[14]);
    placeTip(html,clientX,clientY);
  }
  function hide(){ hov.innerHTML=''; tip.style.opacity='0'; }
  hit.addEventListener('mousemove',e=>move(e.clientX,e.clientY));
  hit.addEventListener('mouseleave',hide);
  hit.addEventListener('touchstart',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchmove',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchend',()=>setTimeout(hide,2500),{passive:true});
}

/* ---------- Переключатели основного графика ---------- */
function updateMainUI(){
  const def=MAIN.mode==='def';
  document.getElementById('legendDef').style.display=def?'flex':'none';
  document.getElementById('legendStruct').style.display=def?'none':'flex';
  const compRow=document.getElementById('structCompRow');
  if(compRow) compRow.style.display=def?'none':'flex';
  syncStructCompUI();
  document.getElementById('noteDef').style.display=def?'block':'none';
  document.getElementById('noteStruct').style.display=def?'none':'block';
  document.getElementById('mainHint').textContent=mainPct()
    ? (def?'дефицит (+) / профицит (−) как доля от активов банковского сектора, %':'структура требований и обязательств как доля от активов, %')
    : (def?'дефицит (+) / профицит (−), млрд ₽':'структура требований и обязательств, млрд ₽');
}
function renderMain(){
  const buckets=buildBuckets(mainRows());
  updateMainUI();
  if(!buckets.length){
    document.getElementById('chartMain').innerHTML='<p class="muted" style="padding:24px 0">Нет данных за выбранный период — в диапазоне нет торговых дней.</p>';
    return;
  }
  if(MAIN.mode==='def') renderMainDef(buckets); else renderMainStruct(buckets);
}
function syncRangeBtns(){
  document.querySelectorAll('#segRange button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.r===MAIN.preset?'true':'false'));
}
function syncSeg(sel,attr,val){
  document.querySelectorAll(sel+' button').forEach(b=>b.setAttribute('aria-pressed',b.dataset[attr]===val?'true':'false'));
}
const fromEl=document.getElementById('dateFrom'), toEl=document.getElementById('dateTo');
fromEl.min=FIRST; fromEl.max=LAST; toEl.min=FIRST; toEl.max=LAST;
function scrollMainEnd(){
  if(window.innerWidth<=760){
    const run=()=>{
      const box=document.getElementById('chartMain');
      const sc=box.closest('.chart-scroll');
      if(sc) sc.scrollLeft=sc.scrollWidth;
    };
    requestAnimationFrame(run);
    setTimeout(run,100);
  }
}
function applyRange(p){
  const r=rangeFor(p);
  MAIN.from=r[0]; MAIN.to=r[1]; MAIN.preset=p;
  fromEl.value=MAIN.from; toEl.value=MAIN.to;
  syncRangeBtns();
  renderMain();
  renderFac();
  scrollMainEnd();
}
fromEl.addEventListener('change',()=>{
  if(!fromEl.value) return;
  MAIN.from=fromEl.value<FIRST?FIRST:(fromEl.value>LAST?LAST:fromEl.value);
  if(MAIN.from>MAIN.to){ MAIN.to=MAIN.from; toEl.value=MAIN.to; }
  MAIN.preset=''; syncRangeBtns(); renderMain(); renderFac();
});
toEl.addEventListener('change',()=>{
  if(!toEl.value) return;
  MAIN.to=toEl.value<FIRST?FIRST:(toEl.value>LAST?LAST:toEl.value);
  if(MAIN.to<MAIN.from){ MAIN.from=MAIN.to; fromEl.value=MAIN.from; }
  MAIN.preset=''; syncRangeBtns(); renderMain(); renderFac();
});
document.querySelectorAll('#segMainMode button').forEach(b=>{
  b.addEventListener('click',()=>{ MAIN.mode=b.dataset.mm; syncSeg('#segMainMode','mm',MAIN.mode); renderMain(); });
});
document.querySelectorAll('#segGran button').forEach(b=>{
  b.addEventListener('click',()=>{ MAIN.gran=b.dataset.g; syncSeg('#segGran','g',MAIN.gran); renderMain(); renderFac(); });
});
document.querySelectorAll('#segAgg button').forEach(b=>{
  b.addEventListener('click',()=>{ MAIN.agg=b.dataset.a; syncSeg('#segAgg','a',MAIN.agg); renderMain(); renderFac(); });
});
document.querySelectorAll('#segMainUnit button').forEach(b=>{
  b.addEventListener('click',()=>{ MAIN.unit=b.dataset.u; syncSeg('#segMainUnit','u',MAIN.unit); renderMain(); });
});
document.querySelectorAll('#segRange button').forEach(b=>{
  b.addEventListener('click',()=>applyRange(b.dataset.r));
});

initStructCompUI();
