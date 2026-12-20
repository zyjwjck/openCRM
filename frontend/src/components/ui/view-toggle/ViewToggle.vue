<script setup lang="ts">
/**
 * ViewToggle —— 与旧版
 * `frontend/src/lib/components/ui/view-toggle/ViewToggle.svelte` 逐字一致。
 */
import { LayoutGrid, Table2 } from 'lucide-vue-next';
import { useI18n } from '@/lib/i18n';
import type { ViewMode } from './types';

const props = defineProps<{
  view?: ViewMode;
  onchange?: (view: ViewMode) => void;
}>();

const { t: tr } = useI18n();

function handleChange(newView: ViewMode) {
  if (newView !== props.view) {
    props.onchange?.(newView);
  }
}
</script>

<template>
  <div
    class="flex rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
    role="group"
    :aria-label="tr('viewModeToggle')"
  >
    <button
      type="button"
      @click="handleChange('table')"
      :class="[
        'flex items-center gap-1.5 rounded-l-lg px-3 py-1.5 text-sm font-medium transition-colors',
        props.view === 'table'
          ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100'
          : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800/50 dark:hover:text-gray-300',
      ]"
      :aria-pressed="props.view === 'table'"
      :aria-label="tr('tableView')"
    >
      <Table2 class="h-4 w-4" />
      <span class="hidden sm:inline">{{ tr('table') }}</span>
    </button>
    <button
      type="button"
      @click="handleChange('kanban')"
      :class="[
        'flex items-center gap-1.5 rounded-r-lg border-l border-gray-200 px-3 py-1.5 text-sm font-medium transition-colors dark:border-gray-700',
        props.view === 'kanban'
          ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100'
          : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800/50 dark:hover:text-gray-300',
      ]"
      :aria-pressed="props.view === 'kanban'"
      :aria-label="tr('kanbanView')"
    >
      <LayoutGrid class="h-4 w-4" />
      <span class="hidden sm:inline">{{ tr('kanban') }}</span>
    </button>
  </div>
</template>
