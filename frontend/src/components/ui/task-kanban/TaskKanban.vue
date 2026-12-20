<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/task-kanban/TaskKanban.svelte`.
 */
import { computed } from 'vue';
import { KanbanBoard } from '@/components/ui/kanban';
import TaskCard from './TaskCard.vue';
import { useI18n } from '@/lib/i18n';

const { t: tr } = useI18n();

interface Column {
  id: string;
  name: string;
  order: number;
  color: string;
  stage_type?: string;
  is_status_column?: boolean;
  wip_limit?: number | null;
  task_count?: number;
  tasks?: any[];
}

interface KanbanData {
  mode?: string;
  pipeline?: Record<string, any> | null;
  columns: Column[];
  total_tasks?: number;
}

interface Props {
  data?: KanbanData | null;
  loading?: boolean;
  onStatusChange: (taskId: string, newStatus: string, columnId: string) => Promise<void>;
  onCardClick: (task: any) => void;
}

const props = withDefaults(defineProps<Props>(), {
  data: null,
  loading: false
});

const columnNameKeys: Record<string, string> = {
  New: 'statusNew',
  'In Progress': 'statusInProgress',
  Completed: 'statusCompleted'
};

// Transform data to use generic field names
const transformedData = computed(() => {
  if (!props.data) return null;

  return {
    mode: props.data.mode,
    pipeline: props.data.pipeline,
    columns: props.data.columns.map((col) => ({
      ...col,
      name: columnNameKeys[col.name] ? tr(columnNameKeys[col.name]) : col.name,
      items: col.tasks || [],
      item_count: col.task_count || col.tasks?.length || 0
    })),
    total_items: props.data.total_tasks
  };
});
</script>

<template>
  <KanbanBoard
    :data="transformedData"
    :loading="props.loading"
    itemName="task"
    itemNamePlural="tasks"
    :onItemMove="props.onStatusChange"
    :onCardClick="props.onCardClick"
    :CardComponent="TaskCard"
    :emptyMessage="tr('noKanbanData')"
  />
</template>
