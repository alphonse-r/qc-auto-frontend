<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

/** Le fil d'Ariane : « Lots › LOT_DEMO_01 › Contrôle n° 42 » (regles.md, section 4). */
defineProps<{ items: { label: string; to?: RouteLocationRaw }[] }>()
</script>

<template>
  <nav aria-label="Fil d'Ariane" class="breadcrumb">
    <ol>
      <li v-for="(item, index) in items" :key="index">
        <RouterLink v-if="item.to && index < items.length - 1" :to="item.to">{{
          item.label
        }}</RouterLink>
        <span v-else aria-current="page">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.breadcrumb {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
  margin-bottom: 8px;
}

ol {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  margin: 0;
  padding: 0;
}

li + li::before {
  content: '›';
  margin: 0 6px;
}
</style>
