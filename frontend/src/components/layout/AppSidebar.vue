<script setup lang="ts">
/**
 * AppSidebar —— 与旧版 `frontend/src/lib/components/layout/AppSidebar.svelte` 一致。
 *
 * 关键保真点（实测旧版 SSR DOM 后逐字对齐）：
 *  1. 旧版用 Svelte `child` snippet 渲染 `<a>`，snippet 内显式 `class` 会**覆盖**
 *     组件计算出的变体 class（对象展开语义）。Vue 的 `mergeProps` 会拼接 class，
 *     因此这里统一通过 `override-class` 显式复刻「覆盖」行为：
 *       <a href="/agent" class="flex items-center gap-2.5" data-slot="tooltip-trigger" ...>
 *  2. 带提示气泡的菜单按钮，其 `data-slot` 在旧版里是 'tooltip-trigger'
 *     （bits-ui 的 trigger 把 data-slot 合并进了子元素）；不带气泡的是
 *     'sidebar-menu-button'；用户菜单按钮是 'dropdown-menu-trigger'。
 */
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  BarChart3,
  Briefcase,
  Building,
  CheckSquare,
  ChevronsUpDown,
  FileCode,
  FileEdit,
  FileText,
  HelpCircle,
  Home,
  LogOut,
  Monitor,
  Moon,
  Package,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Target,
  User,
  Users,
  Wallet,
} from 'lucide-vue-next';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { lang, setCurrentLanguage, setTheme, t, theme } from '@/lib/i18n';
import imgLogo from '@/assets/images/icon.png';

const props = defineProps<{
  user?: Record<string, unknown>;
  org_name?: string;
}>();

const route = useRoute();
const router = useRouter();
const sidebar = useSidebar();

const currentPath = computed(() => route.path);
const profileImageError = ref(false);

