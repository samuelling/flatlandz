// GLSL for the painted views. One paint model shared by everything:
// a brush-stroke field bends the light terminator, shadows go cool and lights go warm,
// distance washes toward the sky, and a Kuwahara pass turns the frame into flat dabs.

export const COMMON_F = /* glsl */ `
precision highp float;
uniform sampler2D uBrush;
uniform vec3 uLightDir, uLightTint, uShadowTint, uSkyTint, uHaze, uCamPos;
uniform float uFog, uFogOff, uClipH, uClipLo, uTime;
varying vec3 vWorld, vNormal, vColor;
varying float vAO, vEmit;

uniform vec3 uPlayerPos;
// Is this fragment standing between the eye and the player? Used to open a ragged
// window in foliage so the craft is never hidden behind a tree.
bool veils() {
  vec3 pc = uPlayerPos - uCamPos; float L = length(pc); vec3 d = pc / L;
  vec3 f = vWorld - uCamPos; float t = dot(f, d);
  if (t <= 0.0 || t >= L - 1.3) return false;
  float r = length(f - d * t);
  return r < 1.5 + 1.1 * texture2D(uBrush, gl_FragCoord.xy / 113.0).r;
}
vec3 brushTri(vec3 p, vec3 n, float sc) {
  vec3 w = abs(n); w = w * w * w; w /= (w.x + w.y + w.z + 1e-5);
  return texture2D(uBrush, p.zy * sc).rgb * w.x + texture2D(uBrush, p.xz * sc).rgb * w.y + texture2D(uBrush, p.xy * sc).rgb * w.z;
}
vec3 paintShade(vec3 albedo, vec3 N, float ao, float emit, float shadow) {
  vec3 b = brushTri(vWorld, N, 0.17);
  vec3 b2 = brushTri(vWorld + 31.7, N, 0.047);
  float lit = dot(N, uLightDir) + (b.r - 0.5) * 0.85 + (b2.g - 0.5) * 0.6;
  float band = 0.55 * smoothstep(-0.22, 0.16, lit) + 0.45 * smoothstep(0.34, 0.66, lit);
  band *= mix(0.4, 1.0, smoothstep(0.25, 0.95, ao));
  band *= 1.0 - shadow;
  vec3 c = mix(albedo * uShadowTint, albedo * uLightTint, band);
  c *= 0.86 + 0.3 * b2.r;
  c += (b.b - 0.5) * 0.07;
  vec3 V = normalize(uCamPos - vWorld);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6) * smoothstep(-0.4, 0.5, N.y);
  c += uSkyTint * rim * 0.24;
  c = mix(c, albedo * 1.2 + vec3(0.16, 0.12, 0.04), emit);
  float d = max(0.0, length(uCamPos - vWorld) - uFogOff);
  c = mix(c, uHaze, 1.0 - exp(-d * uFog));
  return c;
}
`;

export const MESH_V = /* glsl */ `
attribute vec3 aColor; attribute float aAO; attribute float aEmit;
varying vec3 vWorld, vNormal, vColor; varying float vAO, vEmit;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz; vNormal = normalize(mat3(modelMatrix) * normal);
  vColor = aColor; vAO = aAO; vEmit = aEmit;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const MESH_F = COMMON_F + /* glsl */ `
uniform vec3 uCap; uniform float uFlash, uAlpha, uVeil; uniform vec3 uGhost;
void main() {
  if (vWorld.y > uClipH || vWorld.y < uClipLo) discard;
  if (uVeil > 0.5 && veils()) discard;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) {
    if (uClipH < 1e4) { gl_FragColor = vec4(uCap, 1.0); return; }   // the cut face
    N = -N;
  }
  vec3 c = paintShade(vColor, N, vAO, vEmit, gl_FrontFacing ? 0.0 : 0.6);
  c = mix(c, vec3(1.0, 0.93, 0.82), uFlash * 0.75);
  gl_FragColor = vec4(c, 1.0);
}`;

export const GHOST_F = COMMON_F + /* glsl */ `
uniform vec3 uGhost; uniform float uAlpha;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  float rim = pow(1.0 - abs(dot(N, V)), 1.6);
  vec3 b = brushTri(vWorld, N, 0.2);
  float a = uAlpha * (0.16 + 0.84 * rim) * (0.7 + 0.6 * b.r);
  vec3 c = mix(uGhost, vColor, 0.25) * (0.9 + 0.3 * b.g);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

