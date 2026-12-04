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

## Reconnaissance, suivi, vitesse
- **Mode Auto** : l'exercice est reconnu en ~3 s (posture couchée/debout/sur le dos, amplitude de chaque articulation, déplacement des épaules), puis les répétitions faites pendant la reconnaissance sont rattrapées. Changement d'exercice automatique si un autre mouvement s'installe. Reconnaissance correcte sur 23 vidéos sur 24 ; comptage en mode Auto identique au mode manuel.
- **Verrouillage de la personne** : jusqu'à 2 personnes détectées en solo (3 en duel) ; on suit celle qui reste au même endroit avec la même taille, on ignore les autres, on bascule seulement vers quelqu'un de nettement plus grand et centré, jamais pendant une répétition. Avec une autre personne en mouvement dans le champ, le comptage reste à son niveau sans intrus (88 % exacts, contre 17 % sans verrou).
- **Vitesse et fatigue** : vitesse de la poussée mesurée entre 20 % et 80 % de l'amplitude (interpolée entre les images), perte de vitesse des 2 dernières répétitions par rapport aux 2 premières ; conseils vocaux à −30 % et −45 % pour les exercices de renforcement, à partir de la 5ᵉ répétition.
- **Asymétrie gauche/droite** : signalée seulement caméra de face, écart ≥ 15° et régulier.

## Mouvement libre et exercices appris
- **Mouvement libre** : compte n'importe quel mouvement répétitif sans connaître l'exercice. Analyse en composantes principales de 16 angles et 3 hauteurs du corps sur 5 s, puis cycles aller-retour sur l'axe principal. Sur le banc de test : 83 % exacts, 92 % à ±1, aucun faux comptage en gainage.
- **Compteur de contrôle** : ce même compteur tourne en parallèle de chaque exercice à répétitions. Le résumé signale un écart net, qui révèle souvent un cadrage à revoir.
- **Apprendre un exercice** : 3 à 5 répétitions pendant 12 s suffisent. Stancio repère les répétitions, choisit l'articulation la plus mobile et bien visible, et construit un modèle moyen du mouvement (40 points × 19 mesures). Ensuite, il compte ce mouvement et donne à chaque répétition une note de ressemblance (alignement DTW), en nommant l'articulation qui s'écarte le plus. Les exercices appris restent sur l'appareil. C'est la base prévue pour le Tai-chi.
  - Comptage sur le banc de test, sans rien savoir de l'exercice : 71 % exacts, 88 % à ±1.
  - Notes de ressemblance : médiane 90 pour le même exercice, 0 pour un autre.

## Enchaînements (Tai-chi, Qi gong…)
- **Apprendre une forme** : on l'enregistre une fois, en entier, avec la caméra ou depuis la vidéo d'un professeur. Stancio la découpe aux ralentissements nets. On peut rejouer chaque mouvement en fantôme, le nommer, fusionner des mouvements et ajuster le nombre de coupes.
- **Mesures** : 53 mesures par image. Aux angles et hauteurs s'ajoutent la direction de chaque segment des bras et des jambes dans le repère du corps (insensible à l'angle de caméra), l'inclinaison par rapport à la verticale, la rotation du buste et le transfert du poids. Une articulation mal vue dans le modèle n'est pas comptée.
- **Suivi en direct** : décodage de Viterbi sur les images de la forme, environ 0,4 ms par pas. Le rythme est libre (de très lent à 3× plus vite). Passer au mouvement suivant est gratuit, sauter ou revenir en arrière coûte une pénalité, et des états « avant le début » et « hors forme » absorbent l'échauffement et les gestes parasites. Un fantôme vert montre la suite, et chaque mouvement est annoncé à voix haute.
- **Bilan** : pour chaque mouvement, une note de ressemblance (alignement DTW), le rythme par rapport au modèle, la fluidité (à-coups et arrêts, rapportés au modèle) et l'articulation la plus en écart. Le bilan signale aussi les mouvements sautés, inversés, refaits ou oubliés.
- **Banc de test** : une forme de référence fabriquée à partir de 4 clips (squat, jumping jacks, tractions, pompes), rejouée par d'autres personnes. Le bilan final est juste dans les 7 cas : ordre correct, rythme ×1,6, inversion, mouvement sauté, arrêt avant la fin, échauffement parasite, et même personne. L'affichage en direct peut se tromper quelques secondes avant de se corriger. Le découpage automatique reste à valider sur de vraies formes de Tai-chi.

## Défis de créateurs
- **Créer un défi** (onglet Circuits) : une suite d'étapes « pour le temps » (ex. 30 pompes, récup 60 s, 30 squats…). Seules les répétitions propres comptent, et les récupérations imposées ne comptent pas dans le chrono. L'éditeur prévient si les exercices demandent des angles de caméra différents.
- **Lien partageable** : tout le défi et le temps à battre tiennent dans l'adresse (`?defi=…`, environ 230 caractères), sans serveur. Le premier passage du créateur fixe la référence.
- **En direct** : un chrono de travail, l'avance ou le retard sur la référence au même point du défi (interpolé dans l'étape), et une annonce vocale à chaque étape.
- **Bilan** : le temps, les répétitions refusées, la comparaison étape par étape et les meilleurs temps sur l'appareil. « Défier avec mon temps » partage le défi avec ton chrono comme nouvelle référence.
- Le chrono suit le temps de la caméra ou de la vidéo : un défi filmé puis analysé (« Analyser une vidéo ») garde un temps exact.
- Défi de démonstration : « Défi Commando », par un coach fictif.

## Enregistrer pour le banc de test
Option dans les réglages. Pendant la séance, Stancio garde les points du corps de la personne suivie, sans la vidéo. À la fin, on indique le vrai nombre et les défauts réels, puis on exporte un fichier compressé (environ 600 Ko par minute ; partage direct sur mobile). Ce fichier se rejoue tel quel dans le banc (`?bench=1&replay=…`).

## Conditions et énergie
- **Calibration conservée** sur l'appareil. Elle est refaite automatiquement après 3 répétitions partielles d'affilée.
- **Économie de batterie** : 1 image sur 3 analysée hors séance et pendant les repos, 1 sur 2 quand le corps est immobile pendant une séance, toutes dès que ça bouge.
- **Alertes de prise de vue** : pièce trop sombre (luminance moyenne mesurée toutes les 2 s), détection instable (articulations clés mal vues), analyse trop lente.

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
js/recognize.js       reconnaissance automatique de l'exercice
js/universal.js       compteur universel (mouvement libre, contrôle)
js/custom.js          apprentissage d'un exercice et note de ressemblance
js/sequence.js        enchaînements : mesures, découpage, suivi, bilan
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
