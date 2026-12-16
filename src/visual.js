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
  // The pulse the band moves to: the kick and snare, and the rhythm guitar where the drums rest,
  // never so fast that a run of kicks makes them twitch.
  const beats=[...drums.kick,...drums.snare].sort((a,b)=>a-b),pulse=[];
  const rests=times(show.rhythm).filter(t=>{const i=stageFind(beats,t);return !(t-beats[i]<1.2 || beats[i+1]-t<1.2)});
  for(const t of [...beats,...rests].sort((a,b)=>a-b))if(!(t-pulse.at(-1)<.34))pulse.push(t);
  // The big crashes, a few seconds apart at least: someone leaps and lands on each.
  const leaps=[],sized=t=>sections.findLast(s=>s.start<=t+.01)?.intensity??3;
  for(const time of drums.crash)if(sized(time)>=4 && !(time-leaps.at(-1)?.time<5))leaps.push({time,who:[['rhythm','bass'],['lead'],['rhythm','lead','bass']][leaps.length%3]});
  // Which piece each of the drummer's hands hits, in order.
  const hands={};
  for(const hand in STAGE_HANDS){
    const list=show.drums.filter(d=>STAGE_HANDS[hand].includes(d.voice)).sort((a,b)=>a.time-b.time).map(d=>({time:d.time,voice:d.voice}));
    hands[hand]={list,times:times(list)};
  }
  return {
    rhythm:show.rhythm.map(r=>({time:r.time,end:r.time+r.duration,open:r.mute<.5,up:r.up,root:r.pitches[0]})),
    lead:show.lead.map(n=>({time:n.time,end:n.time+n.duration,pitch:n.pitch,vibrato:n.vibrato||0})),
    bass:show.bass.map(n=>({time:n.time,end:n.time+n.duration,pitch:n.pitch})),
    drums,sections,pulse,leaps,hands,starts:{rhythm:times(show.rhythm),lead:times(show.lead),bass:times(show.bass)}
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
// ---- The band on stage ----
// Everything below is worked out from the playback time alone, so a seek and a continuous frame
// always give the same picture.
const STAGE_INK='#0b0c10';
const stageClamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const stageEase=x=>{x=stageClamp(x);return x*x*(3-2*x)};
const stageMix=(a,b,k)=>a+(b-a)*k;
// How far down the beat the band is: 1 right on each pulse, with a quick drop into it and a
// slower rise out of it. In a long gap everyone comes to rest between the two.
function stageDown(times,t){
  const i=stageFind(times,t),since=i<0?Infinity:t-times[i],until=i+1<times.length?times[i+1]-t:Infinity,gap=since+until;
  const rise=Math.min(.5,gap*.62),fall=Math.min(.24,gap*.38);
  return Math.max(since<rise?1-stageEase(since/rise):0,until<fall?1-stageEase(until/fall):0);
}
// Weight from one foot to the other, changing sides with each pulse.
function stageSide(times,t){
  const i=stageFind(times,t),sign=i%2?1:-1;
  if(i<0 || i+1>=times.length)return (i<0?-1:sign)*Math.cos(Math.min(1,i<0?0:(t-times[i])/.8)*Math.PI/2);
  return sign*Math.cos(Math.PI*stageClamp((t-times[i])/(times[i+1]-times[i])));
}
// A leap that lands on a big crash: how high, and how deep the knees bend before and after.
const LEAP=.56;
function stageLeap(stage,role,t){
  const i=stageFind(stage.leaps.map(l=>l.time),t),last=stage.leaps[i],next=stage.leaps[i+1];
  let air=0,crouch=0;
  if(next?.who.includes(role)){
    const left=next.time-t;
    if(left<LEAP){const u=1-left/LEAP;air=4*u*(1-u)}
    else if(left<LEAP+.24)crouch=Math.sin(Math.PI*(1-(left-LEAP)/.24));
  }
  if(last?.who.includes(role))crouch=Math.max(crouch,stageEase((t-last.time)/.05)*Math.exp(-Math.max(0,t-last.time-.05)/.14));
  return {air,crouch};
}
// Where the middle joint of an arm or leg goes, for bones of fixed length. The far end is pulled
// in if it is out of reach.
function stageJoint(ax,ay,bx,by,upper,lower,bend){
  let dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)||1;
  const reach=upper+lower-.5;
  if(d>reach){dx*=reach/d;dy*=reach/d;d=reach;bx=ax+dx;by=ay+dy}
  const along=(upper*upper-lower*lower+d*d)/(2*d),out=Math.sqrt(Math.max(0,upper*upper-along*along))*bend;
  return [ax+dx*along/d-dy*out/d,ay+dy*along/d+dx*out/d,bx,by];
}
// Drawing in a 200-unit figure space: feet at 0, head near -190.
const stageOutlines=new Map();
function stagePen(g){
  g.lineCap=g.lineJoin='round';
  const pen={
    shape(d,fill,stroke,width=2){
      if(!stageOutlines.has(d))stageOutlines.set(d,new Path2D(d));
      const path=stageOutlines.get(d);
      if(stroke){g.strokeStyle=stroke;g.lineWidth=width*2;g.stroke(path)}
      if(fill){g.fillStyle=fill;g.fill(path)}
    },
    line(colour,width,...at){
      g.strokeStyle=colour;g.lineWidth=width;g.beginPath();g.moveTo(at[0],at[1]);
      for(let i=2;i<at.length;i+=2)g.lineTo(at[i],at[i+1]);
      g.stroke();
    },
    oval(fill,x,y,rx,ry=rx,turn=0){g.fillStyle=fill;g.beginPath();g.ellipse(x,y,rx,ry,turn,0,Math.PI*2);g.fill()},
    // One bone, thicker at one end than the other.
    bone(x1,y1,r1,x2,y2,r2){
      const d=Math.hypot(x2-x1,y2-y1);
      g.beginPath();
      if(d<=Math.abs(r1-r2)+.01){g.arc(x1,y1,Math.max(r1,r2),0,Math.PI*2);return}
      const at=Math.atan2(y2-y1,x2-x1),open=Math.acos((r1-r2)/d);
      g.arc(x1,y1,r1,at+open,at-open+Math.PI*2);g.arc(x2,y2,r2,at-open,at+open);g.closePath();
    },
    // Two bones with one outline round the pair, and a soft highlight down the lit side.
    limb([ax,ay],[jx,jy,bx,by],[r1,r2,r3],first,second=first){
      const parts=[[ax,ay,r1,jx,jy,r2,first],[jx,jy,r2,bx,by,r3,second]];
      g.strokeStyle=STAGE_INK;g.lineWidth=4;
      for(const p of parts){pen.bone(...p);g.stroke()}
      for(const p of parts){pen.bone(...p);g.fillStyle=p[6];g.fill()}
      pen.line('rgba(255,255,255,.09)',r2*.6,ax-r1*.3,ay,jx-r2*.35,jy,bx-r3*.35,by);
    }
  };
  return pen;
}
const STAGE_LOOK={
  rhythm:{jacket:'#7a3b52',fold:'#95506a',tee:'#d8d2c2',legs:'#39435f',shoe:'#d8d2c2',skin:'#e2ab86',guitar:'#d4933a',light:'#efe6cc',
    stance:27,neck:80,angle:-.27,hang:-92,swing:13},
  lead:{jacket:'#4f6038',fold:'#6b7f4b',tee:'#17181d',legs:'#272a35',shoe:'#b8452f',skin:'#cf956f',guitar:'#cf4434',light:'#d6ed9b',
    stance:33,neck:80,angle:-.36,hang:-95,swing:6},
  bass:{jacket:'#2f5673',fold:'#437492',tee:'#8f979b',legs:'#51493d',shoe:'#e0ddd0',skin:'#8d5d42',guitar:'#3f86a3',light:'#a9c7da',
    stance:24,neck:94,angle:-.5,hang:-90,swing:4}
};
// Heads, centred on the face and turned a little toward the guitar's neck. Hair trails the head.
function stageHead(g,pen,role,look,{swing,fling,open}){
  const face='M-12 -6 Q-12 -16 1 -16 Q14 -16 14 -4 L14 4 Q13 12 6 16 Q0 18 -6 12 Q-12 8 -12 0Z';
  // Two falls of hair, the thicker one behind, with the neck clear between them.
  const locks=(colour,length)=>{
    for(const [x,width,long] of [[13,8,.8],[-12,15,1]]){
      const tip=length*long-fling*26,drift=swing*16,out=Math.sign(x)*fling*7;
      g.beginPath();g.moveTo(x-width*.5,-10);
      g.bezierCurveTo(x-width*.75+out,4,x-width*.7+drift*.4+out,tip*.6,x-width*.6+drift,tip-4);
      g.lineTo(x-width*.25+drift,tip-1);g.lineTo(x+drift,tip-6);g.lineTo(x+width*.3+drift*1.1,tip+2);
      g.bezierCurveTo(x+width*.7+drift*.4+out,tip*.6,x+width*.6+out,4,x+width*.5,-10);g.closePath();
      g.strokeStyle=STAGE_INK;g.lineWidth=4;g.stroke();g.fillStyle=colour;g.fill();
    }
  };
  if(role==='lead')locks('#4a3327',44);
  if(role==='drums')locks('#a4472c',28);
  pen.shape(face,look.skin,STAGE_INK);
  pen.oval(look.skin,-12,1,2.6,4);
  // Eyes, or shades; shut on a held note. The mouth opens with it.
  if(role==='rhythm')pen.shape('M-9 -5 L15 -5 L14 2 Q10 5 6 2 L4 -1 L2 2 Q-4 5 -7 2Z',STAGE_INK);
  else if(open>.4){pen.line(STAGE_INK,1.8,-3,0,0,1.4,3,0);pen.line(STAGE_INK,1.8,7,0,10,1.4,12,0)}
  else{pen.oval(STAGE_INK,0,0,1.8,2.2);pen.oval(STAGE_INK,9.5,0,1.8,2.2)}
  if(role!=='rhythm'){pen.line(STAGE_INK,2,-4,-4-open*2,3,-5+open*1.5);pen.line(STAGE_INK,2,7,-5+open*1.5,13,-4-open*2)}
  if(role==='bass')pen.shape('M-12 1 Q-9 6 -2 6 Q5 3 13 5 L13 10 Q10 21 3 22 Q-7 20 -12 8Z','#231a17');
  if(open>.12)pen.oval(role==='bass'?'#b9665c':'#4c1d1c',5,9.5,3.4,1+open*3.4);
  else pen.line(role==='bass'?'#b9665c':'#6e3a30',1.6,2,9,8,8.6);
  if(role==='lead'){
    pen.shape('M-14 3 Q-18 -21 1 -21 Q19 -21 15 2 L13 -8 Q3 -11 -8 -8Z','#4a3327',STAGE_INK,1);
    pen.line('#e0553d',4.4,-14,-7,0,-9.6,14,-7);
    pen.line('#e0553d',3,-14,-7,-20+swing*9,0-fling*8,-24+swing*14,8-fling*14);
  }else if(role==='bass'){
    pen.shape('M-14 -4 Q-15 -23 1 -23 Q17 -23 15 -4Z','#5a6fa0',STAGE_INK);
    pen.line('#8196c4',5,-13,-5,14,-5);pen.oval('#8196c4',1+swing*3,-25-fling*3,4);
  }else if(role==='rhythm'){
    g.save();g.transform(1,0,-swing*.25,1+fling*.2,0,0);
    pen.shape('M-13 3 L-20 -3 L-16 -8 L-23 -15 L-14 -17 L-16 -26 L-5 -22 L-1 -30 L5 -22 L14 -26 L14 -18 L22 -16 L16 -9 L15 -3 L10 -10 L6 -5 L1 -11 L-4 -5 L-9 -10Z','#e3bd5c',STAGE_INK);
    g.restore();
  }else{
    pen.shape('M-14 5 Q-21 -9 -13 -16 Q-8 -25 2 -22 Q13 -25 16 -14 Q22 -6 14 4 L11 -8 Q2 -5 -8 -9Z','#bf5a38',STAGE_INK);
  }
}
// One of the three out front.
function stageGuitarist(g,role,p){
  const pen=stagePen(g),look=STAGE_LOOK[role];
  const {down,side,air,crouch,lean,lift}=p;
  const hx=side*5,hy=-88+down*8+crouch*15,tilt=lean+side*.035;
  const turn=(x,y)=>[hx+x*Math.cos(tilt)-y*Math.sin(tilt),hy+x*Math.sin(tilt)+y*Math.cos(tilt)];
  const sink=down*4;
  // Legs: planted, knees giving on the beat, one toe tapping; tucked up in a leap.
  for(const s of [-1,1]){
    const fx=s*(look.stance+air*7),fy=-9-air*(s>0?30:17),tap=s>0?(1-down)*.3*p.playing:0;
    pen.limb([hx+s*8,hy],stageJoint(hx+s*8,hy,fx,fy,42,42,-s),[11,8.5,6.5],look.legs);
    g.save();g.translate(fx,fy+8);g.scale(s,1);g.rotate(-tap*.8+air*.5);
    pen.shape('M-8 0 L-7 -13 L5 -13 Q8 -7 17 -6 Q20 -4 19 0Z',look.shoe,STAGE_INK);
    pen.line('#f4f1e6',2,-7,-.6,18,-.6);g.restore();
  }
  const guitarTurn=look.angle-lift*.42+down*.07-side*.03;
  const gx=hx-9-lift*3,gy=look.hang+down*6+crouch*12-lift*4;
  const onGuitar=(x,y)=>[gx+x*Math.cos(guitarTurn)-y*Math.sin(guitarTurn),gy+x*Math.sin(guitarTurn)+y*Math.cos(guitarTurn)];
  // Body.
  g.save();g.translate(hx,hy);g.rotate(tilt);g.translate(0,sink*.5);
  pen.shape('M-14 6 L-17 -20 L-24 -46 Q-25 -60 -12 -62 L12 -62 Q25 -60 24 -46 L17 -20 L14 6Z',look.jacket,STAGE_INK);
  pen.shape('M-9 -62 L9 -62 L8 5 L-8 5Z',look.tee);
  pen.shape('M-15 -61 L-8 -63 L-3 -38 L-12 -28Z M15 -61 L8 -63 L4 -38 L12 -28Z',look.fold);
  pen.line(STAGE_INK,5,-13,4,13,4);pen.oval('#d9c27a',0,4,3,2.4);
  pen.line('#191310',5,13,-61,-19,-6);
  pen.bone(0,-58,6.5,1+down*3,-72+down*5,6);g.fillStyle=look.skin;g.fill();
  g.save();g.translate(2+down*5-lift*5,-79+down*9);g.rotate(down*.34-lift*.3+side*.05);
  stageHead(g,pen,role,look,p);g.restore();
  g.restore();
  // The fretting arm goes behind the neck, its fingers over the front.
  const [fx,fy]=onGuitar(look.neck+12-p.fret*(look.neck-30),2);
  const left=turn(20,-54+sink*.5),leftArm=stageJoint(left[0],left[1],fx,fy+3,35,34,1);
  pen.limb(left,leftArm,[8.5,7,5],look.jacket,look.skin);
  g.save();g.translate(gx,gy);g.rotate(guitarTurn);
  g.save();g.scale(-1.14,1.14);
  pen.shape(role==='lead'?'M-26 -19 L2 -13 L25 -22 L17 0 L26 21 L0 12 L-23 19 L-11 0Z':
    'M-28 -17 Q-10 -11 0 -17 C28 -30 33 26 6 20 Q-5 13 -21 15 Q-9 2 -28 -17Z',look.guitar,STAGE_INK);
  pen.shape('M-12 -9 Q-3 -4 9 -12 L6 11 L-12 7Z','#eadfc2');g.restore();
  g.fillStyle=STAGE_INK;g.fillRect(6,-5,look.neck+13,10);g.fillStyle='#5b3b2a';g.fillRect(8,-3.4,look.neck+10,6.8);
  g.fillStyle=STAGE_INK;g.fillRect(-9,-8,4,15);g.fillRect(0,-8,4,15);
  g.translate(look.neck+18,0);
  pen.shape('M0 -4 L17 -8 L15 4 L0 4Z',look.guitar,STAGE_INK,1.5);
  for(let i=0;i<4;i++)pen.oval('#f4f1e6',3+i*4,-8,1.4,1.8);
  g.translate(-look.neck-18,0);
  g.fillStyle='#c9b48a';for(let i=0;i<9;i++)g.fillRect(16+i*(look.neck/9.4),-3.4,1,6.8);
  // Strings, blurred by a fresh stroke.
  g.fillStyle='rgba(255,250,225,'+(.55+.4*p.ring)+')';
  g.fillRect(-12,-1.6-p.ring,look.neck+30,.9);g.fillRect(-12,1+p.ring,look.neck+30,.9);
  g.restore();
  g.save();g.translate(fx,fy);g.rotate(guitarTurn);
  for(let i=0;i<4;i++)pen.line(STAGE_INK,4.6,-5+i*3.6,-5,-4.4+i*3.6,3);
  for(let i=0;i<4;i++)pen.line(look.skin,3,-5+i*3.6,-5,-4.4+i*3.6,3);
  g.restore();
  // The picking arm, across the strings; or a full windmill into a big held chord.
  const right=turn(-20,-54+sink*.5);
  let [px,py]=onGuitar(1-p.strum*2,p.strum*look.swing-1);
  if(p.wheel>0){
    const from=Math.atan2(py-right[1],px-right[0]),r=Math.hypot(px-right[0],py-right[1]);
    const a=from+Math.PI*2*p.wheel,reach=stageMix(r,61,Math.sin(Math.PI*p.wheel)**.5);
    px=right[0]+Math.cos(a)*reach;py=right[1]+Math.sin(a)*reach;
  }
  const rightArm=stageJoint(right[0],right[1],px,py,34,30,1);
  pen.limb(right,rightArm,[8.5,7,5],look.jacket,look.skin);
  pen.oval(STAGE_INK,rightArm[2],rightArm[3],8,7.5);pen.oval(look.skin,rightArm[2],rightArm[3],6,5.5);
  pen.line(STAGE_INK,4,stageMix(rightArm[2],rightArm[0],.3)-4,stageMix(rightArm[3],rightArm[1],.3)-3,stageMix(rightArm[2],rightArm[0],.3)+4,stageMix(rightArm[3],rightArm[1],.3)+3);
}
// What one of the three is doing. The fretting hand gets to the next fret just before the stroke.
function stagePose(stage,role,event,t,energy){
  const i=stageFind(stage.starts[role],t),next=stage[role][i+1];
  const lead=role==='lead',bass=role==='bass';
  const position=e=>stageClamp(lead?(e.pitch-52)/34:bass?(e.pitch-24)/22:(e.root-36)/16);
  const gap=event.since+event.until,approach=limit=>stageEase(1-event.until/Math.min(limit,gap));
  const current=i<0?.35:position(event);
  let fret=next?stageMix(current,position(next),approach(.13)):current;
  if(lead && event.sounding)fret+=Math.sin(t*32)*Math.min(.03,event.vibrato*.6)*Math.min(1,event.since*4);
  const way=(e,index)=>lead||bass?(index%2?-1:1):e.up?-1:1,weight=e=>lead||bass||e.open?1:.5;
  // Wind up away from the string, cross it on the stroke, follow through and settle.
  const wind=next?approach(.09)*way(next,i+1)*weight(next):0,age=event.since;
  const through=i<0?0:way(event,i)*weight(event)*(age<.05?stageMix(-1,1,stageEase(age/.05)):Math.exp(-(age-.05)/.12));
  const strum=through*(1-Math.abs(wind))-wind;
  const tail=event.end===undefined?0:Math.exp(-Math.max(0,t-event.end)/.7);
  const playing=Math.max(tail,event.until<.6?1-event.until/.6:0);
  const held=event.sounding?stageEase(age/.3)*stageEase((event.end-t)/.25)*stageClamp((event.end-event.time-.45)/.7):0;
  const size=(.3+.17*energy)*(.25+.75*playing)*(STAGE_CALM?.45:1),down=stageDown(stage.pulse,t)*size*(lead?.8:1);
  const late=stageDown(stage.pulse,t-.085)*size*(lead?.8:1),side=stageSide(stage.pulse,t)*(.35+.65*playing);
  const big=role==='rhythm' && i%2===0 && next?.open && next.end-next.time>=.85 && gap>.8 && energy>=3 && !STAGE_CALM;
  const leap=STAGE_CALM?{air:0,crouch:0}:stageLeap(stage,role,t);
  const lift=lead?held:held*.25,breath=Math.sin(t*1.7+(lead?2:bass?4:0))*.02;
  return {fret,strum,side,playing,lift,...leap,down:down*(1-lift*.7)*(1-leap.air),
    swing:stageSide(stage.pulse,t-.12)*-.5*playing+breath*6,fling:stageClamp(late-down,-.25,1)+leap.air*.5,
    lean:breath-lift*.17+down*.05,open:Math.max(lift,leap.air),ring:i<0?0:Math.exp(-age/.12),
    wheel:big && event.until<.5?stageEase(1-event.until/.5):0,
    glow:.35+(event.sounding?.25:0)+.4*(i<0?0:Math.exp(-age/.18))};
}
const STAGE_CALM=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;

