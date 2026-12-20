<script setup lang="ts">
/**
 * Dashboard —— 旧版 `frontend/src/routes/(app)/+page.svelte` + `+page.server.js`。
 *
 * 旧版由服务端 load 调 /api/dashboard/ 并做数据整形；Vue 是纯 SPA，改为在
 * 客户端调用同一端点并逐字复刻整形逻辑（recentLeads / recentOpportunities /
 * upcomingTasks / recentActivities / hotLeads / metrics / urgentCounts 等）。
 * 标记与组件组合与旧版一一对应，省略的只有 ChatBI 覆盖层（getComponentOverride
 * 在旧版默认也返回 null，因此走的是同一条 PipelineChart 默认分支）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  DollarSign, TrendingUp, Target, Percent, AlertCircle, Sparkles, Loader2,
} from 'lucide-vue-next';
import {
  KPICard, FocusBar, MiniPipeline, PipelineChart,
  TaskList, HotLeadsPanel, OpportunitiesTable, ActivityFeed,
} from '@/components/dashboard';
import ChatPanel from '@/components/common/ChatPanel.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api from '@/api';
import { createLoadLifecycle, isRequestCancelled } from '@/api/request-lifecycle';
import { formatCurrency } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { orgSettings } from '@/stores/org';
import { t, getTranslatedGreeting, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { LS } from '@/lib/storage-keys';

interface StageData { count: number; value: number; label: string }

const data = ref<Record<string, unknown>>({});
const error = ref('');
const isLoading = ref(true);
// True once a payload has been applied — a failed background refresh must
// not replace the data that is already on screen with an error banner.
const hasData = ref(false);
const loadTracker = createLoadTracker();
const loadLifecycle = createLoadLifecycle();

const metrics = computed<Record<string, number>>(() => (data.value.metrics as Record<string, number>) || {});
const recentData = computed<Record<string, any[]>>(() => (data.value.recentData as Record<string, any[]>) || {});
const urgentCounts = computed<Record<string, number>>(() => (data.value.urgentCounts as Record<string, number>) || {});
const pipelineByStage = computed<Record<string, StageData>>(() => (data.value.pipelineByStage as Record<string, StageData>) || {});
const revenueMetrics = computed<Record<string, number>>(() => (data.value.revenueMetrics as Record<string, number>) || {});
const hotLeads = computed<any[]>(() => (data.value.hotLeads as any[]) || []);

const currentLang = computed(() => lang.value);
const orgCurrency = computed(() => orgSettings.value.default_currency || 'USD');

const otherCurrencyCount = computed(() => revenueMetrics.value.other_currency_count || 0);
const currencyNote = computed(() =>
  otherCurrencyCount.value > 0
    ? t('currencyWithOthers', { currency: orgCurrency.value, count: otherCurrencyCount.value }, currentLang.value)
    : t('currencyOnly', { currency: orgCurrency.value }, currentLang.value),
);

/** Port of the legacy +page.server.js load() data transform. */
function transform(raw: Record<string, unknown>) {
  const userId = JSON.parse(localStorage.getItem(LS.USER) || '{}')?.id;
  const leads = (raw.leads || []) as Record<string, any>[];
  const recentLeads = leads.slice(0, 5).map((lead) => ({
    id: lead.id,
    firstName: lead.first_name,
    lastName: lead.last_name,
    company: lead.company?.name || null,
    status: lead.status,
    createdAt: lead.created_on,
  }));

  const opportunities = (raw.opportunities || []) as Record<string, any>[];
  let opportunityRevenue = 0;
  const recentOpportunities: Record<string, any>[] = [];
  opportunities.forEach((opp, i) => {
    if (opp.amount) opportunityRevenue += parseFloat(opp.amount);
    if (i < 5) {
      recentOpportunities.push({
        id: opp.id,
        name: opp.name,
        amount: opp.amount ? parseFloat(opp.amount) : null,
        currency: opp.currency || null,
        stage: opp.stage,
        probability: opp.probability ? parseFloat(opp.probability) : null,
        createdAt: opp.created_on,
        closed_on: opp.closed_on,
        account: opp.account ? { name: opp.account.name } : null,
      });
    }
  });

  const tasks = (raw.tasks || []) as Record<string, any>[];
  const upcomingTasks: Record<string, any>[] = [];
  for (const task of tasks) {
    const isAssignedToUser = task.assigned_to && task.assigned_to.some((id: string) => id === userId);
    const isNotCompleted = task.status !== 'Completed';
    if (isAssignedToUser && isNotCompleted) {
      upcomingTasks.push({
        id: task.id,
        subject: task.title,
        status: task.status,
        priority: task.priority,
        dueDate: task.due_date,
      });
      if (upcomingTasks.length >= 5) break;
    }
  }

  const activities = (raw.activities || []) as Record<string, any>[];
  const recentActivities = activities.map((activity) => ({
    id: activity.id,
    user: { name: activity.user?.name || activity.user?.email?.split('@')[0] || 'Unknown' },
    action: activity.action,
    entityType: activity.entity_type,
    entityId: activity.entity_id,
    entityName: activity.entity_name,
    description: activity.description || `${activity.action_display} ${activity.entity_type}: ${activity.entity_name}`,
    timestamp: activity.timestamp,
    humanizedTime: activity.humanized_time,
    changes: activity.changes || [],
  }));

  const hotLeadsData = (raw.hot_leads || []) as Record<string, any>[];
  const mappedHotLeads = hotLeadsData.map((lead) => ({
    id: lead.id,
    first_name: lead.first_name,
    last_name: lead.last_name,
    company: lead.company,
    rating: lead.rating,
    next_follow_up: lead.next_follow_up,
    last_contacted: lead.last_contacted,
  }));

  return {
    metrics: {
      totalLeads: raw.leads_count || 0,
      totalOpportunities: raw.opportunities_count || 0,
      totalAccounts: raw.accounts_count || 0,
      totalContacts: raw.contacts_count || 0,
      pendingTasks: upcomingTasks.length,
      opportunityRevenue,
    },
    recentData: {
      leads: recentLeads,
      opportunities: recentOpportunities,
      tasks: upcomingTasks,
      activities: recentActivities,
    },
    urgentCounts: raw.urgent_counts || {
      overdue_tasks: 0, tasks_due_today: 0, followups_today: 0, hot_leads: 0,
    },
    pipelineByStage: raw.pipeline_by_stage || {},
    revenueMetrics: raw.revenue_metrics || {
      pipeline_value: 0, weighted_pipeline: 0, won_this_month: 0, conversion_rate: 0,
    },
    hotLeads: mappedHotLeads,
  };
}

