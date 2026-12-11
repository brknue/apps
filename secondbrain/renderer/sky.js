'use strict';
// The space behind the notes, drawn on the GPU (WebGL): a black hole whose gravity bends each
// light ray (so the accretion disk shows above and below the hole, with a photon ring and a
// brighter side where the disk spins towards you), in front of a smoky nebula and stars.
// Rendered at reduced resolution and scaled up; the scale drops by itself if frames get slow.
window.Sky = (function () {
  const FRAG = `
precision highp float;
uniform vec2 res; uniform float time;
uniform vec3 camPos, camF, camR, camU; uniform float focal;
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*noise(p); p = p*2.03 + 17.0; a *= 0.5; } return s; }
vec3 sky(vec3 d){
  // smoke: grey with a little warmth, thick in a band like the pictures
  float n = fbm(d*2.2 + vec3(0.0, 0.0, time*0.003));
  float bb = d.y*1.6 + 0.25*d.x; float band = exp(-bb*bb);     // x*x: pow() of a negative number is undefined on GPUs
  float smoke = smoothstep(0.42, 0.95, n) * (0.35 + 0.65*band);
  vec3 col = smoke * mix(vec3(0.20,0.20,0.22), vec3(0.32,0.28,0.24), fbm(d*5.0+3.0)) * 0.9;
  // stars: one possible star per cell, a few bright ones
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 160.0 : 420.0;
    vec3 c = d*sc, id = floor(c);
    float h = hash(id + float(k)*31.0);
    if (h > (k == 0 ? 0.985 : 0.96)) {
      vec3 o = vec3(hash(id+1.3), hash(id+2.7), hash(id+5.1)) - 0.5;
      float dist = length(fract(c) - 0.5 - o*0.6);
      float b = (k == 0 ? 1.4 : 0.5) * pow(hash(id+9.0), 3.0) + 0.08;
      col += b * smoothstep(0.32, 0.0, dist) * mix(vec3(1.0,0.92,0.85), vec3(0.85,0.9,1.0), hash(id+4.0));
    }
  }
  return col;
}
vec3 disk(vec3 p, vec3 rd, float r){
  float ang = atan(p.z, p.x);
  float t = clamp((r - 2.6) / 4.4, 0.0, 1.0);
  // streaks that follow the orbit; inner gas turns faster. cos/sin of the angle: no seam at the wrap
  float a2 = ang + time*2.2/(r*sqrt(r));
  float swirl = fbm(vec3(cos(a2)*2.2, sin(a2)*2.2, r*4.5));
  float dens = (1.0 - t)*(1.0 - t) * (0.3 + 1.2*swirl) * smoothstep(2.6, 3.0, r);
  vec3 hot = mix(vec3(1.0,0.97,0.88), vec3(1.0,0.55,0.18), pow(t, 0.7));
  vec3 vel = normalize(vec3(-p.z, 0.0, p.x));          // the disk turns counter-clockwise
  float dop = 1.0 + 1.5 * dot(vel, -rd) * sqrt(0.5 / r);
  return hot * dens * pow(max(dop, 0.15), 3.0) * 1.7;
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / res.y;
  vec3 rd = normalize(camF*focal + camR*uv.x + camU*uv.y);
  vec3 p = camPos, v = rd;
  vec3 h = cross(p, v); float h2 = dot(h, h);
  vec3 col = vec3(0.0); float alpha = 0.0; bool hole = false;
  for (int i = 0; i < 110; i++) {
    float r = length(p);
    if (r < 1.0) { hole = true; break; }
    if (r > 70.0) break;
    float dt = clamp(0.09*r, 0.05, 2.5);
    vec3 acc = -1.5 * h2 * p / pow(r, 5.0);                // light bending around the hole
    vec3 np = p + v*dt; v += acc*dt; v = normalize(v);
    if (p.y * np.y < 0.0) {                                 // crossed the disk plane
      vec3 q = mix(p, np, p.y / (p.y - np.y)); float rq = length(q);
      if (rq > 2.6 && rq < 7.0) { vec3 e = disk(q, v, rq); float a = clamp(length(e)*0.32, 0.0, 1.0);
        col += (1.0 - alpha) * e; alpha += (1.0 - alpha) * a; }
    }
    float pr = (r - 1.55)*6.0; col += (1.0 - alpha) * vec3(1.0,0.75,0.45) * 0.012 * exp(-pr*pr); // photon ring glow
    p = np;
    if (alpha > 0.98) break;
  }
  if (!hole) col += (1.0 - alpha) * sky(normalize(v));
  col = 1.0 - exp(-col * 1.5);                            // soft tone mapping
  gl_FragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`;
  const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';

  let gl, prog, loc = {}, canvas, scale = 0.6, times = [], last = 0, ok = false;

  function init(c) {
    canvas = c;
    gl = c.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['res', 'time', 'camPos', 'camF', 'camR', 'camU', 'focal']) loc[n] = gl.getUniformLocation(prog, n);
    // big or sharp screens start a little lower
    scale = (innerWidth * (devicePixelRatio || 1) > 2200) ? 0.45 : 0.6;
    ok = true; return true;
  }

  // cam: { pos, f, r, u, focal }
  function draw(t, cam) {
    if (!ok) return;
    const w = Math.max(160, Math.round(innerWidth * scale)), h = Math.max(100, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(loc.res, w, h); gl.uniform1f(loc.time, t / 1000);
    gl.uniform3fv(loc.camPos, cam.pos); gl.uniform3fv(loc.camF, cam.f); gl.uniform3fv(loc.camR, cam.r); gl.uniform3fv(loc.camU, cam.u);
    gl.uniform1f(loc.focal, cam.focal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // keep it smooth: below ~50 fps the sky renders smaller, at a steady 60 it may grow back a little
    if (last) times.push(t - last); last = t;
    if (times.length >= 60) {
      const avg = times.reduce((s, x) => s + x, 0) / times.length; times = [];
      if (avg > 20 && scale > 0.3) scale *= 0.85;
      else if (avg < 17.5 && scale < 0.7) scale *= 1.05;
    }
  }
  return { init, draw, scale: () => scale };
})();
