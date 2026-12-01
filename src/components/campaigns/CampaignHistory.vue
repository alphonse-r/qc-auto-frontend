<script setup lang="ts">
import { onMounted, watch } from 'vue'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import type { CampaignChange } from '@/api/types'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { campaignErrorText } from '@/labels/campaign'
import { formatThreshold } from '@/labels/campaignForm'

/**
 * L'historique des réglages d'une campagne, sur E9 (contrat 0.79 ; plan
 * frontend-campagnes-configuration.md, section 3) : une ligne par changement, du plus
 * récent au plus ancien, 50 par page (`?page=`). Il a son propre état d'erreur : le détail
 * reste affiché. Tout s'affiche comme du texte, valeurs inattendues comprises
 * (précision 7) ; aucun identifiant de collègue n'est montré au project manager.
 */
const props = defineProps<{ campaignId: number }>()
const session = useSessionStore()

const api = useApi()
const { offset, goTo } = usePageOffset()

const history = useResource((signal) =>
  api.listCampaignHistory(props.campaignId, { limit: PAGE_SIZE, offset: offset.value }, signal),
)

onMounted(() => void history.reload())
// Changer de page ne relit que l'historique.
watch(offset, () => void history.reload())

/** Une valeur reçue, en texte : null devient « – », un objet son écriture JSON. */
function shown(value: unknown): string {
  if (value === null || value === undefined) return '–'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

/** Un seuil : « défaut » pour null, un nombre à la française. */
function thresholdValue(value: unknown): string {
  if (value === null) return 'défaut'
  return typeof value === 'number' ? formatThreshold(value) : shown(value)
}

/** Ce qui a changé, en une phrase. Un champ inconnu reste lisible tel quel. */
function describe(change: CampaignChange): string {
  const code = change.rule_code ?? ''
  if (change.field === 'name')
    return `Nom : « ${shown(change.old_value)} » → « ${shown(change.new_value)} »`
  if (change.field === 'dataset_pattern') {
    return `Motif : « ${shown(change.old_value)} » → « ${shown(change.new_value)} »`
  }
  if (change.field === 'disabled_rule' && typeof change.new_value === 'boolean') {
    return `Règle ${code} ${change.new_value ? 'écartée' : 'reprise'}`
  }
  if (change.field === 'state' && change.new_value === 'started') return 'Réglages activés'
  // Des seuils enregistrés sous une forme inattendue, remis en forme (contrat 0.83).
  if (change.field === 'threshold' && change.param === null) {
    const target = change.rule_code === null ? 'Seuils' : `Seuils de ${code}`
    return `${target} remis en forme : « ${shown(change.old_value)} » → ${thresholdValue(change.new_value)}`
  }
  if (change.field === 'threshold') {
    return `Seuil ${change.param} de ${code} : ${thresholdValue(change.old_value)} → ${thresholdValue(change.new_value)}`
  }
  const target = [change.field, change.rule_code, change.param].filter(Boolean).join(' ')
  return `${target} : ${shown(change.old_value)} → ${shown(change.new_value)}`
}
</script>

<template>
  <section aria-labelledby="history-title" class="card overflow-hidden">
    <div class="card-header">
      <h2 id="history-title" class="section-title">Historique des réglages</h2>
    </div>
    <div v-if="history.loading.value || history.error.value" class="px-5">
      <LoadingState v-if="history.loading.value" label="Chargement de l'historique…" />
      <ErrorState
        v-else-if="history.error.value"
        :message="campaignErrorText(history.error.value, session.access)"
        :retryable="history.error.value.retryable"
        @retry="history.reload"
      />
    </div>
    <template v-else-if="history.data.value">
      <div v-if="history.data.value.total === 0" class="card-body">
        <EmptyState icon="history">Aucun changement enregistré.</EmptyState>
      </div>
      <template v-else>
        <TableScroll label="Tableau de l'historique des réglages">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Par</th>
                <th scope="col">Changement</th>
                <th scope="col">Raison</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(change, index) in history.data.value.changes" :key="index">
                <td class="whitespace-nowrap text-slate-600">
                  <DateTime :value="change.changed_at" />
                </td>
                <td>
                  <template v-if="change.by_caller">Vous</template>
                  <LaunchedBy v-else-if="change.changed_by" :value="change.changed_by" />
                  <template v-else>un autre responsable</template>
                </td>
                <td class="api-text">{{ describe(change) }}</td>
                <td class="api-text">{{ change.reason ?? '' }}</td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <div class="card-footer">
          <PaginationBar
            :offset="history.data.value.offset"
            :limit="history.data.value.limit"
            :count="history.data.value.changes.length"
            :total="history.data.value.total"
            @change="goTo"
          />
        </div>
      </template>
    </template>
  </section>
</template>
