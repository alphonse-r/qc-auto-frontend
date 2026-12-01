<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { toApiError } from '@/api/errors'
import type { CampaignDetail } from '@/api/types'
import { canStart } from '@/auth/campaignRights'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { campaignName } from '@/labels/campaign'
import { reasonProblem } from '@/labels/campaignForm'
import { projectLabel } from '@/labels/project'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Démarrer une campagne en préparation (ligne I, contrat 0.82 ; plan
 * frontend-campagnes-demarrage.md, section 2 et précisions 1, 2 et 7 d'architect). Le geste
 * est sans retour : la page est la confirmation. Elle relit la campagne à l'arrivée, dit en
 * texte ce qu'on démarre et ce que démarrer change, avec la règle de choix de la campagne
 * d'un lot et les campagnes démarrées qui pourraient partager ses lots. Elle ne calcule pas
 * quels lots deux motifs partagent : c'est le serveur qui choisit.
 *
 * Demandes à l'arrivée : le détail, puis une page de 1 000 campagnes (celles du projet, ou
 * toutes pour une campagne sans projet), une fois chacun. Le nom du projet vient de la
 * session ; arrivé par une adresse tapée, la page demande la liste des projets une fois,
 * comme l'écran d'un projet.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const names = useProjectNamesStore()

const campaignId = computed(() => Number(route.params.campaignId))
const campaign = useResource((signal) => api.getCampaign(campaignId.value, signal))
/** Les campagnes qui pourraient partager ses lots : celles de son projet, ou sans projet. */
const neighbours = useResource((signal) => {
  const project = campaign.data.value!.platform_project_id
  return api.listCampaigns(
    project === null ? { limit: 1000, offset: 0 } : { limit: 1000, offset: 0, project },
    signal,
  )
})
const projectList = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  return page
})

onMounted(() => void campaign.reload())

// La liste suit le détail : elle a besoin de son projet. Une fois, à son arrivée.
watch(
  () => campaign.data.value,
  (detail) => {
    if (detail === null || detail.state !== 'preparation') return
    void neighbours.reload()
    const project = detail.platform_project_id
    if (project !== null && !names.knows(project)) void projectList.reload()
  },
  { once: true },
)

const detail = computed(() => campaign.data.value)
const title = computed(() =>
  detail.value ? campaignName(detail.value) : `Réglages n° ${campaignId.value}`,
)

function projectText(current: CampaignDetail): string {
  const id = current.platform_project_id
  return id === null ? 'aucun' : projectLabel(names.nameOf(id), id)
}

/** Les autres campagnes démarrées, celles qui pourraient retenir les mêmes lots. */
const started = computed(() =>
  // La liste ne s'affiche qu'une fois arrivée.
  neighbours.data.value!.campaigns.filter(
    (c) =>
      c.id !== campaignId.value &&
      c.state === 'started' &&
      (detail.value!.platform_project_id !== null || c.platform_project_id === null),
  ),
)

const reason = ref('')
const reasonError = ref('')
const formError = ref<{ message: string } | null>(null)
const alreadyStarted = ref(false)
const refused = ref(false)
const gone = ref(false)
const sending = ref(false)

watch(reason, () => (reasonError.value = ''))

const MESSAGES = {
  invalid: "Les réglages n'ont pas été activés : le serveur refuse une valeur.",
  lost: "La réponse du serveur n'est pas arrivée : les réglages ont peut-être été activés. Regardez son état avant de renvoyer.",
} as const

