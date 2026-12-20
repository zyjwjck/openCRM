<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/lead-kanban/LeadKanban.svelte`.
 */
import { computed } from 'vue';
import { KanbanBoard } from '@/components/ui/kanban';
import LeadCard from './LeadCard.vue';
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
  lead_count: number;
  leads: any[];
}

interface KanbanData {
  mode?: string;
  pipeline?: Record<string, any> | null;
  columns: Column[];
  total_leads?: number;
}

interface Props {
  data?: KanbanData | null;
  loading?: boolean;
  onStatusChange: (leadId: string, newStatus: string, columnId: string) => Promise<void>;
  onCardClick: (lead: any) => void;
}

const props = withDefaults(defineProps<Props>(), {
  data: null,
  loading: false
});

// Transform data to use generic field names
const transformedData = computed(() => {
  if (!props.data) return null;

  return {
    mode: props.data.mode,
    pipeline: props.data.pipeline,
    columns: props.data.columns.map((col) => ({
      ...col,
      items: col.leads || [],
      item_count: col.lead_count || col.leads?.length || 0
    })),
    total_items: props.data.total_leads
  };
});
</script>

<template>
  <KanbanBoard
    :data="transformedData"
    :loading="props.loading"
    itemName="lead"
    itemNamePlural="leads"
    :onItemMove="props.onStatusChange"
    :onCardClick="props.onCardClick"
    :CardComponent="LeadCard"
    :emptyMessage="tr('noKanbanData')"
  />
</template>
