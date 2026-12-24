// node ios/tools/tour.mjs  ->  the steps for a simulator run, as JSON (see Flatlandz/SelfCheck.swift)
// Each step: a bit of script to run in the page, how long to wait before the picture is taken, and whether to turn the device first.
const till = (test, s = 60) => `{const t=performance.now();while(!(${test})){if(performance.now()-t>${s * 1000})throw new Error('waited ${s} s for '+${JSON.stringify(test)});await new Promise(r=>setTimeout(r,100))}}`;
const rest = (s) => `await new Promise(r=>setTimeout(r,${s * 1000}));`;
// frames actually drawn over two seconds, and what the page spends on each
const pace = `let n=0,go=true,w=0,l=performance.now();const f=(t)=>{n++;const q=performance.now();w=Math.max(w,q-l);l=q;if(go)requestAnimationFrame(f)};requestAnimationFrame(f);const t0=performance.now();${rest(2)}go=false;const fps=+(n/((performance.now()-t0)/1000)).toFixed(1);`;
const tell = `return JSON.stringify({s:T.state,vd:+T.G.vd.toFixed(2),fps,worst:Math.round(w),mpx:+(T.painter.rw*T.painter.rh/1e6).toFixed(2),fine:T.painter.fine,tris:T.painter.r.info.render.triangles,calls:T.painter.r.info.render.calls,plate:T.D&&T.D.plate&&T.D.plate.no,foes:T.G.foes.length,hp:T.G.P.hp,size:[innerWidth,innerHeight]})`;
const fly = (i, secs) => `T.launch(${i},false,1884);T.G.god=true;${rest(secs)}` + pace + tell;
const hold = (v, eye = 0) => `T.G.god=true;T.G.reach=[1,4];T.G.freeTension=true;T.G.eyeTarget=${eye};T.G.eye=${eye};T.G.jump(${v});${rest(1.6)}` + pace + tell;
const steps = [
  { name: 'title', js: till('window.T&&T.ready') + `const g=T.painter.r.getContext(),x=g.getExtension('WEBGL_debug_renderer_info');await document.fonts.ready;` + rest(2) + pace + `return JSON.stringify({fps,app:window.FLATLANDZ,origin:location.origin,gl:x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):'',ext:['EXT_color_buffer_float','EXT_color_buffer_half_float','OES_texture_float_linear','EXT_texture_filter_anisotropic'].filter(k=>g.getExtension(k)),lost:g.isContextLost(),err:g.getError(),hint:!document.getElementById('home_').hidden,inset:['Top','Right','Bottom','Left'].map(k=>getComputedStyle(document.getElementById('probe'))['padding'+k]),fonts:[...document.fonts].map(f=>f.status),canvas:[document.getElementById('gl').width,document.getElementById('gl').height],size:[innerWidth,innerHeight,devicePixelRatio],agent:navigator.userAgent})` },
  { name: 'title-page', js: `T.G.tour=0;T.G.nextT=1e9;T.G.jump(2);` + rest(1) + `return 1` },
  { name: 'title-hyper', js: `T.G.nextT=1e9;T.G.jump(4);` + rest(1) + `return 1` },
  { name: 'begin', js: `document.getElementById('begin').click();` + till(`T.state==='play'`, 10) + rest(5) + pace + tell },
  ...[[1, 9], [2, 9], [3, 9], [4, 8], [5, 9], [6, 9], [7, 12]].map(([i, s]) => ({ name: 'plate-' + (i + 1), js: fly(i, s) })),
  { name: 'at-1', js: `T.launch(4,false,1884);` + hold(1) }, ...[1.5, 2, 2.2, 2.5, 2.8, 3, 3.5, 4].map((v) => ({ name: 'at-' + v, js: hold(v) })),
  { name: 'eye-3', js: hold(3, 1) }, { name: 'eye-2', js: hold(2, 1) },
  { name: 'pause', js: `T.G.eyeTarget=T.G.eye=0;T.pause(true);return document.getElementById('rate').textContent` },
  { name: 'end', js: `T.pause(false);T.finish(false);return document.getElementById('endP').textContent`, wait: 1.2 },
  { name: 'saved', js: `localStorage.setItem('flatlandz',JSON.stringify({far:4,best:900}));return localStorage.getItem('flatlandz')` },
  { name: 'side-3', turn: 'side', js: till('innerWidth>innerHeight', 20) + `T.launch(4,false,1884);` + hold(3) },
  { name: 'side-2', js: hold(2) },
  { name: 'side-title', js: `T.toTitle();` + rest(2.5) + `return JSON.stringify([innerWidth,innerHeight])` },
  { name: 'back-up', turn: 'up', js: till('innerWidth<innerHeight', 20) + rest(1) + `return JSON.stringify([innerWidth,innerHeight,document.getElementById('gl').width])` },
];
console.log(JSON.stringify(steps));
