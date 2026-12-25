// The paint and the ink. Everything in the valley shares one light, one air and one
// "slab": the slice of space you live in, cut off above by uClipHi and drowned below
// by a sheet of paper at uFloor.
export const VCOM = /* glsl */ `
precision highp float;
uniform float uTime, uWv, uNear; uniform vec2 uRt, uPos, uTilt; uniform vec3 uCam, uWash;   // uRt: which way is right; uPos and uWash: the craft
vec3 rotQ(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 g2t(vec3 p) { return vec3(p.x, p.z, -p.y); }
// Whatever part of a body is under the page is pressed flat against it, in order, so that
// looking down into a cut body you see its inside and not the paper.
#ifdef CUT
uniform float uFloor;
vec3 press(vec3 p) { if (p.y < uFloor) p.y = uFloor + 0.05 + max(p.y - uFloor, -16.0) * 0.003; return p; }
#else
vec3 press(vec3 p) { return p; }
#endif
// In four dimensions the slice you see fans out: straight ahead is your own w, and it runs
// down into winter on the left and up into autumn on the right, whichever way you face.
uniform float uFan;
float wAt(vec2 g) { float x = dot(g - uPos, uRt), k = smoothstep(15.0, 62.0, abs(x)); return clamp(uWv + dot(uTilt, g - uPos) + uFan * sign(x) * k * 7.5, -6.0, 6.0); }
// Trees part between your eye and your own craft. This is how far one that stands at a, of size s,
// is from the line between them; the thresholds say what goes first.
float part(vec3 a, float s, float lo, float hi) {
  vec3 d = uWash - uCam; float t = clamp(dot(a.xz - uCam.xz, d.xz) / max(dot(d.xz, d.xz), 0.01), 0.0, 1.0); vec3 q = uCam + d * t;
  return mix(1.0, smoothstep(lo, hi, distance(q, vec3(a.x, clamp(q.y, a.y + 1.5 * s, a.y + 13.0 * s), a.z))), uNear);
}
float season(vec3 h, float w) { return h.y + ((w < 0.0 ? h.x : h.z) - h.y) * min(1.0, abs(w) / 6.0); }
`;

export const FCOM = /* glsl */ `
precision highp float;
uniform sampler2D uBrush, uShadow;
uniform mat4 uShadowM;
uniform vec3 uCam, uSun, uPaper; uniform vec3 uSeas[15];   // sun, sky, bounce, haze, haze by the sun: winter, summer, autumn of each
uniform float uFan; uniform vec2 uRt, uPos, uTilt;
uniform float uFog, uFogOff, uClipHi, uFloor, uInk, uTime, uWv, uShadowOn, uShadowT, uDpr;
uniform vec4 uLight[4]; uniform vec3 uLightCol[4];
varying vec3 vW;

vec3 uSunCol, uSkyAmb, uBounce, uFogCol, uFogSun; float wHere;
float wAt(vec2 g) { float x = dot(g - uPos, uRt), k = smoothstep(15.0, 62.0, abs(x)); return clamp(uWv + dot(uTilt, g - uPos) + uFan * sign(x) * k * 7.5, -6.0, 6.0); }
void seasons(vec2 g) {
  wHere = wAt(g); float k = smoothstep(0.05, 0.95, abs(wHere) / 6.0); bool c = wHere < 0.0;
  uSunCol = mix(uSeas[1], c ? uSeas[0] : uSeas[2], k); uSkyAmb = mix(uSeas[4], c ? uSeas[3] : uSeas[5], k); uBounce = mix(uSeas[7], c ? uSeas[6] : uSeas[8], k);
  uFogCol = mix(uSeas[10], c ? uSeas[9] : uSeas[11], k); uFogSun = mix(uSeas[13], c ? uSeas[12] : uSeas[14], k);
}
vec3 brush(vec2 p) { return texture2D(uBrush, p).rgb; }
vec3 brushTri(vec3 p, vec3 n, float s) {
  vec3 w = abs(n); w *= w; w *= w; w /= (w.x + w.y + w.z + 1e-5);
  return brush(p.zy * s) * w.x + brush(p.xz * s) * w.y + brush(p.xy * s) * w.z;
}
float shadowAt(vec3 w, vec3 n, vec3 br) {
  if (uShadowOn < 0.5) return 0.0;
  vec3 s = (uShadowM * vec4(w + n * 0.16, 1.0)).xyz * 0.5 + 0.5;
  vec2 e = abs(s.xy - 0.5);
  float edge = 1.0 - smoothstep(0.42, 0.5, max(e.x, e.y));
  if (edge <= 0.0 || s.z >= 1.0) return 0.0;
  vec2 j = (br.rg - 0.5) * uShadowT * 9.0;            // the edge of a shadow is painted, not computed
  float z = s.z - 0.0012, a = 0.0;
  a += step(texture2D(uShadow, s.xy + j).r, z);
  a += step(texture2D(uShadow, s.xy + j + vec2(1.4, 0.6) * uShadowT).r, z);
  a += step(texture2D(uShadow, s.xy + j + vec2(-0.6, 1.4) * uShadowT).r, z);
  a += step(texture2D(uShadow, s.xy + j + vec2(-1.4, -0.6) * uShadowT).r, z);
  a += step(texture2D(uShadow, s.xy + j + vec2(0.6, -1.4) * uShadowT).r, z);
  return a * 0.2 * edge;
}
// Shadows go cool, lights go warm, edges catch fire when you look into the sun, and thin
// things (leaves, grass, canvas) let it through.
vec3 shade(vec3 alb, vec3 N, float ao, float trans, float gloss, vec3 br, float sh) {
  vec3 V = normalize(uCam - vW);
  float nl = dot(N, uSun) + (br.g - 0.5) * 0.7 + (br.r - 0.5) * 0.45;
  float d = (0.6 * smoothstep(-0.14, 0.2, nl) + 0.4 * smoothstep(0.36, 0.74, nl)) * (1.0 - sh);
  vec3 amb = mix(uBounce, uSkyAmb, 0.5 + 0.5 * N.y) * mix(0.42, 1.0, ao);
  vec3 c = alb * (uSunCol * d * mix(0.7, 1.0, ao) + amb);
  float to = max(dot(-V, uSun), 0.0), rim = pow(1.0 - abs(dot(N, V)), 3.0);
  c += uSunCol * mix(vec3(0.6), alb * 1.7, 0.6) * rim * (0.08 + 0.75 * to * to) * (1.0 - 0.7 * sh) * smoothstep(-0.5, 0.4, N.y + 0.3);
  c += alb * uSunCol * vec3(1.08, 0.96, 0.52) * trans * (0.14 + 0.92 * to * to * to) * (1.0 - 0.8 * sh);
  c += uSunCol * gloss * smoothstep(0.86, 0.96, dot(N, normalize(V + uSun)) + (br.r - 0.5) * 0.14) * (1.0 - sh);
  for (int i = 0; i < 4; i++) {
    vec3 L = uLight[i].xyz - vW; float r2 = dot(L, L);
    c += (alb + 0.12) * uLightCol[i] * uLight[i].w / (1.0 + r2 * 0.10) * (0.4 + 0.6 * max(dot(N, L * inversesqrt(r2 + 0.01)), 0.0));
  }
  return c * (0.93 + 0.14 * br.g);
}
// Before it is a painting it is a tinted drawing.
vec3 wash(vec3 c, vec3 br) {
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  vec3 w = uPaper * clamp(c / (l + 0.12) * 0.42 + 0.56, 0.0, 1.06) * (0.70 + 0.36 * smoothstep(0.02, 0.8, l));
  w *= 0.96 + 0.08 * br.g;
  return mix(c, w, uInk);
}
vec3 air(vec3 c, out float dist) {
  vec3 d = vW - uCam; float l = length(d); d /= l; dist = l; l = max(0.0, l - uFogOff);
  float f = (1.0 - exp(-pow(l * uFog, 1.4))) * mix(1.0, 0.5, smoothstep(2.0, 60.0, vW.y));
  vec3 fc = mix(uFogCol, uFogSun, pow(max(dot(d, uSun), 0.0), 5.0));
  return mix(c, mix(fc, uPaper, uInk * 0.85), f);
}
// alpha carries how loosely the brush may treat this pixel: 0 is ink, 1 is far background
vec4 finish(vec3 c, vec3 br, float tight) { float d; c = air(wash(c, br), d); return vec4(c, mix(tight, 0.92, smoothstep(14.0, 120.0, d))); }

float hatch(vec2 p, float sp, float w) { float v = (p.x + p.y) / sp, f = fwidth(v); return (1.0 - smoothstep(w * f, (w + 1.0) * f, abs(fract(v) - 0.5))) * (1.0 - smoothstep(0.35, 0.7, f)); }
// The cut face of a solid, drawn as a section. style: 0 craft, 1 flesh, 2 nucleus, 3 armour, 4 trunk, 5 crown, 6 stone, 7 sponge
vec3 section(float style, vec2 local, vec2 world, float flash, float solid) {
  vec2 px = gl_FragCoord.xy / uDpr;
  vec3 ink = vec3(0.086, 0.078, 0.059), c = uPaper;
  if (style < 0.5) c = vec3(0.985, 0.90, 0.875);
  else if (style < 1.5) c = mix(vec3(0.925, 0.875, 0.905), ink, 0.42 * hatch(px, 4.2, 0.5));
  else if (style < 2.5) c = mix(ink, vec3(0.66, 0.15, 0.11), 0.25);
  else if (style < 3.5) c = mix(vec3(0.86, 0.80, 0.84), ink, 0.62 * max(hatch(px, 3.4, 0.6), hatch(vec2(px.x, -px.y), 3.4, 0.6)));
  else if (style < 4.5) { float r = length(local) * 9.0, f = fwidth(r); c = mix(vec3(0.90, 0.86, 0.78), vec3(0.42, 0.36, 0.28), (1.0 - smoothstep(0.0, 1.5 * f, abs(fract(r) - 0.5))) * 0.75 * (1.0 - smoothstep(0.4, 0.8, f))); }
  else if (style < 5.5) { vec2 q = fract(world * 1.6 + vec2(0.5 * floor(world.y * 1.6), 0.0)) - 0.5; c = mix(vec3(0.935, 0.945, 0.885), vec3(0.42, 0.47, 0.34), 0.6 * (1.0 - smoothstep(0.10, 0.10 + fwidth(world.x) * 1.8, length(q)))); }
  else if (style < 6.5) c = mix(vec3(0.915, 0.905, 0.87), vec3(0.35, 0.33, 0.29), 0.55 * hatch(vec2(px.x * 0.35, px.y), 3.6, 0.5));
  else c = mix(vec3(0.95, 0.88, 0.70), ink, 0.28 * hatch(px, 5.0, 0.5));
  c = mix(c, vec3(0.72, 0.16, 0.11), flash * 0.55);
  return mix(c, style < 0.5 ? vec3(0.659, 0.149, 0.114) : style > 3.5 && style < 6.5 ? vec3(0.55, 0.53, 0.48) : ink, solid);
}
uniform float uSolid, uSlit, uSlitX, uFade, uHalf, uRelic, uAfter; uniform sampler2D uMask;
// Where you have been above the page some paint stays on it, and just after you come down all of it is still in your eyes.
float bare(vec2 g, vec3 b) { float m = texture2D(uMask, g / 112.0 + 0.5).r + (b.g - 0.5) * 0.7 + (b.r - 0.5) * 0.25; return 1.0 - max(uRelic * smoothstep(0.34, 0.62, m), 0.8 * uAfter); }
void slit() { if (abs(gl_FragCoord.x - uSlitX) > uSlit) discard; }
`;

