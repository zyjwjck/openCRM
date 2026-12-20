<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/task-kanban/TaskCard.svelte`.
 * Priority/status icons and color logic kept verbatim.
 */
import { computed, type Component } from 'vue';
import { Calendar, Link, AlertCircle, Flag, Clock, CheckCircle2, Circle, Zap } from 'lucide-vue-next';
import { formatDate } from '@/lib/formatting';
import { useI18n } from '@/lib/i18n';

const { lang, t } = useI18n();

interface Assignee {
  id: string;
  user_details?: { email?: string };
  email?: string;
}

interface RelatedEntity {
  id: string;
  name: string;
  type: string;
}

interface TaskItem {
  id: string;
  title?: string;
  status?: string;
  priority?: string;
  due_date?: string | null;
  is_overdue?: boolean;
  assigned_to?: Assignee[];
  related_entity?: RelatedEntity | null;
}

interface Props {
  item: TaskItem;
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
  High: {
    icon: Flag,
    bg: 'bg-gradient-to-r from-rose-500/20 to-red-500/20',
    text: 'text-rose-600 dark:text-rose-400',
    border: 'border-rose-500/30',
    glow: 'shadow-rose-500/20',
    pulse: true
  },
  Medium: {
    icon: Flag,
    bg: 'bg-gradient-to-r from-amber-500/15 to-orange-500/15',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-500/25',
    glow: 'shadow-amber-500/10',
    pulse: false
  },
  Low: {
    icon: Flag,
    bg: 'bg-gradient-to-r from-sky-500/15 to-cyan-500/15',
    text: 'text-sky-600 dark:text-sky-400',
    border: 'border-sky-500/25',
    glow: 'shadow-sky-500/10',
    pulse: false
  }
};

// Status configurations
const statusConfig: Record<string, { icon: Component; color: string }> = {
  New: { icon: Circle, color: 'text-blue-500 dark:text-blue-400' },
  'In Progress': { icon: Clock, color: 'text-amber-500 dark:text-amber-400' },
  Completed: { icon: CheckCircle2, color: 'text-emerald-500 dark:text-emerald-400' }
};

// Entity type -> i18n key (resolved with the current language)
const entityLabelKeys: Record<string, string> = {
  account: 'account',
  lead: 'leadLabel',
  opportunity: 'oppLabel',
  case: 'case'
};

const priorityKeys: Record<string, string> = {
  High: 'priorityHigh',
  Medium: 'priorityMedium',
  Low: 'priorityLow'
};

const statusKeys: Record<string, string> = {
  New: 'statusNew',
  'In Progress': 'statusInProgress',
  Completed: 'statusCompleted'
};

// The server sends English fallbacks for missing related entity names.
const unknownNameKeys: Record<string, string> = {
  'Unknown Account': 'unknownAccount',
  'Unknown Opportunity': 'unknownOpportunity',
  'Unknown Case': 'unknownCase',
  'Unknown Lead': 'unknownLead',
  Unknown: 'unknown'
};

// Computed values
const title = computed(() => props.item.title || t('untitledTask'));
const priority = computed(() => props.item.priority);
const status = computed(() => props.item.status || 'New');
const dueDate = computed(() => props.item.due_date);
const formattedDueDate = computed(() =>
  dueDate.value ? formatDate(dueDate.value, undefined, lang.value) : ''
);
const priorityLabel = computed(() =>
  priority.value && priorityKeys[priority.value] ? t(priorityKeys[priority.value]) : priority.value
);
const statusLabel = computed(() => (statusKeys[status.value] ? t(statusKeys[status.value]) : status.value));
const isOverdue = computed(() => props.item.is_overdue || false);
const assignees = computed(() => props.item.assigned_to || []);
const relatedEntity = computed(() => props.item.related_entity);
const relatedLabel = computed(() =>
  relatedEntity.value
    ? entityLabelKeys[relatedEntity.value.type]
      ? t(entityLabelKeys[relatedEntity.value.type])
      : relatedEntity.value.type
    : ''
);
const relatedDisplayName = computed(() =>
  relatedEntity.value
    ? unknownNameKeys[relatedEntity.value.name]
      ? t(unknownNameKeys[relatedEntity.value.name])
      : relatedEntity.value.name
    : ''
);
const config = computed(() => (priority.value ? priorityConfig[priority.value] ?? null : null));
const statusCfg = computed(() => statusConfig[status.value] || statusConfig['New']);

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
    class="task-card group relative cursor-pointer overflow-hidden rounded-xl border transition-all duration-300 ease-out
      bg-white/80 dark:bg-white/[0.03]
      backdrop-blur-sm
      hover:border-white/20 dark:hover:border-white/[0.1]
      hover:shadow-lg hover:shadow-black/5 dark:hover:shadow-black/20
      hover:-translate-y-0.5"
    :class="[
      isOverdue ? 'border-l-[3px] border-l-rose-500' : 'border-white/10 dark:border-white/[0.06]',
      { 'high-priority-card': priority === 'High' }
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

    <!-- High priority animated glow -->
    <div
      v-if="priority === 'High'"
      class="priority-glow pointer-events-none absolute -inset-[1px] rounded-xl bg-gradient-to-r from-rose-500/20 via-red-500/20 to-rose-500/20 opacity-0 blur-sm transition-opacity duration-300 group-hover:opacity-100"
    ></div>

    <div class="relative p-3.5">
      <!-- Header: Title + Priority -->
      <div class="flex items-start justify-between gap-2">
        <h4
          class="flex-1 truncate text-[0.9rem] font-semibold leading-tight tracking-tight text-gray-900 dark:text-white/95"
        >
          {{ title }}
        </h4>

        <div
          v-if="config"
          class="priority-badge flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider border"
          :class="[config.bg, config.text, config.border, { 'priority-pulse': config.pulse }]"
        >
          <component :is="config.icon" class="h-3 w-3" />
          {{ priorityLabel }}
        </div>
      </div>

      <!-- Related Entity -->
      <div v-if="relatedEntity" class="mt-1.5 flex items-center gap-1.5">
        <Link class="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" />
        <span class="truncate text-sm text-gray-600 dark:text-gray-400">
          {{ t('relatedToLabel', { label: relatedLabel, name: relatedDisplayName }) }}
        </span>
      </div>

      <!-- Due Date - Featured Display -->
      <div v-if="dueDate" class="mt-3 flex items-center gap-2">
        <div
          class="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5"
          :class="
            isOverdue
              ? 'bg-gradient-to-r from-rose-500/15 to-red-500/15 dark:from-rose-500/20 dark:to-red-500/20'
              : 'bg-gradient-to-r from-slate-500/10 to-gray-500/10 dark:from-slate-500/15 dark:to-gray-500/15'
          "
        >
          <template v-if="isOverdue">
            <AlertCircle class="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <span class="text-sm font-bold tracking-tight text-rose-700 dark:text-rose-300">
              {{ t('overdue') }}: {{ formattedDueDate }}
            </span>
          </template>
          <template v-else>
            <Calendar class="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <span class="text-sm font-medium tracking-tight text-slate-700 dark:text-slate-300">
              {{ formattedDueDate }}
            </span>
          </template>
        </div>
      </div>

      <!-- Footer: Assignees + Status -->
      <div class="mt-3 flex items-center justify-between">
        <template v-if="assignees.length > 0">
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
        </template>
        <template v-else>
          <div></div>
        </template>

        <!-- Status indicator -->
        <div
          v-if="statusCfg"
          class="flex items-center gap-1.5"
          :class="statusCfg.color"
          :title="statusLabel"
        >
          <component :is="statusCfg.icon" class="h-4 w-4" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .task-card {
    --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.06);
    box-shadow: var(--card-shadow);
  }

  .task-card:hover {
    --card-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04);
  }

  :global(.dark .task-card) {
    --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.2), 0 1px 2px rgba(0, 0, 0, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.03);
  }

  :global(.dark .task-card:hover) {
    --card-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.4), 0 8px 20px -8px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  }

  .task-card:active {
    cursor: grabbing;
    transform: rotate(1.5deg) scale(1.03);
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.2);
  }

  :global(.dark .task-card:active) {
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 30px -5px rgba(34, 211, 238, 0.15);
  }

  .task-card:focus-visible {
    outline: 2px solid rgb(34 211 238);
    outline-offset: 2px;
  }

  /* High priority card special styling */
  .high-priority-card {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(255, 251, 250, 0.95) 100%);
  }

  :global(.dark .high-priority-card) {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.04) 0%, rgba(251, 113, 133, 0.03) 100%);
  }

  /* Priority badge pulse for High priority */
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

  /* Priority glow effect */
  .priority-glow {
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
