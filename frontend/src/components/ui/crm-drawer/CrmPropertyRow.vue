<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue';
import type { Component } from 'vue';
import { Check, ChevronDown, Calendar as CalendarIcon, X } from 'lucide-vue-next';
import { parseDate } from '@internationalized/date';
import type { DateValue } from '@internationalized/date';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import Popover from '@/components/ui/popover/Popover.vue';
import Calendar from '@/components/ui/calendar/Calendar.vue';
import Badge from '@/components/ui/badge/Badge.vue';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/formatting';
import { t, getCurrentLanguage } from '@/lib/i18n';

// Reactive language tracking (mirrors the legacy per-component storage listener).
const currentLang = ref(getCurrentLanguage());
function handleLanguageStorage(e: StorageEvent) {
  if (e.key === 'language') currentLang.value = e.newValue || 'en';
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleLanguageStorage);
  onUnmounted(() => window.removeEventListener('storage', handleLanguageStorage));
}

const props = withDefaults(defineProps<{
  label?: string;
  value?: any;
  type?: string;
  icon?: Component;
  options?: any[];
  currencyOptions?: any[];
  currencyValue?: any;
  currencyPlaceholder?: string;
  placeholder?: string;
  emptyText?: string;
  editable?: boolean;
  prefix?: string;
  onchange?: (value: any) => void;
  onCurrencyChange?: (value: string) => void;
  class?: string;
}>(), {
  label: '',
  value: '',
  type: 'text',
  options: () => [],
  currencyOptions: () => [],
  currencyValue: '',
  currencyPlaceholder: '',
  placeholder: '',
  emptyText: '',
  editable: true,
  prefix: '',
});

function getOptionStyle(val: any) {
  if (props.type !== 'select') return '';
  const opt = props.options.find((o: any) => o.value === val);
  return opt?.color || 'bg-gray-100 text-gray-700';
}

function getOptionLabel(val: any) {
  if (props.type !== 'select') return val;
  const opt = props.options.find((o: any) => o.value === val);
  return opt?.label || val || props.emptyText || t('select', undefined, currentLang.value);
}

function getOptionBgColor(val: any) {
  if (props.type !== 'select') return '';
  const opt = props.options.find((o: any) => o.value === val);
  if (!opt?.color) return 'bg-gray-400';
  // Extract bg class from color string (e.g., "bg-emerald-100 text-emerald-700" -> "bg-emerald-500")
  const match = opt.color.match(/bg-(\w+)-\d+/);
  if (match) {
    return `bg-${match[1]}-500`;
  }
  return 'bg-gray-400';
}

function getCurrencyLabel(val: any) {
  const opt = props.currencyOptions.find((o: any) => o.value === val);
  return opt?.label || val || props.currencyPlaceholder || t('select', undefined, currentLang.value);
}

function parseDateValue(dateStr: any): DateValue | undefined {
  if (!dateStr) return undefined;
  try {
    return parseDate(dateStr);
  } catch {
    return undefined;
  }
}

function formatDateDisplay(dateStr: any) {
  if (!dateStr) return props.placeholder || t('pickADate', undefined, currentLang.value);
  try {
    // DateTime strings (e.g. created_at "2026-11-15T08:30:00Z") must not be
    // suffixed with T00:00:00, otherwise they become invalid dates.
    const normalized =
      typeof dateStr === 'string' && dateStr.includes('T') ? dateStr : dateStr + 'T00:00:00';
    const date = new Date(normalized);
    if (isNaN(date.getTime())) return t('invalidDate', undefined, currentLang.value);
    return date.toLocaleDateString(currentLang.value === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return t('invalidDate', undefined, currentLang.value);
  }
}

// State for date popover
const datePopoverOpen = ref(false);

function handleCalendarChange(dateValue: DateValue | undefined) {
  if (dateValue) {
    props.onchange?.(dateValue.toString());
    datePopoverOpen.value = false;
  }
}

function formatNumber(val: any) {
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num)) return props.emptyText || '0';
  if (props.prefix === '$') {
    return formatCurrency(num);
  }
  return props.prefix + num.toLocaleString();
}

