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
// A keepsake for the living sky: one picture of the same evening scene, with weather chosen by
// how the session was played. The browser sends five words from these lists and nothing else,
// so the prompt is assembled entirely from fixed phrases.
const SKY_SCENE = 'A wide evening sky above three ranges of layered hills receding into haze, a low sun setting to the right of centre, dark pines along the nearest ridge. The sky fills the upper two thirds of the picture.';
export const SESSION_WORDS = {
  tone: { clean: 'A clear, luminous sky with the first stars coming out and a few thin high clouds.', crunchy: 'A gathering storm: heavy clouds lit from beneath, with breaks of warm light between them.', heavy: 'A towering thunderstorm with near-black clouds, forked lightning and driving rain.' },
  loudness: { soft: 'Muted, gentle tones and low contrast.', moderate: 'Balanced contrast and a settled light.', loud: 'Dramatic lighting and strong contrast.' },
  pace: { slow: 'Still air, with long, soft, horizontal brushstrokes.', steady: 'Clouds drifting evenly, with measured, rhythmic brushstrokes.', fast: 'Wind-torn, fast-moving clouds painted with quick, energetic brushstrokes.' },
  motion: { still: 'The air is steady.', swaying: 'Ribbons of green and violet aurora ripple across the upper sky.' },
  register: { low: 'Visual weight sits near the horizon, in warm, earthy colours.', middle: 'Visual weight is spread evenly through the sky.', high: 'The light gathers high in the sky, in cool, bright colours.' },
};
// Sky pictures come in two qualities: medium for the single keepsake, and low for repainting as
// the player goes, where arriving quickly matters more than finish. Low is the docs' listed
// historical figure for this model at 1536 × 1024; treat both as estimates, not a billing cap.
export const SESSION_PRICES = { low: .005, medium: .041 };
const validProfile = profile => Boolean(profile) && typeof profile === 'object' && Object.entries(SESSION_WORDS).every(([key, words]) => typeof profile[key] === 'string' && Object.hasOwn(words, profile[key]));
export function sessionPrompt(profile) {
  if (!validProfile(profile)) throw new Error('Unknown session profile');
  return `${COMMON_STYLE} ${SKY_SCENE} ${Object.entries(SESSION_WORDS).map(([key, words]) => words[profile[key]]).join(' ')} Compose a panoramic landscape and keep important subjects inside the central 80% of the frame.`;
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
let inFlight=false;

// Shared by the localhost server and the owner-private Sites Worker. Never returns the secret.
export async function handleArtworkRequest(request,env={},providerFetch=fetch) {
  const url=new URL(request.url);
  if(url.pathname==='/api/artwork/config'&&request.method==='GET')return json({configured:Boolean(env.OPENAI_API_KEY),model:IMAGE_MODEL,outputPrices:OUTPUT_PRICES,sessionPrices:SESSION_PRICES,pricingChecked:'2026-10-11',pricingUrl:'https://developers.openai.com/api/docs/guides/image-generation#calculating-costs'});
  const session=url.pathname==='/api/artwork/session';
  if(!session&&url.pathname!=='/api/artwork/generate')return json({error:'Not found'},404);
  if(request.method!=='POST')return json({error:'Use POST to generate artwork.'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'Generate artwork from inside this app.'},403);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Expected a JSON request.'},415);
  if(!env.OPENAI_API_KEY)return json({error:'Connect an OpenAI API key on the server first. For localhost, set OPENAI_API_KEY in .env and restart npm run dev.'},503);
  let body;
  try{const text=await request.text();if(text.length>4000)return json({error:'Artwork request is too large.'},413);body=JSON.parse(text);}catch{return json({error:'Invalid artwork request.'},400);}
  if(session&&!validProfile(body?.profile))return json({error:'Send a session profile made of the known words for tone, loudness, pace, motion and register.'},400);
  if(session&&body.quality!==undefined&&(typeof body.quality!=='string'||!Object.hasOwn(SESSION_PRICES,body.quality)))return json({error:'A sky picture is painted at low or medium quality.'},400);
  if(!session&&(!body||!Object.hasOwn(SCENES,body.world)||!['landscape','portrait'].includes(body.aspect)||!Object.hasOwn(OUTPUT_PRICES,body.quality)||typeof body.style!=='string'||body.style.length>600))return json({error:'Choose a valid world, aspect ratio, quality and style (up to 600 characters).'},400);
  if(body.costConfirmed!==true)return json({error:'Confirm the displayed API cost before generating artwork.'},400);
  if(inFlight)return json({error:'An image is already being prepared. Wait for it to finish.'},409);
  inFlight=true;
  // A sky picture is always one landscape image, at medium quality unless low was asked for.
  const job=session?{prompt:sessionPrompt(body.profile),aspect:'landscape',quality:body.quality||'medium'}:{prompt:artworkPrompt(body.world,body.aspect,body.style.trim()),aspect:body.aspect,quality:body.quality};
  try{
    const response=await providerFetch('https://api.openai.com/v1/images/generations',{
      method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},
      body:JSON.stringify({model:IMAGE_MODEL,prompt:job.prompt,size:job.aspect==='portrait'?'1024x1536':'1536x1024',quality:job.quality,n:1,output_format:'png'}),
      signal:AbortSignal.timeout(180_000),
    });
    if(!response.ok){
      const messages={401:'OpenAI rejected the API key. Check the server key and restart.',403:'Your OpenAI project cannot use this image model. Check image-model access and any organization verification requirements.',429:'OpenAI reported a rate limit or billing limit. Check your API billing and limits, then try again.'};
      return json({error:messages[response.status]||'OpenAI could not complete the image. No automatic retry was made; check your usage before trying again.'},response.status>=500?502:response.status);
    }
    const result=await response.json(),base64=result.data?.[0]?.b64_json;
    if(typeof base64!=='string'||!base64.length)return json({error:'OpenAI returned no usable image. Check API usage before retrying.'},502);
    return json({...(session?{profile:body.profile}:{world:body.world}),aspect:job.aspect,quality:job.quality,model:IMAGE_MODEL,dataURL:`data:image/png;base64,${base64}`,createdAt:new Date().toISOString(),usage:result.usage||null});
  }catch(error){return json({error:error.name==='TimeoutError'?'Image generation timed out. The request may still be billed; check OpenAI usage before retrying.':'The image service could not be reached. No automatic retry was made.'},502);}
  finally{inFlight=false;}
}
