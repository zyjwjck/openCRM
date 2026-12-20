<script setup lang="ts">
/**
 * PageHeader —— 旧版 `layout/PageHeader.svelte` 的 Vue 版。
 * class 字符串与内联样式逐字一致。
 */
withDefaults(defineProps<{
  title: string;
  subtitle?: string;
}>(), {
  subtitle: '',
});
</script>

<template>
  <header
    class="sticky top-0 z-20 shrink-0 border-b border-border/40 bg-gradient-to-r from-background via-background to-background/95 backdrop-blur-2xl supports-[backdrop-filter]:bg-background/60"
  >
    <!-- Ambient glow effect for dark mode -->
    <div
      class="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      <div
        class="absolute -top-24 left-1/4 h-48 w-96 rounded-full bg-primary/5 blur-3xl dark:bg-primary/10"
      ></div>
      <div
        class="absolute -top-24 right-1/4 h-48 w-64 rounded-full bg-accent/5 blur-3xl dark:bg-cyan-500/8"
      ></div>
    </div>
    <div class="relative flex min-h-[4.5rem] items-center justify-between gap-6 py-4">
      <!-- Title Section -->
      <div class="flex flex-col gap-1">
        <div class="flex items-baseline gap-3">
          <h1
            class="text-2xl font-bold tracking-tight text-foreground md:text-[1.75rem]"
            style="letter-spacing: -0.025em;"
          >
            {{ title }}
          </h1>
          <span v-if="subtitle" class="hidden items-center gap-2 sm:flex">
            <span class="h-1 w-1 rounded-full bg-muted-foreground/30"></span>
            <p class="text-sm font-medium text-muted-foreground/80">{{ subtitle }}</p>
          </span>
        </div>
        <p v-if="subtitle" class="text-sm font-medium text-muted-foreground/80 sm:hidden">{{ subtitle }}</p>
      </div>
      <!-- Actions Section -->
      <div v-if="$slots.actions" class="flex items-center gap-2 md:gap-3">
        <slot name="actions" />
      </div>
    </div>
    <!-- Bottom accent line -->
    <div
      class="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-border/60 to-transparent"
    ></div>
  </header>
</template>