function handleInput(e: Event) {
  const target = e.target as HTMLInputElement | HTMLTextAreaElement;
  props.onchange?.(target.value);
}

function handleNumberInput(e: Event) {
  const target = e.target as HTMLInputElement;
  props.onchange?.(parseFloat(target.value) || 0);
}

function handleCheckboxToggle() {
  props.onchange?.(!props.value);
}

function handleColorInput(e: Event) {
  const target = e.target as HTMLInputElement;
  props.onchange?.(target.value);
}

function handleSelectChange(newValue: any) {
  props.onchange?.(newValue);
}

function handleMultiSelectChange(newValue: any) {
  props.onchange?.(newValue);
}

// Inline port of EditableMultiSelect (no Vue counterpart exists in this project).
function normalizeOption(opt: any) {
  return {
    value: (opt.value ?? opt.id) as string,
    label: (opt.label ?? opt.name) as string,
    email: opt.email as string | undefined,
  };
}
const multiSelectOpen = ref(false);
const multiValue = computed<string[]>(() => Array.isArray(props.value) ? props.value : []);
const normalizedOptions = computed(() => props.options.map(normalizeOption));
const selectedOptions = computed(() => normalizedOptions.value.filter((opt) => multiValue.value.includes(opt.value)));
const displayOptions = computed(() => selectedOptions.value.slice(0, 3));
const remainingCount = computed(() => selectedOptions.value.length > 3 ? selectedOptions.value.length - 3 : 0);
const multiEmptyText = computed(() => props.emptyText || t('noneSelected', undefined, currentLang.value));

function toggleMultiOption(id: string) {
  const newValue = multiValue.value.includes(id)
    ? multiValue.value.filter((v) => v !== id)
    : [...multiValue.value, id];
  handleMultiSelectChange(newValue);
}

function removeMultiOption(e: Event, id: string) {
  e.stopPropagation();
  handleMultiSelectChange(multiValue.value.filter((v) => v !== id));
}

function handleRemoveKey(e: Event, id: string) {
  const keyEvent = e as KeyboardEvent;
  if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
    e.stopPropagation();
    e.preventDefault();
    removeMultiOption(e, id);
  }
}
</script>

