<script>
const B=__BLQ__.map(s=>{const p=s.split('|');return [p[0]].concat(p.slice(1).map(Number));});
const F=__FLK__.map(s=>{const p=s.split('|');return [p[0]].concat(p.slice(1).map(Number));});
const REL_DATA=__REL__;
const MONTHS=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const FULLM=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
const FIRST=B[0][0], LAST=B[B.length-1][0];
const tip=document.getElementById('tip');

function fmt(v,d){ d=d===undefined?1:d; return Math.abs(v).toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d}); }
function num(v,d){ d=d===undefined?1:d; return (v<0?'−':'')+fmt(v,d); }
function sgn(v,d){ d=d===undefined?1:d; return (v>0?'+':v<0?'−':'')+fmt(v,d); }
function ruDate(iso){ return iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4); }
function shortDate(iso){ return iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(2,4); }
function shiftISO(iso,days){ const d=new Date(iso+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); }
function niceTicks(a,b,cnt){
  const span=b-a; if(!(span>0)) return [0];
  const raw=span/cnt, mag=Math.pow(10,Math.floor(Math.log10(raw))), norm=raw/mag;
  let step = norm<=1?1 : norm<=2?2 : norm<=2.5?2.5 : norm<=5?5 : 10;
  step*=mag;
  const out=[]; let v=Math.ceil((a-1e-9)/step)*step;
  for(;v<=b+1e-9;v+=step) out.push(Number(v.toFixed(6)));
  return out;
}
function sq(color){ return "<span style='color:"+color+"'>■</span>"; }
function showTipAt(html,e){
  tip.innerHTML=html; tip.style.opacity='1';
  tip.style.left=Math.min(e.clientX+14,window.innerWidth-284)+'px';
  tip.style.top=Math.min(e.clientY+16,window.innerHeight-140)+'px';
}
function placeTip(html,clientX,clientY){
  tip.innerHTML=html; tip.style.opacity='1';
  tip.style.left=Math.max(8,Math.min(clientX+14,window.innerWidth-284))+'px';
  tip.style.top=Math.max(8,Math.min(clientY+16,window.innerHeight-150))+'px';
}
function relAsof(key, iso){
  const arr=REL_DATA && REL_DATA[key];
  if(!arr || !arr.length) return null;
  const ym=iso.slice(0,7);
  let lo=0, hi=arr.length-1, ans=null;
  while(lo<=hi){
    const mid=(lo+hi)>>1;
    if(arr[mid][0]<=ym){ ans=arr[mid][1]; lo=mid+1; } else hi=mid-1;
  }
  return ans;
}
function relLatest(key){
  const arr=REL_DATA && REL_DATA[key];
  return arr && arr.length ? arr[arr.length-1][0] : '';
}
function relFirst(key){
  const arr=REL_DATA && REL_DATA[key];
  return arr && arr.length ? arr[0][1] : null;
}

/* ---------- Таблица «На сегодня» ---------- */
function renderSnapshot(){
  const n=B.length, last=B[n-1], prev=B[n-2];
  const prevYear=String(+LAST.slice(0,4)-1);
  const ytdEnd=B.filter(r=>r[0]<=prevYear+'-12-31').pop();
  const yaEnd=B.filter(r=>r[0]<=prevYear+LAST.slice(4)).pop();
  const defs=[
    ['Дефицит ликвидности',1,true],
    ['Без учета корсчетов',2,false],
    ['Требования Банка России',3,false],
    ['Обязательства Банка России',8,false],
    ['Средства на корсчетах',13,false],
    ['Обязательные резервы (УОР)',14,false]
  ];
  const cls=v=>v>0?'up':(v<0?'down':'');
  let html='<thead><tr><th>Показатель</th><th class="num">На сегодня</th><th class="num">За день</th><th class="num">С начала года</th><th class="num">Год к году</th></tr></thead><tbody>';
  defs.forEach(d=>{
    const idx=d[1];
    const day=last[idx]-prev[idx], ytd=last[idx]-ytdEnd[idx], yoy=last[idx]-yaEnd[idx];
    html+='<tr'+(d[2]?' class="hl"':'')+'><td>'+d[0]+'</td>'+
      '<td class="num">'+fmt(last[idx])+'</td>'+
      '<td class="num"><span class="'+cls(day)+'">'+sgn(day)+'</span></td>'+
      '<td class="num"><span class="'+cls(ytd)+'">'+sgn(ytd)+'</span></td>'+
      '<td class="num"><span class="'+cls(yoy)+'">'+sgn(yoy)+'</span></td></tr>';
  });
  html+='</tbody>';
  document.getElementById('snapTable').innerHTML=html;
}

