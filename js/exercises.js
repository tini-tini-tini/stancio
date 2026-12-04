/* Définitions déclaratives des exercices, des catégories et des circuits.
   Modes : reps (une amplitude), alt (gauche/droite indépendants), seq (suite d'étapes),
   hold (tenue en position), match (imitation de poses). */

export const SIDE = {
  l: { ear: 7, s: 11, e: 13, w: 15, h: 23, k: 25, a: 27, f: 31 },
  r: { ear: 8, s: 12, e: 14, w: 16, h: 24, k: 26, a: 28, f: 32 }
};

export const ICON = {
  squat: '<circle cx="12" cy="4" r="2"/><path d="M12 6v6l-5 2 2 6M12 12l5 2-2 6M8 9h8"/>',
  lunge: '<circle cx="12" cy="3.5" r="2"/><path d="M12 6v7l-5 3v5M12 13l5 1v7"/>',
  wallsit: '<path d="M20 2v20"/><circle cx="15" cy="4" r="2"/><path d="M17 7v7h-6v7M11 14h0"/>',
  deadlift: '<circle cx="5" cy="7" r="2"/><path d="M7 8l7 3 1 10M14 11l-2 10M9 9l-1 7M4 16h8"/>',
  bridge: '<circle cx="4" cy="17" r="2"/><path d="M6 17l7-4 4 1 2 5M3 20h18"/>',
  pushup: '<circle cx="5" cy="9" r="2"/><path d="M7 10l14 4M9 11l-1 5M21 14v2"/>',
  pike: '<circle cx="6" cy="15" r="2"/><path d="M7 17l6-11 7 13M7 17l-1 3M3 21h18"/>',
  pullup: '<path d="M3 3h18"/><circle cx="12" cy="7" r="2"/><path d="M8 3l1 5 3 1 3-1 1-5M12 9v6l-2 6M12 15l2 6"/>',
  dips: '<path d="M4 12h5M15 12h5"/><circle cx="12" cy="5" r="2"/><path d="M9 12l1-4h4l1 4M12 8v7l-3 6M12 15l3 6"/>',
  press: '<circle cx="12" cy="7" r="2"/><path d="M12 9v6l-2 6M12 15l2 6M9 3l-2 6 5 1 5-1-2-6M6 3h12"/>',
  curl: '<circle cx="10" cy="4" r="2"/><path d="M10 6v8l-2 7M10 14l2 7M10 8l4 4 1-5"/><path d="M14 5.5h2"/>',
  situp: '<circle cx="8" cy="9" r="2"/><path d="M9 11l3 6 5-4 3 6M3 20h18"/>',
  plank: '<circle cx="4" cy="11" r="2"/><path d="M6 12l15 3M7 12l1 6h3M21 15v3"/>',
  climbers: '<circle cx="4" cy="9" r="2"/><path d="M6 10l8 3 7 2M8 11v6M14 13l-3 4"/>',
  jacks: '<circle cx="12" cy="4" r="2"/><path d="M12 6v8l-5 7M12 14l5 7M12 8L5 3M12 8l7-5"/>',
  burpees: '<circle cx="12" cy="3" r="2"/><path d="M12 5v7l-3 5M12 12l3 5M12 7l-5-4M12 7l5-4M3 21h7M14 21h7"/>',
  highknees: '<circle cx="11" cy="3.5" r="2"/><path d="M11 6v7l5-1v5M11 13v8M11 8l-4 3M11 8l4 2"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  univ: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  form: '<path d="M3 17c3 0 4-10 9-10s4 10 9 10"/><circle cx="5" cy="6" r="1.5"/><circle cx="19" cy="6" r="1.5"/>',
  custom: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  pose: '<circle cx="12" cy="4" r="2"/><path d="M12 6v7l-4 8M12 13l5 3 2 5M12 8l-6 3M12 8l5-4"/><path d="M3 21h4" stroke-dasharray="2 2"/>'
};

export const CATEGORIES = [
  ['Jambes', ['squat', 'lunge', 'wallsit', 'deadlift', 'bridge']],
  ['Haut du corps', ['pushup', 'pike', 'pullup', 'dips', 'press', 'curl']],
  ['Abdos & gainage', ['situp', 'plank', 'climbers']],
  ['Cardio', ['jacks', 'burpees', 'highknees']],
  ['Libre', ['auto', 'univ', 'pose']]
];

