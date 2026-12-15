// The score from score.js as MusicXML 4.0: the file MuseScore, Sibelius, Finale and Dorico open,
// and what sheet.js gives Verovio to draw. One piano part on two staves: the right hand's voices
// are 1 and 2, the left hand's 5, as notation programs number them.
import {DIV} from './score.js';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
const ACCIDENTALS={'-2':'flat-flat','-1':'flat',0:'natural',1:'sharp',2:'double-sharp'};
const CLEFS={G:'<sign>G</sign><line>2</line>',F:'<sign>F</sign><line>4</line>'};
const DYNAMIC_LEVEL={pp:36,p:54,mp:71,mf:89,f:106,ff:124};

function pitchXML(n){
  return '<pitch><step>'+n.step+'</step>'+(n.alter?'<alter>'+n.alter+'</alter>':'')+'<octave>'+n.octave+'</octave></pitch>';
}
function directionXML(d,offset){
  const staff='<staff>'+d.staff+'</staff>',off=offset?'<offset>'+offset+'</offset>':'';
  const wrap=(placement,types,sound='')=>'<direction placement="'+placement+'">'+types.map(t=>'<direction-type>'+t+'</direction-type>').join('')+off+staff+sound+'</direction>';
  switch(d.kind){
    case 'tempo':{
      const metronome='<metronome parentheses="no"><beat-unit>quarter</beat-unit>'+(d.dotted?'<beat-unit-dot/>':'')+'<per-minute>'+d.bpm+'</per-minute></metronome>';
      return wrap('above',['<words font-weight="bold">'+esc(d.text)+'</words>',metronome],'<sound tempo="'+Math.round(d.bpm*(d.dotted?1.5:1))+'"/>');
    }
    case 'words':return wrap(d.placement??'above',['<words'+(d.italic?' font-style="italic"':'')+'>'+esc(d.text)+'</words>']);
    case 'dynamic':return wrap('below',['<dynamics><'+d.value+'/></dynamics>'],'<sound dynamics="'+DYNAMIC_LEVEL[d.value]+'"/>');
    case 'wedge':return wrap('below',['<wedge type="'+d.type+'"/>']);
    case 'pedal':return wrap('below',['<pedal type="'+d.type+'" line="yes" sign="'+(d.type==='start'?'yes':'no')+'"/>']);
    case 'octave':return wrap(d.staff===1?'above':'below',['<octave-shift type="'+d.type+'" size="'+d.size+'"/>']);
    case 'harmony':
      return '<harmony><root><root-step>'+d.step+'</root-step>'+(d.alter?'<root-alter>'+d.alter+'</root-alter>':'')+'</root><kind>'+(d.minor?'minor':'major')+'</kind>'+off+staff+'</harmony>';
    default:return '';
  }
}

function noteXML(x,{staff,voice,stem},n,i,grace){
  const parts=[];
  if(grace)parts.push('<grace slash="yes"/>');
  if(i>0)parts.push('<chord/>');
  if(x.rest)parts.push(x.measureRest?'<rest measure="yes"/>':'<rest/>');
  else parts.push(pitchXML(n));
  if(!grace)parts.push('<duration>'+x.dur+'</duration>');
  if(!x.rest && !grace){
    if(n.tieStop)parts.push('<tie type="stop"/>');
    if(n.tieStart)parts.push('<tie type="start"/>');
  }
  parts.push('<voice>'+voice+'</voice>');
  if(grace)parts.push('<type>eighth</type>');
  else if(!x.measureRest){
    parts.push('<type>'+x.type+'</type>');
    for(let d=0;d<x.dots;d++)parts.push('<dot/>');
  }
  if(!x.rest && n.accidental!==undefined)parts.push('<accidental'+(n.courtesy?' cautionary="yes"':'')+'>'+ACCIDENTALS[n.accidental]+'</accidental>');
  if(x.tuplet && !grace)parts.push('<time-modification><actual-notes>'+x.tuplet.actual+'</actual-notes><normal-notes>'+x.tuplet.normal+'</normal-notes>'+
    (x.tuplet.normalType?'<normal-type>'+x.tuplet.normalType+'</normal-type>':'')+'</time-modification>');
  if(stem && !x.rest)parts.push('<stem>'+stem+'</stem>');
  parts.push('<staff>'+staff+'</staff>');
  if(i===0 && !grace)for(const [k,b] of (x.beams??[]).entries())parts.push('<beam number="'+(k+1)+'">'+b+'</beam>');
  const notations=[];
  if(!x.rest && !grace){
    if(n.tieStop)notations.push('<tied type="stop"/>');
    if(n.tieStart)notations.push('<tied type="start"/>');
  }
  if(i===0 && !grace){
    for(const s of x.slurs??[])notations.push('<slur type="'+s+'" number="1"'+(s==='start'?' placement="above"':'')+'/>');
    if(x.tuplet?.start)notations.push('<tuplet type="start" bracket="'+(x.tuplet.bracket?'yes':'no')+'" show-number="actual"/>');
    if(x.tuplet?.stop)notations.push('<tuplet type="stop"/>');
    if(x.fermata)notations.push('<fermata type="upright"/>');
  }
  if(x.arpeggiate && !x.rest && !grace)notations.push('<arpeggiate/>');
  if(notations.length)parts.push('<notations>'+notations.join('')+'</notations>');
  return '<note'+(x.hidden?' print-object="no"':'')+'>'+parts.join('')+'</note>';
}

