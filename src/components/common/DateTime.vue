<script setup lang="ts">
import { formatDate } from '@/labels/format'

/** Une date : « 14 nov. 2026, 10:32 » à l'heure locale, la date ISO complète en info-bulle. */
defineProps<{ value: string }>()
</script>

<template>
  <time :datetime="value" :title="value">{{ formatDate(value) }}</time>
</template>
