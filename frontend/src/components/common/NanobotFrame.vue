<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import api from '@/api';
import { getCurrentLanguage } from '@/lib/i18n';
import { LS } from '@/lib/storage-keys';

/**
 * Embeddable nanobot WebUI micro-frontend (no iframe). Faithful port of the
 * legacy NanobotFrame.svelte: same URLs/versions, same mountAgent options,
 * same remount triggers, same container DOM contract.
 *
 * routeKey: 传入时按页面隔离"最近对话"记忆（如 dashboard / leads / agent），
 * 各页面互不污染；未传则沿用全局 key（/agent 全屏页等兼容场景）。
 */
const props = withDefaults(defineProps<{
  class?: string;
  initialCrmModules?: string[];
  sidebarStartsCollapsed?: boolean;
  routeKey?: string;
}>(), {
  class: '',
  initialCrmModules: () => [],
  sidebarStartsCollapsed: false,
  routeKey: '',
});

const NANOBOT_LAST_HASH = LS.NANOBOT_LAST_HASH;
const lastHashKey = computed(() => props.routeKey ? `${NANOBOT_LAST_HASH}.${props.routeKey}` : NANOBOT_LAST_HASH);
const MODULE_URL = '/nanobot-agent/agent.js?v=14';
const CSS_URL = '/nanobot-agent/style.css?v=6';

type AgentModule = { mountAgent: (el: HTMLElement, opts: Record<string, unknown>) => Promise<{ unmount?: () => void }> };

/**
 * Load the micro-frontend through an indirect import so Vite's dev import
 * analysis cannot rewrite the public .js URL into `agent.js?import&v=13`,
 * which makes Vite try to transform the prebuilt bundle and fail with 500.
 * `new Function('u', 'return import(u)')` keeps the specifier fully dynamic.
 */
const importModule = new Function('u', 'return import(u)') as (u: string) => Promise<AgentModule>;

const containerEl = ref<HTMLElement | null>(null);
const errorMessage = ref('');
let handle: { unmount?: () => void } | null = null;
let modulePromise: Promise<AgentModule> | null = null;

function toNanobotLocale(language: string): string {
  if (!language) return 'en';
  const lower = String(language).toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-cn')) return 'zh-CN';
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk')) return 'zh-TW';
  return lower;
}

function getCurrentTheme(): 'light' | 'dark' {
  const stored = localStorage.getItem(LS.THEME);
  if (stored === 'light' || stored === 'dark') return stored;
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function getSavedHash(): string {
  try {
    const key = lastHashKey.value;
    let hash = localStorage.getItem(key) || '';
    // 一次性迁移：老版本全局 key 的记忆复制到分页面 key，避免老用户丢失恢复位置
    if (!hash && props.routeKey) {
      const legacy = localStorage.getItem(NANOBOT_LAST_HASH) || '';
      if (legacy && legacy !== '#/new' && legacy !== '#/') {
        localStorage.setItem(key, legacy);
        hash = legacy;
      }
    }
    return hash && hash !== '#/new' && hash !== '#/' ? hash : '';
  } catch {
    return '';
  }
}

function ensureStylesheet() {
  if (document.querySelector('link[data-nanobot-agent-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_URL;
  link.dataset.nanobotAgentCss = 'true';
  document.head.appendChild(link);
}

async function loadCredential(): Promise<string> {
  const data = await api.get('/agent/nanobot-credential/');
  return (data as { credential?: string })?.credential || '';
}

async function mountAgent() {
  if (!containerEl.value) return;
  errorMessage.value = '';
  try {
    ensureStylesheet();
    const credential = await loadCredential();
    if (!credential) throw new Error('无法获取 Agent 身份凭证，请重新登录');
    if (!modulePromise) {
      modulePromise = importModule(MODULE_URL);
    }
    const mod = await modulePromise;
    handle?.unmount?.();
    handle = await mod!.mountAgent(containerEl.value, {
      credential,
      language: toNanobotLocale(getCurrentLanguage()),
      theme: getCurrentTheme(),
      initialSessionHash: getSavedHash(),
      initialCrmModules: Array.isArray(props.initialCrmModules) ? [...props.initialCrmModules] : [],
      sidebarStartsCollapsed: props.sidebarStartsCollapsed,
      onRouteChange: (hash: string) => {
        try {
          // 只记忆 chat 类路由：automations / settings / skills 等工具页
          // 一律不写入"最近对话"，避免污染各页面的对话记忆。
          if (!hash || !/^#\/(chat|temporary)\//.test(hash)) return;
          localStorage.setItem(lastHashKey.value, hash);
        } catch { /* localStorage unavailable */ }
      },
      onError: (error: { message?: string }) => {
        errorMessage.value = error?.message || 'Agent 初始化失败';
      },
    });
  } catch (err) {
    errorMessage.value = (err as { message?: string })?.message || 'Agent 加载失败';
  }
}

let mql: MediaQueryList | null = null;
const remount = () => { void mountAgent(); };
const onStorage = (e: StorageEvent) => {
  if (e.key === 'language' || e.key === 'theme') remount();
};
const onMediaChange = () => {
  if (localStorage.getItem(LS.THEME) === 'system') remount();
};

onMounted(() => {
  void mountAgent();
  window.addEventListener('languageChange', remount);
  window.addEventListener('themeChange', remount);
  window.addEventListener('storage', onStorage);
  mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', onMediaChange);
});

onBeforeUnmount(() => {
  handle?.unmount?.();
  handle = null;
  window.removeEventListener('languageChange', remount);
  window.removeEventListener('themeChange', remount);
  window.removeEventListener('storage', onStorage);
  mql?.removeEventListener('change', onMediaChange);
});
</script>

<template>
  <div :class="['h-full w-full', props.class]">
    <div v-if="errorMessage" class="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
      <span>{{ errorMessage }}</span>
      <button
        type="button"
        class="rounded-md border border-border px-3 py-1.5 text-foreground hover:bg-accent"
        @click="mountAgent"
      >重试</button>
    </div>
    <!-- Plain container: the Agent side adds .nanobot-hosted and inline styles. Do not override. -->
    <div ref="containerEl" class="h-full w-full"></div>
  </div>
</template>
