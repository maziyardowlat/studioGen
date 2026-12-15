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
  for(const voice of ['kick','snare','hat','ride','crash','tom-high','tom-mid','tom-low'])drums[voice]=show.drums.filter(d=>d.voice===voice).map(d=>d.time);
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
// Cache the fixed outlines. All coordinates are in a 200-unit figure space.
const outlines=new Map();
function stagePlayer(g,x,base,size,role,pose,colour){
  const {strum,fret,nod,sway,rim}=pose,lead=role==='lead',bass=role==='bass';
  const ink='#090b0d',edge=stageRGBA(colour,.35+.38*rim);
  const shirt=lead?'#333b32':bass?'#253341':'#413239';
  const wide=lead?35:bass?22:29,hip=sway*3,shoulder=sway*6-4*nod;
  const drop=nod*5,neck=bass?91:76,angle=(lead?.51:bass?.34:.27)+sway*.048-nod*.09;
  const bx=6+hip,by=(lead?-99:bass?-92:-87)+drop;
  const point=(a,b)=>[bx+a*Math.cos(angle)-b*Math.sin(angle),by+a*Math.sin(angle)+b*Math.cos(angle)];
  const [fx,fy]=point(-neck+9+fret*(neck-38),1),[px,py]=point(1-strum*2,strum*(lead?6:bass?4:10));
  g.save();g.translate(x,base);g.scale(size/200,size/200);
  g.lineJoin=g.lineCap='round';
  function shape(d,fill,stroke,width=1){
    if(!outlines.has(d))outlines.set(d,new Path2D(d));
    const path=outlines.get(d);
    g.fillStyle=fill;g.fill(path);
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke(path)}
  }
  function segment(c,w,a,b,d,e){g.strokeStyle=c;stageLimb(g,a,b,a,b,d,e,w)}
  function oval(c,a,b,w,h){
    g.fillStyle=c;g.beginPath();g.ellipse(a,b,w,h,0,0,Math.PI*2);g.fill();
  }
  oval('#0009',0,0,wide+21,4);
  // The feet stay planted as weight shifts through the knees.
  for(const side of [-1,1]){
    const foot=side*wide,knee=foot*.72+hip-4*nod;
    for(const [c,width] of [[ink,20],['#202328',15]]){
      segment(c,width,hip+side*9,-91+drop,knee,-49+drop);
      segment(c,width-4,knee,-49+drop,foot,-10);
    }
    segment(edge,1.3,knee+side*7,-48,foot+side*6,-12);
    g.save();g.translate(foot,0);g.scale(side,1);
    shape('M-8 0 L-7 -13 L6 -13 Q7 -7 16 -6 L18 0Z',ink);
    segment(edge,1,-7,-1,17,-1);g.restore();
  }
  g.save();g.translate(hip,-93+drop);g.rotate((shoulder-hip)/65);
  g.shadowColor=colour;g.shadowBlur=3+rim*7;
  shape('M-18 8 L-22 -35 Q-35 -65 -12 -68 L12 -68 Q32 -66 22 -39 L18 8Z',shirt,edge);
  g.shadowBlur=0;
  shape('M-13 -67 L0 -54 L12 -67 L11 1 L-9 1Z',ink);
  shape('M-23 -54 L-12 -68 L-5 -34Z M22 -56 L12 -68 L6 -30Z',edge);
  segment(ink,6,17,-63,-12,-7);segment(edge,1,19,-63,-10,-7);
  g.translate(0,-82);g.rotate(-.14-.43*nod);
  oval(ink,0,12,7,10);
  shape('M-11 -6 Q-6 -18 9 -9 L10 6 L-4 15 L-10 12 L-10 7 L-14 5 L-11 1Z','#af8067',ink,2);
  segment(ink,3,-11,0,-4,1);
  if(lead){
    shape('M-13 1 Q-18 -18 0 -19 Q16 -19 16 -1 Q18 17 28 29 L14 23 L15 33 Q2 21 3 0 L-6 -6Z',ink,edge);
    segment('#be6047',4,-12,-5,13,-9);
  }else if(bass){
    shape('M-15 -3 Q-12 -23 6 -17 Q17 -14 13 3 L2 -4Z','#50617a',edge);
    shape('M-10 8 L4 5 L7 15 L-4 20Z',ink);
  }else{
    shape('M-14 -4 L-10 -15 L-6 -12 L1 -20 L5 -16 L14 -17 L12 -10 Q21 -4 9 12 L2 -4Z',ink,edge);
    segment(ink,4,-12,2,-4,3);
  }
  g.restore();
  function arm(side,ex,ey,tx,ty){
    const sx=shoulder+side*20,sy=-148+drop;
    segment(ink,17,sx,sy,ex,ey);segment(shirt,13,sx,sy,ex,ey);
    segment(ink,13,ex,ey,tx,ty);segment('#926851',9,ex,ey,tx,ty);
    segment(ink,12,tx+(ex-tx)*.23,ty+(ey-ty)*.23,tx,ty);
  }
  arm(-1,(fx+shoulder-20)/2-6,Math.max(fy+14,-94+drop),fx,fy);
  g.save();g.translate(bx,by);g.rotate(angle);
  shape(lead?'M-26 -19 L2 -13 L25 -22 L17 0 L26 21 L0 12 L-23 19 L-11 0Z':
    'M-28 -17 Q-10 -11 0 -17 C28 -30 33 26 6 20 Q-5 13 -21 15 Q-9 2 -28 -17Z',
    lead?'#a74232':bass?'#356075':'#b07b38',colour,1.5);
  shape('M-12 -9 Q-3 -4 9 -12 L6 11 L-12 7Z','#e2d4b4');
  g.fillStyle=ink;g.fillRect(-neck,-4,neck,8);g.fillRect(7,-7,4,14);
  g.translate(-neck,0);
  shape('M0 -4 L-17 -7 L-14 3 L0 4Z',ink,edge);
  for(let i=0;i<4;i++)oval(colour,-14+i*4,-6,1.2,1.7);
  g.fillStyle=edge;
  for(let i=6;i<neck-9;i+=6)g.fillRect(i,-3,1,6);
  g.fillStyle=colour;g.fillRect(0,-.6,neck+9,1.2);g.restore();
  arm(1,shoulder+33+strum*2,-117+drop+strum*4,px,py);
  for(const [a,b] of [[fx,fy],[px,py]]){
    oval(ink,a,b,7,7);oval('#d19c79',a,b,5.5,5);
    segment('#ffdbad',1.6,a-3,b-3,a+2,b-4);
  }
  g.restore();
}

