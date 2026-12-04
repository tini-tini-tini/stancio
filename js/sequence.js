/* Enchaînements (Tai-chi, Qi gong, chorégraphies…) : une forme de référence est enregistrée une fois,
   découpée en mouvements nommés, puis suivie en direct : quel mouvement est en cours, s'il ressemble
   au modèle, si l'ordre est respecté, avec quel rythme et quelle fluidité. */
import { motionVector } from './universal.js';

export const HZ = 10;                                   // les trajectoires sont rééchantillonnées à 10 images/s
const SEGS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
export const PART_NAMES = ['coude gauche', 'coude droit', 'épaule gauche', 'épaule droite', 'hanche gauche', 'hanche droite', 'genou gauche', 'genou droit',
  'coude gauche', 'coude droit', 'épaule gauche', 'épaule droite', 'hanche gauche', 'hanche droite', 'genou gauche', 'genou droit',
  'hauteur des épaules', 'hauteur du bassin', 'hauteur des mains',
  'bras gauche', 'bras gauche', 'bras gauche', 'avant-bras gauche', 'avant-bras gauche', 'avant-bras gauche',
  'bras droit', 'bras droit', 'bras droit', 'avant-bras droit', 'avant-bras droit', 'avant-bras droit',
  'cuisse gauche', 'cuisse gauche', 'cuisse gauche', 'jambe gauche', 'jambe gauche', 'jambe gauche',
  'cuisse droite', 'cuisse droite', 'cuisse droite', 'jambe droite', 'jambe droite', 'jambe droite',
  'orientation du corps', 'rotation du buste', 'transfert du poids',
  'inclinaison du buste', 'élévation du bras gauche', 'élévation du bras droit', 'avant-bras gauche', 'avant-bras droit', 'cuisse gauche', 'cuisse droite'];
