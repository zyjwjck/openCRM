<script setup lang="ts">
import { computed, ref, type Component } from 'vue';
import { t, lang } from '@/lib/i18n';
import Button from '@/components/ui/button/Button.vue';
import {
  Activity,
  Plus,
  Pencil,
  Trash2,
  Eye,
  MessageSquare,
  UserPlus,
  ChevronRight,
  Clock
} from 'lucide-vue-next';

interface ChangeItem {
  field?: string | [string, string];
  old?: string;
  new?: string;
}

interface ActivityItem {
  id: string;
  description?: string;
  message?: string;
  timestamp?: string;
  createdAt?: string;
  action?: string;
  entityType?: string;
  entityName?: string;
  user?: { name?: string };
  changes?: ChangeItem[];
}

const props = withDefaults(defineProps<{ activities?: ActivityItem[] }>(), {
  activities: () => []
});

const showAll = ref(false);

// Using design system activity tokens
const actionConfig: Record<string, { icon: Component; bg: string; text: string }> = {
  CREATE: {
    icon: Plus,
    bg: 'bg-[var(--color-success-light)] dark:bg-[var(--color-success-default)]/15',
    text: 'text-[var(--color-success-default)]'
  },
  UPDATE: {
    icon: Pencil,
    bg: 'bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15',
    text: 'text-[var(--color-primary-default)]'
  },
  DELETE: {
    icon: Trash2,
    bg: 'bg-[var(--color-negative-light)] dark:bg-[var(--color-negative-default)]/15',
    text: 'text-[var(--color-negative-default)]'
  },
  VIEW: {
    icon: Eye,
    bg: 'bg-[var(--surface-sunken)]',
    text: 'text-[var(--text-secondary)]'
  },
  COMMENT: {
    icon: MessageSquare,
    bg: 'bg-[var(--activity-note)]/10 dark:bg-[var(--activity-note)]/15',
    text: 'text-[var(--activity-note)]'
  },
  ASSIGN: {
    icon: UserPlus,
    bg: 'bg-[var(--activity-meeting)]/10 dark:bg-[var(--activity-meeting)]/15',
    text: 'text-[var(--activity-meeting)]'
  }
};

const defaultConfig = {
  icon: Activity,
  bg: 'bg-[var(--surface-sunken)]',
  text: 'text-[var(--text-tertiary)]'
};

// Action code → i18n key mapping
const actionKeyMap: Record<string, string> = {
  CREATE: 'actionCreated',
  UPDATE: 'actionUpdated',
  DELETE: 'actionDeleted',
  VIEW: 'actionViewed',
  COMMENT: 'actionCommented',
  ASSIGN: 'actionAssigned'
};

// Entity type → i18n key mapping
const entityKeyMap: Record<string, string> = {
  Account: 'entityAccount',
  Lead: 'entityLead',
  Contact: 'entityContact',
  Opportunity: 'entityOpportunity',
  Case: 'entityCase',
  Task: 'entityTask',
  Invoice: 'entityInvoice',
  Estimate: 'entityEstimate',
  Product: 'entityProduct',
  InvoiceTemplate: 'entityInvoiceTemplate',
  RecurringInvoice: 'entityRecurringInvoice',
  Event: 'entityEvent'
};

/**
 * Get translated activity description using action + entityType + entityName
 */
function getActivityDescription(activity: ActivityItem): string {
  const actionKey = actionKeyMap[activity.action || ''] || activity.action || '';
  const entityKey = entityKeyMap[activity.entityType || ''] || activity.entityType || '';
  const actionText = t(actionKey);
  const entityText = t(entityKey);
  return t('activityTemplate', {
    action: actionText,
    entity: entityText,
    name: activity.entityName || ''
  });
}

/**
 * Get date category for grouping
 */
function getDateCategory(dateStr?: string): string {
  if (!dateStr) return t('earlier');
  const date = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  if (date >= today) return t('today');
  if (date >= yesterday) return t('yesterday');
  if (date >= weekAgo) return t('thisWeek');
  return t('earlier');
}

/**
 * Format time only
 */
function formatTime(dateStr?: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleTimeString(lang.value === 'zh' ? 'zh-CN' : 'en-US', { hour: 'numeric', minute: '2-digit' });
}

const displayedActivities = computed(() => (showAll.value ? props.activities : props.activities.slice(0, 5)));