const PROF = /* glsl */ `
uniform float uPlayerW;
float prof(float dw, float Rw) { float t = dw / Rw; return sqrt(max(0.0, 1.0 - t * t)); }
`;

export const PROP_V = PROF + /* glsl */ `
attribute vec3 aColor; attribute float aAO; attribute float aEmit;
attribute vec3 iPos; attribute vec3 iYSL; attribute vec2 iW;
varying vec3 vWorld, vNormal, vColor; varying float vAO, vEmit;
void main() {
  float k = prof(uPlayerW - iW.x, iW.y);
  float c = cos(iYSL.x), s = sin(iYSL.x);
  vec3 p = vec3(c * position.x - s * position.y, s * position.x + c * position.y, position.z) * (iYSL.y * k) + iPos + vec3(0.0, 0.0, iYSL.z * k);
  vec3 n = vec3(c * normal.x - s * normal.y, s * normal.x + c * normal.y, normal.z);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz; vNormal = normalize(mat3(modelMatrix) * n);
  vColor = aColor; vAO = aAO; vEmit = aEmit;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const DAUB_V = PROF + /* glsl */ `
attribute vec3 iPos; attribute vec3 iYSL; attribute vec2 iW;
attribute vec3 iOff; attribute vec3 iNor; attribute vec3 iCol; attribute vec4 iDaub;
uniform float uTime;
varying vec3 vWorld, vNormal, vColor; varying float vAO, vEmit; varying vec2 vUv;
void main() {
  float k = prof(uPlayerW - iW.x, iW.y);
  float c = cos(iYSL.x), s = sin(iYSL.x);
  vec3 off = vec3(c * iOff.x - s * iOff.y, s * iOff.x + c * iOff.y, iOff.z);
  vec3 n = vec3(c * iNor.x - s * iNor.y, s * iNor.x + c * iNor.y, iNor.z);
  vec3 centre = iPos + vec3(0.0, 0.0, iYSL.z * k) + off * (iYSL.y * k);
  float sway = sin(uTime * 1.1 + centre.x * 0.7 + centre.y * 0.9);
  vec4 wc = modelMatrix * vec4(centre, 1.0);
  vec4 vc = viewMatrix * wc;
  float ang = iDaub.y + sway * 0.07;
  vec2 pq = position.xy * vec2(iDaub.w, 1.0);
  vec2 q = vec2(cos(ang) * pq.x - sin(ang) * pq.y, sin(ang) * pq.x + cos(ang) * pq.y) * iDaub.x * k;
  vc.xy += q + vec2(sway * 0.03 * iDaub.x, 0.0);
  gl_Position = projectionMatrix * vc;
  vWorld = wc.xyz; vNormal = normalize(mat3(modelMatrix) * n);
  vColor = iCol; vAO = 1.0; vEmit = 0.0;
  float cell = iDaub.z;
  vUv = (vec2(mod(cell, 2.0), floor(cell / 2.0)) + position.xy + 0.5) * 0.5;
}`;

export const DAUB_F = COMMON_F + /* glsl */ `
uniform sampler2D uDaubs; uniform float uVeil;
varying vec2 vUv;
void main() {
  if (vWorld.y > uClipH || vWorld.y < uClipLo) discard;
  if (uVeil > 0.5 && veils()) discard;
  float a = texture2D(uDaubs, vUv).r;
  if (a < 0.42) discard;
  vec3 c = paintShade(vColor * (0.88 + 0.22 * a), normalize(vNormal), 1.0, 0.0, 0.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export const TERRAIN_F = COMMON_F + /* glsl */ `
uniform sampler2D uShadowTex;
uniform vec4 uCast[20];
uniform float uHalf;
void main() {
  if (vWorld.y > uClipH || vWorld.y < uClipLo) discard;
  vec2 g = vec2(vWorld.x, -vWorld.z);
  float sh = texture2D(uShadowTex, (g + uHalf) / (2.0 * uHalf)).r * 0.85;
  for (int i = 0; i < 20; i++) {
    float d = length(g - uCast[i].xy) / max(uCast[i].z, 0.01);
    sh = max(sh, uCast[i].w * (1.0 - smoothstep(0.45, 1.0, d)));
  }
  vec3 N = normalize(vNormal);
  vec3 b2 = texture2D(uBrush, g * 0.021).rgb;
  vec3 alb = vColor * (0.9 + 0.22 * b2.g);
  alb = mix(alb, alb * vec3(1.12, 1.04, 0.78), smoothstep(0.52, 0.7, b2.r) * 0.6);
  vec3 c = paintShade(alb, N, 1.0, 0.0, sh);
  gl_FragColor = vec4(c, 1.0);
}`;

export const SEA_F = COMMON_F + /* glsl */ `
void main() {
  vec2 g = vec2(vWorld.x, -vWorld.z);
  vec3 b = texture2D(uBrush, g * 0.012 + vec2(uTime * 0.006, uTime * 0.003)).rgb;
  vec3 b2 = texture2D(uBrush, g * 0.05 - vec2(uTime * 0.012, 0.0)).rgb;
  vec3 deep = vec3(0.13, 0.40, 0.50), mid = vec3(0.25, 0.60, 0.64), foam = vec3(0.92, 0.97, 0.94);
  float r = length(g);
  vec3 c = mix(mid, deep, smoothstep(50.0, 110.0, r) * 0.8 + (b.r - 0.5) * 0.7);
  c = mix(c, foam, smoothstep(0.66, 0.74, b2.g) * 0.5);
  c *= mix(uShadowTint, uLightTint, 0.72);
  c = mix(c, uSkyTint, 0.22);
  float d = max(0.0, length(uCamPos - vWorld) - uFogOff);
  c = mix(c, uHaze, 1.0 - exp(-d * uFog * 1.4));
  gl_FragColor = vec4(c, 1.0);
}`;

export const SKY_V = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
export const SKY_F = /* glsl */ `
precision highp float;
uniform sampler2D uBrush; uniform vec3 uZenith, uHorizon, uCloud, uLightDir, uLightTint; uniform float uTime;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float t = clamp(d.y, -0.2, 1.0);
  vec3 c = mix(uHorizon, uZenith, pow(smoothstep(-0.05, 0.9, t), 0.75));
  vec2 uv = d.xz / (abs(d.y) + 0.35);
  float n = texture2D(uBrush, uv * 0.11 + vec2(uTime * 0.0016, 0.0)).g;
  float n2 = texture2D(uBrush, uv * 0.31 + vec2(0.0, uTime * 0.001)).r;
  float cl = smoothstep(0.52, 0.68, n * 0.7 + n2 * 0.3) * smoothstep(-0.02, 0.25, d.y);
  c = mix(c, uCloud, cl * 0.85);
  float sun = pow(max(dot(d, uLightDir), 0.0), 24.0);
  c += uLightTint * sun * 0.25;
  c *= 0.97 + 0.06 * n2;
  gl_FragColor = vec4(c, 1.0);
}`;

export const CAP_F = /* glsl */ `
precision highp float;
uniform sampler2D uHeight; uniform float uClipH, uHalf;
varying vec3 vWorld;
void main() {
  vec2 g = vec2(vWorld.x, -vWorld.z);
  float h = texture2D(uHeight, (g + uHalf) / (2.0 * uHalf)).r;
  if (h < uClipH) discard;
  float l = fract((g.x + g.y) * 1.6);
  vec3 c = mix(vec3(0.945, 0.937, 0.894), vec3(0.66, 0.65, 0.60), step(0.84, l));
  gl_FragColor = vec4(c, 1.0);
}`;
export const CAP_V = /* glsl */ `
varying vec3 vWorld;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;

export const SPARK_V = /* glsl */ `
attribute vec4 aCol; attribute float aSize;
uniform float uPx;
varying vec4 vCol;
void main() {
  vCol = aCol;
  vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPx / max(0.1, -mv.z);
}`;
export const SPARK_F = /* glsl */ `
precision highp float;
uniform sampler2D uDaubs;
varying vec4 vCol;
void main() {
  float a = texture2D(uDaubs, gl_PointCoord * 0.5).r;
  if (a * vCol.a < 0.35) discard;
  gl_FragColor = vec4(vCol.rgb * (0.85 + 0.25 * a), 1.0);
}`;

export const POST_V = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const postF = (R) => /* glsl */ `
precision highp float;
uniform sampler2D tScene, uBrush;
uniform vec2 uTexel, uRes;
uniform float uWash, uPulse, uBulge;
uniform vec3 uBand;      // first person below three dimensions: band centre, band height, vertical squash
uniform vec3 uPaper;
varying vec2 vUv;
#define R ${R}
void main() {
  vec2 scr = vUv * uRes;
  vec3 br = texture2D(uBrush, scr / 620.0).rgb;
  // the lens swells in the middle while the world folds
  vec2 q0 = vUv - 0.5;
  vec2 base = 0.5 + q0 * (1.0 - uBulge * 0.3 * (1.0 - 2.4 * dot(q0, q0)));
  // An eye in a world of fewer than three dimensions receives less than a picture. The
  // frame is shown in a band, and every row of the band is drawn toward the horizon row:
  // at two dimensions the band is one line smeared tall, which is all a Flatlander gets.
  float yb = (base.y - uBand.x) / uBand.y;
  bool blind = abs(yb) > 0.5;
  base.y = 0.5 + yb * uBand.z;
  vec4 crisp = texture2D(tScene, base);
  vec2 uv = base + (br.rg - 0.5) * uTexel * 2.2;
#if R > 0
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
  for (int j = 0; j <= R; j++) for (int i = 0; i <= R; i++) {
    vec2 o = vec2(float(i), float(j)) * uTexel;
    vec3 c;
    c = texture2D(tScene, uv + o * vec2(-1.0, -1.0)).rgb; m0 += c; s0 += c * c;
    c = texture2D(tScene, uv + o * vec2( 1.0, -1.0)).rgb; m1 += c; s1 += c * c;
    c = texture2D(tScene, uv + o * vec2( 1.0,  1.0)).rgb; m2 += c; s2 += c * c;
    c = texture2D(tScene, uv + o * vec2(-1.0,  1.0)).rgb; m3 += c; s3 += c * c;
  }
  float n = float((R + 1) * (R + 1));
  m0 /= n; m1 /= n; m2 /= n; m3 /= n;
  s0 = abs(s0 / n - m0 * m0); s1 = abs(s1 / n - m1 * m1); s2 = abs(s2 / n - m2 * m2); s3 = abs(s3 / n - m3 * m3);
  float v0 = s0.r + s0.g + s0.b, v1 = s1.r + s1.g + s1.b, v2 = s2.r + s2.g + s2.b, v3 = s3.r + s3.g + s3.b;
  vec3 col = m0; float mv = v0;
  if (v1 < mv) { mv = v1; col = m1; }
  if (v2 < mv) { mv = v2; col = m2; }
  if (v3 < mv) { mv = v3; col = m3; }
#else
  vec3 col = texture2D(tScene, uv).rgb;
#endif
  col.r = mix(col.r, texture2D(tScene, 0.5 + (base - 0.5) * (1.0 + 0.014 * uBulge)).r, min(1.0, uBulge * 3.0) * 0.6);
  // alpha marks the page sheet lying in the scene: ink stays ink, it is not painted over
  col = mix(crisp.rgb, col, crisp.a);
  // a little saturation and the tooth of the canvas
  float l = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(vec3(l), col, 1.12);
  col *= 0.95 + 0.1 * br.b;
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 0.32;
  col += uPulse * vec3(0.10, 0.08, 0.05);
  col = mix(col, uPaper, uWash);
  if (blind) col = uPaper;
  gl_FragColor = vec4(col, 1.0);
}`;


// The page as a sheet of paper lying in the painted world, at the height of your slice.
// As the third axis opens the paper is eaten away in ragged patches anchored to the
// ground; the ink outlives the paper, so for a while the outlines float on the bodies
// they were cut from.
export const SHEET_V = /* glsl */ `
varying vec2 vUv; varying vec2 vG;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vG = vec2(wp.x, -wp.z);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
export const SHEET_F = /* glsl */ `
precision highp float;
uniform sampler2D uPage, uBrush;
uniform float uPaperA, uInkA, uTime;
uniform vec3 uPaper;
varying vec2 vUv; varying vec2 vG;
void main() {
  vec4 t = texture2D(uPage, vUv);
  float n = texture2D(uBrush, vG * 0.031 + vec2(uTime * 0.004, 0.0)).g * 0.62 + texture2D(uBrush, vG * 0.097 + 3.7).r * 0.38;
  n = clamp((n - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  float th = mix(1.2, -0.2, uPaperA);
  float pa = smoothstep(th - 0.04, th + 0.04, n);
  float deckle = 1.0 - smoothstep(th + 0.04, th + 0.11, n);
  vec3 paper = mix(uPaper, uPaper * vec3(0.80, 0.78, 0.72), deckle * step(uPaperA, 0.995));
  vec3 col = mix(paper, t.rgb, t.a);
  float ia = t.a * uInkA;
  float a = max(pa, ia);
  if (a < 0.01) discard;
  col = mix(t.rgb, col, pa);
  gl_FragColor = vec4(col, a);
}`;
