export const IMAGE_MODEL = 'gpt-image-2';
export const OUTPUT_PRICES = { medium: .041, high: .165 };
const SCENES = {
  forest: 'A sunlit ancient forest, monumental trees framing a winding river, tiny distant birds, floating golden pollen, warm shafts of daylight, soft green mist and an otherworldly glowing clearing.',
  storm: 'An abandoned industrial landscape with monumental cooling towers and distant factory silhouettes, a luminous amber furnace horizon, smoky clouds, sparks, electric blue lightning in an immense storm sky.',
  cosmos: 'A surreal celestial landscape with a magnificent ringed planet suspended above distant sculptural mountains, dreamy violet and turquoise auroras, glittering stars, mist and a mirrorlike alien lake.',
  city: 'A rainy nighttime neon city with layered buildings, atmospheric teal and magenta lights, narrow streets receding into mist, illuminated windows and rain reflected on the wet pavement.',
};
const COMMON_STYLE = 'A coherent series of museum-quality surreal landscape paintings. Painterly gouache and oil textures, luminous atmospheric depth, expressive brushwork, cinematic lighting, subtle grain, elegant limited palette, dreamlike but recognizable scenery. No text, letters, logos, borders, UI, people or instruments.';
export function artworkPrompt(world, aspect, style='') {
  if(!SCENES[world])throw new Error('Unknown world');
  return `${COMMON_STYLE} ${SCENES[world]} ${aspect==='portrait'?'Compose deliberately for a tall portrait frame with a central visual path and vertically layered scenery; keep important subjects in the middle of the frame.':'Compose a panoramic landscape with a strong central focal point and layered scenery across the frame; keep important subjects inside the central 80% for 16:9 presentation.'} ${style?`Additional artistic direction: ${style}`:''}`;
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
let inFlight=false;

// Shared by the localhost server and the owner-private Sites Worker. Never returns the secret.
export async function handleArtworkRequest(request,env={},providerFetch=fetch) {
  const url=new URL(request.url);
  if(url.pathname==='/api/artwork/config'&&request.method==='GET')return json({configured:Boolean(env.OPENAI_API_KEY),model:IMAGE_MODEL,outputPrices:OUTPUT_PRICES,pricingChecked:'2026-10-11',pricingUrl:'https://developers.openai.com/api/docs/guides/image-generation#calculating-costs'});
  if(url.pathname!=='/api/artwork/generate')return json({error:'Not found'},404);
  if(request.method!=='POST')return json({error:'Use POST to generate artwork.'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'Generate artwork from this app’s preparation panel.'},403);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Expected a JSON request.'},415);
  if(!env.OPENAI_API_KEY)return json({error:'Connect an OpenAI API key on the server first. For localhost, set OPENAI_API_KEY in .env and restart npm run dev.'},503);
  let body;
  try{const text=await request.text();if(text.length>4000)return json({error:'Artwork request is too large.'},413);body=JSON.parse(text);}catch{return json({error:'Invalid artwork request.'},400);}
  if(!body||!Object.hasOwn(SCENES,body.world)||!['landscape','portrait'].includes(body.aspect)||!Object.hasOwn(OUTPUT_PRICES,body.quality)||typeof body.style!=='string'||body.style.length>600)return json({error:'Choose a valid world, aspect ratio, quality and style (up to 600 characters).'},400);
  if(body.costConfirmed!==true)return json({error:'Confirm the displayed API cost before generating artwork.'},400);
  if(inFlight)return json({error:'An image is already being prepared. Wait for it to finish.'},409);
  inFlight=true;
  try{
    const response=await providerFetch('https://api.openai.com/v1/images/generations',{
      method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},
      body:JSON.stringify({model:IMAGE_MODEL,prompt:artworkPrompt(body.world,body.aspect,body.style.trim()),size:body.aspect==='portrait'?'1024x1536':'1536x1024',quality:body.quality,n:1,output_format:'png'}),
      signal:AbortSignal.timeout(180_000),
    });
    if(!response.ok){
      const messages={401:'OpenAI rejected the API key. Check the server key and restart.',403:'Your OpenAI project cannot use this image model. Check image-model access and any organization verification requirements.',429:'OpenAI reported a rate limit or billing limit. Check your API billing and limits, then try again.'};
      return json({error:messages[response.status]||'OpenAI could not complete the image. No automatic retry was made; check your usage before trying again.'},response.status>=500?502:response.status);
    }
    const result=await response.json(),base64=result.data?.[0]?.b64_json;
    if(typeof base64!=='string'||!base64.length)return json({error:'OpenAI returned no usable image. Check API usage before retrying.'},502);
    return json({world:body.world,aspect:body.aspect,quality:body.quality,model:IMAGE_MODEL,dataURL:`data:image/png;base64,${base64}`,createdAt:new Date().toISOString(),usage:result.usage||null});
  }catch(error){return json({error:error.name==='TimeoutError'?'Image generation timed out. The request may still be billed; check OpenAI usage before retrying.':'The image service could not be reached. No automatic retry was made.'},502);}
  finally{inFlight=false;}
}
