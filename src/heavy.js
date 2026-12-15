// High-gain arrangement of a piano transcription. The piano is split into a lead line and the
// harmony under it, the left hand sets where the rhythm guitar picks, and the piece is cut into
// sections that a plan (automatic, edited by hand or written by the AI producer) assigns parts to.
// Pure data: amp.js turns the performance into sound.
import {noteLabel} from './band.js';

export const RHYTHMS=['rest','sustain','chug','drive','gallop','tremolo'];
// The lead is one guitar playing one note at a time: stacked harmonies and octaves on a piano
// melody sound wrong on guitar.
export const LEADS=['rest','melody'];
export const DRUMS=['off','halftime','backbeat','double','blast'];
export const TUNINGS={'Drop D':[38,45,50,55,59,64],'E standard':[40,45,50,55,59,64]};
export const RIG={gain:8,bass:6,mid:4,treble:6,presence:6,boost:true,tight:true};
// The lead plays the melody as written by default: every note picked, a little vibrato on long
// notes. Slides and bends add glides the pianist never played, so they start at zero.
export const FEEL={vibrato:3,slides:0,bends:0,delay:4,reverb:4};
export const LEVELS={rhythm:7,lead:7,bass:6,drums:6};

export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const median=list=>{
  if(!list.length)return NaN;
  const s=[...list].sort((a,b)=>a-b);
  return s[Math.floor(s.length/2)];
};
export const pitchName=p=>noteLabel(p%12)+(Math.floor(p/12)-1);
// The same choice every time for the same note, so a take sounds the same when rendered again.
const chance=(i,salt)=>{const x=Math.sin(i*12.9898+salt*78.233)*43758.5453;return x-Math.floor(x)};

// Basic Pitch often reports the octave, twelfth or double octave above a held piano note
// as a note of its own. Drop those when a stronger note sits under them.
// Basic Pitch hears a piano note's overtones as notes of their own: an octave, a twelfth or two
// octaves up, clearly quieter than the note, and never before it. A note nearly as loud as the
// one below it, or one struck first, is the pianist doubling the bass in the right hand.
function withoutGhosts(sorted){
  const ghostOf=(n,m)=>m!==n && [12,19,24].includes(n.pitch-m.pitch) && m.time<=n.time+.025;
  return sorted.filter((n,i)=>{
    for(let j=i;j>=0 && n.time-sorted[j].time<4;j--){
      const m=sorted[j];
      if(!ghostOf(n,m))continue;
      const together=n.time-m.time<.07 && n.level<m.level*.85;
      const under=m.time<n.time-.07 && m.time+m.duration>n.time && n.level<.42 && n.level<m.level*.85;
      if(together || under)return false;
    }
    for(let j=i+1;j<sorted.length && sorted[j].time-n.time<.07;j++)
      if(ghostOf(n,sorted[j]) && n.level<sorted[j].level*.85)return false;
    return true;
  });
}

// The lead is the singing top voice: strong, sustained and close to the last melody note.
// Everything else is the accompaniment the rhythm guitar and bass follow.
export function split(notes){
  const clean=notes
    .filter(n=>Number.isFinite(n.time+n.pitch+n.duration+n.level) && n.duration>0 && n.time>=0)
    .map(n=>({time:n.time,pitch:Math.round(n.pitch),duration:n.duration,level:clamp(n.level,0,1)}))
    .sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  const sorted=withoutGhosts(clean);
  const events=[];
  for(const n of sorted){
    if(!events.length || n.time-events.at(-1)[0].time>.06)events.push([]);
    events.at(-1).push(n);
  }
  const melody=[],used=new Set();
  let lead;
  for(const event of events){
    const loudest=Math.max(...event.map(n=>n.level));
    const score=n=>n.level+.3*Math.min(1,n.duration/.45)+.014*(n.pitch-60)-.018*Math.abs(n.pitch-(lead??n.pitch));
    const top=event.filter(n=>n.pitch>=57 && n.level>=loudest*.55 && n.level>=.3 && (n.pitch>=60 || n.level>=.45))
      .sort((a,b)=>score(b)-score(a))[0];
    if(!top)continue;
    const last=melody.at(-1);
    // A held melody note picked up again a moment later is the same note.
    if(last && last.pitch===top.pitch && top.time-last.time<.26){
      last.duration=Math.max(last.duration,top.time+top.duration-last.time);
      used.add(top);continue;
    }
    // Inner notes of an arpeggio: quieter than the line and well below it.
    if(last && top.time-last.time<.5 && top.pitch<last.pitch-7 && top.level<last.level*.85)continue;
    if(last && top.time-last.time<.11 && top.level<last.level)continue;
    melody.push({...top});used.add(top);lead=top.pitch;
  }
  const line=octaveLine(melody,clean);
  for(const n of melody)if(!line.includes(n))used.delete(sorted.find(m=>m.time===n.time && m.pitch===n.pitch));
  return {melody:line,accompaniment:sorted.filter(n=>!used.has(n))};
}

