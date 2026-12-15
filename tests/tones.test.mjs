import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,autoPlan,normalizePlan,perform,rhythmTab,tabNotes,SOUNDS,RIG,TUNINGS,RHYTHMS} from '../src/heavy.js';
import {renderRig,amp,chorus,fuzz,RATE} from '../src/amp.js';
import {arrange} from '../src/transcription.js';

const note=(time,pitch,duration=.4,level=.6)=>({time,pitch,duration,level});
// A slow D minor piece: a bare melody, then a left-hand arpeggio in eighths under it,
// with the chord moving Dm → C → B♭ → A every four seconds.
function piece(){
  const notes=[];
  [74,77,74,79,77,74,81,79].forEach((p,i)=>notes.push(note(i*.5,p,.45,.65)));
  const roots=[[38,45,50,53],[36,43,48,52],[34,41,46,50],[33,40,45,49]];
  for(let bar=0;bar<8;bar++){
    const shape=roots[Math.floor(bar/2)%4];
    for(let k=0;k<8;k++)notes.push(note(4+bar*2+k*.25,shape[[0,1,2,1,3,1,2,1][k]],.24,.45));
    notes.push(note(4+bar*2,[62,65,67,69][bar%4],.9,.7));
  }
  return notes;
}
const everywhere=(a,part)=>a.sections.map(()=>({rhythm:part,lead:'melody',drums:'halftime',intensity:3}));
const sine=(hz,seconds,level=.5,fade=0)=>Float32Array.from({length:Math.round(seconds*RATE)},(_,i)=>level*Math.sin(2*Math.PI*hz*i/RATE)*Math.exp(-fade*i/RATE));
const rms=(data,from,to)=>{let s=0;const a=Math.round(from*RATE),b=Math.round(to*RATE);for(let i=a;i<b;i++)s+=data[i]**2;return Math.sqrt(s/(b-a))};
// The strength of one frequency over a stretch of signal.
const power=(data,hz,from=.2,to=.7)=>{
  let re=0,im=0;
  for(let i=Math.round(from*RATE);i<Math.round(to*RATE);i++){re+=data[i]*Math.cos(2*Math.PI*hz*i/RATE);im+=data[i]*Math.sin(2*Math.PI*hz*i/RATE)}
  return Math.hypot(re,im);
};

