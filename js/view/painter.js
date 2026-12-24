// Draws the world. Above two dimensions it is a painting: the valley, lit from ahead, run
// through a brush that follows its forms. At two and below it is a page: the same meshes
// cut level at your height and drawn in ink. Between two and three you live in a slab.
// The world is cut off above it, and below it lies the page itself, a sheet of paper that
// sinks through the valley like a falling tide as the third axis opens.
import * as THREE from '../../vendor/three.min.js';
import { clamp, lerp, smooth, smoother, damp, rng, TAU, W_MAX, qAxis, qMul } from '../core.js';
import { L, COLS, NC, HALF, baseOf } from '../land.js';
import { models, atlas } from './assets.js';
import { Bag, slice } from '../slice.js';
import * as S from './glsl.js';

THREE.ColorManagement.enabled = false;
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const g2t = (x, y, h, o) => o.set(x, h, -y);
const SLOTS = 11;

// winter, summer, autumn
const LOOK = [
  { sun: [0.86, 0.70, 0.62], amb: [0.33, 0.40, 0.62], bounce: [0.30, 0.33, 0.48], fog: [0.70, 0.73, 0.87], fogSun: [0.98, 0.85, 0.80], zen: [0.36, 0.48, 0.76], mid: [0.64, 0.72, 0.90], hor: [0.94, 0.86, 0.90], glow: [1.04, 0.86, 0.78], cl: [1.02, 0.98, 0.99], cd: [0.62, 0.66, 0.84], hn: [0.30, 0.38, 0.52], hf: [0.62, 0.68, 0.86], snow: 1, cover: 0.52, rays: 0.32 },
  { sun: [1.34, 1.13, 0.74], amb: [0.40, 0.55, 0.74], bounce: [0.34, 0.40, 0.22], fog: [0.66, 0.82, 0.86], fogSun: [1.12, 1.0, 0.72], zen: [0.12, 0.38, 0.70], mid: [0.38, 0.66, 0.86], hor: [0.86, 0.92, 0.84], glow: [1.10, 0.97, 0.68], cl: [1.06, 1.02, 0.92], cd: [0.54, 0.64, 0.80], hn: [0.13, 0.31, 0.24], hf: [0.42, 0.60, 0.72], snow: 0, cover: 0.52, rays: 0.42 },
  { sun: [1.46, 0.95, 0.50], amb: [0.46, 0.43, 0.66], bounce: [0.46, 0.31, 0.20], fog: [0.90, 0.68, 0.58], fogSun: [1.26, 0.82, 0.44], zen: [0.24, 0.28, 0.56], mid: [0.70, 0.52, 0.62], hor: [1.04, 0.75, 0.48], glow: [1.22, 0.72, 0.34], cl: [1.12, 0.84, 0.64], cd: [0.52, 0.42, 0.60], hn: [0.32, 0.16, 0.17], hf: [0.60, 0.44, 0.58], snow: 0, cover: 0.56, rays: 0.55 },
];

// which marks clothe which crown: species, atlas cells, how many, how big
const TREES = {
  oak_a: { crown: 'canopy_a', sp: 0, cells: [0, 1, 2, 3], n: 120, size: [1.9, 3.1] },
  oak_b: { crown: 'canopy_b', sp: 0, cells: [0, 1, 2, 3], n: 120, size: [1.9, 3.1] },
  birch: { crown: 'canopy_c', sp: 1, cells: [4, 5], n: 92, size: [1.4, 2.3] },
  pine: { crown: 'pine_body', sp: 2, cells: [6, 7], n: 130, size: [1.7, 2.8] },
  bush: { crown: 'bush', sp: 3, cells: [4, 5, 0], n: 30, size: [0.7, 1.3] },
};

export function pageView(W, H) {
  const s = clamp(Math.min(W / 38, H / 46), 7, 30), below = H > W ? 17 : 9.5;
  return { s, yc: H / s / 2 - below };
}

