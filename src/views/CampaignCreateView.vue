<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { toApiError } from '@/api/errors'
import type { ProjectSummary } from '@/api/types'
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
import {
  CAMPAIGN_FORM_MESSAGES,
  nameProblem,
  PATTERN_HELP,
  patternProblem,
} from '@/labels/campaignForm'
import { isProjectId, projectChoices } from '@/labels/project'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Créer une campagne (ligne I, contrat 0.80 ; plan frontend-campagnes-creation.md, sections
 * 2 et 8). Ouvert au project manager et à l'admin (`campaign.create`, ADR 0006).
 *
 * - Le project manager choisit parmi ses projets (`GET /projects`), jamais « sans projet ».
 *   L'admin choisit dans la même liste, qui porte tous les projets que lit la clé du
 *   serveur (contrat 0.133), ou saisit l'identifiant d'un autre projet, que le serveur ne
 *   vérifie pas auprès d'IDAH, ou coche « Sans projet » : `platform_project_id` part
 *   toujours, `null` compris. Chaque projet se montre par son nom et son identifiant
 *   abrégé, l'identifiant complet sous la liste une fois choisi (décision du propriétaire
 *   du 2026-12-10) : il ne se modifie plus ensuite.
 * - Vérifié avant l'envoi pour une réponse immédiate, jamais plus sévèrement que le
 *   serveur : les longueurs en points de code (`[...texte].length`), aucun `maxlength`. Le
 *   serveur reste juge, par son 422, dont la liste d'erreurs n'est pas lue : elle recopie
 *   la valeur envoyée.
 * - Ce qui est tapé reste dans l'écran : ni adresse, ni stockage, ni console. En
 *   production, un nom de campagne est un nom réel.
 * - Rien ne part de lui-même : un envoi est un clic, et une réponse perdue le dit, puisque
 *   la campagne a peut-être été créée.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const names = useProjectNamesStore()

const isAdmin = computed(() => session.access === 'admin')

/** Contrat 0.133 : IDAH n'a pas rendu tous ses projets à l'admin ; lu strictement. */
const incomplete = ref(false)

/** Les projets de l'appelant : ceux du project manager, tous ceux que lit l'admin. */
const projects = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  incomplete.value = page.incomplete === true
  return page.projects
})
const choices = computed(() => projectChoices(projects.data.value ?? []))

/**
 * La valeur de « Autre projet », pour l'admin : « @ » n'entre dans aucun identifiant de
 * projet, elle ne peut donc en désigner aucun.
 */
const OTHER_PROJECT = '@autre'

const name = ref('')
const pattern = ref('')
/** Le choix de la liste : rien (`''`), l'identifiant d'un projet, ou `OTHER_PROJECT`. */
const chosen = ref('')
/** L'identifiant que l'admin saisit après « Autre projet ». */
const typedProjectId = ref('')
const withoutProject = ref(false)

/** L'admin saisit un identifiant au lieu de choisir dans la liste. */
const typing = computed(() => isAdmin.value && chosen.value === OTHER_PROJECT)
/**
 * L'identifiant qui part : celui de la liste, ou celui que l'admin a saisi. Le project
 * manager n'a ni « Autre projet » ni saisie : `typedProjectId` reste vide pour lui.
 */
const projectId = computed(() =>
  chosen.value === OTHER_PROJECT ? typedProjectId.value : chosen.value,
)
/** Un projet choisi dans la liste : son identifiant complet se montre sous elle. */
const chosenFromList = computed(() => (chosen.value === OTHER_PROJECT ? '' : chosen.value))

/** `?projet=` : lu une fois à l'arrivée, gardé seulement s'il a la forme d'un identifiant. */
const requestedProject = isProjectId(route.query.projet) ? route.query.projet : null
// L'admin : saisi d'avance comme « Autre projet », la liste n'étant pas encore là.
if (isAdmin.value && requestedProject !== null) {
  chosen.value = OTHER_PROJECT
  typedProjectId.value = requestedProject
}

onMounted(() => void projects.reload())

