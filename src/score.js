// Piano sheet music from a transcription. The notes of a recording, counted into the bars that
// tab.js finds, become a grand staff written the way a pianist expects to read it: every note on
// the beat the pianist meant rather than the moment it sounded, spelled for its key and its
// harmony, given to the hand that plays it, a held tune written over the notes that move under
// it, and note values, rests, ties and beams that show where the beats are.
// Pure data: musicxml.js writes the score out and sheet.js draws it.
import {position} from './tab.js';
import {clamp} from './heavy.js';

// Ticks per quarter note. Every value used here is a whole number of ticks: a 32nd is 6, a
// triplet eighth 16, a sextuplet sixteenth 8.
export const DIV=48;
const middleOf=list=>{
  if(!list.length)return NaN;
  const s=[...list].sort((a,b)=>a-b);
  return s[Math.floor(s.length/2)];
};
const average=list=>list.length?list.reduce((a,b)=>a+b,0)/list.length:0;

// ---------------------------------------------------------------------------------------------
// Spelling. A spelling is a place on the line of fifths: C is 0, G 1, D 2, F -1, B♭ -2, F♯ 6,
// C♯ 7, A♭ -4, F𝄪 13. Neighbours on the line sound good together, so a chord's notes sit close.
const STEPS='CDEFGAB';
export function spell(q){
  const alter=Math.floor((q+1)/7);
  return {step:STEPS[(((q-7*alter)*4)%7+7)%7],alter};
}
export const pitchClassOf=q=>((q*7)%12+12)%12;
// The ways to write a pitch class: two or three neighbours twelve fifths apart (C♯ or D♭).
const waysToWrite=pc=>{const base=pc*7%12;return [base-24,base-12,base,base+12].filter(q=>q>=-15 && q<=19)};
export function octaveOf(midi,alter){return Math.floor((midi-alter)/12)-1}
export function noteName(q,midi){
  const {step,alter}=spell(q);
  return step+(['𝄫','♭','','♯','𝄪'][alter+2]??'')+(midi===undefined?'':octaveOf(midi,alter));
}

// Key signatures by tonic pitch class, choosing the usual spelling of each key: D♭ major rather
// than C♯, E♭ minor rather than D♯, G♯ minor rather than A♭.
const MAJOR_SIG=[0,-5,2,-3,4,-1,6,1,-4,3,-2,5];
const MINOR_SIG=[-3,4,-1,-6,1,-4,3,-2,5,0,-5,2];
export function keyOf(tonic,mode){
  const fifths=(mode==='minor'?MINOR_SIG:MAJOR_SIG)[((tonic%12)+12)%12];
  const q=fifths+(mode==='minor'?3:0),{step,alter}=spell(q);
  return {tonic:((tonic%12)+12)%12,mode,fifths,q,name:step+(alter>0?'♯':alter<0?'♭':'')+' '+mode};
}
// How each step of a key is usually written, as fifths from its tonic, for every semitone above
// it. In a major key: the raised tonic and fourth (secondary leading tones), the lowered third,
// sixth and seventh (borrowed from the minor). In a minor key: the Neapolitan second, the major
// third of a Picardy close, the raised fourth, sixth and seventh of the melodic and harmonic minor.
const MAJOR_STEPS=[0,7,2,-3,4,-1,6,1,-4,3,-2,5];
const MINOR_STEPS=[0,-5,2,-3,4,-1,6,1,-4,3,-2,5];
const expected=(pc,key)=>key.q+(key.mode==='minor'?MINOR_STEPS:MAJOR_STEPS)[((pc-key.tonic)%12+12)%12];
// The middle of a key on the line of fifths: the middle of its signature, a little sharper in a
// minor key, where the raised sixth and seventh are part of the scale.
const centreOf=key=>key.fifths+2+(key.mode==='minor'?1:0);

// Krumhansl and Kessler's key profiles: how strongly each step of a major or minor key is felt.
const MAJOR_PROFILE=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR_PROFILE=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function correlate(hist,profile,tonic){
  const hm=average(hist),pm=average(profile);
  let cov=0,vh=0,vp=0;
  for(let i=0;i<12;i++){
    const h=hist[i]-hm,p=profile[((i-tonic)%12+12)%12]-pm;
    cov+=h*p;vh+=h*h;vp+=p*p;
  }
  return vh && vp?cov/Math.sqrt(vh*vp):0;
}
// All 24 keys, scored against a histogram of pitch classes: major keys first, then minor.
function keyScores(hist){
  const out=[];
  for(const [mode,profile] of [['major',MAJOR_PROFILE],['minor',MINOR_PROFILE]])
    for(let t=0;t<12;t++)out.push({tonic:t,mode,score:correlate(hist,profile,t)});
  return out;
}
// How much each pitch class sounds: held and loud notes count more, and a bass note more again,
// since the bass carries the harmony.
function histogram(notes){
  const hist=Array(12).fill(0);
  for(const n of notes)hist[n.pitch%12]+=Math.min(n.duration,2)*(.2+n.level)*(n.pitch<55?1.5:1);
  return hist;
}
// The key of a whole piece. A piece usually ends, and often starts, on its tonic in the bass.
export function findKey(notes,hint){
  if(!notes.length)return keyOf(0,'major');
  const scores=keyScores(histogram(notes));
  const sorted=[...notes].sort((a,b)=>a.time-b.time),end=sorted.at(-1).time;
  const lowest=list=>list.reduce((a,b)=>b.pitch<a.pitch?b:a,list[0]);
  const last=lowest(sorted.filter(n=>n.time>=end-2.5)),first=lowest(sorted.filter(n=>n.time<=sorted[0].time+2));
  for(const s of scores){
    if(hint===s.tonic+" "+s.mode)s.score+=.025;
    if(last && last.pitch%12===s.tonic)s.score+=.06;
    if(first && first.pitch%12===s.tonic)s.score+=.03;
  }
  const best=scores.reduce((a,b)=>b.score>a.score?b:a);
  return {...keyOf(best.tonic,best.mode),confidence:+best.score.toFixed(3)};
}

// Where the key changes for a while: an eight-bar window around every bar is scored against all
// 24 keys and one path through them is chosen, at a cost for every change, so a key has to hold
// for about eight bars to be written. Returns the key from each bar on.
function keyRegions(barNotes,home){
  const n=barNotes.length;
  if(n<16)return barNotes.map(()=>home);
  const hists=barNotes.map(histogram);
  const fits=hists.map((_,i)=>{
    const h=Array(12).fill(0);
    for(let j=Math.max(0,i-3);j<=Math.min(n-1,i+4);j++)for(let k=0;k<12;k++)h[k]+=hists[j][k];
    return h.some(x=>x>0)?keyScores(h).map(s=>s.score):null;
  });
  const keys=keyScores(Array(12).fill(1)).map(s=>keyOf(s.tonic,s.mode));
  const homeIndex=keys.findIndex(k=>k.tonic===home.tonic && k.mode===home.mode);
  const CHANGE=2.2;
  let score=keys.map((_,k)=>k===homeIndex?.5:0);
  const back=[];
  for(let i=0;i<n;i++){
    const fit=fits[i]??keys.map(()=>0);
    const top=score.indexOf(Math.max(...score));
    back.push(score.map((v,k)=>v>=score[top]-CHANGE?k:top));
    score=score.map((v,k)=>Math.max(v,score[top]-CHANGE)+fit[k]+(k===homeIndex?.04:0));
  }
  const path=[score.indexOf(Math.max(...score))];
  for(let i=n-1;i>0;i--)path.unshift(back[i][path[0]]);
  // Short visits are folded back into the key around them.
  const regions=[];
  path.forEach((k,i)=>{if(regions.at(-1)?.k===k)regions.at(-1).to=i+1;else regions.push({k,from:i,to:i+1})});
  for(let r=0;r<regions.length;r++){
    if(regions.length>1 && regions[r].to-regions[r].from<8){
      const into=r?regions[r-1]:regions[r+1];
      into.from=Math.min(into.from,regions[r].from);into.to=Math.max(into.to,regions[r].to);
      regions.splice(r,1);r=-1;
    }
  }
  const out=[];
  for(const r of regions)for(let i=r.from;i<r.to;i++)out.push(keys[r.k]);
  return out;
}

