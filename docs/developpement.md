# Développer qc-frontend

Ce document complète le [README](../README.md), qui dit à quoi sert l'interface et
comment l'installer et la lancer. Il s'adresse à ceux qui modifient le code.

La PR qui livre une fonction met le README à jour : il décrit ce que `main` sait faire
le jour même, rien de plus.

## Ce dépôt et le backend

- Le backend (API FastAPI, moteur de règles, base PostgreSQL) vit dans un autre dépôt,
  `qc-backend`. Les deux dépôts sont indépendants : ils ne partagent aucun fichier et
  aucun code.
- Ce qui les relie, c'est le **contrat d'API** : la liste des routes, de leurs paramètres
  et de leurs réponses. Il est tenu dans le dossier de travail de l'équipe
  (`docs/api/contrat.md`), et le backend publie la description technique de ses routes
  à l'adresse `/openapi.json`.
- Le frontend ne suppose rien d'autre du backend que ce contrat. Une donnée qui manque
  se demande au backend, elle ne se recalcule pas ici.

## La pile

Vue 3, TypeScript, Vite, Vue Router, Pinia, Vitest, Tailwind CSS. Il n'y a pas de
bibliothèque de composants : les composants sont écrits ici, sur les éléments natifs du
navigateur, stylés avec Tailwind CSS v4.

- Charte : la couleur de marque est le bleu IngeData (`#0064ff`, celui du logo), avec du gris
  ardoise ; vert, jaune et rouge seulement pour un état (réussite, avertissement, erreur).
  Ni orange, ni violet, ni dégradé dans l'interface : seul le logo de QC-auto a les siens.
  Le logo IngeData est sur l'écran de connexion, dont le panneau montre
  `public/connexion-ingedata.webp`, tiré de « IngeData vitual meeting background generic 1 »
  (carré recadré sous le logo, 1100 px, 21 Ko au lieu de 7,4 Mo) ; il n'est pas dans
  l'en-tête, où il faisait passer le bloc de la personne sur une seconde ligne dans le menu
  de l'admin. Les images sources, ce fond, « IngeData Logo Horizontal Blue » et la planche du
  logo de QC-auto, sont rangées dans `sources-images/`, hors de `public/` : elles ne sont pas
  copiées dans le build.
- Logo de QC-auto : trois SVG de `public/`, redessinés d'après la planche de la charte
  (`sources-images/QC-auto livrables de marque.jpg`, une image, sans original vectoriel).
  - Le QC, silhouette détourée dans la planche, en dégradé Bleu Cobalt `#1D4ED8`, Bleu
    Électrique `#2563EB` et Cyan Azure `#00D2FF`, avec ses ombres redessinées en arcs.
    « auto » en Poppins demi-gras, la devise « ANNOTATION QUALITY CONTROL » en Inter normal
    (licences OFL), changés en tracés : un SVG affiché en image ne lit pas les polices de la
    page. La devise de la planche, « AUTOMATED ANNOTATION QC », se lisait aussi « contrôle
    d'annotations automatiques » : elle est remplacée (décision du propriétaire,
    2026-12-09).
  - `logo-qc-auto-vertical.svg`, le logo complet, sur l'écran de connexion.
  - `logo-qc-auto-en-tete.svg`, le QC et « auto » sans la devise, illisible à cette taille,
    dans l'en-tête, à 24 px de haut au plus. Mesuré dans le menu de l'admin, de 1000 à
    1440 px : une ligne dès 1040 px sans nom de personne, dès 1140 px avec un nom long (160 px,
    sa largeur maximale) ; dès 26 px de haut, un nom long passe sur une seconde ligne à partir
    de 1280 px, où les icônes du menu apparaissent et où le contenu plafonne.
  - `favicon.svg`, l'icône de l'onglet : le QC en blanc sur un disque en dégradé.
  - Que des formes, des dégradés et des découpes qui se désignent entre eux : la
    vérification du build refuse tout autre contenu dans un SVG (voir « Contrôles »).
- Police : celle du système pour toute l'interface.
- Fond de l'application : une grille de points fixe en WebGL 2
  (`src/components/layout/DotGrid.vue`), portage en Vue du composant DotGrid de React Bits
  (licence MIT + Commons Clause, texte dans `dotGridEngine.LICENSE.md`). Figée (ni
  apparition, ni réaction au pointeur, ni onde au clic), gris ardoise à demi-opacité ;
  absente sans WebGL 2 (dont jsdom, pour les tests).
