import {createHmac} from 'node:crypto';

export async function identify(req,res,env){
  const send=(code,message)=>{res.writeHead(code,{'Content-Type':'text/plain'});res.end(message)};
  if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||req.headers['content-type']!=='audio/wav')
    return send(403,'Use the local Transcribe page.');
  const {ACR_HOST:host,ACR_KEY:key,ACR_SECRET:secret}=env;
  if(!key || !secret || !/^identify-[a-z0-9-]+\.acrcloud\.com$/.test(host))
    return send(503,'Set ACR_HOST, ACR_KEY and ACR_SECRET in .env and restart the server.');
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>900000)return send(413,'Excerpt too long.');
    chunks.push(chunk);
  }
  const timestamp=String(Math.floor(Date.now()/1000));
  const signed=['POST','/v1/identify',key,'audio','1',timestamp].join('\n');
  const signature=createHmac('sha1',secret).update(signed).digest('base64');
  const form=new FormData();
  for(const [k,v] of Object.entries({access_key:key,data_type:'audio',signature_version:'1',timestamp,signature,sample_bytes:size})) form.append(k,v);
  form.append('sample',new Blob(chunks,{type:'audio/wav'}),'excerpt.wav');
  const response=await fetch('https://'+host+'/v1/identify',{method:'POST',body:form,signal:AbortSignal.timeout(20000)});
  const {metadata,status}=await response.json();
  const song=metadata?.music?.[0]||metadata?.humming?.[0];
  if(!song?.title)return send(422,status?.code===1001?'No match. Try another section.':'Recognition unavailable. Check ACRCloud settings.');
  send(200,[song.title,song.artists?.[0]?.name].filter(Boolean).join(' — '));
}
