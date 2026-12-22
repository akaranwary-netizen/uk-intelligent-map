/* INTONE Global: independent, key-free public-data exploration. */
(()=>{
'use strict';
const $=q=>document.querySelector(q);
const cities={world:['Earth',0,15,23000000],uk:['United Kingdom',-2.3,54,2200000],london:['London',-.1278,51.5074,180000],gloucester:['Gloucester',-2.2382,51.8642,100000],birmingham:['Birmingham',-1.8904,52.4862,150000],edinburgh:['Edinburgh',-3.1883,55.9533,140000],paris:['Paris',2.3522,48.8566,170000],'new-york':['New York',-74.006,40.7128,180000],erbil:['Erbil',44.0092,36.1911,180000],dubai:['Dubai',55.2708,25.2048,180000],tokyo:['Tokyo',139.6503,35.6762,250000],sydney:['Sydney',151.2093,-33.8688,200000]};
const layers={
 earthquakes:{label:'Quakes',colour:'#ffb767',title:'Earthquakes'},
 events:{label:'Hazards',colour:'#fb805f',title:'Natural events'},
 iss:{label:'ISS',colour:'#97d8ff',title:'International Space Station'},
 weather:{label:'Weather',colour:'#b5dc8a',title:'City weather'},
 flights:{label:'Flights',colour:'#b0a8ff',title:'Commercial flight snapshot'}
};
const globalCities=[
 ['london','London',51.5074,-0.1278],['gloucester','Gloucester',51.8642,-2.2382],['birmingham','Birmingham',52.4862,-1.8904],['edinburgh','Edinburgh',55.9533,-3.1883],
 ['paris','Paris',48.8566,2.3522],['new-york','New York',40.7128,-74.006],['erbil','Erbil',36.1911,44.0092],['dubai','Dubai',25.2048,55.2708],
 ['tokyo','Tokyo',35.6762,139.6503],['sydney','Sydney',-33.8688,151.2093]
];
const textField=(v,n=140)=>String(v??'').slice(0,n);
const coord=(x,y)=>typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90;
const iso=v=>{const d=new Date(v);return v!=null&&!Number.isNaN(d.getTime())?d.toISOString():null};
const feedDefs={
 earthquakes:{url:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',ttl:300000,source:'USGS · M2.5+ earthquakes, last 24 hours',kind:'observed reports'},
 events:{url:'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=wildfires,severeStorms,volcanoes,floods&limit=100&days=30',ttl:900000,source:'NASA EONET · open natural events',kind:'reported events'},
 iss:{url:'https://api.wheretheiss.at/v1/satellites/25544',ttl:60000,source:'Where the ISS at?',kind:'estimated orbital position'},
 weather:{url:'https://api.open-meteo.com/v1/forecast?latitude='+globalCities.map(c=>c[2]).join(',')+'&longitude='+globalCities.map(c=>c[3]).join(',')+'&current=temperature_2m,wind_speed_10m,weather_code&timezone=GMT',ttl:900000,source:'Open-Meteo · current model estimates',kind:'weather model estimates'}
};

function cleanFeed(layer,j){
 if(layer==='earthquakes'){
   if(!Array.isArray(j.features))throw Error('Invalid earthquake feed');
   return j.features.filter(f=>f.geometry?.type==='Point'&&coord(f.geometry.coordinates?.[0],f.geometry.coordinates?.[1])).slice(0,180).map(f=>({
     id:textField(f.id,80),name:textField(f.properties?.place||'Earthquake'),lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],time:iso(f.properties?.time),detail:'Magnitude '+(Number.isFinite(f.properties?.mag)?f.properties.mag:'unknown')+(Number.isFinite(f.geometry.coordinates[2])?' · Depth '+Math.round(f.geometry.coordinates[2])+' km':''),value:Number.isFinite(f.properties?.mag)?f.properties.mag:null
   }));
 }
 if(layer==='events'){
   if(!Array.isArray(j.events))throw Error('Invalid natural events feed');
   return j.events.slice(0,100).flatMap(e=>{const g=(e.geometry||[]).filter(g=>g.type==='Point'&&coord(g.coordinates?.[0],g.coordinates?.[1])).sort((a,b)=>String(b.date).localeCompare(String(a.date)))[0];if(!g)return [];return [{id:textField(e.id,80),name:textField(e.title),lon:g.coordinates[0],lat:g.coordinates[1],time:iso(g.date),detail:textField(e.categories?.map(c=>c.title).join(', ')||'Natural event')}];});
 }
 if(layer==='iss'){
   if(!coord(j.longitude,j.latitude)||!Number.isFinite(j.altitude)||j.altitude<0||j.altitude>1000||!Number.isFinite(j.timestamp))throw Error('Invalid orbital estimate');
   return [{id:'iss',name:'International Space Station',lon:j.longitude,lat:j.latitude,height:Math.round(j.altitude*1000),time:iso(j.timestamp*1000),detail:'Estimated altitude '+Math.round(j.altitude)+' km'+(Number.isFinite(j.velocity)?' · '+Math.round(j.velocity).toLocaleString('en-GB')+' km/h':'')}];
 }
 if(layer==='weather'){
   if(!Array.isArray(j)||j.length!==globalCities.length)throw Error('Invalid weather model response');
   return j.flatMap((w,i)=>{const c=globalCities[i],v=w.current;if(!Number.isFinite(v?.temperature_2m)||!Number.isFinite(v?.wind_speed_10m))return [];return [{id:c[0],name:c[1],lon:c[3],lat:c[2],time:iso(v.time&&v.time+'Z'),value:v.temperature_2m,detail:Math.round(v.temperature_2m)+'°C · Wind '+Math.round(v.wind_speed_10m)+' km/h'}]});
 }
 return [];
}

let opened=false,opening=false,viewerGlobal=null,generation=0,timer=null,pausedViewer=null,selectedLayer='earthquakes',night=false,focused='world',renderError=false;
const data=new Map(),pending=new Map(),shown=new Map();
let openedAt=0;
const root=document.createElement('section');root.id='intoneGlobal';root.hidden=true;root.setAttribute('aria-label','INTONE Global');
root.innerHTML=`<div id="globalEarth"></div><div class="global-header"><button id="globalExit" aria-label="Return to map">←</button><div class="global-brand"><b>INTONE</b><span>GLOBAL</span></div><button id="globalAsk" aria-label="Ask AI">✦ Ask AI</button></div>
<div class="global-place"><label for="globalCity">Explore</label><select id="globalCity"></select><button id="globalHome" aria-label="Whole Earth">◎</button></div>
<div class="global-status" id="globalRenderStatus" role="status">Opening Earth…</div>
<div class="global-controls"><button id="globalNight" aria-label="Toggle simulated night view" aria-pressed="false">Night</button><button id="globalPlus" aria-label="Zoom in">+</button><button id="globalMinus" aria-label="Zoom out">−</button><button id="globalRoad" aria-label="Open road traffic map">Traffic</button></div>
<div class="global-bottom"><div class="global-layers" role="group" aria-label="Public data layers"></div><section class="global-data"><div class="global-data-head"><div><h2 id="globalTitle">Earthquakes</h2><p id="globalSource">Select a layer.</p></div><button id="globalRefresh" aria-label="Refresh data">↻</button><button id="globalExpand" aria-expanded="false">List</button></div><div id="globalSummary" role="status"></div><div id="globalDetail" hidden></div><div id="globalList" hidden></div></section><div id="globalCesiumCredits"></div><div class="global-credit">Earth imagery: Natural Earth II · Public data and estimates · Not a live satellite camera.</div></div>`;
$('#app').append(root);
const citySelect=$('#globalCity');
for(const [id,v] of Object.entries(cities)){const o=document.createElement('option');o.value=id;o.textContent=v[0];citySelect.append(o)}
const chipBox=root.querySelector('.global-layers');
for(const [id,l] of Object.entries(layers)){const b=document.createElement('button');b.type='button';b.dataset.layer=id;b.setAttribute('aria-pressed','false');b.textContent=l.label;b.style.setProperty('--layer-colour',l.colour);b.onclick=()=>selectLayer(id);chipBox.append(b)}
const button=document.createElement('button');button.id='globalMode';button.type='button';button.className='global-mode';button.textContent='Global';button.setAttribute('aria-label','Open INTONE Global');$('.modes').append(button);button.onclick=()=>open();
function status(message){$('#globalRenderStatus').textContent=message}
function readableTime(t){if(!t)return 'Unknown time';const d=new Date(t);return Number.isNaN(d.getTime())?'Unknown time':d.toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'})}
function render(){try{viewerGlobal?.scene.requestRender()}catch(_){}}
function clearEntities(layer){const ds=shown.get(layer);if(ds&&viewerGlobal){try{viewerGlobal.dataSources.remove(ds,true)}catch(_){}}shown.delete(layer)}
function drawLayer(layer){
 clearEntities(layer);
 const info=data.get(layer);if(!opened||!viewerGlobal||!info?.rows||selectedLayer!==layer)return;
 const C=window.Cesium,ds=new C.CustomDataSource('intone-'+layer);
 const color=C.Color.fromCssColorString(layers[layer].colour);
 for(const row of info.rows){
   if(!Number.isFinite(row.lat)||!Number.isFinite(row.lon))continue;
   const size=layer==='earthquakes'?Math.max(6,Math.min(15,(row.value||2.5)*2.2)):layer==='iss'?13:8;
   const entity=ds.entities.add({position:C.Cartesian3.fromDegrees(row.lon,row.lat,row.height||0),point:{pixelSize:size,color,outlineColor:C.Color.fromCssColorString('#172837'),outlineWidth:1,disableDepthTestDistance:0},...(layer==='iss'||layer==='weather'?{label:{text:layer==='weather'?row.name+' '+Math.round(row.value)+'°':row.name,font:'12px sans-serif',fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.fromCssColorString('#0b1928'),pixelOffset:new C.Cartesian2(0,-18),horizontalOrigin:C.HorizontalOrigin.CENTER,distanceDisplayCondition:new C.DistanceDisplayCondition(0,30000000)}}:{})});
   entity._intonePublicRow=row;
 }
 const instance=viewerGlobal;shown.set(layer,ds);Promise.resolve(instance.dataSources.add(ds)).then(()=>{if(viewerGlobal!==instance||!opened||selectedLayer!==layer){try{instance.dataSources.remove(ds,true)}catch(_){}}else render()}).catch(()=>{});
}
function detail(row){
 const box=$('#globalDetail');box.replaceChildren();box.hidden=false;
 const b=document.createElement('b');b.textContent=row.name;const p=document.createElement('span');p.textContent=row.detail||'';const t=document.createElement('small');t.textContent=readableTime(row.time);box.append(b,p,t);
}
function drawList(info){
 const list=$('#globalList');list.replaceChildren();
 for(const row of (info?.rows||[]).slice(0,80)){
  const b=document.createElement('button');b.type='button';const name=document.createElement('b');name.textContent=row.name;const desc=document.createElement('small');desc.textContent=row.detail||readableTime(row.time);b.append(name,desc);b.onclick=()=>{detail(row);if(viewerGlobal)fly(row.lon,row.lat,row.height?Math.max(750000,row.height+600000):900000);list.hidden=true;$('#globalExpand').setAttribute('aria-expanded','false')};list.append(b);
 }
}
function drawPanel(){
 const l=layers[selectedLayer],info=data.get(selectedLayer);$('#globalTitle').textContent=l.title;
 for(const b of chipBox.children)b.setAttribute('aria-pressed',String(b.dataset.layer===selectedLayer));
 $('#globalSource').textContent=info?.source||'Public feed';
 $('#globalSummary').textContent=info?.error?info.error:info?info.rows.length+' item'+(info.rows.length===1?'':'s')+' · '+(info.stale?'Cached / stale · ':'')+info.kind+' · '+readableTime(info.checkedAt):'Loading public data…';
 drawList(info);drawLayer(selectedLayer);
}
async function refresh(layer=selectedLayer,{force=false}={}){
 if(!opened||!layers[layer])return {ok:false,error:'Open Global first.'};
 if(layer==='flights'){
  const c=window.IntoneFlightSnapshot?.();
  const rows=c?.rows||[],age=c?.checkedAt?Date.now()-Date.parse(c.checkedAt):Infinity;
  const info={ok:!!c?.checkedAt,rows:age<300000?rows:[],source:'AirLabs · existing Navigation snapshot',kind:'cached commercial flight positions',checkedAt:c?.checkedAt,stale:age>=60000,refreshSeconds:60};
  if(age>=300000)info.error='No recent snapshot. Turn on Flights in Navigation, then return to Global.';
  data.set(layer,info);if(layer===selectedLayer)drawPanel();return info;
 }
 const old=data.get(layer);
 if(old?.nextAt>Date.now()){if(selectedLayer===layer)drawPanel();return old;}
 if(pending.has(layer))return pending.get(layer);
 const gen=generation;
 const promise=(async()=>{let info;
  try{
    const def=feedDefs[layer];if(!def)throw Error('Unknown feed');
    const r=await fetch(def.url,{signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw Error('Public feed unavailable ('+r.status+').');const j=await r.json(),rows=cleanFeed(layer,j);
    info={ok:true,rows,source:def.source,kind:def.kind,checkedAt:new Date().toISOString(),refreshSeconds:def.ttl/1000,nextAt:Date.now()+def.ttl};
  }catch(e){info=old?.rows?.length?{...old,stale:true,nextAt:Date.now()+300000}:{ok:false,rows:[],error:'Public feed unavailable on this network. Please try again later.',nextAt:Date.now()+300000,source:layers[layer].title}}
  if(opened&&gen===generation){data.set(layer,info);if(selectedLayer===layer)drawPanel()}
  return info;
 })().finally(()=>{if(pending.get(layer)===promise)pending.delete(layer)});
 pending.set(layer,promise);return promise;
}
async function selectLayer(id){
 if(!layers[id]||!opened)return {ok:false,error:'Unknown layer or Global closed.'};
 if(selectedLayer!==id){clearEntities(selectedLayer);selectedLayer=id;$('#globalDetail').hidden=true}
 drawPanel();return refresh(id);
}
function fly(lon,lat,height){if(!viewerGlobal)return false;try{const C=window.Cesium;viewerGlobal.camera.flyTo({destination:C.Cartesian3.fromDegrees(lon,lat,height),orientation:{heading:0,pitch:-Math.PI/2,roll:0},duration:1.4});return true}catch(_){return false}}
function focus(place){
 const id=String(place||'').trim().toLowerCase().replace(/\s+/g,'-').replace(/^united-kingdom$/,'uk').replace(/^earth$/,'world');
 if(!cities[id])return {ok:false,error:'Choose an available city: '+Object.values(cities).map(x=>x[0]).join(', ')};
 focused=id;citySelect.value=id;const c=cities[id];return fly(c[1],c[2],c[3])?{ok:true,place:c[0]}:{ok:false,error:'The 3D globe is unavailable on this device.'};
}
function lighting(on){
 night=on===true;$('#globalNight').textContent=night?'Day':'Night';$('#globalNight').setAttribute('aria-pressed',String(night));
 if(!viewerGlobal)return {ok:false,error:'Globe unavailable.'};
 viewerGlobal.scene.globe.enableLighting=night;viewerGlobal.clock.currentTime=window.Cesium.JulianDate.now();render();return {ok:true,mode:night?'Simulated solar illumination':'Day imagery'};
}
function zoom(dir){if(!viewerGlobal)return {ok:false,error:'Globe unavailable.'};const h=viewerGlobal.camera.positionCartographic.height;viewerGlobal.camera.zoomIn(dir==='in'?h*.35:-h*.45);render();return {ok:true}}
async function open(){
 if(opened)return {ok:true,globeAvailable:!!viewerGlobal};
 if(opening)return {ok:false,error:'Global is already opening.'};
 if(window.IntoneNavigation?.journey()?.active||document.body.classList.contains('navigating'))return {ok:false,error:'Global is not available during active navigation. End your journey first.'};
 if($('#pf3DHUD')?.classList.contains('show'))return {ok:false,error:'Exit the flight follow view first.'};
 opening=true;opened=true;openedAt=Date.now();const gen=++generation;
 root.hidden=false;document.body.classList.add('intone-global');button.classList.add('active');
 status('Loading Earth imagery…');renderError=false;
 try{
   // Existing Cesium library only. Explicitly avoid the default Ion imagery, terrain and geocoder.
   try{if(typeof viewer!=='undefined'&&viewer&&!viewer.isDestroyed()&&viewer.useDefaultRenderLoop){pausedViewer=viewer;viewer.useDefaultRenderLoop=false}}catch(_){}
   const C=window.Cesium;if(!C)throw Error('Cesium unavailable');
   viewerGlobal=new C.Viewer('globalEarth',{creditContainer:$('#globalCesiumCredits'),baseLayer:false,terrainProvider:new C.EllipsoidTerrainProvider(),geocoder:false,homeButton:false,sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,animation:false,timeline:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,requestRenderMode:true,maximumRenderTimeChange:Infinity,shouldAnimate:false,skyBox:false});
   const instance=viewerGlobal;instance.resolutionScale=window.innerWidth<700?.75:1;
   instance.scene.globe.baseColor=C.Color.fromCssColorString('#27425b');
   instance.scene.globe.enableLighting=false;
   instance.scene.backgroundColor=C.Color.fromCssColorString('#071322');
   instance.scene.screenSpaceCameraController.minimumZoomDistance=50000;
   instance.scene.screenSpaceCameraController.maximumZoomDistance=35000000;
   const c=cities[focused]||cities.world;instance.camera.setView({destination:C.Cartesian3.fromDegrees(c[1],c[2],c[3])});
   instance.screenSpaceEventHandler.setInputAction(e=>{const p=instance.scene.pick(e.position);if(p?.id?._intonePublicRow)detail(p.id._intonePublicRow)},C.ScreenSpaceEventType.LEFT_CLICK);
   const imagery=await C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl('Assets/Textures/NaturalEarthII'));
   if(!opened||generation!==gen)return {ok:false,error:'Global closed.'};
   instance.imageryLayers.addImageryProvider(imagery);status('World globe · Natural Earth imagery');lighting(night);render();
 }catch(e){
   if(opened&&gen===generation){renderError=true;status('3D rendering unavailable on this device. Public data list still works.');console.warn('INTONE Global:',e.message);try{viewerGlobal?.destroy()}catch(_){}viewerGlobal=null;}
 }finally{if(gen===generation)opening=false}
 if(!opened||generation!==gen)return {ok:false,error:'Global closed.'};
 await selectLayer(selectedLayer);
 if(opened&&gen===generation)timer=setInterval(()=>{if(!document.hidden)refresh(selectedLayer)},60000);
 return {ok:true,globeAvailable:!!viewerGlobal,view:viewerGlobal?'Natural Earth globe':'Public data list only',layer:selectedLayer};
}
function close(){
 generation++;opened=false;opening=false;clearInterval(timer);timer=null;pending.clear();shown.clear();
 try{viewerGlobal?.destroy()}catch(_){}viewerGlobal=null;$('#globalEarth').replaceChildren();
 if(pausedViewer){try{if(!pausedViewer.isDestroyed())pausedViewer.useDefaultRenderLoop=true}catch(_){}pausedViewer=null}
 root.hidden=true;document.body.classList.remove('intone-global');button.classList.remove('active');return {ok:true};
}
function publicStatus(){const info=data.get(selectedLayer);return {ok:true,open:opened,globeAvailable:!!viewerGlobal,selectedLayer,place:cities[focused]?.[0],source:info?.source||null,kind:info?.kind||null,checkedAt:info?.checkedAt||null,stale:!!info?.stale,count:info?.rows?.length||0,error:info?.error||null,examples:(info?.rows||[]).slice(0,5).map(({name,detail,time})=>({name,detail,time}))}}
async function control(a={}){
 if(a.action==='open')return open();
 if(a.action==='close')return close();
 if(a.action==='status')return publicStatus();
 if(!opened){const r=await open();if(!r.ok)return r}
 if(a.action==='layer'){if(a.enabled===false)return {ok:false,error:'Select a different public layer or close Global.'};const result=await selectLayer(a.layer);return {...publicStatus(),ok:result.ok!==false,error:result.error||null}}
 if(a.action==='focus')return focus(a.place);
 if(a.action==='home')return focus('world');
 if(a.action==='night')return lighting(true);
 if(a.action==='day')return lighting(false);
 if(a.action==='zoom_in'||a.action==='zoom_out')return zoom(a.action==='zoom_in'?'in':'out');
 return {ok:false,error:'Unknown Global action.'};
}
$('#globalExit').onclick=close;$('#globalAsk').onclick=()=>window.UKMapAI?.start();
citySelect.onchange=()=>focus(citySelect.value);
$('#globalHome').onclick=()=>focus('world');$('#globalNight').onclick=()=>lighting(!night);
$('#globalPlus').onclick=()=>zoom('in');$('#globalMinus').onclick=()=>zoom('out');
$('#globalRefresh').onclick=()=>refresh(selectedLayer,{force:true});
$('#globalExpand').onclick=()=>{const list=$('#globalList');list.hidden=!list.hidden;$('#globalExpand').setAttribute('aria-expanded',String(!list.hidden))};
$('#globalRoad').onclick=()=>{const c=cities[focused];close();$('.mode[data-mode="nav"]')?.click();if(typeof map!=='undefined'&&c&&['uk','london','gloucester','birmingham','edinburgh'].includes(focused))map.flyTo({center:[c[1],c[2]],zoom:focused==='uk'?6:12,duration:1000});const b=$('.layers [data-layer="traffic"]');if(b&&!b.classList.contains('on'))b.click()};
window.addEventListener('pagehide',close);
window.IntoneGlobal={open,close,control,isOpen:()=>opened};
})();
