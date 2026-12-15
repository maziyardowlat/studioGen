// Two windows on the playback clock. The first is the recording itself (its video, or a piano
// roll of what Basic Pitch heard when there is no picture). The second is the band the
// arrangement makes, on a dark stage: two guitarists, a bassist and a drummer, each moving to
// the parts they play, under lights that follow the drums and the size of each section.
const ROLL={before:2.5,after:5.5,bg:'#121613',grid:'#1b201b',line:'#2a3129',text:'#8e978a',
  tune:'#d6ed9b',left:'#86a08d',lead:'#d6ed9b',rhythm:'#c3cfb2',bass:'#93b2c8',drums:'#e6e1d2'};

// The pitch range to draw: almost all the notes (a stray detection far out does not squash the
// rest) with a little room, and at least two octaves.
export function rollRange(notes){
  if(!notes.length)return [48,84];
  const sorted=notes.map(n=>n.pitch).sort((a,b)=>a-b);
  const low=sorted[Math.floor((sorted.length-1)*.01)],high=sorted[Math.ceil((sorted.length-1)*.99)];
  let lo=Math.max(21,low-2),hi=Math.min(108,high+2);
  while(hi-lo<24){if(lo>21)lo--;if(hi<108)hi++;if(lo===21 && hi===108)break}
  return [lo,hi];
}

// The band's parts, indexed for quick lookup by time.
export function prepareStage(show,sections=[]){
  const times=list=>list.map(e=>e.time);
  const drums={};
  for(const voice of ['kick','snare','hat','ride','crash'])drums[voice]=show.drums.filter(d=>d.voice===voice).map(d=>d.time);
  return {
    rhythm:show.rhythm.map(r=>({time:r.time,end:r.time+r.duration,open:r.mute<.5,up:r.up,root:r.pitches[0]})),
    lead:show.lead.map(n=>({time:n.time,end:n.time+n.duration,pitch:n.pitch,vibrato:n.vibrato||0})),
    bass:show.bass.map(n=>({time:n.time,end:n.time+n.duration,pitch:n.pitch})),
    drums,sections,starts:{rhythm:times(show.rhythm),lead:times(show.lead),bass:times(show.bass)}
  };
}
// The last index whose time is at or before t, or -1.
function stageFind(times,t){
  let lo=0,hi=times.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid+1;else hi=mid}
  return lo-1;
}
// What each player is doing at time t: how long since their last stroke or hit and until the
// next, what they are holding, and how loud the section is.
export function stageAt(stage,t){
  const hit=times=>{const i=stageFind(times,t);return {since:i<0?Infinity:t-times[i],until:i+1<times.length?times[i+1]-t:Infinity}};
  const part=(list,starts)=>{
    const i=stageFind(starts,t),e=list[i];
    return e?{...e,since:t-e.time,until:i+1<list.length?list[i+1].time-t:Infinity,sounding:t<e.end}:{since:Infinity,until:starts.length?starts[0]-t:Infinity,sounding:false};
  };
  const drums={};
  for(const voice in stage.drums)drums[voice]=hit(stage.drums[voice]);
  const section=stage.sections.findLast?.(s=>s.start<=t+.01)??[...stage.sections].reverse().find(s=>s.start<=t+.01);
  return {rhythm:part(stage.rhythm,stage.starts.rhythm),lead:part(stage.lead,stage.starts.lead),bass:part(stage.bass,stage.starts.bass),
    drums,intensity:section?.intensity??3};
}

function rollCanvas(canvas){
  const box=canvas.getBoundingClientRect(),scale=devicePixelRatio||1;
  const w=Math.max(1,Math.round(box.width*scale)),h=Math.max(1,Math.round(box.height*scale));
  if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h}
  const g=canvas.getContext('2d');
  g.setTransform(scale,0,0,scale,0,0);
  g.fillStyle=ROLL.bg;g.fillRect(0,0,box.width,box.height);
  return [g,box.width,box.height];
}
function rollBar(g,x,y,w,h,r){
  r=Math.min(r,w/2,h/2);
  g.beginPath();g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h);g.fill();
}
// How bright a note is: dim once played, full while sounding, with a short flash on the attack.
function rollGlow(item,t){
  if(t<item.start)return .62;
  if(t>=item.end)return .3;
  return .8+.2*Math.exp(-(t-item.start)/.12);
}

