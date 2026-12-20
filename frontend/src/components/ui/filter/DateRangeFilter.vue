<script setup lang="ts">
import { CalendarDays, ChevronDown, X, Clock, ArrowRight } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { today, getLocalTimeZone, parseDate } from '@internationalized/date';
import type { DateValue } from '@internationalized/date';
import Popover from '@/components/ui/popover/Popover.vue';
import Calendar from '@/components/ui/calendar/Calendar.vue';
import Button from '@/components/ui/button/Button.vue';
import { cn } from '@/lib/utils';
import { formatDate as formatLocalizedDate } from '@/lib/formatting';
import { lang, useI18n } from '@/lib/i18n';

const { t: tr } = useI18n();

interface Preset {
  labelKey: string;
  shortLabel: string;
  getRange: () => { start: string; end: string };
}

const props = withDefaults(defineProps<{
  startDate?: string;
  endDate?: string;
  label?: string;
  placeholder?: string;
  class?: string;
  onchange?: (startDate: string, endDate: string) => void;
}>(), {
  startDate: '',
  endDate: '',
  label: '',
});

const emit = defineEmits<{
  'update:startDate': [value: string];
  'update:endDate': [value: string];
  change: [startDate: string, endDate: string];
}>();

const open = ref(false);
const selectingEnd = ref(false);
const startDateRef = ref(props.startDate ?? '');
const endDateRef = ref(props.endDate ?? '');

watch(() => props.startDate, (value) => { startDateRef.value = value ?? ''; });
watch(() => props.endDate, (value) => { endDateRef.value = value ?? ''; });
watch(open, (o) => {
  if (!o) selectingEnd.value = false;
});

const placeholderText = computed(() => props.placeholder ?? tr('selectDates'));

const todayDate = today(getLocalTimeZone());

// Convert string dates to DateValue for calendar
const startDateValue = computed(() => startDateRef.value ? parseDate(startDateRef.value) : undefined);
const endDateValue = computed(() => endDateRef.value ? parseDate(endDateRef.value) : undefined);

const presets: Preset[] = [
  {
    labelKey: 'today',
    shortLabel: '1d',
    getRange: () => {
      const d = todayDate.toString();
      return { start: d, end: d };
    }
  },
  {
    labelKey: 'last7Days',
    shortLabel: '7d',
    getRange: () => ({
      start: todayDate.subtract({ days: 7 }).toString(),
      end: todayDate.toString()
    })
  },
  {
    labelKey: 'last30Days',
    shortLabel: '30d',
    getRange: () => ({
      start: todayDate.subtract({ days: 30 }).toString(),
      end: todayDate.toString()
    })
  },
  {
    labelKey: 'thisMonth',
    shortLabel: 'M',
    getRange: () => ({
      start: todayDate.set({ day: 1 }).toString(),
      end: todayDate.toString()
    })
  },
  {
    labelKey: 'lastMonth',
    shortLabel: 'Prev',
    getRange: () => {
      const lastMonth = todayDate.subtract({ months: 1 });
      const lastDayOfLastMonth = lastMonth
        .set({ day: 1 })
        .add({ months: 1 })
        .subtract({ days: 1 });
      return {
        start: lastMonth.set({ day: 1 }).toString(),
        end: lastDayOfLastMonth.toString()
      };
    }
  },
  {
    labelKey: 'last90Days',
    shortLabel: '90d',
    getRange: () => ({
      start: todayDate.subtract({ days: 90 }).toString(),
      end: todayDate.toString()
    })
  }
];

function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const isZh = String(lang.value).toLowerCase().startsWith('zh');
  return formatLocalizedDate(dateStr, isZh ? 'M月d日' : 'MMM d', lang.value);
}

const displayText = computed(() => {
  if (!startDateRef.value && !endDateRef.value) return placeholderText.value;
  if (startDateRef.value && endDateRef.value) {
    if (startDateRef.value === endDateRef.value) {
      return formatLocalizedDate(startDateRef.value, undefined, lang.value);
    }
    return `${formatDateShort(startDateRef.value)} - ${formatDateShort(endDateRef.value)}`;
  }
  if (startDateRef.value) return tr('fromDate', { date: formatDateShort(startDateRef.value) });
  return tr('untilDate', { date: formatDateShort(endDateRef.value) });
});

function emitRange(start: string, end: string) {
  emit('update:startDate', start);
  emit('update:endDate', end);
  emit('change', start, end);
  props.onchange?.(start, end);
}