/**
 * Group activities by date category
 * Recompute when language changes (t() labels are language-dependent)
 */
const groupedActivities = computed(() => {
  const groups: Record<string, ActivityItem[]> = {};
  const orderLabels = [t('today'), t('yesterday'), t('thisWeek'), t('earlier')];

  for (const activity of displayedActivities.value) {
    const category = getDateCategory(activity.timestamp || activity.createdAt);
    if (!groups[category]) groups[category] = [];
    groups[category].push(activity);
  }

  return orderLabels
    .filter((cat) => groups[cat]?.length > 0)
    .map((cat) => ({
      category: cat,
      items: groups[cat]
    }));
});

function getActionConfig(action?: string) {
  return actionConfig[action || ''] || defaultConfig;
}

/** Format field-level changes: ["名称", "Name"] => "名称/Name: old → new". */
function formatChange(change: ChangeItem): string {
  const raw = change.field || '';
  const field = Array.isArray(raw) ? raw.join('/') : String(raw);
  return `${field}: ${change.old || ''} → ${change.new || ''}`;
}
</script>

<template>
  <div class="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-raised)] dark:bg-[var(--surface-raised)]/80 dark:backdrop-blur-sm">
    <!-- Header - Orange accent -->
    <div class="flex items-center justify-between border-b border-[var(--border-default)]/50 px-5 py-4">
      <div class="flex items-center gap-3">
        <div class="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15">
          <Activity class="size-4 text-[var(--color-primary-default)]" />
        </div>
        <h3 class="text-[var(--text-primary)] text-sm font-semibold tracking-tight">{{ t('recentActivity') }}</h3>
      </div>
      <Button variant="ghost" size="sm" href="/activities" class="gap-1 text-xs font-medium">
        {{ t('viewAll') }}
        <ChevronRight class="size-3.5" />
      </Button>
    </div>

    <!-- Activity list -->
    <div class="p-5">
      <div v-if="activities.length === 0" class="flex flex-col items-center justify-center py-10 text-center">
        <div class="mb-3 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
          <Clock class="size-6 text-[var(--text-tertiary)]" />
        </div>
        <p class="text-[var(--text-secondary)] text-sm font-medium">{{ t('noRecentActivity') }}</p>
        <p class="text-[var(--text-tertiary)] text-xs">{{ t('actionsWillAppear') }}</p>
      </div>
      <template v-else>
        <div class="space-y-5">
          <div v-for="group in groupedActivities" :key="group.category">
            <p class="text-[var(--text-tertiary)] mb-3 text-[10px] font-semibold uppercase tracking-widest">
              {{ group.category }}
            </p>
            <div class="space-y-2">
              <div
                v-for="activity in group.items"
                :key="activity.id"
                class="group -mx-2 flex items-start gap-3 rounded-[var(--radius-md)] px-2 py-2 transition-all duration-200 hover:bg-[var(--color-primary-light)] dark:hover:bg-[var(--color-primary-default)]/5"
              >
                <!-- Icon -->
                <div
                  class="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-transform duration-200 group-hover:scale-105"
                  :class="getActionConfig(activity.action).bg"
                >
                  <component :is="getActionConfig(activity.action).icon" class="size-3.5" :class="getActionConfig(activity.action).text" />
                </div>

                <!-- Content -->
                <div class="min-w-0 flex-1">
                  <p class="text-[var(--text-primary)] text-sm leading-snug">
                    {{ getActivityDescription(activity) }}
                  </p>
                  <p
                    v-if="activity.action === 'UPDATE' && activity.changes && activity.changes.length"
                    class="mt-1 text-xs text-[var(--text-secondary)]"
                  >
                    {{ activity.changes.map(formatChange).join('；') }}
                  </p>
                  <div class="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <span class="font-medium">{{ activity.user?.name || t('system') }}</span>
                    <span class="text-[var(--text-tertiary)]">&middot;</span>
                    <span>{{ formatTime(activity.timestamp || activity.createdAt) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <Button
          v-if="activities.length > 5 && !showAll"
          variant="ghost"
          size="sm"
          class="mt-4 w-full text-xs font-medium"
          @click="showAll = true"
        >
          {{ t('showMore', { count: activities.length - 5 }) }}
        </Button>
      </template>
    </div>
  </div>
</template>