// Where the pianist doubles the tune in octaves, the tune is the doubled notes. A lone, quieter
// note between them is an inner voice or a misread, and a single guitar line leaves it out.
function octaveLine(melody,notes){
  const doubled=n=>notes.some(m=>Math.abs(m.pitch-n.pitch)===12 && m.time>=n.time-.1 && m.time<=n.time+.25);
  const paired=melody.filter(doubled);
  return melody.filter(n=>{
    if(paired.includes(n))return true;
    const near=paired.filter(m=>Math.abs(m.time-n.time)<4);
    const around=melody.filter(m=>Math.abs(m.time-n.time)<4);
    // Only where much of the tune nearby is doubled, as in a bare octave intro.
    if(near.length<4 || near.length<around.length*.35)return true;
    return n.level>=.85*median(near.map(m=>m.level));
  });
}

// The left hand's attack times, one per cluster.
const leftHand=notes=>notes.filter(n=>n.pitch<60);
function attacks(notes,gap=.06){
  const times=[];
  for(const n of [...notes].sort((a,b)=>a.time-b.time))
    if(!times.length || n.time-times.at(-1)>gap)times.push(n.time);
  return times;
}
export function pulse(accompaniment,melody){
  for(const source of [leftHand(accompaniment),accompaniment,melody]){
    const times=attacks(source);
    const gaps=times.slice(1).map((t,i)=>t-times[i]).filter(g=>g>=.12 && g<=.75);
    if(gaps.length>=4)return median(gaps);
  }
  return .5;
}

// Major and minor triads over short windows, smoothed so one passing note cannot flip the
// chord (a Viterbi path with a cost for every change). The lowest note counts as a hint.
export function chords(accompaniment,melody,duration,beat){
  const size=clamp(2*beat,.35,1.2),count=Math.max(1,Math.ceil(duration/size));
  const states=[];
  for(let root=0;root<12;root++)for(const minor of [false,true])states.push({root,minor});
  const scores=[];
  for(let w=0;w<count;w++){
    const from=w*size,to=from+size,weights=Array(12).fill(0);
    let total=0,lowest=null;
    for(const [list,weight] of [[accompaniment,1],[melody,.45]])for(const n of list){
      const overlap=Math.min(to,n.time+n.duration)-Math.max(from,n.time);
      if(overlap<=0)continue;
      const value=overlap*n.level*weight;
      weights[n.pitch%12]+=value;total+=value;
      if(weight===1 && (!lowest || n.pitch<lowest.pitch))lowest=n;
    }
    scores.push(states.map(({root,minor})=>{
      if(total<1e-4)return 0;
      const third=(root+(minor?3:4))%12,fifth=(root+7)%12;
      const inside=weights[root]+.8*weights[third]+.9*weights[fifth];
      const outside=total-weights[root]-weights[third]-weights[fifth];
      return (inside-.55*outside)/total+(lowest && lowest.pitch%12===root?.22:0);
    }));
  }
  const change=.3;
  let best=scores[0].slice();
  const back=[];
  for(let w=1;w<count;w++){
    const top=best.indexOf(Math.max(...best));
    back.push(best.map((_,s)=>best[s]>=best[top]-change?s:top));
    best=scores[w].map((score,s)=>score+Math.max(best[s],best[top]-change));
  }
  const path=[best.indexOf(Math.max(...best))];
  for(let w=count-2;w>=0;w--)path.unshift(back[w][path[0]]);
  const result=[];
  path.forEach((s,w)=>{
    const {root,minor}=states[s];
    if(result.at(-1)?.root===root && result.at(-1).minor===minor){result.at(-1).end=Math.min(duration,(w+1)*size);return}
    result.push({time:w*size,end:Math.min(duration,(w+1)*size),root,minor,name:noteLabel(root)+(minor?'m':'')});
  });
  // Windows start on a fixed grid. Move each change onto the attack nearest to it.
  const onsets=attacks([...accompaniment,...melody]);
  for(let i=1;i<result.length;i++){
    const t=result[i].time,near=onsets.filter(x=>Math.abs(x-t)<size*.6 && x>result[i-1].time+.05 && x<result[i].end-.05)
      .sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0];
    if(near!==undefined){result[i].time=near;result[i-1].end=near}
  }
  return result;
}
export const chordAt=(list,t)=>list.findLast(c=>c.time<=t+1e-6)??list[0];