// Le projet demandé est choisi dans la liste s'il y est : pour le project manager, s'il
// est l'un des siens, sinon le choix reste à faire, sans message (précision 8) ; pour
// l'admin, si rien n'a changé depuis l'arrivée, sinon sa saisie reste. Une seule fois :
// la liste relue après un 404 ne choisit rien à sa place.
// La liste ne revient jamais à null : le premier changement est son arrivée.
watch(
  () => projects.data.value,
  (list) => {
    if (!list!.some((p) => p.platform_project_id === requestedProject)) return
    if (!isAdmin.value) {
      chosen.value = requestedProject!
    } else if (chosen.value === OTHER_PROJECT && typedProjectId.value === requestedProject) {
      chosen.value = requestedProject
      typedProjectId.value = ''
    }
  },
  { once: true },
)

const nameError = ref('')
const patternError = ref('')
const projectError = ref('')
/** Le refus de tout le formulaire, en tête ; `lost` quand la réponse n'est pas arrivée. */
const formError = ref<{ message: string; lost: boolean } | null>(null)
const refused = ref(false)
const sending = ref(false)

// Un refus sous un champ disparaît quand ce champ change (précision 6).
watch(name, () => (nameError.value = ''))
watch(pattern, () => (patternError.value = ''))
watch([chosen, typedProjectId, withoutProject], () => (projectError.value = ''))

const MESSAGES = {
  project: {
    choose: 'Choisissez un projet.',
    adminChoose: 'Choisissez un projet, ou cochez « Sans projet ».',
    adminType: 'Indiquez un identifiant de projet, ou cochez « Sans projet ».',
    form: 'Un identifiant de projet compte de 1 à 64 lettres sans accent, chiffres, « - » ou « _ ».',
    unknown: "Ce projet ne vous est pas ouvert, ou n'existe plus. Choisissez-en un autre.",
  },
  invalid:
    "Les réglages n'ont pas été créés : le serveur refuse une valeur. Vérifiez le nom et le motif.",
  lost: "La réponse du serveur n'est pas arrivée : les réglages ont peut-être été créés. Regardez la liste avant de renvoyer.",
} as const

/** Ce que l'écran vérifie avant l'envoi ; vrai si tout passe. */
function validate(): boolean {
  nameError.value = nameProblem(name.value)
  patternError.value = patternProblem(pattern.value)
  if (!isAdmin.value) {
    projectError.value = projectId.value === '' ? MESSAGES.project.choose : ''
  } else if (!withoutProject.value) {
    projectError.value =
      chosen.value === ''
        ? MESSAGES.project.adminChoose
        : typing.value && typedProjectId.value === ''
          ? MESSAGES.project.adminType
          : !isProjectId(projectId.value)
            ? MESSAGES.project.form
            : ''
  }
  return !nameError.value && !patternError.value && !projectError.value
}

const nameField = useTemplateRef<InstanceType<typeof BaseField>>('nameField')
const patternField = useTemplateRef<InstanceType<typeof BaseField>>('patternField')
const projectSelect = useTemplateRef<HTMLSelectElement>('projectSelect')
const projectInput = useTemplateRef<HTMLInputElement>('projectInput')

/** Le champ du projet : la saisie de l'admin s'il a choisi « Autre projet », sinon la liste. */
function focusProject(): void {
  if (typing.value) projectInput.value?.focus()
  else projectSelect.value?.focus()
}

/** Le focus va sur le premier champ à corriger. */
function focusFirstError(): void {
  if (nameError.value) nameField.value?.focus()
  else if (patternError.value) patternField.value?.focus()
  else focusProject()
}

/**
 * Le 404 du serveur : le projet est inconnu, ou n'est plus l'un des siens. La liste est
 * relue ; si elle ne contient plus un projet choisi dans la liste, l'écran n'envoie que ce
 * qu'il montre : le choix du project manager revient à vide, celui de l'admin passe en
 * saisie, l'identifiant gardé. La phrase est posée après, puisque changer le choix
 * l'efface. Elle ne vaut que pour le projet envoyé : choisi pendant la relecture, un autre
 * projet ne reçoit ni la phrase ni le focus (plan frontend-campagnes-configuration.md,
 * section 4).
 */
