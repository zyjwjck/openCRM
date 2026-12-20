<script setup lang="ts">
import { useRoute } from 'vue-router';

const route = useRoute();
</script>

<template>
  <div class="p-8 text-foreground">
    <h1 class="text-2xl font-bold">{{ route.name || 'openCRM' }}</h1>
    <p class="mt-2 text-sm opacity-70">Placeholder — implemented in task group 7.</p>
  </div>
</template>
