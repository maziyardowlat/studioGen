// Fixtures for the sheet-music tests: short original piano pieces written as a score (bars,
// beats, spelled pitches, hands), rendered into what Basic Pitch hands the transcriber (a list of
// {time, pitch, duration, level}), with optional human timing, pedal, level noise and the
// overtone ghosts Basic Pitch reports; the pipeline the page runs; and a small MusicXML reader
// that knows nothing of score.js, so the checks look only at what a notation program would open.
import {analyze,steady} from '../src/heavy.js';
import {barGrid,retime} from '../src/tab.js';
import {buildScore} from '../src/score.js';
import {toMusicXML} from '../src/musicxml.js';

export const TICKS=48; // per quarter, what the checks count in (MusicXML durations are rescaled)

// ---------------------------------------------------------------------------------------------
// Spelled pitches: 'F#5', 'Bb4', 'B4' (natural), 'Cbb3', 'E##4'.
const PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function parseName(name){
  const m=/^([A-G])(##|#|bb|b)?(-?\d)$/.exec(name);
  if(!m)throw new Error('bad note name '+name);
  const alter={'#':1,'##':2,b:-1,bb:-2}[m[2]]??0,octave=+m[3];
  return {name,step:m[1],alter,octave,midi:12*(octave+1)+PC[m[1]]+alter};
}
export const nameOf=(step,alter,octave)=>step+({'-2':'bb','-1':'b',0:'',1:'#',2:'##'}[alter]??'?')+octave;

// A voice is a line of tokens: PITCH[+PITCH…]:QUARTERS[@LEVEL], 'r:QUARTERS' for silence, and
// '|' for a bar line (checked: every bar adds up, unless a note is held over the bar line).
function parseDur(text){
  if(text.includes('/')){const [a,b]=text.split('/');return +a/ +b}
  return +text;
}
function readVoice(src,{pickup,barQ,label}){
  let q=0,bar=0,heldTo=0;
  const events=[];
  for(const tok of src.trim().split(/\s+/)){
    if(tok==='|'){
      const boundary=pickup>0?pickup+bar*barQ:(bar+1)*barQ;
      if(Math.abs(q-boundary)>1e-9 && !(q>boundary && heldTo>boundary+1e-9))
        throw new Error(label+': bar '+bar+' adds up to '+q+', not '+boundary);
      bar++;continue;
    }
    const [body,lvl]=tok.split('@'),[pitches,durText]=body.split(':');
    const dur=parseDur(durText);
    if(!(dur>0))throw new Error(label+': bad token '+tok);
    if(pitches!=='r'){
      events.push({q,dur,names:pitches.split('+'),level:lvl===undefined?undefined:+lvl});
      heldTo=q+dur;
    }
    q+=dur;
  }
  return {events,length:q};
}

// ---------------------------------------------------------------------------------------------
// The pieces. All original. Durations are in quarter notes.

// 1. A waltz in G minor (3/4, quarter = 150): the left hand plays the bass on one and the chord on
// two and three, the tune has dotted rhythms, the leading tone F#, a Neapolitan Ab chord (bars 6
// and 14), V7 of iv with its B natural (bar 10), an ascending chromatic C-C#-D (bar 11), a
// descending F#-F-Eb (bar 12), an F# tied over the bar line (bars 7-8) and a held final chord.
export const WALTZ={
  title:'Carousel Waltz (test)',sig:'3/4',beats:3,beatType:4,barQ:3,bpm:150,pickup:0,
  key:{fifths:-2,mode:'minor'},
  voices:[
    {name:'melody',hand:'R',level:.74,src:`
      D5:1.5 Eb5:.5 D5:1 | C5:1.5 D5:.5 Eb5:1 | F#5:1.5 G5:.5 A5:1 | Bb5:2 G5:1 |
      G5:1.5 F5:.5 Eb5:1 | Ab5:1.5 G5:.5 Eb5:1 | A5:1.5 G5:.5 F#5:2 | G5:2 |
      Bb4:1.5 C5:.5 D5:1 | B4:1.5 C5:.5 D5:1 | C5:1.5 C#5:.5 D5:1 | F#5:1.5 F5:.5 Eb5:1 |
      D5:2 G5:1 | Eb5:1 C5:1 Ab5:1 | G5:1 F#5:1 A5:1 | D5+G5+Bb5:3 |`},
    {name:'lh',hand:'L',level:.42,bassLevel:.62,src:`
      G2:1 D3+G3+Bb3:1 D3+G3+Bb3:1 | C3:1 G3+C4+Eb4:1 G3+C4+Eb4:1 | D2:1 F#3+A3+D4:1 F#3+A3+D4:1 | G2:1 D3+G3+Bb3:1 D3+G3+Bb3:1 |
      Eb2:1 G3+Bb3+Eb4:1 G3+Bb3+Eb4:1 | C3:1 Ab3+C4+Eb4:1 Ab3+C4+Eb4:1 | D2:1 F#3+A3+C4:1 F#3+A3+C4:1 | G2:1 D3+G3+Bb3:1 D3+G3+Bb3:1 |
      G2:1 D3+G3+Bb3:1 D3+G3+Bb3:1 | G2:1 F3+B3+D4:1 F3+B3+D4:1 | C3:1 G3+C4+Eb4:1 G3+C4+Eb4:1 | D2:1 F#3+A3+C4:1 F#3+A3+C4:1 |
      G2:1 D3+G3+Bb3:1 D3+G3+Bb3:1 | C3:1 Ab3+C4+Eb4:1 Ab3+C4+Eb4:1 | D2:1 F#3+A3+C4:1 F#3+A3+C4:1 | G2+D3+G3:3 |`}
  ]
};

// 2. A lyrical piece in C major (4/4, quarter = 84) with a one-beat pickup. In bars 1, 2, 3 and 6
// the tune holds a note for two or three beats while softer inner notes of the right hand move
// under it in eighths. The left hand plays broken chords in eighths. Harmony: C, E7 (V7/vi, G#),
// Am with G-G#-A rising into bar 4, F turning to Fm with A-Ab-G falling into bar 5, C with a
// falling E-Eb-D passing line and an F# anticipating bar 6 on the last eighth, tied over the bar
// line, D7 (V7/V, F#), G7 with a rising C-C#-D, and a held C chord.
export const LYRICAL={
  title:'Evening Theme (test)',sig:'4/4',beats:4,beatType:4,barQ:4,bpm:84,pickup:1,
  key:{fifths:0,mode:'major'},
  voices:[
    {name:'melody',hand:'R',level:.72,src:`
      G4:1 | E5:2 D5:1 C5:1 | D5:2 C5:1 B4:1 | C5:3 G4:.5 G#4:.5 | A4:1 C5:1 A4:1 Ab4:1 |
      G4:1 E5:1 Eb5:.5 D5:.5 C5:.5 F#5:2.5 | E5:1 D5:1 | B4:1 C5:.5 C#5:.5 D5:2 | E4+G4+C5:4 |`},
    {name:'inner',hand:'R',level:.4,src:`
      r:1 | r:.5 G4:.5 C5:.5 G4:.5 r:2 | r:.5 G#4:.5 B4:.5 G#4:.5 r:2 | r:.5 E4:.5 A4:.5 E4:.5 A4:.5 E4:.5 r:1 | r:4 |
      r:4 | r:.5 A4:.5 C5:.5 A4:.5 r:2 | r:4 | r:4 |`},
    {name:'lh',hand:'L',level:.45,bassLevel:.56,src:`
      r:1 |
      C3:.5 G3:.5 C4:.5 G3:.5 C3:.5 G3:.5 C4:.5 G3:.5 | E2:.5 B2:.5 D3:.5 G#3:.5 E2:.5 B2:.5 D3:.5 G#3:.5 |
      A2:.5 E3:.5 C4:.5 E3:.5 A2:.5 E3:.5 C4:.5 E3:.5 | F2:.5 C3:.5 A3:.5 C3:.5 F2:.5 C3:.5 Ab3:.5 C3:.5 |
      C3:.5 G3:.5 C4:.5 G3:.5 C3:.5 G3:.5 C4:.5 G3:.5 | D2:.5 A2:.5 F#3:.5 C4:.5 D2:.5 A2:.5 F#3:.5 C4:.5 |
      G2:.5 D3:.5 B3:.5 D3:.5 G2:.5 D3:.5 F3:.5 D3:.5 | C2+G2+C3:4 |`}
  ]
};

// 3. A barcarolle in D major (6/8, dotted quarter = 72): a left hand of six broken-chord eighths a
// bar, a tune in dotted quarters, quarter-eighth pairs, three eighths, a siciliano figure and a
// quarter rest at the start of the second beat (bar 4).
export const BARCAROLLE={
  title:'Little Barcarolle (test)',sig:'6/8',beats:6,beatType:8,barQ:3,bpm:108,pickup:0,
  key:{fifths:2,mode:'major'},
  voices:[
    {name:'melody',hand:'R',level:.72,src:`
      F#5:1.5 A5:1 F#5:.5 | G5:.75 F#5:.25 E5:.5 D5:1.5 | E5:.5 F#5:.5 G5:.5 A5:1 C#5:.5 | D5:1.5 r:1 A4:.5 |
      B4:.5 C#5:.5 D5:.5 F#5:1.5 | G5:1 E5:.5 B4:1.5 | A4:.5 C#5:.5 E5:.5 G5:1 E5:.5 | D5+F#5+A5:3 |`},
    {name:'lh',hand:'L',level:.45,bassLevel:.58,src:`
      D2:.5 A2:.5 D3:.5 F#3:.5 D3:.5 A2:.5 | G2:.5 D3:.5 G3:.5 B3:.5 G3:.5 D3:.5 | A2:.5 E3:.5 A3:.5 C#4:.5 A3:.5 E3:.5 |
      D2:.5 A2:.5 D3:.5 F#3:.5 D3:.5 A2:.5 | B2:.5 F#3:.5 B3:.5 D4:.5 B3:.5 F#3:.5 | E2:.5 B2:.5 E3:.5 G3:.5 E3:.5 B2:.5 |
      A2:.5 E3:.5 G3:.5 C#4:.5 G3:.5 E3:.5 | D2+A2+D3:3 |`}
  ]
};

// 4. A minor-key study in G minor (4/4, quarter = 80): the melodic minor rising (E natural and F#
// in bar 1) and the natural minor falling (F and Eb in bar 2), D7 with its third F# falling
// chromatically F#-F-Eb-D (bar 3), a Neapolitan Ab (bar 6), and an E natural neighbour under F#
// over D7 (bar 7). The left hand stays below middle C, so the hands cannot be confused.
export const MINOR={
  title:'Minor Study (test)',sig:'4/4',beats:4,beatType:4,barQ:4,bpm:80,pickup:0,
  key:{fifths:-2,mode:'minor'},
  voices:[
    {name:'melody',hand:'R',level:.72,src:`
      G4:.5 A4:.5 Bb4:.5 C5:.5 D5:.5 E5:.5 F#5:.5 G5:.5 | G5:.5 F5:.5 Eb5:.5 D5:.5 C5:2 | F#5:1.5 F5:.5 Eb5:1 D5:1 | G5:2 D5:2 |
      Eb5:1.5 D5:.5 C5:1 Bb4:1 | C5:1 Eb5:1 Ab5:2 | A5:1.5 G5:.5 F#5:1 E5:.5 F#5:.5 | G5:4 |`},
    {name:'lh',hand:'L',level:.45,bassLevel:.56,src:`
      G2:.5 D3:.5 G3:.5 Bb3:.5 G3:.5 D3:.5 G3:.5 D3:.5 | C3:.5 G3:.5 Eb3:.5 G3:.5 C3:.5 G3:.5 Eb3:.5 G3:.5 |
      D2:.5 A2:.5 C3:.5 F#3:.5 D3:.5 A2:.5 C3:.5 F#3:.5 | G2:.5 D3:.5 G3:.5 Bb3:.5 G3:.5 D3:.5 G3:.5 D3:.5 |
      Eb2:.5 Bb2:.5 G3:.5 Bb2:.5 Eb2:.5 Bb2:.5 G3:.5 Bb2:.5 | C3:.5 Ab3:.5 Eb3:.5 Ab3:.5 C3:.5 Ab3:.5 Eb3:.5 Ab3:.5 |
      D2:.5 A2:.5 C3:.5 F#3:.5 D3:.5 A2:.5 C3:.5 F#3:.5 | G2+D3+G3:4 |`}
  ]
};

// 5. A swing tune in F major (4/4, quarter = 132): a walking bass in quarters, a right hand mostly
// in eighths, played long-short (two thirds of the beat, then one third), as a jazz pianist does.
export const SWING={
  title:'Late Shuffle (test)',sig:'4/4',beats:4,beatType:4,barQ:4,bpm:132,pickup:0,swing:true,
  key:{fifths:-1,mode:'major'},
  voices:[
    {name:'melody',hand:'R',level:.7,src:`
      A4:.5 C5:.5 F5:.5 A5:.5 G5:.5 F5:.5 D5:.5 C5:.5 | Bb4:.5 D5:.5 F5:.5 Bb5:.5 A5:1 F5:1 |
      A4:.5 C5:.5 F5:.5 A5:.5 G5:.5 F5:.5 D5:.5 C5:.5 | E5:.5 G5:.5 Bb5:.5 G5:.5 F5:2 |
      D5:.5 F5:.5 A5:.5 F5:.5 G5:.5 E5:.5 C5:.5 E5:.5 | F5:.5 A5:.5 C6:.5 A5:.5 Bb5:1 G5:1 |
      A5:.5 G5:.5 F5:.5 E5:.5 D5:.5 C5:.5 Bb4:.5 G4:.5 | F4+A4+C5+F5:4 |`},
    {name:'lh',hand:'L',level:.5,bassLevel:.56,src:`
      F2:1 A2:1 C3:1 A2:1 | Bb2:1 D3:1 F3:1 D3:1 | F2:1 A2:1 C3:1 Eb3:1 | C3:1 E3:1 G3:1 E3:1 |
      D3:1 F3:1 A3:1 F3:1 | G2:1 Bb2:1 C3:1 E3:1 | C3:1 Bb2:1 A2:1 G2:1 | F2+C3:4 |`}
  ]
};

// ---------------------------------------------------------------------------------------------
// The written score as a list of notes, each with where a score must put it.
export function written(fx){
  const notes=[];
  for(const v of fx.voices){
    const {events,length}=readVoice(v.src,{pickup:fx.pickup,barQ:fx.barQ,label:fx.title+'/'+v.name});
    v.length=length;
    for(const e of events){
      const parsed=e.names.map(parseName).sort((a,b)=>a.midi-b.midi);
      const onOne=Math.abs(((e.q-fx.pickup)%fx.barQ+fx.barQ)%fx.barQ)<1e-9;
      parsed.forEach((p,i)=>{
        const bass=v.hand==='L' && onOne && i===0;
        // Left-hand notes struck with the bass on beat one are 'bass-chord'; the rest are 'lh'.
        notes.push({...p,q:e.q,dur:e.dur,hand:v.hand,voice:v.name,
          role:v.name==='melody'?(i===parsed.length-1?'melody':'melody-chord'):v.name==='inner'?'inner':bass?'bass':v.hand==='L' && onOne?'bass-chord':'lh',
          level:e.level??(bass?v.bassLevel??v.level:v.level),...placeOf(fx,e.q),durTicks:Math.round(e.dur*TICKS)});
      });
    }
  }
  const lengths=fx.voices.map(v=>v.length);
  if(lengths.some(l=>Math.abs(l-lengths[0])>1e-9))throw new Error(fx.title+': voices of different lengths '+lengths.join(' '));
  return notes.sort((a,b)=>a.q-b.q||a.midi-b.midi);
}
// Bar number as MusicXML numbers it (a pickup is bar 0) and the tick inside that bar.
export function placeOf(fx,q){
  if(fx.pickup>0 && q<fx.pickup-1e-9)return {measure:0,tick:Math.round(q*TICKS)};
  const from=q-fx.pickup,bar=Math.floor(from/fx.barQ+1e-9);
  return {measure:bar+1,tick:Math.round((from-bar*fx.barQ)*TICKS)};
}
export const barCount=fx=>(fx.pickup>0?1:0)+Math.round((fx.voices.map(v=>readVoice(v.src,{pickup:fx.pickup,barQ:fx.barQ,label:''}).length)[0]-fx.pickup)/fx.barQ);

// A small deterministic random source (mulberry32).
export function random(seed){
  let a=seed>>>0;
  return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296};
}

