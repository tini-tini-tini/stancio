/* « Apprends-moi un exercice » : à partir de 2 ou 3 répétitions enregistrées, on retient
   - l'articulation qui bouge le plus (elle servira à compter),
   - son point de repos et son point extrême (les seuils),
   - la trajectoire moyenne de toutes les articulations pendant une répétition (le modèle).
   Ensuite, chaque répétition est comparée au modèle par alignement temporel (DTW) : note de ressemblance
   et articulation qui s'en écarte le plus. */
import { motionVector } from './universal.js';

export const DIM_NAMES = ['coude gauche', 'coude droit', 'épaule gauche', 'épaule droite', 'hanche gauche', 'hanche droite', 'genou gauche', 'genou droit',
  'coude gauche', 'coude droit', 'épaule gauche', 'épaule droite', 'hanche gauche', 'hanche droite', 'genou gauche', 'genou droit',
  'hauteur des épaules', 'hauteur du bassin', 'position des mains'];
const N = 40;   // points par répétition après rééchantillonnage

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const median = a => q(a, .5);
function resample(seq, n = N) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = i * (seq.length - 1) / (n - 1), a = Math.floor(x), b = Math.min(seq.length - 1, a + 1), f = x - a;
    out.push(seq[a].map((v, j) => v + (seq[b][j] - v) * f));
  }
  return out;
}
/* découpe en répétitions sur une dimension, par hystérésis autour du repos */
function segment(V, T, idx, rest, peak) {
  const segs = []; let inRep = false, s0 = 0;
  for (let i = 0; i < V.length; i++) {
    const u = (V[i][idx] - rest) / (peak - rest);
    if (!inRep && u > .35) { inRep = true; s0 = i; while (s0 > 0 && (V[s0 - 1][idx] - rest) / (peak - rest) > .15) s0--; }
    else if (inRep && u < .2) { inRep = false; if (T[i] - T[s0] > .3) segs.push([s0, i]); }
  }
  return segs;
}

/* frames : [{ n, w, t }] (repères lissés), W/H : taille de l'image. Renvoie { ok, model | msg }. */
export function learn(frames, W, H, name) {
  if (frames.length < 20) return { ok: false, msg: 'Enregistrement trop court.' };
  const V = frames.map(f => motionVector(f.n, f.w, W, H)), T = frames.map(f => f.t / 1000);
  const d = V[0].length, ranges = [];
  for (let j = 0; j < d; j++) { const col = V.map(v => v[j]); ranges.push(q(col, .95) - q(col, .05)); }
  // visibilité de chaque dimension (une articulation mal vue ne doit ni servir à compter ni peser dans la comparaison)
  const TR = [[11, 13, 15], [12, 14, 16], [23, 11, 15], [24, 12, 16], [11, 23, 25], [12, 24, 26], [23, 25, 27], [24, 26, 28]];
  const vis = TR.map(tr => median(frames.map(f => Math.min(...tr.map(i => f.n[i].visibility ?? 1)))));
  const visD = [...vis, ...vis, 1, 1, Math.min(vis[0], vis[1])];
  // articulation principale : la plus grande amplitude parmi les angles bien vus (les hauteurs servent au modèle, pas au comptage)
  let idx = -1; for (let j = 0; j < 16; j++) if (visD[j] >= .6 && (idx < 0 || ranges[j] > ranges[idx])) idx = j;
  if (idx < 0) return { ok: false, msg: 'Je te vois mal : recule et vérifie que tout ton corps est dans le cadre.' };
  if (ranges[idx] < 25) return { ok: false, msg: 'Pas assez de mouvement : fais des répétitions plus amples.' };
  const col = V.map(v => v[idx]);
  const start = median(col.slice(0, Math.max(5, Math.round(col.length * .08))));
  const lo = q(col, .05), hi = q(col, .95);
  const rest0 = Math.abs(start - lo) < Math.abs(start - hi) ? lo : hi, peak0 = rest0 === lo ? hi : lo;   // on commence au repos
  const segs = segment(V, T, idx, rest0, peak0);
  if (segs.length < 2) return { ok: false, msg: 'Fais au moins 2 répétitions complètes, en revenant bien à la position de départ.' };
  const reps = segs.map(([a, b]) => resample(V.slice(a, b + 1)));
  const template = []; for (let i = 0; i < N; i++) template.push(new Array(d).fill(0).map((_, j) => reps.reduce((s, r) => s + r[i][j], 0) / reps.length));
  const rest = median(segs.map(([a]) => V[a][idx])), peak = median(segs.map(([a, b]) => { const c = V.slice(a, b + 1).map(v => v[idx]); return Math.abs(Math.max(...c) - rest) > Math.abs(Math.min(...c) - rest) ? Math.max(...c) : Math.min(...c); }));
  const tRange = []; for (let j = 0; j < d; j++) { const c = template.map(p => p[j]); tRange.push(visD[j] >= .5 ? Math.max(...c) - Math.min(...c) : -1); }   // -1 : dimension ignorée
  const durs = segs.map(([a, b]) => T[b] - T[a]);
  const model = { id: 'c_' + Date.now().toString(36), name: (name || 'Mon exercice').slice(0, 24), idx, rest: +rest.toFixed(1), peak: +peak.toFixed(1),
    minDur: +(.5 * median(durs)).toFixed(2), template: template.map(p => p.map(v => +v.toFixed(1))), tRange: tRange.map(v => +v.toFixed(1)), reps: segs.length,
    selfScores: [] };
  // variation naturelle entre les répétitions enregistrées : sert d'étalon à la note
  model.base = 0; model.base = +median(reps.map(r => compare(model, r).avgDeg)).toFixed(1);
  model.selfScores = reps.map(r => compare(model, r).score);
  return { ok: true, model };
}