const VIS_OF = [[11, 13, 15], [12, 14, 16], [23, 11, 13], [24, 12, 14], [11, 23, 25], [12, 24, 26], [23, 25, 27], [24, 26, 28]];
export const GHOST_IDS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = a => { const m = Math.hypot(...a) || 1; return a.map(v => v / m); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const midp = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Vecteur de posture (46 mesures, unités ≈ degrés) :
   - 16 angles + 3 hauteurs (comme le compteur universel) ;
   - direction de chaque segment des bras et des jambes dans le repère du corps (insensible à l'angle de caméra) ;
   - orientation du bassin (relative au début), rotation épaules/bassin, transfert du poids gauche/droite. */
export function features(n, w, W, H, yaw0 = null) {
  const v = motionVector(n, w, W, H);
  const hc = midp(w[23], w[24]), sc = midp(w[11], w[12]);
  const X = nrm(sub(w[23], w[24]));
  let Up = sub(sc, hc); const ux = dot(Up, X);          // axe bassin → épaules, rendu perpendiculaire à l'axe des hanches
  Up = nrm(Up.map((u, i) => u - X[i] * ux));
  const Z = cross(X, Up);
  for (const [a, b] of SEGS) { const d = nrm(sub(w[b], w[a])); v.push(dot(d, X) * 50, dot(d, Up) * 50, dot(d, Z) * 50); }
  const yaw = Math.atan2(X[2], X[0]) * 57.3;
  const S = nrm(sub(w[11], w[12])), twist = Math.atan2(S[2], S[0]) * 57.3 - yaw;
  const wrap = a => ((a + 540) % 360) - 180;
  const ank = midp(w[27], w[28]), hipW = Math.hypot(...sub(w[23], w[24])) || .2;
  v.push(yaw0 == null ? 0 : wrap(yaw - yaw0) * .5, wrap(twist), dot(sub(hc, ank), X) / hipW * 40);
  // rapport à la verticale (le repère du corps l'ignore) : inclinaison du buste, élévation des bras et des cuisses
  const G = [0, -1, 0], incl = d => Math.acos(clamp(dot(d, G), -1, 1)) * 57.3;
  v.push(incl(Up), ...[[11, 13], [12, 14], [13, 15], [14, 16], [23, 25], [24, 26]].map(([a, b]) => incl(nrm(sub(w[b], w[a]))) * .7));
  v.yaw = yaw;
  return v;
}
/* poids de chaque mesure selon la visibilité des articulations concernées */
export function weights(n) {
  const vis = i => n[i]?.visibility ?? 1;
  const tri = VIS_OF.map(t => Math.min(...t.map(vis)) >= .5 ? 1 : 0);
  const seg = SEGS.map(([a, b]) => Math.min(vis(a), vis(b)) >= .5 ? 1 : 0);
  const legs = Math.min(vis(25), vis(26), vis(27), vis(28)) >= .5 ? 1 : .3;
  return [...tri, ...tri, 1, 1, Math.min(vis(15), vis(16)) >= .5 ? 1 : 0, ...seg.flatMap(s => [s, s, s]), 1, 1, legs, 1, seg[0], seg[2], seg[1], seg[3], seg[4], seg[6]];
}

/* frames [{ n, w, t (ms) }] → piste à 10 Hz : { f: [vecteurs], wt: [poids], g: [fantôme], t0 } */
export function toTrack(frames, W, H) {
  if (frames.length < 2) return { f: [], wt: [], g: [], t0: 0 };
  let yaw0 = null; const raw = [];
  for (const fr of frames) { const v = features(fr.n, fr.w, W, H, yaw0); if (yaw0 == null) { yaw0 = v.yaw; v[43] = 0; } raw.push({ t: fr.t, v, wt: weights(fr.n), n: fr.n }); }
  const t0 = raw[0].t, t1 = raw[raw.length - 1].t, out = { f: [], wt: [], g: [], t0 };
  let k = 0;
  for (let t = t0; t <= t1; t += 1000 / HZ) {
    while (k < raw.length - 2 && raw[k + 1].t < t) k++;
    const a = raw[k], b = raw[k + 1], u = clamp((t - a.t) / ((b.t - a.t) || 1), 0, 1);
    out.f.push(a.v.map((x, j) => +(x + (b.v[j] - x) * u).toFixed(1)));
    out.wt.push(u < .5 ? a.wt : b.wt);
    out.g.push(ghostOf(u < .5 ? a.n : b.n, W, H));
  }
  return out;
}
/* fantôme : 13 articulations, centrées sur le bassin et mises à l'échelle du buste */
export function ghostOf(n, W, H) {
  const hp = midp(n[23], n[24]), sh = midp(n[11], n[12]);
  const L = Math.hypot((sh.x - hp.x) * W, (sh.y - hp.y) * H) || 1;
  return GHOST_IDS.flatMap(i => [+((n[i].x - hp.x) * W / L).toFixed(3), +((n[i].y - hp.y) * H / L).toFixed(3)]);
}

/* distance pondérée entre deux postures (écart moyen, ≈ degrés) */
function dist(a, b, w) { let s = 0, ws = 0; for (let j = 0; j < a.length; j++) { const k = w ? w[j] : 1; s += k * Math.abs(a[j] - b[j]); ws += k; } return ws ? s / ws : 0; }
/* DTW avec bande ; renvoie l'écart moyen le long du chemin, le chemin et l'écart par mesure */
export function dtw(A, B, W = null, bandFrac = .35, withDev = false) {
  const n = A.length, m = B.length; if (!n || !m) return { cost: 99, path: [] };
  const band = Math.max(3, Math.ceil(bandFrac * Math.max(n, m)) + Math.abs(n - m));
  const INF = 1e12, D = new Float64Array((n + 1) * (m + 1)).fill(INF), L = new Uint16Array((n + 1) * (m + 1)); D[0] = 0;
  const id = (i, j) => i * (m + 1) + j;
  for (let i = 1; i <= n; i++) {
    const jc = Math.round(i * m / n);
    for (let j = Math.max(1, jc - band); j <= Math.min(m, jc + band); j++) {
      const c = dist(A[i - 1], B[j - 1], W ? W[i - 1] : null);
      let best = D[id(i - 1, j - 1)], l = L[id(i - 1, j - 1)];
      if (D[id(i - 1, j)] < best) { best = D[id(i - 1, j)]; l = L[id(i - 1, j)]; }
      if (D[id(i, j - 1)] < best) { best = D[id(i, j - 1)]; l = L[id(i, j - 1)]; }
      D[id(i, j)] = best + c; L[id(i, j)] = l + 1;
    }
  }
  const cost = D[id(n, m)] / (L[id(n, m)] || 1);
  if (!withDev) return { cost };
  // chemin et écart par mesure
  const path = []; let i = n, j = m;
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const a = D[id(i - 1, j - 1)], b = D[id(i - 1, j)], c = D[id(i, j - 1)];
    if (a <= b && a <= c) { i--; j--; } else if (b <= c) i--; else j--;
  }
  path.reverse();
  const d = A[0].length, dev = new Array(d).fill(0);
  for (const [x, y] of path) for (let k = 0; k < d; k++) dev[k] += (W ? W[x][k] : 1) * Math.abs(A[x][k] - B[y][k]);
  return { cost, path, dev: dev.map(v => v / path.length) };
}
/* note de ressemblance 0-100 à partir de l'écart moyen */
export const scoreOf = (cost, tol = 9) => Math.round(clamp(100 - 3.2 * (cost - tol), 0, 100));

/* vitesse du mouvement (écart entre images successives, lissé) */
export function speed(f, wt) {
  const s = f.map((v, i) => i ? dist(v, f[i - 1], wt?.[i]) * HZ : 0); if (s.length > 1) s[0] = s[1];
  return s.map((_, i) => { let a = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(s.length - 1, i + 3); k++) { a += s[k]; c++; } return a / c; });
}
/* Découpage en mouvements : on coupe aux ralentissements nets (creux de vitesse), loin des bords.
   sens > 1 → plus de coupes, < 1 → moins. Les immobilités du début et de la fin sont retirées. */
