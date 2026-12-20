<script setup lang="ts">
/**
 * FocusBar —— 旧版 `dashboard/FocusBar.svelte` 的 Vue 版。
 * class 字符串逐字一致。
 */
import { computed, type Component } from 'vue';
import { AlertCircle, Calendar, Phone, Flame, Zap } from 'lucide-vue-next';
import { t } from '@/lib/i18n';

interface Props {
  overdueCount?: number;
  todayCount?: number;
  followupsCount?: number;
  hotLeadsCount?: number;
}

const props = withDefaults(defineProps<Props>(), {
  overdueCount: 0,
  todayCount: 0,
  followupsCount: 0,
  hotLeadsCount: 0
});

interface FocusItem {
  href: string;
  icon: Component;
  iconClass: string;
  bgClass: string;
  count: number;
  label: string;
  show: boolean;
}

const items = computed<FocusItem[]>(() => [
  {
    href: '/tasks?filter=overdue',
    icon: AlertCircle,
    iconClass: 'text-[var(--task-overdue)]',
    bgClass: 'bg-[var(--task-overdue-bg)] dark:bg-[var(--task-overdue)]/15',
    count: props.overdueCount,
    label: t('focusBar.overdueTasks'),
    show: props.overdueCount > 0
  },
  {
    href: '/tasks?filter=today',
    icon: Calendar,
    iconClass: 'text-[var(--task-due-today)]',
    bgClass: 'bg-[var(--task-due-today-bg)] dark:bg-[var(--task-due-today)]/15',
    count: props.todayCount,
    label: t('focusBar.tasksDueToday'),
    show: true
  },
  {
    href: '/leads?filter=followup_today',
    icon: Phone,
    iconClass: 'text-[var(--activity-call)]',
    bgClass: 'bg-[var(--color-success-light)] dark:bg-[var(--activity-call)]/15',
    count: props.followupsCount,
    label: t('focusBar.followupsToday'),
    show: true
  },
  {
    href: '/leads?rating=A',
    icon: Flame,
    iconClass: 'text-[var(--lead-hot)]',
    bgClass: 'bg-[var(--lead-hot-bg)] dark:bg-[var(--lead-hot)]/15',
    count: props.hotLeadsCount,
    label: t('focusBar.hotLeads'),
    show: props.hotLeadsCount > 0
  }
]);

const visibleItems = computed(() => items.value.filter((item) => item.show));
const hasUrgentItems = computed(() => props.overdueCount > 0);
</script>

<template>
  <div
    v-if="visibleItems.length > 0"
    :class="hasUrgentItems
      ? 'relative overflow-hidden rounded-[var(--radius-lg)] border px-4 py-3 backdrop-blur-sm transition-all duration-300 sm:px-6 border-[var(--task-overdue)]/30 bg-[var(--task-overdue-bg)] dark:border-[var(--task-overdue)]/20 dark:bg-[var(--task-overdue)]/10'
      : 'relative overflow-hidden rounded-[var(--radius-lg)] border px-4 py-3 backdrop-blur-sm transition-all duration-300 sm:px-6 border-[var(--border-default)] bg-[var(--surface-raised)]/50 dark:bg-[var(--surface-raised)]/30'"
  >
    <!-- Subtle gradient overlay -->
    <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent dark:via-white/[0.02]"></div>

    <div class="relative flex items-center gap-3 sm:gap-5">
      <!-- Label with icon - Orange accent -->
      <div class="hidden items-center gap-2 sm:flex">
        <div class="flex size-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15">
          <Zap class="size-4 text-[var(--color-primary-default)]" />
        </div>
        <span class="text-[var(--text-secondary)] text-xs font-semibold uppercase tracking-wider">
          {{ t('dashboard') }}
        </span>
      </div>

      <!-- Divider -->
      <div class="hidden h-6 w-px bg-[var(--border-default)]/50 sm:block"></div>

      <!-- Items -->
      <div class="flex flex-1 items-center gap-1 overflow-x-auto sm:gap-2">
        <a
          v-for="item in visibleItems"
          :key="item.href"
          :href="item.href"
          class="group flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 transition-all duration-200 hover:bg-white/50 dark:hover:bg-white/5 sm:gap-2.5 sm:px-4"
        >
          <div class="flex size-8 items-center justify-center rounded-[var(--radius-md)] transition-transform duration-200 group-hover:scale-110" :class="item.bgClass">
            <component :is="item.icon" class="size-4" :class="item.iconClass" />
          </div>
          <div class="flex items-center gap-2">
            <span class="text-[var(--text-primary)] text-base font-bold tabular-nums">{{ item.count }}</span>
            <span class="text-[var(--text-secondary)] hidden text-xs font-medium sm:inline">{{ item.label }}</span>
          </div>
        </a>
      </div>
    </div>
  </div>
</template>