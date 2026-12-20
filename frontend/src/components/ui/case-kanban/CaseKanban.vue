<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/case-kanban/CaseKanban.svelte`.
 */
import { computed } from 'vue';
import { KanbanBoard } from '@/components/ui/kanban';
import CaseCard from './CaseCard.vue';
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
  case_count?: number;
  cases?: any[];
}

interface KanbanData {
  mode?: string;
  pipeline?: Record<string, any> | null;
  columns: Column[];
  total_cases?: number;
}

interface Props {
  data?: KanbanData | null;
  loading?: boolean;
  onStatusChange: (caseId: string, newStatus: string, columnId: string) => Promise<void>;
  onCardClick: (caseItem: any) => void;
}

const props = withDefaults(defineProps<Props>(), {
  data: null,
  loading: false
});

const columnNameKeys: Record<string, string> = {
  New: 'statusNew',
  Assigned: 'statusAssigned',
  Pending: 'statusPending',
  Closed: 'statusClosed',
  Rejected: 'statusRejected',
  Duplicate: 'statusDuplicate'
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
      items: col.cases || [],
      item_count: col.case_count || col.cases?.length || 0
    })),
    total_items: props.data.total_cases
  };
});
</script>

<template>
  <KanbanBoard
    :data="transformedData"
    :loading="props.loading"
    itemName="case"
    itemNamePlural="cases"
    :onItemMove="props.onStatusChange"
    :onCardClick="props.onCardClick"
    :CardComponent="CaseCard"
    :emptyMessage="tr('noKanbanData')"
  />
</template>
