import {pitchName} from './heavy.js';

// Two windows on the playback clock. The piano window is the recording as Basic Pitch heard it:
// a piano roll with the tune and the left hand told apart, and a keyboard that lights the keys
// sounding now. The band window has a lane for each instrument of the arrangement, on the
// steadied time the guitars play to. Both scroll past a fixed playhead.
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

// The band arrangement as items to draw, one lane per instrument. y runs 0 (low) to 1 (high)
// within a lane; drums sit on three rows: kick, snare and cymbals.
export function bandLanes(show){
  const items=[];
  const place=(list,lane)=>{
    const [lo,hi]=rollRange(list);
    for(const n of list)items.push({lane,start:n.time,end:n.time+n.duration,y:(n.pitch-lo)/(hi-lo),level:n.level,glide:n.attack && n.attack!=='pick'});
  };
  place(show.lead,'lead');
  place(show.bass.map(b=>({...b})),'bass');
  let root;
  for(const r of show.rhythm){
    const open=r.mute<.5,label=open && r.pitches[0]%12!==root?pitchName(r.pitches[0]).replace(/-?\d+$/,'')+'5':'';
    root=r.pitches[0]%12;
    items.push({lane:'rhythm',start:r.time,end:r.time+r.duration,y:open?1:.45,level:r.level,open,label});
  }
  const rows={kick:0,snare:1,hat:2,ride:2,crash:2};
  for(const d of show.drums)items.push({lane:'drums',start:d.time,end:d.time+.12,y:rows[d.voice]/2,level:d.level,voice:d.voice});
  return items.sort((a,b)=>a.start-b.start);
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

export function createRolls(pianoCanvas,bandCanvas){
  let tune=[],left=[],range=[48,84],band=[],sections=[];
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
  function drawBand(t){
    const [g,w,h]=rollCanvas(bandCanvas),labels=62,x0=labels;
    const lanes=[['lead','Lead',.36],['rhythm','Rhythm',.22],['bass','Bass',.16],['drums','Drums',.26]];
    const x=time=>x0+(time-(t-ROLL.before))/span*(w-x0);
    let top=0;
    const area={};
    for(const [key,name,share] of lanes){
      const height=h*share;
      area[key]=[top,height];
      g.fillStyle=ROLL.line;g.fillRect(0,top+height-.5,w,.5);
      g.fillStyle=ROLL.text;g.font='10px ui-monospace,monospace';g.fillText(name.toUpperCase(),8,top+14);
      top+=height;
    }
    for(const s of sections){const sx=x(s.start);if(sx>x0 && sx<w){g.fillStyle=ROLL.line;g.fillRect(sx,0,1,h)}}
    g.save();g.beginPath();g.rect(x0,0,w-x0,h);g.clip();
    let previous;
    for(const item of band){
      if(item.end<t-ROLL.before || item.start>t+ROLL.after)continue;
      const [laneTop,height]=area[item.lane],glow=rollGlow(item,t),colour=ROLL[item.lane];
      const x1=x(item.start),x2=Math.max(x1+2,x(item.end));
      g.fillStyle=colour;g.strokeStyle=colour;
      if(glow>.75){g.shadowColor=colour;g.shadowBlur=12}
      if(item.lane==='lead' || item.lane==='bass'){
        const yy=laneTop+8+(1-item.y)*(height-22);
        if(item.lane==='lead' && item.glide && previous){
          g.globalAlpha=.45*glow;g.lineWidth=1.5;g.beginPath();g.moveTo(previous[0],previous[1]+2.5);g.lineTo(x1,yy+2.5);g.stroke();
        }
        g.globalAlpha=glow*(.55+.45*item.level);
        rollBar(g,x1,yy,x2-x1,item.lane==='lead'?5:4,2.5);
        if(item.lane==='lead')previous=[x2,yy];
      }else if(item.lane==='rhythm'){
        const tall=(height-24)*(item.open?.9:.42),yy=laneTop+height-6-tall;
        g.globalAlpha=glow*(item.open?.95:.55)*(.6+.4*item.level);
        rollBar(g,x1,yy,Math.max(2,x2-x1-1.5),tall,2);
        if(item.label){g.shadowBlur=0;g.globalAlpha=.9;g.font='10px ui-monospace,monospace';g.fillText(item.label,x1+2,laneTop+15)}
      }else{
        const rows=[.86,.63,.4],yy=laneTop+height*rows[item.y*2],size=item.voice==='crash'?5.5:item.voice==='kick'?4.5:item.voice==='snare'?4:2.5;
        g.globalAlpha=Math.min(1,glow*(.5+.5*item.level)+(t>=item.start?.6*Math.exp(-(t-item.start)/.15):0));
        g.beginPath();
        if(item.voice==='crash'){g.lineWidth=1.5;g.arc(x1,yy,size,0,Math.PI*2);g.stroke()}
        else{g.arc(x1,yy,size,0,Math.PI*2);g.fill()}
      }
      g.shadowBlur=0;
    }
    g.restore();g.globalAlpha=1;
    // Drum row names, small, beside the lane.
    const [dt,dh]=area.drums;
    g.fillStyle='#5f675b';g.font='9px ui-monospace,monospace';
    [['cym',.4],['snare',.63],['kick',.86]].forEach(([name,at])=>g.fillText(name,8,dt+dh*at+3));
    playhead(g,x(t),h);
  }
  return {
    piano(melody,accompaniment,parts=[]){tune=melody;left=accompaniment;range=rollRange([...melody,...accompaniment]);sections=parts.slice(1)},
    band(show){band=show?bandLanes(show):[]},
    draw(t){
      if(pianoCanvas.offsetParent)drawPiano(t);
      if(band.length && bandCanvas.offsetParent)drawBand(t);
    }
  };
}