async function submit(): Promise<void> {
  if (sending.value) return
  formError.value = null
  reasonError.value = reasonProblem(reason.value)
  if (reasonError.value) return
  sending.value = true
  try {
    await api.startCampaign(campaignId.value, reason.value === '' ? undefined : reason.value)
    // Une étape terminée ne se rejoue pas : « Retour » ne rouvre pas l'activation.
    await router.replace({ name: 'campaign', params: { campaignId: campaignId.value } })
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'invalid') {
      formError.value = { message: MESSAGES.invalid }
    } else if (error.kind === 'conflict') {
      alreadyStarted.value = true
    } else if (error.kind === 'notFound') {
      gone.value = true
    } else if (error.kind === 'forbidden') {
      refused.value = true
    } else if (error.kind === 'network' || error.kind === 'timeout') {
      formError.value = { message: MESSAGES.lost }
    } else {
      formError.value = { message: error.message }
    }
  } finally {
    sending.value = false
  }
}

/**
 * La liste des campagnes démarrées est affichée : « Démarrer » l'attend (revue d'architect,
 * section 10). Si elle ne vient pas, la page propose d'abord « Réessayer ».
 */
const listShown = computed(
  () =>
    neighbours.data.value !== null && !neighbours.loading.value && neighbours.error.value === null,
)

const blocked = computed(() => refused.value || campaign.error.value?.kind === 'forbidden')
const missing = computed(() => gone.value || campaign.error.value?.kind === 'notFound')
const startedAlready = computed(() => alreadyStarted.value || detail.value?.state === 'started')
/** Un droit que l'écran ne connaît pas ne démarre rien. */
const unknownRight = computed(() => detail.value !== null && !canStart(detail.value!))

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => missing.value,
  () => blocked.value || unknownRight.value,
)
</script>

