// Spatial and network models for chapter 6. Plain JavaScript, no
// dependencies, so it runs in the browser and in Node (for precomputed data).

// ---------- Spatial SIR model on a grid ----------
// Each individual lives in one cell of an L x L grid that wraps around at the
// borders, and has 8 neighbors. Every day, each infected individual tries to
// infect each of its 8 contacts with probability beta, then recovers with
// probability gamma. With probability p, a contact is replaced by a random
// individual anywhere on the grid (p = 1: no space at all). All changes take
// effect at the end of the day (synchronous update).
// Returns the day each individual was infected and recovered (-1: never),
// and daily counts. state(day) gives the grid on any day (0 S, 1 I, 2 R).
export function spatialSIR({L = 100, beta = 0.03125, gamma = 0.1, p = 0, random = Math.random, maxDays = 5000, start} = {}) {
  const n = L * L;
  const infDay = new Int16Array(n).fill(-1), recDay = new Int16Array(n).fill(-1);
  const first = start ?? Math.floor(random() * n);
  infDay[first] = 0;
  let infected = [first];
  const S = [n - 1], I = [1], R = [0], newInf = [0];
  const offsets = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  let day = 0;
  while (infected.length && day < maxDays) {
    day++;
    const next = [];
    let fresh = 0, recovered = 0;
    for (const c of infected) {
      const x = c % L, y = (c - x) / L;
      for (const [dx, dy] of offsets) {
        let t;
        if (p > 0 && random() < p) { do { t = Math.floor(random() * n); } while (t === c); }
        else t = ((y + dy + L) % L) * L + (x + dx + L) % L;
        // susceptible at the start of the day (not yet infected today)
        if (infDay[t] === -1 && random() < beta) { infDay[t] = day; next.push(t); fresh++; }
      }
      if (random() < gamma) { recDay[c] = day; recovered++; }
      else next.push(c);
    }
    infected = next;
    S.push(S[day - 1] - fresh); I.push(I[day - 1] + fresh - recovered); R.push(R[day - 1] + recovered); newInf.push(fresh);
  }
  const state = d => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = infDay[i] === -1 || infDay[i] > d ? 0 : recDay[i] === -1 || recDay[i] > d ? 1 : 2;
    return out;
  };
  return {L, n, first, days: day, infDay, recDay, S, I, R, newInf, state};
}

// Effective reproduction number from a simulation: new infections in a
// window of days, per infected individual per day, times the average
// duration of infection (1 / gamma).
export function estimateRe({I, newInf}, gamma, window = 7) {
  const out = [];
  for (let t = window; t < I.length; t++) {
    let inf = 0, prev = 0;
    for (let s = t - window + 1; s <= t; s++) { inf += newInf[s]; prev += I[s - 1]; }
    if (prev > 0) out.push({t, Re: inf / prev / gamma});
  }
  return out;
}

// ---------- Networks ----------
// A network is an array of neighbor lists (arrays of node indices).

const empty = n => Array.from({length: n}, () => []);
const link = (g, a, b) => { g[a].push(b); g[b].push(a); };
const unlink = (g, a, b) => { g[a].splice(g[a].indexOf(b), 1); g[b].splice(g[b].indexOf(a), 1); };

// Random network: every pair of nodes is connected with probability p.
export function randomNetwork(n, p, random = Math.random) {
  const g = empty(n);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (random() < p) link(g, a, b);
  return g;
}

// Random network with n nodes and a given average degree, for large n
// (skips over absent pairs instead of testing every one).
export function sparseRandomNetwork(n, meanDegree, random = Math.random) {
  const p = meanDegree / (n - 1), g = empty(n), lp = Math.log(1 - p);
  let v = 1, w = -1;
  while (v < n) {
    w += 1 + Math.floor(Math.log(1 - random()) / lp);
    while (w >= v && v < n) { w -= v; v++; }
    if (v < n) link(g, v, w);
  }
  return g;
}

// Grid network: side x side nodes, each linked to its (up to) 8 neighbors.
export function gridNetwork(side) {
  const g = empty(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++)
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && X < side && Y < side) link(g, y * side + x, Y * side + X);
    }
  return g;
}

