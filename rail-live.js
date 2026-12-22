/* INTONE Rail: provider-estimated UK train positions, never GPS or invented future movement. */
(()=>{
  if(typeof map==='undefined')return;
  const button=document.querySelector('[data-layer="trains"]'),info=document.querySelector('#info');
  if(!button)return;
  const SOURCE='intone-rail',DOT='intone-rail-dot',ICON='intone-rail-icon',IMAGE='intone-rail-symbol';
  const REFRESH=35000,STALE=120000,EXPIRE=300000;
  let lastDraw=0;
  let enabled=false,selected=null,following=false,timer=null,busy=null,frame=null,stamp=0,lastError='',records=new Map(),positions=new Map();
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const str=v=>typeof v==='string'&&v.trim()?v.trim():'—';
  const fresh=()=>stamp>0&&Date.now()-stamp<=STALE;
  const age=()=>stamp?Math.max(0,Math.floor((Date.now()-stamp)/1000)):null;
  const status=t=>t.status==='cancelled'?'Cancelled':typeof t.delay_min==='number'?t.delay_min>0?t.delay_min+' min late':t.delay_min<0?Math.abs(t.delay_min)+' min early':'On time':t.status==='on_time'?'Reported on time':str(t.status).replace(/_/g,' ');
  const panel=document.createElement('section');panel.id='intone-rail-panel';panel.hidden=true;
  panel.innerHTML='<div class="ir-head"><div><strong id="ir-operator">Train</strong><small id="ir-age"></small></div><button id="ir-close" aria-label="Close train details">×</button></div><div class="ir-route"><b id="ir-from"></b><span>→</span><b id="ir-to"></b></div><div id="ir-status"></div><div class="ir-grid"><div><small>Last reported location</small><b id="ir-last"></b></div><div><small>Next timing point</small><b id="ir-next"></b></div></div><div class="ir-actions"><button id="ir-follow">Follow train</button><button id="ir-ai">✦ Ask AI</button></div><small>Estimated positions, not GPS · <a href="https://railinfo.uk/" target="_blank" rel="noopener noreferrer">RailInfo</a> / Network Rail &amp; National Rail</small>';
  document.querySelector('#app').append(panel);
  const $=s=>panel.querySelector(s),write=(s,v)=>{$(s).textContent=v};
  function close(){selected=null;following=false;panel.hidden=true}
  $('#ir-close').onclick=close;
  $('#ir-follow').onclick=()=>{if(!selected||!fresh())return;following=!following;details();if(following)focus(true)};
  $('#ir-ai').onclick=()=>window.UKMapAI?.start();
  const css=document.createElement('style');
  css.textContent=`
#intone-rail-panel[hidden],body.navigating #intone-rail-panel,body.flight-follow #intone-rail-panel{display:none!important}
#intone-rail-panel{position:absolute;z-index:43;left:12px;right:12px;bottom:85px;max-width:420px;margin:auto;padding:14px;border:1px solid var(--line,#475d6c);border-radius:19px;background:var(--glass,#172632);color:var(--ink,#fff);box-shadow:0 8px 30px #0005;backdrop-filter:blur(18px);font-size:13px}
.ir-head{display:flex;justify-content:space-between;align-items:center}.ir-head strong{display:block;font-size:18px}.ir-head small,.ir-grid small{display:block;margin-top:4px;color:var(--muted,#aac1ce)}
#intone-rail-panel button{border:1px solid var(--line,#47616f);border-radius:11px;min-height:44px;background:var(--panel,#263d4a);color:var(--ink,#fff);font-size:13px;font-weight:700}#ir-close{width:44px;font-size:22px!important}
.ir-route{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;margin:12px 0;font-size:16px}.ir-route span{color:#8bcbdd}.ir-route b:last-child{text-align:right}#ir-status{font-weight:750;margin-bottom:10px}
.ir-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;border-top:1px solid var(--line,#47616f);padding-top:8px}.ir-grid b{display:block;font-size:13px;margin-top:4px}
.ir-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.ir-actions #ir-ai{background:#287ba0;color:white}
#intone-rail-panel>small{color:var(--muted,#aac1ce);font-size:10px}#intone-rail-panel a{color:inherit;text-decoration:underline}
`;document.head.append(css);
  function details(){
    const t=records.get(selected);if(!t){close();return}
    write('#ir-operator',str(t.operator)==='—'?'Rail service':str(t.operator));
    write('#ir-age',(fresh()?'Feed updated ':'Stale feed · ')+(age()===null?'time unknown':age()+'s ago'));
    write('#ir-from',str(t.origin));write('#ir-to',str(t.destination));write('#ir-status',status(t));
    write('#ir-last',str(t.last?.name)+(t.last?.time?' · '+t.last.time:''));
    write('#ir-next',str(t.next?.name)+(t.next?.est?' · '+t.next.est:''));
    write('#ir-follow',following?'Stop following':'Follow train');$('#ir-follow').disabled=!fresh();panel.hidden=false;
  }
  function focus(initial){
    const p=positions.get(selected);if(!p||!following||!fresh()||document.body.classList.contains('navigating')||document.body.classList.contains('flight-follow')||document.querySelector('#threeMap')?.style.display==='block')return;
    map.easeTo({center:p.to,zoom:initial?Math.max(13,map.getZoom()):map.getZoom(),duration:850,offset:[0,-60]});
  }
  function empty(){return {type:'FeatureCollection',features:[]}}
  function icon(){
    const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d');if(!g)return null;
    g.fillStyle='#fff';g.beginPath();if(g.roundRect)g.roundRect(10,5,28,32,7);else g.rect(10,5,28,32);g.fill();g.fillStyle='#244758';g.fillRect(15,11,18,11);
    g.fillStyle='#244758';g.beginPath();g.arc(17,29,2.8,0,Math.PI*2);g.arc(31,29,2.8,0,Math.PI*2);g.fill();
    g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();g.moveTo(16,35);g.lineTo(10,44);g.moveTo(32,35);g.lineTo(38,44);g.moveTo(12,41);g.lineTo(36,41);g.stroke();return g.getImageData(0,0,48,48);
  }
  function install(){
    if(!enabled)return;
    try{
      if(!map.getSource(SOURCE))map.addSource(SOURCE,{type:'geojson',data:empty(),attribution:'<a href="https://railinfo.uk/" target="_blank" rel="noopener">RailInfo</a> · Network Rail / National Rail (estimated train positions)'});
      if(!map.getLayer(DOT))map.addLayer({id:DOT,type:'circle',source:SOURCE,paint:{'circle-radius':['interpolate',['linear'],['zoom'],5,3.5,8,7,12,13],'circle-color':['match',['get','status'],'late','#ce7a36','cancelled','#af5964','stale','#647783','#287ba0'],'circle-stroke-color':'#e5f1f5','circle-stroke-width':1.1,'circle-opacity':.92}});
      if(!map.hasImage(IMAGE)){const image=icon();if(image)map.addImage(IMAGE,image,{pixelRatio:2})}
      if(map.hasImage(IMAGE)&&!map.getLayer(ICON))map.addLayer({id:ICON,type:'symbol',source:SOURCE,minzoom:8,layout:{'icon-image':IMAGE,'icon-size':['interpolate',['linear'],['zoom'],8,.55,12,1],'icon-allow-overlap':true,'icon-ignore-placement':true}});
      draw(performance.now());
    }catch(e){console.warn('Rail layer:',e.message)}
  }
  function sample(p,t){const f=clamp((t-p.start)/5000,0,1);return [p.from[0]+(p.to[0]-p.from[0])*f,p.from[1]+(p.to[1]-p.from[1])*f]}
  function draw(now){
    const src=map.getSource(SOURCE);if(!src)return;
    if(!enabled||!stamp||Date.now()-stamp>EXPIRE){src.setData(empty());return}
    const features=[];for(const [id,p] of positions){const t=records.get(id);if(t)features.push({type:'Feature',id,properties:{id,status:fresh()?t.status:'stale'},geometry:{type:'Point',coordinates:sample(p,now)}})}
    src.setData({type:'FeatureCollection',features});
  }
  function animate(now){
    if(frame===null)return;
    const moving=enabled&&[...positions.values()].some(p=>now-p.start<5000);
    if(!moving||now-lastDraw>=67){draw(now);lastDraw=now;}
    if(moving)frame=requestAnimationFrame(animate);else frame=null;
  }
  function ingest(data){
    const time=Date.parse(data.generated_at);if(!Number.isFinite(time)||time>Date.now()+60000||time<stamp)throw Error('Rail feed timestamp unavailable');
    if(!Array.isArray(data.trains))throw Error('Invalid rail feed');
    const next=new Map(),newpos=new Map(),now=performance.now();
    for(const t of data.trains){
      if(typeof t.id!=='string'||!Number.isFinite(t.lat)||!Number.isFinite(t.lon)||t.lat<49||t.lat>61||t.lon< -9||t.lon>3)continue;
      const to=[t.lon,t.lat],old=positions.get(t.id),from=old?sample(old,now):to;
      // Only interpolate short changes between actual provider estimates. No guessed track or velocity.
      const near=Math.hypot((to[0]-from[0])*Math.cos(t.lat*Math.PI/180),to[1]-from[1])<.025;
      newpos.set(t.id,{from:near?from:to,to,start:near&&old&&(from[0]!==to[0]||from[1]!==to[1])?now:now-5000});next.set(t.id,t);
    }
    records=next;positions=newpos;stamp=time;
    if(enabled){install();if(frame===null)frame=requestAnimationFrame(animate);if(selected){details();focus(false)}}
  }
  function report(){
    button.title=!enabled?'Show estimated UK train positions':lastError?lastError:fresh()?records.size+' estimated train positions':'Rail data stale or unavailable';
    if(!enabled)return;
    if(info){info.replaceChildren();const b=document.createElement('b'),s=document.createElement('span');b.textContent='Live rail';s.textContent=lastError||(!stamp?'Loading trains…':Date.now()-stamp>EXPIRE?'Rail positions expired; waiting for update.':records.size+' estimated positions · '+(fresh()?'updated '+age()+'s ago':'stale feed')+' · Tap a train');info.append(b,s)}
  }
  async function refresh(){
    if(busy)return busy;
    busy=(async()=>{try{const r=await fetch('/api/rail/trains',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error||'Rail data unavailable');ingest(d);lastError='';if(d.stale)lastError='Provider feed delayed; showing last estimates.';return true}catch(e){lastError=e.message||'Rail data unavailable';return false}finally{busy=null;report();if(enabled){draw(performance.now());if(selected)details()}}})();
    return busy;
  }
  function schedule(){clearTimeout(timer);if(enabled)timer=setTimeout(async()=>{if(!document.hidden)await refresh();schedule()},REFRESH)}
  async function setEnabled(on){
    enabled=!!on;button.classList.toggle('on',enabled);button.setAttribute('aria-pressed',String(enabled));clearTimeout(timer);
    if(!enabled){close();if(frame!==null)cancelAnimationFrame(frame);frame=null;draw(performance.now());if(info)info.textContent='Rail layer hidden.';return {ok:true,enabled:false}}
    report();install();const ok=fresh()||await refresh();schedule();return {ok,enabled:true,count:records.size,stale:!fresh(),error:ok?undefined:lastError,note:'Estimated train positions, not GPS.'};
  }
  button.onclick=()=>setEnabled(!enabled);
  button.disabled=false;button.removeAttribute('aria-disabled');button.setAttribute('aria-pressed','false');
  map.on('style.load',install);map.on('load',install);
  map.on('click',e=>{
    if(!enabled||!map.getLayer(DOT)||document.body.classList.contains('navigating')||document.body.classList.contains('flight-follow'))return;
    const layers=[DOT];if(map.getLayer(ICON))layers.push(ICON);
    const hit=map.queryRenderedFeatures(e.point,{layers})[0];if(!hit)return;
    const id=String(hit.properties.id);if(!records.has(id))return;
    selected=id;following=false;details();
  });
  map.on('dragstart',()=>{if(following){following=false;if(selected)details()}});
  document.addEventListener('visibilitychange',()=>{if(enabled&&!document.hidden&&!fresh())refresh()});
  window.IntoneRail={
    setEnabled,
    selected(){const t=records.get(selected);return t?{ok:true,train:t,generatedAt:new Date(stamp).toISOString(),stale:!fresh(),note:'Estimated position, not GPS. Last and next timing points may not be passenger stops.'}:{ok:false,error:'Tap a train first.'}},
    async search(query){if(!fresh())await refresh();if(!fresh())return {ok:false,error:lastError||'Rail feed stale'};const q=String(query||'').trim().toLowerCase(),b=map.getBounds();const matches=[...records.values()].filter(t=>q?[t.origin,t.destination,t.operator,t.last?.name,t.next?.name,t.id].some(v=>String(v||'').toLowerCase().includes(q)):t.lat>=b.getSouth()&&t.lat<=b.getNorth()&&t.lon>=b.getWest()&&t.lon<=b.getEast());return {ok:true,count:matches.length,trains:matches.slice(0,8),generatedAt:new Date(stamp).toISOString(),note:q?'Matching tracked services; estimated positions.':'Services in current map view, not necessarily user location; estimated positions.'}}
  };
})();