- Tailwind est compilé au build en une feuille `.css` servie par l'application : aucun style
  en ligne, aucun bloc `<style>` injecté, la CSP stricte reste inchangée. Les jetons (couleurs,
  polices, ombres) et les quelques classes partagées (carte, encadré, tableau, contrôle
  segmenté…) sont dans `src/styles/app.css` ; le reste s'écrit en classes dans les gabarits.
- Les icônes sont du SVG dessiné ici (`src/components/base/icons.ts`), toujours décoratives.
  Les graphiques donnent leurs longueurs en attributs SVG, jamais en `style`.
- Une classe utilisée comme repère par les tests (`.subtitle`, `.notice`…) ne doit pas porter
  le nom d'un utilitaire Tailwind (`fixed`, `hidden`, `block`…) : il s'appliquerait.

Trois types d'accès : opérateur (l'annotateur), project manager et admin. Les données
fictives conformes au contrat d'API (`src/mocks/`) servent à développer chaque écran sans
serveur ; elles ne sont jamais dans un build de production.

## Développer

Il faut Node.js 26 LTS (fichier `.nvmrc`). Sur le poste de l'équipe, Node est installé
hors du système, dans le dossier de travail : préfixer chaque commande par
`../.outils/avec-node26`, par exemple `../.outils/avec-node26 npm ci`.

```bash
npm ci                                    # installe exactement le fichier de verrouillage
cp .env.example .env.development.local    # puis adapter les valeurs
npm run dev                               # http://localhost:5173
```

| Commande             | Ce qu'elle fait                                                                     |
| -------------------- | ----------------------------------------------------------------------------------- |
| `npm run dev`        | serveur de développement, sur ce poste seulement                                    |
| `npm run dev:api`    | le même, branché sur l'API locale au lieu des données fictives (voir plus bas)      |
| `npm run build`      | build de production dans `dist/` (refusé avec `VITE_API_MOCK=true`)                 |
| `npm run preview`    | sert `dist/` tel quel, avec les en-têtes de sécurité de production                  |
| `npm run lint`       | ESLint, puis Prettier en vérification                                               |
| `npm run format`     | met le code en forme avec Prettier                                                  |
| `npm run type-check` | vérifie les types, fichiers `.vue` compris                                          |
| `npm run test`       | tests unitaires et de composants (Vitest) ; `npm run test:watch` en continu         |
| `npm run check`      | tout ce qui précède, puis les audits des dépendances : à lancer avant chaque commit |
| `npm run test:api`   | test de forme contre l'API locale, hors de `check` et de la CI (voir plus bas)      |

Les variables sont décrites dans `.env.example`. Aucune n'a de valeur par défaut pour
l'adresse de l'API. Sur le poste de l'équipe, l'API est sur `http://127.0.0.1:8010`,
jamais sur le port 8000, pris par un autre backend.

## Brancher sur l'API locale

Sur le poste de l'équipe, l'API locale est celle que lance devsecops, sur une base et un
lot fictifs. Ailleurs, le README dit comment brancher l'interface sur un backend lancé
à la main.

1. Lancer l'API de l'équipe par le script de devsecops, et seulement par lui. Il
   l'exécute depuis une copie figée du backend, dans un environnement vide (aucun `.env`,
   aucune variable d'IDAH), sur la base `qc_auto_frontend` du serveur de test et un lot
   fictif. En arrière-plan, garder son numéro pour l'arrêter :

   ```bash
   sh ../infra/local/api-pour-frontend.sh & PID=$!
   # …
   kill $PID
   ```

2. `npm run dev:api` : l'interface sur `http://localhost:5173`, contre l'API. Le compte
   est `admin.demo@exemple.test`. Son mot de passe est dans un fichier fourni avec l'API
   de l'équipe (voir `infra/README.md` du dossier de travail), à ne jamais afficher ni
   copier dans un message.

