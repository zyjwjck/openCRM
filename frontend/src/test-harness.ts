/** Test-only harness: exposes helpers to Playwright via dynamic import. */
import { createPinia, setActivePinia } from 'pinia';
import { createApp, h } from 'vue';
import { useAuthStore } from './stores/auth';
import NanobotFrame from './components/common/NanobotFrame.vue';

export function freshAuthStore() {
  const pinia = createPinia();
  setActivePinia(pinia);
  return useAuthStore();
}

export function mount(container: HTMLElement) {
  const app = createApp({ render: () => h(NanobotFrame) });
  app.use(createPinia());
  app.mount(container);
  return app;
}