/* ---------- Основной график: настройки и агрегация ---------- */
const MAIN={mode:'def',gran:'m',agg:'last',from:shiftISO(LAST,-1095),to:LAST,preset:'3y',unit:'abs',structComps:null};
function mainPct(){ return MAIN.unit==='pct'; }
function mainUnitName(){ return mainPct()?'% активов':'млрд ₽'; }
function mainNum(v,d){ return mainPct()?num(v,d===undefined?2:d)+'%':num(v,d===undefined?1:d); }
function mainFmt(v,d){ return mainPct()?fmt(v,d===undefined?2:d)+'%':fmt(v,d===undefined?1:d); }
const REQ=[{i:4,c:'#2447ff',n:'Аукционы репо и вал. своп'},{i:5,c:'#8ea2ff',n:'Аукционы обесп. кредиты'},{i:6,c:'#7a5cff',n:'ОПД репо и вал. своп'},{i:7,c:'#0fb5a5',n:'ОПД обесп. кредиты'}];
const OBL=[{i:9,c:'#ffb020',n:'Депозиты: аукционы'},{i:10,c:'#ff5a3c',n:'Депозиты: ОПД'},{i:11,c:'#a78bff',n:'КОБР'}];

function rangeFor(p){
  if(p==='all') return [FIRST,LAST];
  if(p==='ytd') return [LAST.slice(0,4)+'-01-01',LAST];
  if(p==='12m') return [shiftISO(LAST,-365),LAST];
  return [shiftISO(LAST,-1095),LAST];
}
function bucketKey(iso,gran){
  const y=iso.slice(0,4), m=+iso.slice(5,7);
  if(gran==='d') return iso;
  if(gran==='m') return iso.slice(0,7);
  if(gran==='q') return y+'-Q'+(Math.floor((m-1)/3)+1);
  return y;
}
function currentRows(){
  let a=MAIN.from, b=MAIN.to;
  if(a>b){ const t=a; a=b; b=t; }
  return B.filter(r=>r[0]>=a && r[0]<=b);
}
function mainRows(){
  const rows=currentRows();
  if(!mainPct()) return rows;
  return rows.map(r=>{
    const a=relAsof('assets', r[0]);
    const out=[r[0]];
    for(let j=1;j<=14;j++) out.push(a ? r[j]/a*100 : null);
    return out;
  });
}
function buildBuckets(rows){
  const groups=[], map=new Map();
  for(const r of rows){
    const key=bucketKey(r[0],MAIN.gran);
    let g=map.get(key);
    if(!g){ g={key:key,rows:[]}; map.set(key,g); groups.push(g); }
    g.rows.push(r);
  }
  return groups.map(g=>{
    const cnt=g.rows.length;
    const out=[g.key];
    if(MAIN.agg==='avg'){
      const sums=new Array(14).fill(0);
      for(const r of g.rows) for(let k=1;k<=14;k++) sums[k-1]+=r[k];
      for(let k=0;k<14;k++) out.push(sums[k]/cnt);
    } else {
      const r=g.rows[cnt-1];
      for(let k=1;k<=14;k++) out.push(r[k]);
    }
    out.key=g.key; out.n=cnt; out.srcLast=g.rows[cnt-1][0]; out.srcFirst=g.rows[0][0];
    return out;
  });
}
function bucketTitle(b){
  const k=b.key;
  if(MAIN.gran==='d') return ruDate(k);
  if(MAIN.gran==='m'){ return FULLM[+k.slice(5,7)-1]+' '+k.slice(0,4); }
  if(MAIN.gran==='q'){ return (+k.slice(6))+' квартал '+k.slice(0,4); }
  return k+' год';
}
function bucketTick(b){
  const k=b.key;
  if(MAIN.gran==='d') return shortDate(k);
  if(MAIN.gran==='m'){ return MONTHS[+k.slice(5,7)-1]+' '+k.slice(2,4); }
  if(MAIN.gran==='q'){ return (+k.slice(6))+'кв '+k.slice(2,4); }
  return k;
}
function aggNote(b){
  if(MAIN.agg==='avg'){
    if(MAIN.gran==='d') return 'значение за день';
    return 'среднее за период ('+b.n+' торг. дн.)';
  }
  if(MAIN.gran==='d') return 'на дату';
  return 'последняя дата периода — '+ruDate(b.srcLast);
}
function tickIdxs(n){
  const m=Math.min(n,6), out=[];
  for(let k=0;k<m;k++){
    const idx=m===1?0:Math.round(k*(n-1)/(m-1));
    if(out.indexOf(idx)<0) out.push(idx);
  }
  return out;
}

