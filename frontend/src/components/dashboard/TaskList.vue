<script setup lang="ts">
import { ref, computed } from 'vue';
import { t, lang } from '@/lib/i18n';
import Badge from '@/components/ui/badge/Badge.vue';
import Button from '@/components/ui/button/Button.vue';
import { Circle, CheckCircle2, ChevronRight, ListTodo } from 'lucide-vue-next';

interface Task {
  id: string;
  subject: string;
  status: string;
  priority: string;
  dueDate?: string;
  isOverdue?: boolean;
  isDueToday?: boolean;
}

const props = withDefaults(defineProps<{ tasks?: Task[] }>(), { tasks: () => [] });

type FilterState = 'all' | 'overdue' | 'today' | 'week';

const filter = ref<FilterState>('all');

const today = new Date();
today.setHours(0, 0, 0, 0);

const weekEnd = new Date(today);
weekEnd.setDate(weekEnd.getDate() + 7);

/**
 * Check if a date is today
 */
function isToday(dateStr?: string): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  date.setHours(0, 0, 0, 0);
  return date.getTime() === today.getTime();
}

/**
 * Check if a date is overdue
 */
function isOverdue(dateStr?: string): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  date.setHours(0, 0, 0, 0);
  return date.getTime() < today.getTime();
}

/**
 * Check if a date is within this week
 */
function isThisWeek(dateStr?: string): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  date.setHours(0, 0, 0, 0);
  return date.getTime() >= today.getTime() && date.getTime() <= weekEnd.getTime();
}

const filteredTasks = computed(() => {
  return props.tasks.filter((task) => {
    if (task.status === 'Completed') return false;
    if (filter.value === 'overdue') return isOverdue(task.dueDate);
    if (filter.value === 'today') return isToday(task.dueDate);
    if (filter.value === 'week') return isThisWeek(task.dueDate);
    return true;
  });
});

const overdueTasks = computed(
  () => props.tasks.filter((task) => task.status !== 'Completed' && isOverdue(task.dueDate))
);

// Using design system priority tokens
const priorityConfig: Record<string, { bg: string; text: string; border: string }> = {
  Urgent: {
    bg: 'bg-[var(--priority-urgent-bg)] dark:bg-[var(--priority-urgent)]/15',
    text: 'text-[var(--priority-urgent)]',
    border: 'border-[var(--priority-urgent)]/30'
  },
  High: {
    bg: 'bg-[var(--priority-high-bg)] dark:bg-[var(--priority-high)]/15',
    text: 'text-[var(--priority-high)]',
    border: 'border-[var(--priority-high)]/30'
  },
  Medium: {
    bg: 'bg-[var(--priority-medium-bg)] dark:bg-[var(--priority-medium)]/15',
    text: 'text-[var(--priority-medium)]',
    border: 'border-[var(--priority-medium)]/30'
  },
  Low: {
    bg: 'bg-[var(--priority-low-bg)] dark:bg-[var(--priority-low)]/15',
    text: 'text-[var(--priority-low)]',
    border: 'border-[var(--priority-low)]/30'
  }
};

/**
 * Get priority config
 */
function getPriorityConfig(priority: string) {
  return priorityConfig[priority] || priorityConfig['Medium'];
}

/**
 * Format date for display
 */
