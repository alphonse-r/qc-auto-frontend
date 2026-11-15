<script setup lang="ts">
import { computed } from 'vue'

import type { LaunchedBy } from '@/api/types'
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
  <span v-if="variant === 'cell'" class="launched-by" :class="{ muted: label.muted }">
    <span class="who" :class="{ identifier: label.whoIsIdentifier }">{{ label.who }}</span>
    <template v-if="label.kind">
      <span class="visually-hidden">, </span>
      <span class="kind">{{ label.kind }}</span>
    </template>
  </span>

  <div v-else class="launched-by-sentence">
    <p :class="{ muted: label.muted }">
      Lancé par :
      <span :class="{ identifier: label.whoIsIdentifier }">{{ label.whoInSentence }}</span>{{
        sentenceTail
      }}<template v-if="label.sentenceIdentifier"
        >{{ ' (' }}<code>{{ label.sentenceIdentifier }}</code
        >{{ ')' }}</template
      >
    </p>
    <p v-if="label.explanation" class="help">{{ label.explanation }}</p>
  </div>
</template>

<style scoped>
.launched-by {
  display: block;
  /*
   * overflow-wrap: anywhere laisse passer à la ligne une identité de 64 caractères sans
   * espace, mais fait tomber la largeur minimale de la colonne à une lettre : à 200 %, les
   * mots étaient coupés au milieu (« Incon / nu »). min-width garde des mots entiers ; la
   * zone du tableau défile alors un peu plus (revue de ux-designer).
   */
  min-width: 10em;
  overflow-wrap: anywhere;
}

.who,
.kind {
  display: block;
}

.kind {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.identifier,
code {
  font-family: var(--font-mono);
  font-size: var(--font-size-small);
}

.muted .who,
p.muted {
  color: var(--color-text-muted);
}

.launched-by-sentence p {
  margin: 0 0 4px;
  overflow-wrap: anywhere;
}

.launched-by-sentence .help {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}
</style>
