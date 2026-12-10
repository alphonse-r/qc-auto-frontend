<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, type RouteMeta } from 'vue-router'

import { ACCESS_LABELS, type AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

interface NavLink {
  label: string
  name: string
  section: NonNullable<RouteMeta['section']>
  icon: IconName
}

/** Le menu de chaque type d'accès (regles.md, section 10). */
const NAVIGATION: Record<AccessType, NavLink[]> = {
  operator: [
    { label: 'Mes alertes', name: 'my-violations', section: 'my-violations', icon: 'inbox' },
    // Les vidéos qui lui sont assignées dans un lot en cours (contrat 0.115).
    { label: 'Contrôler mes vidéos', name: 'my-videos', section: 'my-videos', icon: 'play' },
  ],
  // Ses projets d'abord, son écran d'arrivée (contrat 0.70) ; ses campagnes, en lecture
  // seule (contrat 0.65), et l'ensemble de leurs statistiques (contrat 0.69).
  projectManager: [
    { label: 'Projets', name: 'projects', section: 'projects', icon: 'folder' },
    { label: 'Lots', name: 'lots', section: 'lots', icon: 'layers' },
    { label: 'Réglages de contrôle', name: 'campaigns', section: 'campaigns', icon: 'target' },
    // Il ne lance que des essais (contrat 0.110, ADR 0009).
    { label: 'Lancer un essai', name: 'launch', section: 'launch', icon: 'play' },
    { label: 'Statistiques', name: 'stats', section: 'stats', icon: 'activity' },
  ],
  admin: [
    { label: 'Lots', name: 'lots', section: 'lots', icon: 'layers' },
    { label: 'Réglages de contrôle', name: 'campaigns', section: 'campaigns', icon: 'target' },
    { label: 'Projets', name: 'projects', section: 'projects', icon: 'folder' },
    { label: 'Lancer un contrôle', name: 'launch', section: 'launch', icon: 'play' },
    { label: 'Statistiques', name: 'stats', section: 'stats', icon: 'activity' },
    // Les personnes et leur blocage, pour l'admin seulement (contrat 0.104).
    { label: 'Utilisateurs', name: 'users', section: 'users', icon: 'user' },
  ],
}

const session = useSessionStore()
const route = useRoute()
const flow = useSessionFlow()

const links = computed(() => (session.access ? NAVIGATION[session.access] : []))

/** « page » sur l'écran du lien lui-même, « true » ailleurs dans sa rubrique. */
function ariaCurrent(link: NavLink): 'page' | 'true' | undefined {
  if (route.name === link.name) {
    return 'page'
  }
  return route.meta.section === link.section ? 'true' : undefined
}

/**
 * Les initiales de l'avatar : celles du nom, sinon la première lettre du type d'accès.
 * Jamais tirées de l'e-mail (regles.md, section 4). Décoratives : le nom est écrit à côté.
 */
const initials = computed(() => {
  const name = session.me?.name?.trim()
  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('')
  }
  return session.access ? ACCESS_LABELS[session.access].charAt(0) : ''
})

/** Le nom de la personne connectée, s'il est connu (jamais son e-mail), et son type d'accès. */
const personName = computed(() => session.me?.name?.trim() ?? '')
const accessLabel = computed(() => (session.access ? ACCESS_LABELS[session.access] : ''))

/** Se déconnecter : oublier le jeton, sans appel à l'API (ADR 0004). */
async function signOut(): Promise<void> {
  await flow.signOut()
}
</script>

