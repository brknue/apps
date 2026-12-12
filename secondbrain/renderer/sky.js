'use strict';
// The space behind the notes, drawn on the GPU (WebGL): a black hole whose gravity bends each
// light ray (so the accretion disk shows above and below the hole, with a photon ring, a glow
// above and below the disk, temperature colours and a brighter side where the disk spins towards
// you), in front of a coloured nebula with dust lanes, a Milky Way band and twinkling stars.
// Rendered at reduced resolution and scaled up; the scale drops by itself if frames get slow.
window.Sky = (function () {
  const FRAG = `
precision highp float;
uniform vec2 res; uniform float time;
uniform vec3 camPos, camF, camR, camU; uniform float focal;
const float RIN = 2.6, ROUT = 9.0;                      // disk from just inside the last stable orbit (3) outwards
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*noise(p); p = p*2.03 + 17.0; a *= 0.5; } return s; }
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*noise(p); p = p*2.1 + 9.0; a *= 0.5; } return s; }
// gas colour by temperature: 0 = hottest (blue-white, inner edge) .. 1 = coolest (deep red, outer edge)
vec3 heat(float t){
  t = clamp(t, 0.0, 1.0);
  if (t < 0.18) return mix(vec3(0.78,0.86,1.0), vec3(1.0,0.95,0.84), t/0.18);
  if (t < 0.5) return mix(vec3(1.0,0.95,0.84), vec3(1.0,0.62,0.25), (t-0.18)/0.32);
  return mix(vec3(1.0,0.62,0.25), vec3(0.62,0.14,0.05), (t-0.5)/0.5);
}
vec3 nebula(vec3 d){
  float bb = d.y*1.5 + 0.3*d.x + 0.12*d.z; float band = exp(-bb*bb*1.4);   // the galaxy's plane
  float n1 = fbm(d*1.7 + vec3(0.0, 0.0, time*0.002));
  float n2 = fbm(d*3.3 + vec3(5.2, 1.3, -time*0.003));
  vec3 c = mix(vec3(0.03,0.05,0.13), vec3(0.20,0.07,0.27), smoothstep(0.35, 0.8, n1));   // deep blue -> violet
  c = mix(c, vec3(0.03,0.19,0.23), smoothstep(0.55, 0.9, n2)*0.75);                     // teal veils
  c += vec3(0.42,0.19,0.10) * smoothstep(0.55, 1.0, n1*n2*1.9) * band;                 // warm glowing gas
  c *= smoothstep(0.28, 0.95, n1) * (0.3 + 0.9*band);
  float dust = smoothstep(0.45, 0.72, fbm(d*6.0 + 11.0)) * band;                       // dark dust lanes
  c *= 1.0 - 0.75*dust;
  c += vec3(0.10,0.09,0.12) * band * (0.35 + 0.65*fbm3(d*9.0)) * (1.0 - 0.6*dust);    // unresolved stars of the band
  return c * 0.9;
}
vec3 stars(vec3 d){
  float bb = d.y*1.5 + 0.3*d.x + 0.12*d.z; float band = exp(-bb*bb*1.4);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float sc = k == 0 ? 110.0 : (k == 1 ? 280.0 : 640.0);
    float th = k == 0 ? 0.988 : (k == 1 ? 0.968 : 0.955 - 0.06*band);                  // more faint stars in the band
    vec3 c = d*sc, id = floor(c);
    float h = hash(id + float(k)*31.0);
    if (h > th) {
      vec3 o = vec3(hash(id+1.3), hash(id+2.7), hash(id+5.1)) - 0.5;
      float dist = length(fract(c) - 0.5 - o*0.5);         // offset + radius stay inside the cell: round stars
      float b = (k == 0 ? 1.8 : (k == 1 ? 0.7 : 0.35)) * pow(hash(id+9.0), 3.0) + 0.06;
      if (k == 0) b *= 0.8 + 0.2*sin(time*1.7 + h*70.0);                                   // bright ones twinkle
      float tc = hash(id+4.0);
      vec3 tint = tc < 0.3 ? vec3(0.72,0.82,1.0) : (tc < 0.75 ? vec3(1.0,0.97,0.92) : vec3(1.0,0.78,0.55));
      col += b * (smoothstep(0.12, 0.0, dist) + 0.35*smoothstep(0.24, 0.0, dist)) * tint;  // sharp core + soft edge
    }
  }
  return col;
}
vec3 disk(vec3 p, vec3 rd, float r){
  float t = clamp((r - RIN) / (ROUT - RIN), 0.0, 1.0);
  float a2 = atan(p.z, p.x) + time*1.8/(r*sqrt(r));      // inner gas orbits faster
  vec2 cs = vec2(cos(a2), sin(a2));                       // cos/sin of the angle: no seam at the wrap
  float swirl = fbm(vec3(cs*2.4, r*3.2));
  float fine = fbm3(vec3(cs*7.0, r*15.0 + swirl*2.0));    // thin streaks along the orbit
  float rings = 0.72 + 0.28*sin(r*8.0 + swirl*7.0);
  float dens = (1.0 - t)*(1.0 - t)*(1.4 - t) * (0.2 + 1.35*swirl) * (0.55 + 0.9*fine) * rings;
  dens *= smoothstep(RIN, RIN + 0.4, r) * (1.0 - smoothstep(ROUT - 2.0, ROUT, r));
  vec3 vel = vec3(-p.z, 0.0, p.x) / r;                    // counter-clockwise orbit
  float beta = sqrt(0.5 / r);                             // orbital speed as a part of light speed
  float g = sqrt(max(0.05, 1.0 - 1.0/r)) * (1.0 + 1.3*beta*dot(vel, -rd));   // gravity redshift x Doppler
  vec3 c = heat(0.2 + t*0.85 - (g - 1.0)*0.45);                  // the side coming at you looks hotter
  return c * dens * pow(max(g, 0.12), 3.0) * 0.8;
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / res.y;
  vec3 rd = normalize(camF*focal + camR*uv.x + camU*uv.y);
  vec3 p = camPos, v = rd;
  vec3 h = cross(p, v); float h2 = dot(h, h);
  vec3 col = vec3(0.0); float alpha = 0.0, rmin = 1e3; bool hole = false;
  for (int i = 0; i < 170; i++) {
    float r = length(p);
    rmin = min(rmin, r);
    if (r < 1.0) { hole = true; break; }
    if (r > 80.0) break;
    float dt = clamp(0.065*r, 0.03, 2.5);
    vec3 acc = -1.5 * h2 * p / (r*r*r*r*r);              // light bending around the hole
    vec3 np = p + v*dt; v = normalize(v + acc*dt);
    if (p.y * np.y < 0.0) {                               // crossed the disk plane
      vec3 q = mix(p, np, p.y / (p.y - np.y)); float rq = length(q);
      if (rq > RIN && rq < ROUT) { vec3 e = disk(q, v, rq); float a = clamp(length(e)*0.55, 0.0, 1.0);
        col += (1.0 - alpha) * e; alpha += (1.0 - alpha) * a; }
    }
    float rr = length(np.xz);                             // glow of hot gas just above and below the disk
    if (rr > RIN && rr < ROUT) {
      float tg = (rr - RIN) / (ROUT - RIN);
      col += (1.0 - alpha) * heat(tg + 0.15) * exp(-abs(np.y)*3.5) * (1.0 - tg)*(1.0 - tg) * 0.012 * dt;
    }
    p = np;
    if (alpha > 0.98) break;
  }
  if (!hole) {
    vec3 d = normalize(v);
    // stars use a bit less of the bending: real lensing this close stretches them into scratches;
    // near the hole (big bends) they still follow the light exactly
    vec3 ds = normalize(d + rd*2.5*max(dot(d, rd), 0.0));
    col += (1.0 - alpha) * (nebula(d) + stars(ds));
    float pr = (rmin - 1.52) * 16.0, pg = (rmin - 1.62) * 4.0;   // photon ring: light that circled the hole
    col += (1.0 - alpha) * (vec3(1.0,0.86,0.66) * 0.9 * exp(-pr*pr) + vec3(1.0,0.6,0.3) * 0.12 * exp(-pg*pg));
  }
  col = (col*(2.51*col + 0.03)) / (col*(2.43*col + 0.59) + 0.14);  // filmic tone mapping
  col *= 1.0 - 0.28*dot(uv, uv);                                     // vignette
  col += (hash(vec3(gl_FragCoord.xy, time)) - 0.5) / 255.0;          // dither: no colour banding
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
  const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';

  let gl, prog, loc = {}, canvas, scale = 0.7, times = [], last = 0, ok = false;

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
    scale = (innerWidth * (devicePixelRatio || 1) > 2200) ? 0.55 : 0.7;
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
      else if (avg < 17.5 && scale < 0.9) scale *= 1.05;
    }
  }
  return { init, draw, scale: () => scale };
})();