// The piece played. jitter: each attack early or late by up to that many seconds (the notes of
// one hand's chord together within a few ms); rubato: the beat drifts longer and shorter by up to
// that share, over `period` quarters; pedal: left-hand notes ring to the end of their bar;
// ghosts: Basic Pitch's softer octave or twelfth over each bass note; levelNoise: each note
// louder or softer by up to that much. Swing pieces put their off-beat eighths two thirds of the
// way through the beat.
export function perform(fx,{jitter=0,rubato=0,period=2*fx.barQ,pedal=false,ghosts=false,levelNoise=0,seed=11,lead=.3,legato=.92,levels={}}={}){
  const rand=random(seed),spq=60/fx.bpm;
  const swing=q=>{
    if(!fx.swing)return q;
    const b=Math.floor(q+1e-9),f=q-b;
    return b+(f<=.5?f*4/3:2/3+(f-.5)*2/3);
  };
  const clock=q0=>{
    const q=swing(q0);
    return lead+spq*(q+(rubato?rubato*period/(2*Math.PI)*(1-Math.cos(2*Math.PI*q/period)):0));
  };
  const score=written(fx);
  const attackJitter=new Map();
  const shift=key=>{
    if(!jitter)return 0;
    if(!attackJitter.has(key))attackJitter.set(key,(rand()*2-1)*jitter);
    return attackJitter.get(key)+(rand()*2-1)*.005;
  };
  const notes=[],ghostNotes=[];
  score.forEach((n,i)=>{
    const time=Math.max(0,clock(n.q)+shift(n.hand+'@'+n.q));
    let end=clock(n.q+n.dur*legato);
    if(pedal && n.hand==='L'){
      const barEnd=n.q<fx.pickup?fx.pickup:fx.pickup+(Math.floor((n.q-fx.pickup)/fx.barQ+1e-9)+1)*fx.barQ;
      end=Math.max(end,clock(barEnd)+.04);
    }
    const base=levels[n.role]??n.level;
    const level=Math.min(1,Math.max(.05,base+(levelNoise?(rand()*2-1)*levelNoise:0)));
    const note={time:+time.toFixed(4),pitch:n.midi,duration:+Math.max(.05,end-time).toFixed(4),level:+level.toFixed(3)};
    notes.push(note);
    n.played=note;
    if(ghosts && n.role==='bass' && n.midi<55){
      const up=i%2?19:12;
      const g={time:+(time+.008).toFixed(4),pitch:n.midi+up,duration:+(note.duration*.6).toFixed(4),level:+(.2+rand()*.06).toFixed(3)};
      ghostNotes.push({...g,measure:n.measure,tick:n.tick});
      notes.push(g);
    }
  });
  notes.sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  const end=Math.max(...notes.map(n=>n.time+n.duration))+.5;
  return {notes,end,truth:score,ghosts:ghostNotes};
}

