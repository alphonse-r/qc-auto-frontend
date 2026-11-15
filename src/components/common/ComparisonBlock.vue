<script setup lang="ts">
import { RouterLink } from 'vue-router'

import type { Comparison } from '@/api/types'
import { formatNumber } from '@/labels/format'

/**
 * La comparaison au contrôle précédent (regles.md, section 3) : corrigées ↓, persistantes
 * =, nouvelles ↑, puis la phrase `summary` de l'API, affichée telle quelle.
 */
defineProps<{ comparison: Comparison }>()
</script>

<template>
  <div class="comparison">
    <div class="figures">
      <p class="figure fixed">
        <span class="value"
          ><span aria-hidden="true">↓ </span>{{ formatNumber(comparison.fixed) }}</span
        >
        <span class="caption">
          corrigées depuis le
          <RouterLink :to="{ name: 'run', params: { runId: comparison.previous_run_id } }"
            >n° {{ comparison.previous_run_id }}</RouterLink
          >
        </span>
      </p>
      <p class="figure">
        <span class="value"
          ><span aria-hidden="true">= </span>{{ formatNumber(comparison.persisting) }}</span
        >
        <span class="caption">persistantes</span>
      </p>
      <p class="figure new">
        <span class="value"
          ><span aria-hidden="true">↑ </span>{{ formatNumber(comparison.new) }}</span
        >
        <span class="caption">nouvelles</span>
      </p>
    </div>
    <p class="summary api-text">{{ comparison.summary }}</p>
  </div>
</template>

<style scoped>
.figures {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.figure {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  padding: 10px 14px;
  min-width: 150px;
  margin: 0;
}

.value {
  font-size: 26px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.caption {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.fixed .value {
  color: var(--color-success-text);
}

.new .value {
  color: var(--color-error-text);
}

.summary {
  color: var(--color-text-muted);
  margin: 8px 0 0;
}
</style>
