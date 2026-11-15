<script setup lang="ts">
import { useRoute } from 'vue-router'

/** Un écran pas encore construit : son titre, et rien d'autre. Chaque tâche remplace le sien. */
const route = useRoute()
</script>

<template>
  <h1 tabindex="-1">{{ route.meta.title }}</h1>
  <p class="subtitle">Écran en préparation.</p>
</template>