// ---------------------------------------------------------------------------------------------
// The pipeline the Transcribe page runs: the band's steady beat, the bars counted on it and moved
// back onto the recording's clock, and the score written on them.
export function transcribe(notes,end,{meter='auto',title='Test'}={}){
  const a=analyze(notes,end),beats=steady(a);
  const grid=retime(barGrid(beats.analysis,beats.track,Math.max(end,beats.warp(end)),{meter}),beats.unwarp);
  const score=buildScore(notes,grid,{chords:a.chords,tune:a.melody,title});
  return {a,beats,grid,score,xml:toMusicXML(score)};
}

// ---------------------------------------------------------------------------------------------
// A MusicXML reader, just enough for the checks: measures in order, each with its attributes,
// and every note with where it starts (in ticks of a quarter = 48, from the bar line), how long it
// lasts, its pitch as written, voice, staff, value, accidental, ties, beams, tuplet and markings.
const one=(re,s)=>{const m=re.exec(s);return m?m[1]:null};
export function readMusicXML(xml){
  const errors=[];
  const part=one(/<part\b[^>]*>([\s\S]*)<\/part>/,xml);
  if(part===null)throw new Error('no <part>');
  let divisions=null,key=null,time=null;
  const clefs={};
  const measures=[];
  for(const mm of part.matchAll(/<measure\b([^>]*)>([\s\S]*?)<\/measure>/g)){
    const number=one(/number="([^"]*)"/,mm[1]),implicit=/implicit="yes"/.test(mm[1]);
    const m={number,implicit,index:measures.length,notes:[],directions:[],attributes:null,barline:null,overflow:false};
    let cursor=0,lastOnset=0,max=0;
    for(const el of mm[2].matchAll(/<(note|backup|forward|attributes|direction|harmony|barline|print|sound)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g)){
      const [,tag,attrs,body='']=el;
      const scale=d=>Math.round(+d*TICKS/divisions);
      if(tag==='attributes'){
        const d=one(/<divisions>(\d+)<\/divisions>/,body);
        if(d)divisions=+d;
        const fifths=one(/<fifths>(-?\d+)<\/fifths>/,body);
        if(fifths!==null)key={fifths:+fifths,mode:one(/<mode>(\w+)<\/mode>/,body)};
        const beats=one(/<beats>(\d+)<\/beats>/,body);
        if(beats)time={beats:+beats,beatType:+one(/<beat-type>(\d+)<\/beat-type>/,body)};
        for(const c of body.matchAll(/<clef(?: number="(\d)")?>([\s\S]*?)<\/clef>/g))
          clefs[c[1]??'1']=one(/<sign>(\w)<\/sign>/,c[2])+one(/<line>(\d)<\/line>/,c[2]);
        m.attributes={key:fifths!==null?{...key}:null,time:beats?{...time}:null,body};
      }else if(tag==='backup'){cursor-=scale(one(/<duration>(\d+)<\/duration>/,body))}
      else if(tag==='forward'){cursor+=scale(one(/<duration>(\d+)<\/duration>/,body))}
      else if(tag==='direction' || tag==='harmony'){m.directions.push({tag,at:cursor,body})}
      else if(tag==='barline'){m.barline=body}
      else if(tag==='note'){
        const grace=/<grace\b/.test(body),chord=/<chord\s*\/>/.test(body),rest=/<rest\b/.test(body);
        const durText=one(/<duration>(\d+)<\/duration>/,body);
        const dur=durText===null?0:scale(durText);
        const onset=chord?lastOnset:cursor;
        const n={measure:number,implicit,index:m.index,onset,dur,grace,chord,rest,
          measureRest:/<rest\s+measure="yes"/.test(body),hidden:/print-object="no"/.test(attrs),
          voice:one(/<voice>(\w+)<\/voice>/,body),staff:+(one(/<staff>(\d+)<\/staff>/,body)??1),
          type:one(/<type>([\w-]+)<\/type>/,body),dots:(body.match(/<dot\s*\/>/g)??[]).length,
          stem:one(/<stem>(\w+)<\/stem>/,body),
          tieStart:/<tie type="start"/.test(body),tieStop:/<tie type="stop"/.test(body),
          tiedStart:/<tied type="start"/.test(body),tiedStop:/<tied type="stop"/.test(body),
          fermata:/<fermata\b/.test(body),body};
        const acc=/<accidental([^>]*)>([\w-]+)<\/accidental>/.exec(body);
        if(acc)n.accidental={value:acc[2],cautionary:/cautionary="yes"|editorial="yes"|parentheses="yes"/.test(acc[1])};
        const tm=/<time-modification>([\s\S]*?)<\/time-modification>/.exec(body);
        if(tm)n.tuplet={actual:+one(/<actual-notes>(\d+)/,tm[1]),normal:+one(/<normal-notes>(\d+)/,tm[1])};
        n.beams={};
        for(const b of body.matchAll(/<beam number="(\d)">([\w ]+)<\/beam>/g))n.beams[b[1]]=b[2];
        if(!rest){
          const step=one(/<step>([A-G])<\/step>/,body),alter=+(one(/<alter>(-?\d+)<\/alter>/,body)??0),octave=+one(/<octave>(-?\d+)<\/octave>/,body);
          Object.assign(n,{step,alter,octave,midi:12*(octave+1)+PC[step]+alter,name:nameOf(step,alter,octave)});
        }
        if(!grace && !chord){lastOnset=cursor;cursor+=dur}
        else if(chord && !grace){/* same onset as the note before */}
        max=Math.max(max,cursor);
        m.notes.push(n);
      }
      if(cursor<0)errors.push('measure '+number+' backs up before its start');
    }
    m.key=key?{...key}:null;m.time=time?{...time}:null;m.clefs={...clefs};m.written=max;
    m.expected=time?time.beats*TICKS*4/time.beatType:null;
    measures.push(m);
  }
  const notes=measures.flatMap(m=>m.notes);
  return {measures,notes,divisions,errors,
    sounding:notes.filter(n=>!n.rest && !n.grace && !n.hidden),
    // Each written onset: the notes that are struck (not continued by a tie).
    onsets:notes.filter(n=>!n.rest && !n.grace && !n.tieStop)};
}

