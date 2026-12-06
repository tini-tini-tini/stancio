import { Detector } from './detector.js';
import { EX, SIDE, ICON, CATEGORIES, CIRCUITS, CHALLENGES, FAULT_LABEL, MATCH_ANGLES, MATCH_HL } from './exercises.js';
import { frameFeatures, Recognizer } from './recognize.js';
import { motionVector, UniversalCounter } from './universal.js';
import { learn, compare, DIM_NAMES } from './custom.js';
import { features as formFeatures, weights as formWeights, toTrack, segment, buildForm, FormTracker, report as formReport, issueText, GHOST_IDS } from './sequence.js';

/* ============ utilitaires ============ */
const Q = new URLSearchParams(location.search);
const BENCH = Q.has('bench');
const DEBUG = Q.has('debug') || BENCH;
const dbg = { log: [], reps: [], locks: [], track: [] };
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('stancio.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('stancio.' + k, JSON.stringify(v)); } catch {} }
};
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const COL = ['#ff5c39', '#3aa0ff'];
const ENG = { oeMin: 1.2, oeBetaN: 6, oeBetaW: 3, confirm: 2, partialMin: .5, minVis: .55, ang: 'blend', tilt: 1, front: 1, lock: 1, biGap: .15, pIn: .35, pOut: .2, latch: 1500, autoBuf: 6000, autoSwitch: 3500, lockMax: 1.2, velWarn: .3, velStop: .45, asymMin: 15, asymFront: .55, eco: 1, univGap: 2, shapeMin: 70, learnSecs: 12 };
for (const k of Object.keys(ENG)) if (Q.has('e_' + k)) ENG[k] = isNaN(+Q.get('e_' + k)) ? Q.get('e_' + k) : +Q.get('e_' + k);
const PNAME = ['Gauche', 'Droite'];
const video = $('video'), cv = $('cv'), g = cv.getContext('2d');
let benchDims = null;

/* ============ géométrie ============ */
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30], [29, 31], [30, 32]];
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];
function ang(a, b, c) {
  const x1 = a.x - b.x, y1 = a.y - b.y, z1 = (a.z || 0) - (b.z || 0), x2 = c.x - b.x, y2 = c.y - b.y, z2 = (c.z || 0) - (b.z || 0);
  const m = Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2) || 1;
  return Math.acos(clamp((x1 * x2 + y1 * y2 + z1 * z2) / m, -1, 1)) * 57.2958;
}
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });

function makeCtx(pl, ex) {
  const w = pl.sm.w, n = pl.sm.n;
  const vw = benchDims ? benchDims[0] : (video.videoWidth || 1), vh = benchDims ? benchDims[1] : (video.videoHeight || 1);
  const vis = i => n[i].visibility ?? 1;
  const sideVis = s => { const js = ex.joints?.[s] || []; return js.length ? js.reduce((t, i) => t + vis(i), 0) / js.length : 1; };
  const vL = sideVis('l'), vR = sideVis('r');
  const both = Math.min(vL, vR) > .7 && Math.abs(vL - vR) < ENG.biGap, best = vL >= vR ? 'l' : 'r';
  const px = p => ({ x: p.x * vw, y: p.y * vh });
  const shW = Math.abs(n[11].x - n[12].x) * vw;
  const torso = (() => { const a = px(mid(n[11], n[12])), b = px(mid(n[23], n[24])); return Math.hypot(a.x - b.x, a.y - b.y) || 1; })();
  const ratio = shW / torso;
  /* Angles : la profondeur estimée (z) est la mesure la plus bruitée. Quand le mouvement se fait
     dans le plan de l'image (profil pour un mouvement sagittal, face pour un mouvement frontal),
     l'angle mesuré à plat sur l'image est plus fiable ; sinon on garde l'angle 3D. Mélange progressif. */
  const A3 = (a, b, c) => ang(w[a], w[b], w[c]);
  const P2 = i => ({ x: n[i].x * vw, y: n[i].y * vh, z: 0 });
  const A2 = (a, b, c) => ang(P2(a), P2(b), P2(c));
  const sideness = clamp((.42 - ratio) / .17, 0, 1);
  const w2 = ENG.ang === '3d' ? 0 : (ex.plane === 'front' ? 1 - sideness : sideness);
  const A = (a, b, cc) => w2 <= .01 ? A3(a, b, cc) : w2 >= .99 ? A2(a, b, cc) : w2 * A2(a, b, cc) + (1 - w2) * A3(a, b, cc);
  const c = {
    w, n, A, A3, A2, vis, both, best, visible: Math.max(vL, vR), ratio,
    view: ratio > .42 ? 'front' : ratio < .3 ? 'side' : 'three',
    bi: f => both ? (f(SIDE.l) + f(SIDE.r)) / 2 : f(SIDE[best]),
    each: f => [f(SIDE.l), f(SIDE.r)],
    lean() { const sh = mid(w[11], w[12]), hp = mid(w[23], w[24]); return ang({ x: hp.x, y: hp.y - 1, z: hp.z }, hp, sh); },
    /* inclinaison du buste par rapport à la posture de repos de la personne : neutralise l'inclinaison de la caméra */
    leanRel() { const l = c.lean(); return pl.leanBase == null || ENG.tilt === 0 ? l : Math.max(0, l - pl.leanBase); },
    /* allongé face au sol : de profil (corps horizontal) ou de face (bassin caché juste derrière les épaules) */
    prone() {
      if (c.horizontal()) return true;
      const sh = mid(n[11], n[12]), hp = mid(n[23], n[24]), wr = mid(n[15], n[16]);
      if (ENG.front !== 0 && c.view === 'front' && Math.abs(hp.y - sh.y) * vh < .6 * shW && n[15].y > sh.y && n[16].y > sh.y) return true;
      return ENG.front !== 0 && wr.y > sh.y && (hp.y - sh.y) < .45 * (wr.y - sh.y);   // bras tendus sous les épaules, bassin à hauteur d'épaules
    },
    kneesUp() { const S = SIDE[best]; return n[S.k].y < n[S.h].y - .02; },
    horizontal() { const S = SIDE[best], a = px(n[S.s]), b = px(n[S.a]); return Math.abs(a.y - b.y) < Math.abs(a.x - b.x) * .62; },
    standing() { const S = SIDE[best]; return !c.horizontal() && n[S.h].y < n[S.k].y && A(S.s, S.h, S.k) > 145 && A(S.h, S.k, S.a) > 145; },
    lying() { const S = SIDE[best], h = px(n[S.h]), a = px(n[S.a]), k = px(n[S.k]); const leg = Math.hypot(h.x - k.x, h.y - k.y) + Math.hypot(k.x - a.x, k.y - a.y); return Math.abs(h.y - a.y) < .35 * leg; },
    dx: (i, j) => Math.abs(n[i].x - n[j].x) * vw,
    above: (i, j, m = 0) => n[i].y < n[j].y - m,
    hipOffset() { const S = SIDE[best], a = px(n[S.s]), b = px(n[S.a]), h = px(n[S.h]); const t = (h.x - a.x) / ((b.x - a.x) || 1); const yl = a.y + t * (b.y - a.y); return (yl - h.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1); }
  };
  return c;
}

/* ============ joueurs ============ */
const newRep = () => ({ phase: 'rest', p: 0, max: 0, t0: 0, tLeave: 0, tPeak: 0, hold: 0, lastT: 0, faults: new Set(), frames: [], restExt: null, vRest: null, vPeak: null, full: false });
class Player {
  constructor(i) { this.i = i; this.sm = null; this.lastSeen = 0; this.cal = {}; this.track = null; this.resetSession(); }
  resetSession() {
    this.restFix = {}; this.vh = [];
    this.S = { reps: 0, good: 0, partial: 0, list: [], faults: {}, hold: 0, clean: 0, durs: [], vel: [], asym: [], shape: [] };
    this.ft = null; this.yaw0 = null; this.formRep = null; this.formEnd = false; this.univ = null; this.univN = 0; this.univT = 0; this.univLast = 0; this.mvBuf = []; this.partStreak = 0;
    this.base = { reps: 0, good: 0, hold: 0 }; this.blockVel = []; this.velLoss = 0; this.velWarned = 0; this.replays = []; this.steps = [];
    this.poseIdx = 0; this.poseHold = 0; this.resetRep();
  }
  resetRep() { this.leanBase = null; this.rep = newRep(); this.alt = [newRep(), newRep()]; this.seq = { s: 0, t0: 0, upT: 0, frames: [], faults: new Set(), jump: false }; this.bad = {}; this.hl = new Set(); this.viewBad = 0; this.p = 0; this.labels = []; this.match = null; }
  mark() { this.base = { reps: this.S.reps, good: this.S.good, hold: this.S.hold }; this.blockVel = []; this.velLoss = 0; this.velWarned = 0; }
  get blockReps() { return this.S.reps - this.base.reps; }
  get blockGood() { return this.S.good - this.base.good; }
  get blockHold() { return this.S.hold - this.base.hold; }
}
const players = [new Player(0), new Player(1)];
if (!BENCH) players[0].cal = store.get('cal', {});   // calibration du joueur principal conservée sur l'appareil
const saveCal = () => { if (!BENCH) store.set('cal', players[0].cal); };

/* ============ exercices appris ============ */
let customs = store.get('customs', []);
function customDef(m) {
  return { name: m.name, custom: m, view: 'any', full: true, rest: m.rest, peak: m.peak, minDur: Math.max(.25, m.minDur), partial: 'Va jusqu\'au bout du mouvement appris',
    hint: `Appris sur ${m.reps} répétitions · articulation suivie : ${DIM_NAMES[m.idx]}. Chaque répétition reçoit une note de ressemblance.`,
    joints: { l: [11, 13, 23, 25], r: [12, 14, 24, 26] }, metric: c => c.mv()[m.idx], checks: [] };
}
customs.forEach(m => { EX[m.id] = customDef(m); ICON[m.id] = ICON.custom; });
/* ============ enchaînements (formes) ============ */
let forms = store.get('forms', []);
function formDef(m) {
  return { name: m.name, form: m, mode: 'form', view: 'any', full: true,
    hint: `${m.segs.length} mouvements · ${Math.round(m.dur)} s. Suis le fantôme vert : je te dis quel mouvement tu fais, s'il est fidèle, et si l'ordre est le bon.`,
    joints: { l: [11, 13, 23, 25], r: [12, 14, 24, 26] }, checks: [] };
}
forms.forEach(m => { EX[m.id] = formDef(m); ICON[m.id] = ICON.form; });

/* ============ état ============ */
const st = {
  ex: EX[store.get('ex', 'squat')] ? store.get('ex', 'squat') : 'squat', mode: 'free', learn: null, rec: [], circuit: null, stepIdx: 0, duel: false,
  phase: 'idle', paused: false, sessionStart: 0, block: null, placeOkT: 0, set: 1
};
const active = () => st.duel ? players : [players[0]];
/* exercice réellement analysé : en mode Auto, celui qui a été reconnu */
const curExId = () => st.ex === 'auto' ? (st.autoEx || 'auto') : st.ex;
const exDef = () => EX[curExId()] || EX.squat;
const settings = () => ({ reps: +$('setReps').value || 12, sets: +$('setSets').value || 3, rest: Math.max(0, +$('setRest').value || 0), hold: +$('setHold').value || 45 });
const counting = () => st.phase === 'run' && !st.paused;
let poses = store.get('poses', []);

/* ============ voix, sons, consignes ============ */
let ac;
function beep(f = 880, d = .09, v = .15) {
  if (BENCH) return;
  try { ac ??= new AudioContext(); const o = ac.createOscillator(), gn = ac.createGain(); o.frequency.value = f; gn.gain.value = v; o.connect(gn).connect(ac.destination); o.start(); gn.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d); o.stop(ac.currentTime + d); } catch {}
}
let lastSpoken = '', lastSpeakT = 0, frVoice = null;
const loadVoice = () => { frVoice = speechSynthesis.getVoices().find(v => v.lang?.startsWith('fr')) || null; };
if ('speechSynthesis' in window) { loadVoice(); speechSynthesis.onvoiceschanged = loadVoice; }
function say(t, urgent = false) {
  if (BENCH || !$('tVoice').checked || !('speechSynthesis' in window)) return;
  const now = performance.now();
  if (!urgent && ((t === lastSpoken && now - lastSpeakT < 6000) || now - lastSpeakT < 2500)) return;
  if (urgent) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; if (frVoice) u.voice = frVoice; u.rate = 1.12;
  speechSynthesis.speak(u); lastSpoken = t; lastSpeakT = now;
}
let cueT = 0;
function cue(text, kind = 'info', ms = 1800, pl = null) {
  const el = $('cue');
  el.innerHTML = (st.duel && pl ? `<i style="background:${COL[pl.i]}"></i>` : '') + esc(text);
  el.className = 'cue on ' + kind; cueT = performance.now() + ms;
}
function cueTick(now) { if (cueT && now > cueT) { $('cue').classList.remove('on'); cueT = 0; } }
function coach(pl, msg, kind = 'bad') { cue(msg, kind, 1800, pl); say(st.duel ? `${PNAME[pl.i]} : ${msg}` : msg); }

/* ============ modèle ============ */
const detector = new Detector();
let modelKind = '', ready = false, slowSecs = 0;
const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
/* Banc de test sur 24 vidéos réelles : le modèle « lite » compte aussi bien que « full » (identique sur 23/24 une fois la personne détectée)
   et perd moins souvent la personne. Il est aussi 2 à 3 fois plus léger : c'est le choix automatique partout. */
const autoKind = () => 'lite';
async function loadModel(kind) {
  ready = false; $('startBtn').disabled = true;
  $('loadMsg').textContent = 'Chargement du modèle…';
  try {
    await detector.init(kind, st.duel ? 3 : 2, Q.get('where') || 'auto');
    modelKind = kind; ready = true; slowSecs = 0;
    $('loadMsg').textContent = `Modèle prêt (${kind}).`;
    updateButtons();
  } catch (e) {
    console.error(e);
    $('loadMsg').textContent = 'Impossible de charger le modèle. Vérifie ta connexion puis recharge la page.';
  }
}
const wantedKind = () => { const v = $('setModel').value; return v === 'auto' ? autoKind() : v; };
function adaptModel() {
  if ($('setModel').value !== 'auto' || !ready || modelKind === 'lite' || st.phase === 'idle') { slowSecs = 0; return; }
  if (fps > 0 && fps * curStride < 13) slowSecs++; else slowSecs = 0;
  if (slowSecs >= 4) { const next = modelKind === 'heavy' ? 'full' : 'lite'; cue('Modèle allégé pour garder la fluidité', 'info'); loadModel(next); }
}

/* ============ source vidéo ============ */
async function startCamera() {
  try {
    stopSource();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: $('setFacing').value }, width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    video.srcObject = stream; video.loop = false;
    $('tMirror').checked = $('setFacing').value === 'user';
    await video.play(); onSourceReady();
    const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput');
    $('flipBtn').hidden = cams.length < 2;
  } catch (e) {
    $('loadMsg').textContent = (location.protocol === 'https:' || location.hostname === 'localhost') ? 'Accès à la caméra refusé. Autorise-le dans le navigateur puis réessaie.' : 'La caméra exige une page en HTTPS.';
  }
}
function startFile(src) {
  stopSource(); $('flipBtn').hidden = true;
  video.src = typeof src === 'string' ? src : URL.createObjectURL(src); video.loop = !BENCH; $('tMirror').checked = false;
  return video.play().then(onSourceReady);
}
function stopSource() {
  video.srcObject?.getTracks().forEach(t => t.stop()); video.srcObject = null;
  if (video.src) { if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src); video.removeAttribute('src'); }
}
function onSourceReady() { $('startOv').hidden = true; applyMirror(); resize(); players.forEach(p => p.sm = null); updateButtons(); schedule(); }
const applyMirror = () => video.classList.toggle('mirror', $('tMirror').checked);

/* ============ boucle de détection ============ */
let fps = 0, lastRes = 0, lastNow = 0, lastVT = -1, scheduled = false;
function schedule() {
  if (scheduled || BENCH) return; scheduled = true;
  const f = () => { scheduled = false; frame(); };
  if ('requestVideoFrameCallback' in video && !video.paused) video.requestVideoFrameCallback(f); else requestAnimationFrame(f);
}
/* Économie de batterie : on analyse 1 image sur 3 hors séance (attente, repos, résumé),
   1 sur 2 pendant une séance quand le corps est immobile, toutes dès que ça bouge. */
