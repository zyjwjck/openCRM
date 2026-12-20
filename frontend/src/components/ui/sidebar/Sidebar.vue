<script setup lang="ts">
/**
 * Sidebar.Root —— 与旧版 `sidebar.svelte` 逐字一致。
 *
 * 三种形态：collapsible === 'none'（纯容器）/ 移动端抽屉（Sheet）/ 桌面端
 * peer + gap + container + inner 结构。
 */
import { computed } from 'vue';
import Sheet from '@/components/ui/sheet/Sheet.vue';
import { cn } from '@/lib/utils';
import { SIDEBAR_WIDTH_MOBILE } from './constants';
import { useSidebar } from './context';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  side?: 'left' | 'right';
  variant?: 'sidebar' | 'floating' | 'inset';
  collapsible?: 'offcanvas' | 'icon' | 'none';
  class?: string;
}>();

const { state, isMobile, openMobile, setOpenMobile } = useSidebar();

const side = computed(() => props.side ?? 'left');
const variant = computed(() => props.variant ?? 'sidebar');
const collapsible = computed(() => props.collapsible ?? 'offcanvas');
const isFloatingLike = computed(() => variant.value === 'floating' || variant.value === 'inset');
</script>

<template>
  <div
    v-if="collapsible === 'none'"
    :class="cn(
      'bg-sidebar text-sidebar-foreground flex h-full w-(--sidebar-width) flex-col',
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
  </div>

  <Sheet
    v-else-if="isMobile"
    part="root"
    :open="openMobile"
    @update:open="setOpenMobile($event)"
  >
    <Sheet
      part="content"
      data-sidebar="sidebar"
      data-slot="sidebar"
      data-mobile="true"
      :class="'bg-sidebar text-sidebar-foreground w-(--sidebar-width) p-0 [&>button]:hidden'"
      :style="`--sidebar-width: ${SIDEBAR_WIDTH_MOBILE};`"
      :side="side"
    >
      <Sheet part="header" class="sr-only">
        <Sheet part="title">Sidebar</Sheet>
        <Sheet part="description">Displays the mobile sidebar.</Sheet>
      </Sheet>
      <div class="flex h-full w-full flex-col"><slot /></div>
    </Sheet>
  </Sheet>

  <div
    v-else
    class="text-sidebar-foreground group peer hidden md:block"
    :data-state="state"
    :data-collapsible="state === 'collapsed' ? collapsible : ''"
    :data-variant="variant"
    :data-side="side"
    data-slot="sidebar"
  >
    <!-- This is what handles the sidebar gap on desktop -->
    <div
      data-slot="sidebar-gap"
      :class="cn(
        'relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear',
        'group-data-[collapsible=offcanvas]:w-0',
        'group-data-[side=right]:rotate-180',
        isFloatingLike
          ? 'group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]'
          : 'group-data-[collapsible=icon]:w-(--sidebar-width-icon)',
      )"
    ></div>
    <div
      data-slot="sidebar-container"
      :class="cn(
        'fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear md:flex',
        side === 'left'
          ? 'start-0 group-data-[collapsible=offcanvas]:start-[calc(var(--sidebar-width)*-1)]'
          : 'end-0 group-data-[collapsible=offcanvas]:end-[calc(var(--sidebar-width)*-1)]',
        isFloatingLike
          ? 'p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]'
          : 'group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-e group-data-[side=right]:border-s',
        props.class,
      )"
      v-bind="$attrs"
    >
      <div
        data-sidebar="sidebar"
        data-slot="sidebar-inner"
        class="bg-sidebar group-data-[variant=floating]:border-sidebar-border flex h-full w-full flex-col group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:shadow-sm"
      >
        <slot />
      </div>
    </div>
  </div>
</template>