// Written length of a value in ticks: type, dots and tuplet ratio.
const TYPE_TICKS={whole:192,half:96,quarter:48,eighth:24,'16th':12,'32nd':6,'64th':3,breve:384};
export function valueTicks(n){
  const base=TYPE_TICKS[n.type];
  if(base===undefined)return NaN;
  let v=base,add=base;
  for(let d=0;d<n.dots;d++){add/=2;v+=add}
  if(n.tuplet)v=v*n.tuplet.normal/n.tuplet.actual;
  return v;
}

// Every written onset paired with the written notes: how many of the piece's notes the score has
// in the right bar, on the right beat, with the right pitch.
export function onsetMatch(truth,parsed){
  const key=(measure,tick,midi)=>measure+'/'+tick+'/'+midi;
  const have=new Map();
  for(const n of parsed.onsets){
    const k=key(n.measure,n.onset,n.midi);
    have.set(k,(have.get(k)??0)+1);
  }
  const missing=[];
  let hits=0;
  for(const t of truth){
    const k=key(String(t.measure),t.tick,t.midi);
    if(have.get(k)>0){hits++;have.set(k,have.get(k)-1)}
    else missing.push(t);
  }
  const extra=[...have.entries()].filter(([,c])=>c>0).map(([k])=>k);
  return {ratio:hits/truth.length,hits,total:truth.length,missing,extra};
}
export const describeNote=t=>t.name+' in bar '+t.measure+' at beat '+(1+t.tick/TICKS).toFixed(2);
