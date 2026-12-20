<script setup lang="ts">
/**
 * Support —— 旧版 `frontend/src/routes/(app)/support/+page.svelte` 的 Vue 版。
 *
 * 结构与样式逐字迁移（class、文案、i18n key 全部保持原样），只把 Svelte 语法换成 Vue：
 *   - {t('key')}            -> {{ t('key') }}
 *   - onclick={fn}          -> @click="fn"
 *   - <svelte:head><title> -> setPageMeta()
 *
 * 旧版页面没有表单或本地状态；`data` prop 未被模板使用，故 Vue 版不声明 props。
 * window.open / window.location.href 放在脚本的处理函数里，避免模板中访问全局对象。
 */
import { watchEffect } from 'vue';
import {
  Github,
  Mail,
  Bug,
  Lightbulb,
  Shield,
  Wrench,
  Heart,
  Users,
  ExternalLink,
  Sparkles,
  ArrowRight,
  Zap,
  Code2,
  MessageSquareHeart
} from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import { t } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

// <svelte:head> 等价：旧版标题随语言切换重渲染，这里用 watchEffect 保持同样的响应性。
watchEffect(() => {
  setPageMeta(`${t('support')} - openCRM`);
});

const visitGitHub = () => window.open('https://github.com/zyjwjck/openCRM/tree/main', '_blank');
const contactTeam = () => {
  window.location.href = 'mailto:ashwin@micropyramid.com';
};
const requestFeature = () =>
  window.open(
    'https://github.com/zyjwjck/openCRM/tree/main/issues/new?template=feature_request.md',
    '_blank'
  );
const reportBug = () =>
  window.open(
    'https://github.com/zyjwjck/openCRM/tree/main/issues/new?template=bug_report.md',
    '_blank'
  );
const reportPrivately = () => {
  window.location.href = 'mailto:ashwin@micropyramid.com?subject=Security%20Issue%20-%20openCRM';
};
const getCustomQuote = () => {
  window.location.href =
    'mailto:ashwin@micropyramid.com?subject=Custom%20CRM%20Development%20Inquiry';
};
</script>

