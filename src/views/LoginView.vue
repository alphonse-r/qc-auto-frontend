<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'

import { ApiError, isApiError, MESSAGES } from '@/api/errors'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'

/**
 * E1 Connexion (maquette e1-connexion.html), avant l'étape 3 : seul le compte de l'équipe
 * QC-auto existe, le choix du type de compte n'est donc pas affiché.
 *
 * Le mot de passe n'est gardé nulle part : il est vidé après un échec et après la
 * connexion. Le message d'échec est celui du serveur, unique : il ne dit pas lequel de
 * l'e-mail ou du mot de passe est faux.
 */
const route = useRoute()
const session = useSessionStore()
const flow = useSessionFlow()

const email = ref('')
const password = ref('')
const emailError = ref('')
const passwordError = ref('')
const failure = ref<{ message: string; retryable: boolean } | null>(null)
const busy = ref(false)
/** Arrivée après une session expirée : affiché jusqu'à la connexion suivante. */
const expired = computed(() => session.expired)

const emailField = ref<InstanceType<typeof BaseField> | null>(null)
const passwordField = ref<InstanceType<typeof BaseField> | null>(null)

function asApiError(caught: unknown): ApiError {
  return isApiError(caught) ? caught : new ApiError('unexpected', MESSAGES.unexpected, null, null)
}

async function submit(): Promise<void> {
  failure.value = null
  emailError.value = email.value.trim() === '' ? 'Indiquez votre e-mail.' : ''
  passwordError.value = password.value === '' ? 'Indiquez votre mot de passe.' : ''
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
    await flow.login(email.value.trim(), password.value, route.query.retour)
    password.value = ''
  } catch (caught) {
    const error = asApiError(caught)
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
      <BaseField
        ref="emailField"
        v-model="email"
        label="E-mail"
        type="email"
        autocomplete="username"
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
    <p class="help">
      Mot de passe oublié ou compte à créer : contactez l'administrateur de QC-auto.
    </p>
  </div>
</template>

<style scoped>
.login {
  max-width: 420px;
  margin: 0 auto;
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
