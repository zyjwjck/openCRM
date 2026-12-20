<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/case-kanban/CaseCard.svelte`.
 * Priority/case-type icons and color logic kept verbatim.
 */
import { computed, type Component } from 'vue';
import {
  Building2,
  AlertTriangle,
  ShieldAlert,
  HelpCircle,
  AlertOctagon,
  FileWarning,
  Timer
} from 'lucide-vue-next';
import { useI18n } from '@/lib/i18n';

const { t } = useI18n();

interface Assignee {
  id: string;
  user_details?: { email?: string };
  email?: string;
}

interface CaseItem {
  id: string;
  name?: string;
  status?: string;
  priority?: string;
  case_type?: string;
  account_name?: string;
  is_sla_breached?: boolean;
  is_sla_first_response_breached?: boolean;
  is_sla_resolution_breached?: boolean;
  assigned_to?: Assignee[];
}

interface Props {
  item: CaseItem;
  onclick?: () => void;
  ondragstart?: (e: DragEvent) => void;
  ondragend?: () => void;
}

const props = defineProps<Props>();

// Priority configurations with icons and colors (matching LeadCard rating style)
const priorityConfig: Record<
  string,
  { icon: Component; bg: string; text: string; border: string; glow: string; pulse: boolean }
> = {
  Urgent: {
    icon: AlertOctagon,
    bg: 'bg-gradient-to-r from-rose-500/25 to-red-500/25',
    text: 'text-rose-600 dark:text-rose-400',
    border: 'border-rose-500/40',
    glow: 'shadow-rose-500/20',
    pulse: true
  },
  High: {
    icon: AlertTriangle,
    bg: 'bg-gradient-to-r from-orange-500/20 to-amber-500/20',
    text: 'text-orange-600 dark:text-orange-400',
    border: 'border-orange-500/30',
    glow: 'shadow-orange-500/10',
    pulse: false
  },
  Normal: {
    icon: ShieldAlert,
    bg: 'bg-gradient-to-r from-blue-500/15 to-indigo-500/15',
    text: 'text-blue-600 dark:text-blue-400',
    border: 'border-blue-500/25',
    glow: 'shadow-blue-500/10',
    pulse: false
  },
  Low: {
    icon: ShieldAlert,
    bg: 'bg-gradient-to-r from-slate-500/10 to-gray-500/10',
    text: 'text-slate-600 dark:text-slate-400',
    border: 'border-slate-500/20',
    glow: 'shadow-slate-500/10',
    pulse: false
  }
};

// Case type configurations with icons and colors
const caseTypeConfig: Record<string, { icon: Component; bg: string; text: string; labelKey: string }> = {
  Question: {
    icon: HelpCircle,
    bg: 'bg-gradient-to-r from-violet-500/15 to-purple-500/15',
    text: 'text-violet-600 dark:text-violet-400',
    labelKey: 'caseTypeQuestion'
  },
  Incident: {
    icon: FileWarning,
    bg: 'bg-gradient-to-r from-amber-500/15 to-yellow-500/15',
    text: 'text-amber-600 dark:text-amber-400',
    labelKey: 'caseTypeIncident'
  },
  Problem: {
    icon: AlertOctagon,
    bg: 'bg-gradient-to-r from-rose-500/15 to-red-500/15',
    text: 'text-rose-600 dark:text-rose-400',
    labelKey: 'caseTypeProblem'
  }
};

const priorityKeys: Record<string, string> = {
  Urgent: 'priorityUrgent',
  High: 'priorityHigh',
  Normal: 'priorityNormal',
  Low: 'priorityLow'
};

// Computed values
const name = computed(() => props.item.name || t('untitledCase'));
const priority = computed(() => props.item.priority);
const priorityLabel = computed(() =>
  priority.value && priorityKeys[priority.value] ? t(priorityKeys[priority.value]) : priority.value
);
const caseType = computed(() => props.item.case_type);
const accountName = computed(() => props.item.account_name);
const isSlaBreached = computed(
  () =>
    props.item.is_sla_breached ||
    props.item.is_sla_first_response_breached ||
    props.item.is_sla_resolution_breached
);
const assignees = computed(() => props.item.assigned_to || []);
const config = computed(() => (priority.value ? priorityConfig[priority.value] ?? null : null));
const typeConfig = computed(() => (caseType.value ? caseTypeConfig[caseType.value] ?? null : null));

/** Get initials from assignee */
function getAssigneeInitials(assignee: any): string {
  const email = assignee?.user_details?.email || assignee?.email || '';
  if (!email) return '?';
  return email.charAt(0).toUpperCase();
}

/** Get assignee display name */
function getAssigneeName(assignee: any): string {
  return assignee?.user_details?.email || assignee?.email || t('unknown');
}

// Generate a consistent color from email for avatar (matching LeadCard style)
function getAvatarColor(email: string): string {
  const colors = [
    'from-violet-500 to-purple-600',
    'from-cyan-500 to-blue-600',
    'from-emerald-500 to-teal-600',
    'from-amber-500 to-orange-600',
    'from-rose-500 to-pink-600',
    'from-indigo-500 to-blue-600'
  ];
  const hash = email.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

/** Handle keyboard events */
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    props.onclick?.();
  }
}
</script>

<template>
  <div
    class="case-card group relative cursor-pointer overflow-hidden rounded-xl border transition-all duration-300 ease-out
      bg-white/80 dark:bg-white/[0.03]
      backdrop-blur-sm
      hover:border-white/20 dark:hover:border-white/[0.1]
      hover:shadow-lg hover:shadow-black/5 dark:hover:shadow-black/20
      hover:-translate-y-0.5"
    :class="[
      isSlaBreached ? 'border-l-[3px] border-l-rose-500' : 'border-white/10 dark:border-white/[0.06]',
      { 'urgent-card': priority === 'Urgent' },
      { 'sla-breach-card': isSlaBreached }
    ]"
    draggable="true"
    role="button"
    tabindex="0"
    @click="props.onclick"
    @keydown="handleKeydown"
    @dragstart="props.ondragstart"
    @dragend="props.ondragend"
  >
    <!-- Subtle gradient overlay for depth -->
    <div
      class="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/50 via-transparent to-transparent dark:from-white/[0.02]"
    ></div>

    <!-- Urgent/SLA breach animated glow -->
    <div
      v-if="priority === 'Urgent' || isSlaBreached"
      class="urgent-glow pointer-events-none absolute -inset-[1px] rounded-xl bg-gradient-to-r from-rose-500/20 via-red-500/20 to-rose-500/20 opacity-0 blur-sm transition-opacity duration-300 group-hover:opacity-100"
    ></div>

    <div class="relative p-3.5">
      <!-- Header: Title + SLA Warning -->
      <div class="flex items-start justify-between gap-2">
        <h4
          class="flex-1 truncate text-[0.9rem] font-semibold leading-tight tracking-tight text-gray-900 dark:text-white/95"
        >
          {{ name }}
        </h4>

        <div
          v-if="isSlaBreached"
          class="sla-warning flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-rose-500/25 to-red-500/25 px-2 py-0.5 text-rose-600 dark:text-rose-400"
          :title="t('slaBreached')"
        >
          <Timer class="h-3.5 w-3.5" />
          <span class="text-[0.6rem] font-bold uppercase tracking-wider">SLA</span>
        </div>
      </div>

      <!-- Account -->
      <div v-if="accountName" class="mt-1.5 flex items-center gap-1.5">
        <Building2 class="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" />
        <span class="truncate text-sm text-gray-600 dark:text-gray-400">{{ accountName }}</span>
      </div>

      <!-- Meta row: Case Type + Priority -->
      <div class="mt-3 flex items-center gap-2">
        <div
          v-if="typeConfig"
          class="flex items-center gap-1 rounded-lg px-2 py-1"
          :class="typeConfig.bg"
        >
          <component :is="typeConfig.icon" class="h-3.5 w-3.5" :class="typeConfig.text" />
          <span class="text-xs font-medium" :class="typeConfig.text">{{ t(typeConfig.labelKey) }}</span>
        </div>

        <div
          v-if="config"
          class="priority-badge flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider border"
          :class="[config.bg, config.text, config.border, { 'priority-pulse': config.pulse }]"
        >
          <component :is="config.icon" class="h-3 w-3" />
          {{ priorityLabel }}
        </div>
      </div>

      <!-- Footer: Assignees -->
      <div v-if="assignees.length > 0" class="mt-3 flex items-center justify-between">
        <div class="flex items-center -space-x-2">
          <div
            v-for="(assignee, i) in assignees.slice(0, 3)"
            :key="assignee.id"
            class="relative flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br text-[0.7rem] font-semibold text-white shadow-sm ring-2 ring-white dark:ring-gray-900"
            :class="getAvatarColor(getAssigneeName(assignee))"
            :style="{ zIndex: 3 - i }"
            :title="getAssigneeName(assignee)"
          >
            {{ getAssigneeInitials(assignee) }}
          </div>
          <div
            v-if="assignees.length > 3"
            class="relative flex h-7 w-7 items-center justify-center rounded-full bg-gray-200 text-[0.65rem] font-bold text-gray-600 ring-2 ring-white dark:bg-gray-700 dark:text-gray-300 dark:ring-gray-900"
            style="z-index: 0"
          >
            +{{ assignees.length - 3 }}
          </div>
        </div>

        <!-- Urgent indicator -->
        <div
          v-if="priority === 'Urgent' && !isSlaBreached"
          class="flex items-center gap-1 text-rose-500 dark:text-rose-400"
          :title="t('urgentPriority')"
        >
          <AlertOctagon class="h-4 w-4" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .case-card {
    --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.06);
    box-shadow: var(--card-shadow);
  }

  .case-card:hover {
    --card-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04);
  }

  :global(.dark .case-card) {
    --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.2), 0 1px 2px rgba(0, 0, 0, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.03);
  }

  :global(.dark .case-card:hover) {
    --card-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.4), 0 8px 20px -8px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  }

  .case-card:active {
    cursor: grabbing;
    transform: rotate(1.5deg) scale(1.03);
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.2);
  }

  :global(.dark .case-card:active) {
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 30px -5px rgba(34, 211, 238, 0.15);
  }

  .case-card:focus-visible {
    outline: 2px solid rgb(34 211 238);
    outline-offset: 2px;
  }

  /* Urgent card special styling */
  .urgent-card {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(255, 251, 250, 0.95) 100%);
  }

  :global(.dark .urgent-card) {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.04) 0%, rgba(251, 113, 133, 0.03) 100%);
  }

  /* SLA breach card special styling */
  .sla-breach-card {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(254, 242, 242, 0.95) 100%);
  }

  :global(.dark .sla-breach-card) {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.04) 0%, rgba(239, 68, 68, 0.05) 100%);
  }

  /* SLA warning badge animation */
  .sla-warning {
    animation: sla-pulse 2s ease-in-out infinite;
  }

  @keyframes sla-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.6;
    }
  }

  /* Priority badge pulse for Urgent */
  .priority-pulse {
    animation: pulse-glow 2s ease-in-out infinite;
  }

  @keyframes pulse-glow {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.7;
    }
  }

  /* Urgent glow effect */
  .urgent-glow {
    background-size: 200% 100%;
    animation: shimmer-glow 3s ease-in-out infinite;
  }

  @keyframes shimmer-glow {
    0% {
      background-position: 0% 50%;
    }
    50% {
      background-position: 100% 50%;
    }
  }
</style>
