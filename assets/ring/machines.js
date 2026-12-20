// Engraved state diagrams of the N machines of Dijkstra's ring, drawn from the model itself.
// Machine 0:  x0 = x(N-1)  ->  x0 := x0+1 mod K      (one arc per value)
// Machine i:  xi != x(i-1) ->  xi := x(i-1)          (an arc between every pair of values)
// Links between frames: machine i+1 reads x_i, so that is the path a token takes.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, at, parent, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  const x = i => 'x' + String(i).split('').map(d => SUB[+d]).join('');

  // four frames clockwise around a square: the ring, read in order
  const VB = 320, H = 62, CEN = [[76, 76], [244, 76], [244, 244], [76, 244]];

  function View(svg, N, K) {
    this.svg = svg; this.N = N; this.K = K;
    svg.setAttribute('viewBox', `0 0 ${VB} ${VB}`);
    svg.innerHTML = '';
    const defs = el('defs', {}, svg);
    const mk = (id, cls) => { const m = el('marker', { id, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, defs); el('path', { d: 'M0,0.8 L7.5,4 L0,7.2 Z', class: cls }, m); };
    mk('ah', 'ahd'); mk('ahOn', 'ahl');
    this.links = []; this.machines = [];
    // ring links: frame i -> frame i+1, labelled with the variable that crosses
    for (let i = 0; i < N; i++) {
      const [ax, ay] = CEN[i], [bx, by] = CEN[(i + 1) % N];
      const dx = Math.sign(bx - ax), dy = Math.sign(by - ay);
      const p = [ax + dx * (H + 4), ay + dy * (H + 4)], q = [bx - dx * (H + 6), by - dy * (H + 6)];
      const path = el('path', { d: `M${p} L${q}`, class: 'lk', 'marker-end': 'url(#ah)' }, svg);
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const lx = mx + (dy ? (ax > VB / 2 ? 9 : -9) : 0), ly = my + (dx ? (ay > VB / 2 ? 14 : -7) : 3);
      el('text', { x: lx, y: ly, class: 'lkt', 'text-anchor': dy ? (ax > VB / 2 ? 'start' : 'end') : 'middle' }, svg, x(i));
      this.links.push(path);
    }
    el('text', { x: VB / 2, y: VB / 2 - 3, class: 'ctr', 'text-anchor': 'middle' }, svg, 'N=' + N);
    this.kLabel = el('text', { x: VB / 2, y: VB / 2 + 10, class: 'ctr', 'text-anchor': 'middle' }, svg, 'K=' + K);

    for (let i = 0; i < N; i++) {
      const [cx, cy] = CEN[i], g = el('g', { class: 'm' }, svg);
      el('rect', { x: cx - H, y: cy - H, width: 2 * H, height: 2 * H, class: 'fr' }, g);
      el('text', { x: cx - H + 8, y: cy - H + 16, class: 'mn' }, g, 'm' + i);
      const tag = el('g', { class: 'tok' }, g);
      el('rect', { x: cx + H - 50, y: cy - H + 6, width: 44, height: 14 }, tag);
      el('text', { x: cx + H - 28, y: cy - H + 16.5, 'text-anchor': 'middle' }, tag, 'TOKEN');
      const guard = i === 0 ? `${x(0)}=${x(N - 1)} → +1` : `${x(i)}≠${x(i - 1)} → ${x(i)}:=${x(i - 1)}`;
      el('text', { x: cx, y: cy + H - 9, class: 'gd', 'text-anchor': 'middle' }, g, guard);
      // value nodes on a small circle
      const R = K === 2 ? 27 : 28, oy = cy - 1, pos = [];
      for (let v = 0; v < K; v++) {
        const a = K === 2 ? Math.PI + v * Math.PI : -Math.PI / 2 + v * 2 * Math.PI / K;
        pos.push([cx + R * Math.cos(a), oy + R * Math.sin(a)]);
      }
      const arcs = {};
      const arc = (a, b) => {
        const [px, py] = pos[a], [qx, qy] = pos[b], mx = (px + qx) / 2, my = (py + qy) / 2;
        let nx = -(qy - py), ny = qx - px; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
        const bend = K === 2 ? 17 : 11, c = [mx + nx * bend, my + ny * bend];
        const trim = (from, to, r) => { const d = Math.hypot(to[0] - from[0], to[1] - from[1]); return [from[0] + (to[0] - from[0]) * r / d, from[1] + (to[1] - from[1]) * r / d]; };
        const s = trim(pos[a], c, 11.5), e = trim(pos[b], c, 12.5);
        arcs[a + '>' + b] = el('path', { d: `M${s} Q${c} ${e}`, class: 'ar', 'marker-end': 'url(#ah)' }, g);
      };
      for (let a = 0; a < K; a++) {
        if (i === 0) arc(a, (a + 1) % K);
        else for (let b = 0; b < K; b++) if (b !== a) arc(a, b);
      }
      const nodes = pos.map((p, v) => {
        const n = el('g', { class: 'nd' }, g);
        el('circle', { cx: p[0], cy: p[1], r: 10.5 }, n);
        el('text', { x: p[0], y: p[1] + 4.2, 'text-anchor': 'middle' }, n, v);
        return n;
      });
      this.machines.push({ g, nodes, arcs });
    }
    this.dot = el('rect', { width: 8, height: 8, x: -4, y: -4, class: 'dot' }, svg);
    this.dot.style.display = 'none';
  }
  // show a state: current value per machine, tokens where a machine is privileged
  View.prototype.set = function (a, priv, fired, phase) {
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const M = this.machines[i], tok = priv.includes(i);
      M.g.classList.toggle('on', tok);
      M.nodes.forEach((n, v) => n.classList.toggle('cur', v === a[i]));
      // the arc this machine would fire now, if it holds the token
      const nxt = i === 0 ? (a[0] + 1) % this.K : a[i - 1];
      for (const k in M.arcs) {
        const p = M.arcs[k], en = tok && k === a[i] + '>' + nxt, hot = fired && fired.m === i && k === fired.k;
        p.classList.toggle('en', en && !hot); p.classList.toggle('hot', !!hot);
        p.setAttribute('marker-end', hot || en ? 'url(#ahOn)' : 'url(#ah)');
      }
    }
    this.links.forEach((l, i) => {
      const hot = fired && fired.m === i && phase === 2;
      l.classList.toggle('hot', !!hot); l.setAttribute('marker-end', hot ? 'url(#ahOn)' : 'url(#ah)');
    });
  };
  // animate one transition: p in [0,1). first along the machine's arc, then across the link it feeds
  View.prototype.fire = function (a, b, m, p) {
    const k = a[m] + '>' + b[m], path = this.machines[m].arcs[k];
    const ph = p < 0.58 ? 1 : 2, q = ph === 1 ? p / 0.58 : (p - 0.58) / 0.42;
    this.set(ph === 1 ? a : b, Checker.priv(ph === 1 ? a : b), { m, k }, ph);
    const tgt = ph === 1 ? path : this.links[m];
    if (!tgt) return;
    const L = tgt.getTotalLength(), e = q * q * (3 - 2 * q), pt = tgt.getPointAtLength(L * e);
    this.dot.style.display = '';
    this.dot.setAttribute('transform', `translate(${pt.x.toFixed(2)},${pt.y.toFixed(2)}) rotate(45)`);
  };
  View.prototype.rest = function (a) { this.dot.style.display = 'none'; this.set(a, Checker.priv(a), null, 0); };

  window.Machines = { View, x };
})();