let frameN = 0, motion = 1, stillSince = 0, curStride = 1;
function stride() {
  if (!ENG.eco || st.learn) return 1;
  if (st.phase === 'idle' || st.phase === 'done' || st.phase === 'rest' || st.phase === 'between' || st.paused) return 3;
  if (st.phase === 'run' && stillSince && lastNow - stillSince > 1500) return 2;
  return 1;
}
function frame() {
  if (document.hidden || (!video.srcObject && !video.src)) return;
  if (ready && video.readyState >= 2 && video.currentTime !== lastVT) {
    lastVT = video.currentTime; curStride = stride();
    if (++frameN % curStride) { cueTick(performance.now()); schedule(); return; }
    const tA = mediaNow();
    detector.push(video, performance.now(), r => onResult(r, tA));
  }
  cueTick(performance.now()); schedule();
}
setInterval(() => { adaptModel(); }, 1000);

/* Temps d'analyse : horloge de la caméra en direct, temps de la vidéo pour un fichier
   (le tempo reste juste même si des images sont sautées ou si le décodage ralentit). */
let mediaLoop = 0, lastMT = 0;
function mediaNow() {
  if (video.srcObject) return performance.now();
  const t = video.currentTime; if (t + .05 < lastMT) mediaLoop += lastMT; lastMT = t;
  return (mediaLoop + t) * 1000;
}
function onResult(r, now) {
  const wall = BENCH ? now : performance.now();
  if (lastRes) fps = fps * .85 + (1000 / Math.max(1, wall - lastRes)) * .15;
  lastRes = wall;
  const dt = lastNow ? Math.min(.25, (now - lastNow) / 1000) : 0; lastNow = now;
  const found = (r.landmarks || []).map((n, k) => ({ n, w: r.worldLandmarks[k] }));
  assign(found, now);
  trackMotion(players[0], now);
  if ($('tRecord').checked && st.phase === 'run' && players[0].raw && st.rec.length < 15000) st.rec.push({ t: Math.round(now), n: rnd(players[0].raw.n), w: rnd(players[0].raw.w) });
  if (st.learn?.kind === 'form') learnFormTick(now);
  if (st.learn && players[0].raw && players[0].sm) st.learn.frames.push({ n: players[0].sm.n.map(p => ({ ...p })), w: players[0].sm.w.map(p => ({ ...p })), t: now });
  for (const pl of active()) {
    if (pl.raw) { smooth(pl, pl.raw.w, pl.raw.n, now / 1000); pl.lastSeen = now; analyse(pl, now, dt); }
    else if (now - pl.lastSeen > 400) { pl.sm = null; pl.oe = null; pl.hl = new Set(); pl.labels = []; }
  }
  if (st.phase === 'placing') placingTick(now);
  renderHUD(); draw();
  $('perf').textContent = `${fps.toFixed(0)} img/s · ${detector.ms.toFixed(0)} ms · ${modelKind}/${detector.delegate} · ${detector.where === 'worker' ? 'worker' : 'principal'}`;
}
/* quantité de mouvement (poignets, hanches, chevilles) : sert à l'économie d'énergie */
let prevMot = null;
function trackMotion(pl, now) {
  const n = pl.raw?.n; if (!n) { prevMot = null; return; }
  const ids = [15, 16, 23, 24, 27, 28];
  if (prevMot) { let d = 0; ids.forEach((i, k) => d += Math.hypot(n[i].x - prevMot[k].x, n[i].y - prevMot[k].y)); motion = motion * .8 + d / ids.length * .2; }
  prevMot = ids.map(i => ({ x: n[i].x, y: n[i].y }));
  if (motion < .003) stillSince ||= now; else stillSince = 0;
}
/* Conditions de prise de vue : lumière (luminance moyenne de l'image) et stabilité de la détection */
const lumCv = document.createElement('canvas'); lumCv.width = 32; lumCv.height = 18;
const lumG = lumCv.getContext('2d', { willReadFrequently: true });
let darkN = 0, shakyN = 0, envWarnT = 0, visEma = 1;
function checkConditions() {
  if (BENCH || !ready || !video.srcObject || video.readyState < 2 || document.hidden) return;
  let lum = 255;
  try { lumG.drawImage(video, 0, 0, 32, 18); const d = lumG.getImageData(0, 0, 32, 18).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; lum = s / (d.length / 4); } catch {}
  darkN = lum < 50 ? darkN + 1 : 0;
  const pl = players[0]; if (pl.sm) { const v = [11, 12, 23, 24, 25, 26].reduce((t, i) => t + (pl.sm.n[i].visibility ?? 1), 0) / 6; visEma = visEma * .6 + v * .4; }
  shakyN = pl.sm && visEma < .6 ? shakyN + 1 : 0;
  const now = performance.now(); if (now - envWarnT < 20000 || st.phase === 'countdown') return;
  let msg = '';
  if (darkN >= 2) msg = 'Pièce trop sombre : allume la lumière ou mets-toi face à une fenêtre';
  else if (shakyN >= 3) msg = 'Détection instable : recule, éclaire-toi et évite le contre-jour';
  else if (st.phase === 'run' && fps > 0 && fps * curStride < 12) msg = 'Analyse lente : ferme les autres onglets ou passe au modèle Rapide';
  if (msg) { envWarnT = now; cue(msg, 'info', 3500); if (st.phase === 'run') say(msg.split(':')[0]); }
  $('envInfo').textContent = darkN >= 2 ? 'Lumière faible' : shakyN >= 3 ? 'Détection instable' : '';
}
setInterval(checkConditions, 2000);
function hipX(n) { const x = (n[23].x + n[24].x) / 2; return $('tMirror').checked ? 1 - x : x; }
/* Boîte englobante d'une personne (coordonnées image normalisées) */
function poseBox(n) {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (let i = 0; i < 33; i++) { if ((n[i].visibility ?? 1) < .3) continue; x0 = Math.min(x0, n[i].x); x1 = Math.max(x1, n[i].x); y0 = Math.min(y0, n[i].y); y1 = Math.max(y1, n[i].y); }
  const cx = (n[23].x + n[24].x) / 2, cy = (n[23].y + n[24].y) / 2;   // le bassin bouge peu dans la plupart des exercices
  return { cx, cy, size: Math.max(.05, Math.hypot(x1 - x0, y1 - y0)), area: Math.max(0, (x1 - x0) * (y1 - y0)) };
}
/* Suivi de la personne : on garde celle qui reste au même endroit avec la même taille, pour ne pas
   « sauter » sur quelqu'un qui passe derrière. Ré-accrochage sur la plus grande et la plus centrée si on la perd. */
