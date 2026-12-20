<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/kanban/KanbanBoard.svelte`.
 * Native HTML5 drag-and-drop; class strings kept verbatim.
 */
import { ref, computed, watch, type Component } from 'vue';
import { toast } from 'vue-sonner';
import KanbanColumn from './KanbanColumn.vue';
import { Loader2, TrendingUp, Users, Flame, Zap } from 'lucide-vue-next';
import { useI18n } from '@/lib/i18n';

const { t } = useI18n();

interface Column {
  id: string;
  name: string;
  order: number;
  color: string;
  stage_type?: string;
  is_status_column?: boolean;
  wip_limit?: number | null;
  item_count?: number;
  items: any[];
}

interface KanbanData {
  mode?: string;
  pipeline?: Record<string, any> | null;
  columns: Column[];
  total_items?: number;
  total_leads?: number;
  total_tasks?: number;
}

interface Props {
  data?: KanbanData | null;
  loading?: boolean;
  itemName?: string;
  itemNamePlural?: string;
  onItemMove: (itemId: string, newStatus: string, columnId: string) => Promise<void>;
  onCardClick: (item: any) => void;
  CardComponent?: Component | null;
  emptyMessage?: string;
}

const props = withDefaults(defineProps<Props>(), {
  data: null,
  loading: false,
  itemName: 'item',
  itemNamePlural: 'items',
  CardComponent: null
});

const resolvedEmptyMessage = computed(() => props.emptyMessage ?? t('noDataAvailable'));

// Local mutable copy of columns for optimistic updates
const localColumns = ref<Column[]>([]);

// Sync local columns when data changes from server
watch(
  () => props.data?.columns,
  (columns) => {
    if (columns) {
      // Shallow copy: the API payload may carry non-cloneable values, and
      // mutation of nested items still triggers reactivity via `localColumns`
      // being a ref of a new array. (legacy used a plain reference)
      localColumns.value = columns.map((c) => ({ ...c, items: [...(c.items || [])] }));
    }
  },
  { immediate: true, deep: true }
);

// Drag state
const draggedItem = ref<any>(null);
const dragSourceColumn = ref<string | null>(null);
const dragOverColumn = ref<string | null>(null);

// Mobile: Selected column for single-column view
const mobileActiveColumn = ref('');

// Set initial mobile column when data loads
watch(
  localColumns,
  (columns) => {
    if (columns.length > 0 && !mobileActiveColumn.value) {
      mobileActiveColumn.value = columns[0].id;
    }
  },
  { immediate: true }
);

// Calculate pipeline statistics
const pipelineStats = computed(() => {
  if (!localColumns.value || localColumns.value.length === 0) {
    return { totalValue: 0, hotCount: 0, avgValue: 0 };
  }

  let totalValue = 0;
  let hotCount = 0;
  let itemCount = 0;

  localColumns.value.forEach((col) => {
    col.items?.forEach((item) => {
      const amount = parseFloat(String(item.opportunity_amount || item.opportunityAmount || 0));
      if (!isNaN(amount)) totalValue += amount;
      if (item.rating === 'A') hotCount++;
      itemCount++;
    });
  });

  return {
    totalValue,
    hotCount,
    avgValue: itemCount > 0 ? totalValue / itemCount : 0
  };
});

// Format large numbers
function formatValue(value: number) {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  } else if (value >= 1000) {
    return `${(value / 1000).toFixed(0)}K`;
  }
  return value.toFixed(0);
}

/** Handle drag start */
function handleDragStart(e: DragEvent, item: any, columnId: string) {
  draggedItem.value = item;
  dragSourceColumn.value = columnId;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.id);
  }

  // Add dragging class after a small delay to allow the drag image to be set
  requestAnimationFrame(() => {
    if (e.target instanceof HTMLElement) {
      e.target.style.opacity = '0.5';
    }
  });
}

/** Handle drag over a column */
function handleDragOver(e: DragEvent, columnId: string) {
  e.preventDefault();
  if (dragOverColumn.value !== columnId) {
    dragOverColumn.value = columnId;
  }
}

/** Handle drag leave */
function handleDragLeave() {
  // Small delay to prevent flicker when moving between cards
  setTimeout(() => {
    dragOverColumn.value = null;
  }, 50);
}

/** Handle drop on column */
async function handleDrop(e: DragEvent, targetColumnId: string) {
  e.preventDefault();
  dragOverColumn.value = null;

  if (!draggedItem.value || dragSourceColumn.value === targetColumnId) {
    draggedItem.value = null;
    dragSourceColumn.value = null;
    return;
  }

  const item = draggedItem.value;
  const sourceColumnId = dragSourceColumn.value;

  // Reset drag state
  draggedItem.value = null;
  dragSourceColumn.value = null;

  // Optimistic update: move item in local state immediately
  const sourceCol = localColumns.value.find((c) => c.id === sourceColumnId);
  const targetCol = localColumns.value.find((c) => c.id === targetColumnId);

  if (sourceCol && targetCol) {
    // Remove from source column
    const itemIndex = sourceCol.items.findIndex((i) => i.id === item.id);
    if (itemIndex !== -1) {
      sourceCol.items.splice(itemIndex, 1);
      sourceCol.item_count = (sourceCol.item_count ?? 0) - 1;
    }

    // Add to target column (at the top)
    targetCol.items.unshift({ ...item, status: targetColumnId });
    targetCol.item_count = (targetCol.item_count ?? 0) + 1;

    // Trigger reactivity by reassigning
    localColumns.value = [...localColumns.value];
  }

  try {
    // Call the move handler
    await props.onItemMove(item.id, targetColumnId, targetColumnId);
  } catch (error) {
    console.error(`Failed to move ${props.itemName}:`, error);
    toast.error(t('failedToMoveItem'));

    // Revert optimistic update on error
    if (sourceCol && targetCol) {
      // Remove from target column
      const itemIndex = targetCol.items.findIndex((i) => i.id === item.id);
      if (itemIndex !== -1) {
        targetCol.items.splice(itemIndex, 1);
        targetCol.item_count = (targetCol.item_count ?? 0) - 1;
      }

      // Add back to source column
      sourceCol.items.unshift(item);
      sourceCol.item_count = (sourceCol.item_count ?? 0) + 1;

      // Trigger reactivity
      localColumns.value = [...localColumns.value];
    }
  }
}

/** Handle drag end */
function handleDragEnd(e?: DragEvent) {
  if (e?.target instanceof HTMLElement) {
    e.target.style.opacity = '1';
  }
  draggedItem.value = null;
  dragSourceColumn.value = null;
  dragOverColumn.value = null;
}

// Column handlers bound per-column (avoid inline typing in the template)
function createDragOverHandler(columnId: string) {
  return (e: DragEvent) => handleDragOver(e, columnId);
}
function createDropHandler(columnId: string) {
  return (e: DragEvent) => handleDrop(e, columnId);
}
function createDragStartHandler(columnId: string) {
  return (e: DragEvent, item: any) => handleDragStart(e, item, columnId);
}

function handleCardKeydown(e: KeyboardEvent, item: any) {
  if (e.key === 'Enter' || e.key === ' ') props.onCardClick(item);
}

// Get columns sorted by order (use localColumns for optimistic updates)
const sortedColumns = computed(() =>
  localColumns.value.length > 0
    ? [...localColumns.value].sort((a, b) => a.order - b.order)
    : []
);

// Get active column for mobile view
const activeMobileColumn = computed(() =>
  sortedColumns.value.find((c) => c.id === mobileActiveColumn.value)
);

// Get total count (support both total_items and legacy total_leads/total_tasks)
const totalCount = computed(
  () => props.data?.total_items ?? props.data?.total_leads ?? props.data?.total_tasks ?? 0
);
</script>

<template>
  <div v-if="props.loading" class="flex h-96 flex-col items-center justify-center gap-4">
    <div class="relative">
      <div class="absolute inset-0 animate-ping rounded-full bg-cyan-400/30"></div>
      <div class="relative rounded-full bg-gradient-to-r from-cyan-500 to-blue-500 p-3">
        <Loader2 class="h-6 w-6 animate-spin text-white" />
      </div>
    </div>
    <p class="text-sm font-medium text-gray-500 dark:text-gray-400">Loading pipeline...</p>
  </div>

  <div
    v-else-if="!props.data || sortedColumns.length === 0"
    class="flex h-96 flex-col items-center justify-center gap-4 text-center"
  >
    <div class="rounded-2xl bg-gray-100 p-6 dark:bg-white/5">
      <Zap class="h-12 w-12 text-gray-300 dark:text-gray-600" />
    </div>
    <div>
      <p class="text-lg font-semibold text-gray-600 dark:text-gray-300">{{ resolvedEmptyMessage }}</p>
      <p class="mt-1 text-sm text-gray-400 dark:text-gray-500">{{ t('addItemsToStart') }}</p>
    </div>
  </div>

  <template v-else>
    <!-- Desktop: Horizontal scroll container with all columns -->
    <div class="kanban-board hidden md:block">
      <!-- Pipeline Stats Bar -->
      <div
        v-if="pipelineStats.totalValue > 0"
        class="mb-5 flex items-center gap-6 rounded-xl border border-white/10 bg-white/60 px-5 py-3 backdrop-blur-sm dark:border-white/[0.04] dark:bg-white/[0.02]"
      >
        <div class="flex items-center gap-3">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/20"
          >
            <TrendingUp class="h-4 w-4 text-white" />
          </div>
          <div>
            <p
              class="text-[0.65rem] font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500"
            >
              {{ t('pipelineValue') }}
            </p>
            <p class="text-lg font-bold tracking-tight text-gray-800 dark:text-white">
              AED {{ formatValue(pipelineStats.totalValue) }}
            </p>
          </div>
        </div>

        <div class="h-8 w-px bg-gray-200 dark:bg-white/10"></div>

        <div class="flex items-center gap-3">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 shadow-lg shadow-rose-500/20"
          >
            <Flame class="h-4 w-4 text-white" />
          </div>
          <div>
            <p
              class="text-[0.65rem] font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500"
            >
              {{ t('hotLeadsCount') }}
            </p>
            <p class="text-lg font-bold tracking-tight text-gray-800 dark:text-white">
              {{ pipelineStats.hotCount }}
            </p>
          </div>
        </div>

        <div class="h-8 w-px bg-gray-200 dark:bg-white/10"></div>

        <div class="flex items-center gap-3">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-purple-500 shadow-lg shadow-violet-500/20"
          >
            <Users class="h-4 w-4 text-white" />
          </div>
          <div>
            <p
              class="text-[0.65rem] font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500"
            >
              {{ t('totalItems') }}
            </p>
            <p class="text-lg font-bold tracking-tight text-gray-800 dark:text-white">
              {{ totalCount }}
            </p>
          </div>
        </div>
      </div>

      <!-- Kanban Columns -->
      <div class="columns-container flex gap-4 overflow-x-auto pb-4" style="min-height: 400px">
        <div
          v-for="(column, index) in sortedColumns"
          :key="column.id"
          class="column-animate"
          :style="{ animationDelay: `${index * 80}ms` }"
        >
          <KanbanColumn
            :column="column"
            :itemName="props.itemName"
            :CardComponent="props.CardComponent"
            :isDragOver="dragOverColumn === column.id"
            :onDragOver="createDragOverHandler(column.id)"
            :onDragLeave="handleDragLeave"
            :onDrop="createDropHandler(column.id)"
            :onCardClick="props.onCardClick"
            :onCardDragStart="createDragStartHandler(column.id)"
            :onCardDragEnd="handleDragEnd"
          />
        </div>
      </div>
    </div>

    <!-- Mobile: Tab-based single column view -->
    <div class="md:hidden">
      <!-- Column selector - Pill style -->
      <div class="mb-4 overflow-x-auto">
        <div class="flex gap-2 pb-2">
          <button
            v-for="col in sortedColumns"
            :key="col.id"
            class="shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-all"
            :class="
              mobileActiveColumn === col.id
                ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg shadow-cyan-500/25'
                : 'bg-white/60 text-gray-600 hover:bg-white dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10'
            "
            @click="mobileActiveColumn = col.id"
          >
            {{ col.name }}
            <span class="ml-1.5 rounded-full bg-white/20 px-1.5 py-0.5 text-xs">
              {{ col.item_count }}
            </span>
          </button>
        </div>
      </div>

      <!-- Active column cards -->
      <div v-if="activeMobileColumn" class="space-y-3">
        <template v-for="item in activeMobileColumn.items" :key="item.id">
          <component
            v-if="props.CardComponent"
            :is="props.CardComponent"
            :item="item"
            :onclick="() => props.onCardClick(item)"
          />
          <div
            v-else
            class="rounded-xl border border-white/10 bg-white/80 p-4 backdrop-blur-sm dark:border-white/[0.06] dark:bg-white/[0.03]"
            role="button"
            tabindex="0"
            @click="props.onCardClick(item)"
            @keydown="handleCardKeydown($event, item)"
          >
            <div class="font-medium text-gray-900 dark:text-gray-100">
              {{ item.title || item.name || 'Untitled' }}
            </div>
          </div>
        </template>

        <div
          v-if="activeMobileColumn.items.length === 0"
          class="flex h-32 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200/60 text-center dark:border-white/[0.06]"
        >
          <div class="text-3xl opacity-30">📭</div>
          <span class="text-sm font-medium text-gray-400 dark:text-gray-500">
            {{ t('noItemsInStage') }}
          </span>
        </div>
      </div>
    </div>

    <!-- Total count footer -->
    <div class="mt-6 flex items-center justify-center gap-2 text-sm text-gray-400 dark:text-gray-500">
      <div
        class="h-px flex-1 bg-gradient-to-r from-transparent via-gray-200 to-transparent dark:via-white/10"
      ></div>
      <span class="px-4 font-medium">
        {{ t('itemsAcrossStages', { count: totalCount, stages: sortedColumns.length }) }}
      </span>
      <div
        class="h-px flex-1 bg-gradient-to-r from-transparent via-gray-200 to-transparent dark:via-white/10"
      ></div>
    </div>
  </template>
</template>

<style scoped>
  /* Column entrance animation */
  .column-animate {
    opacity: 0;
    animation: column-slide-in 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  @keyframes column-slide-in {
    from {
      opacity: 0;
      transform: translateY(20px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Horizontal scroll with fade indicators */
  .columns-container {
    scrollbar-width: thin;
    scrollbar-color: rgba(0, 0, 0, 0.1) transparent;
  }

  .columns-container::-webkit-scrollbar {
    height: 6px;
  }

  .columns-container::-webkit-scrollbar-track {
    background: transparent;
  }

  .columns-container::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.1);
    border-radius: 100px;
  }

  :global(.dark .columns-container::-webkit-scrollbar-thumb){
    background: rgba(255, 255, 255, 0.1);
  }

  .columns-container::-webkit-scrollbar-thumb:hover {
    background: rgba(0, 0, 0, 0.2);
  }

  :global(.dark .columns-container::-webkit-scrollbar-thumb:hover){
    background: rgba(255, 255, 255, 0.2);
  }
</style>
