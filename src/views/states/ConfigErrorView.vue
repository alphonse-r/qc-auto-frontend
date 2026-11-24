<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'

/** La configuration est incomplète : l'application ne démarre pas, et dit pourquoi. */
defineProps<{ problem: string }>()
</script>

<template>
  <main id="contenu" class="content mx-auto max-w-xl px-4 py-16">
    <div class="card p-8">
      <span
        class="grid size-12 place-items-center rounded-2xl bg-yellow-50 text-yellow-600 ring-1 ring-yellow-100"
      >
        <AppIcon name="sliders" class="size-6" />
      </span>
      <h1 class="page-title mt-5">Configuration incomplète</h1>
      <p role="alert" class="callout callout-warning mt-4">{{ problem }}</p>
      <p class="subtitle mt-4 text-sm">Voir le fichier .env.example du dépôt.</p>
    </div>
  </main>
</template>