function pickTracked(pl, found, now) {
  if (!found.length) return null;
  const boxes = found.map(f => ({ f, b: poseBox(f.n) }));
  const T = pl.track;
  const cost = b => Math.hypot(b.cx - T.cx, b.cy - T.cy) / T.size + .5 * Math.abs(Math.log(b.size / T.size));
  if (T && now - T.seen > 1500 && now - T.seen < 6000) {   // perdue depuis peu : on reprend la plus proche de sa dernière position
    const near = boxes.reduce((a, c) => cost(c.b) < cost(a.b) ? c : a);
    if (cost(near.b) < 2.5) { Object.assign(T, { cx: near.b.cx, cy: near.b.cy, size: near.b.size, seen: now }); return near.f; }
  }
  const score = b => b.size * Math.max(.1, 1 - 1.6 * Math.abs(b.cx - .5));   // la plus centrée (le guide de placement centre l'utilisateur) et la plus grande
  if (!T || now - T.seen > 1500) {
    const best = boxes.reduce((a, c) => score(c.b) > score(a.b) ? c : a);
    pl.track = { cx: best.b.cx, cy: best.b.cy, size: best.b.size, seen: now }; return best.f;
  }
  const best = boxes.reduce((a, c) => cost(c.b) < cost(a.b) ? c : a);
  if (DEBUG) dbg.track.push([+(now / 1000).toFixed(2), boxes.indexOf(best), +cost(best.b).toFixed(2), boxes.map(x => [+x.b.cx.toFixed(2), +x.b.cy.toFixed(2), +x.b.size.toFixed(2)]), [+T.cx.toFixed(2), +T.cy.toFixed(2), +T.size.toFixed(2)]]);
  /* quelqu'un de nettement plus grand et plus centré depuis plus d'une seconde (ex. l'utilisateur qui arrive
     alors qu'une autre personne était déjà dans le champ) : on bascule, mais jamais au milieu d'une répétition */
  const top = boxes.reduce((a, c) => score(c.b) > score(a.b) ? c : a);
  if (top !== best && score(top.b) > 2 * score(best.b) && pl.rep.phase === 'rest') {
    pl.candT ||= now;
    if (now - pl.candT > 1000) { pl.candT = 0; Object.assign(T, { cx: top.b.cx, cy: top.b.cy, size: top.b.size, seen: now }); pl.oe = null; pl.sm = null; return top.f; }
  } else pl.candT = 0;
  if (cost(best.b) > ENG.lockMax) return null;          // personne ne correspond : on attend plutôt que de changer de personne
  const k = .3; T.cx += (best.b.cx - T.cx) * k; T.cy += (best.b.cy - T.cy) * k; T.size += (best.b.size - T.size) * k; T.seen = now;
  return best.f;
}
function assign(found, now) {
  players.forEach(p => p.raw = null);
  if (!st.duel) { players[0].raw = ENG.lock ? pickTracked(players[0], found, now) : (found[0] || null); return; }
  found = found.slice().sort((a, b) => poseBox(b.n).size - poseBox(a.n).size).slice(0, 2);   // en duel : les deux personnes les plus grandes
  const sorted = found.sort((a, b) => hipX(a.n) - hipX(b.n));
  if (sorted.length === 2) { players[0].raw = sorted[0]; players[1].raw = sorted[1]; return; }
  if (sorted.length === 1) {
    const x = hipX(sorted[0].n);
    const d = players.map(p => p.sm ? Math.abs(hipX(p.sm.n) - x) : (p.i === 0 ? x : 1 - x));
    players[d[0] <= d[1] ? 0 : 1].raw = sorted[0];
  }
}
/* lissage adaptatif : stable à l'arrêt, réactif quand ça bouge vite */
/* Filtre One Euro (Casiez et al., 2012) : lisse fortement à l'arrêt, suit sans retard quand ça bouge vite. */
class OneEuro {
  constructor(minCut, beta, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; this.t = 0; }
  f(v, t) {
    if (this.x == null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const a = cut => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.dx += a(this.dCut) * ((v - this.x) / dt - this.dx);
    this.x += a(this.minCut + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}
function smooth(pl, w, n, tSec) {
  if (!pl.sm || !pl.oe) {
    pl.sm = { w: w.map(p => ({ ...p })), n: n.map(p => ({ ...p })) };
    pl.oe = { n: n.map(() => [0, 1, 2].map(() => new OneEuro(ENG.oeMin, ENG.oeBetaN))), w: w.map(() => [0, 1, 2].map(() => new OneEuro(ENG.oeMin, ENG.oeBetaW))) };
  }
  const k = (dst, src, F) => { for (let i = 0; i < dst.length; i++) { const f = F[i], q = src[i];
    dst[i].x = f[0].f(q.x, tSec); dst[i].y = f[1].f(q.y, tSec); dst[i].z = f[2].f(q.z || 0, tSec); dst[i].visibility = q.visibility; } };
  k(pl.sm.n, n, pl.oe.n); k(pl.sm.w, w, pl.oe.w);
}

/* ============ calibration personnelle ============ */
function thresholds(pl, ex) {
  const fix = pl.restFix?.[curExId()], th = thresholds0(pl, ex);
  return fix == null ? th : { ...th, rest: fix };
}
function thresholds0(pl, ex) {
  const cal = pl.cal[curExId()];
  if (cal?.done) return cal;
  if ($('tCalib').checked && ex.calTol) { const dir = Math.sign(ex.peak - ex.rest); return { rest: ex.rest, peak: ex.peak - dir * ex.calTol, easing: true }; }
  return { rest: ex.rest, peak: ex.peak };
}
/* Position de repos décalée : certains angles de caméra faussent la mesure au repos (ex. squat de face où le genou
   « debout » est vu à 135° au lieu de 170°). Si la personne enchaîne des cycles nets sans jamais revenir dans la zone
   de repos, on adopte le repos qu'on observe vraiment. */
function checkRestDrift(pl, ex, v, th, now) {
  const id = curExId(), R = pl.rep; (pl.vh ??= []).push([now, v]); while (pl.vh.length && now - pl.vh[0][0] > 7000) pl.vh.shift();
  if (R.phase !== 'move' || now - R.t0 < 4000 || pl.vh.length < 30 || pl.restFix?.[id] != null) return;
  const vs = pl.vh.map(x => x[1]).sort((a, b) => a - b), lo = vs[Math.floor(vs.length * .1)], hi = vs[Math.floor(vs.length * .9)];
  const dir = Math.sign(ex.peak - ex.rest), range = Math.abs(th.peak - th.rest), restObs = dir < 0 ? hi : lo;
  if (Math.abs(hi - lo) < .5 * range || (restObs - th.rest) / (th.peak - th.rest) < ENG.pOut + .05) return;
  const mid = (hi + lo) / 2; let cross = 0; for (let i = 1; i < pl.vh.length; i++) if ((pl.vh[i - 1][1] - mid) * (pl.vh[i][1] - mid) < 0) cross++;
  if (cross < 4) return;   // au moins 2 cycles : ce n'est pas une pause à mi-hauteur
  (pl.restFix ??= {})[id] = restObs; Object.assign(R, { phase: 'rest', restExt: null, up: 0, dn: 0 });
  // on recompte les cycles déjà faits pendant le blocage, avec le repos corrigé
  let ph = 0, mx = 0, t0 = 0, n = 0;
  for (const [t, x] of pl.vh) { const q = (x - restObs) / (th.peak - restObs);
    if (!ph && q > ENG.pIn) { ph = 1; mx = q; t0 = t; } else if (ph) { mx = Math.max(mx, q); if (q < ENG.pOut) { ph = 0; if (mx >= .9 && (t - t0) / 1000 >= (ex.minDur || 0)) { countRep(pl, new Set(), (t - t0) / 1000, null); n++; } } } }
  if (n) cue(`Repos recalé : ${n} répétition${n > 1 ? 's' : ''} rattrapée${n > 1 ? 's' : ''}`, 'info', 1500, pl);
  if (DEBUG) dbg.log.push(['restFix', id, +restObs.toFixed(1)]);
}
function addCalSample(pl, ex, vRest, vPeak) {
  if (!$('tCalib').checked || !ex.calTol || vRest == null || vPeak == null) return;
  const cal = pl.cal[curExId()] ??= { samples: [] };
  if (cal.done) return;
  const dir = Math.sign(ex.peak - ex.rest), range = (vPeak - vRest) * dir;
  if (range < .5 * Math.abs(ex.peak - ex.rest)) return;
  cal.samples.push({ r: vRest, k: vPeak });
  if (cal.samples.length < 2) return;
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const r = avg(cal.samples.map(s => s.r)), k = avg(cal.samples.map(s => s.k)), rg = Math.abs(k - r);
  const uPeak = clamp(dir * (k - dir * .15 * rg), dir * ex.peak - ex.calTol, dir * ex.peak + 5);
  const uRest = clamp(dir * (r + dir * .05 * rg), dir * ex.rest - 25, dir * ex.rest + 25);
  Object.assign(cal, { rest: dir * uRest, peak: dir * uPeak, done: true, obsR: r, obsK: k });
  cue(st.duel ? `${PNAME[pl.i]} : calibré` : 'Calibré pour toi ✓', 'ok', 1400, pl);
  if (pl.i === 0) saveCal();
  renderCalInfo();
}
function renderCalInfo() {
  const ex = exDef(), parts = [];
  for (const pl of active()) {
    const c = pl.cal[curExId()];
    if (c?.done) parts.push(`${st.duel ? PNAME[pl.i] + ' : ' : ''}amplitude ${Math.round(c.obsR)}° → ${Math.round(c.obsK)}°, seuil ${Math.round(c.peak)}° (standard ${ex.peak}°)`);
  }
  $('calInfo').textContent = parts.length ? 'Calibration · ' + parts.join(' · ') : ($('tCalib').checked && ex.calTol && !ex.mode?.match(/hold|match|seq/) ? 'Calibration : les 2 premières répétitions servent à mesurer ton amplitude.' : '');
}

/* ============ analyse ============ */
function analyse(pl, now, dt) {
  if (st.ex === 'auto' && !autoStep(pl, now)) { pl.hl = new Set(); pl.labels = []; pl.p = 0; return; }
  analyseCore(pl, now, dt);
}
/* Mode Auto : reconnaît l'exercice sur ~3 s, le verrouille, puis rejoue les images récentes pour compter
   les répétitions faites pendant la reconnaissance. Change d'exercice si un autre mouvement s'installe durablement. */
function autoStep(pl, now) {
  const vw = benchDims ? benchDims[0] : video.videoWidth, vh = benchDims ? benchDims[1] : video.videoHeight;
  pl.rec ??= new Recognizer(); pl.buf ??= [];
  const o = pl.rec.push(frameFeatures(pl.sm.n, pl.sm.w, vw, vh), now / 1000);
  pl.buf.push({ n: pl.sm.n.map(p => ({ ...p })), w: pl.sm.w.map(p => ({ ...p })), t: now });
  while (pl.buf.length && now - pl.buf[0].t > ENG.autoBuf) pl.buf.shift();
  if (!st.autoEx) {
    if (!o.ex) { if (counting()) cue('Commence ton exercice : je le reconnais tout seul', 'info', 900); return false; }
    lockAuto(pl, o.ex, now); return true;
  }
  if (o.ex && o.ex !== st.autoEx) { pl.switchT ||= now; if (now - pl.switchT > ENG.autoSwitch && now - (pl.lastRepT || 0) > ENG.autoSwitch) { lockAuto(pl, o.ex, now); return true; } }
  else pl.switchT = 0;
  return true;
}
function lockAuto(pl, id, now) {
  st.autoEx = id; pl.switchT = 0; pl.resetRep();
  if (st.phase === 'run') { st.block = blockFor(null); pl.mark(); }
  cue(`Exercice reconnu : ${EX[id].name}`, 'ok', 1600); say(EX[id].name, true);
  if (DEBUG) dbg.locks.push([+(now / 1000).toFixed(2), id]);
  // rattrapage : on rejoue les images récentes (déjà lissées) avec l'exercice reconnu
  const keep = pl.sm, frames = pl.buf.slice(); let tPrev = frames[0]?.t;
  for (const f of frames) { pl.sm = { n: f.n, w: f.w }; analyseCore(pl, f.t, Math.min(.25, (f.t - tPrev) / 1000)); tPrev = f.t; }
  pl.sm = keep;
  renderHUD();
}
function analyseCore(pl, now, dt) {
  const ex = exDef(), c = makeCtx(pl, ex), run = counting();
  const vw = benchDims ? benchDims[0] : (video.videoWidth || 1), vh = benchDims ? benchDims[1] : (video.videoHeight || 1);
  let mvc = null; c.mv = () => mvc ??= motionVector(pl.sm.n, pl.sm.w, vw, vh);
  pl.hl = new Set(); pl.labels = []; pl.match = null; pl.ctx = c;
  if (c.visible < .45) { if (run) cue(st.duel ? `${PNAME[pl.i]} : je ne te vois pas entièrement` : 'Recule : je ne vois pas les articulations clés', 'info', 900, pl); return; }
  // vérification de l'angle de caméra
  if (run && (ex.view === 'side' || ex.view === 'front')) {
    const wrong = (ex.view === 'side' && c.view === 'front') || (ex.view === 'front' && c.view === 'side');
    pl.viewBad = wrong ? pl.viewBad + dt : 0;
    if (pl.viewBad > 1.5) { cue(ex.view === 'side' ? 'Tourne-toi de profil par rapport à la caméra' : 'Mets-toi face à la caméra', 'info', 1500, pl); say(ex.view === 'side' ? 'Tourne-toi de profil' : 'Mets-toi face à la caméra'); pl.viewBad = 0; }
  }
  const mode = ex.mode || 'reps';
  // compteur universel : compte tout mouvement répétitif ; sert de 2e avis pour tous les exercices à répétitions
  if (run && now > pl.univLast && (mode === 'univ' || mode === 'reps' || mode === 'alt' || mode === 'seq')) {
    pl.univLast = now; pl.univ ??= new UniversalCounter();
    const k = pl.univ.push(c.mv(), now / 1000);
    if (mode === 'univ') for (; pl.univN < k; pl.univN++) { countRep(pl, new Set(), pl.univT ? (now - pl.univT) / 1000 : 0, null); pl.univT = now; }
    pl.univN = k;
  }
  if (ex.custom) { pl.mvBuf.push({ t: now, v: c.mv() }); while (pl.mvBuf.length && now - pl.mvBuf[0].t > 12000) pl.mvBuf.shift(); }
  if (mode === 'form') return analyseForm(pl, ex, now, run, vw, vh);
  if (mode === 'univ') { pl.p = pl.univ ? clamp(pl.univ.u ?? 0, 0, 1) : 0; return; }
  if (mode === 'match') return analyseMatch(pl, c, now, dt, run);
  if (mode === 'hold') return analyseHold(pl, c, ex, dt, run);
  if (mode === 'seq') return analyseSeq(pl, c, ex, now, run);
  let gate = ex.gate?.(c);
  if (!gate) pl.gateOkT = now; else if (pl.gateOkT && now - pl.gateOkT < ENG.latch) gate = null;
  if (gate) { pl.p = 0; if (DEBUG && pl.i === 0) dbg.log.push([+(now / 1000).toFixed(3), null, 0, 0, +c.ratio.toFixed(2)]); if (run) cue(gate, 'info', 900, pl); return; }
  if (mode === 'alt') return analyseAlt(pl, c, ex, now, run);
  analyseReps(pl, c, ex, now, run);
}
const TRIP = { squat: [24, 26, 28], pushup: [12, 14, 16], situp: [12, 24, 26], pullup: [12, 14, 16], curl: [12, 14, 16], press: [12, 14, 16], jacks: [24, 12, 16] };
const TRI = { 25: [23, 25, 27], 26: [24, 26, 28], 23: [11, 23, 25], 24: [12, 24, 26], 11: [23, 11, 15], 12: [24, 12, 16] };
function addLabels(pl, c, ex) {
  if (!$('tAngles').checked) return;
  if (ex.labels) ex.labels.forEach(i => { if (TRI[i] && c.vis(i) > .5) pl.labels.push([i, c.A(...TRI[i])]); });
  else if (ex.label) { const S = SIDE[c.best], j = ex.label(S); pl.labels.push([j, ex.mode === 'hold' ? ex.value(c) : ex.metric(c)]); }
}
function runChecks(pl, c, ex, p, run, R) {
  for (const ch of ex.checks || []) {
    if (p < (ch.from ?? 0)) { pl.bad[ch.id] = 0; continue; }
    if (ch.bad(c)) {
      pl.bad[ch.id] = (pl.bad[ch.id] || 0) + 1;
      if (pl.bad[ch.id] >= 4) { ch.hl.forEach(i => pl.hl.add(i)); if (run) { R?.faults.add(ch.id); coach(pl, ch.msg); } }
    } else pl.bad[ch.id] = 0;
  }
}
function snap(pl) { const n = pl.sm.n, a = new Float32Array(66); for (let i = 0; i < 33; i++) { a[2 * i] = n[i].x; a[2 * i + 1] = n[i].y; } return { a, bad: [...pl.hl] }; }

function stepMachine(pl, R, v, th, ex, c, now, run) {
  const dir = Math.sign(ex.peak - ex.rest);
  const p = (v - th.rest) / (th.peak - th.rest); R.p = p;
  if (!run) return;
  if (c.visible < ENG.minVis) return;               // articulations clés mal vues : on ne décide rien sur cette image
  R.up = p > ENG.pIn ? (R.up || 0) + 1 : 0;         // confirmation sur plusieurs images consécutives
  R.dn = p < ENG.pOut ? (R.dn || 0) + 1 : 0;
  if (R.phase === 'rest') {
    if (p < ENG.pOut) { R.tLeave = now; if (R.restExt == null || dir * v < dir * R.restExt) R.restExt = v; }
    if (R.up >= ENG.confirm) Object.assign(R, { sx: null, tPeakLast: 0, tp: [[R.tLeave || now, R.restExt ?? v]], ratioSum: 0, ratioN: 0, phase: 'move', t0: R.tLeave || now, max: p, tPeak: 0, hold: 0, lastT: now, faults: new Set(), frames: [], vRest: R.restExt ?? th.rest, vPeak: v, full: false });
  } else {
    R.max = Math.max(R.max, p);
    if (dir * v > dir * R.vPeak) R.vPeak = v;
    if (ex.side && c.both) { const lr = c.each(sd => ex.side(c, sd)); R.sx ??= lr.slice(); lr.forEach((x, k) => { if (dir * x > dir * R.sx[k]) R.sx[k] = x; }); }
    if (ex.fullCheck && p >= .7 && ex.fullCheck(c)) R.full = true;
    if (p >= .9) { R.tPeak ||= now; R.tPeakLast = now; R.hold += (now - R.lastT) / 1000; }
    R.lastT = now;
    (R.tp ??= []).push([now, v]); R.ratioSum = (R.ratioSum || 0) + c.ratio; R.ratioN = (R.ratioN || 0) + 1;
    if (R.frames.length < 240) R.frames.push(snap(pl));
    if (R.dn >= ENG.confirm) finishRep(pl, R, ex, now);
    else if (now - R.t0 > 10000) { R.phase = 'rest'; R.restExt = null; }
  }
}
function finishRep(pl, R, ex, now) {
  const dur = (now - R.t0) / 1000;
  R.phase = 'rest'; R.tLeave = now; const vRest = R.vRest, vPeak = R.vPeak; R.restExt = null;
  if (R.max >= .6) addCalSample(pl, ex, vRest, vPeak);
  const reached = R.max >= .9 && (!ex.fullCheck || R.full);
  if (!reached && R.max < ENG.partialMin) return;   // simple agitation, pas une tentative de répétition
  pl.partStreak = reached ? 0 : pl.partStreak + 1;
  // 3 partielles d'affilée avec une calibration enregistrée : elle ne correspond plus (autre personne, autre cadrage) → on la refait
  if (pl.partStreak >= 3 && pl.cal[curExId()]?.done) { delete pl.cal[curExId()]; pl.partStreak = 0; if (pl.i === 0) saveCal(); cue('Calibration refaite sur tes prochaines répétitions', 'info', 1800, pl); renderCalInfo(); }
  if (!reached) {
    pl.S.partial++; pl.S.list.push('p');
    pl.replays.push({ frames: R.frames, faults: ['partial'], partial: true, ex: curExId(), dur });
    coach(pl, ex.partial); beep(300, .15); renderStats(); return;
  }
  if (dur < ex.minDur) R.faults.add('tempo');
  if (ex.minHold && R.hold < ex.minHold) R.faults.add('hold');
  repMetrics(pl, R, ex, now, vRest, vPeak);
  let shapeMsg = '';
  if (ex.custom) {   // exercice appris : ressemblance de la répétition au modèle (DTW sur tout le corps)
    const mv = pl.mvBuf.filter(f => f.t >= R.t0 - 150).map(f => f.v);
    if (mv.length >= 6) { const r = compare(ex.custom, mv); pl.S.shape.push(r.score); pl.lastShape = r;
      if (r.score < ENG.shapeMin) { R.faults.add('shape'); shapeMsg = `Écart sur : ${DIM_NAMES[r.worst]}`; } }
  }
  countRep(pl, R.faults, dur, R.frames);
  if (shapeMsg) coach(pl, shapeMsg); else
  if (R.faults.has('tempo')) coach(pl, 'Ralentis : contrôle le mouvement');
  else if (R.faults.has('hold')) coach(pl, 'Marque une pause en haut');
}
/* Vitesse de la phase concentrique (°/s) et perte de vitesse depuis le début de la série :
   au-delà de 25 à 40 %, la série approche de l'échec (principe de l'entraînement basé sur la vitesse). */
/* instant (interpolé entre deux images) où la progression franchit le niveau lvl, en montant ou en descendant */
function crossT(tp, lvl, up, from, to) {
  for (let i = Math.max(1, from); i <= to && i < tp.length; i++) {
    const [t0, p0] = tp[i - 1], [t1, p1] = tp[i];
    if (up ? (p0 < lvl && p1 >= lvl) : (p0 > lvl && p1 <= lvl)) return t0 + (t1 - t0) * (lvl - p0) / ((p1 - p0) || 1);
  }
  return null;
}
function repMetrics(pl, R, ex, now, vRest, vPeak) {
  // progression propre à cette répétition (0 = son départ, 1 = son point extrême) : indépendante des seuils et de la calibration
  const span = (vPeak - vRest) || 1, tp = (R.tp || []).map(([t, v]) => [t, (v - vRest) / span]);
  const iPk = tp.findIndex(x => x[1] >= .9), iLast = tp.length - 1 - [...tp].reverse().findIndex(x => x[1] >= .9);
  if (ex.conc && iPk > 0) {
    // durée de la poussée entre 20 % et 80 % de l'amplitude : moins sensible au nombre d'images par seconde
    const a = ex.conc === 'out' ? crossT(tp, .2, true, 1, iPk) : crossT(tp, .8, false, iLast + 1, tp.length - 1);
    const b = ex.conc === 'out' ? crossT(tp, .8, true, 1, iPk) : crossT(tp, .2, false, iLast + 1, tp.length - 1);
    if (a != null && b != null && b > a) {
      const vel = .6 * Math.abs(vPeak - vRest) / Math.max(.08, (b - a) / 1000);
      pl.S.vel.push(+vel.toFixed(1)); pl.blockVel.push(vel);
    }
    const V = pl.blockVel, n = V.length;
    const ref = n >= 4 ? (V[0] + V[1]) / 2 : null;
    pl.velLoss = ref ? Math.max(0, 1 - (V[n - 1] + V[n - 2]) / 2 / ref) : 0;
    const advise = ex.vbt && n >= 5;   // conseils seulement en renforcement, après assez de répétitions
    if (advise && pl.velLoss >= ENG.velStop && pl.velWarned < 2) { pl.velWarned = 2; coach(pl, `Vitesse −${Math.round(pl.velLoss * 100)} % : tu peux arrêter la série`, 'info'); }
    else if (advise && pl.velLoss >= ENG.velWarn && pl.velWarned < 1) { pl.velWarned = 1; coach(pl, 'Tu ralentis : encore une ou deux répétitions', 'info'); }
  }
  // asymétrie : seulement caméra bien de face (de biais, la perspective crée de faux écarts)
  if (ex.side && R.sx && R.ratioN && R.ratioSum / R.ratioN > ENG.asymFront) { const dir = Math.sign(ex.peak - ex.rest); pl.S.asym.push(+(dir * (R.sx[0] - R.sx[1])).toFixed(1)); }   // > 0 : côté gauche plus fléchi
}
function countRep(pl, faults, dur, frames) {
  const S = pl.S, clean = faults.size === 0;
  pl.lastRepT = lastNow;
  S.reps++; if (clean) S.good++; if (dur) S.durs.push(dur);
  faults.forEach(f => S.faults[f] = (S.faults[f] || 0) + 1);
  S.list.push(clean ? 'g' : 'f');
  if (frames?.length) pl.replays.push({ frames, faults: [...faults], partial: false, ex: curExId(), dur });
  if (pl.replays.length > 40) pl.replays.shift();
  flash(clean);
  if (clean && !st.duel) cue('Propre ✓', 'ok', 600);
  beep(clean ? 880 : 520);
  if (!st.duel) say(String(st.block?.kind === 'reps' ? pl.blockReps : S.reps), true);
  if (DEBUG) dbg.reps.push({ t: dur, clean, faults: [...faults] });
  renderStats(); checkBlock(pl);
}
function updateLeanBase(pl, c, atRest) {
  if (!atRest || c.horizontal()) return;
  const l = c.lean(); pl.leanBase = pl.leanBase == null ? l : pl.leanBase * .96 + l * .04;
}
function analyseReps(pl, c, ex, now, run) {
  const th = thresholds(pl, ex), v = ex.metric(c);
  updateLeanBase(pl, c, pl.rep.phase === 'rest' && pl.rep.p < .12);
  stepMachine(pl, pl.rep, v, th, ex, c, now, run);
  if (run && c.visible >= ENG.minVis) checkRestDrift(pl, ex, v, th, now);
  pl.p = pl.rep.p;
  runChecks(pl, c, ex, pl.rep.phase === 'rest' ? Math.min(pl.p, .2) : pl.p, run, pl.rep);
  addLabels(pl, c, ex);
  if (DEBUG && pl.i === 0) dbg.log.push([+(now / 1000).toFixed(3), +v.toFixed(1), +pl.p.toFixed(2), pl.rep.phase === 'move' ? 1 : 0, +c.ratio.toFixed(2), +c.A3(...TRIP[curExId()] || [11, 13, 15]).toFixed(1), +c.A2(...TRIP[curExId()] || [11, 13, 15]).toFixed(1), +c.visible.toFixed(2)]);
}
/* Enchaînement : suivi de la forme (décodage en direct), annonces et bilan */
function analyseForm(pl, ex, now, run, vw, vh) {
  if (!run || pl.formEnd) { if (!run) pl.p = 0; return; }
  pl.ft ??= new FormTracker(ex.form);
  const v = formFeatures(pl.sm.n, pl.sm.w, vw, vh, pl.yaw0); if (pl.yaw0 == null) { pl.yaw0 = v.yaw; v[43] = 0; }
  for (const e of pl.ft.push(v, formWeights(pl.sm.n), now)) formEvent(pl, ex.form, e);
  pl.p = pl.ft.pos / Math.max(1, pl.ft.M - 1);
}
function formEvent(pl, F, e) {
  const S = F.segs, nm = k => S[k]?.name || '';
  if (e.type === 'enter') { cue(nm(e.k) + (S[e.k + 1] ? ` · ensuite : ${nm(e.k + 1)}` : ' · dernier mouvement'), 'info', 3000); say(nm(e.k), true); }
  else if (e.type === 'done') { if (e.score >= 70) { flash(true); beep(880, .07, .08); } else if (e.score >= 35 && e.part) coach(pl, `${nm(e.k)} : attention ${e.part}`); }
  else if (e.type === 'unexpected' && e.expected < S.length) coach(pl, `Attendu : ${nm(e.expected)}`);
  else if (e.type === 'end' && !pl.formEnd) { pl.formEnd = true; setTimeout(() => { if (st.phase === 'run') finishSession(null); }, 600); }
}
const tempoWord = t => t < .75 ? 'plus rapide que le modèle' : t > 1.35 ? 'plus lent que le modèle' : 'proche du modèle';
function formHtml(pl, F) {
  const R = pl.formRep; if (!R) return '<p>Aucun mouvement reconnu.</p>';
  let h = `<p>Note <b>${R.score}</b>/100 · fluidité <b>${R.fluid}</b>/100 · ${R.complete}/${F.segs.length} mouvements · rythme ×${R.tempo} (${tempoWord(R.tempo)})</p>`;
  h += `<table><tr><td class="small">Mouvement</td><td class="small">note</td><td class="small">rythme</td><td class="small">fluidité</td><td class="small">à travailler</td></tr>${R.rows.map(r => r.score == null
    ? `<tr><td>${esc(r.name)}</td><td colspan="4" class="small">non fait</td></tr>`
    : `<tr><td>${esc(r.name)}</td><td><b>${r.score}</b></td><td>×${r.tempo}</td><td>${r.fluid}</td><td class="small">${r.score < 85 ? esc(r.part) : '✓'}</td></tr>`).join('')}</table>`;
  h += R.issues.length ? R.issues.map(i => `<p class="small">⚠ ${esc(issueText(F, i))}</p>`).join('') : (R.complete === F.segs.length ? '<p class="small">Ordre respecté ✓</p>' : '');
  return h;
}
function analyseAlt(pl, c, ex, now, run) {
  const th = thresholds(pl, ex), vals = ex.metricLR(c), ids = [SIDE.l.k, SIDE.r.k];
  vals.forEach((v, k) => { if (c.vis(ids[k]) > .4) stepMachine(pl, pl.alt[k], v, th, ex, c, now, run); });
  pl.p = Math.max(pl.alt[0].p, pl.alt[1].p);
  const R = pl.alt[0].phase === 'move' ? pl.alt[0] : pl.alt[1];
  runChecks(pl, c, ex, 1, run, R);
  if ($('tAngles').checked) ex.labels.forEach((j, k) => pl.labels.push([j, vals[k]]));
  if (DEBUG && pl.i === 0) dbg.log.push([+(now / 1000).toFixed(3), +vals[0].toFixed(1), +vals[1].toFixed(1)]);
}
function analyseSeq(pl, c, ex, now, run) {
  const Qs = pl.seq, stg = ex.stages;
  pl.p = Qs.s / stg.length;
  if (!run) return;
  if (Qs.s > 0 && Qs.frames.length < 300) Qs.frames.push(snap(pl));
  if (Qs.s === 0) { if (stg[0].test(c)) { Qs.s = 1; } return; }
  if (Qs.s === 1) { if (stg[0].test(c)) { Qs.upT = now; Qs.frames = []; } if (stg[1].test(c)) { Qs.s = 2; Qs.t0 = Qs.upT || now; Qs.jump = false; Qs.faults = new Set(); } return; }
  if (Qs.s === 2) { if (stg[2].test(c)) { Qs.s = 3; Qs.standT = now; } return; }
  if (Qs.s === 3) {
    const jumped = ex.extra.test(c);
    if (jumped || now - Qs.standT > 1100 || stg[1].test(c)) {
      if (!jumped) { Qs.faults.add(ex.extra.id); coach(pl, ex.extra.msg); }
      const dur = (now - Qs.t0) / 1000;
      if (dur < ex.minDur) Qs.faults.add('tempo');
      countRep(pl, Qs.faults, dur, Qs.frames);
      Qs.s = stg[1].test(c) ? 2 : 1; Qs.t0 = now; Qs.upT = now; Qs.frames = []; Qs.faults = new Set();
    }
  }
}
function analyseHold(pl, c, ex, dt, run) {
  const target = st.block?.kind === 'hold' ? st.block.target : settings().hold;
  pl.p = clamp(pl.blockHold / target, 0, 1);
  if (!ex.inPos(c)) { if (run) cue(ex.gateMsg, 'info', 900, pl); return; }
  addLabels(pl, c, ex);
  runChecks(pl, c, ex, 1, run, null);
  if (!run) return;
  pl.S.hold += dt; if (pl.hl.size === 0) pl.S.clean += dt;
  const sec = Math.floor(pl.blockHold);
  if (!st.duel && sec !== Math.floor(pl.blockHold - dt) && sec > 0 && sec % 10 === 0) say(sec + ' secondes', true);
  checkBlock(pl);
}
function poseVector(w) { return MATCH_ANGLES.map(([a, b, c]) => ang(w[a], w[b], w[c])); }
function analyseMatch(pl, c, now, dt, run) {
  if (!poses.length) { pl.p = 0; if (run) cue('Capture d’abord une pose de référence', 'info', 1200); return; }
  const ref = poses[pl.poseIdx % poses.length], cur = poseVector(c.w);
  let sc = 0;
  cur.forEach((v, i) => { const d = Math.abs(v - ref.v[i]); sc += clamp(1 - d / 45, 0, 1); if (d > 25) pl.hl.add(MATCH_HL[i]); });
  sc /= cur.length; pl.p = sc; pl.match = { sc, ref };
  if (!run) return;
  if (sc >= .85) {
    pl.poseHold += dt;
    if (pl.poseHold >= .8) { pl.poseHold = 0; beep(990); pl.poseIdx++;
      if (pl.poseIdx >= poses.length) { pl.poseIdx = 0; countRep(pl, new Set(), 0, []); }
      renderThumbs(); }
  } else pl.poseHold = Math.max(0, pl.poseHold - dt);
}

/* ============ blocs : séries, défi, circuits ============ */
function blockFor(stepOrNull) {
  const ex = exDef(), s = settings();
  if (st.mode === 'challenge') return { kind: 'time', secs: 60, label: 'Défi 60 s' };
  if (st.mode === 'circuit') {
    const step = stepOrNull;
    if (step.secs) return ex.mode === 'hold' ? { kind: 'hold', target: step.secs } : { kind: 'time', secs: step.secs };
    return { kind: 'reps', target: step.reps };
  }
  if (ex.mode === 'hold') return { kind: 'hold', target: s.hold };
  return { kind: 'reps', target: s.reps };
}
function beginBlock() {
  const step = st.mode === 'circuit' ? st.circuit.steps[st.stepIdx] : null;
  st.block = blockFor(step);
  active().forEach(p => { p.mark(); p.resetRep(); });
  if (st.block.kind === 'time') { st.block.end = performance.now() + st.block.secs * 1000; }
  st.blockT0 = lastNow;   // temps de la caméra ou de la vidéo : un défi filmé puis analysé garde le bon chrono
  st.phase = 'run'; st.paused = false; renderHUD(); updateButtons();
}
function checkBlock(pl) {
  const b = st.block; if (!b || st.phase !== 'run') return;
  if (b.kind === 'reps' && (st.circuit?.chal && st.mode === 'circuit' ? pl.blockGood : pl.blockReps) >= b.target) endBlock(pl);
  if (b.kind === 'hold' && pl.blockHold >= b.target) endBlock(pl);
}
setInterval(() => {
  const b = st.block;
  if (st.phase === 'run' && !st.paused && b?.kind === 'time') {
    const left = Math.ceil((b.end - performance.now()) / 1000);
    $('timer').hidden = false; $('timer').textContent = Math.max(0, left) + ' s';
    if (left <= 3 && left > 0 && left !== b.lastBeep) { b.lastBeep = left; beep(700, .06); }
    if (left <= 0) endBlock(null);
  } else if (isChal() && (st.phase === 'run' || st.phase === 'rest' || st.phase === 'between')) {
    // défi : chrono de travail (sans les récupérations imposées) et écart avec la référence
    const t = workNow(), d = chalDelta();
    $('timer').hidden = false; $('timer').innerHTML = fmtT(t) + (d == null ? '' : ` <small class="${d <= 0 ? 'ahead' : 'behind'}">${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(0)} s</small>`);
  } else if (st.phase !== 'rest') $('timer').hidden = true;
}, 200);
/* ============ défis ============ */
const isChal = () => st.mode === 'circuit' && !!st.circuit?.chal;
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const prevSplit = () => st.splits?.length ? st.splits[st.splits.length - 1] : 0;
function workNow() { const run = st.phase === 'run' && st.blockT0 ? ((st.paused ? st.pauseT : lastNow) - st.blockT0) / 1000 : 0; return prevSplit() + run; }
/* écart (s) avec la référence au même point du défi : négatif = en avance */
function chalDelta() {
  const R = st.circuit?.rec; if (!R?.sp?.length || st.phase !== 'run') return null;
  const k = st.stepIdx, step = st.circuit.steps[k], a = k ? R.sp[k - 1] : 0, b = R.sp[k]; if (b == null) return null;
  const done = step.reps ? Math.min(players[0].blockGood, step.reps) / step.reps : Math.min(players[0].blockHold, step.secs) / step.secs;
  return workNow() - (a + (b - a) * done);
}
const chalRef = c => c.rec ? `${fmtT(c.rec.t)} par ${c.rec.who}` : 'pas encore de temps de référence';
function chalStepText(st1) { return `${EX[st1.ex]?.name || st1.ex} ${st1.reps ? '×' + st1.reps : st1.secs + ' s'}`; }
/* lien partageable : tout le défi (et le temps à battre) tient dans l'adresse */
const b64e = str => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = str => new TextDecoder().decode(Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
function chalId(c) { let h = 2166136261; for (const ch of JSON.stringify([c.name, c.by, c.steps.map(x => [x.ex, x.reps || 0, x.secs || 0, x.rest || 0])])) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return 'c' + (h >>> 0).toString(36); }
function chalEncode(c) { return b64e(JSON.stringify({ v: 1, n: c.name, b: c.by, s: c.steps.map(x => [x.ex, x.reps || 0, x.secs || 0, x.rest || 0]), r: c.rec ? [c.rec.who, c.rec.t, c.rec.sp, c.rec.nr || 0] : null })); }
function chalDecode(str) {
  const o = JSON.parse(b64d(str)); if (o.v !== 1 || !Array.isArray(o.s) || !o.s.length || o.s.length > 30) throw new Error('défi illisible');
  const steps = o.s.filter(x => EX[x[0]] && !EX[x[0]].mode?.match(/auto|match|form|univ/)).map(([ex, reps, secs, rest]) => ({ ex, ...(reps ? { reps: clamp(+reps, 1, 1000) } : { secs: clamp(+secs, 5, 3600) }), rest: clamp(+rest || 0, 0, 600) }));
  const c = { chal: true, name: String(o.n || 'Défi').slice(0, 40), by: String(o.b || '').slice(0, 30), steps };
  if (Array.isArray(o.r) && +o.r[1] > 0) c.rec = { who: String(o.r[0] || '').slice(0, 30), t: +o.r[1], sp: (o.r[2] || []).map(Number).slice(0, steps.length), nr: +o.r[3] || 0 };
  c.id = chalId(c); return c;
}
const chalLink = c => `${location.origin}${location.pathname}?defi=${chalEncode(c)}`;
async function shareLink(url, text) {
  if (isMobile && navigator.share) { try { await navigator.share({ title: 'Stancio', text, url }); return; } catch {} }
  try { await navigator.clipboard.writeText(url); cue('Lien copié', 'ok', 1400); } catch { prompt('Copie ce lien :', url); }
}
let myChals = store.get('challenges', []);
CHALLENGES.forEach(c => c.id = chalId(c));   // même identifiant que le défi reçu par lien
const allChals = () => [...myChals, ...CHALLENGES.filter(c => !myChals.some(m => m.id === c.id))];
function saveChal(c) { myChals = myChals.filter(x => x.id !== c.id); myChals.unshift(c); myChals = myChals.slice(0, 30); store.set('challenges', myChals); }
/* éditeur de défi */
function openChalEditor(base) {
  const exOpts = CATEGORIES.flatMap(([, ids]) => ids).filter(id => !EX[id].mode || ['alt', 'seq', 'hold'].includes(EX[id].mode));
  let steps = base ? base.steps.map(x => ({ ...x })) : [{ ex: 'pushup', reps: 30, rest: 60 }, { ex: 'squat', reps: 30, rest: 60 }];
  const render = () => {
    const views = new Set(steps.map(x => EX[x.ex].view).filter(v => v === 'side' || v === 'front'));
    $('chalSteps').innerHTML = steps.map((x, k) => `<div class="chalrow"><select data-k="${k}" class="cx">${exOpts.map(id => `<option value="${id}" ${id === x.ex ? 'selected' : ''}>${esc(EX[id].name)}</option>`).join('')}</select>
      <input type="number" class="cn" data-k="${k}" min="1" value="${x.reps || x.secs}" title="${EX[x.ex].mode === 'hold' ? 'secondes' : 'répétitions'}"><span class="small">${EX[x.ex].mode === 'hold' ? 's' : 'reps'}</span>
      <input type="number" class="cr" data-k="${k}" min="0" step="5" value="${x.rest || 0}" title="récupération (s)"><span class="small">s récup</span><button class="btn ghost cd" data-k="${k}" title="Retirer">×</button></div>`).join('');
    $('chalWarn').textContent = views.size > 1 ? `Attention : ${steps.filter(x => EX[x.ex].view === 'front').map(x => EX[x.ex].name).join(', ')} se filme de face, le reste de profil. Un défi équitable se fait sous un seul angle.` : '';
    $('chalTotal').textContent = `${steps.length} étapes · ${steps.filter(x => x.reps).reduce((t, x) => t + x.reps, 0)} répétitions`;
  };
  openModal(`<h3>${base ? 'Modifier le défi' : 'Créer un défi'}</h3><p class="small">Pour le temps : le chrono tourne jusqu'à la dernière répétition. Seules les répétitions propres comptent. Les récupérations sont imposées et ne comptent pas dans le temps.</p>
    <div class="grid2"><label class="f">Nom du défi<input id="chalName" maxlength="40" value="${esc(base?.name || '')}" placeholder="Ex. Warrior 300"></label><label class="f">Créé par<input id="chalBy" maxlength="30" value="${esc(base?.by || store.get('name0', ''))}" placeholder="Ton nom ou pseudo"></label></div>
    <div id="chalSteps" class="chalsteps"></div><p class="small" id="chalTotal"></p><p class="small warn" id="chalWarn"></p>
    <div class="grid2"><button class="btn" id="chalAdd">+ Étape</button><button class="btn pri" id="chalSave">Enregistrer</button></div><div class="grid2" style="margin-top:8px"><button class="btn" data-close>Annuler</button></div>`);
  render();
  $('chalSteps').onchange = e => { const k = +e.target.dataset.k; if (e.target.classList.contains('cx')) { const ex = e.target.value; steps[k] = EX[ex].mode === 'hold' ? { ex, secs: 60, rest: steps[k].rest } : { ex, reps: steps[k].reps || 20, rest: steps[k].rest }; } else if (e.target.classList.contains('cn')) { const v = clamp(Math.round(+e.target.value || 1), 1, 1000); if (steps[k].secs) steps[k].secs = v; else steps[k].reps = v; } else if (e.target.classList.contains('cr')) steps[k].rest = clamp(Math.round(+e.target.value || 0), 0, 600); render(); };
  $('chalSteps').onclick = e => { if (e.target.classList.contains('cd') && steps.length > 1) { steps.splice(+e.target.dataset.k, 1); render(); } };
  $('chalAdd').onclick = () => { if (steps.length < 30) { steps.push({ ex: 'burpees', reps: 20, rest: 60 }); render(); } };
  $('chalSave').onclick = () => {
    const c = { chal: true, name: $('chalName').value.trim() || 'Mon défi', by: $('chalBy').value.trim() || 'Anonyme', steps: steps.map(x => ({ ...x })) };
    if ($('chalBy').value.trim()) store.set('name0', $('chalBy').value.trim());
    c.id = chalId(c); saveChal(c); st.circuit = c; closeModal(); renderCircuits(); updateButtons();
    openModal(`<h3>« ${esc(c.name)} » est prêt</h3><p>${c.steps.map(chalStepText).join(' · ')}</p><p class="small">Fais-le une première fois pour fixer le temps à battre : à la fin, tu pourras partager le lien avec ton temps. Ta communauté verra ton chrono en direct pendant son essai.</p><div class="grid2"><button class="btn pri" data-close>OK</button><button class="btn" id="chalShareNow">Partager sans temps</button></div>`);
    $('chalShareNow').onclick = () => shareLink(chalLink(c), `Défi « ${c.name} » sur Stancio`);
  };
}
/* bilan d'un défi : temps, répétitions refusées, comparaison étape par étape, classement local, partage */
function chalResultHtml(pl) {
  const c = st.circuit, sp = st.splits, done = sp.length === c.steps.length, R = c.rec, t = done ? sp[sp.length - 1] : null;
  const refused = pl.steps.reduce((a, x) => a + Math.max(0, x.reps - x.good), 0) + pl.S.partial;
  let h = done ? `<p style="font-size:1.3em">Temps : <b>${fmtT(t)}</b> · ${refused} répétition${refused > 1 ? 's' : ''} refusée${refused > 1 ? 's' : ''}</p>` : `<p>Arrêté à l'étape ${sp.length + 1}/${c.steps.length} (${fmtT(workNow())} de travail).</p>`;
  if (done && R) { const d = Math.round(t - R.t); h += `<p><b>${d < 0 ? `Tu bats ${esc(R.who)} de ${-d} s !` : d === 0 ? `Égalité parfaite avec ${esc(R.who)}` : `${esc(R.who)} garde ${d} s d'avance`}</b></p>`; }
  const seg = (a, k) => a[k] - (k ? a[k - 1] : 0);
  h += `<table><tr><td class="small">Étape</td><td class="small">toi</td>${R?.sp?.length ? `<td class="small">${esc(R.who)}</td>` : ''}<td class="small">refusées</td></tr>${c.steps.map((x, k) => `<tr><td>${k + 1}. ${esc(chalStepText(x))}</td><td>${sp[k] != null ? fmtT(seg(sp, k)) : '—'}</td>${R?.sp?.length ? `<td>${R.sp[k] != null ? fmtT(seg(R.sp, k)) : '—'}</td>` : ''}<td>${pl.steps[k] ? Math.max(0, pl.steps[k].reps - pl.steps[k].good) : '—'}</td></tr>`).join('')}</table>`;
  if (done) {
    const name = store.get('name0', '') || 'Moi', board = store.get('chalBoard', {});
    const list = (board[c.id] ||= []); list.push({ who: name, t, nr: refused, d: Date.now() }); list.sort((a, b) => a.t - b.t); board[c.id] = list.slice(0, 10); store.set('chalBoard', board);
    st.lastChal = { who: name, t, sp: sp.slice(), nr: refused };
    if (!c.rec) { c.rec = { ...st.lastChal }; saveChal(c); }   // premier passage du créateur : son temps devient la référence
    h += `<p class="small">Tes meilleurs temps sur ce défi : ${board[c.id].slice(0, 5).map(e => fmtT(e.t)).join(' · ')}</p>
      <label class="f" style="margin:8px 0">Ton nom pour le partage<input id="chalMe" maxlength="30" value="${esc(store.get('name0', ''))}" placeholder="Pseudo"></label>
      <div class="grid2"><button class="btn pri" id="chalShareMe">Défier avec mon temps</button><button class="btn" id="chalShareOrig">Partager le défi</button></div>`;
  }
  return h;
}
function bindChalResult() {
  if (!$('chalShareMe')) return;
  const c = st.circuit;
  $('chalShareMe').onclick = () => { const me = $('chalMe').value.trim() || 'Moi'; store.set('name0', me); const mine = { ...c, rec: { ...st.lastChal, who: me } }; shareLink(chalLink(mine), `J'ai fait « ${c.name} » en ${fmtT(st.lastChal.t)} sur Stancio. Tu fais mieux ?`); };
  $('chalShareOrig').onclick = () => shareLink(chalLink(c), `Défi « ${c.name} » par ${c.by} sur Stancio`);
}
/* ouverture d'un lien de défi */
function openChalFromUrl() {
  const q = Q.get('defi'); if (!q) return;
  let c; try { c = chalDecode(q); } catch { cue('Lien de défi illisible', 'info', 2500); return; }
  saveChal(c); setMode('circuit'); st.circuit = c; renderCircuits(); updateButtons();
  history.replaceState(null, '', location.pathname);
  openModal(`<h3>${esc(c.name)}</h3><p class="small">Défi créé par ${esc(c.by)}</p><p>${c.steps.map(chalStepText).join(' → ')}</p>
    <p>Temps à battre : <b>${chalRef(c)}</b></p><p class="small">Seules les répétitions propres comptent. Place ta caméra de profil, corps entier visible, puis active la caméra et lance le défi. Tu verras en direct ton avance ou ton retard.</p>
    <div class="grid2"><button class="btn pri" data-close>Relever le défi</button></div>`);
}
let restTimer = null;
function endBlock(winner) {
  const b = st.block; st.phase = 'between';
  beep(1200, .25);
  if (st.mode === 'circuit') {
    const step = st.circuit.steps[st.stepIdx];
    active().forEach(p => p.steps.push({ ex: step.ex, reps: p.blockReps, good: p.blockGood, hold: Math.round(p.blockHold), goal: step.reps ? step.reps + ' reps' : step.secs + ' s' }));
    if (isChal()) {
      const t = prevSplit() + (lastNow - st.blockT0) / 1000; st.splits.push(+t.toFixed(1)); st.blockT0 = 0;
      const R = st.circuit.rec, ref = R?.sp?.[st.stepIdx];
      if (ref != null && st.stepIdx < st.circuit.steps.length - 1) { const d = Math.round(t - ref); say(d <= 0 ? `${-d} secondes d'avance sur ${R.who}` : `${d} secondes de retard sur ${R.who}`, true); }
    }
    if (st.stepIdx < st.circuit.steps.length - 1) {
      st.stepIdx++; const next = st.circuit.steps[st.stepIdx];
      return restThen(st.circuit.chal ? (st.circuit.steps[st.stepIdx - 1].rest || 0) : st.circuit.rest, `Suivant : ${EX[next.ex].name} · ${next.reps ? next.reps + ' répétitions' : next.secs + ' s'}`, EX[next.ex].hint, () => { selectEx(next.ex, true); beginBlock(); }, next);
    }
    return finishSession(null);
  }
  if (st.mode === 'free' && !st.duel && st.set < settings().sets) {
    st.set++;
    say(`Série ${st.set - 1} terminée. Repos.`, true);
    return restThen(settings().rest, `Série suivante : ${st.set} / ${settings().sets}`, '', beginBlock);
  }
  finishSession(winner);
}
function restThen(secs, txt, hint, then, nextStep) {
  if (nextStep) say(`${txt.replace('·', ',')}. ${EX[nextStep.ex].hint}`, true);
  if (secs <= 0) { then(); return; }
  st.phase = 'rest'; let left = secs;
  $('restLbl').textContent = 'Récupération'; $('restNum').textContent = left; $('restTxt').innerHTML = esc(txt) + (hint ? `<br><span class="small">${esc(hint)}</span>` : ''); $('restOv').hidden = false;
  clearInterval(restTimer);
  const done = () => { clearInterval(restTimer); $('restOv').hidden = true; beep(1100, .2); say('C’est parti', true); then(); };
  $('skipRest').onclick = done;
  restTimer = setInterval(() => { left--; $('restNum').textContent = left; if (left <= 3 && left > 0) beep(660, .08); if (left <= 0) done(); }, 1000);
}

/* ============ démarrage, placement, fin ============ */
function canRun() { const ex = EX[st.ex]; if (st.duel && isChal()) return 'Les défis se font seul (chacun son essai, puis on compare)'; if (st.duel && ex.mode === 'form') return 'Les enchaînements se font seul'; if (st.duel && ex.mode === 'match') return 'Le mode Imiter se fait seul'; if (st.duel && ex.mode === 'auto') return 'Le mode Auto se fait seul'; if (st.mode === 'challenge' && ex.mode && ex.mode !== 'alt' && ex.mode !== 'seq') return 'Le défi se fait sur un exercice à répétitions'; return null; }
function start() {
  if (st.phase === 'run') {
    st.paused = !st.paused; const b = st.block;
    if (b?.kind === 'time') { if (st.paused) b.left = b.end - performance.now(); else b.end = performance.now() + b.left; }
    if (st.paused) st.pauseT = lastNow; else if (st.pauseT) { st.blockT0 += lastNow - st.pauseT; st.pauseT = 0; }
    cue(st.paused ? 'Pause' : 'Reprise', 'info', 900); updateButtons(); return;
  }
  if ((st.phase !== 'idle' && st.phase !== 'done') || st.learn) return;
  const err = canRun(); if (err) { cue(err, 'info'); return; }
  try { if ($('tVoice').checked) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch {}
  ac ??= new AudioContext();
  players.forEach(p => { p.resetSession(); p.rec?.reset(); p.buf = []; }); st.rec = []; st.splits = []; st.blockT0 = 0; st.pauseT = 0; st.set = 1; st.stepIdx = 0; if (st.ex === 'auto') st.autoEx = null;
  if (st.mode === 'circuit') { if (!st.circuit) { cue('Choisis un circuit', 'info'); return; } selectEx(st.circuit.steps[0].ex, true); }
  renderStats(); renderCalInfo();
  st.sessionStart = Date.now(); keepAwake();
  if ($('tGuide').checked) { st.phase = 'placing'; st.placeOkT = 0; $('place').hidden = false; say(exDef().hint); }
  else countdown();
  updateButtons();
}
function placementOf(pl) {
  const ex = exDef();
  if (!pl.sm) return { ok: false, msg: st.duel ? `${PNAME[pl.i]} : entre dans ta moitié de l’image` : 'Place-toi devant la caméra' };
  const n = pl.sm.n, ids = ex.full ? [0, 11, 12, 23, 24, 25, 26, 27, 28] : [0, 11, 12, 13, 14, 15, 16, 23, 24];
  const vis = ids.filter(i => (n[i].visibility ?? 1) > .5);
  const name = st.duel ? PNAME[pl.i] + ' : ' : '';
  if (vis.length < ids.length - 1) return { ok: false, msg: name + (ex.full ? 'recule, je dois voir tout ton corps' : 'recule, je dois voir ta tête, tes bras et ton bassin') };
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0; vis.forEach(i => { x0 = Math.min(x0, n[i].x); x1 = Math.max(x1, n[i].x); y0 = Math.min(y0, n[i].y); y1 = Math.max(y1, n[i].y); });
  if (y0 < .02 || y1 > .98) return { ok: false, msg: name + 'recule un peu' };
  if (x0 < .02 || x1 > .98) return { ok: false, msg: name + 'décale-toi vers le centre' };
  if (Math.max(y1 - y0, x1 - x0) < .3) return { ok: false, msg: name + 'approche-toi un peu' };
  const c = pl.ctx;
  if (c && ex.view === 'side' && c.view === 'front' && !c.horizontal()) return { ok: false, msg: name + 'tourne-toi de profil' };
  if (c && ex.view === 'front' && c.view === 'side') return { ok: false, msg: name + 'mets-toi face à la caméra' };
  return { ok: true, msg: name + 'parfait, ne bouge plus' };
}
let placeSaid = 0;
function placingTick(now) {
  const res = active().map(placementOf), ok = res.every(r => r.ok);
  const bad = res.find(r => !r.ok);
  $('place').className = 'place' + (ok ? ' ok' : '');
  const msg = ok ? 'Parfait, ne bouge plus' : bad.msg.charAt(0).toUpperCase() + bad.msg.slice(1);
  if ($('placeMsg').textContent !== msg) $('placeMsg').textContent = msg;
  $('placeHint').textContent = exDef().hint;
  if (!ok && now - placeSaid > 5000) { say(bad.msg); placeSaid = now; }
  if (ok) { st.placeOkT ||= now; if (now - st.placeOkT > 900) { $('place').hidden = true; countdown(); } } else st.placeOkT = 0;
}
function countdown() {
  st.phase = 'countdown'; $('place').hidden = true;
  let n = 3; $('cdNum').textContent = n; $('cdTxt').textContent = st.mode === 'challenge' ? 'Un maximum de répétitions propres en 60 secondes' : isChal() && st.stepIdx === 0 ? `${st.circuit.name} · temps à battre : ${chalRef(st.circuit)}` : exDef().hint; $('cdOv').hidden = false; beep(600);
  const t = setInterval(() => { n--; if (n <= 0) { clearInterval(t); $('cdOv').hidden = true; beep(1100, .2); beginBlock(); } else { $('cdNum').textContent = n; beep(600); } }, 1000);
}
function stopAll() {
  clearInterval(restTimer); $('restOv').hidden = true; $('cdOv').hidden = true; $('place').hidden = true; $('timer').hidden = true;
  st.phase = 'idle'; st.paused = false; st.block = null; releaseAwake(); updateButtons(); renderHUD();
}
function finishSession(winner) {
  const ex = exDef(), wasMode = st.mode, duel = st.duel;
  if (st.mode === 'circuit' && st.phase === 'run') active().forEach(p => { const step = st.circuit.steps[st.stepIdx]; p.steps.push({ ex: step.ex, reps: p.blockReps, good: p.blockGood, hold: Math.round(p.blockHold), goal: step.reps ? step.reps + ' reps' : step.secs + ' s', cut: true }); });
  stopAll(); st.phase = 'done'; updateButtons(); beep(1300, .35);
  const P = active();
  if (ex.mode === 'form' && !duel) { const pl = P[0]; pl.formRep = pl.ft ? formReport(ex.form, pl.ft.finish()) : null; pl.S.reps = pl.formRep?.complete || 0; pl.S.good = pl.formRep ? pl.formRep.rows.filter(r => r.score >= 70).length : 0; }
  // historique
  const h = store.get('history', []);
  P.forEach(p => { if (p.S.reps || p.S.hold > 3) h.unshift({ d: Date.now(), ex: wasMode === 'circuit' ? 'circuit:' + st.circuit.id : curExId(), reps: p.S.reps, good: p.S.good, partial: p.S.partial, hold: Math.round(p.S.hold), dur: Math.round((Date.now() - st.sessionStart) / 1000), mode: wasMode, duel, who: duel ? PNAME[p.i] : '' }); });
  store.set('history', h.slice(0, 300)); renderHist();
  // gagnant du duel
  if (duel && !winner) { const sc = P.map(p => wasMode === 'challenge' ? p.S.good : (ex.mode === 'hold' ? p.S.hold : p.S.reps)); winner = sc[0] === sc[1] ? null : P[sc[0] > sc[1] ? 0 : 1]; }
  let html = '';
  if (duel) {
    html += `<h3>${winner ? `Victoire de ${PNAME[winner.i].toLowerCase() === 'gauche' ? 'la gauche' : 'la droite'}` : 'Égalité'}</h3>`;
    html += `<div class="two">${P.map(p => `<div style="box-shadow:inset 0 0 0 2px ${COL[p.i]}"><span>${PNAME[p.i]}</span><b>${ex.mode === 'hold' && wasMode !== 'circuit' ? Math.round(p.S.hold) + ' s' : (wasMode === 'challenge' ? p.S.good : p.S.reps)}</b><span class="small">${wasMode === 'challenge' ? 'reps propres' : `${p.S.good} propres / ${p.S.reps}`}</span></div>`).join('')}</div>`;
    say(winner ? `Victoire ${winner.i === 0 ? 'à gauche' : 'à droite'} !` : 'Égalité !', true);
  } else {
    const p = P[0], S = p.S, form = S.reps ? Math.round(S.good / S.reps * 100) : 0;
    html += `<h3>${wasMode === 'challenge' ? 'Défi terminé' : wasMode === 'circuit' ? (st.circuit?.chal ? (st.splits.length === st.circuit.steps.length ? `${esc(st.circuit.name)} : terminé` : `${esc(st.circuit.name)} : interrompu`) : 'Circuit terminé') : 'Séance terminée'}</h3>`;
    html += wasMode === 'circuit' && st.circuit?.chal ? '' : ex.mode === 'form' ? formHtml(P[0], ex.form) : ex.mode === 'hold' && wasMode !== 'circuit' ? `<p>${Math.round(S.hold)} s de tenue, dont ${Math.round(S.clean)} s avec une posture propre.</p>` : `<p><b>${S.reps}</b> répétitions, <b>${S.good}</b> propres (${form} %), ${S.partial} partielles.</p>`;
    say(wasMode === 'challenge' ? `Temps écoulé. ${S.good} répétitions propres.` : 'Séance terminée. Bravo.', true);
  }
  if (wasMode === 'circuit' && st.circuit?.chal && !duel) html += chalResultHtml(P[0]);
  else if (wasMode === 'circuit') html += `<table><tr><td class="small">Étape</td><td class="small">propres / total</td></tr>${P[0].steps.map((s, k) => `<tr><td>${k + 1}. ${esc(EX[s.ex].name)}</td><td>${P.map(p => { const x = p.steps[k]; return EX[x.ex].mode === 'hold' ? `${x.hold} s` : `${x.good}/${x.reps}`; }).join(' · ')}</td></tr>`).join('')}</table>`;
  const ft = faultText(P[0]); if (!duel && ft) html += `<p class="small">${esc(ft)}</p>`;
  if (!duel) { const vt = P[0].S.vel, at = asymText(P[0]);
    if (vt.length >= 4) { const ref = (vt[0] + vt[1]) / 2, last = (vt[vt.length - 1] + vt[vt.length - 2]) / 2; html += `<p class="small">Vitesse de poussée : ${Math.round(ref)}°/s sur les 2 premières, ${Math.round(last)}°/s sur les 2 dernières (${ref > 0 ? '−' + Math.max(0, Math.round((1 - last / ref) * 100)) : 0} %).</p>`; }
    if (at) html += `<p class="small">${esc(at)}.</p>`;
    if (P[0].S.shape.length) { const sh = P[0].S.shape; html += `<p class="small">Ressemblance au modèle : ${Math.round(sh.reduce((a, b) => a + b, 0) / sh.length)} / 100 en moyenne (${sh.filter(x => x >= ENG.shapeMin).length}/${sh.length} répétitions fidèles).</p>`; }
    const uc = univCheck(P[0], ex); if (uc) html += `<p class="small">${esc(uc)}</p>`; }
  const recN = st.rec.length;
  if (recN > 20 && !duel) html += `<div class="recbox"><h4>Banc de test</h4><p class="small">${recN} images enregistrées (points du corps seulement, pas de vidéo).</p>
    <div class="grid2"><label class="f">Vrai nombre<input id="recGt" type="number" min="0" value="${P[0].S.reps + P[0].S.partial}"></label><label class="f">Défauts réels<input id="recNotes" maxlength="200" placeholder="ex. 3 avec le dos rond"></label></div>
    <button class="btn" id="recExp" style="margin-top:8px">Exporter le fichier</button></div>`;
  const rp = pickReplay(P[0]);
  if (rp) html += `<canvas class="replay" id="replayCv" width="640" height="480"></canvas><p class="small" id="replayTxt">${esc(rp.caption)}</p>`;
  if (wasMode === 'challenge') html += P.map(p => `<label class="f" style="margin:10px 0">Prénom ${duel ? `(${PNAME[p.i].toLowerCase()})` : 'pour le classement'}<input id="name${p.i}" maxlength="20" autocomplete="off" value="${esc(store.get('name' + p.i, ''))}"></label>`).join('') + `<div class="grid2"><button class="btn pri" id="saveScore">Enregistrer</button><button class="btn" data-close>Fermer</button></div>`;
  else html += `<div class="grid2" style="margin-top:12px"><button class="btn pri" data-close>OK</button><button class="btn" id="again">Recommencer</button></div>`;
  openModal(html); bindChalResult(); if ($('recExp')) $('recExp').onclick = () => exportRec({ ex: curExId(), mode: wasMode, gt: +$('recGt').value, notes: $('recNotes').value, engine: { reps: P[0].S.reps, good: P[0].S.good, partial: P[0].S.partial, faults: P[0].S.faults, univ: P[0].univN } });
  if (rp) playReplay($('replayCv'), rp);
  if (wasMode === 'challenge') $('saveScore').onclick = () => {
    const b = store.get('board', []);
    P.forEach(p => { const nm = $('name' + p.i).value.trim() || 'Anonyme'; store.set('name' + p.i, nm); b.push({ n: nm, ex: curExId(), s: p.S.good, r: p.S.reps, d: Date.now() }); });
    store.set('board', b); renderBoard(); closeModal();
  };
  else $('again').onclick = () => { closeModal(); st.phase = 'idle'; start(); };
}
/* 2e avis : le compteur universel ne connaît pas l'exercice ; un écart net signale un cadrage ou un seuil à vérifier */
function univCheck(pl, ex) {
  if (!pl.univ || ex.mode === 'univ' || ex.mode === 'hold' || ex.mode === 'match' || st.mode === 'circuit') return '';
  const moves = pl.S.reps + pl.S.partial, k = pl.univN;
  if (!moves && !k) return '';
  // en alterné (fentes, montées de genoux…), un cycle peut correspondre à un côté ou aux deux
  const gap = ex.mode === 'alt' ? Math.min(Math.abs(k - moves), Math.abs(2 * k - moves)) : Math.abs(k - moves);
  return gap >= Math.max(ENG.univGap, .2 * moves) ? `Compteur de contrôle : ${k} cycles détectés contre ${moves} mouvements comptés. Vérifie le cadrage (corps entier, bon angle).` : `Compteur de contrôle : ${k} cycles, cohérent ✓`;
}
function velText(pl) {
  const v = pl.blockVel; if (!v?.length) return '';
  return `Vitesse ${Math.round(v[v.length - 1])}°/s` + (v.length >= 4 ? ` (${pl.velLoss > .02 ? '−' + Math.round(pl.velLoss * 100) : '±0'} % depuis le début de la série)` : '');
}
function asymText(pl) {
  const a = pl.S.asym; if (a.length < 3) return '';
  const m = median(a), ex = exDef(); if (Math.abs(m) < ENG.asymMin) return '';
  if (a.filter(x => Math.sign(x) === Math.sign(m) && Math.abs(x) > ENG.asymMin / 2).length < .7 * a.length) return '';   // pas assez régulier
  return `Asymétrie : ${ex.limb === 'bras' ? 'bras' : ex.limb === 'hanche' ? 'hanche' : 'jambe'} ${m > 0 ? 'droit(e)' : 'gauche'} moins fléchi(e) d'environ ${Math.round(Math.abs(m))}°`;
}
function faultText(pl) { const e = Object.entries(pl.S.faults).sort((a, b) => b[1] - a[1]); return e.length ? 'À travailler : ' + e.map(([k, v]) => `${FAULT_LABEL[k] || k} ×${v}`).join(', ') : ''; }

/* ============ replay de la pire (ou meilleure) répétition ============ */
function pickReplay(pl) {
  const reps = pl.replays.filter(r => r.frames.length > 4);
  if (!reps.length) return null;
  const score = r => (r.partial ? 3 : 0) + r.faults.length;
  const worst = reps.reduce((a, b) => score(b) >= score(a) ? b : a);
  if (score(worst) > 0) return { ...worst, caption: `Ta répétition la moins propre (${EX[worst.ex].name}) : ${worst.faults.map(f => FAULT_LABEL[f] || f).join(', ')}. Rejouée au ralenti.` };
  const best = reps[reps.length - 1];
  return { ...best, caption: `Toutes tes répétitions sont propres. Voici la dernière (${EX[best.ex].name}), au ralenti.` };
}
let replayRAF = 0;
function playReplay(canvas, rp) {
  cancelAnimationFrame(replayRAF);
  const x = canvas.getContext('2d'), W = canvas.width, H = canvas.height, fr = rp.frames;
  let mnx = 1, mxx = 0, mny = 1, mxy = 0;
  fr.forEach(f => JOINTS.forEach(i => { const px = f.a[2 * i], py = f.a[2 * i + 1]; mnx = Math.min(mnx, px); mxx = Math.max(mxx, px); mny = Math.min(mny, py); mxy = Math.max(mxy, py); }));
  const vw = video.videoWidth || 4, vh = video.videoHeight || 3, sx = (mxx - mnx) * vw, sy = (mxy - mny) * vh;
  const sc = Math.min(W * .84 / (sx || 1), H * .84 / (sy || 1)), ox = W / 2 - ((mnx + mxx) / 2) * vw * sc, oy = H / 2 - ((mny + mxy) / 2) * vh * sc;
  const mir = $('tMirror').checked, cx = W / 2;
  const P = (f, i) => { let X = ox + f.a[2 * i] * vw * sc; if (mir) X = 2 * cx - X; return [X, oy + f.a[2 * i + 1] * vh * sc]; };
  const t0 = performance.now(), recFps = fr.length / Math.max(.3, rp.dur || fr.length / 20);
  const tick = () => {
    if (!canvas.isConnected) return;
    const k = Math.floor(((performance.now() - t0) / 1000) * recFps * .5) % (fr.length + 15), f = fr[Math.min(k, fr.length - 1)], bad = new Set(f.bad);
    x.fillStyle = '#0b0d10'; x.fillRect(0, 0, W, H); x.lineCap = 'round';
    for (const [a, b] of BONES) { x.strokeStyle = bad.has(a) || bad.has(b) ? '#ff4d5e' : '#ffffffd0'; x.lineWidth = 7; const [x1, y1] = P(f, a), [x2, y2] = P(f, b); x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); }
    for (const i of JOINTS) { const [X, Y] = P(f, i); x.fillStyle = bad.has(i) ? '#ff4d5e' : '#ff5c39'; x.beginPath(); x.arc(X, Y, i === 0 ? 10 : 6, 0, 6.283); x.fill(); }
    x.fillStyle = '#fff8'; x.font = '600 18px Barlow, sans-serif'; x.fillText('Ralenti ×0,5', 16, 30);
    replayRAF = requestAnimationFrame(tick);
  };
  tick();
}

/* ============ rendu ============ */
let dpr = 1;
function resize() { dpr = Math.min(2, devicePixelRatio || 1); cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr; draw(); }
new ResizeObserver(resize).observe($('stage'));
function draw() {
  const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return;
  const s = Math.min(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2, mir = $('tMirror').checked;
  const P = p => [ox + (mir ? 1 - p.x : p.x) * vw * s, oy + p.y * vh * s];
  const lw = Math.max(3, 4 * dpr);
  if (st.phase === 'placing') drawGuide(ox, oy, vw * s, vh * s);
  for (const pl of active()) {
    if (!pl.sm) continue;
    const n = pl.sm.n;
    if (pl.match && $('tGhost').checked) drawGhost(pl.match.ref.n, n, P, lw);
    const fx = exDef().form;
    if (fx && $('tGhost').checked && !st.learn) drawFormGhost(pl.ft && st.phase === 'run' && pl.ft.shown >= 0 ? pl.ft.ghostAt() : fx.g[0], n, P, lw);
    g.lineCap = 'round'; g.lineWidth = lw;
    for (const [a, b] of BONES) {
      if ((n[a].visibility ?? 1) < .4 || (n[b].visibility ?? 1) < .4) continue;
      g.strokeStyle = pl.hl.has(a) || pl.hl.has(b) ? '#ff4d5e' : '#ffffffd0';
      const [x1, y1] = P(n[a]), [x2, y2] = P(n[b]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    for (const i of JOINTS) {
      if ((n[i].visibility ?? 1) < .4) continue;
      const [x, y] = P(n[i]); g.fillStyle = pl.hl.has(i) ? '#ff4d5e' : (i === 0 ? '#ffffff80' : COL[pl.i]);
      g.beginPath(); g.arc(x, y, lw * 1.3, 0, 6.283); g.fill();
    }
    g.font = `600 ${14 * dpr}px Barlow, sans-serif`; g.textBaseline = 'middle';
    for (const [i, a] of pl.labels) {
      if (a == null) continue;
      const [x, y] = P(n[i]); const t = Math.round(a) + '°', tw = g.measureText(t).width;
      g.fillStyle = '#000a'; g.beginPath(); g.roundRect(x + 10 * dpr, y - 11 * dpr, tw + 12 * dpr, 22 * dpr, 6 * dpr); g.fill();
      g.fillStyle = '#fff'; g.fillText(t, x + 16 * dpr, y);
    }
  }
}
function drawGuide(ox, oy, w, h) {
  const res = active().map(placementOf);
  g.setLineDash([14 * dpr, 10 * dpr]); g.lineWidth = 3 * dpr;
  const zones = st.duel ? [[.04, .48], [.52, .96]] : [[.15, .85]];
  zones.forEach(([a, b], k) => {
    g.strokeStyle = res[k]?.ok ? '#3ddc84' : '#ffffffa0';
    g.beginPath(); g.roundRect(ox + a * w, oy + .04 * h, (b - a) * w, .92 * h, 18 * dpr); g.stroke();
  });
  g.setLineDash([]);
}
const GB = BONES.filter(([a, b]) => GHOST_IDS.includes(a) && GHOST_IDS.includes(b)).map(([a, b]) => [GHOST_IDS.indexOf(a), GHOST_IDS.indexOf(b)]);
function drawFormGhost(gp, n, P, lw) {
  if (!gp) return;
  const vw = video.videoWidth || 1, vh = video.videoHeight || 1, hp = mid(n[23], n[24]), sh = mid(n[11], n[12]);
  const L = Math.hypot((sh.x - hp.x) * vw, (sh.y - hp.y) * vh) || 1, pt = i => ({ x: hp.x + gp[2 * i] * L / vw, y: hp.y + gp[2 * i + 1] * L / vh });
  g.strokeStyle = '#3ddc8488'; g.lineWidth = lw * 2.2; g.lineCap = 'round';
  for (const [a, b] of GB) { const [x1, y1] = P(pt(a)), [x2, y2] = P(pt(b)); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
}
function drawGhost(ref, n, P, lw) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const tor = q => { const sh = mid(q[11], q[12]), hp = mid(q[23], q[24]); return { hp, L: Math.hypot((sh.x - hp.x) * vw, (sh.y - hp.y) * vh) || 1 }; };
  const A = tor(ref), B = tor(n), k = B.L / A.L;
  const T = p => ({ x: B.hp.x + (p.x - A.hp.x) * k, y: B.hp.y + (p.y - A.hp.y) * k });
  g.strokeStyle = '#3ddc8488'; g.lineWidth = lw * 2.2; g.lineCap = 'round';
  for (const [a, b] of BONES) { const [x1, y1] = P(T(ref[a])), [x2, y2] = P(T(ref[b])); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
}
function renderHUD() {
  const ex = exDef(), b = st.block, duel = st.duel;
  document.querySelector('.hud').classList.toggle('duel', duel);
  $('hud1').hidden = !duel; $('gauge1').hidden = !duel;
  $('gauge0').querySelector('b').style.display = ex.mode ? 'none' : '';
  for (const pl of active()) {
    let main, sub = '';
    if (ex.mode === 'hold') { const tgt = b?.kind === 'hold' ? b.target : settings().hold; main = `${Math.floor(pl.blockHold)}<small>/${tgt} s</small>`; }
    else if (ex.mode === 'form') {
      const K = ex.form.segs.length, k = pl.ft?.shown ?? -1;
      main = `${k >= 0 && k < K ? k + 1 : k >= K ? K : 0}<small>/${K}</small>`;
      sub = k >= 0 && k < K ? `${ex.form.segs[k].name} · ${pl.ft.match} %` : k >= K ? 'Forme terminée' : (st.phase === 'run' ? 'Prends la position de départ' : ex.name);
    }
    else if (ex.mode === 'match') { main = `${pl.S.reps}<small> séq.</small>`; sub = poses.length ? `Pose ${pl.poseIdx % poses.length + 1}/${poses.length} · ${Math.round((pl.match?.sc || 0) * 100)} %` : 'Aucune pose capturée'; }
    else if (b?.kind === 'reps') main = `${pl.blockReps}<small>/${b.target}</small>`;
    else if (b?.kind === 'time') main = `${pl.blockReps}`;
    else main = `${pl.S.reps}`;
    if (st.learn?.kind === 'form') { const t = Math.max(0, (lastNow - st.learn.t0) / 1000); main = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; sub = st.learn.src === 'video' ? 'Apprentissage depuis la vidéo…' : 'Fais ta forme · immobile 3 s pour finir'; }
    else if (st.learn) { main = `${Math.max(0, Math.ceil(ENG.learnSecs - (lastNow - st.learn.t0) / 1000))}<small> s</small>`; sub = 'Apprentissage : fais 3 à 5 répétitions'; }
    else if (ex.custom && pl.lastShape && st.phase !== 'idle') sub = `Ressemblance ${pl.lastShape.score} %`;
    else if (ex.mode === 'univ' && st.phase === 'idle') sub = 'Mouvement libre';
    if (!sub && st.ex === 'auto') sub = st.autoEx ? `Auto · ${EX[st.autoEx].name}` : 'Auto · en attente du mouvement';
    if (!sub) {
      if (isChal() && st.phase !== 'idle') { const d = chalDelta(); sub = `${ex.name} · étape ${st.stepIdx + 1}/${st.circuit.steps.length}` + (d != null ? ` · ${d <= 0 ? `${Math.round(-d)} s d'avance` : `${Math.round(d)} s de retard`} sur ${st.circuit.rec.who}` : ''); }
      else if (st.mode === 'circuit' && st.circuit && st.phase !== 'idle') sub = `${ex.name} · étape ${st.stepIdx + 1}/${st.circuit.steps.length}`;
      else if (st.mode === 'free' && !duel && st.phase !== 'idle') sub = `Série ${st.set}/${settings().sets}${st.paused ? ' · pause' : ''}`;
      else if (duel && b?.kind === 'reps') sub = `${pl.blockGood} propres`;
      else if (st.phase === 'idle') sub = ex.name;
    }
    $('count' + pl.i).innerHTML = main; $('sub' + pl.i).textContent = sub;
    $('gauge' + pl.i).querySelector('i').style.height = clamp(pl.p, 0, 1.05) * 100 + '%';
  }
}
function renderStats() {
  const S = players[0].S;
  $('sGood').textContent = S.good;
  $('sForm').textContent = S.reps ? Math.round(S.good / S.reps * 100) + '%' : '–';
  $('sPart').textContent = S.partial;
  $('sTempo').textContent = S.durs.length ? (S.durs.reduce((a, b) => a + b, 0) / S.durs.length).toFixed(1) + 's' : '–';
  $('repBar').innerHTML = S.list.slice(-80).map(t => `<i class="${t === 'g' ? '' : t}"></i>`).join('');
  const ft = faultText(players[0]); $('faultSum').textContent = ft ? (st.duel ? 'Gauche · ' : '') + ft : '';
  $('velInfo').textContent = [velText(players[0]), asymText(players[0])].filter(Boolean).join(' · ');
  renderHUD();
}
function flash(ok) { const f = $('flash'); f.className = 'flash go' + (ok ? '' : ' badrep'); requestAnimationFrame(() => requestAnimationFrame(() => f.className = 'flash')); }
function updateButtons() {
  const has = !!(video.srcObject || video.src);
  $('startBtn').disabled = !ready || !has;
  $('startBtn').textContent = st.phase === 'run' ? (st.paused ? 'Reprendre' : 'Pause') : (st.phase === 'placing' || st.phase === 'countdown' || st.phase === 'rest' || st.phase === 'between') ? 'En cours…' : (st.mode === 'challenge' ? 'Lancer le défi' : st.mode === 'circuit' ? (st.circuit?.chal ? 'Relever le défi' : 'Lancer le circuit') : 'Démarrer');
  $('stopBtn').disabled = st.phase === 'idle' || st.phase === 'done';
  renderHUD();
}

/* ============ panneau ============ */
function selectEx(id, keep) {
  st.ex = id; st.autoEx = null; if (!keep) store.set('ex', id);
  players.forEach(p => { p.rec?.reset(); p.buf = []; });
  active().forEach(p => p.resetRep());
  renderEx(); renderBoard(); renderCalInfo(); renderHUD();
}
function renderEx() {
  const dis = id => (st.duel && ['match', 'auto', 'form'].includes(EX[id].mode)) || (st.mode === 'challenge' && ['hold', 'match', 'auto', 'form', 'univ'].includes(EX[id].mode));
  const cats = [...CATEGORIES, ['Mes exercices', [...forms.map(m => m.id), ...customs.map(m => m.id)]]];
  $('exList').innerHTML = cats.map(([cat, ids]) => `<h3 class="cat">${cat}</h3><div class="ex">${ids.map(id => `<button aria-pressed="${id === st.ex}" data-ex="${id}" ${dis(id) ? 'disabled' : ''}><svg viewBox="0 0 24 24">${ICON[id]}</svg>${esc(EX[id].name)}</button>`).join('')}</div>`).join('')
    + `<div class="grid2" style="margin-top:8px"><button class="btn" id="learnBtn">+ Exercice répété</button><button class="btn" id="learnFormBtn">+ Enchaînement</button></div>${EX[st.ex].custom || EX[st.ex].form ? '<div class="grid2" style="margin-top:8px"><button class="btn ghost" id="delCustom">Supprimer celui-ci</button></div>' : ''}`;
  $('exHint').textContent = EX[st.ex].hint;
  $('poseBox').hidden = st.ex !== 'pose';
  renderThumbs();
}
function renderCircuits() {
  const best = id => (store.get('chalBoard', {})[id] || [])[0];
  $('circList').innerHTML = `<h3 class="cat">Défis</h3><button class="btn" id="chalNew" style="width:100%;margin-bottom:8px">+ Créer un défi</button>`
    + allChals().map(c => { const b = best(c.id); return `<button data-chal="${c.id}" aria-pressed="${st.circuit?.id === c.id}"><b>${esc(c.name)}</b><span>par ${esc(c.by)} · à battre : ${c.rec ? fmtT(c.rec.t) : '—'}${b ? ` · ton record ${fmtT(b.t)}` : ''}${c.demo ? ' · démo' : ''}</span><div class="steps">${c.steps.map(x => `<em>${esc(chalStepText(x))}</em>`).join('')}</div></button>`; }).join('')
    + `<h3 class="cat">Circuits</h3>` + CIRCUITS.map(c => `<button data-circ="${c.id}" aria-pressed="${st.circuit?.id === c.id}"><b>${esc(c.name)}</b><span>${c.dur} · ${c.steps.length} étapes · repos ${c.rest} s</span><div class="steps">${c.steps.map(s => `<em>${esc(EX[s.ex].name)} ${s.reps ? '×' + s.reps : s.secs + ' s'}</em>`).join('')}</div></button>`).join('');
}
function setMode(m) {
  if (st.phase !== 'idle' && st.phase !== 'done') stopAll();
  if (st.mode === 'circuit' && m !== 'circuit') { const own = store.get('ex', 'squat'); st.ex = EX[own] ? own : 'squat'; }
  st.mode = m;
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m));
  $('exSec').hidden = m === 'circuit'; $('circSec').hidden = m !== 'circuit';
  if (m === 'challenge' && ['hold', 'match', 'auto'].includes(EX[st.ex].mode)) selectEx('squat');
  if (m === 'circuit' && !st.circuit) st.circuit = CIRCUITS[0];
  renderEx(); renderCircuits(); updateButtons();
}
function renderThumbs() {
  $('poseThumbs').innerHTML = poses.map((_, i) => `<canvas width="108" height="108" class="${i === players[0].poseIdx % poses.length ? 'cur' : ''}"></canvas>`).join('');
  [...$('poseThumbs').children].forEach((cvs, i) => {
    const x = cvs.getContext('2d'), pts = poses[i].n; let mnx = 1, mxx = 0, mny = 1, mxy = 0;
    pts.forEach(p => { mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x); mny = Math.min(mny, p.y); mxy = Math.max(mxy, p.y); });
    const sc = 88 / Math.max(mxx - mnx, mxy - mny, .01), ox = 54 - (mnx + mxx) / 2 * sc, oy = 54 - (mny + mxy) / 2 * sc;
    x.strokeStyle = '#ff5c39'; x.lineWidth = 4; x.lineCap = 'round';
    for (const [a, b] of BONES) { x.beginPath(); x.moveTo(ox + pts[a].x * sc, oy + pts[a].y * sc); x.lineTo(ox + pts[b].x * sc, oy + pts[b].y * sc); x.stroke(); }
  });
}
/* ============ enregistrement pour le banc de test ============ */
const r4 = v => Math.round(v * 1e4) / 1e4;
const rnd = pts => pts.map(p => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z || 0), visibility: Math.round((p.visibility ?? 1) * 100) / 100 }));
async function exportRec(meta) {
  const data = { app: 'stancio', v: 1, ...meta, date: new Date().toISOString(), dims: [video.videoWidth, video.videoHeight], model: modelKind, ua: navigator.userAgent,
    frames: st.rec.map(f => ({ t: f.t, landmarks: [f.n], worldLandmarks: [f.w] })) };
  let blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  let name = `stancio-${meta.ex}-${data.date.slice(0, 16).replace(/[:T]/g, '-')}.json`;
  if ('CompressionStream' in window) { try { blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); name += '.gz'; } catch {} }
  const file = new File([blob], name, { type: name.endsWith('.gz') ? 'application/gzip' : 'application/json' });
  if (isMobile && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Stancio · séance enregistrée' }); return; } catch {} }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000); cue('Fichier exporté', 'ok', 1400);
}
/* ============ apprendre un exercice ============ */
function openLearn() {
  if (!ready || (!video.srcObject && !video.src)) { cue('Active d\'abord la caméra', 'info'); return; }
  if (st.phase !== 'idle' && st.phase !== 'done') stopAll();
  openModal(`<h3>Apprendre un exercice</h3><p class="small">Place-toi en entier dans le cadre, puis fais 3 à 5 répétitions régulières pendant ${ENG.learnSecs} secondes, en partant de ta position de repos. Stancio en tire un modèle : il comptera ce mouvement et notera la ressemblance de chaque répétition.</p>
    <label class="f" style="margin:10px 0">Nom<input id="learnName" maxlength="24" autocomplete="off" placeholder="Ex. Séparer la crinière"></label>
    <div class="grid2"><button class="btn pri" id="learnGo">Commencer</button><button class="btn" data-close>Annuler</button></div>`);
  $('learnGo').onclick = () => { const name = $('learnName').value.trim() || `Exercice ${customs.length + 1}`; closeModal(); runLearn(name); };
}
function runLearn(name) {
  let n = 3; st.phase = 'countdown'; $('cdNum').textContent = n; $('cdTxt').textContent = 'Prends ta position de départ'; $('cdOv').hidden = false; beep(600); updateButtons();
  const iv = setInterval(() => {
    if (--n > 0) { $('cdNum').textContent = n; beep(600); return; }
    clearInterval(iv); $('cdOv').hidden = true; beep(1000, .15); say('Vas-y', true);
    st.phase = 'idle'; st.learn = { frames: [], t0: lastNow, name }; updateButtons();
    setTimeout(finishLearn, ENG.learnSecs * 1000);
  }, 1000);
}
function finishLearn() {
  const L = st.learn; st.learn = null; if (!L) return;
  const vw = video.videoWidth || 1, vh = video.videoHeight || 1;
  const res = learn(L.frames, vw, vh, L.name);
  if (!res.ok) { beep(300, .2); openModal(`<h3>Pas encore</h3><p>${esc(res.msg || 'Je n\'ai pas trouvé de répétitions nettes.')}</p><div class="grid2"><button class="btn pri" id="learnAgain">Réessayer</button><button class="btn" data-close>Fermer</button></div>`); $('learnAgain').onclick = () => { closeModal(); runLearn(L.name); }; return; }
  const m = res.model; customs.push(m); store.set('customs', customs);
  EX[m.id] = customDef(m); ICON[m.id] = ICON.custom; selectEx(m.id);
  const self = m.selfScores.length ? Math.round(m.selfScores.reduce((a, b) => a + b, 0) / m.selfScores.length) : 0;
  beep(1200, .12); say('Exercice appris', true);
  openModal(`<h3>« ${esc(m.name)} » appris ✓</h3><p>${m.reps} répétitions repérées · articulation suivie : <b>${DIM_NAMES[m.idx]}</b> (${Math.round(m.rest)}° → ${Math.round(m.peak)}°).</p><p class="small">Régularité entre tes répétitions : ${self} / 100. Lance une séance : chaque répétition sera comptée et notée, avec l'articulation qui s'écarte le plus du modèle.</p><div class="grid2"><button class="btn pri" data-close>OK</button><button class="btn" id="learnRedo">Refaire</button></div>`);
  $('learnRedo').onclick = () => { closeModal(); dropCustom(m.id); runLearn(m.name); };
}
/* ---- apprendre un enchaînement : caméra (je fais la forme) ou vidéo (un professeur) ---- */
function openLearnForm() {
  if (!ready) { cue('Le modèle se charge encore', 'info'); return; }
  if (st.phase !== 'idle' && st.phase !== 'done') stopAll();
  openModal(`<h3>Apprendre un enchaînement</h3><p class="small">Enregistre la forme une fois, en entier, à ton rythme : depuis la caméra en la faisant, ou depuis la vidéo d'un professeur (corps entier visible). Stancio la découpe ensuite en mouvements que tu nommes.</p>
    <label class="f" style="margin:10px 0">Nom de la forme<input id="formName" maxlength="30" autocomplete="off" placeholder="Ex. Forme 24 – début"></label>
    <div class="grid2"><button class="btn pri" id="formCam">Avec la caméra</button><label class="btn" id="formVidLbl">Depuis une vidéo<input type="file" accept="video/*" id="formVid" hidden></label></div>
    <div class="grid2" style="margin-top:8px"><button class="btn" data-close>Annuler</button></div>`);
  const nm = () => $('formName').value.trim() || `Forme ${forms.length + 1}`;
  $('formCam').onclick = async () => { const name = nm(); closeModal(); if (!video.srcObject) { await startCamera(); } recordForm(name, 'cam'); };
  $('formVid').onchange = async e => { const f = e.target.files[0]; if (!f) return; const name = nm(); closeModal(); await startFile(f); video.loop = false; video.currentTime = 0; recordForm(name, 'video'); };
}
function recordForm(name, src) {
  const go = () => { st.phase = 'learn'; st.learn = { kind: 'form', frames: [], t0: lastNow, name, src, moved: false }; players.forEach(p => { p.sm = null; p.oe = null; }); updateButtons(); };
  if (src === 'video') { go(); video.onended = () => { video.onended = null; if (st.learn?.kind === 'form') finishLearnForm(); }; return; }
  let n = 3; st.phase = 'countdown'; $('cdNum').textContent = n; $('cdTxt').textContent = 'Prends la position de départ de la forme'; $('cdOv').hidden = false; beep(600); updateButtons();
  const iv = setInterval(() => { if (--n > 0) { $('cdNum').textContent = n; beep(600); return; } clearInterval(iv); $('cdOv').hidden = true; beep(1000, .15); say('Vas-y', true); go(); }, 1000);
}
/* fin automatique (caméra) : immobile 3 s après avoir bougé au moins 5 s ; 3 minutes au plus */
function learnFormTick(now) {
  const L = st.learn; if (L.src !== 'cam') return;
  const dur = now - L.t0; if (!stillSince && dur > 1500) L.moved = true;
  if ((L.moved && dur > 5000 && stillSince && now - stillSince > 3000) || dur > 180000) finishLearnForm();
}
function finishLearnForm() {
  const L = st.learn; st.learn = null; st.phase = 'idle'; video.onended = null; if (video.src && !video.srcObject) video.pause(); updateButtons();
  if (!L || L.frames.length < 30) { cue('Enregistrement trop court', 'info'); return; }
  const track = toTrack(L.frames, video.videoWidth || 1, video.videoHeight || 1);
  beep(1200, .12); editSegments(track, L.name, 1);
}
/* découpage : chaque mouvement est montré en fantôme animé, on le nomme, on fusionne, on ajuste le nombre de coupes */
let segAnim = 0;
function editSegments(track, name, sens, keepNames = []) {
  const sg = segment(track, sens).segs;
  const rows = sg.map((s, k) => `<div class="segrow"><canvas width="84" height="84" data-k="${k}" title="Rejouer"></canvas><div><input class="segname" data-k="${k}" maxlength="40" value="${esc(keepNames[k] || `Mouvement ${k + 1}`)}"><span class="small">${((s.b - s.a) / 10).toFixed(1)} s${k ? ` · <label><input type="checkbox" class="segmerge" data-k="${k}"> avec le précédent</label>` : ''}</span></div></div>`).join('');
  openModal(`<h3>Découpage de « ${esc(name)} »</h3><p class="small">${sg.length} mouvements trouvés. Touche une vignette pour la rejouer, nomme chaque mouvement, fusionne ceux qui vont ensemble.</p>
    <div class="segs">${rows}</div>
    <div class="grid2" style="margin-top:8px"><button class="btn" id="segLess">Moins de coupes</button><button class="btn" id="segMore">Plus de coupes</button></div>
    <div class="grid2" style="margin-top:8px"><button class="btn pri" id="segSave">Enregistrer la forme</button><button class="btn" data-close>Abandonner</button></div>`);
  // vignette cadrée sur tout le mouvement (debout, accroupi ou allongé)
  const fit = s => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = s.a; i <= s.b; i++) { const p = track.g[i]; for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); } }
    const sc = 70 / Math.max(x1 - x0, y1 - y0, .1); return { sc, ox: 42 - (x0 + x1) / 2 * sc, oy: 42 - (y0 + y1) / 2 * sc }; };
  const draw1 = (cvs, gp, T) => { const x = cvs.getContext('2d'); x.clearRect(0, 0, 84, 84); x.strokeStyle = '#3ddc84'; x.lineWidth = 3; x.lineCap = 'round';
    for (const [a, b] of GB) { x.beginPath(); x.moveTo(T.ox + gp[2 * a] * T.sc, T.oy + gp[2 * a + 1] * T.sc); x.lineTo(T.ox + gp[2 * b] * T.sc, T.oy + gp[2 * b + 1] * T.sc); x.stroke(); } };
  document.querySelectorAll('.segrow canvas').forEach(c => { const s = sg[+c.dataset.k], T = fit(s); const d1 = (cv2, gp) => draw1(cv2, gp, T); d1(c, track.g[s.b]);
    c.onclick = () => { cancelAnimationFrame(segAnim); let i = s.a, t0 = 0; const tick = t => { if (!t0) t0 = t; i = s.a + Math.floor((t - t0) / 100); if (i > s.b) { d1(c, track.g[s.b]); return; } d1(c, track.g[i]); segAnim = requestAnimationFrame(tick); }; segAnim = requestAnimationFrame(tick); }; });
  const names = () => [...document.querySelectorAll('.segname')].map(i => i.value.trim());
  $('segLess').onclick = () => editSegments(track, name, sens * .7);
  $('segMore').onclick = () => editSegments(track, name, sens * 1.4);
  $('segSave').onclick = () => {
    const nm = names(), mg = new Set([...document.querySelectorAll('.segmerge')].filter(i => i.checked).map(i => +i.dataset.k));
    const out = [], outN = [];
    sg.forEach((s, k) => { if (mg.has(k) && out.length) out[out.length - 1].b = s.b; else { out.push({ ...s }); outN.push(nm[k] && !/^Mouvement \d+$/.test(nm[k]) ? nm[k] : `Mouvement ${out.length}`); } });
    const m = buildForm(track, out, name, outN);
    forms.push(m);
    try { localStorage.setItem('stancio.forms', JSON.stringify(forms)); } catch { forms.pop(); cue('Plus de place sur l\'appareil : supprime une forme', 'info', 3000); return; }
    EX[m.id] = formDef(m); ICON[m.id] = ICON.form; closeModal(); selectEx(m.id);
    openModal(`<h3>« ${esc(m.name)} » enregistrée ✓</h3><p>${m.segs.length} mouvements · ${Math.round(m.dur)} s : ${m.segs.map(s => esc(s.name)).join(' → ')}.</p><p class="small">Lance une séance : suis le fantôme vert. Stancio annonce chaque mouvement reconnu, signale les écarts et l'ordre, puis te donne une note par mouvement (ressemblance, rythme, fluidité).</p><div class="grid2"><button class="btn pri" data-close>OK</button></div>`);
  };
}
function dropCustom(id) { customs = customs.filter(m => m.id !== id); store.set('customs', customs); delete EX[id]; if (st.ex === id) selectEx('auto'); else renderEx(); }
function delCustom() { const id = st.ex; if (EX[id]?.form) { const nm = EX[id].name; forms = forms.filter(m => m.id !== id); store.set('forms', forms); delete EX[id]; selectEx('auto'); cue(`« ${nm} » supprimé`, 'info', 1400); return; } if (!EX[id]?.custom) return; const nm = EX[id].name; dropCustom(id); cue(`« ${nm} » supprimé`, 'info', 1400); }
function capturePose() {
  if (!players[0].sm) { cue('Place-toi dans le cadre avant de capturer', 'info'); return; }
  let n = 3; $('cdNum').textContent = n; $('cdTxt').textContent = 'Prends la pose à capturer'; $('cdOv').hidden = false; beep(600);
  const t = setInterval(() => { n--; if (n > 0) { $('cdNum').textContent = n; beep(600); return; } clearInterval(t); $('cdOv').hidden = true;
    const pl = players[0]; if (!pl.sm) { cue('Personne détectée, réessaie', 'bad'); return; }
    poses.push({ v: poseVector(pl.sm.w), n: pl.sm.n.map(p => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) })) });
    store.set('poses', poses); pl.poseIdx = 0; renderThumbs(); cue(`Pose ${poses.length} enregistrée`, 'ok'); beep(1000); }, 1000);
}
function renderBoard() {
  const ok = !['hold', 'match', 'auto'].includes(EX[st.ex].mode);
  const b = store.get('board', []).filter(r => r.ex === st.ex).sort((a, c) => c.s - a.s || c.r - a.r).slice(0, 10);
  $('board').innerHTML = !ok ? '<div><span>Défi disponible pour les exercices à répétitions</span></div>'
    : b.length ? b.map((r, i) => `<div><span>${i + 1}. ${esc(r.n)}</span><span>${r.s} propres / ${r.r}</span></div>`).join('') : `<div><span>Aucun score pour ${esc(EX[st.ex].name)}</span></div>`;
}
const exLabel = id => id.startsWith('circuit:') ? (allChals().find(c => 'circuit:' + c.id === id) ? 'Défi ' + allChals().find(c => 'circuit:' + c.id === id).name : 'Circuit ' + (CIRCUITS.find(c => 'circuit:' + c.id === id)?.name || '')) : (EX[id]?.name || id);
function renderHist() {
  const h = store.get('history', []);
  $('hist').innerHTML = h.length ? h.slice(0, 40).map(e => `<div><span>${esc(exLabel(e.ex))}${e.mode === 'challenge' ? ' · défi' : ''}${e.duel ? ' · ' + esc(e.who) : ''}</span><span>${EX[e.ex]?.mode === 'hold' ? e.hold + ' s' : `${e.good}/${e.reps}`} · ${new Date(e.d).toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit' })}</span></div>`).join('') : '<div><span>Pas encore de séance</span></div>';
}
function openModal(html) { $('modalCard').innerHTML = html; $('modal').hidden = false; $('modalCard').querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal); }
function closeModal() { $('modal').hidden = true; cancelAnimationFrame(replayRAF); $('modalCard').innerHTML = ''; }
let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }
function releaseAwake() { try { wakeLock?.release(); } catch {} wakeLock = null; }