export function segment(track, sens = 1) {
  const s = speed(track.f, track.wt), N = s.length;
  if (N < HZ * 2) return { start: 0, end: N - 1, segs: [{ a: 0, b: N - 1 }] };
  const act = q(s, .75), still = .22 * act;
  let start = s.findIndex((v, i) => v > still && s.slice(i, i + 5).every(x => x > still)); if (start < 0) start = 0;
  let end = N - 1; while (end > start && s[end] < still) end--;
  const moving = s.slice(start, end + 1), med = median(moving);
  const thr = Math.min(.55, .4 * sens) * med, minGap = Math.round(HZ * clamp(1.6 / sens, .8, 3));
  const cuts = [];
  for (let i = start + minGap; i <= end - minGap; i++) {
    if (s[i] > thr) continue;
    let isMin = true; for (let k = i - 3; k <= i + 3; k++) if (s[k] < s[i]) { isMin = false; break; }
    if (!isMin) continue;
    if (cuts.length && i - cuts[cuts.length - 1] < minGap) { if (s[i] < s[cuts[cuts.length - 1]]) cuts[cuts.length - 1] = i; continue; }
    cuts.push(i);
  }
  const b = [start, ...cuts, end], segs = [];
  for (let k = 0; k < b.length - 1; k++) segs.push({ a: b[k], b: b[k + 1] });
  return { start, end, segs };
}

/* Fluidité d'un passage : à-coups (variations brusques de vitesse) et arrêts en cours de mouvement,
   comparés au modèle (le bruit de détection est le même des deux côtés). */