function getInitials(name: unknown): string {
  if (!name || typeof name !== 'string') return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function navigateTo(url: string) {
  router.push(url);
}

/** 普通 <a> + 客户端路由（保留新标签页 / 修饰键点击的浏览器默认行为）。 */
function onNavClick(event: MouseEvent, href: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  router.push(href);
}

// 移动端导航后自动收起抽屉（对应旧版 afterNavigate）。
router.afterEach(() => {
  if (sidebar.isMobile.value) sidebar.setOpenMobile(false);
});

interface NavItem {
  href: string;
  label: string;
  icon: unknown;
  preload: string;
}

const aiItems = computed<NavItem[]>(() => [
  { href: '/agent', label: t('agent'), icon: Sparkles, preload: 'off' },
]);

const crmItems = computed<NavItem[]>(() => [
  { href: '/', label: t('dashboard'), icon: Home, preload: 'off' },
  { href: '/leads', label: t('leads'), icon: Target, preload: 'off' },
  { href: '/contacts', label: t('contacts'), icon: Users, preload: 'off' },
  { href: '/accounts', label: t('accounts'), icon: Building, preload: 'off' },
  { href: '/opportunities', label: t('deals'), icon: Sparkles, preload: 'off' },
  { href: '/cases', label: t('tickets'), icon: Briefcase, preload: 'off' },
  { href: '/tasks', label: t('tasksMenu'), icon: CheckSquare, preload: 'off' },
]);

const salesItems = computed<NavItem[]>(() => [
  { href: '/invoices', label: t('allInvoices'), icon: FileText, preload: 'off' },
  { href: '/estimates', label: t('estimates'), icon: FileEdit, preload: 'off' },
  { href: '/products', label: t('products'), icon: Package, preload: 'off' },
  { href: '/recurringInvoices', label: t('recurring'), icon: RefreshCw, preload: 'off' },
  { href: '/invoicesTemplates', label: t('templates'), icon: FileCode, preload: 'off' },
  { href: '/salesReports', label: t('reports'), icon: BarChart3, preload: 'off' },
  { href: '/commission', label: t('commission'), icon: Wallet, preload: 'off' },
]);

/** AI 分组用「等于或前缀」判定激活，其余分组严格相等（与旧版一致）。 */
const isAiActive = (item: NavItem) =>
  currentPath.value === item.href || currentPath.value.startsWith(item.href + '/');
const isExactActive = (item: NavItem) => currentPath.value === item.href;

const userName = computed(() => (props.user?.name as string) ?? '');
const userEmail = computed(() => (props.user?.email as string) ?? '');
const userPhoto = computed(() => (props.user?.profilePhoto as string) ?? '');
</script>

<template>
  <Sidebar collapsible="icon" class="hubspot-sidebar border-sidebar-border/60 bg-sidebar border-r">
    <!-- Header with Logo - HubSpot Style -->
    <SidebarHeader class="px-3 py-4">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton as="a" href="/" size="lg" override-class="flex items-center gap-3">
            <!-- Logo Container -->
            <div class="flex size-9 items-center justify-center transition-transform duration-200 group-hover:scale-105">
              <img :src="imgLogo" alt="Logo" class="size-8" />
            </div>
            <div class="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span class="text-sidebar-foreground truncate text-[15px] font-semibold tracking-tight">{{
                props.org_name
              }}</span>
              <span class="text-sidebar-foreground/50 truncate text-[11px] font-medium">{{
                t('productBrand')
              }}</span>
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>

    <SidebarContent class="px-2">
      <!-- AI Section -->
      <SidebarGroup>
        <SidebarGroupLabel class="text-sidebar-foreground/40 mb-0 px-3 text-[10px] font-bold tracking-widest uppercase group-data-[collapsible=icon]:hidden">
          {{ t('aiGroup') }}
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu class="space-y-0.5">
            <SidebarMenuItem v-for="item in aiItems" :key="item.href">
              <SidebarMenuButton
                as="a"
                :href="item.href"
                :is-active="isAiActive(item)"
                :tooltip-content="item.label"
                override-class="flex items-center gap-2.5"
                :data-sveltekit-preload-data="item.preload"
                @click="onNavClick($event, item.href)"
              >
                <div
                  class="flex size-6 items-center justify-center rounded-md transition-all duration-200"
                  :class="
                    isAiActive(item)
                      ? 'bg-[var(--color-primary-default)] text-white shadow-sm shadow-[var(--color-primary-default)]/25'
                      : 'text-current group-hover/item:bg-sidebar-accent'
                  "
                >
                  <component
                    :is="item.icon"
                    class="size-[15px] transition-transform duration-200"
                    :class="isAiActive(item) ? 'scale-105' : 'group-hover/item:scale-105'"
                    :stroke-width="2"
                  />
                </div>
                <span class="text-[13px]" :class="isAiActive(item) ? 'font-semibold' : 'font-medium'">{{
                  item.label
                }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <!-- CRM Section -->
      <SidebarGroup class="mt-2">
        <SidebarGroupLabel class="text-sidebar-foreground/40 mb-0 px-3 text-[10px] font-bold tracking-widest uppercase group-data-[collapsible=icon]:hidden">
          {{ t('crmGroup') }}
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu class="space-y-0.5">
            <SidebarMenuItem v-for="item in crmItems" :key="item.href">
              <SidebarMenuButton
                as="a"
                :href="item.href"
                :is-active="isExactActive(item)"
                :tooltip-content="item.label"
                override-class="flex items-center gap-2.5"
                :data-sveltekit-preload-data="item.preload"
                @click="onNavClick($event, item.href)"
              >
                <div
                  class="flex size-6 items-center justify-center rounded-md transition-all duration-200"
                  :class="
                    isExactActive(item)
                      ? 'bg-[var(--color-primary-default)] text-white shadow-sm shadow-[var(--color-primary-default)]/25'
                      : 'text-current group-hover/item:bg-sidebar-accent'
                  "
                >
                  <component
                    :is="item.icon"
                    class="size-[15px] transition-transform duration-200"
                    :class="isExactActive(item) ? 'scale-105' : 'group-hover/item:scale-105'"
                    :stroke-width="2"
                  />
                </div>
                <span class="text-[13px]" :class="isExactActive(item) ? 'font-semibold' : 'font-medium'">{{
                  item.label
                }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <!-- Sales Section -->
      <SidebarGroup class="mt-2">
        <SidebarGroupLabel class="text-sidebar-foreground/40 mb-0 px-3 text-[10px] font-bold tracking-widest uppercase group-data-[collapsible=icon]:hidden">
          {{ t('salesGroup') }}
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu class="space-y-0.5">
            <SidebarMenuItem v-for="item in salesItems" :key="item.href">
              <SidebarMenuButton
                as="a"
                :href="item.href"
                :is-active="isExactActive(item)"
                :tooltip-content="item.label"
                override-class="flex items-center gap-2.5"
                :data-sveltekit-preload-data="item.preload"
                @click="onNavClick($event, item.href)"
              >
                <div
                  class="flex size-6 items-center justify-center rounded-md transition-all duration-200"
                  :class="
                    isExactActive(item)
                      ? 'bg-[var(--color-primary-default)] text-white shadow-sm shadow-[var(--color-primary-default)]/25'
                      : 'text-current group-hover/item:bg-sidebar-accent'
                  "
                >
                  <component
                    :is="item.icon"
                    class="size-[15px] transition-transform duration-200"
                    :class="isExactActive(item) ? 'scale-105' : 'group-hover/item:scale-105'"
                    :stroke-width="2"
                  />
                </div>
                <span class="text-[13px]" :class="isExactActive(item) ? 'font-semibold' : 'font-medium'">{{
                  item.label
                }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>

    <SidebarFooter class="border-sidebar-border/60 border-t px-2 py-3">
      <SidebarMenu class="space-y-1">
        <!-- Collapse/Expand Toggle - HubSpot Style -->
        <SidebarMenuItem class="group-data-[collapsible=icon]:hidden">
          <SidebarMenuButton
            :tooltip-content="t('collapseSidebar')"
            override-class="flex w-full items-center gap-3"
            @click="sidebar.toggle()"
          >
            <PanelLeftClose class="size-4" :stroke-width="1.75" />
            <span class="text-[12px] font-medium">{{ t('collapse') }}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>

        <!-- Expand button when collapsed -->
        <SidebarMenuItem class="hidden group-data-[collapsible=icon]:block">
          <SidebarMenuButton
            :tooltip-content="t('expandSidebar')"
            override-class="flex items-center justify-center"
            @click="sidebar.toggle()"
          >
            <PanelLeft class="size-4" :stroke-width="1.75" />
          </SidebarMenuButton>
        </SidebarMenuItem>

        <!-- User Menu - HubSpot Style -->
        <SidebarMenuItem>
          <DropdownMenu part="root">
            <DropdownMenu part="trigger" as-child>
              <SidebarMenuButton
                size="lg"
                data-slot="dropdown-menu-trigger"
                data-dropdown-menu-trigger=""
                class="group/user data-[state=open]:bg-sidebar-accent hover:bg-sidebar-accent h-12 rounded-lg px-2 transition-all duration-150"
              >
                <!-- Avatar with status -->
                <div class="relative">
                  <img
                    v-if="userPhoto && !profileImageError"
                    class="ring-sidebar-border/50 size-8 rounded-full object-cover ring-2 transition-all duration-150 group-hover/user:ring-[#ff7a59]/30"
                    :src="userPhoto"
                    alt="User avatar"
                    @error="profileImageError = true"
                  />
                  <div
                    v-else
                    class="ring-sidebar-border/50 flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-[#ff7a59] to-[#ff5c35] text-xs font-semibold text-white ring-2 transition-all duration-150 group-hover/user:ring-[#ff7a59]/30"
                  >
                    {{ getInitials(userName) }}
                  </div>
                  <!-- Online status indicator -->
                  <div class="border-sidebar absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 bg-emerald-500"></div>
                </div>
                <div class="grid flex-1 text-left leading-tight">
                  <span class="text-sidebar-foreground truncate text-[13px] font-semibold">{{ userName }}</span>
                  <span class="text-sidebar-foreground/50 truncate text-[11px]">{{ userEmail }}</span>
                </div>
                <ChevronsUpDown class="text-sidebar-foreground/40 ml-auto size-4" />
              </SidebarMenuButton>
            </DropdownMenu>
            <DropdownMenu
              part="content"
              side="top"
              align="start"
              class="w-[--bits-dropdown-menu-anchor-width] min-w-56"
            >
              <DropdownMenu part="label" class="text-muted-foreground text-[10px] font-bold tracking-wider uppercase">
                {{ t('myAccount') }}
              </DropdownMenu>
              <DropdownMenu part="separator" />
              <DropdownMenu part="group">
                <DropdownMenu part="item" :inset="false" class="gap-2.5" @click="navigateTo('/profile')">
                  <User class="size-4" />
                  <span>{{ t('profile') }}</span>
                </DropdownMenu>
                <DropdownMenu part="item" :inset="false" class="gap-2.5" @click="navigateTo('/users')">
                  <Users class="size-4" />
                  <span>{{ t('usersAndTeams') }}</span>
                </DropdownMenu>
                <DropdownMenu part="item" :inset="false" class="gap-2.5" @click="navigateTo('/org')">
                  <Building class="size-4" />
                  <span>{{ t('organizations') }}</span>
                </DropdownMenu>
                <DropdownMenu
                  part="item"
                  :inset="false"
                  class="gap-2.5"
                  @click="navigateTo('/settings/organization')"
                >
                  <Settings class="size-4" />
                  <span>{{ t('settings') }}</span>
                </DropdownMenu>
                <DropdownMenu part="item" :inset="false" class="gap-2.5" @click="navigateTo('/settings/tags')">
                  <Tag class="size-4" />
                  <span>{{ t('tags') }}</span>
                </DropdownMenu>
              </DropdownMenu>
              <DropdownMenu part="separator" />
              <DropdownMenu part="label" class="text-muted-foreground text-[10px] font-bold tracking-wider uppercase">
                {{ t('theme') }}
              </DropdownMenu>
              <DropdownMenu part="group" class="flex gap-1 px-2 py-1.5">
                <button
                  class="flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-2 transition-colors"
                  :class="
                    theme === 'light'
                      ? 'bg-[#ff7a59]/10 text-[#ff7a59]'
                      : 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                  "
                  @click="setTheme('light')"
                >
                  <Sun class="size-4" />
                  <span class="text-[10px] font-medium">{{ t('light') }}</span>
                </button>
                <button
                  class="flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-2 transition-colors"
                  :class="
                    theme === 'dark'
                      ? 'bg-[#ff7a59]/10 text-[#ff7a59]'
                      : 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                  "
                  @click="setTheme('dark')"
                >
                  <Moon class="size-4" />
                  <span class="text-[10px] font-medium">{{ t('dark') }}</span>
                </button>
                <button
                  class="flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-2 transition-colors"
                  :class="
                    theme === 'system'
                      ? 'bg-[#ff7a59]/10 text-[#ff7a59]'
                      : 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                  "
                  @click="setTheme('system')"
                >
                  <Monitor class="size-4" />
                  <span class="text-[10px] font-medium">{{ t('system') }}</span>
                </button>
              </DropdownMenu>
              <DropdownMenu part="separator" />
              <DropdownMenu part="label" class="text-muted-foreground text-[10px] font-bold tracking-wider uppercase">
                {{ t('language') }}
              </DropdownMenu>
              <DropdownMenu part="group" class="flex gap-1 px-2 py-1.5">
                <button
                  class="flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-2 transition-colors"
                  :class="
                    lang === 'en'
                      ? 'bg-[#ff7a59]/10 text-[#ff7a59]'
                      : 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                  "
                  @click="setCurrentLanguage('en')"
                >
                  <span class="text-[14px] font-bold">EN</span>
                  <span class="text-[10px] font-medium">{{ t('english') }}</span>
                </button>
                <button
                  class="flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-2 transition-colors"
                  :class="
                    lang === 'zh'
                      ? 'bg-[#ff7a59]/10 text-[#ff7a59]'
                      : 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                  "
                  @click="setCurrentLanguage('zh')"
                >
                  <span class="text-[14px] font-bold">中文</span>
                  <span class="text-[10px] font-medium">{{ t('chinese') }}</span>
                </button>
              </DropdownMenu>
              <DropdownMenu part="separator" />
              <DropdownMenu part="item" :inset="false" class="gap-2.5" @click="navigateTo('/support')">
                <HelpCircle class="size-4" />
                <span>{{ t('helpDesk') }}</span>
              </DropdownMenu>
              <DropdownMenu part="separator" />
              <DropdownMenu
                part="item"
                :inset="false"
                class="text-destructive focus:bg-destructive/10 focus:text-destructive gap-2.5"
                @click="navigateTo('/logout')"
              >
                <LogOut class="size-4" />
                <span>{{ t('signOut') }}</span>
              </DropdownMenu>
            </DropdownMenu>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>

    <SidebarRail />
  </Sidebar>
</template>

<style>
/* Refined sidebar typography */
.hubspot-sidebar {
  font-family:
    'Geist',
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
}

.hubspot-sidebar [data-slot='sidebar-menu-button'] {
  font-weight: 500;
}
</style>