<template>
  <header class="app-header sticky top-0 z-30 border-b border-slate-200 bg-white">
    <div
      class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8"
    >
      <!-- Le logo de QC-auto, variante sans devise : à cette hauteur, « ANNOTATION QUALITY
           CONTROL » serait illisible ; le logo complet est sur l'écran de connexion. Pas de
           logo IngeData ici : avec lui, le bloc de la personne passait sur une seconde ligne
           dans le menu de l'admin. 24 px de haut au plus : à 26 px, un nom long de la personne
           repasse sur une seconde ligne à partir de 1280 px, où les icônes du menu
           apparaissent (mesuré de 1000 à 1440 px). Le texte de remplacement garde le nom. -->
      <span class="app-name flex items-center py-0.5">
        <img
          src="/logo-qc-auto-en-tete.svg"
          alt="QC-auto"
          width="87"
          height="24"
          class="h-6 w-auto"
        />
      </span>

      <nav
        v-if="links.length > 0"
        aria-label="Navigation principale"
        class="order-last -mx-1 w-full overflow-x-auto sm:order-none sm:mx-0 sm:w-auto"
      >
        <ul class="flex items-center gap-1 px-1 sm:px-0">
          <li v-for="link in links" :key="link.name">
            <RouterLink v-slot="{ href, navigate }" :to="{ name: link.name }" custom>
              <a
                :href="href"
                :aria-current="ariaCurrent(link)"
                class="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap no-underline transition-colors"
                :class="
                  ariaCurrent(link)
                    ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                "
                @click="navigate"
                ><!-- Icônes cachées de 640 à 1279 px : le menu de l'admin y tient sur la ligne
                du nom de l'application, comme avant l'entrée « Utilisateurs ». --><AppIcon
                  :name="link.icon"
                  class="size-4 sm:max-xl:hidden"
                />{{ link.label }}</a
              >
            </RouterLink>
          </li>
        </ul>
      </nav>

      <div v-if="session.me" class="me ms-auto flex items-center gap-2">
        <!-- « Docs », pour les trois profils, comme une aide, pas une entrée du menu (maquette
             e13 : le menu de l'admin ne tient pas une septième entrée). Icône seule, comme
             « Se déconnecter » : le contenu plafonne à max-w-7xl, et le mot repoussait l'avatar
             sur une seconde ligne à toute largeur, mesuré à 1280, 1440 et 1600 (revue
             d'ux-designer). L'info-bulle et le lecteur d'écran disent « Docs ». -->
        <RouterLink
          :to="{ name: 'docs' }"
          class="docs-link btn btn-ghost btn-sm text-slate-600 no-underline"
          title="Docs"
          :aria-current="route.name === 'docs' ? 'page' : undefined"
          ><AppIcon name="file" class="size-4" /><span class="docs-word sr-only"
            >Docs</span
          ></RouterLink
        >
        <span
          class="hidden size-9 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white sm:grid"
          aria-hidden="true"
          data-test="avatar"
          >{{ initials }}</span
        >
        <!-- Le nom au-dessus, le type d'accès dessous (contrat 0.103) : la personne sait ce
             qu'elle peut faire. Lu « Nom · Type », sans e-mail ; le type seul quand il n'y a pas
             de nom ; sans type connu (profil que l'application ne prévoit pas), pas
             d'étiquette vide. Un nom long est coupé, lisible en entier au survol : sans
             limite, il repoussait ce bloc sur une seconde ligne. -->
        <span
          data-test="display-name"
          class="flex flex-col items-start gap-0.5 text-sm leading-tight font-medium text-slate-700"
          ><template v-if="personName"
            ><span class="person-name max-w-40 truncate" :title="personName">{{ personName }}</span
            ><span v-if="accessLabel" class="visually-hidden">{{ ' · ' }}</span></template
          ><span v-if="accessLabel" class="chip py-0.5 text-xs">{{ accessLabel }}</span></span
        >
        <!-- Icône seule : avec le menu de l'admin, le texte repoussait ce bloc sur une
             deuxième ligne, à toutes les largeurs puisque le contenu plafonne à max-w-7xl
             (revue d'ux-designer). Le nom reste lu par les lecteurs d'écran, et en info-bulle. -->
        <button
          type="button"
          class="btn btn-ghost btn-sm text-slate-600"
          title="Se déconnecter"
          @click="signOut"
        >
          <AppIcon name="log-out" class="size-4" /><span class="sr-only">Se déconnecter</span>
        </button>
      </div>
    </div>
  </header>
</template>