export function fluidity(f, wt) {
  if (f.length < 6) return { irr: 0, stops: 0 };
  // profil de vitesse ramené à 40 points (indépendant du tempo), puis écart à sa version très lissée
  const s0 = speed(f, wt), s = Array.from({ length: 40 }, (_, i) => { const x = i * (s0.length - 1) / 39, a = Math.floor(x), u = x - a; return s0[a] + ((s0[a + 1] ?? s0[a]) - s0[a]) * u; });
  const m = s.reduce((a, b) => a + b, 0) / s.length || 1;
  const sw = s.map((_, i) => { let a = 0, c = 0; for (let k = Math.max(0, i - 4); k <= Math.min(39, i + 4); k++) { a += s[k]; c++; } return a / c; });
  const irr = s.reduce((t, v, i) => t + Math.abs(v - sw[i]), 0) / s.length / m;
  let stops = 0, inStop = false;
  for (let i = 6; i < 34; i++) { const st = s[i] < .25 * m && sw[i] < .5 * m; if (st && !inStop) stops++; inStop = st; }
  return { irr, stops };
}
export function fluidScore(live, ref) {
  const over = Math.max(0, live.irr - Math.max(ref.irr, .04) - .03);
  return Math.round(clamp(100 - 250 * over - 20 * Math.max(0, live.stops - ref.stops), 0, 100));
}

/* Modèle de forme à partir d'une piste et d'un découpage */
export function buildForm(track, segs, name, names = []) {
  const off = segs[0].a, end = segs[segs.length - 1].b;
  const f = track.f.slice(off, end + 1), wt = track.wt.slice(off, end + 1), g = track.g.slice(off, end + 1);
  const S = segs.map((s, k) => ({ a: s.a - off, b: s.b - off, name: (names[k] || `Mouvement ${k + 1}`).slice(0, 40) }));
  S.forEach(s => { s.fl = fluidity(f.slice(s.a, s.b + 1), wt.slice(s.a, s.b + 1));
    // mesures fiables dans ce mouvement chez le modèle (ex. jambes hors champ → ignorées)
    s.W = f[0].map((_, j) => { let t = 0; for (let i = s.a; i <= s.b; i++) t += wt[i][j]; return t / (s.b - s.a + 1) >= .5 ? 1 : 0; }); });
  // poids moyen de chaque mesure dans le modèle (une articulation mal vue chez le professeur ne compte pas)
  const W = f[0].map((_, j) => wt.reduce((t, w) => t + w[j], 0) / wt.length >= .5 ? 1 : 0);
  // stockage compact : mesures arrondies au degré, fantôme au centième
  return { id: 'f_' + Date.now().toString(36), kind: 'form', name: (name || 'Ma forme').slice(0, 30), hz: HZ, f: f.map(v => v.map(Math.round)), W, g: g.map(p => p.map(x => Math.round(x * 100) / 100)), segs: S, dur: f.length / HZ };
}

/* Suivi en direct par décodage de Viterbi sur les images du modèle :
   chaque image de la forme est un état ; on avance de 0 à 3 images par image (rythme libre, de très lent à 3× plus vite),
   on passe de la fin d'un mouvement au début du suivant (gratuit) ou d'un autre (pénalité : saut, inversion, répétition).
   Trois états de plus : « avant » (on attend), « autre » (mouvement hors forme) et « fin ».
   Le meilleur chemin donne à tout instant le mouvement en cours ; la séquence complète se relit à la fin. */
