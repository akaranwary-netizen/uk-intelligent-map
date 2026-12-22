'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = __dirname;
const PORT = Number(process.env.PORT || 10000);
const liveModels = new Set(['gemini-live-1','gemini-4-live','gemini-3.8-live','gemini-3.1-flash-live-preview']);
const configured = String(process.env.GEMINI_MODEL || '').trim().replace(/^models\//,'');
const model = liveModels.has(configured) ? configured : 'gemini-live-1';
const key = (process.env.GEMINI_API_KEY || '').trim();
const assets = new Set(['index.html','style.css','app.js','map-theme.js','traffic-live.js','navigation.js','navigation.css','luxury-ui.js','flights-live.js','ai-client.js']);
  const tools=[{functionDeclarations:[
    {name:'set_layer',description:'Turn a map data layer on or off.',parameters:{type:'OBJECT',properties:{layer:{type:'STRING',enum:['traffic','flights','cctv','speed','trains','buses','parking']},enabled:{type:'BOOLEAN'}},required:['layer','enabled']}},
    {name:'set_mode',description:'Switch between normal navigation map and realistic 3D map.',parameters:{type:'OBJECT',properties:{mode:{type:'STRING',enum:['nav','3d']}},required:['mode']}},
    {name:'search_place',description:'Move the map to a UK place, road, address or postcode.',parameters:{type:'OBJECT',properties:{query:{type:'STRING'}},required:['query']}},
    {name:'navigate',description:'Prepare navigation to a UK destination.',parameters:{type:'OBJECT',properties:{destination:{type:'STRING'}},required:['destination']}},
    {name:'locate',description:'Show the user current location.'},
    {name:'zoom',description:'Zoom the map.',parameters:{type:'OBJECT',properties:{direction:{type:'STRING',enum:['in','out']}},required:['direction']}}
  ]}];
const setup = {
  model: 'models/' + model,
  generationConfig: {responseModalities: ['AUDIO']},
  systemInstruction: {parts:[{text:'You are INTONE Map AI, a concise spoken navigation assistant. Speak in English or Kurdish Sorani as requested. Use the available map tools for commands. Do not invent traffic, ETA, routes or live facts. Never advise unsafe driving.'}]},
  tools
};
const attempts = [];
let pending = false;
function json(res,status,body) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
}
async function liveToken(req,res) {
  // A cross-site browser cannot set this header without a CORS preflight.
  if(req.headers['x-intone-client'] !== 'voice' || req.headers['sec-fetch-site'] === 'cross-site') return json(res,403,{error:'Open the map itself to start voice.'});
  if(!key) return json(res,503,{error:'GEMINI_API_KEY is missing in Render.'});
  const now = Date.now();
  while(attempts.length && attempts[0] < now - 86400000) attempts.shift();
  if(pending || attempts.length >= 20 || (attempts.length && now-attempts[attempts.length-1]<5000)) return json(res,429,{error:'Voice session limit reached. Please wait or try again later.'});
  attempts.push(now); pending=true;
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({uses:1,expireTime:new Date(now+5*60000).toISOString(),newSessionExpireTime:new Date(now+60000).toISOString(),bidiGenerateContentSetup:setup}),
      signal:AbortSignal.timeout(15000)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const message=String(data.error?.message || 'Gemini token request failed').split(key).join('[redacted]').slice(0,500);
      return json(res,response.status===429?429:502,{error:'Gemini '+response.status+': '+message});
    }
    if(typeof data.name !== 'string' || !data.name) return json(res,502,{error:'Gemini did not return a session token.'});
    return json(res,200,{token:data.name,setup,sessionSeconds:270});
  }catch(e){return json(res,502,{error:'Gemini token service unavailable. Please try again.'})}
  finally{pending=false}
}
const mime={'.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/live-token') return req.method==='POST'?await liveToken(req,res):json(res,405,{error:'Use POST to start voice.'});
    if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{error:'Method not allowed'});
    if(url.pathname==='/health') return json(res,200,{ok:true,geminiConfigured:!!key,model,voiceProtocol:'v1beta',release:'intone-ai-repair-1'});
    if(url.pathname==='/config.js'){
      const config={TOMTOM_API_KEY:process.env.TOMTOM_API_KEY||'',AIRLABS_API_KEY:process.env.AIRLABS_API_KEY||''};
      res.writeHead(200,{'Content-Type':mime['.js'],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      return res.end(req.method==='HEAD'?undefined:'window.APP_CONFIG='+JSON.stringify(config)+';\n');
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!assets.has(file)) return json(res,404,{error:'Not found'});
    const data=await fs.readFile(path.join(root,file));
    res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:data);
  }catch(e){if(!res.headersSent) json(res,500,{error:'Server error'});else res.end()}
});
server.listen(PORT,'0.0.0.0',()=>console.log('INTONE Map running on port '+PORT));
