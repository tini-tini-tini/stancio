/* Compteur universel : compte n'importe quel mouvement répétitif, sans règle propre à l'exercice.
   1. Chaque image est résumée par un vecteur d'angles (3D et image) et de hauteurs relatives.
   2. Sur une fenêtre glissante, on extrait la direction de plus grande variation (analyse en composantes principales).
   3. Le signal projeté est normalisé par son minimum/maximum récents ; un cycle complet bas → haut → bas = une répétition. */

const ang = (a, b, c) => {
  const x1 = a.x - b.x, y1 = a.y - b.y, z1 = (a.z || 0) - (b.z || 0), x2 = c.x - b.x, y2 = c.y - b.y, z2 = (c.z || 0) - (b.z || 0);
  const m = Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (x1 * x2 + y1 * y2 + z1 * z2) / m))) * 57.2958;
};
const TRIPLES = [[11, 13, 15], [12, 14, 16], [23, 11, 15], [24, 12, 16], [11, 23, 25], [12, 24, 26], [23, 25, 27], [24, 26, 28]];

/* Vecteur de mouvement d'une image : 8 angles 3D, 8 angles image, hauteurs (épaules, bassin, poignets) en degrés-équivalents. */
export function motionVector(n, w, W, H) {
  const P = i => ({ x: n[i].x * W, y: n[i].y * H, z: 0 });
  const v = [];
  for (const [a, b, c] of TRIPLES) v.push(ang(w[a], w[b], w[c]));
  for (const [a, b, c] of TRIPLES) v.push(ang(P(a), P(b), P(c)));
  const sh = { x: (n[11].x + n[12].x) / 2 * W, y: (n[11].y + n[12].y) / 2 * H }, hp = { x: (n[23].x + n[24].x) / 2 * W, y: (n[23].y + n[24].y) / 2 * H };
  const an = { x: (n[27].x + n[28].x) / 2 * W, y: (n[27].y + n[28].y) / 2 * H }, wry = (n[15].y + n[16].y) / 2 * H;
  // échelle = longueur du corps dans l'image (stable debout comme allongé) ; hauteurs exprimées en « degrés-équivalents »
  const L = Math.hypot(sh.x - hp.x, sh.y - hp.y) + Math.hypot(hp.x - an.x, hp.y - an.y) || 1;
  v.push(sh.y / L * 90, hp.y / L * 90, (wry - sh.y) / L * 90);
  return v;
}

/* Première composante principale par itération de puissance (dimension ~19, fenêtre ~90 images : très rapide). */
function pc1(X, prev) {
  const d = X[0].length, n = X.length, mu = new Array(d).fill(0);
  for (const x of X) for (let j = 0; j < d; j++) mu[j] += x[j] / n;
  let v = prev && prev.length === d ? prev.slice() : new Array(d).fill(1 / Math.sqrt(d));
  for (let it = 0; it < 12; it++) {
    const nv = new Array(d).fill(0);
    for (const x of X) { let s = 0; for (let j = 0; j < d; j++) s += (x[j] - mu[j]) * v[j]; for (let j = 0; j < d; j++) nv[j] += s * (x[j] - mu[j]); }
    const norm = Math.hypot(...nv) || 1; v = nv.map(a => a / norm);
  }
  if (prev) { let dot = 0; for (let j = 0; j < d; j++) dot += v[j] * prev[j]; if (dot < 0) v = v.map(a => -a); }   // garde le même sens
  return { v, mu };
}

export class UniversalCounter {
  constructor(o = {}) {
    this.win = o.win ?? 5;          // secondes d'historique
    this.minAmp = o.minAmp ?? 22;   // amplitude minimale (en degrés-équivalents) pour parler de répétition
    this.lo = o.lo ?? .3; this.hi = o.hi ?? .7;
    this.minCycle = o.minCycle ?? .35; this.maxCycle = o.maxCycle ?? 9;
    this.reset();
  }
  reset() { this.buf = []; this.count = 0; this.state = null; this.start = null; this.half = false; this.tStart = 0; this.basis = null; this.k = 0; this.sHist = []; this.amp = 0; this.u = 0; }
  push(vec, t) {
    this.buf.push({ x: vec, t }); while (this.buf.length && t - this.buf[0].t > this.win) this.buf.shift();
    if (this.buf.length < 12) return this.count;
    if (!this.basis || this.k++ % 5 === 0) this.basis = pc1(this.buf.map(b => b.x), this.basis?.v);
    const { v, mu } = this.basis;
    const proj = x => { let s = 0; for (let j = 0; j < v.length; j++) s += (x[j] - mu[j]) * v[j]; return s; };
    const S = this.buf.map(b => proj(b.x)), s = S[S.length - 1];
    const sorted = [...S].sort((a, b) => a - b), mn = sorted[Math.floor(.05 * (S.length - 1))], mx = sorted[Math.ceil(.95 * (S.length - 1))];
    this.amp = mx - mn; this.u = this.amp > 1e-6 ? (s - mn) / this.amp : .5;
    if (this.amp < this.minAmp) { this.state = null; this.half = false; return this.count; }
    const zoneOf = u => u < this.lo ? 'lo' : u > this.hi ? 'hi' : null;
    if (this.state == null) {
      // amplitude enfin connue : on relit l'historique de la fenêtre pour ne pas perdre le premier cycle
      for (let i = 0; i < S.length - 1; i++) this.step(zoneOf((S[i] - mn) / this.amp), this.buf[i].t);
    }
    this.step(zoneOf(this.u), t);
    return this.count;
  }
  step(zone, t) {
    if (!zone) return;
    if (this.state == null) { this.state = zone; this.start = zone; this.tStart = t; this.half = false; return; }
    if (zone !== this.state) {
      this.state = zone;
      if (zone !== this.start) this.half = true;
      else if (this.half) {                     // retour au point de départ après être passé de l'autre côté : un cycle
        const dur = t - this.tStart;
        if (dur >= this.minCycle && dur <= this.maxCycle) this.count++;
        this.half = false; this.tStart = t;
      }
    }
  }
}
