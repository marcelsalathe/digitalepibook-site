// Model code for the simulations in chapter 5. Plain JavaScript, no
// dependencies, so it runs in the browser (Observable JS cells) and in Node.
// All deterministic models work with fractions of the population (N = 1).

// ---------- Deterministic models (ordinary differential equations) ----------

// Fourth-order Runge-Kutta with a fixed step. `deriv(t, y, dy)` writes the
// derivatives of the state array `y` into `dy`. Integrates from t = 0 to tEnd
// and keeps every `keep`-th step. Returns {t: [...], y: [[...], ...]}.
export function rk4(deriv, y0, tEnd, dt, keep = 1) {
  const n = y0.length, steps = Math.round(tEnd / dt);
  const y = Float64Array.from(y0), tmp = new Float64Array(n);
  const k1 = new Float64Array(n), k2 = new Float64Array(n), k3 = new Float64Array(n), k4 = new Float64Array(n);
  const ts = [0], ys = [Array.from(y)];
  for (let s = 1; s <= steps; s++) {
    const t = (s - 1) * dt;
    deriv(t, y, k1);
    for (let i = 0; i < n; i++) tmp[i] = y[i] + dt / 2 * k1[i];
    deriv(t + dt / 2, tmp, k2);
    for (let i = 0; i < n; i++) tmp[i] = y[i] + dt / 2 * k2[i];
    deriv(t + dt / 2, tmp, k3);
    for (let i = 0; i < n; i++) tmp[i] = y[i] + dt * k3[i];
    deriv(t + dt, tmp, k4);
    for (let i = 0; i < n; i++) y[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    if (s % keep === 0) { ts.push(s * dt); ys.push(Array.from(y)); }
  }
  return {t: ts, y: ys};
}

// Basic SIR model (days). Returns rows {t, S, I, R} as fractions.
// `vaccinated` is the fraction moved from S to R before the outbreak starts.
export function sir({beta = 0.25, gamma = 0.1, N = 10000, I0 = 1, vaccinated = 0, days = 140, dt = 0.05, keep = 4} = {}) {
  const i0 = I0 / N, r0 = vaccinated;
  const out = rk4((t, [S, I], d) => {
    const infections = beta * S * I, recoveries = gamma * I;
    d[0] = -infections; d[1] = infections - recoveries; d[2] = recoveries;
  }, [1 - i0 - r0, i0, r0], days, dt, keep);
  return out.t.map((t, k) => ({t, S: out.y[k][0], I: out.y[k][1], R: out.y[k][2]}));
}

// SEIR family. With omega > 0, immunity wanes (SEIRS); with mu > 0, births
// and deaths keep the population constant (open model); with seasonal > 0,
// beta(t) = beta * (1 + seasonal * cos(2 pi t)), t in years.
// Returns rows {t, S, E, I, R} as fractions.
export function seir({beta, gamma, sigma, omega = 0, mu = 0, seasonal = 0,
                      S0, E0 = 0, I0 = 0, R0 = 0, tEnd, dt, keep = 1}) {
  const s0 = S0 ?? 1 - E0 - I0 - R0;
  const out = rk4((t, [S, E, I, R], d) => {
    const b = seasonal ? beta * (1 + seasonal * Math.cos(2 * Math.PI * t)) : beta;
    const infections = b * S * I;
    d[0] = mu - infections - mu * S + omega * R;
    d[1] = infections - sigma * E - mu * E;
    d[2] = sigma * E - gamma * I - mu * I;
    d[3] = gamma * I - omega * R - mu * R;
  }, [s0, E0, I0, R0], tEnd, dt, keep);
  return out.t.map((t, k) => ({t, S: out.y[k][0], E: out.y[k][1], I: out.y[k][2], R: out.y[k][3]}));
}

// Final epidemic size R(inf) of the SIR model, from the exact relation
// R = 1 - S(0) exp(-R0 R) (with no one recovered at the start). Same result
// as running the ODE until the outbreak is over, but instant.
export function finalSize(R0, s0 = 1 - 1e-4) {
  let r = R0 > 1 ? 1 : 1e-4 / Math.max(1e-9, 1 - R0);
  for (let k = 0; k < 200; k++) {
    // Newton step on f(r) = r - 1 + s0 exp(-R0 r)
    const e = s0 * Math.exp(-R0 * r), f = r - 1 + e, df = 1 - R0 * e;
    const next = r - f / df;
    if (!(next >= 0 && next <= 1)) { r = (r + (next < 0 ? 0 : 1)) / 2; continue; }
    if (Math.abs(next - r) < 1e-13) return next;
    r = next;
  }
  return r;
}

// ---------- Random numbers ----------

// Small, fast seeded generator (mulberry32), so a figure can show the same
// runs on every page load. Returns a function giving numbers in [0, 1).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function logFactorial(k) {
  if (k < 2) return 0;
  // Stirling series, accurate to ~1e-10 for k >= 2 when combined with a small table
  if (k < 16) { let s = 0; for (let i = 2; i <= k; i++) s += Math.log(i); return s; }
  const x = k + 1;
  return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3) + 1 / (1260 * x ** 5);
}

