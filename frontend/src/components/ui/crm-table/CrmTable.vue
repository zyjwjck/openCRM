<script setup lang="ts">
/**
 * Vue port of `frontend/src/lib/components/ui/crm-table/CrmTable.svelte`.
 * Class strings are kept verbatim from the legacy component.
 */
import { computed, nextTick, ref, watch } from 'vue';
import { Check, ChevronDown, Expand, Building2, User } from 'lucide-vue-next';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import { expandButtonClasses } from '@/lib/drag-drop';
import { getOptionStyle, getOptionLabel, getOptionBgColor } from '@/lib/table-helpers';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { useI18n } from '@/lib/i18n';

interface SelectOption {
  value: string;
  label?: string;
  labelKey?: string;
  color?: string;
}

interface ColumnDef {
  key: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'relation';
  width?: string;
  options?: SelectOption[];
  editable?: boolean;
  canHide?: boolean;
  emptyText?: string;
  format?: (value: any, row?: any) => string;
  getValue?: (row: any) => any;
  relationIcon?: string;
}

interface Props {
  data?: any[];
  columns?: ColumnDef[];
  visibleColumns?: string[];
  onRowChange?: (row: any, field: string, value: any) => void;
  onRowClick?: (row: any) => void;
}

const props = withDefaults(defineProps<Props>(), {
  data: () => [],
  columns: () => [],
  visibleColumns: () => []
});

const emit = defineEmits<{
  'update:visibleColumns': [value: string[]];
}>();

const i18n = useI18n();
const tr = i18n.t;

// Legacy `visibleColumns = $bindable([])` — initialize from columns when empty
// and notify the parent (v-model:visibleColumns).
const localVisibleColumns = ref<string[]>(props.visibleColumns.slice());
watch(
  () => props.visibleColumns,
  (value) => {
    localVisibleColumns.value = value.slice();
  }
);
watch(
  [() => props.columns, () => props.visibleColumns],
  ([columns, visibleColumns]) => {
    if (visibleColumns.length === 0 && columns.length > 0) {
      const keys = columns.map((column) => column.key);
      localVisibleColumns.value = keys;
      emit('update:visibleColumns', keys);
    }
  },
  { immediate: true }
);

// Derived values
const visibleColumnDefs = computed(() =>
  props.columns.filter((column) => localVisibleColumns.value.includes(column.key))
);

// Precompute the legacy `{@const value}` / `{@const formattedValue}` values per cell.
const tableRows = computed(() =>
  props.data.map((row) => ({
    row,
    cells: visibleColumnDefs.value.map((column) => {
      const value = getCellValue(row, column);
      return {
        column,
        value,
        options: column.options ?? [],
        formattedValue: formatValue(value, column, row)
      };
    })
  }))
);

// Editing state
const editingCell = ref<{ rowId: string; columnKey: string } | null>(null);
const editValue = ref('');

/** Get value from row, using custom getter if provided */
function getCellValue(row: any, column: ColumnDef): any {
  if (column.getValue) {
    return column.getValue(row);
  }
  return row[column.key];
}

/** Format value for display */
function formatValue(value: any, column: ColumnDef, row?: any): string | null {
  if (value == null || value === '') return null;
  if (column.format) return column.format(value, row);
  if (column.type === 'number') return formatCurrency(value, 'USD', false, i18n.lang.value);
  if (column.type === 'date') return formatDate(value, undefined, i18n.lang.value);
  return value;
}

function isEditing(rowId: string, columnKey: string): boolean {
  return editingCell.value?.rowId === rowId && editingCell.value?.columnKey === columnKey;
}

/** Start editing a cell */
async function startEditing(rowId: string, columnKey: string) {
  const row = props.data.find((r) => r.id === rowId);
  const column = props.columns.find((c) => c.key === columnKey);

  if (!row || !column) return;
  if (column.editable === false) return;
  if (column.type === 'checkbox' || column.type === 'relation' || column.type === 'select')
    return;

  editingCell.value = { rowId, columnKey };
  const value = getCellValue(row, column);
  editValue.value = value?.toString() ?? '';

  await nextTick();

  const input = document.querySelector<HTMLInputElement>(`[data-edit-input="${rowId}-${columnKey}"]`);
  if (input) {
    input.focus();
    if (input.select) input.select();
  }
}