function handlePreset(preset: Preset) {
  const { start, end } = preset.getRange();
  startDateRef.value = start;
  endDateRef.value = end;
  emitRange(start, end);
  open.value = false;
}

function handleDateSelect(dateValue: DateValue | undefined) {
  if (!dateValue) return;
  const dateStr = dateValue.toString();

  if (!selectingEnd.value) {
    startDateRef.value = dateStr;
    endDateRef.value = '';
    emit('update:startDate', dateStr);
    emit('update:endDate', '');
    selectingEnd.value = true;
  } else {
    // Ensure end is after start
    if (dateStr < startDateRef.value) {
      endDateRef.value = startDateRef.value;
      startDateRef.value = dateStr;
      emit('update:startDate', dateStr);
      emit('update:endDate', endDateRef.value);
    } else {
      endDateRef.value = dateStr;
      emit('update:endDate', dateStr);
    }
    selectingEnd.value = false;
    emit('change', startDateRef.value, endDateRef.value);
    props.onchange?.(startDateRef.value, endDateRef.value);
    open.value = false;
  }
}

function handleClear() {
  startDateRef.value = '';
  endDateRef.value = '';
  selectingEnd.value = false;
  emitRange('', '');
}

function handleClearKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.stopPropagation();
    e.preventDefault();
    handleClear();
  }
}

const hasValue = computed(() => !!startDateRef.value || !!endDateRef.value);
</script>

