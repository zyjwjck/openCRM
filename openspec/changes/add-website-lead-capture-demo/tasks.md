# Tasks

## 1. Lead source option and data model

- [x] 1.1 Add `("website form", "Website Form")` to `LEAD_SOURCE` in `backend/common/utils.py` and generate the Django migration for affected `choices` fields; verify with `python manage.py makemigrations --check --dry-run` showing no pending changes and existing tests passing.
- [x] 1.2 Add en/zh display labels for the new website-form source in the frontend source option lists; verify with a duplicate-key check over both i18n dictionaries and that both locales render the label.

## 2. Virtual Agent user service

- [x] 2.1 Implement `get_or_create_agent_user(org)` service that idempotently creates one dedicated `User` + `Profile` per org using a reserved email convention and unusable password, returning the `User`; verify with a Django test that two calls for the same org return the same user and create no duplicates, and different orgs get distinct users.
- [x] 2.2 Add a "Website Lead Capture" section to en/zh i18n dictionaries for demo form labels, validation messages, success/fallback/error states; verify no duplicate keys in either locale and both locales render.

## 3. Website lead capture API

- [x] 3.1 Create `POST /api/agent/website-lead/` endpoint in `backend/common/views/agent_views.py` and register it in `backend/common/urls.py` under the agent namespace; verify with a Django test that an unauthenticated request is rejected and no lead is created.
- [x] 3.2 Implement payload validation (name/phone/email/company/message) and organization resolution from the authenticated integration credential, ignoring any client-supplied org; verify with tests for missing/malformed fields and a forged-org attempt that the lead lands in the authenticated org.
- [x] 3.3 Implement the AI-first creation path: call nanobot MCP `lead_create` using the existing credential/token identity flow with a bounded timeout; verify with a test (mocked MCP) that a valid submission creates a lead with the submitted data and returns `path=ai`.
- [x] 3.4 Implement the backend fallback path: on MCP failure, create the lead via `LeadCreateSerializer` with `created_by=get_or_create_agent_user(org)` and `source='website form'`; verify with a test (MCP error) that exactly one lead is created, `created_by` is the Agent user, `source` is `website form`, and the response returns `path=fallback`.
- [x] 3.5 Add handling for the case where both MCP and backend creation fail, returning a clear error with no partial lead persisted; verify with a test asserting zero leads and an error response.

## 4. Demo route and form UI

- [x] 4.1 Add the SvelteKit demo route `frontend/src/routes/(app)/website-lead-demo/+page.svelte` with a website-inquiry-popup-style form (name/phone/email/company/message) and client-side validation; verify with `npm run check` (svelte-check) passing and manual render showing all fields.
- [x] 4.2 Wire the form submit to `POST /api/agent/website-lead/` with the integration credential, and render success (AI vs fallback), validation error, and server error states; verify manually that a valid submission shows the created lead id and that an invalid submission shows field-level errors without a request.
- [x] 4.3 Apply en/zh i18n to all demo copy and confirm the source label and success/fallback states localize correctly; verify by switching language on the demo page in both locales.

## 5. Integration verification

- [x] 5.1 Run the full backend test suite for the affected apps and confirm all new and existing tests pass; verify command output shows zero failures.
- [x] 5.2 Perform an end-to-end demo check: submit the form with MCP available and again with MCP disabled, confirm one lead is created in each case with `created_by` = virtual Agent user and `source='website form'`, and that the UI reports the correct path; verify by querying the created leads in CRM.
