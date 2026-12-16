// High-gain arrangement of a piano transcription. The piano is split into a lead line and the
// harmony under it, the left hand sets where the rhythm guitar picks, and the piece is cut into
// sections that a plan (automatic, edited by hand or written by the AI producer) assigns parts to.
// Pure data: amp.js turns the performance into sound.
import {noteLabel} from './band.js';
import {position,barGrid} from './tab.js';

// Strum and arpeggio play full chords, for clean and chorused tones; the rest are power chords.
export const RHYTHMS=['rest','sustain','chug','drive','gallop','tremolo','strum','arpeggio'];
// The lead is one guitar playing one note at a time: stacked harmonies and octaves on a piano
// melody sound wrong on guitar.
export const LEADS=['rest','melody'];
export const DRUMS=['off','halftime','backbeat','double','blast'];
export const TUNINGS={'Drop D':[38,45,50,55,59,64],'E standard':[40,45,50,55,59,64]};
// The amp head, plus the pedals around it: a fuzz in front, a stereo chorus after. On the
// clean channel the gain knob only adds warmth.
export const RIG={gain:8,bass:6,mid:4,treble:6,presence:6,boost:true,tight:true,clean:false,fuzz:0,chorus:0,speed:4};
// The lead plays the melody as written by default: every note picked, a little vibrato on long
// notes. Slides and bends add glides the pianist never played, so they start at zero.
export const FEEL={vibrato:3,slides:0,bends:0,delay:4,reverb:4};
export const LEVELS={rhythm:7,lead:7,bass:6,drums:6};
// Starting sounds: a rig, a lead feel, a mix and how the band builds through the busy sections
// (rhythm, drums, intensity per step), and how hard it is ever played (most, 5 if not given).
// The AI producer can land anywhere between them.
export const SOUNDS={
  metal:{name:'High-gain metal',rig:RIG,feel:FEEL,levels:LEVELS,quiet:'sustain',
    build:[['chug','halftime',3],['drive','halftime',4],['gallop','double',4],['tremolo','double',5]]},
  indie:{name:'Indie rock · warm and jangly',tuning:'E standard',quiet:'arpeggio',most:4,
    rig:{gain:6,bass:4,mid:6,treble:6,presence:5,boost:false,tight:false,clean:true,fuzz:0,chorus:3,speed:3},
    feel:{vibrato:3,slides:0,bends:0,delay:3,reverb:4},levels:{rhythm:6,lead:7,bass:6,drums:5},
    build:[['arpeggio','halftime',2],['arpeggio','backbeat',3],['strum','backbeat',3],['strum','backbeat',4]]},
  chorus:{name:'Chorused clean · 80s ballad',quiet:'arpeggio',
    rig:{gain:3,bass:5,mid:5,treble:6,presence:5,boost:false,tight:false,clean:true,fuzz:0,chorus:7,speed:3},
    feel:{vibrato:4,slides:0,bends:0,delay:5,reverb:8},levels:{rhythm:6,lead:8,bass:6,drums:6},
    build:[['arpeggio','halftime',2],['arpeggio','halftime',3],['strum','halftime',4],['strum','halftime',5]]},
  fuzz:{name:'Fuzz wall · 90s alt rock',quiet:'sustain',
    rig:{gain:5,bass:6,mid:4,treble:6,presence:5,boost:false,tight:false,clean:false,fuzz:8,chorus:0,speed:4},
    feel:{vibrato:4,slides:0,bends:0,delay:3,reverb:4},levels:{rhythm:8,lead:7,bass:6,drums:7},
    build:[['sustain','halftime',3],['strum','backbeat',4],['strum','backbeat',4],['tremolo','backbeat',5]]},
  chill:{name:'Chill chorus · dreamy clean',quiet:'arpeggio',most:3,
    rig:{gain:2,bass:5,mid:4,treble:5,presence:4,boost:false,tight:false,clean:true,fuzz:0,chorus:8,speed:2},
    feel:{vibrato:3,slides:0,bends:0,delay:6,reverb:9},levels:{rhythm:6,lead:7,bass:5,drums:4},
    build:[['arpeggio','halftime',1],['arpeggio','halftime',2],['arpeggio','halftime',2],['arpeggio','halftime',3]]}
};
// Full chords turn to mud through fuzz or high gain, so a guitarist plays power chords there.
export const fullChords=rig=>!rig || rig.clean || (!rig.fuzz && rig.gain<5);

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
// The tune often sits an octave or a twelfth over the left hand, struck with it and only a
// little softer (about 0.9 of it); a bass note's overtones in the tune's register come out far
// softer (0.7 and under). So over a bass note, only a clearly softer note counts as an overtone,
// and a small difference in how loud the recording decodes cannot take a tune note away.
function withoutGhosts(sorted){
  const ghostOf=(n,m)=>m!==n && [12,19,24].includes(n.pitch-m.pitch) && m.time<=n.time+.025;
  const softer=(n,m)=>n.level<m.level*(m.pitch<60 && n.pitch>=60?.7:.85);
  return sorted.filter((n,i)=>{
    for(let j=i;j>=0 && n.time-sorted[j].time<4;j--){
      const m=sorted[j];
      if(!ghostOf(n,m))continue;
      const together=n.time-m.time<.07 && softer(n,m);
      const under=m.time<n.time-.07 && m.time+m.duration>n.time && n.level<.42 && softer(n,m);
      if(together || under)return false;
    }
    for(let j=i+1;j<sorted.length && sorted[j].time-n.time<.07;j++)
      if(ghostOf(n,sorted[j]) && softer(n,sorted[j]))return false;
    return true;
  });
}

