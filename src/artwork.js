import { WORLDS } from './engine.js';

function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function surface(w, h) { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; return canvas; }
function fillGradient(c, w, h, stops) { const g = c.createLinearGradient(0, 0, w * .25, h); stops.forEach(([stop, color]) => g.addColorStop(stop, color)); c.fillStyle = g; c.fillRect(0, 0, w, h); }
function glow(c, x, y, radius, color, alpha = 1) { c.save(); c.globalAlpha = alpha; const g = c.createRadialGradient(x, y, 0, x, y, radius); g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00'); c.fillStyle = g; c.fillRect(x - radius, y - radius, radius * 2, radius * 2); c.restore(); }
function ridge(c, w, h, r, baseline, amplitude, color, phase = 0) { c.beginPath(); c.moveTo(-w * .1, h); for (let x = -w * .1; x < w * 1.11; x += w / 52) { const valley = Math.pow(Math.abs(x / w - .56) * 1.6, .8); const y = h * (baseline - valley * amplitude + Math.sin(x / w * 15 + phase) * .025 + (r() - .5) * .06); c.lineTo(x, y); } c.lineTo(w * 1.1, h); c.closePath(); c.fillStyle = color; c.fill(); }
function pine(c, x, y, size, color, r) { c.fillStyle = color; c.fillRect(x - size * .008, y - size * .68, size * .016, size * .75); for (let j = 0; j < 17; j++) { const p = j / 17, yy = y - size + p * size * .82, wide = size * (.008 + p * .2); c.beginPath(); c.moveTo(x, yy - size * .095); for(let k=0;k<9;k++){const q=k/8;c.lineTo(x+wide*(1-q*2),yy+size*(.018+Math.sin(q*Math.PI)*.034+(r()-.5)*.027));} c.closePath(); c.fill(); } c.save();c.globalAlpha=.1;c.fillStyle='#8dab73';for(let i=0;i<75;i++){const p=r(),xx=x+(r()-.5)*size*p*.32,yy=y-size+size*p*.85;c.beginPath();c.ellipse(xx,yy,size*(.006+r()*.012),size*.003,-.2,0,Math.PI*2);c.fill();}c.restore(); }
function mist(c, w, h, r, color, count = 24) { c.save(); for (let i = 0; i < count; i++) { const x = r() * w, y = h * (.43 + r() * .52), radius = w * (.07 + r() * .18); glow(c, x, y, radius, color, .09 + r() * .11); } c.restore(); }
function texture(c, w, h, r) { c.save(); for (let i = 0; i < 24000; i++) { c.globalAlpha = .025 + r() * .035; c.fillStyle = r() > .5 ? '#fbf6d8' : '#081a21'; const x = r() * w, y = r() * h; c.fillRect(x, y, 1 + r() * 5, .5 + r() * 2); } c.restore(); }

function forest(c, w, h, r) {
  fillGradient(c,w,h,[[0,'#b9cbb1'],[.25,'#d6d9a9'],[.48,'#8fa99b'],[.72,'#4c7e76'],[1,'#193f3c']]);
  glow(c,w*.59,h*.28,w*.42,'#ffefb1',.7);
  c.fillStyle='#f5e8b9'; c.beginPath(); c.arc(w*.6,h*.32,Math.min(w,h)*.077,0,Math.PI*2);c.fill();
  ridge(c,w,h,r,.58,.36,'#89a89a',3); ridge(c,w,h,r,.66,.38,'#648f85',5); ridge(c,w,h,r,.76,.45,'#3d7268',1);
  for(let i=0;i<95;i++){const x=r()*w;const center=Math.abs(x/w-.56); if(center>.14)pine(c,x,h*(.54+center*.37+r()*.13),h*(.1+r()*.21),'#386b60',r);}
  mist(c,w,h,r,'#d1dec1',33);
  c.save();c.globalCompositeOperation='screen';for(let i=0;i<9;i++){c.globalAlpha=.015+r()*.026;c.fillStyle='#f9f2c6';c.beginPath();c.moveTo(w*.59+i*8,h*.22);c.lineTo(w*(.08+i*.095),h);c.lineTo(w*(.18+i*.1),h);c.closePath();c.fill();}c.restore();
  const water=c.createLinearGradient(0,h*.62,0,h);water.addColorStop(0,'#9fb8a1');water.addColorStop(.4,'#668f7d');water.addColorStop(1,'#315d57');
  c.fillStyle=water;c.beginPath();c.moveTo(w*.58,h*.62);c.bezierCurveTo(w*.32,h*.8,w*.86,h*.75,w*.62,h);c.lineTo(w*.19,h);c.bezierCurveTo(w*.72,h*.79,w*.28,h*.77,w*.54,h*.62);c.fill();
  for(let i=0;i<240;i++){const y=h*(.66+r()*.34),x=w*(.32+r()*.36);c.fillStyle=r()>.3?'#dae3b721':'#8ec6b020';c.fillRect(x,y,w*(.004+r()*.03),.8+r()*1.4);}
  glow(c,w*.54,h*.64,w*.24,'#d6dfb0',.25);
}
function storm(c,w,h,r){
  fillGradient(c,w,h,[[0,'#283a42'],[.3,'#45524c'],[.57,'#ab9270'],[.8,'#805c3c'],[1,'#252d2b']]);glow(c,w*.58,h*.62,w*.36,'#f5ac66',.45);
  for(let i=0;i<30;i++){let x=r()*w,y=r()*h*.48;glow(c,x,y,w*(.1+r()*.2),'#223c43',.18);}
  ridge(c,w,h,r,.72,.18,'#62655a');ridge(c,w,h,r,.81,.18,'#39463f',3);
  for(let i=0;i<38;i++){let x=r()*w,y=h*(.61+r()*.22),bw=w*(.015+r()*.075);c.fillStyle=i%2?'#34453e':'#46514a';c.fillRect(x,y,bw,h-y);for(let j=0;j<4;j++){c.fillStyle='#e6b66c28';c.fillRect(x+bw*.15,y+12+j*14,bw*.2,2);}}
  for(const [x,y,bw,bh] of [[.17,.69,.14,.29],[.77,.72,.18,.27]]){c.fillStyle='#2d3e38';c.beginPath();c.moveTo(w*(x-bw*.5),h*(y+bh));c.bezierCurveTo(w*(x-bw*.18),h*(y+bh*.6),w*(x-bw*.12),h*(y+.03),w*(x-bw*.4),h*y);c.lineTo(w*(x+bw*.4),h*y);c.bezierCurveTo(w*(x+bw*.12),h*(y+.03),w*(x+bw*.18),h*(y+bh*.6),w*(x+bw*.5),h*(y+bh));c.fill();}
  for(let i=0;i<7;i++){const x=w*(.3+r()*.38),height=h*(.13+r()*.31);c.fillStyle='#2b3b37';c.fillRect(x,h*.83-height,w*.011,height+h*.2);c.fillStyle='#de925763';c.fillRect(x,h*.83-height,w*.012,3);for(let j=0;j<5;j++)glow(c,x+j*w*.01,h*.8-height-j*h*.032,w*.065,'#65706a',.15);}
  c.strokeStyle='#283c34';c.lineWidth=w*.004;c.beginPath();c.moveTo(w*.64,h);c.lineTo(w*.64,h*.61);c.lineTo(w*.8,h*.5);c.lineTo(w*.95,h*.64);c.moveTo(w*.77,h*.52);c.lineTo(w*.77,h*.88);c.stroke();
  mist(c,w,h,r,'#d9b488',32);
}
function cosmos(c,w,h,r){
  fillGradient(c,w,h,[[0,'#142c48'],[.25,'#414f77'],[.5,'#9f90a3'],[.74,'#706f8b'],[1,'#203e55']]);glow(c,w*.61,h*.32,w*.3,'#99cfd7',.42);glow(c,w*.21,h*.52,w*.32,'#e8a8b7',.29);
  for(let i=0;i<250;i++){c.globalAlpha=.15+r()*.6;c.fillStyle='#f7efd8';const size=r()*1.7+.5;c.fillRect(r()*w,r()*h*.68,size,size);}c.globalAlpha=1;
  const x=w*.61,y=h*.3,radius=Math.min(w,h)*.145;const planet=c.createRadialGradient(x-radius*.4,y-radius*.45,1,x,y,radius);planet.addColorStop(0,'#e1e5d0');planet.addColorStop(.6,'#adcfd0');planet.addColorStop(1,'#496d8b');c.fillStyle=planet;c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fill();
  c.save();c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.clip();for(let i=0;i<55;i++){c.strokeStyle=i%2?'#eff0d324':'#647e9b28';c.lineWidth=2+r()*5;c.beginPath();c.moveTo(x-radius,y-radius+r()*radius*2);c.bezierCurveTo(x,y+radius*.1,x+radius*.2,y-radius*.2,x+radius,y+radius*.6);c.stroke();}c.restore();
  c.save();c.translate(x,y);c.rotate(-.35);c.strokeStyle='#c5d7d78c';c.lineWidth=2;c.beginPath();c.ellipse(0,0,radius*1.8,radius*.34,0,0,Math.PI);c.stroke();c.restore();
  ridge(c,w,h,r,.76,.38,'#756f86',2);ridge(c,w,h,r,.84,.43,'#455a74',7);ridge(c,w,h,r,1.05,.42,'#2d485c',9);
  c.fillStyle='#7799a240';c.beginPath();c.moveTo(w*.52,h*.72);c.lineTo(w*.8,h);c.lineTo(w*.2,h);c.closePath();c.fill();
  for(let i=0;i<100;i++){c.fillStyle='#c0c4d026';c.fillRect(w*(.35+r()*.34),h*(.79+r()*.21),w*(.01+r()*.065),1);}
  mist(c,w,h,r,'#d1bdd1',17);
}
function city(c,w,h,r){
  fillGradient(c,w,h,[[0,'#1b344b'],[.29,'#416074'],[.59,'#647487'],[.78,'#344955'],[1,'#142f35']]);glow(c,w*.53,h*.65,w*.3,'#c997b3',.4);
  for(let layer=0;layer<3;layer++){for(let i=0;i<30;i++){let x=r()*w,bw=w*(.025+r()*.075),height=h*(.15+r()*.45),y=h*.78-height;c.fillStyle=['#496779','#334f5d','#223c46'][layer];if(layer===2&&x>w*.4&&x<w*.68)continue;c.fillRect(x,y,bw,h*.85-y);if(r()>.65)c.fillRect(x+bw*.48,y-h*.08,w*.001,h*.08);for(let yy=y+9;yy<h*.81;yy+=12)for(let xx=x+6;xx<x+bw-3;xx+=9){c.fillStyle=r()>.8?'#e9d3a179':r()>.6?'#91c0c14a':'#132e3b4a';c.fillRect(xx,yy,2,4);}}}
  for(let i=0;i<20;i++){let x=r()*w,y=h*(.36+r()*.38);if(x>w*.4&&x<w*.68)continue;let col=i%2?'#df8ba4':'#64c0c3';c.fillStyle=col;c.globalAlpha=.6;c.fillRect(x,y,w*.012,h*.11);glow(c,x,y+h*.06,w*.038,col,.4);c.globalAlpha=1;}
  c.fillStyle='#263943';c.beginPath();c.moveTo(w*.48,h*.7);c.lineTo(w*.59,h*.7);c.lineTo(w,h);c.lineTo(0,h);c.fill();
  for(let i=0;i<600;i++){const y=h*(.76+r()*.24),x=r()*w;c.fillStyle=i%3?'#97c9c326':'#e6a7c138';c.fillRect(x,y,(y/h-.7)*w*(.015+r()*.035),1+r()*2);}
  for(let i=0;i<8;i++){let x=w*(i/8+.03),y=h*(.83+r()*.15);glow(c,x,y,w*.07,i%2?'#d988b1':'#79ccd1',.2);}
  c.strokeStyle='#d9d0ab';c.lineWidth=2;for(const x of [.36,.7]){c.beginPath();c.moveTo(w*x,h*.96);c.lineTo(w*x,h*.63);c.lineTo(w*(x+.025),h*.62);c.stroke();glow(c,w*(x+.025),h*.62,w*.025,'#f8db9e',.9);}
  mist(c,w,h,r,'#94adbd',16);
}

export function prepareArtwork(world, width=1400, height=880) {
  const r=random(23+WORLDS.findIndex(item=>item.id===world)*312);
  const base=surface(width,height),c=base.getContext('2d');
  ({forest,storm,cosmos,city})[world](c,width,height,r);texture(c,width,height,r);
  const front=surface(width,height),f=front.getContext('2d');
  if(world==='forest'){
    for(let i=0;i<30;i++){const side=i%2,x=side?width*(.8+r()*.24):width*(r()*.22-.03),y=height*(.9+r()*.2),size=height*(.34+r()*.54);pine(f,x,y,size,i%3?'#153f37':'#204f42',r);}
    for(let i=0;i<85;i++){let x=r()*width;if(x>width*.24&&x<width*.8)continue;f.fillStyle=i%2?'#254e3c':'#193e32';f.beginPath();f.ellipse(x,height*(.94+r()*.08),width*(.013+r()*.025),height*(.015+r()*.026),r(),0,Math.PI*2);f.fill();}
  } else {ridge(f,width,height,r,1.17,.3,world==='cosmos'?'#1b364b':world==='storm'?'#1e302b':'#152c31',5);}
  return {base,front};
}

export async function prepareAllArtwork(onProgress,width=1400,height=880) {
  const art={};
  for(let i=0;i<WORLDS.length;i++){
    const world=WORLDS[i];art[world.id]=prepareArtwork(world.id,width,height);onProgress?.(i+1);
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  return art;
}

export function thumbnail(art) {
  const canvas=surface(500,210),c=canvas.getContext('2d');c.drawImage(art.base,0,0,500,210);c.drawImage(art.front,0,0,500,210);return canvas.toDataURL('image/png');
}
