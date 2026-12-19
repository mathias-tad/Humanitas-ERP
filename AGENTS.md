# Humanitas Global Engineering & Architecture Directives

> **Single source of truth for every AI assistant (Claude, Gemini, GPT, Cursor, Antigravity) and developer.** `CLAUDE.md`, `.cursorrules` and `GEMINI.md` are generated from this file — edit only `AGENTS.md` (rule 25). The product scope lives in `featureslist.md`.

## 📁 Repository Structure & Dual-Folder Separation

The workspace contains two distinct, purposefully separated folder trees:

1. **`Humanitas`** — **HR & PMS Management System ONLY**
   - Contains exclusively the Human Resource Management System (HRMS), Performance Management System (PMS), Attendance, Leave Management, Shifts & Scheduling, Payroll, Biometric Devices, Announcements, Events, Universal Chat/Messaging, and the **HR & PMS AI Intelligence Engine** (AI Assistant copilot, document generation, employee lifecycle analysis, and HR knowledge base).
   - Does **NOT** contain full ERP business modules (no Products, Inventory, Sales, Purchasing, POS, or Accounting).

2. **`Humanitas-ERP`** — **The Comprehensive ERP Platform**
   - Contains the complete enterprise ERP ecosystem: HRMS, PMS, Products & Catalog, Multi-Warehouse Inventory, Purchasing, Sales & CRM, Point of Sale (POS), Double-Entry Accounting & Financials, the **Full Enterprise AI Intelligence Suite** (cross-module business intelligence, forecasting, and ERP copilots), and Subscription Package Billing.

---

## ⚙️ Core Engineering Directives

### 1. PRIMARY WORKSPACE & DUAL-REPO SYNC DISCIPLINE
- **All primary development work is performed in `Humanitas-ERP`**.
- When changes touch HRMS, PMS, Attendance, Leave, Payroll, Scheduling, Chat/Messaging, or HR/PMS AI capabilities, those exact changes **MUST ALSO be mirrored and applied to the `Humanitas` repository**.
- ERP-exclusive modules (Products, Inventory, Purchasing, Sales, POS, Accounting, and full ERP-wide AI analytics) are **NEVER** copied or synced to `Humanitas`.

### 2. MANDATORY PARALLEL MOBILE DEVELOPMENT
- **Mobile application development in `humanitas_mobile` / `humanitas-ERP_mobile` MUST ALWAYS happen in parallel with the web version**.
- Mobile development is not an afterthought or a secondary phase. Every new feature, page, form, data grid, report, and action built on the web frontend must simultaneously have its corresponding mobile Flutter implementation.

### 3. ZERO-TRUST ACCESS CONTROL ON 100% OF ENDPOINTS & ACTIONS
- **NEVER leave any controller, route, mutation, query, or UI action button unprotected.**
- Every single backend endpoint MUST be guarded from day one with `@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)` and `@RequirePermissions('permission.name')`.
- Every UI view and action button MUST check `hasPermission('permission.name')` and `isModuleSubscribed('module_name')`.
- Never implement features with "temporary bypasses" or plan to add permissions later — always add permissions to the seeder immediately.

### 4. MANDATORY PACKAGE & SUBSCRIPTION MODULE GATING
- All modules (HRMS, PMS, Inventory, Sales, Purchasing, POS, Accounting, AI) are bound to tenant package subscriptions and tenant admin module selections.
- AI capabilities are further sub-gated by capability tier (`ai.help`, `ai.documents`, `ai.actions`, `ai.full`).
- If a tenant has not subscribed to a module or if it is disabled in their package, the backend MUST reject requests with HTTP 403 Forbidden, and the frontend MUST hide all associated routes, navigation items, and permission checkboxes.

### 5. COMPLETE ONE-PASS END-TO-END INTEGRATION (NO BACK-AND-FORTH REWORK)
- When building any module, implement the full vertical slice in a single pass:
  1. Database entities & schema migrations
  2. DTO validation & business logic services
  3. Python calculation engine integration (if math/aggregations involved)
  4. Controllers with full ModuleGuard and RBAC permissions
  5. Dynamic permission registry entries in the Access Control module
  6. Frontend responsive UI using the established Design System with data grids, forms, and permission checks
  7. Module Reporting Dashboard with charts, KPIs, and exportable reports
  8. Mobile (Flutter) implementation mirroring the web feature
  9. AI Knowledge Base registry update (document all new routes, buttons, actions, and capabilities)

### 6. DESIGN-FIRST ENTERPRISE UI/UX FIDELITY
- The Enterprise UI/UX Design System, layout shell, and navigation architecture are strictly preserved:
  - Always follow the Dynamics 365 App Launcher (9-dot switcher) & Contextual Dock navigation paradigm.
  - Every module MUST use established design tokens, layout components, data grid systems, form components, and modals.
  - Never use raw HTML or ad-hoc inline styling.
  - Colours come only from the theme tokens in `humanitas_frontend/src/index.css` (light and dark); the client's brand
    is `--primary` (Settings -> Appearance) and everything brand-coloured is derived from it there. Use the semantic
    classes (`bg-primary`, `text-primary-foreground`, `bg-card`, `text-muted-foreground`, `bg-success-surface`,
    `text-warning-foreground`, `bg-destructive`, `var(--chart-1)` for charts). Tailwind palette names (blue, gray, red...)
    are aliases of the theme kept for older pages. Never write #hex, rgb(), hsl() or oklch() values in a page:
    `scripts/check_theme_colors.py` fails on new ones.
  - Keep forms clean with consistent input validation, numeric formatting, and currency symbols.

