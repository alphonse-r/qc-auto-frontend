# Image du frontend QC-auto (ADR 0011, plan docs/plans/deploiement-par-images-docker.md
# du dossier de l'équipe, §3). Deux étapes : Node construit dist/ et fabrique les
# en-têtes de sécurité ; l'image finale ne garde que dist/, ces en-têtes et un nginx qui
# tourne sans privilèges. Ni Node, ni node_modules, ni les sources n'y entrent.
#
# L'adresse de l'API est un chemin de la même origine (/api) : la même image sert sur
# n'importe quel serveur. Chaque image de base est épinglée par son empreinte ; la tâche
# du lundi de la CI dit quand une base plus récente existe.

# --- Construction ------------------------------------------------------------------
# La version exacte de .nvmrc.
FROM node:26.13.1-trixie-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS construction

WORKDIR /app

# Les dépendances d'abord, exactement celles du verrou, sans aucun script
# d'installation de paquet (en plus du .npmrc).
COPY package.json package-lock.json .npmrc .nvmrc ./
RUN npm ci --ignore-scripts

COPY . .

# Le build, sa vérification, puis les en-têtes de sécurité fabriqués depuis
# securite/en-tetes.json, sauf Strict-Transport-Security : HSTS reste au nginx de l'hôte,
# qui porte TLS (ADR 0011, D10). Le contrôle qui suit refuse qu'il en reste un.
ENV VITE_API_BASE_URL=/api
RUN npm run build \
    && node scripts/verifier-dist.mjs \
    && node scripts/en-tetes-nginx.mjs /api > en-tetes-complets.conf \
    && grep -v '^add_header Strict-Transport-Security ' en-tetes-complets.conf > en-tetes.conf \
    && ! grep -qi 'strict-transport-security' en-tetes.conf \
    && test "$(wc -l < en-tetes.conf)" -eq "$(($(wc -l < en-tetes-complets.conf) - 1))"

# --- Exécution ---------------------------------------------------------------------
# L'image officielle de nginx, variante Alpine « slim » (sans njs ni curl), en 1.30.8,
# la version de nginx.org prévue pour le serveur. Tant que nginx.org est bloqué depuis
# le serveur, celui-ci tourne le nginx d'Ubuntu (1.28.3) : sans effet sur cette image,
# qui vit dans son propre conteneur. nginxinc/nginx-unprivileged:1.30, d'abord
# retenue, n'est pas reconstruite à temps : elle portait nginx 1.30.6 et des paquets
# Debian non corrigés, et Trivy bloquait la PR. Mesuré le 2026-12-03 (Trivy 0.76.2),
# après mise à jour des paquets : alpine-slim, 0 faille, 43 Mo ; nginx-unprivileged
# Alpine, 6 hautes ou critiques sur nginx lui-même ; nginx-unprivileged Debian, aucune
# corrigeable mais nginx 1.30.6 et 322 Mo.
FROM nginx:1.30.8-alpine-slim@sha256:e9eaa7298465eab06d618c51556fdcf3fb5061f9ff40bd28ee898fbd7ee7f900

# Les correctifs publiés depuis la base, à chaque construction : une base épinglée par
# empreinte ne reçoit rien d'elle-même (la tâche du lundi dit quand une base plus
# récente existe ; Trivy refuse une faille corrigeable restée).
RUN apk upgrade --no-cache

# Notre nginx.conf remplace celui de l'image : sans root, sans écrire ailleurs que dans
# /tmp (le système de fichiers est en lecture seule au serveur), sur le port 8080.
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/qc-auto.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/en-tetes.conf /etc/nginx/qc-auto-en-tetes.conf
COPY --from=construction /app/dist /usr/share/nginx/html

# Le commit et le numéro de passage de la CI sont posés par la CI elle-même
# (`docker buildx build --label …`), sans argument de build.
LABEL org.opencontainers.image.title="qc-auto-frontend"

# L'utilisateur nginx de l'image (101), sans privilèges. nginx est lancé directement :
# les scripts de démarrage de l'image officielle, qui réécriraient la configuration,
# ne tournent pas.
USER 101
EXPOSE 8080
ENTRYPOINT ["nginx", "-g", "daemon off;"]
