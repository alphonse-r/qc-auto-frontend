<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'
</script>

<template>
  <!--
    Compte connu de l'API, mais sans type d'accès prévu dans le frontend (profil « client »,
    ou valeur inconnue). Aucun écran ne lui est ouvert.
  -->
  <div class="mx-auto max-w-lg py-12 text-center">
    <span
      class="mx-auto grid size-14 place-items-center rounded-2xl bg-slate-100 text-slate-500 ring-1 ring-slate-200"
    >
      <AppIcon name="compass" class="size-7" />
    </span>
    <h1 tabindex="-1" class="page-title mt-5">Accès non prévu</h1>
    <p class="mt-2 text-slate-600">
      Votre compte est reconnu, mais aucun écran de QC-auto n'est prévu pour ce type d'accès.
    </p>
    <p class="mt-1 text-slate-600">
      Si vous pensez que c'est une erreur, contactez l'administrateur de QC-auto.
    </p>
  </div>
</template>