/* ============ événements ============ */
$('camBtn').onclick = () => { ac ??= new AudioContext(); startCamera(); };
$('fileIn').onchange = e => e.target.files[0] && startFile(e.target.files[0]);
$('startBtn').onclick = start;
$('stopBtn').onclick = () => { if (st.learn?.kind === 'form') { finishLearnForm(); return; } if (st.phase === 'run' || st.phase === 'rest' || st.phase === 'between') finishSession(null); else stopAll(); };
$('resetBtn').onclick = () => { stopAll(); players.forEach(p => { p.resetSession(); p.cal = {}; }); saveCal(); renderStats(); renderCalInfo(); cue('Compteurs et calibration remis à zéro', 'info', 1200); };
$('exList').addEventListener('click', e => { if (e.target.id === 'learnBtn') openLearn(); else if (e.target.id === 'learnFormBtn') openLearnForm(); else if (e.target.id === 'delCustom') delCustom(); });
$('exList').onclick = e => { const b = e.target.closest('[data-ex]'); if (!b || b.disabled) return; if (st.phase !== 'idle' && st.phase !== 'done') stopAll(); selectEx(b.dataset.ex); };
$('circList').onclick = e => {
  if (e.target.id === 'chalNew') { openChalEditor(); return; }
  const h = e.target.closest('[data-chal]'); if (h) { st.circuit = allChals().find(c => c.id === h.dataset.chal); renderCircuits(); updateButtons(); return; }
  const b = e.target.closest('[data-circ]'); if (!b) return; st.circuit = CIRCUITS.find(c => c.id === b.dataset.circ); renderCircuits(); updateButtons(); };
