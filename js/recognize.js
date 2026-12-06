/* Reconnaissance automatique de l'exercice.
   Sur une fenêtre glissante (~3 s), on résume la posture (debout, couché sur le ventre, sur le dos, bras en l'air)
   et l'amplitude de chaque articulation, puis des règles simples et explicables désignent l'exercice. */

const ang = (a, b, c) => {
  const x1 = a.x - b.x, y1 = a.y - b.y, z1 = (a.z || 0) - (b.z || 0), x2 = c.x - b.x, y2 = c.y - b.y, z2 = (c.z || 0) - (b.z || 0);
  const m = Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (x1 * x2 + y1 * y2 + z1 * z2) / m))) * 57.2958;
};
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });

/* Descripteurs d'une image. n : repères image normalisés, w : repères 3D, W/H : taille de l'image. */
export function frameFeatures(n, w, W, H) {
  const P = i => ({ x: n[i].x * W, y: n[i].y * H, z: 0 });
  const A = (a, b, c) => ang(w[a], w[b], w[c]);
  const sh = mid(P(11), P(12)), hp = mid(P(23), P(24)), an = mid(P(27), P(28)), kn = mid(P(25), P(26)), wr = mid(P(15), P(16));
  const shW = Math.abs(P(11).x - P(12).x), torso = Math.hypot(sh.x - hp.x, sh.y - hp.y) || 1;
  const visL = (n[23].visibility ?? 1) + (n[25].visibility ?? 1) + (n[27].visibility ?? 1), visR = (n[24].visibility ?? 1) + (n[26].visibility ?? 1) + (n[28].visibility ?? 1);
  const best = visL >= visR ? [11, 23, 25, 27] : [12, 24, 26, 28];
  const bs = P(best[0]), ba = P(best[3]);
  const horizSide = Math.abs(bs.y - ba.y) < Math.abs(bs.x - ba.x) * .62;
  const frontProne = shW / torso > .42 && Math.abs(hp.y - sh.y) < .6 * shW && P(15).y > sh.y && P(16).y > sh.y;
  const armsDown = wr.y > sh.y && (hp.y - sh.y) < .45 * (wr.y - sh.y);
  return {
    prone: horizSide || frontProne || armsDown ? 1 : 0,
    kneesUp: kn.y < hp.y - .02 * H ? 1 : 0,
    wristsUp: P(15).y < P(0).y && P(16).y < P(0).y ? 1 : 0,
    wristsAboveSh: wr.y < sh.y ? 1 : 0,
    pikeUp: hp.y < sh.y - .3 * torso && wr.y > sh.y ? 1 : 0,   // V inversé : bassin nettement au-dessus des épaules, mains au sol
    kneeL: A(23, 25, 27), kneeR: A(24, 26, 28),
    hipL: A(11, 23, 25), hipR: A(12, 24, 26),
    elbow: (A(11, 13, 15) + A(12, 14, 16)) / 2,
    elbow2: (ang(P(11), P(13), P(15)) + ang(P(12), P(14), P(16))) / 2,
    abd: (A(23, 11, 15) + A(24, 12, 16)) / 2,
    legVis: ((n[25].visibility ?? 1) + (n[26].visibility ?? 1) + (n[27].visibility ?? 1) + (n[28].visibility ?? 1)) / 4,
    shY: sh.y / torso, wrRel: (wr.y - sh.y) / torso,
    spread: Math.abs(P(27).x - P(28).x) / (Math.abs(P(23).x - P(24).x) || 1)
  };
}

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const range = a => q(a, .9) - q(a, .1);
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
function corr(a, b) {
  const ma = mean(a), mb = mean(b); let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < a.length; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return s / (Math.sqrt(sa * sb) || 1);
}