async function refuseProject(): Promise<void> {
  const sent = projectId.value
  await projects.reload()
  if (projectId.value !== sent) return
  const listed = (projects.data.value ?? []).some((p) => p.platform_project_id === sent)
  if (!listed && chosen.value !== OTHER_PROJECT) {
    if (isAdmin.value) {
      typedProjectId.value = sent
      chosen.value = OTHER_PROJECT
    } else {
      chosen.value = ''
    }
    await nextTick()
  }
  projectError.value = MESSAGES.project.unknown
  focusProject()
}

async function submit(): Promise<void> {
  if (sending.value) return
  // Chaque envoi efface le refus précédent (précision 6).
  formError.value = null
  if (!validate()) {
    focusFirstError()
    return
  }
  sending.value = true
  try {
    const created = await api.createCampaign({
      name: name.value,
      dataset_pattern: pattern.value,
      platform_project_id: isAdmin.value && withoutProject.value ? null : projectId.value,
    })
    // Une étape terminée ne se rejoue pas : « Retour » ne rouvre pas le formulaire.
    await router.replace({ name: 'campaign', params: { campaignId: created.id } })
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'invalid') {
      formError.value = { message: MESSAGES.invalid, lost: false }
    } else if (error.kind === 'notFound') {
      await refuseProject()
    } else if (error.kind === 'conflict') {
      nameError.value = CAMPAIGN_FORM_MESSAGES.name.taken
      // Le texte sous le champ n'est annoncé qu'avec le focus, comme avant l'envoi.
      nameField.value?.focus()
    } else if (error.kind === 'forbidden') {
      refused.value = true
    } else if (error.kind === 'network' || error.kind === 'timeout') {
      formError.value = { message: MESSAGES.lost, lost: true }
    } else {
      formError.value = { message: error.message, lost: false }
    }
  } finally {
    sending.value = false
  }
}

/** Le project manager attend sa liste avant le formulaire ; l'admin, jamais. */
const waitingForProjects = computed(() => !isAdmin.value && projects.data.value === null)
const projectsRefused = computed(
  () => waitingForProjects.value && projects.error.value?.kind === 'forbidden',
)
const hidden = computed(() => refused.value || projectsRefused.value)

/** L'admin : un identifiant saisi, bien formé, absent de la liste lue, sans blocage. */
const unknownToAdmin = computed(() => {
  const list = projects.data.value
  return (
    typing.value &&
    !withoutProject.value &&
    list !== null &&
    isProjectId(typedProjectId.value) &&
    !list.some((p: ProjectSummary) => p.platform_project_id === typedProjectId.value)
  )
})

const projectFieldId = useId()
const projectHelpId = `${projectFieldId}-aide`
const projectIncompleteId = `${projectFieldId}-incomplete`
const projectWarningId = `${projectFieldId}-avertissement`
const projectErrorId = `${projectFieldId}-erreur`
const typedFieldId = useId()
const withoutProjectId = useId()
/** Ce que la liste annonce : son aide, la liste incomplète, et son refus hors saisie. */
const selectDescribedBy = computed(
  () =>
    [
      isAdmin.value || chosenFromList.value ? projectHelpId : '',
      isAdmin.value && incomplete.value ? projectIncompleteId : '',
      projectError.value && !typing.value ? projectErrorId : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined,
)
/** Ce que la saisie annonce : l'avertissement d'un projet absent de la liste, son refus. */
const inputDescribedBy = computed(
  () =>
    [unknownToAdmin.value ? projectWarningId : '', projectError.value ? projectErrorId : '']
      .filter(Boolean)
      .join(' ') || undefined,
)

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => hidden.value,
)
</script>

