<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, type RouteMeta } from 'vue-router'

import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import BaseButton from '@/components/base/BaseButton.vue'

interface NavLink {
  label: string
  name: string
  section: NonNullable<RouteMeta['section']>
}

/** Le menu de chaque type d'accès (regles.md, section 10). */
const NAVIGATION: Record<AccessType, NavLink[]> = {
  operator: [{ label: 'Mes alertes', name: 'my-violations', section: 'my-violations' }],
  // Ses projets d'abord, son écran d'arrivée (contrat 0.70) ; ses campagnes, en lecture
  // seule (contrat 0.65), et l'ensemble de leurs statistiques (contrat 0.69).
  projectManager: [
    { label: 'Projets', name: 'projects', section: 'projects' },
    { label: 'Lots', name: 'lots', section: 'lots' },
    { label: 'Campagnes', name: 'campaigns', section: 'campaigns' },
    { label: 'Statistiques', name: 'stats', section: 'stats' },
  ],
  admin: [
    { label: 'Lots', name: 'lots', section: 'lots' },
    { label: 'Campagnes', name: 'campaigns', section: 'campaigns' },
    { label: 'Projets', name: 'projects', section: 'projects' },
    { label: 'Lancer un contrôle', name: 'launch', section: 'launch' },
    { label: 'Statistiques', name: 'stats', section: 'stats' },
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

/** Se déconnecter : oublier le jeton, sans appel à l'API (ADR 0004). */
async function signOut(): Promise<void> {
  await flow.signOut()
}
</script>

<template>
  <header class="app-header">
    <span class="app-name">QC-auto</span>
    <nav v-if="links.length > 0" aria-label="Navigation principale">
      <RouterLink
        v-for="link in links"
        :key="link.name"
        v-slot="{ href, navigate }"
        :to="{ name: link.name }"
        custom
      >
        <a :href="href" :aria-current="ariaCurrent(link)" @click="navigate">{{ link.label }}</a>
      </RouterLink>
    </nav>
    <span v-if="session.me" class="me">
      <span data-test="display-name">{{ session.displayName }}</span>
      <BaseButton @click="signOut">Se déconnecter</BaseButton>
    </span>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 24px;
  padding: 10px 20px;
  background: var(--color-header-background);
  color: var(--color-header-text);
}

.app-name {
  font-weight: 700;
}

nav a {
  color: var(--color-header-text);
  margin-right: 16px;
  text-decoration: none;
}

nav a[aria-current] {
  text-decoration: underline;
  text-underline-offset: 4px;
}

/*
 * Sur le fond sombre de l'en-tête, le contour bleu du focus est presque invisible (1,96:1).
 * Tout ce qui reçoit le focus ici, liens et bouton « Se déconnecter », prend la couleur du
 * texte de l'en-tête (16,3:1), au-dessus du minimum de 3:1 (regles.md, section 9).
 */
.app-header :deep(:focus-visible) {
  outline-color: var(--color-header-text);
}

.me {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-small);
}
</style>
