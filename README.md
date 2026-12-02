# Stancio · coach de mouvement

Web app (installable, hors ligne) qui compte les répétitions et corrige la posture en direct avec la caméra, grâce à **MediaPipe Pose Landmarker** (Google AI Edge). Tout le calcul se fait sur l'appareil : aucune image n'est envoyée.

## Fonctionnalités
- **16 exercices** : squat, fentes, chaise, soulevé de terre, pont fessier, pompes, tractions, dips, développé épaules, curl, abdos, gainage, mountain climbers, jumping jacks, burpees, montées de genoux, + mode **Imiter** (séquences de poses).
- **Calibration personnelle** : les 2 premières répétitions mesurent l'amplitude de la personne et ajustent les seuils (dans des limites raisonnables).
- **Vérification de l'angle de caméra** (face / profil) et **guide de placement** avant de démarrer.
- **Circuits** prêts à l'emploi (Découverte, HIIT 40/20, Renfo débutant, Haut du corps), enchaînement automatique avec repos.
- **Mode duel** : deux personnes devant la même caméra, un compteur chacun.
- **Défi 60 s** avec classement local.
- **Replay** au ralenti de la répétition la moins propre en fin de séance.
- Coaching vocal en français, historique exportable en CSV.

## Performance
- Détection dans un **Web Worker** (l'affichage reste fluide), repli automatique sur le fil principal (Safari).
- Images réduites à 512 px avant analyse, une seule image en cours de traitement à la fois.
- **Modèle automatique** : « lite » partout (aussi fiable que « full » sur le banc de test, plus léger, moins de pertes de détection) ; « full » et « heavy » restent disponibles dans les réglages, avec retour au plus léger si la fluidité chute.
- **PWA** : installable sur l'écran d'accueil, modèle et moteur mis en cache pour un usage hors ligne.

## Structure
```
index.html            interface
css/app.css           styles
js/app.js             moteur (joueurs, calibration, blocs, rendu)
js/exercises.js       exercices, catégories, circuits (déclaratifs)
js/detector.js        détecteur (worker ou fil principal)
pose-worker.js        worker MediaPipe
sw.js                 service worker (hors ligne)
```

## Ajouter un exercice
Dans `js/exercises.js`, un objet déclaratif suffit :
```js
monExo: { name: '…', view: 'side', full: true, hint: '…',
  joints: { l: [11, 23, 25], r: [12, 24, 26] }, rest: 160, peak: 100, minDur: 1, calTol: 10,
  partial: 'Message si l’amplitude est incomplète',
  metric: c => c.bi(s => c.A(s.h, s.k, s.a)),
  checks: [{ id: 'x', msg: '…', from: .5, hl: [25, 26], bad: c => … }] }
```

## Moteur
- **Lissage One Euro** des points du corps (−30 % de tremblement des angles).
- **Angles adaptés à la vue** : mesure dans le plan de l'image quand le mouvement s'y déroule (profil pour un mouvement sagittal, face pour un mouvement frontal), 3D sinon, avec un mélange progressif.
- **Inclinaison de la caméra neutralisée** : les contrôles « buste penché » ou « dos cambré » sont mesurés par rapport à la posture de repos de la personne.
- **Transitions confirmées** sur plusieurs images, zone de repos tolérante (hystérésis), agitation ignorée, images mal vues écartées.
- **Temps de la vidéo** pour le tempo (fichiers), horloge de la caméra en direct.
- **Pompes et abdos filmés de face** pris en charge ; côté le mieux vu privilégié quand l'autre bras ou l'autre jambe est masqué.
- Réglages regroupés dans `ENG` (js/app.js), surchargeables par l'URL pour les tests (`?e_confirm=3`, etc.).

## Validation
Banc de test sur 24 vidéos réelles de squats, pompes (profil, face, trois-quarts), abdos, tractions, développé épaules, jumping jacks et curls, comptées à la main. Les points du corps sont enregistrés une fois, puis le moteur est rejoué hors ligne (`?bench=1&replay=lite`).

| Modèle « lite » | Exact | À ±1 rép. | Erreur moyenne |
|---|---|---|---|
| Moteur initial | 71 % | 79 % | 1,58 rép. |
| Moteur actuel | **88 %** | **96 %** | **0,33 rép.** |

Avec le modèle « full », les comptes sont identiques à « lite » sur 23 vidéos sur 24 une fois la personne détectée ; « full » perd plus souvent la personne en début de séquence.

Limite connue : caméra trop proche (la personne remplit l'image, bassin invisible), signalée par le guide de placement.