/* c = contexte d'analyse (voir app.js : makeCtx). Angles en degrés, calculés en 3D. */
export const EX = {
  squat: { vbt: true, conc: 'back', limb: 'jambe', side: (c, s) => c.A(s.h, s.k, s.a), name: 'Squat', view: 'any', full: true, hint: 'Face ou profil, corps entier visible.',
    joints: { l: [11, 23, 25, 27], r: [12, 24, 26, 28] }, rest: 160, peak: 100, minDur: 1.0, calTol: 12,
    partial: 'Descends plus bas : cuisses parallèles au sol',
    metric: c => c.bi(s => c.A(s.h, s.k, s.a)), label: s => s.k,
    checks: [
      { id: 'lean', msg: 'Garde le buste plus droit', from: .5, hl: [11, 12, 23, 24], bad: c => c.leanRel() > 48 },
      { id: 'valgus', msg: 'Pousse les genoux vers l’extérieur', from: .4, hl: [25, 26], bad: c => c.view === 'front' && c.dx(25, 26) < c.dx(27, 28) * .78 }
    ] },
  lunge: { vbt: true, conc: 'back', name: 'Fentes', view: 'side', full: true, hint: 'De profil, corps entier visible.',
    joints: { l: [23, 25, 27], r: [24, 26, 28] }, rest: 160, peak: 105, minDur: 1.0, calTol: 10,
    partial: 'Descends davantage : genou arrière proche du sol',
    metric: c => Math.min(...c.each(s => c.A(s.h, s.k, s.a))), labels: [25, 26],
    checks: [{ id: 'lean', msg: 'Buste droit, regard devant', from: .4, hl: [11, 12, 23, 24], bad: c => c.leanRel() > 22 }] },
  wallsit: { name: 'Chaise', mode: 'hold', view: 'side', full: true, hint: 'De profil, dos contre le mur.',
    joints: { l: [23, 25, 27], r: [24, 26, 28] },
    inPos: c => !c.horizontal() && c.bi(s => c.A(s.h, s.k, s.a)) < 135, label: s => s.k, value: c => c.bi(s => c.A(s.h, s.k, s.a)),
    gateMsg: 'Plie les genoux à 90°, dos contre le mur',
    checks: [
      { id: 'high', msg: 'Descends : cuisses parallèles au sol', hl: [25, 26], bad: c => c.bi(s => c.A(s.h, s.k, s.a)) > 112 },
      { id: 'low', msg: 'Remonte légèrement, genoux à 90°', hl: [25, 26], bad: c => c.bi(s => c.A(s.h, s.k, s.a)) < 70 }
    ] },
  deadlift: { vbt: true, conc: 'back', name: 'Soulevé de terre', view: 'side', full: true, hint: 'De profil, corps entier visible (avec ou sans charge).',
    joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 160, peak: 105, minDur: 1.2, calTol: 12,
    partial: 'Penche le buste davantage en poussant les hanches en arrière',
    metric: c => c.bi(s => c.A(s.s, s.h, s.k)), label: s => s.h,
    checks: [
      { id: 'kneebend', msg: 'Plie moins les genoux : pousse les fesses en arrière', from: .5, hl: [25, 26], bad: c => c.bi(s => c.A(s.h, s.k, s.a)) < 115 },
      { id: 'round', msg: 'Garde le dos droit (il s’arrondit)', from: .4, hl: [7, 8, 11, 12], bad: c => c.bi(s => c.A(s.ear, s.s, s.h)) < 140 }
    ] },
  bridge: { vbt: true, conc: 'out', limb: 'hanche', side: (c, s) => c.A(s.s, s.h, s.k), name: 'Pont fessier', view: 'side', full: true, hint: 'Allongé, de profil, genoux pliés.',
    joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 135, peak: 165, minDur: 1.0, minHold: .5, calTol: 8,
    partial: 'Monte les hanches jusqu’à l’alignement épaules-genoux',
    metric: c => c.bi(s => c.A(s.s, s.h, s.k)), label: s => s.h, checks: [] },
  pushup: { vbt: true, conc: 'back', limb: 'bras', side: (c, s) => c.A(s.s, s.e, s.w), name: 'Pompes', view: 'any', full: false, hint: 'De profil (idéal) ou de face, caméra au sol.',
    joints: { l: [11, 13, 15, 23, 27], r: [12, 14, 16, 24, 28] }, rest: 150, peak: 95, minDur: .8, calTol: 12,
    partial: 'Descends jusqu’à 90° aux coudes',
    gate: c => c.prone() ? null : 'Mets-toi en position de pompe',
    metric: c => c.bi(s => c.A(s.s, s.e, s.w)), label: s => s.e,
    checks: [
      { id: 'sag', msg: 'Hanches trop basses : serre les abdos', from: 0, hl: [23, 24], bad: c => c.view !== 'front' && c.bi(s => c.A(s.s, s.h, s.a)) < 158 && c.hipOffset() < 0 },
      { id: 'pike', msg: 'Hanches trop hautes : aligne ton corps', from: 0, hl: [23, 24], bad: c => c.view !== 'front' && c.bi(s => c.A(s.s, s.h, s.a)) < 158 && c.hipOffset() > 0 }
    ] },
  pike: { vbt: true, conc: 'back', limb: 'bras', side: (c, s) => c.A(s.s, s.e, s.w), name: 'Pompes piquées', view: 'side', full: false, hint: 'De profil, corps en V inversé, mains et pieds au sol.',
    joints: { l: [11, 13, 15, 23, 27], r: [12, 14, 16, 24, 28] }, rest: 155, peak: 100, minDur: .8, calTol: 12,
    partial: 'Descends la tête jusqu’à presque toucher le sol',
    gate: c => { const S = SIDE[c.best]; return c.n[S.w].y > c.n[S.s].y && c.n[S.h].y < c.n[S.s].y - .02 ? null : 'Mains au sol, hanches hautes (V inversé)'; },
    metric: c => c.bi(s => c.A(s.s, s.e, s.w)), label: s => s.e, checks: [] },
  pullup: { vbt: true, conc: 'out', limb: 'bras', side: (c, s) => c.A(s.s, s.e, s.w), name: 'Tractions', plane: 'front', view: 'any', full: false, hint: 'De face ou de dos, bras et tête visibles.',
    joints: { l: [11, 13, 15], r: [12, 14, 16] }, rest: 150, peak: 85, minDur: .7, calTol: 10,
    partial: 'Monte le menton au-dessus de la barre',
    gate: c => (c.above(15, 11) && c.above(16, 12)) ? null : 'Accroche-toi à la barre',
    metric: c => c.bi(s => c.A(s.s, s.e, s.w)), label: s => s.e,
    fullCheck: c => c.n[0].y < Math.min(c.n[15].y, c.n[16].y) + .02,
    checks: [{ id: 'kip', msg: 'Évite de balancer les jambes', from: .2, hl: [23, 24, 25, 26], bad: c => c.vis(25) > .6 && c.bi(s => c.A(s.s, s.h, s.k)) < 135 }] },
  dips: { vbt: true, conc: 'back', limb: 'bras', side: (c, s) => c.A(s.s, s.e, s.w), name: 'Dips', view: 'side', full: false, hint: 'De profil, buste et bras visibles.',
    joints: { l: [11, 13, 15], r: [12, 14, 16] }, rest: 155, peak: 95, minDur: .9, calTol: 10,
    partial: 'Descends jusqu’à 90° aux coudes',
    gate: c => (!c.horizontal() && c.bi(s => c.n[s.w].y > c.n[s.s].y ? 1 : 0) > .5) ? null : 'Mains en appui sous les épaules, de profil',
    metric: c => c.bi(s => c.A(s.s, s.e, s.w)), label: s => s.e, checks: [] },
  press: { vbt: true, conc: 'out', limb: 'bras', side: (c, s) => c.A(s.s, s.e, s.w), name: 'Dév. épaules', plane: 'front', view: 'front', full: false, hint: 'De face, haut du corps visible.',
    joints: { l: [11, 13, 15], r: [12, 14, 16] }, rest: 95, peak: 158, minDur: .9, calTol: 8,
    partial: 'Tends complètement les bras au-dessus de la tête',
    metric: c => (c.above(15, 11) || c.above(16, 12)) ? c.bi(s => c.A(s.s, s.e, s.w)) : 90, label: s => s.e,
    checks: [
      { id: 'arch', msg: 'Ne cambre pas le dos', from: .5, hl: [23, 24], bad: c => c.leanRel() > 14 },
      { id: 'asym', msg: 'Pousse des deux bras en même temps', from: .4, hl: [15, 16], bad: c => c.both && Math.abs(c.A(11, 13, 15) - c.A(12, 14, 16)) > 28 }
    ] },
  curl: { vbt: true, conc: 'out', limb: 'bras', side: (c, s) => Math.min(c.A2(s.s, s.e, s.w), c.A3(s.s, s.e, s.w)), name: 'Curl biceps', view: 'any', full: false, hint: 'De face ou de profil, haut du corps visible.',
    joints: { l: [11, 13, 15], r: [12, 14, 16] }, rest: 145, peak: 55, minDur: .9, calTol: 12,
    partial: 'Monte la charge jusqu’à l’épaule',
    /* de face, l'avant-bras vient vers la caméra : la profondeur sous-estime la flexion ; l'angle image, lui, la voit. On garde le plus fléchi des deux. */
    metric: c => c.bi(s => Math.min(c.A2(s.s, s.e, s.w), c.A3(s.s, s.e, s.w))), label: s => s.e,
    checks: [
      { id: 'drift', msg: 'Garde le coude collé au corps', from: .3, hl: [13, 14], bad: c => c.bi(s => c.A(s.h, s.s, s.e)) > 38 },
      { id: 'swing', msg: 'Pas d’élan : reste gainé', from: .2, hl: [11, 12, 23, 24], bad: c => c.leanRel() > 14 }
    ] },
  situp: { conc: 'out', name: 'Abdos (sit-up)', view: 'any', full: true, hint: 'Allongé, genoux pliés, de profil (idéal) ou pieds vers la caméra.',
    joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 118, peak: 70, minDur: 1.0, calTol: 12,
    partial: 'Remonte le buste jusqu’aux genoux',
    gate: c => (c.lying() || c.kneesUp()) ? null : 'Allonge-toi sur le dos, genoux pliés',
    metric: c => c.bi(s => c.A(s.s, s.h, s.k)), label: s => s.h,
    checks: [{ id: 'feet', msg: 'Garde les pieds au sol', from: .3, hl: [27, 28], bad: c => c.bi(s => c.n[s.a].y < c.n[s.k].y - .02 ? 1 : 0) > .5 }] },
  plank: { name: 'Gainage', mode: 'hold', view: 'side', full: true, hint: 'De profil, sur les avant-bras, corps entier visible.',
    joints: { l: [11, 23, 27], r: [12, 24, 28] },
    inPos: c => c.horizontal(), gateMsg: 'Mets-toi en planche, de profil', label: s => s.h, value: c => c.bi(s => c.A(s.s, s.h, s.a)),
    checks: [
      { id: 'sag', msg: 'Hanches trop basses', hl: [23, 24], bad: c => c.bi(s => c.A(s.s, s.h, s.a)) < 163 && c.hipOffset() < 0 },
      { id: 'pike', msg: 'Hanches trop hautes', hl: [23, 24], bad: c => c.bi(s => c.A(s.s, s.h, s.a)) < 163 && c.hipOffset() > 0 }
    ] },
  climbers: { name: 'Mountain climbers', mode: 'alt', view: 'side', full: true, hint: 'De profil, en planche, corps entier visible.',
    joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 155, peak: 112, minDur: .2, calTol: 10,
    partial: 'Ramène le genou plus près de la poitrine',
    gate: c => c.horizontal() ? null : 'Mets-toi en planche, de profil',
    metricLR: c => c.each(s => c.A(s.s, s.h, s.k)), labels: [23, 24],
    checks: [{ id: 'pike', msg: 'Garde les hanches basses', from: 0, hl: [23, 24], bad: c => c.hipOffset() > .14 }] },
  jacks: { name: 'Jumping jacks', plane: 'front', view: 'front', full: true, hint: 'De face, corps entier visible.',
    joints: { l: [11, 15, 23, 27], r: [12, 16, 24, 28] }, rest: 40, peak: 135, minDur: .35, calTol: 10,
    partial: 'Mains au-dessus de la tête',
    metric: c => (c.A(23, 11, 15) + c.A(24, 12, 16)) / 2, labels: [11, 12],
    checks: [{ id: 'legs', msg: 'Écarte les jambes en même temps que les bras', from: .85, hl: [27, 28], bad: c => c.dx(27, 28) < c.dx(23, 24) * 1.5 }] },
  burpees: { name: 'Burpees', mode: 'seq', view: 'side', full: true, hint: 'De profil ou trois-quarts, corps entier visible.',
    joints: { l: [11, 23, 25, 27], r: [12, 24, 26, 28] }, minDur: 1.0,
    stages: [
      { id: 'up', label: 'Debout', test: c => c.standing() },
      { id: 'floor', label: 'Planche', test: c => c.horizontal() },
      { id: 'up2', label: 'Relevé', test: c => c.standing() }
    ],
    extra: { id: 'jump', msg: 'Termine par un saut, bras tendus au-dessus de la tête', test: c => c.above(15, 0, .03) && c.above(16, 0, .03) },
    checks: [] },
  highknees: { name: 'Montées de genoux', mode: 'alt', view: 'any', full: true, hint: 'De face ou de profil, corps entier visible.',
    joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 155, peak: 112, minDur: .2, calTol: 10,
    partial: 'Monte les genoux à hauteur de hanches',
    gate: c => c.horizontal() ? 'Reste debout' : null,
    metricLR: c => c.each(s => c.A(s.s, s.h, s.k)), labels: [25, 26], checks: [] },
  auto: { name: 'Auto', mode: 'auto', view: 'any', full: true, hint: 'Commence ton exercice : je le reconnais tout seul en 2 à 3 secondes.',
    joints: { l: [11, 23, 25, 27], r: [12, 24, 26, 28] }, checks: [] },
  univ: { name: 'Mouvement libre', mode: 'univ', view: 'any', full: true, hint: 'N\'importe quel mouvement répétitif : je compte les cycles sans connaître l\'exercice (contrôle, échauffement, Tai-chi…).',
    joints: { l: [11, 13, 23, 25], r: [12, 14, 24, 26] }, checks: [] },
  pose: { name: 'Imiter', mode: 'match', view: 'any', full: true, hint: 'Capture une ou plusieurs poses de référence, puis reproduis-les.',
    joints: { l: [11, 13, 23, 25], r: [12, 14, 24, 26] }, checks: [] }
};

