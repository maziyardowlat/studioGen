import { clamp } from './engine.js';
import { prepareArtwork } from './artwork.js';

const colors={forest:'#f7edbc',storm:'#ffbc77',cosmos:'#b6e5e4',city:'#f5b4d3'};
export class Renderer {
  constructor(canvas,artwork,portraitArtwork=null) {
    this.canvas=canvas;this.context=canvas.getContext('2d',{alpha:false});this.artwork=artwork;
    this.portraitArtwork=portraitArtwork;this.time=0;this.motionTime=0;this.frames=0;this.fps=0;this.fpsTime=0;
    this.particles=Array.from({length:115},(_,i)=>({x:(Math.sin(i*127.1)*43758.5453)%1,y:(Math.sin(i*311.7)*94638.5123)%1,size:1+(i%4)*.4,speed:.2+(i%9)/10})).map(p=>({...p,x:Math.abs(p.x),y:Math.abs(p.y)}));
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas);this.resize();
  }
  resize() {const rect=this.canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.6);this.canvas.width=Math.max(1,Math.round(rect.width*dpr));this.canvas.height=Math.max(1,Math.round(rect.height*dpr));}
  preparePortrait() {if(!this.portraitArtwork){this.portraitArtwork={};for(const world of Object.keys(this.artwork))this.portraitArtwork[world]=prepareArtwork(world,900,1600);}}
  render(state,dt,recordCanvas=null) {
    this.currentState=state;this.time+=dt;this.motionTime+=dt*(.3+state.level*1.5)*state.presence;this.fpsTime+=dt;this.frames++;
    if(this.fpsTime>=1){this.fps=Math.round(this.frames/this.fpsTime);this.fpsTime=0;this.frames=0;}
    this.draw(this.context,this.canvas.width,this.canvas.height,state,this.artwork);
    if(recordCanvas)this.draw(recordCanvas.getContext('2d',{alpha:false}),recordCanvas.width,recordCanvas.height,state,recordCanvas.height>recordCanvas.width?this.portraitArtwork:this.artwork);
  }
  draw(c,w,h,s,art){
    c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';
    this.drawWorld(c,w,h,s,s.world,art[s.world]);
    if(s.nextWorld){c.globalAlpha=s.transition*s.transition*(3-2*s.transition);this.drawWorld(c,w,h,s,s.nextWorld,art[s.nextWorld]);}
    c.globalAlpha=1;
    const vignette=c.createRadialGradient(w*.55,h*.45,h*.12,w*.5,h*.5,Math.max(w,h)*.7);vignette.addColorStop(0,'#061c1800');vignette.addColorStop(1,'#05151188');c.fillStyle=vignette;c.fillRect(0,0,w,h);
    c.fillStyle=`rgba(4,10,12,${clamp(1-s.presence,0,.985)*.97})`;c.fillRect(0,0,w,h);c.restore();
  }
  drawWorld(c,w,h,s,world,art) {
    const alpha=c.globalAlpha,t=this.motionTime,energy=s.level,life=s.presence;
    const scale=Math.max(w/art.base.width,h/art.base.height)*1.035;
    const dw=art.base.width*scale,dh=art.base.height*scale;
    const px=Math.sin(t*.055)*w*.003+Math.sin(t*.2)*energy*2+(art.reframed?(.5-art.focalX)*dw:0),py=Math.cos(t*.06)*h*.002;
    c.drawImage(art.base,(w-dw)/2+px,(h-dh)/2+py,dw,dh);
    c.save();c.globalCompositeOperation='screen';
    const light=c.createRadialGradient(w*.57,h*.37,0,w*.57,h*.37,w*.45);light.addColorStop(0,colors[world]+Math.round((.04+energy*.11+s.onset*.055)*255).toString(16).padStart(2,'0'));light.addColorStop(1,colors[world]+'00');c.fillStyle=light;c.fillRect(0,0,w,h);
    if(world==='cosmos')this.aurora(c,w,h,s,alpha);
    for(let i=0;i<this.particles.length;i++){
      const p=this.particles[i],speed=.008;
      const x=((p.x+Math.sin(t*.13+p.y*10)*.016+p.speed*t*speed*.25)%1+1)%1*w;
      let y;
      if(world==='city'){
        y=((p.y+t*.095*p.speed)%1)*h;
        c.globalAlpha=alpha*(.06+energy*.2);c.strokeStyle=i%3?'#b6d6dc':'#e9a6c4';c.lineWidth=.6;c.beginPath();c.moveTo(x,y);c.lineTo(x-3,h*.018+y);c.stroke();
      }else{
        y=((p.y-t*speed*p.speed)%1+1)%1*h;
        const pulse=.5+Math.sin(t*.55+i)*.5;
        c.globalAlpha=alpha*(.15+energy*.5)*pulse*life;c.fillStyle=colors[world];c.beginPath();c.arc(x,y,p.size*(world==='storm'?.75:1)*Math.max(.6,w/1200),0,Math.PI*2);c.fill();
        if(i%13===0){c.globalAlpha*=.3;c.beginPath();c.arc(x,y,p.size*3,0,Math.PI*2);c.fill();}
      }
    }
    if(world==='storm'&&s.onset>.65&&s.intensity>.45){c.globalAlpha=alpha*(s.onset-.65)*.2;c.fillStyle='#c5dce7';c.fillRect(0,0,w,h);c.strokeStyle='#e3e9cb';c.lineWidth=1.5;c.beginPath();c.moveTo(w*.66,h*.09);c.lineTo(w*.62,h*.27);c.lineTo(w*.65,h*.25);c.lineTo(w*.59,h*.46);c.stroke();}
    c.restore();c.globalAlpha=alpha;
    c.drawImage(art.front,(w-dw)/2+px+(Math.sin(t*.055)*w*.003),(h-dh)/2+py*1.6,dw,dh);
    if(world==='forest')this.birds(c,w,h,life,alpha);
  }
  birds(c,w,h,life,alpha){const t=this.motionTime;c.save();c.globalAlpha=alpha*.45*life;c.strokeStyle='#244e49';c.lineWidth=.9;for(let i=0;i<4;i++){const x=((.2+i*.05+t*.006*life)%1)*w,y=h*(.27+Math.sin(t*.13+i)*.018+i*.02),flap=Math.sin(t*2.6+i)*h*.004;c.beginPath();c.moveTo(x-4,y-flap);c.quadraticCurveTo(x-1,y-2,x,y);c.quadraticCurveTo(x+1,y-2,x+4,y-flap);c.stroke();}c.restore();}
  aurora(c,w,h,s,alpha){c.save();c.globalAlpha=alpha*(.04+s.level*.11)*s.presence;const g=c.createLinearGradient(0,0,0,h*.6);g.addColorStop(0,'#73d5b9');g.addColorStop(.5,'#bdafd9');g.addColorStop(1,'#83c9df00');c.strokeStyle=g;for(let i=0;i<12;i++){c.lineWidth=h*.01;c.beginPath();for(let x=0;x<=w;x+=w/35){const y=h*(.23+Math.sin(x/w*5+this.motionTime*.1)*.11+i*.012+Math.sin(x/w*11+this.motionTime*.04)*.028);if(x===0)c.moveTo(x,y);else c.lineTo(x,y);}c.stroke();}c.restore();}
}
