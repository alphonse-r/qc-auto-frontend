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
# nginx publié par NGINX, déjà prévu pour tourner sans root, sur le port 8080
# (utilisateur 101). Choix justifié au plan (§3).
FROM nginxinc/nginx-unprivileged:1.30@sha256:ec0f7ecb1fbd84959ac114e65fb36074ffc97d4d51db0f18ee925162d889dcef

COPY nginx/qc-auto.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/en-tetes.conf /etc/nginx/qc-auto-en-tetes.conf
COPY --from=construction /app/dist /usr/share/nginx/html

# Le commit et le numéro de passage de la CI sont posés par la CI elle-même
# (`docker buildx build --label …`), sans argument de build.
LABEL org.opencontainers.image.title="qc-auto-frontend"

USER 101
EXPOSE 8080