// Approach the next fret before the attack. Derive motion from time so a seek
// and a continuous playback frame always give the same pose.
function playerPose(stage,role,event,t,beat){
  const i=stageFind(stage.starts[role],t),next=stage[role][i+1];
  const lead=role==='lead',bass=role==='bass';
  const position=e=>Math.max(0,Math.min(1,lead?(e.pitch-52)/34:bass?(e.pitch-24)/22:(e.root-36)/16));
  const ease=x=>x*x*(3-2*x);
  const approach=duration=>ease(Math.max(0,1-event.until/Math.min(duration,event.since+event.until)));
  const current=i<0?.4:position(event);
  const fret=next?current+(position(next)-current)*approach(.115):current;
  const direction=(e,index)=>lead||bass?(index%2?-1:1):e.up?-1:1;
  const age=event.since,wind=approach(.055);
  const stroke=age<.22?Math.sin(Math.PI*Math.min(1,age/.22)**.62):0;
  const strum=direction(event,i)*stroke*(1-wind)-(next?direction(next,i+1)*wind*(1-wind)*2:0);
  const accent=age<.45?Math.sin(Math.PI*age/.45)*Math.exp(-age*5):0;
  const sway=Math.sin(t*(bass?1.9:lead?2.5:2.2)+(lead?2:bass?4:0));
  const vibrato=lead&&event.sounding?Math.sin(t*32)*Math.min(.028,event.vibrato*.15)*Math.min(1,age*4):0;
  return {fret:fret+vibrato,strum,sway,nod:beat*(lead?.55:.85)+accent*.6,
    rim:.2+(event.sounding?.3:0)+.5*Math.exp(-age/.16)};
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
    // Toms: the high one by the hat, the middle one by the ride, the floor tom low beside it.
    const toms=[['tom-high',[dx+W*.035,H*.55],W*.025],['tom-mid',[dx-W*.035,H*.55],W*.025],['tom-low',[dx-W*.075,H*.63],W*.032]];
    const right=stick([['hat',hat],['crash',crashAt],['ride',ride],['tom-high',toms[0][1]]],hat);
    const left=stick([['snare',snareAt],['tom-mid',toms[1][1]],['tom-low',toms[2][1]]],snareAt);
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
    for(const [x,y,r] of [...toms.map(([,at,r])=>[...at,r]),[snareAt[0],snareAt[1],W*.028]]){g.beginPath();g.ellipse(x,y,r,r*.3,0,0,Math.PI*2);g.fill()}
    g.fillStyle=stageRGBA('#efe6cc',.1+.5*snare);g.beginPath();g.ellipse(snareAt[0],snareAt[1]-1,W*.028,W*.028*.3,0,0,Math.PI*2);g.fill();
    for(const [voice,[x,y],r] of toms){
      const hit=pulse(s.drums[voice]?.since??Infinity,.18);
      if(hit>.02){g.fillStyle=stageRGBA('#efe6cc',.5*hit);g.beginPath();g.ellipse(x,y-1,r,r*.3,0,0,Math.PI*2);g.fill()}
    }
    // Guitarists and bassist.
    const age=s.drums.kick.since;
    const beat=age<.46?Math.sin(Math.PI*age/.46)*level:0;
    for(const [role,x,y,size,colour] of [
      ['rhythm',.15,.92,.5,'#efe6cc'],['bass',.83,.92,.52,'#a9c7da'],['lead',.36,.96,.55,'#d6ed9b']
    ])stagePlayer(g,W*x,H*y,H*size,role,playerPose(stage,role,s[role],t,beat),colour);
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
