import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { createNavigationGuard } from './guard';

/**
 * Route table mirrors the legacy SvelteKit file routes under src/routes.
 * (no-layout) pages are top-level public routes; (app) pages are children of AppShell.
 * Page components are filled in during task group 7; placeholders keep the app bootable.
 */
const placeholder = () => import('@/views/Placeholder.vue');

const appChildren: RouteRecordRaw[] = [
  { path: '', name: 'dashboard', component: () => import('@/views/Dashboard.vue') },
  { path: 'leads', name: 'leads', component: () => import('@/views/Leads.vue') },
  { path: 'contacts', name: 'contacts', component: () => import('@/views/Contacts.vue') },
  { path: 'accounts', name: 'accounts', component: () => import('@/views/Accounts.vue') },
  { path: 'opportunities', name: 'opportunities', component: () => import('@/views/Opportunities.vue') },
  { path: 'cases', name: 'cases', component: () => import('@/views/Cases.vue') },
  { path: 'tasks', name: 'tasks', component: () => import('@/views/Tasks.vue') },
  { path: 'tasks/board/:boardId', name: 'task-board', component: () => import('@/views/TaskBoardDetail.vue') },
  { path: 'tasks/calendar', name: 'task-calendar', component: () => import('@/views/TaskCalendar.vue') },
  { path: 'products', name: 'products', component: () => import('@/views/Products.vue') },
  { path: 'invoices', name: 'invoices', component: () => import('@/views/Invoices.vue') },
  { path: 'invoices/new', name: 'invoice-new', component: () => import('@/views/InvoiceNew.vue') },
  { path: 'invoices/:id', name: 'invoice-detail', component: () => import('@/views/InvoiceDetail.vue') },
  { path: 'invoicesTemplates', name: 'invoice-templates', component: () => import('@/views/InvoiceTemplates.vue') },
  { path: 'recurringInvoices', name: 'recurring-invoices', component: () => import('@/views/RecurringInvoices.vue') },
  { path: 'estimates', name: 'estimates', component: () => import('@/views/Estimates.vue') },
  { path: 'commission', name: 'commission', component: () => import('@/views/Commission.vue') },
  { path: 'salesReports', name: 'sales-reports', component: () => import('@/views/SalesReports.vue') },
  { path: 'users', name: 'users', component: () => import('@/views/Users.vue') },
  { path: 'profile', name: 'profile', component: () => import('@/views/Profile.vue') },
  { path: 'settings/organization', name: 'settings-organization', component: () => import('@/views/SettingsOrganization.vue') },
  { path: 'settings/tags', name: 'settings-tags', component: () => import('@/views/SettingsTags.vue') },
  { path: 'support', name: 'support', component: () => import('@/views/Support.vue') },
  { path: 'agent', name: 'agent', component: () => import('@/views/Agent.vue') },
  { path: 'website-lead-demo', name: 'website-lead-demo', component: () => import('@/views/WebsiteLeadDemo.vue') },
];

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: () => import('@/views/Login.vue'), meta: { public: true } },
  { path: '/org', name: 'org', component: () => import('@/views/Org.vue'), meta: { authOnly: true } },
  { path: '/org/new', name: 'org-new', component: () => import('@/views/OrgNew.vue'), meta: { authOnly: true } },
  { path: '/bounce', name: 'bounce', component: () => import('@/views/Bounce.vue'), meta: { public: true } },
  { path: '/logout', name: 'logout', component: () => import('@/views/Logout.vue'), meta: { public: true } },
  { path: '/portal/invoice/:token', name: 'portal-invoice', component: () => import('@/views/PortalInvoice.vue'), meta: { public: true } },
  { path: '/portal/estimate/:token', name: 'portal-estimate', component: () => import('@/views/PortalEstimate.vue'), meta: { public: true } },
  { path: '/privacy', name: 'privacy', component: () => import('@/views/Privacy.vue'), meta: { public: true } },
  { path: '/terms', name: 'terms', component: () => import('@/views/Terms.vue'), meta: { public: true } },
  { path: '/', component: () => import('@/layouts/AppLayout.vue'), children: appChildren },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: placeholder },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

// Route protection — port of the legacy hooks.server.js behaviour.
createNavigationGuard(router);

// Dev-only component gallery: forces every UI component through the Vite
// compiler and gives the visual-regression/manual walkthrough a surface.
if (import.meta.env.DEV) {
  router.addRoute({
    path: '/_gallery',
    name: 'component-gallery',
    component: () => import('@/views/ComponentGallery.vue'),
  });
}

export default router;
