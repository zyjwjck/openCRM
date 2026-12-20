<script setup lang="ts">
import { ref, computed, watch, useSlots, onUnmounted } from 'vue';
import type { Component } from 'vue';
import { X, Trash2, ChevronDown, ChevronUp } from 'lucide-vue-next';
import Sheet from '@/components/ui/sheet/Sheet.vue';
import Skeleton from '@/components/ui/skeleton/Skeleton.vue';
import { cn } from '@/lib/utils';
import { t, getCurrentLanguage } from '@/lib/i18n';
import CrmPropertyRow from './CrmPropertyRow.vue';

type Column = {
  key: string;
  label: string;
  type?: string;
  icon?: Component;
  options?: any[];
  placeholder?: string;
  emptyText?: string;
  editable?: boolean;
  class?: string;
  prefix?: string;
  currencyKey?: string;
  currencyOptions?: any[];
  currencyPlaceholder?: string;
  essential?: boolean;
  hideOnCreate?: boolean;
  getValue?: (data: Record<string, any>) => any;
};

const props = withDefaults(defineProps<{
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  data?: Record<string, any> | null;
  columns?: Column[];
  titleKey?: string;
  titlePlaceholder?: string;
  titleEditable?: boolean;
  headerLabel?: string;
  onFieldChange?: (field: string, value: any) => void;
  onDelete?: () => void;
  onClose?: () => void;
  loading?: boolean;
  mode?: 'view' | 'create';
  enableProgressiveDisclosure?: boolean;
  visibleAdditionalCount?: number;
  class?: string;
}>(), {
  open: false,
  data: null,
  columns: () => [],
  titleKey: 'name',
  titlePlaceholder: 'Untitled',
  titleEditable: true,
  headerLabel: 'Item',
  loading: false,
  mode: 'view',
  enableProgressiveDisclosure: true,
  visibleAdditionalCount: 0,
});

const emit = defineEmits<{ (e: 'update:open', value: boolean): void }>();
const slots = useSlots();

// Reactive language tracking
const currentLang = ref(getCurrentLanguage());
function handleLanguageStorage(e: StorageEvent) {
  if (e.key === 'language') currentLang.value = e.newValue || 'en';
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleLanguageStorage);
  onUnmounted(() => window.removeEventListener('storage', handleLanguageStorage));
}

/** Get field value from data */
function getFieldValue(col: Column) {
  if (!props.data) return '';
  if (col.getValue) {
    return col.getValue(props.data);
  }
  return props.data[col.key] ?? '';
}

/** Get currency value for composite currency fields */
function getCurrencyValue(col: Column) {
  if (!props.data || !col.currencyKey) return '';
  return props.data[col.currencyKey] ?? '';
}

/** Handle field change */
function handleFieldChange(key: any, value: any) {
  props.onFieldChange?.(key, value);
}

/** Handle title change */
function handleTitleChange(e: Event) {
  const target = e.target as HTMLInputElement;
  props.onFieldChange?.(props.titleKey, target.value);
}

/** The Sheet root uses v-model so open state stays in sync with the parent. */
const drawerOpen = computed({
  get: () => props.open,
  set: (value: boolean) => {
    emit('update:open', value);
    props.onOpenChange?.(value);
  },
});

/** Close the drawer */
function closeDrawer() {
  drawerOpen.value = false;
  props.onClose?.();
}

/** Handle delete */
function handleDelete() {
  props.onDelete?.();
}

// Get title value
const titleValue = computed(() => props.data?.[props.titleKey] || '');

// Progressive disclosure state
const showAllFields = ref(false);

