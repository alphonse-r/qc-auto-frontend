<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import TrialResultCard from '@/components/trials/TrialResult.vue'
import type { ProjectTest } from '@/composables/useProjectTest'
import { PROJECT_TEST_TEXTS, targetLabel, testFailureText, testWording } from '@/labels/projectTest'

/**
 * La zone d'un test, au-dessus de la carte « Lots du projet » (maquette E15, section 3) :
 * « Test en cours · {cible} », puis la carte « Test terminé » avec les mots du test, ou le
 * refus, jamais en bulle. Le focus y va à chaque changement d'état.
 */
const props = defineProps<{
  test: ProjectTest
  elapsed: number
  ruleTitles: ReadonlyMap<string, string>
}>()

const zone = useTemplateRef<HTMLElement>('zone')
const card = useTemplateRef<InstanceType<typeof TrialResultCard>>('card')

watch(
  () => props.test,
  async (current) => {
    await nextTick()
    if (current.state === 'done') card.value?.focus()
    else zone.value?.focus()
    zone.value?.scrollIntoView?.({ block: 'nearest' })
  },
  { immediate: true },
)

const elapsedText = computed(
  () => `${Math.floor(props.elapsed / 60)}:${String(props.elapsed % 60).padStart(2, '0')}`,
)
</script>

<template>
  <div ref="zone" class="project-test mb-8" tabindex="-1">
    <div
      v-if="test.state === 'running'"
      class="test-running card flex items-start gap-3 px-6 py-5"
      role="status"
    >
      <AppIcon name="refresh" class="mt-0.5 size-5 shrink-0 animate-spin text-brand-600" />
      <div>
        <p class="test-target api-text font-semibold text-slate-900">
          {{ PROJECT_TEST_TEXTS.runningZone }} · {{ targetLabel(test.target) }}
        </p>
        <p class="text-sm text-slate-600">
          {{ PROJECT_TEST_TEXTS.waiting }}
          <span class="tabular-nums">({{ elapsedText }})</span>
        </p>
      </div>
    </div>
    <div
      v-else-if="test.state === 'failed'"
      class="test-failure callout callout-warning max-w-3xl"
      role="alert"
    >
      <AppIcon name="alert" class="callout-icon text-yellow-700" />
      <div>
        <p class="api-text font-semibold">{{ targetLabel(test.target) }}</p>
        <p>{{ testFailureText(test.error) }}</p>
      </div>
    </div>
    <TrialResultCard
      v-else
      ref="card"
      :result="test.data"
      :kind="test.target.entryId === null ? 'dataset' : 'entry'"
      :rule-titles="ruleTitles"
      :duration-ms="test.durationMs"
      :wording="testWording(test.target)"
    />
  </div>
</template>
