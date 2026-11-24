<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import { recipientLabel } from '@/labels'

/** À qui l'alerte est destinée : libellé seul, sans couleur (regles.md, section 4). */
const props = defineProps<{ value: string | null }>()
const label = computed(() => recipientLabel(props.value))
</script>

<template>
  <span
    class="badge inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium whitespace-nowrap text-slate-700 ring-1 ring-slate-300 ring-inset"
  >
    <AppIcon name="user" class="size-3 text-slate-400" />{{ label.text }}
  </span>
</template>