// Poisson-distributed random number with the given mean. Inversion for small
// means, Hörmann's PTRS rejection method (1993) for large ones.
export function poisson(mean, random = Math.random) {
  if (!(mean > 0)) return 0;
  if (mean < 12) {
    let k = 0, p = Math.exp(-mean), cdf = p;
    const u = random();
    while (u > cdf && k < 1000) { k++; p *= mean / k; cdf += p; }
    return k;
  }
  const slam = Math.sqrt(mean), loglam = Math.log(mean);
  const b = 0.931 + 2.53 * slam, a = -0.059 + 0.02483 * b;
  const invalpha = 1.1239 + 1.1328 / (b - 3.4), vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const U = random() - 0.5, V = random(), us = 0.5 - Math.abs(U);
    const k = Math.floor((2 * a / us + b) * U + mean + 0.43);
    if (us >= 0.07 && V <= vr) return k;
    if (k < 0 || (us < 0.013 && V > us)) continue;
    if (Math.log(V) + Math.log(invalpha) - Math.log(a / (us * us) + b) <= -mean + k * loglam - logFactorial(k)) return k;
  }
}

// ---------- Stochastic open SEIR model (measles-like, time in years) ----------

export const measles = {R0: 20, gamma: 365 / 5, sigma: 365 / 8, mu: 1 / 50};

// The eight events of the open SEIR model: each has a rate and changes one or
// two compartments. (Infection moves a person from S to E, and so on.)
//   birth            mu*N          S+1
//   infection        beta*S*I/N    S-1, E+1
//   end of latency   sigma*E       E-1, I+1
//   recovery         gamma*I       I-1, R+1
//   deaths           mu*S, mu*E, mu*I, mu*R
// Both simulators return I(t)/N on a regular grid (one value per `dtOut`).

// Exact Gillespie algorithm: one event at a time.
export function gillespie({N, years = 15, s0 = 0.039, i0 = 0.001, r0 = 0.96, random = Math.random, dtOut = 1 / 365, p = measles} = {}) {
  const {gamma, sigma, mu} = p, beta = p.R0 * gamma;
  let I = Math.round(i0 * N), R = Math.round(r0 * N), E = 0, S = N - I - R;
  const nOut = Math.floor(years / dtOut + 1e-9) + 1, out = new Float32Array(nOut);
  let t = 0, k = 0;
  while (k < nOut) {
    if (E + I === 0) break;            // no one left to pass the infection on: extinct for good
    const n = S + E + I + R;
    const rBirth = mu * n, rInf = beta * S * I / n, rLat = sigma * E, rRec = gamma * I;
    const rDS = mu * S, rDE = mu * E, rDI = mu * I, rDR = mu * R;
    const total = rBirth + rInf + rLat + rRec + rDS + rDE + rDI + rDR;
    const tNext = t - Math.log(1 - random()) / total;
    while (k < nOut && k * dtOut < tNext) out[k++] = I / N;
    t = tNext;
    let u = random() * total;
    if ((u -= rBirth) < 0) S++;
    else if ((u -= rInf) < 0) { S--; E++; }
    else if ((u -= rLat) < 0) { E--; I++; }
    else if ((u -= rRec) < 0) { I--; R++; }
    else if ((u -= rDS) < 0) S--;
    else if ((u -= rDE) < 0) E--;
    else if ((u -= rDI) < 0) I--;
    else R--;
  }
  return out;                          // values after extinction stay 0
}

// Tau leaping: a fixed time step tau, with the number of each event drawn from
// a Poisson distribution with mean rate * tau. Much faster for large N.
export function tauLeap({N, years = 15, s0 = 0.039, i0 = 0.001, r0 = 0.96, random = Math.random, dtOut = 1 / 365, tau = 1 / 365 / 4, p = measles} = {}) {
  const {gamma, sigma, mu} = p, beta = p.R0 * gamma;
  let I = Math.round(i0 * N), R = Math.round(r0 * N), E = 0, S = N - I - R;
  const nOut = Math.floor(years / dtOut + 1e-9) + 1, out = new Float32Array(nOut);
  const perOut = Math.max(1, Math.round(dtOut / tau));
  out[0] = I / N;
  for (let k = 1; k < nOut; k++) {
    for (let j = 0; j < perOut; j++) {
      if (E + I === 0) break;
      const n = S + E + I + R;
      const births = poisson(mu * n * tau, random);
      const inf = Math.min(poisson(beta * S * I / n * tau, random), S);
      const dS = Math.min(poisson(mu * S * tau, random), S - inf);
      const lat = Math.min(poisson(sigma * E * tau, random), E);
      const dE = Math.min(poisson(mu * E * tau, random), E - lat);
      const rec = Math.min(poisson(gamma * I * tau, random), I);
      const dI = Math.min(poisson(mu * I * tau, random), I - rec);
      const dR = Math.min(poisson(mu * R * tau, random), R);
      S += births - inf - dS; E += inf - lat - dE; I += lat - rec - dI; R += rec - dR;
    }
    out[k] = I / N;
    if (E + I === 0) break;
  }
  return out;
}
