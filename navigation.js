(()=>{
const K=()=>window.APP_CONFIG?.tomtomConfigured===true, search=document.querySelector('#search');
let flatView=false,northUp=false;let pos=null,head=0,active=false,overview=false,rt=null,dest=null,dmark=null,pmark=null,timer,abort,lastReroute=0; let cameraAt=0,cameraPos=null,cameraBearing=null,cameraZoom=null,turnMark=null,turnMarkerKey='',previousFix=null,voiceEnabled=true,spoken=new Set(),voiceRoute=null,voiceUtterance=null; let choices=[],choiceAt=0,choiceOrigin=null,baseline=null,choicePrefs=null,routeAt=0,navName='',monitor=true,lastTraffic=0,busy=false,epoch=0,preferences={avoid_motorways:false,avoid_tolls:false};

document.body.insertAdjacentHTML('beforeend',`
<div id="navSuggest" class="nav-suggest"></div>
<div id="routePreview" class="route-preview"><button id="closePreview">×</button><small>Drive to</small><b id="previewName"></b><div><strong id="previewEta"></strong><span id="previewTime"></span><span id="previewDist"></span></div><div id="routeOptions" class="route-options"></div><button id="startNav">Start</button></div>
<div id="turnCard" class="turn-card"><div class="drive-maneuver"><i id="turnIcon" aria-hidden="true">↑</i><div class="drive-instruction"><div class="drive-distance"><strong id="turnDist"></strong><span id="turnRoad" class="road-chip" hidden></span></div><b id="turnText"></b></div></div><div class="drive-next" id="nextRow" hidden><span id="nextIcon" aria-hidden="true">↑</span><span class="road-chip" id="nextRoad" hidden></span><small id="turnNext"></small></div></div>
<div id="navBottom" class="nav-bottom"><div class="drive-trip"><div class="drive-arrival"><small>Arrival</small><b id="eta"></b></div><div class="drive-stats"><span id="timeLeft"></span><span id="distLeft"></span></div></div><div class="drive-actions"><button id="endNav" aria-label="End navigation">End</button><button id="overviewNav" aria-label="Route overview">Overview</button><button id="shortcutNav" aria-label="Check alternative routes">Routes</button><button id="navAI" aria-label="Ask AI">✦ AI</button></div></div><div id="speedGauge" class="drive-speed" aria-label="GPS speed"><div class="drive-speed-reading"><strong id="speedValue">—</strong><small>mph</small></div><span id="mappedLimit" hidden aria-label="Mapped speed limit"><b id="mappedLimitValue"></b><small>Map limit</small></span></div><button id="voiceNav" class="drive-voice" aria-label="Mute spoken directions" aria-pressed="true">Voice on</button><div id="currentRoad" class="drive-street" hidden></div>
<button id="driveMore" class="drive-more" aria-label="Driving settings" aria-expanded="false">•••</button>
<section id="driveTools" class="drive-tools" hidden aria-label="Driving controls"><div class="drive-panel-head"><b>Driving controls</b><button id="closeDriveTools" aria-label="Close driving controls">×</button></div><button id="driveTraffic">Traffic</button><button id="driveCameras">Camera warnings</button><button id="driveTheme">Map appearance</button><button id="drivePerspective">Perspective: tilted</button><button id="driveCompass">Orientation: heading up</button><button id="driveMonitor">Traffic checks: on</button></section>
<section id="driveRoutes" class="drive-tools drive-route-panel" hidden aria-label="Alternative routes"><div class="drive-panel-head"><b>Alternative routes</b><button id="closeDriveRoutes" aria-label="Close alternative routes">×</button></div><p id="driveRouteStatus" role="status"></p><div id="driveRouteOptions"></div></section>
<button id="recenterNav" class="recenter-nav">➤ Re-centre</button><div id="trafficOffer" class="traffic-offer" role="status"><span id="trafficOfferText"></span><button id="acceptShortcut">Switch</button><button id="dismissShortcut" aria-label="Dismiss">×</button></div>`);
const $=s=>document.querySelector(s), sugg=$('#navSuggest');
const rad=x=>x*Math.PI/180, esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function d(a,b){let R=6371000,x=rad(b.lat-a.lat),y=rad(b.lng-a.lng),q=Math.sin(x/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(y/2)**2;return 2*R*Math.asin(Math.sqrt(q))}
function bearing(a,b){let y=rad(b.lng-a.lng),p=rad(a.lat),q=rad(b.lat);return (Math.atan2(Math.sin(y)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(y))*180/Math.PI+360)%360}
const fd=m=>m<950?`${Math.max(10,Math.round(m/10)*10)} m`:`${(m/1609.344).toFixed(m<16000?1:0)} mi`;
const ft=s=>{let m=Math.max(1,Math.round(s/60));return m<60?`${m} min`:`${Math.floor(m/60)} hr ${m%60?m%60+' min':''}`.trim()};
const eta=s=>new Date(Date.now()+s*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
function icon(m=''){m=String(m).toUpperCase();if(m.includes('ROUNDABOUT'))return'⟳';if(m.includes('UTURN')||m.includes('U_TURN'))return'↶';if(m.includes('LEFT'))return m.includes('KEEP')?'↖':'↰';if(m.includes('RIGHT'))return m.includes('KEEP')?'↗':'↱';if(m.includes('ARRIVE'))return'●';return'↑'}
function roadNumber(i){const values=Array.isArray(i?.roadNumbers)?i.roadNumbers:[];return values.map(v=>String(v).trim().toUpperCase()).find(v=>/^(?:M\d{1,3}|A\d{1,4}(?:\(M\))?|B\d{1,5})$/.test(v))||''}
function setRoadChip(el,ref){el.textContent=ref;el.hidden=!ref;el.dataset.kind=ref.startsWith('M')||ref.endsWith('(M)')?'motorway':ref.startsWith('A')?'a-road':'b-road'}
function instructionText(i){if(!i)return '';return String(i.message||i.street||'Continue').slice(0,180)}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function turnAngle(from,to){return ((to-from+540)%360)-180}
function routeHeading(pr){const c=pts();if(c.length<2||!pr||pr.d>70)return null;const i=Math.min(c.length-2,Math.max(0,pr.index));let j=i+1;while(j<c.length-1&&d({lng:c[i][0],lat:c[i][1]},{lng:c[j][0],lat:c[j][1]})<12)j++;return bearing({lng:c[i][0],lat:c[i][1]},{lng:c[j][0],lat:c[j][1]})}
function updateSpeed(){const speed=pos&&Date.now()-pos.at<7000&&pos.accuracy<=35&&finite(pos.speed)?Math.round(Math.max(0,pos.speed)*2.236936):null;$('#speedValue').textContent=speed===null?'—':String(speed)}
function resetCamera(){cameraPos=null;cameraBearing=null;cameraZoom=null;cameraAt=0}
function clearTurnMarker(){turnMark?.remove();turnMark=null;turnMarkerKey=''}
function clearVoice(){spoken.clear();voiceRoute=null;if(voiceUtterance&&window.speechSynthesis?.speaking)window.speechSynthesis.cancel();voiceUtterance=null}
function speakCamera(msg){
 if(!voiceEnabled||!window.speechSynthesis||!window.SpeechSynthesisUtterance||window.UKMapAI?.isActive?.()||document.hidden||window.speechSynthesis.speaking||window.speechSynthesis.pending)return false;
 try{const u=new SpeechSynthesisUtterance(msg);u.lang='en-GB';u.rate=1.03;voiceUtterance=u;u.onend=u.onerror=()=>{if(voiceUtterance===u)voiceUtterance=null};window.speechSynthesis.speak(u);return true}catch(_){return false}
}
function cameraUpdate(pr){try{window.IntoneSpeedCameras?.update(pos,pr,rt,pts(),speakCamera)}catch(_){}}
function speakTurn(i,meters){
 if(!voiceEnabled||!window.speechSynthesis||!window.SpeechSynthesisUtterance||window.UKMapAI?.isActive?.()||document.hidden||!i||pos.accuracy>35)return;
 if(voiceRoute!==rt){spoken.clear();voiceRoute=rt}
 if(i.routeOffsetInMeters<20||/DEPART/i.test(String(i.maneuver)))return;
 const step=meters<=55?'near':meters<=250?'advance':null;if(!step)return;
 const k=i.routeOffsetInMeters+':'+step;if(spoken.has(k)||window.speechSynthesis.speaking)return;
 spoken.add(k);if(step==='near')spoken.add(i.routeOffsetInMeters+':advance');
 const msg=(step==='advance'?'In '+Math.round(meters/10)*10+' metres, ':'')+instructionText(i);
 try{const u=new SpeechSynthesisUtterance(msg);u.lang='en-GB';u.rate=1.03;voiceUtterance=u;u.onend=u.onerror=()=>{if(voiceUtterance===u)voiceUtterance=null};window.speechSynthesis.speak(u)}catch(_){}
}
function setTurnMarker(i,meters){
 if(!i||meters>650||!finite(i.point?.latitude)||!finite(i.point?.longitude)||!i.maneuver||/DEPART/i.test(i.maneuver)){clearTurnMarker();return}
 const k=i.routeOffsetInMeters+':'+i.point.longitude+':'+i.point.latitude;
 if(k===turnMarkerKey)return;
 clearTurnMarker();const el=document.createElement('div');el.className='drive-turn-pin';el.textContent=icon(i.maneuver);const ref=roadNumber(i);if(ref){const sign=document.createElement('span');sign.className='road-chip';setRoadChip(sign,ref);el.append(sign)}el.setAttribute('aria-label',instructionText(i));
 turnMark=new maplibregl.Marker({element:el,anchor:'center'}).setLngLat([i.point.longitude,i.point.latitude]).addTo(map);turnMarkerKey=k;
}
function markerEl(){let e=document.createElement('div');e.className='nav-pos';e.innerHTML='<div class="drive-arrow"><span></span></div>';return e}
function paintPos(){if(!pos)return;try{if(typeof userNavMarker!=='undefined'&&userNavMarker)userNavMarker.getElement().classList.add('legacy-location-dot')}catch(_){};if(!pmark)pmark=new maplibregl.Marker({element:markerEl(),rotationAlignment:'map',pitchAlignment:'viewport'}).setLngLat([pos.lng,pos.lat]).addTo(map);if(pos.accuracy<=100)pmark.setLngLat([pos.lng,pos.lat]);if(typeof pmark.setRotation==='function')pmark.setRotation(head);}
function follow(force=true,pr=null,meters=Infinity){
 if(!pos||pos.accuracy>100)return;
 overview=false;$('#recenterNav').classList.remove('show');
 const now=Date.now(),speed=finite(pos.speed)?pos.speed:0,routeHead=routeHeading(pr||progress());
 let target=finite(head)?head:0;
 if(speed<2&&routeHead!==null)target=routeHead;
 if(northUp)target=0;
 if(cameraBearing!==null)target=cameraBearing+turnAngle(cameraBearing,target);
 let desired=meters<120?18:meters<350?17.5:clamp(18-speed*.065,15.7,17.7);
 if(!force&&cameraPos&&now-cameraAt<350)return;
 const moved=cameraPos?d(cameraPos,pos):Infinity,angle=cameraBearing===null?Infinity:Math.abs(turnAngle(cameraBearing,target));
 if(!force&&moved<3&&angle<4&&Math.abs(desired-(cameraZoom??desired))<.2&&now-cameraAt<3000)return;
 cameraBearing=force||cameraBearing===null?target:cameraBearing+turnAngle(cameraBearing,target)*.55;
 if(speed<2&&routeHead!==null&&pmark?.setRotation)pmark.setRotation(routeHead);
 cameraZoom=force||cameraZoom===null?desired:cameraZoom+(desired-cameraZoom)*.35;
 cameraAt=now;cameraPos={lng:pos.lng,lat:pos.lat};
 const h=map.getCanvas?.()?.clientHeight||window.innerHeight||740,offset=Math.round(clamp(h*.13,45,110));
 map.easeTo({center:[pos.lng,pos.lat],offset:[0,offset],bearing:cameraBearing,pitch:flatView?0:meters<120?52:62,zoom:cameraZoom,duration:force?850:Math.round(clamp(now-(previousFix?.at||now-700),500,950)),easing:t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2});
}
function gps(p){
 const c=p.coords;if(!finite(c.longitude)||!finite(c.latitude))return;
 const n={lng:c.longitude,lat:c.latitude,speed:finite(c.speed)&&c.speed>=0?c.speed:null,accuracy:finite(c.accuracy)?c.accuracy:Infinity,at:p.timestamp||Date.now()};
 const old=pos;if(old&&n.at<old.at)return;previousFix=old;
 let h=finite(c.heading)&&c.heading>=0?c.heading:null;
 if(h===null&&old&&old.accuracy<=35&&n.accuracy<=35&&d(old,n)>Math.max(8,Math.min(20,n.accuracy))&&(n.speed===null||n.speed>1.5))h=bearing(old,n);
 if(h!==null&&n.accuracy<=35&&(!active||n.speed===null||n.speed>1.5))head=(head+turnAngle(head,h)*.7+360)%360;
 pos=n;try{paintPos()}catch(_){}if(active){updateSpeed();if(pos.accuracy<=100){const g=guidance();cameraUpdate(g?.progress);if(!overview)follow(false,g?.progress,g?.meters);reroute();trafficCheck()}else{cameraUpdate(null);mappedSpeed(null)}}
}
navigator.geolocation?.watchPosition(gps,()=>{if(active)$('#speedValue').textContent='—'},{enableHighAccuracy:true,maximumAge:800,timeout:15000});
setInterval(()=>{if(active){updateSpeed();if(!pos||Date.now()-pos.at>=7000){const b=$('#mappedLimit');if(b)b.hidden=true;$('#speedGauge')?.classList.remove('over-limit')}}},1000);
function getPos(){return new Promise((ok,no)=>pos&&Date.now()-pos.at<30000?ok(pos):navigator.geolocation.getCurrentPosition(p=>{gps(p);ok(pos)},no,{enableHighAccuracy:true,timeout:15000}))}
async function find(q,limit=6,signal){
 let bias=pos?`&lat=${pos.lat}&lon=${pos.lng}`:'';
 let u=`/api/search?q=${encodeURIComponent(q)}&limit=${limit}${bias}`;
 let r=await fetch(u,{signal});if(!r.ok)throw Error(r.status===429?'Search allowance reached. Try later.':'Search temporarily unavailable.');return (await r.json()).results||[]
}
async function typeahead(){let q=search.value.trim();if(q.length<2){sugg.classList.remove('show');return}abort?.abort();abort=new AbortController();try{let a=await find(q,6,abort.signal);sugg.innerHTML=a.map((x,i)=>{let t=x.poi?.name||x.address?.freeformAddress||q,sub=[x.address?.freeformAddress,x.address?.postalCode].filter(Boolean).filter(v=>v!==t).join(' • ');return `<button data-i="${i}"><b>${esc(t)}</b><small>${esc(sub)}</small></button>`}).join('');sugg.classList.toggle('show',!!a.length);[...sugg.children].forEach((b,i)=>b.onclick=()=>choose(a[i]).catch(showError))}catch(e){if(e.name!=='AbortError')sugg.classList.remove('show')}}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const usable=r=>r&&finite(r.summary?.lengthInMeters)&&finite(r.summary?.travelTimeInSeconds)&&r.legs?.some(l=>l.points?.length>=2)&&!r.sections?.some(s=>String(s.sectionType).toLowerCase().replace('_','')==='travelmode'&&s.travelMode&&String(s.travelMode).toLowerCase()!=='car');
let routeRequests=[],routeBlockedUntil=0;
async function requestRoutes(o,z,prefs=preferences,reference=null){
 if(!K())throw Error('Routing provider is not configured.');
 const now=Date.now();routeRequests=routeRequests.filter(t=>now-t<86400000);
 if(now<routeBlockedUntil||routeRequests.length>=160)throw Error('Routing free-use limit reached; try later.');
 routeRequests.push(now);
 const q=new URLSearchParams({origin:o.lat+','+o.lng,destination:z.lat+','+z.lng,avoid_motorways:String(!!prefs.avoid_motorways),avoid_tolls:String(!!prefs.avoid_tolls)});
 const url='/api/route?'+q;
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
     if(automatic)speakCamera('A faster route is available. About '+Math.round(saving/60)+' minutes saved.');
   }else hideOffer();
   return {ok:true,source:'TomTom live traffic',checkedAt:new Date(choiceAt).toISOString(),currentRouteCompared:!!reference,currentRouteSeconds:reference?.summary.travelTimeInSeconds??null,options,fastestOption:1,preferences:{...prefs},message:reference?'Updated current route compared with available alternatives.':'Fresh routes from current GPS; current route could not be independently reassessed, so savings are unknown.'};
 }finally{busy=false}
}
async function trafficCheck(){if(!monitor||!active||busy||document.hidden||Date.now()-lastTraffic<180000||!pos||Date.now()-pos.at>30000)return;try{await compare(preferences,true)}catch(_){}}
function pts(){let a=[];(rt?.legs||[]).forEach(l=>l.points.forEach(p=>a.push([p.longitude,p.latitude])));return a}
function draw(fit=true){let c=pts(),data={type:'Feature',geometry:{type:'LineString',coordinates:c}};if(map.getSource('nav-route'))map.getSource('nav-route').setData(data);else{map.addSource('nav-route',{type:'geojson',data});map.addLayer({id:'nav-route-outline',type:'line',source:'nav-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#17394c','line-width':['interpolate',['linear'],['zoom'],9,7,14,11,18,18],'line-opacity':.95}});map.addLayer({id:'nav-route',type:'line',source:'nav-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#53ccff','line-width':['interpolate',['linear'],['zoom'],9,4,14,7,18,12]}})}if(fit&&c.length){let b=c.reduce((x,p)=>x.extend(p),new maplibregl.LngLatBounds(c[0],c[0]));map.fitBounds(b,{padding:{top:150,bottom:210,left:45,right:45},maxZoom:16,duration:750})}}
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
 const coords=pts();let best=Infinity,cum=0,bm=0,bi=0,segment=0;const scale=Math.cos(rad(pos.lat));
 for(let i=0;i<coords.length-1;i++){
   const a={lng:coords[i][0],lat:coords[i][1]},b={lng:coords[i+1][0],lat:coords[i+1][1]};
   const ax=(a.lng-pos.lng)*scale,ay=a.lat-pos.lat,dx=(b.lng-a.lng)*scale,dy=b.lat-a.lat;
   const denom=dx*dx+dy*dy,t=denom?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/denom)):0;
   const point={lng:a.lng+(b.lng-a.lng)*t,lat:a.lat+(b.lat-a.lat)*t},dist=d(pos,point),len=d(a,b);
   if(dist<best){best=dist;bm=cum+len*t;bi=i+(t>.5?1:0);segment=i}
   cum+=len;
 }
 return {d:best,m:bm,index:bi,segment};
}
function mappedSpeed(pr){
 const badge=$('#mappedLimit'),value=$('#mappedLimitValue'),gauge=$('#speedGauge');
 if(!badge||!value)return;
 let mph=null;
 if(active&&rt&&pos&&Date.now()-pos.at<7000&&pos.accuracy<=35&&pr?.d<=35&&Date.now()-routeAt<1800000){
  const matches=(rt.sections||[]).filter(s=>String(s.sectionType).toLowerCase().replace('_','')==='speedlimit'&&Number.isInteger(s.startPointIndex)&&Number.isInteger(s.endPointIndex)&&s.startPointIndex<=pr.segment&&pr.segment<s.endPointIndex&&finite(s.maxSpeedLimitInKmh)&&s.maxSpeedLimitInKmh>0&&s.maxSpeedLimitInKmh<=160);
  const limits=[...new Set(matches.map(s=>Math.round(s.maxSpeedLimitInKmh/1.609344)))];
  if(limits.length===1)mph=limits[0];
 }
 badge.hidden=mph===null;value.textContent=mph===null?'':String(mph);
 gauge?.classList.toggle('over-limit',mph!==null&&finite(pos?.speed)&&pos.speed*2.236936>mph);
}
function guidance(){
 if(!rt||!pos)return null;
 const pr=progress(),sum=rt.summary,rm=Math.max(0,sum.lengthInMeters-pr.m),rs=Math.max(0,sum.travelTimeInSeconds*(rm/Math.max(1,sum.lengthInMeters)));
 mappedSpeed(pr);$('#eta').textContent=eta(rs);$('#timeLeft').textContent=ft(rs);$('#distLeft').textContent=fd(rm);
 let a=null,n=null,prev=null;
 for(const x of rt.guidance?.instructions||[]){
   if(!finite(x.routeOffsetInMeters))continue;
   if(x.routeOffsetInMeters<pr.m-15||/DEPART/i.test(String(x.maneuver))){prev=x;continue}
   if(!a)a=x;else{n=x;break}
 }
 if(!a){$('#turnIcon').textContent='↑';$('#turnDist').textContent='';$('#turnText').textContent='Follow the route';setRoadChip($('#turnRoad'),'');$('#nextRow').hidden=true;clearTurnMarker();$('#currentRoad').hidden=true;return {progress:pr,meters:Infinity}}
 const meters=Math.max(0,a.routeOffsetInMeters-pr.m);
 $('#turnIcon').textContent=icon(a.maneuver);$('#turnDist').textContent=meters<=20?'Now':fd(meters);$('#turnText').textContent=instructionText(a);setRoadChip($('#turnRoad'),roadNumber(a));
 $('#nextRow').hidden=!n;$('#nextIcon').textContent=icon(n?.maneuver);$('#turnNext').textContent=instructionText(n);setRoadChip($('#nextRoad'),roadNumber(n));
 const current=String(prev?.street||roadNumber(prev)||'').trim();$('#currentRoad').textContent=current;$('#currentRoad').hidden=!current||pr.d>40;
 if(active){setTurnMarker(a,meters);if(pr.d<=40)speakTurn(a,meters)}
 return {progress:pr,meters};
}
async function reroute(){if(!dest||busy||Date.now()-lastReroute<30000||!pos||pos.accuracy>70)return;let p=progress();if(p.d<Math.max(65,pos.accuracy*1.5))return;lastReroute=Date.now();const version=epoch,origin={...pos},target={...dest};busy=true;try{const routes=await requestRoutes(origin,target);if(version!==epoch||!active)return;setChoices(routes,origin,null);rt=choices[0];lastTraffic=Date.now();hideOffer();draw(false);guidance()}catch(e){showError(e)}finally{busy=false}}
function start(){if(!rt)return false;closeDrivePanels();paintPos();window.IntoneSpeedCameras?.reset();active=true;lastTraffic=Date.now();resetCamera();clearVoice();$('#routePreview').classList.remove('show');$('#turnCard').classList.add('show');$('#navBottom').classList.add('show');document.body.classList.add('navigating');updateSpeed();const g=guidance();cameraUpdate(g?.progress);follow(true,g?.progress,g?.meters);return true}
function end(){closeDrivePanels();if($('#mappedLimit'))$('#mappedLimit').hidden=true;$('#speedGauge')?.classList.remove('over-limit');window.IntoneSpeedCameras?.reset();epoch++;clearTurnMarker();clearVoice();resetCamera();$('#currentRoad').hidden=true;active=false;overview=false;rt=dest=null;choices=[];choiceOrigin=null;baseline=null;navName='';hideOffer();$('#routePreview').classList.remove('show');$('#turnCard').classList.remove('show');$('#navBottom').classList.remove('show');$('#recenterNav').classList.remove('show');document.body.classList.remove('navigating');try{if(map.getLayer('nav-route'))map.removeLayer('nav-route');if(map.getLayer('nav-route-outline'))map.removeLayer('nav-route-outline');if(map.getSource('nav-route'))map.removeSource('nav-route')}catch(e){}dmark?.remove();dmark=null}
function overviewRoute(){if(!rt)return;overview=true;resetCamera();let c=pts(),b=c.reduce((x,p)=>x.extend(p),new maplibregl.LngLatBounds(c[0],c[0]));map.fitBounds(b,{padding:{top:150,bottom:190,left:45,right:45},maxZoom:16,duration:700});$('#recenterNav').classList.add('show')}
if(search){search.placeholder='Where to? Postcode, address or place';search.autocomplete='off';search.closest('.search')?.classList.add('nav-search-visible');search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(typeahead,170)});search.addEventListener('keydown',async e=>{if(e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();try{let a=await find(search.value,1);if(a[0])await choose(a[0])}catch(x){showError(x)}}},true)}
$('#startNav').onclick=start;$('#endNav').onclick=end;$('#closePreview').onclick=end;$('#overviewNav').onclick=overviewRoute;$('#recenterNav').onclick=()=>{const g=guidance();follow(true,g?.progress,g?.meters)};$('#voiceNav').onclick=()=>{voiceEnabled=!voiceEnabled;$('#voiceNav').textContent=voiceEnabled?'Voice on':'Voice off';$('#voiceNav').setAttribute('aria-pressed',String(voiceEnabled));$('#voiceNav').setAttribute('aria-label',voiceEnabled?'Mute spoken directions':'Enable spoken directions');if(!voiceEnabled&&voiceUtterance){window.speechSynthesis?.cancel();voiceUtterance=null}};$('#navAI').onclick=()=>window.UKMapAI?.start();$('#acceptShortcut').onclick=()=>selectOption(1).catch(showError);$('#dismissShortcut').onclick=hideOffer;
document.addEventListener('click',e=>{if(!e.target.closest('.search')&&!e.target.closest('#navSuggest'))sugg.classList.remove('show')});
document.addEventListener('click',async()=>{try{if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function')await DeviceOrientationEvent.requestPermission()}catch(e){}},{once:true});
function orient(e){if(active)return;const h=Number.isFinite(e.webkitCompassHeading)?e.webkitCompassHeading:Number.isFinite(e.alpha)?(360-e.alpha)%360:null;if(h!==null){head=h;try{paintPos()}catch(_){}}}
if(typeof map!=='undefined'&&map?.on){map.on('dragstart',e=>{if(active&&e.originalEvent){overview=true;resetCamera();$('#recenterNav').classList.add('show')}});}
function closeDrivePanels(){
 $('#driveTools').hidden=true;$('#driveRoutes').hidden=true;$('#driveMore').setAttribute('aria-expanded','false');
}
function syncDriveTools(){
 const traffic=$('[data-layer="traffic"]'),cameras=$('[data-layer="speed"]');
 $('#driveTraffic').textContent='Traffic: '+(traffic?.classList.contains('on')?'on':'off');
 $('#driveTraffic').setAttribute('aria-pressed',String(!!traffic?.classList.contains('on')));
 $('#driveCameras').textContent='Camera warnings: '+(cameras?.classList.contains('on')?'on':'off');
 $('#driveCameras').setAttribute('aria-pressed',String(!!cameras?.classList.contains('on')));
 $('#driveTheme').textContent='Appearance: '+($('#themeToggle')?.textContent||'Auto');
 $('#drivePerspective').textContent='Perspective: '+(flatView?'flat':'tilted');
 $('#driveCompass').textContent='Orientation: '+(northUp?'north up':'heading up');
 $('#driveMonitor').textContent='Traffic checks: '+(monitor?'on':'off');
 $('#driveMonitor').setAttribute('aria-pressed',String(monitor));
}
function resumeCamera(){resetCamera();const g=guidance();follow(true,g?.progress,g?.meters)}
$('#driveMore').onclick=()=>{const open=$('#driveTools').hidden;closeDrivePanels();if(open){syncDriveTools();$('#driveTools').hidden=false;$('#driveMore').setAttribute('aria-expanded','true')}};
$('#closeDriveTools').onclick=closeDrivePanels;$('#closeDriveRoutes').onclick=closeDrivePanels;
$('#driveTraffic').onclick=()=>{$('[data-layer="traffic"]')?.click();syncDriveTools()};
$('#driveCameras').onclick=()=>{$('[data-layer="speed"]')?.click();syncDriveTools()};
$('#driveTheme').onclick=()=>{$('#themeToggle')?.click();syncDriveTools()};
$('#drivePerspective').onclick=()=>{flatView=!flatView;syncDriveTools();closeDrivePanels();resumeCamera()};
$('#driveCompass').onclick=()=>{northUp=!northUp;syncDriveTools();closeDrivePanels();resumeCamera()};
$('#driveMonitor').onclick=()=>{monitor=!monitor;if(!monitor)hideOffer();syncDriveTools()};
$('.right')?.append($('#driveMore'));
const locate=$('#locate'),oldLocate=locate?.onclick;
if(locate)locate.onclick=e=>{if(active){closeDrivePanels();getPos().then(()=>resumeCamera()).catch(showError)}else oldLocate?.call(locate,e)};
$('#shortcutNav').onclick=async()=>{
 if(!active||$('#shortcutNav').disabled)return;
 closeDrivePanels();const panel=$('#driveRoutes'),status=$('#driveRouteStatus'),options=$('#driveRouteOptions');
 panel.hidden=false;options.replaceChildren();status.textContent='Checking live traffic…';$('#shortcutNav').disabled=true;
 try{
   const result=await compare();if(!active||panel.hidden)return;
   const checked=choiceAt;
   status.textContent=result.currentRouteCompared?'Compare updated routes before switching.':'Fresh route estimates; time saved is not verified.';
   for(const route of result.options){
      const b=document.createElement('button');b.type='button';
      b.textContent=(route.option===1?'Fastest · ':'Route '+route.option+' · ')+route.minutes+' min · '+route.miles+' mi'+(route.savingSeconds>=120?' · saves ~'+Math.round(route.savingSeconds/60)+' min':'');
      b.onclick=async()=>{try{if(checked!==choiceAt)throw Error('Routes changed. Check again.');await selectOption(route.option);closeDrivePanels();resumeCamera()}catch(e){status.textContent=e.message;options.replaceChildren()}};
      options.append(b);
   }
 }catch(e){status.textContent=e.message||'Route check unavailable.'}
 finally{$('#shortcutNav').disabled=false}
};
window.IntoneNavigation={
 async navigate(destination){const q=String(destination||'').trim().slice(0,180);if(!q)throw Error('Give a destination first.');const hits=await find(q,1);if(!hits[0])throw Error('No UK destination found.');return choose(hits[0]);},
 async search(query){const q=String(query||'').trim().slice(0,180);if(!q)throw Error('Give a place name.');const hits=await find(q,5);return hits.map(x=>({name:x.poi?.name||x.address?.freeformAddress,address:x.address?.freeformAddress,position:x.position}));},
 async location(){const p=await getPos();if(p.accuracy>100)throw Error('GPS accuracy is too low.');map.easeTo({center:[p.lng,p.lat],zoom:15});return {ok:true,accuracyMeters:p.accuracy};},
 journey(){if(!rt||!dest)return {ok:true,active:false,destination:null,message:'No destination set.'};const s=rt.summary,pr=pos?progress():{m:0};const remaining=Math.max(0,s.lengthInMeters-pr.m);return {ok:true,active,destination:navName,remainingMiles:Math.round(remaining/160.9344)/10,estimatedRemainingMinutes:Math.round(s.travelTimeInSeconds*remaining/Math.max(1,s.lengthInMeters)/60),trafficDelaySecondsAtCalculation:s.trafficDelayInSeconds??null,calculatedAt:routeAt?new Date(routeAt).toISOString():null,alternativesCheckedAt:choiceAt?new Date(choiceAt).toISOString():null,alternatives:getOptions(),monitor,preferences:{...preferences},note:'Remaining ETA is approximate. Recheck traffic for a fresh comparison.'};},
 shortcut(prefs={}){return compare({avoid_motorways:typeof prefs.avoid_motorways==='boolean'?prefs.avoid_motorways:preferences.avoid_motorways,avoid_tolls:typeof prefs.avoid_tolls==='boolean'?prefs.avoid_tolls:preferences.avoid_tolls});},
 select:selectOption,
 action(action){if(action==='start')return {ok:!!start(),active};if(action==='end'){end();return {ok:true,active};}if(action==='overview'&&rt){overviewRoute();return {ok:true};}if(action==='recenter'&&pos){const g=guidance();follow(true,g?.progress,g?.meters);return {ok:true};}return {ok:false,error:'No active journey or GPS.'};},
 monitor(enabled){monitor=enabled===true;if(!monitor)hideOffer();return {ok:true,enabled:monitor};}
};
window.addEventListener('deviceorientationabsolute',orient,true);window.addEventListener('deviceorientation',orient,true);
})();