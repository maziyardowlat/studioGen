// Piano sheet music from a recording, checked the way an engraver and an advanced pianist would
// check it. Five short original pieces (a G minor waltz, a lyrical C major piece with a pickup
// and a held tune over inner voices, a 6/8 barcarolle, a G minor study and a swing tune; see
// score-fixtures.mjs)
// are played into Basic Pitch-style notes, run through the Transcribe page's pipeline, and the
// MusicXML that comes out is read back with an independent parser. The checks follow the usual
// conventions of piano engraving (Gould, Behind Bars) and of harmonic spelling, not the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import {WALTZ,LYRICAL,BARCAROLLE,SWING,MINOR,perform,transcribe,readMusicXML,valueTicks,onsetMatch,describeNote,TICKS,barCount,parseName} from './score-fixtures.mjs';
import {analyze,steady} from '../src/heavy.js';
import {barGrid,retime} from '../src/tab.js';
import {buildScore} from '../src/score.js';
import {toMusicXML} from '../src/musicxml.js';

// Each piece and way of playing is transcribed once.
const cache=new Map();
function run(fx,variant={}){
  const id=fx.title+'|'+fx.bpm+'|'+JSON.stringify(variant);
  if(!cache.has(id)){
    const played=perform(fx,{lead:0,...variant});
    const out=transcribe(played.notes,played.end,{title:fx.title});
    cache.set(id,{fx,...played,...out,parsed:readMusicXML(out.xml)});
  }
  return cache.get(id);
}
// Human playing: attacks up to 20 ms early or late, the beat drifting ±8% over two bars, the
// pedal holding the left hand to the end of each bar, levels ±0.08, and Basic Pitch's ghosts.
const HUMAN={lead:.03,jitter:.02,rubato:.08,pedal:true,ghosts:true,levelNoise:.08};
const JITTER={lead:.03,jitter:.02};

const barOf=t=>t.measure;
const where=n=>'bar '+n.measure+' beat '+(1+n.onset/TICKS).toFixed(2)+' (staff '+n.staff+', voice '+n.voice+')';
const list=(items,max=12)=>items.slice(0,max).join('; ')+(items.length>max?'; … '+(items.length-max)+' more':'');
function metronome(parsed){
  for(const m of parsed.measures)for(const d of m.directions){
    const mm=/<metronome\b[\s\S]*?<\/metronome>/.exec(d.body);
    if(mm)return {unit:/<beat-unit>(\w+)/.exec(mm[0])[1],dotted:/<beat-unit-dot\s*\/>/.test(mm[0]),perMinute:+/<per-minute>([\d.]+)/.exec(mm[0])[1]};
  }
  return null;
}
const words=parsed=>parsed.measures.flatMap(m=>m.directions.flatMap(d=>[...d.body.matchAll(/<words\b[^>]*>([^<]*)<\/words>/g)].map(w=>w[1])));

