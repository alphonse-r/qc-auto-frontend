<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'

/**
 * Les deux onglets de « Utilisateurs » (maquette e12, section 1) : les personnes connectées
 * et les comptes de l'équipe. Des liens, pas des boutons : chacun a son adresse ; celui de
 * la page affichée porte `aria-current`.
 */
const route = useRoute()

const TABS = [
  { name: 'users', label: 'Personnes connectées' },
  { name: 'team-accounts', label: "Comptes de l'équipe" },
] as const
</script>

<template>
  <nav aria-label="Utilisateurs" class="users-tabs mb-5 border-b border-slate-200">
    <ul class="-mb-px flex flex-wrap gap-4">
      <li v-for="tab in TABS" :key="tab.name">
        <RouterLink
          :to="{ name: tab.name }"
          :aria-current="route.name === tab.name ? 'page' : undefined"
          class="inline-block border-b-2 px-1 py-2 text-sm font-medium no-underline"
          :class="
            route.name === tab.name
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          "
          >{{ tab.label }}</RouterLink
        >
      </li>
    </ul>
  </nav>
</template>