test('strummed chords are full major and minor chords, with the chord\'s own third',()=>{
  const a=analyze(piece(),20);
  const {rhythm}=perform(a,everywhere(a,'strum'),{rig:SOUNDS.chorus.rig});
  const at=t=>rhythm.filter(r=>!r.up && r.time>=t && r.time<t+1.5)[0];
  // D minor has an F, C major an E, B♭ major a D.
  const classes=t=>new Set(at(t).pitches.map(p=>p%12));
  assert.deepEqual([...classes(4.5)].sort((x,y)=>x-y),[2,5,9]);
  assert.deepEqual([...classes(8.5)].sort((x,y)=>x-y),[0,4,7]);
  assert.deepEqual([...classes(12.5)].sort((x,y)=>x-y),[2,5,10]);
  // Downstrokes take every string of the shape, upstrokes only the top four.
  const down=rhythm.filter(r=>!r.up),up=rhythm.filter(r=>r.up);
  assert.ok(up.length>4 && down.length>4);
  assert.ok(down.every(r=>r.pitches.length>=up[0].pitches.length));
  assert.ok(up.every(r=>r.pitches.length<=4));
  assert.ok(rhythm.every(r=>r.mute===0),'strums ring open');
});
test('through fuzz or high gain the same strums become power chords',()=>{
  const a=analyze(piece(),20);
  for(const rig of [SOUNDS.fuzz.rig,RIG]){
    const {rhythm}=perform(a,everywhere(a,'strum'),{rig});
    // Only roots and fifths: no third anywhere, downstrokes or up.
    for(const r of rhythm){
      const classes=[...new Set(r.pitches.map(p=>p%12))];
      assert.ok(classes.length<=2 && (classes.length<2 || [5,7].includes((classes[1]-classes[0]+12)%12)),'not a power chord: '+r.pitches);
    }
  }
});
test('an arpeggio picks one string at a time and lets each ring until the chord changes',()=>{
  const a=analyze(piece(),20);
  const {rhythm,bass}=perform(a,everywhere(a,'arpeggio'),{rig:SOUNDS.chorus.rig});
  assert.ok(rhythm.length>40);
  assert.ok(rhythm.every(r=>r.pitches.length===1));
  // Within the first chord of the band: several different strings, each ringing past the next pick.
  const dm=rhythm.filter(r=>r.time>=4 && r.time<7.9);
  assert.ok(new Set(dm.map(r=>r.pitches[0])).size>=4);
  dm.slice(0,-1).forEach((r,k)=>assert.ok(r.time+r.duration>dm[k+1].time+.1,'cut short at '+r.time.toFixed(2)));
  // No note rings on into the next chord.
  for(const r of rhythm){
    const change=a.chords.find(c=>c.time>r.time+.05);
    if(change)assert.ok(r.time+r.duration<=change.time+.06,'rings past the change at '+r.time.toFixed(2));
  }
  // The same string never twice in a row: the pattern climbs and falls.
  rhythm.slice(1).forEach((r,k)=>{if(r.time-rhythm[k].time<.3)assert.notEqual(r.pitches[0],rhythm[k].pitches[0])});
  // The bass takes the root once a beat, not once a pick.
  assert.ok(bass.length<rhythm.length/2);
});
test('full chords leave the one-finger rhythm tab to the general tab arranger',()=>{
  const a=analyze(piece(),20);
  const show=perform(a,everywhere(a,'arpeggio'),{rig:SOUNDS.chorus.rig,tuning:'E standard'});
  assert.equal(rhythmTab(show,'E standard'),null);
  const groups=arrange(tabNotes(show,'Rhythm'),'Faithful',0,false,TUNINGS['E standard']);
  assert.ok(groups.length);
  for(const n of groups.flat())assert.equal(n.pitch,TUNINGS['E standard'][n.string]+n.fret);
});
test('the chill sound keeps to arpeggios and never plays harder than intensity 3',()=>{
  // A bare tune, a busy left hand, a calmer stretch in half notes, then busy again.
  const notes=[];
  [74,77,74,79,77,74,81,79].forEach((p,i)=>notes.push(note(i*.5,p,.45,.65)));
  const roots=[[38,45,50,53],[36,43,48,52],[34,41,46,50],[33,40,45,49]];
  for(let bar=0;bar<12;bar++){
    const calm=bar>=4 && bar<8;
    for(const k of calm?[0,4]:[0,1,2,3,4,5,6,7])notes.push(note(4+bar*2+k*.25,roots[bar%4][[0,1,2,1,3,1,2,1][k]],calm?.9:.24,.45));
    notes.push(note(4+bar*2,[62,65,67,69][bar%4],.9,.7));
  }
  const a=analyze(notes,28);
  assert.ok(a.sections.some((s,i)=>i>0 && !s.busy),'no calm section after the opening');
  const plan=autoPlan(a,'chill');
  assert.ok(plan.every(p=>p.intensity<=3),plan.map(p=>p.intensity).join());
  assert.ok(plan.slice(1).every(p=>p.rhythm==='arpeggio' && p.drums==='halftime'),plan.map(p=>p.rhythm).join());
  assert.ok(SOUNDS.chill.rig.clean && SOUNDS.chill.rig.chorus>=7);
});
test('each sound builds its own parts, and the plan keeps the clean parts',()=>{
  const a=analyze(piece(),20);
  assert.deepEqual(autoPlan(a),autoPlan(a,'metal'));
  const busy=(sound)=>autoPlan(a,sound).filter((_,i)=>a.sections[i].busy).map(p=>p.rhythm);
  assert.ok(busy('chorus').every(r=>['arpeggio','strum'].includes(r)),busy('chorus').join());
  assert.ok(busy('fuzz').every(r=>['sustain','strum','tremolo'].includes(r)),busy('fuzz').join());
  assert.ok(busy('metal').every(r=>['chug','drive','gallop','tremolo'].includes(r)));
  // The opening melody stays bare in every sound.
  for(const sound of Object.keys(SOUNDS))assert.equal(autoPlan(a,sound)[0].rhythm,'rest');
  const clean=normalizePlan([{rhythm:'arpeggio',lead:'melody',drums:'halftime',intensity:3}],autoPlan(a));
  assert.equal(clean[0].rhythm,'arpeggio');
  assert.ok(RHYTHMS.includes('strum') && RHYTHMS.includes('arpeggio'));
  // Every sound's rig has every control the page and the producer set.
  for(const {rig} of Object.values(SOUNDS))assert.deepEqual(Object.keys(rig).sort(),Object.keys(RIG).sort());
});