<template>
  <div
    :class="cn(
      'group -mx-3 flex min-h-[44px] items-center rounded-lg px-3 transition-all duration-150 hover:bg-muted/40',
      type === 'currency' && 'md:col-span-2',
      props.class
    )"
  >
    <!-- Label with icon -->
    <div class="flex w-32 shrink-0 items-center gap-2.5 text-[13px] font-medium text-muted-foreground">
      <div v-if="icon" class="flex h-6 w-6 items-center justify-center rounded-md bg-muted/50">
        <component :is="icon" class="h-3.5 w-3.5 text-muted-foreground/70" />
      </div>
      {{ t(label.toLowerCase().replace(/\s+/g, '_').replace(/&/g, 'and'), undefined, currentLang) }}
    </div>

    <!-- Value -->
    <div class="min-w-0 flex-1">
      <template v-if="type === 'text' || type === 'email'">
        <input
          :type="type"
          :value="value"
          @input="handleInput"
          :placeholder="placeholder"
          :disabled="!editable"
          class="w-full rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-sm font-medium text-foreground transition-all outline-none placeholder:text-muted-foreground/40 focus:bg-muted/30 focus:ring-1 focus:ring-primary/20"
        />
      </template>
      <template v-else-if="type === 'number'">
        <div class="flex items-center">
          <span v-if="prefix" class="mr-1.5 text-sm font-medium text-muted-foreground">{{ prefix }}</span>
          <input
            type="number"
            :value="value || 0"
            @input="handleNumberInput"
            :placeholder="placeholder"
            :disabled="!editable"
            class="w-full rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm font-medium text-foreground tabular-nums transition-all outline-none placeholder:text-muted-foreground/40 focus:bg-muted/30 focus:ring-1 focus:ring-primary/20"
          />
        </div>
      </template>
      <template v-else-if="type === 'currency'">
        <div class="flex w-1/2 items-center gap-2">
          <input
            type="number"
            :value="value || 0"
            @input="handleNumberInput"
            :placeholder="placeholder"
            :disabled="!editable"
            class="w-1/2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm font-medium text-foreground tabular-nums transition-all outline-none placeholder:text-muted-foreground/40 focus:bg-muted/30 focus:ring-1 focus:ring-primary/20"
          />
          <DropdownMenu part="root">
            <DropdownMenu part="trigger" as-child :disabled="!editable">
              <button
                type="button"
                class="w-1/2 inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-2 py-1.5 text-xs font-medium text-foreground transition-all hover:bg-muted/30"
              >
                {{ getCurrencyLabel(currencyValue) }}
                <ChevronDown class="h-3 w-3 opacity-60" />
              </button>
            </DropdownMenu>
            <DropdownMenu part="content" align="end" class="min-w-32 p-1.5">
              <DropdownMenu
                v-for="option in currencyOptions"
                :key="option.value"
                part="item"
                @click="() => props.onCurrencyChange?.(option.value)"
                class="flex items-center gap-2 rounded-lg px-2.5 py-2"
              >
                <span class="font-medium">{{ option.label || option.value }}</span>
                <Check v-if="currencyValue === option.value" class="ml-auto h-4 w-4 text-primary" />
              </DropdownMenu>
            </DropdownMenu>
          </DropdownMenu>
        </div>
      </template>
      <template v-else-if="type === 'date'">
        <Popover part="root" v-model:open="datePopoverOpen">
          <Popover part="trigger" as-child :disabled="!editable">
            <button
              type="button"
              :class="cn(
                'inline-flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-all hover:bg-muted/30',
                !value ? 'text-muted-foreground/50' : 'text-foreground'
              )"
            >
              <CalendarIcon class="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
              {{ formatDateDisplay(value) }}
            </button>
          </Popover>
          <Popover part="content" class="w-auto p-0" align="start">
            <Calendar :value="parseDateValue(value)" :on-value-change="handleCalendarChange" />
          </Popover>
        </Popover>
      </template>
      <template v-else-if="type === 'textarea'">
        <textarea
          @input="handleInput"
          :placeholder="placeholder"
          :disabled="!editable"
          :rows="3"
          class="w-full resize-none rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-sm text-foreground transition-all outline-none placeholder:text-muted-foreground/40 focus:bg-muted/30 focus:ring-1 focus:ring-primary/20"
        >{{ value || '' }}</textarea>
      </template>
      <template v-else-if="type === 'select'">
        <DropdownMenu part="root">
          <DropdownMenu part="trigger" as-child :disabled="!editable">
            <button
              type="button"
              :class="'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm ring-1 ring-inset ring-black/5 transition-all duration-150 hover:shadow dark:ring-white/10 ' + getOptionStyle(value)"
            >
              <span :class="'h-2 w-2 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/20 ' + getOptionBgColor(value)"></span>
              {{ getOptionLabel(value) }}
            </button>
          </DropdownMenu>
          <DropdownMenu part="content" align="start" class="min-w-48 p-1.5">
            <DropdownMenu
              v-for="option in options"
              :key="option.value"
              part="item"
              @click="() => handleSelectChange(option.value)"
              class="flex items-center gap-2.5 rounded-lg px-2.5 py-2"
            >
              <span
                :class="'h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/20 ' + (option.color?.split(' ')[0] || 'bg-gray-400')"
              ></span>
              <span class="font-medium">{{ option.label || emptyText }}</span>
              <Check v-if="value === option.value" class="ml-auto h-4 w-4 text-primary" />
            </DropdownMenu>
          </DropdownMenu>
        </DropdownMenu>
      </template>
      <template v-else-if="type === 'checkbox' || type === 'boolean'">
        <button
          type="button"
          @click="handleCheckboxToggle"
          :disabled="!editable"
          :class="'flex h-5 w-5 items-center justify-center rounded-md border-2 transition-all duration-150 ' + (value ? 'border-primary bg-primary shadow-sm shadow-primary/25' : 'border-muted-foreground/30 hover:border-muted-foreground/50')"
        >
          <Check v-if="value" class="h-3.5 w-3.5 text-primary-foreground" />
        </button>
      </template>
      <template v-else-if="type === 'color'">
        <div class="flex items-center gap-3 px-2 py-1">
          <input
            type="color"
            :value="value || '#3B82F6'"
            @input="handleColorInput"
            :disabled="!editable"
            class="h-8 w-10 cursor-pointer rounded-lg border border-border/50 bg-transparent p-0.5 shadow-sm"
          />
          <span class="font-mono text-xs text-muted-foreground">{{ value || '#3B82F6' }}</span>
        </div>
      </template>
      <template v-else-if="type === 'multiselect'">
        <!-- Inlined EditableMultiSelect: no Vue equivalent exists in this project. -->
        <DropdownMenu part="root" v-model:open="multiSelectOpen">
          <DropdownMenu part="trigger" as-child :disabled="!editable">
            <button
              type="button"
              :class="cn(
                'flex min-h-[36px] w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                editable && 'hover:bg-muted/50 cursor-pointer',
                !editable && 'cursor-default opacity-50'
              )"
            >
              <div class="flex flex-1 flex-wrap items-center gap-1.5">
                <span v-if="selectedOptions.length === 0" class="text-muted-foreground italic">{{ multiEmptyText }}</span>
                <template v-else>
                  <Badge v-for="opt in displayOptions" :key="opt.value" variant="secondary" class="gap-1 pr-1">
                    <span class="max-w-[120px] truncate">{{ opt.label }}</span>
                    <span
                      v-if="editable"
                      role="button"
                      tabindex="-1"
                      class="hover:bg-muted rounded-sm p-0.5"
                      @click="(e) => removeMultiOption(e, opt.value)"
                      @keydown="(e) => handleRemoveKey(e, opt.value)"
                    >
                      <X class="h-3 w-3" />
                    </span>
                  </Badge>
                  <Badge v-if="remainingCount > 0" variant="outline" class="text-xs">+{{ remainingCount }}</Badge>
                </template>
              </div>
              <ChevronDown
                :class="cn('text-muted-foreground h-4 w-4 shrink-0 transition-transform', multiSelectOpen && 'rotate-180')"
              />
            </button>
          </DropdownMenu>
          <DropdownMenu part="content" class="max-h-64 w-64 overflow-y-auto" align="start">
            <div v-if="normalizedOptions.length === 0" class="text-muted-foreground px-2 py-4 text-center text-sm">{{ multiEmptyText }}</div>
            <template v-else>
              <DropdownMenu
                v-for="opt in normalizedOptions"
                :key="opt.value"
                part="checkbox-item"
                :checked="multiValue.includes(opt.value)"
                @update:checked="() => toggleMultiOption(opt.value)"
                class=""
              >
                <div class="flex flex-col">
                  <span>{{ opt.label }}</span>
                  <span v-if="opt.email" class="text-muted-foreground text-xs">{{ opt.email }}</span>
                </div>
              </DropdownMenu>
            </template>
          </DropdownMenu>
        </DropdownMenu>
      </template>
      <template v-else-if="type === 'readonly'">
        <span class="px-2.5 py-1.5 text-sm font-medium text-foreground">
          <template v-if="value">
            {{ value }}
          </template>
          <span v-else class="text-muted-foreground/40 italic">{{ emptyText || '—' }}</span>
        </span>
      </template>
    </div>
  </div>
</template>
