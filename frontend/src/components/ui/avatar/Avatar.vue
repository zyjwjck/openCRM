<script setup lang="ts">
/**
 * Avatar 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/avatar/*.svelte` 逐字一致。
 */
import { AvatarRoot, AvatarImage, AvatarFallback } from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'image' | 'fallback';
  class?: string;
  src?: string;
}>();
</script>

<template>
  <AvatarRoot
    v-if="part === 'root'"
    data-slot="avatar"
    :class="cn('relative flex size-8 shrink-0 overflow-hidden rounded-full', props.class)"
    v-bind="$attrs"
  ><slot /></AvatarRoot>

  <AvatarImage
    v-else-if="part === 'image'"
    data-slot="avatar-image"
    :src="props.src ?? ''"
    :class="cn('aspect-square size-full', props.class)"
    v-bind="$attrs"
  ><slot /></AvatarImage>

  <AvatarFallback
    v-else-if="part === 'fallback'"
    data-slot="avatar-fallback"
    :class="cn('bg-muted flex size-full items-center justify-center rounded-full', props.class)"
    v-bind="$attrs"
  ><slot /></AvatarFallback>
</template>