function formatDate(dateStr?: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isToday(dateStr)) return t('today');
  if (isOverdue(dateStr)) {
    const days = Math.floor((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    return days === 1 ? t('yesterday') : t('daysAgo', { count: days });
  }
  return date.toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
}

const filterButtons: { id: FilterState; labelKey: string }[] = [
  { id: 'all', labelKey: 'taskFilterAll' },
  { id: 'overdue', labelKey: 'taskFilterOverdue' },
  { id: 'today', labelKey: 'taskFilterToday' },
  { id: 'week', labelKey: 'taskFilterWeek' }
];
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-raised)] dark:bg-[var(--surface-raised)]/80 dark:backdrop-blur-sm">
    <!-- Header - Orange accent -->
    <div class="flex items-center justify-between border-b border-[var(--border-default)]/50 px-5 py-4">
      <div class="flex items-center gap-3">
        <div class="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15">
          <ListTodo class="size-4 text-[var(--color-primary-default)]" />
        </div>
        <h3 class="text-[var(--text-primary)] text-sm font-semibold tracking-tight">{{ t('tasks') }}</h3>
      </div>
      <Button variant="ghost" size="sm" href="/tasks" class="gap-1 text-xs font-medium">
        {{ t('viewAll') }}
        <ChevronRight class="size-3.5" />
      </Button>
    </div>

    <!-- Filter tabs -->
    <div class="flex gap-1 border-b border-[var(--border-default)]/50 px-4 py-2">
      <Button
        v-for="btn in filterButtons"
        :key="btn.id"
        :variant="filter === btn.id ? 'secondary' : 'ghost'"
        size="sm"
        class="h-7 px-3 text-xs font-medium transition-all duration-200"
        :class="filter === btn.id ? 'bg-[var(--surface-sunken)] shadow-sm' : 'hover:bg-[var(--surface-sunken)]/50'"
        @click="filter = btn.id"
      >
        {{ t(btn.labelKey) }}
        <Badge
          v-if="btn.id === 'overdue' && overdueTasks.length > 0"
          class="ml-1.5 h-4 min-w-4 bg-[var(--task-overdue)] px-1 text-[10px] font-bold text-white"
        >
          {{ overdueTasks.length }}
        </Badge>
      </Button>
    </div>

    <!-- Task list -->
    <div class="flex-1 overflow-auto">
      <div v-if="filteredTasks.length === 0" class="flex h-full flex-col items-center justify-center py-10 text-center">
        <div class="mb-3 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
          <ListTodo class="size-6 text-[var(--text-tertiary)]" />
        </div>
        <p class="text-[var(--text-secondary)] text-sm font-medium">{{ t('noTasksFound') }}</p>
        <p class="text-[var(--text-tertiary)] text-xs">{{ t('allCaughtUp') }}</p>
      </div>
      <div v-else class="divide-y divide-[var(--border-default)]/30">
        <a
          v-for="task in filteredTasks"
          :key="task.id"
          :href="`/tasks?view=${task.id}`"
          class="group flex items-center gap-3 px-5 py-3 transition-all duration-200 hover:bg-[var(--color-primary-light)] dark:hover:bg-[var(--color-primary-default)]/5"
        >
          <!-- Status icon -->
          <button class="flex-shrink-0 text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]">
            <CheckCircle2 v-if="task.status === 'Completed'" class="size-5 text-[var(--task-completed)]" />
            <Circle v-else class="size-5" />
          </button>

          <!-- Task details -->
          <div class="min-w-0 flex-1">
            <p
              class="text-[var(--text-primary)] truncate text-sm font-medium transition-colors group-hover:text-[var(--color-primary-default)]"
              :class="task.status === 'Completed' ? 'text-[var(--text-tertiary)] line-through' : ''"
            >
              {{ task.subject }}
            </p>
            <p class="text-[var(--text-secondary)] mt-0.5 truncate text-xs">{{ task.status }}</p>
          </div>

          <!-- Priority badge -->
          <Badge
            variant="outline"
            :class="`flex-shrink-0 border text-[10px] font-semibold ${getPriorityConfig(task.priority).bg} ${getPriorityConfig(task.priority).text} ${getPriorityConfig(task.priority).border}`"
          >
            {{ task.priority }}
          </Badge>

          <!-- Due date -->
          <span
            v-if="task.dueDate"
            class="flex-shrink-0 text-xs font-medium tabular-nums"
            :class="isOverdue(task.dueDate) ? 'text-[var(--task-overdue)]' : 'text-[var(--text-secondary)]'"
          >
            {{ formatDate(task.dueDate) }}
          </span>
        </a>
      </div>
    </div>
  </div>
</template>