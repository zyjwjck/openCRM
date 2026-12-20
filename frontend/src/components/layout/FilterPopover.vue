<script setup lang="ts">
/**
 * FilterPopover —— 旧版 `layout/FilterPopover.svelte` 的 Vue 版。
 * class 字符串逐字一致。
 */
import { ref } from 'vue';
import { Filter } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Badge from '@/components/ui/badge/Badge.vue';
import Popover from '@/components/ui/popover/Popover.vue';

withDefaults(defineProps<{
  activeCount?: number;
  onClear?: () => void;
}>(), {
  activeCount: 0,
});

const open = ref(false);
</script>

<template>
  <Popover part="root" v-model:open="open">
    <Popover part="trigger" :as-child="true">
      <Button variant="outline">
        <Filter class="mr-2 h-4 w-4" />
        Filters
        <Badge v-if="activeCount > 0" variant="secondary" class="ml-2">{{ activeCount }}</Badge>
      </Button>
    </Popover>
    <Popover part="content" align="end" class="w-72">
      <div class="space-y-4">
        <h4 class="text-sm font-medium">Filters</h4>
        <slot />
        <Button v-if="onClear" variant="ghost" class="w-full" @click="onClear">Clear Filters</Button>
      </div>
    </Popover>
  </Popover>
</template>