<template>
  <div class="support-page">
    <!-- Hero Section with Gradient Mesh -->
    <header class="hero noise-overlay">
      <div class="hero-glow"></div>
      <div class="hero-content">
        <div class="hero-badge animate-in-up">
          <Sparkles class="h-3.5 w-3.5" />
          <span>{{ t('openSourceForeverFree') }}</span>
        </div>
        <h1 class="hero-title animate-in-up stagger-1">
          {{ t('help') }} & <span class="text-gradient">{{ t('support') }}</span>
        </h1>

      </div>
    </header>

    <!-- Mission Card - Featured -->
    <section class="content-area">
      <div class="mission-card glass-card animate-in-up stagger-3">
        <div class="mission-content">
          <div class="flex items-center gap-2 mb-2">
            <div class="mission-icon-wrap">
              <Heart class="h-5 w-5" />
            </div>
            <h2>{{ t('ourMission') }}</h2>
          </div>
          <p>
            {{ t('missionDescription', { product: 'openCRM' }) }}
          </p>
        </div>
        <div class="mission-pattern"></div>
      </div>

      <!-- Bento Grid -->
      <div class="bento-grid">
        <!-- Community Support - Large Card -->
        <article class="bento-card bento-featured hover-lift animate-in-up stagger-4">
          <div class="card-header">
            <div class="icon-box icon-github">
              <Github class="h-5 w-5" />
            </div>
            <h3>{{ t('joinTheCommunity') }}</h3>
            <div class="card-badge">{{ t('community') }}</div>
          </div>
          <p>
            {{ t('communityDescription') }}
          </p>
          <div class="card-stats">
            <div class="stat">
              <Code2 class="h-4 w-4" />
              <span>{{ t('openSource') }}</span>
            </div>
            <div class="stat">
              <Users class="h-4 w-4" />
              <span>{{ t('activeCommunity') }}</span>
            </div>
          </div>
          <Button
            class="card-action"
            @click="visitGitHub"
          >
            <Github class="h-4 w-4" />
            {{ t('visitGitHub') }}
            <ArrowRight class="h-4 w-4 ml-auto transition-transform group-hover:translate-x-1" />
          </Button>
        </article>

        <!-- Professional Support -->
        <article class="bento-card hover-lift animate-in-up stagger-5">
          <div class="card-header">
            <div class="icon-box icon-pro">
              <Zap class="h-5 w-5" />
            </div>
            <h3>{{ t('professionalSupport') }}</h3>
          </div>
          <p>
            {{ t('professionalSupportDescription') }}
          </p>
          <Button
            variant="outline"
            class="card-action-outline"
            @click="contactTeam"
          >
            <Mail class="h-4 w-4" />
            {{ t('contactTeam') }}
          </Button>
        </article>

        <!-- Feature Requests -->
        <article class="bento-card hover-lift animate-in-up stagger-5">
          <div class="card-header">
            <div class="icon-box icon-idea">
              <Lightbulb class="h-5 w-5" />
            </div>
            <h3>{{ t('featureRequests') }}</h3>
          </div>
          <p>
            {{ t('featureRequestsDescription', { product: 'openCRM' }) }}
          </p>
          <Button
            variant="outline"
            class="card-action-outline"
            @click="requestFeature"
          >
            <Lightbulb class="h-4 w-4" />
            {{ t('requestFeature') }}
            <ExternalLink class="h-3 w-3" />
          </Button>
        </article>

        <!-- Bug Reports -->
        <article class="bento-card hover-lift animate-in-up stagger-6">
          <div class="card-header">
            <div class="icon-box icon-bug">
              <Bug class="h-5 w-5" />
            </div>
            <h3>{{ t('bugReports') }}</h3>
          </div>
          <p>
            {{ t('bugReportsDescription') }}
          </p>
          <Button
            variant="outline"
            class="card-action-outline"
            @click="reportBug"
          >
            <Bug class="h-4 w-4" />
            {{ t('reportBug') }}
            <ExternalLink class="h-3 w-3" />
          </Button>
        </article>

        <!-- Security - Emphasized -->
        <article class="bento-card bento-security hover-lift animate-in-up stagger-6">
          <div class="security-glow"></div>
          <div class="card-header">
            <div class="icon-box icon-security">
              <Shield class="h-5 w-5" />
            </div>
            <h3>{{ t('securityIssues') }}</h3>
            <div class="card-badge badge-security">{{ t('critical') }}</div>
          </div>
          <p>
            <strong>{{ t('securityIsOurPriority') }}</strong> {{ t('reportVulnerabilitiesPrivately') }}
            {{ t('neverCreatePublicIssuesForSecurityConcerns') }}
          </p>
          <Button
            variant="destructive"
            class="card-action-security"
            @click="reportPrivately"
          >
            <Shield class="h-4 w-4" />
            {{ t('reportPrivately') }}
          </Button>
        </article>
      </div>

      <!-- Custom Development Banner -->
      <div class="custom-dev-banner animate-in-up stagger-6">
        <div class="banner-content">
          <div class="banner-text">
            <div class="flex items-center gap-2 mb-2">
              <div class="banner-icon">
                <Wrench class="h-5 w-5" />
              </div>
              <h3>{{ t('needCustomCrmDevelopment') }}</h3>
            </div>
            <p>
              {{ t('customDevelopmentDescription') }}
            </p>
          </div>
          <Button
            size="lg"
            class="banner-cta"
            @click="getCustomQuote"
          >
            <MessageSquareHeart class="h-4 w-4" />
            {{ t('getCustomQuote') }}
            <ArrowRight class="h-4 w-4" />
          </Button>
        </div>
        <div class="banner-pattern"></div>
      </div>

      <!-- Version -->
      <footer class="version-footer"></footer>
    </section>
  </div>
</template>

