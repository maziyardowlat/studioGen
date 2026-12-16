import test from 'node:test';
import assert from 'node:assert/strict';
import {split,analyze,autoPlan,normalizePlan,perform,articulate,pulseTrack,steady,onBeats,tabNotes,rhythmTab,TUNINGS,RHYTHMS,LEADS,DRUMS} from '../src/heavy.js';
import {renderRig,leadTrack,rhythmTrack,amp,gate,RATE} from '../src/amp.js';
import {arrange} from '../src/transcription.js';

const note=(time,pitch,duration=.4,level=.6)=>({time,pitch,duration,level});
// A slow D minor piece: a bare melody, then a left-hand arpeggio in eighths under it,
// with the chord moving Dm → C → B♭ → A every two seconds.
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

test('octave ghosts over a held melody note are dropped, a louder melody over its octave is kept',()=>{
  const {melody,accompaniment}=split([note(0,74,1,.6),note(0,86,.9,.5),note(1,65,.5,.65),note(1,53,.9,.6)]);
  assert.deepEqual(melody.map(n=>n.pitch),[74,65]);
  assert.ok(!accompaniment.some(n=>n.pitch===86));
  assert.ok(accompaniment.some(n=>n.pitch===53));
});
test('a right hand doubling the bass is kept, and a ghost never comes before its note',()=>{
  // F3 and F4 struck together, nearly as loud: the pianist's two hands, not an overtone.
  const doubled=split([note(0,53,.9,.56),note(0,65,.5,.5)]);
  assert.deepEqual(doubled.melody.map(n=>n.pitch),[65]);
  // D4 struck just before D2: an overtone cannot sound before its note.
  const early=split([note(0,62,.3,.41),note(.05,38,.9,.45)]);
  assert.deepEqual(early.melody.map(n=>n.pitch),[62]);
  // A twelfth above a loud bass note and much quieter is still an overtone.
  const ghost=split([note(0,74,1,.7),note(0,50,.9,.8),note(0,69,.3,.4)]);
  assert.deepEqual(ghost.melody.map(n=>n.pitch),[74]);
});
test('a tune doubled in octaves is played as the doubled notes only',()=>{
  const tune=[74,77,79,81,74,77,79,77];
  const notes=[];
  tune.forEach((p,i)=>notes.push(note(i*1.1,p,1,.65),note(i*1.1+.08,p+12,.9,.6)));
  // Quiet single notes between the doubled ones: an inner voice the guitar should leave out.
  notes.push(note(.6,74,.3,.42),note(3.9,77,.2,.34),note(6.2,74,.3,.46));
  assert.deepEqual(split(notes).melody.map(n=>n.pitch),tune);
  // Without the octaves, the same quiet notes are part of the tune.
  const single=tune.map((p,i)=>note(i*1.1,p,1,.65));
  single.push(note(.6,74,.3,.42),note(3.9,77,.2,.34));
  assert.equal(split(single).melody.length,10);
});
test('repeated detections of one held melody note become one note',()=>{
  const {melody}=split([note(0,74,.09,.6),note(.1,74,1,.6)]);
  assert.equal(melody.length,1);
  assert.ok(Math.abs(melody[0].duration-1.1)<1e-9);
});
test('analysis finds the pulse, the chords, a bare intro and the busy sections',()=>{
  const a=analyze(piece(),20);
  assert.ok(Math.abs(a.beat-.25)<.02,'pulse '+a.beat);
  const names=a.chords.filter(c=>c.time>=4).map(c=>c.name);
  for(const chord of ['Dm','C','B♭'])assert.ok(names.includes(chord),names.join(' '));
  assert.equal(a.sections[0].busy,false);
  assert.ok(a.sections.slice(1).every(s=>s.busy));
  assert.ok(Math.abs(a.sections[1].start-4)<.05);
  assert.equal(a.tuning,'Drop D');
  for(let i=1;i<a.sections.length;i++)assert.equal(a.sections[i].start,a.sections[i-1].end);
});
test('the automatic plan builds up and uses only known parts',()=>{
  const a=analyze(piece(),20),plan=autoPlan(a);
  assert.equal(plan.length,a.sections.length);
  assert.equal(plan[0].drums,'off');
  // The piece opens with the melody alone, so the lead plays it alone.
  assert.equal(plan[0].rhythm,'rest');
  assert.equal(plan[0].lead,'melody');
  // A couple of faint, clipped misreads in the bass do not count as a left hand.
  const stray=autoPlan(analyze([...piece(),note(1.1,55,.15,.38),note(2.6,46,.1,.35)],20));
  assert.equal(stray[0].rhythm,'rest');
  for(const p of plan){
    assert.ok(RHYTHMS.includes(p.rhythm) && LEADS.includes(p.lead) && DRUMS.includes(p.drums));
    assert.ok(p.intensity>=1 && p.intensity<=5);
  }
  assert.ok(plan.at(-1).intensity>=plan[1].intensity);
});
test('an AI plan is clamped and unknown parts fall back to the automatic choice',()=>{
  const auto=[{rhythm:'chug',lead:'melody',drums:'halftime',intensity:3},{rhythm:'drive',lead:'melody',drums:'halftime',intensity:4}];
  const plan=normalizePlan([{rhythm:'djent',lead:'rest',drums:'blast',intensity:9}],auto);
  assert.deepEqual(plan,[{rhythm:'chug',lead:'rest',drums:'blast',intensity:5},auto[1]]);
  // Plans saved before the lead lost its harmony and octave parts fall back to the melody.
  assert.equal(normalizePlan([{lead:'harmony'},{lead:'octave'}],auto).every((p,i)=>p.lead===auto[i].lead),true);
});
test('rhythm plays power chords on the chord root in the low register of the tuning',()=>{
  const a=analyze(piece(),20);
  const plan=a.sections.map(s=>({rhythm:s.busy?'chug':'rest',lead:'melody',drums:'off',intensity:4}));
  for(const tuning of Object.keys(TUNINGS)){
    const {rhythm,bass}=perform(a,plan,{tuning});
    assert.ok(rhythm.length>=50);
    const low=TUNINGS[tuning][0];
    for(const r of rhythm){
      assert.ok(r.pitches[0]>=low && r.pitches[0]<low+12);
      assert.equal(r.pitches[1]-r.pitches[0],7);
      assert.ok(r.duration>0);
    }
    // Four seconds into the busy part the chord is C.
    const at=rhythm.find(r=>r.time>=8.2 && r.time<9);
    assert.equal(at.pitches[0]%12,0);
    assert.ok(bass.every(b=>b.pitch<low));
  }
});
test('the busier rhythm modes subdivide and silence stays silent',()=>{
  const a=analyze(piece(),20);
  const count=rhythm=>perform(a,a.sections.map(()=>({rhythm,lead:'rest',drums:'off',intensity:3}))).rhythm.length;
  assert.equal(count('rest'),0);
  assert.ok(count('drive')>count('chug'));
  assert.ok(count('tremolo')>count('drive'));
  const quiet=perform(a,a.sections.map(()=>({rhythm:'rest',lead:'rest',drums:'off',intensity:3})));
  assert.deepEqual([quiet.lead.length,quiet.drums.length,quiet.bass.length],[0,0,0]);
});
test('legato steps, slides and bends glide from the previous note instead of re-picking',()=>{
  const line=[note(0,64,.5),note(.5,66,.6),note(1.1,71,.4),note(1.5,72,.9)];
  const e=articulate(line,{vibrato:10,slides:10,bends:10});
  assert.equal(e[0].attack,'pick');
  assert.ok(['legato','bend'].includes(e[1].attack));
  assert.equal(e[2].attack,'slide');
  assert.ok(e.every((x,i)=>!line[i+1] || Math.abs(x.time+x.duration-line[i+1].time)<1e-9));
  assert.ok(e[3].vibrato>0);
  assert.ok(articulate(line,{vibrato:0}).every(x=>x.vibrato===0));
});
test('a rolled octave is one tune note, played once in the line\'s register',()=>{
  // Onsets and Frames hears each octave of a rolled intro a tenth of a second apart, bottom first.
  const tune=[74,77,79,81,74,77,79,77];
  const notes=tune.flatMap((p,i)=>[note(i*1.12+.19,p,.8,.67),note(i*1.12+.29,p+12,1.1,.7)]);
  const {melody}=split(notes);
  assert.deepEqual(melody.map(n=>n.pitch),tune);
  assert.ok(melody.every((n,i)=>Math.abs(n.time-(i*1.12+.19))<1e-9));
  // The tune already in the upper octave stays there when the roll starts from below.
  const high=split([note(0,86,.9,.7),note(1,89,.9,.7),note(2,79,.8,.67),note(2.1,91,1,.7)]);
  assert.deepEqual(high.melody.map(n=>n.pitch),[86,89,91]);
  assert.equal(high.melody[2].time,2);
});
test('a slow tune is picked: hammer-ons and pull-offs only in a quick run',()=>{
  const slow=articulate([note(0,67,1),note(1,69,1),note(2,67,1)],{slides:10});
  assert.ok(slow.every(e=>e.attack!=='legato'));
  const quick=articulate([note(0,67,.2),note(.2,69,.2),note(.4,67,.2)],{slides:10});
  assert.ok(quick.slice(1).every(e=>e.attack==='legato'));
});
test('the lead never plays two notes at once, in any section',()=>{
  const a=analyze(piece(),20),show=perform(a,autoPlan(a));
  assert.deepEqual(LEADS,['rest','melody']);
  assert.equal(show.harmony,undefined);
  show.lead.forEach((n,i)=>{if(i)assert.ok(n.time>=show.lead[i-1].time+show.lead[i-1].duration-1e-9,'overlap at '+n.time)});
});
test('the pulse follows a pianist who slows down',()=>{
  const times=[];
  for(let t=0,step=.25;t<8;t+=step,step*=1.03)times.push(t);
  const beats=pulseTrack(times,.25);
  assert.equal(beats.length,times.length);
  beats.forEach((b,k)=>assert.ok(Math.abs(b.time-times[k])<.012,'beat '+k+' is '+(b.time-times[k])+' s off'));
});
test('the pulse irons out onset jitter and ignores stray inner notes',()=>{
  // Uncorrelated jitter of up to ±30 ms, like Basic Pitch's onset error.
  const noise=k=>{const x=Math.sin(k*12.9898)*43758.5453;return (x-Math.floor(x)-.5)*.06};
  const times=[];
  for(let k=0;k<48;k++){
    times.push(1+k*.25+noise(k));
    if(k%5===2)times.push(1+k*.25+.11);
  }
  times.sort((a,b)=>a-b);
  const beats=pulseTrack(times,.25);
  assert.equal(beats.length,48);
  beats.forEach((b,k)=>{
    assert.equal(b.count,k);
    assert.ok(Math.abs(b.time-(1+k*.25))<.025,'beat '+k+' off by '+(b.time-(1+k*.25)));
  });
});
test('a fast run in the left hand does not flip the pulse to double time',()=>{
  const times=[];
  for(let k=0;k<16;k++)times.push(k*.25);
  for(let k=0;k<8;k++)times.push(4+k*.125);
  for(let k=0;k<16;k++)times.push(5+k*.25);
  const beats=pulseTrack(times.sort((a,b)=>a-b),.25);
  const gaps=beats.slice(1).map((b,k)=>b.time-beats[k].time);
  assert.ok(gaps.every(g=>g>.2 && g<.3),gaps.map(g=>g.toFixed(3)).join(' '));
});
test('rhythm guitar, bass and drums share the same beats',()=>{
  const a=analyze(piece(),20);
  const {rhythm,bass,drums}=perform(a,a.sections.map(s=>({rhythm:'chug',lead:'rest',drums:s.busy?'double':'off',intensity:4})));
  const beats=bass.map(b=>b.time);
  // The groove plays on the shared beats; only a fill adds sixteenths between them.
  for(const d of drums.filter(d=>!d.fill))assert.ok(beats.some(t=>Math.abs(t-d.time)<1e-9),'drum at '+d.time);
  for(const r of rhythm)assert.ok(beats.some(t=>Math.abs(t-r.time)<1e-9));
  const gaps=beats.slice(1).map((t,i)=>t-beats[i]).filter(g=>g<1);
  assert.ok(gaps.every(g=>g>.2),gaps.join(' '));
});
test('by default the lead picks every melody note as written, with no glides',()=>{
  const line=[74,77,74,79,77,74,81,79,77,76].map((p,i)=>note(i*.5,p,.45,.65));
  const out=articulate(line);
  assert.ok(out.every(e=>e.attack==='pick' && e.glide===0),out.map(e=>e.attack).join(' '));
  assert.deepEqual(out.map(e=>e.pitch),line.map(n=>n.pitch));
  // Long notes get a little vibrato, never wider than a quarter of a semitone.
  const held=articulate([note(0,74,1.2,.7)]);
  assert.ok(held[0].vibrato>0 && held[0].vibrato<=.25);
});
// A tune stepping about once a second with rubato, four left-hand notes under each step, except
// some steps where the left hand plays three: the pattern that once slipped the beat.
function rubato(){
  const notes=[],steps=[];
  let t=1;
  for(let k=0;k<24;k++){
    // The pianist pushes and pulls each beat by up to a tenth, around a slowly easing tempo.
    const step=(.95+.004*k)*(1+.1*(k%2?1:-1)*(k%3?1:.5));
    steps.push(t);
    notes.push(note(t,[62,65,67,69][k%4],step*.9,.65));
    const inner=k%5===3?[0,.33,.66]:[0,.25,.5,.75];
    for(const f of inner)notes.push(note(t+f*step,[38,45,50,45][Math.round(f*4)%4],.2,.45));
    t+=step;
  }
  return {notes,steps,end:t};
}
test('the band holds a steady tempo through rubato, with the tune on its beats',()=>{
  const {notes,steps,end}=rubato();
  const a=analyze(notes,end+1);
  const {track,warp}=steady(a);
  const beats=track.map(b=>b.time);
  // The pianist's beats swing by a fifth from one to the next; the band's pulse barely moves.
  const gaps=beats.slice(1).map((b,i)=>b-beats[i]);
  gaps.slice(1).forEach((g,i)=>assert.ok(Math.abs(g/gaps[i]-1)<.04,'pulse jumps '+(100*(g/gaps[i]-1)).toFixed(1)+'%'));
  // Every main note of the tune is played on a beat, with four pulses between them...
  const lead=perform(a,a.sections.map(()=>({rhythm:'chug',lead:'melody',drums:'halftime',intensity:3}))).lead;
  assert.equal(lead.length,steps.length);
  for(const n of lead)assert.ok(beats.some(b=>Math.abs(b-n.time)<1e-6),'lead note off the beat at '+n.time.toFixed(2));
  lead.slice(1).forEach((n,i)=>assert.equal(beats.filter(b=>b>=lead[i].time-1e-6 && b<n.time-1e-6).length,4));
  // ...and the band stays close to the pianist.
  for(const t of steps)assert.ok(Math.abs(warp(t)-t)<.12,'drifts '+(warp(t)-t).toFixed(3)+' s at '+t.toFixed(2));
});
test('the tune drops re-struck notes and quiet chord tones, never the main notes',()=>{
  const {notes,steps,end}=rubato();
  // A softer re-strike of the main note, and a quiet G4 struck with an F4 as a right-hand chord.
  notes.push(note(steps[5]+.5,[62,65,67,69][5%4],.3,.55));
  notes.push(note(steps[9]+.4,67,.3,.3),note(steps[9]+.41,65,.3,.3));
  // A short, quiet inner note between two main notes, and a chord rolled after the final note.
  notes.push(note(steps[14]+.5,60,.1,.4));
  const last=steps.at(-1);
  notes.push(note(last+.45,65,.4,.5),note(last+.62,62,.4,.52));
  // A passing note nearly as loud as the tune stays.
  notes.push(note(steps[18]+.5,64,.4,.58));
  const a=analyze(notes,end+2);
  const tune=steps.map((_,k)=>[62,65,67,69][k%4]);
  tune.splice(19,0,64);
  assert.deepEqual(a.melody.map(n=>n.pitch),tune);
});
test('attacks only the spectrum heard stay off the lead between big beats, and never outrank a heard note',()=>{
  const {notes,steps,end}=rubato();
  const tune=steps.map((_,k)=>[62,65,67,69][k%4]);
  // As in Ezio's Family: a recovered A4 rising a moment before the A4 on the next big beat, and
  // a recovered re-strike of the held F4, both as loud as the tune. Neither was played.
  notes.push({...note(steps[2]+.3*(steps[3]-steps[2]),69,.5,.66),recovered:true});
  notes.push({...note(steps[5]+.5*(steps[6]-steps[5]),65,.4,.66),recovered:true,reattack:true});
  assert.deepEqual(analyze(notes,end+2).melody.map(n=>n.pitch),tune);
  // The sixth harmonic of a bass note, recovered as an A4, struck with the tune's D4.
  assert.deepEqual(split([note(0,62,.9,.6),{...note(.01,69,.6,.7),recovered:true}]).melody.map(n=>n.pitch),[62]);
  assert.deepEqual(split([note(0,62,.9,.6),note(.01,69,.6,.7)]).melody.map(n=>n.pitch),[69]);
});
test('a short flick just before a main note is left out, a held note on the half beat stays',()=>{
  const {notes,steps,end}=rubato();
  // A tenth-of-a-second F4 four fifths of the way to the next main note, as loud as the tune:
  // a finger brushing a key on the way, heard in Ezio's Family at 0:28 as an extra note.
  // A softer re-strike of the main note comes first, as in the recording.
  notes.push(note(steps[7]+.55*(steps[8]-steps[7]),69,.3,.55),note(steps[7]+.8*(steps[8]-steps[7]),65,.1,.62));
  // An E4 held on the half beat is part of the tune.
  notes.push(note(steps[12]+.5*(steps[13]-steps[12]),64,.45,.6));
  const a=analyze(notes,end+2);
  const tune=steps.map((_,k)=>[62,65,67,69][k%4]);
  tune.splice(13,0,64);
  assert.deepEqual(a.melody.map(n=>n.pitch),tune);
});
test('a tune note struck with its bass an octave below, a little softer, is not taken for an overtone',()=>{
  // F4 over F3 at 0.83 of it: the tune over the left hand, as at 0:26 in Ezio's Family, where it
  // decodes at about 0.88 and a slightly softer decode dropped it. A bass note's own overtones up
  // there come out far softer, like this D4 over D3 at 0.6, and still go.
  const notes=[note(0,62,.8,.6),note(1,65,.8,.5),note(1,53,.9,.6),note(2,67,.8,.6),note(3,69,.8,.6),note(3.5,50,.9,.7),note(3.5,62,.3,.42)];
  assert.deepEqual(split(notes).melody.map(n=>n.pitch),[62,65,67,69]);
});
test('a faint stir of a string before it is struck does not move the note earlier',()=>{
  // Basic Pitch hears the G4 stir just over the level floor a fifth of a second before the strike.
  const {melody}=split([note(0,62,.8,.6),note(1,65,.8,.6),note(1.8,67,.2,.31),note(2,67,.8,.65),note(3,69,.8,.6)]);
  assert.deepEqual(melody.map(n=>n.pitch),[62,65,67,69]);
  assert.equal(melody[2].time,2);
  assert.ok(Math.abs(melody[2].duration-.8)<1e-9,'duration '+melody[2].duration);
  // A strike heard as its attack and then its slightly louder ring keeps the attack's time.
  const ring=split([note(0,74,.09,.55),note(.1,74,1,.68)]).melody;
  assert.equal(ring.length,1);
  assert.equal(ring[0].time,0);
});
test('a chord heard a frame of timing apart gives the same tune as one heard together',()=>{
  // D3, F4 and A4 struck as one chord: Basic Pitch may place the A4 a few hundredths late,
  // past the window that groups a chord, as at 0:20 in Ezio's Family.
  const chord=late=>split([note(0,67,.8,.6),note(1,50,.4,.31),note(1.028,65,.33,.33),note(1+late,69,.46,.52)]);
  for(const late of [.04,.064])assert.deepEqual(chord(late).melody.map(n=>n.pitch),[67,69],'A4 at +'+late);
  assert.ok(chord(.064).accompaniment.some(n=>n.pitch===65));
});
test('a note doubled at the octave keeps the lead in the line\'s register',()=>{
  const {melody}=split([note(0,62,.8,.6),note(1,65,.8,.6),note(2,62,.8,.6),note(2,74,.8,.6),note(3,67,.8,.6)]);
  assert.deepEqual(melody.map(n=>n.pitch),[62,65,62,67]);
});
test('between octave-doubled notes, a lone note needs the tune\'s own strength to be played',()=>{
  const tune=[74,77,79,81,74,77,79,77];
  const notes=[];
  tune.forEach((p,i)=>notes.push(note(i*1.1,p,1,.65),note(i*1.1+.08,p+12,.9,.6)));
  // A lone D5 at 0.88 of the doubled tune. The intro of Ezio's Family has these at 0.8 to 0.85,
  // and a slightly louder decode lifted the one at 6.2 s into the lead.
  notes.push(note(5.95,74,.3,.57));
  assert.deepEqual(split(notes).melody.map(n=>n.pitch),tune);
  // One as loud as the tune is part of it.
  notes.push(note(2.85,79,.3,.66));
  assert.deepEqual(split(notes).melody.map(n=>n.pitch),[...tune.slice(0,3),79,...tune.slice(3)]);
});
test('a short inner note must be nearly as loud as the tune, a held passing note may be a little softer',()=>{
  const {notes,steps,end}=rubato();
  const at=(k,f)=>steps[k]+f*(steps[k+1]-steps[k]);
  // A tenth-of-a-second C4 on the half beat at 0.8 of the tune: an inner voice.
  notes.push(note(at(6,.5),60,.1,.52));
  // An E4 held on the half beat at 0.72 of the tune, as at 0:24 in Ezio's Family: part of the tune.
  notes.push(note(at(12,.5),64,.45,.47));
  const a=analyze(notes,end+2);
  const tune=steps.map((_,k)=>[62,65,67,69][k%4]);
  tune.splice(13,0,64);
  assert.deepEqual(a.melody.map(n=>n.pitch),tune);
});
test('quiet stray notes on a quicker grid do not pull the tune\'s beat away from it',()=>{
  const {notes,steps,end}=rubato();
  const at=(k,f)=>steps[k]+f*(steps[k+1]-steps[k]);
  // Two soft, short notes three quarters of a beat apart, the shape of a quicker tempo, as at 0:30
  // in Ezio's Family. Followed one beat at a time, the beat bent onto them, and as beats of the
  // tune they were played.
  notes.push(note(at(5,.73),60,.09,.38),note(at(6,.53),64,.09,.38));
  const a=analyze(notes,end+2);
  assert.deepEqual(a.melody.map(n=>n.pitch),steps.map((_,k)=>[62,65,67,69][k%4]));
});
test('the tune stays the same when the recording decodes a little louder or softer',()=>{
  // Borderline notes from Ezio's Family: a held passing E4 a little under the tune, a tune note
  // over its bass at 0.88 of it, a faint stir before a strike, and soft stray notes.
  const piece=()=>{
    const {notes,steps,end}=rubato();
    const at=(k,f)=>steps[k]+f*(steps[k+1]-steps[k]);
    notes.find(n=>n.time===steps[9] && n.pitch===65).level=.57;
    notes.push(note(steps[9],53,.9,.65));
    notes.push(note(at(4,.5),64,.45,.5));
    notes.push(note(steps[7]-.2,69,.2,.31));
    notes.push(note(at(14,.734),65,.09,.38),note(at(15,.395),60,.09,.38),note(at(16,.744),65,.09,.38));
    return {notes,end};
  };
  const {notes,end}=piece();
  const heard=list=>analyze(list,end+2).melody.map(n=>[n.pitch,Math.round(n.time*20)]);
  const reference=heard(notes.map(n=>({...n})));
  let seed=7;
  const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let run=0;run<40;run++){
    const shifted=notes.map(n=>({...n,level:Math.min(1,n.level*(1+.05*(2*random()-1)))}));
    assert.deepEqual(heard(shifted),reference,'run '+run);
  }
});
test('a chord change heard just after a beat is played on that beat',()=>{
  const beats=[0,.5,1,1.5,2,2.5,3];
  const moved=onBeats([{time:0,end:2.012,root:2,name:'Dm'},{time:2.012,end:3.5,root:0,name:'C'}],beats,.5);
  assert.deepEqual(moved.map(c=>c.time),[0,2]);
  assert.equal(moved[0].end,2);
});
test('palm-muted chugs stop before the next stroke, even through high gain',()=>{
  const rate=RATE,length=rate*3;
  const events=[];
  for(let t=.5;t<2.5;t+=.25)events.push({time:t,duration:.25,pitches:[38,45],mute:.85,up:false,level:.8});
  const di=rhythmTrack(events,length,rate,0);
  const out=gate(amp(di,rate,{gain:8,bass:6,mid:4,treble:6,presence:6,boost:true,tight:true}),di,rate,{threshold:-30,release:.012});
  const rms=(a,b)=>{let s=0;for(let i=Math.round(a*rate);i<Math.round(b*rate);i++)s+=out[i]**2;return Math.sqrt(s/((b-a)*rate))};
  for(let t=1;t<2.25;t+=.25){
    const hit=rms(t,t+.03),before=rms(t-.035,t-.005);
    assert.ok(before<hit*.15,'at '+t+': '+before.toFixed(4)+' before vs '+hit.toFixed(4)+' on the stroke');
  }
});
test('drum patterns put the snare four pulses after each chord change',()=>{
  const a=analyze(piece(),20);
  const {drums}=perform(a,a.sections.map(s=>({rhythm:'chug',lead:'rest',drums:s.busy?'halftime':'off',intensity:4})));
  const snares=drums.filter(d=>d.voice==='snare').map(d=>d.time);
  assert.ok(snares.length>=6);
  assert.ok(snares.some(t=>Math.abs(t-5)<.01),snares.join(' '));
  assert.ok(drums.every(d=>d.time>=4-.05));
});
test('lead and rhythm tab fit the chosen tuning',()=>{
  const a=analyze(piece(),20);
  const show=perform(a,autoPlan(a),{tuning:'Drop D'});
  for(const part of ['Lead','Rhythm']){
    const groups=arrange(tabNotes(show,part),'Faithful',0,false,TUNINGS['Drop D']);
    assert.ok(groups.length);
    for(const n of groups.flat())assert.equal(n.pitch,TUNINGS['Drop D'][n.string]+n.fret);
  }
});