/* Décide l'exercice à partir d'une liste de descripteurs. Renvoie { ex, why } ; ex = null si rien de net. */
export function classify(F) {
  if (F.length < 15) return { ex: null, why: 'pas assez d’images' };
  const col = k => F.map(f => f[k]);
  const prone = mean(col('prone')), kneesUp = mean(col('kneesUp')), wristsUp = mean(col('wristsUp')), above = mean(col('wristsAboveSh'));
  const kneeL = col('kneeL'), kneeR = col('kneeR'), hipL = col('hipL'), hipR = col('hipR');
  const knee = kneeL.map((v, i) => (v + kneeR[i]) / 2), hip = hipL.map((v, i) => (v + hipR[i]) / 2);
  const R = { knee: range(knee), hip: range(hip), elbow: Math.max(range(col('elbow')), range(col('elbow2'))), abd: range(col('abd')), shY: range(col('shY')), wrRel: range(col('wrRel')), spread: range(col('spread')) };
  if (mean(col('legVis')) < .5) { R.knee = 0; R.hip = 0; R.spread = 0; }   // jambes hors champ ou cachées : leurs angles ne sont que du bruit
  const legAlt = mean(col('legVis')) >= .5 && corr(hipL, hipR) < -.2 && Math.max(range(hipL), range(hipR)) > 35;
  const abdHigh = q(col('abd'), .9) > 140;
  const moving = R.knee > 25 || R.hip > 25 || R.elbow > 30 || R.abd > 40;
  const why = `couché ${Math.round(prone * 100)}% · genoux ${R.knee | 0}° · hanches ${R.hip | 0}° · coudes ${R.elbow | 0}° · bras ${R.abd | 0}°`;
  if (kneesUp > .6) {
    if (R.hip > 25) return { ex: q(hip, .1) < 100 ? 'situp' : 'bridge', why };
    return { ex: null, why };
  }
  if (prone > .2 && prone < .8 && R.knee + R.hip > 80) return { ex: 'burpees', why };
  if (R.elbow > 45 && above > .8 && R.shY > .45) return { ex: 'pullup', why };   // traction : ce sont les épaules qui montent vers les mains
  if (prone >= .8) {
    if (legAlt) return { ex: 'climbers', why };
    if (R.elbow > 30 && mean(col('pikeUp')) > .6 && mean(col('legVis')) > .6 && (mean(col('hipL')) + mean(col('hipR'))) / 2 < 130) return { ex: 'pike', why };   // hanches pliées en V
    if (R.elbow > 30) return { ex: 'pushup', why };
    return { ex: moving ? null : 'plank', why };
  }
  if (!moving) {
    const k = mean(knee);
    return { ex: k > 70 && k < 125 ? 'wallsit' : null, why };
  }
  if (R.abd > 70 && abdHigh && R.spread > .4 && wristsUp < .7) return { ex: 'jacks', why };
  if (above > .6 && R.elbow > 45 && R.knee < 40 && R.shY < .45) return { ex: 'press', why };
  if (legAlt && R.knee < 60) return { ex: 'highknees', why };
  if (R.knee > 40) {
    const asym = mean(kneeL.map((v, i) => Math.abs(v - kneeR[i])));
    return { ex: asym > 28 ? 'lunge' : 'squat', why };
  }
  if (R.hip > 40 && R.knee < 35) return { ex: 'deadlift', why };
  if (R.elbow > 45) {
    if (above > .5) return { ex: 'press', why };
    if (R.shY > .25 && R.wrRel > .2) return { ex: 'dips', why };
    return { ex: 'curl', why };
  }
  return { ex: null, why };
}

/* Fenêtre glissante + vote : un exercice n'est retenu que s'il ressort de façon stable. */
export class Recognizer {
  constructor(win = 3, need = 1.5) { this.win = win; this.need = need; this.buf = []; this.votes = []; }
  reset() { this.buf = []; this.votes = []; }
  push(feat, t) {
    this.buf.push({ f: feat, t }); while (this.buf.length && t - this.buf[0].t > this.win) this.buf.shift();
    const r = classify(this.buf.map(b => b.f));
    this.votes.push({ ex: r.ex, t }); while (this.votes.length && t - this.votes[0].t > this.need) this.votes.shift();
    this.last = r;
    const span = this.votes.length ? t - this.votes[0].t : 0;
    const same = this.votes.every(v => v.ex && v.ex === this.votes[0].ex);
    return { ex: same && span >= this.need * .9 ? this.votes[0].ex : null, cur: r.ex, why: r.why };
  }
}
