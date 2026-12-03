// Models for the contact tracing figures in chapter 7. Plain JavaScript, no
// dependencies, so it runs in the browser and in Node (for precomputed data).

// ---------- Distributions ----------

// Standard normal cumulative distribution (Cody's rational approximation of
// erfc, accurate to about 1e-15).
function normalCDF(z) {
  const x = Math.abs(z) / Math.SQRT2;
  let erfc;
  if (x < 0.5) {
    const t = x * x;
    const p = ((((0.185777706184603153 * t + 3.16112374387056560) * t + 113.864154151050156) * t + 377.485237685302021) * t + 3209.37758913846947);
    const q = ((((t + 23.6012909523441209) * t + 244.024637934444173) * t + 1282.61652607737228) * t + 2844.23683343917062);
    erfc = 1 - x * p / q;
  } else if (x < 4) {
    const p = ((((((((5.64188496988670089e-1 * x + 8.88314979438837594) * x + 66.1191906371416295) * x + 298.635138197400131) * x + 881.952221241769090) * x + 1712.04761263407058) * x + 2051.07837782607147) * x + 1230.33935479799725) * x + 2.15311535474403846e-8);
    const q = ((((((((x + 15.7449261107098347) * x + 117.693950891312499) * x + 537.181101862009858) * x + 1621.38957456669019) * x + 3290.79923573345963) * x + 4362.61909014324716) * x + 3439.36767414372164) * x + 1230.33935480374942);
    erfc = Math.exp(-x * x) * p / q;
  } else {
    const t = 1 / (x * x);
    const p = (((((0.0163153871373020978 * t + 0.305326634961232344) * t + 0.360344899949804439) * t + 0.125781726111229246) * t + 0.0160837851487422766) * t + 6.58749161529837803e-4);
    const q = (((((t + 2.56852019228982242) * t + 1.87295284992346725) * t + 0.527905102951428412) * t + 0.0605183413124413191) * t + 2.33520497626869185e-3);
    erfc = Math.exp(-x * x) / x * (1 / Math.sqrt(Math.PI) - t * p / q);
  }
  return z >= 0 ? 1 - erfc / 2 : erfc / 2;
}

export const plnorm = (x, meanlog, sdlog) => x <= 0 ? 0 : normalCDF((Math.log(x) - meanlog) / sdlog);
export const dweibull = (x, shape, scale) => x <= 0 ? 0 : shape / scale * (x / scale) ** (shape - 1) * Math.exp(-((x / scale) ** shape));

// Log-gamma (Lanczos) and the regularized lower incomplete gamma function,
// for the gamma-distributed incubation periods.
function lgamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5, ser = 1.000000000190015;
  tmp -= (x + 0.5) * Math.log(tmp);
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}
function gammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {             // series
    let sum = 1 / a, term = sum;
    for (let n = 1; n < 500; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-15) break; }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;   // continued fraction
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
// Gamma distribution given by its mean and standard deviation.
export const pgamma = (x, mean, sd) => gammaP((mean / sd) ** 2, x * mean / sd ** 2);

// Random gamma numbers (Marsaglia & Tsang 2000), shape k and scale theta.
function rgamma(k, theta, random) {
  if (k < 1) return rgamma(k + 1, theta, random) * random() ** (1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      x = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * theta;
  }
}
const digamma = x => {
  let r = 0;
  while (x < 6) { r -= 1 / x; x++; }
  const f = 1 / (x * x);
  return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132))));
};
const trigamma = x => {
  let r = 0;
  while (x < 6) { r += 1 / (x * x); x++; }
  const f = 1 / (x * x);
  return r + 1 / x + f / 2 + f / x * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30)));
};
// Maximum likelihood fit of a gamma distribution; returns {mean, sd}.
function fitGamma(xs) {
  const n = xs.length, m = xs.reduce((a, b) => a + b, 0) / n;
  const s = Math.log(m) - xs.reduce((a, b) => a + Math.log(b), 0) / n;
  let k = (3 - s + Math.sqrt((s - 3) ** 2 + 24 * s)) / (12 * s);   // Minka's starting value
  for (let i = 0; i < 50; i++) {
    const step = (Math.log(k) - digamma(k) - s) / (1 / k - trigamma(k));
    k -= step;
    if (Math.abs(step) < 1e-12 * k) break;
  }
  return {mean: m, sd: m / Math.sqrt(k)};
}
// Parametric bootstrap: fit a gamma distribution to `reps` simulated samples
// of size n from the gamma distribution with the given mean and sd.
export function gammaBootstrap({mean, sd, n, reps = 100, random = Math.random}) {
  const k = (mean / sd) ** 2, theta = sd * sd / mean;
  return Array.from({length: reps}, () => fitGamma(Array.from({length: n}, () => rgamma(k, theta, random))));
}

