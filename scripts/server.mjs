import { world } from "../server/world.js";
import { compose as composeValley } from '../server/valley-compose.js';
import { helium } from '../server/helium.js';
import { stationToken } from '../server/station-token.js';
import { compose } from '../server/compose.js';
import {identify} from '../server/identify.js';
import { arrange } from '../server/arrange.js';
import { produce } from '../server/producer.js';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { handleArtworkRequest } from '../server/artwork-api.js';
import { handleLabRequest } from '../server/lab-api.js';
try { process.loadEnvFile('.env'); } catch (error) { if(error.code !== 'ENOENT') throw error; }
const root = resolve('.');
const mime = { '.jpg':'image/jpeg', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json':'application/json' };
// Murals folder: murals/<mode>/<image>. Each folder is a mode; its images load in any browser.
const imageTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
const muralRoot = resolve(root, 'murals');
const safeName = name => /^[^/\\\0]+$/.test(name) && !name.startsWith('.');
const imageType = name => imageTypes[extname(name).toLowerCase()];
async function listMurals() {
  let entries = [];
  try { entries = await readdir(muralRoot, { withFileTypes: true }); } catch { return []; }
  const folders = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !safeName(entry.name)) continue;
    const files = (await readdir(resolve(muralRoot, entry.name))).filter(file => safeName(file) && imageType(file)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    folders.push({ folder: entry.name, files });
  }
  return folders.sort((a, b) => a.folder.localeCompare(b.folder));
}
const server = createServer(async (req, res) => {
  try {
    const host=req.headers.host;
    if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host||'')){res.writeHead(403);res.end('Use localhost to open Formant.');return;}
    const url = new URL(req.url, 'http://' + host);
    if(url.pathname==='/api/identify') return await identify(req,res,process.env);
    if(url.pathname.startsWith('/api/')){
      let body='';for await(const chunk of req){body+=chunk;if(body.length>(['/api/world','/api/valley-compose'].includes(url.pathname)?13100000:url.pathname==='/api/compose'?48000:url.pathname==='/api/arrange'?48000:url.pathname==='/api/producer'?12000:4000)){res.writeHead(413);res.end('Request too large');return;}}
      const controller=new AbortController();
      res.once('close',()=>{ if(!res.writableEnded) controller.abort(); });
      const request=new Request(url,{signal:controller.signal,method:req.method,headers:req.headers,...(req.method==='POST'?{body}: {})});
      // The lab (lab.html) is local only. It paints nothing unless LAB_PAID=on is set in .env.
      if(url.pathname.startsWith('/api/lab/')){
        const response=await handleLabRequest(request,{OPENAI_API_KEY:process.env.OPENAI_API_KEY,LAB_PAID:process.env.LAB_PAID,LAB_BUDGET:process.env.LAB_BUDGET,INVITE_CODES:process.env.INVITE_CODES,SPOTIFY_CLIENT_ID:process.env.SPOTIFY_CLIENT_ID,SPOTIFY_CLIENT_SECRET:process.env.SPOTIFY_CLIENT_SECRET});
        res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
      }
      // INVITE_CODES is optional here: set it in .env to try the invite-code flow on localhost.
      const handler=url.pathname==='/api/world'?world:url.pathname==='/api/valley-compose'?composeValley:url.pathname==='/api/helium'?helium:url.pathname==='/api/station-token'?stationToken:url.pathname==='/api/arrange'?arrange:url.pathname==='/api/producer'?produce:url.pathname==='/api/compose'?compose:handleArtworkRequest;
      const response=await handler(request,{GEMINI_INVITE_CODES:process.env.GEMINI_INVITE_CODES,GEMINI_API_KEY:process.env.GEMINI_API_KEY,OPENAI_API_KEY:process.env.OPENAI_API_KEY,INVITE_CODES:process.env.INVITE_CODES});
      res.writeHead(response.status,Object.fromEntries(response.headers));
      for await(const chunk of response.body)res.write(chunk);
      res.end();return;
    }
    const path=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
    if(path==='/murals/index.json'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(await listMurals()));return;}
    const mural=/^\/murals\/([^/]+)\/([^/]+)$/.exec(path);
    if(mural){
      const file=resolve(muralRoot,mural[1],mural[2]);
      if(!safeName(mural[1])||!safeName(mural[2])||!imageType(mural[2])||!file.startsWith(muralRoot+sep)){res.writeHead(404);res.end('Not found');return;}
      let body;try{body=await readFile(file);}catch{res.writeHead(404);res.end('Not found');return;}
      res.writeHead(200,{'Content-Type':imageType(mural[2]),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(body);return;
    }
    // Stand-in pictures for the lab: lab/assets/<name>.jpg, fetched once from free sources.
    const standIn=/^\/lab\/assets\/([a-z-]+\.(?:jpg|png|webp))$/.exec(path);
    if(standIn){
      let body;try{body=await readFile(resolve(root,'lab/assets',standIn[1]));}catch{res.writeHead(404);res.end('Not found');return;}
      res.writeHead(200,{'Content-Type':imageType(standIn[1]),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(body);return;
    }
    if(path!=='/valley.html'&&path!=='/valley.jpg'&&path!=='/index.html'&&path!=='/compose.html'&&path!=='/transcribe.html'&&path!=='/session.html'&&path!=='/worlds.html'&&path!=='/lab.html'&&path!=='/artwork-pack.json'&&!/^\/(src|lab)\/[a-z-]+\.(js|css)$/.test(path)){res.writeHead(404);res.end('Not found');return;}
    res.writeHead(200, { 'Content-Type': mime[extname(path)], 'Cache-Control': 'no-cache','X-Content-Type-Options':'nosniff' });
    res.end(await readFile(resolve(root,['/valley.jpg','/artwork-pack.json'].includes(path)?'public'+path:'.'+path)));
  } catch { if(!res.headersSent)res.writeHead(500);res.end('Request could not be completed.'); }
});
server.listen(Number(process.env.PORT || 5173), '127.0.0.1', () => console.log('Formant is ready at http://localhost:' + server.address().port));
process.on('SIGINT', () => server.close(() => process.exit(0)));
