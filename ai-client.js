/* INTONE Map — Gemini Live ephemeral-token connection. */
(async()=>{
  const $=q=>document.querySelector(q);
  let session=null,stream=null,inputCtx=null,processor=null,inputSource=null;
  let outputCtx=null,nextPlay=0,playing=new Set();
  let active=false,connecting=false,replyText='',generation=0,connectionTimer,sessionTimer;

  injectCSS();
  const ui=build();

  function injectCSS(){
    if($('#gemini-live-css'))return;
    const s=document.createElement('style');s.id='gemini-live-css';
    s.textContent=`
      #geminiLive{position:absolute;z-index:10040;left:50%;bottom:max(92px,calc(env(safe-area-inset-bottom) + 76px));transform:translate(-50%,18px);width:min(92vw,430px);opacity:0;pointer-events:none;transition:.22s}
      #geminiLive.show{opacity:1;transform:translate(-50%,0);pointer-events:auto}
      body.navigating #geminiLive{bottom:max(185px,calc(env(safe-area-inset-bottom) + 170px))}.gl-sources{display:none;background:#07111f;padding:10px;border-radius:12px;max-height:130px;overflow:auto;color:white}.gl-sources.show{display:block}.gl-sources a{display:block;color:#8dd8ff;font-size:12px;margin:4px 0}.gl-card{display:flex;align-items:center;gap:11px;padding:11px 12px;border-radius:24px;border:1px solid rgba(216,255,47,.28);background:rgba(5,11,12,.84);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);box-shadow:0 18px 45px #0008}
      .gl-orb{width:57px;height:57px;flex:0 0 57px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 28%,#efff9c,#d8ff2f 32%,#83a90e 65%,#132006);box-shadow:0 0 28px #d8ff2f44}
      .gl-orb svg{width:25px;height:25px;fill:#071007}.gl-orb.listening{animation:glPulse 1.15s infinite}.gl-orb.speaking{box-shadow:0 0 42px #4fcaff88}.gl-orb.connecting{animation:glSpin 1s linear infinite}
      @keyframes glPulse{50%{transform:scale(1.09);box-shadow:0 0 48px #d8ff2f99}}@keyframes glSpin{to{transform:rotate(360deg)}}
      .gl-copy{flex:1;min-width:0}.gl-copy b{display:block;font-size:14px}.gl-copy span{display:block;color:#aab5b1;font-size:11px;margin-top:3px;white-space:normal;overflow-wrap:anywhere;max-height:110px;overflow:auto}
      .gl-bars{display:flex;align-items:center;gap:3px;height:13px;margin-top:4px}.gl-bars i{width:3px;height:4px;border-radius:3px;background:#d8ff2f66}.gl-listening .gl-bars i{animation:glBar .75s infinite}.gl-listening .gl-bars i:nth-child(2){animation-delay:.08s}.gl-listening .gl-bars i:nth-child(3){animation-delay:.16s}.gl-listening .gl-bars i:nth-child(4){animation-delay:.24s}.gl-listening .gl-bars i:nth-child(5){animation-delay:.32s}@keyframes glBar{50%{height:12px;background:#d8ff2f}}
      .gl-stop,.gl-close{width:39px;height:39px;border-radius:50%;border:1px solid #ffffff20;background:#161d1e;color:#fff;font-weight:900}.gl-stop{font-size:11px}.gl-close{font-size:18px}
    `;
    document.head.appendChild(s);
  }

  function build(){
    const w=document.createElement('div');w.id='geminiLive';
    w.innerHTML=`<div class="gl-card"><div class="gl-orb" id="glOrb"><svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21H8v2h8v-2h-3v-3.08A7 7 0 0 0 19 11h-2Z"/></svg></div><div class="gl-copy"><b id="glStatus">Connecting…</b><span id="glText">Starting Gemini Live</span><div class="gl-bars">${'<i></i>'.repeat(5)}</div></div><button class="gl-stop" type="button">Stop</button><button class="gl-close" type="button">×</button></div><div id="glSources" class="gl-sources"></div>`;
    $('#app').appendChild(w);
    w.querySelector('.gl-stop').onclick=stop;
    w.querySelector('.gl-close').onclick=stop;
    return {wrap:w,card:w.querySelector('.gl-card'),orb:w.querySelector('#glOrb'),status:w.querySelector('#glStatus'),text:w.querySelector('#glText')};
  }

  function state(kind,status,text){
    ui.orb.classList.remove('listening','speaking','connecting');
    ui.card.classList.remove('gl-listening');
    if(kind==='listening'){ui.orb.classList.add('listening');ui.card.classList.add('gl-listening')}
    if(kind==='speaking')ui.orb.classList.add('speaking');
    if(kind==='connecting')ui.orb.classList.add('connecting');
    ui.status.textContent=status||'';ui.text.textContent=text||'';
  }

  function fail(message){
    generation++; clearTimeout(connectionTimer);clearTimeout(sessionTimer);
    connecting=false;active=false;const ws=session;session=null;
    try{ws?.close()}catch(_){} cleanup();replyText='';
    state('','Could not connect',message);
  }
  async function start(){
    if(active||connecting)return;
    const id=++generation;
    connecting=true;ui.wrap.classList.add('show');$('#glSources')?.classList.remove('show');
    state('connecting','Connecting…','Allow microphone access');
    connectionTimer=setTimeout(()=>{if(id===generation)fail('Connection timed out. Tap Ask AI to retry.')},35000);
    try {
      if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone not available; use HTTPS and allow microphone access.');
      // Create and resume both contexts during the tap on iPhone.
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)throw Error('Web Audio is not supported.');
      outputCtx=new Audio({sampleRate:24000});inputCtx=new Audio();
      await Promise.all([outputCtx.resume(),inputCtx.resume()]);
      const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(id!==generation){mic.getTracks().forEach(t=>t.stop());return}
      stream=mic;
      state('connecting','Connecting…','Requesting secure AI session');
      const tr=await fetch('/live-token',{method:'POST',headers:{'X-Intone-Client':'voice'},cache:'no-store'});
      const td=await tr.json().catch(()=>({}));
      if(id!==generation)return;
      if(!tr.ok||!td.token||!td.setup)throw Error(td.error||'Token endpoint error '+tr.status);
      const url=new URL('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained');
      url.searchParams.set('access_token',td.token);
      const ws=new WebSocket(url);ws.binaryType='arraybuffer';session=ws;
      ws.onopen=()=>{if(id===generation)ws.send(JSON.stringify({setup:td.setup}))};
      ws.onmessage=async e=>{
        if(id!==generation)return;
        try{
          const raw=typeof e.data==='string'?e.data:new TextDecoder().decode(e.data);
          const message=JSON.parse(raw);
          if(message.error)throw Error(message.error.message||'Gemini session error');
          if(Object.prototype.hasOwnProperty.call(message,'setupComplete')){
            if(active)return;
            clearTimeout(connectionTimer);active=true;connecting=false;
            await startMic();
            state('listening','Listening…','Keep talking — no need to tap again');
            sessionTimer=setTimeout(()=>{if(id===generation){stop();ui.wrap.classList.add('show');state('','Session ended','Tap Ask AI to reconnect.')}},Math.min(270,td.sessionSeconds||270)*1000);
            return;
          }
          if(message.goAway){stop();ui.wrap.classList.add('show');state('','Session ended','Tap Ask AI to reconnect.');return}
          await handleMessage(message);
        }catch(err){if(id===generation)fail(err.message||'Invalid Gemini response')}
      };
      ws.onerror=()=>{if(id===generation)state('connecting','Connection interrupted','Waiting for connection details…')};
      ws.onclose=e=>{if(id===generation)fail('Gemini '+e.code+': '+(e.reason||'Connection closed. Tap Ask AI to retry.'))};
    }catch(e){if(id===generation)fail(e.message||'Microphone or connection unavailable')}
  }
  function send(message){
    if(session?.readyState===WebSocket.OPEN && session.bufferedAmount<256000)session.send(JSON.stringify(message));
  }

  async function handleMessage(message){
    if(message.toolCall){
      const turnGeneration=generation;const responses=[];
      for(const fc of message.toolCall.functionCalls||[]){
        if(turnGeneration!==generation)return;
        let result;
        try{result=await runTool(fc.name,fc.args||{})}
        catch(e){result={ok:false,error:e.message}}
        responses.push({name:fc.name,id:fc.id,response:{result}});
      }
      if(turnGeneration===generation)send({toolResponse:{functionResponses:responses}});
    }

    const sc=message.serverContent;
    if(!sc)return;

    if(sc.interrupted){
      stopPlayback();
      state('listening','Listening…','Go ahead');
    }

    if(sc.inputTranscription?.text)state('listening','Listening…',sc.inputTranscription.text);
    if(sc.outputTranscription?.text){
      replyText+=sc.outputTranscription.text;
      state('speaking','Speaking…',replyText.trim());
    }

    for(const p of sc.modelTurn?.parts||[]){
      if(p.inlineData?.data)playAudio(p.inlineData.data);
    }

    if(sc.turnComplete){
      replyText='';
      setTimeout(()=>{if(active)state('listening','Listening…','Keep talking — no need to tap again')},140);
    }
  }

  async function startMic(){
    if(!stream||!inputCtx)throw Error('Microphone unavailable.');
    inputSource=inputCtx.createMediaStreamSource(stream);
    processor=inputCtx.createScriptProcessor(4096,1,1);
    const silent=inputCtx.createGain();silent.gain.value=0;

    processor.onaudioprocess=e=>{
      if(!active||!session)return;
      const pcm=resample(e.inputBuffer.getChannelData(0),inputCtx.sampleRate);
      send({realtimeInput:{audio:{data:toB64(pcm),mimeType:'audio/pcm;rate=16000'}}});
    };

    inputSource.connect(processor);processor.connect(silent);silent.connect(inputCtx.destination);
  }

  function resample(input,rate){
    const ratio=rate/16000,len=Math.max(1,Math.floor(input.length/ratio)),out=new Int16Array(len);
    for(let i=0;i<len;i++){
      const p=i*ratio,n=Math.floor(p),f=p-n,a=input[n]||0,b=input[Math.min(n+1,input.length-1)]||0;
      const v=Math.max(-1,Math.min(1,a+(b-a)*f));
      out[i]=v<0?v*32768:v*32767;
    }
    return out;
  }
  function toB64(arr){
    const bytes=new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength);let s='';
    for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return btoa(s);
  }

  function playAudio(b64){
    if(!outputCtx)return;
    const bin=atob(b64),samples=new Int16Array(bin.length/2);
    for(let i=0;i<samples.length;i++)samples[i]=(bin.charCodeAt(i*2)&255)|((bin.charCodeAt(i*2+1)&255)<<8);
    const buf=outputCtx.createBuffer(1,samples.length,24000),ch=buf.getChannelData(0);
    for(let i=0;i<samples.length;i++)ch[i]=samples[i]/32768;
    const src=outputCtx.createBufferSource();src.buffer=buf;src.connect(outputCtx.destination);
    const when=Math.max(outputCtx.currentTime+.02,nextPlay||0);
    src.start(when);nextPlay=when+buf.duration;playing.add(src);src.onended=()=>playing.delete(src);
    state('speaking','Speaking…',replyText.trim()||'Gemini is answering');
  }

  function stopPlayback(){
    for(const s of playing){try{s.stop()}catch(_){}}
    playing.clear();nextPlay=outputCtx?.currentTime||0;
  }

  async function webSearch(query){
    const q=String(query||'').trim().slice(0,500);if(!q)return {ok:false,error:'No search question.'};
    const response=await fetch('/web-search',{method:'POST',headers:{'Content-Type':'application/json','X-Intone-Client':'voice'},body:JSON.stringify({query:q})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok)return {ok:false,error:result.error||'Search unavailable'};
    const box=$('#glSources');if(box){
      box.replaceChildren();const label=document.createElement('b');label.textContent='Google Search sources';box.append(label);
      for(const s of result.sources||[]){try{const u=new URL(s.url);if(u.protocol!=='https:')continue;const a=document.createElement('a');a.textContent=s.title;a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';box.append(a)}catch(_){}}
      if(result.searchSuggestions){const f=document.createElement('iframe');f.title='Google search suggestions';f.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');f.style.cssText='display:block;width:100%;height:65px;border:0;background:white';f.srcdoc=result.searchSuggestions;box.append(f);}
      box.classList.add('show');
    }
    return {ok:true,answer:result.answer,sources:result.sources?.map(x=>x.title),checkedAt:result.checkedAt};
  }
  async function runTool(name,args){
    const nav=window.IntoneNavigation;
    if(name==='web_search')return webSearch(args.query);
    if(name==='get_selected_train')return window.IntoneRail?.selected()||{ok:false,error:'Rail tracker unavailable'};
    if(name==='search_trains')return window.IntoneRail?await window.IntoneRail.search(args.query):{ok:false,error:'Rail tracker unavailable'};
    if(name==='get_selected_flight')return window.IntoneFlight?.selected()||{ok:false,error:'Flight tracker unavailable'};
    if(name==='flight_view')return window.IntoneFlight?.action(args.action)||{ok:false,error:'Flight tracker unavailable'};
    if(name==='get_journey')return nav?.journey()||{ok:false,error:'Navigation unavailable'};
    if(name==='find_shortcut')return nav?await nav.shortcut(args):{ok:false,error:'Navigation unavailable'};
    if(name==='choose_route')return nav?await nav.select(args.option):{ok:false,error:'Navigation unavailable'};
    if(name==='navigation_action')return nav?.action(args.action)||{ok:false,error:'Navigation unavailable'};
    if(name==='set_traffic_monitor')return nav?.monitor(args.enabled)||{ok:false,error:'Navigation unavailable'};
    if(name==='map_view'){
      if(typeof map==='undefined')return {ok:false,error:'Map unavailable'};
      if(args.view==='flat')map.easeTo({pitch:0});
      else if(args.view==='tilted')map.easeTo({pitch:45});
      else if(args.view==='north_up')map.easeTo({bearing:0});
      else return {ok:false,error:'Unknown view'};
      return {ok:true};
    }
    if(name==='set_layer'){
      const b=$(`.layers button[data-layer="${String(args.layer||'').replace(/[^a-z]/g,'')}"]`);
      if(!b||b.disabled)return {ok:false,error:'This layer has no verified provider yet.'};
      const wanted=args.enabled!==false;if(args.layer==='trains'&&window.IntoneRail)return await window.IntoneRail.setEnabled(wanted);if(args.layer==='speed'&&window.IntoneSpeedCameras)return {ok:true,layer:'speed',...window.IntoneSpeedCameras.setEnabled(wanted)};if(b.classList.contains('on')!==wanted)b.click();return {ok:true,layer:args.layer,enabled:wanted,dataStatus:['traffic','flights'].includes(args.layer)?'provider layer; availability depends on quota':'demo data only'};
    }
    if(name==='set_mode'){
      if(args.mode==='nav'&&window.IntoneFlight?.isFollowing())return window.IntoneFlight.action('exit');
      const mode=args.mode==='3d'?'3d':'nav',b=$(`.mode[data-mode="${mode}"]`);
      if(b&&!b.classList.contains('active'))b.click();return {ok:!!b};
    }
    if(name==='locate')return nav?await nav.location():{ok:false,error:'Location unavailable'};
    if(name==='zoom'){(args.direction==='out'?$('#zoomOut'):$('#zoomIn'))?.click();return {ok:true}}
    if(name==='search_place'){
      const results=nav?await nav.search(args.query):[];if(!results.length)return {ok:false,error:'No matching place'};
      const h=results[0];if(typeof map!=='undefined'&&h.position)map.flyTo({center:[h.position.lon,h.position.lat],zoom:13.5,duration:1000});
      return {ok:true,results:results.map(({name,address})=>({name,address})),shown:h.name};
    }
    if(name==='navigate')return nav?await nav.navigate(args.destination):{ok:false,error:'Navigation unavailable'};
    return {ok:false};
  }

  async function search(q,navigate){
    q=String(q||'').trim();if(!q||!window.APP_CONFIG?.tomtomConfigured)return {ok:false};
    const u=`/api/search?q=${encodeURIComponent(q)}&limit=1`;
    const r=await fetch(u),d=await r.json(),h=d.results?.[0];if(!h?.position)return {ok:false};
    map.flyTo({center:[h.position.lon,h.position.lat],zoom:13.5,duration:1000});
    if(navigate){
      const input=$('#search');
      if(input){input.value=q;input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}))}
    }
    return {ok:true,name:h.address?.freeformAddress||h.poi?.name||q};
  }

  function cleanup(){
    try{processor?.disconnect()}catch(_){}
    try{inputSource?.disconnect()}catch(_){}
    try{stream?.getTracks().forEach(t=>t.stop())}catch(_){}
    try{inputCtx?.close()}catch(_){}
    stopPlayback();
    try{outputCtx?.close()}catch(_){}
    processor=inputSource=stream=inputCtx=outputCtx=null;nextPlay=0;
  }

  function stop(){
    generation++;clearTimeout(connectionTimer);clearTimeout(sessionTimer);
    active=false;connecting=false;const ws=session;session=null;cleanup();replyText='';
    try{ws?.close()}catch(_){}ui.wrap.classList.remove('show');
  }

  const ask=$('#askTop'),mic=$('#mic');
  if(ask)ask.onclick=e=>{e.preventDefault();start()};
  if(mic)mic.onclick=e=>{e.preventDefault();start()};
  window.addEventListener('pagehide',stop);
  window.UKMapAI={start,stop,isActive:()=>active||connecting};
})();