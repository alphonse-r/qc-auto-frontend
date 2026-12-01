<script setup lang="ts">
import { RouterLink } from 'vue-router'

import type { CampaignSummary } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import DateTime from '@/components/common/DateTime.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { campaignName } from '@/labels/campaign'
import { formatNumber } from '@/labels/format'

/**
 * Le tableau des campagnes, une ligne par campagne menant à E9 : celui de E8, et celui de
 * l'écran d'un projet (plan frontend-projets.md). Le motif de lots est du texte, affiché
 * tel quel, jamais interprété. L'état, en deuxième colonne (contrat 0.78) : c'est ce
 * qu'on cherche d'abord (direction de design, proposition tranchée le 2026-11-26).
 */
defineProps<{ campaigns: readonly CampaignSummary[] }>()
</script>

<template>
  <TableScroll label="Tableau des réglages de contrôle">
    <table class="data-table">
      <thead>
        <tr>
          <th scope="col">Réglages de contrôle</th>
          <th scope="col">État</th>
          <th scope="col">Lots concernés (motif)</th>
          <th scope="col" class="num">Règles désactivées</th>
          <th scope="col" class="num">Seuils enregistrés</th>
          <th scope="col">Créée le</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="campaign in campaigns" :key="campaign.id">
          <td class="min-w-48">
            <RouterLink
              :to="{ name: 'campaign', params: { campaignId: campaign.id } }"
              class="inline-flex items-center gap-2 font-semibold text-slate-900 no-underline hover:text-brand-700 hover:underline"
              ><AppIcon name="target" class="size-4 shrink-0 text-slate-400" />{{
                campaignName(campaign)
              }}</RouterLink
            >
          </td>
          <td><CampaignState :state="campaign.state" :started-at="campaign.started_at" /></td>
          <td>
            <code v-if="campaign.dataset_pattern !== null" class="pattern code-chip">{{
              campaign.dataset_pattern
            }}</code>
            <template v-else>
              <span class="none text-slate-500 italic">aucun motif</span
              ><span class="visually-hidden">, </span
              ><span class="hint block text-xs text-slate-500">jamais déduite d'un nom de lot</span>
            </template>
          </td>
          <td class="num font-medium text-slate-900 tabular-nums">
            {{ formatNumber(campaign.disabled_rules_count) }}
          </td>
          <td class="num font-medium text-slate-900 tabular-nums">
            {{ formatNumber(campaign.thresholds_count) }}
          </td>
          <td class="whitespace-nowrap text-slate-600">
            <DateTime :value="campaign.created_at" />
          </td>
        </tr>
      </tbody>
    </table>
  </TableScroll>
</template>
