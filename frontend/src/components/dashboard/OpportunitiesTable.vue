<script setup lang="ts">
import { computed } from 'vue';
import { t, lang } from '@/lib/i18n';
import { formatCurrency } from '@/lib/formatting';
import Badge from '@/components/ui/badge/Badge.vue';
import Button from '@/components/ui/button/Button.vue';
import Progress from '@/components/ui/progress/Progress.vue';
import { Sparkles, ChevronRight, Calendar } from 'lucide-vue-next';

interface Opportunity {
  id: string;
  name: string;
  amount: number | null;
  currency?: string;
  stage: string;
  probability: number | null;
  createdAt?: string;
  account?: { name: string } | null;
  closed_on?: string;
}

const props = withDefaults(defineProps<{ opportunities?: Opportunity[] }>(), {
  opportunities: () => []
});

// Using design system stage tokens; labels are translated and depend on
// language, so the map is rebuilt reactively when `lang` changes.
const stageConfig = computed<Record<string, { label: string; bg: string; text: string; border: string }>>(() => ({
  PROSPECTING: {
    label: t('stageProspecting'),
    bg: 'bg-[var(--stage-new-bg)] dark:bg-[var(--stage-new)]/15',
    text: 'text-[var(--stage-new)]',
    border: 'border-[var(--stage-new)]/30'
  },
  QUALIFICATION: {
    label: t('stageQualification'),
    bg: 'bg-[var(--stage-qualified-bg)] dark:bg-[var(--stage-qualified)]/15',
    text: 'text-[var(--stage-qualified)]',
    border: 'border-[var(--stage-qualified)]/30'
  },
  PROPOSAL: {
    label: t('stageProposal'),
    bg: 'bg-[var(--stage-proposal-bg)] dark:bg-[var(--stage-proposal)]/15',
    text: 'text-[var(--stage-proposal)]',
    border: 'border-[var(--stage-proposal)]/30'
  },
  NEGOTIATION: {
    label: t('stageNegotiation'),
    bg: 'bg-[var(--stage-negotiation-bg)] dark:bg-[var(--stage-negotiation)]/15',
    text: 'text-[var(--stage-negotiation)]',
    border: 'border-[var(--stage-negotiation)]/30'
  },
  CLOSED_WON: {
    label: t('stageWon'),
    bg: 'bg-[var(--stage-won-bg)] dark:bg-[var(--stage-won)]/15',
    text: 'text-[var(--stage-won)]',
    border: 'border-[var(--stage-won)]/30'
  },
  CLOSED_LOST: {
    label: t('stageLost'),
    bg: 'bg-[var(--stage-lost-bg)] dark:bg-[var(--stage-lost)]/15',
    text: 'text-[var(--stage-lost)]',
    border: 'border-[var(--stage-lost)]/30'
  }
}));

/**
 * Calculate days until close
 */