3. `npm run test:api` : le test de forme appelle les fonctions du client des écrans et
   compare chaque réponse réelle à celle des données fictives. Il refuse de tourner
   ailleurs que sur `http://127.0.0.1:8010`, et ne lance de contrôles que sur le lot
   fictif. Il lit deux chemins : le fichier du mot de passe ci-dessus, et le lot fictif.

   ```bash
   QC_API_MOT_DE_PASSE_FICHIER=<le fichier du mot de passe> \
   QC_API_LOT_FICTIF=../worktrees/api-frontend/lots-fictifs/LOT_SYNTHETIQUE.upd \
     npm run test:api
   ```

`POST /runs/dataset` et `POST /runs/entry` lisent IDAH : on ne les appelle pas contre
l'API locale, ni par l'écran ni par le test.

### Sur un poste sans le dossier de l'équipe

Sans `../infra` ni `../worktrees`, l'API se lance depuis le dépôt voisin
`../QC-auto-backend` (branche `feat/branchement-frontend` tant qu'elle n'est pas
fusionnée), sur `127.0.0.1:8010`. Une fois par poste, côté backend :

1. `.env` d'après `.env.example`, avec `QC_CORS_ORIGINS=http://localhost:5173`,
   `QC_DATA_DIR` (le dossier du lot fictif) et `QC_JETON_SECRET` (voir son README,
   « Se connecter depuis l'interface web ») ;
2. les migrations appliquées à la base, `010_frontend` comprise ;
3. le compte `admin.demo@exemple.test`, créé par `tools/compte_admin.py`, son mot de
   passe dans un fichier hors des dépôts (par exemple `../secrets/admin_demo_password`) ;
4. une campagne dont le motif correspond au lot fictif, sans quoi un contrôle est refusé.

Puis :

```bash
cd ../QC-auto-backend && uv run --env-file .env uvicorn qc_auto.api:app --host 127.0.0.1 --port 8010 --reload
npm run dev:api          # ici, ouvrir http://localhost:5173 (pas 127.0.0.1 : le CORS le refuse)
QC_API_MOT_DE_PASSE_FICHIER=../secrets/admin_demo_password \
QC_API_LOT_FICTIF=../lots-fictifs/LOT_SYNTHETIQUE.upd npm run test:api
```

Écart connu : les routes que le backend avait avant l'interface (`GET /rules`, le journal
d'un contrôle, ses vidéos, ses alertes, l'historique d'un lot) restent ouvertes sans jeton,
parce qu'IDAH les appelle sans compte de QC-auto ; le test « 401 sans jeton » échoue donc.
`GET /runs`, les campagnes et `GET /auth/me` exigent un compte.

## Organisation

```
src/
  api/          types des réponses de l'API (d'après docs/api/contrat.md)
  auth/         types d'accès, permissions, session, garde de navigation
  components/   base/ (bouton, champ, icônes), common/ (états d'écran, badges, indicateurs),
                layout/ (en-tête)
  mocks/        données fictives, chargées seulement avec VITE_API_MOCK=true
  router/       les écrans, leur adresse et à qui ils sont ouverts
  styles/       app.css : thème Tailwind (jetons) et classes partagées
  views/        un écran par fichier
tests/          aides de test (mountAs) et réglages de Vitest
```

## Dépendances

- Les dépendances d'exécution ont une version exacte dans `package.json` (sans `^` ni
  `~`) : aucune ne monte de version toute seule.
- Une montée de version d'une dépendance d'exécution se fait sur une branche `chore/` à
  part, relue, jamais au détour d'une autre tâche.
- `.npmrc` interdit les scripts d'installation des paquets (`ignore-scripts=true`).
- Un remplacement de version (`overrides` dans `package.json`), posé le 2026-11-27 : sous
  `js-beautify`, que `@vue/test-utils` tire pour `wrapper.html()`, `editorconfig` passe à
  `^4.0.1` et `glob` à `^14.0.6`. Les versions que `js-beautify` 2.0.3 demande tiraient
  `minimatch` 10 et `glob` 13, visés par deux avis (GHSA-g3hv-75wg-m249,
  GHSA-3g3m-2fjr-6pw4), et aucune version de `@vue/test-utils` ne les corrigeait. Seule la
  ligne de commande de `js-beautify` (`js/lib/cli.js`) charge ces deux paquets ; les tests
  ne l'appellent pas. À retirer dès qu'une version de `js-beautify` ou de `@vue/test-utils`
  demande d'elle-même des versions corrigées : `npm audit` doit rester à zéro sans lui.

