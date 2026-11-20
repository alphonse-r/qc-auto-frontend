<script setup lang="ts">
import { RouterLink } from 'vue-router'

import type { CampaignSummary } from '@/api/types'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import DateTime from '@/components/common/DateTime.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { campaignName } from '@/labels/campaign'
import { formatNumber } from '@/labels/format'

/**
 * Le tableau des campagnes, une ligne par campagne menant à E9 : celui de E8, et celui de
 * l'écran d'un projet (plan frontend-projets.md). Le motif de lots est du texte, affiché
 * tel quel, jamais interprété. L'état, en dernière colonne (contrat 0.78).
 */
defineProps<{ campaigns: readonly CampaignSummary[] }>()
</script>

<template>
  <TableScroll label="Tableau des campagnes">
    <table class="data-table">
      <thead>
        <tr>
          <th scope="col">Campagne</th>
          <th scope="col">Lots concernés (motif)</th>
          <th scope="col" class="num">Règles désactivées</th>
          <th scope="col" class="num">Seuils enregistrés</th>
          <th scope="col">Créée le</th>
          <th scope="col">État</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="campaign in campaigns" :key="campaign.id">
          <td>
            <RouterLink :to="{ name: 'campaign', params: { campaignId: campaign.id } }">{{
              campaignName(campaign)
            }}</RouterLink>
          </td>
          <td>
            <code v-if="campaign.dataset_pattern !== null" class="pattern">{{
              campaign.dataset_pattern
            }}</code>
            <template v-else>
              <span class="none">aucun motif</span><span class="visually-hidden">, </span
              ><span class="hint">jamais déduite d'un nom de lot</span>
            </template>
          </td>
          <td class="num">{{ formatNumber(campaign.disabled_rules_count) }}</td>
          <td class="num">{{ formatNumber(campaign.thresholds_count) }}</td>
          <td><DateTime :value="campaign.created_at" /></td>
          <td><CampaignState :state="campaign.state" :started-at="campaign.started_at" /></td>
        </tr>
      </tbody>
    </table>
  </TableScroll>
</template>

<style scoped>
.pattern {
  font-family: var(--font-mono);
  font-size: var(--font-size-small);
  overflow-wrap: anywhere;
}

.none {
  color: var(--color-text-muted);
}

.hint {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
</style>
