<script setup lang="ts">
/**
 * EditableMultiSelect —— 旧版
 * `frontend/src/lib/components/ui/editable-field/EditableMultiSelect.svelte`
 * 的 Vue 版。
 *
 * class 字符串、DOM 结构与 `onchange(value: string[])` 回调签名逐字照搬旧版。
 * 选项同时接受旧版两种形状：`{ value, label, email? }`（抽屉列）与
 * `{ id, name, email? }`（TeamFormDialog）。
 */
import { computed, ref } from 'vue';
import { ChevronDown, X } from 'lucide-vue-next';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import Badge from '@/components/ui/badge/Badge.vue';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    value?: string[];
    options?: Array<{
      value?: string;
      id?: string;
      label?: string;
      name?: string;
      email?: string;
    }>;
    placeholder?: string;
    emptyText?: string;
    disabled?: boolean;
    onchange?: (value: string[]) => void;
    class?: string;
    maxDisplay?: number;
  }>(),
  {
    value: () => [],
    options: () => [],
    placeholder: 'Select...',
    emptyText: 'None selected',
    disabled: false,
    maxDisplay: 3,
  },
);

function normalizeOption(opt: any) {
  return {
    value: (opt.value ?? opt.id) as string,
    label: (opt.label ?? opt.name) as string,
    email: opt.email as string | undefined,
  };
}

const isOpen = ref(false);

const normalizedOptions = computed(() => props.options.map(normalizeOption));
const selectedOptions = computed(() =>
  normalizedOptions.value.filter((opt) => props.value.includes(opt.value)),
);
const displayOptions = computed(() => selectedOptions.value.slice(0, props.maxDisplay));
const remainingCount = computed(() =>
  selectedOptions.value.length > props.maxDisplay
    ? selectedOptions.value.length - props.maxDisplay
    : 0,
);

/** 勾选/取消一个选项（旧版 toggleOption）。 */
function toggleOption(id: string) {
  const newValue = props.value.includes(id)
    ? props.value.filter((v) => v !== id)
    : [...props.value, id];
  props.onchange?.(newValue);
}

/** 从已选徽章上移除一个选项（旧版 removeOption）。 */
function removeOption(e: Event, id: string) {
  e.stopPropagation();
  props.onchange?.(props.value.filter((v) => v !== id));
}

function handleRemoveKey(e: KeyboardEvent, id: string) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.stopPropagation();
    e.preventDefault();
    removeOption(e, id);
  }
}
</script>

<template>
  <div :class="cn('group', props.class)" v-bind="$attrs">
    <DropdownMenu part="root" v-model:open="isOpen">
      <DropdownMenu part="trigger" as-child :disabled="props.disabled">
        <!-- Single button: nested <button> inside a trigger would break HTML parsing
             and leave the visible button without any click handler. -->
        <button
          type="button"
          :class="cn(
            'flex min-h-[36px] w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
            !props.disabled && 'hover:bg-muted/50 cursor-pointer',
            props.disabled && 'cursor-default opacity-50',
          )"
        >
          <div class="flex flex-1 flex-wrap items-center gap-1.5">
            <span v-if="selectedOptions.length === 0" class="text-muted-foreground italic">{{
              props.emptyText
            }}</span>
            <template v-else>
              <Badge
                v-for="opt in displayOptions"
                :key="opt.value"
                variant="secondary"
                class="gap-1 pr-1"
              >
                <span class="max-w-[120px] truncate">{{ opt.label }}</span>
                <span
                  v-if="!props.disabled"
                  role="button"
                  tabindex="-1"
                  class="hover:bg-muted rounded-sm p-0.5"
                  @click="(e) => removeOption(e, opt.value)"
                  @keydown="(e) => handleRemoveKey(e, opt.value)"
                >
                  <X class="h-3 w-3" />
                </span>
              </Badge>
              <Badge v-if="remainingCount > 0" variant="outline" class="text-xs">
                +{{ remainingCount }}
              </Badge>
            </template>
          </div>
          <ChevronDown
            :class="cn(
              'text-muted-foreground h-4 w-4 shrink-0 transition-transform',
              isOpen && 'rotate-180',
            )"
          />
        </button>
      </DropdownMenu>
      <DropdownMenu part="content" class="max-h-64 w-64 overflow-y-auto" align="start">
        <div
          v-if="normalizedOptions.length === 0"
          class="text-muted-foreground px-2 py-4 text-center text-sm"
        >
          {{ props.emptyText }}
        </div>
        <template v-else>
          <DropdownMenu
            v-for="opt in normalizedOptions"
            :key="opt.value"
            part="checkbox-item"
            :checked="props.value.includes(opt.value)"
            @update:checked="() => toggleOption(opt.value)"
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
  </div>
</template>
