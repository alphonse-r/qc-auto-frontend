<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { canConfigure, canStart } from '@/auth/campaignRights'
import { useSessionStore } from '@/auth/session'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import CampaignHistory from '@/components/campaigns/CampaignHistory.vue'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import DateTime from '@/components/common/DateTime.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { useResource } from '@/composables/useResource'
import { campaignName, linkedProjectText, referentialLabel, thresholdRows } from '@/labels/campaign'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E9 Campagne, en lecture seule, pour l'admin et pour le project manager de ses projets
 * (contrat 0.33, 0.34 et 0.65). La campagne est montrée telle qu'enregistrée : la table est
 * remplie à la main, et le serveur ne corrige rien. Un code de règle ou un seuil absent du
 * catalogue, ou une valeur qui n'est pas un nombre, s'affiche comme du texte et est signalé
 * comme non reconnu.
 *
 * Aucun champ, aucun bouton, aucun état : la modification et le démarrage attendent les
 * routes d'écriture. Le motif de lots est du texte, jamais interprété.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()

const campaignId = computed(() => Number(route.params.campaignId))
const campaign = useResource((signal) => api.getCampaign(campaignId.value, signal))
const catalogue = useResource((signal) => api.listRules(signal))

function reloadAll(): void {
  void campaign.reload()
  void catalogue.reload()
}

onMounted(reloadAll)

/** Le serveur refuse la campagne (403). Un refus du seul catalogue garde l'écran. */
const refused = computed(() => campaign.error.value?.kind === 'forbidden')

/** Le catalogue, ou null s'il est indisponible : rien n'est alors déclaré inconnu. */
const rules = computed(() => (catalogue.error.value ? null : (catalogue.data.value ?? null)))

const disabledRules = computed(() =>
  (campaign.data.value?.disabled_rules ?? []).map((code) => {
    const rule = rules.value?.find((candidate) => candidate.code === code) ?? null
    return { code, description: rule?.description ?? null, unknown: rules.value !== null && !rule }
  }),
)

/** Le titre : le nom, un repli s'il est vide, ou le numéro tant que la campagne charge. */
const title = computed(() =>
  campaign.data.value ? campaignName(campaign.data.value) : `Campagne n° ${campaignId.value}`,
)

const referential = computed(() =>
  referentialLabel(campaign.data.value?.referential_status ?? 'none'),
)

const thresholds = computed(() =>
  campaign.data.value ? thresholdRows(campaign.data.value.thresholds, rules.value) : null,
)
</script>