// Cut where the texture changes (a left hand comes in or drops out), then split anything long
// into parts of about ten seconds, preferring to cut where the chord changes.
export function sections(accompaniment,chordList,duration){
  const seconds=Math.max(1,Math.ceil(duration));
  const onsets=attacks(leftHand(accompaniment));
  const busy=Array.from({length:seconds},(_,s)=>onsets.filter(t=>t>=s-1 && t<s+1).length>=3);
  let runs=[];
  busy.forEach((b,s)=>{
    if(runs.at(-1)?.busy===b)runs.at(-1).end=s+1;
    else runs.push({start:s,end:s+1,busy:b});
  });
  // Fold runs under three seconds into the one before (or after, at the start).
  for(let i=0;i<runs.length;i++){
    if(runs.length===1 || runs[i].end-runs[i].start>=3)continue;
    const into=i?runs[i-1]:runs[i+1];
    into.start=Math.min(into.start,runs[i].start);into.end=Math.max(into.end,runs[i].end);
    runs.splice(i,1);i=-1;
  }
  for(let i=1;i<runs.length;i++)if(runs[i].busy===runs[i-1].busy){runs[i-1].end=runs[i].end;runs.splice(i--,1)}
  // Start a busy run on its first attack rather than on the whole second before it.
  for(let i=1;i<runs.length;i++){
    if(!runs[i].busy)continue;
    const first=onsets.find((t,k)=>t>=runs[i].start-1 && onsets[k+2]-t<1.2)??Infinity;
    if(first<runs[i].end){runs[i].start=first;runs[i-1].end=first}
  }
  const changes=chordList.map(c=>c.time);
  const result=[];
  for(const run of runs){
    const end=Math.min(run.end,duration),parts=Math.max(1,Math.round((end-run.start)/10));
    let from=run.start;
    for(let k=1;k<=parts;k++){
      let to=k===parts?end:run.start+(end-run.start)*k/parts;
      const near=changes.filter(t=>Math.abs(t-to)<1.5 && t>from+2 && t<end-2).sort((a,b)=>Math.abs(a-to)-Math.abs(b-to))[0];
      if(k<parts && near!==undefined)to=near;
      result.push({start:+from.toFixed(3),end:+to.toFixed(3),busy:run.busy});
      from=to;
    }
  }
  return result.slice(0,16);
}

// The key as a major scale (its relative minor uses the same notes).
export function scale(notes){
  const weights=Array(12).fill(0);
  for(const n of notes)weights[n.pitch%12]+=Math.min(n.duration,1)*n.level;
  let best=-1,tonic=0;
  for(let k=0;k<12;k++){
    const fit=[0,2,4,5,7,9,11].reduce((s,d)=>s+weights[(k+d)%12],0);
    if(fit>best){best=fit;tonic=k}
  }
  return [0,2,4,5,7,9,11].map(d=>(tonic+d)%12);
}

export function analyze(notes,duration){
  const parts0=split(notes);
  const beat=pulse(parts0.accompaniment,parts0.melody);
  const {melody,accompaniment}=mainTune(parts0.melody,parts0.accompaniment,beat);
  const chordList=chords(accompaniment,melody,duration,beat);
  const parts=sections(accompaniment,chordList,duration);
  const roots=new Set(chordList.map(c=>c.root));
  const steps=scale([...melody,...accompaniment]);
  return {melody,accompaniment,beat,chords:chordList,sections:parts,steps,duration,
    tuning:roots.has(2) || accompaniment.some(n=>n.pitch===38 || n.pitch===26)?'Drop D':'E standard'};
}

