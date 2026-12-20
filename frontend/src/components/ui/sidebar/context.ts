/**
 * Sidebar 上下文 —— 旧版用 Svelte 的 `setContext`/`getContext`（Symbol.for('scn-sidebar')），
 * Vue 侧等价物为 `provide`/`inject`（Symbol key），语义保持一致：
 *  - `open`        桌面端展开状态
 *  - `openMobile`  移动端抽屉状态
 *  - `isMobile`    `(max-width: 767px)` 媒体查询（旧版 IsMobile 类，断点 768）
 *  - `state`       'expanded' | 'collapsed'
 */
import { computed, inject, onScopeDispose, provide, ref, type ComputedRef, type Ref } from 'vue';
import { SIDEBAR_KEYBOARD_SHORTCUT } from './constants';

const SIDEBAR_KEY = Symbol('scn-sidebar');

const MOBILE_BREAKPOINT = 768;

/** 旧版 `is-mobile.svelte.js` 的等价实现（MediaQuery → 响应式 ref）。 */
export function useIsMobile(): Ref<boolean> {
  const isMobile = ref(false);
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return isMobile;
  const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
  isMobile.value = mq.matches;
  const onChange = (e: MediaQueryListEvent) => {
    isMobile.value = e.matches;
  };
  mq.addEventListener('change', onChange);
  onScopeDispose(() => mq.removeEventListener('change', onChange));
  return isMobile;
}

export interface SidebarContext {
  open: Ref<boolean>;
  openMobile: Ref<boolean>;
  isMobile: Ref<boolean>;
  state: ComputedRef<'expanded' | 'collapsed'>;
  setOpen: (value: boolean) => void;
  setOpenMobile: (value: boolean) => void;
  toggle: () => void;
  handleShortcutKeydown: (e: KeyboardEvent) => void;
}

export function provideSidebar(options: {
  open: Ref<boolean>;
  setOpen: (value: boolean) => void;
}): SidebarContext {
  const openMobile = ref(false);
  const isMobile = useIsMobile();
  const state = computed<'expanded' | 'collapsed'>(() =>
    options.open.value ? 'expanded' : 'collapsed',
  );

  const ctx: SidebarContext = {
    open: options.open,
    openMobile,
    isMobile,
    state,
    setOpen: options.setOpen,
    setOpenMobile: (value: boolean) => {
      openMobile.value = value;
    },
    toggle: () => {
      if (isMobile.value) openMobile.value = !openMobile.value;
      else options.setOpen(!options.open.value);
    },
    handleShortcutKeydown: (e: KeyboardEvent) => {
      if (e.key === SIDEBAR_KEYBOARD_SHORTCUT && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        ctx.toggle();
      }
    },
  };

  provide(SIDEBAR_KEY, ctx);
  return ctx;
}

export function useSidebar(): SidebarContext {
  const ctx = inject<SidebarContext | null>(SIDEBAR_KEY, null);
  if (!ctx) throw new Error('useSidebar() 必须在 <SidebarProvider> 内部使用');
  return ctx;
}
