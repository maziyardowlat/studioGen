import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,steady,perform,autoPlan,tabNotes,rhythmTab} from '../src/heavy.js';
import {barGrid,retime,position,tabLayout,tabText,tabLegend} from '../src/tab.js';
import {arrange,midi,tuning} from '../src/transcription.js';
import {drumTrack,RATE} from '../src/amp.js';

const note=(time,pitch,duration=.4,level=.6)=>({time,pitch,duration,level});
const bars=(notes,end,options)=>{
  const a=analyze(notes,end),beats=steady(a);
  return {a,beats,grid:barGrid(beats.analysis,beats.track,beats.warp(end),options)};
};
const starts=grid=>grid.bars.map(b=>+grid.times[b.from].toFixed(2));
const lengths=grid=>grid.bars.map(b=>b.to-b.from);

// A bare tune for two bars, then a left hand in eighths with the chord changing every bar (2 s).
function fourFour(){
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
// Bars of six eighths (0.25 s each): a held bass note on beat one, an arpeggio over it and a tune
// in dotted quarters, after a two-eighth pickup. Rest (seconds) is a gap after the sixth bar.
function sixEight(rest=0){
  const notes=[note(0,67,.22,.6),note(.25,69,.22,.6)];
  const chords=[[45,52,57,60],[43,50,55,59],[41,48,53,57],[40,47,52,56]];
  for(let bar=0;bar<12;bar++){
    const s=chords[bar%4],t=.5+bar*1.5+(bar>=6?rest:0);
    notes.push(note(t,s[0],1.4,.7));
    [s[1],s[2],s[3],s[2],s[1]].forEach((p,k)=>notes.push(note(t+(k+1)*.25,p,.24,.45)));
    notes.push(note(t,[72,71,69,68][bar%4],.7,.7),note(t+.75,[71,69,68,69][bar%4],.7,.62));
  }
  return notes;
}
// A waltz in quarters (0.5 s): a held bass on one, the chord on two and three.
function waltz(){
  const notes=[];
  const chords=[[43,59,62,67],[36,60,64,67],[38,57,62,66],[43,59,62,67]];
  for(let bar=0;bar<12;bar++){
    const s=chords[bar%4],t=bar*1.5;
    notes.push(note(t,s[0],1.4,.7));
    for(const k of [1,2])for(const p of s.slice(1))notes.push(note(t+k*.5,p-12,.3,.4));
    notes.push(note(t,[74,76,74,71][bar%4],.95,.7),note(t+1,[72,74,72,74][bar%4],.45,.6));
  }
  return notes;
}

test('a piece in four is counted in bars of 4/4 that start where the chords change',()=>{
  const {grid}=bars(fourFour(),20);
  assert.equal(grid.found,'4/4');
  assert.equal(grid.sig,'4/4');
  assert.equal(grid.bpm,120);
  assert.deepEqual(starts(grid).slice(0,6),[0,2,4,6,8,10]);
  // The count runs from the start of the recording to its end.
  assert.equal(grid.times[0],0);
  assert.ok(grid.times.at(-1)>=20);
});
test('a piece in six-eight is counted in sixes from its downbeat, with the pickup as a short first bar',()=>{
  const {grid}=bars(sixEight(),20);
  assert.equal(grid.found,'6/8');
  assert.deepEqual(lengths(grid).slice(0,4),[2,6,6,6]);
  assert.deepEqual(starts(grid).slice(0,4),[0,.5,2,3.5]);
  assert.equal(grid.bpm,80);
});
test('a waltz is counted in threes',()=>{
  const {grid}=bars(waltz(),20);
  assert.equal(grid.found,'3/4');
  assert.deepEqual(starts(grid).slice(0,4),[0,1.5,3,4.5]);
});
test('a chosen count and moved bar lines override what was found',()=>{
  const {beats}=bars(waltz(),20);
  const four=barGrid(beats.analysis,beats.track,20,{meter:'4/4'});
  assert.equal(four.found,'3/4');
  assert.equal(four.sig,'4/4');
  assert.ok(lengths(four).slice(1,-1).every(n=>n===four.meter.bar));
  const auto=barGrid(beats.analysis,beats.track,20);
  // A pulse later: every bar line moves by one, leaving a one-pulse pickup at the start.
  const later=barGrid(beats.analysis,beats.track,20,{shift:1});
  assert.equal(lengths(later)[0],1);
  assert.deepEqual(later.bars.slice(1,5).map(b=>b.from),auto.bars.slice(0,4).map(b=>b.from+1));
});
test('a long rest is counted through, keeping beat one where the music comes back',()=>{
  // Six bars, 6 s of silence, then six more: the band's pulse stops, and the rest is counted
  // through, taking the count that keeps every bar whole.
  const long=bars(sixEight(6),28).grid;
  assert.deepEqual(starts(long).slice(0,2),[0,.5]);
  assert.ok(long.bars.some(b=>Math.abs(long.times[b.from]-15.5)<.06),'a bar starts where the music comes back: '+starts(long).join(' '));
  assert.ok(lengths(long).slice(1,-1).every(n=>n===6),lengths(long).join(' '));
});
test('where the band counts a pause short, beat one is found again after it, with one short bar',()=>{
  // 2.4 s of silence is 9.6 eighths, but the band carries its pulse through it in 8. Before the
  // pause and after it, beat one is where the held bass notes are.
  const {grid}=bars(sixEight(2.4),24);
  assert.deepEqual(starts(grid).slice(0,4),[0,.5,2,3.5]);
  assert.ok(grid.bars.some(b=>Math.abs(grid.times[b.from]-11.9)<.06),'a bar starts where the music comes back: '+starts(grid).join(' '));
  const odd=lengths(grid).slice(1,-1).filter(n=>n!==6);
  assert.equal(odd.length,1,lengths(grid).join(' '));
});
test('bars move back onto the recording\'s own clock, still starting at zero',()=>{
  const grid={times:[0,.5,1,1.5,2],bars:[{from:0,to:2},{from:2,to:4}],meter:{bar:2}};
  const moved=retime(grid,t=>t+.1);
  assert.deepEqual(moved.times,[0,.6,1.1,1.6,2.1]);
  assert.equal(moved.bars,grid.bars);
  assert.equal(position(moved.times,.85),1.5);
});

// A grid of 4/4 bars on a steady eighth pulse of 0.25 s.
const steadyGrid=(barCount=4)=>({times:Array.from({length:barCount*8+1},(_,i)=>i*.25),
  bars:Array.from({length:barCount},(_,i)=>({from:i*8,to:i*8+8})),meter:{sig:'4/4',bar:8,beat:2,unit:8},sig:'4/4'});
const tabNote=(time,string,fret,extra={})=>({time,pitch:tuning[string]+fret,duration:.2,level:.7,string,fret,...extra});
test('the tab puts each note in its bar at its pulse, with half pulses only where needed',()=>{
  const grid=steadyGrid(2);
  const groups=[[tabNote(0,5,3)],[tabNote(.5,5,5)],[tabNote(2,4,1)],[tabNote(2.125,4,3)]];
  const tab=tabLayout(groups,grid,[{time:0,name:'C'},{time:2,name:'Am'}]);
  assert.equal(tab.bars.length,2);
  const [first,second]=tab.bars;
  // The first bar has notes only on pulses: one column a pulse, the fret and a dash wide.
  assert.equal(first.res,1);
  assert.equal(first.slots.length,8);
  assert.equal(first.slots[0].lines[1],'3-');
  assert.equal(first.slots[2].lines[1],'5-');
  assert.equal(first.slots[1].lines[1],'--');
  // A note halfway between pulses doubles the second bar's columns.
  assert.equal(second.res,2);
  assert.equal(second.slots.length,16);
  assert.equal(second.slots[0].lines[2],'1-');
  assert.equal(second.slots[1].lines[2],'3-');
  // Chord names sit over the columns where they change.
  assert.ok(first.slots[0].lines[0].startsWith('C'));
  assert.ok(second.slots[0].lines[0].startsWith('Am'));
  // Each note group knows its column, for following playback.
  assert.deepEqual(first.slots[2].groups,[1]);
  assert.equal(first.slots[2].time,.5);
});
test('the tab marks hammer-ons, pull-offs, slides, bends and vibrato, and palm muting on its own line',()=>{
  const grid=steadyGrid(1);
  const groups=[[tabNote(0,3,5)],[tabNote(.25,3,7,{attack:'legato'})],[tabNote(.5,3,5,{attack:'legato'})],
    [tabNote(.75,3,9,{attack:'slide'})],[tabNote(1,3,7,{attack:'slide'})],[tabNote(1.25,3,9,{attack:'bend',vibrato:.06})]];
  const tab=tabLayout(groups,grid);
  const g=tab.bars[0].slots.map(s=>s.strings[2]);
  assert.deepEqual(g.slice(0,6),['5','h7','p5','/9','\\7','b9~']);
  // No vibrato mark on an open string.
  assert.equal(tabLayout([[tabNote(0,5,0,{vibrato:.06})]],grid).bars[0].slots[0].strings[0],'0');
  assert.equal(tabLegend(tab),'h hammer-on · p pull-off · / \\ slide · b bend up to · ~ vibrato');
  assert.equal(tab.rows,7);
  const chugs=tabLayout([[tabNote(0,0,0,{mute:.85}),tabNote(0,1,2,{mute:.85})],[tabNote(.25,0,0,{mute:.85})],[tabNote(.5,0,0,{mute:0})]],grid);
  assert.equal(chugs.rows,8);
  assert.deepEqual(chugs.bars[0].slots.slice(0,3).map(s=>s.lines[1]),['PM','--','  ']);
  assert.equal(tabLegend(chugs),'PM palm mute');
});
test('the tab file has a heading, bar numbers and lines of whole bars no wider than 78 characters',()=>{
  const grid=steadyGrid(6);
  const groups=Array.from({length:24},(_,i)=>[tabNote(i*.5,i%6,i%13)]);
  const tab=tabLayout(groups,grid,[{time:0,name:'Em'}]);
  const text=tabText(tab,['e','B','G','D','A','E'],['Song · Faithful','4/4 · about 120 beats a minute']);
  const lines=text.split('\n');
  assert.equal(lines[0],'Song · Faithful');
  assert.ok(lines.every(l=>l.length<=78 && l===l.trimEnd()),Math.max(...lines.map(l=>l.length)));
  const strings=lines.filter(l=>/^[eBGDAE] \|/.test(l));
  assert.equal(strings.length%6,0);
  // Every bar's worth of each string line ends in a bar line.
  assert.ok(strings.every(l=>l.endsWith('|')));
  const heads=lines.filter(l=>/^\d+( |$)/.test(l)).map(l=>parseInt(l));
  assert.equal(heads[0],1);
  assert.ok(heads.length>1 && heads.every((n,i)=>!i || n>heads[i-1]));
  assert.ok(lines.find(l=>/^1 /.test(l)).includes('Em'));
});

test('a hammer-on, slide or bend stays on the string of the note before it',()=>{
  // G string open is 55. 57 then 59 hammered, then 62 slid up, then 64 bent: one string throughout.
  const line=[note(0,57),{...note(.3,59),attack:'legato'},{...note(.6,62),attack:'slide'},{...note(1,64),attack:'bend'}];
  const groups=arrange(line,'Faithful',0,false);
  const strings=new Set(groups.map(g=>g[0].string));
  assert.equal(strings.size,1);
  assert.deepEqual(groups.map(g=>g[0].attack),[undefined,'legato','slide','bend']);
  for(const g of groups)assert.equal(g[0].pitch,tuning[g[0].string]+g[0].fret);
  // Where the same string cannot reach, the note is picked on another.
  const far=arrange([note(0,40),{...note(.3,39),attack:'legato'}],'Faithful',0,false);
  assert.equal(far[1][0].attack,'pick');
  // A slide or bend cannot start from an open string: open B (59), then 61 slid or bent, is picked.
  for(const attack of ['slide','bend']){
    const open=arrange([note(0,59),{...note(.3,61),attack}],'Faithful',0,false);
    if(open[0][0].fret===0)assert.equal(open[1][0].attack,'pick',attack);
  }
  // A held note with vibrato is fretted rather than played on an open string, which cannot take it.
  const [held]=arrange([{...note(0,64,1.2),vibrato:.06}],'Faithful',0,false);
  assert.ok(held[0].fret>0,'fret '+held[0].fret);
  assert.equal(arrange([note(0,64)],'Faithful',0,false)[0][0].fret,0);
  // Notes from Basic Pitch carry no technique and are arranged as before.
  assert.equal(arrange([note(0,64)],'Faithful',0,false)[0][0].attack,undefined);
});
test('the lead tab shows the slides, bends and vibrato the rig plays',()=>{
  const notes=fourFour();
  const a=analyze(notes,20);
  const show=perform(a,a.sections.map(()=>({rhythm:'chug',lead:'melody',drums:'halftime',intensity:3})),
    {feel:{vibrato:8,slides:10,bends:10,delay:0,reverb:0}});
  const played=show.lead.filter(n=>n.attack!=='pick');
  assert.ok(played.length,'the feel adds some slides or bends');
  const groups=arrange(tabNotes(show,'Lead'),'Faithful',0,false,show.tuning==='Drop D'?[38,45,50,55,59,64]:tuning);
  const beats=steady(a);
  const tab=tabLayout(groups,barGrid(beats.analysis,beats.track,20));
  const marks=tab.bars.flatMap(b=>b.slots.flatMap(s=>s.strings)).join(' ');
  assert.match(marks,/[hp/\\b]\d/);
  assert.match(marks,/~/);
  // The rhythm tab marks its palm-muted chugs.
  const rhythm=tabLayout(rhythmTab(show,show.tuning),barGrid(beats.analysis,beats.track,20));
  assert.ok(rhythm.muted);
});

// Read a MIDI file's single track into events with absolute ticks.
function readMidi(bytes){
  const data=Buffer.from(bytes),events=[];
  let i=22,tick=0,status=0;
  const vlq=()=>{let v=0,b;do{b=data[i++];v=(v<<7)|(b&127)}while(b&128);return v};
  while(i<data.length){
    tick+=vlq();
    status=data[i++];
    if(status===255){const type=data[i++],len=vlq();events.push({tick,type,data:[...data.slice(i,i+len)]});i+=len}
    else if(status>>4===12){events.push({tick,program:data[i++]})}
    else{events.push({tick,status,pitch:data[i++],velocity:data[i++]})}
  }
  return events;
}
test('the MIDI file is written on the bars and still plays in time with the recording',()=>{
  const {grid}=bars(sixEight(),20);
  const downbeat=grid.times[grid.bars[3].from];
  const groups=[[{time:downbeat,pitch:64,duration:.5,level:.7}]];
  const events=readMidi(midi(groups,grid,30));
  // Six-eight, a pickup of two eighths first; 240 ticks an eighth.
  const signatures=events.filter(e=>e.type===88).map(e=>[e.tick,e.data[0],2**e.data[1]]);
  assert.deepEqual(signatures.slice(0,2),[[0,2,8],[480,6,8]]);
  const on=events.find(e=>e.status===144);
  assert.equal(on.tick,grid.bars[3].from*240);
  assert.equal((on.tick-480)%1440,0);
  assert.equal(events.find(e=>'program' in e).program,30);
  // Summing the tempo map up to the note gives back the moment it was played.
  const tempos=events.filter(e=>e.type===81).map(e=>({tick:e.tick,us:(e.data[0]<<16)|(e.data[1]<<8)|e.data[2]}));
  let seconds=0;
  tempos.forEach((t,k)=>{
    const until=Math.min(on.tick,tempos[k+1]?.tick??Infinity);
    if(until>t.tick)seconds+=(until-t.tick)/480*t.us/1e6;
  });
  assert.ok(Math.abs(seconds-downbeat)<.01,seconds+' s for a note at '+downbeat);
});

// Where each drum hit falls in its bar, in eighth notes from beat one (fills marked).
function drumsInBars(grid,drums){
  return drums.map(d=>{
    const x=position(grid.times,d.time),bar=grid.bars.findLast(b=>b.from<=x+1e-6);
    return {voice:d.voice,bar:grid.bars.indexOf(bar),eighth:+((x-bar.from)*8/grid.meter.unit).toFixed(3),time:d.time,fill:Boolean(d.fill)};
  });
}
const band=(a,drums,bars,intensity=2)=>perform(a,a.sections.map(()=>({rhythm:'chug',lead:'rest',drums,intensity})),{bars});
// The groove alone, without the fills at the ends of phrases.
const groove=drums=>drums.filter(d=>!d.fill);
test('the band\'s drums play six-eight grooves on the tab\'s bars, the snare on the second beat',()=>{
  const {a,grid}=bars(sixEight(),20);
  for(const style of ['halftime','backbeat','double']){
    const hits=drumsInBars(grid,band(a,style,grid).drums).filter(h=>h.bar>=2 && !h.fill);
    const snares=hits.filter(h=>h.voice==='snare'),kicks=hits.filter(h=>h.voice==='kick');
    assert.ok(snares.length>=6,style);
    assert.ok(snares.every(h=>h.eighth===3),style+': snares at '+snares.map(h=>h.eighth).join(' '));
    assert.ok(kicks.some(h=>h.eighth===0) && kicks.every(h=>Number.isInteger(h.eighth) && h.eighth<6),style);
  }
  // Every groove hit lands exactly on one of the rhythm guitar's strokes.
  const {rhythm,drums}=band(a,'backbeat',grid);
  for(const d of groove(drums))assert.ok(rhythm.some(r=>r.time===d.time),'drum at '+d.time);
});
test('the drums follow a waltz in threes, and a count chosen by hand',()=>{
  const {a,beats,grid}=bars(waltz(),20);
  const snares=drumsInBars(grid,band(a,'halftime',grid).drums).filter(h=>h.voice==='snare' && h.bar>=1 && !h.fill);
  assert.ok(snares.length>=6 && snares.every(h=>h.eighth===4),snares.map(h=>h.eighth).join(' '));
  // The same piece counted in four by hand: the half-time snare moves to the middle of a bar of four.
  const four=barGrid(beats.analysis,beats.track,20,{meter:'4/4'});
  const moved=drumsInBars(four,band(a,'halftime',four).drums).filter(h=>h.voice==='snare' && h.bar>=1 && !h.fill);
  assert.ok(moved.length>=4 && moved.every(h=>h.eighth===4));
  assert.notDeepEqual(moved.map(h=>h.time),snares.map(h=>h.time));
});
test('on a pulse of quarter notes, the grooves fill the eighths halfway between the strokes',()=>{
  const {a,grid}=bars(waltz(),20);
  assert.equal(grid.meter.unit,4);
  const {rhythm,drums}=band(a,'backbeat',grid);
  const strokes=rhythm.map(r=>r.time);
  const between=groove(drums).filter(d=>!strokes.includes(d.time));
  assert.ok(between.some(d=>d.voice==='hat'));
  for(const d of between){
    const before=strokes.findLast(t=>t<d.time),after=strokes.find(t=>t>d.time);
    assert.ok(before!==undefined && after!==undefined && Math.abs(d.time-(before+after)/2)<1e-6,'hit at '+d.time.toFixed(3));
  }
  // A full bar of 3/4 has six hats.
  const hats=drumsInBars(grid,drums).filter(h=>h.voice==='hat' && h.bar===3).map(h=>h.eighth);
  assert.deepEqual(hats,[0,1,2,3,4,5]);
});
test('moving the bar lines moves the drums with them',()=>{
  const {a,beats,grid}=bars(fourFour(),20);
  const snare=g=>groove(band(a,'halftime',g).drums).filter(d=>d.voice==='snare').map(d=>+d.time.toFixed(3));
  const later=barGrid(beats.analysis,beats.track,20,{shift:2});
  const pulse=grid.times[9]-grid.times[8];
  const before=snare(grid),after=snare(later);
  assert.ok(before.length>=6 && after.length>=6);
  // Two pulses later: every snare that stays inside the sections is half a beat later.
  for(const t of after)assert.ok(before.some(b=>Math.abs(b+2*pulse-t)<1e-3),t+' not two pulses after '+before.join(' '));
});
test('the drums rest with the band while the pianist pauses, and come back on beat one',()=>{
  // The sixth bar ends at 9.5 s and the music comes back at 15.5 s. The bars are counted through
  // the rest; the automatic plan leaves the empty stretch to the silence.
  const {a,grid}=bars(sixEight(6),28);
  const {drums}=perform(a,autoPlan(a),{bars:grid});
  assert.ok(drums.some(d=>d.time<9.5) && drums.some(d=>d.time>15.4));
  assert.ok(!drums.some(d=>d.time>9.6 && d.time<15.4),drums.filter(d=>d.time>9.6 && d.time<15.4).map(d=>d.time.toFixed(2)).join(' '));
  const back=drumsInBars(grid,drums).filter(h=>h.time>15.4 && !h.fill);
  assert.ok(back.some(h=>h.voice==='kick' && h.eighth===0));
  assert.ok(back.filter(h=>h.voice==='snare').every(h=>h.eighth===3));
  // Asked to play through the rest, the guitar and the drums keep the same beats there.
  const through=band(a,'backbeat',grid);
  const rest=through.drums.filter(d=>d.time>9.6 && d.time<15.4);
  assert.ok(rest.length);
  for(const d of groove(rest))assert.ok(through.rhythm.some(r=>r.time===d.time),'drum at '+d.time.toFixed(3)+' off the guitar\'s beats');
});
test('without bars given, the band counts the bars it finds',()=>{
  const {a,grid}=bars(sixEight(),20);
  const plan=a.sections.map(()=>({rhythm:'chug',lead:'rest',drums:'halftime',intensity:2}));
  assert.deepEqual(perform(a,plan).drums,perform(a,plan,{bars:grid}).drums);
});

// Sixteen bars of 4/4 at 120 (2 s a bar): a left hand in eighths and the chord changing every
// bar. Played here as one section unless cut into more.
function sixteen(){
  const notes=[],roots=[[38,45,50,53],[36,43,48,52],[34,41,46,50],[33,40,45,49]];
  for(let bar=0;bar<16;bar++){
    const shape=roots[bar%4],t=bar*2;
    for(let k=0;k<8;k++)notes.push(note(t+k*.25,shape[[0,1,2,1,3,1,2,1][k]],.24,.45));
    notes.push(note(t,[62,65,67,69][bar%4],.9,.7),note(t+1,[64,64,65,67][bar%4],.9,.65));
  }
  return notes;
}
function phrases(cuts=[]){
  const {a,grid}=bars(sixteen(),32);
  const edges=[0,...cuts,32];
  return {a:{...a,sections:edges.slice(1).map((end,i)=>({start:edges[i],end,busy:true}))},grid};
}
const play=(a,grid,parts)=>perform(a,parts.map(([drums,intensity])=>({rhythm:'chug',lead:'rest',drums,intensity})),{bars:grid}).drums;
const fillBars=hits=>[...new Set(hits.filter(h=>h.fill).map(h=>h.bar))];
const KIT=['snare','tom-high','tom-mid','tom-low'];
test('a short fill ends every fourth bar and a long one every eighth, and the next bar opens with a crash',()=>{
  const {a,grid}=phrases();
  assert.equal(grid.sig,'4/4');
  assert.deepEqual(starts(grid).slice(0,3),[0,2,4]);
  const hits=drumsInBars(grid,play(a,grid,[['backbeat',3]]));
  // Bars 4, 8 and 12; none at the very end, where there is nothing to lead into.
  assert.deepEqual(fillBars(hits),[3,7,11]);
  for(const bar of [3,7,11]){
    const fill=hits.filter(h=>h.fill && h.bar===bar && h.voice!=='kick');
    // The short fill takes the last beat, the long one the last two.
    assert.equal(fill[0].eighth,bar===7?4:6);
    assert.ok(fill.every(h=>h.eighth>=fill[0].eighth && h.eighth<8));
    // Down the kit from the snare to the floor tom.
    const order=fill.map(h=>KIT.indexOf(h.voice));
    assert.ok(order[0]===0 && order.at(-1)===3 && order.every((v,i)=>!i || v>=order[i-1]),fill.map(h=>h.voice).join(' '));
    // The groove steps aside for the fill, and the next bar opens with a crash and no hat.
    assert.ok(!hits.some(h=>!h.fill && h.bar===bar && h.eighth>=fill[0].eighth && h.voice!=='crash'));
    const one=hits.filter(h=>h.bar===bar+1 && h.eighth===0).map(h=>h.voice);
    assert.ok(one.includes('crash') && one.includes('kick') && !one.includes('hat'),one.join(' '));
  }
  // Fills grow louder to the end.
  const long=play(a,grid,[['backbeat',3]]).filter(d=>d.fill && d.voice!=='kick' && d.time>=14 && d.time<16);
  assert.ok(long.every((d,i)=>!i || d.level>long[i-1].level));
});
test('louder fills play sixteenths; quiet ones keep only the long fills, a beat of snare',()=>{
  const {a,grid}=phrases();
  const loud=drumsInBars(grid,play(a,grid,[['backbeat',4]]));
  assert.deepEqual(fillBars(loud),[3,7,11]);
  const sixteenths=loud.filter(h=>h.fill && h.bar===7 && h.voice!=='kick').map(h=>h.eighth);
  assert.deepEqual(sixteenths,[4,4.5,5,5.5,6,6.5,7,7.5]);
  // Under a double kick the fill is in sixteenths too, even at intensity 3.
  assert.ok(drumsInBars(grid,play(a,grid,[['double',3]])).some(h=>h.fill && h.eighth%1));
  const quiet=drumsInBars(grid,play(a,grid,[['halftime',2]]));
  assert.deepEqual(fillBars(quiet),[7]);
  assert.deepEqual(quiet.filter(h=>h.fill).map(h=>h.voice+'@'+h.eighth),['snare@6','snare@7']);
});
test('a fill leads into the next section when it has drums, never into silence',()=>{
  const {a,grid}=phrases([12]);
  const into=drumsInBars(grid,play(a,grid,[['halftime',2],['backbeat',2]]));
  // Bar 6 ends the first section and fills into the second, which opens with a crash.
  assert.ok(fillBars(into).includes(5));
  assert.ok(into.some(h=>h.voice==='crash' && h.bar===6 && h.eighth===0));
  const out=drumsInBars(grid,play(a,grid,[['halftime',3],['off',3]]));
  assert.ok(!out.some(h=>h.fill && h.bar===5));
  assert.ok(!out.some(h=>h.bar>=6));
  // Phrases count again from the start of each section: a short fill four bars into the second.
  const counted=drumsInBars(grid,play(a,grid,[['backbeat',3],['backbeat',3]]));
  assert.ok(fillBars(counted).includes(9),fillBars(counted).join(' '));
});
test('a section that changes just after a downbeat gets no scrap of a fill',()=>{
  // The first section ends a quarter of a second into bar 7: one eighth of it, less than a beat.
  const {a,grid}=phrases([12.3]);
  const hits=drumsInBars(grid,play(a,grid,[['backbeat',3],['backbeat',3]]));
  assert.ok(!hits.some(h=>h.fill && h.bar===6));
  // Cut just after the fifth eighth, the two beats of fill end there instead of at the bar line.
  const later=phrases([13.1]);
  const fill=drumsInBars(later.grid,play(later.a,later.grid,[['backbeat',3],['backbeat',3]])).filter(h=>h.fill && h.bar===6 && h.voice!=='kick');
  assert.deepEqual(fill.map(h=>h.eighth),[1,2,3,4]);
});
test('a fill a bar before another gives way to it',()=>{
  // A first section of five bars: the short fill ending bar 4 would run into the long one
  // that ends bar 5 and leads into the second section.
  const {a,grid}=phrases([10]);
  const both=fillBars(drumsInBars(grid,play(a,grid,[['backbeat',3],['backbeat',3]])));
  assert.ok(both.includes(4) && !both.includes(3),both.join(' '));
  // Into silence there is no long fill, so the short one stays.
  assert.ok(fillBars(drumsInBars(grid,play(a,grid,[['backbeat',3],['off',3]]))).includes(3));
});
test('six-eight phrases count from the first whole bar; a long fill takes the whole bar, a short one its last beat',()=>{
  const {a,grid}=bars(sixEight(),20);
  assert.deepEqual(lengths(grid).slice(0,2),[2,6]);
  const hits=drumsInBars(grid,perform({...a,sections:[{start:0,end:20,busy:true}]},[{rhythm:'chug',lead:'rest',drums:'halftime',intensity:3}],{bars:grid}).drums);
  // The pickup is bar 0, so the fourth, eighth and twelfth whole bars are 4, 8 and 12.
  assert.deepEqual(fillBars(hits),[4,8,12]);
  const first=bar=>Math.min(...hits.filter(h=>h.fill && h.bar===bar).map(h=>h.eighth));
  assert.deepEqual([first(4),first(8),first(12)],[3,0,3]);
  assert.ok(hits.some(h=>h.voice==='crash' && h.bar===9 && h.eighth===0));
});
test('the toms sound, from the recorded kit or synthesized at the same pitches',()=>{
  const loud=channel=>Math.max(...channel.map(Math.abs));
  for(const voice of ['tom-high','tom-mid','tom-low']){
    const [left,right]=drumTrack([{time:.01,voice,level:1}],RATE/2,RATE,{});
    assert.ok(loud(left)>.1 && loud(right)>.1,voice);
  }
  // Recorded toms are used when the page loaded them.
  const sample=Float32Array.from({length:RATE/10},(_,i)=>Math.sin(i/9)*(1-i/(RATE/10)));
  const [withKit]=drumTrack([{time:0,voice:'tom-low',level:1}],RATE/5,RATE,{'tom-low':sample});
  assert.ok(withKit.slice(RATE/10+10).every(x=>x===0));
});
