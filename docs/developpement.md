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

Vue 3, TypeScript, Vite, Vue Router, Pinia, Vitest. Il n'y a pas de bibliothèque
de composants : les composants sont écrits ici, sur les éléments natifs du navigateur,
avec du CSS simple.

Trois types d'accès : opérateur (l'annotateur), project manager et admin. Les données
fictives conformes au contrat d'API (`src/mocks/`) servent à développer chaque écran sans
serveur ; elles ne sont jamais dans un build de production.

## Développer

Il faut Node.js 24 LTS (fichier `.nvmrc`). Sur le poste de l'équipe, Node est installé
hors du système, dans le dossier de travail : préfixer chaque commande par
`../.outils/avec-node`, par exemple `../.outils/avec-node npm ci`.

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

## Organisation

```
src/
  api/          types des réponses de l'API (d'après docs/api/contrat.md)
  auth/         types d'accès, permissions, session, garde de navigation
  components/   base/ (bouton…), common/ (états d'écran), layout/ (en-tête)
  mocks/        données fictives, chargées seulement avec VITE_API_MOCK=true
  router/       les écrans, leur adresse et à qui ils sont ouverts
  styles/       jetons de couleur et styles de base
  views/        un écran par fichier
tests/          aides de test (mountAs) et réglages de Vitest
```

## Dépendances

- Les dépendances d'exécution ont une version exacte dans `package.json` (sans `^` ni
  `~`) : aucune ne monte de version toute seule.
- Une montée de version d'une dépendance d'exécution se fait sur une branche `chore/` à
  part, relue, jamais au détour d'une autre tâche.
- `.npmrc` interdit les scripts d'installation des paquets (`ignore-scripts=true`).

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
  build comme picomatch arrivé dans le code envoyé au navigateur. Ses propres tests :
  `node --test scripts/verifier-dist.essai.mjs`.
- **Audit des dépendances** : `scripts/audit-npm.mjs` échoue à la moindre vulnérabilité
  d'une dépendance d'exécution, et à une vulnérabilité haute ou critique ailleurs. Seuls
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
  fournit (par exemple `.outils/avec-node git commit …` dans le dossier de travail de
  l'équipe).
- **Intégration continue** (`.github/workflows/ci.yml`, contrôle « controles ») : relance
  tout sur chaque pull request et sur `main`, avec Gitleaks sur tout l'historique et sur
  le build. Chaque lundi, les audits des dépendances tournent seuls. Les actions sont
  épinglées par l'empreinte de leur commit, le workflow ne lit que le dépôt et n'utilise
  aucun secret.
- **Version de Node** : celle de `.nvmrc`, exacte, la même en local et en CI.

## Publication

Le dépôt est publié sur GitHub, et `main` y est protégée : pull request obligatoire,
coche `controles` verte et branche à jour, comme pour le backend. Chaque branche prête
est poussée vers ce dépôt, part en pull request, et n'est fusionnée qu'avec la CI verte
et après relecture.
