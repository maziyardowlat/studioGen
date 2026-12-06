// Draws a Julia set on the graphics card and hands the result to the 2D painting.
// The numbers (which set, how far in, how folded) come from JuliaState in fractals.js.
import { PAPER } from '../src/brush.js';

const VERTEX = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size, c;
uniform float zoom, fold, turn, glow, hue;
uniform vec3 colors[5];
vec3 ramp(float t) {
  // Runs up the palette and back down, so the bands never jump.
  t = abs(fract(t) * 2. - 1.) * 4.;
  vec3 a = colors[0];
  a = mix(a, colors[1], clamp(t, 0., 1.));
  a = mix(a, colors[2], clamp(t - 1., 0., 1.));
  a = mix(a, colors[3], clamp(t - 2., 0., 1.));
  return mix(a, colors[4], clamp(t - 3., 0., 1.));
}
void main() {
  vec2 z = (gl_FragCoord.xy - size * .5) / size.y * 2. * zoom;
  z = vec2(z.x * cos(turn) - z.y * sin(turn), z.x * sin(turn) + z.y * cos(turn));
  // Grit mirrors the picture into four along hard creases and cracks it into a mosaic of shards.
  z = mix(z, abs(z) - vec2(.25, .12), fold);
  vec2 cell = floor(z * 9.);
  z += fold * .04 * (vec2(fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), fract(sin(dot(cell, vec2(39.346, 11.135))) * 24634.63)) - .5);
  float steps = 0., escaped = 0.;
  for (int i = 0; i < 140; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + c;
    if (dot(z, z) > 64.) { escaped = 1.; break; }
    steps += 1.;
  }
  // Smooth the step count so the colour bands blend instead of terracing.
  float smoothSteps = steps + 1. - log2(max(1., log2(dot(z, z)) * .5));
  // A gritty tone also loses the smooth blend, leaving hard terraces of colour.
  smoothSteps = mix(smoothSteps, floor(smoothSteps), fold * .85);
  // Some sets are only scattered dust, where every point escapes early. The floor keeps those from going dark.
  float edge = pow(clamp(smoothSteps / 18., 0., 1.), .7);
  vec3 outside = ramp(smoothSteps * .028 + hue * .5) * (.2 + edge * (.9 + glow * .55));
  vec3 inside = colors[0] * (.1 + glow * .22);
  gl_FragColor = vec4(mix(inside, outside, escaped), 1.);
}`;

export class JuliaView {
  constructor(width = 1152, height = Math.round(1152 * PAPER.height / PAPER.width)) {
    this.canvas = document.createElement('canvas'); this.canvas.width = width; this.canvas.height = height;
    this.ready = false; this.uniforms = {};
    const gl = this.canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) return;
    const shader = (type, source) => { const made = gl.createShader(type); gl.shaderSource(made, source); gl.compileShader(made); return gl.getShaderParameter(made, gl.COMPILE_STATUS) ? made : null; };
    const vertex = shader(gl.VERTEX_SHADER, VERTEX), fragment = shader(gl.FRAGMENT_SHADER, FRAGMENT), program = gl.createProgram();
    if (!vertex || !fragment) return;
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['size', 'c', 'zoom', 'fold', 'turn', 'glow', 'hue', 'colors']) this.uniforms[name] = gl.getUniformLocation(program, name);
    this.gl = gl; this.ready = true;
  }
  // `state` needs c, zoom, fold, turn, glow and hue. Returns false when there is no WebGL.
  draw(c, state, palette) {
    if (!this.ready) return false;
    const gl = this.gl, u = this.uniforms;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.size, this.canvas.width, this.canvas.height); gl.uniform2f(u.c, state.c[0], state.c[1]);
    gl.uniform1f(u.zoom, state.zoom); gl.uniform1f(u.fold, state.fold); gl.uniform1f(u.turn, state.turn); gl.uniform1f(u.glow, state.glow); gl.uniform1f(u.hue, state.hue);
    gl.uniform3fv(u.colors, new Float32Array(palette.colors.flat().map(value => value / 255)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(this.canvas, 0, 0, PAPER.width, PAPER.height);
    return true;
  }
}
