import { clamp, smooth } from './engine.js';

const defaults = { volume: .48, groove: "straight", drummer: 0, disco: 0, rain: 0, ships: 1, meteors: 0, notes: 1, dim: 0, speed: 1, color: '' };
const colors = { purple:'#ac55fa', blue:'#247aff', green:'#16e992', red:'#ff3950', pink:'#ff56bd', orange:'#ff8538', gold:'#ffc046', warm:'#ffb348', teal:'#14edcf' };
const effects = {
  drummer: /\b(drummer|drums?|bongos?|percussion)\b/,
  disco: /\b(disco|party|psychedelic|dance|club)\b/,
  rain: /\b(rain|raining|rainy|storm|stormy)\b/,
  ships: /\b(ships?|spaceships?|ufos?|saucers?|aliens?|friends?)\b/,
  meteors: /\b(meteors?|shooting stars?|comets?|meteorites?)\b/,
  notes: /\b(notes?|music symbols?)\b/,
};
export class StationMotion {
  constructor() {
    this.target = {...defaults};
    this.mix = {...defaults};
    this.clock = 0;
    this.side = 1;
    this.hits = [];
    this.previous = 0;
  }
  command(text) {
    const changes = [];
    for (const part of text.toLowerCase().split(/[,;]|\band\b|\bthen\b/)) {
      const off = /\b(off|stop|remove|hide|no|clear|lose|disable|away|without)\b/.test(part);
      if (/\b(reset|normal|original|restore|chill|calm)\b/.test(part)) {
        this.target = {...defaults};
        changes.push('Night shift restored');
        continue;
      }
      const groove=part.match(/\b(shuffle|funk|straight|soft)\b/);
      if (groove && !off) {
        this.target.groove=groove[1]; this.target.drummer=1;
        changes.push(groove[1]+' drums');
      }
      if (/\b(quieter|softer|louder)\b/.test(part)) {
        this.target.volume=clamp(this.target.volume+(/louder/.test(part)?.15:-.15));
        changes.push('drums '+Math.round(this.target.volume*100)+'%');
      }
      for (const [name,pattern] of Object.entries(effects)) {
        if (!pattern.test(part)) continue;
        this.target[name] = off ? 0 : name==='ships' ? 3 : 1;
        changes.push(name + (off ? ' off' : ' on'));
      }
      const color = Object.keys(colors).find(key=>part.split(/\W+/).includes(key));
      if (color || /\bwhite\b/.test(part)) {
        this.target.color = off ? '' : colors[color] || '';
        changes.push(this.target.color ? color+' lights' : 'natural light');
      }
      if (/\b(dim|dimmer|dark|darker|lights? off)\b/.test(part)) {
        this.target.dim = 1; changes.push('lights dimmed');
      } else if (/\b(bright|brighter|brighten|lights? on)\b/.test(part)) {
        this.target.dim = 0; changes.push('lights up');
      }
      if (/\b(faster|speed up|slower|slow)\b/.test(part)) {
        this.target.speed = /slow/.test(part) ? .45 : 2;
        changes.push('motion ×'+this.target.speed);
      }
    }
    return changes.join(' · ');
  }
  update(dt, state, features) {
    for (const key of Object.keys(defaults)) {
      if (typeof defaults[key]==='number') this.mix[key] = smooth(this.mix[key], this.target[key], dt, .42);
    }
    this.clock += dt * this.mix.speed * (.75 + state.level);
    if (features.onset > .18 && features.onset > this.previous + .04 && state.time-(this.hits.at(-1)?.at ?? -10) > .12) {
      this.side *= -1;
      this.hits.push({at:state.time, side:this.side, key:Math.round(clamp(features.brightness + features.treble*.4)*8), loud:state.level});
    }
    this.previous = features.onset;
    this.hits = this.hits.filter(hit=>state.time-hit.at < 2.4);
  }
}

function oval(c,x,y,w,h,color) {
  c.fillStyle=color;
  c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); c.fill();
}

function saucer(c,x,y,size,t,pulse) {
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  c.rotate(.12*Math.sin(t));
  oval(c,0,13,32,12,'#ffbe62');
  oval(c,0,-12,38,34,'#30234f');
  oval(c,0,-12,35,31,'#82cdc9');
  oval(c,0,-15,21,19,'#dbf36a');
  for(const side of [-1,1]) oval(c,side*9,-18,4,6,'#211637');
  oval(c,0,0,75,19,'#201837');
  oval(c,0,-3,71,15,'#ab9bd9');
  oval(c,0,3,68,11,'#514686');
  for(let i=-2;i<=2;i++) oval(c,i*25,5-i*i,6,3+pulse*2,'#ffe794');
  c.restore();
}