/* Distance DTW (bande de Sakoe-Chiba) entre une répétition (rééchantillonnée) et le modèle, pondérée par
   l'amplitude de chaque articulation dans le modèle (une articulation qui bouge compte plus ; plancher pour la posture). */
export function compare(model, rep) {
  const A = rep.length === N ? rep : resample(rep), B = model.template, d = B[0].length;
  const wgt = model.tRange.map(r => r < 0 ? 0 : Math.max(r, 12)), ws = wgt.reduce((a, b) => a + b, 0) || 1;
  const dist = (x, y) => { let s = 0; for (let j = 0; j < d; j++) s += wgt[j] * Math.abs(x[j] - y[j]) / ws; return s; };
  const band = 8, INF = 1e9, D = Array.from({ length: N + 1 }, () => new Array(N + 1).fill(INF)); D[0][0] = 0;
  const P = Array.from({ length: N + 1 }, () => new Array(N + 1).fill(null));
  for (let i = 1; i <= N; i++) for (let j = Math.max(1, i - band); j <= Math.min(N, i + band); j++) {
    const c = dist(A[i - 1], B[j - 1]); let m = D[i - 1][j - 1], p = [i - 1, j - 1];
    if (D[i - 1][j] < m) { m = D[i - 1][j]; p = [i - 1, j]; } if (D[i][j - 1] < m) { m = D[i][j - 1]; p = [i, j - 1]; }
    D[i][j] = c + m; P[i][j] = p;
  }
  // écart moyen par articulation le long du chemin d'alignement
  const dev = new Array(d).fill(0); let len = 0;
  for (let i = N, j = N; i > 0 && j > 0; [i, j] = P[i][j] || [0, 0]) { for (let k = 0; k < d; k++) dev[k] += Math.abs(A[i - 1][k] - B[j - 1][k]); len++; }
  const avg = D[N][N] / len;                       // écart moyen pondéré, en degrés
  // note : 100 tant qu'on reste dans la variation naturelle des répétitions enregistrées, puis décroît
  const score = Math.max(0, Math.min(100, Math.round(100 - 4 * Math.max(0, avg - (model.base || 0) * 1.2))));
  let worst = -1; for (let k = 0; k < d; k++) if (wgt[k] > 0 && (worst < 0 || dev[k] > dev[worst])) worst = k;
  return { score, avgDeg: +avg.toFixed(1), worst, worstDeg: +(dev[worst] / len).toFixed(1) };
}
export { resample, N as REP_POINTS };
