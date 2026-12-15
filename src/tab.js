// The tab in bars, and the bars the MIDI file is written on. The band's pulse (heavy.js) is
// counted into bars: which time signature fits, and where beat one falls, come from where the
// piece leans: chord changes, the lowest note of each left-hand attack and the tune's long notes.
// Pure data, no drawing: transcribe.js puts the bars on the page and in the text file.

// Ways to count the pulse into bars. A pulse is an eighth, a sixteenth or a quarter note (unit),
// beat is how many pulses make one counted beat, and bar how many make a bar.
export const METERS=[
  {sig:'4/4',bar:8,beat:2,unit:8},
  {sig:'3/4',bar:6,beat:2,unit:8},
  {sig:'6/8',bar:6,beat:3,unit:8},
  {sig:'12/8',bar:12,beat:3,unit:8},
  {sig:'4/4',bar:16,beat:4,unit:16},
  {sig:'3/4',bar:12,beat:4,unit:16},
  {sig:'4/4',bar:4,beat:1,unit:4},
  {sig:'3/4',bar:3,beat:1,unit:4}
];
export const TIME_SIGNATURES=['4/4','3/4','6/8','12/8'];
// Common time first: between two counts that fit about as well, the more usual one wins.
const METER_PRIOR={'4/4':0,'3/4':.02,'6/8':.02,'12/8':.08};
const FASTEST_BEAT=.34,RUSHED=10,SLOWEST_BEAT=1,DRAGGED=2;
const BEAT_SECONDS={'4/4':.6,'3/4':.45,'6/8':.75,'12/8':.75};

// Where a moment falls in the count, in pulses: 2.5 is halfway between the third and fourth.
export function position(times,t){
  const n=times.length;
  if(n<2)return 0;
  if(t<=times[0])return (t-times[0])/(times[1]-times[0]);
  if(t>=times[n-1])return n-1+(t-times[n-1])/(times[n-1]-times[n-2]);
  let lo=0,hi=n-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
  return lo+(t-times[lo])/(times[hi]-times[lo]);
}

// How strongly each place in a bar is felt: beat one most, then the middle of a long bar, then
// the other beats, then what falls between them.
export function meterWeights(m){
  return Array.from({length:m.bar},(_,k)=>k===0?1:k%m.beat?(m.beat===4 && k%2===0?.25:.1):(k*2===m.bar && m.bar/m.beat>=4?.6:.4));
}

// The typical pulse at the end (or start) of a stretch, from its last (or first) few even gaps.
function recentGap(times,pulse,fromEnd=true){
  const gaps=[];
  for(let k=1;k<times.length;k++)gaps.push(times[k]-times[k-1]);
  const near=(fromEnd?gaps.slice(-6):gaps.slice(0,6)).filter(g=>g>pulse*.6 && g<pulse*1.6).sort((a,b)=>a-b);
  return near.length?near[Math.floor(near.length/2)]:pulse;
}

// The band's pulse, cut where it rests for more than a couple of pulses. A pulse or two missing
// inside a stretch is counted through evenly.
function pulseSegments(track,pulse){
  const points=[];
  // The band's clock can start a hair before the recording does; the count starts at zero.
  for(const t of track.map(p=>p.time).filter(t=>t>-pulse*.4).sort((a,b)=>a-b))
    if(!points.length || t-points.at(-1)>pulse*.5)points.push(t);
  const segments=[];
  for(const t of points){
    const seg=segments.at(-1);
    if(!seg){segments.push({times:[t]});continue}
    const local=recentGap(seg.times,pulse),last=seg.times.at(-1),gap=t-last;
    if(gap>local*2.6){segments.push({times:[t]});continue}
    const n=Math.max(1,Math.round(gap/local));
    for(let j=1;j<n;j++)seg.times.push(last+gap*j/n);
    seg.times.push(t);
  }
  return segments;
}

