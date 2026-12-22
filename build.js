const fs=require('fs'),path=require('path');
const out='dist';fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
for(const f of ['index.html','style.css','app.js','map-theme.js','traffic-live.js','navigation.js','navigation.css','luxury-ui.js','flights-live.js','rail-live.js','ai-client.js']){
 if(!fs.existsSync(f)){console.error('Missing required file: '+f);process.exit(1);}
 fs.copyFileSync(f,path.join(out,f));
}
const tomtom=process.env.TOMTOM_API_KEY||'';
const airlabs=process.env.AIRLABS_API_KEY||'';
fs.writeFileSync(path.join(out,'config.js'),'window.APP_CONFIG='+JSON.stringify({tomtomConfigured:!!tomtom,airlabsConfigured:!!airlabs})+';\n');
console.log('Built UK Intelligent Map one-service version.');