function getDaysUntilClose(closeDateStr?: string): number | null {
  if (!closeDateStr) return null;
  const closeDate = new Date(closeDateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffTime = closeDate.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

/**
 * Format days until close
 */
function formatDaysUntilClose(days: number | null): string {
  if (days === null) return '';
  if (days < 0) return t('daysOverdue', { count: Math.abs(days) });
  if (days === 0) return t('dueToday');
  if (days === 1) return t('dueTomorrow');
  return t('daysLeft', { count: days });
}

// Only show open opportunities
const openOpportunities = computed(() =>
  props.opportunities.filter((o) => !['CLOSED_WON', 'CLOSED_LOST'].includes(o.stage))
);

// Enriched rows (legacy {#@const daysUntilClose / config} per item)
const openOpportunityRows = computed(() =>
  openOpportunities.value.slice(0, 5).map((opp) => ({
    opp,
    config: stageConfig.value[opp.stage] || stageConfig.value.PROSPECTING,
    daysUntilClose: getDaysUntilClose(opp.closed_on)
  }))
);
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-raised)] dark:bg-[var(--surface-raised)]/80 dark:backdrop-blur-sm">
    <!-- Header - Green/Success accent for opportunities -->
    <div class="flex items-center justify-between border-b border-[var(--border-default)]/50 px-5 py-4">
      <div class="flex items-center gap-3">
        <div class="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-success-light)] dark:bg-[var(--color-success-default)]/15">
          <Sparkles class="size-4 text-[var(--color-success-default)]" />
        </div>
        <h3 class="text-[var(--text-primary)] text-sm font-semibold tracking-tight">{{ t('opportunities') }}</h3>
      </div>
      <Button variant="ghost" size="sm" href="/opportunities" class="gap-1 text-xs font-medium">
        {{ t('viewAll') }}
        <ChevronRight class="size-3.5" />
      </Button>
    </div>

    <!-- Opportunities list -->
    <div class="flex-1 overflow-auto">
      <div v-if="openOpportunities.length === 0" class="flex h-full flex-col items-center justify-center py-10 text-center">
        <div class="mb-3 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
          <Sparkles class="size-6 text-[var(--text-tertiary)]" />
        </div>
        <p class="text-[var(--text-secondary)] text-sm font-medium">{{ t('noOpenOpportunities') }}</p>
        <p class="text-[var(--text-tertiary)] text-xs">{{ t('createOneToStart') }}</p>
      </div>
      <div v-else class="divide-y divide-[var(--border-default)]/30">
        <a
          v-for="row in openOpportunityRows"
          :key="row.opp.id"
          :href="`/opportunities?view=${row.opp.id}`"
          class="group block px-5 py-3.5 transition-all duration-200 hover:bg-[var(--color-primary-light)] dark:hover:bg-[var(--color-primary-default)]/5"
        >
          <!-- Top row: Name and Amount -->
          <div class="mb-2.5 flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <p class="text-[var(--text-primary)] truncate text-sm font-medium transition-colors group-hover:text-[var(--color-primary-default)]">
                {{ row.opp.name }}
              </p>
              <p class="text-[var(--text-secondary)] mt-0.5 truncate text-xs">
                {{ row.opp.account?.name || t('noAccount') }}
              </p>
            </div>
            <span class="text-[var(--text-primary)] flex-shrink-0 text-base font-bold tabular-nums tracking-tight">
              {{ formatCurrency(row.opp.amount, row.opp.currency || 'USD') }}
            </span>
          </div>

          <!-- Bottom row: Stage, Progress, Close Date -->
          <div class="flex items-center gap-3">
            <!-- Stage badge -->
            <Badge
              :class="`flex-shrink-0 border text-[10px] font-semibold ${row.config.bg} ${row.config.text} ${row.config.border}`"
            >
              {{ row.config.label }}
            </Badge>

            <!-- Probability progress -->
            <div class="flex flex-1 items-center gap-2">
              <Progress :value="row.opp.probability || 0" class="h-1.5 flex-1" />
              <span class="text-[var(--text-secondary)] w-8 text-right text-xs font-medium tabular-nums">
                {{ row.opp.probability || 0 }}%
              </span>
            </div>

            <!-- Close date -->
            <div v-if="row.daysUntilClose !== null" class="flex flex-shrink-0 items-center gap-1.5">
              <Calendar class="size-3.5 text-[var(--text-tertiary)]" />
              <span
                class="text-xs font-medium tabular-nums"
                :class="[
                  row.daysUntilClose < 0
                    ? 'text-[var(--task-overdue)]'
                    : row.daysUntilClose <= 7
                      ? 'text-[var(--task-due-today)]'
                      : 'text-[var(--text-secondary)]'
                ]"
              >
                {{ formatDaysUntilClose(row.daysUntilClose) }}
              </span>
            </div>
          </div>
        </a>
      </div>
    </div>
  </div>
</template>