// How much weight lands on each pulse of a stretch: a chord change, a bass note and a tune note,
// each more if it is held (a held bass note marks the strong beats of an arpeggio), and a little
// for every left-hand attack. A bass note well below the left hand's other notes around it (the
// bass of oom-pah-pah, the root of a broken chord: lower than every left-hand note near it) leans hardest: it is where a pianist's bar
// starts even when the chord above it does not change.
function leanings(analysis,times,pulse){
  const accent=new Float64Array(times.length);
  const lo=times[0]-pulse*.5,hi=times.at(-1)+pulse*.5;
  const add=(t,w)=>{
    if(t<lo || t>hi)return;
    const x=position(times,t),i=Math.round(x);
    if(Math.abs(x-i)<.35 && i>=0 && i<accent.length)accent[i]+=w;
  };
  const held=n=>n.level*(.4+.6*Math.min(1,n.duration/(4*pulse)));
  // A long tune note leans harder still: a melody holds its longest notes on the strong beats.
  for(const n of analysis.melody)add(n.time,n.level*(.4+.6*Math.min(2,n.duration/(4*pulse))));
  const low=[...analysis.accompaniment].sort((a,b)=>a.time-b.time),groups=[];
  for(let i=0;i<low.length;){
    let j=i,lowest=low[i];
    while(j<low.length && low[j].time-low[i].time<.06){if(low[j].pitch<lowest.pitch)lowest=low[j];j++}
    groups.push({time:low[i].time,lowest});
    i=j;
  }
  groups.forEach((g,k)=>{
    const around=[];
    for(let m=k-1;m>=0 && g.time-groups[m].time<2.5*pulse;m--)around.push(groups[m].lowest.pitch);
    for(let m=k+1;m<groups.length && groups[m].time-g.time<2.5*pulse;m++)around.push(groups[m].lowest.pitch);
    const depth=around.length?Math.max(0,Math.min(1,(Math.min(...around)-g.lowest.pitch)/5)):0;
    if(g.lowest.pitch<55)add(g.lowest.time,.9*held(g.lowest));
    add(g.lowest.time,LOW_BASS*depth*Math.min(1,g.lowest.level/.4));
    add(g.time,.15);
  });
  analysis.chords.forEach((c,k)=>{if(k)add(c.time,CHORD_CHANGE)});
  return accent;
}
const LOW_BASS=1,CHORD_CHANGE=.7;

// How well each place for beat one fits pulses from to to of a stretch: a correlation, so counts
// of different lengths can be compared. Place p means pulses p, p+bar, p+2·bar… start bars.
function phaseFits(accent,weights,from=0,to=accent.length){
  const n=to-from,size=weights.length;
  let mean=0,spread=0;
  for(let i=from;i<to;i++)mean+=accent[i];
  mean/=n;
  for(let i=from;i<to;i++)spread+=(accent[i]-mean)**2;
  return Array.from({length:size},(_,phase)=>{
    const at=i=>weights[((i-phase)%size+size)%size];
    let mw=0,cov=0,vw=0;
    for(let i=from;i<to;i++)mw+=at(i);
    mw/=n;
    for(let i=from;i<to;i++){const w=at(i)-mw;cov+=w*(accent[i]-mean);vw+=w*w}
    return spread && vw?cov/Math.sqrt(spread*vw):0;
  });
}
const strongest=list=>list.reduce((best,v,i)=>v>list[best]+1e-9?i:best,0);
// What it costs to move beat one inside a stretch, against the fit of one bar's worth of pulses
// (judged with the bars either side). Only a lasting, clear lean pays for it.
const MOVE_BEAT_ONE=2;
// Where beat one falls through a stretch. It can move where the music leans clearly and lastingly
// another way, as when the band's pulse counts a rest a pulse or two short. Returns the mean fit
// and each place beat one takes, from which pulse of the stretch (at) on.
function phasePath(accent,weights){
  const size=weights.length,chunks=Math.floor(accent.length/size);
  if(chunks<4){
    const fits=phaseFits(accent,weights),phase=strongest(fits);
    return {fit:fits[phase],changes:[{at:0,phase}]};
  }
  const fits=Array.from({length:chunks},(_,j)=>phaseFits(accent,weights,Math.max(0,(j-1)*size),Math.min(accent.length,(j+2)*size)));
  let score=fits[0].slice();
  const back=[];
  for(let j=1;j<chunks;j++){
    const best=strongest(score);
    back.push(score.map((v,p)=>v>=score[best]-MOVE_BEAT_ONE?p:best));
    score=fits[j].map((f,p)=>f+Math.max(score[p],score[best]-MOVE_BEAT_ONE));
  }
  const path=[strongest(score)];
  for(let j=chunks-2;j>=0;j--)path.unshift(back[j][path[0]]);
  const changes=[{at:0,phase:path[0]}];
  path.forEach((p,j)=>{if(j && p!==path[j-1])changes.push({at:j*size,phase:p})});
  return {fit:path.reduce((sum,p,j)=>sum+fits[j][p],0)/chunks,changes};
}