// Each note of the piece paired with the note the score wrote for it: where the bars are right,
// at its own bar, beat and pitch; otherwise the nearest written note of the same pitch at about
// the same place in the piece, so spelling and hands can be judged even when the bars are not.
function align(truth,parsed){
  const out=new Map(),used=new Set(),exact=new Map();
  for(const n of parsed.onsets){
    const k=n.measure+'/'+n.onset+'/'+n.midi;
    if(!exact.has(k))exact.set(k,[]);
    exact.get(k).push(n);
  }
  for(const t of truth){
    const n=exact.get(t.measure+'/'+t.tick+'/'+t.midi)?.find(x=>!used.has(x));
    if(n){out.set(t,n);used.add(n)}
  }
  const starts=[];
  let total=0;
  for(const m of parsed.measures){starts.push(total);total+=m.written}
  const totalQ=Math.max(...truth.map(t=>t.q+t.dur));
  const share=n=>(starts[n.index]+n.onset)/total;
  for(const t of truth){
    if(out.has(t))continue;
    let best=null;
    for(const n of parsed.onsets){
      if(used.has(n) || n.midi!==t.midi)continue;
      const d=Math.abs(share(n)-t.q/totalQ);
      if(d<.05 && (!best || d<best.d))best={n,d};
    }
    if(best){out.set(t,best.n);used.add(best.n)}
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Engraving checks on the MusicXML alone.

// Every voice of every bar adds up to the bar: the time signature's length, the pickup's own
// (shorter) length in an implicit first bar, and in the last bar either a whole bar or what the
// pickup leaves of one. Within a voice the notes and rests follow each other with no gap or overlap.
function barFillProblems(parsed){
  const problems=[];
  const first=parsed.measures[0];
  let pickup=null;
  parsed.measures.forEach((m,i)=>{
    const voices=new Map();
    for(const n of m.notes){
      if(n.grace || n.chord)continue;
      const k=n.staff+'/'+n.voice;
      if(!voices.has(k))voices.set(k,[]);
      voices.get(k).push(n);
    }
    const sums=[];
    for(const [k,items] of voices){
      items.sort((a,b)=>a.onset-b.onset);
      let cursor=0;
      for(const n of items){
        if(n.onset!==cursor)problems.push('bar '+m.number+' voice '+k+': '+(n.onset>cursor?'gap':'overlap')+' at tick '+cursor+'→'+n.onset);
        cursor=Math.max(cursor,n.onset+n.dur);
      }
      sums.push([k,cursor]);
      if(cursor>m.expected)problems.push('bar '+m.number+' voice '+k+' lasts '+cursor+' ticks, longer than its '+m.time.beats+'/'+m.time.beatType+' ('+m.expected+')');
    }
    if(m.implicit){
      if(i!==0)problems.push('bar '+m.number+' is implicit but not the first bar');
      pickup=sums[0]?.[1];
      if(sums.some(([,s])=>s!==pickup))problems.push('pickup bar voices differ: '+sums.map(([k,s])=>k+'='+s).join(' '));
      if(!(pickup<m.expected))problems.push('pickup bar is not shorter than a whole bar');
    }else{
      const ok=[m.expected];
      if(i===parsed.measures.length-1 && first.implicit && pickup)ok.push(m.expected-pickup);
      for(const [k,s] of sums)if(!ok.includes(s))problems.push('bar '+m.number+' voice '+k+' adds up to '+s+' ticks, not '+ok.join(' or '));
    }
  });
  return problems;
}

// Every value as printed (type, dots, tuplet ratio) is the length the note lasts.
function valueProblems(parsed){
  const problems=[];
  for(const m of parsed.measures)for(const n of m.notes){
    if(n.grace)continue;
    if(n.measureRest){if(n.dur!==m.written && !(m.implicit))problems.push('bar '+m.number+': whole-bar rest of '+n.dur);continue}
    const v=valueTicks(n);
    if(v!==n.dur)problems.push(where(n)+': '+(n.rest?'rest':n.name)+' printed as '+n.type+'.'.repeat(n.dots)+(n.tuplet?' ('+n.tuplet.actual+':'+n.tuplet.normal+')':'')+' = '+v+' ticks but lasts '+n.dur);
  }
  return problems;
}

// Note values show the beat. Simple time (x/4): a note starting off the beat stays inside its
// beat, except a quarter on the half beat (eighth–quarter–eighth); in 4/4 nothing hides beat
// three except a note from beat one, or a half (or dotted half) from beat two (quarter–half–
// quarter); no dotted rests; a rest off the beat stays inside its beat; a rest longer than a beat
// starts on beat one (or a half rest on beat three of 4/4). Compound time (x/8): the dotted
// quarter is the beat; a note off the beat stays inside it; a note from a beat lasts whole beats
// or less; no rest crosses a beat, and a rest off the beat is a single eighth (or less).
function beatProblems(parsed){
  const problems=[];
  for(const m of parsed.measures){
    const {beats,beatType}=m.time,compound=beatType===8 && beats%3===0;
    const B=compound?72:48,full=m.expected;
    const len=m.notes.filter(n=>!n.grace && !n.chord).reduce((a,n)=>Math.max(a,n.onset+n.dur),0);
    const offset=m.implicit?full-len:0;
    for(const n of m.notes){
      if(n.grace || n.chord || n.hidden || n.measureRest || n.tuplet)continue;
      const s=n.onset+offset,d=n.dur,e=s+d,next=Math.ceil((s+1)/B)*B;
      const what=(n.rest?'rest':n.name)+' ('+n.type+'.'.repeat(n.dots)+') at '+where(n);
      if(!compound){
        if(n.rest){
          if(n.dots)problems.push('dotted rest in simple time: '+what);
          if(s%B && e>next)problems.push('rest crosses a beat: '+what);
          if(s%B===0 && d>B && !(s===0 || (beats===4 && d===2*B && s===2*B)))problems.push('rest longer than a beat away from beat one'+(beats===4?' or three':'')+': '+what);
        }else{
          if(s%B && e>next && !(s%(B/2)===0 && d===B && !(beats===4 && s<2*B && e>2*B)))problems.push('off-beat note crosses the next beat: '+what);
          if(s%B===0 && beats===4 && s<2*B && e>2*B && !(s===0 || (s===B && (d===2*B || d===3*B))))problems.push('note hides beat three of 4/4: '+what);
        }
      }else{
        if(s%B && e>next)problems.push((n.rest?'rest':'note')+' crosses a dotted-quarter beat: '+what);
        if(!n.rest && s%B===0 && d>B && d%B)problems.push('note from a beat lasts part of the next: '+what);
        if(n.rest && s%B===0 && d>B && d%B)problems.push('rest from a beat lasts part of the next: '+what);
        if(n.rest && s%B && d>B/3)problems.push('rest off the beat longer than an eighth (write separate eighth rests): '+what);
      }
    }
  }
  return problems;
}

// Beams: begin, continue, end in order on each level; every beamed note an eighth or shorter;
// each group inside one beat, except four plain eighths over half a bar of 4/4 and a whole bar of
// eighths in 3/4; and two eighths (or shorter) next to each other in one beat of one voice are
// beamed together rather than flagged.
function beamProblems(parsed){
  const problems=[];
  const short=new Set(['eighth','16th','32nd','64th']);
  const level=n=>({eighth:1,'16th':2,'32nd':3,'64th':4})[n.type]??0;
  for(const m of parsed.measures){
    const {beats,beatType}=m.time,compound=beatType===8 && beats%3===0,B=compound?72:48;
    const voices=new Map();
    for(const n of m.notes){
      if(n.grace || n.chord || n.rest || n.hidden)continue;
      const k=n.staff+'/'+n.voice;
      if(!voices.has(k))voices.set(k,[]);
      voices.get(k).push(n);
    }
    for(const [k,items] of voices){
      items.sort((a,b)=>a.onset-b.onset);
      let open=null,id=0;
      const groups=[];
      for(const n of items){
        const b=n.beams['1'];
        n.group=null;
        if(b===undefined){if(open){problems.push('bar '+m.number+' voice '+k+': beam left open before '+where(n));open=null}continue}
        if(b==='begin'){if(open)problems.push('bar '+m.number+' voice '+k+': beam begins inside another at '+where(n));open={id:++id,notes:[n]};groups.push(open);n.group=open.id}
        else if(b==='continue' || b==='end'){
          if(!open){problems.push('bar '+m.number+' voice '+k+': beam '+b+' with no begin at '+where(n));continue}
          open.notes.push(n);n.group=open.id;
          if(b==='end')open=null;
        }
        if(!short.has(n.type))problems.push('beamed '+n.type+' at '+where(n));
        for(let l=2;l<=4;l++){
          const has=n.beams[String(l)]!==undefined;
          if(has!==(level(n)>=l))problems.push(n.type+' at '+where(n)+(has?' has':' lacks')+' beam level '+l);
        }
      }
      if(open)problems.push('bar '+m.number+' voice '+k+': beam not ended by the bar line');
      for(const g of groups){
        const s=g.notes[0].onset,last=g.notes.at(-1),e=last.onset+last.dur;
        const inBeat=Math.floor(s/B)===Math.floor((e-1)/B);
        const halfBar=!compound && beats===4 && Math.floor(s/(2*B))===Math.floor((e-1)/(2*B)) && g.notes.every(n=>n.type==='eighth' && !n.dots);
        const wholeBar=!compound && beats===3 && s===0 && e===m.expected && g.notes.every(n=>n.type==='eighth' && !n.dots);
        if(!inBeat && !halfBar && !wholeBar)problems.push('bar '+m.number+' voice '+k+': beam group from beat '+(1+s/TICKS).toFixed(2)+' to '+(1+e/TICKS).toFixed(2)+' crosses a beat');
      }
      for(let i=1;i<items.length;i++){
        const a=items[i-1],b=items[i];
        if(!short.has(a.type) || !short.has(b.type) || b.onset!==a.onset+a.dur)continue;
        if(Math.floor(a.onset/B)!==Math.floor(b.onset/B))continue;
        if(a.group===null || a.group!==b.group)problems.push('bar '+m.number+' voice '+k+': '+a.name+' '+a.type+' and '+b.name+' '+b.type+' in one beat are not beamed together (beat '+(1+a.onset/TICKS).toFixed(2)+')');
      }
    }
  }
  return problems;
}

// Ties: each joins a note to the next note of the same written pitch in the same staff and voice,
// starting exactly where it ends, and the tied notation goes with it.
function tieProblems(parsed){
  const problems=[];
  const starts=[];
  let at=0;
  for(const m of parsed.measures){starts.push(at);at+=m.written}
  const abs=n=>starts[n.index]+n.onset;
  const notes=parsed.notes.filter(n=>!n.rest && !n.grace);
  const byKey=new Map();
  for(const n of notes){
    const k=n.staff+'/'+n.voice+'/'+n.step+n.alter+'/'+n.octave+'@'+abs(n);
    byKey.set(k,n);
  }
  for(const n of notes){
    if(n.tieStart!==n.tiedStart || n.tieStop!==n.tiedStop)problems.push('tie and tied disagree at '+where(n));
    if(n.tieStart){
      const k=n.staff+'/'+n.voice+'/'+n.step+n.alter+'/'+n.octave+'@'+(abs(n)+n.dur);
      const to=byKey.get(k);
      if(!to || !to.tieStop)problems.push(n.name+' at '+where(n)+' is tied to nothing of its pitch right after it');
    }
    if(n.tieStop){
      const from=notes.find(x=>x.tieStart && x.staff===n.staff && x.voice===n.voice && x.midi===n.midi && x.step===n.step && abs(x)+x.dur===abs(n));
      if(!from)problems.push(n.name+' at '+where(n)+' ends a tie that nothing starts');
    }
  }
  return problems;
}

// Accidentals as a reader keeps track of them, staff by staff and bar by bar: the key signature,
// changed by any accidental earlier in the bar on the same line (step and octave), reset at the
// bar line. A note tied from before carries its accidental and is never marked again; it does not
// change the line for the notes after it. Returns the accidentals the reader needs and does not
// get (or gets wrong), and those printed again where nothing changed in the bar.
const SIGN={'-2':['flat-flat','double-flat'],'-1':['flat'],0:['natural'],1:['sharp'],2:['double-sharp','sharp-sharp']};
function accidentalProblems(parsed){
  const missing=[],repeated=[];
  for(const m of parsed.measures){
    const sig=new Map(),f=m.key.fifths;
    for(let i=0;i<Math.abs(f);i++)sig.set(f>0?'FCGDAEB'[i]:'BEADGCF'[i],Math.sign(f));
    for(const staff of [1,2]){
      const notes=m.notes.filter(n=>n.staff===staff && !n.rest && !n.hidden)
        .map((n,i)=>({n,i})).sort((a,b)=>a.n.onset-b.n.onset || (b.n.grace-a.n.grace) || a.i-b.i).map(x=>x.n);
      const state=new Map();
      for(const n of notes){
        const line=n.step+n.octave,current=state.has(line)?state.get(line).alter:sig.get(n.step)??0;
        const shown=n.accidental && !n.accidental.cautionary;
        if(n.tieStop && !n.grace){
          if(shown)repeated.push(n.name+' tied over at '+where(n)+' repeats its '+n.accidental.value);
          continue;
        }
        if(n.alter!==current){
          if(!n.accidental)missing.push(n.name+' at '+where(n)+' needs a '+SIGN[n.alter][0]+' (the reader would play '+(current?SIGN[current][0]:'natural')+')');
          else if(!SIGN[n.alter].includes(n.accidental.value))missing.push(n.name+' at '+where(n)+' is marked '+n.accidental.value);
          state.set(line,{alter:n.alter});
        }else if(shown && state.has(line)){
          repeated.push(n.name+' at '+where(n)+' repeats a '+n.accidental.value+' already in force in the bar');
        }
      }
    }
  }
  return {missing,repeated};
}

// Notes struck together by one hand (one staff, one moment): within a tenth and five fingers.
function stretchProblems(parsed){
  const problems=[];
  const groups=new Map();
  for(const n of parsed.onsets){
    const k=n.index+'/'+n.staff+'/'+n.onset;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(n);
  }
  for(const g of groups.values()){
    const midis=[...new Set(g.map(n=>n.midi))].sort((a,b)=>a-b);
    if(midis.at(-1)-midis[0]>16)problems.push('staff '+g[0].staff+' bar '+g[0].measure+' beat '+(1+g[0].onset/TICKS).toFixed(2)+': '+g.map(n=>n.name).join(' ')+' spans '+(midis.at(-1)-midis[0])+' semitones');
    if(midis.length>5)problems.push('staff '+g[0].staff+' bar '+g[0].measure+': '+midis.length+' notes at once');
  }
  return problems;
}

// The pieces and playings the engraving checks run on.
const ENGRAVED=()=>[
  ['waltz',run(WALTZ)],['lyrical',run(LYRICAL)],['barcarolle',run(BARCAROLLE)],['swing',run({...SWING,bpm:100})],['minor study',run(MINOR)],
  ['lyrical, played humanly',run(LYRICAL,HUMAN)],['barcarolle, played humanly',run(BARCAROLLE,HUMAN)]
];
const each=(check)=>ENGRAVED().flatMap(([name,r])=>check(r.parsed).map(p=>name+': '+p));

// =============================================================================================
// Metre, tempo and bars.

test('waltz (3/4, quarter = 150): written in 3/4 at about 150 a minute, sixteen bars of bass–chord–chord',()=>{
  const r=run(WALTZ),p=r.parsed,tempo=metronome(p);
  const got=p.measures[0].time.beats+'/'+p.measures[0].time.beatType+', '+tempo?.perMinute+' a '+tempo?.unit+', '+p.measures.length+' bars';
  assert.deepEqual(p.measures[0].time,{beats:3,beatType:4},'time signature: '+got);
  assert.equal(tempo?.unit,'quarter','beat unit: '+got);
  assert.ok(Math.abs(tempo.perMinute/150-1)<=.08,'tempo should be about 150 a quarter: '+got);
  assert.equal(p.measures.length,16,'bars: '+got);
});

test('waltz at any usual waltz tempo (100 to 168 a quarter) is written in 3/4, one bar per bar played',()=>{
  const wrong=[];
  for(const bpm of [100,120,132,168]){
    const r=run({...WALTZ,bpm}),p=r.parsed,tempo=metronome(p);
    const sig=p.measures[0].time.beats+'/'+p.measures[0].time.beatType;
    if(sig!=='3/4' || p.measures.length!==16 || tempo?.unit!=='quarter' || Math.abs(tempo.perMinute/bpm-1)>.08)
      wrong.push('played at '+bpm+': written in '+sig+' at '+tempo?.perMinute+' a '+tempo?.unit+' over '+p.measures.length+' bars');
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('lyrical 4/4 piece: one-beat pickup as an implicit bar 0, then eight bars of 4/4 at quarter ≈ 84',()=>{
  const p=run(LYRICAL).parsed,tempo=metronome(p);
  assert.deepEqual(p.measures[0].time,{beats:4,beatType:4});
  assert.equal(p.measures[0].implicit,true,'the pickup bar is implicit');
  assert.equal(p.measures[0].number,'0','the pickup is bar 0');
  assert.equal(p.measures[0].written,TICKS,'the pickup lasts one beat');
  assert.deepEqual(p.measures.slice(1).map(m=>m.number),['1','2','3','4','5','6','7','8']);
  assert.ok(p.measures.slice(1).every(m=>!m.implicit && m.written===4*TICKS));
  assert.equal(tempo.unit,'quarter');
  assert.ok(Math.abs(tempo.perMinute/84-1)<=.08,'tempo '+tempo.perMinute);
});

test('6/8 barcarolle: written in 6/8 (not 3/4), dotted quarter ≈ 72, eight bars',()=>{
  const p=run(BARCAROLLE).parsed,tempo=metronome(p);
  assert.deepEqual(p.measures[0].time,{beats:6,beatType:8});
  assert.equal(p.measures.length,8);
  assert.ok(!p.measures[0].implicit);
  assert.equal(tempo.unit,'quarter');
  assert.equal(tempo.dotted,true,'the beat of 6/8 is a dotted quarter');
  assert.ok(Math.abs(tempo.perMinute/72-1)<=.08,'tempo '+tempo.perMinute);
});

test('a moment of silence before the first note does not move the bar lines',()=>{
  // A recording starts when the pianist presses record, not on the first note.
  const wrong=[];
  for(const fx of [LYRICAL,BARCAROLLE])for(const lead of [.2,.3,.75,1,2]){
    const r=run(fx,{lead}),p=r.parsed,m=onsetMatch(r.truth,p);
    const sig=p.measures[0].time.beats+'/'+p.measures[0].time.beatType;
    if(sig!==fx.sig || m.ratio<.95)wrong.push(fx.title+' after '+lead+' s of silence: '+sig+', '+Math.round(100*m.ratio)+'% of notes on the right beat');
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('swing at quarter = 132 (walking bass in quarters) is written in 4/4 at about 132',()=>{
  const r=run(SWING),p=r.parsed,tempo=metronome(p);
  const sig=p.measures[0].time.beats+'/'+p.measures[0].time.beatType;
  const got=sig+' at '+tempo?.perMinute+' a '+tempo?.unit+', '+p.measures.length+' bars';
  assert.equal(sig,'4/4',got);
  assert.ok(Math.abs(tempo.perMinute/132-1)<=.08,got);
  assert.equal(p.measures.length,8,got);
});

test('swing eighths are written as straight eighths under a "Swing" marking, not as triplets or dotted pairs',()=>{
  const p=run({...SWING,bpm:100}).parsed;
  assert.ok(words(p).some(w=>/swing/i.test(w)),'a Swing marking: '+words(p).join(' | '));
  const right=p.sounding.filter(n=>n.staff===1);
  const odd=right.filter(n=>n.tuplet || n.onset%24 || n.dur%24 || n.dots && n.type==='eighth').map(where);
  assert.deepEqual(odd,[],list(odd));
});

test('a swing tune that starts on beat one gets no pickup: its bars fall where its harmony changes',()=>{
  const r=run({...SWING,bpm:100}),m=onsetMatch(r.truth,r.parsed);
  assert.ok(!r.parsed.measures[0].implicit,'no pickup bar expected; got an implicit bar of '+r.parsed.measures[0].written/TICKS+' beats');
  assert.ok(m.ratio>=.9,Math.round(100*m.ratio)+'% on the right beat; e.g. '+list(m.missing.map(describeNote),6));
});

// =============================================================================================
// Onsets on the right beats: each note of the piece in the score's bar and beat, at its pitch.

for(const [label,fx,variant,need] of [
  ['clean, metronomic',LYRICAL,{},.95],['clean, metronomic',BARCAROLLE,{},.95],['clean, metronomic',WALTZ,{},.95],['clean, metronomic',MINOR,{},.95],
  ['±20 ms jitter',LYRICAL,JITTER,.9],['±20 ms jitter',BARCAROLLE,JITTER,.9],
  ['rubato ±8%, jitter, pedal, level noise, ghosts',LYRICAL,HUMAN,.85],['rubato ±8%, jitter, pedal, level noise, ghosts',BARCAROLLE,HUMAN,.85]
]){
  test('onsets ('+label+'): '+Math.round(need*100)+'% or more of the notes of '+fx.title+' land in the right bar on the right beat',()=>{
    const r=run(fx,variant),m=onsetMatch(r.truth,r.parsed);
    assert.ok(m.ratio>=need,(100*m.ratio).toFixed(1)+'% ('+m.hits+'/'+m.total+'); missing e.g. '+list(m.missing.map(describeNote),8)+'; written instead e.g. '+list(m.extra,8));
  });
}

// =============================================================================================
// Key and spelling.

test('key signature and mode: G minor (2 flats) for the waltz and the study, C major, D major (2 sharps), F major (1 flat)',()=>{
  const pieces=[[WALTZ,run(WALTZ)],[LYRICAL,run(LYRICAL)],[BARCAROLLE,run(BARCAROLLE)],[SWING,run({...SWING,bpm:100})],[MINOR,run(MINOR)]];
  assert.deepEqual(pieces.map(([fx,r])=>[fx.title,r.parsed.measures[0].key]),pieces.map(([fx])=>[fx.title,fx.key]));
});

test('waltz spelling: leading tone F#, never Gb; B natural of V7/iv, never Cb; Neapolitan Ab, never G#; rising C#, never Db; F natural, never E#',()=>{
  // In this waltz every pitch class has one spelling throughout, so the check needs no bars.
  const want={6:'F#',11:'B',8:'Ab',1:'C#',5:'F',3:'Eb',10:'Bb',0:'C',2:'D',7:'G',9:'A'};
  const wrong=new Map();
  for(const n of run(WALTZ).parsed.notes){
    if(n.rest)continue;
    const name=n.step+(n.alter>0?'#'.repeat(n.alter):'b'.repeat(-n.alter));
    if(name!==want[n.midi%12]){const k=want[n.midi%12]+' written as '+name;wrong.set(k,(wrong.get(k)??0)+1)}
  }
  const report=[...wrong].map(([k,c])=>k+' ×'+c);
  assert.deepEqual(report,[],report.join('; '));
});

test('minor-key spelling: melodic minor E natural and F# rising, F and Eb falling; the F# of D7 stays F# as it falls to F; the Neapolitan Ab stays Ab as it rises to A',()=>{
  const r=run(MINOR),pairs=align(r.truth,r.parsed);
  const wrong=[];
  for(const t of r.truth){
    const n=pairs.get(t);
    if(n && n.name!==t.name)wrong.push(t.name+' (bar '+t.measure+' beat '+(1+t.tick/TICKS)+', '+t.voice+') written as '+n.name);
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('even eighths are written as eighths: the study opens with two bars of eighths in both hands, with no dotted pairs or ties',()=>{
  const p=run(MINOR).parsed;
  const wrong=[];
  for(const staff of [1,2]){
    const notes=p.notes.filter(n=>n.staff===staff && !n.rest && !n.chord && !n.grace);
    // The opening eighths, and whatever the score wrote between them: sixteen in the left hand;
    // twelve in the right, whose bar 2 ends on a half note.
    const onsets=notes.filter(n=>!n.tieStop);
    const until=notes.indexOf(onsets[staff===1?12:16]);
    const opening=notes.slice(0,until<0?notes.length:until);
    const odd=opening.filter(n=>n.type!=='eighth' || n.dots || n.tieStart || n.tieStop);
    if(odd.length)wrong.push('staff '+staff+': '+opening.map(n=>n.name+' '+n.type+'.'.repeat(n.dots)+(n.tieStart?'~':'')).join(' '));
  }
  assert.deepEqual(wrong,[],wrong.join(' | '));
});

// The chromatic notes of the lyrical piece, each with the spelling the harmony and the line ask for.
function lyricalSpelling(filter){
  const r=run(LYRICAL),pairs=align(r.truth,r.parsed);
  const wrong=[];
  for(const t of r.truth.filter(t=>t.alter!==0 && filter(t))){
    const n=pairs.get(t);
    if(!n)wrong.push(t.name+' (bar '+t.measure+', '+t.voice+') not found');
    else if(n.name!==t.name)wrong.push(t.name+' (bar '+t.measure+' beat '+(1+t.tick/TICKS)+', '+t.voice+') written as '+n.name);
  }
  return wrong;
}
test('secondary dominants are spelled with their leading tones: G# in E7 (V7/vi, bar 2), F# in D7 (V7/V, bar 6)',()=>{
  const wrong=lyricalSpelling(t=>t.measure===2 || t.measure===6 || (t.measure===5 && t.tick===168));
  assert.deepEqual(wrong,[],wrong.join('; '));
});
test('chromatic lines: rising notes take sharps (G–G#–A, C–C#–D), falling notes take flats (A–Ab–G, E–Eb–D)',()=>{
  const wrong=lyricalSpelling(t=>t.voice==='melody' && [3,4,5,7].includes(t.measure) && t.tick!==168);
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('a diatonic piece is spelled from its key: every note of the D major barcarolle and the F major swing tune as written',()=>{
  const wrong=[];
  for(const r of [run(BARCAROLLE),run({...SWING,bpm:100})]){
    const pairs=align(r.truth,r.parsed);
    for(const t of r.truth){const n=pairs.get(t);if(n && n.name!==t.name)wrong.push(r.fx.title+': '+t.name+' written as '+n.name)}
  }
  assert.deepEqual(wrong,[],list(wrong));
});

test('no double sharps or double flats in pieces that need none',()=>{
  const doubles=ENGRAVED().flatMap(([name,r])=>r.parsed.sounding.filter(n=>Math.abs(n.alter)>1).map(n=>name+': '+n.name+' at '+where(n)));
  assert.deepEqual(doubles,[],list(doubles));
});

// =============================================================================================
// Accidentals.

test('accidentals: an altered note is marked the first time in its bar (per staff and octave), a return to the key-signature note is cancelled, and signs reset at the bar line',()=>{
  const missing=ENGRAVED().flatMap(([name,r])=>accidentalProblems(r.parsed).missing.map(p=>name+': '+p));
  assert.deepEqual(missing,[],list(missing));
});

test('accidentals are not repeated within a bar, nor on a note tied over the bar line',()=>{
  const repeated=ENGRAVED().flatMap(([name,r])=>accidentalProblems(r.parsed).repeated.map(p=>name+': '+p));
  assert.deepEqual(repeated,[],list(repeated));
});

test('the F# anticipated on the last eighth of bar 5 is tied over the bar line: eighth tied to a half note, sharp only on the first',()=>{
  const p=run(LYRICAL).parsed;
  const a=p.notes.find(n=>n.measure==='5' && n.midi===78 && n.onset===168 && !n.rest);
  const b=p.notes.find(n=>n.measure==='6' && n.midi===78 && n.onset===0 && !n.rest);
  assert.ok(a && b,'F#5 in bar 5 beat 4.5 and in bar 6 beat 1');
  assert.equal(a.name,'F#5');
  assert.ok(a.tieStart && a.dur===24 && a.accidental?.value==='sharp','bar 5: '+a.type+' '+(a.tieStart?'tied':'not tied')+', accidental '+a.accidental?.value);
  assert.ok(b.tieStop && !b.accidental,'bar 6: the tied note carries no accidental');
  assert.equal(b.dur,2*TICKS,'bar 6: the tied F# lasts two beats (a half note), got '+b.type+'.'.repeat(b.dots)+' = '+b.dur/TICKS+' beats');
  assert.ok(!b.tieStart,'the tie ends in bar 6');
});

// =============================================================================================
// Note values, rests, beams and ties.

test('every voice of every bar adds up to the bar; the pickup is implicit and shorter; no bar is overfull',()=>{
  const problems=each(barFillProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('every printed value (type, dots, tuplet) is the length the note or rest lasts',()=>{
  const problems=each(valueProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('note values show the beats: nothing hides beat three of 4/4, off-beat notes stay in their beat, no dotted rests in simple time, rests do not hide beats; in 6/8 everything groups in dotted quarters',()=>{
  const problems=each(beatProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('beams are well formed, stay inside a beat (or half a bar of 4/4 eighths), and join the eighths of a beat',()=>{
  const problems=each(beamProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('ties join two notes of the same pitch in the same voice, the second starting where the first ends',()=>{
  const problems=each(tieProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('a breath in the tune (6/8 bar 4: dotted quarter, quarter rest, eighth) is written as a rest, not as the note tied through it',()=>{
  const p=run(BARCAROLLE).parsed;
  const v=p.notes.filter(n=>n.measure==='4' && n.staff===1 && !n.chord && !n.grace);
  const d=v.find(n=>n.midi===74 && n.onset===0);
  const at72=v.find(n=>n.onset===72);
  assert.ok(d,'D5 on beat one of bar 4');
  assert.ok(d.dur===72 && !d.tieStart,'D5 is one dotted quarter: got '+d.type+'.'.repeat(d.dots)+(d.tieStart?' tied on':''));
  assert.ok(at72?.rest && at72.dur===48,'a quarter rest at the second beat: got '+(at72?(at72.rest?'rest':at72.name)+' '+at72.type+(at72.tieStop?' (tied from D5)':''):'nothing'));
});

test('the final held chord is one value in each hand: a whole note in 4/4, a dotted half in 6/8',()=>{
  const wrong=[];
  for(const [fx,bar,len,rh,lh] of [[LYRICAL,'8',192,[64,67,72],[36,43,48]],[BARCAROLLE,'8',144,[74,78,81],[38,45,50]]]){
    const p=run(fx).parsed;
    for(const [staff,midis] of [[1,rh],[2,lh]]){
      const notes=p.notes.filter(n=>n.measure===bar && n.staff===staff && !n.rest);
      const ok=midis.every(x=>notes.some(n=>n.midi===x && n.onset===0 && n.dur===len && !n.tieStart && !n.tieStop)) && notes.length===midis.length;
      if(!ok)wrong.push(fx.title+' staff '+staff+': '+notes.map(n=>n.name+' '+n.type+'.'.repeat(n.dots)+'@'+n.onset).join(', '));
    }
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

// =============================================================================================
// Hands and voices.

test('hands: the tune and the inner right-hand notes on the treble staff, every left-hand note on the bass staff',()=>{
  const wrong=[];
  for(const r of [run(LYRICAL),run(BARCAROLLE),run(WALTZ),run(MINOR)]){
    const pairs=align(r.truth,r.parsed);
    for(const t of r.truth){
      const n=pairs.get(t);
      if(n && n.staff!==(t.hand==='R'?1:2))wrong.push(r.fx.title+': '+(t.hand==='R'?'right':'left')+'-hand '+t.name+' (bar '+t.measure+' beat '+(1+t.tick/TICKS)+') on the '+(n.staff===1?'treble':'bass')+' staff');
    }
  }
  assert.deepEqual(wrong,[],list(wrong,16));
});

test('no hand is asked to stretch more than a tenth or play more than five notes at once',()=>{
  const problems=each(stretchProblems);
  assert.deepEqual(problems,[],list(problems));
});

test('a held tune note over moving inner notes is one long note in voice 1 (stem up) with the inner eighths in voice 2 (stem down)',()=>{
  const r=run(LYRICAL),p=r.parsed;
  const wrong=[];
  // Bars 1, 2 and 6: a half note held over three inner eighths; bar 3: a dotted half over five.
  for(const [bar,midi,len] of [['1',76,96],['2',74,96],['3',72,144],['6',78,96]]){
    const held=p.notes.find(n=>n.measure===bar && n.staff===1 && n.midi===midi && n.onset===0 && !n.rest);
    if(!held){wrong.push('bar '+bar+': no held note on beat one');continue}
    const problems=[];
    if(held.dur!==len)problems.push('written as '+held.type+'.'.repeat(held.dots)+' ('+held.dur/TICKS+' beats) instead of '+len/TICKS+' beats');
    if(held.tieStart)problems.push('tied on to another piece within the bar');
    if(held.stem!=='up')problems.push('stem '+held.stem);
    const intruders=p.notes.filter(n=>n.measure===bar && n.staff===1 && n.voice===held.voice && !n.rest && !n.chord && n.onset>0 && n.onset<len);
    if(intruders.length)problems.push('voice '+held.voice+' also plays '+intruders.map(n=>n.name+'@'+(1+n.onset/TICKS)).join(' ')+' under it');
    for(const t of r.truth.filter(t=>t.voice==='inner' && String(t.measure)===bar)){
      const n=p.onsets.find(x=>x.measure===bar && x.onset===t.tick && x.midi===t.midi);
      if(!n)problems.push('inner '+t.name+' at beat '+(1+t.tick/TICKS)+' missing');
      else if(n.staff!==1 || n.voice===held.voice || n.stem!=='down')problems.push('inner '+t.name+' at beat '+(1+t.tick/TICKS)+' in staff '+n.staff+' voice '+n.voice+' stem '+n.stem);
    }
    if(problems.length)wrong.push('bar '+bar+' '+held.name+': '+problems.join(', '));
  }
  assert.deepEqual(wrong,[],wrong.join(' | '));
});

// =============================================================================================
// What Basic Pitch adds and what a soft accompaniment risks.

test('Basic Pitch\'s ghost overtones (a soft octave or twelfth over a loud bass note) are not written as notes',()=>{
  const extra=[];
  for(const fx of [LYRICAL,BARCAROLLE,WALTZ,MINOR]){
    const r=run(fx,{ghosts:true});
    for(const midi of new Set(r.ghosts.map(g=>g.pitch))){
      const want=r.truth.filter(t=>t.midi===midi).length,got=r.parsed.onsets.filter(n=>n.midi===midi).length;
      if(got>want)extra.push(fx.title+': '+(got-want)+' extra '+r.parsed.onsets.find(n=>n.midi===midi).name);
    }
  }
  assert.deepEqual(extra,[],extra.join('; '));
});

test('a soft left hand under the pedal keeps every note: chord tones an octave or a twelfth above a ringing bass are not overtones',()=>{
  // The after-beat chords of a waltz and the broken chords of a ballad are played softly while
  // the bass rings on; each is struck on its own beat, with other notes, so it is a real note.
  const lost=[];
  for(const fx of [WALTZ,LYRICAL,BARCAROLLE,MINOR]){
    const r=run(fx,{pedal:true,levels:{lh:.36}});
    const counts=new Map();
    for(const t of r.truth.filter(t=>t.hand==='L'))counts.set(t.midi,(counts.get(t.midi)??{name:t.name,want:0,got:0})),counts.get(t.midi).want++;
    for(const n of r.parsed.onsets)if(counts.has(n.midi))counts.get(n.midi).got++;
    for(const c of counts.values())if(c.got<c.want)lost.push(fx.title+': '+(c.want-c.got)+' of '+c.want+' '+c.name);
  }
  assert.deepEqual(lost,[],lost.join('; '));
});

// =============================================================================================
// Determinism and the file itself.

test('the same recording always gives the same MusicXML, and writing the score leaves the notes untouched',()=>{
  const played=perform(LYRICAL,HUMAN);
  const copy=structuredClone(played.notes);
  const a=transcribe(structuredClone(played.notes),played.end).xml;
  const b=transcribe(structuredClone(played.notes),played.end).xml;
  assert.equal(a,b,'two runs on copies of the same notes');
  // The same note objects, used twice: buildScore must not change them on the way.
  const x=analyze(played.notes,played.end),beats=steady(x);
  const grid=retime(barGrid(beats.analysis,beats.track,Math.max(played.end,beats.warp(played.end)),{meter:'auto'}),beats.unwarp);
  const once=toMusicXML(buildScore(played.notes,grid,{chords:x.chords,tune:x.melody,title:'Test'}));
  const twice=toMusicXML(buildScore(played.notes,grid,{chords:x.chords,tune:x.melody,title:'Test'}));
  assert.equal(once,twice,'building twice from the same objects');
  assert.deepEqual(played.notes,copy,'the input notes are unchanged');
});

test('the MusicXML is a two-staff piano part: divisions, treble and bass clefs, bars numbered in order, a final bar line',()=>{
  for(const [name,r] of ENGRAVED()){
    const {xml,parsed}=r;
    assert.match(xml,/^<\?xml version="1.0"/,name);
    assert.match(xml,/<score-partwise version="4.0">/,name);
    assert.ok(parsed.divisions>0,name+': divisions');
    assert.match(xml,/<staves>2<\/staves>/,name);
    assert.equal(parsed.measures[0].clefs['1'],'G2',name+': treble clef');
    assert.equal(parsed.measures[0].clefs['2'],'F4',name+': bass clef');
    const start=parsed.measures[0].implicit?0:1;
    assert.deepEqual(parsed.measures.map(m=>m.number),parsed.measures.map((_,i)=>String(start+i)),name+': bar numbers');
    assert.match(parsed.measures.at(-1).barline??'',/light-heavy/,name+': final bar line');
    assert.deepEqual(parsed.errors,[],name);
    for(const tag of ['measure','note','part','attributes','direction','notations'])
      assert.equal((xml.match(new RegExp('<'+tag+'[ >]','g'))??[]).length,(xml.match(new RegExp('</'+tag+'>','g'))??[]).length,name+': <'+tag+'> balanced');
  }
});

// A few hand-written bars, each with a known engraving error, so the checks above are known to
// see what they claim to see (and to pass a bar written correctly).
function miniXML(bars,{fifths=0,beats=4,beatType=4}={}){
  const out=['<?xml version="1.0"?><score-partwise version="4.0"><part id="P1">'];
  bars.forEach((items,i)=>{
    out.push('<measure number="'+(i+1)+'">');
    if(!i)out.push('<attributes><divisions>'+TICKS+'</divisions><key><fifths>'+fifths+'</fifths><mode>major</mode></key><time><beats>'+beats+'</beats><beat-type>'+beatType+'</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>');
    for(const x of items){
      if(x.backup){out.push('<backup><duration>'+x.backup+'</duration></backup>');continue}
      let pitch='<rest/>';
      if(x.name!=='r'){const q=parseName(x.name);pitch='<pitch><step>'+q.step+'</step>'+(q.alter?'<alter>'+q.alter+'</alter>':'')+'<octave>'+q.octave+'</octave></pitch>'}
      out.push('<note>'+(x.chord?'<chord/>':'')+pitch+'<duration>'+x.dur+'</duration>'+(x.tie?'<tie type="'+x.tie+'"/>':'')+'<voice>'+(x.voice??1)+'</voice><type>'+x.type+'</type>'+
        '<dot/>'.repeat(x.dots??0)+(x.acc?'<accidental>'+x.acc+'</accidental>':'')+'<staff>'+(x.staff??1)+'</staff>'+(x.beams??[]).map((b,k)=>'<beam number="'+(k+1)+'">'+b+'</beam>').join('')+
        (x.tie?'<notations><tied type="'+x.tie+'"/></notations>':'')+'</note>');
    }
    out.push('</measure>');
  });
  out.push('</part></score-partwise>');
  return readMusicXML(out.join(''));
}
const Q=(name,extra={})=>({name,dur:48,type:'quarter',...extra}),E=(name,extra={})=>({name,dur:24,type:'eighth',...extra});
test('the engraving checks catch the errors they look for, and pass a bar written correctly',()=>{
  const good=miniXML([[E('C5',{beams:['begin']}),E('D5',{beams:['end']}),Q('F#5',{acc:'sharp'}),Q('F#5'),Q('F5',{acc:'natural'})],[Q('F#5',{acc:'sharp'}),{name:'G5',dur:96,type:'half'},Q('r')]]);
  for(const check of [barFillProblems,valueProblems,beatProblems,beamProblems,tieProblems,stretchProblems])assert.deepEqual(check(good),[],check.name);
  assert.deepEqual(accidentalProblems(good),{missing:[],repeated:[]});
  // Accidentals: F# marked twice in a bar, F natural not cancelled, F# not marked again after the bar line.
  const acc=accidentalProblems(miniXML([[Q('F#4',{acc:'sharp'}),Q('F#4',{acc:'sharp'}),Q('F4'),Q('C4')],[Q('F#4'),Q('C4'),Q('C4'),Q('C4')]]));
  assert.equal(acc.repeated.length,1,acc.repeated.join('; '));
  assert.equal(acc.missing.length,2,acc.missing.join('; '));
  // Values: a dotted quarter on beat two of 4/4 hides beat three; a dotted rest in simple time.
  const beat=beatProblems(miniXML([[Q('C5'),{name:'D5',dur:72,type:'quarter',dots:1},E('E5'),Q('F5')],[{name:'r',dur:72,type:'quarter',dots:1},E('C5'),{name:'D5',dur:96,type:'half'}]]));
  assert.equal(beat.length,2,beat.join('; '));
  // Beams: eighths over beats two and three of 4/4 beamed together; two eighths of one beat flagged apart.
  const beams=beamProblems(miniXML([[E('C5'),E('D5'),E('E5'),E('F5',{beams:['begin']}),E('G5',{beams:['end']}),{name:'A5',dur:72,type:'quarter',dots:1}]]));
  assert.ok(beams.some(p=>/crosses a beat/.test(p)) && beams.some(p=>/not beamed together/.test(p)),beams.join('; '));
  // Ties: C tied to D; a voice of five quarters in 4/4; a quarter that lasts a dotted quarter.
  assert.equal(tieProblems(miniXML([[Q('C5',{tie:'start'}),Q('D5',{tie:'stop'}),Q('E5'),Q('F5')]])).length,2);
  assert.ok(barFillProblems(miniXML([[Q('C5'),Q('D5'),Q('E5'),Q('F5'),Q('G5')]])).some(p=>/longer than/.test(p)));
  assert.equal(valueProblems(miniXML([[{name:'C5',dur:72,type:'quarter'},{name:'D5',dur:120,type:'half'}]])).length,2);
  // A left hand spread over C2 to E4.
  assert.equal(stretchProblems(miniXML([[{name:'C2',dur:192,type:'whole',staff:2},{name:'E4',dur:192,type:'whole',staff:2,chord:true}]])).length,1);
});

test('fixtures are what they claim: every voice adds up, bars as written, ghosts only where asked',()=>{
  // A check on the test pieces themselves, so a failure above is the transcriber's.
  assert.equal(barCount(WALTZ),16);assert.equal(barCount(LYRICAL),9);assert.equal(barCount(BARCAROLLE),8);assert.equal(barCount(SWING),8);assert.equal(barCount(MINOR),8);
  const p=perform(LYRICAL,HUMAN),q=perform(LYRICAL,HUMAN);
  assert.deepEqual(p.notes,q.notes,'rendering is deterministic');
  assert.ok(p.ghosts.length>0 && perform(LYRICAL).ghosts.length===0);
  assert.ok(p.notes.every(n=>n.time>=0 && n.duration>0 && n.level>0 && n.level<=1));
  assert.ok(p.truth.every(t=>Number.isInteger(t.tick) && t.tick>=0 && t.tick<4*TICKS));
  assert.equal(barOf(p.truth[0]),0,'the lyrical piece starts in its pickup');
});
