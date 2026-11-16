<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'

import { toApiError } from '@/api/errors'
import { useSessionStore } from '@/auth/session'
import { type AccountKind, IdahSessionNotOpenError, useSessionFlow } from '@/auth/sessionFlow'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'

/**
 * E1 Connexion (maquette e1-connexion.html) : avec un compte IDAH (annotateurs, project
 * managers) ou un compte de l'équipe QC-auto. Le choix décide de la route appelée. Rien
 * n'est coché au départ : un admin distrait enverrait sinon son mot de passe QC-auto vers
 * IDAH. Le choix n'est retenu nulle part.
 *
 * Le mot de passe n'est gardé nulle part : il est vidé après un refus et après la
 * connexion, et gardé après une panne, qui ne met pas la saisie en cause. Le message
 * d'échec est celui du serveur, unique : il ne dit pas lequel de l'e-mail ou du mot de
 * passe est faux. L'e-mail perd ses espaces autour, jamais sa casse : IDAH le compare tel
 * quel.
 */
const ACCOUNT_CHOICES: { value: AccountKind; label: string; hint?: string }[] = [
  { value: 'idah', label: 'Compte IDAH', hint: '(annotateurs, project managers)' },
  { value: 'qc-auto', label: "Compte de l'équipe QC-auto" },
]

/** La connexion par IDAH a réussi, mais QC-auto n'ouvre pas encore ces sessions (0.46). */
const IDAH_NOT_OPEN = 'Votre compte IDAH est reconnu, mais QC-auto ne vous est pas encore ouvert.'

/** IDAH ne répond pas, n'est pas configuré, ou le délai est dépassé (contrat 0.46). */
const IDAH_UNAVAILABLE = 'La connexion par IDAH est indisponible pour le moment.'

const route = useRoute()
const session = useSessionStore()
const flow = useSessionFlow()

const account = ref<AccountKind | null>(null)
const accountError = ref('')
const accountErrorId = `${useId()}-compte-erreur`
const choiceInputs = useTemplateRef<HTMLInputElement[]>('choiceInputs')
const email = ref('')
const password = ref('')
const emailError = ref('')
const passwordError = ref('')
const failure = ref<{ message: string; retryable: boolean } | null>(null)
const busy = ref(false)

/**
 * Passer d'un compte à l'autre vide le mot de passe et efface le message d'échec : un mot
 * de passe gardé après une panne ne doit pas partir vers l'autre service (revue
 * d'architect). Le premier choix ne vide rien, pour qui remplit les champs avant de cocher.
 */
watch(account, (now, before) => {
  if (before !== null && now !== before) {
    password.value = ''
    failure.value = null
  }
})
/** Arrivée après une session expirée : affiché jusqu'à la connexion suivante. */
const expired = computed(() => session.expired)

const emailField = ref<InstanceType<typeof BaseField> | null>(null)
const passwordField = ref<InstanceType<typeof BaseField> | null>(null)

