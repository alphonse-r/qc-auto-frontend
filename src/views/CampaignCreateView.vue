<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { toApiError } from '@/api/errors'
import type { ProjectSummary } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import { useResource } from '@/composables/useResource'
import { isProjectId, projectLabel } from '@/labels/project'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Créer une campagne (ligne I, contrat 0.80 ; plan frontend-campagnes-creation.md, sections
 * 2 et 8). Ouvert au project manager et à l'admin (`campaign.create`, ADR 0006).
 *
 * - Le project manager choisit parmi ses projets (`GET /projects`), jamais « sans projet ».
 *   L'admin tape un identifiant, que le serveur ne vérifie pas auprès d'IDAH et qui ne se
 *   modifie plus ensuite, ou coche « Sans projet » : `platform_project_id` part toujours,
 *   `null` compris.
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

/** Les projets de l'appelant : ceux du project manager, les suggestions de l'admin. */
const projects = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  return page.projects
})

const name = ref('')
const pattern = ref('')
const projectId = ref('')
const withoutProject = ref(false)

/** `?projet=` : lu une fois à l'arrivée, gardé seulement s'il a la forme d'un identifiant. */
const requestedProject = isProjectId(route.query.projet) ? route.query.projet : null
if (isAdmin.value && requestedProject !== null) {
  projectId.value = requestedProject
}

onMounted(() => void projects.reload())