const P_JUMP = 60, TH_WAIT = 30, TH_OTHER = 34;
export class FormTracker {
  constructor(form) {
    const F = this.F = form, M = this.M = form.f.length, K = form.segs.length;
    this.live = []; this.lw = []; this.lt = []; this.lastT = null;
    this.segOf = new Int16Array(M); this.entry = new Uint8Array(M); this.exit = new Uint8Array(M);
    F.segs.forEach((s, k) => { const L = s.b - s.a + 1;
      for (let i = s.a; i <= s.b && i < M; i++) { this.segOf[i] = k; if (i - s.a <= Math.max(1, .2 * L)) this.entry[i] = 1; if (s.b - i <= Math.max(1, .3 * L)) this.exit[i] = 1; } });
    this.D = new Float64Array(M).fill(1e9); this.node = new Array(M).fill(null);
    this.Dw = 0; this.nw = { k: -1, i: 0, prev: null };              // avant le début
    this.Do = 1e9; this.no = null;                                   // mouvement hors forme
    this.De = 1e9; this.ne = null;                                   // forme terminée
    this.cur = -1; this.curSince = 0; this.shown = -1; this.log = []; this.ended = false; this.pos = 0; this.match = 0; this.rate = 1;
  }
  push(v, wt, t) {
    const ev = [];
    if (this.lastT == null) this.lastT = t - 1000 / HZ;
    while (t - this.lastT >= 1000 / HZ) { this.lastT += 1000 / HZ; this.live.push(v); this.lw.push(wt); this.lt.push(this.lastT); ev.push(...this.step()); }
    return ev;
  }
  step() {
    const F = this.F, M = this.M, K = F.segs.length, i = this.live.length - 1, x = this.live[i], w = this.lw[i];
    const D = this.D, nd = new Float64Array(M), nn = new Array(M);
    // meilleure sortie de chaque mouvement (fin de mouvement atteinte)
    const exB = new Float64Array(K).fill(1e9), exN = new Array(K).fill(null);
    for (let j = 0; j < M; j++) if (this.exit[j] && D[j] < exB[this.segOf[j]]) { exB[this.segOf[j]] = D[j]; exN[this.segOf[j]] = this.node[j]; }
    let bestEx = 1e9, bestExK = -1; for (let k = 0; k < K; k++) if (exB[k] < bestEx) { bestEx = exB[k]; bestExK = k; }
    const cost = new Float64Array(M);
    for (let j = 0; j < M; j++) {
      const k = this.segOf[j], SW = F.segs[k].W;
      let s = 0, ws = 0; const r = F.f[j]; for (let d = 0; d < x.length; d++) { const q = w[d] * SW[d]; s += q * Math.abs(x[d] - r[d]); ws += q; }
      cost[j] = ws ? s / ws : TH_OTHER;
      // avancer dans le mouvement
      let b = D[j] + .3, bn = this.node[j];
      if (j >= 1 && this.segOf[j - 1] === k && D[j - 1] < b) { b = D[j - 1]; bn = this.node[j - 1]; }
      if (j >= 2 && this.segOf[j - 2] === k && D[j - 2] + .3 < b) { b = D[j - 2] + .3; bn = this.node[j - 2]; }
      if (j >= 3 && this.segOf[j - 3] === k && D[j - 3] + 1.5 < b) { b = D[j - 3] + 1.5; bn = this.node[j - 3]; }
      // entrer dans un mouvement
      if (this.entry[j]) {
        const cand = [[this.Dw + (k === 0 ? 0 : P_JUMP), this.nw], [this.Do + P_JUMP * .5, this.no]];
        if (k > 0) cand.push([exB[k - 1], exN[k - 1]]);
        if (bestExK >= 0 && bestExK !== k - 1) cand.push([bestEx + P_JUMP, exN[bestExK]]);
        for (const [c, n] of cand) if (c + 1 < b) { b = c + 1; bn = { k, i, prev: n }; }
      }
      nd[j] = b + cost[j]; nn[j] = bn;
    }
    // états spéciaux
    let minD = 1e9, minJ = 0; for (let j = 0; j < M; j++) if (D[j] < minD) { minD = D[j]; minJ = j; }
    const ndw = this.Dw + TH_WAIT;
    let ndo = this.Do + TH_OTHER, nno = this.no;
    if (minD + P_JUMP + TH_OTHER < ndo) { ndo = minD + P_JUMP + TH_OTHER; nno = { k: -2, i, prev: this.node[minJ] }; }
    if (this.Dw + P_JUMP + TH_OTHER < ndo) { ndo = this.Dw + P_JUMP + TH_OTHER; nno = { k: -2, i, prev: this.nw }; }
    const last = K - 1; let nde = this.De + TH_WAIT * .5, nne = this.ne;
    if (exB[last] + TH_WAIT * .5 < nde) { nde = exB[last] + TH_WAIT * .5; nne = { k: K, i, prev: exN[last] }; }
    // normalisation
    let m = Math.min(ndw, ndo, nde); for (let j = 0; j < M; j++) if (nd[j] < m) m = nd[j];
    for (let j = 0; j < M; j++) nd[j] -= m;
    this.D = nd; this.node = nn; this.Dw = ndw - m; this.Do = ndo - m; this.no = nno; this.De = nde - m; this.ne = nne;
    // état le plus probable maintenant
    let bj = -1, bd = Math.min(this.Dw, this.Do, this.De);
    for (let j = 0; j < M; j++) if (nd[j] < bd) { bd = nd[j]; bj = j; }
    const st = bj >= 0 ? this.node[bj]?.k ?? -1 : (bd === this.De ? K : bd === this.Do ? -2 : -1);
    if (bj >= 0) { if (bj > this.pos) this.rate = this.rate * .9 + Math.min(3, bj - this.pos) * .1; this.pos = bj; this.match = scoreOf(cost[bj]); }
    return this.events(st, i);
  }
  /* événements en direct (avec un peu d'hystérésis pour éviter le clignotement) */
  events(st, i) {
    const ev = [], K = this.F.segs.length;
    if (st !== this.cur) { this.cur = st; this.curSince = i; }
    if (this.cur === this.shown || i - this.curSince < 8) return ev;
    const prev = this.shown; this.shown = this.cur;
    if (prev >= 0 && prev < K) ev.push(this.summarize(prev, this.enteredAt ?? 0, this.curSince));
    if (this.cur >= 0 && this.cur < K) {
      if (this.begun && this.cur !== (prev < 0 ? (this.lastDone ?? -1) + 1 : prev + 1)) ev.push({ type: 'unexpected', expected: prev < 0 ? (this.lastDone ?? -1) + 1 : prev + 1, got: this.cur });
      ev.push({ type: 'enter', k: this.cur }); this.enteredAt = this.curSince; if (this.cur === 0) this.begun = true;
    }
    if (prev >= 0 && prev < K) this.lastDone = prev;
    if (this.cur === K) { this.ended = true; ev.push({ type: 'end' }); }
    if (this.cur === -2) ev.push({ type: 'other' });
    return ev;
  }
  /* bilan d'un passage [a, b) comparé au mouvement k */
  summarize(k, a, b) {
    const F = this.F, s = F.segs[k];
    // on retire l'immobilité en début et fin de passage
    const sp = speed(this.live.slice(a, b), this.lw.slice(a, b)), act = q(sp, .7) * .2;
    while (a < b - 3 && sp[0] < act) { a++; sp.shift(); } while (b > a + 3 && sp[sp.length - 1] < act) { b--; sp.pop(); }
    const A = this.live.slice(a, b), LW = this.lw.slice(a, b), W = LW.map(w => w.map((x, i) => x * s.W[i]));
    if (A.length < 3) return { type: 'done', k, score: 0, cost: 99, tempo: 0, fluid: 0, worst: -1, part: '', alt: k, altScore: 0, t0: this.lt[a], t1: this.lt[Math.max(a, b - 1)] };
    const r = dtw(A, F.f.slice(s.a, s.b + 1), W, .5, true);
    let worst = -1; r.dev.forEach((d, i) => { if (s.W[i] && (worst < 0 || d > r.dev[worst])) worst = i; });
    let alt = k, altCost = r.cost;
    F.segs.forEach((o, m) => { if (m === k) return; const c = dtw(A, F.f.slice(o.a, o.b + 1), LW.map(w => w.map((x, i) => x * o.W[i])), .5).cost; if (c < altCost) { altCost = c; alt = m; } });
    const item = { type: 'done', k, score: scoreOf(r.cost), cost: +r.cost.toFixed(1), tempo: +(A.length / (s.b - s.a + 1)).toFixed(2), fluid: fluidScore(fluidity(A, W), s.fl),
      worst, part: PART_NAMES[worst] || '', alt, altScore: scoreOf(altCost), t0: this.lt[a], t1: this.lt[b - 1] };
    return item;
  }
  /* lecture finale du meilleur chemin : liste des passages (mouvement, début, fin) */
  finish() {
    const K = this.F.segs.length, N = this.live.length; let bj = -1, bd = Math.min(this.Dw, this.Do, this.De), node = bd === this.De ? this.ne : bd === this.Do ? this.no : this.nw;
    for (let j = 0; j < this.M; j++) if (this.D[j] < bd) { bd = this.D[j]; bj = j; node = this.node[j]; }
    const chain = []; for (let n = node; n; n = n.prev) chain.push(n); chain.reverse();
    this.log = [];
    this.other = [];
    chain.forEach((n, c) => { if (n.k < 0 || n.k >= K) return; const end = c + 1 < chain.length ? chain[c + 1].i : N; if (end - n.i < 3) return;
      const r = this.summarize(n.k, n.i, end);
      if (r.score < 30 && r.altScore < 30) this.other.push(r); else this.log.push(r); });   // trop différent de tout : mouvement hors forme
    return this.log;
  }
  ghostAt(lead = .7) { return this.F.g[Math.min(this.M - 1, Math.round(this.pos + lead * HZ * Math.max(.5, this.rate)))]; }
}

