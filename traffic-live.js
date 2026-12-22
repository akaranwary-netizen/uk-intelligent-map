(()=>{
  const key=window.APP_CONFIG?.tomtomConfigured===true;
  const trafficBtn=document.querySelector('[data-layer="traffic"]');
  let wanted=true, retryTimer;

  function installTraffic(){
    if(!window.maplibregl || typeof map==='undefined' || !map) return;
    if(!map.isStyleLoaded()){clearTimeout(retryTimer);retryTimer=setTimeout(installTraffic,250);return;}
    try{ if(map.getLayer('traffic')) map.removeLayer('traffic'); }catch(e){}
    try{ if(map.getSource('traffic')) map.removeSource('traffic'); }catch(e){}

    if(!key){
      if(trafficBtn) trafficBtn.classList.remove('on');
      if(info) info.innerHTML='<b>⚠️ Traffic key missing</b><span>Traffic is not configured on the server.</span>';
      return;
    }
    if(!map.getSource('tomtom-live-flow')){
      map.addSource('tomtom-live-flow',{
        type:'raster',
        tiles:[`${location.origin}/api/traffic/{z}/{x}/{y}`],
        tileSize:512,
        attribution:'Map & traffic © TomTom'
      });
      map.addLayer({id:'tomtom-live-traffic',type:'raster',source:'tomtom-live-flow',
        layout:{visibility:wanted?'visible':'none'},paint:{'raster-opacity':0.68}},map.getStyle().layers.find(l=>l.type==='symbol')?.id||(map.getLayer('nav-route-outline')?'nav-route-outline':undefined));
    }
    if(trafficBtn){
      trafficBtn.classList.toggle('on',wanted);
      trafficBtn.onclick=()=>{
        wanted=!trafficBtn.classList.contains('on');
        trafficBtn.classList.toggle('on',wanted);
        if(map.getLayer('tomtom-live-traffic')) map.setLayoutProperty('tomtom-live-traffic','visibility',wanted?'visible':'none');
        if(info) info.innerHTML=`<b>🚗 Live Traffic ${wanted?'ON':'OFF'}</b><span>${wanted?'TomTom live traffic flow is displayed on the navigation map.':'Live traffic hidden.'}</span>`;
      };
    }
  }
  window.addEventListener('uk-map-theme-ready',installTraffic);
  if(typeof map!=='undefined'){map.on('load',()=>{try{if(map.getLayer('traffic'))map.removeLayer('traffic');if(map.getSource('traffic'))map.removeSource('traffic')}catch(_){}installTraffic()});map.on('style.load',()=>setTimeout(installTraffic,50));}
  setTimeout(installTraffic,1500);
})();