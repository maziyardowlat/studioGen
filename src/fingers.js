import { neckPoint } from './lesson.js';

const fingers = ['Index', 'Middle', 'Ring', 'Little'];
const strings = ['high E', 'B', 'G', 'D', 'A', 'low E'];

// Invert the same bilinear map used by the marker, including reversed necks.
function locate(corners, x, y) {
  const [a,b,c,d] = corners;
  let u = .5, v = .5;
  for (let i=0;i<6;i++) {
    const dx = b[0]-a[0]+v*(c[0]-d[0]-b[0]+a[0]);
    const dy = b[1]-a[1]+v*(c[1]-d[1]-b[1]+a[1]);
    const ex = d[0]-a[0]+u*(c[0]-d[0]-b[0]+a[0]);
    const ey = d[1]-a[1]+u*(c[1]-d[1]-b[1]+a[1]);
    const det = dx*ey-dy*ex;
    if (Math.abs(det)<1) return;
    const rx = x-a[0]-u*dx-v*(d[0]-a[0]);
    const ry = y-a[1]-u*dy-v*(d[1]-a[1]);
    u += (rx*ey-ry*ex)/det;
    v += (dx*ry-dy*rx)/det;
  }
  if (!(u>=0 && u<=1 && v>=-.1 && v<=1.1)) return;
  const fret = -12*Math.log2(1-u*(1-2**(-3/12)));
  return { fret:Math.max(1,Math.ceil(fret)), string:1+Math.round(5*v), offset:fret%1 };
}

export function placement(hands, corners, height, target) {
  const tips = [];
  for (const hand of hands) {
    fingers.forEach((name,i)=>{
      const {x,y} = hand[8+4*i];
      const px = (1-x)*1000, py = y*height;
      const pos = locate(corners,px,py);
      if (pos) tips.push({...pos,name,x:px,y:py});
    });
  }
  if (!hands.length) return {tips, message:'Show your fretting hand and fingertips in the camera.'};
  if (!target.fret) {
    const covering = tips.find(t=>t.string===target.string);
    return {tips, message:covering ? `${covering.name} finger near high E. Leave that string open.` : 'Open high E · Let the string ring freely.'};
  }
  const [x,y] = neckPoint(corners,target.string,target.fret-.32);
  const distance = t=>Math.hypot(x-t.x,y-t.y);
  const suggested = target.fret===1 ? 'Index' : 'Ring';
  const match = tips.find(t=>t.fret===target.fret && t.string===target.string);
  if (match) {
    match.onTarget = true;
    const advice = match.offset < .36 ? 'Move closer to the fret wire.' :
      match.name===suggested ? 'On target.' : `Try your ${suggested.toLowerCase()} finger here.`;
    return {tips,message:`${match.name} finger near ${strings[match.string-1]} · fret ${match.fret}. ${advice}`};
  }
  const nearest = tips.sort((a,b)=>distance(a)-distance(b))[0];
  if (!nearest) return {tips,message:`Bring your ${suggested.toLowerCase()} finger to the marker.`};
  return {tips,message:`${nearest.name} near ${strings[nearest.string-1]} · fret ${nearest.fret}. Aim for ${strings[target.string-1]} · fret ${target.fret}.`};
}

export async function loadTracker() {
  const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32';
  const {FilesetResolver,HandLandmarker} = await import(base+'/vision_bundle.mjs');
  const wasm = await FilesetResolver.forVisionTasks(base+'/wasm');
  return HandLandmarker.createFromOptions(wasm,{
    baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},
    runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:.55
  });
}
