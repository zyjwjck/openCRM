<script setup lang="ts">
/**
 * SettingsTags —— Vue port of
 * `frontend/src/routes/(app)/settings/tags/+page.svelte` + `+page.server.js`.
 *
 * 旧版的 `load()` 在服务端执行（GET /tags/?include_archived=true），四个表单动作用
 * `?/create` / `?/update` / `?/archive` / `?/restore` action。Vue 是纯 SPA：
 * `load()` 翻成组件内的 `loadData()`，action 翻成直接调用 api —— 请求路径、
 * 方法、payload 字段名与 toast 文案保持逐字一致。
 *
 * 注意：旧版服务端在非管理员访问时直接 `error(403)`（SvelteKit 错误页）。SPA 没有
 * 服务端错误页，这里的等价做法是让后端返回 403 并弹出错误提示 —— 权限本身仍由
 * Django 端强制。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { toast } from 'vue-sonner';
import { Tag, Plus, Archive, RotateCcw, Pencil, Search, MoreHorizontal, Check } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Dialog from '@/components/ui/dialog/Dialog.vue';
import DialogParts from '@/components/ui/dialog/DialogParts.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import Input from '@/components/ui/input/Input.vue';
import Label from '@/components/ui/label/Label.vue';
import { TAG_COLORS } from '@/lib/constants/colors';
import api, { normalizeError } from '@/api';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

/** i18n 包装：旧版 `const t = i18n.t`，这里用响应式 lang 保持同样的语言切换行为。 */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

const tags = ref<any[]>([]);
const activeTags = computed(() => tags.value.filter((tag) => tag.is_active));
const archivedTags = computed(() => tags.value.filter((tag) => !tag.is_active));

// Search and filter
const searchQuery = ref('');
const showArchived = ref(false);

const filteredActiveTags = computed(() =>
  activeTags.value.filter((tag) =>
    String(tag.name || '').toLowerCase().includes(searchQuery.value.toLowerCase())
  )
);

const filteredArchivedTags = computed(() =>
  archivedTags.value.filter((tag) =>
    String(tag.name || '').toLowerCase().includes(searchQuery.value.toLowerCase())
  )
);

// Dialog state
const createDialogOpen = ref(false);
const editDialogOpen = ref(false);
const editingTag = ref<any>(null);

/** 旧版的 `isLoading`：表单提交中。 */
const isSubmitting = ref(false);

/** 首屏加载标记：数据到达前为 true。 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

// Form state
const formName = ref('');
const formColor = ref('blue');
const formDescription = ref('');

function openCreate() {
  formName.value = '';
  formColor.value = 'blue';
  formDescription.value = '';
  createDialogOpen.value = true;
}

function openEdit(tag: any) {
  editingTag.value = tag;
  formName.value = tag.name;
  formColor.value = tag.color || 'blue';
  formDescription.value = tag.description || '';
  editDialogOpen.value = true;
}

function closeDialogs() {
  createDialogOpen.value = false;
  editDialogOpen.value = false;
  editingTag.value = null;
}

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

async function loadData() {
  loadTracker.begin();
  try {
    // Get all tags including archived for admin view
    const response: any = await api.get('/tags/?include_archived=true');
    tags.value = response?.tags || [];
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Failed to load tags:', err);
    toast.error(normalizeError(err));
    isLoading.value = false;
    loadTracker.end(false);
  }
}

onMounted(() => {
  void loadData();
});

// ---------------------------------------------------------------------------
// Legacy form actions
// ---------------------------------------------------------------------------

/** `?/create` */
async function handleCreate() {
  if (!formName.value.trim()) {
    toast.error('Tag name is required');
    return;
  }
  isSubmitting.value = true;
  try {
    const data = {
      name: formName.value,
      color: formColor.value || 'blue',
      description: formDescription.value || ''
    };
    await api.post('/tags/', data);
    toast.success(tr('tagCreatedSuccessfully'));
    closeDialogs();
    await loadData();
  } catch (err) {
    console.error('Failed to create tag:', err);
    toast.error(normalizeError(err));
  } finally {
    isSubmitting.value = false;
  }
}