// Pour le project manager, le projet demandé n'est retenu que s'il est l'un des siens ;
// sinon le choix reste à faire, sans message (précision 8). Une seule fois : la liste
// relue après un 404 ne choisit rien à sa place.
// La liste ne revient jamais à null : le premier changement est son arrivée.
watch(
  () => projects.data.value,
  (list) => {
    if (!isAdmin.value && list!.some((p) => p.platform_project_id === requestedProject)) {
      projectId.value = requestedProject!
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
watch([projectId, withoutProject], () => (projectError.value = ''))

/** Une barre oblique inverse est suivie de `%`, de `_` ou d'une autre barre (contrat 0.78). */
function wellFormedPattern(value: string): boolean {
  return /^(?:[^\\]|\\[%_\\])*$/u.test(value)
}

const MESSAGES = {
  name: {
    empty: 'Indiquez un nom.',
    long: 'Le nom compte 120 caractères au plus.',
    blank: 'Le nom ne commence ni ne finit par un blanc.',
    taken: 'Une campagne de ce nom existe déjà dans ce projet.',
  },
  pattern: {
    empty: 'Indiquez un motif.',
    long: 'Le motif compte 256 caractères au plus.',
    escape:
      "Une barre oblique inverse doit être suivie de %, de _ ou d'une autre barre oblique inverse.",
  },
  project: {
    choose: 'Choisissez un projet.',
    adminChoose: 'Indiquez un identifiant de projet, ou cochez « Sans projet ».',
    form: 'Un identifiant de projet compte de 1 à 64 lettres sans accent, chiffres, « - » ou « _ ».',
    unknown: "Ce projet ne vous est pas ouvert, ou n'existe plus. Choisissez-en un autre.",
  },
  invalid:
    "La campagne n'a pas été créée : le serveur refuse une valeur. Vérifiez le nom et le motif.",
  lost: "La réponse du serveur n'est pas arrivée : la campagne a peut-être été créée. Regardez la liste des campagnes avant de renvoyer.",
} as const

/** Ce que l'écran vérifie avant l'envoi ; vrai si tout passe. */
function validate(): boolean {
  const nameLength = [...name.value].length
  nameError.value =
    nameLength === 0
      ? MESSAGES.name.empty
      : nameLength > 120
        ? MESSAGES.name.long
        : name.value.trim() !== name.value
          ? MESSAGES.name.blank
          : ''
  const patternLength = [...pattern.value].length
  patternError.value =
    patternLength === 0
      ? MESSAGES.pattern.empty
      : patternLength > 256
        ? MESSAGES.pattern.long
        : !wellFormedPattern(pattern.value)
          ? MESSAGES.pattern.escape
          : ''
  if (!isAdmin.value) {
    projectError.value = projectId.value === '' ? MESSAGES.project.choose : ''
  } else if (!withoutProject.value) {
    projectError.value =
      projectId.value === ''
        ? MESSAGES.project.adminChoose
        : !isProjectId(projectId.value)
          ? MESSAGES.project.form
          : ''
  }
  return !nameError.value && !patternError.value && !projectError.value
}

const nameField = useTemplateRef<InstanceType<typeof BaseField>>('nameField')
const patternField = useTemplateRef<InstanceType<typeof BaseField>>('patternField')
const projectControl = useTemplateRef<HTMLInputElement | HTMLSelectElement>('projectControl')

/** Le focus va sur le premier champ à corriger. */
function focusFirstError(): void {
  if (nameError.value) nameField.value?.focus()
  else if (patternError.value) patternField.value?.focus()
  else projectControl.value?.focus()
}

/**
 * Le 404 du serveur : le projet est inconnu, ou n'est plus l'un des siens. La liste est
 * relue ; si elle ne le contient plus, le choix revient à vide, pour que l'écran n'envoie
 * que ce qu'il montre. La phrase est posée après, puisque changer le choix l'efface. Elle
 * ne vaut que pour le projet envoyé : choisi pendant la relecture, un autre projet ne
 * reçoit ni la phrase ni le focus (plan frontend-campagnes-configuration.md, section 4).
 */
async function refuseProject(): Promise<void> {
  const sent = projectId.value
  await projects.reload()
  if (projectId.value !== sent) return
  const list = projects.data.value
  if (!isAdmin.value && !list!.some((p) => p.platform_project_id === projectId.value)) {
    projectId.value = ''
    await nextTick()
  }
  projectError.value = MESSAGES.project.unknown
  projectControl.value?.focus()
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
    await router.push({ name: 'campaign', params: { campaignId: created.id } })
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'invalid') {
      formError.value = { message: MESSAGES.invalid, lost: false }
    } else if (error.kind === 'notFound') {
      await refuseProject()
    } else if (error.kind === 'conflict') {
      nameError.value = MESSAGES.name.taken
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

/** L'admin : un identifiant bien formé qu'aucune campagne ne porte encore, sans blocage. */
const unknownToAdmin = computed(() => {
  const list = projects.data.value
  return (
    isAdmin.value &&
    !withoutProject.value &&
    list !== null &&
    isProjectId(projectId.value) &&
    !list.some((p: ProjectSummary) => p.platform_project_id === projectId.value)
  )
})

const projectFieldId = useId()
const projectHelpId = `${projectFieldId}-aide`
const projectWarningId = `${projectFieldId}-avertissement`
const projectErrorId = `${projectFieldId}-erreur`
const withoutProjectId = useId()
const projectDescribedBy = computed(
  () =>
    [
      isAdmin.value ? projectHelpId : '',
      unknownToAdmin.value ? projectWarningId : '',
      projectError.value ? projectErrorId : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>

<template>
  <BreadcrumbNav
    v-if="!hidden"
    :items="[{ label: 'Campagnes', to: { name: 'campaigns' } }, { label: 'Nouvelle campagne' }]"
  />
  <h1 tabindex="-1">Nouvelle campagne</h1>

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

  <p v-else-if="!isAdmin && projects.data.value?.length === 0">
    Vous n'êtes responsable d'aucun projet : aucune campagne ne peut être créée.
  </p>

  <form v-else-if="!waitingForProjects" novalidate class="create" @submit.prevent="submit">
    <ErrorState v-if="formError" :message="formError.message" :retryable="false" />
    <p v-if="formError?.lost">
      <RouterLink :to="{ name: 'campaigns' }">Voir les campagnes</RouterLink>
    </p>

    <BaseField ref="nameField" v-model="name" label="Nom" :error="nameError" />
    <BaseField
      ref="patternField"
      v-model="pattern"
      label="Motif des noms de lots"
      :error="patternError"
      help="« % » vaut n'importe quelle suite de caractères, « _ » un seul caractère. Précédés d'une barre oblique inverse, ils valent eux-mêmes : LOT\_DEMO\_%. « % » seul : tous les lots du projet."
    />

    <div class="field">
      <label :for="projectFieldId">Projet</label>
      <select
        v-if="!isAdmin"
        :id="projectFieldId"
        ref="projectControl"
        v-model="projectId"
        :aria-invalid="projectError ? 'true' : undefined"
        :aria-describedby="projectDescribedBy"
      >
        <option value="">Choisissez un projet</option>
        <option
          v-for="project in projects.data.value!"
          :key="project.platform_project_id"
          :value="project.platform_project_id"
        >
          {{ projectLabel(project.name, project.platform_project_id) }}
        </option>
      </select>
      <template v-else>
        <input
          :id="projectFieldId"
          ref="projectControl"
          v-model="projectId"
          type="text"
          :list="`${projectFieldId}-suggestions`"
          :disabled="withoutProject"
          :aria-invalid="projectError ? 'true' : undefined"
          :aria-describedby="projectDescribedBy"
        />
        <datalist :id="`${projectFieldId}-suggestions`">
          <option
            v-for="project in projects.data.value ?? []"
            :key="project.platform_project_id"
            :value="project.platform_project_id"
          />
        </datalist>
        <p :id="projectHelpId" class="help">
          L'identifiant du projet ne se modifie plus après la création.
        </p>
        <p v-if="unknownToAdmin" :id="projectWarningId" class="warning">
          Aucune campagne ne porte encore ce projet : vérifiez l'identifiant.
        </p>
      </template>
      <p v-if="projectError" :id="projectErrorId" class="field-error">{{ projectError }}</p>
    </div>

    <div v-if="isAdmin" class="checkbox">
      <input :id="withoutProjectId" v-model="withoutProject" type="checkbox" />
      <label :for="withoutProjectId">Sans projet</label>
    </div>

    <BaseButton type="submit" variant="primary" :busy="sending">Créer la campagne</BaseButton>
  </form>
</template>

<style scoped>
.create {
  max-width: 560px;
}

.field {
  margin-bottom: 14px;
}

.field label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

.field select,
.field input {
  width: 100%;
  font: inherit;
  font-size: 15px;
  padding: 5px 8px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.field [aria-invalid='true'] {
  border-color: var(--color-error-text);
}

.help,
.warning,
.field-error {
  font-size: var(--font-size-min);
  margin: 2px 0 0;
}

.help {
  color: var(--color-text-muted);
}

.warning {
  color: var(--color-text);
}

.field-error {
  color: var(--color-error-text);
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 16px;
}
</style>