// The tune a single guitar should play. The main notes, which land on the tune's big beats,
// always stay. Between them, three things a piano does sound like stray extra notes on guitar,
// and are left to the accompaniment: striking the same note again before the tune moves on (a
// guitarist lets it ring); a note clearly quieter than the tune around it (an inner voice of the
// right hand, not the tune); and the rolled chord after the tune's final note.
function mainTune(melody,accompaniment,beat){
  const tune=attacks(melody);
  const steps=tune.slice(1).map((t,i)=>t-tune[i]).filter(g=>g>=beat*2.5 && g<=beat*6);
  if(steps.length<6)return {melody,accompaniment};
  const big=median(steps);
  const strong=attacks(leftHand(accompaniment));
  const anchors=new Set(pulseTrack(tune,big,{smooth:false,strong,bend:.15}).map(a=>a.time));
  const main=n=>anchors.has(n.time);
  const dropped=[];
  const kept=[];
  melody.forEach((n,i)=>{
    if(main(n)){kept.push(n);return}
    const before=melody.slice(0,i).reverse().find(main),after=melody.slice(i+1).find(main);
    const ref=Math.max(before?.level??0,after?.level??0),last=kept.at(-1);
    const repeat=last && last.pitch===n.pitch && n.time-last.time<big*1.1;
    const quiet=n.level<ref*.75;
    const ending=before && !after && n.time-before.time<big*1.5;
    if(repeat){last.duration=Math.max(last.duration,n.time+n.duration-last.time)}
    if(repeat || quiet || ending){dropped.push(n);return}
    kept.push(n);
  });
  return {melody:kept,accompaniment:[...accompaniment,...dropped].sort((a,b)=>a.time-b.time||a.pitch-b.pitch)};
}

// What a producer would want to know about each section, small enough for one AI request.
export function describe(analysis){
  return analysis.sections.map((s,i)=>{
    const inside=list=>list.filter(n=>n.time>=s.start && n.time<s.end);
    const melody=inside(analysis.melody),low=inside(analysis.accompaniment);
    const names=analysis.chords.filter(c=>c.end>s.start && c.time<s.end).map(c=>c.name);
    const pitches=melody.map(n=>n.pitch);
    const level=[...melody,...low].reduce((a,n)=>a+n.level,0)/Math.max(1,melody.length+low.length);
    return {section:i+1,start:+s.start.toFixed(1),end:+s.end.toFixed(1),chords:names.slice(0,16).join(' '),
      melodyNotes:melody.length,melodyRange:pitches.length?pitchName(Math.min(...pitches))+'–'+pitchName(Math.max(...pitches)):'none',
      leftHandAttacks:attacks(leftHand(low)).length,loudness:+level.toFixed(2)};
  });
}

// A dependable default: where the piano plays its melody alone, the lead plays it alone (any
// chords there would be guessed from the melody); quiet passages with some left hand get
// ringing chords; then the busy sections build one by one.
export function autoPlan(analysis){
  const busy=analysis.sections.filter(s=>s.busy).length;
  // Faint, clipped notes in an otherwise empty bass register are misreads, not a left hand.
  const low=attacks(leftHand(analysis.accompaniment).filter(n=>n.level>=.3 && n.duration>=.12));
  let k=0;
  return analysis.sections.map((s,i)=>{
    const bare=low.filter(t=>t>=s.start && t<s.end).length<(s.end-s.start)/3;
    if(bare)return {rhythm:'rest',lead:'melody',drums:'off',intensity:2};
    if(!s.busy)return {rhythm:'sustain',lead:'melody',drums:i===0?'off':'halftime',intensity:i===0?2:4};
    const step=Math.min(3,Math.floor(k++*4/Math.max(1,busy)));
    return {rhythm:['chug','drive','gallop','tremolo'][step],lead:'melody',
      drums:['halftime','halftime','double','double'][step],intensity:[3,4,4,5][step]};
  });
}

// One section's plan, filled in and clamped. Unknown words fall back to the automatic choice.
export function normalizePlan(plan,fallback){
  return fallback.map((auto,i)=>{
    const p=plan?.[i]||{};
    return {rhythm:RHYTHMS.includes(p.rhythm)?p.rhythm:auto.rhythm,lead:LEADS.includes(p.lead)?p.lead:auto.lead,
      drums:DRUMS.includes(p.drums)?p.drums:auto.drums,intensity:Number.isInteger(p.intensity)?clamp(p.intensity,1,5):auto.intensity};
  });
}

