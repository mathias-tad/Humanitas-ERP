# 🌟 Humanitas Enterprise ERP — Master Feature & Capability Specification

This document provides a comprehensive, enterprise-grade feature checklist for the **Humanitas Modular Cloud ERP Platform**, designed to rival top-tier global enterprise systems like **Microsoft Dynamics 365, SAP S/4HANA, NetSuite, and Odoo**.

---

> Last updated: 2026-11-20 · Progress counts below are generated from the checkboxes in this file.


## 📊 Overall Progress

| Module | Total | ✅ Done | ⏳ Remaining | % Complete |
|--------|-------|---------|-------------|-----------|
| 0. System Architecture & Core | 81 | 80 | 1 | 99% |
| 1. Products & Catalog Management | 40 | 40 | 0 | 100% |
| 2. Inventory & Warehouse Management | 55 | 47 | 8 | 85% |
| 3. Purchasing & Vendor Management | 61 | 26 | 35 | 43% |
| 4. Enterprise Sales, Quotations & E-Invoicing | 58 | 57 | 1 | 98% |
| 4.1. World-Class Enterprise CRM & Customer Lifecycle Suite | 157 | 92 | 65 | 59% |
| 5. Point of Sale (POS) | 68 | 48 | 20 | 71% |
| 6. Double-Entry Accounting, Financials & Fixed Assets | 106 | 73 | 33 | 69% |
| 7. Decoupled Human Resource Management & Recruitment (HRMS) | 81 | 75 | 6 | 93% |
| 8. Decoupled Project Management System (PMS) | 28 | 28 | 0 | 100% |
| 9. Dynamic Approval Workflow Engine | 12 | 12 | 0 | 100% |
| 10. Webhooks & Developer API Portal | 16 | 16 | 0 | 100% |
| 11. Modern Enterprise UI / UX Architecture | 36 | 34 | 2 | 94% |
| 12. Self-Service Subscription, Billing & Landing Page | 23 | 2 | 21 | 9% |
| 13. AI Intelligence Module | 51 | 51 | 0 | 100% |
| 14. Employee Self-Service Portal | 21 | 21 | 0 | 100% |
| 15. Employee Document Vault & Letter Templates | 19 | 19 | 0 | 100% |
| 16. Onboarding & Offboarding Workflows | 22 | 22 | 0 | 100% |
| 17. Employee Grievance & Complaint System | 17 | 17 | 0 | 100% |
| 18. Benefits & Insurance Management | 17 | 17 | 0 | 100% |
| 19. Training & Learning Management (LMS) | 22 | 22 | 0 | 100% |
| 20. 360 Performance Reviews & Feedback | 27 | 27 | 0 | 100% |
| 21. Expense Management | 19 | 19 | 0 | 100% |
| 22. Employee Asset & Equipment Tracking | 19 | 19 | 0 | 100% |
| 23. Employee Pulse Surveys & Engagement | 19 | 19 | 0 | 100% |
| 24. Bulk Import/Export Engine | 13 | 13 | 0 | 100% |
| 25. Notification Engine — Email, In-App & Push | 62 | 60 | 2 | 97% |
| 26. Multi-Language (i18n) & Localization Support | 19 | 3 | 16 | 16% |
| 28. Modular Packaging, Licensing & Deployment | 23 | 1 | 22 | 4% |
| 29. In-Context Action Framework | 16 | 4 | 12 | 25% |
| 30. Universal Activity Timeline & Interaction Log | 10 | 1 | 9 | 10% |
| 31. Unified Communications — Voice & Video Calls in Chat | 20 | 11 | 9 | 55% |
| 32. VoIP, Cloud PBX & AI Contact Center | 44 | 34 | 10 | 77% |
| 33. MCP & Open AI Connectivity | 10 | 0 | 10 | 0% |
| 34. Online Store & Omnichannel Ordering | 7 | 0 | 7 | 0% |
| 35. Delivery & Last-Mile Logistics | 6 | 0 | 6 | 0% |
| 36. Fleet Management, GPS Telematics & Vehicle Rental | 81 | 31 | 50 | 38% |
| 37. Quality Guardrails & Regression Prevention | 24 | 6 | 18 | 25% |
| 38. Manufacturing (MRP), Quality & Plant Maintenance | 53 | 36 | 17 | 68% |
| 39. Ethiopian MoR E-Invoicing (EIMS) Compliance | 82 | 60 | 22 | 73% |
| 40. National ID (Fayda) Verification | 20 | 0 | 20 | 0% |
| 41. Printing & Printer Integration | 22 | 4 | 18 | 18% |
| 42. Agriculture, Livestock & Smart Farming | 61 | 0 | 61 | 0% |
| 43. IoT Hub & Device Integration | 7 | 0 | 7 | 0% |
| **TOTAL** | **1655** | **1147** | **508** | **69%** |

---

## 🧭 Part A — Product Vision (Enhanced Brief)

**Mission.** Build the most usable modular business platform for growing companies in Ethiopia, East Africa and beyond:
- every module can be bought on its own or together, as SaaS or installed on the customer's own server;
- it is AI-native, and any AI can connect to it through MCP;
- communications are built in — chat, voice and video calls, VoIP, an AI contact center — and every module can use them;
- users finish any related task without leaving the page they are on.

**Who it is for.** SMEs to enterprises, manufacturers and industrial-park plants, retail and restaurants (POS), distributors and wholesalers, phone- and call-center-driven sellers, field sales teams, logistics and fleet operators, car and construction-equipment rental companies, farms, dairies, plantations and agricultural cooperatives, multi-company groups.

**Product principles (apply to every module):**
1. **Sell à la carte, run anywhere** — one, two or many modules; multi-tenant SaaS, dedicated cloud or customer-owned on-prem from one codebase (§28).
2. **Never leave the page** — permission-aware quick-create, side drawers, smart buttons and inline actions everywhere (§29).
3. **Everything is logged** — a time-stamped timeline on every record with each interaction, recording, transcript and status change (§30).
4. **Communications are a platform service** — chat, calls, meetings, VoIP, SMS, WhatsApp and email, usable from any module (§31, §32).
5. **AI everywhere, safely** — built-in AI plus any external AI through MCP, always within the user's permissions and fully audited (§13, §33).
6. **Local first** — Ethio Telecom, Safaricom, telebirr, M-Pesa, ETB, Ethiopian tax rules, local languages and calendar, low-bandwidth and offline operation.
7. **Web + mobile parity**, and per-module reports (Directives 11–12).
8. **Quality bar** — every past issue is now an automated guardrail (§37).

**Benchmark.** The `tewosERP` folder is Odoo 19.0 Community, reviewed from source.
- **Adopted from Odoo:**
  - auto-installing bridge modules between apps;
  - quick-create, "create and edit" and "search more" inside every relation field, gated by create rights;
  - a chatter with tracked changes, activities and activity plans;
  - calls in Discuss with SFU, guests, screen share and camera toggling.
- **Where we go further:**
  - VoIP and AI as standard modules (Enterprise-only in Odoo);
  - GPS telematics, EV and fuel vehicles and hourly/daily vehicle and equipment rental in one Fleet module (Odoo Fleet has no telematics);
  - an Agriculture module for any farm type with IoT built in (§42, §43);
  - an MCP server, so customers can use any AI;
  - interaction timelines with recordings and AI transcripts;
  - local telecom and payment integrations;
  - signed on-prem module licensing.

**Use this brief when starting any new module:**

```text
Build the <MODULE> module for Humanitas-ERP as an independent, separately sellable module.
- Manifest: declare hard dependencies only; put every integration with other modules in auto-activated bridge modules (§28).
- In-context UX: register quick-create and drawer forms so any module can create/open these records without leaving its page, gated by subscription + permission (§29).
- Timeline: emit time-stamped events for every create, change, stage move and interaction (§30).
- Communications: expose call/video/SMS/WhatsApp/email actions on records through the shared communications services (§31, §32).
- AI: register tools once in the shared registry so they appear in the built-in AI, the MCP server and the REST API, within the user's permissions (§33).
- Permissions: one per action per resource — view_, create_, edit_, delete_ (+ export_, import_, approve_ … where needed), never a bundled manage_ permission (AGENTS.md rule 27).
- Deliver the full vertical slice: migrations, services, permissions, subscription gate, web + mobile UI, reports, tests, Knowledge Base entries (Directives 1–12, §37 Definition of Done).
- Must work standalone, together with other modules, in SaaS and on-prem.
```

---

## 🧱 Part B — How the Modules Fit Together

- **Base modules** (Products, Inventory, Sales, POS, CRM, VoIP, Fleet, Agriculture, …) never import each other's code or tables, except a module they declare as a dependency in the module map (Inventory → Products, CRM → Contacts; AGENTS.md rule 30). Subscribing to a module brings its dependencies.
- **Extension points**: a module built on another plugs into it through the base module's hooks (server `ModuleHooksService`, e.g. Inventory refuses to archive a product with stock) and slots (web `registerSlot`, e.g. the product form's Stock tab); the base module never imports it.
- **Bridge modules** hold the cross-module logic and switch on automatically when every module they connect is active. For example, `pos_sales` turns on with POS + Sales, and `crm_voip` with CRM + VoIP.
- **Accounting is the financial centre**: every module that creates money effects (stock valuation and adjustments, sales and purchase invoices, POS sessions, payroll, expenses, fleet costs and rentals, farm costs, manufacturing) records them as financial events; when the company also subscribes to Accounting, that module's accounting bridge (e.g. `stock_account`, `pos_account`, `fleet_account`) posts the journal entries automatically with the right accounts, analytic tags, company and branch, so all financial analysis happens in one ledger. Without Accounting the module keeps its own figures and reports; turning Accounting on later can post the history from a chosen date (§6).
- **Shared platform services** are available to every module: the timeline (§30), communications (§31–32), the quick-create/drawer framework (§29), approvals, notifications, and the AI/MCP tool registry (§33).
- **Events and contracts** connect modules asynchronously, so a module can be removed, sold alone or deployed on-prem without breaking the others (§28).

---


## 0. 🏗️ System Architecture & Core

- [x] **Role-Restricted Direct Chat & AI Triage Access Grants**:
  - [x] Admin role restrictions configured per role (`hr_manager`, `admin`, `general_manager`, `ceo`, `legal_counsel`) with custom AI triage guidance prompts.
  - [x] Employee direct chat interception modal with instant "Ask AI Assistant" triage button.
  - [x] Permission requests workflow with user-defined urgency/reason and pending state tracking.
  - [x] Requested person timed (1h, 24h, 7d, 30d) or permanent (indefinite) access grants, or decline with note.
  - [x] User self-override toggle allowing restricted users to expose themselves for direct messages from all employees.
  - [x] Proactive specific employee whitelisting with timed or permanent duration and 1-click revocation across web and mobile.
  - [x] Peer restricted user bypass: restricted users can communicate directly with each other without triage or access grant barriers.
- [x] **Multi-Tenancy Foundation**:
  - [x] Isolated per-tenant PostgreSQL database provisioning via `TenantMigrationService`.
  - [x] Tenant-scoped query routing through `DatabaseService.getTenantConnection(databaseName)`.
- [x] **Multi-Company & Multi-Branch Organization Hierarchy** (`Tenant → Company → Branch → Department`):
  - [x] `companies` and `branches` master tables with idempotent schema creation and default seeding.
  - [x] 10 CRUD REST endpoints for Companies and Branches (`GET`, `POST`, `PUT`, `DELETE`) with full RBAC guards (`view_companies`, `manage_companies`, `view_all_companies`, `view_branches`, `manage_branches`, `view_all_branches`).
  - [x] `company_id` and `branch_id` columns added to **all 40+ operational tables** (users, departments, positions, attendance, leave, payroll, PMS, shifts, schedules, devices, announcements, events, and all ERP tables).
  - [x] PL/pgSQL trigger `trg_set_company_branch` auto-inherits `company_id`/`branch_id` from the record's owning user on `BEFORE INSERT`, with fallback to default company/branch.
  - [x] Performance indexes `idx_<table>_company_id` and `idx_<table>_branch_id` on every operational table.
  - [x] **Tenant Migration**: `20261022000001_add_company_branch_to_all_operational_tables.sql` registered and auto-applied on startup.
  - [x] Every table carries `company_id` and `branch_id` (`20261122000023_branch_scope_every_table.sql`, guarded by `branch-scope-coverage.spec.ts`): owned records (CRM leads, deals, activities, chats, AI chats, audit logs) take their person's; child rows (lines, members, comments, attachments, messages, stages) copy and follow their parent's; catalog and set-up lists (products, categories, price lists, customers, pipelines, roles, settings) are shared (NULL) or limited to one branch.
  - [x] Catalog, contact and CRM lists and records filtered by the selected branch; new records go to the picked branch; branch-limited users cannot share records with all branches. Branch field on lead, deal, customer, product and price list forms.
- [x] **Company & Branch Context Switcher (Web)**:
  - [x] `CompanyBranchSwitcher` header component with dropdown switcher for users with `view_all_companies` / `view_all_branches` permissions.
  - [x] Locked badge (`Assigned Unit 🔒`) for single-entity users automatically scoped to their assigned company/branch.
  - [x] Integrated into `EnterpriseTopHeader.tsx` (Humanitas-ERP) and inline top-bar (Humanitas).
  - [x] Multi-select dropdown switcher supporting simultaneous selection of multiple companies and branches.
  - [x] Multi-scope summaries & metric aggregation across selected companies/branches on dashboards and listings.
- [x] **Company & Branch Context Switcher (Mobile — Flutter)**:
  - [x] `CompanyBranchSwitcher` widget with bottom sheets integrated into HomeScreen AppBar.
  - [x] `OrganizationRepository`, `CompanyModel`, `BranchModel`, and `organization_provider` (Riverpod).
- [x] **Organization Settings UI**:
  - [x] Full CRUD management screen (`OrganizationSettings.tsx`) with tabbed Companies and Branches panels and modal dialogs.
  - [x] `UserModal.tsx` Company and Branch select dropdowns dynamically bound to user creation/edit forms.
- [x] **Automated Tests**: 12/12 backend unit tests passing (`settings.companies.spec.ts`) + 4/4 Flutter widget tests passing + `tsc -b` = 0 errors in both repos.
- [x] **Active Scope Persistence & Cache Management**:
  - [x] Active company/branch scope persisted in `localStorage` with immediate invalidation on scope switch.
  - [x] TanStack Query global 1-minute refresh interval configured via centralized `queryClient` (staleTime/gcTime).
  - [x] `x-company-id` and `x-branch-id` scope headers automatically injected into all API calls via shared Axios interceptor.
  - [x] Immediate `queryClient.invalidateQueries()` triggered on every company/branch context switch to force fresh scoped data.

---

- [x] **Modular Independence & Zero-Coupling Architecture (Directive 22)**:
  - [x] Operational modules (HRMS, PMS/Tasks) architected with zero hard cross-module dependencies, capable of executing standalone or concurrently.
  - [x] Platform common core modules (Common Settings, Accounts, Organization, Announcements, Events, Approvals, Digital Signatures, Chat, Access Control, Logs) auto-injected into all tenant registrations via `COMMON_PLATFORM_MODULES`.
  - [x] Universal Common Settings (`/settings`) decoupled from HR-specific Settings (`/hr/settings`).
  - [x] Dynamic contextual filtering in Approval Rules workflow builder, Access Control permission matrices, and navigation docks based on subscribed modules.
- [x] **Role-Based & Module-Adaptive Dashboards & Universal Reporting**:
  - [x] Role-adaptive landing dashboard (`Home.tsx`) dynamically presenting executive KPI metrics and employee self-service cards gated by active subscriptions (`hasHR`, `hasPMS`).
  - [x] Dedicated Module Reporting Dashboards with unified `ReportExportMenu` supporting CSV, Excel XML, printable PDF summary, and structured JSON across all HR and PMS reporting sections.
- [x] **Universal Cross-Module Calendar Engine (`/calendar` & Mobile `CalendarScreen`)**:
  - [x] Tenant-wide calendar aggregator dynamically collecting events from all subscribed modules (`custom`, `announcements`, `company_events`, `holidays`, `leave`, `shifts`, `payroll`, `pms_tasks`, `milestones`, `crm_meetings`, `sales`, `purchasing`, `accounting_tax`).
  - [x] Full CRUD operations for custom organizational calendar events with multi-company & branch scoping.
  - [x] Frontend `UnifiedCalendar.tsx` with Month, Week, and Agenda views, category filtering (`All Modules`, `HR & Workforce`, `Projects & PMS`, `Commercial ERP`, `Financial & Tax`, `General & Org`), keyword search, and standard `.ics` iCal export.
  - [x] Mobile Flutter `CalendarScreen` with reactive month navigation, interactive day event inspection sheets, category filtering, and 100% test coverage.
- [x] **Enterprise WorkForce Schedule & Attendance Experience (Amazon A to Z Schedule UX)**:
  - [x] Web Schedule & Punch Hub (`/attendance/schedule` / `/attendance/my-schedule` / `MySchedule.tsx`) featuring Amazon A to Z visual calendar grid.
  - [x] Status-coded cell decorations: Punches (Solid Blue `#1D70B8`), Attention/Missed Punches (Solid Red `#DC2626`), Scheduled Shifts (Light blue with 45-degree diagonal hatch/stripes), Payday indicator dot (`•`), and Selected Day golden amber ring border (`#D97706`).
  - [x] Selected day Punch Times accordion card with vertical timeline (`In` / `Out` nodes, duration calculations, and punch edit actions).
  - [x] 0-punch empty state with clock illustration graphic with horizontal speed lines and shift details.
  - [x] "Missed a punch?" correction modal with punch type toggle (In/Out), requested time picker, justification text, and backend correction request integration.
  - [x] Mobile Flutter `SchedulingScreen` with complete WorkForce experience: `My Schedule`, `Timecard`, `Find Shifts`, and `VTO >` tabs, custom `DiagonalStripePainter`, `ClockIllustration`, and automated widget test coverage.
- [x] **Floor Supervisor & Admin Attendance Command Center & Absence Alert Engine**:
  - [x] Web Command Center (`/attendance/view` / `Attendance.tsx` Attendance tab) with Date Mode toggle (Single Day vs. Range/Pay Period with Today, Yesterday, This Week, This Month presets), Department and Branch filters.
  - [x] Floor presence quick chips (`All Records`, `On Floor / Punched In`, `Late Today`, `Absent`, `Excused`).
  - [x] Multi-row selection checkboxes with sticky batch actions bar (Bulk Mark Present, Bulk Mark Absent, Bulk Mark Excused with remarks dialog).
  - [x] Real CSV export of filtered records with timecard metrics.
  - [x] Consecutive & monthly unauthorized absence threshold alert engine with configurable notifications for Employee, Supervisor, and HR Admins (`absence_threshold_alert`).
- [x] **Universal User Position & Authority Delegation Engine ("On Behalf Of")**:
  - [x] `user_delegations` & `delegation_audit_logs` schema tables with tenant, company, branch scoping.
  - [x] REST endpoints (`POST /delegations`, `GET /delegations/my`, `GET /delegations/active`, `GET /delegations/all`, `PUT /delegations/:id/revoke`, `GET /delegations/audit`).
  - [x] Dynamic `PermissionsGuard` integration granting delegator permissions to delegatee with `req.on_behalf_of` context during active windows.
  - [x] Frontend `useDelegations` hook, persistent `DelegationBanner`, and `DelegationModal` (granting, tracking, and audit trail).
  - [x] Parallel Flutter mobile implementation (`DelegationsScreen`, `DelegationBannerWidget`, repository, providers) with 100% test pass rate.
  - [x] Universal Common Module Exemption (Directive 22): delegations registered in core platform modules.
  - [x] HRMS Subscription Bridge for Acting Assignments: position cover with custom acting titles and automatic synchronization with `acting_assignments`.
  - [x] Acting Allowance Financial Compensation: percentage of covered basic salary (e.g. 15%) or fixed monthly amount.
  - [x] Payroll Proration Engine: `getActingAllowancesForPeriod` calculating active day overlap and automatic payslip earnings items.
  - [x] Cross-Platform UI: live allowance preview in `DelegationModal`, acting badge on `DelegationBanner`, and Flutter mobile screen/banner.