// The lead is the singing top voice: strong, sustained and close to the last melody note.
// Everything else is the accompaniment the rhythm guitar and bass follow.
export function split(notes){
  const clean=notes
    .filter(n=>Number.isFinite(n.time+n.pitch+n.duration+n.level) && n.duration>0 && n.time>=0)
    .map(n=>({time:n.time,pitch:Math.round(n.pitch),duration:n.duration,level:clamp(n.level,0,1),...(n.reattack?{reattack:true}:{}),...(n.recovered?{recovered:true}:{})}))
    .sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  const sorted=withoutGhosts(clean);
  const events=[];
  for(const n of sorted){
    if(!events.length || n.time-events.at(-1)[0].time>.06)events.push([]);
    events.at(-1).push(n);
  }
  const melody=[],used=new Set(),origin=new Map();
  let lead;
  for(const event of events){
    const loudest=Math.max(...event.map(n=>n.level));
    // Give the upper voice enough weight to survive a louder inner chord tone. The
    // register and overtone checks still keep octave doubles in the tune's register.
    const score=n=>n.level+.3*Math.min(1,n.duration/.45)+.04*(n.pitch-60)-.018*Math.abs(n.pitch-(lead??n.pitch));
    const loud=event.filter(n=>n.pitch>=57 && n.level>=loudest*.55 && n.level>=.3 && (n.pitch>=60 || n.level>=.45));
    // Within one strike, a note the piano model heard outranks an attack recovered from the
    // spectrum, which may be an overtone of the very notes struck.
    const candidates=loud.some(n=>!n.recovered)?loud.filter(n=>!n.recovered):loud;
    // A note and its octave struck together are one note of the tune, doubled: the lead stays
    // in the line's register (the lower octave to begin with) rather than jumping for one note.
    const register=n=>Math.abs(n.pitch-(lead??-Infinity));
    const top=candidates.filter(n=>!candidates.some(m=>Math.abs(m.pitch-n.pitch)===12 && register(m)<register(n)))
      .sort((a,b)=>score(b)-score(a))[0];
    if(!top)continue;
    const last=melody.at(-1);
    // A held melody note picked up again a moment later is the same note. Basic Pitch often splits
    // one strike into a short attack and its ring, each a little louder than the last: the attack
    // is the strike. It also hears a string stir before it is struck, faintly, barely over the
    // floor (so faint that it might as well not have been heard): a far louder detection, or
    // any louder one after such a faint one, is the strike, and the note takes its time.
    if(last && last.pitch===top.pitch && top.time-last.time<.26){
      const end=Math.max(last.time+last.duration,top.time+top.duration);
      const faint=last.level<.36;
      if(top.level>last.level*(faint?1.2:1.6)){last.time=top.time;last.level=top.level}
      last.duration=end-last.time;
      used.add(top);continue;
    }
    // A rolled octave: the pianist strikes the tune note and its octave a moment apart (Onsets
    // and Frames hears the bottom about a tenth of a second before the top). It is one note of
    // the tune, doubled: the lead plays it once, from the first strike, in the register of the
    // line so far (the lower octave to begin with), and the other stays in the accompaniment.
    if(last && Math.abs(top.pitch-last.pitch)===12 && top.time-last.time<.17){
      const recent=melody.slice(-5,-1).map(n=>n.pitch);
      const home=recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:Math.min(top.pitch,last.pitch);
      const end=Math.max(last.time+last.duration,top.time+top.duration);
      if(Math.abs(top.pitch-home)<Math.abs(last.pitch-home)){
        const note={...top,time:last.time,duration:end-last.time,level:Math.max(top.level,last.level)};
        used.delete(origin.get(last));used.add(top);origin.set(note,top);
        melody[melody.length-1]=note;lead=top.pitch;
      }else{last.duration=end-last.time;last.level=Math.max(top.level,last.level)}
      continue;
    }
    // A chord split across two events by a frame of timing is still one attack: the louder
    // note is the tune, and the other goes back to the accompaniment.
    if(last && top.time-last.time<.06){
      if(top.level<=last.level)continue;
      melody.pop();used.delete(origin.get(last));
    }
    // A softer lower tone shortly after a sustained top note is the rest of a rolled
    // chord. Keep it in the accompaniment rather than cutting the melody short.
    // Short melody notes and a stronger new attack can still start a descending run.
    if(last && last.duration>=.35 && top.time-last.time<Math.min(.18,last.duration*.3)
      && top.pitch<last.pitch && last.pitch-top.pitch<12 && top.level<last.level*.97)continue;
    // A held top note can continue the melody even when it drops by a sixth or more.
    // Other softer notes well below the previous lead are usually inner arpeggio notes.
    const upperVoice=last && top.pitch>=67 && top.duration>=.25 && top.level>=last.level*.8
      && event.every(n=>n.pitch<=top.pitch);
    if(last && top.time-last.time<.5 && top.pitch<last.pitch-7 && top.level<last.level*.85 && !upperVoice)continue;
    if(last && top.time-last.time<.11 && top.level<last.level)continue;
    const note={...top};
    melody.push(note);used.add(top);origin.set(note,top);lead=top.pitch;
  }
  const line=octaveLine(melody,clean);
  for(const n of melody)if(!line.includes(n))used.delete(origin.get(n));
  return {melody:line,accompaniment:sorted.filter(n=>!used.has(n))};
}