function swingsPulse(analysis,segments){
  let swing=0,even=0,all=0;
  for(const s of segments){
    if(s.times.length<8)continue;
    const lo=s.times[0],hi=s.times.at(-1);
    for(const n of [...analysis.melody,...analysis.accompaniment]){
      if(n.time<lo || n.time>hi)continue;
      const x=position(s.times,n.time),f=x-Math.floor(x);
      all++;
      if(f>.58 && f<.76)swing++;else if(f>.24 && f<=.58)even++;
    }
  }
  return all>=24 && swing/all>=.15 && swing>=4*even;
}

// The bars of a piece, on the band's pulse (analysis and track from steady() in heavy.js, end the
// last moment to cover). meter picks a time signature or leaves it to the piece ('auto'); shift
// moves every bar line by whole pulses. Returns the pulse times from 0 to the end, which pulse
// each bar starts and ends on, the count used and the one found, and the tempo of its beat.
export function barGrid(analysis,track,end,{meter='auto',shift=0,hint}={}){
  const pulse=analysis.beat>0?analysis.beat:.5;
  let segments=pulseSegments(track,pulse);
  if(!segments.length)segments=[{times:[0]}];
  for(const s of segments)s.accent=leanings(analysis,s.times,pulse);
  const counted=s=>s.times.length>=12 && s.accent.reduce((a,b)=>a+b,0)>.5;
  const scored=METERS.map(m=>{
    const weights=meterWeights(m);
    let total=0,length=0;
    for(const s of segments)if(counted(s) && s.times.length>=m.bar*2){
      total+=Math.max(...phaseFits(s.accent,weights))*s.times.length;
      length+=s.times.length;
    }
    // Each count has its usual pace: a beat of about 0.6 s (100 a minute) in 4/4, a quicker one
    // in 3/4 (a waltz near 140), a dotted-quarter beat near 80 in 6/8 and 12/8. Much faster or
    // slower is less likely.
    const tempo=Math.log(m.beat*pulse/BEAT_SECONDS[m.sig])/.45;
    // A beat quicker than about 175 a minute is a pulse of eighths mistaken for quarters.
    const rushed=Math.max(0,FASTEST_BEAT-m.beat*pulse)*RUSHED;
    // And a plain beat slower than one a second is more often a pulse of eighths read as sixteenths.
    const dragged=m.beat===3?0:Math.max(0,m.beat*pulse-SLOWEST_BEAT)*DRAGGED;
    return {m,fit:length?total/length:0,score:(length?total/length:0)-.15*tempo*tempo/2-rushed-dragged-METER_PRIOR[m.sig]};
  });
  const pick=list=>list.reduce((a,b)=>b.score>a.score?b:a);
  // Notes between the pulses that fall two thirds of the way through them, hardly ever halfway or
  // a third of the way, are swung eighths: the pulse is the beat, a quarter, not an eighth.
  const swung=swingsPulse(analysis,segments);
  const candidates=swung?scored.filter(s=>s.m.unit===4):scored;
  // Where nothing leans clearly any way (a noisy recording), common time is the safest count.
  const clear=Math.max(...candidates.map(s=>s.fit))>=.15;
  const baseline=pick(clear?candidates:candidates.filter(s=>s.m.sig==='4/4'));
  // Only break close calls. A different arrangement can outweigh the song title.
  const matching=candidates.filter(s=>s.m.sig===hint);
  const suggested=matching.length?pick(matching):null;
  const found=suggested && suggested.score>=baseline.score-.09?suggested.m:baseline.m;
  const chosen=candidates.filter(s=>s.m.sig===meter);
  const m=meter==='auto' || !TIME_SIGNATURES.includes(meter)?found:pick(chosen.length?chosen:scored.filter(s=>s.m.sig===meter)).m;
  const weights=meterWeights(m),size=m.bar;
  // A stretch that leans no clear way keeps counting from the one before it.
  for(const s of segments){
    const path=counted(s) && s.times.length>=size*2?phasePath(s.accent,weights):null;
    s.phase=path?.fit>=.2?path.changes[0].phase:null;
    s.moves=s.phase===null?[]:path.changes.slice(1);
  }

  // Join the stretches. A rest is counted through at the tempo either side, taking the count
  // (within a quarter of it) that keeps beat one where the next stretch has it.
  const times=[],anchors=[];
  let anchor=null;
  segments.forEach((s,k)=>{
    if(k){
      const last=times.at(-1),gap=s.times[0]-last;
      const local=(recentGap(segments[k-1].times,pulse)+recentGap(s.times,pulse,false))/2;
      let n=Math.max(1,Math.round(gap/local));
      if(s.phase!==null && anchor!==null){
        let best=null;
        for(let c=Math.max(1,Math.floor(gap/local*.75));c<=Math.ceil(gap/local*1.25);c++){
          if(((times.length-1+c+s.phase-anchor)%size+size)%size)continue;
          if(best===null || Math.abs(c-gap/local)<Math.abs(best-gap/local))best=c;
        }
        if(best!==null)n=best;
      }
      for(let j=1;j<n;j++)times.push(last+gap*j/n);
    }
    const from=times.length;
    times.push(...s.times);
    if(s.phase!==null){
      // Stretches before the first one with a clear lean count back from it.
      if(anchor===null)for(const a of anchors)a.anchor=from+s.phase;
      anchor=from+s.phase;
    }
    anchors.push({from,anchor});
    // Where beat one moves inside the stretch, the bar line moves at the longest gap between
    // pulses nearby (the pause the count went wrong in), leaving one bar of another length.
    for(const move of s.moves){
      let cut=move.at,widest=0;
      for(let i=Math.max(1,move.at-size);i<=Math.min(s.times.length-1,move.at+size);i++){
        const gap=s.times[i]-s.times[i-1];
        if(gap>widest+1e-9){widest=gap;cut=i}
      }
      anchor=from+move.phase;
      anchors.push({from:from+cut,anchor});
    }
  });
  if(anchor===null)for(const a of anchors)a.anchor=0;
  // Count back to the start of the recording, and on past its end.
  const first=times.length>1?times[1]-times[0]:pulse;
  const before=[];
  for(let t=times[0];t>first*.5;){t-=first;before.unshift(t)}
  if(before.length)before[0]=0;else times[0]=0;
  times.unshift(...before);
  const after=times.length>1?times.at(-1)-times.at(-2):pulse;
  while(times.at(-1)<end)times.push(times.at(-1)+after);
  if(times.length<2)times.push(times[0]+pulse);

  // Bar lines: each stretch keeps its own beat one from its first downbeat on.
  const last=times.length-1,downs=new Set([0]);
  const starts=anchors.map(a=>{
    const at=a.anchor+before.length+shift,from=a.from+before.length;
    return {at,first:from+((at-from)%size+size)%size};
  });
  starts[0].first=((starts[0].at%size)+size)%size;
  starts.forEach((s,k)=>{
    const stop=k+1<starts.length?starts[k+1].first:last;
    for(let i=s.first;i<stop;i+=size)downs.add(i);
  });
  const lines=[...downs].filter(i=>i<last).sort((a,b)=>a-b);
  let bars=lines.map((from,k)=>({from,to:lines[k+1]??last}));
  // A sliver of a bar left between two stretches joins the bar before it.
  bars=bars.reduce((out,bar,k)=>{
    if(k && k<bars.length-1 && bar.to-bar.from<size/4)out.at(-1).to=bar.to;
    else out.push(bar);
    return out;
  },[]);
  const gaps=times.slice(1).map((t,k)=>t-times[k]).sort((a,b)=>a-b);
  const beatSeconds=gaps[Math.floor(gaps.length/2)]*m.beat;
  return {times,bars,meter:m,sig:m.sig,found:found.sig,bpm:Math.round(60/beatSeconds),shift};
}

