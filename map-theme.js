(()=>{
  if(typeof map==='undefined')return;
  let driveVisibility=new Map();
  const palettes={
    day:{land:'#e9e9e2',urban:'#dfdfd8',water:'#a8cbdc',park:'#bfd6b6',forest:'#b2cba9',building:'#c6c5bd',extrusion:'#d0cec6',road:'#ffffff',major:'#f9f0d8',motorway:'#f6d79d',casing:'#c3c5bd',rail:'#8b918a',text:'#263b44',muted:'#52636b',halo:'#f5f5ee',shade:'#67756c'},
    night:{land:'#27343e',urban:'#2d3a44',water:'#1b3447',park:'#34483e',forest:'#30463b',building:'#3b4953',extrusion:'#53616a',road:'#617584',major:'#7b8e9b',motorway:'#91a0ab',casing:'#344550',rail:'#677580',text:'#eaf0f4',muted:'#bbc8d0',halo:'#27343e',shade:'#101c24'}
  };
  const button=document.querySelector('#themeToggle');
  let preference='auto',applied=null,ready=false,baseLayers=[];
  try{const saved=localStorage.getItem('intone-map-appearance');if(['auto','day','night'].includes(saved))preference=saved;}catch(_){}
  function currentTheme(){if(preference!=='auto')return preference;const h=new Date().getHours();return h>=7&&h<19?'day':'night'}
  function refreshUI(mode){
    document.documentElement.dataset.mapTheme=mode;
    if(button){button.textContent=preference==='auto'?'Auto':preference==='day'?'Day':'Night';button.setAttribute('aria-label','Map appearance: '+preference+'. Tap to switch');button.title='Map appearance: '+preference;}
  }
  function changes(layer,p){
    const id=(layer.id||'').toLowerCase(),src=(layer['source-layer']||'').toLowerCase(),name=id+' '+src;
    if(/^(nav-|tomtom-live-|flight|traffic)/.test(id))return {};
    const has=(re)=>re.test(name);
    if(layer.type==='background')return {'background-color':p.land};
    if(layer.type==='fill-extrusion'&&has(/building/))return {'fill-extrusion-color':p.extrusion};
    if(layer.type==='fill'){
      if(has(/building/))return {'fill-color':p.building};
      if(has(/water|ocean|lake|river/)&&!has(/landuse/))return {'fill-color':p.water};
      if(has(/forest|wood/))return {'fill-color':p.forest};
      if(has(/park|grass|garden|recreation|green|vegetation/))return {'fill-color':p.park};
      if(has(/residential|urban|industrial|commercial|built.up/))return {'fill-color':p.urban};
      if(has(/landmass|land.area|earth|land.background/)&&!has(/boundary|island|wetland/))return {'fill-color':p.land};
      if(has(/landcover|landuse/)&&typeof layer.paint?.['fill-color']==='string')return {'fill-color':p.urban};
    }
    if(layer.type==='line'){
      if(has(/waterway|river|stream/))return {'line-color':p.water};
      if(has(/rail|tram/))return {'line-color':p.rail};
      if(has(/road|street|highway|motorway|transportation|path|bridge|tunnel/)&&!has(/label|boundary|arrow|shield/)){
        const casing=has(/casing|outline|border|outer/);
        const path=/path|footway|cycleway|pedestrian|steps|track|ferry|tunnel|construction/.test(id);
        const paint={'line-color':casing?p.casing:has(/motorway|trunk|freeway/)?p.motorway:has(/primary|secondary|major/)?p.major:p.road};
        if(!path&&/road|highway|street|motorway|bridge|transportation/.test(id)){
          if(layer.paint?.['line-dasharray']!==undefined)paint['line-dasharray']=null;
          paint['line-opacity']=1;
        }
        return paint;
      }
    }
    if(layer.type==='symbol'&&layer.layout?.['text-field']&&!has(/shield|route.ref|road.number/)){
      return {'text-color':has(/poi|minor|neighbou?rhood/)?p.muted:p.text,'text-halo-color':p.halo,'text-halo-width':1.2};
    }
    if(layer.type==='hillshade')return {'hillshade-shadow-color':p.shade,'hillshade-exaggeration':.22};
    return {};
  }
  function apply(force=false){
    const mode=currentTheme();refreshUI(mode);if(!ready||(!force&&mode===applied))return;
    const palette=palettes[mode];
    for(const l of baseLayers){
      if(!map.getLayer(l.id))continue;
      if(l.type==='line'&&/road|highway|street|motorway|bridge/.test(l.id)&&!/path|footway|cycleway|pedestrian|steps|track|ferry|tunnel|construction|rail|boundary/.test(l.id)){
        try{map.setLayoutProperty(l.id,'line-cap','round');map.setLayoutProperty(l.id,'line-join','round')}catch(_){}
      }
      for(const [prop,val] of Object.entries(changes(l,palette))){
        try{map.setPaintProperty(l.id,prop,val)}catch(e){console.warn('Map appearance:',l.id,prop,e.message);}
      }
    }
    applied=mode;
  }
  function installBuildings(){
    const layers=map.getStyle()?.layers||[];
    if(layers.some(l=>l.type==='fill-extrusion'&&/building/i.test(l.id+' '+l['source-layer'])))return;
    const building=layers.find(l=>l.type==='fill'&&l.source&&/building/i.test(l['source-layer']||''));
    if(!building||map.getLayer('intone-building-depth'))return;
    const height=['max',0,['to-number',['get','render_height'],['get','height'],0]];
    const base=['min',height,['max',0,['to-number',['get','render_min_height'],['get','min_height'],0]]];
    try{
      map.addLayer({id:'intone-building-depth',type:'fill-extrusion',source:building.source,'source-layer':building['source-layer'],minzoom:15,filter:['all',['!=',['get','hide_3d'],true],['>',height,0]],paint:{'fill-extrusion-color':palettes[currentTheme()].extrusion,'fill-extrusion-height':['interpolate',['linear'],['zoom'],15,0,16,height],'fill-extrusion-base':['interpolate',['linear'],['zoom'],15,0,16,base],'fill-extrusion-opacity':.88}},layers.find(l=>l.type==='symbol')?.id);
    }catch(e){console.warn('3D building detail unavailable:',e.message)}
  }
  function syncDriving(){
    const driving=document.body.classList.contains('navigating');
    for(const l of map.getStyle()?.layers||[]){
      if(l.type!=='fill-extrusion'||!(/building/i.test(l.id+' '+l['source-layer'])||l.id==='intone-building-depth'))continue;
      if(driving&&!driveVisibility.has(l.id)){driveVisibility.set(l.id,map.getLayoutProperty(l.id,'visibility')||'visible');map.setLayoutProperty(l.id,'visibility','none')}
      else if(!driving&&driveVisibility.has(l.id)){map.setLayoutProperty(l.id,'visibility',driveVisibility.get(l.id));driveVisibility.delete(l.id)}
    }
  }
  new MutationObserver(()=>{if(ready)try{syncDriving()}catch(_){} }).observe(document.body,{attributes:true,attributeFilter:['class']});
  function styleReady(){
    try{installBuildings();baseLayers=(map.getStyle()?.layers||[]).slice();ready=true;driveVisibility.clear();apply(true);syncDriving();window.dispatchEvent(new Event('uk-map-theme-ready'));}catch(e){console.warn('Map theme unavailable:',e.message)}
  }
  button?.addEventListener('click',()=>{
    preference=preference==='auto'?'day':preference==='day'?'night':'auto';
    try{localStorage.setItem('intone-map-appearance',preference)}catch(_){}
    apply();
  });
  refreshUI(currentTheme());
  setInterval(()=>apply(),60000);
  map.on('style.load',styleReady);
  // Change base style only at startup, before route or live overlay creation.
  map.setStyle('https://tiles.openfreemap.org/styles/liberty',{diff:false});
  map.once('load',()=>{if(!ready)styleReady()});
  // Free OpenFreeMap base; traffic remains a separate secure provider overlay.
})();