async function loadDashboard(options: { background?: boolean } = {}) {
  error.value = '';
  // /api/dashboard/ returns ~300 KB and can take tens of seconds. The legacy
  // page is server-rendered and therefore shows nothing until the data is
  // there; the SPA must not present empty pipeline values as real numbers in
  // the meantime.
  //
  // 只有「首次」加载才标记 loading：AutoRefresh 的轮询（30s）比接口本身
  // （37-63s）还快，旧版的 invalidateAll 在后台刷新时保留旧数据。若每次
  // 轮询都标记 loading，仪表盘会一直卡在转圈状态。
  //
  // 自动刷新不中止在途请求：/api/dashboard/ 本身要几十秒，取消重发只会让
  // 仪表盘永远拿不到数据。上一轮没结束就跳过本次刷新。
  if (options.background && loadLifecycle.isBusy()) return;
  const attempt = loadLifecycle.begin({ supersede: !options.background });
  loadTracker.begin();
  // Legacy read preloaded data from sessionStorage (written by the login preload).
  const preloaded = sessionStorage.getItem(LS.PRELOADED_DASHBOARD);
  if (preloaded) {
    try {
      if (!attempt.isCurrent()) {
        loadTracker.end(false);
        return;
      }
      data.value = transform({ ...JSON.parse(preloaded) });
      sessionStorage.removeItem(LS.PRELOADED_DASHBOARD);
      hasData.value = true;
      isLoading.value = false;
      loadTracker.end(true);
      return;
    } catch { /* fall through to API */ }
  }
  try {
    const raw = (await api.get('/dashboard/', { signal: attempt.signal })) as Record<string, unknown>;
    if (!attempt.isCurrent()) {
      loadTracker.end(false);
      return;
    }
    data.value = transform(raw);
    hasData.value = true;
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    if (!attempt.isCurrent() || isRequestCancelled(err)) {
      loadTracker.end(false);
      return;
    }
    // A failed background refresh keeps the data already on screen (the
    // legacy behaves the same way); only the first load reports the error.
    if (!hasData.value) error.value = 'Failed to load dashboard data';
    isLoading.value = false;
    loadTracker.end(false);
  } finally {
    attempt.finish();
  }
}

/** AutoRefresh tick: never cancels the load that is already running. */
function onAutoRefresh() {
  void loadDashboard({ background: true });
}

onMounted(() => {
  setPageMeta('Dashboard - openCRM');
  loadDashboard();
});
onBeforeUnmount(() => loadLifecycle.cancel());
</script>

