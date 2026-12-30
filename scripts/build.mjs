import { mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
await rm('dist', { recursive: true, force: true });
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
const assets={'/index.html':{type:'text/html',body:await readFile('index.html','utf8')}};
for(const file of await readdir('src'))if(/\.(css|js)$/.test(file))assets['/src/'+file]={type:file.endsWith('.css')?'text/css':'text/javascript',body:await readFile('src/'+file,'utf8')};
assets['/transcribe.html']={type:'text/html',body:await readFile('transcribe.html','utf8')};
assets['/worlds.html']={type:'text/html',body:await readFile('worlds.html','utf8')};
assets['/record.html']={type:'text/html',body:await readFile('record.html','utf8')};
assets['/practice.html']={type:'text/html',body:await readFile('practice.html','utf8')};
assets['/live.html']={type:'text/html',body:await readFile('live.html','utf8')};
assets['/session.html']={type:'text/html',body:await readFile('session.html','utf8')};
assets['/valley.html']={type:'text/html',body:await readFile('valley.html','utf8')};
assets['/valley.jpg']={type:'image/jpeg',base64:true,body:await readFile('public/valley.jpg','base64')};
assets['/station.jpg']={type:'image/jpeg',base64:true,body:await readFile('public/station.jpg','base64')};
assets['/artwork-pack.json']={type:'application/json',body:await readFile('public/artwork-pack.json','utf8')};
const api=await readFile('server/artwork-api.js','utf8'),worker=await readFile('worker/index.js','utf8');
await writeFile('dist/server/index.js',api+'\n'+(await readFile('server/arrange.js','utf8')).replace(/^import .*;$/m,'')+'\n'+(await readFile('server/producer.js','utf8')).replace(/^import .*;$/gm,'')+'\n'+'\n'+(await readFile('src/lesson.js','utf8')).replace(/^export /gm,'')+'\n'+(await readFile('server/coach.js','utf8')).replace(/^import .*;$/gm,'')+'\n'+worker+'\nconst EMBEDDED_ASSETS='+JSON.stringify(assets)+';\nexport default createWorker(handleArtworkRequest,EMBEDDED_ASSETS);\n');
await writeFile('dist/.openai/hosting.json',await readFile('.openai/hosting.json','utf8'));
console.log('Built Formant → dist/server/index.js (frontend + secure artwork API)');

// A self-contained local player for opening directly from Finder.
const sessionScripts = ['live-transfer','demo-recorder','session-stage','movie','band','band-audio','session-samples','session-engine','session'].map(name =>
  assets['/src/'+name+'.js'].body.replace(/^import .*;$/gm,'').replace(/^export /gm,'')
).join('\n');
const standalone = assets['/session.html'].body
  .replace('<link rel="stylesheet" href="/src/session.css">', () => '<style>'+assets['/src/session.css'].body+'</style>')
  .replace('<script type="module" src="/src/session.js"></script>', () => '<script type="module">'+sessionScripts+'</script>')
  .replace('href="/"','href="#file"').replace('/transcribe.html','Transcribe.html');
await writeFile('dist/SessionBand.html',standalone);

const transcriptionScripts=['live-transfer','band','band-audio','session-samples','session-engine','movie','electric','transcription','heavy','amp','visual','transcribe'].map(name=>
  assets['/src/'+name+'.js'].body.replace(/^import .*;$/gm,'').replace(/^export /gm,'')
).join('\n');
const transcribe=assets['/transcribe.html'].body
  .replace('<link rel="stylesheet" href="/src/session.css">',()=>'<style>'+assets['/src/session.css'].body+'</style>')
  .replace('<script type="module" src="/src/transcribe.js"></script>',()=>'<script type="module">'+transcriptionScripts+'</script>')
  .replace('href="/"','href="#drop"').replace('/session.html','SessionBand.html');
await writeFile('dist/Transcribe.html',transcribe);

// Keep the concert demo playable offline without a local server.
const liveScripts=['movie','session-engine','live-recording','live-separation','live-song','live-stage','live'].map(name=>
  assets['/src/'+name+'.js'].body.replace(/^import .*;$/gm,'').replace(/^export /gm,'')
).join('\n');
const live=assets['/live.html'].body
  .replace(/<link rel="stylesheet" href="(.*?)">/g,(_,path)=>'<style>'+assets[path].body+'</style>')
  .replace('<script type="module" src="/src/live.js"></script>',()=>'<script type="module">'+liveScripts+'</script>')
  .replace('href="/" aria-label="Back to Formant studio"','href="#live" aria-label="Formant Live"');
await writeFile('dist/FormantLive.html',live);
