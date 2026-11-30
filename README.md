# qc-frontend

L'interface web de QC-auto.

QC-auto contrôle automatiquement la qualité des annotations vidéo et dit, pour chaque
défaut trouvé, à qui l'alerte est destinée : annotateur, project manager ou développeur.
Cette interface affiche ses résultats : les derniers contrôles, l'historique d'un lot, le
détail d'un contrôle et ses alertes, et les réglages de contrôle avec leurs règles
désactivées et leurs seuils. Elle sert aussi à lancer un contrôle.

Aujourd'hui, contre un vrai serveur, seul un compte admin lit les résultats. Les écrans
du project manager et de l'annotateur se voient sur les données d'exemple.

Le serveur (l'API et le moteur de contrôle) est dans un autre dépôt, `qc-backend`.

## Prérequis

- Node.js 26, la version exacte étant dans `.nvmrc`, et npm, qui vient avec.
- Pour brancher l'interface sur un vrai serveur : le backend `qc-backend`, installé et
  lancé comme son README l'explique.

## Installer

```bash
git clone <adresse du dépôt qc-frontend>
cd qc-frontend
npm ci
cp .env.example .env.development.local
```

`npm ci` installe exactement les versions du fichier `package-lock.json`. Le fichier
`.env.development.local` garde vos réglages ; git ne le suit pas.

## Lancer sur les données d'exemple

```bash
npm run dev
```

Ouvrez http://localhost:5173. L'interface tourne sans serveur, sur des données inventées.

Dans `.env.development.local`, `VITE_MOCK_ACCESS` choisit la personne connectée d'office :

| Valeur           | Ce que vous voyez                        |
| ---------------- | ---------------------------------------- |
| `admin`          | les écrans de l'admin (valeur du modèle) |
| `projectManager` | les écrans du project manager            |
| `operator`       | l'écran de l'annotateur, « Mes alertes » |
| vide             | l'écran de connexion                     |

Après un changement de ce fichier, arrêtez `npm run dev` (Ctrl+C) et relancez-le.

Sur l'écran de connexion, choisissez « Compte de l'équipe QC-auto ». Les comptes d'exemple :

| E-mail                            | Ce qui se passe                                      |
| --------------------------------- | ---------------------------------------------------- |
| `admin.demo@exemple.test`         | connexion en admin, avec n'importe quel mot de passe |
| `trop.de.tentatives@exemple.test` | refus « trop de tentatives »                         |
| `panne@exemple.test`              | service injoignable                                  |

## Lancer contre un serveur sur votre poste

1. Lancez le backend comme son README l'explique, avec dans son fichier `.env` la ligne
   `QC_CORS_ORIGINS=http://localhost:5173`. Sans elle, le navigateur refuse de lire ses
   réponses, et l'interface dit qu'elle ne peut pas joindre le serveur.
2. Dans `.env.development.local`, mettez l'adresse du backend dans `VITE_API_BASE_URL`.
   Lancé comme son README l'indique, il écoute sur `http://127.0.0.1:8000`. Dans le
   dossier de travail de l'équipe QC-auto, gardez plutôt l'adresse du modèle, sur le
   port 8010 : voir [docs/developpement.md](docs/developpement.md).
3. Lancez l'interface sur ce serveur, au lieu des données d'exemple :

   ```bash
   npm run dev:api
   ```

4. Ouvrez http://localhost:5173, choisissez « Compte de l'équipe QC-auto » et
   connectez-vous avec un compte admin du backend. Son README explique comment en créer
   un.

## Vérifier avant de proposer un changement

```bash
npm run check
```

Cette commande enchaîne le lint, la vérification des types, les tests, le build de
production, la vérification de ce build et les audits des dépendances. Tout doit être
vert.

## Si Node n'est pas dans votre PATH

Les commandes ci-dessus supposent `node` et `npm` dans le `PATH`. Dans le dossier de
travail de l'équipe QC-auto seulement, Node est installé à part : préfixez alors chaque
commande par l'enveloppe qui le fournit, par exemple `../.outils/avec-node npm ci`.

## Pour aller plus loin

[docs/developpement.md](docs/developpement.md) : toutes les commandes, le contrat
d'API, l'organisation du code, les dépendances, les règles du dépôt, les contrôles et la
publication.
