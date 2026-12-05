# LED Dance Floor RGBW — spécification de développement

Statut : préparation technique, non implémenté.
Branche : `feat/led-dance-floor-rgbw`
Cible produit : Luma AI DMX 1.9.x
Périmètre validé : piste composée de dalles carrées LED RGBW individuelles.

## 1. Objectif

Construire dans Stage 3D une piste de danse constituée de dalles carrées adressables individuellement. Chaque dalle doit avoir une position, une couleur RGBW, un état de patch DMX et une représentation visuelle synchronisée avec les valeurs calculées par le moteur lumière.

Le rendu 3D est une prévisualisation. La source de vérité des valeurs envoyées reste le moteur headless et ses règles de patch, fusion, master, blackout et sécurité.

## 2. Capacités attendues

### Éditeur de piste
- Créer une piste rectangulaire en définissant le nombre de colonnes et de rangées.
- Dimensions physiques configurables : largeur et profondeur d'une dalle (mètres), espacement et orientation de la grille.
- Ajouter, supprimer, sélectionner et identifier une dalle.
- Sélection individuelle, par rangée/colonne et par zone rectangulaire.
- Afficher les coordonnées, l'identifiant de dalle et l'état de patch.
- Sauvegarder la configuration dans le projet et la restaurer sans perte.

### Patch DMX RGBW
- Une dalle RGBW expose quatre canaux logiques : rouge, vert, bleu et blanc.
- Chaque dalle possède une adresse de départ et un univers DMX, avec ordre des canaux configurable si le matériel le demande (RGBW, RBGW, etc.).
- Validation stricte des adresses 1..512, du débordement d'univers, des chevauchements et des doublons.
- Une dalle RGBW contiguë consomme 4 canaux ; 128 dalles au maximum par univers si les adresses sont parfaitement compactées.
- Les dalles peuvent traverser une frontière d'univers uniquement si le patch et le moteur prennent explicitement en charge ce cas ; sinon le placement est refusé avec un diagnostic clair.
- Le patch doit pouvoir être généré automatiquement en séquence, puis ajusté manuellement.
- Le mode simulation doit permettre de tester la grille sans interface DMX physique.

### Programmation et rendu
- Les couleurs sont converties par le moteur existant vers les attributs réellement disponibles du profil RGBW.
- Les dalles doivent pouvoir être ciblées comme groupe, rangée, colonne, zone ou piste entière.
- Effets de première tranche : couleur fixe, fondu, vague, chenillard, dégradé spatial, arc-en-ciel et pulsation.
- Synchronisation BPM/audio en réutilisant les effets et l'horloge existants ; aucune horloge d'animation indépendante ne doit piloter le DMX.
- La prévisualisation 3D lit l'état calculé du moteur (pas un état UI parallèle) et montre les quatre composantes/logiques de couleur sous forme de rendu lumineux.

## 3. Architecture proposée

### Modèle métier et persistance
Ajouter un modèle versionné de piste LED dans le schéma de projet, distinct des accessoires de décor. Le modèle contient au minimum :
- `id`, `name`, `rows`, `columns` ;
- dimensions métriques, espacement, orientation et position dans la scène ;
- liste de dalles avec identifiant stable, coordonnées de grille, identifiant de fixture/patch et état activé ;
- métadonnées de patch ou référence vers les fixtures patchées existantes.

Décision à confirmer durant l'implémentation : représenter chaque dalle comme un fixture patché indépendant (réutilisation maximale du patch, du moteur et des effets) ou comme une fixture multi-cellules. Le modèle actuel gère déjà les cellules de projecteurs LED multi-pixels ; l'option fixture indépendant est préférable pour des dalles physiques indépendamment adressables et sélectionnables, sous réserve de mesurer la charge d'une grande grille.

Ne pas dupliquer les univers DMX, les profils, les priorités, la fusion HTP/LTP ni les adaptateurs de sortie.

### Moteur DMX
- Réutiliser `ProjectIndex`, les profils, `Engine`, `renderFixture` et les sorties Art-Net / sACN / USB existantes.
- Décrire RGBW au moyen des attributs de profil existants (red, green, blue, white / warmWhite / coldWhite).
- Réutiliser `colorToAttributes` et la conversion RGBW avec extraction du blanc existante.
- Garder l'émission physique désarmée par défaut ; le module ne peut ni armer une sortie ni contourner STOP OUTPUT.
- À la perte de transport, appliquer les politiques de perte de signal existantes et ne pas supposer que les dalles s'éteignent.
- Limiter les rafraîchissements visuels ; le rendu 3D ne doit jamais retarder la cadence du moteur DMX.

