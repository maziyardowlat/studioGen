import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { handleArtworkRequest } from '../server/artwork-api.js';
try { process.loadEnvFile('.env'); } catch (error) { if(error.code !== 'ENOENT') throw error; }
const root = resolve('.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json':'application/json' };
const server = createServer(async (req, res) => {
  try {
    const host=req.headers.host;
    if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host||'')){res.writeHead(403);res.end('Use localhost to open Formant.');return;}
    const url = new URL(req.url, 'http://' + host);
    if(url.pathname.startsWith('/api/')){
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4000){res.writeHead(413);res.end('Request too large');return;}}
      const request=new Request(url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}: {})});
      const response=await handleArtworkRequest(request,{OPENAI_API_KEY:process.env.OPENAI_API_KEY});
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    const path=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
    if(path!=='/index.html'&&path!=='/artwork-pack.json'&&!/^\/src\/[a-z-]+\.(js|css)$/.test(path)){res.writeHead(404);res.end('Not found');return;}
    res.writeHead(200, { 'Content-Type': mime[extname(path)], 'Cache-Control': 'no-cache','X-Content-Type-Options':'nosniff' });
    res.end(await readFile(resolve(root,path==='/artwork-pack.json'?'public/artwork-pack.json':'.'+path)));
  } catch { if(!res.headersSent)res.writeHead(500);res.end('Request could not be completed.'); }
});
server.listen(Number(process.env.PORT || 5173), '127.0.0.1', () => console.log('Formant is ready at http://localhost:' + server.address().port));
process.on('SIGINT', () => server.close(() => process.exit(0)));