### 7. AI KNOWLEDGE SYNCHRONIZATION
- Every time a new page, route, button, action, or feature is created or modified, the AI Knowledge Base MUST be updated with:
  - Route path and module key
  - Page purpose and user workflows
  - Available actions and button locations
  - Required permissions and tier entitlements
  - Step-by-step how-to operational instructions
- The AI module must always have complete, up-to-date knowledge of every part of the system.

### 8. PYTHON CALCULATION SERVICE DELEGATION
- **ALL heavy computational math MUST be delegated to the Python service (`calculation_service` with FastAPI/Celery):**
  - FIFO / AVCO inventory costing queues and valuations
  - Double-entry accounting ledger rollups and trial balance aggregations
  - Sales, purchase, and regional tax calculation rules
  - Complex payroll salary bands, tax brackets, and pension equations
  - Project KPI scores and performance metrics
  - AI document generation (PDF/DOCX rendering)
- Never write raw financial or inventory valuation arithmetic directly inside NestJS controllers or frontend components.

### 9. SHELL & COMMAND COMPATIBILITY
- All terminal commands and scripts MUST be 100% compatible with **Windows PowerShell**.
- Do NOT use Linux/Bash-specific builtins (like `export FOO=bar`, `touch`, or raw `rm -rf` without PowerShell syntax).

### 10. MULTI-TENANCY DATA INTEGRITY
- All tenant database queries MUST run through `DatabaseService.getTenantConnection(databaseName)` or `getTenantConnectionById(tenantId)`.
- Never use raw unsanitized SQL. Always use TypeORM parameterized queries.
- Keep all schema updates tracked and managed in `TenantMigrationService`.

### 11. PER-MODULE REPORTING DASHBOARDS
- Every module MUST include a dedicated **Reports** sub-section with relevant analytics charts, KPIs, and exportable data summaries (CSV, Excel, PDF).
- Never ship a module without its reporting dashboard.

### 12. SYSTEM HEALTH & OBSERVABILITY
- Expose microservice health endpoints and failed job queues to tenant technical admins.
- Provide 1-click retry for failed calculation service tasks.
- Log all API errors, background task failures, and connection pool issues.
- Tenant Admin must have full system logs, health indicators, and alerting capabilities.

### 13. UNIMPLEMENTED FEATURE UX (COMING SOON & BLUR)
- Any module, system, or feature displayed on the UI that is not yet fully implemented **MUST display a "Coming Soon" badge with a backdrop blur overlay**.

### 14. FEATURE COMPLETION TRACKING (featureslist.md MUST ALWAYS BE UP TO DATE)
- `featureslist.md` is the source of truth for product scope and progress.
- **Before building:** if the feature is not listed yet, add it as `- [ ]` items in the right section first, in the same commit as the work.
- **When it is implemented and its tests pass:** mark it `- [x]` in the same commit as the code. An untested feature is never marked `[x]` (rule 15).
- **Never edit the progress table by hand.** Run `python scripts/update_features_progress.py`; it rebuilds the table from the checkboxes. CI runs it with `--check` and blocks deployment when the table is out of date.
- Shared modules (HRMS, PMS, Chat & Calls, common platform services, AI/MCP) are updated in **both** `Humanitas-ERP/featureslist.md` and `Humanitas/featureslist.md`.
- **Never skip this step.** A completed feature that is not marked in `featureslist.md` is considered incomplete.

### 15. MANDATORY INDUSTRY-STANDARD TESTING & ZERO-REGRESSION POLICY (CI/CD GATED)
- **Universal Testing Mandate for ALL AI Assistants (Gemini, Claude, GPT, Antigravity) & Developers**:
  - Every single feature, endpoint, service, UI screen, or mobile capability MUST be accompanied by comprehensive tests written in the exact same implementation pass.
  - **No feature is considered complete without passing tests.** An untested feature must never be marked `[x]` in `featureslist.md`.
- **Full-Stack Test Coverage Requirements**:
  1. **Backend Unit & Integration Tests**:
     - Every service, helper, and guard must have unit tests (`*.spec.ts`) covering happy paths, edge cases, RBAC permission denies, and null/error conditions.
     - Controllers and business workflows must have E2E integration tests (`*.e2e-spec.ts` with Supertest) verifying HTTP status codes, headers (`x-tenant-id`, JWT Bearer), and response payloads.
  2. **Frontend UI & Component Tests**:
     - Web frontends must maintain typecheck integrity (`tsc -b`) and component tests.
     - Forms, data tables, and permission gates (`hasPermission`, `isModuleSubscribed`) must have test coverage.
  3. **Mobile (Flutter) Tests**:
     - Mobile screens must have widget tests (`test/*_test.dart`) verifying rendering, state management (Riverpod/Provider), and user interactions.
     - `flutter test` and `flutter analyze` must pass with 0 errors.
  4. **Python Calculation Engine Tests**:
     - Every mathematical formula (tax rates, loan amortizations, payroll brackets, inventory costing) must have Pytest unit tests.
- **Mandatory GitHub Actions Pre-Deployment Gate**:
  - All CI test suites (backend Jest tests, frontend build/test, mobile Flutter tests, Python pytest) MUST automatically execute and pass in GitHub Actions BEFORE any VPS or production deployment.
  - If ANY test fails, deployment is automatically blocked. Bypassing CI tests for deployment is strictly prohibited.
- **Zero-Regression Rule**:
  - Existing tests must never be commented out, skipped (`it.skip`), or deleted without an explicit replacement.

### 16. MANDATORY MULTI-COMPANY & MULTI-BRANCH DATA SCOPING DIRECTIVE
- **Universal Multi-Entity Mandate for ALL AI Assistants (Gemini, Claude, GPT, Antigravity) & Developers**:
  - Every single business entity, module, query, form, and report MUST strictly enforce the enterprise multi-company and multi-branch data isolation hierarchy.