### Stage 3D
- Ajouter une géométrie de dalle carrée instanciée (InstancedMesh ou mécanisme équivalent) pour les grandes grilles.
- Séparer la géométrie statique de la mise à jour des couleurs.
- Sélectionner une dalle depuis la vue 3D et synchroniser sa sélection avec l'inspecteur et le patch.
- Afficher les dalles non patchées / en conflit de manière distincte.
- Ajouter un panneau dédié « Piste LED » à l'espace Stage 3D sans remplacer l'éditeur de scène existant.

### API et IPC
Toute commande renderer/main doit disposer d'un contrat partagé typé, d'une validation Zod côté main et d'une erreur structurée. Les mutations de grille et de patch doivent être atomiques et annulables ; le renderer ne devient jamais autorité métier.

## 4. Cartographie d'impact initiale

Cette cartographie est fondée sur l'inspection des sources. Le dépôt contient une mémoire projet indiquant 37 modules critiques et exigeant une analyse d'impact avant modification. Aucun outil `knowledge_impact_analyze` n'est disponible dans la connexion actuelle : cette cartographie est donc une pré-analyse, pas une validation complète du graphe de dépendances.

| Zone | Fichiers / modules à examiner | Impact |
|---|---|---|
| Schémas projet | `src/core/model/schemas.ts`, primitives, migrations et sérialisation projet | Nouveau modèle de piste, validation et compatibilité des projets existants |
| Couleur / profils | `src/core/fixtures/color.ts`, `profiles.ts`, `attributes.ts`, profils RGBW | Réutilisation RGBW et mapping des canaux |
| Moteur | `src/core/engine/Engine.ts`, `effects.ts`, `resolve.ts`, `render.ts` | Ciblage, valeurs calculées, effets et trames |
| Sorties | `src/core/protocols/OutputManager.ts`, Art-Net, sACN, USB, virtual | Réutilisation des transports, sans nouveau chemin d'émission |
| 3D | `src/renderer/features/Stage3D.tsx`, `stage3d/scene.ts`, `environment.ts` | Géométrie, sélection, rendu et performance |
| Actions / état | `src/renderer/sceneActions.ts`, `store.ts`, API renderer | Opérations atomiques, undo/redo et état d'interface |
| Contrats IPC | `src/shared`, `src/main`, preload et validateurs Zod | Frontière de confiance et commandes de projet |
| i18n | catalogues FR/EN et contrôles AST existants | Tous les libellés, erreurs et diagnostics localisés |
| Tests | tests core, renderer, IPC, Stage3D, E2E et performance | Non-régression et charge de grilles |

## 5. Sécurité et limites

- SIMULATION par défaut ; aucun armement automatique.
- Aucune sortie physique directe depuis React ou depuis l'IA.
- STOP OUTPUT reste prioritaire et indépendant du module.
- Validation des collisions de canaux avant toute activation LIVE.
- Intensité de test plafonnée et test physique guidé avant exploitation.
- Le blanc RGBW doit respecter le canal blanc réel du profil ; ne pas supposer qu'un mélange RGB produit le même blanc.
- Les valeurs photométriques, l'uniformité de dalle, l'alimentation, la puissance et la sécurité électrique ne sont pas déduites de la seule géométrie 3D.
- Un succès d'émission DMX ne prouve pas la réception ni le rendu physique de la dalle.

## 6. Plan de livraison proposé

1. **Fondations et modèle** : schéma versionné, migration sans perte, commandes IPC, patch et validation des collisions.
2. **Éditeur de piste** : création de grille, dimensions métriques, CRUD, sélection et sauvegarde.
3. **Intégration DMX RGBW** : fixture/profile mapping, adressage séquentiel et manuel, simulation des univers et diagnostics.
4. **Rendu Stage 3D** : dalles instanciées, sélection, état patch, couleurs lues depuis le moteur.
5. **Effets et audio** : ciblage par piste/rangée/colonne/zone, effets de base et BPM/audio.
6. **Validation** : tests core/IPC/renderer/E2E/performance, build, contrôle FR/EN, simulation de trames et validation sur matériel RGBW réel.

## 7. Critères d'acceptation