/* ---------- Режим «Дефицит» ---------- */
function renderMainDef(buckets){
  const n=buckets.length;
  let mn=0, mx=0;
  buckets.forEach(r=>{ if(r[1]<mn)mn=r[1]; if(r[2]<mn)mn=r[2]; if(r[1]>mx)mx=r[1]; if(r[2]>mx)mx=r[2]; });
  const pad=(mx-mn)*0.07; mn-=pad; mx+=pad;
  const ticks=niceTicks(mn,mx,6);
  const W=960,H=340,padL=58,padR=94,padT=22,padB=34;
  const plotW=W-padL-padR, plotH=H-padT-padB;
  const x=i=> n===1 ? padL+plotW/2 : padL+i*plotW/(n-1);
  const y=v=>padT+(mx-v)/(mx-mn)*plotH;
  let out='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Динамика дефицита/профицита ликвидности">';
  out+='<text x="6" y="13" font-size="10" fill="#74747c">'+mainUnitName()+'</text>';
  ticks.forEach(t=>{
    const yy=y(t).toFixed(1);
    const zero=Math.abs(t)<1e-9;
    out+='<line x1="'+padL+'" y1="'+yy+'" x2="'+(W-padR)+'" y2="'+yy+'" stroke="'+(zero?'#101014':'#f0f0f3')+'" stroke-width="1"'+(zero?' stroke-dasharray="3 3"':'')+'/>';
    out+='<text x="'+(padL-8)+'" y="'+(y(t)+3.5).toFixed(1)+'" text-anchor="end" font-size="10" fill="#74747c">'+num(t,mainPct()?1:0)+'</text>';
  });
  if(n>=2){
    let area='M'+x(0).toFixed(1)+' '+y(0).toFixed(1);
    let d0='', d1='';
    buckets.forEach((r,i)=>{
      const xx=x(i).toFixed(1), yy0=y(r[1]).toFixed(1), yy1=y(r[2]).toFixed(1);
      area+=' L'+xx+' '+yy0;
      d0+=(i?' L':'M')+xx+' '+yy0;
      d1+=(i?' L':'M')+xx+' '+yy1;
    });
    area+=' L'+x(n-1).toFixed(1)+' '+y(0).toFixed(1)+' Z';
    out+='<path d="'+area+'" fill="rgba(36,71,255,.07)"/>';
    out+='<path d="'+d1+'" fill="none" stroke="#74747c" stroke-width="1.25" stroke-dasharray="4 3" opacity=".75"/>';
    out+='<path d="'+d0+'" fill="none" stroke="#2447ff" stroke-width="2.4" stroke-linejoin="round"/>';
    if(n<=40){
      buckets.forEach((r,i)=>{
        out+='<circle cx="'+x(i).toFixed(1)+'" cy="'+y(r[1]).toFixed(1)+'" r="2.6" fill="#2447ff"/>';
      });
    }
  }
  const idxs=tickIdxs(n);
  idxs.forEach(idx=>{
    const anchor=idx===0?'start':(idx===n-1?'end':'middle');
    out+='<text x="'+x(idx).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+anchor+'" font-size="10" fill="#74747c">'+bucketTick(buckets[idx])+'</text>';
  });
  const lastB=buckets[n-1], lv=lastB[1], lx=x(n-1);
  out+='<circle cx="'+lx.toFixed(1)+'" cy="'+y(lv).toFixed(1)+'" r="4.5" fill="#2447ff" stroke="#fff" stroke-width="2"/>';
  out+='<text x="'+(lx+9).toFixed(1)+'" y="'+(y(lv)+3).toFixed(1)+'" font-size="12" font-weight="700" fill="#2447ff">'+mainNum(lv)+'</text>';
  out+='<text x="'+(lx+9).toFixed(1)+'" y="'+(y(lv)+16).toFixed(1)+'" font-size="9.5" fill="#74747c">'+shortDate(lastB.srcLast)+'</text>';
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
    const r=buckets[idx], xx=x(idx), yy0=y(r[1]), yy1=y(r[2]);
    hov.innerHTML='<line x1="'+xx.toFixed(1)+'" y1="'+padT+'" x2="'+xx.toFixed(1)+'" y2="'+(padT+plotH)+'" stroke="#101014" stroke-width="1" opacity=".35"/>'+
      '<circle cx="'+xx.toFixed(1)+'" cy="'+yy1.toFixed(1)+'" r="3.2" fill="#74747c"/>'+
      '<circle cx="'+xx.toFixed(1)+'" cy="'+yy0.toFixed(1)+'" r="4.2" fill="#2447ff" stroke="#fff" stroke-width="1.5"/>';
    const html='<b>'+bucketTitle(r)+'</b><br><span style="opacity:.8">'+aggNote(r)+'</span><br>Дефицит: <b>'+mainNum(r[1])+'</b>'+(mainPct()?'':' млрд ₽')+'<br>Без учета корсчетов: '+mainNum(r[2])+'<br>Требования: '+mainFmt(r[3])+'<br>Обязательства: '+mainFmt(r[8])+'<br>Корсчета: '+mainFmt(r[13])+' · УОР: '+mainFmt(r[14]);
    placeTip(html,clientX,clientY);
  }
  function hide(){ hov.innerHTML=''; tip.style.opacity='0'; }
  hit.addEventListener('mousemove',e=>move(e.clientX,e.clientY));
  hit.addEventListener('mouseleave',hide);
  hit.addEventListener('touchstart',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchmove',e=>{ if(e.touches[0]) move(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
  hit.addEventListener('touchend',()=>setTimeout(hide,2500),{passive:true});
}
