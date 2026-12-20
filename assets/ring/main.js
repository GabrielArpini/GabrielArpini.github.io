(() => {
'use strict';
const C = window.Checker;
const $ = id => document.getElementById(id);
const CAMQ = (new URLSearchParams(location.search).get('cam') || '').split(',').filter(Boolean).map(Number);
if (CAMQ.length !== 6) CAMQ.length = 0;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ model of the ring */
const N = 4, KMAX = 3, M = KMAX ** N;            // 81 modules: every digit vector in base 3
const digits = [], privs = [];
for (let m = 0; m < M; m++) {
  const a = []; for (let i = 0, x = m; i < N; i++) { a.unshift(x % KMAX); x = Math.floor(x / KMAX); }
  digits.push(a); privs.push(C.priv(a));
}
const ds = a => a.join('');

/* ------------------------------------------------------------------ posts (data-driven) */
const posts = ((window.SITE && SITE.posts) || []).filter(p => p && p.t && p.d)
  .slice().sort((a, b) => b.d.localeCompare(a.d));
const dock = posts.map(p => C.postModule(p, N, KMAX));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
$('cue-n').textContent = posts.length;
$('lg-m').textContent = M;
$('entries').innerHTML = posts.map((p, i) => {
  const m = dock[i], bars = digits[m].map(d => `<i style="height:${4 + d * 5}px"></i>`).join('');
  return `<li><a href="${esc(p.u)}" data-i="${i}"><time datetime="${esc(p.d)}">${esc(window.fmt ? fmt(p.d) : p.d)}</time>`
    + `<span><span class="t">${esc(p.t)}</span>${p.q ? `<span class="q">${esc(p.q)}</span>` : ''}</span>`
    + `<span class="c">${esc(p.c || '')}</span><span class="m" title="docked at state ${ds(digits[m])}">${bars}<span>${ds(digits[m])}</span></span></a></li>`;
}).join('');

/* ------------------------------------------------------------------ live state per module */
const L = {
  vis: new Float32Array(M), visA: new Float32Array(M), hit: new Float32Array(M), dfs: new Float32Array(M),
  cex: new Uint8Array(M), cexOn: -1, cexMover: -1, focus: -1, probe: -1, flash: 0, show: -1, showMover: -1,
};
const MAXE = 512;
const E = { map: new Map(), list: [], heat: new Float32Array(MAXE), cex: new Uint8Array(MAXE), fresh: 0 };

let run = null, auto = true, acc = 0, doneAt = -1, tNow = 0, verdict = 'checking', manualK = 0;
const logLines = [];
let rateWin = [];
const log = (html) => { logLines.push(html); if (logLines.length > 14) logLines.shift(); };
const st = s => run.m.str(s);

function start(K) {
  run = new C.Run(N, K, KMAX);
  L.vis.fill(0); L.hit.fill(0); L.dfs.fill(0); L.cex.fill(0); L.cexOn = -1;
  E.map.clear(); E.list.length = 0; E.heat.fill(0); E.cex.fill(0); E.fresh = 0;
  doneAt = -1; acc = 0; verdict = 'checking';
  view = new Machines.View($('msvg'), N, K); MV.on = false; MV.ci = 0; MV.walk = -1; MV.k = 0; L.show = -1; L.cexOn = -1;
  log(`<b>check</b> token ring N=${N} K=${K} · ${run.S} states`);
  renderCex();
}
function edge(ri, rj) {
  const key = ri * M + rj; let e = E.map.get(key);
  if (e === undefined && E.list.length < MAXE) { e = E.list.length; E.list.push([ri, rj]); E.map.set(key, e); }
  return e;
}
const ev = (type, a, b, c) => {
  switch (type) {
    case 'root': log(`root ${st(a)}`); break;
    case 'expand': { const r = run.ring(a); L.vis[r] = 1; L.hit[r] = 1; rateWin.push(tNow);
      const out = run.succ(a).out; log(`exp <b>${st(a)}</b> → ${out.map(st).join(' ')}`); break; }
    case 'discover': L.vis[run.ring(a)] = 1; break;
    case 'edge': { const e = edge(run.ring(a), run.ring(b)); if (e !== undefined) E.heat[e] = 1; break; }
    case 'phase': log(`<b>bfs done</b> · dfs for livelock`); break;
    case 'dfs': L.dfs[run.ring(a)] = 1; rateWin.push(tNow); log(`dfs <b>${st(a)}</b> stack ${run.dfsS.length}`); break;
    case 'violation': L.flash = 1; log(`<span class="v">VIOLATION ${type === 'violation' ? a : ''}</span> at ${st(b)}`); break;
    case 'done':
      doneAt = tNow; verdict = a ? 'all hold' : 'violated';
      if (a) log(`<b>PASS</b> ${run.explored} states, ${run.fired} transitions`);
      else {
        const cyc = run.cex.cycle;
        for (let i = 0; i < cyc.length; i++) {
          const r = run.ring(cyc[i]); L.cex[r] = 1;
          if (i) { const e = edge(run.ring(cyc[i - 1]), r); if (e !== undefined) E.cex[e] = 1; }
        }
        log(`<b>livelock</b> ${cyc.length - 1}-cycle, never settles`);
      }
      renderCex(); break;
  }
};
function renderCex() {
  const el = $('cex');
  if (!run || !run.cex) {
    el.innerHTML = `<li class="none">${run && run.phase === 'done' ? 'no counterexample: all states converge' : 'searching…'}</li>`;
    $('h-cexn').textContent = run && run.phase === 'done' ? 'none' : 'none yet'; return;
  }
  const { stem, cycle } = run.cex;
  el.innerHTML = stem.map(s => `<li>${st(s)}</li>`).join('')
    + cycle.map((s, i) => `<li class="cyc" data-i="${i}">${st(s)}${i ? `<sub>m${run.mover(cycle[i - 1], s)}</sub>` : ''}</li>`).join('');
  $('h-cexn').textContent = `livelock · ${cycle.length - 1}-cycle`;
}

// pacing: real work units per second
function tick(dt) {
  if (!run) return;
  if (run.phase !== 'done') {
    acc += dt * (run.K === 2 ? 11 : 46);
    const n = Math.floor(acc); acc -= n;
    if (n) run.step(n, ev);
  } else if (run.cex) {
    if (auto && tNow - doneAt > 9) start(3);
  } else if (auto && tNow - doneAt > 9) start(2);
  if (run) machines(dt);
}

/* ------------------------------------------------------------------ the machines, one real transition at a time */
// MV holds the transition on screen. Every one is an edge of the model the checker is working on:
// a BFS successor of the state just expanded, the DFS edge just pushed, a step of the livelock cycle,
// or, once K=3 is proven, the single legal move from a one-token state (the token going round).
let view = null;
const MV = { on: false, a: 0, b: 0, m: -1, t: 0, dur: 0.85, src: '', ci: 0, walk: -1, k: 0 };
function nextMove() {
  const r = run;
  if (r.phase === 'done' && r.cex) {
    const cyc = r.cex.cycle, n = cyc.length - 1, i = MV.ci % n; MV.ci++;
    MV.i = i;
    return [cyc[i], cyc[i + 1], 'livelock replay', `cycle ${i + 1}/${n}, never settles`];
  }
  if (r.phase === 'done') {
    let s = MV.walk;
    if (s < 0 || !r.succ(s).legit) { s = 0; while (!r.succ(s).legit) s++; }
    const c = r.succ(s); MV.walk = c.out[0];
    return [s, c.out[0], 'token circulating', 'one token, going round'];
  }
  if (r.phase === 'dfs' && r.dfsS.length > 1) {
    const n = r.dfsS.length;
    return [r.dfsS[n - 2], r.dfsS[n - 1], 'dfs edge', `stack ${n}, hunting a livelock`];
  }
  const s = r.current >= 0 ? r.current : 0, c = r.succ(s);
  if (!c.out.length) return null;
  const k = MV.k++ % c.out.length;
  return [s, c.out[k], r.phase === 'bfs' ? 'bfs successor' : 'dfs root', `successor ${k + 1}/${c.out.length} of expanded state`];
}
function machines(dt) {
  if (!view) return;
  if (MV.on) MV.t += dt / MV.dur;
  if (!MV.on || MV.t >= 1) {
    const nx = nextMove(); if (!nx) return;
    [MV.a, MV.b, MV.src] = nx; MV.m = run.mover(MV.a, MV.b); MV.t = RM ? 0.99 : 0; MV.on = true;
    MV.dur = run.phase === 'done' ? 1.0 : 0.8;
    const A = run.m.dec(MV.a), B = run.m.dec(MV.b), i = MV.m;
    $('mv-src').textContent = MV.src;
    $('mv-st').textContent = `${A.join('')}→${B.join('')}`;
    $('mv-tx').innerHTML = `<b>m${i}</b> fires ${Machines.x(i)}:=${i ? Machines.x(i - 1) : Machines.x(0) + '+1'} (${A[i]}→${B[i]})<br>${nx[3]}`;
  }
  const A = run.m.dec(MV.a), B = run.m.dec(MV.b);
  if (RM) view.rest(B); else view.fire(A, B, MV.m, Math.min(MV.t, 0.999));
  // the 3D ring lights the same module the diagrams show
  const cur = MV.t < 0.58 ? MV.a : MV.b;
  L.show = run.ring(cur); L.showMover = MV.m;
  if (run.cex && run.phase === 'done') { L.cexOn = L.show; L.cexMover = MV.m; L.cexIdx = MV.t < 0.58 ? MV.i : MV.i + 1; }
}

/* ------------------------------------------------------------------ DOM readouts */
const inv = [...document.querySelectorAll('#inv li')];
let cexIdxShown = -1;
function readouts() {
  if (!run) return;
  const exp = run.explored, phase = run.phase === 'done' ? (run.cex ? 'FAIL' : 'PASS') : run.phase.toUpperCase();
  while (rateWin.length && rateWin[0] < tNow - 1) rateWin.shift();
  $('r-phase').textContent = run.phase === 'done' && run.cex ? 'LIVELOCK' : phase;
  const stc = $('r-phase').parentNode; stc.className = 'st ' + (run.phase === 'done' ? (run.cex ? 'fail' : 'pass') : 'run');
  $('r-k').textContent = run.K; $('r-exp').textContent = String(exp).padStart(2, '0'); $('r-tot').textContent = run.S;
  $('r-rate').textContent = rateWin.length;
  $('h-phase').textContent = run.phase === 'done' ? (run.cex ? 'counterexample' : 'verified') : run.phase === 'bfs' ? 'BFS reachability' : 'DFS livelock search';
  $('h-exp').textContent = exp; $('h-tot').textContent = run.S;
  $('h-bar').style.width = (100 * exp / run.S).toFixed(1) + '%';
  $('h-front').textContent = run.frontier(); $('h-fired').textContent = run.fired; $('h-depth').textContent = run.maxDepth;
  $('h-legit').textContent = run.legit; $('h-stack').textContent = run.dfsS.length;
  $('h-now').textContent = run.current >= 0 ? st(run.current) : '----';
  $('h-verdict').textContent = verdict;
  inv.forEach(li => { const s = run.inv[li.dataset.k]; li.className = s; li.querySelector('b').textContent = s === 'wait' ? 'queued' : s === 'run' ? 'checking' : s; });
  if (run.cex && L.cexIdx !== cexIdxShown) {
    cexIdxShown = L.cexIdx;
    document.querySelectorAll('#cex li.cyc').forEach(li => li.classList.toggle('on', +li.dataset.i === L.cexIdx));
  }
  $('log').innerHTML = logLines.map(l => `<div>${l}</div>`).join('');
  $('r-clock').textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour12: false });
}
function probeText(m) {
  if (m < 0) return 'point at a module';
  const a = digits[m], p = privs[m];
  let s = `module ${String(m).padStart(2, '0')} · state <b>${ds(a)}</b> · ${p.length} token${p.length === 1 ? '' : 's'} (m${p.join(',m')})`;
  if (run && a.every(d => d < run.K)) {
    const x = run.m.enc(a);
    s += run.visited[x] ? ` · reached at depth ${run.depth[x]}` : ' · not reached yet';
    if (L.cex[m]) s += ' · on livelock cycle';
  } else if (run) s += ` · outside K=${run.K}`;
  const pi = dock.indexOf(m); if (pi >= 0) s += ` · docks “${esc(posts[pi].t)}”`;
  return s;
}
let probeShown = -2;
document.querySelectorAll('.ctl button').forEach(b => b.addEventListener('click', () => {
  const k = +b.dataset.k;
  auto = k === 0; manualK = k;
  document.querySelectorAll('.ctl button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  start(k || 2);
  if (RM) { run.finish(ev); doneAt = tNow; rateWin.length = 0; L.flash = 0; L.cexIdx = 1; L.hit.fill(0); L.dfs.fill(0); if (run.cex) tick(0); readouts(); requestFrame(); }
}));
document.querySelectorAll('#entries a').forEach(a => {
  const on = () => { L.focus = dock[+a.dataset.i]; requestFrame(); }, off = () => { L.focus = -1; requestFrame(); };
  a.addEventListener('pointerenter', on); a.addEventListener('focus', on);
  a.addEventListener('pointerleave', off); a.addEventListener('blur', off);
});

/* ------------------------------------------------------------------ WebGL ring */
let G = null, frameReq = false;
function requestFrame() { if (RM && G && !frameReq) { frameReq = true; requestAnimationFrame(() => { frameReq = false; G.render(1); }); } }

function initGL() {
  if (!window.THREE) return null;
  const canvas = $('gl');
  let R;
  try { R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) { return null; }
  if (!R.capabilities.isWebGL2) { R.dispose(); return null; }
  const DPR = Math.min(devicePixelRatio || 1, 1.5);
  R.setPixelRatio(DPR);
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 9000);
  const LDIR = new THREE.Vector3(-0.92, 0.16, -0.36).normalize();

  /* --- lights: one hard star, almost nothing else --- */
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.copy(LDIR).multiplyScalar(160); sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 20; sc.far = 330;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  const shine = new THREE.DirectionalLight(0xffffff, 0.07); shine.position.set(0.2, -1, 0.3); scene.add(shine);
  scene.add(new THREE.AmbientLight(0xffffff, 0.022));

  /* --- concrete: world-noise formwork, stains, panel seams --- */
  const NOISE = `
    float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
      return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}`;
  function concrete(base, rough) {
    const mat = new THREE.MeshStandardMaterial({ color: base, roughness: rough, metalness: 0.0 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 cw = vec4(transformed,1.);
          #ifdef USE_INSTANCING
            cw = instanceMatrix * cw;
          #endif
          vObj = (modelMatrix * cw).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;' + NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 q = vObj;
          float big = fbm(q*.09), mid = fbm(q*.55), fine = vn(q*5.);
          float streak = fbm(vec3(q.x*.7, q.y*.06, q.z*.7));
          float form = smoothstep(.46,.5,abs(fract(q.y*.62)-.5));
          diffuseColor.rgb *= (.46 + .42*big + .2*mid + .08*fine) * (1. - .45*smoothstep(.45,.8,streak)) * (1. - .28*form);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - .25*fbm(vObj*.8), .45, 1.);`);
    };
    return mat;
  }
  const matHull = concrete(0x808080, 0.9), matDark = concrete(0x4a4a4a, 0.8), matMetal = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.7 });
  const matGlow = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  /* --- ring geometry --- */
  const R0 = 60, LEN = 3.95, world = new THREE.Group(), ring = new THREE.Group();
  world.add(ring); scene.add(world);
  world.rotation.set(0.2, 0, 0.1);
  const prof = (pts, depth) => {
    const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); g.computeVertexNormals(); return g;
  };
  const HULL = [[-8, -4], [-6.4, -5.4], [3.6, -5.4], [8.6, -1.9], [8.6, 1.9], [3.6, 5.4], [-6.4, 5.4], [-8, 4]];
  const hullG = prof(HULL, LEN);
  const collarG = prof(HULL.map(([x, y]) => [x * 1.1 + 0.3, y * 1.16]), 0.85);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const tmp = new THREE.Object3D();
  const place = (o, ang, r, y, sx, sy, sz, lx = 0) => {
    // local x = radial out, local z = tangent
    o.position.set((r + lx) * Math.cos(ang), y, (r + lx) * Math.sin(ang));
    o.rotation.set(0, -ang, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); return o.matrix;
  };
  const ang = m => (m / M) * Math.PI * 2;
  const inst = (g, mat, n, shadow = true) => { const im = new THREE.InstancedMesh(g, mat, n); im.castShadow = shadow; im.receiveShadow = true; ring.add(im); return im; };

  const hull = inst(hullG, matHull, M), collar = inst(collarG, matDark, M);
  for (let m = 0; m < M; m++) {
    hull.setMatrixAt(m, place(tmp, ang(m), R0, 0, 1, 1, 1));
    collar.setMatrixAt(m, place(tmp, ang(m + 0.5), R0, 0, 1, 1, 1));
  }
  // top greebles: conduits, vents, plant blocks, seeded by module index
  const rnd = (s => () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; })(0x9e3779b9);
  const GPM = 3, greeb = inst(box, matDark, M * GPM + M * 2);
  let gi = 0;
  for (let m = 0; m < M; m++) {
    const a = ang(m);
    greeb.setMatrixAt(gi++, place(tmp, a, R0, 5.9, 1.1, 1.0, LEN + 0.9, -4.5));   // continuous conduit
    greeb.setMatrixAt(gi++, place(tmp, a, R0, 5.7, 0.7, 0.6, LEN + 0.9, 1.5));
    for (let k = 0; k < GPM; k++) {
      const w = 1.6 + rnd() * 2.4, h = 0.5 + Math.floor(rnd() * 3) * 0.6, d = 1.2 + rnd() * 1.6;
      greeb.setMatrixAt(gi++, place(tmp, a + (k - 1) * 0.022, R0, 5.4 + h / 2, w, h, d, -3.4 + rnd() * 5));
    }
  }
  // underside keel: heavy ribs facing the planet
  const keel = inst(box, matDark, M);
  for (let m = 0; m < M; m++) keel.setMatrixAt(m, place(tmp, ang(m + 0.5), R0, -6.4, 9, 2.2, 0.9, -1));
  // continuous outer/inner bands
  const band = (r, y, t) => { const g = new THREE.TorusGeometry(r, t, 6, 400); g.rotateX(Math.PI / 2); const me = new THREE.Mesh(g, matMetal); me.position.y = y; me.castShadow = me.receiveShadow = true; ring.add(me); };
  band(R0 + 8.95, 2.25, 0.28); band(R0 + 8.95, -2.25, 0.28); band(R0 - 8.3, 4.4, 0.32); band(R0 - 8.3, -4.4, 0.32);

  // state slots: 4 per wall (one per machine), slot length = digit, light = checker facts
  const SL = 4, slots = new THREE.InstancedMesh(box, matGlow, M * SL * 2);
  slots.instanceMatrix.setUsage(THREE.StaticDrawUsage); ring.add(slots);
  for (let m = 0; m < M; m++) for (let i = 0; i < SL; i++) {
    const len = 3.1 * (digits[m][i] + 1) / KMAX;
    slots.setMatrixAt((m * SL + i) * 2, place(tmp, ang(m), R0, 1.35 - i * 0.9, 0.3, 0.42, len, 8.55));
    slots.setMatrixAt((m * SL + i) * 2 + 1, place(tmp, ang(m), R0, 2.7 - i * 1.8, 0.3, 0.75, len, -7.96));
    slots.setColorAt((m * SL + i) * 2, new THREE.Color(0, 0, 0)); slots.setColorAt((m * SL + i) * 2 + 1, new THREE.Color(0, 0, 0));
  }

  // hub + spokes: the physical structure
  const hubG = new THREE.CylinderGeometry(9, 11, 18, 12);
  const hub = new THREE.Mesh(hubG, matHull); hub.castShadow = hub.receiveShadow = true; ring.add(hub);
  for (let k = -3; k <= 3; k++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(11.6 - Math.abs(k) * 0.4, 11.6 - Math.abs(k) * 0.4, 0.9, 12), matDark);
    c.position.y = k * 2.6; c.castShadow = c.receiveShadow = true; ring.add(c);
  }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 56, 8), matDark); spine.castShadow = true; ring.add(spine);
  const spineCap = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 4.2, 6, 8), matHull); spineCap.position.y = 28; ring.add(spineCap);
  const spokeG = prof([[0, -1.6], [0.8, -2.4], [42, -1.6], [42, 1.6], [0.8, 2.4], [0, 1.6]], 2.6);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.05;
    for (const y of [-2.8, 2.8]) {
      const s = new THREE.Mesh(spokeG, matHull); s.position.set(10 * Math.cos(a), y, 10 * Math.sin(a)); s.rotation.y = -a;
      s.castShadow = s.receiveShadow = true; ring.add(s);
    }
    const tie = new THREE.Mesh(box, matDark); place(tie, a, 31, 0, 40, 3.2, 0.7); tie.castShadow = true; ring.add(tie);
  }

  // docked notes: masts on the outer wall, one per post
  const cnt = new Uint8Array(M), mastIdx = [];
  const masts = inst(box, matMetal, Math.max(1, posts.length)), beacons = new THREE.InstancedMesh(box, matGlow, Math.max(1, posts.length));
  ring.add(beacons); masts.count = beacons.count = posts.length;
  posts.forEach((p, i) => {
    const m = dock[i], k = cnt[m]++, a = ang(m) + (k - 0.5) * 0.012, h = 4 + (p.t.length % 5) + k * 1.5;
    masts.setMatrixAt(i, place(tmp, a, R0, 5.4 + h / 2, 0.35, h, 0.35, 6.2));
    beacons.setMatrixAt(i, place(tmp, a, R0, 5.4 + h, 0.45, 0.3, 0.45, 6.2));
    beacons.setColorAt(i, new THREE.Color(1, 1, 1));
    mastIdx.push(m);
  });

  // tugs: tiny craft for scale
  const tugs = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.Group(), b = new THREE.Mesh(box, matMetal); b.scale.set(0.9, 0.35, 0.4); g.add(b);
    const l = new THREE.Mesh(box, matGlow); l.scale.set(0.12, 0.12, 0.12); l.position.x = -0.5; g.add(l);
    g.userData = { r: R0 + 12 + k * 3, y: 2 + k * 2.5, a0: k * 2.1, w: 0.012 + k * 0.004 }; ring.add(g); tugs.push(g);
  }

  // transition beams: real explored edges, curved through the hub like spokes
  const SEG = 18, ePos = new Float32Array(MAXE * SEG * 2 * 3), eCol = new Float32Array(MAXE * SEG * 2 * 3);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 3).setUsage(THREE.DynamicDrawUsage));
  const beams = new THREE.LineSegments(eGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  beams.frustumCulled = false; ring.add(beams);
  let built = 0;
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3(), pt = new THREE.Vector3();
  function buildEdges() {
    if (E.list.length < built) built = 0;
    for (; built < E.list.length; built++) {
      const [i, j] = E.list[built], ai = ang(i), aj = ang(j), rr = R0 - 8.2;
      pA.set(rr * Math.cos(ai), 0.8, rr * Math.sin(ai)); pB.set(rr * Math.cos(aj), 0.8, rr * Math.sin(aj));
      const lift = 3 + 9 * (1 - Math.abs(Math.cos((ai - aj) / 2)));
      pC.copy(pA).add(pB).multiplyScalar(0.16); pC.y = lift + (built % 5) * 0.7;
      let o = built * SEG * 6, prev = null;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG, u = 1 - t;
        pt.set(u * u * pA.x + 2 * u * t * pC.x + t * t * pB.x, u * u * pA.y + 2 * u * t * pC.y + t * t * pB.y, u * u * pA.z + 2 * u * t * pC.z + t * t * pB.z);
        if (prev) { ePos.set([prev[0], prev[1], prev[2], pt.x, pt.y, pt.z], o); o += 6; }
        prev = [pt.x, pt.y, pt.z];
      }
    }
    eGeo.attributes.position.needsUpdate = true;
    eGeo.setDrawRange(0, E.list.length * SEG * 2);
  }

  /* --- planet limb and star --- */
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), new THREE.ShaderMaterial({
    uniforms: { uL: { value: LDIR } },
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uL; varying vec3 vN; varying vec3 vW; ${NOISE}
      void main(){ vec3 v = normalize(cameraPosition - vW); float ndl = dot(vN,uL);
        float fr = pow(1. - max(dot(vN,v),0.), 5.);
        float day = smoothstep(-.06,.35,ndl);
        float cl = fbm(vN*vec3(9.,26.,9.));
        vec3 c = vec3(.003 + .014*cl) * day + vec3(1.)*pow(fr,1.6)*smoothstep(-.1,.3,ndl)*.5;
        gl_FragColor = vec4(c,1.); }`,
  }));
  planet.scale.setScalar(2400); planet.position.set(300, -2700, -900); scene.add(planet);
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vU; void main(){ float d = length(vU-.5)*2.; float c = smoothstep(.13,.1,d)*6. + exp(-d*7.)*.6 + exp(-d*2.5)*.08; gl_FragColor = vec4(vec3(c),1.); }`,
  }));
  star.scale.setScalar(260); star.position.copy(LDIR).multiplyScalar(4000); scene.add(star);

  /* --- post: HDR scene, bloom, monochrome grade, grain --- */
  const hdr = R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float');
  const RT = (w, h, s = 0) => new THREE.WebGLRenderTarget(w, h, { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: s });
  let rtS = RT(4, 4, 4), rtA = RT(4, 4), rtB = RT(4, 4);
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsScene.add(quad);
  const VS = `varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy,0.,1.); }`;
  const SH = (fs, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
  const mBright = SH(`uniform sampler2D t; varying vec2 vU; void main(){ vec3 c = texture2D(t,vU).rgb; float l = dot(c,vec3(.2126,.7152,.0722)); gl_FragColor = vec4(c*smoothstep(.9,2.2,l),1.); }`, { t: { value: null } });
  const mBlur = SH(`uniform sampler2D t; uniform vec2 d; varying vec2 vU; void main(){
      vec3 s = texture2D(t,vU).rgb*.227;
      s += (texture2D(t,vU+d*1.385).rgb + texture2D(t,vU-d*1.385).rgb)*.316;
      s += (texture2D(t,vU+d*3.231).rgb + texture2D(t,vU-d*3.231).rgb)*.07;
      gl_FragColor = vec4(s,1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
  const mComp = SH(`uniform sampler2D tS, tB; uniform float uT, uFlash, uAsp, uGrain; varying vec2 vU;
    float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec3 c = texture2D(tS,vU).rgb + texture2D(tB,vU).rgb*.85;
      float l = dot(aces(c*1.15), vec3(.2126,.7152,.0722));
      l = pow(l, 1./2.2);
      l = l*l*(3.-2.*l)*.35 + l*.65;
      vec2 q = (vU-.5)*vec2(uAsp,1.);
      l *= smoothstep(1.3,.25,length(q));
      l = mix(l, 1., uFlash*.8);
      l += (hh(vU*1733. + uT) - .5) * uGrain;
      gl_FragColor = vec4(vec3(l),1.); }`,
    { tS: { value: null }, tB: { value: null }, uT: { value: 0 }, uFlash: { value: 0 }, uAsp: { value: 1 }, uGrain: { value: RM ? 0.02 : 0.045 } });
  const pass = (mat, target) => { quad.material = mat; R.setRenderTarget(target); R.render(fsScene, fsCam); };

  /* --- camera --- */
  let W = 1, H = 1, phone = false, scale = 1;
  function resize() {
    W = innerWidth; H = innerHeight; phone = W < 820 || W / H < 0.9;
    applyScale();
    camera.aspect = W / H; camera.fov = phone ? 58 : 36; camera.updateProjectionMatrix();
    mComp.uniforms.uAsp.value = W / H;
  }
  resize(); addEventListener('resize', () => { resize(); requestFrame(); });
  const ptr = { x: 0, y: 0, sx: 0, sy: 0, px: -1, py: -1, moved: false };
  addEventListener('pointermove', e => { ptr.x = e.clientX / W * 2 - 1; ptr.y = e.clientY / H * 2 - 1; ptr.px = e.clientX; ptr.py = e.clientY; ptr.moved = true; }, { passive: true });
  addEventListener('scroll', requestFrame, { passive: true });

  const camP = new THREE.Vector3(), camT = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const col = new THREE.Color();
  const ease = x => x * x * (3 - 2 * x);

  function render(dt) {
    const T = tNow;
    dt = Math.min(dt, 0.5);
    ptr.sx += (ptr.x - ptr.sx) * Math.min(1, dt * 2.5); ptr.sy += (ptr.y - ptr.sy) * Math.min(1, dt * 2.5);
    const sp = ease(Math.min(1, Math.max(0, scrollY / (H * 0.95))));
    // hero: low over the rim, the near side out of frame. reveal: the state graph from above
    if (phone) {
      v1.set(-20, 24, 66); v2.set(30, -12, 10);
      camP.set(4, 232, 46); camT.set(0, 0, -6);
    } else {
      v1.set(-8, 9, 74); v2.set(40, 3, 26);
      camP.set(0, 150, 44); camT.set(-4, 0, -2);
    }
    if (CAMQ.length) { v1.set(CAMQ[0], CAMQ[1], CAMQ[2]); v2.set(CAMQ[3], CAMQ[4], CAMQ[5]); }
    camera.position.lerpVectors(v1, camP, sp); camera.position.x += ptr.sx * 4 * (1 - sp); camera.position.y -= ptr.sy * 2.5 * (1 - sp);
    camera.position.x += Math.sin(T * 0.05) * 2;
    v2.lerp(camT, sp); camera.lookAt(v2);
    ring.rotation.y = RM ? 0.4 : 0.4 + T * 0.012;

    // module light: the checker's facts
    for (let m = 0; m < M; m++) {
      L.visA[m] += (L.vis[m] - L.visA[m]) * Math.min(1, dt * 6 || 1);
      L.hit[m] *= Math.exp(-dt * 3); L.dfs[m] *= Math.exp(-dt * 2);
      const v = L.visA[m], p = privs[m], focus = L.focus === m || L.probe === m;
      for (let i = 0; i < SL; i++) {
        let e = 0.006 + v * (p.includes(i) ? 1.35 : 0.3) + L.hit[m] * 2.0 + L.dfs[m] * 0.9 * v;
        if (L.cex[m]) e = 0.5 + (L.cexOn === m ? (i === L.cexMover ? 9 : 3) : 0) + 0.25 * Math.sin(T * 9 + m);
        if (L.show === m && !L.cex[m]) e += i === L.showMover ? 7 : 2.2;
        if (focus) e += 3.5;
        col.setScalar(e); slots.setColorAt((m * SL + i) * 2, col); col.setScalar(e * 0.8); slots.setColorAt((m * SL + i) * 2 + 1, col);
      }
    }
    slots.instanceColor.needsUpdate = true;
    for (let i = 0; i < posts.length; i++) { col.setScalar(L.focus === mastIdx[i] ? 9 : 1.1 + 0.3 * Math.sin(T * 1.3 + i)); beacons.setColorAt(i, col); }
    if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;

    // beams
    buildEdges();
    const cexLive = run && run.cex;
    for (let e = 0; e < E.list.length; e++) {
      E.heat[e] *= Math.exp(-dt * 1.6);
      let c = 0.09 + E.heat[e] * 1.6;
      if (cexLive) c = E.cex[e] ? 0.9 + 0.6 * Math.sin(T * 8 - e) : 0.03;
      const [i, j] = E.list[e]; if (L.focus === i || L.focus === j || L.probe === i || L.probe === j) c += 1.2;
      const base = e * SEG * 6;
      for (let s = 0; s < SEG * 2; s++) {
        const t = Math.floor((s + 1) / 2) / SEG, taper = Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 0.7 + 0.3;
        eCol[base + s * 3] = eCol[base + s * 3 + 1] = eCol[base + s * 3 + 2] = c * taper;
      }
    }
    eGeo.attributes.color.needsUpdate = true;

    tugs.forEach(g => { const u = g.userData, a = u.a0 + T * u.w; g.position.set(u.r * Math.cos(a), u.y, u.r * Math.sin(a)); g.rotation.y = -a - Math.PI / 2; });
    star.lookAt(camera.position);

    // probe: which module is under the pointer
    if (ptr.moved && sp < 0.98) {
      ptr.moved = false; ndc.set(ptr.px / W * 2 - 1, -(ptr.py / H * 2 - 1)); ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(hull, false)[0];
      L.probe = hit ? hit.instanceId : -1;
    }

    L.flash *= Math.exp(-dt * 7);
    mComp.uniforms.uFlash.value = L.flash; mComp.uniforms.uT.value = RM ? 0 : (T * 60) % 1000;
    R.setRenderTarget(rtS); R.render(scene, camera);
    mBright.uniforms.t.value = rtS.texture; pass(mBright, rtA);
    for (let k = 0; k < 2; k++) {
      mBlur.uniforms.t.value = rtA.texture; mBlur.uniforms.d.value.set((1 + k * 1.5) / rtA.width, 0); pass(mBlur, rtB);
      mBlur.uniforms.t.value = rtB.texture; mBlur.uniforms.d.value.set(0, (1 + k * 1.5) / rtA.height); pass(mBlur, rtA);
    }
    mComp.uniforms.tS.value = rtS.texture; mComp.uniforms.tB.value = rtA.texture; pass(mComp, null);
  }
  // adaptive resolution: hold ~30fps on weak GPUs (software rasterizers included)
  let frames = 0, t0 = 0;
  function adapt(now) {
    if (!t0) t0 = now;
    if (++frames < 12) return;
    const ms = (now - t0) / frames; frames = 0; t0 = now;
    if (ms > 40 && scale > 0.5) { scale = Math.max(0.5, scale * 0.7); applyScale(); }
  }
  function applyScale() {
    const pr = DPR * scale; R.setPixelRatio(pr); R.setSize(W, H, false);
    const pw = Math.floor(W * pr), ph = Math.floor(H * pr);
    rtS.setSize(pw, ph); rtA.setSize(pw >> 2, ph >> 2); rtB.setSize(pw >> 2, ph >> 2);
    if (scale < 0.75 && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map && sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  return { render, adapt };
}

/* ------------------------------------------------------------------ boot */
function boot() {
  try { G = initGL(); } catch (e) { console.error(e); G = null; }
  if (!G) document.documentElement.classList.add('nogl');
  start(2);
  if (RM) {
    run.finish(ev); doneAt = 0; auto = false; tNow = 0; L.cexIdx = 1; tick(0);
    rateWin.length = 0; L.flash = 0; L.vis.forEach((v, m) => { L.visA[m] = v; }); L.hit.fill(0); L.dfs.fill(0);
    readouts(); $('probe').innerHTML = probeText(-1); if (G) G.render(1);
    addEventListener('pointermove', () => { requestFrame(); setTimeout(() => { readouts(); $('probe').innerHTML = probeText(L.probe); }, 60); }, { passive: true });
    return;
  }
  let last = performance.now(), lastUI = 0;
  const loop = now => {
    const wall = Math.min(1.5, (now - last) / 1000); last = now; tNow += wall;
    if (tNow > 0.4) tick(wall);
    if (G) { G.render(wall); G.adapt(now); }
    if (now - lastUI > 100) {
      lastUI = now; readouts();
      if (L.probe !== probeShown) { probeShown = L.probe; $('probe').innerHTML = probeText(L.probe); }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
})();