## Règles du dépôt

- Jamais de commit sur `main`. Une branche par sujet, nommée `type/description` :
  `feat/`, `fix/`, `test/`, `docs/`, `chore/`, `refactor/`, `ci/`.
- Messages de commit en français, à l'infinitif (« Ajouter… », « Corriger… »), 72
  caractères au plus pour le titre, puis un paragraphe qui dit pourquoi.
- Aucun secret dans le dépôt. Les fichiers `.env` sont ignorés par git ; seul
  `.env.example`, sans vraie valeur, est commité.
- Attention : avec Vite, toute variable `VITE_…` est recopiée dans le code envoyé au
  navigateur. Elle est donc lisible par n'importe quel visiteur et ne doit jamais porter
  de secret (clé, mot de passe, jeton).
- Les réponses aux notes et les messages des règles sont du texte : ils s'affichent
  comme du texte, jamais comme du HTML.
- Aucun nom réel de campagne, de projet ou de lot, aucun e-mail dans le code, les tests
  ou les données fictives.
- Le fichier de verrouillage des dépendances (`package-lock.json`) est commité : il
  fige les versions pour toute l'équipe et pour l'intégration continue.

## Contrôles

`npm run check` enchaîne tous les contrôles, comme `tools/check.py` côté backend : lint
(ESLint et Prettier), types (vue-tsc), tests et couverture (Vitest), build de production,
vérification du build (`scripts/verifier-dist.mjs`), audits des dépendances et de leurs
signatures. Tout doit être vert avant de proposer une branche.

- **Vérification du build** : `scripts/verifier-dist.mjs` refuse un build qui embarque les
  données fictives, du script ou du style en ligne dans le HTML, ou des cartes des
  sources. Il refuse aussi une politique de sécurité du contenu (CSP) assouplie, ou un
  en-tête non prévu, dans `securite/en-tetes.json`, et toute variable au nom de secret
  dans `.env.example` (une variable `VITE_…` finit dans le navigateur), et un outil de
  build comme picomatch arrivé dans le code envoyé au navigateur. Dans un SVG, il refuse
  script, attribut d'événement, `foreignObject`, style, déclaration d'entités, et tout
  lien ou `url()` qui sort du fichier : un SVG ouvert à sa propre adresse exécuterait ses
  scripts sur l'origine de l'application. Ses propres tests :
  `node --test scripts/verifier-dist.essai.mjs`.
- **Audit des dépendances** : `scripts/audit-npm.mjs` échoue à la moindre vulnérabilité,
  dépendances de développement comprises (aucun paquet vulnérable, même en
  développement : demande du propriétaire du 2026-11-27). Seuls
  les avis listés dans `securite/audit-exceptions.json` n'y comptent pas. Chacun porte sa
  raison, sa preuve, la décision du propriétaire qui l'accepte et une expiration à
  31 jours au plus de cette décision. L'exception tombe d'elle-même à expiration, dès
  qu'un correctif sans saut de version majeure paraît, ou si l'avis change : le script
  échoue alors. Il échoue aussi sur tout ce qu'il ne comprend pas. Ses propres tests :
  `node --test scripts/audit-npm.essai.mjs`.
- **En-têtes de sécurité** : définis une seule fois, dans `securite/en-tetes.json`, et
  servis tels quels par `vite preview` comme par le serveur de production
  (`scripts/en-tetes-nginx.mjs`). La CSP n'autorise que les scripts et les styles de
  l'application, et des connexions vers la seule adresse de l'API.