function measureXML(m,previous,last,first){
  const out=['<measure number="'+m.number+'"'+(m.implicit?' implicit="yes"':'')+'>'];
  const attributes=[];
  if(first)attributes.push('<divisions>'+DIV+'</divisions>');
  if(m.key){
    const cancel=previous && previous.fifths!==0 && (Math.sign(previous.fifths)!==Math.sign(m.key.fifths) || Math.abs(m.key.fifths)<Math.abs(previous.fifths))?'<cancel>'+previous.fifths+'</cancel>':'';
    attributes.push('<key>'+(m.keyChange?cancel:'')+'<fifths>'+m.key.fifths+'</fifths><mode>'+m.key.mode+'</mode></key>');
  }
  if(m.time){
    const [beats,type]=m.time.split('/');
    attributes.push('<time><beats>'+beats+'</beats><beat-type>'+type+'</beat-type></time>');
  }
  if(first)attributes.push('<staves>2</staves>');
  for(const [staff,clef] of Object.entries(m.clefs??{}))attributes.push('<clef number="'+staff+'">'+CLEFS[clef]+'</clef>');
  if(attributes.length)out.push('<attributes>'+attributes.join('')+'</attributes>');
  const written=new Set();
  m.voices.forEach((v,k)=>{
    if(k)out.push('<backup><duration>'+m.length+'</duration></backup>');
    // A staff's directions go with its first voice.
    const firstOfStaff=m.voices.findIndex(w=>w.staff===v.staff)===k;
    const directions=firstOfStaff?m.directions.filter(d=>d.staff===v.staff):[];
    const flush=(upTo,at)=>{
      for(const d of directions){
        if(written.has(d) || d.tick>upTo)continue;
        written.add(d);out.push(directionXML(d,d.tick-at));
      }
    };
    v.items.forEach((x,i)=>{
      const next=v.items[i+1];
      flush(next?next.tick-1:m.length-1,x.tick);
      for(const g of x.graces??[])out.push(noteXML({...x,rest:false,hidden:false},v,g,0,true));
      const notes=x.rest?[null]:x.notes;
      notes.forEach((n,j)=>out.push(noteXML(x,v,n,j,false)));
    });
    flush(m.length,m.length);
  });
  // Directions for a staff with no voice written (should not happen, but never drop them).
  for(const d of m.directions)if(!written.has(d))out.push('<backup><duration>'+m.length+'</duration></backup><forward><duration>'+d.tick+'</duration></forward>'+directionXML(d,0)+'<backup><duration>'+d.tick+'</duration></backup><forward><duration>'+m.length+'</duration></forward>');
  if(last)out.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');
  else if(m.doubleBar)out.push('<barline location="right"><bar-style>light-light</bar-style></barline>');
  out.push('</measure>');
  return out.join('');
}

export function toMusicXML(score,{composer='',date=''}={}){
  const out=['<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    '<work><work-title>'+esc(score.title)+'</work-title></work>',
    '<identification>'+(composer?'<creator type="composer">'+esc(composer)+'</creator>':'')+'<creator type="arranger">Transcribed by Formant</creator>'+
      '<encoding><software>Formant</software>'+(date?'<encoding-date>'+date+'</encoding-date>':'')+'</encoding></identification>',
    '<part-list><score-part id="P1"><part-name>Piano</part-name><score-instrument id="P1-I1"><instrument-name>Acoustic Grand Piano</instrument-name></score-instrument>'+
      '<midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list>',
    '<part id="P1">'];
  let key=null;
  score.measures.forEach((m,i)=>{
    const next=score.measures[i+1];
    if(next?.keyChange)m.doubleBar=true;
    out.push(measureXML(m,key,i===score.measures.length-1,i===0));
    if(m.key)key=m.key;
  });
  out.push('</part>','</score-partwise>');
  return out.join('\n');
}