- [x] **One theme for the whole web app (white-label)**:
  - [x] Every colour comes from the tokens in `humanitas_frontend/src/index.css` (light and dark); the client's brand colour (Settings -> Appearance) re-colours buttons, focus rings, notices, the dock, charts and the POS.
  - [x] Tailwind palette classes (blue, gray, red, green, amber ...) are aliases of the theme tokens, so older pages follow the brand and dark mode too.
  - [x] `scripts/check_theme_colors.py` fails on any new fixed colour value (#hex, rgb(), hsl()) in a page.
  - [ ] Replace the remaining fixed colours (charts and a few pages) with theme tokens.
  - [x] Mobile app: loads `GET /settings/theme` on start and login, converts OKLCH/#hex to Flutter `ColorScheme`, caches offline, and uses `Theme.of(context).colorScheme` across widgets.
---

## 1. 📦 Products & Catalog Management (`/products`)

- [x] **Product Master Data**:
  - [x] Standard goods, services, digital items, and composite/bundled kit items.
  - [x] Multi-level Product Categories with nested tree structures.
  - [x] Product Attributes & Dynamic Variant Matrix generator (e.g., Size, Color, Style, Material).
  - [x] SKU & Barcode management with unique constraint validation.
- [x] **QR & Barcode Automation Engine**:
  - [x] Automated cryptographic QR code generation with tamper-proof validation.
  - [x] Standard Barcode generation (Code-128, EAN-13, UPC).
  - [x] Printable QR/Barcode label templates (customizable label size, price tag, SKU, and barcode sticker printing).
  - [x] Mobile & Web camera scanner integration for rapid product lookups.
  - [x] USB and Bluetooth barcode scanners work on any Products screen without clicking a field (scan to open a product, scan to add a barcode, scan an unknown code to create the product); Sales and POS use the same hook.
- [x] **Units of Measure (UOM) Engine**:
  - [x] Multi-UOM support with defined conversion factors (e.g., 1 Box = 24 Pieces, 1 Pallet = 50 Boxes).
  - [x] Separate UOM assignment for Purchasing, Sales, and Inventory stocking.
- [x] **Multi-Tier Price Lists**:
  - [x] Retail, Wholesale, Distributor, and VIP pricing tiers.
  - [x] Customer-specific pricing rules and minimum order quantity (MOQ) breaks.
  - [x] Multi-currency price list bindings with automated exchange rate conversion.
- [x] **Media & Specifications**:
  - [x] Multi-image gallery with primary thumbnail selection.
  - [x] Downloadable technical datasheets, user manuals, and warranty documentation attachments.
- [x] **Product Reports**:
  - [x] Product catalog summary (total products, variants, categories, active vs. archived).
  - [x] Catalog gaps and margins report (no barcode, price, cost, category or picture; below cost; not e-invoice ready) with a matching product filter and CSV.
  - [x] Product Settings: automatic SKUs and in-store EAN-13 barcodes, defaults for new products, required fields.
  - [x] Price list comparison report across tiers.
  - [x] Low-stock products report (linked to Inventory module when subscribed).
  - [x] QR/Barcode generation audit log.
- [x] **Odoo-Parity & In-Context Additions**:
  - [x] Quick-create a product from POS, Sales, Purchasing, Inventory and Online Store lines (name, price, tax, UOM, barcode scan) when the user has `products.create` (§29).
  - [x] Product types: storable, consumable, service, combo (POS menus), kit/bundle (BoM-ready for future manufacturing).
  - [x] Packaging levels with their own barcodes (unit, box, pallet) and GS1 barcode nomenclature support.
  - [x] Where a product can be used: Can be sold, Can be purchased and Available in Point of Sale toggles (web + mobile); the POS terminal lists and scans only products that can be sold and are available in it, variants follow their product.
  - [x] Open a chosen product (or customer, or any registered record) from any form with the arrow next to its field: it opens in a side drawer, editable with the edit permission and read-only without it, and the field shows the new name after saving.
  - [x] Attribute values created on the fly; per-variant price extras; archive unused variants.
  - [x] Vendor price list per product (vendor, price, MOQ, lead time) used by Purchasing replenishment.
  - [x] Variant grid entry on sales/purchase lines (enter quantities per size × color in one matrix).
  - [x] Default shelf life and expiry rules feeding Inventory lots (shelf life; best-before, removal and alert days before expiry; lot numbering prefix).
  - [x] AI helpers: description and SEO text generation, auto-categorization, image background cleanup.
  - [x] Product timeline (§30): price changes, cost changes and who made them.

---

## 2. 🏭 Inventory & Warehouse Management (`/inventory`)

- [x] **Multi-Warehouse & Location Hierarchy**:
  - [x] Unlimited warehouses with hierarchical internal storage locations (Warehouse -> Zone -> Aisle -> Rack -> Bin).
  - [x] Virtual transit locations for inter-warehouse transfers: each warehouse has a Transit location (created on first use for older ones); goods there are the company's and valued, but on hand nowhere, and can be scrapped if lost.
  - [x] Scrap and adjustment staging locations: virtual Inventory adjustment (`usage = 'inventory'`) and Scrap locations per warehouse for stock adjustments, stocktakes, and opening stock; Damaged / Quarantine internal staging location (`is_staging = true`, not pickable by removal strategies, reservations, Assign lots, or replenishment, renameable in Inventory settings) with badges on web and mobile.
- [ ] **Real-Time Stock Tracking & Movements**:
  - [x] Real-time Stock Quant tracking per SKU, Warehouse, and Bin.
  - [x] Movement ledger recording Inbound, Outbound, Internal Transfer, and Scrapped quantities with timestamp & operator ID.
  - [x] Inventory dashboard (Odoo Overview): per operation what is to process, late, waiting and done today, late transfers, stock, reordering, expiring/expired/held lots, open stocktakes, scrap of 30 days and 14 days of moves; web and mobile.
  - [x] Inventory settings per company (default costing, removal strategy, negative stock, expiry alert days, low-stock alerts) and document numbering (Odoo operation types: prefix and next number, never reusing a number).
  - [x] Scrap with reasons (damaged, expired, defective, contaminated, obsolete, lost, sample, other), valued at the stock's cost into a per-warehouse scrap location; scrap every expired lot at once; undo a scrap; scrap value report by reason, product and month; web and mobile.
  - [x] Low-stock threshold alerts and automated Reorder Point (ROP) suggestions (reordering rules with min/max/multiple, forecast = on hand + incoming − outgoing, suggested min/max from the last 30 days of demand and the lead time, days of cover, products promised beyond stock suggested; automatic rules order as soon as stock goes out; web and mobile).
- [ ] **Advanced Valuation & Costing (via Python Engine)**:
  - [x] **FIFO (First-In, First-Out)** costing queue layer calculation.
  - [x] **AVCO (Weighted Average Cost)** real-time recalculation upon Goods Receipt Notes (GRN).
  - [x] Standard Costing with variance reporting against actual purchase prices: standard-cost products enter stock at their standard and the price paid differently is recorded as purchase price variance; changing the cost price revalues the stock on hand per warehouse (in storage and in transit); a Cost variances report by product (average paid, gap and a suggested standard beyond 5%), vendor and month, with revaluations and CSV export; values only with view_stock_valuation; web and mobile.
- [x] **Batch, Lot & Expiration Date Management**:
  - [x] Batch/Lot number assignment during receiving (type, paste or scan the numbers per line; new numbers created with their dates; automatic numbering per product or LOT/00001).
  - [x] Expiration date tracking with automated FEFO (First-Expired-First-Out) picking logic (expiry, best before, removal and alert dates; Assign lots on deliveries splits lines into the lots and bins to pick, by FEFO, FIFO or LIFO).
  - [x] Quarantine & recall management for expired or compromised lots (quarantine, release, reject and recall with reasons and who/when; held, recalled, rejected and expired lots can never be delivered; a recall lists the customers who got the lot and where the rest is).
- [x] **Serial Number Tracking**:
  - [x] Unique serial number logging on receipt and dispatch for high-value/warranty items (one item per serial; a serial already in stock cannot be received again; serials generated in bulk from a first number or a pasted list).
  - [x] Full cradle-to-grave serial history lookup (traceability: came from, went to, every move, where it is now; web and mobile).
- [ ] **Stocktaking & Physical Inventory Audits**:
  - [x] Cycle counting and annual physical stocktake sessions.
  - [x] Blind counts vs. system expected counts.
  - [x] Count by scanning on web and mobile (location, then product barcodes, SKUs or lot/serial numbers); products found elsewhere added; posting adjusts against what is on hand at that moment, so stock moved during the count is never adjusted twice.
  - [x] Variance discrepancy reports with multi-level approval workflows for stock adjustments: reviewers approve or send a count back with a reason and the lines to count again; from a value set in Inventory settings (gains plus losses), a second, different approver (approve_large_stocktakes) must post it; web and mobile.
- [x] **Inter-Warehouse Transfers**:
  - [x] Two steps through transit (Odoo resupply between warehouses): Mark done ships the goods into the source warehouse's Transit location and creates the Receive from transit transfer at the other warehouse, ready to do, with the same lots and packages; receiving short leaves the rest in transit; a receipt from transit cannot be cancelled; a company setting turns transit off (one-step moves) and sets after how many days goods on the road are flagged.
  - [x] In-transit tracking: In transit page and mobile screen with every shipment to receive (from, to, shipped, days on the road, late flag, lines, quantity, value) and what each Transit location holds, including what no receipt expects any more (scrap it from there).
  - [x] Transfer requisition (a warehouse asks another for stock, approved before it is shipped): stock requests WH/REQ/00001 with products, quantities, needed-by date and reason; submitted for approval; an approver who did not ask chooses the supplying warehouse and what to send of each line (seeing on hand at both warehouses) and approves, which creates the internal transfer (through transit), or rejects with a reason; the request shows to ship / on the road / received; web, and on mobile list, submit, approve and reject.
  - [x] QR scan receiving at the destination warehouse: printed delivery slips, picking lists and packing slips carry an `HTR:<id>` QR code next to the reference; scanning it or typing the reference on In transit (web and mobile) or To do (mobile) opens the arrival for line-by-line confirmation and Mark done, also for the receiving branch when another branch printed the slip; clear messages for not found, received by another branch, already received or not yet dispatched.
- [x] **Inventory Reports**:
  - [x] Real-time stock levels by warehouse, location, and product.
  - [x] Stock valuation report (FIFO layers / AVCO unit costs): each product at its own costing method (FIFO open layers, AVCO average, standard cost), by product, category or warehouse, today or at the end of any past day from the ledger, with a check listing products whose layers do not hold the stock; web and mobile.
  - [x] Stock movement history report with date-range filtering.
  - [x] Moves analysis pivot (Odoo Moves Analysis): rows and columns from product, category, warehouse, move type, direction, source, partner, day, week or month; quantity, value or number of moves; heat-shaded cells and totals.
  - [x] Stock aging: how old the stock on hand is (0–30, 31–60, 61–90, 91–180, over 180 days) from the receipts it came in on, first in first out, per product and warehouse; web and mobile.
  - [x] Batch/Lot expiration forecast report: lots still in stock that are expired or expire within the chosen days, where they are and their value; web and mobile.
  - [x] Slow-moving and dead-stock analysis: dead (nothing out in the window), slow (more days of cover than the limit) and moving, with days of cover, turnover and the value tied up; web and mobile.
  - [x] Stocktake variance and adjustment audit report: every posted count with its accuracy and value gained and lost, products off (repeat offenders) and the accuracy of each person who counted; web and mobile.
- [ ] **Odoo-Parity & In-Context Additions**:
  - [x] Routes: 1/2/3-step receipts (Input, Quality check, Store) and deliveries (Pick, Pack, Ship), each step created when the one before is done with the lots carried on, a delivery that waits for its pick, a steps bar, cancelling a chain as a whole; min/max replenishment (reordering rules); a mobile To do list for pickers.
  - [~] Make-to-order, dropship and consignment stock routes. Done: stock routes CRUD, consignment owner_id on quants (excluded from valuation/on-hand/reorder/allocation), MTO sale→receipt, dropship sale→transfer, MTO sale→RFQ (preferred vendor, adds to draft, needs-vendor notification), consignment consumption→vendor bill (one draft per owner/company/branch, reversal removes if draft or notes credit note needed). Not yet: MTO→manufacturing bridge, full dropship auto-completion.
  - [x] Putaway rules (by product, category or anything; the most specific first; a limit per location so a full bin hands over to the next rule; a tester) and removal strategies (FIFO, FEFO, LIFO per location).
  - [x] Packages and pallets: boxes, pallets, crates, bags and containers numbered PACK00001; pack loose stock, move a whole package, unpack; Put in pack and Add package on transfers, route steps keep a package whole; stock taken out without a package uses loose stock first, then packed; the stock view shows each quant's package; scan a package label on web and mobile.
  - [x] Batch and wave picking: batches of open transfers of one warehouse, type and step (BATCH/00001) and waves of the oldest ready ones (WAVE/00001); one pick list per batch added up by location, product and lot (printable); Start and Mark done for all of them, listing the transfers that could not be done and why; remove a transfer or cancel the batch (transfers freed, not cancelled); web and mobile.
  - [x] Forecast view per product: on hand, reserved, incoming, outgoing, forecast date (runs-out date, running-balance timeline of open transfers, reordering rule min/max; web page and mobile screen; receipts from transit count as incoming at the destination only).
  - [x] Mobile barcode app for receiving, picking, packing, counting and transfers (camera or rugged scanner): To do operations scan locations, products/SKUs, lots/serials (set on the line) and packages, with picked quantities saved on the server and Mark done moving what was picked (short lines are confirmed; the rest is left for a backorder); batch pick lists tick what was scanned; stock counts and packages scan as before.
  - [x] In-context stock popover on Sales order lines (per warehouse on hand & forecast, shortage warning, link to Forecast) on web and mobile.
  - [ ] In-context stock popover on POS and Online Store lines (per warehouse, forecast, alternatives — POS and Online Store not yet implemented).
  - [x] Quick stock adjustment from the product drawer, permission-gated and logged on the timeline.
  - [~] Replenishment report with one-click RFQ creation.
    - [x] Replenishment report with one-click draft receipts (buy) and internal transfers (resupply from another warehouse), grouped per supplier; downloadable reorder list CSV for tenants without Purchasing; RFQ creation comes with the Purchasing bridge module.
  - [ ] Scales and RFID readers through a local device bridge (IoT).

---

## 3. 🛒 Purchasing & Vendor Management (`/purchasing`)

- [~] **Vendor Directory & Portal**:
  - [ ] Vendor profiles, tax registration numbers, payment terms, contact directories, and bank accounts.
  - [x] Vendor price lists (Odoo supplierinfo): price per vendor from a minimum quantity, vendor product code and name, lead time, validity dates and priority; requests for quotation are priced from them, else from the product cost (web; vendor marked automatically).
  - [x] Vendor directory with performance scorecards: on-time delivery, price competitiveness, quality (return rate) and responsiveness scores per vendor and period; vendor list page with search and CSV export, detail page with score breakdown and order/return history (web + mobile).
- [~] **Purchase Requisitions (PR)**:
  - [x] Internal employee/department purchase requests with line items (product, quantity, estimated price, notes), priority (low/normal/urgent), department, date needed.
  - [ ] Budget verification against department allocations.
  - [x] Multi-level approval hierarchy via the Dynamic Approvals Engine (`purchase_requisition` workflow type): submit → approve/reject → convert to PO. Web list + detail pages, mobile screen, CSV export.
- [ ] **Request for Quotation (RFQ)**:
  - [ ] Send RFQs to multiple vendors simultaneously via email.
  - [x] Side-by-side vendor quotation comparison matrix for bid selection (Compare on alternative requests; best price per product, cheapest and earliest offer, Choose).
- [ ] **Purchase Orders (PO)**:
  - [ ] 1-Click generation from approved PRs or winning RFQs.
  - [ ] Multi-currency POs with fixed exchange rates.
  - [x] Purchase order / request PDF (A4, Amharic and English) and lifecycle `Draft` -> `Sent` -> (`To approve`) -> `Confirmed` -> `Received` -> `Locked`, on web and mobile.
  - [x] `Billed` status from vendor bills: Waiting bills / Fully billed, billed quantity per line, billed and still-to-pay amounts on the order (web + mobile); an order with posted bills cannot be cancelled.
  - [x] Order approval from an amount (Purchasing Settings) with a To approve queue; Ethiopian VAT / turnover tax per line; payment terms from the vendor.
- [ ] **Goods Receipt Notes (GRN)**:
  - [ ] Warehouse receipt recording with barcode/QR verification.
  - [x] Partial receipt support with back-order tracking (receipt made on confirmation through the Purchasing-Inventory bridge, received quantities on the order).
  - [ ] Quality inspection check before stock is moved to available inventory.
- [ ] **Vendor Bills & Automated 3-Way Matching**:
  - [x] **3-Way Matching Engine**: Validates quantities and prices across `PO` == `GRN` == `Vendor Bill`. Create bill on a confirmed order bills goods as received (as ordered without Inventory) and services as ordered; posting checks each line's price against the order and its quantity against what arrived and other bills; a bill that differs is posted only when the differences are accepted (listed on the bill, Differences tab).
  - [x] Vendor bills in Invoicing (web + mobile): bill reference (never twice per vendor), VAT or turnover tax per line, tax withheld, BILL numbering, payments to vendors (BPAY) by transfer, cheque, CPO or mobile money, payable and overdue totals, CSV export.
  - [ ] Price variance tolerance flags and invoice approval workflows.
- [~] **Landed Cost Distribution**:
  - [x] Add shipping freight, customs duties, insurance and other costs to purchase receipts (landed cost document with cost lines and linked receipts).
  - [~] Pro-rata landed cost allocation by item value, weight, volume, quantity or equal split to update real inventory cost. Done: the allocation and the new costs (web and mobile). Not yet: the landed cost in the ledger (inventory and stock accounts) under perpetual valuation.
- [ ] **Import Purchases (foreign vendors)**:
  - [ ] Local or import purchase per order: foreign vendor, order currency (USD, EUR, CNY …) with the rate used, Incoterms (EXW, FOB, CFR, CIF, DAP), port of loading, port of discharge (Djibouti, Berbera) and final destination (Modjo, Kality, Semera dry port or the warehouse).
  - [ ] Proforma invoice from the vendor (number, date, validity, file) on the order, used for the forex request and the LC.
  - [ ] Forex and payment: NBE/bank forex request and approval tracking, letter of credit (bank, LC number, amount, margin deposit, expiry, amendments), CAD or TT advance payments, bank charges; exchange rate at LC opening, payment and customs; realised exchange gain or loss to Accounting.
  - [ ] Import documents with a checklist per order: import permit, commercial invoice, packing list, bill of lading or airway bill, certificate of origin, marine insurance certificate, and EFDA or standards (IES) certificates where the product needs them; files, numbers and expiry dates.
  - [ ] Shipments per order (partial shipments): containers, vessel or flight, ETA, milestones (ordered, shipped, arrived at port, in transit, at dry port, customs cleared, received) with late alerts; goods in transit valued until received.
  - [ ] Customs clearance: declaration number (ECC electronic single window), clearing agent, HS code per product, customs duty, excise, import VAT 15%, surtax, withholding on imports and port, scanning and storage fees; duty payments recorded, import VAT kept as input VAT.
  - [ ] Landed cost from the import: freight (sea, Djibouti–Addis rail or truck), insurance, LC and bank charges, duties (not recoverable VAT), clearing and transit fees, demurrage and detention, spread over the received items by value, weight, volume or quantity into the product cost; landed cost per unit on the receipt.
  - [ ] Receipt from the dry port into the warehouse with shortage and damage recording and insurance claims.
  - [ ] Vendor bill in the order currency matched to the order and receipts, settled against the LC or advance payments.
  - [ ] Reports: import pipeline by stage, forex and LC status, duties paid per period, landed cost analysis per product and shipment, import versus local purchase cost.
  - [ ] Mobile: shipment milestones and photos of documents and containers from the port or dry port.
- [x] **Debit Notes & Purchase Returns**:
  - [x] Vendor credit notes and debit notes from a posted vendor bill, on web and mobile. A posted credit note settles what is still open on its bill (later payments keep it), is booked the other way round in the ledger, and cancelling it opens the bill again; a bill with posted credit notes is not cancelled.
  - [x] Purchase returns list page (web + mobile) showing `return_out` inventory transfers, with state filters, search, and export.
  - [x] Full purchase return workflow with reasons, the vendor's check and a credit note: draft -> approved -> sent to the vendor (a return transfer out of the order's warehouse, through the Purchasing-Inventory bridge; validating it takes the goods out of stock and lowers the order's received quantities) -> checked by the vendor (accepted and refused quantities, optional by reason) -> done (a draft credit note from the order's posted bill, made by the vendor-bills service with its taxes, numbering and link to the bill, for what the vendor accepted). Eight seeded return reasons; web + mobile; the return transfers list stays at Purchasing -> Return transfers.
- [~] **Purchasing Reports**:
  - [x] Purchase order status summary: total orders, status breakdown (draft/sent/confirmed/done/cancelled), total spent, average order value, active vendor count; date-range filter, scoped to company/branch.
  - [x] Vendor spend analysis: top 10 vendors by spend, top 10 products by value, monthly spending trend (12 months), with CSV export (order details, vendor summary, product summary).
  - [ ] 3-Way matching discrepancy report.
  - [x] Vendor performance scorecard report: on-time delivery, price competitiveness, quality (return rate), responsiveness — per vendor per period, integrated into the vendor directory.
  - [x] Outstanding PO and back-order tracking: list of open purchase orders with days overdue, vendor and amount filters.
- [ ] **Odoo-Parity & In-Context Additions**:
  - [x] RFQs from replenishment rules: select the products to buy on the Replenishment page and get one request per preferred vendor.
  - [x] RFQs from make-to-order sales: confirming an MTO sale auto-creates an RFQ to the route's vendor, else the product's preferred vendor (or adds a line to an existing draft for the same vendor/company/branch); linked to the sale line and the MTO receipt; cancelling the sale cancels draft RFQ lines; idempotent (unique index); products with no vendor trigger a notification.
  - [x] Consignment → vendor bill: consuming consignment stock auto-creates/extends a draft vendor bill per owner/company/branch at the consignment cost, taxed like other purchases from that vendor (VAT when VAT-registered, else TOT); never bills the same consumption twice; reversal removes the line if the bill is draft, notes a credit note if posted; "Consignment To Bill" page lists unbilled consumptions (web + mobile).
  - [x] Alternative RFQs and comparison (web + mobile): Create alternative copies the products to another vendor's request, Compare shows price after discount, subtotal and date per product with the best price, missing products, the cheapest complete and earliest offer marked; Choose confirms one and cancels the others with the reason; Unlink.
  - [x] Purchase agreements: blanket orders (long-term vendor agreements with agreed prices, drawn down via POs) and calls for tender (invitations to vendors to bid); lifecycle draft → confirmed → closed/cancel, product lines with agreed and ordered quantities, auto-numbering (PA/YYYY/NNNNN), create PO from agreement; web + mobile.
  - [ ] Vendor portal: vendors confirm POs, update delivery dates and upload invoices.
  - [ ] AI bill capture: OCR of vendor bills into draft bills matched to PO and receipt.
  - [x] Quick-create vendor and product from a PO line (§29).
  - [ ] Vendor call/email from the PO (§32).
  - [ ] Automatic reminders to vendors before expected receipt dates; late-delivery alerts.

---

## 4. 💼 Enterprise Sales, Quotations & E-Invoicing (`/sales`)

- [x] **Sales Quotations & Interactive CPQ**:
  - [x] Quotations and sales orders in one record (S00001…): the customer's price list with quantity breaks and dates, per-line discounts (change_sales_prices), sections and notes, expiry from Sales Settings, delivery date, salesperson, PO reference, payment terms; mark as sent, duplicate, history (web + mobile).
  - [x] Customer quote acceptance web portal with client digital signature.
  - [x] One-click Confirm turns a quotation into a sales order; with Inventory the delivery is created at once (Pick -> Pack -> Ship routes too) through the Sales-Inventory bridge.
  - [x] Optional item upsells, accessories add-ons, and bundle packages within quotes: optional products under the lines, priced on the customer's price list (typed prices and discounts with change_sales_prices), printed under the total and left out of it, deliveries and invoices; Add to order moves one into the lines (web and mobile); copied with Duplicate; bundles as quotation templates that fill products, sections, notes and optional products at once.
