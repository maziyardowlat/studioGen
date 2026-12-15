import {METERS} from './tab.js';
import {buildScore} from './score.js';

// The model supplies the clock, so no recording analysis or beat inference is needed.
export function compositionScore(piece){
  const meter=METERS.find(m=>m.sig===piece.meter&&m.unit===4);
  const beat=60/piece.bpm;
  const bars=Array.from({length:piece.bars},(_,i)=>({from:i*meter.bar,to:(i+1)*meter.bar}));
  const times=Array.from({length:piece.bars*meter.bar+1},(_,i)=>i*beat);
  const gain=((piece.intensity??50)-50)*.002;
  const contrast=(piece.contrast??70)/70;
  const notes=piece.notes.map(({pitch,start,length,hand,energy=3})=>({
    pitch,time:start*beat,duration:length*beat,level:Math.min(.98,(hand==='R'?.70:.49)+gain+(energy-3)*.09*contrast),hand
  })).sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  return buildScore(notes,{meter,bars,times,bpm:piece.bpm,sig:piece.meter,found:piece.meter,shift:0},
    {title:piece.title,tune:notes.filter(n=>n.hand==='R'),pedal:false});
}