// The kit, seen from the front: where each piece is, and where the hand sits to hit it.
const STAGE_KIT={hat:{at:[60,-80],hand:[40,-94]},ride:{at:[86,-106],hand:[56,-108]},'tom-high':{at:[17,-84],hand:[30,-101]},
  snare:{at:[-40,-70],hand:[-34,-93]},crash:{at:[-70,-126],hand:[-48,-128]},'tom-mid':{at:[-15,-84],hand:[-28,-102]},'tom-low':{at:[-70,-57],hand:[-54,-84]}};
const STAGE_HANDS={right:['hat','ride','tom-high'],left:['snare','crash','tom-mid','tom-low']};
// One hand with its stick: from the last piece it hit to the next, lifting on the way. With time
// to spare it waits over the kit, then lifts high for the next hit.
function stageStick(hits,side,t){
  const i=stageFind(hits.times,t),from=hits.list[i],to=hits.list[i+1],s=side==='right'?1:-1;
  const since=from?t-from.time:Infinity,until=to?to.time-t:Infinity,gap=since+until;
  const rest={at:[s*36,-84],hand:[s*31,-92]},a=from?STAGE_KIT[from.voice]:rest,b=to?STAGE_KIT[to.voice]:rest;
  let place,lift;
  const blend=(p,q,k)=>({at:p.at.map((v,n)=>stageMix(v,q.at[n],k)),hand:p.hand.map((v,n)=>stageMix(v,q.hand[n],k))});
  if(gap<.9){const u=since/gap;place=blend(a,b,stageEase(u));lift=Math.sin(Math.PI*u**.85)*stageClamp(gap*2.1,.22,1)}
  else if(until<.4){const u=1-until/.4;place=blend(rest,b,stageEase(u));lift=stageMix(.2,0,u)+Math.sin(Math.PI*u)*1.05}
  else{const u=stageClamp(since/.45);place=blend(a,rest,stageEase(u));lift=Math.sin(Math.PI*u)*.5+.2*u}
  const hand=[place.hand[0],place.hand[1]-lift*17];
  // Down, the stick points at what it hits; raised, it points up and out. Between the two it
  // swings past the viewer, so it only looks shorter.
  const k=stageEase(lift*1.15),tip=[stageMix(place.at[0]-place.hand[0],s*13,k),stageMix(place.at[1]-place.hand[1],-29,k)];
  return {hand,tip:[hand[0]+tip[0],hand[1]+tip[1]]};
}
function stageDrummer(g,stage,s,t,energy){
  const pen=stagePen(g),pulse=(voice,decay)=>{const v=s.drums[voice].since;return v===Infinity?0:Math.exp(-Math.max(0,v)/decay)};
  const kick=pulse('kick',.13),size=(.25+.16*energy)*(STAGE_CALM?.45:1);
  const down=stageDown(stage.pulse,t)*size,late=stageDown(stage.pulse,t-.085)*size,side=stageSide(stage.pulse,t);
  const hands={},trail={};
  for(const name of ['left','right']){hands[name]=stageStick(stage.hands[name],name,t);trail[name]=[.014,.028,.042].map(d=>stageStick(stage.hands[name],name,t-d))}
  const look={skin:'#e0a47e'},lean=(hands.left.hand[0]+hands.right.hand[0])*.0022+side*.02;
  const stand=(x,y,foot)=>{pen.line('#454b4a',2.2,x,y,foot,0);pen.line('#454b4a',2,foot,-12,foot-8,0);pen.line('#454b4a',2,foot,-12,foot+8,0)};
  stand(...STAGE_KIT.crash.at,-82);stand(...STAGE_KIT.ride.at,92);stand(...STAGE_KIT.hat.at,60);
  // Drummer.
  g.save();g.translate(0,-62);g.rotate(lean);g.translate(0,down*5);
  pen.shape('M-15 8 L-17 -22 L-22 -44 Q-23 -56 -11 -58 L11 -58 Q23 -56 22 -44 L17 -22 L15 8Z','#141619',STAGE_INK);
  pen.shape('M-10 -58 Q0 -47 10 -58 L8 -58 Q0 -51 -8 -58Z','#292c30');
  pen.shape('M0 -40 L4 -30 L13 -29 L6 -23 L8 -13 L0 -19 L-8 -13 L-6 -23 L-13 -29 L-4 -30Z','#cf4434');
  pen.bone(0,-54,6.5,0,-66+down*4,6);g.fillStyle=look.skin;g.fill();
  g.save();g.translate(-1+side*2,-75+down*9);g.rotate(down*.2*side+lean);
  stageHead(g,pen,'drums',look,{swing:stageSide(stage.pulse,t-.12)*-.6,fling:stageClamp(late-down,-.2,1),open:Math.max(pulse('crash',.5),0)});
  g.restore();g.restore();
  const shoulder=s=>[s*20*Math.cos(lean)+50*Math.sin(lean),-112+down*5+s*20*Math.sin(lean)];
  // The kit in front: shells, then heads that light up when hit.
  const drum=(voice,x,y,r,depth)=>{
    const hit=pulse(voice,.14),dip=hit*1.6;
    g.fillStyle=STAGE_INK;g.beginPath();g.ellipse(x,y+depth+dip,r+2,r*.3+2,0,0,Math.PI);g.lineTo(x-r-2,y-2);g.lineTo(x+r+2,y-2);g.fill();
    g.fillStyle='#8f2f2b';g.beginPath();g.ellipse(x,y+depth+dip,r,r*.3,0,0,Math.PI);g.lineTo(x-r,y+dip);g.lineTo(x+r,y+dip);g.fill();
    g.fillStyle='rgba(255,220,190,.16)';g.fillRect(x-r*.72,y+dip,r*.3,depth+r*.2);
    pen.oval('#c9ccc4',x,y+dip,r+1,r*.3+1);pen.oval(stageBlend('#8f9088','#fffbe9',.25+.75*hit),x,y+dip-.4,r-1,r*.3-.6);
  };
  drum('tom-low',...STAGE_KIT['tom-low'].at,21,30);
  pen.oval(STAGE_INK,0,-33,35);pen.oval('#8f2f2b',0,-33,33);pen.oval('#c9ccc4',0,-33,30);
  pen.oval(stageBlend('#1b1e1b','#4b5a30',kick),0,-33,28+kick*1.2);
  g.strokeStyle=stageRGBA('#d6ed9b',.35+.6*kick);g.lineWidth=2;g.beginPath();g.arc(0,-33,22+kick*4,0,Math.PI*2);g.stroke();
  g.fillStyle=stageBlend('#b9cf85','#f6ffdc',kick);g.font='italic 26px Georgia,serif';g.textAlign='center';g.fillText('f.',0,-25);
  drum('tom-mid',...STAGE_KIT['tom-mid'].at,15,16);drum('tom-high',...STAGE_KIT['tom-high'].at,14,15);drum('snare',...STAGE_KIT.snare.at,18,11);
  const cymbal=(voice,r)=>{
    const [x,y]=STAGE_KIT[voice].at,v=s.drums[voice].since,hit=pulse(voice,.3),flat=voice==='hat';
    const rock=v<2.5?Math.sin(v*(flat?30:15))*Math.exp(-v/(flat?.12:.6))*(flat?.08:.3):0;
    if(flat){pen.oval(STAGE_INK,x,y+4,r+1,r*.15+1);pen.oval('#8c7a3c',x,y+4,r,r*.15)}
    g.save();g.translate(x,y);g.rotate((flat?0:x>0?.16:-.16)+rock);
    pen.oval(STAGE_INK,0,0,r+1.4,r*.17+1.4);pen.oval(stageBlend('#b1923f','#fff3bd',hit),0,0,r,r*.17);
    pen.oval(stageBlend('#d3b863','#ffffff',hit),0,-1.5,r*.28,r*.1);g.restore();
  };
  cymbal('crash',27);cymbal('ride',27);cymbal('hat',18);
  // Arms over the kit, the sticks smeared while they travel.
  for(const name of ['left','right']){
    const s1=name==='right'?1:-1,from=shoulder(s1),{hand,tip}=hands[name],arm=stageJoint(...from,hand[0],hand[1],22,21,-s1);
    for(const [n,old] of trail[name].entries())pen.line('rgba(255,244,214,'+(.2-.055*n)+')',3,...old.hand,...old.tip);
    pen.limb(from,arm,[8,6.5,4.6],'#141619',look.skin);
    pen.line(STAGE_INK,4.4,arm[2],arm[3],...tip);pen.line('#f0dcae',2.6,arm[2]-(tip[0]-arm[2])*.2,arm[3]-(tip[1]-arm[3])*.2,...tip);
    pen.oval(STAGE_INK,arm[2],arm[3],6.6);pen.oval(look.skin,arm[2],arm[3],5);
  }
}
function stageBlend(a,b,k){
  const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16),mix=n=>Math.round(stageMix(x>>n&255,y>>n&255,stageClamp(k)));
  return '#'+((1<<24)+(mix(16)<<16)+(mix(8)<<8)+mix(0)).toString(16).slice(1);
}
// Draw a figure on its own layer, then onto the stage with its reflection in the floor and light
// along its outline: its own colour from one side, the stage's wash from the other.
const stageLayers=[];
function stageLit(g,x,base,k,{rise=0,light,wash,glow,mirror=.13},draw){
  if(!stageLayers.length)for(let i=0;i<2;i++)stageLayers.push(document.createElement('canvas').getContext('2d'));
  const [a,b]=stageLayers,sharp=k*(devicePixelRatio||1),w=Math.ceil(290*sharp),h=Math.ceil(272*sharp);
  for(const c of stageLayers){if(c.canvas.width!==w || c.canvas.height!==h){c.canvas.width=w;c.canvas.height=h}else{c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation='source-over';c.clearRect(0,0,w,h)}}
  a.setTransform(sharp,0,0,sharp,145*sharp,242*sharp);draw(a);
  const left=x-145*k,wide=w/sharp*k,tall=h/sharp*k;
  if(mirror){g.save();g.globalAlpha=mirror;g.translate(0,base+rise*.4);g.scale(1,-.42);g.drawImage(a.canvas,left,-242*k,wide,tall);g.restore()}
  const top=base-rise-242*k,edge=Math.max(1,1.7*sharp);
  g.drawImage(a.canvas,left,top,wide,tall);
  g.save();g.globalCompositeOperation='lighter';
  for(const [from,colour,alpha] of [[1,light,glow],[-1,wash,.55]]){
    b.globalCompositeOperation='copy';b.drawImage(a.canvas,0,0);
    b.globalCompositeOperation='destination-out';b.drawImage(a.canvas,from*edge,edge*.8);
    b.globalCompositeOperation='source-in';b.fillStyle=colour;b.fillRect(0,0,w,h);
    g.globalAlpha=Math.min(1,alpha);g.drawImage(b.canvas,left,top,wide,tall);
  }
  g.restore();
}
// The front rows, from behind: heads going with the beat, and hands up when it gets loud.
const STAGE_CROWD=Array.from({length:23},(_,i)=>{
  const r=n=>{const v=Math.sin((i+1)*n)*43758.5453;return v-Math.floor(v)};
  return {x:(i+.5+(r(12.9)-.5)*.7)/23,size:.8+r(78.2)*.45,late:r(37.7)*.09,arm:r(5.31)>.45?r(9.17)>.5?1:-1:0,horns:r(3.3)>.5};
});
function stageCrowd(g,W,H,stage,t,energy,wash){
  for(const row of [0,1])STAGE_CROWD.forEach((one,i)=>{
    if(i%2!==row)return;
    const r=H*.034*one.size*(row?1.15:1),down=stageDown(stage.pulse,t-one.late)*(STAGE_CALM?.4:1),x=W*one.x+Math.sin(t*1.3+i*2)*W*.003;
    const y=H*(row?1:.972)-r*.5+down*H*.004*(1+energy)-(1-down)*H*.005*energy;
    const up=one.arm?stageEase((energy-2.6-one.late*8)/1.1):0;
    g.fillStyle=row?'#040506':'#090b0c';g.strokeStyle=stageBlend('#0b0d0e',wash,row?.4:.28);g.lineWidth=Math.max(1,H*.004);g.lineCap=g.lineJoin='round';
    if(up>.01){
      const ex=x+one.arm*r*1.7,hy=y+r*2-up*r*(5+down*.9),hx=ex+Math.sin(t*1.9+i)*r*.25;
      const hand=(width,colour)=>{g.strokeStyle=colour;g.lineWidth=width;g.beginPath();g.moveTo(x+one.arm*r*1.3,y+r*2.4);g.lineTo(ex,y+r);g.lineTo(hx,hy);g.stroke();
        g.lineWidth=width*.62;g.beginPath();
        if(one.horns){g.moveTo(hx-r*.24,hy);g.lineTo(hx-r*.32,hy-r*.75);g.moveTo(hx+r*.24,hy);g.lineTo(hx+r*.32,hy-r*.75)}else{g.moveTo(hx-r*.1,hy);g.lineTo(hx+r*.1,hy-r*.15)}g.stroke()};
      hand(r*.62+g.lineWidth*1.6,stageBlend('#0b0d0e',wash,row?.4:.28));hand(r*.62,g.fillStyle);
      g.strokeStyle=stageBlend('#0b0d0e',wash,row?.4:.28);g.lineWidth=Math.max(1,H*.004);
    }
    g.beginPath();g.moveTo(x-r*2.1,H+4);g.quadraticCurveTo(x-r*1.9,y+r*1.15,x-r*.6,y+r*.9);g.arc(x,y,r,Math.PI*.72,Math.PI*2.28);
    g.quadraticCurveTo(x+r*1.9,y+r*1.15,x+r*2.1,H+4);g.fill();g.stroke();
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
  // The stage, drawn in proportion to the window. The lights follow the drums, and their colour
  // warms and brightens as the sections build.
  function drawStage(t){
    const [g,W,H]=rollCanvas(bandCanvas),s=stageAt(stage,t);
    const pulse=(since,decay)=>since===Infinity?0:Math.exp(-Math.max(0,since)/decay);
    const kick=pulse(s.drums.kick.since,.18),snare=pulse(s.drums.snare.since,.16),crash=pulse(s.drums.crash.since,.6);
    // Ease from one section's size to the next.
    const at=stage.sections.findLastIndex(x=>x.start<=t+.01),now=stage.sections[at],before=stage.sections[at-1];
    const energy=before?stageMix(before.intensity,now.intensity,stageEase((t-now.start)/.9)):s.intensity;
    const washes=['#2f5f86','#2f5f86','#3a6f86','#7d8f3f','#c07a35','#cf4a34'],tone=stageClamp(energy,0,5),low=Math.min(4,Math.floor(tone));
    const wash=stageBlend(washes[low],washes[low+1],tone-low),level=.3+.14*energy,back=H*.665;
    const glowAt=(x,y,r,colour,alpha,flat=1)=>{
      g.save();g.translate(x,y);g.scale(1,flat);
      const fill=g.createRadialGradient(0,0,0,0,0,r);fill.addColorStop(0,stageRGBA(colour,alpha));fill.addColorStop(1,stageRGBA(colour,0));
      g.fillStyle=fill;g.fillRect(-r,-r,r*2,r*2);g.restore();
    };
    // Back wall, washed from behind the drums.
    let fill=g.createLinearGradient(0,0,0,back);
    fill.addColorStop(0,'#07090b');fill.addColorStop(1,stageBlend('#0c1012',wash,.2));
    g.fillStyle=fill;g.fillRect(0,0,W,H);
    glowAt(W*.61,H*.42,W*.5,wash,.2+.09*level+.08*kick+.12*crash,.8);
    // Amps: full stacks either side, their lamps and cones alive with the player in front.
    const amp=(x,w,top,play)=>{
      const tall=back-top,cab=(y,h)=>{
        g.fillStyle='#0b0d0e';g.fillRect(x,y,w,h);g.fillStyle=stageBlend('#171b1c',wash,.14);g.fillRect(x+w*.05,y+h*.06,w*.9,h*.88);
        for(const cx of [.29,.71])for(const cy of [.28,.72]){
          g.fillStyle='#0e1112';g.beginPath();g.arc(x+w*cx,y+h*cy,w*.17,0,Math.PI*2);g.fill();
          g.strokeStyle=stageBlend('#262c2d',wash,.3+.3*play);g.lineWidth=1;g.beginPath();g.arc(x+w*cx,y+h*cy,w*(.11+.025*play),0,Math.PI*2);g.stroke();
        }
      };
      cab(top+tall*.14,tall*.43);cab(top+tall*.57,tall*.43);
      g.fillStyle='#14181a';g.fillRect(x,top,w,tall*.13);g.fillStyle='#b89a52';g.fillRect(x+w*.05,top+tall*.045,w*.9,tall*.045);
      g.fillStyle='#14181a';for(let i=0;i<6;i++)g.fillRect(x+w*(.14+i*.11),top+tall*.052,w*.04,tall*.03);
      g.fillStyle=stageBlend('#7a2a20','#ff7a55',.3+.7*play);g.fillRect(x+w*.86,top+tall*.05,w*.05,tall*.032);
    };
    const ring=e=>e.since===Infinity?0:Math.exp(-e.since/.2);
    amp(W*.015,W*.115,H*.27,ring(s.rhythm));amp(W*.145,W*.115,H*.27,ring(s.lead));amp(W*.87,W*.115,H*.27,ring(s.bass));
    // Floor, with boards running to the back.
    fill=g.createLinearGradient(0,back,0,H);
    fill.addColorStop(0,stageBlend('#14181a',wash,.3));fill.addColorStop(1,'#0a0c0d');
    g.fillStyle=fill;g.fillRect(0,back,W,H-back);
    g.strokeStyle='rgba(0,0,0,.28)';g.lineWidth=1;g.beginPath();
    for(let i=-9;i<=9;i++){g.moveTo(W*(.5+i*.07),back);g.lineTo(W*(.5+i*.14),H)}g.stroke();
    g.fillStyle=stageRGBA(wash,.5);g.fillRect(0,back,W,1);
    // Truss and moving lamps. Each beam has a bright core inside a wide soft cone.
    g.strokeStyle='#262c2e';g.lineWidth=Math.max(1,H*.005);g.beginPath();
    g.moveTo(0,H*.028);g.lineTo(W,H*.028);g.moveTo(0,H*.062);g.lineTo(W,H*.062);
    for(let i=0;i<32;i++){g.moveTo(W*i/32,H*(i%2?.028:.062));g.lineTo(W*(i+1)/32,H*(i%2?.062:.028))}g.stroke();
    const lamps=[[.08,'#d6ed9b'],[.25,'#efe6cc'],[.42,wash],[.58,wash],[.75,'#efe6cc'],[.92,'#a9c7da']];
    lamps.forEach(([place,colour],i)=>{
      const x=W*place,y=H*.085,reach=H*.86,swing=Math.sin(t*(STAGE_CALM?.15:.55)+i*1.25)*.3+(.5-place)*.35;
      const strength=Math.min(.5,(.05+.06*level)*(1+(i%2?.9*snare:1.1*kick)+1.6*crash));
      g.save();g.translate(x,y);g.rotate(-swing);
      g.globalCompositeOperation='lighter';
      for(const [spread,share] of [[.15+.03*crash,.5],[.07,.6]]){
        const beam=g.createLinearGradient(0,0,0,reach);
        beam.addColorStop(0,stageRGBA(colour,strength*share));beam.addColorStop(.55,stageRGBA(colour,strength*share*.4));beam.addColorStop(1,stageRGBA(colour,0));
        g.fillStyle=beam;g.beginPath();g.moveTo(-W*.005,0);g.lineTo(W*.005,0);g.lineTo(reach*spread,reach);g.lineTo(-reach*spread,reach);g.fill();
      }
      g.globalCompositeOperation='source-over';
      g.fillStyle='#1d2224';g.fillRect(-W*.011,-H*.03,W*.022,H*.032);g.restore();
      g.save();g.globalCompositeOperation='lighter';glowAt(x,y,H*(.035+.05*strength),colour,.5+strength);g.restore();
    });
    // Haze drifting across the back.
    g.save();g.globalCompositeOperation='lighter';
    for(let i=0;i<5;i++)glowAt(W*(((i*.27+t*.012*(1+i%3))%1.4)-.2),H*(.5+.05*(i%3)),W*.2,wash,.07,.3);
    g.restore();
    // The riser, the kit and the drummer.
    const dx=W*.61,riser=H*.675;
    g.fillStyle='#0c0e0f';g.fillRect(dx-W*.155,riser-1,W*.31,H*.062);
    g.fillStyle=stageBlend('#1c2122',wash,.3);g.fillRect(dx-W*.155,riser-1,W*.31,H*.01);
    for(let i=0;i<13;i++){g.fillStyle=stageBlend('#2a2f2a','#f3ffcf',stageClamp(kick*1.3-Math.abs(i-6)*.09));g.fillRect(dx-W*.144+i*W*.0237,riser+H*.028,W*.006,W*.006)}
    stageLit(g,dx,riser,H*.54/200,{mirror:0,light:'#efe6cc',wash,glow:.45+.5*Math.max(snare,kick*.7)},c=>stageDrummer(c,stage,s,t,energy));
    // Sparks either side of the riser on the big crashes.
    const boom=stage.leaps[stageFind(stage.leaps.map(l=>l.time),t)],burnt=boom?t-boom.time:Infinity;
    if(burnt<1.3 && !STAGE_CALM){
      g.save();g.globalCompositeOperation='lighter';g.lineCap='round';
      for(const side of [-1,1])for(let i=0;i<34;i++){
        const r=n=>{const v=Math.sin((i+1)*n+side)*43758.5453;return v-Math.floor(v)},age=burnt-r(7.7)*.45,life=.5+r(3.1)*.35;
        if(age<0 || age>life)continue;
        const vx=(r(12.9)-.5)*.22*H,vy=-(.75+r(78.2)*.55)*H,spot=a=>[dx+side*W*.172+vx*a,riser+H*.05+vy*a+.95*H*a*a],[x1,y1]=spot(age),[x0,y0]=spot(Math.max(0,age-.035));
        g.strokeStyle=stageRGBA(i%3?'#ffc765':'#fff3cf',(1-age/life)*.95);g.lineWidth=Math.max(1,H*.005);g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();
      }
      for(const side of [-1,1])glowAt(dx+side*W*.172,riser,H*.3,'#ffb04d',.4*Math.exp(-burnt/.3));
      g.restore();
    }
    // The three out front, each in a pool of their own light. The lead's follows the tune.
    const spot=s.lead.sounding?1:s.lead.end===undefined?0:pulse(t-s.lead.end,.7);
    for(const [role,x,y,size] of [['rhythm',.125,.845,.6],['bass',.82,.845,.6],['lead',.345,.885,.645]]){
      const pose=stagePose(stage,role,s[role],t,energy),k=H*size/200,light=STAGE_LOOK[role].light,rise=pose.air*H*.115;
      g.save();g.globalCompositeOperation='lighter';
      if(role==='lead' && spot>.01){
        const cone=g.createLinearGradient(0,0,0,H*y);
        cone.addColorStop(0,stageRGBA('#fff8e0',.2*spot));cone.addColorStop(1,stageRGBA('#fff8e0',.05*spot));
        g.fillStyle=cone;g.beginPath();g.moveTo(W*x-W*.012,0);g.lineTo(W*x+W*.012,0);g.lineTo(W*x+W*.1,H*y);g.lineTo(W*x-W*.1,H*y);g.fill();
      }
      glowAt(W*x,H*y,W*.12,light,(role==='lead'?.12+.2*spot:.2)+.1*pose.glow,.22);
      glowAt(W*x,H*y-100*k,H*.36,light,.05+.1*pose.glow);g.restore();
      glowAt(W*x,H*y,W*.06*(1-.3*pose.air),'#000000',.75-.35*pose.air,.16);
      stageLit(g,W*x,H*y,k,{rise,light,wash,glow:pose.glow,mirror:.13*(1-pose.air)},c=>stageGuitarist(c,role,pose));
    }
    stageCrowd(g,W,H,stage,t,energy,wash);
    // A soft vignette keeps the eye in the middle.
    const vignette=g.createRadialGradient(W/2,H*.5,H*.45,W/2,H*.5,W*.72);
    vignette.addColorStop(0,'rgba(0,0,0,0)');vignette.addColorStop(1,'rgba(0,0,0,.5)');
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