// Pick, hammer, slide or bend into each note, and how much vibrato it gets.
export function articulate(line,{vibrato=3,slides=0,bends=0}={}){
  const out=[];
  line.forEach((n,i)=>{
    const next=line[i+1],prev=out.at(-1);
    let end=n.time+n.duration;
    if(next){
      const gap=next.time-end;
      end=gap<.45?next.time:Math.min(end+.25,next.time-.04);
    }else end+=.4;
    const e={time:n.time,duration:Math.max(.06,end-n.time),pitch:n.pitch,level:n.level,attack:'pick',glide:0,vibrato:0};
    if(prev && Math.abs(prev.time+prev.duration-n.time)<.02 && n.time-prev.time<1.6){
      const step=n.pitch-prev.pitch,size=Math.abs(step);
      if(step>0 && size<=2 && e.duration>=.38 && chance(i,1)<bends/10){e.attack='bend';e.glide=.08+.03*size}
      else if(size>0 && size<=2 && chance(i,2)<slides/10){e.attack='legato';e.glide=.012}
      else if(size>=3 && size<=7 && chance(i,3)<slides/10){e.attack='slide';e.glide=.045+.008*size}
    }
    // Vibrato only on notes long enough to hold first, and at most a fifth of a semitone.
    if(e.duration>=.5)e.vibrato=vibrato/10*.22*Math.min(1,(e.duration-.3)/.7);
    out.push(e);
  });
  return out;
}

function voicing(root,tuning){
  const low=TUNINGS[tuning][0];
  return low+((root-low)%12+12)%12;
}

// Turn the plan into what each guitar plays. Times are the piano's own, so the guitars sit on
// the recording even when the tempo drifts.
export function perform(source,plan,{feel=FEEL,tuning=source.tuning}={}){
  // One steady pulse for the whole piece, shared by every part, with the piece moved onto it.
  const {analysis,track}=steady(source);
  const {beat}=analysis;
  const rhythm=[],bass=[],leadLine=[],drums=[];
  // Chord changes move onto the nearest beat, so a change heard a few milliseconds after the
  // beat is still played on it rather than one stroke late.
  const chordList=onBeats(analysis.chords,track.map(p=>p.time),beat);
  const all=[...analysis.melody,...analysis.accompaniment];
  analysis.sections.forEach((s,i)=>{
    const part=plan[i],scale=.5+.1*part.intensity;
    // Where to pick: the pulse, or a steady one from the section start when the left hand rests.
    let hits=track.filter(p=>p.time>=s.start-.03 && p.time<s.end-.05);
    if(hits.length<2 && part.rhythm!=='sustain'){
      hits=[];
      for(let t=s.start,k=0;t<s.end-.05;t+=beat,k++)hits.push({time:t,count:k});
    }
    const counts=hits.map(h=>h.count);
    hits=hits.map(h=>h.time);
    const changes=chordList.filter(c=>c.end>s.start && c.time<s.end-.2).map(c=>Math.max(c.time,s.start));
    const strokes=[];
    if(part.rhythm==='sustain')changes.forEach((t,k)=>strokes.push({time:t,end:Math.min(changes[k+1]??s.end,t+3.5),open:true,main:true}));
    else if(part.rhythm!=='rest')hits.forEach((t,k)=>{
      const next=hits[k+1]??Math.min(s.end,t+beat*2),gap=next-t;
      const accent=k===0 || chordAt(chordList,t).root!==chordAt(chordList,hits[k-1]).root;
      const add=(time,end,main)=>strokes.push({time,end,open:accent && time===t,main});
      if(part.rhythm==='chug')add(t,next,true);
      else if(part.rhythm==='drive' || (part.rhythm==='gallop' && k%2)){
        if(gap>=.16 && gap<=beat*1.7){add(t,t+gap/2,true);add(t+gap/2,next,false)}
        else add(t,next,true);
      }else if(part.rhythm==='gallop')add(t,next,true);
      else if(part.rhythm==='tremolo'){
        // Tremolo picking runs at about fourteen strokes a second, whatever the tempo.
        const count=clamp(Math.round(gap*14),2,8);
        for(let j=0;j<count;j++)strokes.push({time:t+gap*j/count,end:t+gap*(j+1)/count,open:true,tremolo:true,main:j===0,up:j%2===1});
      }
    });
    let held;
    for(const st of strokes){
      // A beat's chord holds through its subdivisions, so the root only moves on the beat.
      if(st.main || !held)held=powerChord(all,chordList,st.time,tuning);
      const {root,fifth}=held;
      const mute=st.tremolo?.25:st.open?.08:.85;
      rhythm.push({time:st.time,duration:Math.max(.05,st.end-st.time),pitches:mute>.5?(fifth?[root,root+7]:[root,root+12]):fifth?[root,root+7,root+12]:[root,root+12],
        mute,up:Boolean(st.up),level:scale*(st.open && !st.tremolo?1:st.up?.8:.9)});
      if(st.main)bass.push({time:st.time,duration:Math.max(.05,st.end-st.time),pitch:root-12,level:scale*.9,mute:mute>.5?.5:0});
    }
    drums.push(...drumPart(hits,counts,part,chordList,i>0 && plan[i-1].drums!=='off' || part.intensity>=4));
    if(part.lead==='rest')return;
    const line=analysis.melody.filter(n=>n.time>=s.start && n.time<s.end);
    const mid=median(line.map(n=>n.pitch));
    const shift=mid<60?12:mid>84?-12:0;
    for(const n of line){
      const pitch=n.pitch+shift,level=n.level*(.75+.06*part.intensity);
      leadLine.push({...n,pitch,level,section:i});
    }
  });
  return {rhythm,bass,drums,lead:articulate(leadLine,feel),tuning,beat};
}