function stageRGBA(hex,alpha){
  const n=parseInt(hex.slice(1),16);
  return 'rgba('+(n>>16)+','+(n>>8&255)+','+(n&255)+','+alpha+')';
}
// A shape drawn twice: first with the coloured light behind it, then solid on top, so the
// light shows only around the outline of the whole figure, never between its parts.
function stageBacklit(g,colour,rim,draw){
  g.save();g.shadowColor=colour;g.shadowBlur=5+20*rim;draw(true);g.restore();
  g.save();draw(false);g.restore();
}
function stageLimb(g,x1,y1,x2,y2,x3,y3,width){
  g.lineWidth=width;g.lineCap='round';g.lineJoin='round';
  g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.lineTo(x3,y3);g.stroke();
}
// One player in silhouette: boots, legs apart, a tapered body, long hair, and a guitar or bass
// slung low with the picking hand at the strings and the fretting hand along the neck. strum
// moves the picking hand (-1 above the strings, 1 below), fret runs 0 (by the headstock) to 1
// (by the body), nod tips the head and hair forward, rim is how bright the light behind is.
function stagePlayer(g,x,base,size,{strum=0,fret=.5,nod=0,rim=.2,colour='#efe6cc',bass=false}){
  const ink='#050605',wood='#0d100d',u=size;
  const hip=base-u*.47,shoulder=base-u*.79,lean=u*.012*nod;
  const hx=x+u*.01+u*.03*nod,hy=base-u*.88+u*.03*nod;
  const bodyX=x+u*.035,bodyY=base-u*.46,angle=.38,dx=-Math.cos(angle),dy=-Math.sin(angle),neck=u*(bass?.47:.38);
  const along=neck*(.93-.6*Math.min(1,Math.max(0,fret))),fx=bodyX+dx*along,fy=bodyY+dy*along;
  const pickX=bodyX+u*.035,pickY=bodyY-u*.01+strum*u*.045;
  stageBacklit(g,colour,rim,glow=>{
    g.fillStyle=ink;g.strokeStyle=ink;
    // Legs in a wide stance, and boots.
    stageLimb(g,x-u*.04,hip,x-u*.085,base-u*.22,x-u*.115,base-u*.02,u*.058);
    stageLimb(g,x+u*.04,hip,x+u*.09,base-u*.22,x+u*.125,base-u*.02,u*.058);
    for(const [fx2,dir] of [[x-u*.115,-1],[x+u*.125,1]]){g.beginPath();g.ellipse(fx2+dir*u*.02,base-u*.012,u*.045,u*.02,0,0,Math.PI*2);g.fill()}
    // Body: narrow at the waist, broad at the shoulders.
    g.beginPath();
    g.moveTo(x-u*.07,hip);g.lineTo(x+u*.07,hip);
    g.quadraticCurveTo(x+u*.09+lean,hip-u*.18,x+u*.115+lean,shoulder+u*.02);
    g.quadraticCurveTo(x+lean,shoulder-u*.035,x-u*.115+lean,shoulder+u*.02);
    g.quadraticCurveTo(x-u*.09+lean,hip-u*.18,x-u*.07,hip);
    g.fill();
    // Neck, head and long hair falling past the shoulders, swinging forward with a nod.
    stageLimb(g,x+lean,shoulder,x+lean,shoulder,hx,hy+u*.04,u*.045);
    g.beginPath();g.ellipse(hx,hy,u*.05,u*.06,.15*nod,0,Math.PI*2);g.fill();
    const swing=u*.05*nod;
    g.beginPath();
    g.moveTo(hx-u*.05,hy-u*.02);
    g.quadraticCurveTo(hx-u*.085,hy+u*.08,hx-u*.08+swing*.6,shoulder+u*.1);
    g.lineTo(hx-u*.02+swing,shoulder+u*.075+u*.02*nod);
    g.lineTo(hx+u*.04+swing*1.2,shoulder+u*.09+u*.03*nod);
    g.quadraticCurveTo(hx+u*.075,hy+u*.06,hx+u*.05,hy-u*.02);
    g.quadraticCurveTo(hx,hy-u*.09,hx-u*.05,hy-u*.02);
    g.fill();
    // The instrument: a double-cut body and a long neck, a shade lighter than the player.
    if(!glow)g.fillStyle=g.strokeStyle=wood;
    g.save();g.translate(bodyX,bodyY);g.rotate(angle);
    const bw=u*(bass?.13:.115);
    g.beginPath();g.ellipse(bw*.15,0,bw,bw*.68,0,0,Math.PI*2);g.fill();
    g.beginPath();g.ellipse(-bw*.6,0,bw*.62,bw*.5,0,0,Math.PI*2);g.fill();
    g.fillRect(-bw*.2-neck,-u*.015,neck,u*.03);
    g.beginPath();g.moveTo(-neck-bw*.2,-u*.02);g.lineTo(-neck-bw*.2-u*.075,-u*.028);g.lineTo(-neck-bw*.2-u*.075,u*.014);g.lineTo(-neck-bw*.2,u*.016);g.closePath();g.fill();
    if(!glow && rim>.3){g.globalAlpha=Math.min(.5,(rim-.3)*.8);g.fillStyle=colour;g.fillRect(-bw*.2-neck,-u*.002,neck+bw*.6,Math.max(.6,u*.003));g.globalAlpha=1}
    g.restore();
    // Arms: the picking arm over the body, the fretting arm reaching along the neck.
    g.strokeStyle=ink;
    stageLimb(g,x+u*.1+lean,shoulder+u*.03,x+u*.155,shoulder+u*.19,pickX,pickY,u*.046);
    stageLimb(g,x-u*.1+lean,shoulder+u*.03,(x-u*.1+fx)/2-u*.015,(shoulder+fy)/2+u*.1,fx,fy,u*.042);
    g.fillStyle=ink;g.beginPath();g.arc(fx,fy,u*.026,0,Math.PI*2);g.arc(pickX,pickY,u*.024,0,Math.PI*2);g.fill();
  });
}