// ---------- Isolation and contact tracing (Ferretti et al. 2020) ----------
// A port of GeneralisedEulerLotka_solution_growthrate.R from the paper's code
// (Ferretti, Wymant et al., Science 2020; doi 10.5281/zenodo.3727255).
// Infectiousness over time since infection follows their Weibull generation
// time distribution, scaled by R0. Symptoms start after a lognormal incubation
// period (Lauer et al. 2020); a fraction fa never isolate (asymptomatic), and
// a fraction fe of transmission (environmental) cannot be traced.
//   isolate:    share of cases isolated when symptoms start (+ delay)
//   quarantine: share of their contacts quarantined at the same moment
// The growth rate r solves the integral-operator form of the Euler-Lotka
// equation: the largest eigenvalue of
//   (K Y)(z) = R0 w(z) e^(-r z) (1 - isolate + isolate S(z)) * sum_y M2(z, y) Y(y) dy
// equals 1, where S(t) is the chance of not yet being isolated t days after
// infection, and M2(z, y) = 1 - q + q S(z + y) / S(y) is the chance that a
// person infected by someone y days into their infection is not yet in
// quarantine z days after their own infection.
const lauerSd = 1.959963984540054 - Math.sqrt(1.959963984540054 ** 2 - 2 * (Math.log(10.5) - Math.log(5.5)));
const lauerMedian = Math.log(10.5) - lauerSd * 1.959963984540054;
export const ferretti = {shape: 2.826027, scale: 5.665302, meanlog: lauerMedian, sdlog: lauerSd, fa: 0.0625, fe: 0.1};

export function tracingModel({delay = 0, nmax = 240, ndiscr = 10, p = ferretti} = {}) {
  const v = Float64Array.from({length: nmax}, (_, i) => (i + 1) / ndiscr);
  const S = t => 1 - (1 - p.fa) * plnorm(t - delay, p.meanlog, p.sdlog);
  const w = v.map(x => dweibull(x, p.shape, p.scale));
  const Sv = v.map(S);
  // ratio[z][y] = S(z + y) / S(y): the grid is regular, so z + y is on it (or beyond)
  const Sx = Float64Array.from({length: 2 * nmax + 1}, (_, i) => S(i / ndiscr));
  const ratio = new Float64Array(nmax * nmax);
  for (let z = 0; z < nmax; z++) for (let y = 0; y < nmax; y++) ratio[z * nmax + y] = Sx[z + y + 2] / Sv[y];
  const Y = new Float64Array(nmax).fill(1 / nmax), KY = new Float64Array(nmax), sums = new Float64Array(nmax);

  // largest eigenvalue of K for growth rate r (R0 = 1; it scales linearly)
  function eigen(isolate, quarantine, r) {
    const q = quarantine * (1 - p.fe);
    // sum_y M2(z, y) Y(y) / ndiscr = ((1 - q) sum Y + q sum ratio Y) / ndiscr
    let lambda = 0;
    for (let it = 0; it < 300; it++) {
      let sY = 0; for (let y = 0; y < nmax; y++) sY += Y[y];
      let total = 0;
      for (let z = 0; z < nmax; z++) {
        let s = 0; const row = z * nmax;
        for (let y = 0; y < nmax; y++) s += ratio[row + y] * Y[y];
        sums[z] = ((1 - q) * sY + q * s) / ndiscr;
        KY[z] = w[z] * (1 - isolate + isolate * Sv[z]) * Math.exp(-r * v[z]) * sums[z];
        total += KY[z];
      }
      const next = total / sY;
      let change = 0;
      for (let z = 0; z < nmax; z++) { const y = KY[z] / total; change += Math.abs(y - Y[z]); Y[z] = y; }
      const done = Math.abs(next - lambda) < 1e-10 * next && change < 1e-9;
      lambda = next;
      if (done) break;
    }
    return lambda;
  }

  return {
    // largest R0 that isolation and quarantine can still control (r = 0)
    maxR0: (isolate, quarantine) => 1 / eigen(isolate, quarantine, 0),
    // growth rate per day for a given R0 (secant method on log eigenvalue)
    growth(isolate, quarantine, R0) {
      let r0 = 0, f0 = Math.log(R0 * eigen(isolate, quarantine, r0));
      let r1 = f0 > 0 ? 0.1 : -0.1, f1 = Math.log(R0 * eigen(isolate, quarantine, r1));
      for (let k = 0; k < 50 && Math.abs(f1) > 1e-10; k++) {
        const r2 = r1 - f1 * (r1 - r0) / (f1 - f0);
        r0 = r1; f0 = f1; r1 = Math.max(-2, Math.min(2, r2));
        f1 = Math.log(R0 * eigen(isolate, quarantine, r1));
      }
      return r1;
    }
  };
}