const instanced = (base, cap, spec) => {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  for (const [k, n] of Object.entries(spec)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  return g;
};
const geoOf = (m) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('aN', new THREE.BufferAttribute(m.nor, 4, true));
  g.setAttribute('aC', new THREE.BufferAttribute(m.col, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  return g;
};

// Many copies of one model, each with its own place, turn, stretch and mood.
class Swarm {
  constructor(P, model, cap, o = {}) {
    this.cap = cap; this.n = 0;
    this.geo = instanced(geoOf(model), cap, { iP: 3, iS: 3, iQ: 4, iM: 4 });
    const a = this.geo.attributes; this.P = a.iP.array; this.S = a.iS.array; this.Q = a.iQ.array; this.M = a.iM.array;
    const ex = { uIrid: { value: o.irid ?? 1 }, uTrans: { value: o.trans ?? 0.1 }, uGloss: { value: o.gloss ?? 0.5 }, uFlex: (this.flex = { value: 0 }) };
    P.solid(P.paint, this.geo, S.BODY_V, S.BODY_F, ex, 0, o.orb ? { ORB: 1 } : {});
    if (o.shadow !== false) P.put(P.shade, this.geo, P.mat(S.BODY_V, S.DEPTH_F, ex, { side: THREE.DoubleSide }));
    if (o.line !== false) P.lines.push(P.put(P.paint, this.geo, P.mat(S.LINE_V, S.LINE_F, ex, { side: THREE.BackSide }), 1));
    if (o.page !== false) P.caps(o.layer ?? 2, this.geo, S.BODY_V, S.BODY_F, ex);
    if (o.ghost) {
      this.gn = 0; this.gg = instanced(geoOf(model), cap, { iP: 3, iS: 3, iQ: 4, iM: 4 });
      P.put(P.paint, this.gg, P.mat(S.BODY_V, S.GHOST_F, ex, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 6);
    }
  }
  clear() { this.n = 0; if (this.gg) this.gn = 0; }
  add(x, y, h, sx, sy, sz, q, a, b, c, d, ghost) {
    const g = ghost ? this.gg : null, i = ghost ? this.gn : this.n;
    if (i >= this.cap || (ghost && !g)) return;
    const A = ghost ? g.attributes : null, P = A ? A.iP.array : this.P, S_ = A ? A.iS.array : this.S, Q = A ? A.iQ.array : this.Q, M = A ? A.iM.array : this.M;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = h; S_[i * 3] = sx; S_[i * 3 + 1] = sy; S_[i * 3 + 2] = sz;
    Q[i * 4] = q[0]; Q[i * 4 + 1] = q[1]; Q[i * 4 + 2] = q[2]; Q[i * 4 + 3] = q[3]; M[i * 4] = a; M[i * 4 + 1] = b; M[i * 4 + 2] = c; M[i * 4 + 3] = d;
    if (ghost) this.gn++; else this.n++;
  }
  commit() {
    const up = (g, n) => { g.instanceCount = n; if (n) for (const k of ['iP', 'iS', 'iQ', 'iM']) { const t = g.attributes[k]; t.clearUpdateRanges(); t.addUpdateRange(0, n * t.itemSize); t.needsUpdate = true; } };
    up(this.geo, this.n); if (this.gg) up(this.gg, this.gn);
  }
}

export class Painter {
  constructor(canvas, img, quality = 2, phone = false) {
    // On a phone the page is drawn at the screen's own 3x, where antialiasing by brute force buys nothing.
    this.phone = phone; this.step_ = 0; this.fine = 2; this.u = 1; this.e = 0;
    const R = (this.r = new THREE.WebGLRenderer({ canvas, antialias: !phone, alpha: false, stencil: false, powerPreference: 'high-performance' }));
    R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.setPixelRatio(1); R.autoClear = false; R.info.autoReset = false;
    this.quality = quality; this.ms = 16; this.slow = 0; this.adapt = true; this.time = 0;
    this.paint = new THREE.Scene(); this.shade = new THREE.Scene(); this.page = new THREE.Scene(); this.sky = new THREE.Scene();
    // on the page, sections are laid one kind over another: crowns, then stone and trunks, then bodies, then what is inside them
    this.lines = []; this.cuts = [];
    this.layers = ['crown', 'still', 'body', 'core'].map(() => ({ scene: new THREE.Scene() })); this.top = new THREE.Scene();
    for (const s of [this.paint, this.shade, this.page, this.sky, this.top, ...this.layers.map((l) => l.scene)]) s.matrixWorldAutoUpdate = false;
    this.cam = new THREE.PerspectiveCamera(50, 1, 0.3, 900); this.pcam = new THREE.PerspectiveCamera(5, 1, 10, 900);
    this.lcam = new THREE.OrthographicCamera(-50, 50, 34, -34, 1, 260);
    this.cx = 0; this.ch = 5; this.yaw = 0; this.gyro = 0; this.shift = [0, 0];

    const brush = new THREE.DataTexture(img.brush.data, img.brush.n, img.brush.n); brush.wrapS = brush.wrapT = THREE.RepeatWrapping; brush.minFilter = THREE.LinearMipmapLinearFilter; brush.magFilter = THREE.LinearFilter; brush.generateMipmaps = true; brush.anisotropy = 4; brush.needsUpdate = true;
    const at = new THREE.CanvasTexture(atlas()); at.anisotropy = 4;
    this.shadowSize = quality > 1 ? 1536 : 1024; this.nearD = phone ? 74 : 122; this.farD = phone ? 250 : 340;
    this.srt = new THREE.WebGLRenderTarget(this.shadowSize, this.shadowSize, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.srt.depthTexture = new THREE.DepthTexture(this.shadowSize, this.shadowSize, THREE.UnsignedIntType);
    const az = 0.40, el = 0.40, sun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const v = (x) => ({ value: x }), v3 = () => v(new THREE.Vector3());
    this.U = {
      uTime: v(0), uWv: v(0), uOrigin: v(0), uBend: v(new THREE.Vector2()), uCam: v3(), uBrush: v(brush), uAtlas: v(at), uShadow: v(this.srt.depthTexture), uShadowM: v(new THREE.Matrix4()), uShadowOn: v(1), uShadowT: v(1 / this.shadowSize),
      uSun: v(sun), uSunNow: v3(), uSeas: v(['sun', 'amb', 'bounce', 'fog', 'fogSun'].flatMap((k) => LOOK.map((l) => V3(l[k])))), uFan: v(0), uPaper: v(new THREE.Vector3(1, 1, 0.973)), uFog: v(0.0062), uFogOff: v(0),
      uClipHi: v(1e4), uFloor: v(-1e3), uInk: v(0), uDpr: v(1), uLight: v([0, 1, 2, 3].map(() => new THREE.Vector4())), uLightCol: v([0, 1, 2, 3].map(() => new THREE.Vector3())),
      uSolid: v(0), uSlit: v(1e6), uSlitX: v(0), uFade: v(1), uNear: v(0), uFrame: v(0), uHalf: v(HALF), uRes: v(new THREE.Vector2(1, 1)), uSegA: v(1), uWash: v3(),
      uSkyW: v(null), uSkyS: v(null), uSkyF: v(null), uSkyYaw: v(0), uSkyFan: v(0), uSkyW0: v(0), uSkyPaper: v(0),
    };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.bakeSky();
    this.card = new THREE.BufferGeometry(); this.card.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); this.card.setIndex([0, 1, 2, 0, 2, 3]);
    this.buildLand(); this.buildInk(); this.buildProps(); this.buildGrass(); this.buildBodies(); this.buildLoose(); this.buildPost();
  }

  // a solid that may be cut: two materials, the second fills its cut face level with the cut
  solid(scene, geo, vs, fs, ex, order, defs = {}) {
    const a = this.mat(vs, fs, ex, { side: THREE.DoubleSide, defines: { ...defs } }), b = this.mat(vs, fs, ex, { side: THREE.DoubleSide, defines: { ...defs, CUT: 1 } }), m = this.put(scene, geo, a, order);
    this.cuts.push([m, a, b]); return m;
  }
  mat(vs, fs, extra = {}, o = {}) { return new THREE.ShaderMaterial({ uniforms: { ...this.U, ...extra }, vertexShader: vs, fragmentShader: fs, ...o }); }
  put(scene, geo, mat, order = 0) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; scene.add(m); return m; }
  // the cut faces of a solid on the page: lay down depth first, then ink whatever inside faces are left showing
  caps(layer, geo, vs, fs, ex) {
    const s = this.layers[layer].scene;
    this.put(s, geo, this.mat(vs, fs, ex, { defines: { PAGE: 1 }, side: THREE.DoubleSide, transparent: true, colorWrite: false }), 1);
    this.put(s, geo, this.mat(vs, fs, ex, { defines: { PAGE: 1 }, side: THREE.BackSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 2);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); if (target) this.r.clear(true, false, false); this.r.render(this.qs, this.qc); }

  bakeSky() {
    const w = this.quality > 0 ? 2048 : 1024, o = { type: THREE.HalfFloatType, depthBuffer: false }, t0 = new THREE.WebGLRenderTarget(w / 2, w / 4, o), t1 = t0.clone();
    const px = { value: new THREE.Vector2(1 / w, 2 / w) }, pm = (fs, u) => new THREE.ShaderMaterial({ vertexShader: S.QUAD_V, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.skies = LOOK.map((k, i) => {
      const rt = new THREE.WebGLRenderTarget(w, w / 2, { ...o }), out = new THREE.WebGLRenderTarget(w, w / 2, { depthBuffer: false });
      const m = new THREE.ShaderMaterial({ vertexShader: S.QUAD_V, fragmentShader: S.SKYBAKE_F, depthTest: false, depthWrite: false, uniforms: { uBrush: this.U.uBrush, uSun: this.U.uSun, uZen: { value: V3(k.zen) }, uMid: { value: V3(k.mid) }, uHor: { value: V3(k.hor) }, uGlow: { value: V3(k.glow) }, uCloudL: { value: V3(k.cl) }, uCloudD: { value: V3(k.cd) }, uHillN: { value: V3(k.hn) }, uHillF: { value: V3(k.hf) }, uSnow: { value: k.snow }, uCover: { value: k.cover }, uSeed: { value: i * 3.7 + 1.3 } } });
      this.pass(m, rt); m.dispose();
      const T = pm(S.TENSOR_F, { tIn: { value: rt.texture }, uPx: px }), B = pm(S.BLUR_F, { tIn: { value: t1.texture }, uDir: { value: new THREE.Vector2(2.6 / w, 0) } }), K = pm(S.KUWA_F, { tIn: { value: rt.texture }, tTen: { value: t1.texture }, uPx: px, uSize: { value: 5.2 * w / 2048 } }); K.defines = { SKY: 1 };
      this.pass(T, t1); this.pass(B, t0); B.uniforms.tIn.value = t0.texture; B.uniforms.uDir.value.set(0, 5.2 / w); this.pass(B, t1); this.pass(K, out);
      for (const q of [T, B, K]) q.dispose(); rt.dispose();
      return out.texture;
    });
    t0.dispose(); t1.dispose();
    [this.U.uSkyW.value, this.U.uSkyS.value, this.U.uSkyF.value] = this.skies;
    this.r.setRenderTarget(null);
    this.put(this.sky, new THREE.SphereGeometry(1, 32, 20), this.mat(S.SKY_V, S.SKY_F, {}, { side: THREE.BackSide, depthTest: false, depthWrite: false }));
  }

  // ================================================================ ground
  buildLand() {
    const R = L + 1, idx = new Uint16Array((R - 1) * (NC - 1) * 6);
    let k = 0;
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < NC - 1; i++) { const a = j * NC + i, b = a + 1, c = a + NC, d = c + 1; idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = c; }
    const ix = new THREE.BufferAttribute(idx, 1), land = this.mat(S.LAND_V, S.LAND_F, {}, { side: THREE.DoubleSide });
    this.slots = [];
    for (let i = 0; i < SLOTS; i++) {
      const g = new THREE.BufferGeometry(); g.setIndex(ix);
      for (const n of ['position', 'aH', 'aGx', 'aGy']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(R * NC * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const tex = new THREE.DataTexture(new Float32Array(73 * (L + 3) * 4), 73, L + 3, THREE.RGBAFormat, THREE.FloatType), ex = { uH: { value: tex }, uY0: { value: 0 } };
      const sheet = this.mat(S.SHEET_V, S.SHEET_F, ex, { side: THREE.DoubleSide, transparent: true, blending: THREE.NoBlending }), sheetP = this.mat(S.SHEET_V, S.SHEET_F, ex, { defines: { PAGE: 1 }, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false });
      this.slots.push({ i: null, g, tex, ex, land: this.put(this.paint, g, land), sheet: this.put(this.paint, g, sheet, 1), page: this.put(this.page, g, sheetP, 0) });
    }
  }

  fillSlot(sl, s) {
    const R = L + 1, A = sl.g.attributes, P = A.position.array, H = A.aH.array, X = A.aGx.array, Y = A.aGy.array;
    for (let j = 0; j < R; j++) for (let c = 0; c < NC; c++) {
      const o = (j * NC + c) * 3, q = (j + 1) * NC + c, cl = c > 0 ? 1 : 0, cr = c < NC - 1 ? 1 : 0, dx = COLS[c + cr] - COLS[c - cl];
      P[o] = COLS[c]; P[o + 1] = s.y0 + j;
      for (let k = 0; k < 3; k++) { const Z = s.H[k]; H[o + k] = Z[q]; X[o + k] = (Z[q + cr] - Z[q - cl]) / dx; Y[o + k] = (Z[q + NC] - Z[q - NC]) / 2; }
    }
    for (const n in A) A[n].needsUpdate = true;
    const T = sl.tex.image.data, c0 = COLS.indexOf(-36);
    for (let j = 0; j < L + 3; j++) for (let c = 0; c < 73; c++) for (let k = 0; k < 3; k++) T[(j * 73 + c) * 4 + k] = s.H[k][j * NC + c0 + c];
    sl.tex.needsUpdate = true; sl.ex.uY0.value = s.y0;
    sl.i = s.i; sl.s = s; sl.key = null; sl.segs = new Bag(1024);
  }

  // ================================================================ trees, stones
  buildProps() {
    const spec = { iA: 4, iB: 4 };
    this.sets = {};
    const solid = (kind, model, set, cap, style, snow, shadow) => {
      const g = instanced(geoOf(models[model]), cap, spec), ex = { uStyle: { value: style }, uSnow: { value: snow } };
      if (set === 'page') this.caps(1, g, S.PROP_V, S.PROP_F, ex); else this.solid(this.paint, g, S.PROP_V, S.PROP_F, ex);
      ((this.sets[kind] ||= {})[set] ||= []).push(g);
      if (shadow) { const c = instanced(geoOf(models[models[model + '_lo'] ? model + '_lo' : model]), 260, spec); this.put(this.shade, c, this.mat(S.PROP_V, S.DEPTH_F, ex, { side: THREE.DoubleSide })); (this.sets[kind].shade ||= []).push(c); }
    };
    const rnd = rng(31);
    for (const [k, T] of Object.entries(TREES)) {
      if (k !== 'bush') { solid(k, k[0] === 'o' ? k : k + '_lo', 'near', 420, 4, 0.5, true); solid(k, k + '_lo', 'far', 900, 4, 0.5); solid(k, k, 'page', 120, 4, 0); }
      const lift = { value: models[T.crown].h || 0 }, ex = { uSpecies: { value: T.sp }, uLift: lift, uPack: { value: T.sp === 2 ? 0.86 : 0.80 } };
      const crown = (model, set, cap, shadow) => {
        const g = instanced(geoOf(models[model]), cap, spec);
        if (set === 'page') this.caps(0, g, S.CROWN_V, S.CROWN_F, { ...ex, uPack: { value: 1 } }); else this.solid(this.paint, g, S.CROWN_V, S.CROWN_F, ex);
        ((this.sets[k] ||= {})[set] ||= []).push(g);
        if (shadow) { const c = instanced(geoOf(models[model]), 260, spec); this.put(this.shade, c, this.mat(S.CROWN_V, S.DEPTH_F, { ...ex, uPack: { value: 1.02 } }, { side: THREE.DoubleSide })); (this.sets[k].shade ||= []).push(c); }
      };
      crown(T.crown + '_lo', 'near', 420, true); crown(T.crown + '_lo', 'far', 900); crown(T.crown, 'page', 120);
      const cards = this.leafCards(models[T.crown], T, rnd);
      for (const [set, cap, part, grow] of [['near', 420, 1, 1], ['far', 900, 0.28, 1.8]]) {
        const g = instanced(cards, cap, spec); g.setDrawRange(0, Math.floor(T.n * part) * 6);
        this.put(this.paint, g, this.mat(S.LEAF_V, S.LEAF_F, { ...ex, uGrow: { value: grow } }, { side: THREE.DoubleSide }));
        this.sets[k][set].push(g);
      }
    }
    for (const k of ['rock_a', 'rock_b', 'rock_c']) { solid(k, k, 'near', 160, 6, 1, true); solid(k, k, 'far', 160, 6, 1); solid(k, k, 'page', 160, 6, 0); }
    solid('arch', 'arch', 'near', 3, 6, 1, true); solid('arch', 'arch', 'far', 3, 6, 1); solid('arch', 'arch', 'page', 3, 6, 0);
    solid('stake', 'stake', 'near', 24, 4, 0.3, true); solid('stake', 'stake', 'far', 24, 4, 0.3); solid('stake', 'stake', 'page', 24, 4, 0);
  }

  // Dabs of leaves scattered evenly over the skin of a crown.
  leafCards(m, T, r) {
    const n = m.idx.length / 3, cum = new Float32Array(n), P = m.pos, I = m.idx;
    let tot = 0;
    for (let t = 0; t < n; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      tot += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cum[t] = tot;
    }
    const N = T.n, pos = new Float32Array(N * 12), aP = new Float32Array(N * 12), aNn = new Float32Array(N * 12), aR = new Float32Array(N * 16), idx = new Uint16Array(N * 6);
    const order = Array.from({ length: N }, (_, i) => i).sort(() => r() - 0.5);
    for (let i = 0; i < N; i++) {
      const pick = ((order[i] + r()) / N) * tot;
      let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < pick) lo = mid + 1; else hi = mid; }
      let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v, A = I[lo * 3], B = I[lo * 3 + 1], C = I[lo * 3 + 2], q = [0, 0, 0], nn = [0, 0, 0];
      for (let k = 0; k < 3; k++) { q[k] = P[A * 3 + k] * w + P[B * 3 + k] * u + P[C * 3 + k] * v; nn[k] = (m.nor[A * 4 + k] * w + m.nor[B * 4 + k] * u + m.nor[C * 4 + k] * v) / 127; }
      const size = lerp(T.size[0], T.size[1], r()), turn = T.sp === 2 ? (r() - 0.5) * 0.7 : r() * TAU, cell = T.cells[(r() * T.cells.length) | 0], tone = r(), out = T.sp === 2 ? 1.0 : 0.94;
      for (let k = 0; k < 4; k++) {
        const o = (i * 4 + k) * 3; pos[o] = k === 1 || k === 2 ? 0.5 : -0.5; pos[o + 1] = k > 1 ? 0.5 : -0.5;
        for (let j = 0; j < 3; j++) { aP[o + j] = q[j] * out; aNn[o + j] = nn[j]; }
        aR.set([size, turn, cell, tone], (i * 4 + k) * 4);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.BufferAttribute(aP, 3)); g.setAttribute('aNn', new THREE.BufferAttribute(aNn, 3)); g.setAttribute('aR', new THREE.BufferAttribute(aR, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  buildGrass() {
    this.grassCap = 9000; this.grass = instanced(this.card, this.grassCap, { iA: 4, iB: 4 });
    this.put(this.paint, this.grass, this.mat(S.GRASS_V, S.GRASS_F, {}, { side: THREE.DoubleSide }));
  }
  grassOf(s, land) {
    const r = rng(s.i * 977 + 5), out = [], n = 2300;
    for (let i = 0; i < n; i++) {
      const x = (r() * 2 - 1) * (r() < 0.7 ? 24 : 40), y = s.y0 + r() * L, g = land.ground3(s, x, y);
      if (g[1] < 0.3) continue;
      const s1 = land.ground3(s, x + 0.9, y)[1], s2 = land.ground3(s, x, y + 0.9)[1]; if (Math.hypot(s1 - g[1], s2 - g[1]) > 0.62) continue;
      const reed = g[1] < 1.0, patch = land.nz.n2(x * 0.16 + 9, y * 0.16), fl = !reed && patch > 0.62 && r() < 0.42;
      out.push([x, y, fl ? 0.8 + r() * 0.5 : reed ? 1.5 + r() * 1.3 : 0.8 + r() * 0.9 + patch * 0.5, (fl ? 10 : 8 + ((r() * 2) | 0)) + r() * 0.98, g[0], g[1], g[2], r()]);
    }
    return out;
  }

  // Bring the drawn world in line with the strips the rules have built.
  sync(G) {
    const land = G.land, first = Math.floor((G.Y - 14) / L);
    if (this.ver !== land.version || this.first !== first || this.q_ !== this.quality) {
      this.ver = land.version; this.first = first; this.q_ = this.quality; this.stale = true;
      const want = (this.want_ = []);
      for (let i = first; i < first + SLOTS; i++) if (land.strips.has(i)) want.push(i);
      const free = this.slots.filter((sl) => sl.i === null || !want.includes(sl.i) || sl.s !== land.strips.get(sl.i));
      for (const i of want) if (!this.slots.some((sl) => sl.i === i && sl.s === land.strips.get(i))) { const sl = free.pop(); if (sl) this.fillSlot(sl, land.strips.get(i)); }
      for (const sl of this.slots) { const on = want.includes(sl.i) && land.strips.get(sl.i) === sl.s; sl.land.visible = sl.sheet.visible = sl.page.visible = on; }
      const A = this.grass.attributes.iA.array, B = this.grass.attributes.iB.array; let k = 0;
      for (const i of want) {
        if (i > first + (this.phone ? 2 : 3)) break;
        const s = land.strips.get(i); s.grass ||= this.grassOf(s, land);
        const every = [3, 2, 1][this.quality];
        for (let j = 0; j < s.grass.length && k < this.grassCap; j += every) { const t = s.grass[j]; A[k * 4] = t[0]; A[k * 4 + 1] = t[1]; A[k * 4 + 2] = t[2] * (every > 1 ? 1.25 : 1); A[k * 4 + 3] = t[3]; B[k * 4] = t[4]; B[k * 4 + 1] = t[5]; B[k * 4 + 2] = t[6]; B[k * 4 + 3] = t[7]; k++; }
      }
      this.grass.instanceCount = k; this.grass.attributes.iA.needsUpdate = this.grass.attributes.iB.needsUpdate = true;
    }
    if (this.stale || (this.step_++ & 7) === 0) this.cull(G);
  }

  // Decide who is worth drawing: near ones with all their leaves, far ones as stand-ins, nothing outside the picture.
  cull(G) {
    this.stale = false;
    const land = G.land, cam = this.cam, tau = clamp(G.vd - 2, 0, 1), cy = -cam.position.z, thin = [0.45, 0.75, 1][this.quality], pageOn = tau < 0.06, all = this.seeAll;
    const M = (this._vp ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, px = cam.projectionMatrix.elements[0], py = cam.projectionMatrix.elements[5], bx = this.bend[0] * this.tilt, bh = this.bend[1] * this.tilt, Y0 = G.P.p[1];
    // is a ball of radius r, standing on the ground at (x, y), anywhere in the picture?
    const sees = (x, y, r) => { const d = Math.max(0, y - Y0), X = x + bx * d * d, H = 7 + bh * d * d, w = M[3] * X + M[7] * H - M[11] * y + M[15]; return w > -r && Math.abs(M[0] * X + M[4] * H - M[8] * y + M[12]) < w + r * px && Math.abs(M[1] * X + M[5] * H - M[9] * y + M[13]) < w + r * py; };
    const n = (this.cnt ||= {});
    for (const kind in this.sets) for (const set in this.sets[kind]) n[kind + set] = 0;
    for (const i of this.want_ || []) {
      const inst = land.strips.get(i); if (!inst) continue;
      for (const kind in inst.inst) {
        const sets = this.sets[kind]; if (!sets) continue;
        for (const p of inst.inst[kind]) {
          if (!p.r && p.seed > thin && kind !== 'arch' && kind !== 'stake') continue;
          const dy = p.y - cy, big = kind === 'arch' ? 24 : 11, put = (set) => {
            const gs = sets[set], k = n[kind + set]; if (!gs || k >= gs[0].attributes.iA.count) return;
            for (const g of gs) { const A = g.attributes.iA.array, B = g.attributes.iB.array, o = k * 4; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.yaw; A[o + 3] = p.s; B[o] = p.g[0]; B[o + 1] = p.g[1]; B[o + 2] = p.g[2]; B[o + 3] = p.seed; }
            n[kind + set]++;
          };
          if (pageOn && Math.abs(p.x) < HALF + 9 && p.y < G.Y + 100) put('page');
          if (tau <= 0) continue;
          if (all || (dy < this.farD && sees(p.x, p.y, big))) put(dy < this.nearD ? 'near' : 'far');
          // the low sun throws shadows a long way, toward you and to the left
          if (this.quality > 0 && p.y < Y0 + 72 && p.y > Y0 - 16 && sees(p.x - 9, p.y - 16, big + (all ? 70 : 19))) put('shade');
        }
      }
    }
    for (const kind in this.sets) for (const set in this.sets[kind]) for (const g of this.sets[kind][set]) { const k = n[kind + set]; g.instanceCount = k; for (const a of ['iA', 'iB']) { const t = g.attributes[a]; t.clearUpdateRanges(); if (k) { t.addUpdateRange(0, k * 4); t.needsUpdate = true; } } }
  }

  // ================================================================ bodies
  buildBodies() {
    const B = (this.body = {}), mk = (n, cap, o) => (B[n] = new Swarm(this, models[n], cap, o));
    mk('craft', 1, { irid: 0, trans: 0.35, gloss: 0.35 }); mk('gyro', 6, { irid: 0, gloss: 1.2 });
    mk('glome', 90, { ghost: true, trans: 0.3 }); mk('nucleus', 130, { irid: 0, ghost: true, layer: 3 }); mk('shard', 28, { irid: 0.5, gloss: 1.2, ghost: true });
    mk('ring', 14, { ghost: true }); mk('keep', 10, { ghost: true, trans: 0.25 }); mk('shell', 10, { ghost: true }); mk('urchin', 12, { ghost: true }); mk('bead', 72, { ghost: true, trans: 0.2 });
    mk('sponge', 2, { irid: 0.35, ghost: true }); mk('mantle', 1, { irid: 0.5, gloss: 0.7, ghost: true });
    mk('bolt', 420, { irid: 0, shadow: false, page: false, orb: true });
    const gold = new Uint8Array(models.bolt.col.length); for (let i = 0; i < gold.length; i += 4) { gold[i] = 255; gold[i + 1] = 214; gold[i + 2] = 120; gold[i + 3] = 255; }
    models.shot = { ...models.bolt, col: gold }; mk('shot', 200, { irid: 0, shadow: false, page: false, line: false });
  }

  // Everything that has a body this frame, as [model, place, turn, size, section style, outline tone, line weight, flash, phase, glow]
  gather(G, dtr) {
    const P = G.P, p = P.p, a = G.a, t = G.t, out = (this.parts = []);
    for (const k in this.body) this.body[k].clear();
    const add = (m, x, y, h, q, s, style, tone, w, fl, ph, gl) => { if (s > 0.02) { out.push([m, x, y, h, q, s, tone, w]); this.body[m].add(x, y, h, s, s, s, q, fl, ph, style, gl); } };
    if (P.alive && !(P.inv > 0 && P.dash <= 0 && Math.floor(G.real * 13) % 2 && !G.god)) {
      const hide = this.e > 0.985;
      if (!hide) {
        const tilt = qMul(P.q, qAxis(1, 0, 0, 0.24 * a[2] * (1 - this.e)));
        add('craft', p[0], p[1], p[2], tilt, 1 + 0.22 * a[2], 0, 1, 1.35, 0, 0, lerp(1, 0.6, a[2]));
        // the brass ring lies in the page when there is a page, and tumbles when there is room to
        this.gyro += dtr * (0.5 + 7 * Math.abs(G.vdv) + 1.1 * a[2]);
        const q = qAxis(1, 0, 0, 1.5708 * (1 - a[2]) + a[2] * 0.7 * Math.sin(this.gyro * 0.7)), r = qAxis(0, 0, 1, a[2] * 0.8 * Math.sin(this.gyro * 0.45)), s = qAxis(0, 1, 0, this.gyro);
        add('gyro', p[0], p[1] - 0.05, p[2], qMul(P.q, qMul(r, qMul(q, s))), lerp(2.5, 1.5, a[2]), 0, 1, 0.55, 0, 0, 0);
        if (a[3] > 0.05) this.body.gyro.add(p[0], p[1] - 0.05, p[2], 1.5 + 0.4 * a[3], 1.5 + 0.4 * a[3], 1.5 + 0.4 * a[3], qMul(P.q, qMul(qAxis(0, 1, 0, this.gyro * 0.45), qAxis(1, 0, 0, 1.12 + 0.2 * Math.sin(this.gyro * 0.5)))), 0, 0, 0, 0);
      }
      this.body.craft.flex.value = (0.10 + clamp(-P.v[2] * 0.006, -0.08, 0.1) + 0.012 * Math.sin(t * 7)) * a[2];
    }
    for (const f of G.foes) {
      if (f.t < 0 || f.dead) continue;
      const k = f.R * f.s, ph = f.seed * 10, fl = Math.min(1, f.flash), gl = 0.55 + 0.9 * f.charge + 0.25 * Math.sin(t * 3 + ph), [x, y, h] = f.p;
      const N = (s, z = 0) => add('nucleus', x, y, h + z, f.q, s * (1 + 0.16 * f.charge + 0.04 * Math.sin(t * 6 + ph)), 2, 0, 0.8, fl, ph, 1);
      switch (f.type) {
        case 'glome': add('glome', x, y, h, f.q, k * 0.94, 1, 0, 1.15, fl, ph, gl); N(k * 0.42); break;
        case 'keep': add('keep', x, y, h, f.q, k, 3, 0, 1.4, Math.max(fl * 0.5, f.ping * 0.4), ph, gl); N(k * 0.46, 0.36 * k); break;
        case 'shell': add('shell', x, y, h, f.q, f.R * f.sWall, 3, 0, 1.4, f.ping * 0.5, ph, gl); N(k * 0.5); break;
        case 'heart': N(k); break;
        case 'gate': add('gyro', x, y, h, f.q, k / 0.66, 0, 1, 0.8, 0, ph, 0); break;
        case 'mantle': add('mantle', x, y, h, f.q, k, 1, 0, 1.2, f.ping * 0.12, ph, 0.7 + 0.3 * Math.sin(t * 2)); break;
        case 'sponge': if (f.solid > 0.5) add('sponge', x, y, h, f.q, k * 0.97, 7, 0, 0.7, fl, ph, 0.8); else { out.push(['sponge', x, y, h, f.q, k * 0.97, 3, 0.6]); this.body.sponge.add(x, y, h, k * 0.97, k * 0.97, k * 0.97, f.q, 1, ph, 7, 0.42 + 0.3 * f.solid, true); } break;
        default: add(f.type, x, y, h, f.q, k * (f.type === 'urchin' ? 0.92 : 1), 1, 0, 1.15, fl, ph, gl);
      }
      // seen from the fourth dimension, a body that is mostly elsewhere
      if (a[3] > 0.03 && f.type !== 'sponge' && f.type !== 'heart' && f.type !== 'gate') {
        const dw = f.p[3] - p[3], full = f.type === 'shell' || f.type === 'mantle' ? 1 - f.sWall : 1 - f.s, al = Math.pow(a[3], 0.8) * full * clamp(1.15 - Math.abs(dw) / (f.Rw + 5), 0, 1) * 0.8;
        if (al > 0.02) this.body[f.type].add(x, y, h, f.R, f.R, f.R, f.q, Math.sign(dw), ph, 0, al, true);
      }
    }
    const q = [0, 0, 0, 1];
    for (const b of G.bolts) { const s = b.r * (1.05 + 0.18 * Math.sin(b.t * 17)); this.body.bolt.add(b.x, b.y, b.h, s, s, s, q, 0, b.t, 2, 1); }
    for (const s of G.shots) { const l = Math.hypot(s.vx, s.vy, s.vh), dx = s.vx / l, dy = s.vy / l, dh = s.vh / l, w = 1 + dy, n = Math.hypot(dh, 0, -dx, w) || 1, k = (0.5 + 0.28 * Math.min(3, s.dmg)) * (1 - 0.6 * this.e); this.body.shot.add(s.x, s.y, s.h, (0.10 * k + 0.035) * (1 - 0.4 * this.e), 1.9 - 0.8 * this.e, (0.10 * k + 0.035) * (1 - 0.4 * this.e), [dh / n, 0, -dx / n, w / n], 0, 0, 0, 1); }
    for (const k in this.body) this.body[k].commit();
  }

  // ================================================================ ink
  buildInk() {
    const seg = new THREE.BufferGeometry(); seg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); seg.setIndex([0, 1, 2, 0, 2, 3]);
    const o = { transparent: true, depthWrite: false, side: THREE.DoubleSide }, keep = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
    // strokes go down first at double width and the fills cover their inner half, which leaves one clean outline however many parts a body has
    const onPage = this.mat(S.SEG_V, S.SEG_F, {}, { ...o, defines: { PAGE: 1 }, depthTest: false }), onSheet = this.mat(S.SEG_V, S.SEG_F, {}, { ...o, ...keep });
    [9000, 9000, 16000, 3000].forEach((cap, i) => { const l = this.layers[i], g = (l.geo = instanced(seg, cap, { iSeg: 4, iSty: 2 })); l.cap = cap; l.n = 0; this.put(l.scene, g, onPage, 0); this.put(this.paint, g, onSheet, 4); });
    this.markCap = 700; this.mk = instanced(this.card, this.markCap, { iA: 4, iB: 4 });
    this.put(this.top, this.mk, this.mat(S.MARK_V, S.MARK_F, {}, { ...o, depthTest: false }), 5); this.mkP = this.put(this.paint, this.mk, this.mat(S.MARK_V, S.MARK_F, {}, { ...o, ...keep }), 5);
    this.bag = new Bag(8192);
  }

  // Cut everything with the page and lay out the pen strokes.
  drawInk(G, fx, H, tau) {
    const w = G.P.p[3];
    for (const l of this.layers) l.n = 0;
    const put = (li, bag, from, to, wd, tone) => { const l = this.layers[li], A = l.geo.attributes.iSeg.array, B = l.geo.attributes.iSty.array; for (let i = from; i < to && l.n < l.cap; i++, l.n++) { const o = l.n * 4, q = i * 4; A[o] = bag.a[q]; A[o + 1] = bag.a[q + 1]; A[o + 2] = bag.a[q + 2]; A[o + 3] = bag.a[q + 3]; B[l.n * 2] = wd; B[l.n * 2 + 1] = tone; } };
    const bag = this.bag.clear();
    // the way you have come, as a dotted line
    const pt = fx.path; for (let i = 1; i < pt.length - 1; i += 2) bag.push(pt[i][0], pt[i][1], pt[i + 1][0], pt[i + 1][1]);
    put(0, bag, 0, bag.n, 0.8, 1);
    // what stands still is cut once per strip and kept
    const key = Math.round(H * 25) + ',' + Math.round(w * 12); let budget = tau > 0 ? 1 : 3;
    for (const sl of this.slots.filter((q) => q.i !== null && q.page.visible).sort((p, q) => p.i - q.i)) {
      if (sl.i > this.first + (tau > 0 ? 4 : 3)) break;
      if (sl.key !== key && budget > 0) { budget--; sl.key = key; this.cutStrip(sl, H, w); }
      for (const [li, f, t, wd, tone] of sl.runs || []) put(li, sl.segs, f, t, wd, tone);
    }
    this.runs = [];
    for (const q of this.parts) { const f = bag.n, k = slice(models[q[0]], q[1], q[2], q[3], q[4], q[5], H, bag); if (k) { put(q[0] === 'nucleus' ? 3 : 2, bag, f, bag.n, q[7] * 2, q[6]); this.runs.push([q, f, bag.n]); } }
    for (const l of this.layers) { l.geo.instanceCount = l.n; for (const k of ['iSeg', 'iSty']) { const t = l.geo.attributes[k]; t.clearUpdateRanges(); t.addUpdateRange(0, l.n * t.itemSize); t.needsUpdate = true; } }

    const M = this.mk.attributes.iA.array, N = this.mk.attributes.iB.array; let m = 0;
    const mark = (x, y, r, rot, kind, tone, al, min) => { if (m >= this.markCap) return; M[m * 4] = x; M[m * 4 + 1] = y; M[m * 4 + 2] = r; M[m * 4 + 3] = rot; N[m * 4] = kind; N[m * 4 + 1] = tone; N[m * 4 + 2] = al; N[m * 4 + 3] = min; m++; };
    for (const k of fx.marks) mark(k.x, k.y, k.r, k.a, k.k, k.tone, k.al * (k.stay ? 1 : 1 - k.t / k.life), k.min);
    for (const b of G.bolts) { const d = b.h - H; if (Math.abs(d) < b.r) mark(b.x, b.y, Math.sqrt(b.r * b.r - d * d) * 1.25, 0, 2, 0, 1, 2.4); else if (tau < 0.02 && Math.abs(d) < 3) mark(b.x, b.y, 0.16, 0, 0, 2, 0.35, 0.8); }
    for (const s of G.shots) if (Math.abs(s.h - H) < 0.5) mark(s.x, s.y, 0.95, -Math.atan2(s.vx, s.vy), 4, 1, 0.95, 3);
    this.mk.instanceCount = m; for (const k of ['iA', 'iB']) { const t = this.mk.attributes[k]; t.clearUpdateRanges(); t.addUpdateRange(0, m * 4); t.needsUpdate = true; }
  }

  cutStrip(sl, H, w) {
    const bag = sl.segs.clear(), runs = (sl.runs = []), q = [0, 0, 0, 1];
    const s6 = w / W_MAX;
    for (const [kind, list] of Object.entries(sl.s.inst)) for (const p of list) {
      if (Math.abs(p.x) > 42) continue;
      const b = baseOf(p, w), T = TREES[kind]; q[2] = Math.sin(p.yaw / 2); q[3] = Math.cos(p.yaw / 2);
      let f = bag.n;
      if (kind !== 'bush') { slice(models[kind], p.x, p.y, b, q, p.s, H, bag); if (bag.n > f) runs.push([1, f, bag.n, 1.7, T ? 0 : 3]); }
      if (T) {
        const ws = T.sp === 2 ? 0 : smooth(-0.30, -0.72, s6 + (p.seed - 0.5) * 0.55);
        f = bag.n; if (ws < 0.9) slice(models[T.crown], p.x, p.y, b + (models[T.crown].h || 0) * p.s, q, p.s * (1 - 0.97 * ws), H, bag); if (bag.n > f) runs.push([0, f, bag.n, 1.4, 2]);
      }
    }
  }

  // ================================================================ loose paint
  buildLoose() {
    this.dabCap = 760; this.dg = instanced(this.card, this.dabCap, { iP: 3, iR: 4, iC: 4 });
    this.put(this.paint, this.dg, this.mat(S.DAB_V, S.DAB_F, {}, { side: THREE.DoubleSide }), 3);
    const N = 40, g = (this.tg = new THREE.BufferGeometry()), ix = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(N * 2 * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    for (let s = 0; s < 2; s++) for (let i = 0; i < N - 1; i++) { const a = s * N * 2 + i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    g.setIndex(ix);
    this.put(this.paint, g, this.mat(S.TRAIL_V, S.TRAIL_F, { uTint: { value: new THREE.Vector3(1.0, 0.94, 0.80) } }, { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 6);
    // pollen, falling leaves, snow: always around you, never simulated
    const r = rng(8); this.motes = Array.from({ length: 150 }, () => [r() * 60 - 30, r() * 70, r() * 24, r()]);
  }

  loose(G, fx) {
    const A = this.dg.attributes, P = A.iP.array, R = A.iR.array, C = A.iC.array; let n = 0;
    const put = (x, y, h, s, a, cell, st, c, g) => { if (n >= this.dabCap) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = h; R[n * 4] = s; R[n * 4 + 1] = a; R[n * 4 + 2] = cell; R[n * 4 + 3] = st; C[n * 4] = c[0]; C[n * 4 + 1] = c[1]; C[n * 4 + 2] = c[2]; C[n * 4 + 3] = g; n++; };
    for (const d of fx.dabs) { const k = 1 - d.t / d.life; put(d.x, d.y, d.h, d.s * Math.min(1, k * 2.4), d.a, d.cell, d.st, d.c, d.g); }
    const s = G.P.p[3] / W_MAX, t = this.time, Y = G.Y - 12, cnt = this.quality ? this.motes.length : 60;
    const win = smooth(-0.25, -0.6, s), aut = smooth(0.2, 0.55, s);
    for (let i = 0; i < cnt; i++) {
      const m = this.motes[i], fall = win ? 2.6 : aut ? 1.5 : 0.25, w = m[3] * TAU;
      const x = ((((m[0] + Math.sin(t * 0.7 + w) * 1.6 + t * (win ? 1.4 : 0.8) + 30) % 60) + 60) % 60) - 30, y = Y + ((((m[1] - Y) % 70) + 70) % 70), h = (((m[2] - t * fall * (0.6 + m[3] * 0.8)) % 24) + 24) % 24 + 0.5;
      if (win > 0.3) put(x, y, h, 0.10 + 0.12 * m[3], w + t, 15, 1, [0.96, 0.97, 1], 0.55);
      else if (aut > 0.3 && i % 2) put(x, y, h, 0.34 + 0.2 * m[3], w + t * 2.2, 4, 1 - 0.7 * Math.abs(Math.sin(t * 2.4 + w)), m[3] < 0.5 ? [0.92, 0.46, 0.1] : [0.97, 0.72, 0.2], 0.1);
      else put(x, y, h, 0.07 + 0.07 * m[3], 0, 15, 1, [1.0, 0.93, 0.66], 0.9);
    }
    this.dg.instanceCount = n; for (const k of ['iP', 'iR', 'iC']) { const q = A[k]; q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; }
    const T = this.tg.attributes, X = T.position.array, Q = T.aT.array;
    for (let sd = 0; sd < 2; sd++) for (let i = 0; i < 40; i++) {
      const l = fx.tips[sd], p = l[Math.min(i, l.length - 1)] || G.P.p, o = (sd * 80 + i * 2) * 3, q = (sd * 80 + i * 2) * 4, w = 0.05 * (1 - i / 46);
      X[o] = p[0] - w; X[o + 1] = p[1]; X[o + 2] = p[2]; X[o + 3] = p[0] + w; X[o + 4] = p[1]; X[o + 5] = p[2]; Q[q] = -1; Q[q + 1] = i / 39; Q[q + 4] = 1; Q[q + 5] = i / 39; Q[q + 2] = Q[q + 6] = p[3] || 0;
    }
    T.position.needsUpdate = T.aT.needsUpdate = true;
    const U = this.U; for (let i = 0; i < 4; i++) { const l = fx.lights[fx.lights.length - 1 - i], u = U.uLight.value[i]; if (l) { g2t(l.p[0], l.p[1], l.p[2], u); const k = 1 - l.t / l.life; u.w = l.power * k * k; U.uLightCol.value[i].set(...l.col); } else u.w = 0; }
  }

  // ================================================================ brushwork
  buildPost() {
    const hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: true }); this.kw = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    this.tn = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false })); this.bl = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false }));
    const m = (fs, u) => new THREE.ShaderMaterial({ vertexShader: S.QUAD_V, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }), v = (x) => ({ value: x }), v2 = () => v(new THREE.Vector2());
    this.px = v2(); this.hx = v2();
    this.mT = m(S.TENSOR_F, { tIn: v(this.rt.texture), uPx: this.px }); this.mB = m(S.BLUR_F, { tIn: v(null), uDir: v2() });
    const ku = { tIn: v(this.rt.texture), tTen: v(this.tn[0].texture), uPx: this.px, uSize: v(5) }; this.mK = m(S.KUWA_F, ku); this.mL = m(S.KUWA_LITE_F, ku);
    this.mH = m(S.BRIGHT_F, { tIn: v(this.rt.texture) }); this.mR = m(S.RAYS_F, { tIn: v(null), uSunS: v2() });
    this.F = { tIn: v(this.kw.texture), tTen: v(this.tn[0].texture), tBloom: v(null), tRays: v(null), uBrush: this.U.uBrush, uBloomK: v(0.85), uRes: v2(), uPx: this.px, uSunS: this.mR.uniforms.uSunS, uSunNow: this.U.uSunNow, uPaper: this.U.uPaper, uRayK: v(0.4), uFlashK: v(0), uHurt: v(0), uVig: v(0.8), uSat: v(1.1), uBulge: v(0), uPoint: v(0), uOil: v(1), uOilS: v(1) };
    this.mF = m(S.FINAL_F, this.F); if (this.phone) this.mF.defines = { TAPS: 2 };
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.want = dpr;
    const out = (this.dpr = Math.min(dpr, this.phone ? 3 : 2)), bw = Math.round(W * out), bh = Math.round(H * out);
    if (bw !== this.bw || bh !== this.bh) { this.r.setSize(bw, bh, false); this.bw = bw; this.bh = bh; }
    const budget = (this.phone ? [0.40e6, 0.60e6, 0.82e6] : [0.42e6, 0.95e6, 1.9e6])[this.phone ? this.fine : this.quality], s = clamp(Math.sqrt(budget / (W * H)), 0.5, out), rw = Math.round(W * s), rh = Math.round(H * s);
    this.rw = rw; this.rh = rh; this.rt.setSize(rw, rh); this.kw.setSize(rw, rh);
    for (const t of this.tn) t.setSize(rw >> 1, rh >> 1); if (this.kwT) this.kwT.setSize(rw >> 1, rh >> 1); for (const t of this.bl) t.setSize(rw >> 2, rh >> 2);
    this.px.value.set(1 / rw, 1 / rh); this.F.uRes.value.set(bw, bh); this.mK.uniforms.uSize.value = clamp((Math.sqrt(rw * rh) / 1000) * 5.0, 3.6, 6.5); this.F.uOilS.value = (this.phone ? 1.7 : 1) * out;
    this.stale = true;
  }
  setQuality(q) { this.quality = clamp(q, 0, 2); this.resize(this.W, this.H, this.want); this.q_ = -1; }

  // ================================================================ where you see it from
  pose(G, dtr, fx) {
    const P = G.P, p = P.p, W = this.W, H = this.H, port = H > W, tau = clamp(G.vd - 2, 0, 1), gam = clamp(G.vd - 3, 0, 1), e = (this.e = smooth(0, 1, G.eye)), pv = pageView(W, H), cam = this.cam;
    // The page is looked at straight down through a very long lens. As the third axis opens the
    // lens shortens and the camera swoops down behind the craft.
    const u = (this.u = smoother((tau - 0.03) / 0.95)), f3 = (port ? 82 : 58) + 9 * smooth(0, 1, gam), D3 = port ? 15.5 : 13.2, tan3 = Math.tan((f3 * Math.PI) / 360);
    const fov = lerp(5, f3, Math.pow(u, 0.75)), sc = Math.exp(lerp(Math.log(pv.s), Math.log(H / (2 * tan3 * D3)), u)), D = H / (2 * Math.tan((fov * Math.PI) / 360) * sc);
    const el = lerp(Math.PI / 2, port ? 0.33 : 0.27, 1 - Math.pow(1 - smooth(0.02, 1, tau), 1.7));
    this.cx += (p[0] - this.cx) * damp(6, dtr); this.ch += (p[2] - this.ch) * damp(5, dtr);
    const sh = fx.shake * fx.shake * 0.45, t = this.time, jx = Math.sin(t * 71) * sh, jy = Math.cos(t * 83) * sh;
    const fx_ = lerp(0, this.cx * (port ? 0.91 : 0.8), u), fy = lerp(G.Y + pv.yc, p[1] + 2.9, Math.pow(u, 0.8)), fh = lerp(p[2], Math.max(this.ch, 2.6) * 0.86 + 1.75, u);
    const ce = Math.cos(el), se = Math.sin(el);
    const m = (this._m ||= new THREE.Matrix4()), q0 = (this._q0 ||= new THREE.Quaternion()), q1 = (this._q1 ||= new THREE.Quaternion()), E = (this._e ||= new THREE.Euler()), pos = (this._p ||= new THREE.Vector3()), pos1 = (this._p1 ||= new THREE.Vector3());
    g2t(fx_ + jx, fy - D * ce, fh + D * se + jy, pos);
    m.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, ce, -se), new THREE.Vector3(0, se, ce)); q0.setFromRotationMatrix(m);
    const lean = (P.v[0] * 0.0032 + this.bend[0] * 120) * u;
    q0.multiply(q1.setFromEuler(E.set(0, -(p[0] * 0.0055 + P.v[0] * 0.002) * u, -lean)));
    // from the inside: over the nose, level with the slice when there is only a slice
    const v = g2t(p[0] + jx * 0.4, p[1] + 0.2, p[2] + 0.56 * u + jy * 0.4, pos1);
    q1.setFromEuler(E.set(P.v[2] * 0.010 * u, -P.v[0] * 0.008 * u, -P.v[0] * 0.012 * u - P.roll * u * 0.25, 'YXZ'));
    cam.position.lerpVectors(pos, v, e); cam.quaternion.slerpQuaternions(q0, q1, e);
    cam.fov = lerp(fov, port ? 96 : 76, e); cam.aspect = W / H; cam.near = lerp(Math.max(0.35, D - 90), 0.12, e); cam.far = D + 760;
    cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] -= this.shift[0]; cam.projectionMatrix.elements[9] -= this.shift[1] - (port ? 0.17 * u * (1 - e) : 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
    this.U.uFogOff.value = Math.max(0, D - 16) * (1 - e);
    return { tau, gam, u, e, D };
  }
  posePage(G) {
    const pv = pageView(this.W, this.H), c = this.pcam, D = this.H / (2 * Math.tan((2.5 * Math.PI) / 180) * pv.s);
    c.fov = 5; c.aspect = this.W / this.H; c.near = D - 60; c.far = D + 60; g2t(0, G.Y + pv.yc, G.P.p[2] + D, c.position); c.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); c.updateProjectionMatrix(); c.projectionMatrix.elements[8] -= this.shift[0]; c.projectionMatrix.elements[9] -= this.shift[1]; c.updateMatrixWorld();
  }

  // game place -> screen pixels (css), or null if behind you
  project(x, y, h, page) {
    const v = (this._v ||= new THREE.Vector3()); g2t(x, y, h, v);
    if (!page) { const d = Math.max(0, y - this.U.uOrigin.value); v.x += this.bend[0] * this.tilt * d * d; v.y += this.bend[1] * this.tilt * d * d; }
    v.project(page ? this.pcam : this.cam); if (v.z > 1 || v.z < -1) return null;
    return [(v.x * 0.5 + 0.5) * this.W, (0.5 - v.y * 0.5) * this.H];
  }
  // screen pixels -> a point to aim at: on the page, the place itself; in the valley, 60 units out along the ray
  aim(mx, my, G) {
    if (G.vd <= 2.3) { const pv = pageView(this.W, this.H); return [(mx - this.W / 2) / pv.s, G.Y + pv.yc - (my - this.H / 2) / pv.s, G.P.p[2]]; }
    const v = new THREE.Vector3((mx / this.W) * 2 - 1, 1 - (my / this.H) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(), k = 62 / Math.max(0.25, -v.z), c = this.cam.position;
    return [c.x + v.x * k, -(c.z + v.z * k), c.y + v.y * k];
  }

  // ================================================================ one picture
  render(G, fx, dtr, o = {}) {
    const U = this.U, r = this.r, P = G.P.p, vd = G.vd;
    this.time += dtr; U.uTime.value = this.time; U.uWv.value = P[3]; U.uOrigin.value = P[1]; g2t(P[0], P[1], P[2], U.uWash.value);
    const Y = P[1]; this.bend = [3.6e-4 * Math.sin(Y * 0.0041) + 2.2e-4 * Math.sin(Y * 0.0093 + 1.3), -1.7e-4 + 0.8e-4 * Math.sin(Y * 0.0061 + 0.5)];
    const { tau, e, u, gam } = this.pose(G, dtr, fx); this.tilt = u * u;
    this.sync(G); this.gather(G, dtr);
    const painted = tau > 0.0008;

    // the slab: how much of the world there is above and below you
    const T = tau < 0.995 ? 0.015 + 9.6 * Math.pow(tau, 1.9) : 1e4, floor = lerp(P[2] - T, Math.min(P[2] - T, -4.4), smooth(0.52, 0.84, tau)), top = P[2] + T * 1.15 + 26 * Math.pow(smooth(0.45, 1, tau), 2);
    this.slab = T;
    if (painted) this.loose(G, fx);
    if (tau < 0.86) this.drawInk(G, fx, painted ? floor : P[2], tau);

    r.info.reset();
    if (painted) {
      const s = P[3] / W_MAX, k = Math.min(1, Math.abs(s)), A = LOOK[1], B = s < 0 ? LOOK[0] : LOOK[2], ks = smooth(0.05, 0.95, k), fan = smooth(0.05, 1, gam);
      U.uSunNow.value.set(lerp(A.sun[0], B.sun[0], ks), lerp(A.sun[1], B.sun[1], ks), lerp(A.sun[2], B.sun[2], ks));
      U.uFan.value = fan; U.uSkyFan.value = fan; U.uSkyW0.value = P[3];
      this.yaw += (-this.bend[0] * 210 - this.yaw) * damp(1.5, dtr); U.uSkyYaw.value = this.yaw + P[0] * 0.0012;
      U.uInk.value = 1 - smooth(0.22, 0.80, tau); U.uSkyPaper.value = 1 - smooth(0.36, 0.97, tau); U.uClipHi.value = tau < 0.995 ? top : 1e4; U.uFloor.value = floor;
      U.uFrame.value = 1 - smooth(0, 0.14, tau); U.uSegA.value = 1 - smooth(0.55, 0.85, tau); U.uSlit.value = 1e6; U.uSolid.value = 0; U.uFade.value = 1;
      this.mkP.visible = e < 0.5;
      const cut = U.uClipHi.value < 9e3; for (const [m, a, b] of this.cuts) m.material = cut ? b : a;
      for (const l of this.lines) l.visible = U.uInk.value > 0.01;
      for (const sl of this.slots) sl.sheet.visible = sl.page.visible && tau < 0.93;
      // shadows
      U.uShadowOn.value = this.quality > 0 ? 1 : 0;
      if (this.quality > 0) {
        const c = this.lcam, S0 = U.uSun.value, ctr = (this._c ||= new THREE.Vector3()).set(0, 5, -(Y + 33)), hw = 50, hh = 27; c.left = -hw; c.right = hw; c.top = hh; c.bottom = -hh; c.near = 1; c.far = 240;
        c.position.copy(ctr).addScaledVector(S0, 120); c.lookAt(ctr); c.updateMatrixWorld();
        const v = ctr.clone().applyMatrix4(c.matrixWorldInverse), q = (2 * hw) / this.shadowSize, q2 = (2 * hh) / this.shadowSize, w0 = new THREE.Vector3(0, 0, 0).applyMatrix4(c.matrixWorldInverse), ox = w0.x - Math.round(w0.x / q) * q, oy = w0.y - Math.round(w0.y / q2) * q2;
        c.left += ox; c.right += ox; c.top += oy; c.bottom += oy; c.updateProjectionMatrix(); void v;
        U.uShadowM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
        U.uBend.value.set(0, 0); U.uFan.value = fan; const h0 = U.uClipHi.value; U.uCam.value.copy(c.position);
        U.uNear.value = 0; r.setRenderTarget(this.srt); r.clear(); r.render(this.shade, c); U.uClipHi.value = h0;
      }
      U.uBend.value.set(this.bend[0] * this.tilt, this.bend[1] * this.tilt); U.uCam.value.copy(this.cam.position); U.uDpr.value = this.rw / this.W; U.uRes.value.set(this.rw, this.rh);
      U.uNear.value = u;
      r.setRenderTarget(this.rt); r.setClearColor(0xfffff8, 0); r.clear();
      r.render(this.sky, this.cam); r.render(this.paint, this.cam);

      // brushwork
      this.pass(this.mT, this.tn[1]);
      const bd = this.mB.uniforms, hx = 1 / (this.rw >> 1), hy = 1 / (this.rh >> 1), bk = this.quality === 2 ? 1.3 : 0.9;
      bd.tIn.value = this.tn[1].texture; bd.uDir.value.set(hx * bk, 0); this.pass(this.mB, this.kwT || (this.kwT = this.tn[0].clone())); bd.tIn.value = this.kwT.texture; bd.uDir.value.set(0, hy * bk); this.pass(this.mB, this.tn[0]);
      this.pass(this.quality > 0 ? this.mK : this.mL, this.kw);
      const [b0, b1, b2, b3] = this.bl, qx = 1 / (this.rw >> 2), qy = 1 / (this.rh >> 2);
      this.pass(this.mH, b0);
      const sp = (this._s ||= new THREE.Vector3()).copy(U.uSun.value).multiplyScalar(500).add(this.cam.position), beh = sp.clone().applyMatrix4(this.cam.matrixWorldInverse).z > 0; sp.project(this.cam); this.mR.uniforms.uSunS.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
      this.mR.uniforms.tIn.value = b0.texture; this.pass(this.mR, b3);
      bd.tIn.value = b0.texture; bd.uDir.value.set(qx * 1.4, 0); this.pass(this.mB, b1); bd.tIn.value = b1.texture; bd.uDir.value.set(0, qy * 1.4); this.pass(this.mB, b2); bd.tIn.value = b2.texture; bd.uDir.value.set(qx * 3.2, 0); this.pass(this.mB, b1); bd.tIn.value = b1.texture; bd.uDir.value.set(0, qy * 3.2); this.pass(this.mB, b2);
      const F = this.F, turn = clamp(Math.abs(G.vdv) / 0.5, 0, 1); F.tBloom.value = b2.texture; F.tRays.value = b3.texture; F.uRayK.value = beh ? 0 : lerp(A.rays, B.rays, ks) * (1 - 0.6 * e) * smooth(0.5, 1, tau) * (1 - smooth(0.35, 0.95, Math.max(Math.abs(sp.x), Math.abs(sp.y)) - 0.4));
      F.uFlashK.value = fx.flash * 0.7; F.uHurt.value = fx.hurt * 0.6; F.uBulge.value = turn * 0.55 * smooth(0.02, 0.25, tau) * (1 - e * 0.5); F.uOil.value = this.quality ? smooth(0.1, 0.6, tau) : 0; F.uVig.value = smooth(0.3, 1, tau); F.uBloomK.value = lerp(0.8, 0.4, e); F.uSat.value = 1.1 + 0.08 * gam;
      U.uDpr.value = this.dpr;
      this.pass(this.mF, null);
    }
    const fade = 1 - smooth(0.012, 0.05, tau);
    if (fade > 0.004) this.drawPage(G, fade * (1 - smooth(0, 1, e * (painted ? 1 : 0))), painted);
    r.setRenderTarget(null);
    this.watch(dtr);
  }

  drawPage(G, fade, over) {
    const U = this.U, r = this.r, P = G.P.p, u = clamp(G.vd - 1, 0, 1), k = this.dpr, pv = pageView(this.W, this.H), e = this.e, port = this.H > this.W;
    this.posePage(G);
    r.setRenderTarget(null);
    if (!over) { r.setClearColor(0xfffff8, 1); r.clear(); } else r.clearDepth();
    // from the inside, the plan shrinks to an inset below the eye's own line
    const si = lerp(1, port ? 0.46 : 0.40, e), vw = this.bw * si, vh = this.bh * si, vx = (this.bw - vw) / 2, vy = lerp((this.bh - vh) / 2, this.bh * (port ? 0.16 : 0.02), e);
    this.inset = { x: vx / k, y: this.H - (vy + vh) / k, w: vw / k, h: vh / k, s: si };
    r.setViewport(vx, vy, vw, vh); r.setScissor(vx, vy, vw, vh); r.setScissorTest(si < 0.999);
    U.uBend.value.set(0, 0); U.uFan.value = 0; U.uClipHi.value = P[2]; U.uFloor.value = P[2]; U.uCam.value.copy(this.pcam.position); U.uDpr.value = k * si; U.uRes.value.set(vw, vh); U.uFrame.value = 1; U.uFade.value = fade; U.uSegA.value = fade; U.uSolid.value = (1 - u) ** 2;
    // Lineland is this same figure seen through a slit of no width
    const open = u > 0.999 ? 1e6 : (4.2 + (this.W / 2) * 0.32 * (u / (1 - u))) * k * si;
    U.uSlit.value = open; U.uSlitX.value = vx + (this.W / 2 + (this.shift[0] * this.W) / 2 + P[0] * pv.s) * k * si;
    this.slitPx = open / k;
    r.render(this.page, this.pcam);
    for (const l of this.layers) { r.clearDepth(); r.render(l.scene, this.pcam); }
    r.render(this.top, this.pcam);
    r.setScissorTest(false); r.setViewport(0, 0, this.bw, this.bh); U.uClipHi.value = 1e4;
  }

  // If the machine cannot hold the frame rate, paint smaller; if that is not enough, paint simpler.
  watch(dtr) {
    this.ms += (Math.min(dtr, 0.05) * 1000 - this.ms) * 0.04;
    if (!this.adapt) return;
    // Low Power Mode holds every page to 30 frames: if painting smaller changed nothing, it was never the painting
    if (this.tried) { this.tried.t += dtr; if (this.tried.t > 2.5) { if (this.ms > this.tried.ms * 0.94 && this.ms > 29) { this.adapt = false; this.fine = this.tried.fine; this.quality = this.tried.q; this.q_ = -1; this.resize(this.W, this.H, this.want); } this.tried = null; } return; }
    const late = this.ms > (this.phone ? 19.5 : 24);
    this.slow = late ? this.slow + dtr : Math.max(0, this.slow - dtr * 0.5);
    if (this.slow < 1.8) return;
    this.slow = 0; this.tried = { t: 0, ms: this.ms, fine: this.fine, q: this.quality }; this.ms = this.phone ? 17 : 18;
    if (this.phone && this.fine > 0) { this.fine--; this.resize(this.W, this.H, this.want); } else if (this.quality > 0) this.setQuality(this.quality - 1);
  }
}