// The band's pulse. The left hand's onsets are followed beat by beat: each beat snaps to the
// onset nearest where it should fall, so rubato pulls it along, and a stray inner note or a
// missed one cannot jerk it to double or half time. A beat with no onset is spaced evenly
// between its neighbours. Each beat is then nudged a little toward the midpoint of its
// neighbours, which trims onset jitter without lagging behind the pianist. Every beat is
// numbered so the drums can count bars.
export function pulseTrack(onsets,beat,{smooth=true,strong=[],bend=.08}={}){
  // An onset struck together with a strong one (the bass under a melody note) wins a near tie.
  const cost=(x,ideal,local)=>Math.abs(x-ideal)-(strong.some(s=>Math.abs(s-x)<.04)?local*.08:0);
  const runs=[];
  let i=0;
  while(i<onsets.length){
    let t=onsets[i],local=beat,missed=0;
    const run=[{time:t,real:true}];
    for(;;){
      const ideal=t+local;
      const hit=onsets.filter(x=>Math.abs(x-ideal)<local*.3).sort((a,b)=>cost(a,ideal,local)-cost(b,ideal,local))[0];
      if(hit===undefined){
        // The left hand rests: carry the beat through, and end the run only after four
        // silent beats.
        if(!onsets.some(x=>x>t+local*.3 && x<ideal+local*4))break;
        if(++missed>16)break;
        t=ideal;run.push({time:t,real:false});continue;
      }
      missed=0;
      // The tempo bends by at most a set share a beat (8% for a left hand, which can be busy
      // with stray notes), so a run of fast notes cannot flip it to double time.
      const pull=bend>.1?.5:.25;
      local=clamp(clamp((1-pull)*local+pull*(hit-t),local*(1-bend),local*(1+bend)),beat*.5,beat*2.2);
      t=hit;run.push({time:t,real:true});
    }
    while(run.length && !run.at(-1).real)run.pop();
    if(run.length>=4)runs.push(run);
    const last=run.at(-1)?.time??onsets[i];
    while(i<onsets.length && onsets[i]<=last+beat*.3)i++;
    if(run.length<4 && i<onsets.length && onsets[i]===onsets[i-1])i++;
  }
  const out=[];
  runs.forEach((run,r)=>{
    const times=run.map(b=>b.time);
    // Beats carried through a rest are spread evenly between the real beats either side.
    run.forEach((b,k)=>{
      if(b.real)return;
      let lo=k,hi=k;
      while(!run[lo].real)lo--;
      while(!run[hi].real)hi++;
      times[k]=run[lo].time+(run[hi].time-run[lo].time)*(k-lo)/(hi-lo);
    });
    times.forEach((time,k)=>{
      const n=times.length;
      let moved=time;
      if(smooth && n>=3){
        if(k===0)moved=.5*time+.5*(2*times[1]-times[2]);
        else if(k===n-1)moved=.5*time+.5*(2*times[n-2]-times[n-3]);
        else moved=.5*time+.25*(times[k-1]+times[k+1]);
      }
      out.push({time:moved,count:k,run:r});
    });
  });
  return out;
}
// The tempo the band plays to. The tune's main notes land on the big beats, so they are found
// first (a left hand alone is a fragile guide: its pattern changes from bar to bar). A pianist
// playing alone pushes and pulls every beat, by a few percent and sometimes by a fifth; a band
// that copies that sounds like it cannot hold time. So the big beats are smoothed into a tempo
// that follows the pianist's pace over several beats but not from one beat to the next, with
// each passage (the bare intro, the band) getting its own. Everything the band plays, the lead
// included, is moved onto that steadier time, and each big beat is split into even pulses.
// Where there is no clear tune, the left hand's own pulse is used as played.
export function steady(analysis){
  const {beat,melody}=analysis;
  const low=attacks(leftHand(analysis.accompaniment));
  const own=()=>pulseTrack(attacks([...leftHand(analysis.accompaniment),...melody]),beat);
  const tune=attacks(melody);
  const gaps=tune.slice(1).map((t,i)=>t-tune[i]).filter(g=>g>=beat*2.5 && g<=beat*6);
  const big=gaps.length>=6?median(gaps):0,per=Math.round(big/beat);
  if(!big || per<2 || per>6)return {analysis,track:own()};
  const anchors=pulseTrack(tune,big,{smooth:false,strong:low,bend:.15});
  // A passage boundary: where the texture changes between bare and busy.
  const cuts=analysis.sections.filter((s,i)=>i && s.busy!==analysis.sections[i-1].busy).map(s=>s.start);
  const groups=[];
  for(const a of anchors){
    const g=groups.at(-1);
    if(g && g.run===a.run && !cuts.some(c=>g.times.at(-1)<c-.1 && a.time>=c-.1))g.times.push(a.time);
    else groups.push({run:a.run,times:[a.time]});
  }
  const knots=[],track=[];
  groups.forEach((g,r)=>{
    const t=g.times,n=t.length,W=3;
    const even=t.map((_,k)=>{
      let sw=0,sx=0,sy=0,sxx=0,sxy=0;
      for(let j=Math.max(0,k-W);j<=Math.min(n-1,k+W);j++){
        const w=1-Math.abs(j-k)/(W+1),x=j-k;
        sw+=w;sx+=w*x;sy+=w*t[j];sxx+=w*x*x;sxy+=w*x*t[j];
      }
      const slope=n>1?(sw*sxy-sx*sy)/(sw*sxx-sx*sx||1):0;
      return (sy-slope*sx)/sw;
    });
    even.forEach((e,k)=>{
      knots.push([t[k],e]);
      const next=even[k+1];
      if(next===undefined){track.push({time:e,count:k*per,run:r});return}
      for(let j=0;j<per;j++)track.push({time:e+j*(next-e)/per,count:k*per+j,run:r});
    });
  });
  knots.sort((x,y)=>x[0]-y[0]);
  const warp=time=>{
    if(!knots.length)return time;
    if(time<=knots[0][0])return time+knots[0][1]-knots[0][0];
    if(time>=knots.at(-1)[0])return time+knots.at(-1)[1]-knots.at(-1)[0];
    let i=1;
    while(knots[i][0]<time)i++;
    const [a0,s0]=knots[i-1],[a1,s1]=knots[i];
    return s0+(s1-s0)*(time-a0)/(a1-a0||1);
  };
  const move=n=>{const time=warp(n.time);return {...n,time,duration:Math.max(.03,warp(n.time+n.duration)-time)}};
  const span=list=>list.map(c=>({...c,time:warp(c.time),end:warp(c.end)}));
  const played={...analysis,melody:melody.map(move),accompaniment:analysis.accompaniment.map(move),
    chords:span(analysis.chords),sections:analysis.sections.map(s=>({...s,start:warp(s.start),end:warp(s.end)}))};
  // The left hand's pulse covers what the tune leaves out, such as a passage with no melody.
  const covered=time=>groups.some(g=>time>=warp(g.times[0])-beat*.5 && time<=warp(g.times.at(-1))+beat*.5);
  const rest=own().map(p=>({...p,time:warp(p.time),run:p.run+groups.length})).filter(p=>!covered(p.time));
  return {analysis:played,track:[...track,...rest].sort((a,b)=>a.time-b.time),warp};
}
export const beatGrid=analysis=>steady(analysis).track;