// Groups ("caves") of k fully connected nodes; each edge is rewired to a
// random node with probability p, linking the groups (relaxed caveman graph).
export function cavemanNetwork(groups, k, p, random = Math.random) {
  const n = groups * k, g = empty(n), edges = [];
  for (let c = 0; c < groups; c++) for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
    link(g, c * k + a, c * k + b); edges.push([c * k + a, c * k + b]);
  }
  for (const [u, v] of edges) {
    if (random() < p) {
      const x = Math.floor(random() * n);
      if (x !== u && !g[u].includes(x)) { unlink(g, u, v); link(g, u, x); }
    }
  }
  return g;
}

// Small-world network (Watts & Strogatz 1998): a ring where each node is
// linked to its k nearest neighbors; each link is rewired with probability p.
export function smallWorldNetwork(n, k, p, random = Math.random) {
  const g = empty(n);
  for (let u = 0; u < n; u++) for (let j = 1; j <= k / 2; j++) link(g, u, (u + j) % n);
  for (let j = 1; j <= k / 2; j++) for (let u = 0; u < n; u++) {
    const v = (u + j) % n;
    if (random() < p && g[u].includes(v)) {
      let w, tries = 0;
      do { w = Math.floor(random() * n); } while ((w === u || g[u].includes(w)) && ++tries < 100);
      if (tries < 100) { unlink(g, u, v); link(g, u, w); }
    }
  }
  return g;
}

// Preferential attachment (Barabási & Albert 1999): each new node links to m
// existing nodes, chosen with probability proportional to their degree.
export function preferentialAttachment(n, m, random = Math.random) {
  const g = empty(n), ends = [];          // every node appears once per link it has
  for (let i = 1; i <= m; i++) { link(g, 0, i); ends.push(0, i); }
  for (let v = m + 1; v < n; v++) {
    const targets = new Set();
    while (targets.size < m) targets.add(ends[Math.floor(random() * ends.length)]);
    for (const t of targets) { link(g, v, t); ends.push(v, t); }
  }
  return g;
}

// ---------- Network statistics ----------
export const degrees = g => g.map(a => a.length);

// Local clustering: the share of possible links among a node's neighbors that exist.
export function localClustering(g, v) {
  const nb = g[v], k = nb.length;
  if (k < 2) return 0;
  const set = new Set(nb);
  let links = 0;
  for (const a of nb) for (const b of g[a]) if (b > a && set.has(b)) links++;
  return links / (k * (k - 1) / 2);
}
export const clustering = g => g.reduce((s, _, v) => s + localClustering(g, v), 0) / g.length;

// Average shortest path length over all pairs of nodes (connected networks).
export function averagePathLength(g) {
  let total = 0, pairs = 0;
  const dist = new Int32Array(g.length);
  for (let s = 0; s < g.length; s++) {
    dist.fill(-1); dist[s] = 0;
    const queue = [s];
    for (let q = 0; q < queue.length; q++) for (const b of g[queue[q]]) if (dist[b] < 0) { dist[b] = dist[queue[q]] + 1; queue.push(b); total += dist[b]; pairs++; }
  }
  return total / pairs;
}

// ---------- SIR on a network ----------
// Same daily rules as the spatial model, along the links of the network.
// `vaccinated` nodes start out immune. Returns daily counts and the number
// of people infected (excluding the vaccinated).
export function networkSIR(g, {beta = 0.1, gamma = 0.1, vaccinated = [], random = Math.random, start} = {}) {
  const n = g.length, st = new Uint8Array(n);      // 0 S, 1 I, 2 R
  for (const v of vaccinated) st[v] = 2;
  let first = start;
  if (first == null) { do { first = Math.floor(random() * n); } while (st[first] === 2 && vaccinated.length < n); }
  st[first] = 1;
  let infected = [first];
  const I = [1];
  let total = 1;
  while (infected.length) {
    const next = [], fresh = [];
    for (const v of infected) {
      for (const b of g[v]) if (st[b] === 0 && random() < beta) { st[b] = 3; fresh.push(b); }   // 3: infected today
      if (random() < gamma) st[v] = 2; else next.push(v);
    }
    for (const b of fresh) { st[b] = 1; next.push(b); }
    total += fresh.length;
    infected = next;
    I.push(infected.length);
  }
  return {I, infected: total, days: I.length - 1};
}

// Nodes sorted by degree, highest first (for targeted vaccination).
export const byDegree = g => g.map((a, v) => v).sort((a, b) => g[b].length - g[a].length);