// ================================================================ ground, water
export const LAND_V = VCOM + /* glsl */ `
attribute vec3 aH, aGx, aGy;
varying vec3 vW, vN; varying float vG;
void main() {
  float w = wAt(position.xy); vG = season(aH, w);
  vec3 p = vec3(position.x, max(vG, 0.0), -position.y);
  vW = p; vN = vec3(-season(aGx, w), 1.0, season(aGy, w));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const SKYFN = /* glsl */ `
uniform sampler2D uSkyW, uSkyS, uSkyF; uniform float uSkyYaw, uSkyFan, uSkyW0;       // uSkyYaw: which way you face
vec4 skyTex(vec3 d) {
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0)), a0 = az - uSkyYaw; a0 -= 6.2831853 * floor(a0 / 6.2831853 + 0.5);
  vec2 uv = vec2(az / 6.2831853 + 0.5, clamp((el + 0.14) / 1.62, 0.002, 0.998));
  float w = clamp(uSkyW0 + uSkyFan * smoothstep(0.03, 0.85, abs(a0)) * sign(a0) * 8.0, -6.0, 6.0), k = smoothstep(0.05, 0.95, abs(w) / 6.0);
  vec4 s = texture2D(uSkyS, uv), o = w < 0.0 ? texture2D(uSkyW, uv) : texture2D(uSkyF, uv);
  return mix(s, o, k);
}`;

export const LAND_F = FCOM + SKYFN + /* glsl */ `
varying vec3 vN; varying float vG;
void main() {
  if (vW.y > uClipHi || vW.y < uFloor - 0.02) discard;
  vec2 g = vec2(vW.x, -vW.z); seasons(g);
  vec3 b = brush(g * 0.043), b2 = brush(g * 0.0117 + 0.37), b3 = brush(g * 0.19);
  float wi = clamp(-wHere / 6.0 * 1.35 + (b2.r - 0.5) * 0.9 - 0.12, 0.0, 1.0), au = clamp(wHere / 6.0 * 1.3 + (b2.g - 0.5) * 0.9 - 0.1, 0.0, 1.0);
  wi = smoothstep(0.1, 0.55, wi); au = smoothstep(0.05, 0.7, au);
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW), c;
  float sh = shadowAt(vW, N, b);
  if (vG < 0.0) {                                                        // the river
    float dep = -vG;
    vec3 r1 = brush(g * vec2(0.05, 0.021) + vec2(uTime * 0.010, -uTime * 0.045)), r2 = brush(g * vec2(0.13, 0.06) + vec2(-uTime * 0.016, -uTime * 0.07));
    vec3 n = normalize(vec3((r1.r - 0.5) * 0.30 + (r2.g - 0.5) * 0.16, 1.0, (r1.g - 0.5) * 0.42 + (r2.r - 0.5) * 0.2));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), wi * 0.8));
    vec3 R = reflect(-V, n); R.y = abs(R.y) + 0.01;
    vec3 sky = min(skyTex(R).rgb, vec3(0.96, 0.97, 1.0));
    vec3 bank = mix(mix(vec3(0.10, 0.22, 0.12), vec3(0.42, 0.22, 0.08), au), vec3(0.46, 0.54, 0.70), wi);
    sky = mix(bank, sky, smoothstep(0.02, 0.26 + 0.2 * r1.g, R.y));
    vec3 deep = mix(mix(vec3(0.05, 0.24, 0.27), vec3(0.10, 0.24, 0.36), au), vec3(0.40, 0.58, 0.68), wi);
    vec3 shal = mix(mix(vec3(0.34, 0.50, 0.34), vec3(0.52, 0.46, 0.34), au), vec3(0.74, 0.86, 0.92), wi);
    c = mix(shal, deep, smoothstep(0.1, 1.7, dep + (r1.b - 0.5) * 0.5)) * (uSkyAmb + uSunCol * 0.42 * (1.0 - sh));
    float fr = 0.06 + 0.16 * au + 0.86 * pow(1.0 - max(dot(n, V), 0.0), 3.0);
    c = mix(c, sky, clamp(fr, 0.0, 0.92) * (1.0 - 0.35 * wi));
    float gl = pow(max(dot(R, uSun), 0.0), 26.0);
    c += uSunCol * smoothstep(0.50, 0.66, r2.r * 0.55 + r1.r * 0.45) * gl * 0.8 * (1.0 - sh);
    float foam = smoothstep(0.34, 0.0, dep + (r2.r - 0.5) * 0.5) * (1.0 - wi);
    c = mix(c, vec3(0.95, 0.96, 0.92) * (uSkyAmb + uSunCol * 0.6 * (1.0 - sh)), foam * 0.75);
    gl_FragColor = finish(c, r1, 0.62);
    return;
  }
  float slope = 1.0 - N.y, t = b2.g, far = smoothstep(46.0, 92.0, length(vW.xz));
  vec3 gr = mix(vec3(0.20, 0.40, 0.17), vec3(0.42, 0.55, 0.15), smoothstep(0.32, 0.62, b.r * 0.5 + t * 0.5));
  gr = mix(gr, vec3(0.70, 0.66, 0.26), smoothstep(0.56, 0.74, b2.b * 0.4 + b2.r * 0.6) * 0.75);
  gr = mix(gr, vec3(0.13, 0.31, 0.21), smoothstep(0.50, 0.30, b2.r) * 0.7);
  vec3 fall = mix(vec3(0.56, 0.42, 0.15), vec3(0.76, 0.58, 0.22), b.r);
  fall = mix(fall, vec3(0.78, 0.32, 0.11), smoothstep(0.52, 0.68, b.g) * 0.75);
  fall = mix(fall, vec3(0.36, 0.38, 0.16), smoothstep(0.52, 0.36, b2.r) * 0.7);
  vec3 snow = mix(vec3(0.60, 0.68, 0.86), vec3(0.94, 0.93, 0.95), smoothstep(0.30, 0.68, b.g * 0.6 + b2.b * 0.4));
  c = mix(gr, fall, au);
  c = mix(c, c * vec3(0.62, 0.72, 0.72), far * 0.6 * (1.0 - wi));
  vec3 rk = mix(vec3(0.34, 0.30, 0.37), vec3(0.62, 0.55, 0.52), b.r) * (0.86 + 0.28 * fract(vW.y * 0.42 + b2.r * 0.8));
  float cliff = smoothstep(0.26, 0.46, slope + (b.g - 0.5) * 0.22);
  c = mix(c, rk, cliff);
  c = mix(c, snow, wi * (1.0 - 0.75 * smoothstep(0.32, 0.52, slope)));
  vec3 sand = mix(vec3(0.70, 0.60, 0.42), vec3(0.86, 0.77, 0.56), b.g);
  c = mix(c, mix(sand, snow, wi * 0.7), smoothstep(1.15, 0.1, vG + (b.r - 0.5) * 0.9) * (1.0 - cliff));
  c *= 0.90 + 0.22 * b3.g;
  gl_FragColor = finish(shade(c, N, 1.0, 0.12 * (1.0 - cliff), 0.0, b, sh * 0.92), b, 0.55);
}`;

// ---------------------------------------------------------------- the page itself: a sheet at uFloor
export const SHEET_V = VCOM + /* glsl */ `
attribute vec3 aH; uniform float uFloor;
varying vec3 vW; varying float vG;
void main() {
  vG = season(aH, wAt(position.xy));
  vec3 p = vec3(position.x, uFloor, -position.y); vW = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const SHEET_F = FCOM + /* glsl */ `
uniform float uFrame, uY0; uniform sampler2D uH;
varying float vG;
vec4 w4(float t) { float a = 1.0 - t, t2 = t * t, t3 = t2 * t; return vec4(a * a * a, 3.0 * t3 - 6.0 * t2 + 4.0, -3.0 * t3 + 3.0 * t2 + 3.0 * t + 1.0, t3) / 6.0; }
float smoothGround(vec2 g) {
  float x = g.x + 64.0, y = g.y - uY0 + 1.0; int i = int(floor(x)), j = int(floor(y));
  vec4 a = w4(x - floor(x)), b = w4(y - floor(y)); vec3 h = vec3(0.0);
  for (int k = 0; k < 4; k++) { vec3 r = vec3(0.0); for (int l = 0; l < 4; l++) r += a[l] * texelFetch(uH, ivec2(clamp(i + l - 1, 0, 128), clamp(j + k - 1, 0, 34)), 0).rgb; h += b[k] * r; }
  float w = wAt(g); return h.y + ((w < 0.0 ? h.x : h.z) - h.y) * min(1.0, abs(w) / 6.0);
}
float level(float v, float w) { float f = fwidth(v) + 1e-6; return (1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, abs(fract(v - 0.5) - 0.5) / f)) * (1.0 - smoothstep(0.22, 0.5, f)); }
void main() {
  slit();
  vec2 g = vec2(vW.x, -vW.z); vec3 b = brush(g * 0.031), ink = vec3(0.086, 0.078, 0.059);
  float G = abs(g.x) < 63.0 ? mix(smoothGround(g), vG, smoothstep(58.0, 63.0, abs(g.x))) : vG;
  float d = G - uFloor, f = fwidth(G) + 1e-6;
  vec3 c = uPaper;
  // what lies under the page shows through it faintly, as contours and waterlines
  float under = 1.0 - smoothstep(-0.5 * f, 0.5 * f, d);
  float wet = 1.0 - smoothstep(-f, f, G);
  c = mix(c, vec3(0.80, 0.785, 0.735), under * (1.0 - wet) * level(G, 0.55) * 0.9);
  float w = level(sqrt(max(-G, 0.0) + 0.002) * 3.4, 0.6);
  c = mix(c, vec3(0.62, 0.70, 0.745), under * wet * w * 0.8);
  c = mix(c, vec3(0.50, 0.58, 0.63), under * (1.0 - smoothstep(0.4, 1.4, abs(G) / f)) * 0.9);
  // what stands through the page is cut: hatched, contoured above, outlined
  float in_ = 1.0 - under;
  vec3 land = mix(vec3(0.945, 0.935, 0.89), vec3(0.62, 0.60, 0.545), hatch(gl_FragCoord.xy / uDpr, 5.6, 0.5) * 0.8);
  land = mix(land, vec3(0.42, 0.40, 0.35), level(d / 1.5, 0.7) * 0.75);
  c = mix(c, land, in_);
  c = mix(c, ink, 1.0 - smoothstep(0.55, 1.55, abs(d) / f));
  // the neat line of a round map, ticked where the survey stakes stand
  float ax = length(g), fx = max(fwidth(g.x), fwidth(g.y));
  float out_ = smoothstep(uHalf + 2.0, uHalf + 2.0 + fx, ax);
  float nl = max(1.0 - smoothstep(0.4, 1.4, abs(ax - uHalf - 2.0) / fx), 1.0 - smoothstep(1.0, 2.0, abs(ax - uHalf - 2.0 - 3.4 * fx) / fx));
  float ty = atan(g.x, g.y) * 5.7295780, tf = fx * 5.73 / max(ax, 1.0), tick = (1.0 - smoothstep(0.5, 1.5, abs(fract(ty - 0.5) - 0.5) / tf)) * step(uHalf + 2.0, ax) * step(ax, uHalf + 2.0 + 8.0 * fx);
  c = mix(c, mix(uPaper, ink, max(nl, tick) * 0.9), max(out_, nl) * uFrame);
  float dist; vec3 e = vW - uCam; dist = length(e);
  float sh = shadowAt(vW, vec3(0.0, 1.0, 0.0), b) * (1.0 - uFrame);
  c *= mix(vec3(1.0), vec3(0.74, 0.78, 0.88), sh * 0.8);
  c = mix(c, uPaper, (1.0 - uFrame) * smoothstep(70.0, 240.0, dist - uFogOff));
#ifdef PAGE
  gl_FragColor = vec4(c, uFade * bare(g, brush(g * 0.043)));
#else
  gl_FragColor = vec4(c, 0.0);
#endif
}`;

// ================================================================ things that stand in the valley
export const PROP_V = VCOM + /* glsl */ `
attribute vec4 aN, aC;
attribute vec4 iA, iB;                               // x, y, yaw, scale | three grounds, seed
uniform float uStyle;
varying vec3 vW, vN, vL; varying vec4 vC; varying float vA, vSeed;
void main() {
  float c = cos(iA.z), s = sin(iA.z), b = season(iB.xyz, wAt(iA.xy));
  vec3 q = position * iA.w, n = aN.xyz;
#ifndef PAGE
  if (uStyle > 3.5 && uStyle < 4.5) { float f = part(vec3(iA.x, b, -iA.y), iA.w, 1.1, 3.4); q.xy *= f; q.z -= 60.0 * step(f, 0.22); }
#endif
  vec3 p = vec3(c * q.x - s * q.y + iA.x, s * q.x + c * q.y + iA.y, q.z + b);
  vL = position; vW = press(g2t(p)); vN = g2t(vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z));
  vC = aC; vA = aN.w; vSeed = iB.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const PROP_F = FCOM + /* glsl */ `
uniform float uStyle, uSnow;
varying vec3 vN, vL; varying vec4 vC; varying float vA, vSeed;
void main() {
  if (vW.y > uClipHi) discard;
  vec3 N = normalize(vN);
#ifdef PAGE
  slit(); if (length(vW.xz) > uHalf + 2.0) discard;
  gl_FragColor = vec4(section(uStyle, vL.xy, vec2(vW.x, -vW.z), 0.0, uSolid), uFade * mix(1.0, bare(vec2(vW.x, -vW.z), vec3(0.5)), 0.7));
#else
  if (!gl_FrontFacing) {
    if (uClipHi < 9e3) { gl_FragColor = vec4(section(uStyle, vL.xy, vec2(vW.x, -vW.z), 0.0, 0.0), 0.0); return; }
    N = -N;
  }
  vec3 b = brushTri(vW, N, 0.11); seasons(vec2(vW.x, -vW.z));
  float wi = smoothstep(0.15, 0.7, -wHere / 6.0 + (b.g - 0.5) * 0.4);
  vec3 c = vC.rgb * (0.86 + 0.28 * vSeed);
  c = mix(c, vec3(0.90, 0.93, 0.99), wi * uSnow * smoothstep(0.25, 0.7, N.y + (b.r - 0.5) * 0.5));
  gl_FragColor = finish(shade(c, N, vA, 0.0, 0.05, b, shadowAt(vW, N, b)) + vC.rgb * vC.a, b, 0.5);
#endif
}`;

// Crowns: a dark solid mass inside, and dabs of leaves over it. The season decides how many leaves are left.
const LEAFCOL = /* glsl */ `
vec4 leafSeason(float seed, float w) {                 // winter, autumn
  float s = w / 6.0 + (seed - 0.5) * 0.55;
  return vec4(smoothstep(-0.30, -0.72, s), smoothstep(0.12, 0.62, s), 0.0, 0.0);
}
vec3 leafColour(float sp, vec4 se, float seed, float hue, float tone) {
  vec3 su, au;
  if (sp < 0.5) { su = mix(vec3(0.20, 0.37, 0.12), vec3(0.42, 0.55, 0.15), hue); au = mix(vec3(0.90, 0.46, 0.10), vec3(0.72, 0.17, 0.10), smoothstep(0.35, 0.8, seed + (hue - 0.5) * 0.5)); }
  else if (sp < 1.5) { su = mix(vec3(0.38, 0.52, 0.14), vec3(0.62, 0.68, 0.24), hue); au = mix(vec3(0.98, 0.74, 0.16), vec3(0.93, 0.55, 0.12), hue); }
  else if (sp < 2.5) { su = mix(vec3(0.07, 0.24, 0.17), vec3(0.17, 0.38, 0.20), hue); au = mix(vec3(0.09, 0.24, 0.15), vec3(0.24, 0.36, 0.16), hue); }
  else { su = mix(vec3(0.18, 0.38, 0.15), vec3(0.48, 0.55, 0.16), hue); au = mix(vec3(0.74, 0.24, 0.13), vec3(0.86, 0.52, 0.16), hue); }
  vec3 c = mix(su, au, se.y) * (0.72 + 0.56 * tone);
  return mix(c, sp > 1.5 && sp < 2.5 ? c : vec3(0.42, 0.34, 0.34), se.x);
}`;
export const CROWN_V = VCOM + LEAFCOL + /* glsl */ `
attribute vec4 aN, aC; attribute vec4 iA, iB;
uniform float uSpecies, uLift, uPack;
varying vec3 vW, vN, vC; varying float vA, vSnow;
void main() {
  float w = wAt(iA.xy); vec4 se = leafSeason(iB.w, w);
  float keep = uSpecies > 1.5 && uSpecies < 2.5 ? 1.0 : 1.0 - 0.97 * se.x;
  float c = cos(iA.z), s = sin(iA.z), b = season(iB.xyz, w);
#ifndef PAGE
  keep *= part(vec3(iA.x, b, -iA.y), iA.w, 4.4, 7.6);
#endif
  vec3 q = (position * uPack * keep + vec3(0.0, 0.0, uLift)) * iA.w, n = aN.xyz;
  vW = press(g2t(vec3(c * q.x - s * q.y + iA.x, s * q.x + c * q.y + iA.y, q.z + b)));
  vN = g2t(vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z));
  vC = leafColour(uSpecies, se, iB.w, aC.r * 0.6, aC.g * 0.5) * 0.62; vA = aN.w * 0.7; vSnow = se.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const CROWN_F = FCOM + /* glsl */ `
varying vec3 vN, vC; varying float vA, vSnow;
void main() {
  if (vW.y > uClipHi) discard;
#ifdef PAGE
  slit(); if (length(vW.xz) > uHalf + 2.0) discard;
  gl_FragColor = vec4(section(5.0, vW.xz, vec2(vW.x, -vW.z), 0.0, uSolid * 0.6), uFade * bare(vec2(vW.x, -vW.z), vec3(0.5)));
#else
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) {
    if (uClipHi < 9e3) { gl_FragColor = vec4(section(5.0, vW.xz, vec2(vW.x, -vW.z), 0.0, 0.0), 0.0); return; }
    N = -N;
  }
  vec3 b = brushTri(vW, N, 0.13); seasons(vec2(vW.x, -vW.z));
  gl_FragColor = finish(shade(mix(vC, vec3(0.88, 0.91, 0.98), vSnow * smoothstep(0.2, 0.6, N.y)), N, vA, 0.25, 0.0, b, shadowAt(vW, N, b) * 0.85), b, 0.55);
#endif
}`;

export const LEAF_V = VCOM + LEAFCOL + /* glsl */ `
attribute vec3 aP, aNn; attribute vec4 aR;            // where on the crown, which way it faces | size, turn, cell, tone
attribute vec4 iA, iB;
uniform float uSpecies, uLift, uGrow;
varying vec3 vW, vN, vC; varying vec2 vUv; varying float vA, vSnow;
void main() {
  float wh = wAt(iA.xy); vec4 se = leafSeason(iB.w, wh);
  float pine = step(1.5, uSpecies) * step(uSpecies, 2.5);
  float keep = mix(step(se.x * 1.12, fract(aR.w * 7.3 + aR.y)) , 1.0, pine);
  float c = cos(iA.z), s = sin(iA.z), b = season(iB.xyz, wh);
  vec3 q = (aP + vec3(0.0, 0.0, uLift)) * iA.w, n = aNn;
  vec3 w = g2t(vec3(c * q.x - s * q.y + iA.x, s * q.x + c * q.y + iA.y, q.z + b));
  vN = g2t(vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z));
  float gust = sin(uTime * 1.3 + w.x * 0.21 + w.z * 0.17) + 0.6 * sin(uTime * 2.9 + w.z * 0.6 + aR.y * 5.0);
  vec3 away = w - uWash; float near = exp(-dot(away, away) * 0.03);
  w += vec3(gust * 0.09, gust * 0.03, 0.0) + normalize(away + 0.001) * near * 0.9;
  vW = w;
  vec4 v = viewMatrix * vec4(w, 1.0);
  float a = aR.y + gust * 0.07 + near * 1.5, ca = cos(a), sa = sin(a);
  vec2 k = vec2(ca * position.x - sa * position.y, sa * position.x + ca * position.y) * aR.x * iA.w * uGrow * keep * smoothstep(1.0, 4.5, -v.z) * clamp((part(vec3(iA.x, b, -iA.y), iA.w, 2.8, 6.8) * 1.3 - fract(aR.w * 5.7 + aR.y)) * 4.0, 0.0, 1.0);
  v.xy += k; v.z += aR.x * 0.35;
  gl_Position = projectionMatrix * v;
  vC = leafColour(uSpecies, se, iB.w, fract(aR.w * 3.1), aR.w);
  vA = 0.55 + 0.45 * smoothstep(-0.7, 0.5, aNn.z);
  vSnow = se.x;
  float cell = aR.z; vUv = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + position.xy + 0.5) * 0.25;
}`;
export const LEAF_F = FCOM + /* glsl */ `
uniform sampler2D uAtlas;
varying vec3 vN, vC; varying vec2 vUv; varying float vA, vSnow;
void main() {
  if (vW.y > uClipHi || vW.y < uFloor - 0.02) discard;
  vec4 t = texture2D(uAtlas, vUv);
  if (t.r < 0.36) discard;
  vec3 N = normalize(vN), b = brush(vW.xz * 0.07 + vW.y * 0.05); seasons(vec2(vW.x, -vW.z));
  vec3 c = vC * (0.70 + 0.62 * t.g);
  c = mix(c, vec3(0.90, 0.93, 0.99), vSnow * smoothstep(0.0, 0.55, N.y + (t.g - 0.5) * 0.6));
  gl_FragColor = finish(shade(c, N, vA, 0.85 * (1.0 - 0.6 * vSnow), 0.0, b, shadowAt(vW, N, b) * 0.8), b, 0.58);
}`;

// Grass, flowers, reeds: tufts that lean from the wind and from you.
export const GRASS_V = VCOM + /* glsl */ `
attribute vec4 iA, iB;                               // x, y, size, cell+tone | three grounds, seed
varying vec3 vW, vN, vC; varying vec2 vUv; varying float vTip;
void main() {
  float w = wAt(iA.xy), g = season(iB.xyz, w), sd = iB.w, s = w / 6.0 + (fract(sd * 5.7) - 0.5) * 0.4;
  float wi = smoothstep(-0.2, -0.6, s), au = smoothstep(0.1, 0.55, s), cell = floor(iA.w), tone = fract(iA.w), fl = step(9.5, cell);
  float size = iA.z * (1.0 - 0.72 * wi) * step(0.25, g);
  float h = position.y + 0.5;
  vec3 base = vec3(iA.x, g - 0.06 * size, -iA.y);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uCam - base));
  float gust = sin(uTime * 1.7 + iA.x * 0.33 + iA.y * 0.21) + 0.5 * sin(uTime * 3.7 + iA.x * 0.9);
  vec3 away = base - uWash; away.y *= 0.55; float near = exp(-dot(away, away) * 0.045);
  vec3 p = base + right * position.x * size * mix(1.25, 0.8, fl) + vec3(0.0, h * size, 0.0);
  p += (vec3(gust * 0.13, 0.0, 0.05 * gust) + vec3(sign(away.x + 0.01) * 0.9, -0.55, 0.5) * near) * h * h * size;
  vW = p; vTip = h; vN = normalize(vec3(right.x * position.x * 0.5, 1.0, 0.25));
  vec3 su = mix(vec3(0.20, 0.40, 0.14), vec3(0.50, 0.60, 0.17), tone), fa = mix(vec3(0.62, 0.46, 0.16), vec3(0.86, 0.66, 0.26), tone);
  vec3 c = mix(mix(su, fa, au), vec3(0.78, 0.80, 0.86), wi);
  float pk = fract(sd * 13.7);
  vec3 petal = pk < 0.3 ? vec3(0.98, 0.94, 0.80) : pk < 0.55 ? vec3(0.95, 0.46, 0.36) : pk < 0.8 ? vec3(0.60, 0.44, 0.88) : vec3(0.99, 0.80, 0.26);
  vC = mix(c, petal * (1.0 - 0.4 * au), fl * (1.0 - wi) * smoothstep(0.35, 0.55, h));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vUv = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + vec2(position.x + 0.5, h)) * 0.25;
}`;
export const GRASS_F = FCOM + /* glsl */ `
uniform sampler2D uAtlas;
varying vec3 vN, vC; varying vec2 vUv; varying float vTip;
void main() {
  if (vW.y > uClipHi || vW.y < uFloor - 0.02) discard;
  vec4 t = texture2D(uAtlas, vUv);
  if (t.r < 0.4) discard;
  vec3 b = brush(vW.xz * 0.05), N = normalize(vN); seasons(vec2(vW.x, -vW.z));
  vec3 c = vC * (0.68 + 0.46 * t.g) * (0.80 + 0.36 * vTip);
  gl_FragColor = finish(shade(c, N, 0.55 + 0.45 * vTip, 0.8 * vTip, 0.0, b, shadowAt(vW, N, b)), b, 0.5);
}`;

// ================================================================ bodies: the craft, the creatures, what they throw
// A figure with any number of sides, or none that you can count: corners are walked round, so it can gain or lose one smoothly, or be knocked crooked.
const POLYFN = /* glsl */ `
#ifdef POLY
attribute vec2 aU; attribute vec4 iE;                  // which facet, which face | sides, how wide the far end is, how crooked, seed
vec2 corner(float k, float n) { float a = 6.2831853 * k / n; return vec2(sin(a), cos(a)) * (1.0 + iE.z * (fract(mod(k, n) * 0.618034 + iE.w * 7.13) - 0.55) * 1.1); }
vec2 walk(float u, float n) { float t = u * n, k = floor(t); return mix(corner(k, n), corner(k + 1.0, n), t - k); }
vec2 gon(float u) { float n = floor(iE.x), f = iE.x - n; vec2 a = walk(u, n); return f < 0.001 ? a : mix(a, walk(u, n + 1.0), f); }
vec3 facet(vec3 p, out vec3 n) {
  float m = 6.2831853 * (iE.x > 23.5 ? aU.x : (floor(aU.x * iE.x) + 0.5) / iE.x); n = abs(aU.y) < 0.5 ? vec3(sin(m), cos(m), 0.0) : vec3(0.0, 0.0, aU.y);
  return vec3(gon(p.x) * p.y * mix(1.0, iE.y, p.z), p.z - 0.5);
}
// rank has its colours: iron for the rank and file, ochre for tradesmen, then crimson, violet, and the pale gold of those who say they have no corners
vec3 rank(float n, float rim) {
  if (n > 99.0) return vec3(0.86, 0.22, 0.13);                              // you
  if (n > 69.0) return vec3(0.46, 0.42, 0.48);                              // a trunk, or a tail
  if (n > 49.5 && n < 58.0) return mix(vec3(0.07, 0.07, 0.12), vec3(0.70, 0.76, 0.92), rim);      // the same man, on his way back
  vec3 a = n < 3.5 ? vec3(0.20, 0.30, 0.42) : n < 4.5 ? vec3(0.62, 0.42, 0.16) : n < 5.5 ? vec3(0.62, 0.17, 0.14) : n < 7.5 ? vec3(0.46, 0.10, 0.30) : n < 13.0 ? vec3(0.34, 0.12, 0.46) : vec3(0.86, 0.74, 0.50);
  return mix(a, n < 13.0 ? vec3(0.74, 0.60, 0.38) : vec3(0.52, 0.30, 0.14), rim);
}
#endif
`;
export const BODY_V = VCOM + POLYFN + /* glsl */ `
attribute vec4 aN, aC;
attribute vec3 iP, iS; attribute vec4 iQ, iM;          // place, stretch, turn | flash, phase, style, glow
uniform float uFlex;
varying vec3 vW, vN, vL; varying vec4 vC, vM; varying float vA;
#ifdef POLY
varying float vCap;
#endif
void main() {
#ifdef POLY
  vec3 n, q = facet(position, n), p = rotQ(q * iS, iQ) + iP;
  vL = q; vC = vec4(rank(iE.x, aC.r), aC.g); vA = 1.0; vCap = step(0.5, abs(aU.y));
#else
  vec3 q = position, n = aN.xyz;
  q.z += uFlex * q.x * q.x;
  vec3 p = rotQ(q * iS, iQ) + iP;
  vL = position; vC = aC; vA = aN.w;
#endif
  vW = press(g2t(p)); vN = g2t(rotQ(n / max(iS, vec3(1e-3)), iQ)); vM = iM;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const BODY_F = FCOM + /* glsl */ `
uniform float uIrid, uTrans, uGloss;
varying vec3 vN, vL; varying vec4 vC, vM; varying float vA;
#ifdef POLY
varying float vCap;                                      // flat faces lie level, so a whole crowd would catch the sun at once
#define GLOSS (uGloss * mix(1.0, 0.1, vCap))
#else
#define GLOSS uGloss
#endif
void main() {
  if (vW.y > uClipHi) discard;
#ifdef PAGE
  slit();
  gl_FragColor = vec4(section(vM.z, vL.xy, vec2(vW.x, -vW.z), vM.x, uSolid), uFade);
#else
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) {
    if (uClipHi < 9e3) { gl_FragColor = vec4(section(vM.z, vL.xy, vec2(vW.x, -vW.z), vM.x, 0.0), 0.0); return; }
    N = -N;
  }
  seasons(uPos);
  vec3 b = brushTri(vL * 2.0 + vM.y, N, 0.30), V = normalize(uCam - vW);
  float nv = max(dot(N, V), 0.0);
  vec3 c = vC.rgb; float age = vM.z > 0.55 && vM.z < 1.45 ? clamp((vM.z - 1.0) / 0.4, -1.0, 1.0) : 0.0;
  c = age > 0.0 ? mix(c, mix(vec3(0.60, 0.44, 0.22), vec3(0.86, 0.72, 0.46), b.r) * (0.5 + 0.9 * dot(c, vec3(0.33))), age * 0.92) : mix(c, vec3(0.42, 0.60, 0.44) * (0.6 + 0.6 * dot(c, vec3(0.33))), -age * 0.85);
  // creatures from elsewhere shift colour toward their edges
  vec3 ir = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.62) + (1.0 - nv) * 0.85 + vM.y * 0.1 + b.g * 0.25));
  c = mix(c, ir * vec3(0.95, 0.65, 1.0), uIrid * pow(1.0 - nv, 1.6) * 0.62);
  vec3 o = shade(c, N, vA, uTrans, GLOSS, b, shadowAt(vW, N, b) * 0.8);
  o += c * uSkyAmb * 0.35 * nv;                          // a fill light from behind you, so what faces you can be read
  float em = vC.a * vM.w;
  o = mix(o, vC.rgb * (1.15 + 0.45 * sin(uTime * 5.0 + vM.y * 6.0) * 0.4) + vec3(0.28, 0.14, 0.03), clamp(em, 0.0, 1.0));