/** `?/update` */
async function handleUpdate() {
  if (!formName.value.trim()) {
    toast.error('Tag name is required');
    return;
  }
  if (!editingTag.value) return;
  isSubmitting.value = true;
  try {
    const data = {
      name: formName.value,
      color: formColor.value,
      description: formDescription.value || ''
    };
    await api.put(`/tags/${editingTag.value.id}/`, data);
    toast.success(tr('tagUpdatedSuccessfully'));
    closeDialogs();
    await loadData();
  } catch (err) {
    console.error('Failed to update tag:', err);
    toast.error(normalizeError(err));
  } finally {
    isSubmitting.value = false;
  }
}

/** `?/archive` */
async function handleArchive(tag: any) {
  isSubmitting.value = true;
  try {
    await api.delete(`/tags/${tag.id}/`);
    toast.success(tr('tagArchivedSuccessfully'));
    await loadData();
  } catch (err) {
    console.error('Failed to archive tag:', err);
    toast.error(normalizeError(err));
  } finally {
    isSubmitting.value = false;
  }
}

/** `?/restore` */
async function handleRestore(tag: any) {
  isSubmitting.value = true;
  try {
    await api.post(`/tags/${tag.id}/restore/`);
    toast.success(tr('tagRestoredSuccessfully'));
    await loadData();
  } catch (err) {
    console.error('Failed to restore tag:', err);
    toast.error(normalizeError(err));
  } finally {
    isSubmitting.value = false;
  }
}

// HubSpot-style color mapping - simple, clean colors
function getHubspotBadgeClass(color: string): string {
  const colorMap: Record<string, string> = {
    gray: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    red: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
    orange: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-400',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
    yellow: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400',
    lime: 'bg-lime-50 text-lime-700 dark:bg-lime-950 dark:text-lime-400',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
    teal: 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-400',
    cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-400',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-400',
    blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
    indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400',
    violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-400',
    purple: 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-400',
    fuchsia: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950 dark:text-fuchsia-400',
    pink: 'bg-pink-50 text-pink-700 dark:bg-pink-950 dark:text-pink-400',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
  };
  return colorMap[color] || colorMap.blue;
}

function getColorDotClass(color: string): string {
  const colorMap: Record<string, string> = {
    gray: 'bg-slate-500',
    red: 'bg-red-500',
    orange: 'bg-orange-500',
    amber: 'bg-amber-500',
    yellow: 'bg-yellow-500',
    lime: 'bg-lime-500',
    green: 'bg-emerald-500',
    emerald: 'bg-emerald-500',
    teal: 'bg-teal-500',
    cyan: 'bg-cyan-500',
    sky: 'bg-sky-500',
    blue: 'bg-blue-500',
    indigo: 'bg-indigo-500',
    violet: 'bg-violet-500',
    purple: 'bg-purple-500',
    fuchsia: 'bg-fuchsia-500',
    pink: 'bg-pink-500',
    rose: 'bg-rose-500'
  };
  return colorMap[color] || colorMap.blue;
}

/** Legacy class strings, kept verbatim (single string so the DOM class list matches). */
const activeTabClass = computed(
  () =>
    `px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
      !showArchived.value
        ? 'bg-secondary text-foreground'
        : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
    }`
);

const archivedTabClass = computed(
  () =>
    `px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
      showArchived.value
        ? 'bg-secondary text-foreground'
        : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
    }`
);

function badgeClass(color: string): string {
  return `inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium ${getHubspotBadgeClass(color)}`;
}

