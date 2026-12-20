<script setup lang="ts">
/**
 * Pagination —— 与旧版
 * `frontend/src/lib/components/ui/pagination/Pagination.svelte` 逐字一致。
 */
import { ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-vue-next';
import { ref, computed } from 'vue';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import Popover from '@/components/ui/popover/Popover.vue';

const props = withDefaults(defineProps<{
  page?: number;
  limit?: number;
  total?: number;
  limitOptions?: number[];
  class?: string;
  onPageChange?: (page: number) => void;
  onLimitChange?: (limit: number) => void;
}>(), {
  page: 1,
  limit: 10,
  total: 0,
  limitOptions: () => [10, 25, 50, 100],
});

const { t: tr } = useI18n();

const totalPages = computed(() => Math.ceil(props.total / props.limit) || 1);
const startItem = computed(() => (props.page - 1) * props.limit + 1);
const endItem = computed(() => Math.min(props.page * props.limit, props.total));

const limitPopoverOpen = ref(false);

function handlePrevious() {
  if (props.page > 1) props.onPageChange?.(props.page - 1);
}

function handleNext() {
  if (props.page < totalPages.value) props.onPageChange?.(props.page + 1);
}

function handleLimitSelect(newLimit: number) {
  limitPopoverOpen.value = false;
  if (newLimit !== props.limit) props.onLimitChange?.(newLimit);
}
</script>

<template>
  <div
    v-if="props.total > 0"
    :class="cn(
      'relative mt-6 flex flex-col items-center gap-4 px-1 sm:flex-row sm:justify-between',
      props.class,
    )"
  >
    <!-- Left side: Results summary -->
    <div class="flex items-center gap-2">
      <p class="text-sm text-muted-foreground">
        {{ tr('pagination_info', { start: startItem, end: endItem, total: props.total }) }}
      </p>
    </div>

    <!-- Right side: Controls -->
    <div class="flex items-center gap-3">
      <!-- Rows per page selector -->
      <div class="flex items-center gap-2">
        <span class="text-xs font-medium uppercase tracking-wide text-muted-foreground/70">{{ tr('rows') }}</span>
        <Popover part="root" v-model:open="limitPopoverOpen">
          <Popover part="trigger" :as-child="true">
            <button
              type="button"
              :class="cn(
                'group inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/60 bg-card/50 px-3 text-sm font-medium text-foreground shadow-sm backdrop-blur-sm transition-all duration-150 hover:border-border hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              )"
            >
              <span class="tabular-nums">{{ props.limit }}</span>
              <ChevronsUpDown class="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-foreground" />
            </button>
          </Popover>
          <Popover part="content" align="end" class="w-28 p-1.5">
            <div class="flex flex-col gap-0.5">
              <button
                v-for="option in props.limitOptions"
                :key="option"
                type="button"
                :class="cn(
                  'flex w-full items-center justify-center rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  option === props.limit
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-muted',
                )"
                @click="handleLimitSelect(option)"
              >
                {{ option }}
              </button>
            </div>
          </Popover>
        </Popover>
      </div>

      <!-- Divider -->
      <div class="h-5 w-px bg-border/60"></div>

      <!-- Page navigation -->
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="props.page <= 1"
          @click="handlePrevious"
          :aria-label="tr('previous')"
          class="group inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-card/50 text-muted-foreground shadow-sm backdrop-blur-sm transition-all duration-150 hover:border-border hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronLeft class="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        </button>

        <!-- Page indicator pill -->
        <div class="flex min-w-[7rem] items-center justify-center gap-1 rounded-lg border border-border/40 bg-muted/30 px-3 py-1.5">
          <span class="text-sm font-semibold tabular-nums text-foreground">{{ props.page }}</span>
          <span class="text-xs text-muted-foreground">/</span>
          <span class="text-sm tabular-nums text-muted-foreground">{{ totalPages }}</span>
        </div>

        <button
          type="button"
          :disabled="props.page >= totalPages"
          @click="handleNext"
          :aria-label="tr('next')"
          class="group inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-card/50 text-muted-foreground shadow-sm backdrop-blur-sm transition-all duration-150 hover:border-border hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronRight class="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </div>
  </div>
</template>