async function submit(): Promise<void> {
  // Un envoi est déjà en cours : le bouton occupé garde le focus, mais ne relance rien.
  if (busy.value) {
    return
  }
  failure.value = null
  accountError.value = account.value === null ? 'Choisissez votre type de compte.' : ''
  emailError.value = email.value.trim() === '' ? 'Indiquez votre e-mail.' : ''
  passwordError.value = password.value === '' ? 'Indiquez votre mot de passe.' : ''
  const chosen = account.value
  if (chosen === null) {
    choiceInputs.value?.[0]?.focus()
    return
  }
  if (emailError.value) {
    emailField.value?.focus()
    return
  }
  if (passwordError.value) {
    passwordField.value?.focus()
    return
  }

  busy.value = true
  try {
    await flow.login(email.value.trim(), password.value, route.query.retour, chosen)
    password.value = ''
  } catch (caught) {
    if (caught instanceof IdahSessionNotOpenError) {
      // Le jeton est déjà effacé : rien n'est gardé, rien n'est relancé.
      failure.value = { message: IDAH_NOT_OPEN, retryable: false }
      password.value = ''
      return
    }
    const error = toApiError(caught)
    if (error.kind === 'unauthenticated') {
      failure.value = {
        message: error.detail ?? 'E-mail ou mot de passe incorrect.',
        retryable: false,
      }
      password.value = ''
      busy.value = false
      await nextTick()
      passwordField.value?.focus()
      return
    }
    // IDAH en panne ou non configuré, ou délai dépassé : une seule phrase, sans
    // « Réessayer ». Un 503 ne se répare pas en réessayant, et chaque tentative s'écrit
    // dans le journal d'audit d'IDAH. « Se connecter » reste actif.
    if (chosen === 'idah' && ['upstream', 'unavailable', 'timeout'].includes(error.kind)) {
      failure.value = { message: IDAH_UNAVAILABLE, retryable: false }
      return
    }
    // 429 : message fixe, champs gardés, bouton actif. Réseau, 5xx : « Réessayer ».
    failure.value = { message: error.message, retryable: error.retryable }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="login">
    <h1 tabindex="-1">Connexion</h1>
    <p class="subtitle">Contrôle qualité des annotations vidéo.</p>

    <div v-if="expired" class="notice" role="status">
      <p>Votre session a expiré. Reconnectez-vous pour revenir à la page demandée.</p>
    </div>

    <div v-if="failure" class="failure" role="alert">
      <p class="api-text">{{ failure.message }}</p>
      <BaseButton v-if="failure.retryable" @click="submit">Réessayer</BaseButton>
    </div>

    <form novalidate :aria-busy="busy ? 'true' : undefined" @submit.prevent="submit">
      <fieldset class="account" :aria-describedby="accountError ? accountErrorId : undefined">
        <legend>Votre compte</legend>
        <label v-for="choice in ACCOUNT_CHOICES" :key="choice.value">
          <input
            ref="choiceInputs"
            v-model="account"
            type="radio"
            name="compte"
            :value="choice.value"
            :disabled="busy"
          />
          {{ choice.label }}
          <span v-if="choice.hint" class="hint">{{ choice.hint }}</span>
        </label>
        <p v-if="accountError" :id="accountErrorId" class="field-error">{{ accountError }}</p>
      </fieldset>
      <BaseField
        ref="emailField"
        v-model="email"
        label="E-mail"
        type="email"
        autocomplete="username"
        :help="account === 'idah' ? 'Les mêmes e-mail et mot de passe que dans IDAH.' : undefined"
        :error="emailError"
      />
      <BaseField
        ref="passwordField"
        v-model="password"
        label="Mot de passe"
        type="password"
        autocomplete="current-password"
        :error="passwordError"
      />
      <BaseButton class="submit" type="submit" variant="primary" :busy="busy">
        {{ busy ? 'Connexion…' : 'Se connecter' }}
      </BaseButton>
    </form>

    <p class="help">La session se termine quand vous fermez l'onglet.</p>
    <!-- Les aides propres à chaque compte n'apparaissent qu'une fois le choix fait. -->
    <p v-if="account === 'idah'" class="help">Mot de passe oublié : changez-le dans IDAH.</p>
    <p v-else-if="account === 'qc-auto'" class="help">
      Mot de passe oublié ou compte à créer : contactez l'administrateur de QC-auto.
    </p>
  </div>
</template>

<style scoped>
.login {
  max-width: 420px;
  margin: 0 auto;
}

.account {
  border: 0;
  padding: 0;
  margin: 0 0 14px;
}

.account legend {
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

.account label {
  display: block;
  margin: 4px 0;
}

.hint {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.field-error {
  font-size: var(--font-size-min);
  color: var(--color-error-text);
  margin: 2px 0 0;
}

.submit {
  width: 100%;
}

.help {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
  margin: 14px 0 0;
}

.help + .help {
  margin-top: 2px;
}

.notice,
.failure {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin: 12px 0;
}

.notice {
  background: var(--color-warning-background);
}

.failure {
  background: var(--color-error-background);
}

.notice p,
.failure p {
  margin: 4px 0;
}
</style>