- **Hooks Git**, à activer une fois par copie du dépôt : `git config core.hooksPath .githooks`.
  Avant chaque commit : Gitleaks sur ce qui est indexé, puis `npm run lint`. Avant chaque
  push : `npm run check`. Ne jamais les contourner (`--no-verify`). Il faut Gitleaks
  (https://github.com/gitleaks/gitleaks#installing) et Node dans le `PATH` ; sur un poste
  où Node n'est pas installé dans le système, lancer git à travers l'enveloppe qui le
  fournit (par exemple `.outils/avec-node26 git commit …` dans le dossier de travail de
  l'équipe).
- **Intégration continue** (`.github/workflows/ci.yml`, contrôle « controles ») : relance
  tout sur chaque pull request et sur `main`, avec Gitleaks sur tout l'historique et sur
  le build. Les étapes de `npm run check` y sont réparties en quatre travaux qui tournent
  en même temps (`tests`, `qualite`, `build-et-audits`, `image`) ; le travail `controles`
  attend les quatre et ne réussit que s'ils ont réussi. `scripts/etapes-ci.mjs`, lancé par
  `npm run check` et par la CI, vérifie que la CI lance chaque étape de `check`, une
  fois et une seule : une étape ajoutée à `check` doit l'être aussi au workflow. Une
  nouvelle poussée sur une pull request annule l'exécution en cours de la même pull
  request. Chaque lundi, les audits des dépendances tournent seuls. Les actions sont
  épinglées par l'empreinte de leur commit. Aucun travail d'une pull request ne lit de
  secret : seul le jeton du registre existe, et seuls `publier` (sur `main`) et
  `images-du-lundi` le lisent (voir « L'image du frontend »).
- **Version de Node** : celle de `.nvmrc`, exacte, la même en local et en CI.

## L'image du frontend

Le serveur sert le frontend depuis une **image Docker** : une archive figée qui ne
contient que `dist/`, un nginx qui tourne sans privilèges (image officielle `nginx`,
variante Alpine _slim_, paquets mis à jour à chaque construction ; port 8080, utilisateur
101, configuration dans `nginx/`) et
les en-têtes de sécurité fabriqués au build (`Dockerfile` et `nginx/qc-auto.conf`,
décision ADR 0011 du dossier de l'équipe). L'adresse de l'API y est `/api`, un chemin de
la même origine : la même image sert sur n'importe quel serveur.

- **Ce qui reste au nginx du serveur**, devant l'image : TLS et HSTS, la taille des
  envois, les limites de débit, le journal masqué. L'image pose les autres en-têtes de
  `securite/en-tetes.json`, une seule fois, et le repli de l'interface : une route comme
  `/campagnes/12` reçoit `index.html`. `index.html` n'est jamais gardé en cache ; les
  fichiers de `assets/`, dont le nom change avec le contenu, le sont un an.
- **Sur chaque pull request, travail `image`** : `scripts/verifier-ci.mjs` contrôle le
  fichier de CI lui-même (qui a le droit de signer, qui lit le jeton, l'ordre de la
  publication) et les exceptions de Trivy (`.trivyignore.yaml`, chacune avec sa raison
  et une fin à 30 jours au plus) ; l'image se construit depuis le dépôt tout juste
  récupéré (seul ce que Git versionne peut y entrer, `.dockerignore` est une liste
  permise) ; `scripts/verifier-image.mjs` l'ouvre et échoue s'il y trouve
  `node_modules/`, `.git`, un `.env`, des sources ou des tests, ou un utilisateur qui
  n'est pas un numéro non nul, avec son témoin ; le conteneur durci est lancé, et chaque
  en-tête doit y arriver une fois, sans HSTS ; Trivy échoue pour une faille haute ou
  critique qui a un correctif. Rien n'est poussé.
- **Sur `main`, travail `publier`**, dans cet ordre imposé : construire et pousser
  `frontend-sha-<commit>`, tirer l'image poussée par son empreinte et la contrôler de
  nouveau, la signer sans clé (cosign, identité de la CI), et seulement alors déplacer
  `frontend-main`. Puis la garde (`scripts/garde-du-registre.mjs`) ne garde que les 3
  dernières images `frontend-…`, à blanc tant que la variable `REGISTRE_GARDE` de
  l'environnement GitHub `registre` ne vaut pas `active`.
- **Le lundi, travail `images-du-lundi`** : Trivy de nouveau sur l'image en service, et
  chaque image de base du `Dockerfile` comparée à ce que son tag désigne aujourd'hui.

Construire l'image sur un poste, depuis ce que Git versionne :

```bash
git archive HEAD | docker build -t qc-auto-frontend:essai -
node scripts/verifier-image.mjs qc-auto-frontend:essai
```

## Publication

Le dépôt est publié sur GitHub, et `main` y est protégée : pull request obligatoire,
coche `controles` verte et branche à jour, comme pour le backend. Chaque branche prête
est poussée vers ce dépôt, part en pull request, et n'est fusionnée qu'avec la CI verte
et après relecture.