document.querySelector('.tabs').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); };
$('tDuel').onchange = e => {
  stopAll(); st.duel = e.target.checked;
  if (st.duel && ['match', 'auto'].includes(EX[st.ex].mode)) selectEx('squat');
  if (ready) detector.setNumPoses(st.duel ? 3 : 2);
  players[1].resetSession(); renderEx(); renderStats(); renderHUD();
  cue(st.duel ? 'Duel : une personne à gauche, une à droite' : 'Mode solo', 'info', 1500);
};
$('addPose').onclick = capturePose;
$('clearPose').onclick = () => { poses = []; store.set('poses', poses); players[0].poseIdx = 0; renderThumbs(); renderHUD(); };
$('placeSkip').onclick = () => { if (st.phase === 'placing') countdown(); };
$('tMirror').onchange = applyMirror;
$('tCalib').onchange = renderCalInfo;
$('setModel').value = store.get('model', 'auto');
$('setModel').onchange = e => { store.set('model', e.target.value); loadModel(wantedKind()); };
$('setFacing').onchange = () => { if (video.srcObject) startCamera(); };
$('flipBtn').onclick = () => { $('setFacing').value = $('setFacing').value === 'user' ? 'environment' : 'user'; players.forEach(p => p.sm = null); startCamera().then(() => cue($('setFacing').value === 'user' ? 'Caméra avant' : 'Caméra arrière', 'info', 900)); };
['setReps', 'setSets', 'setRest', 'setHold'].forEach(id => { const v = store.get(id); if (v) $(id).value = v; $(id).addEventListener('change', () => { store.set(id, $(id).value); renderHUD(); }); });
['tVoice', 'tAngles', 'tCalib', 'tGuide', 'tGhost'].forEach(id => { const v = store.get(id); if (v !== undefined) $(id).checked = v; $(id).addEventListener('change', () => store.set(id, $(id).checked)); });
$('copyHist').onclick = async () => {
  const h = store.get('history', []);
  const csv = 'date;exercice;mode;duel;joueur;reps;propres;partielles;tenue_s;duree_s\n' + h.map(e => [new Date(e.d).toISOString(), exLabel(e.ex), e.mode, e.duel ? 'oui' : 'non', e.who || '', e.reps, e.good, e.partial, e.hold, e.dur].join(';')).join('\n');
  try { await navigator.clipboard.writeText(csv); cue('Historique copié', 'ok'); } catch { cue('Copie impossible dans ce navigateur', 'bad'); }
};
$('clearHist').onclick = () => { store.set('history', []); renderHist(); };
$('modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input,select') || !$('modal').hidden) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); if (!$('startBtn').disabled) start(); }
  else if (k === 'r') $('resetBtn').click();
  else if (k === 'm') { $('tMirror').checked = !$('tMirror').checked; applyMirror(); }
  else if (k === 'v') { $('tVoice').checked = !$('tVoice').checked; cue('Voix ' + ($('tVoice').checked ? 'activée' : 'coupée'), 'info', 900); }
  else if (k === 'f') { document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen?.().catch(() => {}); }
  else if (k === 'c' && st.ex === 'pose') capturePose();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastNow = 0; schedule(); if (st.phase === 'run') keepAwake(); } });