<template>
  <BreadcrumbNav
    v-if="!hidden"
    :items="[
      { label: 'Réglages de contrôle', to: { name: 'campaigns' } },
      { label: 'Nouveaux réglages de contrôle' },
    ]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">Nouveaux réglages de contrôle</h1>
    </div>
  </div>

  <!-- 403 du serveur, à l'envoi ou sur la liste des projets : « accès refusé ». -->
  <AccessDeniedView v-if="hidden" :heading="false" />

  <LoadingState
    v-else-if="waitingForProjects && projects.loading.value"
    label="Chargement de vos projets…"
  />

  <ErrorState
    v-else-if="waitingForProjects && projects.error.value"
    :message="projects.error.value.message"
    :retryable="projects.error.value.retryable"
    @retry="projects.reload"
  />

  <EmptyState v-else-if="!isAdmin && projects.data.value?.length === 0" icon="folder">
    Vous n'êtes responsable d'aucun projet : aucun réglage de contrôle ne peut être créé.
  </EmptyState>

  <form
    v-else-if="!waitingForProjects"
    novalidate
    class="create card max-w-3xl"
    @submit.prevent="submit"
  >
    <div class="card-body space-y-5">
      <ErrorState v-if="formError" :message="formError.message" :retryable="false" />
      <p v-if="formError?.lost" class="text-sm">
        <RouterLink :to="{ name: 'campaigns' }" class="font-semibold">Voir la liste</RouterLink>
      </p>

      <BaseField ref="nameField" v-model="name" label="Nom" :error="nameError" />
      <BaseField
        ref="patternField"
        v-model="pattern"
        label="Motif des noms de lots"
        :error="patternError"
        :help="PATTERN_HELP"
      />

      <div class="field">
        <label :for="projectFieldId" class="field-label">Projet</label>
        <select
          :id="projectFieldId"
          ref="projectSelect"
          v-model="chosen"
          class="select w-full"
          :disabled="isAdmin && withoutProject"
          :aria-invalid="projectError && !typing ? 'true' : undefined"
          :aria-describedby="selectDescribedBy"
        >
          <option value="">Choisissez un projet</option>
          <option v-for="choice in choices" :key="choice.value" :value="choice.value">
            {{ choice.label }}
          </option>
          <option v-if="isAdmin" :value="OTHER_PROJECT">
            Autre projet : saisir son identifiant
          </option>
        </select>
        <p v-if="chosenFromList" :id="projectHelpId" class="help field-help">
          Identifiant dans IDAH : <span class="api-text break-all">{{ chosenFromList }}</span>. Il
          ne se modifie plus après la création.
        </p>
        <p v-else-if="isAdmin" :id="projectHelpId" class="help field-help">
          L'identifiant du projet ne se modifie plus après la création.
        </p>
        <p v-if="isAdmin && incomplete" :id="projectIncompleteId" class="help field-help">
          IDAH n'a pas rendu tous ses projets : si le vôtre manque, choisissez « Autre projet ».
        </p>
        <p v-if="projectError && !typing" :id="projectErrorId" class="field-error">
          <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ projectError }}
        </p>
      </div>

      <div v-if="typing" class="field">
        <label :for="typedFieldId" class="field-label">Identifiant du projet</label>
        <input
          :id="typedFieldId"
          ref="projectInput"
          v-model="typedProjectId"
          class="input"
          type="text"
          :disabled="withoutProject"
          :aria-invalid="projectError ? 'true' : undefined"
          :aria-describedby="inputDescribedBy"
        />
        <p
          v-if="unknownToAdmin"
          :id="projectWarningId"
          class="warning mt-1.5 flex items-start gap-1.5 text-[13px] text-slate-800"
        >
          <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0 text-yellow-700" />
          Ce projet n'est pas dans la liste des projets d'IDAH : vérifiez l'identifiant.
        </p>
        <p v-if="projectError" :id="projectErrorId" class="field-error">
          <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ projectError }}
        </p>
      </div>

      <div v-if="isAdmin" class="checkbox inline-flex items-center gap-2 text-sm">
        <input
          :id="withoutProjectId"
          v-model="withoutProject"
          class="size-4 rounded border-slate-300 accent-brand-600"
          type="checkbox"
        />
        <label :for="withoutProjectId">Sans projet</label>
      </div>
    </div>

    <div class="card-footer">
      <BaseButton type="submit" variant="primary" :busy="sending">Créer les réglages</BaseButton>
    </div>
  </form>
</template>
