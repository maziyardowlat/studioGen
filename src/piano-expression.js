// Ease into cadences without accumulating drift between the score and the audio.
export function pianoPerformance(notes,piece,amount){
  const beat=60/piece.bpm,bar=beat*Number(piece.meter[0]),end=bar*piece.bars;
  const next=new Map(),result=[];
  for(const n of [...notes].sort((a,b)=>b.time-a.time)){
    const phase=n.time/bar,position=phase/piece.bars;
    const delay=.07*Math.sin(Math.PI*phase/2)+.018*Math.sin(Math.PI*phase*2)
      +.13*Math.max(0,1-(end-n.time)/bar)**2;
    const time=Math.max(0,n.time+amount*(delay+Math.max(0,n.pitch-36)*.0004));
    const pedal=Math.min(.32,Math.max(0,bar-n.time%bar-n.duration));
    const duration=Math.min(Math.max(.04,(next.get(n.pitch)??Infinity)-time-.015),n.duration+amount*pedal);
    next.set(n.pitch,time);
    const arc=.13*Math.sin(Math.PI*position)+.09*Math.sin(Math.PI*phase/2);
    const accent=.06*Math.cos(2*Math.PI*n.time/beat);
    const level=Math.min(1,n.level*(1+amount*(arc+accent-(n.pitch<58?.17:0))));
    result.push({...n,time,duration,level});
  }
  return result.reverse();
}

// Short stereo reflections and a diffuse tail, rendered once per playback setting.
export function roomSound(mono,rate,room){
  if(room==='Studio')return [mono];
  const hall=room==='Concert hall';
  return [0,1].map(channel=>{
    const out=mono.slice();
    for(const ms of [23,37,53,71]){
      const delay=Math.round((ms+channel*3)*(hall?1.6:.8)*rate/1000);
      const echo=new Float32Array(delay);
      for(let i=0;i<out.length;i++){
        const j=i%delay;
        out[i]+=echo[j]*(hall?.105:.065);
        echo[j]=mono[i]+echo[j]*(hall?.63:.38);
      }
    }
    for(let i=0;i<out.length;i++)out[i]=Math.max(-.99,Math.min(.99,out[i]*.84));
    return out;
  });
}