export const FAULT_LABEL = { shape: 'forme différente du modèle', lean: 'buste penché', valgus: 'genoux rentrés', sag: 'hanches basses', pike: 'hanches hautes', drift: 'coude décollé', swing: 'élan',
  arch: 'dos cambré', asym: 'asymétrie', legs: 'jambes', tempo: 'trop rapide', hold: 'pas de pause', kneebend: 'genoux trop pliés', round: 'dos arrondi',
  kip: 'balancement', feet: 'pieds décollés', jump: 'saut final', high: 'trop haut', low: 'trop bas', partial: 'amplitude' };

/* Circuits : étapes à répétitions (reps) ou au temps (secs). Repos entre les étapes. */
/* Défis : circuit « pour le temps », seules les répétitions propres comptent. rest = récupération après l'étape. */
export const CHALLENGES = [
  { id: 'demo-commando', chal: true, name: 'Défi Commando', by: 'Coach Stancio', demo: true,
    steps: [{ ex: 'pushup', reps: 20, rest: 30 }, { ex: 'squat', reps: 20, rest: 30 }, { ex: 'pike', reps: 10, rest: 30 }, { ex: 'burpees', reps: 15, rest: 0 }],
    rec: { who: 'Coach Stancio', t: 236, sp: [38, 86, 128, 236], nr: 2 } }
];
export const CIRCUITS = [
  { id: 'decouverte', name: 'Découverte', dur: '≈ 6 min', rest: 20,
    steps: [{ ex: 'squat', reps: 10 }, { ex: 'pushup', reps: 8 }, { ex: 'jacks', reps: 20 }, { ex: 'plank', secs: 30 }, { ex: 'lunge', reps: 10 }, { ex: 'bridge', reps: 12 }] },
  { id: 'hiit', name: 'HIIT 40/20', dur: '≈ 10 min', rest: 20,
    steps: [{ ex: 'squat', secs: 40 }, { ex: 'climbers', secs: 40 }, { ex: 'burpees', secs: 40 }, { ex: 'jacks', secs: 40 }, { ex: 'highknees', secs: 40 },
      { ex: 'squat', secs: 40 }, { ex: 'climbers', secs: 40 }, { ex: 'burpees', secs: 40 }, { ex: 'jacks', secs: 40 }, { ex: 'highknees', secs: 40 }] },
  { id: 'renfo', name: 'Renfo débutant', dur: '≈ 12 min', rest: 30,
    steps: [{ ex: 'squat', reps: 12 }, { ex: 'pushup', reps: 8 }, { ex: 'bridge', reps: 12 }, { ex: 'situp', reps: 12 }, { ex: 'wallsit', secs: 30 }, { ex: 'plank', secs: 30 }, { ex: 'lunge', reps: 10 }] },
  { id: 'haut', name: 'Haut du corps', dur: '≈ 10 min', rest: 45,
    steps: [{ ex: 'pushup', reps: 10 }, { ex: 'pullup', reps: 5 }, { ex: 'dips', reps: 8 }, { ex: 'press', reps: 12 }, { ex: 'curl', reps: 12 }] }
];

export const MATCH_ANGLES = [[11, 13, 15], [12, 14, 16], [23, 11, 13], [24, 12, 14], [11, 23, 25], [12, 24, 26], [23, 25, 27], [24, 26, 28]];
export const MATCH_HL = [13, 14, 11, 12, 23, 24, 25, 26];
