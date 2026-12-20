<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/kanban/KanbanColumn.svelte`.
 * Native HTML5 drag-and-drop; class strings kept verbatim.
 */
import { computed, type Component } from 'vue';
import { TrendingUp, DollarSign } from 'lucide-vue-next';
import { useI18n } from '@/lib/i18n';

const { t } = useI18n();

interface Column {
  id: string;
  name: string;
  color: string;
  item_count?: number;
  lead_count?: number;
  task_count?: number;
  wip_limit?: number | null;
  items: any[];
}

interface Props {
  column: Column;
  itemName?: string;
  isDragOver?: boolean;
  CardComponent?: Component | null;
  onDragOver: (e: DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent) => void;
  onCardClick: (item: any) => void;
  onCardDragStart: (e: DragEvent, item: any) => void;
  onCardDragEnd: (e?: DragEvent) => void;
}

const props = withDefaults(defineProps<Props>(), {
  itemName: 'item',
  isDragOver: false,
  CardComponent: null
});

// Check if column is at WIP limit
const isAtWipLimit = computed(() => {
  const limit = props.column.wip_limit;
  const count = props.column.item_count;
  return (
    limit !== null &&
    limit !== undefined &&
    count !== undefined &&
    count !== null &&
    count >= limit
  );
});

// Get item count (supports item_count, lead_count, task_count)
const itemCount = computed(
  () =>
    props.column.item_count ??
    props.column.lead_count ??
    props.column.task_count ??
    props.column.items?.length ??
    0
);

// Calculate total pipeline value for this column
const columnValue = computed(() => {
  if (!props.column.items) return 0;
  return props.column.items.reduce((sum, item) => {
    const amount = parseFloat(String(item.opportunity_amount || item.opportunityAmount || 0));
    return sum + (isNaN(amount) ? 0 : amount);
  }, 0);
});

// Format column value
function formatColumnValue(value: number) {
  if (value === 0) return null;
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  } else if (value >= 1000) {
    return `${(value / 1000).toFixed(0)}K`;
  }
  return value.toFixed(0);
}

// Get stage-specific gradient based on column color or name
function getColumnGradient(col: Column) {
  const name = col.name?.toLowerCase() || '';
  const color = col.color?.toLowerCase() || '';

  // Match by common stage names or colors
  if (name.includes('closed') || name.includes('won') || color.includes('green')) {
    return 'from-emerald-500 to-teal-500';
  }
  if (name.includes('lost') || name.includes('reject') || color.includes('red')) {
    return 'from-rose-500 to-red-500';
  }
  if (name.includes('recycl') || name.includes('nurtur') || color.includes('purple')) {
    return 'from-violet-500 to-purple-500';
  }
  if (name.includes('process') || name.includes('qualif') || color.includes('blue')) {
    return 'from-blue-500 to-indigo-500';
  }
  if (name.includes('assign') || name.includes('new') || color.includes('cyan')) {
    return 'from-cyan-500 to-blue-500';
  }
  // Default
  return 'from-slate-500 to-gray-500';
}

/** Handle drag over */
function handleDragOver(e: DragEvent) {
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'move';
  }
  props.onDragOver(e);
}

// Card handlers (avoid inline typing in the template)
function handleCardClick(item: any) {
  props.onCardClick(item);
}
function handleCardDragStart(e: DragEvent, item: any) {
  props.onCardDragStart(e, item);
}
function createCardClickHandler(item: any) {
  return () => handleCardClick(item);
}
function createCardDragStartHandler(item: any) {
  return (e: DragEvent) => handleCardDragStart(e, item);
}
function handleCardKeydown(e: KeyboardEvent, item: any) {
  if (e.key === 'Enter' || e.key === ' ') props.onCardClick(item);
}
</script>

<template>
  <div
    class="kanban-column group flex w-[280px] shrink-0 flex-col rounded-2xl transition-all duration-300"
    :class="{ 'drag-over': props.isDragOver, 'wip-exceeded': isAtWipLimit }"
    role="region"
    :aria-label="t('columnAriaLabel', { name: props.column.name, count: itemCount })"
    @dragover="handleDragOver"
    @dragleave="props.onDragLeave"
    @drop="props.onDrop"
  >
    <!-- Column Header - Glass with gradient accent -->
    <div class="column-header relative overflow-hidden rounded-t-2xl">
      <!-- Gradient background bar -->
      <div
        class="absolute inset-x-0 top-0 h-1 bg-gradient-to-r"
        :class="getColumnGradient(props.column)"
      ></div>

      <!-- Glass header content -->
      <div
        class="relative flex items-center justify-between px-4 py-3 backdrop-blur-sm
      bg-white/60 dark:bg-white/[0.04]
      border border-white/20 dark:border-white/[0.06]
      border-b-0"
      >
        <div class="flex items-center gap-2.5">
          <h3 class="text-sm font-bold tracking-tight text-gray-800 dark:text-white/90">
            {{ props.column.name }}
          </h3>
          <div class="flex items-center gap-1.5">
            <span
              class="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-gradient-to-r px-1.5 text-[0.65rem] font-bold text-white shadow-sm"
              :class="getColumnGradient(props.column)"
            >
              {{ itemCount }}
            </span>
            <span
              v-if="props.column.wip_limit"
              class="rounded-full px-1.5 py-0.5 text-[0.6rem] font-semibold tracking-wide"
              :class="
                isAtWipLimit
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                  : 'bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400'
              "
            >
              max {{ props.column.wip_limit }}
            </span>
          </div>
        </div>

        <!-- Column value indicator -->
        <div
          v-if="columnValue > 0"
          class="flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 dark:bg-emerald-500/10"
        >
          <TrendingUp class="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          <span class="text-[0.7rem] font-bold text-emerald-700 dark:text-emerald-300">
            {{ formatColumnValue(columnValue) }}
          </span>
        </div>
      </div>
    </div>

    <!-- Column Content - Cards container -->
    <div
      class="column-content flex-1 space-y-2.5 overflow-y-auto px-2 py-3
      bg-gradient-to-b from-gray-50/80 to-gray-100/50
      dark:from-white/[0.02] dark:to-white/[0.01]
      border-x border-white/20 dark:border-white/[0.04]"
      style="max-height: calc(100vh - 280px)"
    >
      <div
        v-for="(item, index) in props.column.items"
        :key="item.id"
        class="card-wrapper animate-in"
        :style="{ animationDelay: `${Math.min(index * 40, 300)}ms` }"
      >
        <component
          v-if="props.CardComponent"
          :is="props.CardComponent"
          :item="item"
          :onclick="createCardClickHandler(item)"
          :ondragstart="createCardDragStartHandler(item)"
          :ondragend="props.onCardDragEnd"
        />
        <!-- Default card rendering -->
        <div
          v-else
          class="cursor-pointer rounded-xl border border-white/10 bg-white/80 p-3.5 shadow-sm backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/[0.06] dark:bg-white/[0.03]"
          draggable="true"
          role="button"
          tabindex="0"
          @click="props.onCardClick(item)"
          @keydown="handleCardKeydown($event, item)"
          @dragstart="handleCardDragStart($event, item)"
          @dragend="props.onCardDragEnd"
        >
          <div class="font-medium text-gray-900 dark:text-gray-100">
            {{ item.title || item.name || 'Untitled' }}
          </div>
        </div>
      </div>

      <div
        v-if="props.column.items.length === 0"
        class="flex h-28 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200/60 text-center dark:border-white/[0.06]"
      >
        <div class="text-2xl opacity-30">📭</div>
        <span class="text-xs font-medium text-gray-400 dark:text-gray-500">
          {{ t('noItemsYet') }}
        </span>
      </div>
    </div>

    <!-- Column Footer - Subtle summary -->
    <div
      class="column-footer flex items-center justify-center rounded-b-2xl px-4 py-2
      bg-white/40 dark:bg-white/[0.02]
      border border-t-0 border-white/20 dark:border-white/[0.04]"
    >
      <span
        class="text-[0.65rem] font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500"
      >
        {{ t('itemCount', { count: itemCount }) }}
      </span>
    </div>
  </div>
</template>

<style scoped>
  .kanban-column {
    --column-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -2px rgba(0, 0, 0, 0.05);
    box-shadow: var(--column-shadow);
  }

  :global(.dark .kanban-column){
    --column-shadow: 0 4px 15px -3px rgba(0, 0, 0, 0.3), 0 2px 6px -2px rgba(0, 0, 0, 0.2);
  }

  /* Drag over state - Glowing effect */
  .kanban-column.drag-over {
    --column-shadow: 0 0 0 2px rgba(34, 211, 238, 0.5), 0 0 30px -5px rgba(34, 211, 238, 0.3);
    transform: scale(1.01);
  }

  .kanban-column.drag-over .column-content {
    background: linear-gradient(
      to bottom,
      rgba(34, 211, 238, 0.08),
      rgba(34, 211, 238, 0.03)
    );
  }

  :global(.dark .kanban-column.drag-over .column-content){
    background: linear-gradient(
      to bottom,
      rgba(34, 211, 238, 0.1),
      rgba(34, 211, 238, 0.02)
    );
  }

  /* WIP exceeded state */
  .kanban-column.wip-exceeded .column-header {
    background: linear-gradient(
      to right,
      rgba(251, 113, 133, 0.1),
      rgba(251, 113, 133, 0.05)
    );
  }

  :global(.dark .kanban-column.wip-exceeded .column-header){
    background: linear-gradient(
      to right,
      rgba(251, 113, 133, 0.15),
      rgba(251, 113, 133, 0.05)
    );
  }

  /* Card animation on load */
  .card-wrapper {
    opacity: 0;
    animation: card-fade-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  @keyframes card-fade-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Scrollbar styling */
  .column-content::-webkit-scrollbar {
    width: 4px;
  }

  .column-content::-webkit-scrollbar-track {
    background: transparent;
  }

  .column-content::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.1);
    border-radius: 100px;
  }

  :global(.dark .column-content::-webkit-scrollbar-thumb){
    background: rgba(255, 255, 255, 0.1);
  }

  .column-content::-webkit-scrollbar-thumb:hover {
    background: rgba(0, 0, 0, 0.2);
  }

  :global(.dark .column-content::-webkit-scrollbar-thumb:hover){
    background: rgba(255, 255, 255, 0.2);
  }
</style>