test('the rig renders a bounded, stereo, repeatable mix',()=>{
  const a=analyze(piece(),20),show=perform(a,autoPlan(a));
  const [left,right]=renderRig(show,20);
  assert.equal(left.length,20*RATE);
  let peak=0,diff=0;
  for(let i=0;i<left.length;i++){
    assert.ok(Number.isFinite(left[i]) && Number.isFinite(right[i]));
    peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
    diff=Math.max(diff,Math.abs(left[i]-right[i]));
  }
  assert.ok(peak>.5 && peak<=.95);
  assert.ok(diff>.05,'double-tracked rhythm should differ between sides');
  const [again]=renderRig(show,20);
  assert.deepEqual(again.slice(200000,200100),left.slice(200000,200100));
  // The last samples fade out instead of stopping on a ringing chord.
  assert.ok(Math.abs(left.at(-1))<1e-6);
});
test('nothing to play renders silence, not a normalized noise floor',()=>{
  const [left,right]=renderRig({rhythm:[],bass:[],drums:[],lead:[],harmony:[],beat:.5},2);
  assert.ok(left.every(x=>x===0) && right.every(x=>x===0));
});
test('the lead string is silent between phrases and sounds the right pitch',()=>{
  const out=leadTrack([{time:.1,duration:.8,pitch:69,level:.8,attack:'pick',glide:0,vibrato:0}],RATE*2,RATE);
  let late=0;
  for(let i=Math.round(1.3*RATE);i<out.length;i++)late=Math.max(late,Math.abs(out[i]));
  assert.ok(late<1e-4,'tail '+late);
  // A4: the period is 100 samples, and the fundamental is stronger than the octave above it.
  const part=out.slice(Math.round(.3*RATE),Math.round(.7*RATE));
  const power=hz=>{let re=0,im=0;part.forEach((x,i)=>{re+=x*Math.cos(2*Math.PI*hz*i/RATE);im+=x*Math.sin(2*Math.PI*hz*i/RATE)});return Math.hypot(re,im)};
  let best=0,lag=0;
  for(let l=40;l<300;l++){let s=0;for(let i=0;i+l<part.length;i++)s+=part[i]*part[i+l];if(s>best){best=s;lag=l}}
  assert.ok(Math.abs(RATE/lag-440)<6,'pitch '+RATE/lag);
  assert.ok(power(440)>power(880),'thin fundamental');
});
test('more gain compresses: quiet picking comes out nearly as loud as hard picking',()=>{
  const tone=level=>Float32Array.from({length:RATE},(_,i)=>level*Math.sin(2*Math.PI*110*i/RATE));
  const rms=data=>Math.sqrt(data.slice(RATE/2).reduce((s,x)=>s+x*x,0)/(RATE/2));
  const ratio=gain=>rms(amp(tone(.5),RATE,{gain,bass:5,mid:5,treble:5,presence:5,boost:true,tight:true}))/
    rms(amp(tone(.05),RATE,{gain,bass:5,mid:5,treble:5,presence:5,boost:true,tight:true}));
  assert.ok(ratio(9)<ratio(1));
  assert.ok(ratio(9)<2,'high gain ratio '+ratio(9));
});
test('rhythm tab uses one shape per power chord and gives way when a capo sits above the root',()=>{
  const a=analyze(piece(),20);
  const show=perform(a,a.sections.map(()=>({rhythm:'sustain',lead:'rest',drums:'off',intensity:3})),{tuning:'Drop D'});
  for(const g of rhythmTab(show,'Drop D',0)){
    assert.equal(new Set(g.map(n=>n.fret)).size,1);
    for(const n of g)assert.equal(n.pitch,TUNINGS['Drop D'][n.string]+n.fret);
  }
  const standard=perform(a,a.sections.map(()=>({rhythm:'sustain',lead:'rest',drums:'off',intensity:3})),{tuning:'E standard'});
  for(const g of rhythmTab(standard,'E standard',0)){
    assert.equal(g[1].fret-g[0].fret,2);
    for(const n of g)assert.equal(n.pitch,TUNINGS['E standard'][n.string]+n.fret);
  }
  assert.equal(rhythmTab(show,'Drop D',9),null);
});