/** Stop editing and optionally save */
function stopEditing(save = true) {
  if (!editingCell.value) return;

  if (save && props.onRowChange) {
    const { rowId, columnKey } = editingCell.value;
    const column = props.columns.find((c) => c.key === columnKey);
    const row = props.data.find((r) => r.id === rowId);

    if (row && column) {
      let parsedValue: string | number = editValue.value;
      if (column.type === 'number') {
        parsedValue = parseFloat(editValue.value) || 0;
      }

      const original = getCellValue(row, column);
      if (parsedValue !== original) {
        props.onRowChange(row, columnKey, parsedValue);
      }
    }
  }

  editingCell.value = null;
  editValue.value = '';
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    stopEditing(true);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    stopEditing(false);
  }
}

/** Update select value */
function updateSelectValue(rowId: string, columnKey: string, value: string) {
  const row = props.data.find((r) => r.id === rowId);
  if (row && props.onRowChange) {
    props.onRowChange(row, columnKey, value);
  }
}

/** Toggle checkbox value */
function toggleCheckbox(rowId: string, columnKey: string) {
  const row = props.data.find((r) => r.id === rowId);
  const column = props.columns.find((c) => c.key === columnKey);
  if (row && column && props.onRowChange) {
    const currentValue = getCellValue(row, column);
    props.onRowChange(row, columnKey, !currentValue);
  }
}

function handleRowClick(row: any, e: MouseEvent) {
  if (!props.onRowClick) return;
  // Don't trigger row click if clicking on interactive elements
  const target = e.target as HTMLElement;
  if (
    target.closest('button') ||
    target.closest('input') ||
    target.closest('[data-dropdown-trigger]') ||
    target.closest('[role="menu"]')
  ) {
    return;
  }
  props.onRowClick(row);
}
</script>