// The same bars on another clock: a transcription in the recording's own time rather than the
// band's steadier one. The count still starts at the start of the recording.
export function retime(grid,clock){
  const times=grid.times.map(clock);
  times[0]=0;
  for(let i=1;i<times.length;i++)if(times[i]<=times[i-1])times[i]=times[i-1]+.01;
  return {...grid,times};
}

// What a note looks like in tab: the fret, how it is reached from the note before on the same
// string (hammer-on, pull-off, slide or bend) and vibrato.
function techniqueMark(n,previous){
  let text=String(n.fret);
  const from=previous.find(m=>m.string===n.string);
  if(from && n.attack && n.attack!=='pick' && from.pitch!==n.pitch){
    const up=n.pitch>from.pitch;
    text=(n.attack==='bend'?'b':n.attack==='slide'?up?'/':'\\':up?'h':'p')+text;
  }
  if(n.vibrato>=.03 && n.fret>0)text+='~';
  return text;
}

// The tab, bar by bar. A bar has a column per pulse, or two where a note falls between pulses.
// Each column has a line for the chord names, one for palm muting if the part has any, and one
// per string from high e down, all as wide as the bar's widest fret mark. groups are what the
// arranger returns, chords [{time,name}], both on the same clock as the grid.
export function tabLayout(groups,grid,chords=[]){
  const {times,bars}=grid;
  const barOf=x=>{
    let lo=0,hi=bars.length-1;
    while(lo<hi){const mid=(lo+hi+1)>>1;if(bars[mid].from<=x+1e-9)lo=mid;else hi=mid-1}
    return lo;
  };
  const at=t=>Math.max(0,Math.round(position(times,t)*2)/2);
  const placed=bars.map(()=>[]);
  groups.forEach((group,index)=>{
    const time=Math.min(...group.map(n=>n.time)),x=at(time);
    placed[barOf(x)].push({x,index,group,time});
  });
  const muted=groups.some(g=>g.some(n=>n.mute>.5));
  let previous=[];
  const laid=bars.map((bar,k)=>{
    const res=placed[k].every(p=>Number.isInteger(p.x))?1:2;
    const count=Math.max(1,(bar.to-bar.from)*res);
    const slots=Array.from({length:count},()=>({strings:Array(6).fill(''),groups:[],time:null,mute:false}));
    const slotOf=x=>Math.min(count-1,Math.max(0,Math.round((x-bar.from)*res)));
    for(const p of placed[k]){
      const slot=slots[slotOf(p.x)];
      slot.groups.push(p.index);
      slot.time??=p.time;
      for(const n of p.group){
        if(!slot.strings[5-n.string])slot.strings[5-n.string]=techniqueMark(n,previous);
        if(n.mute>.5)slot.mute=true;
      }
      previous=p.group;
    }
    const width=Math.max(1,...slots.flatMap(s=>s.strings.map(x=>x.length)))+1;
    // Chord names where the chord changes, and the chord already sounding at the very start.
    const row=Array(count*width).fill(' ');
    const labels=chords.map(c=>({x:at(c.time),name:c.name})).filter(c=>c.x>=bar.from && c.x<bar.to);
    if(k===0 && chords.length && !labels.some(c=>c.x===bar.from)){
      const sounding=chords.findLast(c=>at(c.time)<=bar.from)??chords[0];
      labels.unshift({x:bar.from,name:sounding.name});
    }
    let free=0;
    for(const c of labels){
      const start=Math.max(free,slotOf(c.x)*width);
      [...c.name].forEach((ch,i)=>{if(start+i<row.length)row[start+i]=ch});
      free=start+[...c.name].length+1;
    }
    const chordRow=row.join('');
    for(const [i,slot] of slots.entries()){
      const chunk=chordRow.slice(i*width,(i+1)*width);
      const pm=slot.mute?(i && slots[i-1].mute?'-'.repeat(width):'PM'.padEnd(width,'-')):' '.repeat(width);
      slot.lines=[chunk,...muted?[pm]:[],...slot.strings.map(s=>s.padEnd(width,'-'))];
    }
    return {number:k+1,from:bar.from,to:bar.to,res,width,slots};
  });
  return {bars:laid,muted,rows:muted?8:7};
}

