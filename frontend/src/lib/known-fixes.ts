/**
 * Known legacy defects fixed in the Vue migration (spec: crm-web-client
 * "已知缺陷在迁移版本中不重现"). Page implementations in task group 7 MUST
 * follow these rules. The legacy frontend is intentionally left untouched.
 *
 * 1. login/+page.svelte printed email/password/token in console (L29-30,48,72).
 *    -> Vue Login.vue: NO console output of credentials or tokens.
 * 2. org/new/+page.svelte called t() without importing it (L24,87).
 *    -> Vue OrgNew.vue: import { t } from '@/lib/i18n' before use.
 * 3. contacts/+page.svelte loaded /users/ (ADMIN-only) causing 403 for members.
 *    -> Vue Contacts.vue: use /users/get-teams-and-users/ for member lists.
 * 4. ui/sonner/sonner.svelte passed `theme={mode.current}` from mode-watcher, but
 *    the legacy app never mounts <ModeWatcher/> and never writes mode-watcher's
 *    own storage key ('mode-watcher-mode') — it drives its own 'theme' key in
 *    localStorage. mode-watcher therefore only ever followed the OS preference
 *    and completely ignored the app's theme setting. Symptom: with the app set
 *    to dark while the OS is light, the page is dark but toasts are light.
 *    -> Vue Toaster.vue: pass the theme actually in effect (resolvedTheme).
 *       Behaviour is identical whenever theme === 'system' (the default).
 * 5. hooks.server.js listed only '/login', '/logout' and '/bounce' as public
 *    routes, so '/privacy', '/terms' and the token-based '/portal/**' pages
 *    redirected to /login. The portal page's own doc comment says "Public
 *    Invoice Portal Page ... No authentication required", and the login page
 *    links to /privacy and /terms — i.e. those links were dead ends for
 *    anonymous visitors.
 *    -> Vue router/guard.ts: treats '/privacy', '/terms' and '/portal/**' as
 *       public. Behaviour for every other route is unchanged.
 * 6. Vue's Boolean prop casting: an absent `foo?: boolean` prop resolves to
 *    `false`, not `undefined`. Two components were written against the
 *    `undefined` semantics and therefore misbehaved:
 *      - Tooltip.vue checked `props.provide !== false` to decide whether to
 *        wrap the reka-ui TooltipProvider. With the default `false` the check
 *        was always false, so no Provider was mounted and every tooltip threw
 *        "Injection `Symbol(reka-ui@2.12.0:TooltipProviderContext)` not found".
 *        -> Vue Tooltip.vue: the flag is now `noProvider` (absent = false =
 *           wrap the Provider).
 *      - DialogParts.vue checked `props.showCloseButton !== false`; the legacy
 *        dialog-content.svelte defaults it to `true`, so the close button was
 *        never rendered.
 *        -> Vue DialogParts.vue: `withDefaults(..., { showCloseButton: true })`.
 * 7. Legacy leads create went through a SvelteKit server action whose server-side
 *    apiRequest() had no timeout either: with the Celery broker (Redis) down,
 *    POST /leads/ hangs 90s+ in send_email_to_assigned_user.delay(), so both
 *    stacks block. The difference: the legacy user saw an inert form button,
 *    while Vue's axios call hung silently with the drawer stuck open.
 *    -> Vue Leads.vue: create POST now has a 45s timeout, so the failure
 *       surfaces as a clear toast (and the record is usually already created
 *       server-side, so the toast tells the user to reload instead of retrying).
 * 8. portal/invoice|estimate/[token]/: a public token that does not resolve made
 *    the legacy server load throw error(404), and SvelteKit answered with its
 *    bare error fallback: the root layout is not rendered for it, so the page
 *    loaded NO stylesheet at all — Times New Roman on a transparent background
 *    with black text, i.e. a browser default dump instead of the app design.
 *    -> Vue PortalInvoice.vue / PortalEstimate.vue: the same message is rendered
 *       inside the app's own error layout (card / banner) instead of a bare
 *       browser-default page.
 * 9. The reka-ui port of DropdownMenu declared `class` as a prop, but the
 *    `part === 'group'` branch never bound it (every other branch merges
 *    props.class through cn()). Because `class` is a declared prop it never
 *    reaches $attrs, so `class="flex gap-1 px-2 py-1.5"` was silently dropped
 *    and the theme / language option rows stacked vertically instead of
 *    sitting side by side. Symptom: the user menu grew from 491px to 625px and
 *    its top edge pushed up out of the viewport.
 *    -> Vue DropdownMenu.vue: the group branch binds props.class.
 *10. The reka-ui port of DropdownMenu kept the legacy bits-ui CheckboxItem API
 *    (`checked` prop + `update:checked`), but reka-ui's DropdownMenuCheckboxItem
 *    is driven by `modelValue` + `update:modelValue`. The two never met:
 *      - `checked` is not a declared prop, so it fell through to $attrs and was
 *        rendered as a plain DOM attribute -> the check mark was never drawn;
 *      - `update:modelValue` had no listener -> clicking a column did nothing.
 *    Symptom: the "列" (columns) menu on /leads, /contacts, /accounts and the
 *    multi-select rows in the CRM drawer opened, but no column could be shown
 *    or hidden.
 *    -> Vue DropdownMenu.vue: the checkbox-item branch declares `checked`,
 *       forwards it as reka-ui's `modelValue` and re-emits reka-ui's
 *       `update:modelValue` as `update:checked`, so callers keep the legacy
 *       contract. See tests/column-visibility.spec.ts.
 *11. The comment thread was broken on every entity except leads, and the defect
 *    was server side:
 *      - ContactCommentView / AccountCommentView / CaseCommentView /
 *        TaskCommentView / OpportunityCommentView only implemented
 *        put/patch/delete — a POST answered 405, so adding a comment did
 *        nothing at all.
 *      - The detail views (POST /contacts/<id>/ etc.) built a
 *        CommentSerializer(data={"comment": ...}). CommentSerializer requires
 *        object_id and org, so is_valid() was always False and the save block
 *        was skipped: the endpoint answered 200 while no comment was written.
 *        The `save(contact_id=...)` fallback passed a field that does not
 *        exist on the model (Comment uses a generic content_type/object_id
 *        relation).
 *      - The list serializers did not expose the stored comments at all, so
 *        even a persisted comment disappeared on the next page load.
 *    -> Backend: every *CommentView implements post() (writes through the
 *       generic relation, answers {"error": false, "message": "Comment
 *       Created Successfully", "comment": {...}}), the detail views write the
 *       comment directly, and ContactSerializer / AccountSerializer /
 *       TaskSerializer / CaseSerializer expose a `comments` field built with
 *       CommentWithUserSerializer (comment + commenter profile).
 *    -> Vue: Contacts.vue / Accounts.vue / Tasks.vue pass the raw `comments`
 *       array to CommentSection; Cases.vue no longer re-maps the comments to
 *       the legacy {body, createdAt, author} shape, which CommentSection
 *       cannot read (the thread was always empty).
 *    -> Vue CommentSection.vue: the optimistic comment survives a re-sync of
 *       the server list instead of being overwritten. The opportunity prefix
 *       was also pluralised ('opportunities'), the backend route is
 *       /api/opportunities/ while the legacy entity type is "opportunity".
 *    -> Regression test: frontend-vue/tests/comment-flow.spec.ts.
 *12. The Vue scoped-style compiler turned `:global(.dark) .foo` into a GLOBAL
 *    `.dark { … }` rule. `<html class="dark">` then matched it, so the whole
 *    dark page rendered with opacity 0.02 (the screenshots came out white).
 *    10 files / 76 occurrences were affected (SelectFilter, TagFilter,
 *    SearchInput, DateRangeFilter, FilterBar, KanbanBoard, KanbanColumn,
 *    LeadCard, Privacy, Terms, Support).
 *    -> Vue: every occurrence rewritten to `:global(.dark .foo)`, which
 *       compiles to `.dark .foo` (descendant selector) instead of a global
 *       `.dark` rule. Verified in the compiled CSS output.
 *13. The legacy list pages build their query string with buildQueryParams(),
 *    which emits limit / offset / ordering (Django's OrderingFilter parameter).
 *    Three migrated pages sent `sort`+`order` instead — Django ignores those
 *    two names, so the request silently fell back to the model's default
 *    ordering instead of the requested one.
 *    -> Vue Tasks.vue / Cases.vue / Contacts.vue / Accounts.vue: emit
 *       `ordering` (with the `-` prefix for descending) exactly like the
 *       legacy helper does.
 *14. Five pages used the wrong title separator: the legacy pages
 *    (invoices, products, recurringInvoices, invoices/new, invoices/[id])
 *    write `<title>… | openCRM`, the Vue port wrote `… - openCRM`.
 *    -> Vue Invoices.vue / Products.vue / RecurringInvoices.vue /
 *       InvoiceNew.vue / InvoiceDetail.vue: use the `|` separator.
 *15. The legacy applies the `dark` class to <html> in ONE place only:
 *    AppSidebar.svelte (L74-88). Every page outside the app shell — login,
 *    terms, privacy, bounce, org — therefore stays light even when the OS
 *    asks for a dark colour scheme, even though those pages carry their own
 *    `:global(.dark)` rules (login: 11, terms: 23, privacy: 23).
 *    -> Vue: the theme is applied globally (src/lib/i18n.ts -> applyTheme(),
 *       called from initI18nAndTheme()), so the dark design of those pages is
 *       reachable. The legacy stays untouched.
 *16. The legacy invoices/[id]/+page.server.js throws error(500) when the
 *    invoice id does not exist. SvelteKit then answers with its bare error
 *    fallback: the root layout is not rendered for it, so the page loads NO
 *    stylesheet at all (Times New Roman, transparent background, black text).
 *    -> Vue InvoiceDetail.vue: the same failure is rendered inside the app's
 *       own error layout (the same treatment as the portal pages, fix #8).
 *17. The legacy bits-ui `Select.Content` always renders through
 *    `SelectPrimitive.Portal` (body). reka-ui's `SelectContent` without a
 *    portal does two things the legacy never does: while the dropdown is
 *    closed it keeps an empty <div> (its Teleport anchor) in the flow — as
 *    the last child of a `space-y-*` container that adds one gap (16px) to
 *    the column, which is why /invoices/new was 16px taller — and while the
 *    dropdown is open the panel is rendered in place instead of in the body,
 *    so it can be clipped by the card it lives in.
 *    -> Vue Select.vue: the content part is wrapped in reka-ui's
 *       `SelectPortal to="body"`, which restores the legacy behaviour.
 *18. The legacy bits-ui `Tabs.Content` keeps the inactive panel mounted and
 *    only hides it (`hidden` + data-state="inactive"). reka-ui unmounts the
 *    inactive panel by default, so the Vue version lost the elements of the
 *    hidden tab: /users dropped 25 `[data-slot]` elements (the teams tab).
 *    -> Vue Tabs.vue: the content part uses `forceMount` and binds the
 *       `hidden` attribute from the root context, so the inactive panel
 *       stays in the DOM and invisible, exactly like the legacy one.
 *19. The legacy tasks/board/[boardId]/+page.server.js throws error(500) when
 *    the board cannot be loaded, and the legacy app has no `+error.svelte` at
 *    all — SvelteKit therefore answers with its bare error fallback: the root
 *    layout is not rendered, so the page loads NO stylesheet (Times New Roman,
 *    transparent background, black text) and carries none of the app markup.
 *    -> Vue TaskBoardDetail.vue: the same failure is rendered inside the app
 *       shell as an error card (the same treatment as fix #8 / #16), and
 *       InvoiceDetail.vue (fix #16) now renders that error card instead of an
 *       empty invoice form.
 *20. normalizeError() ran every response body through `Object.entries()`. The
 *    legacy helper reads the body with `response.json().catch(() => ({}))`, so a
 *    non-JSON body (Django's HTML debug page for a 500) degraded to the plain
 *    "HTTP <status>" message there. axios instead hands the raw body over, and
 *    `Object.entries()` on a *string* expands it into one entry per character:
 *    a 116 KB HTML error page became a 1.1 million character error message,
 *    which the error card rendered at full length — the mobile page grew to
 *    1.1 million pixels high and the screenshot no longer fit into Chromium's
 *    32767 px limit.
 *    -> Vue api/index.ts: a non-object body is reported as "HTTP <status>"
 *       (like the legacy helper), and every message is truncated to 300
 *       characters.
 *21. Fix #12 rewrote the legacy's `:global(.dark) .foo` to `:global(.dark .foo)`
 *    — that is correct inside a *scoped* block, but Privacy.vue / Terms.vue /
 *    Support.vue carry a plain (non-scoped) `<style>` block, and Vue's compiler
 *    only interprets `:global()` in scoped styles. In a non-scoped block the
 *    pseudo-class is emitted verbatim, so the browser dropped the rule: 56 dark
 *    rules never applied and /privacy, /terms and /support stayed light while
 *    the rest of the app was dark (99% differing pixels).
 *    -> Vue Privacy.vue / Terms.vue / Support.vue: the selectors are written
 *       directly (`.dark .foo`), which is what the non-scoped block needs.
 *22. A comment posted in a drawer was visible only until the drawer was closed:
 *    reopening it showed the old comment list and the comment reappeared only
 *    after a full page reload. The list transform keeps a snapshot taken when
 *    the page loaded, and the reopened drawer read that stale snapshot. The
 *    contact detail endpoint (GET /api/contacts/<id>/) was also a pre-existing
 *    500 (`contact_obj.contacts_tasks` — the reverse accessor is `task_contacts`),
 *    so contacts could not re-read their own record at all.
 *    -> Backend ContactDetailView.get: uses `task_contacts`, and serializes the
 *       thread with CommentWithUserSerializer (commenter profile included).
 *    -> Vue Contacts.vue / Accounts.vue / Tasks.vue / Cases.vue /
 *       Opportunities.vue / Leads.vue: opening the drawer now re-reads the
 *       record detail and patches its `comments` into both the selected record
 *       and the list row. Works for row clicks and `?view=<id>` deep links;
 *       no page reload required.
 *    -> Regression test: frontend-vue/tests/reopen-comments.spec.ts.
 *23. Fix #22's detail refresh initially did `Object.assign(row, rawDetail)`,
 *    where rawDetail is the snake_case detail serializer. That replaced the
 *    transformed row's `contacts` / `assigned_to` / `tags` / `teams` ID arrays
 *    with nested objects, so the drawer's multiselects matched no option:
 *    an account that had 4 linked contacts showed "No contacts", and choosing
 *    one still PATCHed a malformed value. Saving itself was fine — the display
 *    and the next render were not.
 *    -> Vue Contacts.vue / Accounts.vue: the detail refresh patches ONLY
 *       `comments`, never the other transformed fields.
 *    -> Regression test: frontend-vue/tests/account-contacts.spec.ts.
 *24. Accounts.vue set `isSubmitting = true` for all six drawer actions
 *    (update / create / delete / close / reopen) but reset it only in `catch`.
 *    After any successful action the flag stayed true, so `:loading="drawerLoading
 *    || isSubmitting"` kept CrmDrawer on its loading skeleton for every later
 *    drawer — including a deep-linked `?page=2&view=<id>` click. It looked
 *    intermittent because a fresh page load cleared the flag.
 *    -> Vue Accounts.vue: every action now resets `isSubmitting` in `finally`.
 *    -> Regression test: frontend-vue/tests/drawer-loading.spec.ts.
 *25. The create drawers for estimates / products / recurring invoices /
 *    invoice templates rendered their editable fields with an empty
 *    placeholder, so only the labels were visible and no grey hint text —
 *    unlike the leads/contacts drawers, whose columns carry `placeholder`.
 *    -> Vue Estimates.vue / Products.vue / RecurringInvoices.vue /
 *       InvoiceTemplates.vue: every editable drawer column now has a
 *       `placeholder` built with `tr('addField', { field })`, matching the
 *       leads drawer. Date / select fields keep their own defaults.
 *    -> Regression test: frontend-vue/tests/create-drawer-placeholders.spec.ts.
 * 26. Contacts had no way to attach a contact to an account: the drawer only
 *    had the free-text "company" field, and the historical M2M relation
 *    (`account.contacts`) was never serialized, so legacy associations were
 *    invisible in both the list and the drawer.
 *    -> backend/contacts/serializer.py: `ContactSerializer` now exposes an
 *       `accounts` field (`[{id, name}]`) from `obj.account_contacts`, leaving
 *       the existing `account` FK untouched.
 *    -> Vue Contacts.vue: an editable Account select is placed before the
 *       company field; the company column prefers `account`, then the first
 *       M2M `accounts` entry, then the free-text `organization`. Saving writes
 *       `Contact.account` as a single FK.
 *    -> Step 2 closes the loop: a data migration backfills the FK from the
 *       historical M2M only where unambiguous (exactly one account, no FK
 *       yet), and AccountView create/put/patch syncs the FK when its M2M
 *       contact list changes (adds adopt the account, removals clear it only
 *       when the FK pointed at that account).
 *    -> Regression tests: frontend/tests/contact-account-link.spec.ts,
 *       backend/contacts/tests_contact_account_link.py.
 */
