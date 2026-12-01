<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import CampaignsTable from '@/components/campaigns/CampaignsTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { formatNumber, formatRange } from '@/labels/format'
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
    ? `Réglages de contrôle ${formatRange(page.offset, page.count, page.total)}`
    : `Réglages de contrôle : ${formatNumber(page.total)}`
}

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">Réglages de contrôle</h1>
      <p class="subtitle">
        Les consignes enregistrées pour chaque groupe de lots : règles désactivées et seuils.
      </p>
    </div>
    <!-- Refusé par le serveur, l'écran ne propose rien que le refus ne prévoit. -->
    <RouterLink
      v-if="session.allows('campaign.create') && !refused"
      :to="{ name: 'campaign-new' }"
      class="action-link self-start"
    >
      Nouveaux réglages de contrôle
    </RouterLink>
  </div>

  <section aria-labelledby="campaigns-title" class="card overflow-hidden">
    <div class="card-header">
      <h2 id="campaigns-title" class="section-title">Tous les réglages de contrôle</h2>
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
      <LoadingState label="Chargement de la liste…" />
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
      <!-- Liste vide : pour le project manager, aucune campagne n'est liée à ses projets (ADR 0006). -->
      <div v-if="campaigns.data.value.total === 0" class="card-body">
        <EmptyState icon="target">{{
          session.access === 'admin'
            ? 'Aucun réglage de contrôle enregistré.'
            : "Aucun réglage de contrôle n'est lié à vos projets."
        }}</EmptyState>
      </div>

      <template v-else>
        <CampaignsTable :campaigns="campaigns.data.value.campaigns" />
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
