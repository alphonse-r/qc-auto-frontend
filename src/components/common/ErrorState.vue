<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * Une zone qui n'a pas pu charger. Le message d'erreur ne s'affiche pas dans la zone : il part
 * dans une bulle de notification, en haut à droite (NotificationStack.vue), avec
 * « Réessayer » si l'écran le permet. Jamais de trace technique : le message vient de la table
 * d'erreurs du client de l'API, ou d'un `detail` reçu, affiché comme du texte.
 *
 * La bulle disparaît d'elle-même ; la zone, elle, garde un état neutre et « Réessayer », pour
 * ne pas rester vide (`placeholder`). Sans `placeholder`, la zone n'affiche rien : par
 * exemple quand le reste de son contenu s'affiche quand même. La bulle se ferme aussi quand la
 * zone n'est plus en erreur.
 */
const props = withDefaults(
  defineProps<{ message: string; retryable?: boolean; placeholder?: boolean }>(),
  { retryable: true, placeholder: true },
)
const emit = defineEmits<{ retry: [] }>()

const notifications = useNotificationsStore()
const relancer = () => emit('retry')
let bulle = 0

watch(
  () => props.message,
  (message) => {
    if (bulle) {
      notifications.release(bulle, relancer)
    }
    bulle = notifications.notify({
      message,
      retry: props.retryable ? relancer : undefined,
      owned: true,
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => notifications.release(bulle, relancer))
</script>

<template>
  <div
    v-if="placeholder"
    class="unavailable my-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500"
  >
    <span class="flex items-center gap-2">
      <AppIcon name="server" class="size-4 text-slate-400" />Contenu indisponible pour le moment.
    </span>
    <BaseButton v-if="retryable" size="sm" icon="refresh" @click="$emit('retry')"
      >Réessayer</BaseButton
    >
  </div>
</template>