- [x] **Sales Orders (SO) Lifecycle**:
  - [x] Automated real-time stock reservation upon SO confirmation with warehouse allocation: the delivery goes out of the warehouse that can send the most from free stock (the order's branch first on a tie) and holds that stock at once (first-expiring first, staging and lots on hold skipped); the order shows Reserved and Free per product; Check availability / Unreserve on the transfer (web and mobile); holds move to the Pick step and are released when the goods move or the transfer is cancelled.
  - [x] Credit limit check at confirmation: open confirmed orders plus this one against the customer's limit; Sales Settings says warn, block or off; override_sales_credit_limit confirms anyway.
  - [x] Overdue invoice check preventing dispatch: Sales Settings off / warn / block with grace days; the order shows the customer's overdue invoices; with block the delivery (or its Ship step) cannot be marked done until they are paid, unless the person may override_overdue_dispatch (noted on the order).
  - [x] Complete order state machine (`Quotation` -> `Sales Order` -> `Picking` -> `Packed` -> `Shipped` -> `Invoiced` -> `Paid`): a progress bar on the order from its delivery steps, delivered quantities, invoices and payments (steps an order skips are left out); mobile shows the same progress.
  - [x] Partial deliveries: delivered quantities flow back to the order lines, a backorder delivery is created for the rest, returns lower the delivered quantity; an order whose goods left cannot be cancelled, cancelling cancels its open deliveries.
- [x] **Delivery Orders (DO) & Logistics Dispatch**:
  - [x] Warehouse picking list and automated packing slip generation with weight/dimension calculations: each line shows its weight (from the product's packaging levels) and how it breaks into whole packages ("1 × Pallet of 480 + 2 × Case of 12 + 3 units"); the picking list, packing slip pages and delivery slip carry the total weight, volume and package count ("at least … kg" when some products have no weight); web and mobile PDF.
  - [x] QR code scan dispatch verification ensuring 100% packing accuracy: with Scan every item before deliveries leave (Inventory Settings) the Pack step, or the delivery itself when the warehouse does not pack, can be marked done only after every line was scanned in full; the message lists what is missing.
  - [x] Proof of Delivery (POD) capture with recipient mobile signature and photo attachment: on the phone the driver writes who received the goods (and phone, notes), the recipient signs on the screen and up to three photos are taken; the delivery shows the proof on the web (signature, photos, who took it, when, place when sent). GPS from the phone and OTP confirmation are next with Fleet (§36).
  - [x] Carrier integration (DHL, FedEx, UPS, local courier tracking).
- [x] **Sales Invoicing & Automated Tax Calculations**:
  - [x] Create invoice from a confirmed sales order: ordered or delivered quantities (invoicing policy in Sales Settings, changeable per order; services bill what was ordered), at the order's prices, discounts and MoR snapshot; drafts count so nothing is billed twice; the order shows Nothing to invoice / To invoice / Fully invoiced, what is invoiced, paid and due, and an Orders to invoice list (web + mobile).
  - [x] Customer invoices (INV/2026/00001 per company and year): drafts with the buyer snapshotted as MoR wants it (legal name, TIN, VAT number, region code, city, sub-city, wereda, phone, email), payment terms, due date, MoR payment mode and term; Post fixes the number and figures; Reset to draft only before MoR registration and without payments; only never-posted drafts can be deleted; lists with To pay, Overdue, Drafts and Credit notes, receivable and overdue totals, search, CSV (web + mobile).
  - [x] Automated invoice generation upon shipment: Sales Settings choose off, a draft invoice or a posted invoice when an order's delivery is done; it follows the invoicing policy, never makes a second invoice while a draft waits, and if posting fails (e.g. e-invoicing) the draft stays and the order notes why.
  - [x] MoR tax calculator in the Python calculation service: excise before discount, per-line discounts, VAT 15% on VAT15 lines, TOT2/TOT10 turnover tax, B2G half-VAT withholding, 3% income withholding shown; banker's rounding (MoR error 7012), line taxes add up to the document VAT; MoR's worked example is a unit test. Lines snapshot the product's MoR invoice fields.
  - [x] Line discounts typed as a percent or as a fixed amount (Invoicing Settings): a fixed amount is kept as typed and taxed after it, the percent it comes to is shown; more than the line is refused; credited units take their share of it.
  - [x] Other regions' tax rules (GST, state tax, compound taxes).
  - [x] Recurring Invoicing engine with flexible billing schedules (weekly, monthly, quarterly, semi-annual, annual, every N months) for subscription contracts: subscription plans with recurrence, billing mode (advance/arrears), minimum term, auto-renewal and invoice mode; subscriptions (SUB/YYYY/NNNNN per company and year) with draft→active→paused/to_renew→closed lifecycle; daily cron invoice generation through Invoicing (MoR fields snapshotted, never twice for the same period, prorated first/last period, failures noted and retried); upsell/downsell with prorated MRR movements; pause/resume; renewal N days before end; MRR/ARR dashboard (new, expansion, contraction, churn per month); web list+form+settings and mobile list+detail with generate invoice/pause/resume/close (with tests).
  - [x] Multi-currency billing with live exchange rate conversion and FX gain/loss tracking.
- [x] **Regulatory E-Invoicing & Fiscalization Compliance** *(Ethiopia / MoR EIMS — see §39 for the full implementation; ZATCA, PEPPOL, Factur-X and CFDI are not applicable to Ethiopia)*:
  - [x] Cryptographic hash generation and QR code fiscalization: IRN registration with signed QR codes, invoice counter chains and WORM outbox — implemented in §39.
  - [x] Tamper-proof digital invoice signature and immutable registered documents with cancellation by reason code — implemented in §39.
  - [x] Automated background transmission to MoR with retry queues, offline resilience and local pre-validation — implemented in §39.
- [x] **Credit Notes, Customer Returns & Refunds**:
  - [x] Return Merchandise Authorization (RMA/2026/00001 per company and year) workflow with inspection, restock, scrap (via ScrapService), or replacement delivery routing, return window and optional approval in Sales Settings, and Inventory `return_in` transfer on approval (web + mobile).
  - [x] Credit notes (RINV/2026/00001) from a posted invoice: all or part of each line, never more than was invoiced less earlier credit notes, with the reason MoR prints; posting takes it off what the customer owes (Reversed when it covers the whole invoice); what is left is refunded; an invoiced order cannot be cancelled before its invoices are credited.
  - [x] Invoices list tabs: To pay, Overdue, Paid (fully paid invoices), Drafts, Waiting for MoR, Credit notes, Debit notes, All (web + mobile).
  - [x] Credit by amount (price adjustment) on any line: the amount before VAT with the product's VAT added (shown with VAT in the dialog), one line "Price adjustment: <product>", no units back for stock, returns, order quantities or margin costs; per line all credit notes together never exceed its value before VAT, so units after an amount credit only fit within what is left, and "credit everything" takes what is left (whole units, else the amount).
  - [x] Credit by new price (type the price it should have been; (invoice price − new price) × quantity, less the line's discount, is worked out and shown) and one amount spread over all lines by their value before VAT (each product keeps its VAT; the parts add up to the cent); the dialog shows the credit note total with VAT; only the products credited are on the note.
  - [x] Debit notes list only what they charge more on: "List this invoice's products" starts every line at price 0, and posting refuses lines with no price or quantity, naming them.
  - [x] With e-invoicing on, the credit and debit note dialogs warn when the invoice is not registered with MoR yet, and posting the note names the invoice to send first (7021).
  - [x] Debit notes (DINV/2026/00001) from a posted invoice at any payment stage, paid or not: the reason MoR prints, an empty draft or one started from the invoice's lines, quantities and prices edited on the draft, the invoice's customer and transaction type kept; posting makes a new amount to collect with its own payments and MoR receipts, registered with MoR as DEB against the invoice's IRN; the invoice cannot be reset or cancelled while it has debit notes; debit notes do not change the order's invoiced quantities (web + mobile: the app creates credit notes — everything, by line in units, a new price or an amount, or one amount spread — and debit notes, and edits a draft's lines and prices).
  - [x] Payments (PAY/2026/00001) as MoR sales receipts state them: amount never more than what is due, date, payment mode, transaction / cheque / CPO number, bank, collector, balance before, remaining and FULL/PARTIAL coverage; partially paid and paid states; payments are cancelled with a reason, never edited or deleted, and never once MoR gave a receipt number (web + mobile).
  - [x] Instant customer refund processing via original payment method (Cash, Bank Transfer, Telebirr, M-Pesa, Cheque/CPO) or store credit voucher (customer credit balance shown on customer & invoice payment form, redeemable on later invoices via Invoicing).
- [x] **Sales Commission & Representative Performance**:
  - [x] Multi-tier commission plans based on gross sales, gross margin profit, or product category accelerators: plans pay on invoiced revenue, on payments received in the period, or on gross margin; progressive tiers (from 0, no gaps, only the last open-ended) with per-invoice tier crossings that add up to the period total; product-category multipliers; monthly or quarterly; quotas per salesperson. Debit notes add, credit notes take back.
  - [x] Split commissions across account executives, sales engineers, and territory managers: up to 5 active users of the order's company per order, adding up to 100%; without a split the invoice's salesperson gets 100%; salespeople see the splits of their own orders.
  - [x] Real-time sales rep leaderboard, quota attainment percentages, and payout tracking: Compute an open period from posted invoices and payments, Close it to freeze its lines, then mark each payout paid with date and reference; CSV export; salespeople see their own figures (web and mobile My commissions). Posting payouts to Accounting comes with the Accounting module.
- [x] **Sales Intelligence & Executive Reports**:
  - [x] Period-over-period sales velocity and revenue growth trends.
  - [x] Quotation-to-Order conversion funnel with stage drop-off analysis.
  - [x] Customer Aged Receivables report (Current, 30, 60, 90+ days overdue).
  - [x] Top customers, top revenue-generating products, and regional sales distribution heatmaps.
- [ ] **Odoo-Parity & In-Context Additions**:
  - [x] Quotation templates with optional products: Sales -> Quotation templates (products, sections, notes, optional products, validity days, notes and terms; prices never stored, taken from the customer's price list when used); a Template picker on new quotations (web and mobile); a used template is archived instead of deleted; manage_quotation_templates.
  - [x] Online signature + payment on the quote (telebirr, M-Pesa, card).
  - [x] Invoicing policy (ordered vs. delivered quantities).
  - [x] Down payments on sales orders (fixed amount or percentage, deducted on the final invoice).
  - [x] One-click quote from a CRM opportunity; deal value updated from the quote: Create quotation on an open deal (web and mobile) makes the quotation through Sales (the deal's customer, owner as salesperson, company and branch, a note with the deal and its expected revenue; products are added on the quotation); deal and quotation link both ways (the order shows its deal). Confirming the quotation moves the deal to Won with the order's total as its revenue (same currency); a cancelled quotation lets the deal get a new one. Needs both the CRM and the Sales permission.
  - [x] Per-line stock and margin indicators; quick-create customer with credit-limit check (§29): the stock popover shows on hand, free (less damaged / quarantine and held stock) and forecast per warehouse, with quarantine stock left out of the forecast; with view_sales_margins each line shows its margin % (cost and margin on hover) and the totals show cost and margin (lines whose product has no cost are left out and counted), live while typing (web) and on the phone.
  - [x] Smart buttons for deliveries, invoices, payments and calls (§29).
  - [x] Phone-order capture through the softphone panel; AI drafts quotes from an email or call transcript (§32).

---

## 4.1 🤝 World-Class Enterprise CRM & Customer Lifecycle Suite (`/crm`)

> **CRM foundation first.** Sub-modules 1.1–1.10 below are built first, in this order; the advanced items further down build on them. Every list pages as it scrolls, every record has a timeline (§30), every action has its own permission and works in the mobile app (AGENTS rule 24 items 21, 27).

- [x] **1.1 Lead Management**:
  - [x] Lead registration and creation (web, mobile, quick-create from any page; duplicate check on phone, email and company).
  - [x] Lead source management (walk-in, phone, website, referral, campaign, social, trade fair… — configurable list).
  - [x] Import leads and opportunities from Excel or CSV (columns matched by name, every row checked before saving, duplicates by phone or email skipped, missing sources and customers created on request).
  - [x] Record visibility: salespeople see the leads, deals and activities they own or created; "See everyone's" for managers.
  - [x] Lead assignment to sales representatives (manual, and by the routing rules below).
  - [x] Lead qualification and evaluation (need, budget, timeline, decision maker; qualified / not qualified with reason).
  - [x] Lead status tracking (New → Contacted → Qualified → Converted / Lost) with time in each status.
  - [x] Lead conversion into opportunities (creates or links the customer and contact; keeps the lead's history).
  - [x] Lead scoring (BANT framework), lead archive and restore, search with status/source/date filters.
  - [x] Mark lead as lost with reason; reopen lost leads.
- [x] **1.2 Opportunity Management**:
  - [x] Sales opportunity creation (from a lead, a customer, or directly).
  - [x] Opportunity assignment to a representative and team.
  - [x] Expected revenue management (amount, currency, expected close date).
  - [x] Opportunity probability tracking (default from the stage, editable per deal) and weighted revenue.
  - [x] Opportunity stage management (move through the pipeline stages; history of every move).
  - [x] Won and lost opportunity tracking (lost reason required; reopen lost/won deals).
  - [x] Multi-currency deal support with pipeline Kanban board and list view, drag-and-drop stage moves.
- [ ] **1.3 Customer Management**:
  - [x] Customer registration and profile management (company or individual; TIN and VAT number for MoR e-invoicing §39).
  - [x] Customer contact information management (several contacts per customer, phones, emails, addresses).
  - [x] Customer classification and categorization (type, segment, industry, tags; price list per customer §1).
  - [x] Customer communication history (calls, meetings, emails, notes on the customer timeline §30).
  - [x] Customer relationship tracking (account manager, related companies, open deals, last contact).
  - [x] Customer database management (search, filters, import/export §24, archive and restore, merge duplicates).
- [x] **1.4 Sales Pipeline Management**:
  - [x] Sales pipeline configuration (one or more pipelines per company).
  - [x] Pipeline stage management (stages with order, default probability and won/lost flags).
  - [x] Opportunity progress tracking (Kanban board and list; drag between stages).
  - [x] Sales forecasting (weighted pipeline by expected close month, per rep and team; deal forecast).
  - [x] Pending deal monitoring (open deals past their close date or without a next activity).
  - [x] Sales conversion tracking (lead → opportunity → won rates; funnel analysis).
- [~] **1.5 Activity and Follow-Up Management**:
  - [x] Customer calls and meeting scheduling (calls, meetings, tasks with due dates).
  - [x] Follow-up task management (next activity on every lead and deal).
  - [x] Follow-up log: every contact with a lead or deal (call, meeting, visit, email, Telegram, WhatsApp, SMS, note), direction, time (backdated too), duration, with whom, outcome, numbered 1st, 2nd… contact; next step in the same form; last contact in the lists; deal follow-ups also on the customer.
  - [x] Appointment and reminder management (in-app, push and email reminders §25): a reminder time on each activity (5 minutes to 1 day before), sent in the app, by push, and by email when the user's channel preference includes email.
  - [~] Email communication tracking (emails logged on the lead, deal and customer). Done: log an email activity with sender, recipients and subject on the lead, deal or customer. Not yet: emails captured automatically from the mailbox.
  - [x] Activity assignment (to yourself or a colleague).
  - [x] Pending and overdue activity monitoring (my activities: today, overdue, upcoming).
  - [x] Mobile app: my day (overdue, today, upcoming), leads (create, edit, status, convert, lost), deals (stage, won, lost, reopen) and follow-ups with the next step.
- [x] **1.6 Sales Team Management**:
  - [x] Sales representative management (who sells, for which company and branch).
  - [x] Sales team assignment (team leader and members; create, edit, add/remove members).
  - [x] Lead and opportunity distribution (round-robin, territory-based, or workload-balanced assignment).
  - [x] Individual sales performance monitoring.
  - [x] Sales target management (monthly or quarterly targets per rep and team; actual tracking refresh, commission rates).
  - [x] Team productivity tracking (activities done, deals won, revenue against target).
- [ ] **1.7 Quotation and Sales Integration** (built with Sales §4):
  - [x] Customer quotation preparation from an opportunity (price lists §1).
  - [x] Quotation tracking (draft, sent, accepted, expired) on the opportunity.
  - [x] Quotation approval and confirmation (discount approvals §9). Request discount approval on a deal, view status, apply an approved discount to the deal once; confirming the deal's quotation in Sales is blocked while the approval is pending (a rejected discount is not applied). Applying the approved discount writes `discount_percent` onto draft quotation lines and marks the order `totals_stale` for the tax calculator.
  - [x] Sales order integration (confirmed quotation becomes a sales order; the deal is won).
  - [x] Customer purchase history (orders and invoices on the customer).
  - [x] Sales transaction tracking (orders, invoices, payments per customer).
- [x] **1.8 Customer Complaints and Support**:
  - [x] Customer complaint registration (web, mobile, and from the customer portal).
  - [x] Customer issue tracking (status, priority, due date).
  - [x] Service request management.
  - [x] Complaint assignment and resolution (to a person or team; resolution notes; reopen; close).
  - [x] Customer feedback management.
  - [x] Customer satisfaction monitoring (rating after resolution; satisfaction trend).
  - [x] Complaint CSV export and summary dashboard with resolution metrics.
- [x] **1.9 CRM Reporting and Analytics**:
  - [x] Lead generation reports (by source, period, rep).
  - [x] Lead conversion reports (funnel analysis).
  - [x] Opportunity analysis reports (won/lost, reasons, average deal size, cycle length).
  - [x] Sales pipeline reports.
  - [x] Sales representative performance reports (rep performance table).
  - [x] Sales forecasting reports.
  - [x] Customer analysis reports (by class, region, revenue, activity).
  - [x] Date range filtering across all CRM reports.
- [x] **1.10 CRM Dashboard**:
  - [x] Total leads overview (lead KPIs).
  - [x] Total opportunities overview (deal KPIs).
  - [x] Won and lost opportunities.
  - [x] Sales pipeline overview (pipeline funnel chart).
  - [x] Expected revenue dashboard (velocity metrics).
  - [x] Sales team performance dashboard.
  - [x] Customer activity dashboard.
- [x] **1.11 CRM Setup and Configuration**:
  - [x] Pipeline configuration (create, edit, reorder pipelines and stages per company).
  - [x] Lead source management (configurable source list).
  - [x] Lost reason management (configurable reasons for lost leads and deals).
- [x] **1.12 CRM Mobile App**:
  - [x] Full CRM mobile app: leads (create, edit, assign, convert, mark lost), deals (pipeline, stage moves, won/lost/reopen), activities (calls, meetings, tasks), complaints, teams, and CRM dashboard.
- [x] **1.13 CRM Permissions**:
  - [x] Granular per-action permissions for all CRM resources (view, create, edit, delete for leads, deals, activities, complaints, teams, territories, targets, web forms, pipelines, sources, lost reasons).

**Advanced CRM (after the foundation):**

- [ ] **Handwriting-to-Text & Digital Ink Recognition (Zoho / Apple Pencil Rival)**:
  - [ ] **Interactive Digital Ink Canvas**: Smooth handwriting input area on tablets, touchscreens, mobile, and desktop stylus for sales reps in the field.
  - [ ] **Neural Handwriting-to-Keyboard OCR Engine**: Instant real-time conversion of handwritten customer registration sheets into structured typed text.
  - [ ] **"Handwrite-to-Register" Quick Customer Onboarding**: Sales rep can write customer name, phone number, email, company, and meeting notes with a stylus or finger; 1-click "Convert & Save" parses handwritten notes directly into validated database fields (`name`, `phone`, `email`, `tax_id`, `address`, `notes`).
  - [ ] **Stylus Pressure & Stroke Smoothing**: Bezier stroke smoothing, undo/redo, eraser, and pressure-sensitive digital ink rendering.
  - [ ] **Business Card Camera Scanner (OCR)**: Snap a photo of a paper business card to automatically extract and populate lead/contact fields with AI validation.
- [ ] **360° Customer & Account Master Intelligence**:
  - [~] Multi-tier corporate account hierarchy (Parent Holding -> Regional Subsidiaries -> Branch Offices -> Individual Contacts). Done: set parent (with cycle detection), recursive tree (ancestors and descendants, company-scoped), children list, web tree + mobile screen. Not yet: drag-and-drop reordering.
  - [ ] Unified 360-degree timeline feed: all emails, phone calls, WhatsApp chats, meetings, quotes, orders, invoices, and support tickets in one single chronological view.
  - [~] AI-driven Customer Health Score & Churn Risk indicator based on communication frequency, order frequency, and payment punctuality. Done: health score computed from activities (recency, frequency), sales orders (value, count), invoice payment rate and overdue count, complaint history and NPS; risk levels (low/medium/high/critical), trend, factor breakdown; paged list with risk filter, recalculate button, badge on customer detail; web + mobile. Not yet: automatic periodic recalculation, churn prediction ML model.
  - [ ] Dynamic Custom Fields & Layout Designer: drag-and-drop fields (text, number, date, dropdown, formula, multi-select) customizable per industry.
  - [~] Smart Duplicate Detection & Merge Assistant: Phonetic, email, and phone duplicate detection with automated field-by-field merge wizard. Done: phonetic (soundex) name matching, email/phone/TIN duplicate detection, confidence scoring, merge (moves deals, activities, orders; refuses different TINs; keeps accounting history); web and mobile. Not yet: field-by-field merge wizard UI (currently auto-merges keeping the primary record).
- [ ] **Omnichannel Communication & Engagement Hub**:
  - [ ] **WhatsApp Business API Integration**: Send approved message templates, 1-on-1 chat directly within the customer card, media attachments, and automated conversation history logging.
  - [~] **Built-in VoIP WebRTC Softphone**: Click-to-call directly from customer profile, call recording, automated call duration logging, and 1-click voicemail drop. Done: on the web, the Call button on contacts and leads opens the VoIP softphone and dials (logged to the record); on mobile, the Call button launches the native dialer through the VoIP `phone.actions` slot (rule 30) and offers to log the call. Not yet: call recording, voicemail drop.
  - [ ] **Full Two-Way Email Synchronization**: Native IMAP/SMTP and OAuth2 sync for Gmail and Microsoft Outlook 365 with background inbox monitoring.
  - [ ] **Email Open & Link Click Tracking**: Real-time push notifications when a prospect opens an email or clicks proposal links.
  - [~] **SMS Gateway Integration**: Two-way SMS messaging for instant follow-up alerts, meeting reminders, and delivery notices. Done: outgoing SMS through Settings -> SMS (§25); CRM SMS from contact and lead cards (to_number validated against the contact's own numbers, 20/hour throttle, send_crm_sms permission). Not yet: incoming SMS replies, conversation threading.
  - [ ] **Live Website Chat & AI Lead Bot**: Embeddable website widget that answers FAQs and automatically captures visitor email/phone into CRM leads.
- [ ] **Visual Multi-Pipeline & Deal Opportunity Management**:
  - [ ] Unlimited custom sales pipelines (e.g., Inbound SMB, Outbound Enterprise, Renewal / Up-sell, Channel Partners).
  - [ ] Interactive drag-and-drop Kanban Deal Board with stage win-probability weighting and expected value calculation.
  - [~] Rotting Deals Alert: Automated visual alert and notification when an opportunity stays in a stage longer than the SLA threshold. Done: backend `rottingDeals` (deals stuck longer than configurable days threshold, sorted by days in stage), web Reports page (Rotting Deals tab with threshold input, stuck-deal table, KPI cards), and mobile Reports screen (card list per stuck deal with days badge). Not yet: in-app notification when a deal starts rotting.
  - [x] Multi-Currency Deal Valuations with automatic corporate reporting currency conversion.
  - [ ] Deal Split Revenue: Distribute opportunity revenue attribution across multiple team members.
  - [ ] Win / Loss Analysis: Mandatory structured loss reason tracking with automated feedback collection and competitor benchmarking.
- [ ] **Lead Capture, AI Scoring & Automated Distribution**:
  - [x] Embeddable Web-to-Lead forms (form builder, field configuration, public form submission).
  - [x] Public form page for website visitors (/form/<tenant>/<token>, no sign-in, embeddable in an iframe; copy link and embed code in CRM -> Web Forms): the random token (not the slug) opens it; rate limits, a hidden honeypot field, Turnstile or reCAPTCHA checked with the provider when its secret is set on the server; only the form's own fields are kept; the same email or phone on an open lead adds to that lead instead of a second one; routing rules, BANT score and SLA timers; the owner is notified (CRM assignment notification); tenants without CRM have no public forms.
  - [ ] **Predictive AI Lead Scoring**: Dynamic 0-100 score based on demographic profile fit, company size, and behavioral engagement signals (page views, email opens, downloads).
  - [x] Automated Lead Routing Rules: Round-robin distribution, territory-based routing, or workload-balanced assignment.
  - [ ] Lead Qualification SLA Timers: Countdown timers with automated manager escalation if a new high-priority lead is not contacted within 15 minutes.
- [ ] **Sales Workflow Automation & Playbooks**:
  - [ ] Visual Drag-and-Drop Workflow Automation Builder (`Trigger -> Condition -> Action`).
  - [ ] Automated Multi-Step Email Drip Sequences with automatic cancellation upon prospect reply or booked meeting.
  - [ ] Sales Cadence Playbooks: Predefined structured outreach schedules (Day 1: Phone call, Day 2: Personalized email, Day 4: LinkedIn message, Day 7: WhatsApp follow-up).
  - [ ] Automated task and calendar reminder generation for sales representatives.
- [ ] **Meeting Scheduler & Calendar Synchronization**:
  - [ ] Personalized booking links (similar to Calendly) allowing clients to self-schedule meetings based on rep's Google / Outlook calendar availability.
  - [ ] Video conference link auto-generation (Google Meet, Zoom, Microsoft Teams).
  - [ ] Meeting notes recorder with action items checklist synced to CRM deal card.
- [ ] **AI Sales Copilot & Generative Intelligence**:
  - [ ] AI Sales Email Drafter: Generates personalized cold outreach and follow-up emails using prospect background and past deal context.
  - [ ] Meeting Audio Transcription & Summary: Transcribes recorded calls, highlights key discussion topics, and extracts actionable next steps.
  - [ ] Deal Sentiment Analysis: Analyzes email sentiment and customer tone to alert rep of declining engagement or buyer hesitation.
  - [ ] AI "Next Best Action": Recommends optimal next contact time, suggested talking points, and probability-maximizing deal steps.
- [ ] **Territory & Quota Management**:
  - [x] Territory management (create, edit territories).
  - [x] Rep and Team Quota Tracking: Monthly and quarterly targets vs. closed revenue vs. weighted pipeline coverage (actual tracking refresh).
  - [ ] Multi-tier territory modeling by geography, industry vertical, or enterprise company size.
  - [ ] Commission Calculator & Accelerator tracking for transparent sales incentive visibility.
- [ ] **Customer Self-Service Portal**:
  - [ ] Dedicated branded customer portal where clients can view pending proposals, approve quotes with digital signatures, track orders, view invoice history, and submit support tickets.
- [~] **CRM Executive Analytics & Cohort Reports**:
  - [~] Full-funnel conversion analysis: `Visitor` -> `Lead` -> `Marketing Qualified (MQL)` -> `Sales Qualified (SQL)` -> `Opportunity` -> `Won`. Done: backend `funnelReport` (stage-by-stage counts and conversion rates) and web Reports page (Funnel tab). Not yet: mobile funnel view, MQL/SQL stage distinction.
  - [~] Sales Velocity Formula report: `Velocity = (Deals in Pipeline × Win Rate × Average Deal Size) / Sales Cycle Length`. Done: backend `salesVelocity` and web Reports page. Not yet: mobile velocity view.
  - [~] Rep Activity Scorecard: Calls made, emails sent, meetings conducted, and proposals submitted per rep. Done: backend `repPerformance` (calls, meetings, deals won/lost per rep) and web Reports page (Performance tab). Not yet: full email/proposal tracking, mobile scorecard view.
  - [~] Revenue Forecast Matrix (Committed, Best Case, Pipeline, Closed) with historical forecast accuracy tracking. Done: open deals in probability buckets on the web (Forecast Matrix tab) and mobile, with the won share of the last 12 months' deals. Not yet: accuracy against past forecasts (needs a snapshot of each period's forecast).
  - [x] Customer Cohort Analysis: groups customers by acquisition period, shows how many placed orders and revenue in subsequent periods. Backend `cohortReport` (month/quarter granularity, company-scoped); web Reports page (Cohort tab with retention matrix); mobile Reports screen (Cohort tab with progress bars per cohort).
- [ ] **Interaction Timeline & AI Auto-Fill (see §30, §32)**:
  - [ ] Every touchpoint numbered and time-stamped: 1st call, 2nd call, email, WhatsApp, meeting, visit — channel, direction, duration, outcome, user.
  - [ ] Call recordings, video recordings, transcripts and AI summaries attached to the touchpoint.
  - [ ] Scripted calls: script version and the answer to each step stored with the call.
  - [ ] AI fills and updates lead fields from calls and meetings (need, budget, timeline, decision maker, next step), with a review-before-save option.
  - [ ] Every stage and status change stored with timestamp and time-in-stage.
  - [ ] Leads created automatically from the AI voice agent, website chat, WhatsApp and email (§32, §33).
  - [ ] Activity plans (multi-step cadences assigned in one click) with overdue tracking.
  - [ ] Video meetings with external guest links straight from the deal (§31).

---

## 5. ⚡ Point of Sale (POS) (`/pos`)

- [x] **Multi-Terminal & Register Architecture**:
  - [x] Support for multiple cash registers across different stores/branches.
  - [~] Fast user switching with numerical PIN or NFC/Barcode badge scan. Done: pick the cashier and type their PIN (web and mobile); each cashier sets their own PIN; five wrong PINs lock it for 15 minutes; every switch is in the audit log. Not yet: badge scanning (the server can issue badge codes, but there is no screen for it).
- [x] **High-Velocity Touch & Barcode Checkout**:
  - [x] Touch-friendly catalog with visual categories, favorites, and quick-search.
  - [x] Instant hardware barcode scanner (anywhere on the screen, also while searching) and camera barcode/QR scanning on web and mobile; a code typed in the search and Enter adds the product.
  - [x] Full-screen terminal: no ERP top bar or menus, and a browser full-screen (kiosk) button.
  - [x] Keyboard shortcuts for 100% mouse-free rapid checkout (F-keys, Ctrl+S, N, /, S, Esc).
  - [x] Line-item and order-level discounts with manager override permissions.
  - [x] Custom item notes, price overrides, and tax exemption toggles.
- [x] **Payment Methods & Split Checkout**:
  - [x] Cash with quick change calculator buttons.
  - [~] Integrated **Telebirr QR** dynamic generation for instant customer scanning. Done: a Telebirr payment is started at the register and recorded with the customer's Telebirr transaction ID, on web and mobile. Not yet: a dynamic QR from Telebirr and automatic confirmation (needs Telebirr merchant API access).
  - [x] Card payments recorded as their own payment method.
  - [~] Credit/Debit card terminal integration (the terminal is driven from the POS). Done: card payments are recorded with the terminal's approval code, on web and mobile. Not yet: sending the amount to the terminal (needs the terminal vendor's SDK on the shop's device).
  - [x] Customer account credit / Layaway / On-account sales.
  - [x] Multi-tender split payments (e.g. 50% Cash + 50% Telebirr).
- [x] **Register Session & Cash Control**:
  - [x] Opening float entry.
  - [x] Denomination counter for the opening and closing count.
  - [x] Mid-shift Cash-In, Cash-Out, and safe drops with audit notes.
  - [x] End-of-shift **Z-Report** reconciliation against system expected cash.
  - [x] Blind close (the cashier counts without seeing the expected cash).
- [ ] **Offline-First Resilience**:
  - [ ] IndexedDB and Service Worker caching allowing uninterrupted sales during internet outages.
  - [ ] Background automated sync queue when connectivity is restored.
- [x] **Customer on the ticket**: the shared customer field of Sales and Invoicing (pick, create in place, fill in what B2B / B2G / G2B / EXP needs without leaving the ticket).
- [~] **Hardware & Peripheral Support**: Done: settings for the receipt printer, cash drawer and customer display. Not yet: driving them from the browser.
  - [~] Thermal receipt printer support (ESC/POS 80mm & 58mm) with customizable logo and header/footer. Done: printer settings and paper size. Not yet: ESC/POS commands from the browser.
  - [~] Customer-facing secondary display (live cart total & payment QR). Done: display settings. Not yet: the display itself.
  - [~] Electronic cash drawer kick-out pulse via printer RJ11. Done: drawer settings. Not yet: the kick command.
  - [ ] Weight scale integration for products sold by weight/volume.
- [x] **Hospitality / Food Service Mode (Configurable)**:
  - [x] Table management: floors and tables, open an order on a table.
  - [ ] Floor layout designer (drag tables on a floor plan).
  - [ ] Kitchen Order Ticket (KOT) printing to kitchen and bar printers.
  - [x] Hold cart, resume cart, and bill split by seat or item.
- [x] **POS Reports**:
  - [x] Daily / Weekly / Monthly sales summary by register, cashier, and payment method.
  - [x] Z-Report history with expected vs. actual cash reconciliation.
  - [x] Top-selling items and product category performance.
  - [x] Discount and void audit report (who, when, how much).
  - [x] Hourly sales heatmap for staffing optimization.
  - [x] CSV export for Transactions, Z-Reports and Reports pages (server-side, company/branch scoped, requires export_pos_reports).
  - [x] Z-report print layout (browser @media print).
  - [x] Receipt printing from the browser (@media print layout, 80mm and 58mm per terminal setting, company info, lines, taxes, payments, MoR IRN/QR); mobile shares the receipt as a PDF.
- [x] **POS ↔ Invoicing Bridge** (auto-activated when both POS and Invoicing are subscribed):
  - [x] Paid POS order creates a posted customer invoice and registers payments.
  - [x] POS and Invoicing use the same Python tax engine — totals match to the cent.
  - [x] Refund creates a credit note referencing the original invoice.
  - [x] Bridge status (invoice_status, stock_status) tracked per order; failed bridges shown to cashier and retryable.
  - [x] Session cannot close while any order has a failed or pending invoice/delivery.
- [x] **POS ↔ Inventory Bridge** (auto-activated when both POS and Inventory are subscribed):
  - [x] Paid POS order creates a validated delivery from the terminal's warehouse.
  - [x] Refund creates a validated stock return to the warehouse.
- [x] **Partial & Multiple Refunds**:
  - [x] Refund specific lines and quantities; refund again until nothing is left.
  - [x] Refund uses the original payment method (card refund goes back to card, store credit back to store credit).
  - [x] refunded_qty tracked per line, never more than the sold quantity.
- [ ] **Odoo-Parity & In-Context Additions**:
  - [~] Product not found → create it inside POS when the cashier has `products.create`, otherwise "request product" to a manager (§29). Done: create it at the register (web and mobile). Not yet: the request to a manager.
  - [x] Quick-create customer at checkout (shared customer field of Sales and Invoicing; search, create in place, TIN for B2B).
  - [x] Settle a customer's open invoices at the POS register.
  - [ ] Order presets (dine-in, takeaway, delivery) and combo products.
  - [ ] Self-ordering kiosk and table QR menu; kitchen display system (KDS) alongside printed tickets.
  - [ ] Loyalty, gift cards and e-wallet shared with the Online Store.
  - [ ] Phone and online orders arrive in the POS order queue; dispatch to Delivery from the register.
  - [ ] Mobile POS on Android/iOS with the same offline queue.

---

## 6. 📊 Double-Entry Accounting, Financials & Fixed Assets (`/accounting`)

- [ ] **Chart of Accounts (COA)**:
  - [ ] Standard hierarchical multi-tier Chart of Accounts (Assets, Liabilities, Equity, Revenue, Expenses).
  - [x] Pre-packaged localized COA templates with custom account creation (web + mobile: create, edit, archive/restore, balance by normal side).
  - [x] Account numbering system and sub-account grouping.
- [ ] **General Ledger & Journal Entries**:
  - [x] Double-entry bookkeeping enforcing Balanced Debits = Credits for every transaction.
  - [x] Manual General Journal entries with multi-line splits and references: live balance check, post, reverse, and draft delete (web + mobile).
  - [~] Attachment uploads on journal entries. Done: attach receipts, contracts or bank advice (PDF, pictures, Office, CSV; up to 5 MB) to a draft entry on web and mobile; files are checked, kept privately and downloaded only with the accounting view permission; a posted entry keeps its documents. Not yet: opening an attachment from the mobile app.
  - [x] Recurring Journal Entries (e.g. monthly depreciation, prepaid rent amortization).
  - [ ] Automated sub-ledger journal generation triggered by:
    - [x] Sales Invoices (Debit AR, Credit Sales Revenue, Credit Tax Payable)
    - [x] Delivery Notes / COGS (Debit Cost of Goods Sold, Credit Inventory Asset), with perpetual inventory valuation on
    - [x] Vendor Bills (Debit Expense / Asset, Debit Tax Input, Credit AP)
    - [~] POS Daily Z-Reports (Debit Cash / Bank / Payment Clearing, Credit POS Revenue). Done: every POS sale reaches the books once; a non-invoiced order is posted on its own; a daily Z-report summary mode aggregates all orders per day + company + branch into one entry (toggle in Accounting Settings). Not yet: mobile toggle.
    - [~] Payroll Pay Runs (Debit Salary Expense, Credit Bank, Credit Tax / Pension Payable). Done: each completed pay run is booked; salary bank payment confirmation posts Dr Salaries Payable / Cr Bank when the transfer is confirmed, with a confirm/revert flow on the web. Not yet: mobile salary payment confirmation.
    - [x] Fixed Asset Depreciation (Debit Depreciation Expense, Credit Accumulated Depreciation)
    - [x] Inventory valuation moves: receipts and returns to vendors (against Goods received not yet billed), returns from customers, stocktake and manual adjustments and scrap (Inventory adjustments and scrap), standard-cost purchase price differences; opening stock entry and a check of the inventory account against the stock value
    - [~] Goods in transit on their own account (Inventory in Transit) and landed-cost variances. Done: stock in transit locations is valued on Goods in transit (1220); landed-cost variances from Purchasing's inventory_landed_costs tables post Dr Inventory / Cr the vendor bill's expense account (or Goods Received as fallback). Not yet: landed-cost distribution UI.
    - [~] Fleet costs: fuel, charging, maintenance and fines (Vehicle Expense per vehicle as an analytic account). Done: fleet costs, fuel and service logs are booked for mapped cost types; per-vehicle analytic accounts flow to the debit line. Rental charges are booked when their invoice is posted (through the invoicing-account bridge). Not yet: mobile vehicle analytic account editing.
    - [ ] Agriculture: input and feed consumption per field, herd or flock (Work in Progress / Biological Assets), harvests and milk to stock, biological-asset fair-value changes (IAS 41)
    - [x] Expenses, purchase receipts, manufacturing orders (WIP, overhead absorption) and every future module through the same bridge rule (Part B)
- [x] **Ledger core and the Invoicing bridge** (server and API; the web and app screens come next):
  - [x] Ethiopian chart of accounts template (45 accounts in IFRS statement groups), journals (sales, purchases, cash, bank, mobile money, miscellaneous) and default accounts, set up for one company or shared by all.
  - [x] Ledger guarded by the database: an entry posts only when balanced with two lines or more; posted entries and their lines never change (corrections are reversals); nothing posts on or before the lock date.
  - [x] Entry numbers per journal and year (SAL/2026/00001); manual entries go draft, post, reverse.
  - [x] Invoices, credit notes, vendor bills and payments (cash, bank, Telebirr/M-Pesa, store credit) posted automatically from a start date, once each; a document reset, cancelled or changed is reversed and posted again; a document whose total does not match its lines is reported and never posted; a document in a locked period goes to the first open day.
  - [x] Trial balance (income and expenses restart each fiscal year, ending 7 July by default, earlier results shown in equity), general ledger with running balance, customer and vendor balances; CSV export.
  - [x] Inventory valuation in the ledger (stock_account bridge): manual or perpetual from a start date; each valued stock move posts once in the STJ journal at the cost the valuation engine gave it (FIFO, AVCO at the average, standard); vendor bills of storable products clear Goods received not yet billed; moves the engine missed are sent to it again; web and mobile.
- [ ] **Fixed Asset Management & Depreciation Engine (`/accounting/assets`)**:
  - [x] Fixed asset register (categories with their asset, accumulated depreciation and expense accounts; starter categories with the Ethiopian income tax rates: buildings 5%, computers 20%, vehicles, machinery and furniture 15%, intangibles 10%), with printable QR asset tags scanned on web and mobile.
  - [x] Depreciation methods (accounting rules, amounts in cents, every schedule ends exactly on cost - salvage):
    - [x] Straight-line, by yearly rate or useful life; depreciation done before the asset entered the books shortens the schedule.
    - [x] Declining balance (rate on each year's book value, switching to straight-line to end on time when a life is given).
    - [x] Units of Production Method
  - [x] Monthly depreciation schedule posted to the ledger (one entry per asset and month; button "post up to", and every night for companies with automatic posting); posted lines guarded by the database.
  - [x] Assets from vendor bill lines: the bill's entry moves that line from expenses to the asset account (VAT stays recoverable, turnover tax goes into the cost); or a purchase posted against bank, payable or opening equity.
  - [x] Sale and scrapping with automatic gain or loss (depreciation of the months before posted first), and undo.
  - [x] Asset revaluations and impairment adjustments.
  - [x] Custodian and location (changed from the web or the phone), serial number, warranty date.
  - [x] Asset maintenance logs.
  - [x] Fixed Asset Reports:
    - [x] Fixed asset register and movement for a period by category: cost, additions, disposals, accumulated depreciation, net book value; checked against the ledger.
    - [x] Depreciation forecast (next 12 months by category).
    - [x] Disposal and write-off log with gain or loss.
- [ ] **Tax Declarations for MoR (`/accounting/tax-declarations`)**:
  - [x] Monthly VAT return from posted documents, grouped as on the MoR form: taxable sales at 15% (excise in the base), zero-rated sales (exports and zero-rated transaction types), exempt sales, credit notes; input VAT on local purchases (claimable only with the vendor's VAT number), imported inputs typed in from customs declarations, purchases without VAT; VAT withheld by customers; payable or credit carried forward.
  - [x] Credit brought forward from the last filed return (typed in once for the first return); periods by Gregorian or Ethiopian month (Pagume declared with Nehase).
  - [x] Every line opens its invoices or bills; the return is checked against the VAT accounts of the ledger, with warnings for VAT not claimed, documents not posted and missing certificates.
  - [x] Drafts with adjustments, filing with the MoR reference (filed returns frozen by the database), VAT settlement entry clearing input VAT and customer withholding against VAT payable; back to draft reverses it, newest month first.
  - [x] Withholding declaration: certificates of the month (3% on goods from ETB 20,000 and services from ETB 10,000), bills withheld without a certificate, bills over the thresholds with nothing withheld.
  - [x] CSV exports: the return, the purchase list with supplier TINs, the certificates; web + mobile (read on the phone, filed on the web).
  - [x] Turnover tax (TOT) return, excise return and the annual income tax return (profit tax) with the tax-to-book reconciliation.
  - [ ] Filing straight to the MoR e-tax portal and paying from the bank.
- [ ] **Multi-Company & Branch Financial Consolidation**:
  - [x] Multi-entity and branch transaction tagging.
  - [ ] Inter-company transfer journals and elimination entries.
  - [ ] Consolidated Balance Sheet, P&L, and Trial Balance across subsidiaries or branch entities.
- [ ] **Accounts Receivable (AR) & Credit Management**:
  - [x] Customer balances report as of date with drilldown to General Ledger (web + mobile).
  - [x] Customer and vendor statements for any period: opening balance, invoices, credit notes, payments and refunds with the running balance, closing balance, ageing and overdue documents; printable as a statement or a reminder letter; opened from the aged report, partner balances or follow-up (web + mobile).
  - [x] Aged Receivables Analysis as of any date (Not due, 1-30, 31-60, 61-90, 90+ days), credits shown apart, oldest overdue days, checked against the receivable account per customer with the difference flagged; CSV (web + mobile).
  - [x] Dunning: follow-up levels (days overdue, action, message; Friendly reminder, Second reminder, Call, Final notice by default), the customers due for a follow-up, email reminders with the open documents, reminder letters, calls and notes logged with who did it and when; a reminder that could not be sent is logged with the reason. Reminders go out only when a person sends them (web + mobile).
- [x] **Accounts Payable (AP) & Disbursement**:
  - [x] Vendor balances report as of date with drilldown to General Ledger (web + mobile).
  - [x] Invoice payment scheduling and partial payment allocation: Bills to pay lists every posted bill still owing money by due date (overdue, this week, next week, later, no due date) with each vendor's bank from the last payment; tick bills and pay them in one batch (BBAT) on one date and in one way, each in full or in part, or spread an amount oldest due first; every bill or none is paid; each bill gets its own payment (BPAY) so the ledger, withholding certificates and statements see it; batch page with the bank file (CSV), print and cancel (reopens the bills) (web; bills to pay on mobile).
  - [x] Aged Payables Analysis as of any date, checked against the payable account per vendor; vendor statements (web + mobile).
  - [x] Cash outflow forecast from bill due dates: what is overdue, each of the next 8 weeks (Monday to Sunday), and later or without a due date (web + mobile).
- [ ] **Bank & Cash Management**:
  - [x] Bank, cash and mobile-money journals, each with its own account.
  - [x] Petty cash: balances of every bank, cash and mobile money account; petty cash expenses paid from a cash account to an expense account with the receipt number, who was paid and the input VAT (15% worked out from the receipt), posted to the cash journal; a warning when an account would go below zero; cancelling reverses the entry (web).
  - [x] Bank reconciliation: bank statement import (CSV of any bank; duplicates skipped), lines matched with the payments in the books (suggestions by amount, document number, partner and date; automatic matching only when sure), bank fees and interest posted from the line, confirm when matched and balanced, reconciliation report (books vs bank, outstanding payments); web + mobile.
  - [x] OFX / CAMT.053 import and saved reconciliation rules.
  - [x] Bank transfer entries between internal accounts: cash deposits, withdrawals and petty cash top-ups between bank, cash and mobile money accounts, posted to the MISC journal with the slip or cheque number; a locked period moves the entry to the first open day; cancelling reverses it (web).
- [ ] **Real-Time Financial Reports (Computed via Python Engine)**:
  - [x] **Balance Sheet**: Assets vs. Liabilities + Equity with comparative periods (current / non-current, retained earnings and profit for the current year, balance check, CSV; web + mobile).
  - [x] **Profit & Loss (Income Statement)**: revenue, cost of sales, gross profit, other income, operating expenses, depreciation and profit for the period, with the previous period or the same period last year (CSV; web + mobile).
  - [x] Operating income and EBITDA lines, income tax expense and net profit after tax.
  - [x] **Cash Flow Statement**: Operating, Investing, and Financing cash flows.
  - [x] **Trial Balance**: Debit/Credit validation across all ledger accounts with date range, hide-zero toggle, and CSV export (web + mobile).
  - [x] **General Ledger & Journal Reports**: Transaction-level drilldowns with running balance and CSV export.
  - [x] **Tax Summary Reports**: Output VAT, Input VAT, Net VAT liability computation (the VAT return below, by month).
  - [x] **Fixed Asset Register & Depreciation Report**: Acquisition cost, accumulated depreciation, net book value.
- [ ] **Fiscal Year & Multi-Currency Controls**:
  - [x] Fiscal year definition, accounting period locks (closing past months to prevent unauthorized edits).
  - [x] Multi-currency revaluation with automatic Realized and Unrealized Foreign Exchange Gain/Loss journals: invoices, bills and payments in another currency carry their foreign amount on journal lines; payment at another rate books the realised difference (4800 / 6800); Accounting -> FX Revaluation values each account's foreign balance at the Sales exchange rate and books the unrealised difference (4920 / 6920), reversed automatically on the first day of the next month; refused without a rate or twice for one day. Not yet: unrealised revaluation of foreign bank balances not tied to an invoice (they need their currency set on the bank journal).
- [ ] **Odoo-Parity Additions**:
  - [ ] Bank feeds/statement sync with reconciliation models and AI-suggested matches.
  - [x] AI OCR for vendor bills and receipts into draft entries.
  - [x] Analytic accounting (multiple plans: project, department, vehicle, branch) and budgets vs. actuals.
  - [x] Batch payments of vendor bills (Bills to pay, Payment batches).
  - [~] Payment terms with early-payment discounts; cash-basis taxes. Done: a payment term's early-payment discount (Accounting -> Payment terms: discount % within N days) is offered on Register payment for an invoice with those terms (web + mobile) when the payment settles the rest in time; the invoice is then paid, the MoR receipt shows nothing left, and the bridge books Dr Cash discount granted (6150) / Cr Receivable, VAT unchanged; cancelling the payment puts the whole amount back. Not yet: discounts on vendor bills; cash-basis taxes (Ethiopian VAT is due on the invoice, so it would not match the MoR VAT returns; left out until an accountant confirms).
  - [~] Follow-up levels for overdue customers combining email, SMS and a VoIP call step (§32). Done: follow-up levels with email and SMS reminders, a call step (the number and overdue amount to call about, logged), letter and note actions. Not yet: starting the call from the step through the VoIP softphone slot.
  - [x] Lock dates and audit reports; Ethiopian VAT, withholding and TOT reporting; IFRS-ready statements.
- [ ] **IFRS Financial Reporting** (full IFRS, IFRS for SMEs and IPSAS, as the Accounting and Auditing Board of Ethiopia requires by entity type):
  - [x] Reporting framework per company (full IFRS, IFRS for SMEs or IPSAS for NGOs and public bodies), with matching statement layouts and wording.
  - [x] Complete set of statements (IAS 1) with the comparative period: Statement of Financial Position (current / non-current), Profit or Loss and Other Comprehensive Income (by nature or by function), Changes in Equity, Cash Flows (IAS 7, direct or indirect method).
  - [x] Account-to-line mapping: every account mapped to a statement line and a note, with a check that nothing is unmapped.
  - [ ] Notes and disclosures: accounting policies, property, plant and equipment roll-forward (IAS 16), intangibles (IAS 38), inventories (IAS 2), revenue by type and timing (IFRS 15), income and deferred tax (IAS 12), related parties (IAS 24), events after the reporting date (IAS 10).
  - [ ] Leases (IFRS 16): right-of-use assets and lease liabilities with interest and depreciation schedules; short-term and low-value exemptions.
  - [ ] Expected credit losses on receivables (IFRS 9) from a provision matrix on the receivables ageing.
  - [x] Impairment tests (IAS 36) and the revaluation model for assets (IAS 16) with the revaluation surplus in other comprehensive income: upward revaluations go to the revaluation surplus (3300, equity/OCI) after reversing earlier losses through profit or loss (IAS 16.39); downward ones use up the surplus first; an impairment test compares the recoverable amount with the carrying amount and books the loss against the surplus first, the rest to Impairment losses (6630).
  - [ ] Foreign currency (IAS 21): functional and presentation currency, translation reserve.
  - [ ] Group consolidation (IFRS 10) with eliminations and non-controlling interests; prior-period restatements (IAS 8).
  - [ ] IFRS adjustments (accruals, provisions, deferred tax) kept apart from the tax books, with a reconciliation between taxable profit and IFRS profit.
  - [ ] First-time adoption (IFRS 1): opening statement of financial position with transition adjustments.
  - [ ] Statements and notes exported to PDF and Excel, and to XBRL (IFRS taxonomy) for filing.

---

## 7. 👥 Decoupled Human Resource Management & Recruitment (HRMS) (`/hrms`)

- [x] **Organization Settings — Companies & Branches (`/settings/organization`)**:
  - [x] Companies CRUD: create, view, edit, and delete companies with name, code, address, and status fields.
  - [x] Branches CRUD: create, view, edit, and delete branches tied to their parent company.
  - [x] Active company/branch scope banner displayed at the top of the OrganizationSettings page; list filtered to the current scope context.
- [x] **Employee Lifecycle & Profiles**:
  - [x] Comprehensive digital employee profile: Personal info, emergency contacts, employment contracts, salary grade, bank details, and compliance documents.
  - [x] **Users and employees are separate**: a user is a login account (System -> Users lists them all); an employee is a person HR manages and needs the HRMS module ("Employee" switch on the person). An employee may have no login (no email, no password, cannot sign in), e.g. a worker who only punches; HR can give a login later, which sends the set-up link. In a company with HRMS every existing user became an employee once.
  - [x] **Employees** list (menu "Employees", HRMS) opening an employee page by category: Work, Personal, Pay & Bank (with payroll access), Biometrics, Documents and Account (web and mobile).
  - [x] **Biometric ID** per employee (employees only): given automatically when someone becomes an employee (next free number, never reused, unique), shown on the employee page and editable by HR (digits only, duplicates refused) to match a number already on a terminal; the Biometrics section shows whether a fingerprint, palm, face or card is registered and on which terminals.
  - [x] Visual Organizational Chart with reporting manager hierarchy.
  - [x] Onboarding & Offboarding task checklists.
- [x] **Recruitment & Applicant Tracking System (ATS) (`/hrms/recruitment`)**:
  - [x] Job Requisition creation with budget approval workflow.
  - [x] Job Postings management & public career portal page.
  - [x] Candidate Pipeline Kanban (`Applied` -> `Screening` -> `Interview` -> `Offer` -> `Hired` -> `Rejected`).
  - [x] Candidate Resume/CV storage, applicant scoring, and interview scheduling with calendar sync.
  - [x] Offer letter generation and digital acceptance workflow.
  - [x] **1-Click Candidate-to-Employee Conversion**: Auto-provisions employee profile, contract, and onboarding checklist upon hire.
  - [x] Recruitment Reports:
    - [x] Hiring funnel conversion rates (Applied -> Screened -> Interviewed -> Offered -> Hired).
    - [x] Time-to-hire and cost-per-hire analytics by department and role.
    - [x] Open vs. filled positions summary.
- [x] **Biometric & Mobile Attendance**:
  - [x] Integration with ZKTeco & Hikvision hardware biometric devices.
  - [x] A punch is matched by the employee's Biometric ID on any authorized terminal, before "Sync Users" has run on it; Sync Users sends employees only.
  - [x] **Employees deleted on the device are sent again**: access-control devices are asked for their user list on reconnect, every 6 hours and with Check device (web queue dialog, mobile Sync Queue); synced employees missing from a complete answer are queued again ("Deleted on the device: sending again"), an incomplete answer never re-sends anyone; attendance devices report a deleted user in their operation log and that employee is sent again.
  - [x] **Sync queue** per device (web Devices -> Queue, mobile device menu -> Sync Queue): every employee sent to the device as Waiting, Sent, On device or Failed with the device's reason, live over the devices websocket (the employee page too), with Retry failed. A new sync replaces what was still waiting and first sends the all-day access schedule access-control terminals need; the employee page shows each device as On device / Failed (reason) / Waiting from the device's real answer.
  - [x] ZKTeco access-control firmware (Security PUSH 3.x, e.g. SpeedFace / ProFace, DeviceType=acc): option block with PushProtVer/TableNameList and registration through /iclock/registry (RegistryCode=200) once an administrator authorizes the device, configuration on /iclock/push, polling kept as the heartbeat, granted access events (rtlog) taken as attendance punches, user table uploads acknowledged.
  - [x] Mobile Geofenced & QR Code Clock-In / Clock-Out with anti-spoofing checks.
  - [x] **Enroll once, punch on every terminal**: a fingerprint, face or palm enrolled on one terminal is sent automatically to the other authorized terminals of the employee's company and branch (terminals with no branch count as shared), adding the employee there first if needed; an administrator can also send them to terminals of other branches with "Send fingerprints & face" on the employee page (web). Each terminal's answer is recorded per template: the employee page (web and mobile) shows per terminal "X loaded, Y on the way, Z to enroll on this terminal" with the reason (a face from a different kind of terminal, a template received before its version was known, or the terminal's refusal). Unchanged templates are not sent twice, the copy a terminal sends back is not re-shared, a new enrollment replaces the old one everywhere, and Sync Users brings the templates along.
  - [x] **Each terminal gets only what it can store**: terminals report their readers and algorithm versions (access-control terminals in their registry and options, MultiBioDataSupport / MultiBioVersion; attendance terminals in their INFO on the command poll or the answer to an INFO command we send while unknown); a fingerprint-only terminal gets no face or palm, a face-only terminal no fingerprint, and a template of another reader or version (visible-light face on a near-infrared camera, fingerprint version 12 on a version 10 terminal) shows "enroll it on this terminal" with the reason. An administrator can set what a terminal takes (web Edit Terminal, mobile device menu "Biometrics it takes"); the Devices list and the employee's terminals show "Takes fingerprint and face". When a terminal reports a new reader or the choice changes, what it can now take is sent. Attendance-terminal fingerprints and faces keep the version the terminal reported.
  - [ ] **Door access vs attendance (later)**:
    - [ ] Per-terminal "Used for": attendance, door access or both; door-only terminals open doors without recording attendance.
    - [ ] Choose which doors count for attendance (e.g. main entrance only, not internal doors).
    - [ ] Entry/exit readers: an "in" reader clocks in and an "out" reader clocks out.
    - [ ] Check-In / Check-Out keys on attendance terminals mapped to the punch type.
    - [ ] Door Access Log page with granted and denied attempts per door, employee and time.
  - [x] Shift pattern assignment, night shift allowances, and grace-period management.
  - [x] **Late and early leave measured against the employee's real shift that day**, the same way for terminal punches, QR / mobile / manual clock-in and out and offline punches synced later: the shift is decided like the schedule page shows it (an override for the date or a day off, a holiday, the rotation pattern's week for that date with its days off, else the Standard schedule of the HR settings: work days, standard start and end); minutes late counted from the start once past the shift's grace (the HR late tolerance for the Standard schedule), minutes left early counted to the end (HR "Early Leave Tolerance", default 0), in the company timezone, an overnight shift ending the next day. Both minutes are kept on the day (late wins the status, "Late 15 min; left 30 min early"), shown on Attendance (web, CSV) and mobile, and late minutes reach the payroll late-minute ledger and late penalty. Days off, holidays and HR-corrected days are not counted late.
  - [x] **Attendance views** (`/attendance/view`, web and mobile, the choice kept in the browser / on the device): the List; a **Month grid** with employees as rows and the days of the month as columns, an icon per day (present, late in, early out, both, missed clock-in / clock-out, absent, excused, leave, day off) with a legend, the times and minutes on hover, weekends and today marked, totals per employee; and a **Summary** per employee for the month (days worked, on time, late count and minutes, early outs and minutes, absent, excused, missed punches, hours, attendance %) sortable by any column (sort kept), with search and department, for many employees. The page fits small screens: secondary actions in a More menu, scrolling tabs, wrapping filter and action rows.
  - [x] Cursor-based batch pagination for instant absent processing across 100,000+ employees.
  - [x] **5-Minute Automated Biometric Cooldown & Debounce**: Hardware and mobile double-punches within 5 minutes automatically ignored and deduplicated into `biometric_punch_logs`.
  - [x] **Overnight & Cross-Midnight Shift Continuity**: Spanning shifts (e.g. 21:00 Day D to 02:00 Day D+1) anchor seamlessly to shift work date (Day D) without splitting into 2 days.
  - [x] **Shift Midpoint Missed Punch Detection**: Single punch before midpoint marked as clock-in (missed clock-out); single punch after midpoint marked as clock-out (missed clock-in).
  - [x] **Midnight & Overnight Auto-Day Close**: Open day shifts auto-close at midnight (00:00) with `overtime_hours = 0` (0 OT credit); overnight shifts auto-close at 06:00 buffer with 0 OT.
  - [x] **Pre-Midnight Shift Close Warnings**: Automated 23:15 alerts warning employees and notifying supervisors with active employee session rosters.
  - [x] **Mobile Urgent Grace-Period Alarm**: Repeated urgent ringing notification during morning grace period with 1-tap [Dismiss / Ignore] button that silences the phone and updates `attendance_alarm_dismissals`.
  - [x] **Employee Attendance Regularization & Manager Review**: Self-service regularization requests with reason/time adjustments and 1-click supervisor review routed to immutable `attendance_correction_logs`.
  - [x] **Live Overtime Monitor with Force Clock-Out OT Decision**: `/attendance/overtime-monitor` live OT dashboard with explicit manager choice to grant or withhold overtime credit upon manual force-close.
  - [x] **VET/VTO Shift Completion Push Notifications**: Automated 5-minute and 1-minute pre-shift end push reminders for standard and Voluntary Extra Time (VET) shifts.
  - [x] **Offline Biometric Batch Synchronization & Natural Key Deduplication**: Non-volatile hardware buffering with chronological sorting (`punch_time ASC`) per employee and natural key deduplication `UNIQUE(device_serial_number, pin, punch_time)`.
  - [x] **Historical Shift Reconciliation & USB Backup Import**: Reopening auto-closed past records upon delayed offline punch sync with supervisory overtime approval gate and USB/CSV/TXT offline log import modal.
- [x] **Leave & Absence Management**:
  - [x] Configurable leave types (Annual, Sick, Maternity, Paternity, Compassionate, Unpaid).
  - [x] Automated leave accrual rules, carry-over limits, and encashment calculators.
  - [x] Multi-level leave approval workflows and team leave calendars.
- [x] **Overtime & Per Diem Monitoring**:
  - [x] Overtime pre-approval, actual clock-out verification, and overtime rate multipliers (Standard, Weekend, Holiday).
  - [x] Travel Per Diem claim submissions with receipt uploads and expense validation.
- [x] **Payroll & Compensation Engine (Python Powered)**:
  - [x] Multi-component salary structures (Base, Housing, Transport, Performance bonuses).
  - [x] Progressive income tax brackets, pension contributions, and statutory deduction calculation via Python Engine.
  - [x] Automated deductions for employee loans, salary advances, and disciplinary penalties.
  - [x] Bulk monthly payroll execution, approval workflow, and one-click payslip generation with email delivery.
  - [x] Direct Bank Transfer export files (ABA, NACHA, local bank CSV formats).
- [x] **HRMS Reports**:
  - [x] Headcount and demographic analysis (by department, gender, age band, tenure).
  - [x] Recruitment velocity & hiring funnel conversion report.
  - [x] Attendance summary report (present, absent, late, early departure rates).
  - [x] Leave utilization report by type and department.
  - [x] Overtime cost analysis by department and period.
  - [x] Payroll cost breakdown report (gross, deductions, net by department).
  - [x] Employee turnover and retention rate analysis.
- [x] **Workforce Management (WFM) — Voluntary Extra Time (VET) & Voluntary Time Off (VTO)**:
  - [x] Broadcast opportunities engine for managers to post extra overtime shifts (VET) or excused voluntary time-off (VTO) with slots and multipliers (1.25x - 2.5x).
  - [x] Self-service claim portal on Web and Mobile with instant auto-approval or manager review workflows.
  - [x] Fatigue and labor compliance guardrails enforcing max weekly overtime hours and minimum rest intervals between consecutive shifts.
  - [x] Automated scheduling integration updating `schedules` table with shift assignments and excused absence flags.
  - [x] Automated payroll overtime integration calculating hourly rates, multipliers, and upserting into `overtime_entries`.
  - [x] Multi-channel notification dispatch to all department users on broadcast, claim submission, decision, and slot re-opening via WebSocket in-app and FCM push.
  - [x] Flexible tenant configuration for claim strategies (FCFS, Seniority, Fairness), auto-approvals, PTO funding for VTO, and cancellation cutoffs.

---

## 8. 🚀 Decoupled Project Management System (PMS) (`/pms`)

- [x] **Multi-Project Workspace**:
  - [x] Portfolio dashboard with project progress, health status, deadlines, and budget burn rates.
  - [x] Public vs. Private project confidentiality permissions.
- [x] **Agile Sprints & Backlog**:
  - [x] Sprint planning, velocity charts, story points, and sprint burndown/burnup graphs.
  - [x] Backlog prioritization with drag-and-drop hierarchy.
- [x] **Interactive Views**:
  - [x] **Kanban Board**: Customizable column workflows (To Do, In Progress, Code Review, QA, Done) with WIP limits.
  - [x] **Gantt Chart**: Interactive timeline with milestone markers and critical path visualization.
  - [x] **List & Grid View**: High-density table with custom filtering, sorting, and inline editing.
  - [x] **Calendar View**: Task deadline and milestone calendar.
- [x] **Comprehensive Task Management**:
  - [x] Subtasks, checklists, task dependencies (`Finish-to-Start`, `Start-to-Start`, etc.).
  - [x] Custom task fields (Dropdowns, Numbers, Dates, Text).
  - [x] Rich text descriptions, file attachments, and @mention task comment threads.
  - [x] Review Queues & Task Sign-off approvals.
- [x] **Time Tracking & Billing**:
  - [x] Live task stopwatch timer and manual time log entries.
  - [x] Billable vs. Non-Billable hour segregation.
  - [x] Direct conversion of billable timesheets into Sales Invoices.
- [x] **KPI & Appraisal Engine (Python Powered)**:
  - [x] Automated KPI score computation based on task completion velocity, on-time delivery rate, and peer reviews.
- [x] **PMS Reports**:
  - [x] Project health summary (on-track, at-risk, overdue) with budget burn rate.
  - [x] Sprint velocity and burndown/burnup charts.
  - [x] Team workload distribution and capacity planning.
  - [x] Billable hours vs. non-billable hours by project and team member.
  - [x] Task completion rates and average cycle time analysis.

---

## 9. 🔀 Dynamic Approval Workflow Engine (`/settings/approvals`)

- [x] **Configurable Multi-Tier Approval Rules**:
  - [x] User-defined approval hierarchies across all operational workflows:
    - [x] Purchase Requisitions & Purchase Orders (threshold-based: e.g. <$1,000 Manager, >$5,000 Director, >$25,000 CFO)
    - [x] Sales Quotation & Order Discounts (e.g. >10% Team Lead, >20% Sales VP)
    - [x] Customer Credit Limit overrides
    - [x] Leave Requests & Overtime Claims
    - [x] Inventory Write-offs & Stock Adjustments
    - [x] Fixed Asset disposals and write-offs
    - [x] General Journal Postings
  - [x] Support for parallel (all must approve) and sequential (stepped approval) routes.
  - [x] Automated email and push notification alerts with 1-click Approve / Reject action links.
  - [x] Complete approval audit trail with timestamp, approver comments, and full status history.

---

## 10. 🔌 Webhooks & Developer API Portal (`/settings/developer-api`)

- [x] **Tenant API Key Management**:
  - [x] Generation of scoped, revocable REST API keys for external ERP integrations.
  - [x] Granular permission assignment per API key (e.g. read-only products, create sales orders).
  - [x] Rate limiting and request throttling per API token.
  - [x] API key activity log (last used, request count).
- [x] **Outgoing Event Webhooks**:
  - [x] Real-time HTTP POST event dispatch to external URLs upon ERP triggers:
    - [x] `invoice.created`, `invoice.paid`, `invoice.overdue`
    - [x] `inventory.low_stock`, `inventory.stock_received`
    - [x] `order.confirmed`, `order.dispatched`, `order.delivered`
    - [x] `employee.hired`, `employee.terminated`
    - [x] `payroll.run_completed`
    - [x] `leave.approved`, `leave.rejected`
  - [x] HMAC SHA-256 signature verification for secure webhook delivery.
  - [x] Automated retry queue with exponential backoff for failed webhook deliveries.
  - [x] Interactive Webhook delivery log viewer (request payload, HTTP status, response body).

---

## 11. 🎨 Modern Enterprise UI / UX Architecture

- [x] **Design Language & Aesthetics**:
  - [x] Clean, high-performance, clutter-free design inspired by Microsoft Dynamics 365, SAP Fiori, and modern SaaS standards.
  - [x] Crisp typography, harmonious neutral palettes (Zinc/Slate), and strict accessibility contrast ratios.
  - [x] Elimination of dense nested menus in favor of flat contextual docks and instant command search.
  - [x] **Every list table sizes and chooses its columns**: drag a header edge to resize a column (double-click to fit its content again; columns start at their content's width), and the icon at the end of the header lists the columns to tick on or off, including extra columns a list offers hidden by default (e.g. Attendance: Department, Late min, Early out min, Device). Widths and columns are saved in the browser per page and table, the same after a refresh, with "Reset columns and widths".
- [x] **Header & Workspace Command Center**:
  - [x] **Global App Launcher (9-Dot)**: Instant modal switch between enabled modules (web + mobile: area filters, keyword search, recent modules, permission-filtered quick links, plus Credit Notes, Delivery Orders, Stock Movements, and Vendor Prices list/detail screens).
  - [x] **Universal Search & Command Palette (`Ctrl/Cmd + K`)**: Instant search for tasks, products, invoices, customers, and navigation shortcuts.
  - [x] **Keyboard shortcuts framework**: press ? for every shortcut on the screen; buttons show their shortcut on hover; Ctrl/⌘+S saves forms; G then H/P to jump; single keys never fire while typing or during a barcode scan; the screen opened last wins.
  - [x] **Products shortcuts**: N new product, / search, S scan with camera, E export, Ctrl/⌘+S save.
  - [x] **Barcode scanner settings per device**: USB/Bluetooth scanner on/off, a test that measures the scanner and tunes detection, suffix (Enter/Tab), shortest code, beep, default camera.
  - [ ] **Shortcut sets for every module**: POS F-keys (search, quantity, discount, payment, hold/recall, customer), Sales (new quote, add line, confirm), Inventory (scan, count), Purchasing, HR approvals, Projects.
  - [ ] **Personal shortcut customisation** and a printable cheat sheet per module.
  - [x] **Quick Action "+ Create" Button**: Contextual instant creation of PO, Invoice, Employee, Task, or Product from anywhere in the app.
  - [x] **AI Assistant Button**: Opens the AI conversational panel (if tenant has AI module enabled) for help, document generation, and action execution.
  - [x] **Real-Time Communication Drawer**: Slide-out drawer for instant access to Chat channels and DMs without leaving the current workspace.
- [x] **Contextual Left Rail Dock**:
  - [x] Slim icon rail with expandable module-specific submenu.
  - [x] Keeps navigation focused purely on the active module, eliminating menu clutter.
- [x] **Company & Branch Context Switcher**:
  - [x] Synchronized Company & Branch dropdown in navigation header; users with `view_all_companies` / `view_all_branches` can switch context freely.
  - [x] Locked indicator (`Assigned Unit 🔒`) auto-applied for users scoped to a single company/branch.
  - [x] Selected scope persisted in `localStorage` and restored on page reload with no visual flash.
  - [x] Switching scope instantly invalidates all cached queries so every data grid and KPI reflects the new company/branch without a manual refresh.
- [x] **Adaptive Navigation Layout Mode (Sidebar vs. Topbar)**:
  - [x] User-level layout toggle between vertical sidebar/dock navigation and horizontal topbar navigation.
  - [x] Option accessible directly from user profile dropdown menu next to "My Profile" and "Log out".
  - [x] Preference persisted across sessions via `localStorage` (`user_navigation_layout`) with zero layout flicker.
  - [x] Immediate reactive re-render via custom event `navigation-layout-changed` without requiring full browser reload.
  - [x] Full horizontal topbar navbar (`TopbarModuleNavigation.tsx`) with primary module links and dynamic "More" overflow dropdown.
  - [x] Parity in Humanitas (`TopbarNavigation.tsx`) and `EnterpriseLayout.tsx`.
- [x] **High-Density Enterprise Data Grids**:
  - [x] Resizable and reorderable table columns.
  - [x] Column pinning (freeze left/right), sorting, and multi-condition filtering.
  - [x] Multi-row selection for bulk actions (Bulk Delete, Bulk Export, Bulk Status Update).
  - [x] Instant 1-click Export to CSV, Excel, and PDF.

---


## 12. 💳 Self-Service Subscription, Billing & Landing Page

- [ ] **Interactive SaaS Landing Page**:
  - [ ] Hero showcase displaying Humanitas ERP modules with live animated workflow previews.
  - [x] **Start free trial sign-up (`/signup`)**: company details, organization ID check as you type, module picker (dependencies included, coming-soon modules shown but not selectable), set-up email; tenant admin Settings turns online sign-up on/off and sets the trial length (Default Trial Days); per-visitor and hourly limits, hidden bot field.
  - [ ] **Interactive Modular Pricing Calculator**:
    - [ ] Real-time toggles for each module (HRMS, PMS, Inventory, Sales, Purchasing, POS, Accounting, Recruitment, Fixed Assets, AI).
    - [ ] AI capability tier add-ons (AI Help, AI Documents, AI Actions, Full AI) with per-tier pricing.
    - [ ] Dynamic base plan + per-user + selected module add-on live total calculator.
    - [ ] Monthly vs. Annual discount selector.
    - [ ] Multi-currency price display (USD, EUR, ETB).
- [ ] **Payment Gateway Integrations**:
  - [ ] **LemonSqueezy Gateway**:
    - [ ] Hosted checkout for Credit/Debit cards, Apple Pay, Google Pay, and PayPal.
    - [ ] Webhook receiver for recurring subscription lifecycle (created, renewed, updated, cancelled).
    - [ ] Automated module feature flag activation upon successful webhook verification.
    - [ ] Customer self-service billing portal for managing payment methods and viewing tax receipts.
  - [ ] **Telebirr Gateway**:
    - [ ] Direct H5 / QR Code checkout for Ethiopian Birr transactions.
    - [ ] Instant callback validation and auto-provisioning of tenant module licenses.
- [ ] **Redesigned Tenant Admin Workspace (`tenant-admin_frontend`)**:
  - [x] Every catalog module listed on Create Tenant and Edit Tenant, with Select all available and Coming soon badges.
  - [ ] Visual module subscription manager: 1-click upgrade, add new modules, or add user seat licenses.
  - [ ] Invoices and payment receipts download center.
  - [ ] Platform usage metrics (storage, active users, API requests).

---

## 13. 🤖 AI Intelligence Module (`/ai`)

### Subscribable AI Capability Tiers
- [x] **AI Help (`ai.help`)**: Conversational assistant that answers questions about how to use Humanitas. Knows every page, route, button, and action in the system via the AI Knowledge Base.
- [x] **AI Document Creation (`ai.documents`)**: Generates formatted PDF and DOCX documents from database data. Supports user-uploaded sample/template documents — AI extracts the format structure and produces output in that exact layout.
- [x] **AI Actions (`ai.actions`)**: Executes system actions on behalf of the user if the user has the required permissions. Examples: "Approve all pending leave requests", "Create a purchase order for 500 units of Product X", "Run payroll for July 2026".
- [x] **Full AI Module (`ai.full`)**: All AI capabilities unlocked (Help + Documents + Actions).

### AI Knowledge Base (Always Up-to-Date)
- [x] Every page, route, button, and action in the system is registered in the `ai_knowledge_entries` table.
- [x] Registration includes: route path, page purpose, available actions, button locations and labels, required permissions, and step-by-step how-to instructions.
- [x] Knowledge base is updated automatically every time a new feature, page, or action is created or modified.
- [x] AI uses this knowledge to provide accurate contextual help, navigation guidance, and action execution.

### AI Chat / Help Interface
- [x] Conversational panel accessible from the global header AI button.
- [x] Users ask natural language questions about how to use the system.
- [x] AI responds with accurate step-by-step instructions, links to relevant pages, and descriptions of button locations.
- [x] Context-aware: AI knows which module the user is currently in and tailors responses accordingly.

### AI Action Executor
- [x] Receives natural language commands from the user.
- [x] Maps commands to system actions (create record, approve request, generate report, navigate to page).
- [x] **Permission enforcement (Two-Layer)**: AI verifies the user has both the AI capability tier permission (`use_ai`, `ai_actions`) AND the underlying RBAC business permission. Responds with explicit deny messages if either check fails.
- [x] **Zero fake action confirmation**: AI only reports success after the action tool returns a confirmed result.
- [x] **Strict zero-guessing**: AI always queries real database data; never fabricates or estimates any factual values.
- [x] Action types supported:
  - [x] CRUD operations on any entity (Create employee, Update product price, Delete draft PO).
  - [x] Approval workflows (Approve leave request, Confirm purchase order).
  - [x] Report generation (Generate sales report for Q3, Run trial balance).
  - [x] Navigation assistance (Open the inventory settings page, Show me all overdue invoices).
- [x] Execution audit trail: All AI-executed actions are logged in the system audit log with `executed_by: 'ai_on_behalf'` and the originating user ID.

### AI Document Preparation Engine
- [x] Generates professional formatted documents from tenant database data.
- [x] **Supported formats**: PDF (via WeasyPrint) and DOCX (via python-docx).
- [x] **Data access**: AI queries the tenant database through the Python calculation service to gather all required data.
- [x] **Template matching**: User can upload a sample document (PDF/DOCX). AI analyzes its structure (headers, tables, fonts, margins, logos) and generates new documents in that exact format with fresh data.
- [x] **Pre-built document types**:
  - [x] Payroll summary reports and individual payslips.
  - [x] Sales invoices and quotations.
  - [x] Purchase orders and delivery notes.
  - [x] Inventory stock reports and valuation summaries.
  - [x] Financial statements (P&L, Balance Sheet, Trial Balance).
  - [x] Employee contracts and offer letters.
  - [x] Attendance and leave summary reports.
- [x] **Custom freeform documents**: User describes any document in natural language, AI composes it from available data.

### Tenant AI Knowledge Vault (Policies, Proclamations & Legal Agreement RAG)
- [x] **File & Text Ingestion**: Tenant admins upload PDF, DOCX, TXT policy handbooks, employment agreements, and labor proclamations or write policies directly into the knowledge vault.
- [x] **Intelligent Auto-Chunking & Indexing**: Automatic section, article, chapter detection with token-bounded chunking and company/branch scoping.
- [x] **Strict Zero-Guessing RAG**: AI tool `search_company_knowledge` answers legal/policy queries strictly from verified uploaded company sources, providing exact document and section citations without hallucinating.
- [x] **Direct Citation Cards & Quick Prompts**: Chat responses display verified citation badges `[Reference: Document, Section, Page]` and quick policy prompt chips on web and mobile.

### Public Landing Page AI Assistant, Platform Knowledge & Support Ticketing
- [x] **Public Landing Page AI Copilot**: Floating interactive 24/7 AI platform assistant embedded on public landing pages in both Humanitas-ERP and Humanitas.
- [x] **Strict Zero-Guessing Grounding**: In-depth verified knowledge of all modules, architecture, SLA, pricing, trial, and tenant isolation with strict zero-guessing policy.
- [x] **HRMS Cross-Platform ERP Routing**: In HRMS (`Humanitas`), questions regarding ERP modules (Inventory, Sales, Purchasing, POS, Accounting) automatically direct the user to Humanitas ERP at `humanitas-erp.ziontech.tech`.
- [x] **Platform Knowledge & SaaS Provider Info UI (`/platform-knowledge`)**: Dedicated Tenant Admin management UI for SaaS provider corporate profiles, system facts, FAQs, and 1-click seeding.
- [x] **Human Support Center & Ticket Escalation (`/support-tickets`)**: Multi-origin ticketing system distinguishing `🤖 Created by AI on behalf` vs `👤 Tenant Direct` with KPI metrics, filters, and admin resolution notes.
- [x] **AI Autonomous Ticket Drafting & Confirmation**: If a question is beyond AI knowledge or user asks for human support, AI drafts a ticket card, prompts for confirmation with email, and submits on behalf of tenant with full conversation summary attached.
- [x] **Public Ticket Tracking**: Real-time ticket status tracking for prospective and active tenants by ticket number (`TICK-YYYYMM-XXXX`) and email.

### AI Settings (`/ai/settings`)
- [x] Enable/disable individual AI capability tiers.
- [x] Configure AI action execution limits (e.g., max records per bulk action).
- [x] AI response language preference.
- [x] AI document default branding (logo, colors, fonts for generated documents).

---

## 14. 🏠 Employee Self-Service Portal (`/self-service`)

- [x] **Unified "My HR" Dashboard**:
  - [x] Personal summary cards: leave balance, next payslip date, attendance streak, pending requests count.
  - [x] Quick-action shortcuts: Request Leave, Log Overtime, Submit Expense, View Payslip.
- [x] **Personal Payslip Center**:
  - [x] Payslip history viewer with month-by-month breakdown.
  - [x] Bulk PDF download of payslips by date range.
  - [x] Year-to-date earnings and deductions summary.
- [x] **Personal Attendance & Leave Tracker**:
  - [x] Attendance history calendar heatmap (present, late, absent, leave).
  - [x] Leave balance dashboard with accrual projections.
  - [x] Leave request submission with team calendar conflict visibility.
- [x] **Profile Self-Edit**:
  - [x] Employee-editable personal fields (address, phone, emergency contacts, bank details).
  - [x] Approval workflow for sensitive field changes (bank account, tax ID) requiring HR sign-off.
- [x] **Personal Tax & Benefits Portal**:
  - [x] Tax declaration submission and viewing.
  - [x] Benefits enrollment and current coverage summary.
- [x] **Self-Service Reports**:
  - [x] Personal attendance and punctuality summary.
  - [x] Personal leave usage and accrual history.
  - [x] Personal payslip and compensation trend chart.

---

## 15. 📂 Employee Document Vault & Letter Templates (`/hrms/documents`)

- [x] **Per-Employee Document Repository**:
  - [x] Centralized storage for contracts, certifications, ID copies, disciplinary records, and compliance documents.
  - [x] Document versioning with full audit trail (who uploaded, when, what changed).
  - [x] Role-based document access (HR full access, managers team-only, employees own-only).
- [x] **Document Expiry & Compliance Tracking**:
  - [x] Expiry date tracking for visas, certifications, medical exams, and licenses.
  - [x] Automated email/push reminders at 90, 60, 30, and 7 days before expiry.
  - [x] Missing required document alerts per employee (e.g., no signed contract on file).
- [x] **Template-Based Letter Generation Engine**:
  - [x] Pre-built templates: Offer letters, employment verification, experience certificates, warning letters, termination letters, salary certificates.
  - [x] Dynamic field merge from employee database (name, position, salary, dates, department).
  - [x] Tenant-branded letterhead with configurable logo, header, footer, and signature block.
  - [x] Digital signature capture for employee acknowledgment (physical upload + 3rd-party e-sign provider config: DocuSign, HelloSign, Adobe).
- [x] **Bulk Document Operations**:
  - [x] Bulk generation of letters (e.g., generate all employee tax certificates for year-end).
  - [x] Bulk download of employee documents by department or document type.
- [x] **Document Reports**:
  - [x] Document compliance dashboard (expired, expiring soon, missing required documents by department).
  - [x] Letter generation audit log with template used, generated by, and recipient.

---

## 16. 🚀 Onboarding & Offboarding Workflows (`/hrms/onboarding`)

- [x] **Onboarding Checklist Engine**:
  - [x] Configurable onboarding checklist templates per department, role, and employment type.
  - [x] Automated task assignment on new hire creation: IT provisioning, equipment allocation, badge creation, policy acknowledgment, workspace setup.
  - [x] Task assignee designation (HR, IT, Department Manager, Buddy/Mentor).
  - [x] Progress tracker with completion percentage and overdue task alerts.
- [x] **New Hire Welcome Portal**:
  - [x] Guided portal for new employees: document upload, policy acceptance, orientation video viewing, personal info completion.
  - [x] Digital contract signing with e-signature.
  - [x] Welcome packet with company handbook, org chart, and key contacts.
- [x] **Probation Management**:
  - [x] Probation period tracking with configurable duration per employment type.
  - [x] Automated review reminders at probation midpoint and end date.
  - [x] Probation outcome recording (Confirmed, Extended, Terminated) with supporting notes.
- [x] **Offboarding Workflow**:
  - [x] Configurable offboarding checklist: equipment return, access revocation, knowledge transfer, exit interview, final settlement.
  - [x] 1-Click employee separation with automated final pay calculation (remaining leave encashment, prorated salary, pending loans).
  - [x] Knowledge transfer task assignment and handover document tracking.
  - [x] Exit interview questionnaire with anonymous feedback option.
- [x] **Onboarding & Offboarding Reports**:
  - [x] Onboarding completion rates and average time-to-productivity by department.
  - [x] Offboarding checklist compliance report (percentage of items completed before last day).
  - [x] New hire retention rate at 30, 60, 90, and 180-day milestones.

---

## 17. ⚖️ Employee Grievance & Complaint System (`/hrms/grievances`)

- [x] **Grievance Submission Portal**:
  - [x] Formal grievance filing with category classification (harassment, discrimination, safety, policy violation, workplace conflict, compensation dispute).
  - [x] Anonymous complaint option with masked identity — only designated HR officers can view.
  - [x] Supporting evidence upload (documents, photos, screenshots).
- [x] **Investigation & Resolution Workflow**:
  - [x] Multi-stage lifecycle: `Filed` → `Acknowledged` → `Investigating` → `Resolution Proposed` → `Closed`.
  - [x] Assigned investigator and committee management with conflict-of-interest checks.
  - [x] Resolution tracking with escalation rules and SLA timers (e.g., acknowledge within 48 hours, resolve within 14 days).
  - [x] Confidential case file with restricted-access notes and attachments.
- [x] **Grievance Outcome & Follow-Up**:
  - [x] Resolution outcome recording with action items and responsible parties.
  - [x] Employee satisfaction feedback on resolution.
  - [x] Retaliation monitoring flag for sensitive cases.
- [x] **Grievance Reports**:
  - [x] Grievance volume and average resolution time analytics.
  - [x] Category breakdown and trend analysis by department and period.
  - [x] SLA compliance report (percentage resolved within target timelines).

---

## 18. 🏥 Benefits & Insurance Management (`/hrms/benefits`)

- [x] **Benefits Plan Catalog**:
  - [x] Plan types: medical insurance, dental, vision, life insurance, pension/retirement, housing allowance, transport allowance, education assistance.
  - [x] Multi-tier plan options per benefit type (e.g., Basic, Standard, Premium medical plans).
  - [x] Employer vs. employee contribution split configuration per plan.
- [x] **Employee Benefits Enrollment**:
  - [x] Eligibility rules engine based on tenure, grade, employment type, and department.
  - [x] Dependent management for family coverage plans (spouse, children, parents).
  - [x] Open enrollment period management with automated start/end notifications.
  - [x] Mid-year enrollment changes with qualifying life event documentation (marriage, birth, etc.).
- [x] **Benefits Integration with Payroll**:
  - [x] Automated payroll deduction calculation for employee benefit contributions.
  - [x] Employer contribution booking as payroll expense.
- [x] **Benefits Reports**:
  - [x] Benefits enrollment summary by plan type and department.
  - [x] Employer total benefits cost analysis by period.
  - [x] Dependent coverage breakdown report.
  - [x] Benefits utilization rate analysis.

---

## 19. 🎓 Training & Learning Management (LMS) (`/hrms/training`)

- [x] **Training Course Catalog**:
  - [x] Course creation with categories, description, prerequisites, capacity limits, and delivery method (in-person, online, blended).
  - [x] Training material uploads: videos, PDF documents, presentations, and quizzes.
  - [x] External training provider and venue management.
- [x] **Training Enrollment & Scheduling**:
  - [x] Employee self-enrollment and manager-nominated enrollment.
  - [x] Training calendar with session scheduling, instructor assignment, and room/venue booking.
  - [x] Waitlist management for oversubscribed sessions.
  - [x] Attendance tracking with check-in confirmation.
- [x] **Mandatory Compliance Training**:
  - [x] Compliance training assignments with due date enforcement per role, department, or regulation.
  - [x] Automated escalation for overdue mandatory training.
  - [x] Re-certification scheduling at configurable intervals.
- [x] **Certification & Skills Management**:
  - [x] Certification tracking per employee with expiry dates and automated renewal reminders.
  - [x] Skills matrix per employee with proficiency levels (Beginner, Intermediate, Advanced, Expert).
  - [x] Skills gap analysis against role requirements.
- [x] **Training Reports**:
  - [x] Training completion rates by course, department, and employee.
  - [x] Certification expiry forecast and compliance gap report.
  - [x] Training cost analysis and budget utilization.
  - [x] Skills matrix heatmap by department.

---

## 20. 🔄 360 Performance Reviews & Feedback (`/pms/reviews`)

- [x] **Review Cycle Management**:
  - [x] Configurable review cycles: quarterly, semi-annual, annual, or custom periods.
  - [x] Review cycle creation wizard with timeline, participants, and form selection.
  - [x] Automated launch and deadline reminders via email and push notifications.
- [x] **Multi-Source Feedback Collection**:
  - [x] Self-assessment questionnaire.
  - [x] Manager/supervisor review form.
  - [x] Peer feedback nominations and collection (configurable: 2-5 peers per employee).
  - [x] Direct report upward feedback (for managers being reviewed).
  - [x] Optional external stakeholder/client feedback.
- [x] **Review Forms & Competencies**:
  - [x] Review form builder with rating scales (1-5, 1-10, descriptive), competency matrices, and open-ended questions.
  - [x] Pre-built competency libraries (leadership, communication, technical skills, teamwork, innovation).
  - [x] Goal setting and alignment with organizational OKRs/KPIs.
- [x] **Calibration & Normalization**:
  - [x] Calibration sessions for manager alignment on rating distribution.
  - [x] Forced distribution/bell curve visualization with adjustment tools.
  - [x] Cross-department rating comparison dashboard.
- [x] **Performance Improvement Plans (PIP)**:
  - [x] PIP creation with specific goals, milestones, support resources, and timeline.
  - [x] Progress check-in scheduling with manager sign-off.
  - [x] PIP outcome recording (Completed Successfully, Extended, Terminated).
- [x] **Review Reports**:
  - [x] Review cycle completion status by department and manager.
  - [x] Performance distribution analysis (bell curve, rating breakdown by department/grade).
  - [x] Goal attainment rates and trend analysis across review cycles.
  - [x] Historical performance trend per employee (review-over-review comparison).

---

## 21. 💰 Expense Management (`/hrms/expenses`)

- [x] **Expense Claim Submission**:
  - [x] Employee expense claim form with category selection, amount, date, description, and receipt photo upload.
  - [x] AI-powered receipt OCR scanning for auto-extraction of vendor, amount, date, and category (via Python Engine).
  - [x] Multi-line expense reports grouping multiple expenses into a single submission.
  - [x] Draft saving and submission workflow.
- [x] **Expense Categories & Policies**:
  - [x] Configurable expense categories: Travel, Meals, Accommodation, Office Supplies, Client Entertainment, Transportation, Communication.
  - [x] Department and role-based spending limits per category.
  - [x] Policy rule engine: auto-flag expenses exceeding limits, require additional justification for high-value claims.
- [x] **Approval & Reimbursement**:
  - [x] Multi-tier approval workflow with configurable thresholds (e.g., <$100 auto-approve, <$500 Manager, >$500 Finance).
  - [x] Mileage and travel expense calculators with configurable per-km/per-mile rates.
  - [x] Reimbursement integration with payroll cycle (auto-add approved expenses to next pay run).
  - [x] Corporate credit card transaction reconciliation and matching.
- [x] **Expense Reports**:
  - [x] Expense summary by category, department, employee, and period.
  - [x] Budget vs. actual expense comparison by department.
  - [x] Reimbursement processing time and pending claims aging report.
  - [x] Top expense categories and policy violation frequency report.

---

## 22. 🖥️ Employee Asset & Equipment Tracking (`/hrms/assets`)

- [x] **Asset Registry**:
  - [x] Asset catalog: laptops, monitors, phones, tablets, vehicles, access cards, keys, uniforms, tools.
  - [x] Unique asset tags with QR code generation for physical labeling.
  - [x] Asset details: serial number, purchase date, warranty expiry, purchase cost, current condition.
- [x] **Asset Assignment & Lifecycle**:
  - [x] Asset checkout to employee with digital acknowledgment signature.
  - [x] Asset return workflow with condition assessment (Good, Fair, Damaged, Missing).
  - [x] Asset transfer between employees with full custody chain history.
  - [x] Automatic asset return enforcement during offboarding.
- [x] **Maintenance & Warranty**:
  - [x] Maintenance scheduling and service history logging.
  - [x] Warranty expiry tracking with automated reminders.
  - [x] Repair request submission and status tracking.
  - [x] Asset decommission and disposal workflow with write-off approval.
- [x] **Asset Reports**:
  - [x] Asset inventory summary by type, status, and assigned department.
  - [x] Asset assignment history per employee (all assets ever assigned).
  - [x] Warranty expiry and maintenance schedule forecast.
  - [x] Outstanding asset returns report (overdue check-ins).

---

## 23. 📊 Employee Pulse Surveys & Engagement (`/hrms/surveys`)

- [x] **Survey Builder**:
  - [x] Quick-deploy pulse survey builder with question types: rating scale, multiple choice, NPS, open text, matrix/grid.
  - [x] Survey template library with pre-built engagement, satisfaction, and culture surveys.
  - [x] Branching logic for conditional follow-up questions.
- [x] **Survey Distribution & Collection**:
  - [x] Anonymous response collection with aggregate-only reporting (minimum response threshold before results visible).
  - [x] Scheduled recurring surveys: weekly, monthly, quarterly, or one-time.
  - [x] Target audience selection: all employees, specific departments, grades, or locations.
  - [x] Multi-channel distribution: in-app notification, email, and mobile push.
- [x] **Engagement Analytics**:
  - [x] Employee Net Promoter Score (eNPS) tracking with historical trend line.
  - [x] Engagement index scoring with benchmarking against historical data.
  - [x] AI-powered sentiment analysis word cloud from open-text responses (via Python Engine).
  - [x] Action plan creation and tracking based on survey insights.
- [x] **Survey Reports**:
  - [x] Survey response rates by department, location, and grade.
  - [x] eNPS and engagement score trends over time.
  - [x] Question-by-question breakdown with comparative analysis across departments.
  - [x] Survey impact tracking: improvement measurement between survey cycles.

---

## 24. 📤 Bulk Import/Export Engine (`/settings/import-export`)

- [x] **Bulk Import**:
  - [x] CSV and Excel import for: employees, attendance records, leave balances, payroll adjustments, assets, training records.
  - [x] Import validation preview with error highlighting, row-by-row correction, and duplicate detection before committing.
  - [x] Downloadable import templates per entity type with column headers, data type hints, and example data.
  - [x] Incremental import support: update existing records or create new ones based on unique key matching.
- [x] **Bulk Export**:
  - [x] 1-click export of any data grid to CSV, Excel, and PDF with current filters and column selection preserved.
  - [x] Scheduled bulk exports with automatic delivery via email.
  - [x] Custom report builder: select fields, apply filters, and save as reusable export templates.
- [x] **Import/Export Governance**:
  - [x] Import/export audit log: who imported/exported what, when, with row count and status.
  - [x] Rollback capability for imports within a configurable time window.
  - [x] Permission-gated import/export by entity type (e.g., only HR Admin can import payroll data).

---

## 25. 🔔 Notification Engine — Email, In-App & Push (`/notifications`)

- [x] **Email Notification Service**:
  - [x] Centralized transactional email engine for: leave approvals/rejections, payroll ready, password resets, task assignments, review cycle launches, document expiry alerts, and grievance status updates.
  - [x] Email template engine with tenant branding: configurable logo, colors, header/footer, and reply-to address.
  - [x] HTML email rendering with plain-text fallback.
- [x] **In-App Notification Center**:
  - [x] Unified notification feed with read/unread status, category filters, and mark-all-as-read.
  - [x] Real-time WebSocket delivery for instant notification updates.
  - [x] Notification deep-links navigating directly to the relevant page/record.
- [x] **Mobile Push Notifications**:
  - [x] Firebase Cloud Messaging (FCM) integration for Android push notifications.
  - [x] Apple Push Notification Service (APNs) integration for iOS.
  - [x] Push notification payload with action buttons (Approve/Reject for leave, View for payslips).
- [x] **SMS for the whole system** (Settings -> SMS, `/settings/sms`):
  - [x] A default gateway: AfroMessage, GeezSMS, Twilio or any HTTPS gateway (URL, method, token header, JSON body with {to} {message} {sender}).
  - [x] A gateway per company and per branch: a company, or a branch, may have its own provider, sender name, API token and daily limit; a text goes through its branch's gateway, else its company's, else the default (a branch's own gateway switched off does not fall back). "Gateway for" picks the level; the Gateways table shows what each company and branch uses; a new own gateway starts empty (the token above it is never copied); "Use the gateway above" removes it. Only users with every company change the default; others only their own companies and branches. Every change is in the audit log (never the token); each text records its company, branch and gateway, and each gateway counts its own daily limit.
  - [x] API token encrypted (AES-256-GCM) and write-only; changing provider drops the old token and switches SMS off until the new one is entered.
  - [x] Ethiopian numbers normalised (09…/07… to +2519…/+2517…), landlines refused; GSM-7 and Amharic (UCS-2) length and SMS count.
  - [x] Send test SMS before switching on; daily limit; every message logged (sent, failed with the provider's reason, skipped and why).
- [x] **Customer messages** (Settings -> Customer messages, `/settings/customer-messages`):
  - [x] Per event (invoice, credit note, debit note, payment receipt, cancellation, payment reminder, POS sale): email and/or SMS, editable SMS wording with placeholders and a live preview; a customer with both an email and a mobile gets both.
  - [x] Send automatically (each event once per channel; documents once MoR registered them; cancellations only of documents the customer got) or from the document with Send to customer.
  - [x] Public links: invoice, credit/debit note and receipt pages (MoR layout with IRN, RRN and QR) the customer opens without signing in, prints or saves as PDF; token of 256 bits, only its hash stored, revocable, expiry, views counted, never indexed; fits a phone screen.
  - [x] POS: optional customer phone on the payment screen; one SMS with the invoice and receipt once MoR registered both (the invoice alone after 5 minutes if the receipt is held up, then the receipt); walk-in sales without a phone are not texted.
  - [x] Payment reminders from Receivables follow-up go by SMS too.
  - [x] Every message logged with the document, customer, channel, status and who sent it.
- [x] **User Notification Preferences**:
  - [x] Per-user configurable preferences: per notification category, per channel (email, push, both, none).
  - [x] `user_notification_preferences` PostgreSQL table with unique `(user_id, category)` constraint.
  - [x] `GET /notifications/preferences` — returns permission-filtered categories + saved channels.
  - [x] `PUT /notifications/preferences` — upsert single preference.
  - [x] `PUT /notifications/preferences/bulk` — batch save all preference changes.
  - [x] 18 notification categories mapped: 9 employee-level, 5 manager-level, 4 admin-level.
  - [x] Permission-filtered: employees only see categories relevant to their role; admins see all.
  - [x] `NotificationPreferencesPage.tsx` — grouped category matrix, channel pill selector, batch save.
  - [x] Route `/settings/notifications` + redirect from `/notifications/preferences`.
  - [x] Link from existing `NotificationSettings.tsx` to per-category page.
  - [x] `useNotifications.ts` TanStack Query hook with `getAuthHeaders()`.
  - [x] Flutter `NotificationSettingsScreen` — permission gate, grouped ListView, animated channel pills.
  - [x] Flutter widget tests: 4/4 passing in both repos.
  - [x] AI permission permissions seeded: `use_ai`, `ai_help`, `ai_documents`, `ai_actions`, `ai_full`, `view_notification_preferences`, `manage_notification_preferences`.
  - [x] AI & Notification permissions in `AccessControl.tsx` (tenant-level capability management).
  - [x] Notification digest mode: instant delivery vs. daily/weekly summary email.
- [x] **Automated Employee Birthday Greetings & Colleague Celebration Alerts**:
  - [x] Automated employee birthday greeting emails (`birthday-greeting.hbs` Handlebars template with brand styling and warm wishes).
  - [x] Daily 8:00 AM celebration cron service (`BirthdayGreetingsCron` with scheduled dispatch).
  - [x] Automated colleague celebration alert broadcasting (in-app, push, and notification feed alert to wish the employee a happy birthday).
  - [x] Default active celebration settings with tenant-level deactivation toggle (`GET` / `PUT` `/notifications/settings/birthday`).
  - [x] Birthday notification categories registered in notification preferences (`birthday_greeting`, `colleague_birthday_alert`) across web and mobile.
- [x] **Notification Reports**:
  - [x] Notification delivery rates and failure tracking by channel.
  - [x] User notification preference distribution summary.
  - [x] Email bounce and open rate analytics.
- [x] **Notifications for every ERP module** (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM):
  - [x] 24 module categories shown in Notification preferences on web and mobile, grouped by module (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM); only for modules in the tenant's package (with the modules they bring along) and for users with the permission.
  - [x] Events checked every minute and sent once per record (the first run remembers what already existed, so nothing old floods in): critical vehicle alarms, driving alerts bundled per vehicle per day with a count, tracker offline, rental timesheets to approve, purchase orders to approve, goods received, 3-way match differences, orders confirmed, deliveries done, payments received, e-invoices MoR refused or could not take, transfers assigned, stock counts to approve, leads and opportunities assigned.
  - [x] Daily digests from 8:00 local time, one per person per category with the count and the first items: maintenance due, vehicle documents expiring, rental returns, vendor bills due, invoices overdue, low stock per warehouse, late transfers, quotations expiring tomorrow, CRM activities due, deals stuck in a stage.
  - [x] Recipients: the people named on the record (salesperson, buyer, owner, assignee, warehouse manager) and holders of the permission within the record's company and branch; the person who made the change is not told.
  - [x] Each person's channel per category applies: in-app, push, email (`module-alert.hbs`, now shipped with the build) or off.
  - [x] Preferences read the tenant's package from the master database (as the module guard does), so ERP categories show for ERP tenants.
  - [x] Tests: categories, permissions and modules checked against the code; recipients, scope, digest text and bundling; a database run of every event and digest (sent once, bundled, off respected).
  - [ ] Quiet hours per person (hold non-critical push at night).
  - [ ] Tapping a push on the phone opens the record in the app.

---

## 26. 🌍 Multi-Language (i18n) & Localization Support

- [ ] **Frontend Internationalization**:
  - [ ] i18n framework integration with language switcher accessible from user profile/settings.
  - [ ] All UI labels, messages, error texts, and placeholders stored in translation files.
  - [ ] Right-to-Left (RTL) layout support for Arabic, Hebrew, and Farsi.
- [ ] **Language Packs**:
  - [ ] Pre-packaged language packs: English, Amharic (አማርኛ), Arabic (العربية), French (Français), Spanish (Español).
  - [ ] Tenant-configurable default language with per-user override.
  - [ ] Community translation contribution portal for additional languages.
- [ ] **Localization & Formatting**:
  - [ ] Date format localization per locale (DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD).
  - [ ] Number and currency format localization (decimal separators, thousands grouping, currency symbol placement).
  - [ ] Multi-currency payroll support: configurable country-specific tax brackets, pension rules, and statutory deductions beyond Ethiopian defaults.
- [ ] **Local Languages & Calendars**:
  - [ ] Amharic, Afaan Oromo, Tigrinya, Somali and Swahili UI translations, plus Arabic with right-to-left layout.
  - [x] Calendar preference per user (Ethiopian or Gregorian): Settings → Appearance → My calendar on the web, Profile → My calendar in the app, saved on the server (`GET`/`PATCH /users/me/preferences`) so every device uses it; date pickers open in that calendar.
  - [x] Date pickers show both dates side by side (each Gregorian day with its Ethiopian date, and the reverse; Pagume included), switchable between the two calendars, on every date field of the web app and the mobile app.
  - [ ] Every date shown in lists, records and the Calendar page in the person's calendar, with the other one beside it.
  - [x] Ethiopian ↔ Gregorian date conversion (leap Pagume, new year on 11/12 September) and amounts in words in English and Amharic, shared by web and mobile; printed MoR documents show both dates.
  - [ ] AI features (voice agent, captions, transcripts) in the same languages (§31, §32).

---

## 27. ⚙️ Humanitas Global Engineering & Architecture Directives

To maintain unwavering code quality, security, and zero-rework consistency during development, the following principles are strictly enforced across every prompt and file edit:

```markdown
# Humanitas Global Engineering & Architecture Directives

1. ZERO-TRUST ACCESS CONTROL ON 100% OF ENDPOINTS & ACTIONS:
   - NEVER leave any controller, route, mutation, query, or UI action button unprotected.
   - Every single backend endpoint MUST be guarded from day one with `@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)` and `@RequirePermissions('permission.name')`.
   - Every UI view and action button MUST check `hasPermission('permission.name')` and `isModuleSubscribed('module_name')`.
   - Never implement features with "temporary bypasses" or plan to add permissions later.

2. MANDATORY PACKAGE & SUBSCRIPTION MODULE GATING:
   - All modules (HRMS, PMS, Inventory, Sales, Purchasing, POS, Accounting, AI, Recruitment, Fixed Assets) are bound to tenant package subscriptions and tenant admin module selections.
   - AI capabilities are further sub-gated by capability tier (ai.help, ai.documents, ai.actions, ai.full).
   - If a tenant has not subscribed to a module or if it's disabled in their package, the backend MUST reject requests with HTTP 403 Forbidden, and the frontend MUST hide all associated routes, navigation items, and permission checkboxes.

3. COMPLETE ONE-PASS END-TO-END INTEGRATION (NO BACK-AND-FORTH REWORK):
   - When building any module, implement the full vertical slice in a single pass:
     * Database entities & schema migrations
     * DTO validation & business logic services
     * Python calculation engine integration (if math/aggregations involved)
     * Controllers with full ModuleGuard and RBAC permissions
     * Dynamic permission registry entries in the Access Control module
     * Frontend responsive UI using the established Design System with data grids, forms, and permission checks
     * AI Knowledge Base registry update (document all new routes, buttons, actions, and capabilities)

4. DESIGN-FIRST DEVELOPMENT:
   - The Enterprise UI/UX Design System, layout shell, and navigation architecture are built FIRST (Phase 1) before any module work begins.
   - Every module built afterward MUST use the established design tokens, layout components, data grid system, form components, and navigation dock — no ad-hoc or one-off styling.
   - Every new page, table, form, and modal MUST use the shared design system components — never raw HTML or inline styles.

5. AI KNOWLEDGE SYNCHRONIZATION:
   - Every time a new page, route, button, action, or feature is created or modified, the AI Knowledge Base MUST be updated with: route path, page purpose, available actions, button locations, required permissions, and step-by-step how-to instructions.
   - The AI module must always have complete, up-to-date knowledge of every part of the system.

6. DUAL-REPO SYNC DISCIPLINE:
   - All development happens in `Humanitas-ERP`.
   - When changes touch HRMS, PMS, or Chat/Messaging modules, those same changes MUST also be applied to the original `Humanitas` repo.
   - ERP-only modules (Products, Inventory, Purchasing, Sales, POS, Accounting, AI) are NEVER synced to `Humanitas`.

7. PYTHON CALCULATION SERVICE DELEGATION:
   - ALL heavy financial calculations, FIFO/AVCO inventory valuations, sales/purchase tax rules, payroll band equations, and KPI scores MUST be calculated in the Python service (`calculation_service`).
   - AI document generation (PDF/DOCX) rendering MUST also be handled by the Python service.
   - Never write raw financial or inventory valuation math directly inside NestJS controllers or frontend components.

8. SHELL COMPATIBILITY:
   - All proposed terminal commands MUST be 100% compatible with Windows PowerShell.
   - Do NOT use Bash-specific builtins (like 'export FOO=bar', 'touch', or raw 'rm -rf' without PowerShell syntax).

9. MULTI-TENANCY DATA INTEGRITY:
   - All tenant queries MUST run through `DatabaseService.getTenantConnection(databaseName)` or `getTenantConnectionById(tenantId)`.
   - Never use raw unsanitized SQL. Always use TypeORM parameterized queries.
   - Keep schema updates tracked in `TenantMigrationService`.

10. ENTERPRISE UI/UX FIDELITY:
    - Always follow the Dynamics 365 App Launcher & Contextual Dock navigation paradigm established in Phase 1.
    - Keep forms clean with consistent input validation, numeric formatting, and currency symbols.
    - Every new page, table, form, and modal MUST use the shared design system components — never raw HTML or ad-hoc styles.

11. FULL MOBILE PARITY:
    - Every feature, page, report, and action built on the web frontend MUST have a corresponding mobile implementation in `humanitas_mobile` / `humanitas-ERP_mobile`.
    - Mobile builds happen alongside web builds — not as a separate phase.

12. PER-MODULE REPORTING:
    - Every module MUST include a dedicated Reports sub-section with relevant charts, KPIs, and exportable data summaries.
    - Never ship a module without its reporting dashboard.
```

---

## 28. 🧩 Modular Packaging, Licensing & Deployment (`/platform/modules`)

> Goal: any customer can buy **one, two or any combination** of modules — as SaaS, as a dedicated cloud, or installed on **their own server that they own** — from the same codebase.

- [ ] **Module Manifest Standard** (every module ships one `module.json`):
  - [ ] Key, version, hard dependencies (`depends`), optional integrations, permissions, tenant migrations, menus/routes, settings schema, reports, timeline event types, quick-create forms, AI tools and MCP tools.
  - [ ] Hard dependencies resolved automatically at subscription time (e.g. Inventory pulls in Products); dependency graph validated in CI (no cycles, no undeclared imports between modules).
  - [ ] Semantic versioning per module with a compatibility range against the platform core.
- [ ] **Bridge (Integration) Modules — auto-activated** (the Odoo `auto_install` pattern, e.g. `sale_stock`, `pos_sale`):
  - [ ] All cross-module logic lives in bridge modules (`sales_inventory`, `pos_sales`, `purchase_inventory`, `inventory_accounting`, `crm_voip`, `sales_delivery`, `delivery_fleet`, `ecommerce_inventory`, `hr_fleet`, …), never inside a base module.
  - [x] A bridge switches on automatically when all of its parent modules are active and switches off cleanly when one is removed — data is kept, features are hidden.
  - [ ] Every base module works fully standalone; CI tests each module alone and with each of its bridges.
- [ ] **Event & Contract Layer between modules**:
  - [ ] Domain events (`sales.order.confirmed`, `inventory.stock.moved`, `voip.call.ended`, `fleet.geofence.exited`, …) on an internal event bus with an outbox table (no lost events).
  - [ ] Versioned event and API contracts; a module only talks to another through its public service interface or events — never its tables.
- [ ] **Commercial Packaging**:
  - [ ] Sell any module alone or in suites: Retail (Products + Inventory + POS + Accounting), Trade (Products + Inventory + Purchasing + Sales + Accounting), Contact Center (VoIP + CRM + AI), Logistics (Delivery + Fleet), Manufacturing (Products + Inventory + Manufacturing + Purchasing + Accounting), People (HRMS + PMS).
  - [ ] Pricing meters per module, per seat and per usage (call minutes, AI tokens, GPS devices, SMS, storage).
  - [ ] Per-module trials, upgrade/downgrade with proration, usage dashboard for the tenant.
- [ ] **Deployment Targets (same codebase)**:
  - [ ] Multi-tenant SaaS (current).
  - [ ] Dedicated single-tenant cloud.
  - [ ] Customer-owned on-premise: Docker Compose or Kubernetes (Helm) bundle containing only the licensed modules; one-command installer; air-gapped install option.
  - [ ] Signed offline license file (modules, seats, expiry) verified without internet, with grace period and renewal by file or online.
  - [ ] On-prem update channel: signed releases, automatic migrations with pre-update backup and one-click rollback.
  - [ ] Tenant move SaaS ⇄ on-prem (full export/import with integrity check).
- [ ] **Extension SDK & Marketplace**: third-party modules use the same manifest, sandboxed permissions and a review process.

---

## 29. 🔗 In-Context Action Framework — "Finish the Task Without Leaving the Page"

> Example: a cashier in **POS** (or a rep in **Sales**) searches for a product that does not exist. If the tenant has the Products module and the user has `products.create`, they create it right there — name, price, tax, barcode scan — and it lands in the cart. No page change, no lost work.

- [ ] **Quick-Create Anywhere (permission-aware)**:
  - [ ] Every relation picker (product, customer, vendor, employee, vehicle, driver, warehouse, location, account, tax, UOM, category, project, …) offers type-to-search, **"Create '…'"** in one step, **"Create & edit…"** (full form in a side drawer) and **"Search more…"** (advanced search dialog).
  - [ ] Shown only when the target module is subscribed **and** the user has its create permission; otherwise **"Request creation"** sends a pre-filled request through the Approval Engine to someone who can.
  - [x] The new record is selected in the original field automatically; the original form keeps all unsaved input.
  - [ ] Built-in flows: POS/Sales → new product → added to cart/line · Sales → new customer with credit-limit check · Purchase → new vendor/product · Expense → new category · Delivery → new address with map pin · Fleet → new driver · CRM → new company/contact.
  - [x] **Customer while selling** (sales orders and invoices, web and app; POS and Accounting use the same field): search, **Create "…"** in one step or **Create & edit…** beside the page with TIN, VAT number and the full MoR address; sellers need only `create_customers_while_selling`.
  - [x] **What the sales type needs is filled in on the page**: B2B, B2G and G2B need the 10-digit TIN, a MoR region and the city, EXP the TIN and city, B2C/G2C/G2G nothing; the missing fields show under the customer with Save (`edit_missing_customer_details`, empty fields only; changing set data needs `edit_contacts`). A draft takes the customer's details again on save and when posted; an order cannot be confirmed and an invoice cannot be posted until they are there, with a message naming what to add.
  - [ ] Duplicate guard during quick-create (similar names, phones, emails, barcodes shown before saving).
- [x] **Side Peek & Stacked Drawers**: open any linked record (customer, invoice, product, stock, call, vehicle) in a right-side drawer; drawers stack with a breadcrumb; `Esc` returns to where the user was with state intact.
- [ ] **Smart Buttons (related counters)** on every record across subscribed modules (Orders 12 · Invoices 8 · Calls 5 · Deliveries 3 · Tickets 1); each opens in a drawer.
- [ ] **Inline actions on any record**: call (VoIP or app), video call, chat, email, SMS, WhatsApp, schedule activity, create task, create quote/order, register payment, print/send — each gated by module subscription and permission.
- [ ] **Embedded cross-module widgets**: stock availability and margin on Sales/POS lines, customer balance and credit on POS/Sales, live vehicle position on deliveries, softphone panel on CRM/Sales/POS/Support.
- [ ] **Command palette actions in context** (`Ctrl/Cmd + K`): "create invoice for this order", "call this customer", "assign this delivery to Abebe".
- [ ] **Inline grid editing** with validation and undo; bulk actions without leaving the list.
- [ ] **Draft safety**: auto-saved drafts on every form, leave-page warning, draft recovery after a crash or lost connection.
- [ ] **Developer contract**: one shared `EntityPicker` + `QuickCreateRegistry` + `RecordDrawer` (web and Flutter). A module registers its quick-create form once and every other module gets it automatically — no copy-paste.

---

## 30. 🕒 Universal Activity Timeline & Interaction Log

> Every action and status change is time-stamped. For a lead: 1st call (scripted, recorded, transcript, AI summary), 2nd call, email, WhatsApp, meeting, quote sent — all on one timeline with date, channel, direction, who, and what was said.

- [ ] Every business record (lead, contact, account, deal, order, invoice, PO, product, delivery, vehicle, employee, candidate, ticket, project, task) has a timeline panel.
- [ ] **Automatic, immutable, time-stamped entries**: creation, every tracked field change (old → new, who, when, through UI/API/AI/MCP), stage changes with time-in-stage, approvals, generated documents.
- [ ] **Interaction log (touchpoints)**: channel (VoIP call, app voice call, video call, email, SMS, WhatsApp, chat, meeting, visit), direction, sequence number (1st, 2nd … contact), start/end time, duration, outcome/disposition, participants, user, description.
- [ ] **Attachments on interactions**: call or video recording, transcript, AI summary, call script used (with version and answers per step), files, screenshots.
- [x] Manual entries for past interactions (backdated, flagged in the audit trail).
- [ ] **Scheduled activities**: call, meeting, email, to-do with due dates, reminders, overdue badges and **activity plans** (multi-step sequences assigned in one click).
- [ ] Internal notes vs. customer-visible messages, @mentions, followers with per-event notification preferences.
- [ ] Filters (channel, user, type, date), search, export; roll-up view on parent records (an account shows its contacts' interactions).
- [ ] Privacy: recording consent flags, per-tenant retention policies, PII redaction in transcripts, legal hold.
- [ ] One shared `activity_events` service used by all modules; modules only emit events (works standalone and on-prem).

---

## 31. 📹 Unified Communications — Voice & Video Calls in Chat (`/chat`)

- [x] 1-to-1 and group **voice calls**; 1-to-1 and group **video calls** (web + mobile): call buttons in direct chats and groups (not channels), ringing on every window and phone of the person (answered on one, the others stop), answer with or without video, decline, 45 s then missed, busy when already in a call; peer to peer (WebRTC mesh, up to 8 people) signalled over the chat socket and passed only between the call's members; STUN, and TURN relay with per-user short-lived credentials (TURN_URLS + TURN_SECRET); the call leaves a line in the chat (Missed voice call, Video call · 3:12) and a call_sessions row.
- [x] In-call: mute, camera off/on in a video call, hang up, call timer, who is muted, **chat with the people in the call** (web: a chat panel in the call window; mobile: the call shrinks to a bar and the conversation opens).
- [x] **Screen sharing** from the web in a video call (screen, window or tab, in place of the camera without reconnecting; the browser's Stop sharing puts the camera back), shown whole to everyone on web and mobile with "… is sharing their screen".
- [x] **Screen sharing from the mobile app** in a video call: Android asks, then a foreground service ("Sharing your screen" notification) keeps the capture allowed; iPhone shares the app's own screen; the camera comes back when sharing stops.
- [ ] Sharing the whole iPhone screen (other apps too) through an iOS broadcast extension.
- [x] Switch freely during a call: turning the camera on makes it a video call, turning it off makes it voice-only — per participant, without reconnecting.
- [ ] Screen sharing alongside the camera (both at once) with presenter control.
- [ ] Media architecture: peer-to-peer for small calls, self-hostable SFU (LiveKit or mediasoup) for groups, TURN relay for restrictive networks, adaptive bitrate and a low-bandwidth audio-only mode.
- [x] **External guest links**: secure invite link (expiry, optional PIN, lobby/waiting room, host admits) for people outside the platform, in the browser, no account needed (`/call/guest/:tenantId/:token`, guest lobby, host invite/admit, and WebRTC audio/video join).
- [x] Scheduled meetings from Calendar, Chat, CRM, Recruitment (interviews), Projects — link generated automatically (`/chat/meetings`, Schedule buttons in Calendar, Chat, and record actions, plus mobile Meetings screen).
- [~] In-call: mute, raise hand, reactions, chat, participant list, host controls (mute all, remove, lock), background blur, noise suppression, picture-in-picture, device switching, network-quality indicator. Done (web): mute, raise hand, reactions, participant list, host controls (mute all, remove, lock), noise suppression, picture-in-picture, camera/microphone switching, network quality. Not yet: background blur, in-call chat panel, the mobile app's buttons.
- [ ] Recording with consent notice; AI transcript, summary and action items posted to the linked record's timeline (deal, ticket, project, candidate).
- [x] **Calls ring with the app closed**: push (Firebase) to everyone rung; Android shows a full-screen incoming-call screen (Answer opens the app straight into the call, Decline tells the caller), which goes away when the call is answered elsewhere, declined or over; iPhone gets a call notification with sound.
- [x] TURN relay ready to run: a coturn service in docker-compose (off until COMPOSE_PROFILES=turn), per-user short-lived credentials, no relaying into private networks.
- [ ] Native CallKit screen on iPhone with the app closed (needs an Apple VoIP push certificate and PushKit).
- [x] Call history page and missed-call notifications (`/chat/calls` on web, Call History screen on mobile, and missed-call notifications).
- [ ] Live captions and translation (Amharic, Afaan Oromo, Tigrinya, Swahili, English, Arabic …) — AI tier.
- [x] "Start a call about this record" from any record — logged to that record's timeline (`RecordActionSlot` Call & Schedule buttons on Contacts, CRM Leads, CRM Opportunities, Recruitment interviews, and Projects).
- [ ] End-to-end encryption option for 1-to-1 calls; recordings encrypted at rest.
- [ ] Full mobile parity (Flutter).

---

## 32. ☎️ VoIP, Cloud PBX & AI Contact Center (`/voip`)

- [x] **Provider-agnostic telephony layer**:
  - [x] SIP trunk connectors: **Ethio Telecom** (SIP / hosted PBX), **Safaricom** (Kenya and Ethiopia), **Twilio** (Programmable Voice / Elastic SIP), Telnyx, Vonage, Africa's Talking, Plivo, and generic SIP for any carrier.
    - [x] Shipped adapters: generic SIP over WebRTC (Ethio Telecom / Safaricom / Asterisk / 3CX / FreePBX / Yeastar / Grandstream via WSS), Ethio Telecom SIP, Safaricom SIP, Twilio Programmable Voice, Africa's Talking Voice, Telnyx (Ed25519 + 5-min replay check), Vonage (HS256 JWT + `payload_hash`), GSM Gateway, and PBX Connector with encrypted per-company credentials and connection testing.
  - [x] Connect an existing PBX (Asterisk/FreePBX, 3CX, Yeastar, Grandstream) over SIP or AMI/ARI.
    - [x] WebRTC (WSS) trunk registration and signed webhook ingestion for Asterisk/FreePBX, 3CX, Yeastar, and Grandstream.
  - [x] One adapter interface (dial, answer, transfer, record, DTMF, events) — modules never depend on a specific carrier.
  - [ ] Self-hostable media/PBX core (FreeSWITCH or Asterisk) for on-prem; managed mode for SaaS.
  - [x] Number management: DIDs, toll-free and short codes per company/branch/team; caller ID rules; least-cost routing and automatic failover between providers.
    - [x] Shipped: company/branch/team DID, toll-free, and short-code assignment, outbound caller-ID rules, and LCR routes with automatic provider failover.
- [ ] **Softphone everywhere**: WebRTC softphone on web and mobile, SIP desk-phone registration, click-to-call on every phone number in every module, **screen pop** on incoming calls showing the matching customer/lead/order/delivery with quick actions.
  - [x] Shipped on web: floating WebRTC softphone dock (`sip.js`) on every page with dial pad, mute, hold, transfer, DTMF, timer, recent calls, missed-call badge, incoming-call screen pop with one-click `RecordDrawer`, and click-to-call (`phone.actions` slot on Contacts & CRM Leads).
- [ ] **Mobile Phone Calling — no VoIP needed (Phone Companion mode)**:
  - [x] Companies without VoIP use dedicated company phones (normal SIM lines) with the Humanitas mobile app; every call still lands on the customer, lead, case or order timeline.
  - [x] Phone ↔ PC pairing: the phone and the employee's web session are linked; on every incoming or outgoing call the PC shows a screen pop with the matching customer, lead, case or order, so the employee works the case on the PC while talking on the phone.
  - [x] Click-to-call from the PC: calling from a record on screen rings out through the paired phone (push to the app → native dialer).
  - [x] Android (recommended for dedicated phones): the app can be the default phone app, the Google Play-compliant way to read call activity (numbers, direction, duration, missed calls, live call state); or it is distributed privately to company devices (Managed Google Play / MDM) under Play's business-CRM exception, subject to Play review.
  - [x] Android call audio: automatic import of the phone's built-in call-recorder files (Samsung, Xiaomi, Google Phone where available), matched to the call by number and time; speakerphone + microphone recording as fallback; never through the Accessibility API (prohibited by Google Play for call recording).
  - [x] iPhone: iOS gives apps no access to cellular call audio or call history, so the app offers a one-tap post-call "Log this call" sheet, a voice note dictated right after the call, and import of the iPhone's own call recording/transcript through the Share Sheet.
    - [x] Shipped opt-in Phone Companion mode on mobile: QR pairing with PC, post-call "Log Call" sheet with dictated voice note, native dialer click-to-call, and `VoipCallsScreen`.
  - [ ] AI after every call: transcript (Amharic, Afaan Oromo, Tigrinya, English …), summary, sentiment and action items; creates or updates the case, lead, ticket or order with the right fields; attaches audio and transcript to the timeline interaction (channel `cellular_call`, client `mobile_app`); schedules follow-ups — with a review-before-save option.
  - [x] Recording consent per tenant policy: consent prompt or announcement, per-call consent flag, recording off where not allowed.
  - [x] Offline-safe upload: recordings and call records queue on the phone and upload when online (Wi-Fi-only and battery-saver options).
    - [x] Shipped: call records and recordings queue offline in `SharedPreferences` and flush when online with Wi-Fi-only and battery-saver preferences and idempotent `client_ref`.
  - [x] Available to every module through bridges: CRM (sales calls), Sales/POS/Online Store (phone orders), Support (cases), Delivery (driver ↔ customer), Recruitment (phone screens), Accounting (collection calls).
    - [x] Shipped: `crm_voip`, `sales_voip`, `invoicing_voip`, `pos_voip`, `recruitment_voip`, and masked Delivery bridge (`voip.call.ended` hook).
- [x] **GSM gateway option (SIM lines → VoIP without a telecom SIP contract)**: connect a GSM/4G VoIP gateway (Yeastar TG, GoIP, Dinstar …) holding ordinary Ethio Telecom or Safaricom SIM cards; calls then get every VoIP feature — server-side recording, IVR, queues, AI voice agent — at mobile tariffs.
- [x] **PBX features**: extensions, ring groups, drag-and-drop IVR (multi-language, business hours, holidays), queues with skills-based routing, voicemail with transcription, blind/attended transfer, hold music, conference/merge, park/pickup, DND, follow-me to mobile.
  - [x] Shipped: per-user extensions (encrypted SIP credentials + short-lived softphone endpoint), ring groups, skills-based queues, drag-and-drop IVR builder, voicemail + AI hook, blind/attended transfer, hold, DND, follow-me, and business hours checked against Ethiopian `holidays`.
- [x] **Recording & compliance**: rules per queue/user, consent announcement, pause during card payments, encrypted storage, retention policies.
  - [x] Shipped: per-company, per-queue, and per-user recording policy (`off` / `all` / `on_demand`), consent announcement flag, pause during card payments, AES-256-GCM encrypted storage (`view_call_recordings` / `delete_call_recordings`), and retention-day cleanup cron.
- [x] **Contact center**: agent states (available/busy/wrap-up), wallboards, live monitoring, supervisor whisper/barge, scheduled callbacks, outbound campaigns (preview, progressive, predictive) with do-not-call lists, after-call forms, dispositions and SLAs.
  - [x] Shipped: live WebSocket agent states (`available` / `busy` / `wrap_up` / `offline`), SLA wallboard, supervisor listen/whisper/barge monitoring, scheduled callbacks, outbound preview/power campaigns with DNC list, wrap-up codes, and call dispositions/notes.
- [ ] **AI Voice Agent** (AI tier):
  - [ ] Answers calls 24/7 or on overflow, in Amharic, Afaan Oromo, Tigrinya, Swahili, English, Arabic …; handles interruptions; hands over to a human with a summary.
  - [ ] **Takes orders by phone**: identifies the caller, checks products, stock and prices, creates the Sales/POS/online order, sends a payment link (telebirr, M-Pesa, card), and books a delivery slot when Delivery is subscribed.
  - [ ] Answers order status, delivery ETA (from Delivery/Fleet), invoice balance, appointment booking and FAQs from the Knowledge Vault.
  - [ ] **Creates/updates CRM leads automatically** from the conversation: name, company, need, budget, timeline, sentiment, next step.
  - [ ] Guardrails: reads the order back for confirmation before committing, per-tenant limits, permissioned tools only, full audio + transcript on the timeline, `executed_by: ai_on_behalf` audit.
- [x] **AI Copilot for human agents**: live transcription, suggested answers, script guidance, auto-filled after-call form, automatic summary to the timeline.
- [x] **Bridges into modules**: CRM (sales calls, lead auto-fill, cadences), Sales & POS (phone orders), Online Store, Delivery (masked driver ↔ customer calls), Support tickets, Recruitment (phone screens), Accounting (collection calls in dunning), Fleet (driver hotline, alert calls).
- [x] SMS and WhatsApp from the same numbers where the provider supports it.
- [x] Analytics: volumes, average handle time, first-call resolution, abandonment, wait time, agent performance, cost per provider, AI containment rate.
  - [x] Shipped: call volumes by day/agent/direction, answered/missed/abandoned counts, FCR %, abandonment %, average handle and wait time, calls per contact, and CSV export.
- [x] Usage metering for billing: minutes per provider, recording storage, AI minutes.

---

## 33. 🔌 MCP & Open AI Connectivity (`/settings/ai-connections`)

> Customers can connect **any AI they want** (Claude, ChatGPT, Gemini, Copilot, or their own local model) to their Humanitas data — safely, with the same permissions as the user.

- [ ] **Humanitas MCP Server** (remote, Streamable HTTP, MCP spec `2026-07-28`, stateless and horizontally scalable; SaaS and on-prem):
  - [ ] OAuth 2.1 authorization with per-user consent and tenant-admin approval of client apps; scopes mapped to RBAC permissions and module subscriptions — an AI can never do more than its user.
  - [ ] Tools generated from module manifests (one registry shared with the built-in AI Action Executor): search/read records, create/update with validation, run reports, approvals, start a call, send SMS — only for subscribed modules.
  - [ ] Resources (records, reports, documents, Knowledge Vault) and prompts (module playbooks).
  - [ ] Destructive actions require explicit human confirmation; optional read-only mode; rate limits; per-client token revocation.
  - [ ] Full audit of every MCP call (client, user, tool, arguments, result) for admins, with anomaly alerts.
- [ ] **MCP client for the built-in AI**: tenant admins connect external MCP servers (Google Drive, Slack, GitHub, banks, e-commerce, …) to an allow-list the Humanitas AI may use.
- [ ] **Bring your own model**: provider per capability (OpenAI, Anthropic, Google, Azure, or local Ollama/vLLM for on-prem), keys stored encrypted, cost tracking per tenant.
- [ ] **One tool registry → three surfaces**: MCP tools, public REST API (OpenAPI docs) and webhooks stay in sync automatically.
- [ ] **AI Agent Builder**: tenants create agents (sales assistant, collections agent, HR helpdesk, delivery dispatcher) with chosen tools, knowledge and channels (chat, voice, WhatsApp, website).

---

## 34. 🛍️ Online Store & Omnichannel Ordering (`/ecommerce`)

- [ ] Storefront with themes, product pages from Products, live stock from Inventory, cart and checkout.
- [ ] Payments: telebirr, M-Pesa, Chapa, cards, bank transfer, cash on delivery.
- [ ] **One order queue for every channel**: web store, phone (agent or AI voice agent), WhatsApp, POS, sales reps, marketplaces.
- [ ] Customer accounts, order tracking page, reorder, wishlists, reviews.
- [ ] Promotions, coupons, gift cards and loyalty shared with POS.
- [ ] Delivery options and slot booking from Delivery; click-and-collect from a store.
- [ ] SEO, multi-language, multi-currency.

---

## 35. 🚚 Delivery & Last-Mile Logistics (`/delivery`)

- [ ] Delivery orders created from Sales, POS, Online Store and phone orders.
- [ ] Delivery zones, rates, time slots and capacity; in-house fleet or third-party couriers.
- [ ] Dispatch board: assign driver and vehicle, AI route optimization (multi-stop, time windows, vehicle capacity), live map from Fleet GPS.
- [ ] Driver mobile app: route and navigation, masked call/SMS to the customer through VoIP, package scanning, proof of delivery (signature, photo, OTP), cash-on-delivery collection reconciled into Accounting.
- [ ] Customer live-tracking link and ETA by SMS/WhatsApp; failed-delivery reasons and rescheduling; return pickups.
- [ ] KPIs: on-time rate, cost per drop, failed deliveries, COD variance.

---

## 36. 🚗 Fleet Management, GPS Telematics & Vehicle Rental (`/fleet`)

> One fleet module for every kind of vehicle and machine: cars, pickups, minibuses, buses, trucks and trailers, motorbikes, three-wheelers (Bajaj), heavy construction equipment (excavators, loaders, graders, dozers, cranes, rollers, concrete mixers), forklifts, tractors and generators. Each can be fuel (petrol/diesel), electric, hybrid or gas. It covers the fleet a company runs for itself and the vehicles and equipment it rents out by the hour, day, week, month or kilometre. Fleet is its own module like the others: sold alone or with other modules, with its own subscription, permissions, menus, web and mobile screens; it needs only Contacts, and everything else connects through bridges. Benchmark: Odoo Fleet + Rental (Odoo Fleet has no telematics) and dedicated GPS fleet platforms; the `fleet-tracker` demo (Ethiopian mock data) is the reference for screens and telemetry.

- [ ] **Vehicle & equipment registry**:
  - [x] Types with their own fields and icons: car, SUV, pickup, minibus, bus, light/heavy truck, trailer, motorbike, three-wheeler, construction equipment, forklift, tractor, generator, other; custom types without code.
  - [x] Powertrain per vehicle: petrol, diesel, electric (BEV), hybrid/plug-in hybrid, CNG/LPG. Screens and maintenance plans adapt to it (fuel fields for fuel, battery fields for EV, both for hybrids).
  - [ ] Plate (Ethiopian formats: AA/OR/AM/SN/DD … and code numbers), VIN/chassis and engine numbers (auto-uppercase, checked for duplicates), make, model, year, color, seats, payload, tank or battery capacity, tyre size.
  - [x] Meter type per asset: odometer (km), engine hours (construction equipment, tractors, generators) or both.
  - [x] Organization → branch → fleet group assignment (branch-scoped like every module), driver/operator and department assignment with history.
  - [ ] Documents with expiry alerts: registration (libre), insurance, annual inspection (Bolo), road fund, operating licence, permits; files attached and shown on the vehicle.
  - [ ] Add-vehicle wizard (details → registration and documents → assignment), edit, archive with reason (sold, scrapped, stolen, written off) and safe delete only when nothing refers to it.
  - [ ] Vehicle page tabs: overview, live position, trips, fuel/energy, battery or engine health, maintenance, alerts and incidents, documents, costs, rentals; configurable list columns.
- [ ] **Drivers & operators**:
  - [x] Driver/operator records linked to HRMS employees (or external), licence number, Ethiopian licence classes (Automobile, Public 1–3, Dry cargo 1–3, Liquid cargo, Motorcycle, Taxi, Special/construction machinery) with expiry alerts.
  - [ ] Licence class checked against the vehicle type before assignment or rental check-out.
  - [ ] Safety score (0–100) from speeding, harsh braking/acceleration/cornering, idling and night driving; trend charts and ranking; incident and fine history.
  - [ ] Driver identification on start (RFID/iButton/driver app) and working-hours/rest tracking.
- [ ] **GPS devices & telematics gateway**:
  - [x] Device claim flow (multi-tenant): a tracker that sends data first appears live in Unclaimed with its IMEI masked; a company claims it by typing or scanning the full IMEI (or a phone's QR code), authorizes it, then binds it to a vehicle; one company per device, the list disappears for others after a claim; status and last seen like biometric devices.
  - [x] Phone as a tracker: the mobile app sends the phone's position every 15 seconds while switched on (location permission asked); the phone is claimed and bound like any tracker.
  - [x] Add a device by hand (web and app): IMEI typed or scanned, name, tracker model with the port it sends to, SIM number and carrier, notes, authorize at once.
  - [x] Every Traccar tracker model through one gateway (deploy/fleet-gateway): positions with knots converted, ignition, fuel, battery and satellites; tracker alarms (SOS, power cut, tamper, jamming, crash, fuel drop ...) become alerts once per 10 minutes.
  - [ ] Device registry: IMEI, serial, model, firmware, SIM (carrier, number, data plan), install date, assigned vehicle; status active/inactive/fault.
  - [x] Ingestion gateway for 200+ tracker protocols through Traccar (Apache 2.0) or direct decoders (Teltonika, Concox/GT06, Queclink, Coban, SinoTrack, Ruptela, phone apps via OsmAnd); shares the IoT hub (§43).
  - [ ] Device health: network (4G/3G/2G), GNSS constellations in use (GPS/GLONASS/Galileo/BeiDou), satellites, backup battery, last message, reporting interval setting, OTA/FOTA firmware update status.
  - [ ] Security events: GPS jamming/spoofing, device tamper or power cut, shock/crash detection.
  - [ ] CAN bus / OBD-II data where the tracker supports it (odometer, fuel used, RPM, engine temperature, DTC codes, EV battery data from the BMS).
- [ ] **Live tracking & trips**:
  - [x] Live map of all vehicles with distinct icons per type and powertrain, colour by status (moving, idle, parked, offline), clustering, search by plate/driver, filters by status, type, branch and fleet.
  - [x] Vehicle panel: speed, coordinates, address, last contact, ignition, fuel level or battery %, driver, current trip.
  - [ ] Map layers (street, satellite, terrain) with self-hosted OpenStreetMap for on-prem and Google/Mapbox for cloud; geofence overlays.
  - [x] Trips detected automatically from ignition and movement: start/end address, distance, duration, max/avg speed, idle time, stops.
  - [x] Route replay with play/pause/speed, speed-coloured route, stop and idle markers.
  - [ ] Road-matched routes (snapped to the road map) and a speed profile chart.
  - [x] Vehicle history for today, yesterday, this week, this month, the last 30 days or picked dates: route on the map with playback, trips, stops and parking (count, duration, place), fuel or charging, alerts, geofence events, services and costs, totals per day (web and app)
  - [ ] Route deviation against a planned route, trip comparison and CSV/PDF export.
- [ ] **Geofences & rules**:
  - [x] Draw circle and polygon geofences on the map (sites, depots, customers, no-go zones): click the centre and the radius, or click the corners; drag to move and resize, add or remove corners, type the centre and radius; reshape a saved geofence; crossing edges and shapes the tracker cannot use are refused (web).
  - [ ] Assign geofences to vehicles or groups from the geofence page.
  - [x] Enter/exit, dwell-time and time-window rules (e.g. outside working hours, weekend use), per-geofence speed limits.
- [ ] **Electric vehicles**:
  - [ ] State of charge, state of health, range estimate, battery capacity, voltage, current and temperature, charging status.
  - [x] Charging sessions (start/end SOC, kWh, duration, location, cost in ETB per kWh); home, depot and public charging.
  - [ ] Depot charger management over OCPP 1.6/2.0.1 (chargers, connectors, start/stop, smart charging by tariff and departure time).
  - [ ] Battery degradation trend, cell temperature/voltage heat map where the BMS sends it, range prediction for a planned trip, low-battery alerts.
- [ ] **Fuel vehicles**:
  - [ ] Fuel level from sensors (single or dual tank), refuel and drain detection, fuel theft alerts matched against fuel receipts.
  - [x] Fuel log from fuel cards, receipts and the driver app (litres, ETB/L, station, odometer); consumption per 100 km or per engine hour against the expected rate.
  - [ ] Engine diagnostics: RPM, engine load and temperature, DTC fault codes with descriptions.
- [ ] **Maintenance**:
  - [ ] Service plans per vehicle type and powertrain (fuel: oil and filters, spark plugs, timing belt, transmission; EV: HV battery check, coolant, 12 V battery, firmware; all: brakes, tyres, alignment, Bolo), triggered by whichever comes first of days, km or engine hours.
  - [x] Status per plan: overdue, due today, due soon, on track, never serviced, with progress bars and alerts; due list on the overview.
  - [x] Service log (date, meter reading, cost, workshop, technician, parts from Inventory, notes) that resets the plan and shows the next due date and meter.
  - [ ] Work orders for the in-house workshop, tyre records (position, tread, rotation), accidents and repairs, warranty claims.
  - [ ] Meters updated from GPS/CAN automatically.
- [ ] **Remote commands**:
  - [ ] Immobilize and restore engine, door lock/unlock, buzzer, request position, by GPRS or SMS fallback. Permissioned, confirmed, audited.
  - [ ] Safe engine cut: the cut is held until the vehicle has stopped (speed 0); command history with status (pending, delivered, done, failed).
- [ ] **Alerts & notifications**:
  - [ ] Speeding, harsh driving, idling, geofence, after-hours use, low fuel/battery, fuel drain, offline, tamper, jamming, crash, panic button, maintenance and document expiry.
  - [x] Severity (critical, high, medium, low, info), acknowledge/resolve, filters, thresholds per alert type; in app, push, SMS, email or automated VoIP call, with escalation rules.
  - [x] Notifications to the fleet team (§25): critical alarms at once, driving alerts bundled per vehicle per day, tracker offline after 15 minutes, timesheets to approve, and daily maintenance, document-expiry and rental-return digests; each person picks in-app, push, email or off.
- [ ] **Vehicle & equipment rental**:
  - [x] Rental catalogue of vehicles and equipment by class (economy car, SUV, minibus, truck, motorbike, excavator, loader …) with photos, specs and availability per branch.
  - [x] Price lists per class and customer: per hour, half day, day, week, month and per km; included km or hours with overage rates; weekend and seasonal rates; long-term lease rates.
  - [ ] Construction equipment terms: with or without operator, minimum hours per day, standby/idle rate, engine-hour metering, mobilization/demobilization (transport) fees, fuel by owner or customer.
  - [ ] Bookings with an availability calendar/Gantt per asset and class, overbooking prevention, buffer time for cleaning and inspection, one-way rentals between branches.
  - [ ] Quotation → contract with terms, deposit and e-signature; customer KYC with Fayda national ID (§40) and driving licence check; blacklist.
  - [ ] Check-out and check-in on the mobile app: meter readings, fuel/charge level, damage diagram with photos, accessories, signatures of both sides.
  - [x] Return charges calculated automatically: extra km/hours, late return, missing fuel/charge, damage, cleaning, traffic fines during the rental.
  - [x] Daily operator/equipment timesheets confirmed by the customer's site supervisor (signature or OTP) and billed from the approved hours.
  - [ ] Invoicing through Sales/Invoicing (one-off, periodic or recurring for long rentals), deposits and refunds by telebirr, M-Pesa, bank or card; MoR e-invoice (§39).
  - [ ] GPS on rented assets: live position for the owner, geofence alerts if the asset leaves the allowed area, and immobilization on non-payment (permissioned and only when stopped).
  - [ ] Chauffeur-driven rentals and transfers with driver assignment.
  - [ ] Online booking from the Online Store (§34) with deposit payment; contract renewal and return reminders.
  - [x] Rental reports: utilization and revenue per asset and class, idle assets, deposits held, damage cost recovery.
- [ ] **Dashboards & reports**:
  - [x] Executive dashboard: total, moving, idle, parked and offline vehicles, active alerts, EV vs fuel split, distance, fuel and energy used, operating cost in ETB, maintenance due, branch distribution, 7-day activity; filters by period, powertrain, branch and fleet; mini-map.
  - [x] Vehicle report for any range (up to 92 days): distance, trips, driving, idling, parking, fuel and consumption, charging, alerts and costs per vehicle with totals and CSV export
  - [ ] Reports: utilization, trips, fuel consumption, EV charging, driver performance, maintenance cost, total cost of ownership and cost per km/hour per vehicle; CSV/PDF export.
- [ ] **Bridges & scale**:
  - [ ] Bridges: Delivery (live position, ETA), HRMS (drivers, licences, hours), Accounting/Fixed Assets (costs, depreciation), Inventory (spare parts), Purchasing (service vendors, fuel), Sales (rental invoicing), Agriculture (tractors and farm machinery, §42).
  - [x] Time-series storage (TimescaleDB or partitioned tables) with retention policies; demo/simulation mode that moves vehicles and raises sample events for sales demos.
  - [ ] Mobile app: driver app (trips, fuel log, inspections, check-out/check-in, alerts) and manager app (map, alerts, commands, approvals).

---

## 37. 🛡️ Quality Guardrails & Regression Prevention

> Every issue fixed in the November 2026 audit becomes a rule with an automated check, so it cannot come back in new modules.

- [ ] **Secrets**: secret scanning (gitleaks) in CI and pre-commit; example env files hold placeholders for new variables; documented rotation runbook. *(Lesson: real secrets in example files and chat.)*
- [ ] **Auth fails closed**: every guard verifies tokens cryptographically, refresh tokens are rejected as access tokens, and every guard has unit tests. *(Lesson: a guard decoded tokens without verifying them.)*
- [ ] **Admin safety**: least-privilege role defaults, last-super-admin protection, sessions revoked on role, status or password change.
- [ ] **No destructive surprises**: deletes are soft, confirmed by typing the name, with a retention window before purge; nothing drops a database on an error path. *(Lesson: tenant creation could drop an existing database.)*
- [ ] **Schema drift check**: every entity change ships with a tenant migration; CI compares entities against migrations.
- [ ] **Time zones**: containers pinned to `TZ=UTC`; the test suite runs in a non-UTC zone to catch wall-clock bugs. *(Lesson: clock-in times depended on the server zone.)*
- [ ] **Money and tax math**: continuous tax brackets (no gaps), half-up rounding once per component, totals from rounded parts, boundary tests (e.g. 600.50, 1650.50). *(Lesson: bracket gaps taxed some incomes at 0.)*
- [x] **Database results read the way they are written**: a raw `UPDATE`/`DELETE ... RETURNING` answers with its rows in every module (TypeORM answered `[rows, count]`, so saved records came back wrong and "claim once" guards never stopped a second payment cancel, return or stock-count approval or subscription invoice); statements without RETURNING keep their affected count. *(Lesson: biometric terminals stayed "not connected" for the same reason.)*
- [ ] **Encryption keys are versioned** (current + previous) with re-encryption tooling before any rotation.
- [ ] **Deploy safety**: deploys never run in parallel, tests gate every deploy, stale-container recovery, health checks and rollback. *(Lesson: overlapping deploys collided on container names.)*
- [ ] **Refactors start with characterization (golden-master) tests**, as done for the attendance split.
- [ ] **Types**: `no-explicit-any` is an error for new code and the existing count may only go down; typed request objects everywhere.
- [ ] **Mobile**: release builds never point at localhost, no cleartext traffic in release, no `BuildContext` across async gaps, analyzer warnings may only go down.
- [ ] **Dependencies**: Node LTS only; high/critical `npm audit` findings fail CI; weekly automated dependency PRs.
- [ ] **Network exposure**: databases and admin tools are never published on `0.0.0.0` in new compose files; a compose lint check enforces it.
- [ ] **Tests are never deleted without a replacement**: CI fails if the test count drops.
- [ ] **Granular permissions**: one permission per action per resource (`view_`, `create_`, `edit_`, `delete_`, plus `export_`, `import_`, `approve_`, `assign_` … where the feature exists); no bundled `manage_*` permissions in new modules; existing `manage_*` permissions are split with a migration that keeps everyone's current access. *(Lesson: `manage_assets` mixed create, edit and delete.)*
- [x] **Scope SQL works on VARCHAR scope columns**: migrations and triggers compare company/branch as text and cast to the column's type; a spec rejects mixed-type COALESCE and uncast comparisons. *(Lesson: on 28 Nov 2026 a branch-scope migration failed on a VARCHAR company_id and every sign-in returned 500.)*
- [x] **Scope filters pass the id list as one parameter**: `companyFilter()` has one `$n::uuid[]` placeholder for all company and branch ids; Inventory's `scopeFilter()` wraps it so callers can spread it, and a spec runs a report as a non-admin. *(Lesson: on 29 Nov 2026 every Inventory list sent the ids spread over several parameters, which Postgres rejects as a malformed array, for anyone with a company or branch picked.)*
- [ ] **Shared code stays mirrored**: CI diffs shared modules between `Humanitas` and `Humanitas-ERP`.
- [ ] **Per-module Definition of Done**: manifest, migrations, granular permissions (one per action), subscription gate, timeline events, quick-create form, AI/MCP tools, reports, mobile screens, unit + end-to-end tests, Knowledge Base entries.
- [x] **No blank screens**: app and page error boundaries in both web apps; a build test fails when a page uses a hook whose provider is not mounted where pages render.
- [x] **Dates in both calendars**: every date field uses the shared pickers (web `DateInput`, app `showAppDatePicker`), which open in the person's calendar and show the other calendar's date on every day; a web test and an app test fail on a plain date input or `showDatePicker`. *(Owner decision, 8 Dec 2026: calendars include both dates.)*
- [x] **On hand means storage locations**: totals, summaries, forecasts and reorder checks count only storage (internal) locations, never Transit or scrap; a test checks the product totals, the summary and the stock list. *(Lesson: per-product totals and the stock summary counted scrapped goods.)*

---

## 38. 🏭 Manufacturing (MRP), Quality & Plant Maintenance (`/manufacturing`)

> World-class discrete, process and batch manufacturing (Odoo MRP/Quality/Maintenance/PLM parity and beyond), built for Ethiopian plants: agro-processing, food and beverage, pharmaceuticals, textile and garment, leather, cement and construction materials, plastics and packaging, metal works and assembly.

- [x] **Bills of Materials (BoM) & Engineering**:
  - [x] Multi-level BoMs with components, by-products, co-products, scrap factors and yield; phantom/kit BoMs; variant-specific lines (one BoM for all sizes/colors).
  - [x] Process recipes/formulas with percentages and batch sizes (food, beverage, pharma, chemicals, paint).
  - [x] Routings: operations, work centers, setup/run/cleanup times, operator instructions with images/videos, quality checkpoints per step.
  - [x] PLM: engineering change orders (ECO) with approval, BoM/routing versioning and effective dates, document control (drawings, specs, SOPs).
  - [x] BoM cost roll-up (materials + labor + machine + overhead) through the Python calculation engine; what-if costing.
- [x] **Production Planning (MPS / MRP)**:
  - [x] Master production schedule from sales forecasts, confirmed orders and safety stock.
  - [x] MRP run: net requirements, planned manufacturing orders, planned purchases with lead times; make-to-order and make-to-stock.
  - [x] Finite-capacity scheduling with drag-and-drop Gantt per work center, shift calendars (from HRMS shifts) and holidays (Ethiopian calendar).
  - [x] Material availability check before release; shortage list with one-click RFQ or transfer.
- [x] **Manufacturing Orders & Shop Floor**:
  - [x] MO lifecycle (Draft → Confirmed → In progress → Done) with partial production; new/edit order form (product, current BoM, quantity, dates, priority) on web and mobile; components re-planned when a draft's quantity changes; work orders planned at confirmation.
  - [x] Split/merge and backorders (mark done with less than planned and keep the rest as a new order).
  - [x] Work orders per operation; tablet/kiosk shop-floor app (offline-capable) with start/pause/finish, barcode/QR scanning and Amharic/Afaan Oromo/Tigrinya UI.
  - [x] Real-time material consumption (backflush or manual), lot/serial capture, scrap and rework recording with reasons.
  - [x] Labor time tracking per operator feeding payroll (piece-rate and overtime according to the Labour Proclamation via HRMS).
  - [x] Subcontracting (send components, receive finished goods, pay service fee) and toll/contract manufacturing for customers.
  - [x] Disassembly/unbuild orders and repairs.
  - [x] Quick-create from the shop floor when permitted (missing component, new lot, scrap reason) — §29.
- [x] **Quality Management (QMS)**:
  - [x] Quality control points (incoming, in-process, final) with pass/fail, measurement (with tolerances) and photo checks.
  - [x] Sampling plans (AQL), statistical process control charts, certificates of analysis (CoA).
  - [x] Non-conformance reports, quarantine, deviations and CAPA workflows with root-cause analysis.
  - [~] Lab information: test methods, specifications, stability studies, retained samples. Done: Web + Mobile / Not yet: real DB test
  - [x] Full batch genealogy (raw lot → batch → finished lot → customer), with mock-recall and recall execution.
- [x] **Plant Maintenance (CMMS)**:
  - [x] Equipment registry linked to Fixed Assets; preventive maintenance by calendar, run-hours or cycles; corrective requests from the shop floor.
  - [x] Spare parts from Inventory, maintenance costs to Accounting, technician scheduling.
  - [x] OEE (availability × performance × quality), downtime capture with reasons — including **power outage** and **generator** events with fuel consumption tracking.
  - [~] IoT/PLC data (counters, temperatures, energy meters) through a local device bridge (MQTT/OPC UA). Done: Web + Mobile / Not yet: real DB test
- [x] **Costing & Accounting Integration**:
  - [x] Standard, average and actual costing per MO; variances (material, labor, overhead, yield) posted automatically.
  - [x] Work-in-progress valuation, overhead absorption rates per work center, by-product cost allocation.
  - [~] Energy and utility cost allocation (electricity, water, steam, generator fuel) per work center. Done: Web + Mobile / Not yet: real DB test
- [~] **Ethiopia-Specific Compliance & Localization**:
  - [~] **EFDA** regulated plants (food, medicines, cosmetics): GMP, GDP and GSP-ready records — electronic batch records, cleaning/line clearance logs, environmental monitoring, equipment calibration, deviation/CAPA, product registration and marketing-authorization tracking. Done: Web + Mobile / Not yet: real DB test
  - [~] **Institute of Ethiopian Standards (IES)**: product standard references (ES numbers) per product, Ethiopian Standards mark authorization and renewal tracking; conformity certificates from **ECAE**; calibration records traceable to the **Ethiopian Metrology Institute**; accredited lab results (EAS). Done: Web + Mobile / Not yet: real DB test
  - [~] **Excise tax** (Proclamation 1186/2020) computed at production/removal for excisable goods (beverages, edible oil, sugar products, tobacco, vehicles …), plus VAT and withholding; excise stamps/marking where required. Done: production excise, delivery excise via inventory.transfer.done hook, excise stamps CRUD (Web + Mobile) / Not yet: real DB test
  - [~] Imported raw materials: letter-of-credit (LC) and forex allocation tracking, customs declarations and duty, landed cost into material cost (with Purchasing). Done: Web + Mobile / Not yet: real DB test
  - [~] Export production: duty-drawback/voucher scheme records, export permits, buyer compliance documents; coffee traceability (ECX grades, washing station, farm geolocation for EU deforestation-regulation due diligence). Done: Web + Mobile / Not yet: real DB test
  - [~] Industrial-park operations (e.g. Hawassa, Bole Lemi, Kilinto, Dire Dawa): park-specific reporting, environmental and effluent monitoring logs. Done: Web + Mobile / Not yet: real DB test
  - [~] Sector templates: flour/feed mills, edible oil, beverages and water bottling, dairy, coffee and tea processing, pharmaceuticals, textile/garment (cut-make-trim with size-color bundles), tannery and leather goods, cement/blocks, plastics, furniture. Done: Web + Mobile / Not yet: real DB test
  - [~] Production planning in the Ethiopian (Ge'ez) calendar, ETB costing with multi-currency imported inputs. Done: Web + Mobile / Not yet: real DB test
- [~] **AI & Communications**:
  - [~] AI production planner (suggests schedule from demand, capacity, power-outage history and material ETAs). Done: Web + Mobile / Not yet: AI
  - [~] AI quality assistant: anomaly detection on measurements, CAPA drafting, SOP Q&A from the Knowledge Vault. Done: Web + Mobile / Not yet: AI
  - [~] Machine-down alerts by app/SMS/VoIP call to maintenance on duty; video call from the shop floor to a remote technician with screen/camera share (§31, §32). Done: Report machine down (web and mobile) marks the equipment broken, opens a corrective maintenance request for the work center's maintenance contact, and alerts them by app notification and SMS; emits manufacturing.machine_down hook for VoIP bridge. Not yet: the VoIP call auto-dial bridge and the video call with screen/camera share (Web + Mobile / Not yet: real DB test).
  - [x] MCP tools for production status, material shortages and quality results (§33).
- [x] **Manufacturing Reports**:
  - [x] Production vs. plan, OEE and downtime Pareto, yield and scrap, cost variance per product, WIP valuation.
  - [x] Quality KPIs (first-pass yield, NCR/CAPA ageing), batch genealogy report, maintenance compliance.
  - [~] Energy cost per unit, generator hours and fuel per period. Done: Web + Mobile / Not yet: real DB test

---

## 39. 🧾 Ethiopian MoR E-Invoicing (EIMS) Compliance (`/settings/e-invoicing`)

> Registration of every invoice, memo and receipt with the Ministry of Revenues (sent by a user with Send to MoR; only Point of Sale may send automatically, when switched on), built to pass MoR accreditation (Directive No. 1142) and the INSA cybersecurity audit. Its own module, E-invoicing (MoR EIMS), on top of Invoicing: Sales, POS, Online Store and Accounting work without it, and register with MoR as soon as it is added. Design reference: `docs/eims/EIMS_REFERENCE.md` (AGENTS.md rule 28).

- [ ] **Master Data & Catalog Fields**:
  - [x] MoR master data code lists (units, tax codes, withholding codes, transaction and document types, cancellation reasons, currencies, regions, source types, payment modes, business sizes) stored as data so MoR additions need no code change.
  - [x] Product MoR fields: item code (≤15, unique, generated when empty), line tax code (VAT15/VAT0/VATEX/TOT2/TOT10) with the rate derived from it, nature of supply derived from the product type, HS code, invoice description (≤100).
  - [x] Excise rate per category with per-product override (excise is calculated before discount).
  - [x] MoR unit code on every unit of measure (PCS, KLG, LTR, MTR, ROL), validated against the code list.
  - [x] E-invoicing readiness on every product (ready / what to fix) with a "Needs fixing" filter.
  - [x] Bulk update of MoR fields from the product list (MoR fields: tax code, HS code, excise rate for the ticked products; `edit_products`) and CSV import keyed by SKU or id (item code, tax code, HS code, excise rate, invoice description; comma or semicolon; `-` clears; checked row by row first, saved all together or not at all, item codes may be swapped in one file; `import_product_mor_fields`); every change on the product history. Web only (an admin task).
  - [x] Admin screen to add codes MoR publishes later (E-invoicing settings -> MoR codes): units and regions added and switched off while unused, the other lists read-only; changes in the audit log. Web only.
- [ ] **Onboarding & Credentials**:
  - [x] Onboarding per company: seller TIN, legal and trade name, sub-TIN, VAT number and registration date, region code, city, zone, sub-city, wereda, kebele, house number, phone, email, VAT or TOT account, government seller; locked afterwards (database trigger), re-opened only with a logged reason.
  - [x] Source system per company (type, system number, sandbox or production with their addresses) with its own invoice and receipt counters.
  - [x] Separate source systems per branch, POS terminal or device (E-invoicing settings -> Source systems): a document goes under the system it was first numbered with, else its terminal's, else its branch's, else the main one, each with its own counters, previous-IRN chain and MoR sign-in; receipts, cancel, verify and queued re-sends use the registering system; system numbers can never change (database trigger); Test signs in as the system; X/Z reports per system. Web only (setup).
  - [x] E-invoicing settings per company and per branch: each company has its own TIN, legal name, VAT number, MoR credentials, certificate and system number, and never uses another company's (the shared row only counts in a single-company tenant); each branch may set its own sub-TIN, trade name, address, phone, email, tax center and POS auto-send (E-invoicing settings -> Branches; empty = the company's), sent to MoR as the seller's details on its documents; changes in the audit log. Web only (setup).
  - [x] Encrypted MoR credentials (client id/secret, API key; AES-256-GCM with versioned keys, never shown again) editable only with manage_einvoicing; token login, refresh 60 s early, sign in again on 401/4408; Test connection.
  - [x] MFA required to change MoR credentials: once saved, changing or clearing the client id, secret, API key, private key or passphrase, the certificate entered by hand, the MoR address or the environment needs a 6-digit code sent to the user's own email or phone (10 minutes, once, 5 tries, 5 codes an hour; only a salted hash is kept and the SMS log never shows it); every code sent and wrong code is in the audit log. Credentials are edited on the web only.
  - [x] INSA certificate and private key upload (PEM; the key is checked to belong to the certificate; passphrase supported), stored encrypted, expiry shown with an alert 30 days ahead.
  - [x] CSR generation in Certificates: RSA 2048 key (encrypted, never shown or sent), request signed SHA-256 with CN = TIN, serialNumber = system number, O, OU, C = ET and the contact email; checked before it leaves (signature, key match, TIN, system number, email, no private key in any file).
  - [x] Request to INSA: the CSR file and the request form as a PDF attached separately, the request type (New Certificate / Certificate Renewal / Certificate Revocation) in the subject; sent only from the email in the request, otherwise the files and the email text are given to send by hand; every request kept.
  - [x] Installing INSA's certificate: every certificate in the file read, the company's must be issued by INSA (chain checked), belong to the request's key, carry the TIN and system number and be valid; the one before is kept as a backup and can be switched back to while valid.
  - [x] Expiry: warnings in the app and by email 30, 14, 7 and 1 day before and daily once expired; an expired certificate stops sending to MoR with a clear message.
- [ ] **Invoice Registration**:
  - [x] Register B2C, B2B, B2G, G2C, G2B, G2G and EXP documents in Sales and Invoicing (POS and the online store use the same types): EXP, G2B and G2C zero-rated, buyer TIN required for B2B, B2G, G2B and EXP, G2x only for government sellers; mixed tax codes on one invoice.
  - [x] INV and CRE (credit memo with RelatedDocument = the invoice's IRN and the Reason).
  - [x] DEB (debit memo with RelatedDocument = the invoice's IRN and the Reason, from a posted invoice; lines with no price or quantity are refused).
  - [ ] PRF, FIN, MIX, INC, OVD, INT and RTN.
  - [x] Invoice counter and previous-IRN chain per source system, allocated with a row lock; documents sent one at a time in posting order; a refused document gives its counter back.
  - [x] Local pre-validation before posting (onboarding, item codes 7014, MoR units 7023, buyer TIN 7008, related IRN 7021, exchange rate 7030); the live gateway's format rules (numeric DocumentNumber, DD-MM-YYYYTHH:MM:SS Ethiopian time, 0-based lines, lowercase nature of supply, IMMIDIATE, empty optional fields left out).
  - [x] Verify with MoR on any registered document (web + mobile): MoR's record for the IRN (document number and date, transaction type, buyer TIN, total, VAT) compared with ours, every difference listed, noted on the history and the exchange log (`verify_einvoices`).
  - [x] Bulk cancellation at MoR from the invoices list (/v1/bulkCancel, one call per company, one reason): only registered documents without payments or credit notes; each is cancelled here only when MoR confirms it, the others listed with MoR's reason; already cancelled at MoR counts as cancelled.
  - [x] Bulk sending from the app (Send all for documents waiting for MoR, in posting order, stopping at the first MoR refuses); the web's bulk-send result now names where it stopped.
  - [ ] Bulk registration through MoR's asynchronous /v1/bulkRegister with status polling (bulk sending one by one, in counter order, is done).
  - [x] Signed sign-in envelope over https (request + RSA-SHA512 signature over sorted compact JSON + base64 certificate, as MoR's BSP spec requires); plain JSON on the http sandbox; money always sent with 2 decimals.
  - [ ] Verification of MoR's signature on responses.
- [ ] **Tax Calculation Engine**:
  - [x] Shared calculator following the MoR order: line total → excise (pre-discount) → per-line discount → taxable and non-taxable totals → VAT 15% → turnover tax (TOT2/TOT10) → grand total, with the cross-check formula.
  - [x] B2G VAT withholding (real deduction) and 3% income withholding (display only, never deducted).
  - [~] Foreign-currency invoices with the exchange rate within MoR's allowed deviation. Done: before sending, the rate is compared with the rate recorded for the document's date (Accounting -> Currencies, the week before) and held back with both rates when it is further than the limit in Settings -> E-invoicing -> Connection (2% by default). Not yet: MoR's exact allowed deviation confirmed in the sandbox.
  - [x] MoR worked examples as unit tests; banker's rounding (half to even), which MoR requires (error 7012, confirmed by a live integration).
  - [ ] Line-tax spreading confirmed against the MoR sandbox (EIMS_REFERENCE.md §8 Q3).
- [x] **Receipts & Withholding**:
  - [x] Sales receipts (CRV) for full and partial payments, several per invoice, rejecting overpayment; every CRV references the IRN and stores MoR's RRN; `Telebirr` and `M-Pesa` map to `MOBILE`; `Store Credit` payments stay `not_required` and never raise a MoR receipt.
  - [x] Withholding certificates: one per vendor bill, auto-created on first payment when withholding applies; rate per Proclamation 1395/2025 (3% domestic, goods >= ETB 20,000, services >= ETB 10,000); user can override amount with a note; MoR sending stays manual.
  - [x] Withholding rate selection on vendor bills (web + mobile): pick a rate from active withholding rates, server computes the amount; manual override available; payment response shows certificate-creation warning; tooltip on the Withholding Certificate button uses the bill's rate.
  - [x] Withholding receipt from the supplier's IRN (web + mobile): enter the IRN printed on the supplier's invoice, "Get from MoR" asks MoR (/v1/verify, through the company's own MoR connection, in the exchange log) and shows the seller, the invoice, its lines and amounts; it is refused when MoR does not have it, when it was issued to another TIN or to a consumer, when it is a credit note, or when the seller has no 10-digit TIN; one certificate per IRN. The base is MoR's pre-tax value (never more), the rate the default withholding rate; the vendor and the posted bill are found (by the IRN or the vendor's reference = MoR's document number) and linked, and the bill keeps the IRN. "Create and send to MoR" registers the withholding receipt (/v1/receipt/withholding) in one step. From a vendor bill the IRN must be from the bill's vendor. Without e-invoicing a certificate is still made from a bill.
  - [x] Withholding in Purchase: the Bills panel of a purchase order shows each bill's withholding certificate and whether it is at MoR, or a Withhold link; Withholding Certificates are in the Purchase menu.
  - [x] Payments on an invoice wait in `ready` until sent to MoR via `send_einvoices` (once the invoice has an IRN), or auto-send for POS when `auto_send_pos` is enabled.
  - [x] Receipts from POS payments: each POS payment its own MoR sales receipt with its real method (cash CASH, card Card, Telebirr and bank transfer Local Bank Transfer with the provider), the invoice's payment mode the largest method; store credit and refunds paid on a credit note never raise a sales receipt.
- [ ] **Cancellation & Corrections**:
  - [x] Cancellation at MoR with the reason code (1-4; 4 needs a remark), refused while the invoice has payments or credit notes (cancel_einvoices).
  - [x] Bulk cancellation and an approval step: several registered documents are cancelled at MoR in one call (from the invoice list); a company can require a second person (Settings -> E-invoicing -> Cancellations at MoR need approval): a cancellation then becomes a request (CXR/…), nothing goes to MoR, the documents stay registered and show it; someone else with `approve_einvoice_cancellations` approves (cancelled at MoR in one call, MoR's answer per document kept) or rejects, the person who asked can withdraw; approvers are notified; web (Cancellations tab) and mobile (E-invoice Cancellations).
  - [x] Registered documents are immutable (database triggers on invoices, lines and payments); posted lines never change; corrections only by credit memo or cancellation.
- [ ] **Offline Resilience**:
  - [x] WORM outbox: append-only (no delete, payload never changes — database trigger), HMAC-SHA256 over each queued document with its own key and checked before every send, automatic retry with backoff (1, 2, 4… up to 60 minutes, 10 tries) every minute on the worker, a queue tab with MoR's answers and Retry.
  - [x] Manual sending (`ready` on post → single/bulk `Send to MoR` with `send_einvoices`, or automatic for POS when `auto_send_pos` is enabled); the WORM queue only receives documents a user started sending (or POS auto-sent) when MoR does not answer. Refused documents stay posted as `refused` with MoR's code and detail (and can be reset to draft if unpaid); IRN and QR only ever come from MoR.
  - [x] POS keeps selling while MoR is unreachable, shows pending documents clearly, and prints the final receipt only after the IRN arrives. The sale is saved and paid at once; its invoice waits in the WORM queue when MoR does not answer. The sale screen says why the receipt waits (invoice being made, waiting for accounting to send it, MoR not answering, or refused with MoR's reason) and checks every 5 seconds; Print receipt turns on when the IRN arrives, with the IRN and MoR's QR. MoR pending in the terminal (web header, mobile top bar) lists the session's waiting sales and the registered ones still to print, with Print receipt, Send to MoR (send_einvoices) and Retry invoice. Every print is recorded and the server refuses one without an IRN; reprints say COPY. With e-invoicing off, receipts print at once.
- [ ] **Printing & Delivery to Buyers**:
  - [x] A4 invoice, credit note and cash receipt voucher in the MoR layout (Amharic and English labels, Gregorian and Ethiopian dates, IRN/RRN, system number, QR code, seller and buyer blocks, 10-column lines, MoR totals block, total in words, payment method; "Not registered with MoR – not a valid tax invoice" and no QR code until registered); print or save as PDF (web).
  - [x] Thermal (58/80 mm) layout: the invoice, credit/debit note and cash receipt in the MoR content on an 80 or 58 mm roll (seller with TIN and VAT number, document number, Gregorian and Ethiopian dates, IRN/RRN and system number or the "not registered" warning, buyer TIN for B2B, lines with tax codes, the MoR totals, amount in words, payment method, QR). Web: A4 / Receipt 80 mm / Receipt 58 mm on the print page (remembered per device), and "Receipt size" on the customer's public link (the default on phones). Mobile: the same choice before printing an invoice or receipt.
  - [~] Registered documents sent to the buyer by email, SMS or WhatsApp, and printed on request. Done: email and SMS once MoR registered them, automatically or with Send to customer (Settings -> Customer messages), through the company's or branch's SMS gateway, with a public link the buyer opens, prints or saves as PDF (A4 or receipt size). Not yet: WhatsApp.
- [ ] **Error Handling**:
  - [x] MoR error codes (44xx, 670xx, 70xx) and statuses shown as plain messages with the fix, on the document and in the queue.
- [ ] **Audit, Reporting & Data Access**:
  - [x] Append-only log of every exchange with MoR (user, time, endpoint, request, response with secrets removed, MoR code, duration), shown on the E-invoicing page.
  - [x] Accounting -> E-invoicing log: every MoR and INSA exchange (invoices, credit and debit notes, receipts, cancellations, certificate steps) with the customer and TIN, search in payloads, filters by request, document type, result and date, and the exact request and response; export to CSV and Excel (formulas neutralised).
  - [x] Payloads match MoR's EIMS Core API collection: sales receipt with ReceiptType, Invoices[] and TransactionDetails, receipt payment modes and source system types within MoR's lists, withholding receipt with InvoiceDetail, cancel with Remark, TIN and SYSTEM_NUMBER headers; MoR's error lists (rule, schema and receipt errors) shown in full.
  - [x] Certificate and key files uploaded (.pem/.crt/.key) instead of pasted; the wrong file (a key for a certificate, a CSR for a key) is refused.
  - [x] E-invoicing settings and log in the Accounting menu; Accounting includes Invoicing (customer invoices, credit notes, vendor bills, payment batches and withholding in the Accounting menu).
  - [x] E-invoicing is its own module (einvoicing, depends on Invoicing) in the platform catalog: without it nothing goes to MoR, the E-invoicing menus, the Waiting for MoR tab, bulk sending and the withholding Send to MoR are hidden, and prints show only the internal reference. Tenants that had already set e-invoicing up keep it (granted once; a later removal by the admin stays removed).
  - [x] An invoice posted before e-invoicing was switched on can be sent to MoR once it is on (Send to MoR on the invoice, web and mobile); while it is off the invoice says why, with a link to the settings.
  - [x] Partial payments with MoR: every payment is its own sales receipt; FULL only when one receipt pays the whole invoice, and the receipt that settles the rest after earlier ones goes as PARTIAL with nothing remaining (MoR refuses FULL once a receipt exists for the IRN).
  - [x] Modules the platform admin adds or removes reach signed-in users without signing in again (web refreshes them on every session check; mobile on every start).
  - [x] MoR's signed QR (a PNG) is shown and printed as MoR drew it (invoice page, print, public link, POS receipt, withholding certificate, mobile and its PDF); the IRN's QR only when MoR sent no image.
  - [x] Customer Payments list in Accounting (Accounting -> Customers -> Payments, also in Sales; web + mobile): every receipt with its invoice and customer, amount received for the filters and this month, tabs Received / Not sent to MoR / Cancelled, search by number, invoice, customer, transaction or cheque number and RRN, filters by method, customer and dates; per receipt print, send to MoR and cancel (only while MoR has no receipt for it); register a payment without opening the invoice first (choose the customer, then the invoice).
  - [x] Export for MoR auditors and the legal retention period: Settings -> E-invoicing -> Exports downloads a ZIP for a period with the registered documents, every exchange with MoR, cancellations, counter chains and a SHA-256 manifest; registered documents and the exchange log are never deleted (database guards) and the retention period (10 years by default, at least 5) is in the settings and the manifest (web).
  - [x] E-invoice register (IRN, status, counter, system; filters, totals net of credit notes, CSV and Excel with `export_einvoice_reports`), daily summary and X/Z reports per source system in Ethiopian time (documents by type, VAT by tax code, receipts by method, first and last counter; X today, Z for a past day), web (Accounting -> E-invoice Register & X/Z, print) and mobile (`view_einvoice_reports`).
  - [~] Full taxpayer data export and migration (SaaS requirement 5.2.3). Done: every table as CSV in one ZIP with a manifest, secrets left out, only for someone who sees every company (web). Not yet: uploaded files in the export, and importing an export into a new account.
- [ ] **Accreditation & Security Readiness**:
  - [ ] TLS everywhere (1.3 where MoR supports it), mutual TLS where required, AES-256 encryption at rest for TIN, invoice and payment data.
  - [ ] MFA for administrators, session timeouts and lockouts, RBAC for every e-invoicing action (rule 27).
  - [ ] Hosting evidence: data centre in Ethiopia (Tier III), replication across two data centres, registered public IPs.
  - [ ] Support centre evidence: help website with knowledge base, ticketing and status page, plus phone support (uses §32 VoIP).
  - [ ] Accreditation pack: SRS, completed MoR checklist with the inspected system number, INSA security clearance.

---

## 40. 🪪 National ID (Fayda) Verification (`/settings/national-id`)

*Planned: built when scheduled, in both Humanitas and Humanitas-ERP. Uses Ethiopia's Fayda digital ID through VeriFayda 2.0 (eSignet), the National ID Program's OpenID Connect service (id.gov.et), so people prove who they are and consent before their verified details are shared.*

- [ ] **Connection & Credentials**:
  - [ ] Relying-party registration with the National ID Program: client ID and private key per environment (test / production), encrypted at rest, never logged or committed.
  - [ ] OpenID Connect authorization-code flow with PKCE, state and nonce, signed client assertion, requested claims and languages (English / Amharic); ID token and user-info signatures validated.
  - [ ] Settings page: turn on/off, environment, test connection, which details to request.
- [ ] **Register Users with Fayda**:
  - [ ] "Register with Fayda" on Add user / Add employee (web and mobile): the person signs in with Fayda (FIN or FAN with OTP or biometrics), consents, and name, date of birth, gender, phone, email, address, nationality and photo are filled in automatically.
  - [ ] Self-registration and onboarding links: a new hire verifies with Fayda before their account is created.
  - [ ] Verified details are locked; changing them needs a new verification or an admin with a recorded reason.
  - [ ] One Fayda identity per user per tenant (duplicate registrations blocked).
- [ ] **Verify Existing Users**:
  - [ ] "Verify with Fayda" on a user's profile and in self-service: compares Fayda's details with the stored ones and shows the differences to accept.
  - [ ] Verification status on every user (Verified / Not verified / Mismatch / Expired) with date and method, a filter in the directory and a report.
  - [ ] Ask many users to verify at once; optional re-verification interval.
- [ ] **Privacy & Compliance**:
  - [ ] Keep only what is needed: Fayda's subject token and a hash of the FIN (never the raw number in logs); the photo stored encrypted in the document vault.
  - [ ] Consent record (what was shared, when, for what) on the user's timeline; data removed with the user under the retention rules.
  - [ ] Granular permissions (`view_national_id`, `verify_national_id`, `edit_national_id_settings`), timeline events and an audit log for every verification.
- [ ] **Connected Features**:
  - [ ] Onboarding (§16) and the document vault (§15); AI knowledge entries with web and mobile steps; later the same verification for customers (KYC) and vendors.
  - [ ] Mobile app: the same flow, returning to the app after Fayda sign-in.

---

## 41. 🖨️ Printing & Printer Integration (`/settings/printing`)

> Everything that is printed, from any module, on any printer: A4 office printers, thermal receipt printers, label printers and mobile Bluetooth printers. One print service with per-document templates and default printers.

- [ ] **Documents That Print**:
  - [x] Invoices, credit notes and cash receipt vouchers in the MoR layout (A4, web: print or save as PDF).
  - [x] Product barcode and price labels (§1).
  - [x] Quotations and sales orders in the MoR layout (A4, web and mobile PDF, both calendars, amount in words, no IRN/QR) (§4).
  - [x] Delivery slips, picking lists and packing slips (A4, web and mobile PDF, both calendars, backorder notice, no prices) (§2, §4).
  - [ ] Purchase orders and goods received notes (§3).
  - [ ] POS receipts (thermal 58/80 mm, with IRN and QR after MoR answers) and X/Z reports (§5).
  - [ ] Kitchen and bar tickets (§5).
  - [ ] Withholding receipts and certificates (§39).
  - [ ] Payslips, letters and certificates (§7, §15); asset tags (§22); shipping labels (§35).
- [ ] **Printers**:
  - [ ] Browser printing with A4/A5/Letter page setup and PDF export for every document (done for MoR documents).
  - [ ] Thermal receipt printers (ESC/POS 58 mm and 80 mm) over USB, network (TCP 9100) and Bluetooth, with logo, header and footer, cut and cash-drawer kick.
  - [ ] Label printers (ZPL / EPL, TSPL) for barcodes, price tags and shipping labels.
  - [ ] Mobile printing: Bluetooth thermal printers and Android POS devices with built-in printers (Sunmi, Telpo), and share-as-PDF from the app.
  - [ ] A small local print agent (Windows / Linux / Android) so the web app prints silently to USB and network printers without the browser dialog.
- [ ] **Settings & Control**:
  - [ ] Default printer and paper size per document type, per branch, per POS terminal and per user.
  - [ ] Templates per document type (logo, header, footer, language: Amharic, English or both), with a live preview.
  - [ ] Auto-print on post / payment / delivery, number of copies, and a "COPY" or "REPRINT" mark on reprints (reprints logged).
  - [ ] Print queue with status (sent, printed, failed) and retry; printer health (paper out, offline).
  - [ ] Print permissions per document type (rule 27).

---

## 42. 🌾 Agriculture, Livestock & Smart Farming (`/agriculture`)

> One simple module for any kind of farm anywhere in the world: crops, horticulture and greenhouses, flowers, coffee, tea and other plantations, dairy, beef, sheep and goats, poultry, pigs, fish, bees, forestry and mixed farms, from smallholders and cooperatives to large commercial and export farms. The setup wizard asks what the farm does and switches on only the screens it needs, so a dairy sees cows and milk and a vegetable farm sees fields and harvests. Benchmark: leading farm management systems (crop, livestock and dairy software) and Odoo community agriculture apps; Agriculture is its own module, sold alone or with others; it needs Products and Contacts, and everything else connects through bridges (§28, Part B).

- [ ] **Farm setup & structure**:
  - [ ] Farm-type wizard (crops, horticulture/greenhouse, plantation, dairy, beef, small ruminants, poultry, pigs, aquaculture, apiculture, forestry, mixed) that switches on the matching menus, templates and reports; more types can be added later.
  - [ ] Farms → sites → fields/plots/blocks, greenhouses, barns/pens/sheds, ponds, apiaries and stores, each mapped on the map (draw boundaries, area calculated in hectares or local units).
  - [ ] Soil records (type, pH, nutrients, lab tests), water sources and irrigation systems per field.
  - [ ] Ownership/lease of land with lease payments, and units per country (hectare, acre, timad, kg, quintal, litre).
- [ ] **Crops & field operations**:
  - [ ] Crop and variety catalogue (from Products) with growing days, expected yield, spacing and seed rate; annual and perennial crops.
  - [ ] Season planning: crop plan per field, rotation history and suggestions, planned inputs and budget per hectare.
  - [ ] Crop cycles from land preparation to planting, growth stages, harvest and closing, with a timeline per field.
  - [ ] Field tasks/work orders (ploughing, planting, fertilizing, spraying, weeding, irrigation, pruning, harvesting) with workers, machinery from Fleet, inputs used and time; mobile and offline.
  - [ ] Input application records: product, rate, area, operator, weather, re-entry and pre-harvest intervals checked before harvest.
  - [ ] Scouting: pests, diseases and weeds with photos, location and severity; AI identification from a photo and treatment suggestions.
  - [ ] Harvest recording by field and lot (weight, grade, quality), yield per hectare against plan, post-harvest handling, storage and losses.
- [ ] **Plantations, horticulture & specialty crops**:
  - [ ] Tree and bush crops (coffee, tea, fruit, cocoa, enset, khat): blocks, planting year, tree counts, replanting, yield per tree.
  - [ ] Coffee: cherry intake from own farms and outgrowers, washing/drying station processing, grades and cup scores, lots for export (ECX/direct export documents).
  - [ ] Greenhouses and flower farms: beds and bays, stem counts, cuts per day, grading, cold-room and export packing.
- [ ] **Livestock (all species)**:
  - [ ] Animal register per animal or per group/herd: species, breed, tag/RFID, sex, birth date, parents, origin, photos, location/pen, status (active, sold, dead, culled).
  - [ ] Movements: births, purchases, transfers between pens or farms, sales and deaths with reasons; head counts that always reconcile.
  - [ ] Breeding: heat detection, AI/natural service with sire, pregnancy checks, expected calving/lambing/farrowing, birth records, genealogy and inbreeding check.
  - [ ] Health: treatments, vaccinations and deworming schedules, vet visits, diagnoses, medicine stock from Inventory, withdrawal periods that block milk or meat sale.
  - [ ] Weights and growth: weighing sessions (scale integration), daily gain, body condition score.
  - [ ] Feeding: rations and feed formulas per group, feed stock and consumption, cost per head per day.
- [ ] **Dairy**:
  - [ ] Milk recording per cow per milking (manual, milk meter or parlour integration), lactation curves, days in milk, dry-off planning.
  - [ ] Milk quality: fat, protein, SCC, bacteria tests; mastitis cases and discarded milk.
  - [ ] Milk collection from smallholders and collection centres: litres per supplier per shift, quality testing, chilling, payments by quality and volume through telebirr/M-Pesa.
  - [ ] Bulk tank level and temperature, sales to processors, processing bridge to Manufacturing (yoghurt, butter, cheese).
- [ ] **Poultry, pigs, fish & bees**:
  - [ ] Poultry flocks (broilers, layers, breeders): placement, daily mortality, feed and water, weights, FCR, egg production and grading, vaccination programme.
  - [ ] Pig units: sows and litters, weaning, growing/finishing batches, FCR.
  - [ ] Aquaculture: ponds/cages, stocking, feeding, sampling weights, water quality (oxygen, temperature, pH, ammonia), harvest.
  - [ ] Apiculture: apiaries and hives, inspections, honey and wax harvests.
- [ ] **Outgrowers, cooperatives & contract farming**:
  - [ ] Farmer/member register with farm locations, household data and Fayda ID; groups and cooperatives.
  - [ ] Input credit (seed, fertilizer, feed, services) recovered from deliveries; contract prices and quotas.
  - [ ] Produce intake at collection points with weighing, grading and receipts; payments and dividends by mobile money.
  - [ ] SMS/USSD and voice channels (§32) for farmers without smartphones: advisories, prices, payment notices.
- [ ] **Traceability & compliance**:
  - [ ] Lot traceability from field or animal to sale (with Inventory lots); recall in one click.
  - [ ] Certifications: GlobalG.A.P., organic, Rainforest Alliance, Fairtrade; audit checklists and records.
  - [ ] EU Deforestation Regulation (EUDR): plot geolocation and polygons for coffee and other covered products, due-diligence statements per export lot.
  - [ ] Spray and medicine records, MRL checks, animal identification and movement records for veterinary authorities.
- [ ] **Smart farming & IoT** (through the IoT hub, §43):
  - [ ] Weather stations and forecasts per farm; rainfall, temperature, humidity, wind, evapotranspiration.
  - [ ] Soil moisture, temperature and EC sensors driving irrigation advice and automatic irrigation control (valves, pumps) with schedules and manual override.
  - [ ] Greenhouse climate monitoring and control (temperature, humidity, CO₂, light, vents, fans, misting).
  - [ ] Livestock wearables: collars and ear tags for activity, rumination, heat and health alerts, location of grazing animals.
  - [ ] Milk meters, scales, feed bin and water tank levels, cold rooms and milk tank temperatures, barn ventilation and poultry house climate.
  - [ ] Satellite and drone imagery: NDVI crop health maps per field, problem zones, variable-rate prescriptions.
  - [ ] Alerts and automation rules (e.g. frost warning, tank too warm, cow in heat, pond oxygen low) by push, SMS or voice call.
- [ ] **Farm finance, labour & planning**:
  - [ ] Costs and margins per field, crop, herd, flock, season and hectare/head/litre/kg; budget vs actual.
  - [ ] Biological assets (IAS 41/IFRS) valuation and growth recorded in Accounting.
  - [ ] Seasonal and casual workers: attendance from the mobile app, piece-rate pay (per kg picked, per row) into payroll through HRMS.
  - [ ] AI: yield and milk forecasts, disease and pest risk from weather, feed and input planning.
- [ ] **Experience & bridges**:
  - [ ] Simple mobile app that works offline for field and barn staff (tasks, scanning tags, recording milk, weights, treatments, harvests), in local languages.
  - [ ] Dashboards per farm type (crop calendar, herd and milk overview, flock performance) and reports with export.
  - [ ] Bridges: Inventory (inputs, feed, medicine, produce stock), Purchasing, Sales (produce, milk, livestock), Accounting, HRMS, Fleet (tractors, machinery, engine hours), Manufacturing (agro-processing), Delivery.

---

## 43. 📡 IoT Hub & Device Integration (`/iot`)

> A shared platform service that connects sensors, machines and controllers to every module (Agriculture, Fleet, Manufacturing, Inventory cold chain), on cloud or on-prem.

- [ ] Device registry with types, models, location, owner module and record (field, barn, vehicle, machine, warehouse), status and last message.
- [ ] Protocols: MQTT, HTTP/webhooks, LoRaWAN (through ChirpStack or The Things Stack), Modbus TCP/RTU and OPC UA through an edge gateway, BLE readers; secure per-device credentials.
- [ ] Time-series storage of readings with retention policies, charts and export.
- [ ] Rule engine: thresholds, time windows and combinations that raise alerts, create tasks or send commands, configured without code.
- [ ] Commands to actuators (valves, pumps, relays) with permissions, confirmation and audit.
- [ ] Edge gateway that keeps working offline and syncs when the connection returns.
- [ ] Device health: battery, signal, firmware and offline alerts.
