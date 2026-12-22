(()=>{
const K=()=>window.APP_CONFIG?.TOMTOM_API_KEY||'', search=document.querySelector('#search');
let pos=null,head=0,active=false,overview=false,rt=null,dest=null,dmark=null,pmark=null,timer,abort,lastReroute=0; let choices=[],choiceAt=0,choiceOrigin=null,baseline=null,choicePrefs=null,routeAt=0,navName='',monitor=true,lastTraffic=0,busy=false,epoch=0,preferences={avoid_motorways:false,avoid_tolls:false};

document.body.insertAdjacentHTML('beforeend',`
<div id="navSuggest" class="nav-suggest"></div>
<div id="routePreview" class="route-preview"><button id="closePreview">×</button><small>Drive to</small><b id="previewName"></b><div><strong id="previewEta"></strong><span id="previewTime"></span><span id="previewDist"></span></div><div id="routeOptions" class="route-options"></div><button id="startNav">Start</button></div>
<div id="turnCard" class="turn-card"><i id="turnIcon">↑</i><div><strong id="turnDist"></strong><b id="turnText"></b><small id="turnNext"></small></div></div>
<div id="navBottom" class="nav-bottom"><button id="endNav">✕<small>End</small></button><div><b id="eta"></b><span id="timeLeft"></span><span id="distLeft"></span></div><button id="overviewNav">Overview</button><button id="navAI" aria-label="Ask AI">AI</button></div>
<button id="recenterNav" class="recenter-nav">➤ Re-centre</button><div id="trafficOffer" class="traffic-offer" role="status"><span id="trafficOfferText"></span><button id="acceptShortcut">Switch</button><button id="dismissShortcut" aria-label="Dismiss">×</button></div>`);
const $=s=>document.querySelector(s), sugg=$('#navSuggest');
const rad=x=>x*Math.PI/180, esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function d(a,b){let R=6371000,x=rad(b.lat-a.lat),y=rad(b.lng-a.lng),q=Math.sin(x/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(y/2)**2;return 2*R*Math.asin(Math.sqrt(q))}
function bearing(a,b){let y=rad(b.lng-a.lng),p=rad(a.lat),q=rad(b.lat);return (Math.atan2(Math.sin(y)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(y))*180/Math.PI+360)%360}
const fd=m=>m<950?`${Math.max(10,Math.round(m/10)*10)} m`:`${(m/1609.344).toFixed(m<16000?1:0)} mi`;
const ft=s=>{let m=Math.max(1,Math.round(s/60));return m<60?`${m} min`:`${Math.floor(m/60)} hr ${m%60?m%60+' min':''}`.trim()};
const eta=s=>new Date(Date.now()+s*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
function icon(m=''){m=m.toUpperCase();if(m.includes('LEFT'))return'↰';if(m.includes('RIGHT'))return'↱';if(m.includes('ROUNDABOUT'))return'⟳';if(m.includes('UTURN'))return'↶';if(m.includes('ARRIVE'))return'●';return'↑'}
function markerEl(){let e=document.createElement('div');e.className='nav-pos';e.innerHTML='<div class="nav-cone"></div><div class="nav-dot"></div>';return e}
function paintPos(){if(!pos)return;if(!pmark)pmark=new maplibregl.Marker({element:markerEl(),rotationAlignment:'map',pitchAlignment:'map'}).setLngLat([pos.lng,pos.lat]).addTo(map);pmark.setLngLat([pos.lng,pos.lat]);pmark.getElement().querySelector('.nav-cone').style.transform=`translate(-50%,-88%) rotate(${head}deg)`}
function follow(){if(!pos)return;overview=false;$('#recenterNav').classList.remove('show');map.easeTo({center:[pos.lng,pos.lat],offset:[0,110],bearing:head,pitch:58,zoom:17.4,duration:450})}
function gps(p){let n={lng:p.coords.longitude,lat:p.coords.latitude,speed:p.coords.speed||0,accuracy:p.coords.accuracy,at:p.timestamp||Date.now()},h=Number.isFinite(p.coords.heading)?p.coords.heading:null;if(h===null&&pos&&n.speed>.7)h=bearing(pos,n);if(h!==null)head=h;pos=n;try{paintPos()}catch(_){}if(active&&pos.accuracy<=100){guidance();if(!overview)follow();reroute();trafficCheck()}}
navigator.geolocation?.watchPosition(gps,()=>{},{enableHighAccuracy:true,maximumAge:800,timeout:15000});
function getPos(){return new Promise((ok,no)=>pos&&Date.now()-pos.at<30000?ok(pos):navigator.geolocation.getCurrentPosition(p=>{gps(p);ok(pos)},no,{enableHighAccuracy:true,timeout:15000}))}
async function find(q,limit=6,signal){
 let bias=pos?`&lat=${pos.lat}&lon=${pos.lng}`:'';
 let u=`https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json?typeahead=true&limit=${limit}&countrySet=GB&language=en-GB&idxSet=POI,PAD,Str,Xstr,Geo,Addr,EPP${bias}&key=${encodeURIComponent(K())}`;
 let r=await fetch(u,{signal});if(!r.ok)throw Error('Search failed');return (await r.json()).results||[]
}
async function typeahead(){let q=search.value.trim();if(q.length<2){sugg.classList.remove('show');return}abort?.abort();abort=new AbortController();try{let a=await find(q,6,abort.signal);sugg.innerHTML=a.map((x,i)=>{let t=x.poi?.name||x.address?.freeformAddress||q,sub=[x.address?.freeformAddress,x.address?.postalCode].filter(Boolean).filter(v=>v!==t).join(' • ');return `<button data-i="${i}"><b>${esc(t)}</b><small>${esc(sub)}</small></button>`}).join('');sugg.classList.toggle('show',!!a.length);[...sugg.children].forEach((b,i)=>b.onclick=()=>choose(a[i]).catch(showError))}catch(e){if(e.name!=='AbortError')sugg.classList.remove('show')}}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const usable=r=>r&&finite(r.summary?.lengthInMeters)&&finite(r.summary?.travelTimeInSeconds)&&r.legs?.some(l=>l.points?.length>=2)&&!r.sections?.some(s=>String(s.sectionType).toLowerCase().replace('_','')==='travelmode'&&s.travelMode&&String(s.travelMode).toLowerCase()!=='car');
let routeRequests=[],routeBlockedUntil=0;
async function requestRoutes(o,z,prefs=preferences,reference=null){
 if(!K())throw Error('TomTom key is missing.');
 const now=Date.now();routeRequests=routeRequests.filter(t=>now-t<86400000);
 if(now<routeBlockedUntil||routeRequests.length>=160)throw Error('Routing free-use limit reached; try later.');
 routeRequests.push(now);
 const q=new URLSearchParams({traffic:'true',travelMode:'car',routeType:'fastest',instructionsType:'text',language:'en-GB',instructionAnnouncementPoints:'all',maxAlternatives:'2',alternativeType:reference?'betterRoute':'anyRoute',computeTravelTimeFor:'all',key:K()});
 q.append('sectionType','traffic');q.append('sectionType','travelMode');q.append('avoid','unpavedRoads');
 if(prefs.avoid_motorways)q.append('avoid','motorways');
 if(prefs.avoid_tolls)q.append('avoid','tollRoads');
 if(reference)q.set('reconstructionMode','normal');
 const url='https://api.tomtom.com/routing/1/calculateRoute/'+o.lat+','+o.lng+':'+z.lat+','+z.lng+'/json?'+q;
 const options={signal:AbortSignal.timeout?AbortSignal.timeout(25000):undefined};
 if(reference){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify({supportingPoints:reference});}
 const r=await fetch(url,options);
 if(r.status===429)routeBlockedUntil=Date.now()+60000;
 if(!r.ok)throw Error('Routing failed ('+r.status+')');
 const j=await r.json(); const routes=(j.routes||[]).filter(usable);
 if(!routes.length||(reference&&!usable(j.routes?.[0])))throw Error('No suitable driving route found.');
 return routes;
}
function describe(r,index){const s=r.summary;return {option:index+1,seconds:s.travelTimeInSeconds,minutes:Math.round(s.travelTimeInSeconds/60),miles:Math.round(s.lengthInMeters/160.9344)/10,trafficDelaySeconds:finite(s.trafficDelayInSeconds)?s.trafficDelayInSeconds:null,savingSeconds:baseline?Math.max(0,baseline.summary.travelTimeInSeconds-s.travelTimeInSeconds):null};}
function getOptions(){return choices.map(describe)}
function updatePreview(){if(!rt)return;const s=rt.summary;$('#previewName').textContent=navName;$('#previewEta').textContent=eta(s.travelTimeInSeconds);$('#previewTime').textContent=ft(s.travelTimeInSeconds);$('#previewDist').textContent=fd(s.lengthInMeters);$('#routeOptions').replaceChildren();choices.forEach((r,i)=>{const b=document.createElement('button');b.type='button';b.className='route-option'+(r===rt?' selected':'');b.textContent=(i+1)+'. '+ft(r.summary.travelTimeInSeconds)+' · '+fd(r.summary.lengthInMeters);b.onclick=()=>selectOption(i+1).catch(showError);$('#routeOptions').append(b)});}
function showError(e){document.querySelector('#info').innerHTML='<b>Navigation error</b><span>'+esc(e.message||e)+'</span>';if(active){$('#trafficOfferText').textContent=String(e.message||e);$('#acceptShortcut').hidden=true;$('#trafficOffer').classList.add('show');}}
function hideOffer(){$('#trafficOffer').classList.remove('show');$('#acceptShortcut').hidden=false;}
function setChoices(routes,o,ref,prefs=preferences,sorted=true){baseline=ref||null;choices=sorted?routes.slice().sort((a,b)=>a.summary.travelTimeInSeconds-b.summary.travelTimeInSeconds):routes;choiceAt=Date.now();choiceOrigin={...o};choicePrefs={...prefs};}
async function selectOption(option){if(busy)throw Error('Wait for the current route check to finish.');let i=Number(option)-1;if(!Number.isInteger(i)||!choices[i])throw Error('That route option does not exist.');if(!choiceOrigin||Date.now()-choiceAt>120000||(pos&&d(pos,choiceOrigin)>160))throw Error('Route options are stale. Find shortcuts again first.');rt=choices[i];preferences={...choicePrefs};routeAt=Date.now();lastTraffic=Date.now();lastReroute=Date.now();hideOffer();if(active){draw(false);guidance();}else{draw();updatePreview();}return {ok:true,selected:describe(rt,i),active};}
async function compare(prefs=preferences,automatic=false){
 if(!rt||!dest)throw Error('Set a destination first.');
 if(busy)throw Error('A route check is already running.');
 const o=await getPos();if(!o||o.accuracy>100)throw Error('GPS accuracy is too low. Wait for a clear location fix.');
 const version=epoch,z={...dest},current=rt;
 if(busy)throw Error('A route check is already running.');busy=true;lastTraffic=Date.now();
 try{
   const p=progress(),coords=pts(),remaining=coords.slice(p.index);
   let reference=null,routes;
   if(p.d<80&&remaining.length>=2&&remaining.length<=10000&&prefs.avoid_motorways===preferences.avoid_motorways&&prefs.avoid_tolls===preferences.avoid_tolls){
      try{
        const rr=await requestRoutes(o,z,prefs,remaining.map(c=>({latitude:c[1],longitude:c[0]})));
        reference=rr[0];routes=rr;
      }catch(e){if(/429|limit/i.test(e.message))throw e;}
   }
   if(!routes)routes=await requestRoutes(o,z,prefs);
   if(version!==epoch||rt!==current)throw Error('Journey changed; please check again.');
   setChoices(routes,o,reference,prefs);if(!active)updatePreview();
   const options=getOptions(),best=options[0],saving=best?.savingSeconds;
   if(active&&reference&&saving>=120&&choices[0]!==reference){
     $('#trafficOfferText').textContent='Faster route found: about '+Math.round(saving/60)+' min saved.';
     $('#acceptShortcut').hidden=false;$('#trafficOffer').classList.add('show');
     if(automatic&&!window.UKMapAI?.isActive?.()&&window.speechSynthesis){try{speechSynthesis.speak(new SpeechSynthesisUtterance('A faster route is available. About '+Math.round(saving/60)+' minutes saved.'))}catch(_){}}
   }else hideOffer();
   return {ok:true,source:'TomTom live traffic',checkedAt:new Date(choiceAt).toISOString(),currentRouteCompared:!!reference,currentRouteSeconds:reference?.summary.travelTimeInSeconds??null,options,fastestOption:1,preferences:{...prefs},message:reference?'Updated current route compared with available alternatives.':'Fresh routes from current GPS; current route could not be independently reassessed, so savings are unknown.'};
 }finally{busy=false}
}
async function trafficCheck(){if(!monitor||!active||busy||document.hidden||Date.now()-lastTraffic<120000||!pos||Date.now()-pos.at>30000)return;try{await compare(preferences,true)}catch(_){}}
function pts(){let a=[];(rt?.legs||[]).forEach(l=>l.points.forEach(p=>a.push([p.longitude,p.latitude])));return a}
function draw(fit=true){let c=pts(),data={type:'Feature',geometry:{type:'LineString',coordinates:c}};if(map.getSource('nav-route'))map.getSource('nav-route').setData(data);else{map.addSource('nav-route',{type:'geojson',data});map.addLayer({id:'nav-route-outline',type:'line',source:'nav-route',paint:{'line-color':'#06101d','line-width':12,'line-opacity':.78}});map.addLayer({id:'nav-route',type:'line',source:'nav-route',paint:{'line-color':'#16b9ff','line-width':7}})}if(fit&&c.length){let b=c.reduce((x,p)=>x.extend(p),new maplibregl.LngLatBounds(c[0],c[0]));map.fitBounds(b,{padding:{top:150,bottom:210,left:45,right:45},maxZoom:16,duration:750})}}
async function choose(x){
 const version=++epoch;const wasActive=active;const o=await getPos();
 if(o.accuracy>100)throw Error('GPS accuracy is too low. Wait for a clear location fix.');
 if(!x?.position||!finite(x.position.lon)||!finite(x.position.lat))throw Error('Destination not found.');
 const z={lng:x.position.lon,lat:x.position.lat},name=x.poi?.name||x.address?.freeformAddress||search.value;
 const routes=await requestRoutes(o,z,preferences);if(epoch!==version)throw Error('Destination changed.');
 if(wasActive)end();sugg.classList.remove('show');dest=z;navName=name;search.value=name;
 setChoices(routes,o,null);rt=choices[0];routeAt=Date.now();lastTraffic=Date.now();lastReroute=Date.now();
 if(document.querySelector('.mode[data-mode="3d"]')?.classList.contains('active'))document.querySelector('.mode[data-mode="nav"]')?.click();
 draw();dmark?.remove();dmark=new maplibregl.Marker({color:'#e53935'}).setLngLat([dest.lng,dest.lat]).addTo(map);
 updatePreview();$('#routePreview').classList.add('show');return {ok:true,destination:name,options:getOptions(),active:false};
}
function progress(){
 const coords=pts();let best=Infinity,cum=0,bm=0,bi=0;const scale=Math.cos(rad(pos.lat));
 for(let i=0;i<coords.length-1;i++){
   const a={lng:coords[i][0],lat:coords[i][1]},b={lng:coords[i+1][0],lat:coords[i+1][1]};
   const ax=(a.lng-pos.lng)*scale,ay=a.lat-pos.lat,dx=(b.lng-a.lng)*scale,dy=b.lat-a.lat;
   const denom=dx*dx+dy*dy,t=denom?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/denom)):0;
   const point={lng:a.lng+(b.lng-a.lng)*t,lat:a.lat+(b.lat-a.lat)*t},dist=d(pos,point),len=d(a,b);
   if(dist<best){best=dist;bm=cum+len*t;bi=i+(t>.5?1:0)}
   cum+=len;
 }
 return {d:best,m:bm,index:bi};
}
function guidance(){if(!rt||!pos)return;let pr=progress(),s=rt.summary,rm=Math.max(0,s.lengthInMeters-pr.m),rs=Math.max(0,s.travelTimeInSeconds*(rm/Math.max(1,s.lengthInMeters)));$('#eta').textContent=eta(rs);$('#timeLeft').textContent=ft(rs);$('#distLeft').textContent=fd(rm);let a=null,n=null;for(let x of rt.guidance?.instructions||[])if(x.routeOffsetInMeters>=pr.m-20){if(!a)a=x;else{n=x;break}}if(a){$('#turnIcon').textContent=icon(a.maneuver);$('#turnDist').textContent=fd(Math.max(0,a.routeOffsetInMeters-pr.m));$('#turnText').textContent=a.message||a.street||'Continue';$('#turnNext').textContent=n?.message||''}}
async function reroute(){if(!dest||busy||Date.now()-lastReroute<30000||!pos||pos.accuracy>70)return;let p=progress();if(p.d<Math.max(65,pos.accuracy*1.5))return;lastReroute=Date.now();const version=epoch,origin={...pos},target={...dest};busy=true;try{const routes=await requestRoutes(origin,target);if(version!==epoch||!active)return;setChoices(routes,origin,null);rt=choices[0];lastTraffic=Date.now();hideOffer();draw(false);guidance()}catch(e){showError(e)}finally{busy=false}}
function start(){if(!rt)return false;active=true;lastTraffic=Date.now();$('#routePreview').classList.remove('show');$('#turnCard').classList.add('show');$('#navBottom').classList.add('show');document.body.classList.add('navigating');follow();guidance();return true}
function end(){epoch++;active=false;overview=false;rt=dest=null;choices=[];choiceOrigin=null;baseline=null;navName='';hideOffer();$('#routePreview').classList.remove('show');$('#turnCard').classList.remove('show');$('#navBottom').classList.remove('show');$('#recenterNav').classList.remove('show');document.body.classList.remove('navigating');try{if(map.getLayer('nav-route'))map.removeLayer('nav-route');if(map.getLayer('nav-route-outline'))map.removeLayer('nav-route-outline');if(map.getSource('nav-route'))map.removeSource('nav-route')}catch(e){}dmark?.remove();dmark=null}
function overviewRoute(){if(!rt)return;overview=true;let c=pts(),b=c.reduce((x,p)=>x.extend(p),new maplibregl.LngLatBounds(c[0],c[0]));map.fitBounds(b,{padding:{top:150,bottom:190,left:45,right:45},maxZoom:16,duration:700});$('#recenterNav').classList.add('show')}
if(search){search.placeholder='Where to? Postcode, address or place';search.autocomplete='off';search.closest('.search')?.classList.add('nav-search-visible');search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(typeahead,170)});search.addEventListener('keydown',async e=>{if(e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();try{let a=await find(search.value,1);if(a[0])await choose(a[0])}catch(x){showError(x)}}},true)}
$('#startNav').onclick=start;$('#endNav').onclick=end;$('#closePreview').onclick=end;$('#overviewNav').onclick=overviewRoute;$('#recenterNav').onclick=follow;$('#navAI').onclick=()=>window.UKMapAI?.start();$('#acceptShortcut').onclick=()=>selectOption(1).catch(showError);$('#dismissShortcut').onclick=hideOffer;
document.addEventListener('click',e=>{if(!e.target.closest('.search')&&!e.target.closest('#navSuggest'))sugg.classList.remove('show')});
document.addEventListener('click',async()=>{try{if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function')await DeviceOrientationEvent.requestPermission()}catch(e){}},{once:true});
function orient(e){let h=Number.isFinite(e.webkitCompassHeading)?e.webkitCompassHeading:Number.isFinite(e.alpha)?(360-e.alpha)%360:null;if(h!==null){head=h;paintPos()}}
window.IntoneNavigation={
 async navigate(destination){const q=String(destination||'').trim().slice(0,180);if(!q)throw Error('Give a destination first.');const hits=await find(q,1);if(!hits[0])throw Error('No UK destination found.');return choose(hits[0]);},
 async search(query){const q=String(query||'').trim().slice(0,180);if(!q)throw Error('Give a place name.');const hits=await find(q,5);return hits.map(x=>({name:x.poi?.name||x.address?.freeformAddress,address:x.address?.freeformAddress,position:x.position}));},
 async location(){const p=await getPos();if(p.accuracy>100)throw Error('GPS accuracy is too low.');map.easeTo({center:[p.lng,p.lat],zoom:15});return {ok:true,accuracyMeters:p.accuracy};},
 journey(){if(!rt||!dest)return {ok:true,active:false,destination:null,message:'No destination set.'};const s=rt.summary,pr=pos?progress():{m:0};const remaining=Math.max(0,s.lengthInMeters-pr.m);return {ok:true,active,destination:navName,remainingMiles:Math.round(remaining/160.9344)/10,estimatedRemainingMinutes:Math.round(s.travelTimeInSeconds*remaining/Math.max(1,s.lengthInMeters)/60),trafficDelaySecondsAtCalculation:s.trafficDelayInSeconds??null,calculatedAt:routeAt?new Date(routeAt).toISOString():null,alternativesCheckedAt:choiceAt?new Date(choiceAt).toISOString():null,alternatives:getOptions(),monitor,preferences:{...preferences},note:'Remaining ETA is approximate. Recheck traffic for a fresh comparison.'};},
 shortcut(prefs={}){return compare({avoid_motorways:typeof prefs.avoid_motorways==='boolean'?prefs.avoid_motorways:preferences.avoid_motorways,avoid_tolls:typeof prefs.avoid_tolls==='boolean'?prefs.avoid_tolls:preferences.avoid_tolls});},
 select:selectOption,
 action(action){if(action==='start')return {ok:!!start(),active};if(action==='end'){end();return {ok:true,active};}if(action==='overview'&&rt){overviewRoute();return {ok:true};}if(action==='recenter'&&pos){follow();return {ok:true};}return {ok:false,error:'No active journey or GPS.'};},
 monitor(enabled){monitor=enabled===true;if(!monitor)hideOffer();return {ok:true,enabled:monitor};}
};
window.addEventListener('deviceorientationabsolute',orient,true);window.addEventListener('deviceorientation',orient,true);
})();