// Patterns over eight pulses, counted from the last chord change. Half time puts the snare
// four pulses in: a backbeat if the pulse is a sixteenth, half time if it is an eighth, so it
// is the safe default when the tempo is ambiguous.
const PATTERNS={
  halftime:{kick:[0,6],snare:[4],hat:[0,2,4,6]},
  backbeat:{kick:[0,4,5],snare:[2,6],hat:[0,1,2,3,4,5,6,7]},
  double:{kick:[0,1,2,3,4,5,6,7],snare:[4],ride:[0,2,4,6]},
  blast:{kick:[0,2,4,6],snare:[1,3,5,7],ride:[0,1,2,3,4,5,6,7]}
};
function drumPart(times,counts,part,chordList,entering){
  const pattern=PATTERNS[part.drums];
  if(!pattern || !times.length)return [];
  const out=[],level=.55+.09*part.intensity;
  // The bar starts on the beat number where the chord most often changes, and then keeps
  // counting, so one misread chord cannot shift the snare.
  const votes=Array(8).fill(0);
  times.forEach((t,k)=>{if(k && chordAt(chordList,t).root!==chordAt(chordList,times[k-1]).root)votes[counts[k]%8]++});
  const phase=votes.indexOf(Math.max(...votes));
  times.forEach((t,k)=>{
    const change=k===0 || chordAt(chordList,t).root!==chordAt(chordList,times[k-1]).root;
    const c=((counts[k]-phase)%8+8)%8;
    if(change && part.intensity>=3)out.push({time:t,voice:'crash',level:level*.8});
    // The band comes in together: the first beat of a section that follows silence is a kick.
    if(k===0 && !entering && !pattern.kick.includes(c))out.push({time:t,voice:'kick',level});
    for(const voice of ['kick','snare','hat','ride'])if(pattern[voice]?.includes(c) && !(voice!=='kick' && voice!=='snare' && change && part.intensity>=3))
      out.push({time:t,voice,level:level*(voice==='hat'?(c%2?.55:.8):voice==='snare' && part.drums==='blast'?.7:1)});
  });
  return out;
}