<template>
  <!-- Refusée par le serveur, la liste des campagnes l'est aussi : pas de lien vers elle. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Campagnes', to: { name: 'campaigns' } }, { label: title }]"
  />
  <h1 tabindex="-1">{{ title }}</h1>

  <LoadingState v-if="campaign.loading.value" label="Chargement de la campagne…" />

  <template v-else-if="campaign.error.value">
    <template v-if="campaign.error.value.kind === 'notFound'">
      <!-- Pour le project manager, une campagne qui n'est pas de ses projets répond comme une
           inconnue : l'écran n'affirme pas qu'elle n'existe pas (ADR 0005, S4 ; ADR 0006). -->
      <p v-if="session.access === 'admin'">Cette campagne n'existe pas ou n'existe plus.</p>
      <p v-else>Cette campagne est introuvable, ou ne vous est pas ouverte.</p>
      <p><RouterLink :to="{ name: 'campaigns' }">Retour aux campagnes</RouterLink></p>
    </template>
    <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
    <AccessDeniedView v-else-if="refused" :heading="false" />
    <ErrorState
      v-else
      :message="campaign.error.value.message"
      :retryable="campaign.error.value.retryable"
      @retry="campaign.reload"
    />
  </template>

  <template v-else-if="campaign.data.value">
    <ul class="context">
      <li>
        <CampaignState
          :state="campaign.data.value.state"
          :started-at="campaign.data.value.started_at"
          variant="sentence"
        />
      </li>
      <li v-if="campaign.data.value.dataset_pattern !== null">
        Lots dont le nom correspond au motif
        <code class="pattern">{{ campaign.data.value.dataset_pattern }}</code>
      </li>
      <li v-else>Aucun motif : la campagne n'est jamais déduite d'un nom de lot</li>
      <li>créée le <DateTime :value="campaign.data.value.created_at" /></li>
      <!-- Le serveur ne rend l'auteur qu'à l'admin, et rien pour une campagne d'avant. -->
      <li v-if="campaign.data.value.created_by">
        Créée par <LaunchedBy :value="campaign.data.value.created_by" />
      </li>
      <li class="api-text">
        Projet lié :
        {{
          linkedProjectText(campaign.data.value.platform, campaign.data.value.platform_project_id)
        }}
      </li>
      <li v-if="!referential.warning">{{ referential.text }}</li>
    </ul>
    <!-- Un référentiel illisible bloque le contrôle des lots : dit en toutes lettres (contrat 0.36). -->
    <p v-if="referential.warning" class="warning-block">
      <span aria-hidden="true">⚠ </span>{{ referential.text }}
    </p>
    <!-- Qui en a le droit la règle, et la démarre en préparation (contrats 0.79 et 0.82). -->
    <template v-if="canConfigure(campaign.data.value)">
      <p>
        <RouterLink :to="{ name: 'campaign-settings', params: { campaignId } }"
          >Configurer la campagne</RouterLink
        >
      </p>
      <p v-if="canStart(campaign.data.value)">
        <RouterLink :to="{ name: 'campaign-start', params: { campaignId } }"
          >Démarrer la campagne…</RouterLink
        >
      </p>
    </template>
    <p v-else class="help">Lecture seule.</p>
    <!-- Les statistiques : admin seulement, comme leurs routes (contrat 0.56). -->
    <p v-if="session.allows('campaign.stats')">
      <RouterLink :to="{ name: 'campaign-stats', params: { campaignId } }"
        >Statistiques de la campagne</RouterLink
      >
    </p>

    <p v-if="catalogue.error.value" class="notice" role="status">
      Le catalogue des règles est indisponible : les descriptions et les valeurs par défaut
      manquent.
    </p>

    <section aria-labelledby="disabled-title">
      <h2 id="disabled-title">Règles désactivées</h2>
      <p v-if="disabledRules.length === 0">Aucune règle désactivée.</p>
      <ul v-else class="rules">
        <li v-for="rule in disabledRules" :key="rule.code">
          <code>{{ rule.code }}</code>
          <span v-if="rule.description" class="description api-text">{{ rule.description }}</span>
          <span v-if="rule.unknown" class="remark">inconnu du catalogue</span>
        </li>
      </ul>
    </section>

    <section aria-labelledby="thresholds-title">
      <h2 id="thresholds-title">Seuils</h2>
      <p v-if="thresholds?.kind === 'unreadable'" class="remark-block">
        Seuils enregistrés sous une forme non reconnue :
        <code>{{ thresholds.text }}</code>
      </p>
      <p v-else-if="thresholds && thresholds.rows.length === 0">
        Aucun seuil enregistré : les valeurs par défaut s'appliquent.
      </p>
      <TableScroll v-else-if="thresholds" label="Tableau des seuils">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Règle</th>
              <th scope="col">Seuil</th>
              <th scope="col">Valeur enregistrée</th>
              <th scope="col">Valeur par défaut</th>
              <th scope="col">Remarque</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in thresholds.rows" :key="index">
              <td>
                <code>{{ row.rule }}</code>
                <span v-if="row.description" class="description api-text">{{
                  row.description
                }}</span>
              </td>
              <td>
                <code v-if="row.setting !== null">{{ row.setting }}</code>
                <span v-else class="none">–</span>
              </td>
              <td>
                <code class="value">{{ row.value }}</code>
              </td>
              <td>{{ row.defaultValue }}</td>
              <td>
                <span v-for="remark in row.remarks" :key="remark" class="remark">{{ remark }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </section>

    <CampaignHistory :campaign-id="campaignId" />
  </template>
</template>

<style scoped>
.context {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  padding: 0;
  margin: 0 0 4px;
  color: var(--color-text-muted);
}

.context li + li::before {
  content: '·';
  margin: 0 6px;
}

code,
.pattern {
  font-family: var(--font-mono);
  font-size: var(--font-size-small);
  overflow-wrap: anywhere;
}

.rules {
  padding-left: 18px;
}

.description {
  display: block;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.remark {
  display: block;
  font-size: var(--font-size-small);
  font-weight: 600;
}

.none {
  color: var(--color-text-muted);
}

.notice {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-action);
  padding: 8px 12px;
  border-radius: var(--radius);
}
.warning-block {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  background: var(--color-warning-background);
  padding: 8px 12px;
  border-radius: var(--radius);
}
</style>