export const KNOWN_FIXES = {
  loginNoSensitiveLogs: true,
  orgNewImportsT: true,
  contactsUseTeamsAndUsersEndpoint: '/users/get-teams-and-users/',
  toasterFollowsAppTheme: true,
  publicRoutesIncludePrivacyTermsPortal: true,
  booleanPropsUseWithDefaults: true,
  leadCreateHasTimeout: 45000,
  portalErrorUsesAppLayout: true,
  dropdownMenuGroupBindsClass: true,
  dropdownMenuCheckboxItemBridgesChecked: true,
  commentThreadWritableAndReadable: ['leads', 'contacts', 'accounts', 'cases', 'tasks', 'opportunities'],
  commentSectionKeepsOptimisticComment: true,
  darkStylesAreDescendantSelectors: true,
  listPagesUseDjangoOrderingParam: true,
  titleSeparatorMatchesLegacy: '|',
  themeAppliesOutsideAppShell: true,
  invoiceDetailRendersStyledError: true,
  selectContentIsPortaledToBody: true,
  tabsKeepInactivePanelMounted: true,
  taskBoardDetailRendersStyledError: true,
  errorMessagesAreBounded: true,
  nonScopedStylesUsePlainDarkSelectors: true,
  drawerReopensWithFreshComments: true,
  contactDetailUsesTaskContacts: true,
  createDrawerPlaceholders: true,
  drawerMultiselectsKeepIdArrays: true,
  submitFlagAlwaysReset: true,
  contactAccountLinkEditableAndVisible: true,
  contactAccountFkBackfilledAndM2MSynced: true,
} as const;