/* Bilan de la forme à partir des passages décodés : mouvements oubliés, inversions, répétitions, notes */
export function report(form, log) {
  const S = form.segs, K = S.length, best = new Map(), issues = [];
  // ce qui précède le premier vrai départ (1er mouvement) est de l'échauffement : ignoré
  const s0 = log.findIndex(e => e.k === 0); if (s0 > 0) log = log.slice(s0);
  const L = log.filter((e, i) => !i || e.k !== log[i - 1].k);
  for (const e of log) if (!best.has(e.k) || best.get(e.k).score < e.score) best.set(e.k, e);
  const seen = new Set();
  L.forEach((e, i) => {
    if (seen.has(e.k)) issues.push({ kind: 'repeat', k: e.k });
    if (i && e.k < L[i - 1].k && !seen.has(e.k)) issues.push({ kind: 'order', k: e.k, after: L[i - 1].k });
    seen.add(e.k);
  });
  for (let k = 0; k < K; k++) if (!seen.has(k)) issues.push({ kind: [...seen].some(m => m > k) ? 'skip' : 'missing', k });
  for (const e of best.values()) if (e.alt !== e.k && e.altScore >= e.score + 25 && e.altScore >= 60) issues.push({ kind: 'looks', k: e.k, did: e.alt });
  const rows = S.map((s, k) => ({ k, name: s.name, ...(best.get(k) || { score: null }) }));
  const done = rows.filter(r => r.score != null);
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
  return { rows, issues, order: L.map(e => e.k), score: avg(done.map(r => r.score)), fluid: avg(done.map(r => r.fluid)),
    tempo: done.length ? +(done.reduce((t, r) => t + r.tempo, 0) / done.length).toFixed(2) : 0, complete: done.length };
}
/* phrases du bilan */
export function issueText(form, i) {
  const n = k => `« ${form.segs[k]?.name ?? '?'} »`;
  return i.kind === 'order' ? `${n(i.k)} fait après ${n(i.after)} : l'ordre est inversé`
    : i.kind === 'skip' ? `${n(i.k)} a été sauté`
    : i.kind === 'missing' ? `${n(i.k)} n'a pas été fait`
    : i.kind === 'repeat' ? `${n(i.k)} a été refait`
    : `${n(i.k)} ressemblait plutôt à ${n(i.did)}`;
}
