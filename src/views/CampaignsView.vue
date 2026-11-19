<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { campaignName } from '@/labels/campaign'
import { formatNumber, formatRange, plural } from '@/labels/format'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E8 Campagnes, en lecture seule, pour l'admin et le project manager (contrat 0.33 et
 * 0.65). Le serveur ne rend au project manager que les campagnes de ses projets. Aucun
 * champ, aucun bouton d'action, aucun état : l'écriture attend ses routes.
 *
 * Le motif de lots est du texte : affiché tel quel, jamais interprété, et aucune liste de
 * lots n'en est déduite dans le navigateur.
 */
const api = useApi()
const session = useSessionStore()
const { offset, goTo } = usePageOffset()

const campaigns = useResource((signal) =>
  api.listCampaigns({ limit: PAGE_SIZE, offset: offset.value }, signal),
)

onMounted(() => void campaigns.reload())
watch(offset, () => void campaigns.reload())

/** Le serveur refuse la liste (403) : la ligne de compte d'une page précédente se tait. */
const refused = computed(() => campaigns.error.value?.kind === 'forbidden')

/** « 3 campagnes » sur une page, « Campagnes 51 à 100 sur 120 » sur plusieurs. */
function countLine(page: { total: number; limit: number; offset: number; count: number }) {
  return page.total > page.limit
    ? `Campagnes ${formatRange(page.offset, page.count, page.total)}`
    : plural(page.total, 'campagne', 'campagnes')
}
</script>

<template>
  <h1 tabindex="-1">Campagnes</h1>
  <p class="subtitle">
    Les consignes enregistrées pour chaque groupe de lots : règles désactivées et seuils. Lecture
    seule.
  </p>

  <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
  <p class="results" aria-live="polite" data-page-count tabindex="-1">
    <template v-if="campaigns.data.value && !refused">
      {{
        countLine({
          total: campaigns.data.value.total,
          limit: campaigns.data.value.limit,
          offset: campaigns.data.value.offset,
          count: campaigns.data.value.campaigns.length,
        })
      }}
    </template>
  </p>

  <LoadingState v-if="campaigns.loading.value" label="Chargement des campagnes…" />

  <!-- 403 du serveur : « accès refusé » sous le titre de l'écran (regles.md, section 7). -->
  <AccessDeniedView v-else-if="refused" :heading="false" />

  <ErrorState
    v-else-if="campaigns.error.value"
    :message="campaigns.error.value.message"
    :retryable="campaigns.error.value.retryable"
    @retry="campaigns.reload"
  />

  <template v-else-if="campaigns.data.value">
    <!-- Liste vide : pour le project manager, aucune campagne n'est liée à ses projets (ADR 0006). -->
    <EmptyState v-if="campaigns.data.value.total === 0">{{
      session.access === 'admin'
        ? 'Aucune campagne enregistrée.'
        : "Aucune campagne n'est liée à vos projets."
    }}</EmptyState>

    <template v-else>
      <TableScroll label="Tableau des campagnes">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Campagne</th>
              <th scope="col">Lots concernés (motif)</th>
              <th scope="col" class="num">Règles désactivées</th>
              <th scope="col" class="num">Seuils enregistrés</th>
              <th scope="col">Créée le</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="campaign in campaigns.data.value.campaigns" :key="campaign.id">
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
            </tr>
          </tbody>
        </table>
      </TableScroll>
      <PaginationBar
        :offset="campaigns.data.value.offset"
        :limit="campaigns.data.value.limit"
        :count="campaigns.data.value.campaigns.length"
        :total="campaigns.data.value.total"
        @change="goTo"
      />
    </template>
  </template>
</template>

<style scoped>
.results {
  font-size: var(--font-size-small);
  margin: 6px 0;
}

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
