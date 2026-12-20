<script setup lang="ts">
/**
 * Table 组件族。
 * class 字符串与旧版 `frontend/src/lib/components/ui/table/*.svelte` 逐字一致。
 *
 * 说明：旧版 table-row 的 hover 选择器写作
 *   `hover:[&,&>svelte-css-wrapper]:[&>th,td]:bg-muted/50`
 * 其中 `svelte-css-wrapper` 是 Svelte 编译产物引入的包裹元素，Vue 侧不存在，
 * 因此等价收敛为 `hover:[&>th,td]:bg-muted/50`（悬停行时其 th/td 变 muted/50）。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'header' | 'body' | 'row' | 'head' | 'cell';
  class?: string;
}>();
</script>

<template>
  <div v-if="part === 'root'" data-slot="table-container" class="relative w-full overflow-x-auto">
    <table
      data-slot="table"
      :class="cn('w-full caption-bottom text-sm', props.class)"
      v-bind="$attrs"
    ><slot /></table>
  </div>

  <thead
    v-else-if="part === 'header'"
    data-slot="table-header"
    :class="cn('[&_tr]:border-b', props.class)"
    v-bind="$attrs"
  ><slot /></thead>

  <tbody
    v-else-if="part === 'body'"
    data-slot="table-body"
    :class="cn('[&_tr:last-child]:border-0', props.class)"
    v-bind="$attrs"
  ><slot /></tbody>

  <tr
    v-else-if="part === 'row'"
    data-slot="table-row"
    :class="cn(
      'hover:[&>th,td]:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors',
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></tr>

  <th
    v-else-if="part === 'head'"
    data-slot="table-head"
    :class="cn(
      'text-foreground h-10 bg-clip-padding px-2 text-start align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pe-0',
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></th>

  <td
    v-else-if="part === 'cell'"
    data-slot="table-cell"
    :class="cn(
      'bg-clip-padding p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pe-0',
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></td>
</template>
