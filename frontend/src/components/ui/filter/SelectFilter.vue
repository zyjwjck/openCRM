<script setup lang="ts">
import { ChevronDown, Check, X } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import Popover from '@/components/ui/popover/Popover.vue';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';

const { t: tr } = useI18n();

/** Localize an option when it carries an i18n key, otherwise keep its label. */
interface Option {
  value: string;
  label: string;
  labelKey?: string;
  icon?: unknown;
}

const props = withDefaults(defineProps<{
  options?: Option[];
  modelValue?: string | string[];
  multiple?: boolean;
  placeholder?: string;
  label?: string;
  allLabel?: string;
  class?: string;
  onchange?: (value: string | string[]) => void;
}>(), {
  options: () => [],
  modelValue: '',
  multiple: false,
  label: '',
});

const emit = defineEmits<{
  'update:modelValue': [value: string | string[]];
  change: [value: string | string[]];
}>();

const open = ref(false);
const currentValue = ref<string | string[]>(props.modelValue);

watch(() => props.modelValue, (value) => {
  currentValue.value = value;
});

const placeholderText = computed(() => props.placeholder ?? tr('select'));
const allLabelText = computed(() => props.allLabel ?? tr('all'));

function optionLabel(option: Option | undefined): string {
  if (!option) return '';
  return option.labelKey ? tr(option.labelKey) : option.label;
}

const selectedValues = computed<string[]>(() => {
  const value = currentValue.value;
  if (!props.multiple) return [];
  return Array.isArray(value) ? value : (value ? [value] : []);
});

const displayText = computed(() => {
  if (props.multiple) {
    if (selectedValues.value.length === 0) return placeholderText.value;
    if (selectedValues.value.length === 1) {
      const opt = props.options.find((o) => o.value === selectedValues.value[0]);
      return optionLabel(opt) || selectedValues.value[0];
    }
    return tr('nSelected', { count: selectedValues.value.length });
  }
  const value = currentValue.value as string;
  if (!value || value === 'ALL') return allLabelText.value;
  const opt = props.options.find((o) => o.value === value);
  return optionLabel(opt) || value;
});

const isAllSelected = computed(() => !currentValue.value || currentValue.value === 'ALL');
const hasValue = computed(() => props.multiple
  ? selectedValues.value.length > 0
  : !!currentValue.value && currentValue.value !== 'ALL');

function isOptionSelected(optValue: string): boolean {
  return props.multiple
    ? selectedValues.value.includes(optValue)
    : currentValue.value === optValue;
}

function setValue(next: string | string[]) {
  currentValue.value = next;
  emit('update:modelValue', next);
  emit('change', next);
  props.onchange?.(next);
}

function handleSelect(optValue: string) {
  if (props.multiple) {
    const newValues = selectedValues.value.includes(optValue)
      ? selectedValues.value.filter((v) => v !== optValue)
      : [...selectedValues.value, optValue];
    setValue(newValues);
  } else {
    setValue(optValue);
    open.value = false;
  }
}

function handleClear() {
  if (props.multiple) {
    setValue([]);
  } else {
    setValue('ALL');
  }
}

function handleClearKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.stopPropagation();
    e.preventDefault();
    handleClear();
  }
}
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
            'select-filter-trigger group',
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
          <span
            :class="cn(
              'truncate transition-colors duration-150',
              hasValue ? 'text-foreground font-medium' : 'text-muted-foreground'
            )"
          >
            {{ displayText }}
          </span>

          <div class="flex shrink-0 items-center gap-1">
            <template v-if="hasValue">
              <!-- Active indicator dot -->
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
          'select-filter-content',
          'w-[220px] overflow-hidden rounded-xl p-1',
          'border border-border/60 bg-popover/95 backdrop-blur-md',
          'shadow-lg shadow-black/5',
          'dark:border-white/[0.08] dark:bg-popover/90',
          'dark:shadow-[0_8px_32px_-4px_rgba(0,0,0,0.5)]',
          'animate-in fade-in-0 zoom-in-95 duration-150'
        )"
      >
        <!-- All option -->
        <button
          v-if="!multiple"
          type="button"
          :class="cn(
            'select-option group',
            'relative flex w-full cursor-pointer items-center gap-2.5',
            'rounded-lg px-2.5 py-2 text-sm',
            'transition-all duration-150',
            'outline-none',
            isAllSelected
              ? 'bg-primary/10 text-primary dark:bg-primary/20'
              : 'text-foreground/80 hover:bg-muted/80 hover:text-foreground'
          )"
          @click="handleSelect('ALL')"
        >
          <div
            :class="cn(
              'flex h-4 w-4 items-center justify-center rounded-full',
              'border transition-all duration-150',
              isAllSelected
                ? 'border-primary bg-primary text-primary-foreground scale-100'
                : 'border-border bg-transparent scale-90 group-hover:scale-100 group-hover:border-primary/50'
            )"
          >
            <Check v-if="isAllSelected" class="h-2.5 w-2.5" />
          </div>
          <span class="font-medium">{{ allLabelText }}</span>
        </button>
        <div v-if="!multiple" class="my-1 h-px bg-border/50 dark:bg-white/[0.06]"></div>

        <!-- Options -->
        <div class="max-h-[240px] overflow-y-auto">
          <button
            v-for="(option, i) in options"
            :key="option.value"
            type="button"
            :class="cn(
              'select-option group',
              'relative flex w-full cursor-pointer items-center gap-2.5',
              'rounded-lg px-2.5 py-2 text-sm',
              'transition-all duration-150',
              'outline-none',
              isOptionSelected(option.value)
                ? 'bg-primary/10 text-primary dark:bg-primary/20'
                : 'text-foreground/80 hover:bg-muted/80 hover:text-foreground',
              'animate-in fade-in-0 slide-in-from-left-1'
            )"
            :style="{ animationDelay: i * 20 + 'ms' }"
            @click="handleSelect(option.value)"
          >
            <div
              :class="cn(
                'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                'border transition-all duration-150',
                isOptionSelected(option.value)
                  ? 'border-primary bg-primary text-primary-foreground scale-100'
                  : 'border-border/60 bg-transparent scale-90 group-hover:scale-100 group-hover:border-primary/50'
              )"
            >
              <Check v-if="isOptionSelected(option.value)" class="h-2.5 w-2.5" />
            </div>
            <span :class="cn('truncate', isOptionSelected(option.value) && 'font-medium')">
              {{ optionLabel(option) }}
            </span>
          </button>
        </div>
      </Popover>
    </Popover>

    <!-- Multi-select badges (outside dropdown) -->
    <div v-if="multiple && selectedValues.length > 0" class="mt-2 flex flex-wrap gap-1.5">
      <span
        v-for="(val, i) in selectedValues"
        :key="val"
        :class="cn(
          'inline-flex items-center gap-1 rounded-full',
          'bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary',
          'dark:bg-primary/20',
          'animate-in fade-in zoom-in duration-200'
        )"
        :style="{ animationDelay: i * 50 + 'ms' }"
      >
        {{ optionLabel(options.find((o) => o.value === val)) || val }}
        <button
          type="button"
          @click="handleSelect(val)"
          :class="cn(
            'flex h-4 w-4 items-center justify-center rounded-full',
            'transition-all duration-150',
            'hover:bg-primary/20 dark:hover:bg-primary/30',
            'active:scale-90'
          )"
        >
          <X class="h-2.5 w-2.5" />
        </button>
      </span>
    </div>
  </div>
</template>

<style scoped>
.select-filter-trigger {
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.03);
}

:global(.dark .select-filter-trigger) {
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.2);
}

.select-filter-trigger:focus {
  box-shadow:
    inset 0 1px 2px rgba(0, 0, 0, 0.02),
    0 0 0 3px var(--ring);
}

:global(.dark .select-filter-trigger:focus) {
  box-shadow:
    inset 0 1px 2px rgba(0, 0, 0, 0.1),
    0 0 0 3px var(--ring),
    0 0 20px -4px var(--primary);
}

.select-option {
  position: relative;
}

.select-option::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--primary) 50%,
    transparent 100%
  );
  transition: opacity 0.3s ease;
}

:global(.dark .select-option:hover::before) {
  opacity: 0.03;
}
</style>