export function animateRoom(c,state,time,pulse,alpha) {
  const room=state.station;
  if (!room) return;
  const {mix,clock:t,target}=room;
  c.save();
  function opacity(amount) { c.globalAlpha=alpha*clamp(amount); }
  // Stencil the sky behind the lamp, the pianist and the window rim.
  c.save();
  c.beginPath();
  c.moveTo(430,0); c.lineTo(1350,0);
  c.bezierCurveTo(1640,20,1640,190,1595,320);
  c.lineTo(530,345); c.lineTo(435,295); c.lineTo(425,206);
  c.lineTo(260,145); c.lineTo(155,150);
  c.quadraticCurveTo(235,35,430,0); c.clip();
  for(let i=0;i<3;i++) {
    opacity(mix.ships-i);
    const phase=(t/(19+i*5)+.32+i*.33)%1;
    saucer(c, -30+phase*1800, 102+i*67+29*Math.sin(t*1.3+i), .64-i*.12, t+i, pulse);
  }
  opacity(mix.meteors*.9);
  for(let i=0;i<9;i++) {
    const f=(t*.46+i*.37)%1, x=210+(i*317)%1510-f*550, y=f*425-65;
    const tail=c.createLinearGradient(x,y,x+118,y-91);
    tail.addColorStop(0,'#fff4ba'); tail.addColorStop(1,'#ff96aa00');
    c.strokeStyle=tail;c.lineWidth=3;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+118,y-91);c.stroke();
    oval(c,x,y,3,3,'#fffbd5');
  }
  c.restore();

  if (mix.rain>.001) {
    c.save();
    c.beginPath();c.roundRect(89,-100,1525,588,165);c.clip();
    opacity(mix.rain*.55);
    c.strokeStyle='#a0dbff';c.lineWidth=1.7;c.beginPath();
    for(let i=0;i<225;i++) {
      const y=(i*347+t*(400+i%6*48))%550-35;
      const x=(i*229)%1700-y*.21;
      if ((x<435 && y>150) || (x<530 && y>354) || (x>1350 && y>340) || (x>770 && x<945 && y>405)) continue;
      c.moveTo(x,y);c.lineTo(x-5,y+23);
    }
    c.stroke();c.restore();
  }
  opacity(mix.dim*.47); c.fillStyle='#0c0926';c.fillRect(0,0,1672,941);
  c.globalCompositeOperation='screen';
  if(target.color) {
    opacity(.25+pulse*.16);
    c.fillStyle=target.color;c.fillRect(0,0,1672,941);
  }
  if(mix.disco>.001) {
    for(let i=0;i<5;i++) {
      const x=200+i*320, end=x+Math.sin(t*1.23+i*2)*480;
      const color='hsl('+((i*72+t*45)%360)+' 98% 60%)';
      const beam=c.createLinearGradient(x,0,end,870);
      beam.addColorStop(0,color);beam.addColorStop(1,'#000000');
      c.fillStyle=beam;opacity(mix.disco*(.35+pulse*.26));
      c.beginPath();c.moveTo(x,-10);c.lineTo(end-200,860);c.lineTo(end+200,860);c.fill();
      opacity(mix.disco*(.24+pulse*.27));
      oval(c,end,855,200,32,color);
      for(let j=0;j<15;j++) oval(c,(i*311+j*107+t*98)%1700,50+(j*157+i*201)%845+28*Math.sin(t+j),7,4,color);
    }
  }
  if (mix.drummer > .001) {
    c.globalCompositeOperation='source-over';
    opacity(mix.drummer);
    drawDrummer(c, t, pulse, room.strike, time);
    c.globalCompositeOperation='screen';
  }
  for (const {at,key,loud} of room.hits) {
    const age=time-at;
    const x=584+key*24;
    opacity(Math.exp(-age*6));
    oval(c,x,680+key*3.2,12,7,'#fff7a0');
    opacity(mix.notes*Math.min(1,age*9)*(1-age/2.4));
    const nx=x+55*Math.sin(age*2+key)+age*38, ny=624-age*(136+loud*55);
    const ink=key%2 ? '#ffe497' : '#9effec';
    oval(c,nx,ny,10,7,ink);
    c.fillStyle=ink;c.fillRect(nx+6,ny-33,4,33);
    c.beginPath();c.moveTo(nx+6,ny-33);c.quadraticCurveTo(nx+30,ny-28,nx+21,ny-13);
    c.lineTo(nx+6,ny-24);c.fill();
  }
  c.restore();
}

// A little percussionist on the floor. Alternate arms on successive attacks.
function drawDrummer(c,t,pulse,hit,time) {
  c.save();
  c.translate(1174,861);
  const ink='#291830', teal='#76e2c6';
  const bounce=6*Math.sin(t*3)+pulse*13;
  oval(c,0,9,128,17,'#241531aa');
  oval(c,0,-65,60,65,ink);
  oval(c,0,-65,55,61,'#ea6441');
  c.save();
  c.translate(0,-135-bounce);
  c.rotate(.1*Math.sin(t*3));
  c.lineWidth=5; c.strokeStyle=ink;
  for(const side of [-1,1]) {
    c.beginPath();c.moveTo(side*26,-42);c.lineTo(side*54,-85);c.stroke();
    oval(c,side*54,-85,12,12,ink);
    oval(c,side*54,-85,8,8,'#ffd165');
  }
  oval(c,0,0,82,60,ink);
  oval(c,0,0,77,55,teal);
  oval(c,0,28,18,11,ink);
  oval(c,0,23,18,10,teal);
  for(const side of [-1,1]) {
    oval(c,side*34,-6,19,26,ink);
    oval(c,side*34-6,-17,6,7,'#fffadc');
    oval(c,side*55,16,10,5,'#ffa98d');
  }
  c.restore();
  for(const side of [-1,1]) {
    const x=side*58;
    c.fillStyle=ink;c.fillRect(x-47,-56,94,59);
    c.fillStyle='#954882';c.fillRect(x-42,-55,84,54);
    oval(c,x,-56,54,18,ink);
    oval(c,x,-56,49,14,'#ffdd93');
    const strike = hit?.side===side ? Math.exp(-(time-hit.at)*9) : 0;
    const y=-104+side*Math.sin(t*4)*9+strike*48;
    c.lineCap='round';
    for(const [width,color] of [[24,ink],[16,teal]]) {
      c.strokeStyle=color;c.lineWidth=width;
      c.beginPath();c.moveTo(side*46,-85);c.quadraticCurveTo(side*123,-112,x,y);c.stroke();
    }
    oval(c,x,y,23,15,ink);oval(c,x,y,19,11,teal);
  }
  c.restore();
}