#ifdef ORB
  o = mix(vec3(1.75, 1.35, 1.0), vec3(1.25, 0.20, 0.42), smoothstep(0.05, 0.62, 1.0 - nv)); o = mix(o, vec3(0.30, 0.02, 0.16), smoothstep(0.62, 0.86, 1.0 - nv));
#endif
  o = mix(o, vec3(1.35, 1.2, 1.05), vM.x * 0.72);
  if (vM.z < 0.5 && em > 0.9) o = mix(o, vec3(0.70, 0.14, 0.10), smoothstep(0.15, 0.6, uInk));
  if (vM.z > 1.5 && vM.z < 2.5) o = mix(o, vec3(0.30, 0.05, 0.13), uInk * 0.8);
  float d; vec3 k = mix(o, wash(o, b), 0.45); k = air(k, d); gl_FragColor = vec4(k, mix(0.20, 0.8, smoothstep(30.0, 140.0, d)));
#endif
}`;
// A body beside you along w, shown whole as a wash of colour: warm toward autumn, cold toward winter.
export const GHOST_F = FCOM + /* glsl */ `
varying vec3 vN, vL; varying vec4 vC, vM; varying float vA;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vW), b = brushTri(vL * 2.0 + vM.y, N, 0.35);
  float r = 1.0 - abs(dot(N, V));
  float a = vM.w * (0.10 + 0.95 * pow(r, 1.5)) * (0.55 + 0.9 * b.r);
  vec3 c = mix(vM.x > 0.0 ? vec3(1.0, 0.62, 0.26) : vec3(0.42, 0.66, 1.0), vC.rgb, 0.2);
  gl_FragColor = vec4(c * 1.1, clamp(a, 0.0, 0.92));
}`;

// An ink line round a body, for as long as the world is still partly a drawing.
export const LINE_V = VCOM + POLYFN + /* glsl */ `
attribute vec4 aN; attribute vec3 iP, iS; attribute vec4 iQ, iM;
uniform float uFlex, uInk, uDpr; uniform vec2 uRes; varying vec3 vW; varying float vSt;
void main() {
#ifdef POLY
  vec3 m, q = facet(position, m);
#else
  vec3 q = position, m = aN.xyz; q.z += uFlex * q.x * q.x;
#endif
  vW = g2t(rotQ(q * iS, iQ) + iP); vSt = iM.z;
  vec3 n = g2t(rotQ(m / max(iS, vec3(1e-3)), iQ));
  mat4 M = projectionMatrix * viewMatrix; vec4 c = M * vec4(vW, 1.0); vec2 d = (M * vec4(n, 0.0)).xy * uRes; float l = length(d);
  c.xy += (l > 1e-5 ? d / l : vec2(0.0)) / (uRes * 0.5) * c.w * 1.7 * uDpr * smoothstep(0.0, 0.5, uInk);
  c.z += 0.0002 * c.w; gl_Position = c;
}`;
export const LINE_F = /* glsl */ `
precision highp float; uniform float uClipHi; varying vec3 vW; varying float vSt;
void main() { if (vW.y > uClipHi) discard; gl_FragColor = vec4(vSt < 0.5 ? vec3(0.62, 0.13, 0.10) : vec3(0.086, 0.078, 0.059), 0.0); }`;

export const DEPTH_F = /* glsl */ `precision highp float; void main() { gl_FragColor = vec4(1.0); }`;
export const DEPTH_LEAF_F = /* glsl */ `precision highp float; uniform sampler2D uAtlas; varying vec2 vUv; void main() { if (texture2D(uAtlas, vUv).r < 0.36) discard; gl_FragColor = vec4(1.0); }`;

// ================================================================ sky
export const SKY_V = /* glsl */ `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`;
export const SKY_F = /* glsl */ `
precision highp float;
uniform sampler2D uBrush; uniform vec3 uSun, uSunNow, uPaper; uniform float uSkyPaper, uTime;
varying vec3 vD;` + SKYFN + /* glsl */ `
void main() {
  vec3 d = normalize(vD);
  vec4 t = skyTex(d);
  float s = max(dot(d, uSun), 0.0);
  vec3 c = min(t.rgb, vec3(1.02)) + uSunNow * (pow(s, 900.0) * 1.4 + pow(s, 90.0) * 0.16 + pow(s, 12.0) * 0.03);
  // on the page side of things the sky is only an engraved horizon; paint comes in from below, in strokes
  vec2 q = vec2(d.x + 0.7 * d.z, d.y);
  float n = texture2D(uBrush, q * vec2(0.55, 1.1)).g * 0.6 + texture2D(uBrush, q * vec2(1.7, 3.1) + 0.3).r * 0.4;
  float k = smoothstep(-0.05, 0.05, uSkyPaper * 1.7 - 0.35 - (n - 0.5) * 0.9 - (1.0 - clamp(d.y * 1.5, 0.0, 1.0)) * 0.35);
  vec3 page = mix(uPaper, vec3(0.45, 0.43, 0.38), t.a * 0.75);
  c = mix(c, page, k);
  gl_FragColor = vec4(c, mix(1.0, 0.0, k));
}`;
// Painted once per season into a texture, so it can afford to be slow: gradient, sun glow, cloud banks lit from the side, ranges of hills.
export const SKYBAKE_F = /* glsl */ `
precision highp float;
uniform sampler2D uBrush; uniform vec3 uSun, uZen, uMid, uHor, uGlow, uCloudL, uCloudD, uHillN, uHillF; uniform float uSnow, uCover, uSeed;
varying vec2 vUv;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 7; i++) { v += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.7; a *= 0.5; } return v; }
float ridge(float q, float f) { return (0.235 - 0.052 * f) * (0.35 + 0.9 * fbm(vec2(q, 3.1 * f))) + 0.02 * ns(vec2(q * 7.0, f)) + (f > 1.5 ? 0.010 * ns(vec2(q * 42.0, 1.0)) : 0.0); }
float cloud(vec2 p) { vec2 w = vec2(fbm(p * 1.3 + uSeed), fbm(p * 1.3 + 9.2 + uSeed)); return fbm(p + (w - 0.5) * 1.5); }
void main() {
  float az = (vUv.x - 0.5) * 6.2831853, el = vUv.y * 1.62 - 0.14;
  // behind you, where the ends of the picture meet, each noise is mixed with itself from the other end
  float far_ = az - sign(az) * 6.2831853, kz = 0.5 * smoothstep(2.35, 3.1415927, abs(az));
  vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
  float s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.42, el)); c = mix(c, uZen, smoothstep(0.30, 1.25, el));
  c = mix(c, uGlow, (0.66 * pow(s, 7.0) + 0.26 * pow(s, 1.8)) * smoothstep(0.8, 0.0, el));
  c *= 0.97 + 0.06 * mix(texture2D(uBrush, vec2(az, el) * vec2(0.9, 1.6)).g, texture2D(uBrush, vec2(far_, el) * vec2(0.9, 1.6)).g, kz);
  // cloud banks: flat-bottomed, piled up, bright on the side toward the sun
  float y = max(el, 0.012);
  float up_ = 1.9 * log(y + 0.16) + 3.0, dz = atan(uSun.x, -uSun.z) - az; dz -= 6.2831853 * floor(dz / 6.2831853 + 0.5);
  vec2 p = vec2(az * 2.1, up_), p2 = vec2(far_ * 2.1, up_);
  vec2 L = normalize(vec2(dz, asin(uSun.y) - el) + 1e-4) * 0.16;
  float n = cloud(p), m = cloud(p + L), cov = uCover - 0.06 * smoothstep(0.5, 1.2, el);
  if (kz > 0.0) { n = mix(n, cloud(p2), kz); m = mix(m, cloud(p2 + L), kz); }
  float a = smoothstep(1.0 - cov, 1.0 - cov + 0.085, n) * smoothstep(0.02, 0.10, el);
  float lit = clamp(0.5 + (n - m) * 5.2, 0.0, 1.0), th = smoothstep(1.0 - cov, 1.0 - cov + 0.32, n);
  vec3 cc = mix(uCloudD, uCloudL, lit) + uGlow * (0.20 * pow(s, 5.0)) * (1.0 - 0.7 * th);
  c = mix(c, cc, a * 0.94);
  float ci = smoothstep(0.52, 0.80, mix(fbm(vec2(az * 1.5 + el, el * 9.0) + 31.0 + uSeed), fbm(vec2(far_ * 1.5 + el, el * 9.0) + 31.0 + uSeed), kz)) * smoothstep(0.28, 0.7, el);
  c = mix(c, mix(uCloudL, c, 0.3), ci * 0.5);
  // four ranges of hills, each a step further into the haze; alpha keeps their outlines for the engraving
  float line = 0.0;
  for (int i = 0; i < 4; i++) {
    float f = float(i), q = az * (2.0 + f * 1.1) + f * 13.7 + uSeed, q2 = far_ * (2.0 + f * 1.1) + f * 13.7 + uSeed;
    float r = ridge(q, f); if (kz > 0.0) r = mix(r, ridge(q2, f), kz);
    float in_ = smoothstep(0.002, -0.002, el - r), up = clamp((r - el) / max(r, 0.01), 0.0, 1.0);
    float face = mix(fbm(vec2(q * 3.1 + el * 9.0, el * 22.0)), fbm(vec2(q2 * 3.1 + el * 9.0, el * 22.0)), kz);
    vec3 h = mix(uHillF, uHillN, f / 3.0) * (0.84 + 0.34 * face);
    h = mix(h, mix(uCloudL, uHillF, 0.25), uSnow * (1.0 - f * 0.28) * smoothstep(0.55, 0.0, up + (face - 0.5) * 0.9));
    h = mix(h, mix(uHor, uGlow, pow(s, 4.0)), (0.62 - 0.17 * f) * smoothstep(0.0, 1.0, up * 0.7 + 0.35));
    c = mix(c, h, in_);
    line = max(line * (1.0 - in_), 1.0 - smoothstep(0.0, 0.0032, abs(el - r)));
  }
  gl_FragColor = vec4(c, line);
}`;

// ================================================================ loose paint: splashes, motes, trails
export const DAB_V = VCOM + /* glsl */ `
attribute vec3 iP; attribute vec4 iR, iC;             // place | size, turn, cell, stretch | colour, glow
varying vec3 vW; varying vec2 vUv; varying vec4 vC;
void main() {
  vW = g2t(iP); vec4 v = viewMatrix * vec4(vW, 1.0);
  float c = cos(iR.y), s = sin(iR.y); vec2 q = position.xy * vec2(iR.w, 1.0) * iR.x * smoothstep(1.5, 7.0, -v.z);
  v.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  gl_Position = projectionMatrix * v; vC = iC;
  vUv = (vec2(mod(iR.z, 4.0), floor(iR.z / 4.0)) + position.xy + 0.5) * 0.25;
}`;
export const DAB_F = FCOM + /* glsl */ `
uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vC;
void main() {
  if (vW.y > uClipHi || vW.y < uFloor - 0.02) discard;
  vec4 t = texture2D(uAtlas, vUv);
  if (t.r < 0.4) discard;
  seasons(vec2(vW.x, -vW.z)); vec3 lit = vC.rgb * (uSkyAmb + uSunCol * 0.75), c = mix(lit, vC.rgb * 1.5, clamp(vC.a, 0.0, 1.0)) * (0.72 + 0.5 * t.g);
  float d; c = air(wash(c, vec3(t.g)), d);
  gl_FragColor = vec4(c, 0.4);
}`;
export const TRAIL_V = VCOM + /* glsl */ `
attribute vec4 aT; varying vec3 vW; varying vec3 vT;    // side, age, strength
void main() { vW = g2t(position); vT = aT.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const TRAIL_F = FCOM + /* glsl */ `
varying vec3 vT; uniform vec3 uTint;
void main() {
  if (vW.y > uClipHi) discard;
  seasons(uPos); float b = brush(vec2(vT.x * 0.12, vW.z * 0.05)).b, a = (1.0 - vT.y) * (1.0 - vT.y) * smoothstep(1.0, 0.55, abs(vT.x)) * (0.55 + 0.9 * b);
  gl_FragColor = vec4(uTint * (uSkyAmb + uSunCol * 0.8), a * 0.5 * vT.z * (1.0 - uInk));
}`;

// ================================================================ ink on the page: segments and marks
export const SEG_V = VCOM + /* glsl */ `
attribute vec4 iSeg; attribute vec2 iSty; uniform float uFloor, uDpr; uniform vec2 uRes;
varying vec2 vS, vG; varying float vTone;
void main() {
  vG = mix(iSeg.xy, iSeg.zw, position.x);
  mat4 M = projectionMatrix * viewMatrix;
  vec4 A = M * vec4(vec3(iSeg.x, uFloor + 0.012, -iSeg.y), 1.0), B = M * vec4(vec3(iSeg.z, uFloor + 0.012, -iSeg.w), 1.0);
  if (A.w < 0.3 || B.w < 0.3) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); return; }
  vec2 h = uRes * 0.5, a = A.xy / A.w * h, b = B.xy / B.w * h, d = b - a; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
  float w = iSty.x * uDpr * 0.5;
  vec2 p = mix(a, b, position.x) + vec2(-d.y, d.x) * position.y * (w + 1.0) + d * (position.x * 2.0 - 1.0) * w * 0.6;
  vS = vec2(position.y * (w + 1.0), w); vTone = iSty.y;
  vec4 C = mix(A, B, position.x); gl_Position = vec4(p / h * C.w, C.z - 0.0004 * C.w, C.w);
}`;
export const SEG_F = /* glsl */ `
precision highp float; varying vec2 vS, vG; varying float vTone; uniform float uSegA, uSlit, uSlitX, uHalf;
void main() {
#ifdef PAGE
  if (length(vG) > uHalf + 2.0) discard;
#endif
  if (abs(gl_FragCoord.x - uSlitX) > uSlit) discard;
  float a = 1.0 - smoothstep(vS.y - 0.5, vS.y + 0.5, abs(vS.x));
  vec3 c = vTone < 0.5 ? vec3(0.086, 0.078, 0.059) : vTone < 1.5 ? vec3(0.659, 0.149, 0.114) : vTone < 2.5 ? vec3(0.52, 0.56, 0.45) : vec3(0.42, 0.40, 0.35);
  gl_FragColor = vec4(c, a * uSegA);
}`;
export const MARK_V = VCOM + /* glsl */ `
attribute vec4 iA, iB; uniform float uFloor, uDpr; uniform vec2 uRes;   // x, y, radius in units, turn | kind, tone, alpha, least radius in px
varying vec2 vQ; varying vec4 vB; varying float vR;
void main() {
  vec4 C = projectionMatrix * viewMatrix * vec4(vec3(iA.x, uFloor + 0.02, -iA.y), 1.0);
  if (C.w < 0.3) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); return; }
  float px = projectionMatrix[1][1] * uRes.y * 0.5 / C.w, r = max(iA.z * px, iB.w * uDpr);
  vec2 q = position.xy * 2.0 * (r + 1.5);
  float c = cos(iA.w), s = sin(iA.w);
  C.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) / (uRes * 0.5) * C.w; C.z -= 0.0008 * C.w;
  vQ = q; vB = iB; vR = r; gl_Position = C;
}`;
export const MARK_F = /* glsl */ `
precision highp float; varying vec2 vQ; varying vec4 vB; varying float vR; uniform float uSegA, uSlit, uSlitX, uDpr;
float aa(float d) { return 1.0 - smoothstep(-0.5, 0.5, d); }
void main() {
  if (abs(gl_FragCoord.x - uSlitX) > uSlit) discard;
  float k = vB.x, l = length(vQ), a, w = 0.6 * uDpr;
  if (k < 0.5) a = aa(l - vR);                                                        // disc
  else if (k < 1.5) a = aa(abs(l - vR + w) - w);                                      // circle
  else if (k < 2.5) a = max(aa(l - vR * 0.42), aa(abs(l - vR + w) - w));              // a bolt: a ringed dot
  else if (k < 3.5) { vec2 q = abs(vQ); a = aa(abs(q.x - q.y) * 0.7071 - w) * aa(max(q.x, q.y) - vR * 0.8); }   // a cross where something ended
  else if (k < 4.5) { vec2 q = abs(vQ); a = aa(max(q.x - 1.0 * uDpr, q.y - vR)); }      // a stroke
  else if (k > 9.5) { float n = k - 10.0, s = 6.2831853 / n, g = atan(vQ.x, vQ.y), d = l * cos(g - s * floor(g / s + 0.5)) - vR * cos(s * 0.5); a = max(aa(d + 1.3 * uDpr), aa(abs(d + w) - w)); }   // thrown by someone with n sides
  else { float g = atan(vQ.y, vQ.x) * 12.0 / 6.283; a = aa(abs(l - vR * 0.8) - vR * 0.2) * aa((abs(fract(g) - 0.5) - 0.08) * l * 0.5); }  // rays
  vec3 c = vB.y < 0.5 ? vec3(0.086, 0.078, 0.059) : vB.y < 1.5 ? vec3(0.659, 0.149, 0.114) : vec3(0.55, 0.53, 0.48);
  gl_FragColor = vec4(c, a * vB.z * uSegA);
}`;

// ================================================================ brushwork
// The page seen as what it is, a globe with a point missing. uD is how far off the eye stands: at 1 it sits on the far pole and
// sees a flat map, further away it sees the globe itself, and uPhi is how far that has been turned over.
export const GLOBE_F = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D tIn, tNear; uniform vec3 uPaper;
uniform vec2 uQ, uC, uR2, uF2, uSpan; uniform float uRc, uPhi, uD, uSig, uBox, uNear, uPx1;
vec4 at(vec3 S) {
  float c = cos(uPhi), s = sin(uPhi); vec3 T = vec3(S.x, S.y * c + S.z * s, -S.y * s + S.z * c); vec2 z = T.xy / max(1.0 - T.z, 1e-4) * uRc, w = uR2 * z.x + uF2 * z.y, t = w / uBox + 0.5;
  float in_ = step(abs(t.x - 0.5), 0.499) * step(abs(t.y - 0.5), 0.499); vec3 k = texture2D(tIn, t).rgb; vec2 m = w / uNear, e = abs(m); k = mix(k, texture2D(tNear, m + 0.5).rgb, 1.0 - smoothstep(0.45, 0.495, max(e.x, e.y))); return vec4(mix(uPaper, k, in_), smoothstep(-0.05, 0.05, S.z));
}
void main() {
  vec2 p = uQ + uR2 * (vUv.x - 0.5) * uSpan.x + uF2 * (vUv.y - 0.5) * uSpan.y, r = (p - uC) / uRc, X = vec2(dot(r, uR2), dot(r, uF2)) * 2.0 / uSig;
  float d = uD, e = 1.0 + d, A = dot(X, X) + e * e, B = d * e, C = d * d - 1.0, q = B * B - A * C; vec3 c = uPaper; float far = smoothstep(1.02, 1.6, d);
  if (q > 0.0) {
    float s = sqrt(q), t1 = (B + s) / A, t0 = (B - s) / A; vec4 a = at(vec3(X * t1, d - t1 * e)), b = at(vec3(X * t0, d - t0 * e));
    c = mix(a.rgb, uPaper, 0.55 * far); if (far > 0.0) { vec3 n = mix(vec3(1.0), b.rgb / uPaper, far); c = min(c, c * n); c = mix(c, c * vec3(0.965, 0.955, 0.93), far * (0.4 + 0.6 * smoothstep(0.35, 0.0, q / (B * B)))); }
  }
  float f = fwidth(q) + 1e-6, rim = 1.0 - smoothstep(0.8, 1.8, abs(q) / f); c = mix(c, vec3(0.086, 0.078, 0.059), rim * far);
  gl_FragColor = vec4(c, 1.0);
}`;
export const QUAD_V = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const TENSOR_F = /* glsl */ `
precision highp float; uniform sampler2D tIn; uniform vec2 uPx; varying vec2 vUv;
vec3 s(float x, float y) { return min(texture2D(tIn, vUv + vec2(x, y) * uPx).rgb, vec3(1.4)); }
void main() {
  vec3 a = s(-1., -1.), b = s(0., -1.), c = s(1., -1.), d = s(-1., 0.), e = s(1., 0.), f = s(-1., 1.), g = s(0., 1.), h = s(1., 1.);
  vec3 X = (c + 2. * e + h - a - 2. * d - f) * 0.25, Y = (f + 2. * g + h - a - 2. * b - c) * 0.25;
  gl_FragColor = vec4(dot(X, X), dot(Y, Y), dot(X, Y), 1.0);
}`;
export const BLUR_F = /* glsl */ `
precision highp float; uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
void main() {
  vec4 c = texture2D(tIn, vUv) * 0.1964825;
  c += (texture2D(tIn, vUv + uDir * 1.41176) + texture2D(tIn, vUv - uDir * 1.41176)) * 0.2969069;
  c += (texture2D(tIn, vUv + uDir * 3.29412) + texture2D(tIn, vUv - uDir * 3.29412)) * 0.0944704;
  c += (texture2D(tIn, vUv + uDir * 5.17647) + texture2D(tIn, vUv - uDir * 5.17647)) * 0.0103814;
  gl_FragColor = c;
}`;
// Anisotropic Kuwahara filter (after Kyprianidis): eight overlapping sectors of an ellipse
// laid along the local flow, averaged in favour of the calmest. It is what makes strokes
// follow a branch or the edge of a hill.
export const KUWA_F = /* glsl */ `
precision highp float; uniform sampler2D tIn, tTen; uniform vec2 uPx; uniform float uSize; varying vec2 vUv;
void main() {
  vec4 mid = texture2D(tIn, vUv);
  float loose = mid.a;
#ifndef SKY
  if (loose < 0.06 || loose > 0.985) { gl_FragColor = mid; return; }
#else
  loose = 0.8;
#endif
  vec3 g = texture2D(tTen, vUv).xyz;
  float D = sqrt(max((g.x - g.y) * (g.x - g.y) + 4.0 * g.z * g.z, 0.0)), l1 = 0.5 * (g.x + g.y + D), l2 = 0.5 * (g.x + g.y - D);
  vec2 v = vec2(l1 - g.x, -g.z), t = length(v) > 1e-6 ? normalize(v) : vec2(0.0, 1.0);
  float A = l1 + l2 > 1e-7 ? (l1 - l2) / (l1 + l2) : 0.0;
  float R = uSize * mix(0.55, 1.25, loose);
  float a = R * clamp(1.0 + A, 0.1, 2.0), b = R * clamp(1.0 / (1.0 + A), 0.1, 2.0), st = R > 4.4 ? 1.5 : 1.0;
  mat2 SR = mat2(t.x * 0.5 / a, -t.y * 0.5 / b, t.y * 0.5 / a, t.x * 0.5 / b);
  float mx = sqrt(a * a * t.x * t.x + b * b * t.y * t.y), my = sqrt(a * a * t.y * t.y + b * b * t.x * t.x);
  vec4 m[8]; vec3 s[8];
  for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
  float zeta = 2.0 / R, eta = (zeta + cos(0.58)) / (sin(0.58) * sin(0.58));
  for (float y = -floor(my / st); y <= my / st; y += 1.0) for (float x = -floor(mx / st); x <= mx / st; x += 1.0) {
    vec2 o = vec2(x, y) * st, p = SR * o; float r2 = dot(p, p);
    if (r2 > 0.25) continue;
    vec4 q = texture2D(tIn, vUv + o * uPx);
#ifndef SKY
    if (q.a < 0.06) continue;                                  // paint does not smear into ink
#endif
    vec3 c = min(q.rgb, vec3(1.8)); float w[8], sum = 0.0, z, X = zeta - eta * p.x * p.x, Y = zeta - eta * p.y * p.y;
    z = max(0.0, p.y + X); w[0] = z * z; sum += w[0]; z = max(0.0, -p.x + Y); w[2] = z * z; sum += w[2];
    z = max(0.0, -p.y + X); w[4] = z * z; sum += w[4]; z = max(0.0, p.x + Y); w[6] = z * z; sum += w[6];
    p = 0.70710678 * vec2(p.x - p.y, p.x + p.y); X = zeta - eta * p.x * p.x; Y = zeta - eta * p.y * p.y;
    z = max(0.0, p.y + X); w[1] = z * z; sum += w[1]; z = max(0.0, -p.x + Y); w[3] = z * z; sum += w[3];
    z = max(0.0, -p.y + X); w[5] = z * z; sum += w[5]; z = max(0.0, p.x + Y); w[7] = z * z; sum += w[7];
    float e = exp(-3.125 * r2) / max(sum, 1e-6);
    for (int k = 0; k < 8; k++) { float f = w[k] * e; m[k] += vec4(c * f, f); s[k] += c * c * f; }
  }
  vec4 O = vec4(0.0);
  for (int k = 0; k < 8; k++) {
    if (m[k].w < 1e-5) continue;
    vec3 c = m[k].rgb / m[k].w, d = abs(s[k] / m[k].w - c * c);
    float w = 1.0 / (1.0 + pow(900.0 * (d.r + d.g + d.b), 4.0));
    O += vec4(c * w, w);
  }
#ifdef SKY
  loose = mid.a;
#endif
  gl_FragColor = vec4(O.w > 0.0 ? O.rgb / O.w : mid.rgb, loose);
}`;
// The small version for modest machines: four square sectors.
export const KUWA_LITE_F = /* glsl */ `
precision highp float; uniform sampler2D tIn, tTen; uniform vec2 uPx; uniform float uSize; varying vec2 vUv;
void main() {
  vec4 mid = texture2D(tIn, vUv);
  if (mid.a < 0.06) { gl_FragColor = mid; return; }
  vec3 best = mid.rgb; float bv = 1e9;
  for (int k = 0; k < 4; k++) {
    vec2 q = vec2(k == 0 || k == 3 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0); vec3 m = vec3(0.0), s = vec3(0.0);
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec3 c = texture2D(tIn, vUv + vec2(float(i), float(j)) * q * uPx * 1.25).rgb; m += c; s += c * c; }
    m /= 9.0; s = abs(s / 9.0 - m * m); float v = s.r + s.g + s.b; if (v < bv) { bv = v; best = m; }
  }
  gl_FragColor = vec4(best, mid.a);
}`;
export const BRIGHT_F = /* glsl */ `
precision highp float; uniform sampler2D tIn; varying vec2 vUv;
void main() { vec4 c = texture2D(tIn, vUv); float l = max(c.r, max(c.g, c.b)); float sky = smoothstep(0.94, 0.99, c.a);
  gl_FragColor = vec4(c.rgb * smoothstep(0.92, 1.5, l) * step(0.06, c.a), sky * smoothstep(0.55, 1.0, l)); }`;
export const RAYS_F = /* glsl */ `
precision highp float; uniform sampler2D tIn; uniform vec2 uSunS; varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec2 d = (uSunS - vUv) / 26.0, p = vUv + d * h(gl_FragCoord.xy); float s = 0.0, w = 1.0, t = 0.0;
  for (int i = 0; i < 26; i++) { s += texture2D(tIn, p).a * w; t += w; w *= 0.965; p += d; }
  gl_FragColor = vec4(vec3(s / t), 1.0); }`;
// Varnish: bristle marks combed along the flow and raked by a light, bloom, shafts of sun, grade.
export const FINAL_F = /* glsl */ `
precision highp float;
uniform sampler2D tIn, tTen, tBloom, tRays, uBrush; uniform vec2 uRes, uPx, uSunS;
uniform vec3 uSunNow, uPaper; uniform float uNeg, uBloomK, uRayK, uFlashK, uHurt, uVig, uSat, uBulge, uPoint, uOil, uOilS;
varying vec2 vUv; uniform float uPer, uPerT; uniform vec2 uPerC;
#ifndef TAPS
#define TAPS 4
#endif
void main() {
  vec2 q = vUv - 0.5, uv = 0.5 + q * (1.0 - uBulge * 0.22 * (1.0 - 2.4 * dot(q, q)));
  // The fifth way out of here is "perhaps": every way it might have gone, each in a pane of its own, as Metzinger or Duchamp would have it
  float lead = 0.0, pane = 0.0;
  if (uPer > 0.001) {
    float asp = uRes.x / uRes.y; vec2 d = (uv - uPerC) * vec2(asp, 1.0); float r = length(d), a = atan(d.y, d.x) / 6.2831853 + 0.5, k = a * 7.0 + 0.32 * sin(a * 12.566 + uPerT * 0.21) + uPerT * 0.055, id = mod(floor(k), 7.0), f = fract(k);
    float z = r * 4.2 + 0.55 * sin(id * 2.7 + 1.0) + 0.5 * (f - 0.5) * sin(id * 5.1), ring = floor(z), g = fract(z), s = fract(sin(id * 12.9 + ring * 78.2) * 437.5) - 0.5, s2 = fract(sin(id * 39.3 + ring * 11.1) * 143.7) - 0.5, on = uPer * smoothstep(0.075, 0.14, r);
    float ang = s * 0.95 * on, sc = 1.0 + s2 * 0.6 * on, c0 = cos(ang), s0 = sin(ang); vec2 p = vec2(c0 * d.x - s0 * d.y, s0 * d.x + c0 * d.y) * sc; uv = uPerC + p / vec2(asp, 1.0); uv = abs(uv); uv = 1.0 - abs(1.0 - uv);
    float px = uPx.y * 1.0, e = min(min(f, 1.0 - f) * 0.9 * r, min(g, 1.0 - g) / 4.2); lead = on * (1.0 - smoothstep(px * 1.0, px * 3.0, e)); pane = (s2 + s) * on;
  }
  vec4 t = texture2D(tIn, uv);
  vec3 c = t.rgb; float loose = smoothstep(0.02, 0.2, t.a);
  if (uOil > 0.0 && loose > 0.0) {
    vec3 g = texture2D(tTen, uv).xyz;
    float D = sqrt(max((g.x - g.y) * (g.x - g.y) + 4.0 * g.z * g.z, 0.0)); vec2 v = vec2(0.5 * (g.y - g.x + D), -g.z);
    vec2 f = length(v) > 2e-5 ? normalize(v) : normalize(vec2(0.86, 0.5)), n = vec2(-f.y, f.x), P = uv * uRes / uOilS / 300.0;
    float a = 0.0, b = 0.0;
    for (int i = -TAPS; i <= TAPS; i++) { vec2 o = f * float(i) * (0.0208 / float(TAPS)); a += texture2D(uBrush, P + o).b; b += texture2D(uBrush, P + o + n * 0.0042).b; }
    a /= float(2 * TAPS + 1); b /= float(2 * TAPS + 1);
    float oil = uOil * loose * mix(1.0, 0.5, smoothstep(0.93, 0.99, t.a));
    c *= 1.0 + (a - 0.5) * 0.34 * oil;
    c += (a - b) * 0.62 * oil * (0.25 + 0.75 * dot(c, vec3(0.33)));
  }
  float notInk = smoothstep(0.0, 0.1, t.a);
  c += texture2D(tBloom, uv).rgb * uBloomK * notInk;
  c += uSunNow * texture2D(tRays, uv).r * uRayK * notInk * (0.35 + 0.65 * smoothstep(0.9, 0.0, distance(uv, uSunS)));
  vec3 p = max(c, 0.0); p = p * (1.0 + p * 0.10) / (1.0 + p * 0.36) * 1.18;          // a soft shoulder
  float l = dot(p, vec3(0.3, 0.59, 0.11)); p = mix(vec3(l), p, uSat);
  c = mix(c, p, notInk);
  c = mix(c, c * mix(vec3(1.0), vec3(0.72, 0.70, 0.80), smoothstep(0.16, 0.62, dot(q, q)) * uVig), notInk);
  if (uPer > 0.001) { c = mix(c, c * (pane > 0.0 ? vec3(1.22, 1.02, 0.74) : vec3(0.74, 0.96, 1.26)), min(1.0, abs(pane) * 1.5)); c = mix(c, vec3(0.09, 0.07, 0.07), lead * 0.85); }
  if (uNeg > 0.001) { float y = dot(c, vec3(0.3, 0.59, 0.11)); vec3 neg = uPaper * (0.90 - 0.34 * (y - 0.45)) - (c - y) * 0.95; c = mix(mix(vec3(y), c, 0.85) * 0.85 + 0.15, clamp(neg, 0.0, 1.0), uNeg); }
  c += uFlashK * vec3(0.20, 0.17, 0.12);
  c = mix(c, vec3(0.62, 0.10, 0.08), uHurt * smoothstep(0.08, 0.5, dot(q, q)));
  gl_FragColor = vec4(c, 1.0);
}`;
