<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import AppIcon from '@/components/base/AppIcon.vue'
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
 * E8 Campagnes, en lecture seule, pour l'admin (contrat 0.33). Aucun champ, aucun bouton
 * d'action, aucun état : la création, la modification et le démarrage attendent D1 et D2.
 *
 * Le motif de lots est du texte : affiché tel quel, jamais interprété, et aucune liste de
 * lots n'en est déduite dans le navigateur.
 */
const api = useApi()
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
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">Campagnes</h1>
      <p class="subtitle">
        Les consignes enregistrées pour chaque groupe de lots : règles désactivées et seuils.
      </p>
    </div>
    <span class="chip self-start py-1"><AppIcon name="lock" class="size-3.5" />Lecture seule</span>
  </div>

  <section aria-labelledby="campaigns-title" class="card overflow-hidden">
    <div class="card-header">
      <h2 id="campaigns-title" class="section-title">Toutes les campagnes</h2>
      <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
      <p
        class="results text-sm text-slate-500 tabular-nums"
        aria-live="polite"
        data-page-count
        tabindex="-1"
      >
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
    </div>

    <div v-if="campaigns.loading.value" class="px-5">
      <LoadingState label="Chargement des campagnes…" />
    </div>

    <!-- 403 du serveur : « accès refusé » sous le titre de l'écran (regles.md, section 7). -->
    <div v-else-if="refused" class="px-5">
      <AccessDeniedView :heading="false" />
    </div>

    <div v-else-if="campaigns.error.value" class="px-5">
      <ErrorState
        :message="campaigns.error.value.message"
        :retryable="campaigns.error.value.retryable"
        @retry="campaigns.reload"
      />
    </div>

    <template v-else-if="campaigns.data.value">
      <div v-if="campaigns.data.value.total === 0" class="card-body">
        <EmptyState icon="folder">Aucune campagne enregistrée.</EmptyState>
      </div>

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
                <td class="min-w-48">
                  <RouterLink
                    :to="{ name: 'campaign', params: { campaignId: campaign.id } }"
                    class="inline-flex items-center gap-2 font-semibold text-slate-900 no-underline hover:text-brand-700 hover:underline"
                    ><AppIcon name="folder" class="size-4 shrink-0 text-slate-400" />{{
                      campaignName(campaign)
                    }}</RouterLink
                  >
                </td>
                <td>
                  <code v-if="campaign.dataset_pattern !== null" class="pattern code-chip">{{
                    campaign.dataset_pattern
                  }}</code>
                  <template v-else>
                    <span class="none text-slate-500 italic">aucun motif</span
                    ><span class="visually-hidden">, </span
                    ><span class="hint block text-xs text-slate-500"
                      >jamais déduite d'un nom de lot</span
                    >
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
        <div class="card-footer">
          <PaginationBar
            :offset="campaigns.data.value.offset"
            :limit="campaigns.data.value.limit"
            :count="campaigns.data.value.campaigns.length"
            :total="campaigns.data.value.total"
            @change="goTo"
          />
        </div>
      </template>
    </template>
  </section>
</template>
