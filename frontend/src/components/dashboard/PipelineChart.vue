<script setup lang="ts">
/**
 * PipelineChart —— 旧版 `dashboard/PipelineChart.svelte` 的 Vue 版。
 * class 字符串逐字一致。
 */
import { computed } from 'vue';
import { BarChart3 } from 'lucide-vue-next';
import { formatCurrency } from '@/lib/formatting';
import { t } from '@/lib/i18n';

interface StageData {
  count: number;
  value: number;
  label: string;
}

interface Props {
  pipelineData?: Record<string, StageData>;
  currency?: string;
}

const props = withDefaults(defineProps<Props>(), { pipelineData: () => ({}), currency: 'USD' });

// Only show open stages in the chart (not closed) - using design system tokens
const stages = [
  {
    id: 'PROSPECTING',
    labelKey: 'stageProspecting',
    color: 'bg-[var(--stage-new)]',
    bgLight: 'bg-[var(--stage-new)]/20',
    text: 'text-[var(--stage-new)]'
  },
  {
    id: 'QUALIFICATION',
    labelKey: 'stageQualification',
    color: 'bg-[var(--stage-qualified)]',
    bgLight: 'bg-[var(--stage-qualified)]/20',
    text: 'text-[var(--stage-qualified)]'
  },
  {
    id: 'PROPOSAL',
    labelKey: 'stageProposal',
    color: 'bg-[var(--stage-proposal)]',
    bgLight: 'bg-[var(--stage-proposal)]/20',
    text: 'text-[var(--stage-proposal)]'
  },
  {
    id: 'NEGOTIATION',
    labelKey: 'stageNegotiation',
    color: 'bg-[var(--stage-negotiation)]',
    bgLight: 'bg-[var(--stage-negotiation)]/20',
    text: 'text-[var(--stage-negotiation)]'
  }
];

const maxValue = computed(() =>
  Math.max(...stages.map((s) => props.pipelineData[s.id]?.value || 0), 1)
);
const totalPipeline = computed(() =>
  stages.reduce((sum, s) => sum + (props.pipelineData[s.id]?.value || 0), 0)
);
const getStageData = (stageId: string): StageData => props.pipelineData[stageId] || { count: 0, value: 0, label: '' };
</script>

<template>
  <div class="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-6 dark:bg-[var(--surface-raised)]/80 dark:backdrop-blur-sm">
    <!-- Header - Orange accent -->
    <div class="mb-6 flex items-center gap-3">
      <div class="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15">
        <BarChart3 class="size-4 text-[var(--color-primary-default)]" />
      </div>
      <h3 class="text-[var(--text-primary)] text-sm font-semibold tracking-tight">{{ t('pipelineByStage') }}</h3>
    </div>

    <!-- Bar chart -->
    <div class="space-y-4">
      <div v-for="stage in stages" :key="stage.id" class="group space-y-2">
        <!-- Label row -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="size-2.5 rounded-full" :class="stage.color"></div>
            <span class="text-[var(--text-secondary)] text-xs font-medium">{{ t(stage.labelKey) }}</span>
          </div>
          <span class="text-[var(--text-primary)] text-sm font-bold tabular-nums tracking-tight">
            {{ formatCurrency(getStageData(stage.id).value, props.currency, true) }}
          </span>
        </div>

        <!-- Progress bar -->
        <div class="relative h-3 w-full overflow-hidden rounded-full" :class="stage.bgLight">
          <div
            class="absolute inset-y-0 left-0 rounded-full transition-all duration-700 ease-out"
            :class="stage.color"
            :style="{ width: (maxValue > 0 ? (getStageData(stage.id).value / maxValue) * 100 : 0) + '%' }"
          ></div>
          <!-- Shimmer effect on hover -->
          <div class="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"></div>
        </div>
      </div>
    </div>

    <!-- Summary -->
    <div class="mt-6 flex items-center justify-between border-t border-[var(--border-default)]/50 pt-4">
      <span class="text-[var(--text-secondary)] text-xs font-medium">{{ t('totalOpenPipeline') }}</span>
      <span class="text-[var(--text-primary)] text-lg font-bold tabular-nums tracking-tight">
        {{ formatCurrency(totalPipeline, props.currency, true) }}
      </span>
    </div>
  </div>
</template>