function colorSwatchClass(color: string): string {
  return `group relative flex h-7 w-7 items-center justify-center rounded-full transition-all ${getColorDotClass(
    color
  )} ${
    formColor.value === color
      ? 'ring-2 ring-offset-2 ring-offset-background ring-foreground scale-110'
      : 'hover:scale-110'
  }`;
}

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('tags'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <!-- HubSpot-style header -->
  <div class="border-b border-border bg-card">
    <div class="px-6 py-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-foreground">{{ tr('tags') }}</h1>
          <p class="mt-1 text-sm text-muted-foreground">
            {{ tr('createAndManageTags') }}
          </p>
        </div>
        <Button @click="openCreate" class="bg-[var(--color-primary-default)] hover:bg-[var(--color-primary-dark)] text-white border-0">
          <Plus class="mr-2 h-4 w-4" />
          {{ tr('createTag') }}
        </Button>
      </div>
    </div>
  </div>

  <div class="flex-1 bg-background">
    <!-- Search and filter bar -->
    <div class="border-b border-border bg-card px-6 py-3">
      <div class="flex items-center gap-4">
        <div class="relative flex-1 max-w-sm">
          <Search class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            :model-value="searchQuery"
            @update:model-value="(value: string | number) => (searchQuery = String(value))"
            :placeholder="tr('searchTags')"
            class="pl-9 h-9 bg-background"
          />
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            @click="showArchived = false"
            :class="activeTabClass"
          >
            {{ tr('active') }} ({{ activeTags.length }})
          </button>
          <button
            type="button"
            @click="showArchived = true"
            :class="archivedTabClass"
          >
            {{ tr('archived') }} ({{ archivedTags.length }})
          </button>
        </div>
      </div>
    </div>

    <!-- Tags table -->
    <div class="py-4">
      <template v-if="!isLoading">
        <template v-if="!showArchived">
          <div v-if="filteredActiveTags.length === 0" class="flex flex-col items-center justify-center py-16 text-center">
            <div class="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
              <Tag class="h-7 w-7 text-muted-foreground" />
            </div>
            <template v-if="searchQuery">
              <h3 class="text-lg font-medium text-foreground">No tags found</h3>
              <p class="mt-1 text-sm text-muted-foreground">
                No tags match "{{ searchQuery }}". Try a different search term.
              </p>
            </template>
            <template v-else>
              <h3 class="text-lg font-medium text-foreground">No tags yet</h3>
              <p class="mt-1 max-w-sm text-sm text-muted-foreground">
                Tags help you organize and filter your CRM records. Create your first tag to get started.
              </p>
              <Button @click="openCreate" class="mt-4 bg-[var(--color-primary-default)] hover:bg-[var(--color-primary-dark)] text-white border-0">
                <Plus class="mr-2 h-4 w-4" />
                Create tag
              </Button>
            </template>
          </div>
          <template v-else>
            <div class="overflow-hidden rounded-lg border border-border">
              <table class="w-full">
                <thead>
                  <tr class="border-b border-border bg-muted/50">
                    <th class="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('tagName') }}
                    </th>
                    <th class="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('description') }}
                    </th>
                    <th class="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('actions') }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border">
                  <tr v-for="tag in filteredActiveTags" :key="tag.id" class="group bg-card transition-colors hover:bg-muted/30">
                    <td class="px-4 py-3">
                      <div class="flex items-center gap-3">
                        <span :class="badgeClass(tag.color)">
                          <span class="h-2 w-2 rounded-full" :class="getColorDotClass(tag.color)"></span>
                          {{ tag.name }}
                        </span>
                      </div>
                    </td>
                    <td class="px-4 py-3">
                      <span class="text-sm text-muted-foreground">
                        {{ tag.description || '—' }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      <div class="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <Button
                          variant="ghost"
                          size="sm"
                          class="h-8 px-2 text-muted-foreground hover:text-foreground"
                          @click="openEdit(tag)"
                        >
                          <Pencil class="h-4 w-4" />
                          <span class="ml-1.5">{{ tr('edit') }}</span>
                        </Button>
                        <DropdownMenu part="root">
                          <DropdownMenu part="trigger">
                            <Button variant="ghost" size="icon" class="h-8 w-8 text-muted-foreground hover:text-foreground">
                              <MoreHorizontal class="h-4 w-4" />
                            </Button>
                          </DropdownMenu>
                          <DropdownMenu part="content" align="end">
                            <DropdownMenu part="item" class="text-destructive focus:text-destructive">
                              <button type="button" class="flex w-full items-center gap-2" @click="handleArchive(tag)">
                                <Archive class="h-4 w-4" />
                                {{ tr('archiveTag') }}
                              </button>
                            </DropdownMenu>
                          </DropdownMenu>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="mt-3 text-xs text-muted-foreground">
              {{ tr('showing', { count: filteredActiveTags.length, total: activeTags.length }) }} {{ tr('activeTags') }}
            </p>
          </template>
        </template>

        <template v-else>
          <div v-if="filteredArchivedTags.length === 0" class="flex flex-col items-center justify-center py-16 text-center">
            <div class="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
              <Archive class="h-7 w-7 text-muted-foreground" />
            </div>
            <template v-if="searchQuery">
              <h3 class="text-lg font-medium text-foreground">No archived tags found</h3>
              <p class="mt-1 text-sm text-muted-foreground">
                No archived tags match "{{ searchQuery }}".
              </p>
            </template>
            <template v-else>
              <h3 class="text-lg font-medium text-foreground">No archived tags</h3>
              <p class="mt-1 text-sm text-muted-foreground">
                Archived tags will appear here.
              </p>
            </template>
          </div>
          <template v-else>
            <div class="overflow-hidden rounded-lg border border-border">
              <table class="w-full">
                <thead>
                  <tr class="border-b border-border bg-muted/50">
                    <th class="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('tagName') }}
                    </th>
                    <th class="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('description') }}
                    </th>
                    <th class="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {{ tr('actions') }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border">
                  <tr v-for="tag in filteredArchivedTags" :key="tag.id" class="group bg-card opacity-60 transition-all hover:opacity-100">
                    <td class="px-4 py-3">
                      <div class="flex items-center gap-3">
                        <span :class="badgeClass(tag.color)">
                          <span class="h-2 w-2 rounded-full" :class="getColorDotClass(tag.color)"></span>
                          {{ tag.name }}
                        </span>
                      </div>
                    </td>
                    <td class="px-4 py-3">
                      <span class="text-sm text-muted-foreground">
                        {{ tag.description || '—' }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        class="h-8 gap-1.5 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100"
                        @click="handleRestore(tag)"
                      >
                        <RotateCcw class="h-4 w-4" />
                        {{ tr('restore') }}
                      </Button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="mt-3 text-xs text-muted-foreground">
              {{ tr('showing', { count: filteredArchivedTags.length, total: archivedTags.length }) }} {{ tr('archivedTags') }}
            </p>
          </template>
        </template>
      </template>
    </div>
  </div>

  <!-- Create Dialog - HubSpot style -->
  <Dialog part="root" v-model:open="createDialogOpen">
    <DialogParts part="content" class="sm:max-w-md p-0 gap-0 overflow-hidden">
      <div class="border-b border-border px-6 py-4">
        <DialogParts part="title" class="text-lg font-semibold">{{ tr('createTag') }}</DialogParts>
        <DialogParts part="description" class="text-sm text-muted-foreground mt-1">
          {{ tr('tagsHelpOrganize') }}
        </DialogParts>
      </div>
      <form @submit.prevent="handleCreate">
        <div class="px-6 py-5 space-y-5">
          <div class="space-y-2">
            <Label for="name" class="text-sm font-medium">
              {{ tr('tagName') }} <span class="text-destructive">*</span>
            </Label>
            <Input
              id="name"
              name="name"
              :model-value="formName"
              @update:model-value="(value: string | number) => (formName = String(value))"
              :placeholder="tr('tagNamePlaceholder')"
              class="h-10"
            />
          </div>

          <div class="space-y-2">
            <Label class="text-sm font-medium">{{ tr('color') }}</Label>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="color in TAG_COLORS"
                :key="color.value"
                type="button"
                @click="formColor = color.value"
                :class="colorSwatchClass(color.value)"
                :title="color.label"
              >
                <Check v-if="formColor === color.value" class="h-3.5 w-3.5 text-white" />
              </button>
            </div>
            <input type="hidden" name="color" :value="formColor" />
          </div>

          <div class="space-y-2">
            <Label for="description" class="text-sm font-medium">
              {{ tr('description') }} <span class="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Input
              id="description"
              name="description"
              :model-value="formDescription"
              @update:model-value="(value: string | number) => (formDescription = String(value))"
              :placeholder="tr('tagDescriptionPlaceholder')"
              class="h-10"
            />
          </div>

          <!-- Preview -->
          <div class="pt-2">
            <Label class="text-sm font-medium text-muted-foreground">{{ tr('preview') }}</Label>
            <div class="mt-2 flex items-center">
              <span :class="badgeClass(formColor)">
                <span class="h-2 w-2 rounded-full" :class="getColorDotClass(formColor)"></span>
                {{ formName || tr('tagName') }}
              </span>
            </div>
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
          <Button variant="outline" type="button" @click="createDialogOpen = false">
            {{ tr('cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="!formName.trim() || isSubmitting"
            class="bg-[var(--color-primary-default)] hover:bg-[var(--color-primary-dark)] text-white border-0"
          >
            {{ isSubmitting ? tr('creating') : tr('createTag') }}
          </Button>
        </div>
      </form>
    </DialogParts>
  </Dialog>

  <!-- Edit Dialog - HubSpot style -->
  <Dialog part="root" v-model:open="editDialogOpen">
    <DialogParts part="content" class="sm:max-w-md p-0 gap-0 overflow-hidden">
      <div class="border-b border-border px-6 py-4">
        <DialogParts part="title" class="text-lg font-semibold">{{ tr('editTag') }}</DialogParts>
        <DialogParts part="description" class="text-sm text-muted-foreground mt-1">
          {{ tr('updateTagNameColorDescription') }}
        </DialogParts>
      </div>
      <form @submit.prevent="handleUpdate">
        <input type="hidden" name="tagId" :value="editingTag?.id" />
        <div class="px-6 py-5 space-y-5">
          <div class="space-y-2">
            <Label for="edit-name" class="text-sm font-medium">
              {{ tr('tagName') }} <span class="text-destructive">*</span>
            </Label>
            <Input id="edit-name" name="name" :model-value="formName" @update:model-value="(value: string | number) => (formName = String(value))" class="h-10" />
          </div>

          <div class="space-y-2">
            <Label class="text-sm font-medium">{{ tr('color') }}</Label>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="color in TAG_COLORS"
                :key="color.value"
                type="button"
                @click="formColor = color.value"
                :class="colorSwatchClass(color.value)"
                :title="color.label"
              >
                <Check v-if="formColor === color.value" class="h-3.5 w-3.5 text-white" />
              </button>
            </div>
            <input type="hidden" name="color" :value="formColor" />
          </div>

          <div class="space-y-2">
            <Label for="edit-description" class="text-sm font-medium">
              {{ tr('description') }} <span class="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Input id="edit-description" name="description" :model-value="formDescription" @update:model-value="(value: string | number) => (formDescription = String(value))" class="h-10" />
          </div>

          <!-- Preview -->
          <div class="pt-2">
            <Label class="text-sm font-medium text-muted-foreground">{{ tr('preview') }}</Label>
            <div class="mt-2 flex items-center">
              <span :class="badgeClass(formColor)">
                <span class="h-2 w-2 rounded-full" :class="getColorDotClass(formColor)"></span>
                {{ formName || tr('tagName') }}
              </span>
            </div>
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
          <Button variant="outline" type="button" @click="editDialogOpen = false">
            {{ tr('cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="!formName.trim() || isSubmitting"
            class="bg-[var(--color-primary-default)] hover:bg-[var(--color-primary-dark)] text-white border-0"
          >
            {{ isSubmitting ? tr('saving') : tr('save') }}
          </Button>
        </div>
      </form>
    </DialogParts>
  </Dialog>
</template>