// The spelling of every note: each chord's notes chosen together, close to the key and to what
// has just been played, agreeing with the harmony under them (a G♯ in an E major chord, an A♭ in
// an F minor one). Then a chromatic note in a line is spelled as a step to where it goes: rising
// lines take sharps and falling ones flats, and a leading tone reads as a second below its goal.
function spellAll(groups,keyAt,chordAt,lines,beatTicks){
  let cog=null;
  const harmony=localHarmony(groups,beatTicks);
  for(const group of groups){
    const key=keyAt(group.tick),centre=centreOf(key);
    if(cog===null)cog=centre;
    const middle=centre+.5*(cog-centre),chord=harmony.get(group)??chordAt(group.time);
    for(const n of group.notes)n.chord=chord;
    const chordSpelling=chord?spellChord(chord,key):null;
    const pcs=[...new Set(group.notes.map(n=>n.pitch%12))];
    const options=pcs.map(pc=>waysToWrite(pc).sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle)).slice(0,2));
    let best=null;
    const walk=(i,chosen)=>{
      if(i===pcs.length){
        let cost=0;
        chosen.forEach((q,j)=>{
          cost+=(q===expected(pcs[j],key)?0:1)+.25*Math.abs(q-middle);
          if(chordSpelling?.has(pcs[j]) && chordSpelling.get(pcs[j])!==q)cost+=chord.heard?1.6:.8;
        });
        cost+=.3*Math.max(0,Math.max(...chosen)-Math.min(...chosen)-6);
        if(!best || cost<best.cost)best={cost,chosen:[...chosen]};
        return;
      }
      for(const q of options[i]){chosen.push(q);walk(i+1,chosen);chosen.pop()}
    };
    walk(0,[]);
    const byPc=new Map(pcs.map((pc,j)=>[pc,best.chosen[j]]));
    for(const n of group.notes)n.q=byPc.get(n.pitch%12);
    const weight=group.notes.reduce((s,n)=>s+n.level,0);
    const average=group.notes.reduce((s,n)=>s+n.q*n.level,0)/(weight||1);
    cog+=(average-cog)*clamp(weight*.12,.05,.35);
  }
  // A chromatic note in a line, moving a semitone to the next, is a step to it: G♯ up to A, A♭
  // down to G. The same pitch in the same chord follows it.
  for(const line of lines)for(let i=0;i+1<line.length;i++){
    const a=line[i],b=line[i+1],key=keyAt(a.tick);
    if(a.q>=key.fifths-1 && a.q<=key.fifths+5)continue;
    // A note of the chord under it keeps the chord's spelling: the F♯ of D7 falling to F, the
    // A♭ of a Neapolitan chord rising to A.
    if(a.chord && spellChord(a.chord,key).get(a.pitch%12)===a.q)continue;
    const step=b.pitch-a.pitch;
    if(Math.abs(step)!==1)continue;
    const q=b.q+(step>0?5:-5);
    if(Math.abs(q-centreOf(key))>9 || q===a.q)continue;
    for(const n of a.group?.notes??[a])if(n.pitch%12===a.pitch%12)n.q=q;
  }
}
// The chord each attack sounds in, heard from the notes around it: everything struck in its beat
// and still sounding there, weighed by how long and loud, the lowest note counting extra. A
// major or minor triad (a seventh over a major one makes it a dominant seventh) whose third is
// there; none if nothing fits clearly. The band's chords are coarser than a beat.
function localHarmony(groups,beatTicks){
  const out=new Map();
  groups.forEach((g,i)=>{
    // The beat the attack is in, and more lightly the beat before it.
    const here=Math.floor(g.tick/beatTicks)*beatTicks,from=here-beatTicks,to=here+beatTicks;
    const weights=Array(12).fill(0);
    let total=0,lowest=null;
    const take=n=>{
      const end=n.endTick??to,start=n.tick??from;
      const overlap=Math.max(0,Math.min(to,end)-Math.max(here,start))+.6*Math.max(0,Math.min(here,end)-Math.max(from,start));
      if(overlap<=0)return;
      const w=overlap/beatTicks*(.3+n.level);
      weights[n.pitch%12]+=w;total+=w;
      if(!lowest || n.pitch<lowest.pitch)lowest=n;
    };
    for(let j=i;j>=0 && groups[j].tick>from-8*beatTicks;j--)for(const n of groups[j].notes)take({...n,tick:groups[j].tick});
    for(let j=i+1;j<groups.length && groups[j].tick<to;j++)for(const n of groups[j].notes)take({...n,tick:groups[j].tick});
    if(total<=0)return;
    let best=null;
    for(let root=0;root<12;root++)for(const minor of [false,true]){
      const third=(root+(minor?3:4))%12,fifth=(root+7)%12,seventh=(root+10)%12;
      if(!weights[third])continue;
      const inside=weights[root]+.9*weights[third]+.8*weights[fifth]+(minor?0:.5*weights[seventh]);
      const outside=total-weights[root]-weights[third]-weights[fifth]-(minor?0:weights[seventh]);
      const score=(inside-.6*outside)/total+(lowest.pitch%12===root?.25:0);
      if(!best || score>best.score)best={score,root,minor};
    }
    if(best && best.score>=.55)out.set(g,{root:best.root,minor:best.minor,heard:true});
  });
  return out;
}
// A triad spelled in thirds, its root written so its notes sit nearest the key: E G♯ B and D♭ F
// A♭ in C major. Returns the spelling of each pitch class in it.
function spellChord(chord,key){
  const third=chord.minor?-3:4,centre=centreOf(key);
  let best=null;
  for(const root of waysToWrite(chord.root)){
    const tones=[root,root+third,root+1];
    const cost=tones.reduce((s,q)=>s+Math.abs(q-centre),0);
    if(!best || cost<best.cost)best={cost,tones};
  }
  return new Map(best.tones.map(q=>[pitchClassOf(q),q]));
}

// A grace note is a step to its main note: a different letter a second (or third) away.
function spellGraces(groups,keyAt){
  for(const g of groups)for(const n of g.graces??[]){
    const target=g.notes.at(-1),gap=Math.abs(target.pitch-n.pitch),letters=gap<=2?1:2;
    const letter=q=>'CDEFGAB'.indexOf(spell(q).step)+7*octaveOf(q===target.q?target.pitch:n.pitch,spell(q).alter);
    const ways=waysToWrite(n.pitch%12).filter(q=>Math.abs(letter(q)-letter(target.q))===letters);
    n.q=ways.sort((a,b)=>Math.abs(a-target.q)-Math.abs(b-target.q))[0]??expected(n.pitch%12,keyAt(g.tick));
  }
}

// ---------------------------------------------------------------------------------------------
// Cleaning. Basic Pitch hears a piano note's overtones as notes of their own: the octave, twelfth
// or double octave above it, struck with it or while it rings, and clearly softer. A real octave
// is struck together and nearly as loud, or comes inside a chord voiced around it. A soft note struck later over a ringing bass is an
// overtone only if it comes alone and very faint: the after-beat chords of a waltz and the notes
// of a broken chord are played softly over the pedalled bass, and they are real. It also splits
// one strike into a faint stir and the strike, and reports short faint blips.
function withoutOvertones(sorted){
  const over=(n,m)=>m!==n && [12,19,24].includes(n.pitch-m.pitch);
  const alone=(n,i,m)=>{
    for(let j=i-1;j>=0 && n.time-sorted[j].time<.05;j--)if(!over(sorted[j],m) && sorted[j]!==m)return false;
    for(let j=i+1;j<sorted.length && sorted[j].time-n.time<.05;j++)if(!over(sorted[j],m))return false;
    return true;
  };
  return sorted.filter((n,i)=>{
    for(let j=i;j>=0 && n.time-sorted[j].time<4;j--){
      const m=sorted[j];
      if(!over(n,m))continue;
      if(n.time-m.time<.06 && n.level<m.level*(alone(n,i,m)?.72:.5))return false;
      if(m.time<n.time-.06 && m.time+m.duration>n.time && n.level<.3 && n.level<m.level*.7 && alone(n,i,m))return false;
    }
    for(let j=i+1;j<sorted.length && sorted[j].time-n.time<.06;j++)
      if(over(n,sorted[j]) && n.level<sorted[j].level*(alone(n,i,sorted[j])?.72:.5))return false;
    return true;
  });
}
export function cleanNotes(raw){
  const list=raw.filter(n=>Number.isFinite(n.time+n.pitch+n.duration+n.level) && n.duration>0 && n.time>=0)
    .map(n=>({time:n.time,pitch:Math.round(n.pitch),duration:n.duration,level:clamp(n.level,0,1)}))
    .filter(n=>n.pitch>=21 && n.pitch<=108)
    .sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  const out=[],last=new Map();
  for(const n of withoutOvertones(list)){
    const prev=last.get(n.pitch),gap=prev?n.time-prev.time:Infinity;
    if(prev && (gap<.09 || (gap<.2 && prev.level<.36 && n.level>prev.level*1.15))){
      const end=Math.max(prev.time+prev.duration,n.time+n.duration);
      if(prev.level<.36 && n.level>prev.level*1.15)prev.time=n.time;
      prev.duration=end-prev.time;prev.level=Math.max(prev.level,n.level);
      continue;
    }
    const note={...n};
    out.push(note);last.set(n.pitch,note);
  }
  return out.filter(n=>!(n.duration<.1 && n.level<.25)).sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
}