<template>
  <BreadcrumbNav
    v-if="!blocked"
    :missing="missing"
    :items="[
      { label: 'Réglages de contrôle', to: { name: 'campaigns' } },
      { label: title, to: { name: 'campaign', params: { campaignId } } },
      { label: 'Activer les réglages' },
    ]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="play" class="size-5" /></span>
      <h1 tabindex="-1" class="page-title api-text">Activer les réglages · {{ title }}</h1>
    </div>
  </div>

  <AccessDeniedView v-if="blocked" :heading="false" />

  <EmptyState v-else-if="missing" icon="search">
    {{
      session.access === 'admin'
        ? "Ces réglages n'existent pas ou n'existent plus."
        : 'Ces réglages sont introuvables, ou ne vous sont pas ouverts.'
    }}
    <template #action>
      <RouterLink :to="{ name: 'campaigns' }" class="btn btn-secondary no-underline"
        ><AppIcon name="arrow-left" class="size-4" />Retour à la liste</RouterLink
      >
    </template>
  </EmptyState>

  <div v-else-if="startedAlready" class="callout callout-info items-start">
    <AppIcon name="info" class="callout-icon text-sky-600" />
    <div class="space-y-2">
      <!-- Après un 409 de l'activation, la phrase de l'écran, jamais le detail du serveur. -->
      <p>
        {{ alreadyStarted ? 'Réglages déjà activés.' : 'Ces réglages sont déjà actifs.' }}
      </p>
      <p>
        <RouterLink :to="{ name: 'campaign', params: { campaignId } }" class="font-semibold"
          >Retour aux réglages</RouterLink
        >
      </p>
    </div>
  </div>

  <ErrorState
    v-else-if="campaign.error.value"
    :message="campaign.error.value.message"
    :retryable="campaign.error.value.retryable"
    @retry="campaign.reload"
  />

  <LoadingState v-else-if="!detail" label="Chargement des réglages…" />

  <AccessDeniedView v-else-if="unknownRight" :heading="false" />

  <div v-else class="max-w-3xl space-y-8">
    <section aria-labelledby="start-what-title" class="card overflow-hidden">
      <div class="card-header">
        <h2 id="start-what-title" class="section-title">Ce que vous activez</h2>
      </div>
      <ul class="context card-body space-y-2 text-sm text-slate-700">
        <li class="api-text">Réglages : {{ campaignName(detail) }}</li>
        <li class="api-text">Projet : {{ projectText(detail) }}</li>
        <li v-if="detail.dataset_pattern !== null">
          Motif des noms de lots :
          <code class="pattern code-chip break-all">{{ detail.dataset_pattern }}</code>
        </li>
        <li v-else class="callout callout-warning">
          <AppIcon name="alert" class="callout-icon text-yellow-700" />Ces réglages n'ont pas de
          motif : ils ne s'appliqueront à aucun lot.
        </li>
      </ul>
    </section>

    <section aria-labelledby="start-effects-title" class="card overflow-hidden">
      <div class="card-header">
        <h2 id="start-effects-title" class="section-title">Ce que l'activation change</h2>
      </div>
      <div class="card-body space-y-3 text-sm text-slate-700">
        <p class="callout callout-warning font-medium">
          <AppIcon name="alert" class="callout-icon text-yellow-700" />L'activation est sans retour.
        </p>
        <p>
          Ces réglages s'appliquent aux lots dès le contrôle suivant. Les contrôles déjà enregistrés
          gardent les leurs.
        </p>
        <p>Ils entrent dans les statistiques.</p>
        <!-- La règle de choix, utile mais secondaire : repliée (proposition tranchée le
             2026-11-26). -->
        <details class="choice rounded-xl ring-1 ring-slate-200">
          <summary class="cursor-pointer px-4 py-3 font-medium text-slate-900">
            Ils peuvent reprendre des lots à d'autres réglages
          </summary>
          <div class="space-y-2 px-4 pb-4">
            <p>Quand plusieurs réglages actifs retiennent un même lot, le serveur choisit :</p>
            <ol class="list-decimal space-y-1 ps-5">
              <li>les réglages du projet du lot passent avant des réglages sans projet ;</li>
              <li>puis ceux dont le motif est le plus long ;</li>
              <li>puis ceux au plus petit identifiant.</li>
            </ol>
          </div>
        </details>
      </div>
    </section>

    <section aria-labelledby="start-neighbours-title" class="card overflow-hidden">
      <div class="card-header">
        <h2 id="start-neighbours-title" class="section-title">
          {{
            detail.platform_project_id === null
              ? 'Réglages actifs sans projet'
              : 'Réglages actifs du même projet'
          }}
        </h2>
      </div>
      <div class="card-body">
        <LoadingState v-if="neighbours.loading.value" label="Chargement de la liste…" />
        <ErrorState
          v-else-if="neighbours.error.value"
          :message="neighbours.error.value.message"
          :retryable="neighbours.error.value.retryable"
          @retry="neighbours.reload"
        />
        <template v-else-if="neighbours.data.value">
          <p v-if="started.length === 0" class="text-sm text-slate-600">
            {{
              detail.platform_project_id === null
                ? 'Aucun autre réglage actif sans projet.'
                : 'Aucun autre réglage actif dans ce projet.'
            }}
          </p>
          <ul v-else class="neighbours divide-y divide-slate-100 text-sm">
            <li v-for="other in started" :key="other.id" class="py-2 first:pt-0 last:pb-0">
              <span class="api-text font-medium text-slate-900">{{ campaignName(other) }}</span> ·
              <code v-if="other.dataset_pattern !== null" class="pattern code-chip break-all">{{
                other.dataset_pattern
              }}</code>
              <span v-else class="text-slate-600">aucun motif</span>
            </li>
          </ul>
        </template>
      </div>
    </section>

    <!-- « Activer les réglages » attend que la liste soit affichée : on n'active pas sans l'avoir lue. -->
    <form v-if="listShown" novalidate class="start card" @submit.prevent="submit">
      <div class="card-body space-y-5">
        <ErrorState v-if="formError" :message="formError.message" :retryable="false" />
        <BaseField v-model="reason" label="Raison (facultative)" :error="reasonError" />
      </div>
      <div class="card-footer">
        <BaseButton type="submit" variant="primary" :busy="sending" icon="play"
          >Activer les réglages</BaseButton
        >
      </div>
    </form>
  </div>
</template>
