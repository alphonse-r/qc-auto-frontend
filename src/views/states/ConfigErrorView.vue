<script setup lang="ts">
/** La configuration est incomplète : l'application ne démarre pas, et dit pourquoi. */
defineProps<{ problem: string }>()
</script>

<template>
  <main id="contenu" class="content">
    <h1>Configuration incomplète</h1>
    <p role="alert">{{ problem }}</p>
    <p class="subtitle">Voir le fichier .env.example du dépôt.</p>
  </main>
</template>