test('the chorus sweeps the pitch: the level swells and dips, and the two sides move apart',()=>{
  const dry=sine(440,2);
  assert.equal(chorus(dry,RATE,{amount:0}),dry,'off is a straight wire');
  const left=chorus(dry,RATE,{amount:8,speed:4,phase:0}),right=chorus(dry,RATE,{amount:8,speed:4,phase:Math.PI});
  // A detuned copy beating against the dry signal makes the level rise and fall.
  const levels=[];
  for(let t=.2;t<1.9;t+=.05)levels.push(rms(left,t,t+.05));
  const mean=levels.reduce((s,x)=>s+x,0)/levels.length,spread=Math.max(...levels)-Math.min(...levels);
  assert.ok(spread>mean*.15,'level barely moves: '+(spread/mean).toFixed(3));
  let apart=0;
  for(let i=RATE*.2;i<RATE*1.9;i++)apart+=(left[i]-right[i])**2;
  assert.ok(Math.sqrt(apart/(RATE*1.7))>.05,'the two sides are the same');
  // A faster speed sweeps more often.
  const swings=speed=>{
    const out=chorus(dry,RATE,{amount:8,speed,phase:0}),l=[];
    for(let t=.1;t<1.95;t+=.01)l.push(rms(out,t,t+.01));
    const m=l.reduce((s,x)=>s+x,0)/l.length;
    return l.slice(1).filter((x,k)=>(x-m)*(l[k]-m)<0).length;
  };
  assert.ok(swings(9)>swings(1),'speed does not change the rate');
});
test('fuzz holds a dying string near full level, where the amp alone lets it fade',()=>{
  // A note that falls by 60 dB in about two seconds.
  const string=sine(110,2.5,.6,3.5);
  const plain=amp(string,RATE,{...SOUNDS.fuzz.rig,fuzz:0});
  const fuzzed=amp(string,RATE,SOUNDS.fuzz.rig);
  const hold=out=>rms(out,1.6,1.9)/rms(out,.1,.4);
  assert.ok(hold(fuzzed)>.6,'fuzz sustain '+hold(fuzzed).toFixed(2));
  assert.ok(hold(fuzzed)>hold(plain)*1.5,'no more sustain than the amp: '+hold(fuzzed).toFixed(2)+' vs '+hold(plain).toFixed(2));
  // Off is a straight wire, and the pedal alone turns a sine into a harmonic-rich square-ish wave.
  assert.equal(fuzz(string,RATE,0),string);
  const pedal=fuzz(sine(220,1,.5),RATE,8);
  assert.ok(power(pedal,660)>power(pedal,220)*.15,'few odd harmonics');
});
test('the clean channel stays clean at low gain, the drive channel does not',()=>{
  const tone=sine(220,1,.5);
  const harmonics=out=>[2,3,4,5].reduce((s,k)=>s+power(out,220*k)**2,0)**.5/power(out,220);
  const clean=harmonics(amp(tone,RATE,{...SOUNDS.chorus.rig,gain:2}));
  const dirty=harmonics(amp(tone,RATE,{...SOUNDS.chorus.rig,clean:false,gain:2}));
  assert.ok(clean<.05,'clean channel distorts: '+clean.toFixed(3));
  assert.ok(dirty>clean*5,'the drive channel should be far dirtier: '+dirty.toFixed(3));
  // Turning the clean channel up adds some edge.
  assert.ok(harmonics(amp(tone,RATE,{...SOUNDS.chorus.rig,gain:10}))>clean);
});
test('every sound renders a bounded, stereo, repeatable mix at a similar loudness',()=>{
  const a=analyze(piece(),20),loudness={};
  for(const [name,{rig,feel,levels}] of Object.entries(SOUNDS)){
    const show=perform(a,autoPlan(a,name),{rig,feel});
    const [left,right]=renderRig(show,20,{rig,feel,levels});
    let peak=0,diff=0,sum=0;
    for(let i=0;i<left.length;i++){
      assert.ok(Number.isFinite(left[i]) && Number.isFinite(right[i]));
      peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
      diff=Math.max(diff,Math.abs(left[i]-right[i]));
      sum+=left[i]**2+right[i]**2;
    }
    assert.ok(peak>.5 && peak<=.95,name+' peak '+peak);
    assert.ok(diff>.05,name+' should be stereo');
    loudness[name]=Math.sqrt(sum/left.length/2);
    const [again]=renderRig(show,20,{rig,feel,levels});
    assert.deepEqual(again.slice(300000,300100),left.slice(300000,300100));
  }
  // No sound comes out much quieter than the others: within 6 dB of the loudest.
  const top=Math.max(...Object.values(loudness));
  for(const [name,value] of Object.entries(loudness))assert.ok(20*Math.log10(value/top)>-6,name+' '+(20*Math.log10(value/top)).toFixed(1)+' dB');
});