- Une grille rectangulaire est créée, enregistrée, rechargée et modifiée sans altérer les anciens projets.
- Chaque dalle a une identité stable et une adresse DMX vérifiable.
- Un patch sans chevauchement produit les octets RGBW attendus dans les univers.
- Les conflits, adresses invalides et débordements sont bloqués avant émission.
- La couleur de chaque dalle dans Stage 3D correspond aux valeurs calculées par le moteur.
- Les effets ciblent correctement toute la piste et les sous-ensembles spatiaux.
- Le comportement SIMULATION / LIVE, l'armement explicite et STOP OUTPUT restent inchangés.
- Les tests automatisés, typecheck, lint et build passent ; les performances sont mesurées sur une grille de référence.
- Le fonctionnement matériel n'est déclaré validé qu'après essai sur une dalle RGBW et une interface / sortie réseau cible.

## 8. Hors périmètre de la première version

- Mapping vidéo et lecture de contenu vidéo sur la piste.
- Correction gamma, calibration colorimétrique par fabricant et compensation photométrique avancée.
- Découverte automatique des dalles propriétaires.
- RDM ou configuration bidirectionnelle des contrôleurs de dalles.
- Simulation certifiée de puissance, alimentation, charge ou sécurité électrique.


## État d'implémentation — éditeur Stage3D

La branche de fonctionnalité contient maintenant une première interface d'édition dans Stage3D :

- Création d'une piste initialisée en grille 4 × 4.
- Réglage du nom, des rangées/colonnes, de la largeur/profondeur d'une dalle, de l'écart, de la position et de la rotation.
- Redimensionnement conservant l'identité, l'activation et le patch des dalles qui restent dans la grille ; les nouvelles dalles restent non patchées.
- Sélection d'une dalle par rangée et colonne, activation/désactivation, édition manuelle de l'univers et de l'adresse, et retrait du patch.
- Vérification des collisions DMX contre les fixtures existantes et les autres dalles de la piste avant l'application d'une adresse manuelle.
- Mise à jour des fixtures générées quand les dimensions ou la position de la piste changent.
- Rendu instancié et actualisation des couleurs depuis les valeurs du moteur.

Les tests unitaires couvrent aussi le redimensionnement avec conservation des identifiants et adresses des dalles conservées.

**Validation encore requise :** exécuter `npm run check`, vérifier les interactions dans l'application Electron, confirmer les performances avec une grille dense et tester sur un contrôleur RGBW réel. Aucune sortie physique n'est activée par ces changements.


## Effets spatiaux RGBW

Le moteur d'effets accepte désormais un ordre spatial de parcours des fixtures ciblées :

- **Patch** : conserve l'ordre historique du patch.
- **Rangées** : parcours horizontal, de gauche à droite.
- **Colonnes** : parcours vertical, de haut en bas.
- **Serpentin** : alterne le sens de parcours à chaque rangée.
- **Centre vers l'extérieur** : trie les dalles par distance au centre géométrique de la sélection.

Cet ordre est appliqué aux effets qui répartissent leur phase ou leur progression entre les fixtures, notamment les chenillards, arcs-en-ciel, vagues et cycles de couleurs. Le choix reste compatible avec les anciens projets grâce à la valeur par défaut « Patch ».

Dans l'éditeur Stage3D, chaque piste patchée propose cinq lancements rapides synchronisés au BPM : arc-en-ciel, chenillard serpentin, dégradé, pulsation et vague. Ils ciblent uniquement les dalles activées et effectivement patchées, via le moteur d'effets existant.


## Sélection directe et couleur individuelle

La scène 3D permet maintenant de cliquer directement sur une dalle du maillage instancié :

- Le picking utilise l'index d'instance Three.js pour retrouver l'identifiant stable de la dalle et sa piste.
- La dalle sélectionnée reçoit un contour cyan et son panneau d'édition s'ouvre automatiquement.
- La sélection est annulée lorsqu'un autre objet est sélectionné ou si la dalle disparaît après redimensionnement/suppression.
- Le panneau propose un sélecteur de couleur et applique la couleur via un effet `colorCycle` à couleur unique, ciblant uniquement la fixture de cette dalle.
- L'application de couleur est désactivée pour une dalle inactive ou non patchée ; aucune commande DMX directe ni sortie physique distincte n'est ajoutée.

Un test moteur vérifie qu'un effet à couleur unique reste constant et ne cible que la fixture RGBW sélectionnée.
