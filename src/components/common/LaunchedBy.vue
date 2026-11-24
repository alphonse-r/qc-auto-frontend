<script setup lang="ts">
import { computed } from 'vue'

import type { LaunchedBy } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import { launchedByLabel } from '@/labels'

/**
 * Qui a lancé un contrôle (maquette lance-par.html), pour l'admin seulement : c'est l'écran
 * qui décide de l'afficher, sur le type d'accès (`run.launchedBy`), jamais ce composant.
 *
 * - `cell` : cellule d'une liste (E2, E3), sur deux lignes, « qui » puis la sorte. Une
 *   virgule invisible fait marquer la pause au lecteur d'écran : « Noé Admin, compte admin ».
 * - `sentence` : la ligne de E4, « Lancé par : … », avec l'explication des cas 4 et 5
 *   visible dessous, jamais dans une info-bulle.
 *
 * Toutes les valeurs (nom, identité, émetteur) sont du texte libre : affichées par
 * interpolation, jamais tronquées, elles passent à la ligne.
 */
const props = withDefaults(
  defineProps<{ value: LaunchedBy | null | undefined; variant?: 'cell' | 'sentence' }>(),
  { variant: 'cell' },
)

const label = computed(() => launchedByLabel(props.value))

/**
 * La suite de la phrase de E4, après « qui » : « · compte admin », « · jeton admin fabriqué
 * sur le serveur, sans compte »… Assemblée ici, pour que les espaces ne dépendent pas de la
 * mise en page du gabarit.
 */
const sentenceTail = computed(() =>
  [
    label.value.kind ? ` · ${label.value.kind}` : '',
    label.value.sentenceDetail ? ` ${label.value.sentenceDetail}` : '',
  ].join(''),
)
</script>

<template>
  <span v-if="variant === 'cell'" class="launched-by text-sm" :class="{ muted: label.muted }">
    <span class="who font-medium text-slate-800" :class="{ identifier: label.whoIsIdentifier }">{{
      label.who
    }}</span>
    <template v-if="label.kind">
      <span class="visually-hidden">, </span>
      <span class="kind text-xs text-slate-500">{{ label.kind }}</span>
    </template>
  </span>

  <div
    v-else
    class="launched-by-sentence mt-3 flex items-start gap-2.5 rounded-xl bg-white/70 px-3.5 py-2.5 text-sm ring-1 ring-slate-200"
  >
    <AppIcon name="user" class="mt-0.5 size-4 shrink-0 text-slate-400" />
    <div class="min-w-0">
      <p :class="label.muted ? 'muted text-slate-500' : 'text-slate-700'">
        Lancé par :
        <span
          class="font-medium"
          :class="[{ identifier: label.whoIsIdentifier }, label.muted ? '' : 'text-slate-900']"
          >{{ label.whoInSentence }}</span>{{ sentenceTail
        }}<template v-if="label.sentenceIdentifier"
          >{{ ' (' }}<code class="code-chip">{{ label.sentenceIdentifier }}</code
          >{{ ')' }}</template
        >
      </p>
      <p v-if="label.explanation" class="help mt-0.5 text-[13px] text-slate-500">
        {{ label.explanation }}
      </p>
    </div>
  </div>
</template>

<style scoped>
/*
 * overflow-wrap: anywhere laisse passer à la ligne une identité de 64 caractères sans
 * espace, mais fait tomber la largeur minimale de la colonne à une lettre : à 200 %, les
 * mots étaient coupés au milieu (« Incon / nu »). min-width garde des mots entiers ; la
 * zone du tableau défile alors un peu plus (revue de ux-designer).
 */
.launched-by {
  display: block;
  min-width: 10em;
  overflow-wrap: anywhere;
}

.who,
.kind {
  display: block;
}

.identifier {
  font-family: var(--font-mono);
  font-size: 0.9em;
}

.muted .who {
  color: var(--color-slate-500);
}

.launched-by-sentence p {
  overflow-wrap: anywhere;
}
</style>
