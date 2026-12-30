import { BandPlayer } from './band-audio.js';
import { clamp } from './engine.js';

// Estimate a quarter note from recent attacks, allowing skipped beats and eighths.
export class PulseTracker {
  constructor() {
    this.last = -Infinity;
    this.period = 0;
    this.intervals = [];
  }
  tap(now) {
    const gap = now - this.last;
    if (gap < .14) return;
    this.last = now;
    if (gap > 1.65) {
      this.period = 0;
      this.intervals = [];
      this.anchor = now;
      return;
    }
    this.intervals.push(gap);
    if (this.intervals.length > 9) this.intervals.shift();
    const candidates = this.intervals.flatMap(d=>[d,d*2,d/2]).filter(p=>p>=.34 && p<=1);
    let best = 0, score = 0;
    for (const p of candidates) {
      let value = 0;
      for (const d of this.intervals) {
        const ratio = d/p;
        value += Math.max(...[.5,1,1.5,2,3,4].map(n=>
          (n===1 ? 1 : .68)*Math.max(0,1-Math.abs(ratio-n)/.16)));
      }
      if (this.period && Math.abs(p-this.period)<.06) value += .45;
      if (value > score) { best=p; score=value; }
    }
    if (score < 1.3 || this.intervals.length<2) return;
    const old = this.period;
    this.period = old && Math.abs(old-best)<.12 ? old*.7+best*.3 : best;
    const subdivision = this.period/2;
    const offset = now-this.anchor;
    const error = offset-Math.round(offset/subdivision)*subdivision;
    this.anchor = now-error*.7-Math.round(offset/subdivision)*subdivision;
  }
}

export class StationDrums {
  constructor() {
    this.player = new BandPlayer();
    this.tracker = new PulseTracker();
    this.pending = [];
    this.previous = 0;
  }
  start(context) {
    const kit=this.player;
    kit.context=context;
    kit.noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
    const data=kit.noise.getChannelData(0);
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    kit.master=context.createGain();
    kit.buses={drums:kit.master};
    kit.master.connect(context.destination);
    kit.playing=true;
    this.tracker=new PulseTracker();
    this.step=0;
    this.previous=0;
  }
  stop() {
    if(this.player.playing && this.player.context.state!=='closed') this.player.stop();
    this.player.playing=false;
    this.pending=[];
    this.tracker=new PulseTracker();
  }
  update(context,room,features,time) {
    if(!context || context.state!=='running' || !room.target.drummer) {
      if(this.player.playing) this.stop();
      return;
    }
    if(this.player.context!==context || !this.player.playing) {
      this.stop();
      this.start(context);
    }
    const now=context.currentTime, clock=this.tracker, settings=room.target;
    this.player.master.gain.setTargetAtTime(settings.volume*.58,now,.025);
    const attack=features.onset>.18 && features.onset>this.previous+.04;
    this.previous=features.onset;
    if(attack) {
      const before=clock.period;
      clock.tap(now);
      if(!before && clock.period) {
        this.step=Math.round((now-clock.anchor)*2/clock.period);
        this.next=now+.01;
      } else if(clock.period) {
        // Correct phase gently without retriggering an already scheduled beat.
        const unit=clock.period/2;
        const delta=now-this.next;
        this.next+=clamp((delta-Math.round(delta/unit)*unit)*.3,-.035,.035);
      }
    }
    if(clock.period && now-clock.last > Math.min(1.6,clock.period*2.5)) {
      this.tracker=new PulseTracker();
      return;
    }
    if(clock.period && this.next<now+.085) {
      const period=clock.period;
      const step=this.step%8;
      const swing=settings.groove==='shuffle';
      const at=Math.max(now+.004,this.next);
      const velocity=.38+.52*clamp(features.level);
      if(this.next>now-.1) {
        const hit=(voice,v)=>this.player.drum({voice,velocity:v*velocity},at);
        const soft=settings.groove==='soft';
        if(step===0 || step===4 || (settings.groove==='funk' && step===3)) hit('kick',.85);
        if(step===2 || step===6) hit(soft?'stick':'snare',soft?.5:.66);
        if(!soft || step%2===0) hit('hat',step%2?.38:.72);
        if(!soft || step%2===0) this.pending.push({at:at+(context.outputLatency||0),side:step%4<2?-1:1});
      }
      this.next+=period*(swing ? (step%2 ? 1/3 : 2/3) : .5);
      this.step++;
      if(this.next<now-.1) this.next=now+period/2;
    }
    while(this.pending.length && this.pending[0].at<=now) {
      room.strike={at:time,side:this.pending.shift().side};
    }
  }
}
