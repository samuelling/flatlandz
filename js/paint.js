// Spaceland and Hyperland: the painted views (three.js).
// Game coordinates are (x east, y north, h up); a root group turns them into three's y-up space.
import * as THREE from '../vendor/three.min.js';
import { models } from './assets.js';
import { clamp, lerp, smooth, rng, profile, TAU, eyeFov, eyeBand } from './util.js';
import { ground, groundNormal, heightmap, HM_N, HM_HALF, props, propScale, ARENA, SEA, W_MAX } from './terrain.js';
import { entScale } from './world.js';
import { pageScale } from './page.js';
import * as SH from './shaders.js';

let FOV = 40;
const LIGHT = new THREE.Vector3(-0.45, 0.82, 0.35).normalize();     // three coords; game (-0.45,-0.35,0.82)
const SHADOW_DX = 0.45 / 0.82, SHADOW_DY = 0.35 / 0.82;             // ground offset per unit of height
const PAPER = new THREE.Color(1.0, 1.0, 0.973);

const SKY = {
  kata: { zen: [0.34, 0.40, 0.66], hor: [0.80, 0.74, 0.86], haze: [0.72, 0.70, 0.84], light: [1.02, 0.94, 1.02], shade: [0.40, 0.42, 0.74], cloud: [0.95, 0.90, 0.97], sky: [0.62, 0.62, 0.9] },
  mid:  { zen: [0.33, 0.60, 0.86], hor: [0.87, 0.93, 0.90], haze: [0.78, 0.88, 0.90], light: [1.14, 1.07, 0.90], shade: [0.44, 0.50, 0.76], cloud: [1.0, 0.99, 0.95], sky: [0.62, 0.80, 0.95] },
  ana:  { zen: [0.44, 0.48, 0.72], hor: [1.0, 0.80, 0.54], haze: [0.97, 0.80, 0.62], light: [1.24, 0.98, 0.70], shade: [0.58, 0.40, 0.62], cloud: [1.0, 0.85, 0.68], sky: [0.98, 0.74, 0.60] },
};
const mix3 = (a, b, t, out) => out.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));

function geomOf(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(m.col, 3));
  g.setAttribute('aAO', new THREE.BufferAttribute(m.ao, 1));
  g.setAttribute('aEmit', new THREE.BufferAttribute(m.emit, 1));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  return g;
}

