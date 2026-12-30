export const layers=[
  ['Keys','#be9aff','M2 13 Q8 1 14 13 T26 13 M2 18 Q8 6 14 18 T26 18'],
  ['Bass','#50e6cf','M1 14 Q7 4 14 14 T27 14'],
  ['Guitar','#ffc16a','M1 19 L8 11 L12 15 L21 5 L27 10'],
  ['Drums','#ff808b','M4 10v6 M10 5v16 M16 8v10 M22 3v20'],
  ['Vocals','#88cfff','M2 14 Q5 1 9 14 T16 14 T24 14'],
  ['Other','#f699db','M2 13 L8 6 L14 13 L20 6 L26 13 M2 19 L8 12 L14 19 L20 12 L26 19']
];

export function stage(canvas){
  const c=canvas.getContext('2d');
  const dust=Array.from({length:850},()=>[Math.random(),Math.random(),Math.random()]);
  return function draw(time,levels,quiet){
    const scale=Math.min(devicePixelRatio,2);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    }
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    const t=quiet?0:time, sin=Math.sin;
    c.fillStyle='#c5ceff';
    for(const [x,y,z] of dust){
      c.globalAlpha=z*.58;
      c.fillRect(x*w,y*h,z*1.8,z*1.8);
    }
    for(let i=0;i<levels.length;i++){
      const level=levels[i];
      if(level<0)continue;
      const color=layers[i][1], power=quiet?.35:level;
      c.strokeStyle=c.fillStyle=color;
      const flare=c.createRadialGradient(w*[.22,.42,.79,.6,.53,.89][i],h*.61,0,w*[.22,.42,.79,.6,.53,.89][i],h*.61,w*.38);
      flare.addColorStop(0,color);flare.addColorStop(1,'transparent');
      c.globalAlpha=.055+.09*power;c.fillStyle=flare;c.fillRect(0,0,w,h);c.fillStyle=color;
      if(i===3){
        for(let j=0;j<99;j++){
          const x=j/98, size=(.018+.068*power)*(.55+.45*sin(j*45+t*3))*(.6+.4*sin(x*19));
          c.globalAlpha=.45+power*.45;
          c.fillRect(x*w,h*(.77-size),2,h*size);
          c.fillRect(x*w,h*(.76-size),2,2);
        }
        continue;
      }
      function wave(x,s){
        const phase=t*.56;
        if(i===4)return .49+(.04+.045*power)*sin(13*x+phase*2+s*.67)+.02*sin(26*x+phase);
        if(i===5)return .71+(.035+.032*power)*sin(16*x-phase+s*.83)+.012*sin(28*x+s);
        if(i===0)return .56+(.112+.052*power)*sin(8*x+phase-2.55+s*.83)+.045*sin(x*17-phase+s*1.7);
        if(i===1)return .66+(.078+.048*power)*sin(7*x-phase+1+s)+.029*sin(x*13+phase+s*1.8);
        return .55+(.087+.05*power)*sin(x*10-phase-1.55+s*.42)+.032*sin(19*x+phase+s);
      }
      for(let j=0;j<33;j++){
        const s=j/32;
        c.beginPath();
        for(let px=0;px<=w+4;px+=4)c.lineTo(px,h*wave(px/w,s));
        c.globalAlpha=(j===0?.94:.12+.19*(1-s))*(.55+.45*power);
        c.lineWidth=j===0?2:.8;c.stroke();
      }
      for(const [x,y,z] of dust){
        c.globalAlpha=z*(.4+.6*power);
        c.fillRect(x*w,h*(wave(x,0)+(y-.5)*z*z*.17),z*2,z*2);
      }
    }
    c.globalAlpha=1;
  };
}