<template>
  <div class="relative min-h-screen">
    <div class="gradient-mesh noise-overlay pointer-events-none fixed inset-0 -z-10 opacity-50 dark:opacity-30"></div>

    <div class="space-y-8 py-6 md:py-8">
      <header>
        <div class="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div class="space-y-2">
            <div class="flex items-center gap-3">
              <div class="flex size-10 items-center justify-center rounded-[var(--radius-lg)] bg-gradient-to-br from-[var(--color-primary-default)] to-[var(--stage-contacted)] shadow-lg dark:shadow-[var(--color-primary-default)]/20">
                <Sparkles class="size-5 text-white" />
              </div>
              <h1 class="text-[var(--text-primary)] text-2xl font-bold tracking-tight md:text-[1.75rem]">
                {{ t('dashboard', undefined, currentLang) }}
              </h1>
            </div>
            <p class="text-[var(--text-secondary)] max-w-md text-sm">
              {{ getTranslatedGreeting(currentLang) }}{{ currentLang === 'zh' ? '，' : ', ' }}{{ t('dashboardDescription', undefined, currentLang) }}
            </p>
          </div>
          <ChatPanel class="shrink-0" route-key="dashboard" />
        </div>
      </header>

      <div v-if="error" class="flex items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-negative-default)]/20 bg-[var(--color-negative-light)] p-5 backdrop-blur-sm dark:border-[var(--color-negative-default)]/30 dark:bg-[var(--color-negative-default)]/10">
        <div class="flex size-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-negative-light)] dark:bg-[var(--color-negative-default)]/20">
          <AlertCircle class="size-5 text-[var(--color-negative-default)]" />
        </div>
        <div>
          <p class="text-sm font-medium text-[var(--color-negative-default)]">{{ t('errorLoading', undefined, currentLang) }}</p>
          <p class="text-xs text-[var(--color-negative-default)]/80">{{ error }}</p>
        </div>
      </div>
      <template v-else-if="isLoading">
        <div class="flex min-h-[60vh] items-center justify-center">
          <Loader2 class="size-6 animate-spin text-[var(--text-tertiary)]" />
        </div>
      </template>
      <template v-else>
        <div>
          <FocusBar
            :overdue-count="urgentCounts.overdue_tasks || 0"
            :today-count="urgentCounts.tasks_due_today || 0"
            :followups-count="urgentCounts.followups_today || 0"
            :hot-leads-count="urgentCounts.hot_leads || 0"
          />
        </div>

        <div class="rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-6 shadow-[var(--shadow-sm)] dark:bg-[var(--surface-raised)]/80 dark:backdrop-blur-sm dark:shadow-lg dark:shadow-black/10">
          <div class="mb-5 flex items-center justify-between">
            <div class="flex items-center gap-3">
              <div class="flex size-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15">
                <TrendingUp class="size-5 text-[var(--color-primary-default)]" />
              </div>
              <div>
                <h2 class="text-[var(--text-primary)] text-base font-semibold tracking-tight">{{ t('salesPipeline', undefined, currentLang) }}</h2>
                <p class="text-[var(--text-tertiary)] text-xs">{{ currencyNote }}</p>
              </div>
            </div>
          </div>
          <MiniPipeline :pipeline-data="pipelineByStage" :currency="orgCurrency" />
        </div>

        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KPICard
            :label="t('pipelineValue', undefined, currentLang)"
            :value="formatCurrency(revenueMetrics.pipeline_value || 0, orgCurrency, true)"
            :subtitle="currencyNote"
            accent-color="orange"
            :icon="DollarSign"
          />
          <KPICard
            :label="t('weightedPipeline', undefined, currentLang)"
            :value="formatCurrency(revenueMetrics.weighted_pipeline || 0, orgCurrency, true)"
            :subtitle="currencyNote"
            accent-color="violet"
            :icon="TrendingUp"
          />
          <KPICard
            :label="t('wonThisMonth', undefined, currentLang)"
            :value="formatCurrency(revenueMetrics.won_this_month || 0, orgCurrency, true)"
            :subtitle="currencyNote"
            accent-color="emerald"
            :icon="Target"
          />
          <KPICard
            :label="t('conversionRate', undefined, currentLang)"
            :value="`${revenueMetrics.conversion_rate || 0}%`"
            accent-color="amber"
            :icon="Percent"
          />
        </div>

        <div class="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div class="lg:col-span-3">
            <PipelineChart :pipeline-data="pipelineByStage" :currency="orgCurrency" />
          </div>
          <div class="lg:col-span-2">
            <HotLeadsPanel :leads="hotLeads" />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <TaskList :tasks="recentData.tasks || []" />
          <OpportunitiesTable :opportunities="recentData.opportunities || []" />
        </div>

        <div>
          <ActivityFeed :activities="recentData.activities || []" />
        </div>
      </template>
    </div>

    <AutoRefresh :interval="30000" :enabled="true" @refresh="onAutoRefresh" />
  </div>
</template>