video.addEventListener('play', schedule);

/* installation (PWA) */
let deferredPrompt = null;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('installBtn').hidden = false; });
if (isIOS && !standalone) $('installBtn').hidden = false;
$('installBtn').onclick = async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; $('installBtn').hidden = true; return; }
  openModal(`<h3>Installer Stancio</h3><p>Sur iPhone ou iPad : touche le bouton <b>Partager</b> de Safari, puis <b>Sur l’écran d’accueil</b>. L’app s’ouvrira ensuite en plein écran et fonctionnera même hors connexion.</p><div class="grid2"><button class="btn pri" data-close>OK</button></div>`);
};
if ('serviceWorker' in navigator && !BENCH && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});

/* ============ banc de test (développement) ============ */
if (DEBUG) window.__stancio = { dbg, players, st, EX, editSegments, toTrack, exportRec, finishSession, chalEncode, chalDecode, allChals, get forms() { return forms; } };
async function runBench() {
  $('tVoice').checked = false; $('tGuide').checked = false;
  $('setReps').value = 999; $('setSets').value = 1;
  if (Q.get('calib') === '0') $('tCalib').checked = false;
  selectEx(Q.get('ex') || 'squat', true);
  if (!Q.get('replay')) await loadModel(Q.get('model') || 'lite');
  $('startOv').hidden = true;
  st.block = { kind: 'reps', target: 999 }; st.phase = 'run'; players[0].mark();
  if (Q.get('chal')) {   // test d'un défi complet (récupérations à 0)
    setMode('circuit'); st.circuit = chalDecode(Q.get('chal')); st.stepIdx = 0; st.splits = []; players[0].resetSession();
    selectEx(st.circuit.steps[0].ex, true); beginBlock();
  }
  const dir = Q.get('frames'), n = +Q.get('n'), fpsB = +(Q.get('fps') || 15);
  if (Q.get('replay')) {
    const D = await (await fetch(`_bench/${dir}.${Q.get('replay')}.json`)).json();
    benchDims = D.dims;
    const skip = +(Q.get('skip') || 0);
    /* test du suivi : on ajoute une autre personne (plus petite, sur le côté), placée tantôt en premier tantôt en second */
    /* test d'un exercice appris : apprentissage sur les premières secondes, puis comptage du clip entier */
    let off = 0;
    if (Q.get('learn')) {
      st.phase = 'idle'; st.learn = { frames: [], t0: 0, name: dir };
      D.frames.forEach((r, k) => { if (k / fpsB * 1000 < ENG.learnSecs * 1000) onResult(r, k / fpsB * 1000); });
      const L = st.learn; st.learn = null; const res = learn(L.frames, D.dims[0], D.dims[1], dir);
      window.__learn = res.ok ? { idx: res.model.idx, reps: res.model.reps, self: res.model.selfScores } : { msg: res.msg };
      if (!res.ok) { window.__bench = { reps: -1, good: 0, partial: 0, learnFail: res.msg }; return; }
      EX[res.model.id] = customDef(res.model); selectEx(res.model.id, true);
      players.forEach(p => p.resetSession()); st.phase = 'run'; players[0].mark(); off = 1e5;
    }
    let I = null; if (Q.get('intrus')) I = await (await fetch(`_bench/${Q.get('intrus')}.${Q.get('replay')}.json`)).json();
    D.frames.forEach((r, k) => {
      if (k < skip) return;
      if (I) {
        const o = I.frames[k % I.frames.length];
        if (o.landmarks.length) {
          const mv = o.landmarks[0].map(p => ({ ...p, x: .78 + (p.x - .5) * .4, y: .55 + (p.y - .5) * .5 }));
          const flip = (k >> 3) % 2 === 0;
          r = { landmarks: flip ? [mv, ...r.landmarks] : [...r.landmarks, mv], worldLandmarks: flip ? [o.worldLandmarks[0], ...r.worldLandmarks] : [...r.worldLandmarks, o.worldLandmarks[0]] };
        }
      }
      onResult(r, off + (r.t != null ? r.t - D.frames[0].t : k / fpsB * 1000));
    });
  } else {
    const dump = [];
    const warm = +(Q.get('warm') || 0);   // démarrage du modèle, comme pendant le placement et le compte à rebours
    if (warm) {
      const bmp0 = await createImageBitmap(await (await fetch(`_bench/${dir}/0001.jpg`)).blob());
      for (let i = 0; i < warm; i++) await new Promise(res => { const go = () => { if (!detector.push(bmp0, i * 66, () => res())) setTimeout(go, 5); }; go(); });
    }
    for (let k = 1; k <= n; k++) {
      const blob = await (await fetch(`_bench/${dir}/${String(k).padStart(4, '0')}.jpg`)).blob();
      const bmp = await createImageBitmap(blob); benchDims = [bmp.width, bmp.height];
      const t = (k - 1) / fpsB;
      await new Promise(res => { const go = () => { if (!detector.push(bmp, warm * 66 + 66 + t * 1000, r => {
        const R = (a, d) => (a || []).map(p => p.map(q => ({ x: +q.x.toFixed(d), y: +q.y.toFixed(d), z: +q.z.toFixed(d), visibility: +(q.visibility ?? 0).toFixed(3) })));
        dump.push({ landmarks: R(r.landmarks, 4), worldLandmarks: R(r.worldLandmarks, 4) });
        onResult(r, t * 1000); res(); })) setTimeout(go, 5); }; go(); });
    }
    window.__dump = { dims: benchDims, frames: dump };
  }
  const S = players[0].S;
  window.__bench = { chal: Q.get('chal') ? { splits: st.splits, steps: players[0].steps, modal: $('modal').hidden ? '' : $('modalCard').innerText.slice(0, 300) } : null, reps: S.reps, good: S.good, partial: S.partial, faults: S.faults, cal: players[0].cal[curExId()] || null, autoEx: st.autoEx || null, vel: players[0].S.vel, asym: players[0].S.asym, univ: players[0].univN, shape: players[0].S.shape, form: players[0].ft && exDef().form ? (() => { const R = formReport(exDef().form, players[0].ft.finish()); return { order: R.order, issues: R.issues.map(i => issueText(exDef().form, i)), score: R.score, fluid: R.fluid, rows: R.rows.map(r => [r.name, r.score, r.tempo, r.fluid]) }; })() : null, where: detector.where, delegate: detector.delegate };
}

/* ============ init ============ */
renderEx(); renderCircuits(); renderBoard(); renderHist(); renderStats(); renderCalInfo(); updateButtons();
if (!BENCH) openChalFromUrl();
if (BENCH) runBench(); else loadModel(wantedKind());