<template>
  <div v-if="data.length === 0">
    <slot v-if="$slots.emptyState" name="emptyState" />
    <div v-else class="flex flex-col items-center justify-center py-16 text-center">
      <p class="text-muted-foreground text-sm">{{ tr('noItemsFound') }}</p>
    </div>
  </div>
  <table v-else class="w-full border-collapse">
    <thead>
      <tr class="border-b border-gray-100/60 dark:border-gray-800/60">
        <th v-if="onRowClick" class="w-4"></th>
        <th
          v-for="(column, colIndex) in visibleColumnDefs"
          :key="column.key"
          :class="`py-3 pr-4 text-left font-normal text-gray-400 dark:text-gray-500 ${colIndex === 0 ? 'pl-0' : 'pl-4'} ${column.width || ''}`"
        >
          {{ column.label }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in tableRows"
        :key="entry.row.id"
        :class="`group transition-all duration-100 ease-out hover:bg-gray-50/30 dark:hover:bg-gray-900/30 ${onRowClick ? 'cursor-pointer' : ''}`"
        @click="handleRowClick(entry.row, $event)"
      >
        <td v-if="onRowClick" class="w-4 py-3">
          <button type="button" @click="onRowClick(entry.row)" :class="expandButtonClasses">
            <Expand class="h-3.5 w-3.5 text-gray-500" />
          </button>
        </td>

        <td
          v-for="(cell, colIndex) in entry.cells"
          :key="cell.column.key"
          :class="`py-3 pr-4 ${colIndex === 0 ? 'pl-0' : 'pl-4'} ${cell.column.width || ''}`"
        >
          <template v-if="$slots.cellContent">
            <slot name="cellContent" :row="entry.row" :column="cell.column" />
          </template>

          <template v-else-if="cell.column.type === 'text' || cell.column.type === 'email' || cell.column.type === 'number' || !cell.column.type">
            <input
              v-if="isEditing(entry.row.id, cell.column.key) && onRowChange"
              :type="cell.column.type === 'email' ? 'email' : cell.column.type === 'number' ? 'number' : 'text'"
              v-model="editValue"
              @keydown="handleKeydown"
              @blur="stopEditing(true)"
              :data-edit-input="`${entry.row.id}-${cell.column.key}`"
              class="w-full rounded bg-white px-2 py-1.5 shadow-sm ring-1 ring-gray-200 transition-shadow duration-100 outline-none focus:ring-blue-300 dark:bg-gray-900 dark:ring-gray-700"
            />
            <button
              v-else-if="onRowChange && cell.column.editable !== false"
              type="button"
              @click="startEditing(entry.row.id, cell.column.key)"
              class="-mx-2 -my-1.5 w-full cursor-text rounded px-2 py-1.5 text-left text-gray-900 transition-colors duration-75 hover:bg-gray-100/50 dark:text-gray-100 dark:hover:bg-gray-800/50"
            >
              <template v-if="cell.formattedValue">{{ cell.formattedValue }}</template>
              <span v-else class="text-gray-400">{{ cell.column.emptyText || tr('empty') }}</span>
            </button>
            <span v-else class="text-gray-900 dark:text-gray-100">
              <template v-if="cell.formattedValue">{{ cell.formattedValue }}</template>
              <span v-else class="text-gray-400">{{ cell.column.emptyText || tr('empty') }}</span>
            </span>
          </template>

          <template v-else-if="cell.column.type === 'date'">
            <input
              v-if="isEditing(entry.row.id, cell.column.key) && onRowChange"
              type="date"
              v-model="editValue"
              @keydown="handleKeydown"
              @blur="stopEditing(true)"
              :data-edit-input="`${entry.row.id}-${cell.column.key}`"
              class="w-full rounded bg-white px-2 py-1.5 shadow-sm ring-1 ring-gray-200 transition-shadow duration-100 outline-none focus:ring-blue-300 dark:bg-gray-900 dark:ring-gray-700"
            />
            <button
              v-else-if="onRowChange && cell.column.editable !== false"
              type="button"
              @click="startEditing(entry.row.id, cell.column.key)"
              class="-mx-2 -my-1.5 w-full cursor-text rounded px-2 py-1.5 text-left text-gray-900 transition-colors duration-75 hover:bg-gray-100/50 dark:text-gray-100 dark:hover:bg-gray-800/50"
            >
              <template v-if="cell.formattedValue">{{ cell.formattedValue }}</template>
              <span v-else class="text-gray-400">{{ cell.column.emptyText || tr('empty') }}</span>
            </button>
            <span v-else class="text-gray-900 dark:text-gray-100">
              <template v-if="cell.formattedValue">{{ cell.formattedValue }}</template>
              <span v-else class="text-gray-400">{{ cell.column.emptyText || tr('empty') }}</span>
            </span>
          </template>

          <template v-else-if="cell.column.type === 'select' && cell.column.options">
            <DropdownMenu v-if="onRowChange" part="root">
              <DropdownMenu part="trigger" as-child>
                <button
                  type="button"
                  :class="`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80 ${getOptionStyle(cell.value, cell.options)}`"
                >
                  {{ getOptionLabel(cell.value, cell.options, tr) }}
                  <ChevronDown class="h-3 w-3 opacity-60" />
                </button>
              </DropdownMenu>
              <DropdownMenu part="content" align="start" class="w-48">
                <DropdownMenu
                  v-for="option in cell.options"
                  :key="option.value"
                  part="item"
                  class="flex items-center gap-2"
                  @click="updateSelectValue(entry.row.id, cell.column.key, option.value)"
                >
                  <span class="h-2 w-2 rounded-full" :class="getOptionBgColor(option.value, [option])"></span>
                  {{ getOptionLabel(option.value, [option], tr) }}
                  <Check v-if="cell.value === option.value" class="ml-auto h-4 w-4" />
                </DropdownMenu>
              </DropdownMenu>
            </DropdownMenu>
            <span
              v-else
              :class="`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${getOptionStyle(cell.value, cell.options)}`"
            >
              {{ getOptionLabel(cell.value, cell.options, tr) }}
            </span>
          </template>

          <template v-else-if="cell.column.type === 'checkbox'">
            <button
              v-if="onRowChange"
              type="button"
              @click="toggleCheckbox(entry.row.id, cell.column.key)"
              :class="`flex h-5 w-5 items-center justify-center rounded border transition-colors ${cell.value ? 'border-blue-500 bg-blue-500' : 'border-gray-300 hover:border-gray-400'}`"
            >
              <Check v-if="cell.value" class="h-3.5 w-3.5 text-white" />
            </button>
            <span
              v-else
              :class="`flex h-5 w-5 items-center justify-center rounded border ${cell.value ? 'border-blue-500 bg-blue-500' : 'border-gray-300'}`"
            >
              <Check v-if="cell.value" class="h-3.5 w-3.5 text-white" />
            </span>
          </template>

          <template v-else-if="cell.column.type === 'relation'">
            <button
              type="button"
              @click="onRowClick?.(entry.row)"
              class="-mx-2 -my-1.5 w-full cursor-pointer rounded px-2 py-1.5 text-left text-gray-900 transition-colors duration-75 hover:bg-gray-100/50 dark:text-gray-100 dark:hover:bg-gray-800/50"
            >
              <template v-if="cell.value">
                <div class="flex items-center gap-1.5">
                  <User v-if="cell.column.relationIcon === 'user'" class="h-3.5 w-3.5 text-gray-400" />
                  <Building2 v-else class="h-3.5 w-3.5 text-gray-400" />
                  <span class="truncate">{{ typeof cell.value === 'object' ? cell.value.name || cell.value.email : cell.value }}</span>
                </div>
              </template>
              <span v-else class="text-gray-400">-</span>
            </button>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
</template>
