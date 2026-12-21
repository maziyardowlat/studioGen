// Beethoven, Ode to Joy, opening eight bars in C. Strings counted from high E.
const positions = { C:[60,2,1], D:[62,2,3], E:[64,1,0], F:[65,1,1], G:[67,1,3] };
export const bars = ['EEFG','GFED','CCDE','EDD','EEFG','GFED','CCDE','DCC'];
export const melody = bars.flatMap((bar, i) => [...bar].map((name, j) => {
  const [midi, string, fret] = positions[name];
  return { name:name+'4', midi, string, fret, bar:i+1, beats:bar.length===3 ? [1.5,.5,2][j] : 1 };
}));

// Corners in order: thin string nut to third wire, then thick string back to nut.
export function neckPoint([a,b,c,d], string, fret) {
  const u = (1 - 2 ** (-fret/12)) / (1 - 2 ** (-3/12));
  const v = (string-1)/5;
  return a.map((x,i) => (1-v)*(x+(b[i]-x)*u) + v*(d[i]+(c[i]-d[i])*u));
}

export function validNeck(points) {
  const turns = points.map(([x,y],i) => {
    const [bx,by] = points[(i+1)%4], [cx,cy] = points[(i+2)%4];
    return (bx-x)*(cy-y)-(by-y)*(cx-x);
  });
  return turns.every(t=>t>400) || turns.every(t=>t< -400);
}

// Require a stable pitch. A sustained note cannot satisfy two targets.
export function noteGate() {
  let previous, candidate, since, quiet;
  return (hz, time) => {
    if (!hz) {
      candidate = undefined;
      quiet ??= time;
      if (time-quiet >= 65) previous = undefined;
      return;
    }
    quiet = undefined;
    const value = 69+12*Math.log2(hz/440);
    const midi = Math.round(value);
    if (Math.abs(value-midi) > .42) { candidate = undefined; return; }
    if (candidate !== midi) { candidate = midi; since = time; return; }
    if (time-since < 85 || previous === midi) return;
    previous = midi;
    return midi;
  };
}
