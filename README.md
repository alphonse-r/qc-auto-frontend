# qc-frontend

L'interface web de QC-auto, en Vue.js 3 (outil de build : Vite).

QC-auto contrôle automatiquement la qualité des annotations vidéo et dit, pour chaque
défaut, à qui l'alerte est destinée : annotateur, project manager ou développeur. Ce dépôt
contient l'écran qui affiche ces résultats, au-dessus de l'API du backend. Trois types
d'accès sont prévus : opérateur, project manager et admin.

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

## État

Le dépôt vient d'être créé : il ne contient encore que ce README et le `.gitignore`. Le
socle Vue sera posé sur une branche de travail, après validation du plan du frontend.

Tant que l'authentification du backend n'est pas livrée, l'interface se développe sur des
données fictives conformes au contrat d'API, et l'API n'écoute que sur `127.0.0.1`.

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
- Le fichier de verrouillage des dépendances (`package-lock.json`) sera commité : il
  fige les versions pour toute l'équipe et pour l'intégration continue.

Les contrôles automatiques (lint, tests, build, analyse des dépendances, recherche de
secrets) arriveront avec l'intégration continue du dépôt.

## Publication

Ce dépôt n'a pas de dépôt distant : les agents de l'équipe ne poussent rien. Le
propriétaire le publie lui-même, une fois :

1. Créer sur GitHub un dépôt vide `qc-frontend`, sans README, ni `.gitignore`, ni licence.
2. Depuis ce dossier :

   ```bash
   git remote add origin <URL du dépôt qc-frontend>
   git push -u origin main
   ```

3. Protéger `main` sur GitHub (pull request obligatoire), comme pour le backend.

Ensuite, chaque branche prête est poussée par le propriétaire, qui ouvre la pull request
et fusionne.