/** Check if a field has a value */
function fieldHasValue(col: Column) {
  if (!props.data) return false;
  const value = getFieldValue(col);
  if (value === null || value === undefined || value === '') return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

/** Check if field should be visible based on progressive disclosure rules */
function shouldShowField(col: Column) {
  if (!props.enableProgressiveDisclosure) return true;
  if (col.essential === true) return true;
  if (props.mode === 'create') return showAllFields.value;
  // In view/edit mode, show fields that have values OR if "show all" is toggled
  return fieldHasValue(col) || showAllFields.value;
}

// Filter out columns hidden in create mode
const availableColumns = computed(() =>
  props.mode === 'create' ? props.columns.filter((col) => !col.hideOnCreate) : props.columns
);

// Split columns into essential and additional
const essentialColumns = computed(() =>
  availableColumns.value.filter((col) => col.key !== props.titleKey && col.essential === true)
);

const additionalColumns = computed(() =>
  availableColumns.value.filter((col) => col.key !== props.titleKey && col.essential !== true)
);

// Get visible additional columns based on mode.
// When visibleAdditionalCount > 0, field visibility/position is driven purely by the
// column definition order (not by whether a value exists), so every record shows
// fields at the same positions regardless of which fields are filled in.
const visibleAdditionalColumns = computed(() =>
  props.visibleAdditionalCount > 0
    ? showAllFields.value
      ? additionalColumns.value
      : additionalColumns.value.slice(0, props.visibleAdditionalCount)
    : additionalColumns.value.filter((col) => shouldShowField(col))
);

// Count of hidden additional fields
const hiddenFieldsCount = computed(() =>
  props.visibleAdditionalCount > 0
    ? additionalColumns.value.length - visibleAdditionalColumns.value.length
    : props.mode === 'create'
      ? showAllFields.value
        ? 0
        : additionalColumns.value.length
      : additionalColumns.value.filter((col) => !fieldHasValue(col) && !showAllFields.value).length
);

// Toggle show all fields
function toggleShowAllFields() {
  showAllFields.value = !showAllFields.value;
}

// Reset show all fields when drawer closes
watch(
  () => props.open,
  (open) => {
    if (!open) showAllFields.value = false;
  },
  { immediate: true }
);
</script>

<template>
  <Sheet part="root" v-model:open="drawerOpen">
    <Sheet
      part="content"
      side="right"
      :class="cn('w-[800px] overflow-hidden border-l border-border/50 bg-background/95 p-0 backdrop-blur-xl sm:max-w-[800px]', props.class)"
    >
      <template v-if="loading">
        <!-- Loading skeleton with premium styling -->
        <div class="flex h-full flex-col">
          <!-- Header skeleton -->
          <div class="relative border-b border-border/40 px-6 py-4">
            <div class="flex items-center justify-between">
              <Skeleton class="h-4 w-16 rounded-md" />
              <Skeleton class="h-8 w-8 rounded-lg" />
            </div>
          </div>

          <!-- Content skeleton -->
          <div class="flex-1 overflow-y-auto">
            <div class="px-6 pt-8 pb-6">
              <Skeleton class="h-9 w-64 rounded-lg" />
            </div>
            <div class="space-y-2 px-6 pb-8">
              <div v-for="i in 6" :key="i" class="flex items-center gap-4 rounded-lg bg-muted/20 px-3 py-3">
                <Skeleton class="h-6 w-6 rounded-md" />
                <Skeleton class="h-4 w-24" />
                <Skeleton class="ml-auto h-5 w-32 rounded-md" />
              </div>
            </div>
          </div>
        </div>
      </template>
      <template v-else>
        <div class="flex h-full flex-col">
          <!-- Premium Header -->
          <div class="relative border-b border-border/40 bg-gradient-to-b from-muted/30 to-transparent">
            <!-- Ambient glow -->
            <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <div class="absolute -top-12 left-1/4 h-24 w-48 rounded-full bg-primary/5 blur-2xl"></div>
            </div>

            <div class="relative flex items-center justify-between px-6 py-4">
              <div class="flex items-center gap-2">
                <span class="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
                  {{ t(headerLabel, undefined, currentLang) }}
                </span>
                <span v-if="mode === 'create'" class="text-xs text-muted-foreground">{{ t('new', undefined, currentLang) }}</span>
              </div>
              <button
                @click="closeDrawer"
                class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-all duration-150 hover:bg-muted/60 hover:text-foreground"
              >
                <X class="h-4 w-4" />
              </button>
            </div>
          </div>

          <!-- Scrollable content -->
          <div class="flex-1 overflow-x-hidden overflow-y-auto">
            <!-- Title section with elegant styling -->
            <div class="px-6 pt-8 pb-6">
              <input
                v-if="titleEditable"
                type="text"
                :value="titleValue"
                @input="handleTitleChange"
                :placeholder="titlePlaceholder"
                class="w-full border-0 bg-transparent text-2xl font-bold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/30"
                style="letter-spacing: -0.025em;"
              />
              <h2
                v-else
                class="text-2xl font-bold tracking-tight text-foreground"
                style="letter-spacing: -0.025em;"
              >
                {{ titleValue || titlePlaceholder }}
              </h2>
            </div>

            <!-- Properties section with refined spacing -->
            <div class="px-6" :class="slots.afterProperties ? 'pb-4' : 'pb-8'">
              <template v-if="enableProgressiveDisclosure && essentialColumns.length > 0">
                <!-- Essential fields section -->
                <div class="grid gap-1 sm:grid-cols-1 md:grid-cols-4">
                  <CrmPropertyRow
                    v-for="col in essentialColumns"
                    :key="col.key"
                    :label="col.label"
                    :value="getFieldValue(col)"
                    :type="col.type || 'text'"
                    :icon="col.icon"
                    :options="col.options"
                    :placeholder="col.placeholder"
                    :empty-text="col.emptyText"
                    :editable="col.editable !== false"
                    :class="col.class"
                    :prefix="col.prefix"
                    :currency-options="col.currencyOptions"
                    :currency-value="getCurrencyValue(col)"
                    :currency-placeholder="col.currencyPlaceholder"
                    :onchange="(value: any) => handleFieldChange(col.key, value)"
                    :on-currency-change="(value: string) => handleFieldChange(col.currencyKey, value)"
                  />
                </div>

                <!-- Progressive disclosure toggle with refined styling -->
                <button
                  v-if="hiddenFieldsCount > 0 || showAllFields"
                  type="button"
                  @click="toggleShowAllFields"
                  class="group -mx-3 my-4 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium text-muted-foreground transition-all duration-150 hover:bg-muted/40 hover:text-foreground"
                >
                  <div class="flex h-6 w-6 items-center justify-center rounded-md bg-muted/50 transition-colors group-hover:bg-muted">
                    <ChevronUp v-if="showAllFields" class="h-3.5 w-3.5" />
                    <ChevronDown v-else class="h-3.5 w-3.5" />
                  </div>
                  <span v-if="showAllFields">{{ t('hide_additional_fields', undefined, currentLang) }}</span>
                  <span v-else>{{ t('show', undefined, currentLang) }} {{ hiddenFieldsCount }} {{ t('more', undefined, currentLang) }} {{ hiddenFieldsCount === 1 ? t('field', undefined, currentLang) : t('fields', undefined, currentLang) }}</span>
                </button>

                <!-- Additional fields -->
                <div v-if="visibleAdditionalColumns.length > 0" class="grid gap-1 sm:grid-cols-1 md:grid-cols-4">
                  <CrmPropertyRow
                    v-for="col in visibleAdditionalColumns"
                    :key="col.key"
                    :label="col.label"
                    :value="getFieldValue(col)"
                    :type="col.type || 'text'"
                    :icon="col.icon"
                    :options="col.options"
                    :placeholder="col.placeholder"
                    :empty-text="col.emptyText"
                    :editable="col.editable !== false"
                    :prefix="col.prefix"
                    :currency-options="col.currencyOptions"
                    :currency-value="getCurrencyValue(col)"
                    :currency-placeholder="col.currencyPlaceholder"
                    :onchange="(value: any) => handleFieldChange(col.key, value)"
                    :on-currency-change="(value: string) => handleFieldChange(col.currencyKey, value)"
                  />
                </div>
              </template>
              <template v-else>
                <!-- Original behavior: show all fields when no essential fields defined -->
                <div class="grid gap-1 sm:grid-cols-1 md:grid-cols-4">
                  <template v-for="col in columns" :key="col.key">
                    <CrmPropertyRow
                      v-if="col.key !== titleKey"
                      :label="col.label"
                      :value="getFieldValue(col)"
                      :type="col.type || 'text'"
                      :icon="col.icon"
                      :options="col.options"
                      :placeholder="col.placeholder"
                      :empty-text="col.emptyText"
                      :editable="col.editable !== false"
                      :prefix="col.prefix"
                      :currency-options="col.currencyOptions"
                      :currency-value="getCurrencyValue(col)"
                      :currency-placeholder="col.currencyPlaceholder"
                      :onchange="(value: any) => handleFieldChange(col.key, value)"
                      :on-currency-change="(value: string) => handleFieldChange(col.currencyKey, value)"
                    />
                  </template>
                </div>
              </template>
            </div>

            <!-- Optional custom section rendered between the properties and the activity section -->
            <div v-if="slots.afterProperties" class="px-6 pb-6">
              <slot name="afterProperties" />
            </div>

            <!-- Activity section with refined styling -->
            <template v-if="slots.activitySection">
              <div class="mx-6 h-px bg-gradient-to-r from-transparent via-border to-transparent"></div>
              <div class="px-6 py-6">
                <slot name="activitySection" />
              </div>
            </template>
          </div>

          <!-- Premium Footer -->
          <div class="relative mt-auto border-t border-border/40 bg-gradient-to-t from-muted/20 to-transparent">
            <div class="flex items-center justify-between px-6 py-4">
              <!-- Delete button -->
              <button
                v-if="onDelete && mode !== 'create'"
                @click="handleDelete"
                class="group flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-destructive transition-all duration-150 hover:bg-destructive/10"
              >
                <Trash2 class="h-4 w-4 transition-transform group-hover:scale-110" />
                {{ t('delete', undefined, currentLang) }}
              </button>
              <div v-else></div>

              <!-- Custom footer actions -->
              <div v-if="slots.footerActions" class="flex items-center gap-2">
                <slot name="footerActions" />
              </div>
            </div>
          </div>
        </div>
      </template>
    </Sheet>
  </Sheet>
</template>
