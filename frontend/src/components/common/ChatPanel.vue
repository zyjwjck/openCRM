<script setup lang="ts">
/**
 * ChatPanel —— 旧版 `frontend/src/lib/components/common/ChatPanel.svelte`。
 *
 * ChatBI 右侧抽屉。关闭时只渲染一个页头按钮（与 /leads 的 AI 助手按钮一致），
 * 打开时才挂载 NanobotFrame（与旧版一致的懒加载语义），侧边栏默认折叠。
 */
import { ref } from 'vue';
import { Sparkles, X } from 'lucide-vue-next';
import NanobotFrame from './NanobotFrame.vue';
import Button from '@/components/ui/button/Button.vue';

const props = withDefaults(defineProps<{
  routeKey?: string;
}>(), {
  routeKey: '',
});

const isOpen = ref(false);
</script>

<template>
  <Button
    type="button"
    variant="outline"
    size="sm"
    class="gap-2"
    aria-label="Toggle ChatBI Panel"
    title="打开 ChatBI 对话：直接向 Agent 提问 BI 问题"
    @click="isOpen = !isOpen"
  >
    <Sparkles class="h-4 w-4" />
    <span>AI 助手</span>
  </Button>

  <template v-if="isOpen">
    <div class="fixed right-0 top-0 z-40 flex h-full w-[420px] max-w-[92vw] flex-col border-l border-[var(--border-default)] bg-[var(--surface-default)] shadow-sm">
      <div class="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
        <h2 class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <Sparkles class="text-[var(--color-primary-default)] h-4 w-4" />
          AI 助手
        </h2>
        <button
          type="button"
          aria-label="Close"
          class="text-muted-foreground hover:bg-muted hover:text-foreground flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
          @click="isOpen = false"
        >
          <X class="h-4 w-4" />
        </button>
      </div>
      <div class="min-h-0 flex-1">
        <NanobotFrame :initial-crm-modules="['dashboard', 'leads', 'opportunities', 'accounts', 'contacts']" :sidebar-starts-collapsed="true" :route-key="props.routeKey" />
      </div>
    </div>

    <div class="fixed inset-0 z-30 bg-black/20 backdrop-blur-[2px]" @click="isOpen = false"></div>
  </template>
</template>