// Notes struck together (within 50 ms of the first) are one attack.
function strikes(notes,tolerance=.05){
  const groups=[];
  for(const n of notes){
    const g=groups.at(-1);
    if(g && n.time-g.time<=tolerance)g.notes.push(n);
    else groups.push({time:n.time,notes:[n]});
  }
  for(const g of groups)g.notes.sort((a,b)=>a.pitch-b.pitch);
  return groups;
}
// A rolled chord: three or more notes struck upward in quick succession (each within 55 ms of the
// last, 200 ms in all) across at least an octave, all still sounding at the top. It is written as
// one chord with a wavy line, on the beat where the roll starts.
function rollChords(groups){
  const out=[];
  for(let i=0;i<groups.length;){
    let j=i+1;
    while(j<groups.length && groups[j].time-groups[j-1].time<.055 && groups[j].time-groups[i].time<.2
      && groups[j].notes[0].pitch>groups[j-1].notes.at(-1).pitch)j++;
    const run=groups.slice(i,j),notes=run.flatMap(g=>g.notes);
    const top=Math.max(...run.at(-1).notes.map(n=>n.time));
    if(run.length>=3 && notes.at(-1).pitch-notes[0].pitch>=12 && notes.every(n=>n.time+n.duration>=top))
      out.push({time:run[0].time,notes,arpeggiate:true});
    else out.push(...run);
    i=j;
  }
  return out;
}
// A grace note: a single short note just before a note of the tune, a step or two from it,
// too close to it to be a note of its own. It is written small, slashed, before that note.
function graceNotes(groups){
  const out=[];
  for(let i=0;i<groups.length;i++){
    const g=groups[i],next=groups[i+1];
    const n=g.notes[0],target=next?.notes.at(-1);
    if(g.notes.length===1 && next && n.pitch>=60 && n.duration<.11 && next.time-g.time>=.03 && next.time-g.time<.12
      && Math.abs(target.pitch-n.pitch)>=1 && Math.abs(target.pitch-n.pitch)<=3 && n.level>=.3 && target.level>=n.level*.9){
      (next.graces??=[]).push(n);
      continue;
    }
    out.push(g);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Beats. The bars' pulses come from the band's beat moved back onto the recording's clock, which
// follows the pianist only roughly. Each beat is moved onto the attack the pianist meant for it,
// where there is one: a strong attack near the beat (a bass note, a loud chord, the tune), at a
// cost for every change of pace from the beat before, so rubato is followed and stray notes are
// not. The pulses inside a beat keep their place between its new start and end.
function beatSpans(grid){
  const spans=[];
  grid.bars.forEach((bar,b)=>{
    for(let p=bar.from;p<bar.to;p+=grid.meter.beat)spans.push({p0:p,p1:Math.min(p+grid.meter.beat,bar.to),bar:b});
  });
  return spans;
}
function followBeats(times,spans,groups){
  const n=spans.length,starts=spans.map(s=>times[s.p0]),end=times[spans.at(-1).p1];
  const at=j=>j<n?starts[j]:end;
  const salience=g=>Math.min(2,g.notes.reduce((s,x)=>s+x.level,0))+(g.notes[0].pitch<55?.4:0)+(g.notes.at(-1).level>=.5?.2:0);
  const candidates=starts.map((t,j)=>{
    const before=j?t-starts[j-1]:at(j+1)-t,after=at(j+1)-t,reach=.28*Math.min(before,after);
    const list=[{t,gain:0}];
    for(const g of groups){
      if(g.time<t-reach)continue;
      if(g.time>t+reach)break;
      list.push({t:g.time,gain:salience(g)-3*((g.time-t)/Math.min(before,after))**2});
    }
    return list;
  });
  // Skip to the first group near each beat quickly.
  let score=candidates[0].map(c=>c.gain);
  const back=[];
  for(let j=1;j<n;j++){
    const expect=starts[j]-starts[j-1],prev=candidates[j-1];
    const row=[],from=[];
    for(const c of candidates[j]){
      let best=-Infinity,arg=0;
      prev.forEach((p,i)=>{
        const gap=c.t-p.t;
        const s=score[i]+(gap>.35*expect?-4*Math.log(gap/expect)**2:-50);
        if(s>best){best=s;arg=i}
      });
      row.push(best+c.gain);from.push(arg);
    }
    score=row;back.push(from);
  }
  const pick=[score.indexOf(Math.max(...score))];
  for(let j=n-1;j>0;j--)pick.unshift(back[j-1][pick[0]]);
  const moved=pick.map((c,j)=>candidates[j][c].t);
  const out=[...times];
  spans.forEach((s,j)=>{
    const a0=times[s.p0],a1=times[s.p1],b0=moved[j],b1=j+1<n?moved[j+1]:times[s.p1];
    for(let p=s.p0;p<s.p1;p++)out[p]=b0+(times[p]-a0)*(b1-b0)/((a1-a0)||1);
  });
  for(let i=1;i<out.length;i++)if(out[i]<=out[i-1])out[i]=out[i-1]+.005;
  return out;
}

// Regular bars. The band's count can drop or add a pulse where the music pauses, leaving a bar of
// seven eighths in a piece in four. A score keeps its time signature: after the pickup, bars of
// another length are gathered until they make whole bars again, and their pulses are spaced
// evenly through the time they cover.
export function regularBars(grid){
  const {times,bars,meter}=grid,size=meter.bar;
  if(bars.length<2)return grid;
  const at=x=>{const i=Math.min(times.length-2,Math.floor(x));return times[i]+(times[i+1]-times[i])*(x-i)};
  const out=[0],kept=[];
  let p=0;
  const emit=(from,to,count)=>{
    for(let b=0;b<count;b++){
      kept.push({from:p,to:p+size});
      for(let k=1;k<=size;k++)out.push(at(from+(to-from)*(b*size+k)/(count*size)));
      p+=size;
    }
  };
  // The first bar keeps its length: a short one is the pickup.
  const first=bars[0];
  kept.push({from:0,to:first.to-first.from});
  for(let i=first.from+1;i<=first.to;i++)out.push(times[i]);
  p=first.to-first.from;
  let pending=null;
  for(const bar of bars.slice(1)){
    const length=bar.to-bar.from;
    if(length===size && !pending){emit(bar.from,bar.to,1);continue}
    pending=pending?{from:pending.from,to:bar.to}:{from:bar.from,to:bar.to};
    const total=pending.to-pending.from;
    if(total>=size*.75 && Math.abs(total/size-Math.round(total/size))<=.25){
      emit(pending.from,pending.to,Math.max(1,Math.round(total/size)));pending=null;
    }
  }
  if(pending){
    const total=pending.to-pending.from;
    emit(pending.from,pending.to,Math.max(1,Math.round(total/size)));
  }
  return {...grid,times:out,bars:kept};
}

// Swing: in a simple time, the notes between the beats land about two thirds of the way through
// the beat, rarely halfway and rarely a third of the way. They are written as straight eighths
// under a "Swing" marking, as a jazz pianist reads them.
function swung(fractions){
  const off=fractions.filter(f=>f>.2 && f<.85);
  if(off.length<16)return false;
  const count=(a,b)=>off.filter(f=>f>=a && f<b).length;
  return count(.58,.77)>=off.length*.55 && count(.42,.58)<=off.length*.2 && count(.24,.42)<=off.length*.15;
}
const unswing=f=>f<=2/3?f*.75:.5+(f-2/3)*1.5;

// The ways a beat can be divided, each with a cost for how unusual it is to read. A beat of a
// simple time divides in two, four or eight, or into triplets and sextuplets; a dotted beat of a
// compound time into three, six or twelve, or into duplets. A beat cut short by a bar of another
// length divides only in halves of its pulses.
const SIMPLE=[[2,0],[4,1.5],[3,2.5],[6,4.5],[8,6]],COMPOUND=[[3,0],[6,1.5],[2,3],[12,6],[4,5]];
// A division that needs tuplets: threes in a simple time, twos or fours in a compound one.
const irregular=(g,compound)=>compound?g%3!==0:g%3===0;

// Every attack's tick: per beat, the division that fits its attacks best, at a cost for unusual
// divisions and for switching between triplets and straight notes from beat to beat.
function quantize(groups,times,spans,meter,pulseTicks,swing){
  const located=groups.map(g=>{
    const x=position(times,g.time);
    let k=spans.findIndex(s=>s.p1>x);
    if(k<0)k=spans.length-1;
    const s=spans[k];
    return {g,k,f:clamp((x-s.p0)/(s.p1-s.p0),0,.9999)};
  });
  const bySpan=spans.map(()=>[]);
  for(const l of located)bySpan[l.k].push(l);
  const optionsFor=s=>{
    const length=s.p1-s.p0;
    if(length!==meter.beat)return [[length,0],[length*2,1],[length*4,2]];
    return meter.beat===3?COMPOUND:SIMPLE;
  };
  const warp=(s,f)=>swing && s.p1-s.p0===meter.beat?unswing(f):f;
  const costs=spans.map((s,k)=>{
    const seconds=times[s.p1]-times[s.p0];
    const sigma=Math.sqrt(.06**2+(.03/Math.max(.08,seconds))**2);
    return optionsFor(s).map(([g,penalty])=>{
      // Notes faster than about a tenth of a second are rare in what a pianist reads: a division
      // finer than that needs more evidence.
      let cost=penalty+Math.max(0,.11-seconds/g)*60;
      const seen=new Set();
      for(const l of bySpan[k]){
        const f=warp(s,l.f),snap=Math.round(f*g)/g;
        cost+=((f-snap)/sigma)**2/2;
        if(seen.has(snap))cost+=2.5;
        seen.add(snap);
      }
      return {g,cost};
    });
  });
  // One path through the beats.
  let score=costs[0].map(c=>c.cost);
  const back=[];
  for(let k=1;k<spans.length;k++){
    const prevOpts=costs[k-1],compound=meter.beat===3;
    const row=[],from=[];
    for(const c of costs[k]){
      let best=Infinity,arg=0;
      prevOpts.forEach((p,i)=>{
        const s=score[i]+(irregular(p.g,compound)!==irregular(c.g,compound)?.8:0);
        if(s<best){best=s;arg=i}
      });
      row.push(best+c.cost);from.push(arg);
    }
    score=row;back.push(from);
  }
  const pick=[score.indexOf(Math.min(...score))];
  for(let k=spans.length-1;k>0;k--)pick.unshift(back[k-1][pick[0]]);
  const division=pick.map((i,k)=>costs[k][i].g);
  const tickOf=(k,f)=>Math.round((spans[k].p0+f*(spans[k].p1-spans[k].p0))*pulseTicks);
  for(const l of located){
    const s=spans[l.k],g=division[l.k],snap=Math.round(warp(s,l.f)*g)/g;
    l.g.tick=snap>=1?(l.k+1<spans.length?tickOf(l.k+1,0):tickOf(l.k,1)):tickOf(l.k,snap);
  }
  // Where a moment ends: on the division of the beat it falls in.
  const tickAt=t=>{
    const x=position(times,t);
    let k=spans.findIndex(s=>s.p1>x);
    if(k<0)return tickOf(spans.length-1,1);
    const s=spans[k],g=division[k],f=clamp(warp(s,(x-s.p0)/(s.p1-s.p0)),0,1);
    return tickOf(k,Math.round(f*g)/g);
  };
  return {division,tickAt};
}

// ---------------------------------------------------------------------------------------------
// Hands. Every attack is cut between the hands at one place, its lower notes to the left and its
// upper notes to the right, choosing the cuts for the whole piece together (a beam search): each
// hand stays within a tenth and five fingers, near its own register, and near where it just was,
// and the tune stays in the right hand.
// The right hand cannot reach far under a tune note it still holds: a note more than a tenth
// below it goes to the left hand, which is how a pianist plays a held melody over a moving bass.
function assignHands(groups,tune){
  let paths=[{cost:0,lh:48,rh:72,lt:-9,rt:-9,cut:null,prev:null,top:null,lr:[],rr:[]}];
  const span=list=>list.length?list.at(-1).pitch-list[0].pitch:0;
  // Where a hand has just been: the notes it struck in the last second and a half. A note inside
  // that range (the top of a broken chord, a turn in the tune) costs nothing to reach.
  const recent=(list,notes,time)=>[...list.filter(n=>time-n.time<1.5),...notes].slice(-10);
  const handCost=(list,left,pos,last,time,top,around)=>{
    if(!list.length)return 0;
    let cost=0;
    const s=span(list);
    if(s>16)cost+=4+(s-16)*3;else if(s>14)cost+=(s-14)*1.2;else if(s>12)cost+=(s-12)*.25;
    if(list.length>5)cost+=10*(list.length-5);
    for(const n of list)cost+=left?Math.max(0,n.pitch-62)*.3+Math.max(0,n.pitch-69)*.8:Math.max(0,60-n.pitch)*.5+Math.max(0,54-n.pitch)*.8;
    const near=around.filter(n=>time-n.time<1.5);
    if(near.length){
      let lo=Infinity,hi=-Infinity;
      for(const n of near){lo=Math.min(lo,n.pitch);hi=Math.max(hi,n.pitch)}
      cost+=.1*Math.max(0,lo-list[0].pitch,list.at(-1).pitch-hi);
    }else{
      const centre=(list[0].pitch+list.at(-1).pitch)/2;
      cost+=.06*Math.abs(centre-pos)*(time-last<2?1:.4);
    }
    // The tune hint counts only for the top note sounding: a note under a held tune note is not
    // the tune, whatever the tune tracker heard.
    const heldOver=n=>top && top.time+Math.min(top.duration,2.5)>time+.08 && top.pitch>n.pitch+2;
    if(!left)for(const n of list)if(tune.has(n) && !heldOver(n))cost-=.6;
    if(left)for(const n of list)if(tune.has(n) && !heldOver(n))cost+=1.5;
    // Held under the tune: the reach from the held note down to this attack's lowest note.
    if(!left && heldOver(list.at(-1))){
      const reach=top.pitch-list[0].pitch;
      if(reach>11)cost+=1+(reach-11)*.5;
    }
    return cost;
  };
  for(const g of groups){
    const next=[];
    for(const p of paths)for(let cut=0;cut<=g.notes.length;cut++){
      const L=g.notes.slice(0,cut),R=g.notes.slice(cut);
      const cost=p.cost+handCost(L,true,p.lh,p.lt,g.time,p.top,p.lr)+handCost(R,false,p.rh,p.rt,g.time,p.top,p.rr);
      const high=R.at(-1);
      next.push({cost,cut,prev:p,lr:L.length?recent(p.lr,L,g.time):p.lr,rr:R.length?recent(p.rr,R,g.time):p.rr,
        lh:L.length?(L[0].pitch+L.at(-1).pitch)/2:p.lh,lt:L.length?g.time:p.lt,
        rh:R.length?(R[0].pitch+R.at(-1).pitch)/2:p.rh,rt:R.length?g.time:p.rt,
        top:high && (!p.top || p.top.time+p.top.duration<=g.time+.08 || high.pitch>=p.top.pitch)?high:p.top});
    }
    next.sort((a,b)=>a.cost-b.cost);
    const kept=[],seen=new Set();
    for(const p of next){
      const id=p.cut+':'+Math.round(p.lh)+':'+Math.round(p.rh);
      if(seen.has(id))continue;
      seen.add(id);kept.push(p);
      if(kept.length>=20)break;
    }
    paths=kept;
  }
  let p=paths[0];
  for(let i=groups.length-1;i>=0;i--){
    groups[i].notes.forEach((n,j)=>n.hand=j<p.cut?'L':'R');
    p=p.prev;
  }
}

// ---------------------------------------------------------------------------------------------
// Voices. A staff's attacks become events, each lasting until the next attack in its voice, or
// until it is let go if a clear rest of a beat or more follows. In the right hand, a tune note
// held while softer notes move under it keeps its own voice (stems up) over them (stems down).
// A note let go well before the next one leaves a rest, but only from the next beat on: a note
// ends on a beat, so the rests after it are whole beats rather than scraps of one.
// In 6/8 a note may also end on an eighth inside the beat, leaving a quarter rest: the breath
// after a dotted quarter.
function voiceEvents(list,beatTicks){
  list.sort((a,b)=>a.tick-b.tick);
  const compound=beatTicks===72,step=compound?beatTicks/3:beatTicks;
  list.forEach((e,i)=>{
    const next=list[i+1]?.tick??Infinity;
    const release=Math.max(e.tick+e.step,Math.max(...e.notes.map(n=>n.endTick)));
    const onBeat=Math.ceil(release/beatTicks)*beatTicks,onStep=Math.ceil(release/step)*step;
    e.end=next-onBeat>=beatTicks?onBeat:compound && next-onStep>=2*step && onStep>e.tick?onStep:next;
    if(!Number.isFinite(e.end))e.end=onBeat;
  });
  return list;
}
function splitRight(events,beatTicks){
  const upper=[],lower=[];
  let held=null;
  for(const e of events){
    const top=e.notes.at(-1);
    // A held tune note: still sounding, a few steps above this attack, and at least as loud. The
    // tune comes back up after it, so these are notes under it rather than the tune moving down.
    // (A pianist lets the held note go a little early, as the last note under it sounds.)
    const under=held && held.endTick>e.tick+Math.min(e.step,beatTicks)/3 && top.pitch<held.note.pitch-2 && top.level<=held.note.level*1.05
      && events.some(x=>x.tick>e.tick && x.tick<=e.tick+2*beatTicks && x.notes.at(-1).pitch>=held.note.pitch-4);
    if(under){lower.push({...e});continue}
    upper.push({...e,notes:[top]});
    if(e.notes.length>1)lower.push({...e,notes:e.notes.slice(0,-1)});
    held={note:top,endTick:top.endTick};
  }
  voiceEvents(upper,beatTicks);voiceEvents(lower,beatTicks);
  // Notes under the tune that move with it join it as a chord.
  const byTick=new Map(upper.map(e=>[e.tick,e]));
  const rest=[];
  for(const e of lower){
    const u=byTick.get(e.tick);
    const close=u && Math.abs(u.end-e.end)<=Math.max(beatTicks/2,(u.end-u.tick)*.25);
    if(close){u.notes=[...e.notes,...u.notes].sort((a,b)=>a.pitch-b.pitch);u.arpeggiate||=e.arpeggiate}
    else rest.push(e);
  }
  // Re-time the lower voice now that some of it has joined the tune.
  voiceEvents(rest,beatTicks);
  for(const e of rest){
    const u=byTick.get(e.tick);
    if(u)e.notes=e.notes.filter(n=>!u.notes.some(m=>m.pitch===n.pitch));
  }
  return {upper,lower:rest.filter(e=>e.notes.length)};
}

// ---------------------------------------------------------------------------------------------
// Note values. A stretch of one note or rest is written as the fewest values that still show the
// beats: a value may span several beats only from a beat, never across the middle of a bar of
// four (except a half note on beat two between quarters), and off the beat only within it (except
// the eighth–quarter–eighth syncopation). Rests are stricter: no dotted rests in a simple time and
// none that hide a beat, but a half rest on beat one or three of a bar of four.
const VALUES=[[192,'whole',0],[144,'half',1],[96,'half',0],[72,'quarter',1],[48,'quarter',0],[36,'eighth',1],[24,'eighth',0],[18,'16th',1],[12,'16th',0],[6,'32nd',0]];
function fits(p,v,rest,bar){
  if(p+v>bar.length)return false;
  const B=bar.beatTicks,within=p%B,middle=bar.middle;
  const crossesMiddle=middle && p<middle && p+v>middle;
  if(v>=B){
    if(rest){
      if(within)return false;
      if(v===B)return true;
      return v===2*B && bar.beats===4 && (p===0 || p===middle);
    }
    if(within){
      // Eighth–quarter–eighth: a quarter from the half beat, inside half a bar.
      return !bar.compound && v===B && within===B/2 && !crossesMiddle;
    }
    if(crossesMiddle && p!==0)return !bar.compound && bar.beats===4 && p===B && v===2*B;
    if(bar.compound)return v%B===0;
    return true;
  }
  if(within+v>B)return false;
  if(rest && !bar.compound && within && within%(B/2)+v>B/2)return false;
  if(rest && bar.compound && within && v>B/3)return false;
  return true;
}
function pieces(p,d,rest,bar){
  const out=[];
  while(d>0){
    let pick=VALUES.find(([v])=>v<=d && fits(p,v,rest,bar)&&(!rest||!bar.compound||v!==144||p===0));
    if(rest && !bar.compound)pick=VALUES.find(([v,,dots])=>v<=d && !dots && fits(p,v,rest,bar))??pick;
    if(!pick)pick=VALUES.find(([v])=>v<=d)??[d,'32nd',0];
    out.push({tick:p,dur:pick[0],type:pick[1],dots:pick[2]});
    p+=pick[0];d-=pick[0];
  }
  return out;
}
// Inside a beat divided in threes (or, in a compound time, in twos), values are tuplets: the beat
// holds three triplet eighths, or a triplet quarter and an eighth, or six sextuplet sixteenths.
function tupletPieces(p,d,span){
  const {start,length,g,compound}=span,unit=length/g,out=[];
  const plan=compound
    ?(g===2?[[2,'quarter',1,null],[1,'eighth',0,[2,3,'eighth']]]:[[4,'quarter',1,null],[3,'quarter',1,[4,3,'eighth']],[2,'quarter',0,[4,3,'eighth']],[1,'eighth',0,[4,3,'eighth']]])
    :(g===3?[[3,'quarter',0,null],[2,'quarter',0,[3,2,'eighth']],[1,'eighth',0,[3,2,'eighth']]]
      :[[6,'quarter',0,null],[4,'quarter',0,[6,4,'16th']],[3,'eighth',1,[6,4,'16th']],[2,'eighth',0,[6,4,'16th']],[1,'16th',0,[6,4,'16th']]]);
  while(d>0){
    const at=(p-start)/unit;
    let pick=plan.find(([u])=>u*unit<=d+1e-9 && (u*unit<length || at===0));
    if(!pick)pick=plan.at(-1);
    const dur=Math.round(pick[0]*unit);
    out.push({tick:p,dur,type:pick[1],dots:pick[2],tuplet:pick[3]?{actual:pick[3][0],normal:pick[3][1],normalType:pick[3][2]}:null});
    p+=dur;d-=dur;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Expression read from the playing.
const TEMPO_WORDS=[[50,'Largo'],[63,'Larghetto'],[76,'Adagio'],[108,'Andante'],[120,'Moderato'],[156,'Allegro'],[176,'Vivace'],[Infinity,'Presto']];
export const tempoWord=bpm=>TEMPO_WORDS.find(([top])=>bpm<top)[1];
export const DYNAMICS=['pp','p','mp','mf','f','ff'];

// ---------------------------------------------------------------------------------------------
// The score. notes are what Basic Pitch heard; grid is the bars from tab.js on the recording's
// clock (retime with the band's unwarp); chords the estimated harmony [{time,root,minor}], also on
// the recording's clock; tune the notes of the tune (heavy.js), a hint for the right hand.
export function buildScore(raw,grid,{chords=[],tune=[],title='Transcription',key:keyChoice='auto',keyHint,pedal=true,dynamics=true,chordSymbols=false}={}){
  grid=regularBars(grid);
  const meter=grid.meter,compound=meter.beat===3,pulseTicks=DIV*4/meter.unit,beatTicks=pulseTicks*meter.beat;
  const notes=cleanNotes(raw);
  const spans=beatSpans(grid);
  let groups=graceNotes(rollChords(strikes(notes)));
  const times=followBeats(grid.times,spans,groups);
  // Swing is judged on where the attacks between the beats fall.
  const fractions=[];
  if(!compound)for(const g of groups){
    const x=position(times,g.time),k=spans.findIndex(s=>s.p1>x);
    if(k>=0 && spans[k].p1-spans[k].p0===meter.beat)fractions.push((x-spans[k].p0)/meter.beat);
  }
  const swing=!compound && swung(fractions);
  const {division,tickAt}=quantize(groups,times,spans,meter,pulseTicks,swing);
  // Attacks that land on the same tick are one chord.
  const merged=new Map();
  for(const g of groups){
    const m=merged.get(g.tick);
    if(m){
      for(const n of g.notes)if(!m.notes.some(x=>x.pitch===n.pitch))m.notes.push(n);
      m.notes.sort((a,b)=>a.pitch-b.pitch);m.arpeggiate||=g.arpeggiate;
      if(g.graces)(m.graces??=[]).push(...g.graces);
    }else merged.set(g.tick,g);
  }
  groups=[...merged.values()].sort((a,b)=>a.tick-b.tick);
  const step=k=>Math.round(beatTicks/(division[k]??2));
  const spanOfTick=t=>clamp(spans.findIndex(s=>s.p1*pulseTicks>t),0,spans.length-1);
  for(const g of groups){
    g.step=Math.max(6,step(spanOfTick(g.tick)));
    for(const n of g.notes){n.tick=g.tick;n.endTick=Math.max(g.tick+g.step,tickAt(n.time+n.duration))}
  }

  // Hands, then each staff's voices.
  const tuneSet=new Set(notes.filter(n=>tune.some(t=>t.pitch===n.pitch && Math.abs(t.time-n.time)<.03)));
  assignHands(groups,tuneSet);
  const eventsOf=hand=>groups.map(g=>({tick:g.tick,step:g.step,time:g.time,arpeggiate:g.arpeggiate,graces:hand==='R'?g.graces:undefined,
    notes:g.notes.filter(n=>n.hand===hand)})).filter(e=>e.notes.length);
  const right=splitRight(eventsOf('R'),beatTicks);
  const left=voiceEvents(eventsOf('L'),beatTicks);
  for(const e of left)e.graces=undefined;

  // Keys and spelling.
  const home=keyChoice==='auto'?findKey(notes,keyHint):{...keyOf(keyChoice.tonic,keyChoice.mode),confidence:null};
  const barTicks=grid.bars.map(b=>[b.from*pulseTicks,b.to*pulseTicks]);
  const barOfTick=t=>{let k=barTicks.findIndex(([,to])=>to>t);return k<0?barTicks.length-1:k};
  const barNotes=barTicks.map(()=>[]);
  for(const g of groups)for(const n of g.notes)barNotes[barOfTick(g.tick)].push(n);
  const regions=keyChoice==='auto'?keyRegions(barNotes,home):barNotes.map(()=>home);
  const chordAt=t=>chords.findLast(c=>c.time<=t+.05)??null;
  const lines=[right.upper.map(e=>{const n=e.notes.at(-1);n.group=e;return n}),left.map(e=>{const n=e.notes[0];n.group=e;return n})];
  spellAll(groups,tick=>regions[barOfTick(tick)]??home,chordAt,lines,beatTicks);
  for(const line of lines)for(const n of line)delete n.group;
  for(const g of groups)for(const n of g.notes)delete n.chord;
  spellGraces(groups,tick=>regions[barOfTick(tick)]??home);

  // Bars: leading and trailing bars with nothing in them are left out; a short first bar with
  // notes is a pickup.
  const firstTick=groups[0]?.tick??0;
  const lastEnd=Math.max(...[...right.upper,...right.lower,...left].map(e=>e.end),firstTick+1);
  let first=barOfTick(firstTick),last=barOfTick(lastEnd-1);
  const fullLength=meter.bar*pulseTicks;
  const measures=[];
  for(let b=first;b<=last;b++){
    const [start,end]=barTicks[b];
    measures.push({index:b,start,length:end-start});
  }
  // Silence before the first note is not written: the first bar starts on the beat of the first
  // note, so notes before the first full bar are a pickup however long the recording waited.
  const opening=measures[0],lead=Math.floor((firstTick-opening.start)/beatTicks)*beatTicks;
  if(lead>0 && measures.length>1){opening.start+=lead;opening.length-=lead}
  // The last bar is filled out to a whole bar.
  const final=measures.at(-1);
  if(final.length<fullLength && measures.length>1)final.length=fullLength;
  const pickup=measures.length>1 && measures[0].length<fullLength;
  const voices=[
    {staff:1,voice:1,events:right.upper},
    {staff:1,voice:2,events:right.lower},
    {staff:2,voice:5,events:left}
  ];
  // The final chord rings to the end of its bar under a fermata.
  for(const v of voices){
    const e=v.events.at(-1);
    if(e && e.tick>=final.start && e.end>=e.tick+beatTicks*1.5){e.end=final.start+final.length;e.fermata=true}
    if(e && e.end>final.start+final.length)e.end=final.start+final.length;
  }

  // The beat clock: seconds and quarter notes at every beat, for following playback.
  const origin=measures[0].start;
  const clock=spans.map(s=>[times[s.p0],(s.p0*pulseTicks-origin)/DIV]);
  clock.push([times[spans.at(-1).p1],(spans.at(-1).p1*pulseTicks-origin)/DIV]);

  const score={grid:{times,bars:grid.bars,meter,sig:grid.sig},title,meter:{sig:grid.sig,beats:+grid.sig.split('/')[0],beatType:+grid.sig.split('/')[1],compound,beatTicks,unit:meter.unit},
    key:home,swing,pickup,clock,measures:[]};
  // The tempo is how long whole bars last, not the usual beat: beats move onto the attacks, so in
  // a rhythm of threes and fives most of them can be shorter than the bar's own share, and the
  // score would be marked, and played back, faster than it was played.
  const wholeBars=measures.map(m=>grid.bars[m.index]).filter(b=>b.to-b.from===meter.bar);
  const beatSeconds=wholeBars.length>=3?middleOf(wholeBars.map(b=>(times[b.to]-times[b.from])*meter.beat/meter.bar))
    :middleOf(spans.map(s=>times[s.p1]-times[s.p0]).filter(x=>x>0));
  const bpm=Math.round(60/beatSeconds);
  score.tempo={bpm,dotted:compound,word:tempoWord(bpm)};

  // Write every bar.
  let number=pickup?0:1,prevKey=null,prevSig=null;
  const clefs={1:'G',2:'F'},states=[];
  measures.forEach((m,i)=>{
    const out={number:number++,implicit:pickup && i===0,start:m.start,length:m.length,
      seconds:[times[clamp(grid.bars[m.index].from,0,times.length-1)],times[clamp(grid.bars[m.index].to,0,times.length-1)]],
      voices:[],directions:[]};
    if(out.implicit)out.number=0;
    const regular=m.length===fullLength || out.implicit || i===measures.length-1;
    const sig=regular?score.meter.sig:timeFor(m.length,compound);
    if(sig!==prevSig){out.time=sig;prevSig=sig}
    const k=regions[m.index]??home;
    if(!prevKey || k.fifths!==prevKey.fifths){out.key={fifths:k.fifths,mode:k.mode,name:k.name};if(prevKey)out.keyChange=true}
    out.keyNow=k;
    prevKey=k;
    const [beats,beatType]=sig.split('/').map(Number);
    const isCompound=beatType===8 && beats%3===0 && beats>3;
    out.bar={length:m.length,beatTicks:isCompound?DIV*1.5:DIV,compound:isCompound,beats:isCompound?beats/3:beatType===8?beats/2:beats,
      middle:(isCompound?beats/3:beats)===4?m.length/2:0};
    // The beats in this bar divided as tuplets.
    out.tuplets=spans.map((s,k)=>({s,k})).filter(({s})=>s.p0*pulseTicks>=m.start && s.p0*pulseTicks<m.start+m.length && s.p1-s.p0===meter.beat)
      .filter(({k})=>irregular(division[k],compound))
      .map(({s,k})=>({start:s.p0*pulseTicks-m.start,length:beatTicks,g:division[k],compound}));
    score.measures.push(out);
    states.push(out);
  });

  for(const v of voices)writeVoice(score,v,beatTicks);
  for(const m of score.measures){
    m.voices.sort((a,b)=>a.staff-b.staff||a.voice-b.voice);
    // A second voice on a staff only where it has something to play.
    const two=m.voices.filter(v=>v.staff===1).length>1;
    for(const v of m.voices){
      if(v.staff===1 && two)v.stem=v.voice===1?'up':'down';
    }
  }
  placeClefs(score);
  octaveLines(score);
  spellAccidentals(score);
  beam(score);
  phraseSlurs(score);
  expression(score,{times,spans,pulseTicks,origin,groups,left,dynamics,pedal,chords,chordSymbols,tickAt});
  score.stats=summarize(score);
  return score;
}

// A bar of another length gets its own time signature: in eighths, or quarters when even.
function timeFor(length,compound){
  const eighths=Math.round(length/(DIV/2));
  if(!compound && eighths%2===0)return eighths/2+'/4';
  return eighths+'/8';
}

// One voice of one staff, bar by bar: its events cut at the bar lines (tied across them), rests
// between them, and each written in note values that show the beats.
function writeVoice(score,{staff,voice,events},beatTicks){
  void beatTicks;
  const primary=voice===1 || voice===5;
  for(const m of score.measures){
    const start=m.start,end=m.start+m.length;
    const inside=events.filter(e=>e.tick<end && e.end>start);
    if(!primary && !inside.length)continue;
    const segments=[];
    let cursor=start;
    for(const e of inside){
      const from=Math.max(e.tick,start),to=Math.min(e.end,end);
      if(from>cursor)segments.push({from:cursor,to:from,rest:true});
      if(to>from)segments.push({from,to,event:e,tieIn:e.tick<start,tieOut:e.end>end});
      cursor=Math.max(cursor,to);
    }
    if(cursor<end)segments.push({from:cursor,to:end,rest:true});
    const items=[];
    if(segments.length===1 && segments[0].rest){
      items.push({tick:0,dur:m.length,rest:true,measureRest:true,type:'whole',dots:0,hidden:!primary});
    }else{
      for(const seg of segments){
        // Cut at the edges of tuplet beats, so each piece is wholly in or out of one.
        const cuts=new Set([seg.from-start,seg.to-start]);
        for(const t of m.tuplets){if(t.start>seg.from-start && t.start<seg.to-start)cuts.add(t.start);if(t.start+t.length>seg.from-start && t.start+t.length<seg.to-start)cuts.add(t.start+t.length)}
        const edges=[...cuts].sort((a,b)=>a-b);
        const parts=[];
        for(let i=0;i+1<edges.length;i++){
          const a=edges[i],b=edges[i+1],t=m.tuplets.find(x=>a>=x.start && b<=x.start+x.length);
          const covers=t && a===t.start && b===t.start+t.length;
          parts.push(...(t && !covers?tupletPieces(a,b-a,t):pieces(a,b-a,seg.rest,m.bar)));
        }
        parts.forEach((p,i)=>{
          const item={...p,rest:Boolean(seg.rest)};
          if(seg.event){
            const e=seg.event,first=i===0,lastPiece=i===parts.length-1;
            item.notes=e.notes.map(n=>({midi:n.pitch,q:n.q,level:n.level,
              tieStop:!first || seg.tieIn,tieStart:!lastPiece || seg.tieOut}));
            item.time=e.time;
            if(first && !seg.tieIn){
              item.onset=true;
              if(e.arpeggiate)item.arpeggiate=true;
              if(e.graces?.length)item.graces=e.graces.map(n=>({midi:n.pitch,q:n.q??null,level:n.level}));
            }
            if(lastPiece && !seg.tieOut && e.fermata)item.fermata=true;
          }
          if(seg.rest && !primary)item.hidden=false;
          items.push(item);
        });
      }
      // Rests in a second voice before its first note and after its last are left unwritten.
      if(!primary){
        const notesAt=items.map((x,i)=>x.rest?null:i).filter(i=>i!==null);
        items.forEach((x,i)=>{if(x.rest && (i<notesAt[0] || i>notesAt.at(-1)))x.hidden=true});
      }
    }
    // Tuplet brackets: first and last piece of each tuplet beat.
    for(const t of m.tuplets){
      const inBeat=items.filter(x=>x.tuplet && x.tick>=t.start && x.tick<t.start+t.length);
      if(!inBeat.length)continue;
      inBeat[0].tuplet.start=true;inBeat.at(-1).tuplet.stop=true;
      const bracket=inBeat.some(x=>x.rest || x.hidden || !['eighth','16th','32nd'].includes(x.type));
      for(const x of inBeat)x.tuplet.bracket=bracket;
    }
    m.voices.push({staff,voice,items});
  }
}

// Clefs: the left hand moves to the treble clef where it plays high for a bar or more, and back
// when it comes down; the right hand to the bass clef where it plays low.
function placeClefs(score){
  const current={1:'G',2:'F'};
  score.measures.forEach((m,i)=>{
    const want={...current};
    for(const staff of [1,2]){
      const pitches=m.voices.filter(v=>v.staff===staff).flatMap(v=>v.items.flatMap(x=>x.notes?.map(n=>n.midi)??[]));
      if(!pitches.length)continue;
      const mid=middleOf(pitches);
      if(staff===2)want[2]=current[2]==='F'?(mid>=64 && Math.min(...pitches)>=57?'G':'F'):(mid<=58?'F':'G');
      else want[1]=current[1]==='G'?(mid<=52 && Math.max(...pitches)<=60?'F':'G'):(mid>=59?'G':'F');
    }
    if(i===0 || want[1]!==current[1] || want[2]!==current[2]){
      m.clefs={};
      for(const s of [1,2])if(i===0 || want[s]!==current[s])m.clefs[s]=want[s];
      Object.assign(current,want);
    }
    m.clefNow={...current};
  });
}
// An octave line (8va) over a passage high above the treble staff, and 8vb under one far below
// the bass staff, rather than a ladder of ledger lines. Notes keep their sounding pitch.
function octaveLines(score){
  for(const [staff,test] of [[1,p=>Math.max(...p)>=93 && Math.min(...p)>=77],[2,p=>Math.min(...p)<=28 && Math.max(...p)<=45]]){
    let open=null;
    score.measures.forEach((m,i)=>{
      const pitches=m.voices.filter(v=>v.staff===staff).flatMap(v=>v.items.flatMap(x=>x.notes?.map(n=>n.midi)??[]));
      const on=pitches.length>0 && test(pitches) && m.clefNow[staff]===(staff===1?'G':'F');
      if(on && !open){open={from:i};m.directions.push({kind:'octave',staff,tick:0,type:staff===1?'down':'up',size:8})}
      if(!on && open){
        score.measures[i-1].directions.push({kind:'octave',staff,tick:score.measures[i-1].length,type:'stop',size:8});
        open=null;
      }
      m.ottava=open?staff:m.ottava;
    });
    if(open){const m=score.measures.at(-1);m.directions.push({kind:'octave',staff,tick:m.length,type:'stop',size:8})}
  }
}

// Accidentals, as a reader keeps track of them: the key signature, then whatever an accidental
// changed earlier in the bar on that staff and line (a tied note carries its own over the bar
// line without a new sign). A note whose line was changed in the bar before gets a courtesy sign.
function spellAccidentals(score){
  const before={1:new Map(),2:new Map()};
  for(const m of score.measures){
    const sig=new Map();
    const {fifths}=m.keyNow;
    for(let i=0;i<Math.abs(fifths);i++)sig.set(fifths>0?'FCGDAEB'[i]:'BEADGCF'[i],fifths>0?1:-1);
    const changed={1:new Map(),2:new Map()};
    for(const staff of [1,2]){
      const items=m.voices.filter(v=>v.staff===staff).flatMap(v=>v.items.filter(x=>x.notes||x.graces).map(x=>({x,v})))
        .sort((a,b)=>a.x.tick-b.x.tick || a.v.voice-b.v.voice);
      const state=new Map();
      for(const {x} of items){
        const all=[...(x.graces??[]).map(n=>({n,grace:true})),...(x.notes??[]).map(n=>({n,grace:false}))];
        for(const {n} of all){
          const {step,alter}=spell(n.q);
          n.step=step;n.alter=alter;n.octave=octaveOf(n.midi,alter);
          const line=step+n.octave,known=state.has(line)?state.get(line):sig.get(step)??0;
          if(n.tieStop && !all.some(o=>o.grace && o.n===n)){if(!state.has(line))continue;}
          if(alter!==known){n.accidental=alter;state.set(line,alter);changed[staff].set(line,alter)}
          else if(!state.has(line) && before[staff].has(line) && before[staff].get(line)!==alter){n.accidental=alter;n.courtesy=true;state.set(line,alter)}
          else state.set(line,alter);
        }
      }
    }
    before[1]=changed[1];before[2]=changed[2];
  }
}

// Beams join the eighths and shorter notes of each beat (each dotted beat in a compound time),
// with four eighths joined across half a bar of four. Sixteenths get a second beam, a lone one
// a hook toward the note it belongs with.
function beam(score){
  const level=type=>({eighth:1,'16th':2,'32nd':3})[type]??0;
  for(const m of score.measures)for(const v of m.voices){
    const B=m.bar.beatTicks,groups=new Map();
    for(const x of v.items){
      if(x.rest || x.hidden || x.measureRest)continue;
      if(!level(x.type))continue;
      const key=x.tuplet?'t'+Math.floor(x.tick/B):Math.floor(x.tick/B);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(x);
    }
    // Rests break a beam: keep runs of items adjacent in time.
    const runs=[];
    for(const list of groups.values()){
      let run=[list[0]];
      for(let i=1;i<list.length;i++){
        const prev=list[i-1];
        if(list[i].tick===prev.tick+prev.dur)run.push(list[i]);else{runs.push(run);run=[list[i]]}
      }
      runs.push(run);
    }
    // Four eighths over half a bar of four.
    if(!m.bar.compound && m.bar.beats===4){
      for(let i=0;i+1<runs.length;i++){
        const a=runs[i],b=runs[i+1];
        const plain=r=>r.length===2 && r.every(x=>x.type==='eighth' && !x.dots && !x.tuplet) && r[0].tick%B===0;
        if(plain(a) && plain(b) && b[0].tick===a[1].tick+a[1].dur && Math.floor(a[0].tick/(2*B))===Math.floor(b[0].tick/(2*B)) && a[0].tick%(2*B)===0){
          runs.splice(i,2,[...a,...b]);
        }
      }
    }
    for(const run of runs){
      if(run.length<2)continue;
      for(let l=1;l<=3;l++){
        run.forEach((x,i)=>{
          if(level(x.type)<l)return;
          (x.beams??=[]);
          if(l===1){x.beams.push(i===0?'begin':i===run.length-1?'end':'continue');return}
          const prev=run[i-1] && level(run[i-1].type)>=l,next=run[i+1] && level(run[i+1].type)>=l;
          x.beams.push(prev && next?'continue':prev?'end':next?'begin':(i===0?'forward hook':i===run.length-1 || run[i-1]?.dots?'backward hook':'forward hook'));
        });
      }
    }
  }
}

// Phrase slurs over the tune: from a note after a rest to the next long note (a beat and a half
// or more), rest or wide leap, when that takes in three notes or more, and no longer than two bars.
function phraseSlurs(score){
  const notes=[];
  score.measures.forEach((m,mi)=>{
    const v=m.voices.find(x=>x.staff===1 && x.voice===1);
    for(const x of v?.items??[]){
      if(x.rest){notes.push(null);continue}
      if(x.onset)notes.push({first:x,last:x,mi,dur:x.dur,midi:x.notes.at(-1).midi});
      else if(notes.at(-1)){notes.at(-1).last=x;notes.at(-1).dur+=x.dur}
    }
  });
  let run=[];
  const close=()=>{
    if(run.length>=3){(run[0].first.slurs??=[]).push('start');(run.at(-1).last.slurs??=[]).push('stop')}
    run=[];
  };
  for(const n of notes){
    if(!n){close();continue}
    const prev=run.at(-1);
    if(prev && (Math.abs(n.midi-prev.midi)>=9 || n.mi-run[0].mi>=2))close();
    run.push(n);
    if(n.dur>=score.meter.beatTicks*1.5)close();
  }
  close();
}

// Tempo, dynamics, pedalling, rit. and a tempo, fermatas, chord symbols.
function expression(score,{times,spans,pulseTicks,origin,groups,left,dynamics,pedal,chords,chordSymbols,tickAt}){
  const first=score.measures[0];
  const beatOf=s=>times[s.p1]-times[s.p0];
  const words=[score.tempo.word];
  // Rubato: the beats vary by more than about an eighth from their neighbours.
  const durations=spans.filter(s=>s.p0*pulseTicks>=origin).map(beatOf);
  const swings=durations.slice(1).map((d,i)=>Math.abs(Math.log(d/durations[i])));
  if(middleOf(swings)>.12)words.push('rubato');
  first.directions.unshift({kind:'tempo',staff:1,tick:0,text:words.join(' '),bpm:score.tempo.bpm,dotted:score.tempo.dotted});
  if(score.swing)first.directions.push({kind:'words',staff:1,tick:0,text:'Swing',placement:'above'});

  // Where the playing slows for a few beats before a phrase ends (rit.) and comes back (a tempo).
  const local=durations.map((_,i)=>middleOf(durations.slice(Math.max(0,i-8),i)));
  let slowing=false,ref=null;
  const relevant=spans.filter(s=>s.p0*pulseTicks>=origin);
  relevant.forEach((s,i)=>{
    if(i<8)return;
    const d=durations[i],base=local[i],tick=s.p0*pulseTicks;
    const m=score.measures.findLast(x=>x.start<=tick);
    if(!m)return;
    const ahead=durations.slice(i,i+3);
    if(!slowing && ahead.length===3 && ahead.every((x,j)=>x>base*(1.12+.05*j)) ){
      slowing=true;ref=base;
      m.directions.push({kind:'words',staff:1,tick:tick-m.start,text:'rit.',placement:'above',italic:true});
    }else if(slowing && d<ref*1.08 && durations[i+1]<ref*1.1){
      slowing=false;
      m.directions.push({kind:'words',staff:1,tick:tick-m.start,text:'a tempo',placement:'above',italic:true});
    }
    // A beat held far longer than those around it: a fermata on what sounds there.
    if(d>2.2*base && !slowing){
      for(const v of m.voices)for(const x of v.items){
        if(x.notes && x.tick<=tick-m.start && x.tick+x.dur>tick-m.start && x.onset)x.fermata=true;
      }
    }
  });

  // Dynamics from how loud each bar is played, against the piece as a whole. Marked where the
  // level changes and holds, with hairpins where it grows or fades over more than a bar.
  if(dynamics){
    const loud=score.measures.map(m=>{
      const levels=m.voices.flatMap(v=>v.items.filter(x=>x.onset).flatMap(x=>x.notes.map(n=>n.level))).sort((a,b)=>b-a);
      return levels.length?average(levels.slice(0,Math.max(1,Math.ceil(levels.length*.4)))):null;
    });
    const known=loud.filter(x=>x!==null);
    if(known.length){
      const smooth=loud.map((x,i)=>{
        const near=[loud[i-1],x,x,loud[i+1]].filter(y=>y!==null && y!==undefined);
        return near.length?average(near):null;
      });
      const mid=middleOf(known),sorted=[...known].sort((a,b)=>a-b);
      const spread=Math.max(.06,sorted[Math.floor(sorted.length*.8)]-sorted[Math.floor(sorted.length*.2)]);
      const base=mid<.42?1.6:mid<.55?2.4:3.2;
      const index=x=>clamp(Math.round(base+(x-mid)/spread*1.2),0,5);
      let current=null;
      smooth.forEach((x,i)=>{
        if(x===null)return;
        const want=index(x);
        const holds=i+1>=smooth.length || smooth[i+1]===null || index(smooth[i+1])===want || Math.abs(index(smooth[i+1])-want)<Math.abs(want-(current??want));
        if(current===null || (want!==current && holds)){
          if(current!==null && Math.abs(want-current)>=1){
            // A gradual change: a hairpin over the bar before.
            const from=i-1,prev=smooth[from-1],now=smooth[from];
            if(from>=1 && prev!==null && now!==null && (want>current?now>prev:now<prev)){
              const m=score.measures[from];
              const startTick=score.measures[from].voices.find(v=>v.staff===1)?.items.find(x=>x.onset)?.tick??0;
              m.directions.push({kind:'wedge',staff:1,tick:startTick,type:want>current?'crescendo':'diminuendo'});
              m.directions.push({kind:'wedge',staff:1,tick:m.length,type:'stop'});
            }
          }
          const m=score.measures[i];
          const at=m.voices.flatMap(v=>v.items.filter(x=>x.onset)).map(x=>x.tick).sort((a,b)=>a-b)[0]??0;
          m.directions.push({kind:'dynamic',staff:1,tick:at,value:DYNAMICS[want]});
          current=want;
        }
      });
    }
  }

  // Pedal: where the left hand's notes ring on past the next ones (the pianist holds the pedal),
  // it is pressed again at each change of harmony, as a pianist changes it.
  if(pedal){
    const ringing=score.measures.map(m=>{
      const own=left.filter(e=>e.tick>=m.start && e.tick<m.start+m.length);
      if(own.length<2)return false;
      const over=own.filter(e=>e.notes.some(n=>n.endTick>e.end+score.meter.beatTicks/4)).length;
      return over>=own.length*.5;
    });
    const changes=chords.map(c=>({tick:tickAt(c.time)})).filter(c=>Number.isFinite(c.tick));
    let down=false;
    score.measures.forEach((m,i)=>{
      const on=ringing[i] || (down && ringing[i+1]);
      const onsets=new Set(m.voices.filter(v=>v.staff===2).flatMap(v=>v.items.filter(x=>x.onset).map(x=>x.tick)));
      if(on){
        // Pedal on the left hand's attack nearest to each change of harmony, and at the bar line.
        const marks=new Set();
        for(const t of [0,...changes.map(c=>c.tick-m.start).filter(t=>t>0 && t<m.length)])
          if(onsets.size)marks.add([...onsets].sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0]);
        for(const t of [...marks].sort((a,b)=>a-b)){
          m.directions.push({kind:'pedal',staff:2,tick:t,type:down?'change':'start'});
          down=true;
        }
      }else if(down){
        // Lifted just before the bar line, so the bar that follows starts dry.
        const prev=score.measures[i-1];
        prev.directions=prev.directions.filter(d=>!(d.kind==='pedal' && d.type==='change' && d.tick>=prev.length-score.meter.beatTicks/2));
        prev.directions.push({kind:'pedal',staff:2,tick:prev.length-score.meter.beatTicks/2,type:'stop'});down=false;
      }
    });
    // The pedal comes up under the last attack's sound, before the final bar line.
    if(down){
      const m=score.measures.at(-1);
      const lastOnset=Math.max(0,...m.voices.flatMap(v=>v.items.filter(x=>x.onset).map(x=>x.tick)));
      const t=Math.min(m.length-6,lastOnset+score.meter.beatTicks);
      m.directions=m.directions.filter(d=>!(d.kind==='pedal' && d.tick>=t));
      m.directions.push({kind:'pedal',staff:2,tick:t,type:'stop'});
    }
    // Only one mark per tick.
    for(const m of score.measures){
      const seen=new Set();
      m.directions=m.directions.filter(d=>{if(d.kind!=='pedal')return true;const id=d.tick;if(seen.has(id))return false;seen.add(id);return true});
    }
  }

  if(chordSymbols && chords.length){
    let last=null;
    for(const c of chords){
      const tick=tickAt(c.time),m=score.measures.findLast(x=>x.start<=tick);
      if(!m || tick>=m.start+m.length)continue;
      const name=c.root+(c.minor?'m':'');
      if(name===last)continue;
      last=name;
      const key=m.keyNow,q=[...waysToWrite(c.root)].sort((a,b)=>Math.abs(a-centreOf(key))-Math.abs(b-centreOf(key)))[0];
      const {step,alter}=spell(q);
      m.directions.push({kind:'harmony',staff:1,tick:tick-m.start,step,alter,minor:c.minor});
    }
  }
  for(const m of score.measures)m.directions.sort((a,b)=>a.tick-b.tick);
}

// What was written, for the page and for checking: bars, notes, how many bars need a second
// voice, tuplets, clef changes and octave lines.
function summarize(score){
  let notes=0,twoVoices=0,tuplets=0,ties=0,accidentals=0;
  for(const m of score.measures){
    if(m.voices.filter(v=>v.staff===1).length>1)twoVoices++;
    for(const v of m.voices)for(const x of v.items){
      if(x.onset)notes+=x.notes.length;
      if(x.tuplet?.start)tuplets++;
      if(x.notes?.some(n=>n.tieStart))ties++;
      for(const n of x.notes??[])if(n.accidental!==undefined && !n.courtesy)accidentals++;
    }
  }
  return {bars:score.measures.length,notes,twoVoices,tuplets,ties,accidentals};
}

// From the recording's seconds to the score's quarter notes and back, along the beat clock.
function along(pairs,x,from,to){
  if(!pairs.length)return x;
  if(x<=pairs[0][from])return pairs[0][to]+(x-pairs[0][from])*((pairs[1]?.[to]-pairs[0][to])/(pairs[1]?.[from]-pairs[0][from])||1);
  let lo=0,hi=pairs.length-1;
  if(x>=pairs[hi][from])return pairs[hi][to];
  while(hi-lo>1){const mid=(lo+hi)>>1;if(pairs[mid][from]<=x)lo=mid;else hi=mid}
  const [a,b]=[pairs[lo],pairs[hi]];
  return a[to]+(b[to]-a[to])*(x-a[from])/((b[from]-a[from])||1);
}
export const quartersAt=(score,seconds)=>along(score.clock,seconds,0,1);
export const secondsAt=(score,quarters)=>along(score.clock,quarters,1,0);