<template>
  <div :class="cn('flex flex-col gap-1.5', props.class)">
    <span v-if="label" class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
      {{ label }}
    </span>

    <Popover part="root" v-model:open="open">
      <Popover part="trigger" as-child>
        <button
          type="button"
          :class="cn(
            'date-filter-trigger group',
            'relative flex h-9 w-full items-center justify-between gap-2',
            'rounded-lg border px-3 py-2',
            'bg-background/60 backdrop-blur-sm',
            'text-sm transition-all duration-200',
            'outline-none',
            // Default state
            'border-input/60',
            'hover:border-input hover:bg-background/80',
            // Focus state
            'focus:border-primary/50 focus:bg-background',
            'focus:ring-2 focus:ring-primary/20',
            // Dark mode
            'dark:bg-white/[0.03] dark:border-white/[0.08]',
            'dark:hover:bg-white/[0.05] dark:hover:border-white/[0.12]',
            'dark:focus:bg-white/[0.06] dark:focus:border-primary/40',
            // Active state
            hasValue && 'border-primary/40 bg-primary/[0.03] dark:border-primary/30 dark:bg-primary/[0.08]',
            // Open state
            open && 'ring-2 ring-primary/20 dark:ring-primary/30'
          )"
        >
          <div class="flex items-center gap-2">
            <CalendarDays
              :class="cn(
                'h-4 w-4 transition-colors duration-200',
                hasValue ? 'text-primary' : 'text-muted-foreground'
              )"
            />
            <span
              :class="cn(
                'truncate transition-colors duration-150',
                hasValue ? 'text-foreground font-medium' : 'text-muted-foreground'
              )"
            >
              {{ displayText }}
            </span>
          </div>

          <div class="flex shrink-0 items-center gap-1">
            <template v-if="hasValue">
              <!-- Active indicator -->
              <div class="h-1.5 w-1.5 rounded-full bg-primary animate-in fade-in zoom-in duration-200"></div>
              <!-- Clear button -->
              <span
                role="button"
                tabindex="0"
                @click.stop.prevent="handleClear"
                @keydown="handleClearKeydown"
                :class="cn(
                  'flex h-5 w-5 items-center justify-center rounded-md',
                  'text-muted-foreground/60 transition-all duration-150',
                  'hover:bg-muted hover:text-foreground',
                  'active:scale-90'
                )"
              >
                <X class="h-3 w-3" />
              </span>
            </template>
            <ChevronDown
              :class="cn(
                'h-4 w-4 text-muted-foreground/50 transition-transform duration-200',
                open && 'rotate-180'
              )"
            />
          </div>
        </button>
      </Popover>

      <Popover
        part="content"
        align="start"
        :side-offset="4"
        :class="cn(
          'date-filter-content',
          'w-auto overflow-hidden rounded-xl p-0',
          'border border-border/60 bg-popover/95 backdrop-blur-md',
          'shadow-lg shadow-black/5',
          'dark:border-white/[0.08] dark:bg-popover/90',
          'dark:shadow-[0_8px_32px_-4px_rgba(0,0,0,0.5)]',
          'animate-in fade-in-0 zoom-in-95 duration-150'
        )"
      >
        <div class="flex">
          <!-- Presets sidebar -->
          <div
            :class="cn(
              'flex flex-col gap-0.5 border-r border-border/40 p-2',
              'bg-muted/30 dark:bg-white/[0.02] dark:border-white/[0.04]'
            )"
          >
            <div class="mb-1 px-2 py-1">
              <span class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
                {{ tr('quickSelect') }}
              </span>
            </div>
            <Button
              v-for="(preset, i) in presets"
              :key="preset.labelKey"
              variant="ghost"
              size="sm"
              :class="cn(
                'h-8 justify-start px-3 text-xs font-medium',
                'text-muted-foreground hover:text-foreground',
                'hover:bg-primary/10 dark:hover:bg-primary/20',
                'transition-all duration-150',
                'animate-in fade-in slide-in-from-left-1'
              )"
              :style="{ animationDelay: i * 30 + 'ms' }"
              @click="handlePreset(preset)"
            >
              <Clock class="mr-2 h-3 w-3 opacity-50" />
              {{ tr(preset.labelKey) }}
            </Button>
          </div>

          <!-- Calendar section -->
          <div class="p-3">
            <!-- Date selection status -->
            <div
              :class="cn(
                'mb-3 flex items-center justify-center gap-2',
                'rounded-lg bg-muted/50 px-3 py-2',
                'dark:bg-white/[0.03]'
              )"
            >
              <div v-if="startDateRef" class="flex items-center gap-1.5">
                <div class="h-2 w-2 rounded-full bg-primary"></div>
                <span class="text-xs font-medium text-foreground">
                  {{ formatDateShort(startDateRef) }}
                </span>
              </div>
              <span v-else class="text-xs text-muted-foreground">{{ tr('startDate') }}</span>

              <ArrowRight class="h-3 w-3 text-muted-foreground/50" />

              <div v-if="endDateRef" class="flex items-center gap-1.5">
                <div class="h-2 w-2 rounded-full bg-primary"></div>
                <span class="text-xs font-medium text-foreground">
                  {{ formatDateShort(endDateRef) }}
                </span>
              </div>
              <span v-else class="text-xs text-muted-foreground">
                {{ selectingEnd ? tr('selectEnd') : tr('endDate') }}
              </span>
            </div>

            <!-- Selection hint -->
            <div
              :class="cn(
                'mb-2 text-center text-xs font-medium',
                'transition-colors duration-200',
                selectingEnd ? 'text-primary' : 'text-muted-foreground'
              )"
            >
              <span v-if="selectingEnd" class="animate-pulse">{{ tr('clickToSelectEndDate') }}</span>
              <template v-else>{{ tr('selectStartDate') }}</template>
            </div>

            <!-- Calendar -->
            <div class="date-calendar-wrapper">
              <Calendar
                :value="selectingEnd ? endDateValue : startDateValue"
                :on-value-change="handleDateSelect"
              />
            </div>
          </div>
        </div>
      </Popover>
    </Popover>
  </div>
</template>

<style scoped>
.date-filter-trigger {
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.03);
}

:global(.dark .date-filter-trigger){
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.2);
}

.date-filter-trigger:focus {
  box-shadow:
    inset 0 1px 2px rgba(0, 0, 0, 0.02),
    0 0 0 3px var(--ring);
}

:global(.dark .date-filter-trigger:focus){
  box-shadow:
    inset 0 1px 2px rgba(0, 0, 0, 0.1),
    0 0 0 3px var(--ring),
    0 0 20px -4px var(--primary);
}

/* Calendar wrapper refinements */
.date-calendar-wrapper :global([data-calendar-root]) {
  --calendar-cell-size: 32px;
}

.date-calendar-wrapper :global(button[data-today]) {
  position: relative;
}

.date-calendar-wrapper :global(button[data-today])::after {
  content: '';
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--primary);
}

.date-calendar-wrapper :global(button[data-selected]) {
  background: var(--primary) !important;
  color: var(--primary-foreground) !important;
}

:global(.dark .date-calendar-wrapper button[data-selected]){
  box-shadow: 0 0 12px -2px var(--primary);
}
</style>