- **Strict 4-Tier Organizational Hierarchy**:
  - `Tenant` (Isolated Database/Schema level) -> `Company` (Legal entity / corporate subsidiary) -> `Branch` (Operational location / site / office) -> `Department` (Functional unit).
- **Mandatory Entity Columns & Foreign Keys**:
  - Operational tables across all modules (Users, Employees, Attendance, Rosters, Shifts, Leave, Payroll, Inventory Warehouses, Sales Orders, Purchases, Accounts, POS Terminals, Projects) MUST support and store `company_id` and `branch_id`.
- **Zero-Bypass Scoping & RBAC Gating**:
  - Backend endpoints and database queries MUST filter data based on the requesting user's active company/branch context and RBAC permissions:
    - `view_all_companies` (Enterprise org-wide scope vs. locked to user's assigned primary company)
    - `view_all_branches` (Company-wide all-branch scope vs. locked to user's assigned branch)
    - `view_all_departments` (Branch-wide all-department scope vs. locked to user's assigned department)
  - Users lacking `view_all_companies` or `view_all_branches` can NEVER query, mutate, or export records belonging to another company or branch.
  - **Every table carries `company_id` and `branch_id`** (`modules/database/branch-scope-coverage.spec.ts` fails otherwise). Records a person owns take that person's company and branch (`trg_set_company_branch`); child rows (lines, members, comments, attachments) copy their parent's (`trg_inherit_company_branch`) and move with it (`trg_cascade_company_branch`); catalog and set-up rows use NULL for "shared by every company / branch". Services filter with `companyFilter` / `isVisible`, which apply the company and the branch, and new records take the switcher's branch (`defaultRecordBranch`, `assertBranchAssignable`).
- **Synchronized UI Context Switcher**:
  - Web and mobile navigation headers MUST provide a synchronized Company & Branch context selector for users with multi-entity permissions.
  - For single-company or single-branch users, the selector is automatically locked to their assigned scope with a lock indicator.
- **Reporting & Calculations Scoping**:
  - Every module reporting dashboard, export (CSV/Excel/PDF), and Python calculation service task MUST allow filtering by Company, Branch, or Consolidated Enterprise.
- **Universal Dual-Repo Sync**:
  - Company and Branch entities, schemas, controllers, frontend components, and mobile implementations must always be synced simultaneously between `Humanitas-ERP` and `Humanitas` (for HRMS/PMS core).

- **Allowed companies and branches, enforced for every module:** each user has a list of allowed companies (`user_company_access`; in each, all branches or chosen ones) and one default; `view_all_companies` / `view_all_branches` mean every one. The global `CompanyScopeInterceptor` checks every signed-in request: a company or branch outside the user's access in the query or body is refused (403), a stale switcher choice is dropped, and a limited user who picked nothing works in their default company and branch, never in all companies. Modules read the scope from `x-company-id` / `x-branch-id` (comma lists) and never from anywhere else. Admins set access in Settings -> Users -> Company access; the switcher lists only allowed companies and branches.
- **Forms:** every create form uses `CompanyBranchSelect`: it starts in the switcher's current company and branch, offers only the user's allowed ones, and is locked when there is one choice. Catalog records (products, categories, units, attributes, price lists) may be "Shared by all companies" only by users with every company; operational records always belong to one company (and branch).
- **Tests:** every module has a test that a company or branch outside the user's access is refused.
- **Module queries (no module decides access):** `modules/company-scope/request-scope.ts`. `requestScope(req)` reads the headers the interceptor normalised; `scopeWhere(scope, alias, params)` adds the company and branch filter to raw SQL (NULL = shared); `scopedIds` filters lists loaded through the ORM; `newRecordScope` puts a new set-up row (holiday, event, announcement, shift, pattern) in the one company/branch the request works in, else it is shared. Detail and action endpoints name their record with `@ScopedRecord(table)`, `@ScopedUser()` or `@ScopedRecords(table, field)`: for a limited user the interceptor answers 404 (403 for several records) when it is outside their access. Personal endpoints (my requests, my notifications) need no filter. Work shared across branches (PMS projects, tasks, teams) passes `{ people, members }` so the people who take part can still open it; `@ScopedQueryRecord` checks an id given in the query string. Within a company/branch scope, payroll totals are summed from the payslips of its people, never the tenant-wide run totals.
- **Migrations:** a CREATE TABLE may be a dollar-quoted string (`$ddl1$CREATE TABLE ... )$ddl1$`); the coverage spec matches parentheses, and every table with an inline `branch_id` is listed in a scope migration (owned, child or set-up) or has its own scope trigger.

### 17. MANDATORY ACTIVE SCOPE SWITCHING — IMMEDIATE GLOBAL DATA INVALIDATION
- **Every AI assistant and developer MUST implement the following scope-switch flow without exception**:
  1. Active company/branch is stored in `localStorage` under keys `active_company_id` and `active_branch_id`.
  2. Switching company or branch MUST immediately call `queryClient.invalidateQueries()` (global, no filter) so **all** TanStack Query caches are discarded and refetched with the new scope.
  3. A `CustomEvent('company-branch-changed')` MUST be dispatched on `window` so non-query-based page components (like OrganizationSettings) can react without needing a full page reload.
  4. `getAuthHeaders()` (exported from `AuthContext`) MUST inject `x-company-id` and `x-branch-id` headers from `localStorage` into **every** API request — both via TanStack hooks and direct `apiRequest()` calls.
  5. Every `fetcher<T>` function inside every hook (`usePayroll`, `usePMS`, `useSettings`, `useCommunication`, `useAttendance`, `useLeave`, `useOvertime`, `useScheduling`, `useUsers`, etc.) MUST spread `getAuthHeaders()` into its fetch headers.
  6. Backend controllers MUST read `x-company-id`/`x-branch-id` from request headers (plus optional query params as fallback) and pass to the service layer for parameterized WHERE filtering.
- **Scope query keys**: Query keys for scoped data MUST include the active company/branch IDs (e.g., `['users', companyId, branchId]`) so different scopes never share cache entries.
- **UI feedback**: A `toast.info(...)` notification MUST be shown to the user immediately when scope is switched.
- **Scope banner**: Pages that display scoped data MUST show an "Active Scope" banner when a company/branch filter is active, with a "Clear Scope / Show All" button.

### 18. TANSTACK QUERY GLOBAL 1-MINUTE REFRESH POLICY
- **Single source of truth**: A centralized `src/lib/queryClient.ts` MUST export the singleton `QueryClient` instance with these global defaults:
  ```ts
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,        // 1 minute
      refetchInterval: 60 * 1000,  // 1 minute
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      retry: 1,
    }
  }
  ```
- **`App.tsx` MUST import `queryClient` from `@/lib/queryClient`** — never instantiate `new QueryClient()` inline in `App.tsx`.
- **No per-query overrides below 60 seconds** are permitted unless there is an explicit real-time polling reason (e.g., payroll job status polling at 1–3 s intervals during active processing).
- **All hooks** (`useGlobalPrefetch`, `useUsers`, `useScheduling`, `useAttendance`, `useLeave`, `useOvertime`, `usePayroll`, `usePMS`, `useSettings`, `useCommunication`) MUST NOT set `staleTime` or `refetchInterval` values that override the global to be LESS frequent than 60 seconds.
- **Dashboard and Home pages** MUST NOT hardcode `refetchInterval: 30000` — the global 60-second interval applies there too.
- **Both repos** (`Humanitas-ERP` and `Humanitas`) MUST have identical `src/lib/queryClient.ts` configuration.

### 19. MANDATORY NOTIFICATION PREFERENCE CATEGORIES PER FEATURE
- **Every new feature that generates or triggers notifications MUST register its notification categories** in `NOTIFICATION_CATEGORY_PERMISSION_MAP` inside `notifications/dto/notification-preferences.dto.ts` (both repos).
- **Category registration requirements**:
  - Define a descriptive snake_case category key (e.g., `recruitment_application_received`, `approval_request_created`).
  - Set the minimum permission required to see/configure this category (or `null` for all users).
  - Add the category label to `NOTIFICATION_CATEGORY_LABELS` in `useNotifications.ts` (both frontend repos).
  - Add the category description to `NOTIFICATION_CATEGORY_DESCRIPTIONS` in `useNotifications.ts`.
  - Add the category to the appropriate group in `CATEGORY_GROUPS` (`Personal & Self-Service`, `Approvals & Management`, or `Admin & System`).
  - Add the same label/group constants to `kNotificationCategoryLabels` and `kNotificationCategoryGroups` in `notification_preference_model.dart` (both mobile repos).
- **Notification dispatch MUST respect user preferences**: Before sending any in-app, email, or push notification, call `notificationsService.getEffectiveChannel(tenantId, userId, category)` to determine if the user wants to receive it and via which channel. Never send a notification to a user who has set their preference to `none` for that category.
- **Both repos must be updated simultaneously** — notification category additions are always a dual-repo change.

### 20. MANDATORY AI KNOWLEDGE BASE SYNCHRONIZATION (WEB + MOBILE)
- **Every time a new page, route, button, action, API endpoint, or mobile screen is created or modified**, the AI Knowledge Base MUST be updated with complete information covering BOTH the web and mobile surfaces:
  - **Web**: Route path, page purpose, available actions, button locations, required permissions, and step-by-step how-to instructions.
  - **Mobile**: Flutter screen name, navigation path (e.g., bottom nav tab → feature screen), available gestures/actions, required permissions, and step-by-step mobile how-to.
- **Mobile app AI awareness**: The AI assistant MUST know about every mobile screen, its purpose, navigation path, available actions, and the permissions required. Mobile knowledge entries must be tagged with `platform: 'mobile'` or `platform: 'both'` in the knowledge base.
- **The AI must never say "I don't know about the mobile app"** — if a user asks how to do something on the mobile app, the AI responds with accurate mobile-specific instructions.
- **AI knowledge update checklist** (apply after every feature build):
  1. Register new web routes in `ai_knowledge_entries` with full action/button/permission context.
  2. Register corresponding mobile screens in `ai_knowledge_entries` with Flutter screen name and mobile navigation path.
  3. If a feature has both web and mobile surfaces, create separate knowledge entries for each (or a combined entry with platform-specific sections).
  4. Update the AI system prompt's module summary if new top-level modules are added.
  5. Verify the AI can correctly answer: "How do I [do X] on the web?" AND "How do I [do X] on the mobile app?"

### 21. MANDATORY AI STRICT DATA INTEGRITY & PERMISSION ENFORCEMENT
- **ZERO GUESSING ON DATA**: The AI MUST NEVER fabricate, estimate, or assume any factual data values. Every factual answer (employee counts, payroll figures, leave balances, attendance records, etc.) requires calling the `query_tenant_database` tool. If the query fails, the response is: *"I could not retrieve this data from the database. Please check directly in the system."*
- **ZERO FAKE ACTION CONFIRMATION**: AI success messages ("Done", "Completed", "Created") are only permitted after an action tool returns a confirmed successful result. If no tool was called, no action was performed.
- **TWO-LAYER PERMISSION CHECK** (enforced in system prompt and action service):
  - Layer 1 — AI Capability: `use_ai` / `ai_help` / `ai_documents` / `ai_actions` / `ai_full` RBAC permission required.
  - Layer 2 — Business RBAC: Even with AI capability, the user's underlying business permissions are checked before revealing data, executing actions, or generating documents.
  - Deny message (capability): *"You do not have permission to use this AI capability."*
  - Deny message (business): *"You do not have permission for this."*
  - Deny message (document scope): *"You do not have permission to generate a document containing this information."*
- **Tenant-level AI gating**: `AccessControl.tsx` MUST include AI capability permissions (`use_ai`, `ai_help`, `ai_documents`, `ai_actions`, `ai_full`) so tenant admins can grant or revoke AI features per role.

### 22. MANDATORY MODULAR INDEPENDENCE & COMPLETE ZERO-COUPLING SEPARABILITY
- **Universal Zero-Coupling Architecture Mandate for ALL AI Assistants (Gemini, Claude, GPT, Antigravity) & Developers**:
  - Every operational module (HRMS, PMS/Tasks, Products, Inventory, Purchasing, Sales, POS, Accounting) MUST be 100% architecturally decoupled and fully operable in complete isolation.
  - **Shared Foundation (Common Modules)**:
    - Common modules (Users/Accounts Directory, Organization & Multi-Branch Entities, Common Platform Settings, Announcements, Calendar/Events, Dynamic Approvals Engine & Rules, E-Signature / Digital Signatures, Universal Chat & Messaging, Role & Access Control Matrices, System Health & Audit Logs) constitute the universal platform core.
    - These common capabilities MUST be automatically injected into EVERY tenant registration and remain accessible regardless of which operational modules a tenant subscribes to.
  - **Zero Cross-Module Hard Dependencies**:
    - An operational module MUST NEVER import or hard-depend on another operational module (e.g. PMS must never fail, throw 403, or render blank if HRMS is not subscribed; HRMS must never fail if PMS is not subscribed).
    - If a tenant subscribes ONLY to PMS, the entire system boots and functions as a standalone Performance & Project Management platform with full access to common users, organization, approvals, and common settings.
    - If a tenant subscribes ONLY to HRMS, the system boots and functions as a standalone Human Resource Management system.
    - When multiple modules are subscribed, they link seamlessly through the common user and organization foundation without hardcoded cross-module imports.
  - **Dynamic Contextual Filtering**:
    - Settings (`/settings` vs `/hr/settings` vs `/pms/settings`), Approval Rule workflow triggers (`useApprovals`), Access Control permission matrices (`AccessControl.tsx`), and Dock Navigation (`ContextualModuleDock.tsx`) MUST dynamically filter their UI options so tenants only ever see configuration items relevant to their active subscribed modules.
  - **Role-Based & Module-Adaptive Dashboards**:
    - Central dashboards (`/dashboard` / `Home.tsx`) and Module Reporting dashboards (`/hrms/reports`, `/pms/reports`) MUST adapt dynamically to both the user's role (Executive, Manager, Employee) and the tenant's subscribed modules.
    - Every module MUST include a dedicated Reporting Dashboard featuring multi-format exports (CSV, Excel XML, Printable PDF Summary, and structured JSON via `ReportExportMenu`).

### 23. NEW MODULE STARTING BRIEF (READ BEFORE BUILDING ANY MODULE)
Use this brief, together with `featureslist.md` Part A/B and §28–§38, every time a module or major feature is started:

```text
Build the <MODULE> module for Humanitas-ERP as an independent, separately sellable module.
- Manifest: declare hard dependencies only; put every integration with other modules in auto-activated bridge modules (featureslist §28).
- In-context UX: register quick-create and drawer forms so any module can create/open these records without leaving its page, gated by subscription + permission (§29).
- Timeline: emit time-stamped events for every create, change, stage move and interaction (§30).
- Communications: expose call/video/SMS/WhatsApp/email actions on records through the shared communications services (§31, §32).
- AI: register tools once in the shared registry so they appear in the built-in AI, the MCP server and the REST API, within the user's permissions (§33).
- Permissions: one per action per resource — view_, create_, edit_, delete_ (+ export_, import_, approve_ … where needed), never a bundled manage_ permission (AGENTS.md rule 27).
- Deliver the full vertical slice: migrations, services, permissions, subscription gate, web + mobile UI, reports, tests, Knowledge Base entries (rules 1–22, §37 Definition of Done).
- Must work standalone, together with other modules, in SaaS and on-prem.
```

- ERP-only modules (Products, Inventory, Purchasing, Sales, CRM, POS, Accounting, Manufacturing, VoIP & Contact Center, Online Store, Delivery, Fleet) live only in `Humanitas-ERP`.
- Shared platform services (In-Context Action Framework, Activity Timeline, Chat & Calls, AI/MCP) are built once and mirrored to `Humanitas` (rule 1).

### 24. QUALITY GUARDRAILS — NEVER REINTRODUCE A FIXED ISSUE
Every item below is a past production issue. New code MUST respect all of them (details and checks in `featureslist.md` §37):
1. **Secrets** never go into git or chat; new environment variables appear in `.env*.example` files only as placeholders.
2. **Auth fails closed:** guards verify tokens cryptographically (never decode-only), reject refresh tokens as access tokens, and ship with unit tests.
3. **Admin safety:** least-privilege defaults, the last active super admin can never be removed or demoted, sessions are revoked on role/status/password change.
4. **No destructive surprises:** deletes are soft with typed confirmation and a retention window; no code path drops a database or tenant data on error.
5. **Schema:** every entity change ships with a tenant migration; startup repair may only add.
6. **Time:** containers run with `TZ=UTC`; tests run in a non-UTC zone (`test/jest-global-setup.js`); never rely on the server's local time.
7. **Money and tax:** brackets are continuous (no gaps), round once per component, totals come from rounded parts, and boundary values are tested. Payroll and HR round half-up; everything MoR receives (sales, invoices, POS, receipts) uses banker's rounding (half to even), because MoR rejects anything else with error 7012.
8. **Encryption keys** are versioned (current + previous) with re-encryption tooling; never rotate a key without it.
9. **Deploys** never run in parallel (`concurrency` group), are gated by CI, and recover from stale containers.
10. **Refactors** start with characterization (golden-master) tests.
11. **Types:** no new `any`; use the typed request (`AuthenticatedRequest`) and `errorMessage()` helpers.
12. **Mobile:** release builds never point at localhost or allow cleartext; no `BuildContext` use across async gaps; analyzer warnings may only go down.
13. **Dependencies:** Node LTS only (currently 24); fix high/critical `npm audit` findings before merging.
14. **Network:** new compose services never publish databases or admin tools on `0.0.0.0`.
15. **Tests** are never deleted, skipped or commented out without a replacement.
16. **Permissions** are granular — one per action per resource, never bundled (rule 27).
17. **UI resilience:** the app renders inside an app-level error boundary and every routed page inside a page boundary, so one failing component never blanks the screen. A provider that a hook needs is mounted in `main.tsx`, `App.tsx` or the layout that wraps the route — never in a file the app does not render; `src/test/providers-mounted.test.ts` fails the build otherwise. Context hooks fall back safely instead of throwing.
18. **Barcode scanning:** every screen that takes barcodes (Products, Sales, POS, Inventory, Purchasing) uses the shared `useBarcodeScanner` hook on the web and the camera scanner on mobile, so USB/Bluetooth scanners work without clicking a field and phones can scan with the camera. Barcode fields are marked `data-barcode-input`, and the scanner's Enter never submits a form.
19. **Keyboard shortcuts:** every module registers its main actions with the shared `useShortcuts` hook so they appear in the ? help window, and every button with a shortcut shows it on hover via `shortcutHint` (e.g. N new, / search, S scan, Ctrl/⌘+S save; POS uses F-keys). Single-key shortcuts never fire while typing in a field or during a barcode scan; the screen opened last wins.
20. **Product variants:** lines in Sales, POS, Purchasing, Inventory and the Online Store always reference a sellable product (`kind=sellable`: plain products and variants). A product with variants (`has_variants`) is never put on a line, never holds stock and is never scanned; pickers use the registered `product` entity, which already searches sellable products. Shared details (name, category, units, tax, price) are changed on the parent and flow to its variants.
21. **Long lists load as you scroll:** any list that can grow past a screenful (products, employees, attendance, leave, orders, invoices, logs, stock moves…) uses a paged API (`page`/`limit`, `meta.total`) and the shared `useInfiniteList` + `LoadMore` (web) / paged loading in the mobile list: about 40 rows first, the next page fetched before the user reaches the end, a "Showing X of Y" count and a Load more button. Search and filters run on the server. Never fetch a whole table into the browser or the app.
22. **Links survive sign-in:** opening any page while signed out (a shared link, a bookmark, an expired session) goes to `/login?next=<that page>` and returns there after sign-in; only same-site paths are accepted (`lib/returnTo.ts`). Never send a signed-in user to the dashboard when they asked for a specific page.
23. **Ctrl+K finds everything:** every page is in the router (`AppRoutes.tsx`, then `python scripts/gen_app_routes.py`) and the module menu (`MODULE_NAV_CONFIGS`), every page has an AI knowledge entry listing its buttons, and every record type is registered with `registerEntity`, so the search box finds its menus, sub-menus, buttons and records. Search shows only what the user's subscription and permissions allow.
24. **Shared platform never depends on HR:** users, roles and access control, company/branch access, sign-in, notifications, approvals, chat, calendar and settings are core modules (`@RequireModule('users')`, `'roles'`, `'settings'`… and `module="users"` on their pages), available to every subscription. Only HR-specific parts (employment and payroll details, allowances, biometrics, HR documents) are gated with `hrms`.
25. **Every permission can be granted:** permissions are listed in `modules/roles/permission-catalog.ts` with a label, a group and the subscription module ('core' for the shared platform). Access Control reads `GET /roles/permission-catalog` and shows only subscribed modules' entries, and the server refuses permissions that are not in it. `permission-catalog.spec.ts` fails when code checks a permission missing from the catalog, so add it in the same change.
26. **Pop-ups above dialogs:** pickers, selects, menus and tooltips (`z-[1100]`) open above dialogs (`z-[100]`/`z-[101]`) and drawers, and confirmations (`z-[110]`) above the dialog that opened them. `components/ui/layering.test.ts` guards it; never lower these.
27. **Mobile in the same round:** every new or changed feature ships to the mobile app (ERP: `humanitas-ERP_mobile`, HR: `humanitas_mobile`) in the same round, or the round says why it is web-only and the AI knowledge entry's mobile steps point to the web. Shared platform changes (company/branch, sign-in, users, permissions) go to both apps.
28. **Icon-only buttons explain themselves:** every button that shows only an icon has a hover tooltip saying what it does. On the web give it an `aria-label` (the shared `Button` shows it as the tooltip for the `icon`, `icon-sm` and `icon-lg` sizes), a `title`, or wrap it in a `Tooltip`; on mobile give every `IconButton` and plain `FloatingActionButton` a `tooltip:` (shown on long-press and hover). `python scripts/check_icon_buttons.py --strict` fails on any that are missing (web and mobile), and `src/test/iconButtons.test.ts` fails the web build. A button whose props are spread from its caller (`{...props}`) gets its label there.
29. **Scope SQL never mixes uuid and VARCHAR:** a few older tables keep `company_id` / `branch_id` as VARCHAR, so migrations and triggers compare scope values as text (`x.company_id::text = u.company_id::text`) and cast what they write to the column's own type (`format_type` from `pg_attribute`), never `COALESCE(x.company_id, u.company_id)`. A failing tenant migration blocks sign-in for that tenant. `modules/database/scope-sql-types.spec.ts` guards it; test a new scope migration against a VARCHAR column before shipping.
30. **Scope filters pass the id list as ONE parameter:** `companyFilter()` gives a single placeholder (`$n::uuid[]`) for all the company and branch ids, so push `f.param` whole (`params.push(f.param)`); Inventory's `scopeFilter()` already wraps it, so spread only that one. Never spread the raw id list: Postgres gets `'id'::uuid[]` (a malformed array) and the page fails for anyone with a company or branch picked. Admins with every company see no filter, so test scoped queries as a non-admin (`reports.spec.ts` does).
31. **Dates are picked in both calendars:** every date field uses the shared pickers: `DateInput` (`components/ui/date-input`, same `value`/`onChange` as `<Input type="date">`) on the web and `showAppDatePicker` (`core/widgets/dual_date_picker.dart`, same parameters as `showDatePicker`) in the apps. They open in the person's calendar (`users.calendar_preference`, set under Settings → Appearance → My calendar or Profile → My calendar) and show the other calendar's date on every day. `date-input-guard.test.ts` and `date_picker_guard_test.dart` fail on a plain date input or `showDatePicker`. *(Owner decision, 8 Dec 2026: calendars include both dates.)*
32. **On hand means storage locations:** on-hand totals, stock summaries, forecasts and reorder checks count only `usage = 'internal'` locations. Goods in a Transit location (on the road between warehouses) and in scrap locations are never on hand; stock lists may show Transit rows but never scrap. `transit.spec.ts` checks the product totals, the summary and the stock list. *(Lesson: the per-product totals and the stock summary counted scrapped goods, and would have counted goods in transit.)*

### 25. KEEPING THESE RULES AND THE FEATURE LIST CURRENT
- **The ERP /features page** (`humanitas_frontend/src/pages/FeaturesPage.tsx` in Humanitas-ERP) is updated in the same commit as every new or changed ERP feature, so the public page always shows what the product really does; filter counts are computed from the cards.
- `AGENTS.md` is the only file where rules are edited. After any change run `python scripts/sync_agent_rules.py` to regenerate `CLAUDE.md` and `.cursorrules` (and `GEMINI.md` where present). CI runs it with `--check` and blocks deployment if a copy differs.
- `AGENTS.md` is identical in `Humanitas` and `Humanitas-ERP`; change both in the same session. The workspace folder that holds both repos keeps its own copies: run `python scripts/sync_agent_rules.py --dir ..` from either repo after copying `AGENTS.md` there.
- **Every new lesson becomes a rule:** when a bug, incident or review finding reveals a new failure mode, add it to rule 24 and `featureslist.md` §37 in the same commit as the fix.
- **Every new owner decision becomes a rule:** when the owner changes how work is done (branches, deploys, tools, conventions), update `AGENTS.md` immediately.
- Progress numbers are never typed by hand (rule 14).

### 26. GIT, COMMITS & DEPLOYMENTS
- Work is pushed directly to the default branch (`Humanitas`: `master`, `Humanitas-ERP`: `main`). Every push deploys automatically after CI passes, one deploy at a time.
- Push only after the local build and the relevant tests pass. Never force-push the default branch.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `ci:`, `docs:`) and explain why. They contain **no AI-assistant names or attribution/co-author trailers**.
- Changes to shared modules are mirrored to the other repo in the same session (rule 1).

### 27. GRANULAR PERMISSIONS — ONE PERMISSION PER ACTION
- Every resource of every module gets a separate permission for each action, named `<action>_<resource>` like the existing ones:
  - **Always four CRUD permissions:** `view_<resource>`, `create_<resource>`, `edit_<resource>`, `delete_<resource>` (e.g. `view_products`, `create_products`, `edit_products`, `delete_products`).
  - **Extra actions only where the feature exists, each separate:** `export_`, `import_`, `approve_`, `assign_`, `archive_` / `restore_`, `print_`, `view_<resource>_reports`, `view_<module>_settings` / `edit_<module>_settings`.
  - **Scope variants stay separate:** `view_my_<resource>` (own records) vs `view_<resource>` (everything in the user's company/branch scope, rule 16).
- **Never introduce bundled permissions** such as `manage_<resource>` in new code. Existing `manage_*` permissions are split over time with a migration that grants the new granular permissions to every role that had the bundled one, so nobody loses access.
- **One endpoint, one permission:** each endpoint requires exactly the permission for its action (`@RequirePermissions('create_products')`). The UI shows or enables each action with the same permission, and quick-create (featureslist §29), AI actions and MCP tools (§33) check the same permission.
- **Every permission is registered everywhere it is used:** role defaults (`roles.service.ts`), the Access Control matrix (grouped module → resource → action), the AI Knowledge Base, and a deny test (403) for each action.

### 28. ETHIOPIAN MoR E-INVOICING (EIMS) — BUILD IT IN FROM THE FIRST TABLE
- **Applies to** every module that sells, bills, collects payment, or stores data an e-invoice needs: products, customers, companies and branches, sales, POS, invoicing, receipts, online store, delivery and accounting. Humanitas (HR/PMS) has no invoicing; the rule is kept so both `AGENTS.md` files stay identical.
- **Source of truth:** `docs/eims/EIMS_REFERENCE.md` in Humanitas-ERP, summarising MoR's BSP specification, master data, tax calculation guide, error list, accreditation checklist (Directive No. 1142) and cybersecurity requirements. Read it before designing any of these tables. When MoR sends a new document version, update the reference and this rule in the same commit.
- **Columns from day one:** every new table carries the MoR columns listed in the reference (§6) in its first migration, with MoR's limits (item code 15, description 100, TIN 10, VAT number 13, unit price 20,2, quantity 20,4). Code values come from the `eims_codes` table, never from free text or runtime guessing.
- **Snapshot, don't look up:** invoice lines copy item code, description, unit code, tax code, excise rate and HS code from the product at the time of sale.
- **One tax calculator** implements the MoR order exactly: excise before discount, per-line discounts, VAT only on VAT15 lines, 3% withholding display-only, B2G VAT withholding as a real deduction. MoR's worked examples are its unit tests.
- **Legal documents are immutable once registered:** corrections are credit/debit memos or a cancellation with a reason code; a receipt is issued only after MoR returns the IRN/RRN and QR; counters and previous IRN are chained per source system; documents waiting for MoR sit in an append-only outbox and are retried, never lost.
- **Seller identity** (TIN, VAT number, address) is entered only during e-invoicing onboarding and locked afterwards.
- **Secrets:** MoR credentials and private keys are encrypted at rest, never logged and never committed. `.pem`, `.key`, `.csr`, `.p12` files and MoR test data stay out of git.
- **Every MoR error code** shows a plain message and the fix from MoR's error list; validate locally first so MoR rejections are rare.
- **The WORM queue is only for MoR's own failures:** a document is sent the moment it is posted; it enters the append-only outbox if and only if MoR does not answer (network, timeout, HTTP 5xx / 408 / 429) or accepts without an IRN/RRN. A MoR refusal, a refused sign-in, settings that are not ready or a fault on our side is never queued: the posting rolls back and the user sees MoR's code and MoR's own detail with the fix (`MoR error 7014: <detail> — <fix>`). IRN, RRN and QR come only from MoR; never generate, guess or placeholder them.
- **The customer of every selling document** (sales order, invoice, POS ticket, accounting entry with a buyer) uses the shared customer field (web `components/invoicing/CustomerField.tsx`, app `CustomerRequirementsCard` + `NewCustomerSheet`): pick, create in place (`create_customers_while_selling`) and fill in what the transaction type needs (`BUYER_REQUIREMENTS`, one list on server, web and app; `edit_missing_customer_details`, empty fields only) without leaving the page. Never send the seller to Contacts to finish a sale.

### 29. THE AI ASSISTANT ACTS AS THE USER — ACTIONS AND DOCUMENTS
- **Anything the user can do, the AI can do for them:** AI actions use the app's own API with the user's sign-in (`find_app_actions` / `run_app_action`, catalog built from the controllers at start-up). Every new endpoint is an AI action automatically, so give each endpoint a precise `@RequirePermissions`, `@RequireModule`, class-validator DTO and (where it helps) an `@ApiOperation` summary. Never add raw-SQL write tools for the AI.
- **Never more than the user:** permissions, module access, company/branch scope, validation, approvals and history apply exactly as if the user clicked; history records the change as made by the AI for the user (`source = 'ai'`).
- **Changes need the user's yes:** reads run at once; every create, update or delete is held in `ai_pending_actions`, described to the user, and runs only after they confirm in their next message, exactly as shown (15-minute expiry, audit in `system_audit_logs`).
- **AI documents use only data the user may see:** document data comes from the user's own read actions, or from the policy-checked `query_tenant_database` tool (no credentials, payroll only with payroll permission). Never run AI-written SQL directly.
- **Out of reach:** sign-in, the AI's own endpoints, public pages, device and integration plumbing, file uploads and downloads (`BLOCKED_PATH_PREFIXES`).

### 30. MODULE MAP — DEPENDENCIES, HOOKS AND SLOTS (ODOO-STYLE SEPARATION)
- **One map, three copies:** `src/common/modules/module-manifest.ts` (server), `humanitas_frontend/src/lib/moduleManifest.ts` (web) and `humanitas-ERP_mobile/lib/core/modules/module_manifest.dart` (app); tests fail when they differ. Each module lists only its hard dependencies (Inventory → Products, CRM → Contacts, Invoicing → Products + Contacts, Sales → Products + Contacts + Invoicing, as Odoo's sale builds on account; POS will also build on Invoicing). Subscribing to a module brings its dependencies (the subscription guard, the web app and the app all apply the map), so a module never checks whether its base is installed.
- **Code flows down the map only:** a module imports the shared platform (`common/`, database, auth, timeline, `common/records` for the request context, company/branch scope and CSV) and the modules it depends on — never a module built on it. `module-manifest.spec.ts` fails otherwise (on the web `lib/moduleImports.test.ts`, in the app `test/core/module_imports_test.dart` check Invoicing and Inventory); Products never imports Inventory. Shared helpers that several modules need (money and date formatting, the print header and seller block) live in the platform (`lib/printFormat`, `components/print`, `core/printing`), never in one module.
- **Integration goes up through the base module's extension points:** server `ModuleHooksService` (`veto` / `notify` events such as `product.archive`, answered by `registerInventoryHooks`), web module slots (`registerSlot('product.tabs', …)` rendered with `useSlot`). The module built on top registers itself; a slot entry names its module and permission (and `requires` for a bridge between independent modules, featureslist §28), so it only appears for tenants with those modules and people with that permission.
- **A new module:** add it to the three maps, keep its code in its own folder, plug into its bases through hooks and slots, and never edit a base module to know about it (add the extension point to the base, not the feature).