// The tab as a text file: a heading, then lines of bars no wider than about 78 characters, each
// line headed by its first bar's number. names are the strings from high e down.
export function tabText(tab,names,heading=[]){
  const systems=[];
  let line=[],width=0;
  for(const bar of tab.bars){
    const w=bar.slots.length*bar.width+1;
    if(line.length && width+w>75){systems.push(line);line=[];width=0}
    line.push(bar);width+=w;
  }
  if(line.length)systems.push(line);
  let text=heading.join('\n')+'\n';
  for(const system of systems){
    text+='\n';
    for(let r=0;r<tab.rows;r++){
      const string=r-(tab.rows-6);
      const head=string>=0?names[string].padEnd(2)+'|':r===0?String(system[0].number).padEnd(3):'   ';
      const row=head+system.map(bar=>bar.slots.map(s=>s.lines[r]).join('')+(string>=0?'|':' ')).join('');
      text+=(string>=0?row:row.trimEnd())+'\n';
    }
  }
  return text;
}

// Which marks a tab uses, to explain them under its heading.
export function tabLegend(tab){
  const used=new Set();
  for(const bar of tab.bars)for(const slot of bar.slots)for(const s of slot.strings)for(const ch of s)used.add(ch);
  const marks=[['h','h hammer-on'],['p','p pull-off'],['/','/ \\ slide'],['b','b bend up to'],['~','~ vibrato']]
    .filter(([ch])=>used.has(ch) || (ch==='/' && used.has('\\'))).map(m=>m[1]);
  if(tab.muted)marks.push('PM palm mute');
  return marks.join(' · ');
}