export class Paint {
  constructor(canvas, img) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }));
    THREE.ColorManagement.enabled = false;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setPixelRatio(1);
    r.autoClear = true;
    this.quality = 2;
    this.frameMs = 16;
    this.slowFor = 0;

    const tex = (image, repeat) => {
      const t = new THREE.Texture(image);
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.brush = tex(img.brush, true);
    this.daubs = tex(img.daubs, false);

    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.root.rotation.x = -Math.PI / 2;
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 900);
    this.camera.up.set(0, 0, -1);
    this.c0 = new THREE.PerspectiveCamera();      // the view from outside
    this.c1 = new THREE.PerspectiveCamera();      // the craft's own eye
    this.c0.up.set(0, 0, -1);

    const casters = [];
    for (let i = 0; i < 20; i++) casters.push(new THREE.Vector4(0, 0, 1, 0));
    this.U = {
      uBrush: { value: this.brush }, uDaubs: { value: this.daubs },
      uLightDir: { value: LIGHT }, uLightTint: { value: new THREE.Vector3(1.1, 1.05, 0.9) },
      uShadowTint: { value: new THREE.Vector3(0.45, 0.5, 0.75) }, uSkyTint: { value: new THREE.Vector3(0.6, 0.8, 0.95) },
      uHaze: { value: new THREE.Vector3(0.8, 0.88, 0.9) }, uCamPos: { value: new THREE.Vector3() },
      uFog: { value: 0.0085 }, uFogOff: { value: 0 }, uClipH: { value: 1e5 }, uClipLo: { value: -1e5 }, uTime: { value: 0 }, uPlayerW: { value: 0 },
      uCast: { value: casters }, uHalf: { value: HM_HALF }, uPlayerPos: { value: new THREE.Vector3() }, uVeil: { value: 0 },
    };

    this.buildTerrain();
    this.buildProps();
    this.buildDaubs();
    this.buildSky();
    this.buildActors();
    this.buildPost();
    this.shadowW = 99;
  }

  mat(vs, fs, extra = {}, opt = {}) {
    return new THREE.ShaderMaterial({ uniforms: { ...this.U, ...extra }, vertexShader: vs, fragmentShader: fs, ...opt });
  }

  // ------------------------------------------------------------ world
  buildTerrain() {
    const N = 181, half = HM_HALF, cell = (half * 2) / (N - 1);
    const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
    const nz = [0, 0, 1];
    const nr = rng(5);
    this.groundCol = (x, y, out) => {
      const h = ground(x, y);
      groundNormal(x, y, nz);
      const slope = 1 - nz[2];
      const t = 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(y * 0.07) * 2.0) * Math.cos(y * 0.09 + Math.sin(x * 0.05) * 2.3);
      const t2 = 0.5 + 0.5 * Math.sin(x * 0.031 + 1.7) * Math.sin(y * 0.043 + 0.4);
      let r = lerp(0.19, 0.44, t), g = lerp(0.38, 0.58, t), b = lerp(0.23, 0.24, t);
      const ol = smooth(0.55, 0.9, t2) * 0.75;
      r = lerp(r, 0.70, ol); g = lerp(g, 0.66, ol); b = lerp(b, 0.30, ol);
      const ms = smooth(0.45, 0.1, t2) * 0.6;
      r = lerp(r, 0.14, ms); g = lerp(g, 0.36, ms); b = lerp(b, 0.31, ms);
      const cl = smooth(0.2, 0.42, slope);
      r = lerp(r, 0.55, cl); g = lerp(g, 0.49, cl); b = lerp(b, 0.52, cl);
      const sd = smooth(0.75, 0.0, h - SEA);
      r = lerp(r, 0.90, sd); g = lerp(g, 0.82, sd); b = lerp(b, 0.62, sd);
      const uw = smooth(0.0, -1.6, h - SEA);
      r = lerp(r, 0.20, uw); g = lerp(g, 0.44, uw); b = lerp(b, 0.48, uw);
      out[0] = r; out[1] = g; out[2] = b;
      return slope;
    };
    const c = [0, 0, 0];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = -half + i * cell, y = -half + j * cell, o = (j * N + i) * 3;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = ground(x, y);
        groundNormal(x, y, nz);
        nor[o] = nz[0]; nor[o + 1] = nz[1]; nor[o + 2] = nz[2];
        this.groundCol(x, y, c);
        const j2 = 0.94 + nr() * 0.12;
        col[o] = c[0] * j2; col[o + 1] = c[1] * j2; col[o + 2] = c[2] * j2;
      }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);
    let k = 0;
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i, b = a + 1, d = a + N, e = d + 1;
        idx[k++] = a; idx[k++] = b; idx[k++] = e; idx[k++] = a; idx[k++] = e; idx[k++] = d;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(N * N).fill(1), 1));
    g.setAttribute('aEmit', new THREE.BufferAttribute(new Float32Array(N * N), 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));

    const sc = (this.shadowCanvas = document.createElement('canvas'));
    sc.width = sc.height = 512;
    this.shadowTex = new THREE.CanvasTexture(sc);
    this.shadowTex.flipY = false;
    this.terrainMat = this.mat(SH.MESH_V, SH.TERRAIN_F, { uShadowTex: { value: this.shadowTex } });
    const mesh = new THREE.Mesh(g, this.terrainMat);
    mesh.frustumCulled = false;
    this.root.add(mesh);

    // sea
    const sg = new THREE.PlaneGeometry(1400, 1400);
    const seaMat = this.mat(SH.CAP_V.replace('varying vec3 vWorld;', 'varying vec3 vWorld, vNormal, vColor; varying float vAO, vEmit;'), SH.SEA_F);
    const sea = new THREE.Mesh(sg, seaMat);
    sea.position.z = SEA;
    this.root.add(sea);

    // the hatched face that caps the ground when the world is cut open
    const hf = new Uint16Array(HM_N * HM_N);
    for (let i = 0; i < hf.length; i++) hf[i] = THREE.DataUtils.toHalfFloat(heightmap[i]);
    const ht = new THREE.DataTexture(hf, HM_N, HM_N, THREE.RedFormat, THREE.HalfFloatType);
    ht.minFilter = ht.magFilter = THREE.LinearFilter;
    ht.needsUpdate = true;
    this.capMat = new THREE.ShaderMaterial({
      uniforms: { uHeight: { value: ht }, uClipH: this.U.uClipH, uHalf: this.U.uHalf },
      vertexShader: SH.CAP_V, fragmentShader: SH.CAP_F,
    });
    this.cap = new THREE.Mesh(new THREE.PlaneGeometry(HM_HALF * 2, HM_HALF * 2), this.capMat);
    this.cap.visible = false;
    this.root.add(this.cap);
  }

  drawShadows(w) {
    const c = this.shadowCanvas, g = c.getContext('2d'), S = 512 / (HM_HALF * 2);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.globalCompositeOperation = 'lighter';
    const px = (x) => (x + HM_HALF) * S, py = (y) => (y + HM_HALF) * S;
    for (const p of props) {
      const s = propScale(p, w);
      if (s <= 0.03) continue;
      if (p.kind === 'tree') {
        const k = s / p.scale, cr = p.cr * k, ch = p.ch * k;
        const sx = p.x + SHADOW_DX * ch, sy = p.y + SHADOW_DY * ch;
        g.strokeStyle = 'rgba(255,255,255,0.55)';
        g.lineWidth = Math.max(1, 0.5 * s * S);
        g.beginPath(); g.moveTo(px(p.x), py(p.y)); g.lineTo(px(sx), py(sy)); g.stroke();
        const rad = cr * 1.05 * S;
        const gr = g.createRadialGradient(px(sx), py(sy), rad * 0.35, px(sx), py(sy), rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px(sx), py(sy), rad, 0, 7); g.fill();
      } else {
        const sx = p.x + SHADOW_DX * 0.5 * s, sy = p.y + SHADOW_DY * 0.5 * s, rad = s * 1.25 * S;
        const gr = g.createRadialGradient(px(sx), py(sy), rad * 0.4, px(sx), py(sy), rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px(sx), py(sy), rad, 0, 7); g.fill();
      }
    }
    this.shadowTex.needsUpdate = true;
    this.shadowW = w;
  }

  buildProps() {
    const groups = {};
    for (const p of props) {
      if (p.kind === 'tree') {
        (groups.trunk ||= []).push([p.x, p.y, p.g, p.yaw, p.scale, 0, p.wc, p.Rw]);
        (groups[p.variant] ||= []).push([p.x, p.y, p.g, p.yaw, p.cr, p.ch, p.wc, p.Rw]);
      } else (groups[p.variant] ||= []).push([p.x, p.y, p.g, p.yaw, p.scale, 0.12 * p.scale, p.wc, p.Rw]);
    }
    this.propMat = this.mat(SH.PROP_V, SH.MESH_F, { uCap: { value: new THREE.Vector3(0.9, 0.89, 0.84) }, uFlash: { value: 0 }, uVeil: { value: 1 } }, { side: THREE.DoubleSide });
    for (const [name, list] of Object.entries(groups)) {
      const base = geomOf(models[name]);
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
      const n = list.length;
      const iPos = new Float32Array(n * 3), iYSL = new Float32Array(n * 3), iW = new Float32Array(n * 2);
      list.forEach((v, i) => {
        iPos.set([v[0], v[1], v[2]], i * 3); iYSL.set([v[3], v[4], v[5]], i * 3); iW.set([v[6], v[7]], i * 2);
      });
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
      g.setAttribute('iYSL', new THREE.InstancedBufferAttribute(iYSL, 3));
      g.setAttribute('iW', new THREE.InstancedBufferAttribute(iW, 2));
      g.instanceCount = n;
      const m = new THREE.Mesh(g, this.propMat);
      m.frustumCulled = false;
      this.root.add(m);
    }
  }

  buildDaubs() {
    const r = rng(31);
    const rows = [];
    // foliage: dabs scattered over each canopy's surface
    const samples = {};
    for (const name of ['canopy_a', 'canopy_b', 'canopy_c']) {
      const m = models[name], T = m.idx.length / 3, pts = [];
      const area = new Float32Array(T);
      let tot = 0;
      for (let t = 0; t < T; t++) {
        const a = m.idx[t * 3] * 3, b = m.idx[t * 3 + 1] * 3, c = m.idx[t * 3 + 2] * 3;
        const ux = m.pos[b] - m.pos[a], uy = m.pos[b + 1] - m.pos[a + 1], uz = m.pos[b + 2] - m.pos[a + 2];
        const vx = m.pos[c] - m.pos[a], vy = m.pos[c + 1] - m.pos[a + 1], vz = m.pos[c + 2] - m.pos[a + 2];
        tot += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        area[t] = tot;
      }
      for (let n = 0; n < 120; n++) {
        const pick = r() * tot;
        let lo = 0, hi = T - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (area[mid] < pick) lo = mid + 1; else hi = mid; }
        const ia = m.idx[lo * 3], ib = m.idx[lo * 3 + 1], ic = m.idx[lo * 3 + 2];
        let u = r(), v = r();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w = 1 - u - v;
        const f = (arr, k) => arr[ia * 3 + k] * w + arr[ib * 3 + k] * u + arr[ic * 3 + k] * v;
        pts.push([f(m.pos, 0), f(m.pos, 1), f(m.pos, 2), f(m.nor, 0), f(m.nor, 1), f(m.nor, 2), f(m.col, 0), f(m.col, 1), f(m.col, 2)]);
      }
      samples[name] = pts;
    }
    for (const p of props) {
      if (p.kind !== 'tree') continue;
      for (const s of samples[p.variant]) {
        const j = 0.86 + r() * 0.3, up = 0.5 + 0.5 * s[5];
        rows.push([p.x, p.y, p.g, p.yaw, p.cr, p.ch, p.wc, p.Rw,
          s[0] * 1.04, s[1] * 1.04, s[2] * 1.04, s[3], s[4], s[5],
          s[6] * j * (0.9 + 0.3 * up), s[7] * j * (0.92 + 0.25 * up), s[8] * j,
          p.cr * (0.34 + r() * 0.22), (r() - 0.5) * 2.4, (r() * 4) | 0, 1]);
      }
    }
    // grass and flowers: dabs standing on the ground
    const c = [0, 0, 0], nz = [0, 0, 1];
    let placed = 0, tries = 0;
    while (placed < 12000 && tries++ < 80000) {
      const a = r() * 6.283, d = Math.sqrt(r()) * (ARENA + 8);
      const x = Math.cos(a) * d, y = Math.sin(a) * d, h = ground(x, y);
      if (h < SEA + 0.5) continue;
      const slope = this.groundCol(x, y, c);
      if (slope > 0.3) continue;
      groundNormal(x, y, nz);
      const flower = r() < 0.05;
      const size = flower ? 0.2 + r() * 0.14 : 0.42 + r() * 0.5;
      let cr, cg, cb;
      if (flower) {
        const pal = [[0.98, 0.93, 0.78], [0.96, 0.62, 0.66], [0.98, 0.84, 0.36], [0.82, 0.70, 0.94]][(r() * 4) | 0];
        cr = pal[0]; cg = pal[1]; cb = pal[2];
      } else {
        const sun = r() < 0.14, j = sun ? 1.18 + r() * 0.2 : 0.72 + r() * 0.42;
        cr = c[0] * j * (sun ? 1.12 : 1.0); cg = c[1] * j * 1.04; cb = c[2] * j * (sun ? 0.7 : 0.95);
      }
      rows.push([x, y, h + size * (flower ? 0.6 : 0.32), 0, 1, 0, 0, 1e6, 0, 0, 0, nz[0] * 0.5, nz[1] * 0.5, 0.75, cr, cg, cb, size, (r() - 0.5) * 0.7, (r() * 4) | 0, flower ? 1 : 0.46]);
      placed++;
    }
    const n = rows.length;
    const A = { iPos: [3, 0], iYSL: [3, 3], iW: [2, 6], iOff: [3, 8], iNor: [3, 11], iCol: [3, 14], iDaub: [4, 17] };
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, [size, off]] of Object.entries(A)) {
      const arr = new Float32Array(n * size);
      for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = rows[i][off + k];
      g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
    }
    g.instanceCount = n;
    const m = new THREE.Mesh(g, this.mat(SH.DAUB_V, SH.DAUB_F, { uVeil: { value: 1 } }, { side: THREE.DoubleSide }));
    m.frustumCulled = false;
    this.root.add(m);
    this.daubMesh = m;
  }

  buildSky() {
    this.skyU = {
      uBrush: this.U.uBrush, uZenith: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() },
      uCloud: { value: new THREE.Vector3() }, uLightDir: this.U.uLightDir, uLightTint: this.U.uLightTint, uTime: this.U.uTime,
    };
    const m = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16),
      new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SH.SKY_V, fragmentShader: SH.SKY_F, side: THREE.BackSide, depthWrite: false, depthTest: false }));
    m.frustumCulled = false;
    m.renderOrder = -10;
    this.scene.add(m);
    this.sky = m;
  }

  buildActors() {
    this.geo = {};
    for (const n of ['craft', 'glome', 'shard', 'ring', 'urchin', 'boss', 'spine', 'shot']) this.geo[n] = geomOf(models[n]);
    this.actors = new Map();       // id -> { mesh, ghost }
    this.pool = { shot: [], spine: [] };
    this.aimDabs = [];
    const pm = this.mat(SH.MESH_V, SH.MESH_F, { uCap: { value: new THREE.Vector3(0.98, 0.91, 0.89) }, uFlash: { value: 0 } }, { side: THREE.DoubleSide });
    this.player = new THREE.Mesh(this.geo.craft, pm);
    this.root.add(this.player);
    this.simpleMat = this.mat(SH.MESH_V, SH.MESH_F, { uCap: { value: new THREE.Vector3(0.1, 0.1, 0.1) }, uFlash: { value: 0 } }, { side: THREE.DoubleSide });

    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(this.geo.shot, this.simpleMat);
      this.root.add(m);
      this.aimDabs.push(m);
    }

    // sparks
    const MAXP = 300;
    const g = new THREE.BufferGeometry();
    this.spPos = new Float32Array(MAXP * 3); this.spCol = new Float32Array(MAXP * 4); this.spSize = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.spPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.spCol, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.spSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.sparkU = { uDaubs: this.U.uDaubs, uPx: { value: 600 } };
    this.sparks = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.sparkU, vertexShader: SH.SPARK_V, fragmentShader: SH.SPARK_F }));
    this.sparks.frustumCulled = false;
    this.root.add(this.sparks);
  }

  buildPost() {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.postU = {
      tScene: { value: this.rt.texture }, uBrush: this.U.uBrush, uTexel: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
      uWash: { value: 0 }, uPulse: { value: 0 }, uBulge: { value: 0 }, uBand: { value: new THREE.Vector3(0.5, 1, 1) }, uPaper: { value: new THREE.Vector3(PAPER.r, PAPER.g, PAPER.b) },
    };
    this.postMats = [0, 2, 3].map((R) => new THREE.ShaderMaterial({ uniforms: this.postU, vertexShader: SH.POST_V, fragmentShader: SH.postF(R), depthTest: false, depthWrite: false }));
    this.postScene = new THREE.Scene();
    this.postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMats[this.quality]);
    this.postQuad.frustumCulled = false;
    this.postScene.add(this.postQuad);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  buildSheet(pageCanvas) {
    const t = (this.pageTex = new THREE.CanvasTexture(pageCanvas));
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    this.sheetU = { uPage: { value: t }, uBrush: this.U.uBrush, uPaperA: { value: 1 }, uInkA: { value: 1 }, uTime: this.U.uTime,
      uPaper: { value: new THREE.Vector3(PAPER.r, PAPER.g, PAPER.b) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.sheetU, vertexShader: SH.SHEET_V, fragmentShader: SH.SHEET_F, transparent: true, depthWrite: false,
      // colour blends normally; alpha is driven toward zero under the sheet, which tells the
      // paint pass to leave those pixels alone
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    this.sheet.renderOrder = 3;
    this.sheet.visible = false;
    this.root.add(this.sheet);
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H;
    const out = Math.min(dpr, 2);
    this.renderer.setSize(Math.round(W * out), Math.round(H * out), false);
    const s = clamp(dpr * 0.62, 0.85, 1.3) * (this.quality === 0 ? 0.8 : 1);
    const rw = Math.max(2, Math.round(W * s)), rh = Math.max(2, Math.round(H * s));
    this.rt.setSize(rw, rh);
    this.postU.uTexel.value.set(1 / rw, 1 / rh);
    this.postU.uRes.value.set(W, H);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    this.rtH = rh;
    this.dpr = dpr;
  }

  setQuality(q) {
    this.quality = clamp(q, 0, 2);
    this.postQuad.material = this.postMats[this.quality];
    this.resize(this.W, this.H, this.dpr);
  }

  // ------------------------------------------------------------ camera
  pose(S, vd) {
    const P = S.player, cam = this.camera, c0 = this.c0, c1 = this.c1;
    const tau = clamp(vd - 2, 0, 1);              // position between Flatland and Spaceland
    const gam = clamp(vd - 3, 0, 1);              // position between Spaceland and Hyperland
    const e = smooth(0, 1, S.fp);                 // how far the view has dropped into the craft
    const portrait = this.H > this.W;
    const baseFov = portrait ? 52 : 40;
    // From outside, Flatland is seen straight down through a very long lens, which is as
    // good as no perspective at all. Depth arrives as the lens shortens and the camera
    // swings down: a dolly zoom, with the craft held the same size. Hyperland widens it.
    const swing = smooth(0.1, 1, tau), g4 = smooth(0, 1, gam);
    const fov0 = lerp(6, baseFov, smooth(0.1, 0.92, tau)) + 9 * g4;
    const tan0 = Math.tan((fov0 * Math.PI) / 360);
    const page = this.H / pageScale(this.W, this.H);
    const close = lerp(1, portrait ? 0.7 : 0.78, swing) * (1 + 0.14 * g4);
    const d = (page / (2 * tan0)) * close;
    const el = lerp(Math.PI / 2, ((portrait ? 56 : 45) * Math.PI) / 180, swing);
    const usual = (page / (2 * Math.tan((baseFov * Math.PI) / 360))) * (portrait ? 0.7 : 0.78);

    const tx = P.p[0] + Math.cos(P.aim) * 1.1 * swing, ty = P.p[1] + Math.sin(P.aim) * 1.1 * swing + 1.2 * swing, th = P.p[2] - 0.6 * swing;
    if (this.tgt === undefined || swing < 0.01) this.tgt = [tx, ty, th];
    const k = swing < 0.01 ? 1 : 0.12;
    this.tgt[0] += (tx - this.tgt[0]) * k; this.tgt[1] += (ty - this.tgt[1]) * k; this.tgt[2] += (th - this.tgt[2]) * k;
    const T = [lerp(tx, this.tgt[0], swing), lerp(ty, this.tgt[1], swing), lerp(th, this.tgt[2], swing)];
    const sh = S.shake * S.shake * 0.5;
    const sx = Math.sin(S.time * 91) * sh, sy = Math.cos(S.time * 77) * sh;
    c0.position.set(T[0] + sx, T[2] + d * Math.sin(el) + sy, -(T[1] - d * Math.cos(el)));
    c0.lookAt(T[0] + sx, T[2] + sy, -T[1]);
    // The eye sits at the exact height of the slice and looks level along the heading,
    // so the middle row of its picture is precisely what a Flatlander would receive.
    c1.position.set(P.p[0] + sx * 0.3, P.p[2] + sy * 0.3, -P.p[1]);
    c1.lookAt(P.p[0] + Math.cos(P.aim), P.p[2], -(P.p[1] + Math.sin(P.aim)));
    cam.position.lerpVectors(c0.position, c1.position, e);
    cam.quaternion.slerpQuaternions(c0.quaternion, c1.quaternion, e);
    FOV = lerp(fov0, (eyeFov(this.W, this.H).v * 180) / Math.PI + 6 * g4, e);
    cam.fov = FOV; cam.near = lerp(Math.max(0.5, d * 0.03), 0.12, e); cam.far = d + 700;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.U.uFogOff.value = Math.max(0, d - usual * 1.3) * (1 - e);
    this.sparkU.uPx.value = this.rtH / (2 * Math.tan((FOV * Math.PI) / 360));
    this.U.uCamPos.value.copy(cam.position);
    return { tau, gam, e };
  }

  // Heading from a pointer position: where the pointer's ray meets the player's own height.
  aimFrom(mx, my, P) {
    const cam = this.camera;
    const v = new THREE.Vector3((mx / this.W) * 2 - 1, -(my / this.H) * 2 + 1, 0.5).unproject(cam).sub(cam.position);
    if (Math.abs(v.y) < 1e-5) return null;
    const t = (P.p[2] - cam.position.y) / v.y;
    if (t < 0) return null;
    const x = cam.position.x + v.x * t, y = -(cam.position.z + v.z * t);
    return Math.atan2(y - P.p[1], x - P.p[0]);
  }

  // ------------------------------------------------------------ frame
  render(S, vd, dtReal, pageCanvas) {
    const P = S.player, U = this.U;
    const { tau, gam, e } = this.pose(S, vd);
    U.uTime.value += dtReal;
    // While the fourth axis folds open or shut, the scene sweeps once along w and back,
    // so you are shown what the new direction does before you are handed it.
    let wv = P.p[3];
    if (S.shift && Math.min(S.shift.from, S.shift.to) === 3) wv += 3.2 * Math.pow(Math.sin(Math.PI * gam), 1.5) * Math.sin(gam * TAU * 1.25);
    wv = clamp(wv, -W_MAX - 1, W_MAX + 1);
    U.uPlayerW.value = wv;
    if (Math.abs(wv - this.shadowW) > 0.12) this.drawShadows(wv);

    // palette follows w: kata is a cool morning, ana a warm evening
    const t = clamp(wv / W_MAX, -1, 1), a = t < 0 ? SKY.kata : SKY.ana, m = SKY.mid, q = Math.abs(t);
    mix3(m.zen, a.zen, q, this.skyU.uZenith.value); mix3(m.hor, a.hor, q, this.skyU.uHorizon.value);
    mix3(m.cloud, a.cloud, q, this.skyU.uCloud.value); mix3(m.haze, a.haze, q, U.uHaze.value);
    mix3(m.light, a.light, q, U.uLightTint.value); mix3(m.shade, a.shade, q, U.uShadowTint.value); mix3(m.sky, a.sky, q, U.uSkyTint.value);
    this.sky.position.copy(this.camera.position);

    // Between two and three dimensions your slice has a thickness. The world is shaved
    // off above it, and the cut faces show; the page lies in the scene as a sheet at
    // the height of the slice and is eaten away as the slice thickens.
    const cutting = tau < 0.999;
    const thick = cutting ? 0.02 + (2.4 * tau) / Math.pow(1 - tau, 1.3) : 1e5;
    U.uClipH.value = cutting ? P.p[2] + Math.min(thick, 300) : 1e5;
    // from the inside the slab is cut on both faces; the lower cut arrives from far below as the view drops in
    U.uClipLo.value = cutting && e > 0.001 ? P.p[2] - Math.min(thick, 300) - ((1 - e) / e) * 6 : -1e5;
    this.cap.visible = cutting && thick < 40;
    this.cap.position.z = U.uClipH.value - 0.03;
    this.postU.uWash.value = 0;
    const fold = S.shift ? Math.sin(clamp(S.shift.t / S.shift.dur, 0, 1) * Math.PI) : 0;
    this.postU.uPulse.value = fold * 0.35;
    this.postU.uBulge.value = fold * (cutting ? smooth(0.1, 0.3, tau) : 1);
    {
      const eb = eyeBand(this.W, this.H), grow = smooth(0.1, 1, tau);
      const bc = lerp(1 - eb.yc / this.H, 0.5, grow), bh = lerp(eb.hb / this.H, 1, grow), bk = Math.pow(smooth(0.12, 1, tau), 1.6);
      this.postU.uBand.value.set(lerp(0.5, bc, e), lerp(1, bh, e), lerp(1, bk, e));
    }
    if (pageCanvas && !this.sheet) this.buildSheet(pageCanvas);
    if (this.sheet) {
      const paperA = 1 - smooth(0.1, 0.88, tau), inkA = 1 - smooth(0.6, 0.94, tau);
      this.sheet.visible = cutting && !!pageCanvas && e < 0.5 && (paperA > 0.003 || inkA > 0.003);
      if (this.sheet.visible) {
        const sc = pageScale(this.W, this.H);
        this.sheet.position.set(P.p[0], P.p[1], P.p[2] + 0.012);
        this.sheet.scale.set(this.W / sc, this.H / sc, 1);
        this.sheetU.uPaperA.value = paperA; this.sheetU.uInkA.value = inkA;
        this.pageTex.needsUpdate = true;
      }
    }

    // player
    const blink = P.inv > 0 && Math.floor(S.time * 14) % 2 === 0 && !S.shift;
    this.player.visible = P.alive && !blink && e < 0.6;
    this.player.position.set(P.p[0], P.p[1], P.p[2]);
    this.player.quaternion.set(P.q[0], P.q[1], P.q[2], P.q[3]);
    this.player.scale.setScalar(P.R);
    U.uPlayerPos.value.set(P.p[0], P.p[2], -P.p[1]);
    // a short dotted heading on the ground plane of the craft
    this.aimDabs.forEach((m, i) => {
      m.visible = P.alive && tau > 0.9 && e < 0.4;
      const d = 2.1 + i * 1.25;
      m.position.set(P.p[0] + Math.cos(P.aim) * d, P.p[1] + Math.sin(P.aim) * d, P.p[2]);
      m.scale.setScalar(0.17 - i * 0.022);
    });

    // enemies and their ghosts
    const cast = U.uCast.value;
    let nc = 0;
    const putShadow = (x, y, h, r, str) => {
      if (nc >= 20) return;
      const hg = Math.max(0, h - ground(x, y));
      cast[nc++].set(x + SHADOW_DX * hg, y + SHADOW_DY * hg, r * (1 + hg * 0.03), str / (1 + hg * 0.09));
    };
    if (P.alive) putShadow(P.p[0], P.p[1], P.p[2], 1.0, 0.75);
    const seen = new Set();
    for (const e of S.enemies) {
      seen.add(e.id);
      let A = this.actors.get(e.id);
      if (!A) {
        const mat = this.mat(SH.MESH_V, SH.MESH_F, { uCap: { value: new THREE.Vector3(...e.T.cap) }, uFlash: { value: 0 } }, { side: THREE.DoubleSide });
        const gmat = this.mat(SH.MESH_V, SH.GHOST_F, { uGhost: { value: new THREE.Vector3() }, uAlpha: { value: 0 } },
          { transparent: true, depthWrite: false, side: THREE.DoubleSide });
        A = { mesh: new THREE.Mesh(this.geo[e.T.model], mat), ghost: new THREE.Mesh(this.geo[e.T.model], gmat) };
        A.ghost.renderOrder = 5;
        this.root.add(A.mesh); this.root.add(A.ghost);
        this.actors.set(e.id, A);
      }
      const s = entScale(e, wv);
      A.mesh.visible = s > 0.01;
      A.mesh.position.set(e.p[0], e.p[1], e.p[2]);
      A.mesh.quaternion.set(e.q[0], e.q[1], e.q[2], e.q[3]);
      A.mesh.scale.setScalar(Math.max(s, 0.001));
      A.mesh.material.uniforms.uFlash.value = e.flash;
      if (s > 0.05) putShadow(e.p[0], e.p[1], e.p[2], s * 0.95, 0.7);
      // In 4D every body shows its full extent as a wash, tinted by which way along w it lies.
      // the reach of the washes along w grows as the fourth axis opens
      const dw = e.p[3] - wv, k = 1 - s / e.R;
      const ga = Math.pow(gam, 0.8) * k * clamp(1.15 - Math.abs(dw) / (e.Rw + 5 * gam + 0.01), 0, 1);
      A.ghost.visible = ga > 0.01;
      if (A.ghost.visible) {
        A.ghost.position.copy(A.mesh.position); A.ghost.quaternion.copy(A.mesh.quaternion); A.ghost.scale.setScalar(e.R);
        A.ghost.material.uniforms.uAlpha.value = ga * 0.6;
        A.ghost.material.uniforms.uGhost.value.set(dw > 0 ? 1.0 : 0.45, dw > 0 ? 0.66 : 0.62, dw > 0 ? 0.36 : 1.0);
      }
    }
    for (const [id, A] of this.actors) if (!seen.has(id)) {
      this.root.remove(A.mesh); this.root.remove(A.ghost);
      A.mesh.material.dispose(); A.ghost.material.dispose();
      this.actors.delete(id);
    }
    for (let i = nc; i < 20; i++) cast[i].w = 0;

    const pool = (kind, list, fn) => {
      const arr = this.pool[kind];
      while (arr.length < list.length) {
        const m = new THREE.Mesh(this.geo[kind], this.simpleMat);
        this.root.add(m);
        arr.push(m);
      }
      arr.forEach((m, i) => {
        m.visible = i < list.length;
        if (m.visible) fn(m, list[i]);
      });
    };
    pool('shot', S.shots, (m, s) => { m.position.set(s.p[0], s.p[1], s.p[2]); m.scale.setScalar(s.r * 1.15); });
    pool('spine', S.spines, (m, s) => {
      m.position.set(s.p[0], s.p[1], s.p[2]);
      m.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]);
      m.scale.setScalar(s.R * Math.max(0.001, 1 - Math.abs(s.p[3] - wv) / s.Rw));
    });

    // sparks
    let np = 0;
    for (const f of S.fx) {
      if (np >= 300) break;
      if (Math.abs(f.p[3] - P.p[3]) > 1.2) continue;
      this.spPos[np * 3] = f.p[0]; this.spPos[np * 3 + 1] = f.p[1]; this.spPos[np * 3 + 2] = f.p[2];
      this.spCol[np * 4] = f.col[0]; this.spCol[np * 4 + 1] = f.col[1]; this.spCol[np * 4 + 2] = f.col[2];
      this.spCol[np * 4 + 3] = clamp(f.life / f.max + 0.25, 0, 1);
      this.spSize[np] = f.size * 2.4;
      np++;
    }
    const sg = this.sparks.geometry;
    sg.setDrawRange(0, np);
    sg.attributes.position.needsUpdate = true; sg.attributes.aCol.needsUpdate = true; sg.attributes.aSize.needsUpdate = true;

    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);

    // drop a quality level if the device cannot keep up
    this.frameMs += (dtReal * 1000 - this.frameMs) * 0.05;
    if (this.frameMs > 30 && !this.noAdapt) {
      this.slowFor += dtReal;
      if (this.slowFor > 2.5 && this.quality > 0) { this.setQuality(this.quality - 1); this.slowFor = 0; this.frameMs = 16; }
    } else this.slowFor = Math.max(0, this.slowFor - dtReal);
  }
}