export function onBeats(chordList,beats,beat){
  const moved=chordList.map(c=>{
    let best=c.time;
    for(const b of beats)if(Math.abs(b-c.time)<beat*.4 && Math.abs(b-c.time)<Math.abs(best-c.time)+(best===c.time?beat:0))best=b;
    return {...c,time:best};
  });
  const out=[];
  moved.forEach((c,i)=>{
    const end=moved[i+1]?.time??c.end;
    if(end-c.time>.02)out.push({...c,end});
  });
  return out;
}

// The power chord at a moment: the chord's root unless it rubs against what the piano is
// sounding then (a semitone away), in which case the pianist's own bass note. The fifth is left
// out when it would rub, leaving root and octave.
function powerChord(notes,chordList,t,tuning){
  const sounding=notes.filter(n=>n.time<=t+.04 && n.time+n.duration>=t+.02);
  const pcs=new Set(sounding.map(n=>n.pitch%12));
  const rubs=pc=>[...pcs].some(x=>[1,11].includes((x-pc+12)%12));
  let root=chordAt(chordList,t).root;
  if(rubs(root)){
    const bass=sounding.filter(n=>n.pitch<60).sort((a,b)=>a.pitch-b.pitch)[0];
    if(bass)root=bass.pitch%12;
  }
  return {root:voicing(root,tuning),fifth:!rubs((root+7)%12)};
}

// Rhythm tab in the shapes a player expects: one finger across three strings in Drop D,
// the root on the low string with the fifth and octave two frets up in E standard.
export function rhythmTab(performance,tuning,capo=0){
  const strings=TUNINGS[tuning],groups=[];
  for(const r of performance.rhythm){
    const fret=r.pitches[0]-strings[0]-capo;
    if(fret<0)return null;
    groups.push(r.pitches.map((pitch,string)=>({time:r.time,pitch,duration:r.duration,level:Math.min(1,r.level),string,fret:pitch-strings[string]-capo})));
  }
  return groups;
}

// Guitar parts as notes for tab and MIDI: the lead, or one line per rhythm stroke.
export function tabNotes(performance,part){
  if(part==='Rhythm')return performance.rhythm.flatMap(r=>r.pitches.map((pitch,i)=>({time:r.time+i*.004,pitch,duration:r.duration,level:r.level})));
  return performance.lead.map(n=>({time:n.time,pitch:n.pitch,duration:n.duration,level:Math.min(1,n.level)}));
}
