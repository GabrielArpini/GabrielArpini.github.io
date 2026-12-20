// Explicit-state model checker for Dijkstra's K-state self-stabilizing token ring.
// N machines on a ring. Machine 0 is privileged when x0 == x(N-1) and fires x0 := x0+1 mod K.
// Machine i>0 is privileged when xi != x(i-1) and fires xi := x(i-1). A central daemon picks
// any privileged machine, so every privilege is an outgoing transition.
// Legitimate = exactly one privilege (one token). Checked live, incrementally:
//   deadlock-free  every state has a privilege            (BFS, every state)
//   closure        legit -> legit on every transition     (BFS, every edge)
//   convergence    no cycle among illegitimate states     (DFS cycle search = livelock)
(function () {
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function Model(N, K) {
    this.N = N; this.K = K; this.S = K ** N;
    this.pw = []; for (let i = 0; i < N; i++) this.pw.push(K ** (N - 1 - i));
  }
  Model.prototype.dec = function (s) { const a = new Array(this.N); for (let i = 0; i < this.N; i++) a[i] = Math.floor(s / this.pw[i]) % this.K; return a; };
  Model.prototype.enc = function (a) { let s = 0; for (let i = 0; i < this.N; i++) s += a[i] * this.pw[i]; return s; };
  Model.prototype.str = function (s) { return this.dec(s).join(""); };

  function priv(a) { const N = a.length, p = []; if (a[0] === a[N - 1]) p.push(0); for (let i = 1; i < N; i++) if (a[i] !== a[i - 1]) p.push(i); return p; }
  function fire(a, i, K) { const b = a.slice(); b[i] = i ? b[i - 1] : (b[0] + 1) % K; return b; }
  // physical module index on a ring built for digits in base Kmax
  function ringIndex(a, Kmax) { let r = 0; for (let i = 0; i < a.length; i++) r = r * Kmax + a[i]; return r; }

  function Run(N, K, Kmax) {
    const m = this.m = new Model(N, K);
    this.N = N; this.K = K; this.Kmax = Kmax; this.S = m.S;
    this.phase = "bfs";
    this.visited = new Uint8Array(m.S); this.parent = new Int32Array(m.S).fill(-1); this.depth = new Int32Array(m.S);
    this.queue = new Int32Array(m.S); this.qh = 0; this.qt = 0; this.scan = 0;
    this.explored = 0; this.fired = 0; this.edges = 0; this.maxDepth = 0; this.illegit = 0; this.legit = 0; this.roots = 0;
    this.inv = { deadlock: "run", closure: "run", convergence: "wait" };
    this.cex = null; this.current = -1;
    this.color = new Uint8Array(m.S); this.dfsS = []; this.dfsI = []; this.dfsScan = 0; this.dfsSteps = 0; this.dfsMax = 0;
    this.cache = new Array(m.S);
  }
  Run.prototype.ring = function (s) { return ringIndex(this.m.dec(s), this.Kmax); };
  Run.prototype.succ = function (s) {
    let c = this.cache[s]; if (c) return c;
    const a = this.m.dec(s), p = priv(a);
    c = { p, legit: p.length === 1, out: p.map(i => this.m.enc(fire(a, i, this.K))) };
    return (this.cache[s] = c);
  };
  Run.prototype.frontier = function () { return this.qt - this.qh; };
  // one unit of work per budget: a BFS expansion or one DFS edge
  Run.prototype.step = function (budget, ev) {
    while (budget-- > 0 && this.phase !== "done") {
      if (this.phase === "bfs") {
        if (this.qh === this.qt) {
          while (this.scan < this.S && this.visited[this.scan]) this.scan++;
          if (this.scan < this.S) {
            const r = this.scan; this.visited[r] = 1; this.depth[r] = 0; this.queue[this.qt++] = r; this.roots++;
            ev("root", r); continue;
          }
          if (this.inv.deadlock === "run") this.inv.deadlock = "pass";
          if (this.inv.closure === "run") this.inv.closure = "pass";
          this.phase = "dfs"; this.inv.convergence = "run"; ev("phase", "dfs"); continue;
        }
        const s = this.queue[this.qh++], c = this.succ(s);
        this.explored++; this.current = s; if (c.legit) this.legit++; else this.illegit++;
        ev("expand", s);
        if (!c.p.length) { this.inv.deadlock = "fail"; ev("violation", "deadlock", s); }
        for (let k = 0; k < c.out.length; k++) {
          const t = c.out[k]; this.fired++;
          if (c.legit && !this.succ(t).legit && this.inv.closure !== "fail") { this.inv.closure = "fail"; ev("violation", "closure", s, t); }
          ev("edge", s, t, c.p[k]);
          if (!this.visited[t]) {
            this.visited[t] = 1; this.parent[t] = s; this.depth[t] = this.depth[s] + 1;
            if (this.depth[t] > this.maxDepth) this.maxDepth = this.depth[t];
            this.queue[this.qt++] = t; ev("discover", t);
          }
        }
      } else if (this.phase === "dfs") {
        this.dfsSteps++;
        if (!this.dfsS.length) {
          while (this.dfsScan < this.S && (this.color[this.dfsScan] || this.succ(this.dfsScan).legit)) this.dfsScan++;
          if (this.dfsScan >= this.S) { this.inv.convergence = "pass"; this.phase = "done"; ev("done", true); break; }
          this.color[this.dfsScan] = 1; this.dfsS.push(this.dfsScan); this.dfsI.push(0); this.current = this.dfsScan; ev("dfs", this.dfsScan); continue;
        }
        const top = this.dfsS.length - 1, s = this.dfsS[top], c = this.succ(s), i = this.dfsI[top];
        if (i >= c.out.length) { this.color[s] = 2; this.dfsS.pop(); this.dfsI.pop(); continue; }
        this.dfsI[top]++;
        const t = c.out[i]; if (this.succ(t).legit) continue;
        if (this.color[t] === 1) {
          const cycle = this.dfsS.slice(this.dfsS.indexOf(t)).concat([t]);
          const stem = []; for (let x = this.parent[t]; x >= 0; x = this.parent[x]) stem.unshift(x);
          this.cex = { stem, cycle };
          this.inv.convergence = "fail"; this.phase = "done"; ev("violation", "convergence", t); ev("done", false); break;
        }
        if (!this.color[t]) {
          this.color[t] = 1; this.dfsS.push(t); this.dfsI.push(0); this.current = t;
          if (this.dfsS.length > this.dfsMax) this.dfsMax = this.dfsS.length; ev("dfs", t);
        }
      }
    }
  };
  Run.prototype.finish = function (ev) { while (this.phase !== "done") this.step(4096, ev || (() => {})); return this; };
  // which machine moved between two consecutive states of a trace
  Run.prototype.mover = function (s, t) { const a = this.m.dec(s), b = this.m.dec(t); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i; return -1; };

  // a post docks at the module whose state digits come from its own date and title
  function postModule(p, N, Kmax) {
    const d = new Date(p.d + "T12:00");
    const src = [d.getDate(), d.getMonth() + 1, p.t.length, p.t.trim().split(/\s+/).length].slice(0, N);
    while (src.length < N) src.push(0);
    return ringIndex(src.map(v => v % Kmax), Kmax);
  }

  window.Checker = { Model, Run, priv, fire, ringIndex, postModule, hash };
})();
