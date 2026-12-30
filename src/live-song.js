// Afterglow. Positions and durations are in quarter notes.
export const beat = .6;
export const sections = ['Intro', 'Clap along', 'Chorus', 'Echo', 'Finale'];
export const cues = [
  [0, 'Listen in', 'Keys enter'],
  [4, 'Follow the waves', 'Bass joins'],
  [8, 'Follow the pulse', 'Drums enter'],
  [12, 'Get ready', 'Clap on 2 & 4'],
  [16, 'Clap along · 2 & 4', 'Clap!'],
  [28, 'Chorus in', '4'],
  [32, 'Chorus · Guitar lead', 'Sway left'],
  [44, 'Get ready', 'Copy the rhythm'],
  [48, 'Call · Watch the beat', 'Band plays'],
  [52, 'Your turn · 1, 2, 4', 'Clap!'],
  [56, 'Call · Watch the beat', 'Band plays'],
  [60, 'Your turn · 1, 2, 4', 'Clap!'],
  [64, 'Finale · All together', 'Clap every beat'],
  [76, 'Last chord', 'Let it ring']
];

export const tracks = [[], [], [], []];
const chords = [[50,57,62,66,69],[45,52,61,64,69],[47,54,62,66,69],[43,50,59,62,69]];
const melody = [74,76,78,81, 76,73,69,76, 78,76,74,71, 69,71,74,76];
for(let bar=0;bar<20;bar++){
  const t=bar*4, index=bar===19?0:bar%4, chord=chords[index];
  const echo=bar>=12 && bar<16, answer=echo && bar%2;
  const hit=(i,offset,n,len,amp=1)=>tracks[i].push({at:t+offset,n,len,amp});
  if(bar===19){
    chord.forEach(n=>hit(0,0,n,3.95,.7));
    hit(1,0,38,3.8);hit(2,0,74,3.9);hit(3,0,0,1);
    break;
  }
  if(answer) continue;
  if(echo){
    for(const k of [0,1,3]){hit(3,k,1,.4);hit(2,k,74+(k===3?4:0),.4)}
    continue;
  }
  [1,2,3,4,2,3,1,3].forEach((j,k)=>hit(0,k/2,chord[j],1.65,k%2?.56:.85));
  if(bar>=1) for(const k of [0,1.5,2,3.5])hit(1,k,chord[0]-12+(k===3.5?12:0),k%1?.45:1.35);
  if(bar>=2){
    for(const k of [0,1,2,3]){
      hit(3,k,k%2,.42);
      hit(3,k+.5,2,.18,.6);
    }
  }
  if(bar>=4){
    const sparse=bar<8;
    [0,.75,1.5,2.5].forEach((k,j)=>{
      if(!sparse || j%2===0)hit(2,k,melody[index*4+j]-(sparse?12:0),sparse?1.46:[.72,.71,.98,1.45][j]);
    });
  }
}

// Render separate mono stems so the same source clock drives all four layers.
export async function renderSong(){
  const rate=44100, ctx=new OfflineAudioContext(4,48*rate,rate);
  const mix=ctx.createChannelMerger(4);
  mix.connect(ctx.destination);
  const noise=ctx.createBuffer(1,rate,rate);
  const data=noise.getChannelData(0);
  for(let i=0;i<rate;i++) data[i]=2*Math.random()-1;
  tracks.forEach((notes,i)=>notes.forEach(({at,n,len,amp})=>{
    const t=at*beat,d=len*beat,hz=440*2**((n-69)/12);
    function voice(type,f,level,attack,decay){
      let src, out;
      if(type==='noise'){
        src=ctx.createBufferSource();src.buffer=noise;
        out=ctx.createBiquadFilter();out.type='highpass';out.frequency.value=f;
        src.connect(out);
      }else{
        src=out=ctx.createOscillator();src.type=type;src.frequency.setValueAtTime(f,t);
        if(i===3)src.frequency.exponentialRampToValueAtTime(48,t+.09);
      }
      const env=ctx.createGain(),g=env.gain;
      g.setValueAtTime(0,t);g.linearRampToValueAtTime(level*amp,t+attack);
      g.exponentialRampToValueAtTime(level*amp*decay,t+d*.86);
      g.exponentialRampToValueAtTime(.00001,t+d);
      out.connect(env);env.connect(mix,0,i);src.start(t);src.stop(t+d);
    }
    if(i===0){voice('sine',hz,.135,.008,.06);voice('sine',hz*3,.024,.003,.001)}
    if(i===1){voice('sine',hz,.23,.012,.52);voice('triangle',hz*2,.06,.01,.2)}
    if(i===2){
      voice('triangle',hz,.13,.006,.27);
      voice('sine',hz*2.003,.052,.003,.035);
      voice('sine',hz*.997,.053,.02,.5);
    }
    if(i===3){
      if(n===0)voice('sine',155,.32,.003,.012);
      else voice('noise',n===1?1200:7500,n===1?.22:.12,.002,.002);
    }
  }));
  return ctx.startRendering();
}