// Where the pianist doubles the tune in octaves, the tune is the doubled notes. A lone note
// between them is an inner voice or a misread unless it is as loud as the tune, and a single
// guitar line leaves it out.
function octaveLine(melody,notes){
  const doubled=n=>notes.some(m=>Math.abs(m.pitch-n.pitch)===12 && m.time>=n.time-.1 && m.time<=n.time+.25);
  const paired=melody.filter(doubled);
  return melody.filter(n=>{
    if(paired.includes(n))return true;
    const near=paired.filter(m=>Math.abs(m.time-n.time)<4);
    const around=melody.filter(m=>Math.abs(m.time-n.time)<4);
    // Only where much of the tune nearby is doubled, as in a bare octave intro.
    if(near.length<4 || near.length<around.length*.35)return true;
    return n.level>=.95*median(near.map(m=>m.level));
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
    if(gaps.length>=4)return supportedPulse([...accompaniment,...melody],median(gaps));
  }
  return .5;
}
// How steadily the attacks keep a pulse, from 0 (anywhere) to 1 (every one on it): five seconds
// at a time, each free to run up to 5% quicker or slower, so a pianist's push and pull counts
// little against it.
function keeping(events,pulse,bend=.05){
  let sum=0,total=0;
  for(let from=0;from<events.at(-1).time;from+=2.5){
    const near=events.filter(e=>e.time>=from && e.time<from+5);
    if(near.length<5)continue;
    const weight=near.reduce((s,e)=>s+e.weight,0);
    let best=0;
    for(let k=-3;k<=3;k++){
      const turn=2*Math.PI/(pulse*(1+bend*k/3));
      let x=0,y=0;
      for(const e of near){x+=e.weight*Math.cos(turn*e.time);y+=e.weight*Math.sin(turn*e.time)}
      best=Math.max(best,Math.hypot(x,y)/weight);
    }
    sum+=best*weight;total+=weight;
  }
  return total?sum/total:0;
}
// The attacks, each weighed by how loud, long and low it is.
function weighed(notes){
  const events=[];
  for(const n of [...notes].sort((a,b)=>a.time-b.time)){
    const weight=n.level*(.4+.6*Math.min(1,n.duration/.5))*(n.pitch<55?1.5:1),last=events.at(-1);
    if(last && n.time-last.time<.05)last.weight=Math.min(3,last.weight+weight);
    else events.push({time:n.time,weight});
  }
  return events;
}
// How close the attacks land to the pulses of a track: 1 all on them, 0 anywhere, below 0 between.
function landing(events,times){
  let sum=0,total=0;
  for(const e of events){
    if(e.time<times[0] || e.time>times.at(-1))continue;
    sum+=e.weight*Math.cos(2*Math.PI*position(times,e.time));total+=e.weight;
  }
  return total?sum/total:0;
}
// The usual gap between left-hand notes is the pulse where the left hand runs evenly. Where it
// plays a broken rhythm (a riff of long and short notes), the usual gap can fall between two
// counts, and a few notes heard differently move it from half the tempo to twice it. So the gap
// stands only if the piece keeps it nearly as steadily as the eighth note it keeps best.
function supportedPulse(notes,gap){
  const events=weighed(notes);
  if(events.length<16)return gap;
  let best=gap,top=0;
  // Eighths from 67 to 150 quarters a minute, the middle of that range a little likelier.
  for(let p=.2;p<=.45;p*=1.015){
    const value=keeping(events,p)*Math.exp(-(Math.log(p/.29)**2)/(2*PACE**2));
    if(value>top){top=value;best=p}
  }
  if(keeping(events,gap)>=KEPT*keeping(events,best))return gap;
  // With that much give, periods close together fit about alike: held strictly, one fits best.
  let exact=best,most=0;
  for(let p=best*.94;p<=best*1.06;p*=1.005){
    const value=keeping(events,p,0);
    if(value>most){most=value;exact=p}
  }
  return exact;
}
const PACE=.45,KEPT=.75;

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
// always stay. Between them, four things a piano does sound like stray extra notes on guitar,
// and are left to the accompaniment: striking the same note again before the tune moves on (a
// guitarist lets it ring), or an attack only the spectrum heard, off the big beats; a note clearly quieter than the tune around it (an inner voice of the
// right hand, not the tune); a lone flick too short to hold, struck well away from the half beat
// (a grace note or a finger brushing a key on the way to the main note); and the rolled chord
// after the tune's final note.
function mainTune(melody,accompaniment,beat){
  const tune=attacks(melody);
  const steps=tune.slice(1).map((t,i)=>t-tune[i]).filter(g=>g>=beat*2.5 && g<=beat*6);
  if(steps.length<6)return {melody,accompaniment};
  const big=median(steps);
  const strong=attacks(leftHand(accompaniment));
  const anchors=new Set(tuneBeats(melody,big,strong).map(a=>a.time));
  const main=n=>anchors.has(n.time);
  const dropped=[];
  const kept=[];
  melody.forEach((n,i)=>{
    if(main(n)){kept.push(n);return}
    const before=melody.slice(0,i).reverse().find(main),after=melody.slice(i+1).find(main);
    const ref=Math.max(before?.level??0,after?.level??0),last=kept.at(-1);
    // A re-strike heard by the attack check counts the same: a single line lets the note ring.
    const repeat=last && last.pitch===n.pitch && n.time-last.time<big*1.1;
    // An attack the piano model never heard, recovered from the recording's spectrum, is often
    // a string stirring or an overtone rising: it joins the tune only on one of its big beats.
    const unheard=n.recovered;
    // A note held through much of the beat may sit a little under the tune (a passing note);
    // a short one has to be nearly as loud, or it is an inner voice.
    const held=clamp((n.duration/big-.2)/.25,0,1);
    const quiet=n.level<ref*(.85-.15*held);
    const ending=before && !after && n.time-before.time<big*1.5;
    if(repeat){last.duration=Math.max(last.duration,n.time+n.duration-last.time)}
    if(repeat || unheard || quiet || ending){dropped.push(n);return}
    kept.push(n);
  });
  // Flicks, among what is left: the only note between two main notes, too short to hold, and
  // well off the half beat. A run of quick notes has company and stays.
  const tune2=kept.filter((n,i)=>{
    const before=kept[i-1],after=kept[i+1];
    if(main(n) || !before || !after || !main(before) || !main(after))return true;
    const flick=n.duration<big*.2 && Math.abs((n.time-before.time)/(after.time-before.time)-.5)>.25;
    if(flick)dropped.push(n);
    return !flick;
  });
  return {melody:tune2,accompaniment:[...accompaniment,...dropped].sort((a,b)=>a.time-b.time||a.pitch-b.pitch)};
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
// ringing chords (or arpeggios, for a clean sound); then the busy sections build one by one.
export function autoPlan(analysis,sound='metal'){
  const {build,quiet,most=5}=SOUNDS[sound]??SOUNDS.metal;
  const busy=analysis.sections.filter(s=>s.busy).length;
  // Faint, clipped notes in an otherwise empty bass register are misreads, not a left hand.
  const low=attacks(leftHand(analysis.accompaniment).filter(n=>n.level>=.3 && n.duration>=.12));
  let k=0;
  return analysis.sections.map((s,i)=>{
    const bare=low.filter(t=>t>=s.start && t<s.end).length<(s.end-s.start)/3;
    if(bare)return {rhythm:'rest',lead:'melody',drums:'off',intensity:2};
    if(!s.busy)return {rhythm:quiet,lead:'melody',drums:i===0?'off':'halftime',intensity:i===0?2:Math.min(4,most)};
    const [rhythm,drums,intensity]=build[Math.min(3,Math.floor(k++*4/Math.max(1,busy)))];
    return {rhythm,lead:'melody',drums,intensity};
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
      // A hammer-on or pull-off belongs in a quick run: after a held note the string has died
      // away, and a note barely excited sounds like a mistake, so a slow tune is picked.
      else if(size>0 && size<=2 && n.time-prev.time<.3 && chance(i,2)<slides/10){e.attack='legato';e.glide=.012}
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
// the recording even when the tempo drifts. bars are the tab's bars (barGrid in tab.js) on the
// same steady pulse; without them the drums count the bars found in the piece.
export function perform(source,plan,{feel=FEEL,tuning=source.tuning,rig,bars}={}){
  const full=fullChords(rig);
  // One steady pulse for the whole piece, shared by every part, with the piece moved onto it.
  const {analysis,track,warp}=steady(source);
  const grid=bars??barGrid(analysis,track,warp(source.duration??analysis.duration??0));
  const {beat}=analysis;
  const rhythm=[],bass=[],leadLine=[],drums=[];
  // Chord changes move onto the nearest beat, so a change heard a few milliseconds after the
  // beat is still played on it rather than one stroke late.
  const chordList=onBeats(analysis.chords,track.map(p=>p.time),beat);
  const all=[...analysis.melody,...analysis.accompaniment];
  analysis.sections.forEach((s,i)=>{
    const part=plan[i],scale=.5+.1*part.intensity;
    // Where to pick: the pulse, or where the left hand rests, the pulse the bars are counted on
    // through the rest (so the drums keep the same beats), or failing that a steady one from the
    // section start.
    let hits=track.filter(p=>p.time>=s.start-.03 && p.time<s.end-.05);
    if(hits.length<2 && part.rhythm!=='sustain'){
      hits=[];
      grid.times.forEach((time,count)=>{if(time>=s.start-.03 && time<s.end-.05)hits.push({time,count})});
      if(hits.length<2){
        hits=[];
        for(let t=s.start,k=0;t<s.end-.05;t+=beat,k++)hits.push({time:t,count:k});
      }
    }
    const counts=hits.map(h=>h.count);
    hits=hits.map(h=>h.time);
    const changes=chordList.filter(c=>c.end>s.start && c.time<s.end-.2).map(c=>Math.max(c.time,s.start));
    const strokes=[];
    const rootAt=t=>chordAt(chordList,t).root;
    if(part.rhythm==='sustain')changes.forEach((t,k)=>strokes.push({time:t,end:Math.min(changes[k+1]??s.end,t+3.5),open:true,main:true}));
    else if(part.rhythm==='strum'){
      // Strummed eighths: down on the beat, up between, each ringing into the next.
      const at=hits.filter((_,k)=>counts[k]%2===0),up=hits.map((_,k)=>counts[k]%4===2).filter((_,k)=>counts[k]%2===0);
      at.forEach((t,k)=>{
        const change=k===0 || rootAt(t)!==rootAt(at[k-1]);
        strokes.push({time:t,end:at[k+1]??Math.min(s.end,t+beat*2),open:true,main:change || !up[k],up:up[k] && !change,chord:true});
      });
      // The bass holds each root until the next one.
      const mains=strokes.filter(st=>st.main);
      mains.forEach((st,k)=>st.hold=mains[k+1]?.time??st.end);
    }else if(part.rhythm==='arpeggio'){
      // One string a pulse, climbing the chord and back, each note ringing until the chord
      // changes. The bass takes the root on the beat.
      let step=0;
      hits.forEach((t,k)=>{
        if(k && rootAt(t)!==rootAt(hits[k-1]))step=0;
        const change=chordList.find(c=>c.time>t+.02)?.time??s.end;
        const end=Math.max(t+.1,Math.min(s.end,change,t+3));
        strokes.push({time:t,end,open:true,main:step%4===0,note:step,hold:Math.max(t+.1,Math.min(hits[k+4]??end,change,s.end)),chord:true});
        step++;
      });
    }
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
      // A beat's chord holds through its subdivisions, so the root only moves on the beat. A
      // full chord keeps one shape until the chord changes, so an arpeggio never stumbles.
      const chord=chordAt(chordList,st.time);
      if(!held || (st.chord?held.chord!==chord:st.main))held={...powerChord(all,chordList,st.time,tuning),chord};
      const {root,fifth}=held;
      if(st.chord){
        const shape=full?barre(held):fifth?[root,root+7,root+12]:[root,root+12,root+24];
        const pitches=st.note!==undefined?[shape[ARPEGGIOS[shape.length][st.note%8]]]:st.up?shape.slice(full?-4:-2):shape;
        rhythm.push({time:st.time,duration:Math.max(.05,st.end-st.time),pitches,mute:0,up:Boolean(st.up),
          level:scale*(st.note!==undefined?.8:st.up?.72:.95),voicing:full || st.note!==undefined?'chord':undefined});
        if(st.main)bass.push({time:st.time,duration:Math.max(.05,st.hold-st.time),pitch:root-12,level:scale*.9,mute:0});
        continue;
      }
      const mute=st.tremolo?.25:st.open?.08:.85;
      rhythm.push({time:st.time,duration:Math.max(.05,st.end-st.time),pitches:mute>.5?(fifth?[root,root+7]:[root,root+12]):fifth?[root,root+7,root+12]:[root,root+12],
        mute,up:Boolean(st.up),level:scale*(st.open && !st.tremolo?1:st.up?.8:.9)});
      if(st.main)bass.push({time:st.time,duration:Math.max(.05,st.end-st.time),pitch:root-12,level:scale*.9,mute:mute>.5?.5:0});
    }
    const before=i>0 && plan[i-1]?.drums!=='off',after=i+1<analysis.sections.length && plan[i+1]?.drums!=='off';
    drums.push(...drumPart(grid,s,hits,part,chordList,beat,{entering:before || part.intensity>=4,fillIn:before,fillOut:after}));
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
// How many notes fall on a pulse (or halfway between two) of the stretch from a to b counted in
// per pulses, out of all the notes inside it.
function onPulses(onsets,a,b,per){
  const step=(b-a)/per;
  let hit=0,all=0;
  for(const x of onsets){
    if(x<a-step*.2 || x>=b-step*.2)continue;
    all++;
    const f=((x-a)/step%1+1)%1;
    if(Math.min(f,1-f)<.15 || Math.abs(f-.5)<.08)hit++;
  }
  return {hit,all};
}
// Tune beats whose stretch to the next one, counted in per pulses, runs far off the piece's
// pulse and leaves most of the notes off the count, while counting it at the piece's pulse puts
// them on it, are wrong there: their run breaks. (A beat the left hand fills with a triplet is
// still a beat: its stretch is at the piece's pulse.)
function checkedBeats(anchors,onsets,per,beat){
  const wrong=new Set();
  anchors.forEach((a,k)=>{
    const next=anchors[k+1];
    if(!next || next.run!==a.run)return;
    const span=next.time-a.time,off=Math.abs(Math.log(span/per/beat));
    if(off<Math.log(1.15))return;
    const counted=onPulses(onsets,a.time,next.time,per);
    if(counted.all<3)return;
    const n=Math.max(1,Math.round(span/beat));
    if(n===per || Math.abs(Math.log(span/n/beat))>Math.log(1.1))return;
    const other=onPulses(onsets,a.time,next.time,n);
    if(other.hit/other.all-counted.hit/counted.all>.3)wrong.add(k);
  });
  // A wrong stretch takes both its beats out of the count.
  return anchors.filter((a,k)=>!wrong.has(k) && !wrong.has(k-1));
}
export function steady(analysis){
  const {beat,melody}=analysis;
  const low=attacks(leftHand(analysis.accompaniment));
  const own=()=>pulseTrack(attacks([...leftHand(analysis.accompaniment),...melody]),beat);
  const tune=attacks(melody);
  const gaps=tune.slice(1).map((t,i)=>t-tune[i]).filter(g=>g>=beat*2.5 && g<=beat*6);
  const big=gaps.length>=6?median(gaps):0,per=Math.round(big/beat);
  const same=time=>time;
  if(!big || per<2 || per>6)return {analysis,track:own(),warp:same,unwarp:same};
  // The tune's beats, checked against what is played: where counting them per pulses apart misses
  // the notes (a tune that opens in running eighths can be heard in threes), the stretch is left
  // to the pianist's own pulse.
  const anchors=checkedBeats(tuneBeats(melody,big,low),attacks([...leftHand(analysis.accompaniment),...melody]),per,beat);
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
  const through=(pairs,time)=>{
    if(!pairs.length)return time;
    if(time<=pairs[0][0])return time+pairs[0][1]-pairs[0][0];
    if(time>=pairs.at(-1)[0])return time+pairs.at(-1)[1]-pairs.at(-1)[0];
    let i=1;
    while(pairs[i][0]<time)i++;
    const [a0,s0]=pairs[i-1],[a1,s1]=pairs[i];
    return s0+(s1-s0)*(time-a0)/(a1-a0||1);
  };
  const warp=time=>through(knots,time);
  // Back from the band's time to the recording's, for parts that keep the pianist's timing.
  const inverse=knots.map(([a,s])=>[s,a]).sort((x,y)=>x[0]-y[0]);
  const unwarp=time=>through(inverse,time);
  const move=n=>{const time=warp(n.time);return {...n,time,duration:Math.max(.03,warp(n.time+n.duration)-time)}};
  const span=list=>list.map(c=>({...c,time:warp(c.time),end:warp(c.end)}));
  const played={...analysis,melody:melody.map(move),accompaniment:analysis.accompaniment.map(move),
    chords:span(analysis.chords),sections:analysis.sections.map(s=>({...s,start:warp(s.start),end:warp(s.end)}))};
  // The left hand's pulse covers what the tune leaves out, such as a passage with no melody.
  const covered=time=>groups.some(g=>time>=warp(g.times[0])-beat*.5 && time<=warp(g.times.at(-1))+beat*.5);
  const rest=own().map(p=>({...p,time:warp(p.time),run:p.run+groups.length})).filter(p=>!covered(p.time));
  // A tune over a riff of threes and fives has no even big beat: counted into pulses, it drifts
  // off the notes. Where the piece keeps its own pulse clearly better, that is the count.
  const whole=[...track,...rest].sort((a,b)=>a.time-b.time).map(p=>unwarp(p.time));
  const events=weighed([...analysis.accompaniment,...melody]);
  const usual=median(whole.slice(1).map((t,i)=>t-whole[i]).filter(g=>g>beat*.3)),plain=own();
  if(events.length>=16 && usual>0 && plain.length>1 && (keeping(events,usual)<KEPT*keeping(events,beat)
    || landing(events,whole)<KEPT*landing(events,plain.map(p=>p.time))))return {analysis,track:plain,warp:same,unwarp:same};
  return {analysis:played,track:[...track,...rest].sort((a,b)=>a.time-b.time),warp,unwarp};
}
export const beatGrid=analysis=>steady(analysis).track;

// The tune's big beats, chosen as a whole rather than one at a time. A tracker that picks each
// beat as it goes can be led off by one stray note: it bends its tempo toward it and never comes
// back. Here every path through the tune's attacks is scored at once: each beat earns how strong
// its note is (loud, held, struck with the left hand), and loses for a tempo that jumps from the
// beat before or strays far from the piece's own, and for beats it skips because the tune holds a
// note or rests. The best path wins. Skipped beats are filled in evenly, a gap of more than four
// beats starts a new run, and runs under four beats are left out. Same shape as pulseTrack.
export function tuneBeats(melody,big,strong=[]){
  const times=attacks(melody);
  if(times.length<2)return [];
  const near=(t,list,within)=>list.filter(x=>Math.abs(x-t)<within);
  const salience=times.map(t=>Math.max(...melody.filter(n=>n.time>=t-1e-6 && n.time<t+.06)
    .map(n=>n.level*(.55+.45*Math.min(1,n.duration/(.5*big))))) + (near(t,strong,.04).length?.1:0));
  const JUMP=5,STRAY=1,SKIP=.35,BREAK=2;
  const prior=p=>-STRAY*Math.log(p/big)**2;
  // A state is a pair of real beats, the later one last, with m beats from the first to it.
  // ended[j] is the best path that finished before beat j, for a new run to start from.
  const states=[],byLast=times.map(()=>[]),ended=times.map(()=>0);
  for(let k=1;k<times.length;k++){
    for(let j=0;j<k;j++){
      const gap=times[k]-times[j];
      if(gap>4.6*big)continue;
      for(let m=1;m<=4;m++){
        const p=gap/m;
        if(p<.6*big || p>1.6*big)continue;
        let best=ended[j]-BREAK+salience[j],from=null;
        for(const s of byLast[j]){
          const score=s.score-JUMP*Math.log(p/s.p)**2;
          if(score>best){best=score;from=s}
        }
        const state={j,k,m,p,from,score:best+salience[k]+prior(p)-SKIP*(m-1)};
        states.push(state);byLast[k].push(state);
      }
    }
    const top=Math.max(0,...byLast[k].map(s=>s.score));
    for(let i=k+1;i<times.length;i++)ended[i]=Math.max(ended[i],top);
  }
  // The best path is one run; where it began afresh, the best path that had ended before it is
  // the run before, and so on back.
  const best=list=>list.reduce((a,s)=>!a || s.score>a.score?s:a,null);
  const runs=[];
  for(let end=best(states);end && end.score>0;){
    const chain=[];
    for(let s=end;s;s=s.from)chain.unshift(s);
    const run=[times[chain[0].j]];
    for(const s of chain){
      for(let q=1;q<s.m;q++)run.push(times[s.j]+(times[s.k]-times[s.j])*q/s.m);
      run.push(times[s.k]);
    }
    runs.unshift(run);
    end=best(states.filter(s=>s.k<chain[0].j));
  }
  const out=[];
  runs.filter(run=>run.length>=4).forEach((run,r)=>run.forEach((time,count)=>out.push({time,count,run:r})));
  return out;
}

// Grooves over one bar, in eighth notes from beat one, for each way of counting a bar. Half time
// is the spacious one (the snare once, in the middle of a bar of four); backbeat twice as busy;
// double a double kick under the half-time snare; blast a blast beat. A bar of six eighths is
// felt in three twos (3/4) or two threes (6/8), and the grooves follow that.
const eighths=n=>Array.from({length:n},(_,i)=>i),onEighths=n=>eighths(n).filter(i=>i%2===0),offEighths=n=>eighths(n).filter(i=>i%2);
export const GROOVES={
  '4/4':{halftime:{kick:[0,6],snare:[4],hat:[0,2,4,6]},backbeat:{kick:[0,4,5],snare:[2,6],hat:eighths(8)},
    double:{kick:eighths(8),snare:[4],ride:[0,2,4,6]},blast:{kick:onEighths(8),snare:offEighths(8),ride:eighths(8)}},
  '3/4':{halftime:{kick:[0],snare:[4],hat:[0,2,4]},backbeat:{kick:[0,3],snare:[2,4],hat:eighths(6)},
    double:{kick:eighths(6),snare:[4],ride:[0,2,4]},blast:{kick:onEighths(6),snare:offEighths(6),ride:eighths(6)}},
  '6/8':{halftime:{kick:[0],snare:[3],hat:[0,3]},backbeat:{kick:[0,2],snare:[3],hat:eighths(6)},
    double:{kick:eighths(6),snare:[3],ride:[0,3]},blast:{kick:onEighths(6),snare:offEighths(6),ride:eighths(6)}},
  '12/8':{halftime:{kick:[0,9],snare:[6],hat:[0,3,6,9]},backbeat:{kick:[0,6,8],snare:[3,9],hat:eighths(12)},
    double:{kick:eighths(12),snare:[6],ride:[0,3,6,9]},blast:{kick:onEighths(12),snare:offEighths(12),ride:eighths(12)}}
};
// Fills mark the ends of phrases. A long one (the last two beats; a whole bar of 6/8) ends every
// eighth bar and leads into the next section when it has drums; from intensity 3 a short one
// (the last beat) ends every fourth. It runs down the kit from the snare to the floor tom, in
// sixteenths from intensity 4 or under a double kick or blast, with the kick on each beat under
// it, and the next bar opens with a crash. Quietly played (intensity 1 or 2), only the long ones
// stay, a beat of snare growing louder.
const FILL_KIT=[['snare'],['snare','tom-low'],['snare','tom-high','tom-low'],['snare','tom-high','tom-mid','tom-low']];
function fillLength(n,last,fillOut,intensity){
  if(last)return fillOut && n>=1?'long':null;
  if(n%8===7)return 'long';
  return n%4===3 && intensity>=3?'short':null;
}
// One section's drums: the groove for the bar's count, played on the bars, with fills at the
// ends of phrases. The groove plays only where the rhythm guitar has its beats (hits), so it rests
// with the band when the pianist pauses, and lands on the guitar's strokes; fills may add the
// sixteenths between them. Fill hits are marked fill.
function drumPart(grid,section,hits,part,chordList,beat,{entering=false,fillIn=false,fillOut=false}={}){
  const groove=(GROOVES[grid.meter.sig]??GROOVES['4/4'])[part.drums];
  if(!groove || !hits.length)return [];
  const out=[],level=.55+.09*part.intensity;
  // Pulses an eighth note takes, and eighth notes a counted beat takes.
  const step=grid.meter.unit/8,group=grid.meter.beat/step;
  const near=.02,on=t=>hits.find(h=>Math.abs(h-t)<near);
  const playing=t=>{
    if(on(t)!==undefined)return true;
    const before=hits.findLast(h=>h<t),after=hits.find(h=>h>t);
    return before!==undefined && after!==undefined && after-before<beat*1.6;
  };
  const inside=t=>t>=section.start-.03 && t<section.end-.05;
  const at=x=>{const i=Math.floor(x);return x===i?grid.times[i]:grid.times[i]+(grid.times[i+1]-grid.times[i])*(x-i)};
  // The bars this section plays in. Its phrases count the bars that start in it, leaving out a
  // pickup or a sliver of a bar left by a rest.
  const bars=[];
  for(const bar of grid.bars){
    if(grid.times[bar.to]<section.start-.03)continue;
    if(grid.times[bar.from]>=section.end-.05)break;
    const places=[];
    for(let e=0;e*step<bar.to-bar.from-1e-9;e++){
      const t=at(bar.from+e*step);
      if(inside(t) && playing(t))places.push({t:on(t)??t,e});
    }
    bars.push({bar,places,counted:grid.times[bar.from]>=section.start-.03 && bar.to-bar.from>=grid.meter.bar/2});
  }
  const counted=bars.filter(b=>b.counted);
  const kinds=counted.map((b,n)=>b.places.length?fillLength(n,n===counted.length-1,fillOut,part.intensity):null);
  // Two fills a bar apart crowd each other: the later one, into the next phrase or section, plays.
  kinds.forEach((kind,n)=>{if(kind && kinds[n+1])kinds[n]=null});
  const fills=[];
  counted.forEach((b,n)=>{
    const kind=kinds[n];
    if(!kind)return;
    const quiet=part.intensity<=2,beats=quiet?1:kind==='short'?1:Math.min(2,Math.round((b.bar.to-b.bar.from)/step/group)||1);
    // The fill ends where the band stops or the section changes; less than a beat of it is no fill.
    const end=b.places.at(-1).e+1,from=Math.max(0,end-beats*group);
    const span=b.places.filter(p=>p.e>=from);
    if(span.length<group)return;
    const fast=!quiet && (part.intensity>=4 || part.drums==='double' || part.drums==='blast');
    const notes=[];
    for(const p of span){
      p.fill=true;
      notes.push({t:p.t,e:p.e});
      const half=at(b.bar.from+(p.e+.5)*step);
      if(fast && (p.e+.5)*step<b.bar.to-b.bar.from && inside(half) && playing(half))notes.push({t:half,e:p.e+.5});
    }
    const kit=quiet?FILL_KIT[0]:FILL_KIT[Math.min(4,notes.length)-1];
    notes.forEach(({t,e},i)=>{
      const voice=kit[Math.floor(i*kit.length/notes.length)];
      out.push({time:t,voice,level:level*(quiet?.45+.35*(i+1)/notes.length:.6+.4*(i+1)/notes.length),fill:true});
      if(!quiet && Number.isInteger(e) && e%group===0)out.push({time:t,voice:'kick',level:level*.9,fill:true});
    });
    fills.push(bars.indexOf(b));
  });
  // Crashes: the bar after a fill, a section's first beat when it comes in loud or straight
  // after drums, and at full intensity each downbeat where the chord changes.
  const opens=new Set(fills.map(i=>bars[i+1]?.places[0]).filter(p=>p?.e===0));
  const places=bars.flatMap(b=>b.places);
  places.forEach((p,k)=>{
    const {t,e}=p;
    const change=k>0 && chordAt(chordList,t).root!==chordAt(chordList,places[k-1].t).root;
    const crash=opens.has(p) || k===0 && (fillIn || part.intensity>=3) || e===0 && change && part.intensity>=5;
    if(crash)out.push({time:t,voice:'crash',level:level*.8});
    if(p.fill)return;
    // The band comes in together: the first beat of a section that follows silence is a kick.
    if((k===0 && !entering || opens.has(p)) && !groove.kick.includes(e))out.push({time:t,voice:'kick',level});
    for(const voice of ['kick','snare','hat','ride'])if(groove[voice]?.includes(e) && !(crash && (voice==='hat' || voice==='ride')))
      out.push({time:t,voice,level:level*(voice==='hat'?(e%group?.55:.8):voice==='snare' && part.drums==='blast'?.7:1)});
  });
  return out.sort((a,b)=>a.time-b.time);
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
  const chord=chordAt(chordList,t);
  let root=chord.root,third=chord.minor?3:4;
  if(rubs(root)){
    const bass=sounding.filter(n=>n.pitch<60).sort((a,b)=>a.pitch-b.pitch)[0];
    // Under the pianist's own bass note the chord's quality is unknown, so no third.
    if(bass && bass.pitch%12!==root){root=bass.pitch%12;third=null}
  }
  if(third!==null && rubs((root+third)%12))third=null;
  return {root:voicing(root,tuning),fifth:!rubs((root+7)%12),third};
}
// Which string of the shape each of eight pulses picks: up from the root and back down. A shape
// that lost its third or fifth gets its own pattern, so no note is picked twice in a row.
const ARPEGGIOS={6:[0,2,3,4,5,4,3,2],5:[0,2,3,4,3,2,1,2],4:[0,1,2,3,2,1,2,3],3:[0,1,2,1,0,1,2,1]};
// The barre shape a guitarist grabs for a full chord: root on the lowest string, then fifth,
// octave, third, fifth and octave. A note that would rub with the piano is left out.
function barre({root,fifth,third}){
  return [0,fifth?7:null,12,third===null?null:12+third,fifth?19:null,24].filter(x=>x!==null).map(x=>root+x);
}

// Rhythm tab in the shapes a player expects: one finger across three strings in Drop D,
// the root on the low string with the fifth and octave two frets up in E standard.
// Full chords and arpeggios have no one-finger shape: the general tab arranger lays them out.
export function rhythmTab(performance,tuning,capo=0){
  if(performance.rhythm.some(r=>r.voicing))return null;
  const strings=TUNINGS[tuning],groups=[];
  for(const r of performance.rhythm){
    const fret=r.pitches[0]-strings[0]-capo;
    if(fret<0)return null;
    groups.push(r.pitches.map((pitch,string)=>({time:r.time,pitch,duration:r.duration,level:Math.min(1,r.level),string,fret:pitch-strings[string]-capo,mute:r.mute})));
  }
  return groups;
}

// Guitar parts as notes for tab and MIDI: the lead with how each note is reached (picked,
// hammered, slid or bent) and its vibrato, or one line per rhythm stroke with its palm muting.
export function tabNotes(performance,part){
  if(part==='Rhythm')return performance.rhythm.flatMap(r=>r.pitches.map((pitch,i)=>({time:r.time+i*.004,pitch,duration:r.duration,level:r.level,mute:r.mute})));
  return performance.lead.map(n=>({time:n.time,pitch:n.pitch,duration:n.duration,level:Math.min(1,n.level),attack:n.attack,vibrato:n.vibrato}));
}
