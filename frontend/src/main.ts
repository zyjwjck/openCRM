import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { initI18nAndTheme } from './lib/i18n';
import './style.css';
// bits-ui → reka-ui CSS variable aliases (keeps legacy class strings verbatim).
import './lib/bits-compat.css';

initI18nAndTheme();

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');
