// Loads the Blender-built models and prepares each one twice:
// as render attributes for the painted 3D view, and as a welded mesh for live plane cuts.
export const models = {};

export async function loadAssets() {
  const [toc, buf] = await Promise.all([
    fetch('assets/models.json').then((r) => r.json()),
    fetch('assets/models.bin').then((r) => r.arrayBuffer()),
  ]);
  const st = toc.stride;
  const V = new Float32Array(buf, 0, toc.nv * st);
  const I = new Uint32Array(buf, toc.nv * st * 4, toc.ni);
  for (const [name, m] of Object.entries(toc.models)) {
    const nv = m.nv;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const ao = new Float32Array(nv), emit = new Float32Array(nv);
    for (let i = 0; i < nv; i++) {
      const o = (m.v0 + i) * st;
      pos[i * 3] = V[o]; pos[i * 3 + 1] = V[o + 1]; pos[i * 3 + 2] = V[o + 2];
      nor[i * 3] = V[o + 3]; nor[i * 3 + 1] = V[o + 4]; nor[i * 3 + 2] = V[o + 5];
      col[i * 3] = V[o + 6]; col[i * 3 + 1] = V[o + 7]; col[i * 3 + 2] = V[o + 8];
      ao[i] = V[o + 9]; emit[i] = V[o + 10];
    }
    const idx = new Uint32Array(I.subarray(m.i0, m.i0 + m.ni));

    // Weld by position, so every edge is shared by exactly two triangles.
    const key = new Map();
    const remap = new Uint32Array(nv);
    const wp = [];
    for (let i = 0; i < nv; i++) {
      const k = Math.round(pos[i * 3] * 4096) + ',' + Math.round(pos[i * 3 + 1] * 4096) + ',' + Math.round(pos[i * 3 + 2] * 4096);
      let j = key.get(k);
      if (j === undefined) {
        j = wp.length / 3;
        key.set(k, j);
        wp.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      }
      remap[i] = j;
    }
    const wt = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
      if (a !== b && b !== c && a !== c) wt.push(a, b, c);
    }
    const wpos = new Float32Array(wp);
    models[name] = {
      name, pos, nor, col, ao, emit, idx,
      wpos, wtri: new Uint32Array(wt), wn: wpos.length / 3,
      dist: new Float32Array(wpos.length / 3),
      radius: m.radius, zmin: m.zmin, zmax: m.zmax,
      colliders: m.colliders || {},
    };
  }
  return models;
}

export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}