export function createRolls(pianoCanvas,bandCanvas){
  let tune=[],left=[],range=[48,84],stage=null,sections=[];
  const span=ROLL.before+ROLL.after;
  function playhead(g,x,h){
    g.globalAlpha=.85;g.fillStyle=ROLL.tune;g.fillRect(Math.round(x),0,1.5,h);g.globalAlpha=1;
  }
  function drawPiano(t){
    const [g,w,h]=rollCanvas(pianoCanvas),keys=34,x0=keys+6,pad=6;
    const [lo,hi]=range,row=(h-2*pad)/(hi-lo+1);
    const x=time=>x0+(time-(t-ROLL.before))/span*(w-x0),y=p=>pad+(hi-p)*row;
    const black=p=>[1,3,6,8,10].includes(p%12);
    // Rows: black-key rows a shade darker, a line at each C.
    for(let p=lo;p<=hi;p++){
      if(black(p)){g.fillStyle=ROLL.grid;g.fillRect(x0,y(p),w-x0,row)}
      if(p%12===0){g.fillStyle=ROLL.line;g.fillRect(x0,y(p)+row-.5,w-x0,.5)}
    }
    for(const s of sections){const sx=x(s.start);if(sx>x0 && sx<w){g.fillStyle=ROLL.line;g.fillRect(sx,0,1,h)}}
    const sounding=new Map();
    for(const [list,colour] of [[left,ROLL.left],[tune,ROLL.tune]])for(const n of list){
      const end=n.time+n.duration;
      if(end<t-ROLL.before || n.time>t+ROLL.after || n.pitch<lo || n.pitch>hi)continue;
      const glow=rollGlow({start:n.time,end},t);
      if(t>=n.time && t<end)sounding.set(n.pitch,colour);
      g.globalAlpha=glow*(.45+.55*n.level);g.fillStyle=colour;
      if(glow>.75){g.shadowColor=colour;g.shadowBlur=10}
      rollBar(g,Math.max(x0,x(n.time)),y(n.pitch)+.5,Math.max(2,x(end)-Math.max(x0,x(n.time))),Math.max(2,row-1),2);
      g.shadowBlur=0;
    }
    g.globalAlpha=1;
    // The keyboard: white keys, short black keys, a line between neighbouring white keys, and
    // the keys sounding now lit.
    g.fillStyle='#cdd1c4';g.fillRect(0,pad,keys,(hi-lo+1)*row);
    for(let p=lo;p<=hi;p++){
      const lit=sounding.get(p);
      if(!black(p)){
        if(lit){g.fillStyle=lit;g.fillRect(0,y(p),keys,row)}
        if([0,5].includes(p%12)){g.fillStyle='#8f968a';g.fillRect(0,y(p)+row-.5,keys,.5)}
      }
    }
    for(let p=lo;p<=hi;p++)if(black(p)){g.fillStyle=sounding.get(p)||'#262b25';g.fillRect(0,y(p)+.5,keys*.6,Math.max(1,row-1))}
    for(let p=lo;p<=hi;p++)if(p%12===0 && row>=4.5){g.fillStyle='#5b6257';g.font='8px ui-monospace,monospace';g.fillText('C'+(p/12-1),keys-15,y(p)+row-1)}
    g.fillStyle=ROLL.line;g.fillRect(keys,pad,1,(hi-lo+1)*row);
    playhead(g,x(t),h);
  }
  // The stage, drawn in proportion to the window. Players are silhouettes lit from behind; the
  // rim light comes up while they play. Beams brighten with the kick, snare and crash, and the
  // whole rig gets brighter as the sections build.
  function drawStage(t){
    const [g,W,H]=rollCanvas(bandCanvas),s=stageAt(stage,t);
    const pulse=(since,decay)=>since===Infinity?0:Math.exp(-Math.max(0,since)/decay);
    const kick=pulse(s.drums.kick.since,.16),snare=pulse(s.drums.snare.since,.14),crash=pulse(s.drums.crash.since,.55);
    const level=.3+.14*s.intensity,back=H*.72,front=H;
    const leadLight=s.lead.sounding?1:s.lead.end?pulse(t-s.lead.end,.7):0;
    // Back wall and truss.
    let fill=g.createLinearGradient(0,0,0,H);
    fill.addColorStop(0,'#080a08');fill.addColorStop(.7,'#121612');fill.addColorStop(1,'#0b0d0b');
    g.fillStyle=fill;g.fillRect(0,0,W,H);
    g.fillStyle='#1a1f1a';g.fillRect(W*.03,H*.05,W*.94,H*.016);
    const lamps=[[.1,'#d6ed9b'],[.3,'#efe6cc'],[.5,'#d6ed9b'],[.7,'#efe6cc'],[.9,'#a9c7da']];
    g.globalCompositeOperation='lighter';
    lamps.forEach(([at,colour],i)=>{
      const x=W*at,y=H*.066,aim=x+W*.05*Math.sin(t*.3+i*1.9),spread=W*(.05+.02*crash);
      const strength=Math.min(.42,(.035+.06*level)*(1+(i%2?1.3*snare:1.6*kick)+2.2*crash));
      const beam=g.createLinearGradient(0,y,0,back+H*.12);
      beam.addColorStop(0,stageRGBA(colour,strength));beam.addColorStop(1,stageRGBA(colour,0));
      g.fillStyle=beam;g.beginPath();g.moveTo(x-2,y);g.lineTo(x+2,y);g.lineTo(aim+spread,back+H*.12);g.lineTo(aim-spread,back+H*.12);g.closePath();g.fill();
      g.fillStyle=stageRGBA(colour,.35+.6*Math.min(1,strength*3));g.fillRect(x-W*.012,H*.06,W*.024,H*.014);
    });
    // The lead's spotlight, straight down from above.
    if(leadLight>.01){
      const x=W*.36,cone=g.createLinearGradient(0,0,0,H*.95);
      cone.addColorStop(0,stageRGBA('#f4f1e2',.16*leadLight));cone.addColorStop(1,stageRGBA('#f4f1e2',.02*leadLight));
      g.fillStyle=cone;g.beginPath();g.moveTo(x-W*.01,0);g.lineTo(x+W*.01,0);g.lineTo(x+W*.09,H*.95);g.lineTo(x-W*.09,H*.95);g.closePath();g.fill();
    }
    g.globalCompositeOperation='source-over';
    // Amps: a stack behind the rhythm guitarist, a cab behind the bassist.
    const amp=(x,y,w,h)=>{
      g.fillStyle='#0f120f';g.fillRect(x,y,w,h);
      g.strokeStyle='#1f251f';g.lineWidth=1;g.strokeRect(x+.5,y+.5,w-1,h-1);
      g.fillStyle='#151915';for(let k=1;k<6;k++)g.fillRect(x+3,y+h*k/6,w-6,.6);
    };
    amp(W*.015,H*.38,W*.1,H*.17);amp(W*.015,H*.55,W*.1,H*.17);
    g.fillStyle='#121512';g.fillRect(W*.015,H*.33,W*.1,H*.05);
    g.fillStyle=stageRGBA('#d6ed9b',.5+.5*kick);g.fillRect(W*.1,H*.35,2,2);
    amp(W*.885,H*.44,W*.1,H*.28);
    // Stage floor.
    fill=g.createLinearGradient(0,back,0,front);
    fill.addColorStop(0,'#171c17');fill.addColorStop(1,'#0a0c0a');
    g.fillStyle=fill;g.fillRect(0,back,W,front-back);
    g.fillStyle='#262c25';g.fillRect(0,back,W,1);
    // The drummer, then the kit in front.
    const dx=W*.6,riser=H*.7;
    g.fillStyle='#141814';g.fillRect(W*.47,riser,W*.26,H*.05);
    const ink='#050605';
    const stick=(voices,rest)=>{
      let best={since:Infinity,until:Infinity},target=rest;
      for(const [voice,at] of voices){const v=s.drums[voice];if(v && v.since<best.since){best={since:v.since,until:best.until};target=at}if(v)best.until=Math.min(best.until,v.until)}
      const idle=best.since>1.5 && best.until>1.5;
      const lift=idle?.25:Math.min(1-Math.exp(-best.since/.07),Math.min(1,best.until/.1));
      return {x:target[0],y:target[1]-lift*H*.08,lift};
    };
    const hat=[dx+W*.075,H*.56],crashAt=[dx+W*.095,H*.42],ride=[dx-W*.1,H*.46],snareAt=[dx+W*.03,H*.6];
    const right=stick([['hat',hat],['crash',crashAt],['ride',ride]],hat),left=stick([['snare',snareAt]],snareAt);
    const bob=H*.012*snare,du=H*.5,dhx=dx+du*.012*Math.max(snare,kick),dhy=H*.4+bob;
    stageBacklit(g,'#efe6cc',.35+.6*Math.max(snare,kick)*level/1,glow=>{
      g.fillStyle=ink;g.strokeStyle=ink;
      // Body, seated, shoulders wide.
      g.beginPath();g.moveTo(dx-du*.08,H*.66);g.lineTo(dx+du*.08,H*.66);
      g.quadraticCurveTo(dx+du*.1,H*.56+bob,dx+du*.13,H*.48+bob);g.quadraticCurveTo(dx,H*.455+bob,dx-du*.13,H*.48+bob);
      g.quadraticCurveTo(dx-du*.1,H*.56+bob,dx-du*.08,H*.66);g.fill();
      stageLimb(g,dx,H*.47+bob,dx,H*.47+bob,dhx,dhy+du*.04,du*.05);
      g.beginPath();g.ellipse(dhx,dhy,du*.055,du*.065,0,0,Math.PI*2);g.fill();
      g.beginPath();g.moveTo(dhx-du*.055,dhy-du*.02);g.quadraticCurveTo(dhx-du*.09,dhy+du*.08,dhx-du*.07,H*.5+bob);
      g.lineTo(dhx+du*.07,H*.5+bob);g.quadraticCurveTo(dhx+du*.09,dhy+du*.08,dhx+du*.055,dhy-du*.02);
      g.quadraticCurveTo(dhx,dhy-du*.1,dhx-du*.055,dhy-du*.02);g.fill();
      for(const [side,hand] of [[1,right],[-1,left]]){
        const sx=dx+side*du*.11,sy=H*.49+bob,ex=(sx+hand.x)/2+side*du*.05,ey=Math.max(sy,hand.y)+du*.06;
        g.strokeStyle=ink;stageLimb(g,sx,sy,ex,ey,hand.x,hand.y,du*.045);
        if(!glow)g.strokeStyle='#2c3129';
        g.lineWidth=Math.max(1,du*.01);g.beginPath();g.moveTo(hand.x,hand.y);g.lineTo(hand.x+side*W*.025,hand.y-H*.035*(1-hand.lift)+H*.012);g.stroke();
      }
    });
    g.shadowBlur=0;
    const cymbal=([x,y],v,r)=>{
      const hitNow=v?pulse(v.since,.35):0,tilt=v && v.since<1.5?Math.sin(v.since*28)*Math.exp(-v.since/.4)*.18:0;
      g.save();g.translate(x,y);g.rotate(-.08+tilt);
      g.fillStyle=stageRGBA('#cfc596',.28+.6*hitNow);g.shadowColor='#efe6cc';g.shadowBlur=14*hitNow;
      g.beginPath();g.ellipse(0,0,r,r*.16,0,0,Math.PI*2);g.fill();g.restore();g.shadowBlur=0;
      g.fillStyle='#1c201c';g.fillRect(x-.75,y,1.5,riser-y);
    };
    cymbal(crashAt,s.drums.crash,W*.04);cymbal(ride,s.drums.ride,W*.045);cymbal(hat,s.drums.hat,W*.028);
    const kickR=H*.085*(1+.03*kick);
    g.fillStyle='#131713';g.beginPath();g.arc(dx,riser-H*.075,kickR,0,Math.PI*2);g.fill();
    g.strokeStyle=stageRGBA('#d6ed9b',.18+.7*kick*level);g.lineWidth=2;g.shadowColor='#d6ed9b';g.shadowBlur=16*kick;
    g.beginPath();g.arc(dx,riser-H*.075,kickR-2,0,Math.PI*2);g.stroke();g.shadowBlur=0;
    g.fillStyle='#181c18';
    for(const [x,y,r] of [[dx-W*.035,H*.55,W*.025],[dx+W*.035,H*.55,W*.025],[snareAt[0],snareAt[1],W*.028]]){g.beginPath();g.ellipse(x,y,r,r*.3,0,0,Math.PI*2);g.fill()}
    g.fillStyle=stageRGBA('#efe6cc',.1+.5*snare);g.beginPath();g.ellipse(snareAt[0],snareAt[1]-1,W*.028,W*.028*.3,0,0,Math.PI*2);g.fill();
    // Guitarists and bassist.
    const r=s.rhythm,rPlaying=r.sounding || r.since<.6;
    const rDir=r.up?-1:1,travel=Math.min(1,r.since/.04),back2=Math.max(0,1-r.until/.06);
    const rStrum=rPlaying?(rDir*(2*travel-1))*(1-back2)-back2:0;
    stagePlayer(g,W*.15,H*.92,H*.5,{strum:rStrum,fret:r.root?(r.root-36)/16:.2,
      nod:(r.open && r.since<1?pulse(r.since,.25):0)*.8+(s.intensity>=4?.4*kick:0),rim:rPlaying?.35+.65*pulse(r.since,.15):.1,colour:'#efe6cc'});
    const b=s.bass,bPlaying=b.sounding || b.since<.6;
    stagePlayer(g,W*.83,H*.92,H*.52,{strum:bPlaying?.6*pulse(b.since,.08):0,fret:b.pitch?(b.pitch-24)/22:.3,
      nod:s.intensity>=4?.5*kick:.2*kick,rim:bPlaying?.3+.5*pulse(b.since,.18):.1,colour:'#a9c7da',bass:true});
    const l=s.lead,vib=l.sounding && l.since>.28?Math.sin(t*2*Math.PI*5.2)*.012*Math.min(1,l.vibrato*6):0;
    stagePlayer(g,W*.36,H*.96,H*.55,{strum:l.sounding?(Math.round(l.time*50)%2?1:-1)*pulse(l.since,.07):0,
      fret:l.pitch?Math.min(1,Math.max(0,(l.pitch-52)/34))+vib:.5,nod:s.intensity>=4?.3*kick:0,rim:.25+.75*leadLight,colour:'#d6ed9b'});
    // A soft vignette keeps the eye in the middle.
    const vignette=g.createRadialGradient(W/2,H*.55,H*.3,W/2,H*.55,W*.75);
    vignette.addColorStop(0,'rgba(0,0,0,0)');vignette.addColorStop(1,'rgba(0,0,0,.55)');
    g.fillStyle=vignette;g.fillRect(0,0,W,H);
  }
  return {
    piano(melody,accompaniment,parts=[]){tune=melody;left=accompaniment;range=rollRange([...melody,...accompaniment]);sections=parts.slice(1)},
    band(show,parts=[]){stage=show?prepareStage(show,parts):null},
    draw(t){
      if(pianoCanvas.offsetParent)drawPiano(t);
      if(stage && bandCanvas.offsetParent)drawStage(t);
    }
  };
}