<style>
  /* ═══════════════════════════════════════════════════════════════════════════
     SUPPORT PAGE - Premium Knowledge Hub Aesthetic
     ═══════════════════════════════════════════════════════════════════════════ */

  .support-page {
    min-height: 100vh;
    background: var(--background);
  }

  /* ─────────────────────────────────────────────────────────────────────────
     HERO SECTION
     ───────────────────────────────────────────────────────────────────────── */

  .hero {
    position: relative;
    padding: 3rem 1.5rem 2.5rem;
    overflow: hidden;
    background:
      radial-gradient(ellipse 80% 50% at 50% -20%, var(--accent-primary-subtle), transparent),
      radial-gradient(ellipse 60% 40% at 80% 0%, var(--accent-secondary-subtle), transparent),
      var(--background);
  }

  .dark .hero{
    background:
      radial-gradient(ellipse 80% 50% at 50% -20%, rgba(34, 211, 238, 0.08), transparent),
      radial-gradient(ellipse 60% 40% at 80% 0%, rgba(251, 191, 36, 0.05), transparent),
      var(--background);
  }

  .hero-glow {
    position: absolute;
    top: -50%;
    left: 50%;
    transform: translateX(-50%);
    width: 600px;
    height: 400px;
    background: radial-gradient(circle, var(--accent-primary) 0%, transparent 70%);
    opacity: 0.04;
    filter: blur(60px);
    pointer-events: none;
  }

  .dark .hero-glow{
    opacity: 0.08;
  }

  .hero-content {
    position: relative;
    max-width: 680px;
    margin: 0 auto;
    text-align: center;
  }

  .hero-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.875rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--accent-primary);
    background: var(--accent-primary-subtle);
    border: 1px solid color-mix(in oklch, var(--accent-primary) 20%, transparent);
    border-radius: var(--radius-full);
    margin-bottom: 1rem;
  }

  .hero-title {
    font-family: var(--font-sans);
    font-size: clamp(2rem, 5vw, 2.75rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.1;
    color: var(--text-primary);
    margin-bottom: 0.75rem;
  }

  .hero-description {
    font-size: 1rem;
    line-height: 1.6;
    color: var(--text-secondary);
    max-width: 520px;
    margin: 0 auto;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     CONTENT AREA
     ───────────────────────────────────────────────────────────────────────── */

  .content-area {
    padding: 0 1.5rem 3rem;
    max-width: 1000px;
    margin: 0 auto;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     MISSION CARD
     ───────────────────────────────────────────────────────────────────────── */

  .mission-card {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 1.25rem;
    padding: 1.5rem;
    margin-bottom: 1.5rem;
    border-radius: var(--radius-xl);
    overflow: hidden;
    background: var(--card);
    border: 1px solid var(--border);
  }

  .mission-card::before {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, var(--accent-primary-subtle) 0%, transparent 50%);
    pointer-events: none;
  }

  .dark .mission-card::before{
    background: linear-gradient(135deg, rgba(34, 211, 238, 0.05) 0%, transparent 50%);
  }

  .mission-icon-wrap {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: var(--radius-md);
    background: linear-gradient(135deg, var(--accent-primary) 0%, color-mix(in oklch, var(--accent-primary) 80%, var(--accent-secondary)) 100%);
    color: white;
    box-shadow: 0 2px 8px -1px color-mix(in oklch, var(--accent-primary) 30%, transparent);
  }

  .dark .mission-icon-wrap{
    box-shadow: 0 4px 20px -2px color-mix(in oklch, var(--accent-primary) 40%, transparent);
  }

  .mission-content {
    position: relative;
    flex: 1;
  }

  .mission-content h2 {
    font-family: var(--font-sans);
    font-size: 1.125rem;
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 0.5rem;
  }

  .mission-content p {
    font-size: 0.9375rem;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .mission-content strong {
    color: var(--text-primary);
    font-weight: 600;
  }

  .mission-pattern {
    position: absolute;
    top: 0;
    right: 0;
    width: 200px;
    height: 100%;
    background:
      radial-gradient(circle at 100% 0%, var(--accent-secondary-subtle) 0%, transparent 50%);
    pointer-events: none;
    opacity: 0.6;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     BENTO GRID
     ───────────────────────────────────────────────────────────────────────── */

  .bento-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  @media (max-width: 680px) {
    .bento-grid {
      grid-template-columns: 1fr;
    }

    .bento-featured {
      grid-column: 1;
    }
  }

  .bento-card {
    position: relative;
    padding: 1.25rem;
    border-radius: var(--radius-lg);
    background: var(--card);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    transition: all var(--duration-normal) var(--ease-out);
  }

  .bento-card:hover {
    border-color: var(--border-strong);
  }

  .dark .bento-card:hover{
    border-color: color-mix(in oklch, var(--accent-primary) 40%, var(--border));
  }

  .bento-featured {
    grid-column: span 2;
    padding: 1.5rem;
    background: linear-gradient(145deg, var(--card) 0%, color-mix(in oklch, var(--card) 95%, var(--accent-primary)) 100%);
  }

  @media (max-width: 680px) {
    .bento-featured {
      grid-column: span 1;
    }
  }

  .bento-security {
    grid-column: span 2;
    background: color-mix(in oklch, var(--status-danger-bg) 50%, var(--card));
    border-color: color-mix(in oklch, var(--status-danger) 20%, var(--border));
  }

  .dark .bento-security{
    background: color-mix(in oklch, var(--status-danger-bg) 100%, var(--card));
  }

  .security-glow {
    position: absolute;
    top: -20px;
    right: -20px;
    width: 120px;
    height: 120px;
    background: radial-gradient(circle, var(--status-danger) 0%, transparent 70%);
    opacity: 0.06;
    filter: blur(30px);
    pointer-events: none;
  }

  @media (max-width: 680px) {
    .bento-security {
      grid-column: span 1;
    }
  }

  /* Card Header */
  .card-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.875rem;
  }

  .card-header h3 {
    flex: 1;
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .icon-box {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-md);
    transition: all var(--duration-normal) var(--ease-out);
  }

  .icon-github {
    background: var(--bg-emphasis);
    color: var(--text-primary);
  }

  .dark .icon-github{
    background: color-mix(in oklch, var(--text-primary) 15%, transparent);
  }

  .icon-pro {
    background: linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%);
    color: white;
  }

  .icon-idea {
    background: linear-gradient(135deg, var(--accent-secondary) 0%, #fcd34d 100%);
    color: #78350f;
  }

  .icon-bug {
    background: linear-gradient(135deg, #f97316 0%, #fb923c 100%);
    color: white;
  }

  .icon-security {
    background: linear-gradient(135deg, var(--status-danger) 0%, #f87171 100%);
    color: white;
  }

  .card-badge {
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    padding: 0.25rem 0.5rem;
    border-radius: var(--radius-full);
    background: var(--accent-primary-subtle);
    color: var(--accent-primary);
    margin-left: auto;
  }

  .badge-security {
    background: var(--status-danger-bg);
    color: var(--status-danger);
  }

  /* Card Content */
  .bento-card h3 {
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 0.375rem;
  }

  .bento-card p {
    font-size: 0.875rem;
    line-height: 1.55;
    color: var(--text-secondary);
    margin-bottom: 1rem;
    flex: 1;
  }

  .bento-card strong {
    color: var(--text-primary);
    font-weight: 600;
  }

  .card-stats {
    display: flex;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .stat {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--text-tertiary);
  }

  /* Card Actions */
  .bento-card card-action {
    width: 100%;
    justify-content: flex-start;
    gap: 0.5rem;
  }

  .bento-card card-action-outline {
    width: 100%;
    justify-content: flex-start;
    gap: 0.5rem;
  }

  .bento-card card-action-security {
    width: 100%;
    justify-content: flex-start;
    gap: 0.5rem;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     CUSTOM DEVELOPMENT BANNER
     ───────────────────────────────────────────────────────────────────────── */

  .custom-dev-banner {
    position: relative;
    padding: 1.5rem;
    border-radius: var(--radius-xl);
    overflow: hidden;
    background: linear-gradient(135deg,
      color-mix(in oklch, var(--accent-primary) 12%, var(--card)) 0%,
      color-mix(in oklch, var(--accent-secondary) 8%, var(--card)) 100%
    );
    border: 1px solid color-mix(in oklch, var(--accent-primary) 20%, var(--border));
  }

  .dark .custom-dev-banner{
    background: linear-gradient(135deg,
      color-mix(in oklch, var(--accent-primary) 8%, var(--card)) 0%,
      color-mix(in oklch, var(--accent-secondary) 5%, var(--card)) 100%
    );
    border-color: color-mix(in oklch, var(--accent-primary) 30%, var(--border));
  }

  .banner-content {
    position: relative;
    display: flex;
    align-items: center;
    gap: 1.25rem;
    flex-wrap: wrap;
  }

  .banner-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-md);
    background: linear-gradient(135deg, var(--accent-primary) 0%, var(--accent-secondary) 100%);
    color: white;
    flex-shrink: 0;
  }

  .dark .banner-icon{
    box-shadow: 0 4px 20px -4px color-mix(in oklch, var(--accent-primary) 50%, transparent);
  }

  .banner-text {
    flex: 1;
    min-width: 200px;
  }

  .banner-text h3 {
    font-family: var(--font-sans);
    font-size: 1.0625rem;
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 0.25rem;
  }

  .banner-text p {
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .custom-dev-banner banner-cta {
    gap: 0.5rem;
    flex-shrink: 0;
    box-shadow: 0 4px 12px -2px color-mix(in oklch, var(--accent-primary) 30%, transparent);
  }

  .dark .custom-dev-banner .banner-cta{
    box-shadow: 0 4px 20px -4px color-mix(in oklch, var(--accent-primary) 40%, transparent);
  }

  .banner-pattern {
    position: absolute;
    top: 0;
    right: 0;
    width: 300px;
    height: 100%;
    background:
      radial-gradient(circle at 100% 50%, var(--accent-secondary-subtle) 0%, transparent 50%);
    pointer-events: none;
    opacity: 0.5;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     VERSION FOOTER
     ───────────────────────────────────────────────────────────────────────── */

  .version-footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding-top: 2rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-tertiary);
  }

  .version-divider {
    opacity: 0.4;
  }
</style>
