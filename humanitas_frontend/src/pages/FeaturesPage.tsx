import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Clock,
    ShieldCheck,
    CreditCard,
    Smartphone,
    CheckCircle2,
    Lock,
    ArrowRight,
    Menu,
    X,
    Bot,
    Briefcase,
    Workflow,
    Fingerprint,
    Database,
    Zap,
    MessageSquare,
    DollarSign,
    Target,
    FileCheck,
    Award,
    HeartHandshake,
    GraduationCap,
    PackageCheck,
    Radio,
    FileSpreadsheet,
    Code2,
    PhoneCall,
    UserCheck,
    Scale,
    Boxes,
    ShoppingCart,
    Store,
    Receipt,
    Truck,
    Sprout,
    Factory
} from "lucide-react";
import { Boxes as FeatureBoxesIcon, Command as FeatureCommandIcon } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ModeToggle } from "@/components/mode-toggle";
import { useState } from "react";
import { getModuleIconPath } from "@/lib/moduleIcons";

const FEATURE_ICON_MAP: Record<string, string> = {
    accounting: "accounting",
    products: "products",
    inventory: "inventory",
    purchasing: "purchasing",
    sales_crm: "sales",
    pos: "pos",
    fleet: "fleet",
    manufacturing: "manufacturing",
    voip: "voip",
    agriculture: "agriculture",
    biometrics: "hrms",
    scheduling: "hrms",
    workforce_flex: "hrms",
    recruitment: "onboarding",
    document_vault: "documents",
    onboarding: "onboarding",
    attendance_command: "hrms",
    assets: "fixed_assets",
    payroll: "hrms",
    expenses: "expenses",
    benefits: "benefits",
    pms: "pms",
    reviews: "reviews",
    training_lms: "training",
    surveys: "surveys",
    grievances: "grievances",
    ai: "ai",
    productivity: "system",
    delegation_acting: "approvals",
    unified_calendar: "hrms",
    approvals: "approvals",
    messaging: "communications",
    developer_api: "developer_api",
    import_export: "import_export",
    security: "system",
    mobile: "system",
};

export default function FeaturesPage() {
    const navigate = useNavigate();
    const { isAuthenticated } = useAuth();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [activeFilter, setActiveFilter] = useState("all");

    const categories = [
        // --- 1. ERP & SUPPLY CHAIN ---
        {
            id: "accounting",
            group: "erp",
            title: "Double-Entry Financial Accounting & General Ledger",
            badge: "Financial Core",
            badgeColor: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
            icon: <Scale className="w-8 h-8 text-emerald-600" />,
            description: "Compliant double-entry bookkeeping with multi-currency Chart of Accounts, real-time Trial Balance, automated journal entries, and fiscal year closing.",
            features: [
                "Hierarchical Chart of Accounts (COA) with sub-accounts and dimension tracking",
                "Automated journal entries with strict debit-credit balancing validation",
                "Real-time Trial Balance, Balance Sheet, and Income Statement generation",
                "Multi-currency transactions with automated forex gain/loss calculations",
                "Bank reconciliation with statement import and automated transaction matching",
                "Fixed asset registry with automated straight-line and declining depreciation schedules",
                "Ethiopian chart of accounts ready to use; invoices, credit notes, vendor bills and payments posted to the ledger automatically, with VAT, turnover tax, excise and withholding on their own accounts",
                "Manual journal entries with live debit/credit balance validation, posting, reversal, Trial Balance, General Ledger, Customer/Vendor balances, and Accounting screens on web & mobile",
                "Profit and loss and balance sheet (IAS 1 layout) with comparison periods, balance check, drill-down to the general ledger and CSV export, on web & mobile",
                "Perpetual inventory valuation: stock moves post to Inventory, Cost of goods sold and Goods received not yet billed at their FIFO, AVCO or standard cost, with an opening stock entry and a ledger-to-stock check",
                "Bank reconciliation: import any bank's CSV statement, match its lines with payments (suggestions and sure automatic matches), post bank fees and interest, confirm balanced statements, and see books vs bank with the outstanding payments, on web & mobile",
                "Fixed assets: register with QR tags, straight-line and declining-balance depreciation posted every month (Ethiopian tax rates as starters), assets from vendor bills, sale and scrapping with gain or loss, and the register checked against the ledger, on web & mobile",
                "Monthly VAT return and withholding declaration for MoR from posted documents: taxable, zero-rated and exempt sales, claimable input VAT, imports from customs declarations, credit carried forward, every line opening its documents, a check against the ledger, filing with the MoR reference and the VAT settlement entry, on web & mobile",
                "Receivables and payables: aged balances as of any date checked against the ledger, customer and vendor statements to print or send, and payment follow-up levels for overdue customers with email reminders, letters, calls and notes logged; reminders go out only when a person sends them, on web & mobile",
                "Paying vendors: bills to pay by due date with the cash going out week by week; pay several bills in one batch, each in full or in part or an amount spread oldest due first, all or none; bank file, print and cancel a batch",
                "Cash & transfers: balances of every bank, cash and mobile money account, transfers between them, petty cash expenses with receipt and input VAT; each posts a journal entry, cancelling reverses it",
                "Ledger protected by the database: balanced entries only, posted entries corrected by reversal, locked periods",
                "Withholding certificates: auto-created on first vendor bill payment when withholding applies (Proclamation 1395/2025, 3% domestic, goods >= ETB 20,000, services >= ETB 10,000); one certificate per bill, MoR sending manual",
                "Withholding rate selection on vendor bills: pick from active rates or set amount by hand, server computes from the rate and line totals (goods/services thresholds apply)",
                "Fiscal periods: define accounting periods, close them to prevent edits, reopen if needed; audit log tracking every accounting action",
                "Recurring journal entries: template entries posted automatically on a schedule (daily, weekly, monthly, quarterly, yearly) with end date and remaining count",
                "Payment terms with early-payment discount days and percentage; assigned to invoices and bills for due-date calculation",
                "Multi-currency FX revaluation: revalue foreign-currency balances at a chosen rate date, posting unrealised gain/loss entries automatically",
                "Analytic accounting: multiple analytic plans and accounts for project, department or cost-centre tracking; budgets with line items and budget-vs-actual variance reports",
                "IFRS reporting: framework per company (full IFRS, IFRS for SMEs, IPSAS), statement line definitions, account-to-line mapping, generated statements with comparative periods, and disclosure notes",
                "EBITDA, cash flow (operating/investing/financing), consolidated multi-company and intercompany elimination reports",
                "TOT return, excise return and annual profit tax return with tax-to-book reconciliation, alongside VAT and withholding",
                "Bank reconciliation rules for automatic matching; OFX and CAMT.053 statement import alongside CSV",
                "Fixed asset revaluations, units-of-production depreciation and maintenance logs with cost tracking",
                "AI OCR for vendor bills: upload scanned invoices, extract vendor, amounts and line items, review and confirm into draft entries",
                "Sub-ledger bridges: payroll pay runs, POS orders, fleet costs, inventory moves and price differences posted to the ledger automatically; salary bank payment confirmation (Dr Salaries Payable / Cr Bank); POS daily Z-report summary mode; landed-cost variances; per-vehicle analytic accounts; rental revenue and customer deposits through the fleet bridge",
                "Payroll pay runs are booked at month end from the chart's payroll accounts or your own mappings; POS sales reach the books once through their invoices; fleet costs are booked for the cost types you map",
                "Goods in transit: stock in transit locations is valued on its own Inventory in Transit account until it arrives",
                "Journal entry attachments: attach receipts, contracts or bank advice to a draft entry; files are kept privately and checked for what they really are",
                "Early-payment discounts: Register payment offers the payment term's discount when the rest is paid in time; the invoice is paid, the MoR receipt shows nothing left, and the discount is booked as cash discount granted (VAT unchanged)"
            ]
        },
        {
            id: "products",
            group: "erp",
            title: "Products, Variants & Multi-Tier Price Lists",
            badge: "Catalog Core",
            badgeColor: "bg-sky-500/10 text-sky-600 border-sky-500/20",
            icon: <FeatureBoxesIcon className="w-8 h-8 text-sky-600" />,
            description: "One catalog for Sales, POS, Purchasing, Inventory and the online store: goods, consumables and services with units, barcodes, variants, price lists and Ethiopian MoR e-invoicing fields from day one.",
            features: [
                "Products with nested categories, separate base, purchase and sales units with conversion ratios, minimum order and sold-in-multiples rules",
                "Packaging levels (unit, inner pack, case, pallet) with GS1 GTINs that scan as their quantity, and automatic SKUs and in-store EAN-13 barcodes",
                "Kits and bundles (fixed components, priced against the components' total) and combos with choice groups, defaults and extra prices",
                "Picture gallery with a main picture, and attachments such as spec sheets, certificates and manuals",
                "Attributes and variant matrix (Size × Color…): every combination becomes its own product with SKU, barcodes, cost, price extra and MoR item code",
                "Price lists for Retail, Wholesale, Distributor and VIP: fixed price, % off or % on cost, by product, several products at once, category or everything, quantity breaks and promotion dates",
                "Customer price lists: put customers on a list and they buy at its prices; a contact person buys at the company's list",
                "Barcode, QR and price label printing: EAN-13 / Code 128 / QR, label rolls and A4 sticker sheets, saved label sizes, prices from any price list",
                "USB, Bluetooth and phone-camera barcode scanning on every screen, with check-digit validation against misreads",
                "Ethiopian MoR (EIMS) fields on every product: item code, tax code, HS code, excise and readiness check before invoicing",
                "Where each product is used: can be sold, can be purchased and available in the Point of Sale, and open any product from the form you are in to change it",
                "Full change history per product showing who changed what, from the web or the mobile app",
                "Mobile app: search, scan, create and edit products, see each product's variants and its price on every price list",
                "Product reports: catalog make-up, completeness, margins and the lowest-margin products, and gaps (no barcode, price, cost, category or picture, below cost, not e-invoice ready) with CSV",
                "HMAC-SHA256 signed QR codes with version tracking for anti-counterfeiting and authenticity verification",
                "Per-category specification attributes (colour, material, weight…) that appear on the product form when a category is chosen",
                "Vendor prices per product (vendor, currency, MOQ, lead time) used by Purchasing replenishment",
                "AI-powered product description generation and automatic category suggestion from the product name",
                "Multi-currency price lists with automatic exchange-rate conversion to the base currency",
                "Low-stock products report: products below their reorder point per warehouse, with deficit and CSV export (linked to Inventory when subscribed)",
                "Product settings for numbering, defaults for new products and required fields",
                "Price comparison report across lists and CSV export of the catalog"
            ]
        },
        {
            id: "inventory",
            group: "erp",
            title: "Multi-Warehouse Inventory & Costing Engine",
            badge: "Supply Chain",
            badgeColor: "bg-blue-500/10 text-blue-600 border-blue-500/20",
            icon: <Boxes className="w-8 h-8 text-blue-600" />,
            description: "Enterprise warehouse stock management with multi-bin locations, serial/batch tracking, automated reorder triggers, and FIFO/AVCO valuation queues.",
            features: [
                "Stock on hand by product, warehouse, location and lot, following the company/branch switcher, with barcode scanning",
                "Receipts, deliveries, internal moves and returns that move all their lines at once when marked done",
                "Stock adjustments with the reason kept in an append-only movement history; cost hidden from people without the valuation permission",
                "Stock tab on every product and a product with stock cannot be archived; mobile stock look-up and adjustment",
                "Stocktakes: cycle, full, blind and spot counts by scanning on web and mobile, accuracy and the value found and missing, approval before the differences post, send back with lines to recount, and a second approver from a value you set",
                "Lots and serial numbers: tracking per product with shelf life, expiry, best-before, removal and alert dates, FEFO picking, quarantine and recall, and full traceability on web and mobile",
                "Replenishment: min/max reordering rules with forecast, demand-based suggestions and days of cover, one-click or automatic ordering into draft receipts and inter-warehouse transfers; downloadable reorder list CSV for tenants without Purchasing",
                "Stock routes: buy, make-to-order, dropship and consignment procurement strategies per product and warehouse; consignment stock (vendor-owned, excluded from valuation) with consume-to-own action",
                "Scrap: reasons, notes, who and when, valued at the stock's cost, scrap every expired lot at once, undo a scrap, and the scrap value report by reason, product and month",
                "Inventory dashboard: what each operation has to process and what is late, stock, reordering, expiring lots, stocktakes, scrap and 14 days of moves, on web and mobile",
                "Inventory settings per company: default costing, removal strategy, negative stock, expiry alerts, and document numbering that never reuses a number",
                "Warehouse routes: receive in 1, 2 or 3 steps (Input, Quality check, Store) and deliver in 1, 2 or 3 steps (Pick, Pack, Ship); each step is created when the one before is done, carrying the lots, a delivery waits for its pick, and a steps bar shows the whole chain; a mobile To do list for pickers",
                "Packages and pallets: pack loose stock into a box, pallet or crate, move the whole package in one go, unpack it; Put in pack and Add package on transfers; packed stock is used when loose stock runs out; scan a package label on web or mobile",
                "Putaway rules: store arriving goods by product, category or anything, with a limit per location so a full bin hands over to the next rule, and a tester that shows where a product would go",
                "Inventory reports: stock valuation by FIFO layers, AVCO average or standard cost (today or any past day) with a check that the layers hold the stock, a moves pivot, stock aging, slow movers and dead stock, expiring lots, and a stocktake variance audit by count, product and counter; CSV export, on web and mobile",
                "Standard costing with variances: standard-cost products enter stock at their standard, the price paid differently is tracked as purchase price variance by product, vendor and month, and a new standard revalues the stock on hand, with a suggested standard when prices drift",
                "Printable delivery slips, picking lists (sorted by source location) and per-package packing slips (A4, Amharic and English, Gregorian and Ethiopian dates) on web and mobile",
                "Product forecast view: on hand, reserved, incoming, outgoing, runs-out date and running-balance timeline per warehouse on web and mobile",
                "Mobile barcode scanning in To do operations and batch pick lists (camera or Bluetooth/USB rugged scanner): scan location, product/SKU, lot/serial or package, warn on over-scan; Mark done moves what was picked",
                "Stock requests between warehouses: ask another warehouse for stock, an approver decides what is sent and the transfer is created, then follow it to received, on web and mobile",
                "Batch and wave picking: group open transfers (or let a wave take the oldest ready ones), pick everything from one list sorted by location, and mark them all done at once, on web and mobile",
                "In-context stock popover on Sales order lines showing per-warehouse on-hand and forecast, shortage warning, and link to Forecast on web and mobile",
                "Transfers between warehouses go through transit: ship into the Transit location, receive at the other warehouse, and an In transit page (web and mobile) with days on the road, late flags, value and anything left over",
                "QR scan receiving at the destination warehouse: printed slips carry an HTR QR code; scan it or enter the reference on In transit (web & mobile) or To do (mobile) to open the arrival step and confirm lines",
                "Scrap, Inventory adjustment, and Damaged / Quarantine staging locations per warehouse: adjustments and stocktakes post against the virtual adjustment location; staging holds damaged receipts/returns without being picked or counted for replenishment",
                "Multi-warehouse, multi-aisle, and bin-level location inventory tracking",
                "Python-delegated real-time inventory costing: AVCO (Weighted Average) and FIFO queues",
                "Serial number and batch/lot expiration tracking with quarantine capabilities",
                "Automated stock replenishment thresholds, safety stock alerts, and min/max triggers",
                "Inter-warehouse stock transfer requisitions with in-transit tracking",
                "Physical stock count reconciliation with adjustment variance journals"
            ]
        },
        {
            id: "purchasing",
            group: "erp",
            title: "Procurement, Vendor Management & 3-Way Match",
            badge: "Procure-to-Pay",
            badgeColor: "bg-amber-500/10 text-amber-600 border-amber-500/20",
            icon: <ShoppingCart className="w-8 h-8 text-amber-600" />,
            description: "End-to-end purchasing lifecycle from purchase requisitions and RFQs to PO issuance, Goods Received Notes (GRN), and 3-way invoice matching.",
            features: [
                "Requests for quotation and purchase orders (web + mobile): vendor picker with one-step vendor creation, lines priced from the vendor price list (quantity breaks, lead times, validity, vendor codes) or the product cost, Ethiopian VAT 15% / 0% / exempt or turnover tax 2% / 10% per line, sections and notes, live totals, history",
                "Order approval above an amount set in Purchasing Settings, with a To approve queue for managers; Mark as sent, Confirm, Cancel, Lock and Duplicate; printable A4 request / purchase order in Amharic and English; CSV export",
                "Receipts with Inventory: confirming an order creates the receipt into the chosen warehouse, partial receipts make backorders, received quantities show on every line and fully received orders can lock themselves",
                "Replenishment to purchasing in one click: select the products to buy and get one request for quotation per preferred vendor, with the products that have no vendor price named",
                "Make-to-order → RFQ: confirming an MTO sale automatically creates an RFQ to the product's preferred vendor; lines are added to an existing draft when one is open for the same vendor; missing vendors trigger a notification",
                "Consignment → vendor bill: consuming consignment stock adds a line to a draft vendor bill for the owner; reversals remove it while the bill is a draft, or note a credit note is needed when posted",
                "Purchase requisition workflow with tiered managerial approval routing",
                "Vendor credit and debit notes from a posted bill: a credit note settles what is open on the bill and is booked the other way round",
                "Landed costs (freight, duty, insurance) spread over receipts by value, weight, volume or quantity",
                "Purchase agreements: blanket orders (long-term vendor agreements drawn down via POs) and calls for tender, with agreed lines, auto-numbering and PO creation from the agreement",
                "Full purchase return workflow: draft → approved → received → inspected → done, with seeded return reasons, per-line inspection (received/restock/scrap) and automatic vendor credit note creation",
                "Vendor directory with performance scorecards: on-time delivery, price competitiveness, quality and responsiveness scores per vendor per period, with order and return history",
                "Purchasing reports dashboard: KPI cards, top vendors/products by spend, monthly spending trend, requisition and agreement stats, with CSV export (orders, vendor summary, product summary)",
                "Purchase returns list and a consignment To bill list on web and mobile",
                "Alternative requests for quotation (web + mobile): ask other vendors for the same products in one click (priced from each vendor's price list), compare the offers side by side with the best price per product, missing products, the cheapest complete offer and the earliest delivery marked, then Choose one: it is confirmed and the other requests are cancelled with the reason",
                "Automated Purchase Order (PO) dispatch with vendor contract pricing",
                "Goods Received Notes (GRN) with barcode scanning and quality inspection notes",
                "Vendor bills in Invoicing (web + mobile): bill reference, VAT or turnover tax per line, tax withheld, numbering, payments to vendors by transfer, cheque, CPO or mobile money, payable and overdue totals, CSV export",
                "3-way match: bills made from purchase orders are checked against the order price and the received quantity; differences are accepted explicitly and listed on the bill",
                "Coming next: import purchases from foreign vendors (proforma, forex and LC, shipments via Djibouti to the dry port, customs duties, landed cost per item)"
            ]
        },
        {
            id: "sales_crm",
            group: "erp",
            title: "Sales Orders, CRM & Electronic Invoicing",
            badge: "Order-to-Cash",
            badgeColor: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
            icon: <Receipt className="w-8 h-8 text-indigo-600" />,
            description: "Omnichannel customer pipeline management with price lists, credit limits, sales quotations, commercial invoices, and e-invoicing compliance.",
            features: [
                "One Contacts base for every module: companies and the people who work there, marked Customer and/or Vendor, so nobody is entered twice",
                "Customers with TIN / VAT for e-invoicing, categories, tags, price list, credit limit, payment terms and account manager",
                "Duplicate warning by TIN, phone (any format: 09…, +251…) or email while a contact is entered",
                "Contact history: every change plus logged calls, meetings, emails, visits and notes (with which person)",
                "CRM leads: sources, owners, qualification (need, budget, timeline, decision maker), status with time in each, convert into a customer and a deal",
                "Pipeline board: drag deals through stages with default win probabilities, weighted revenue per stage, stuck and past-close warnings, won and lost with reasons",
                "My activities: calls, meetings, emails, visits and to-dos for yourself or a colleague, overdue / today / upcoming, outcome logged on the history",
                "Weighted sales forecast by expected close month, CRM set-up of pipelines, stages, lead sources and lost reasons",
                "Import leads and deals from Excel or CSV: columns matched by name, every row checked first, duplicates skipped, missing sources and customers created on request",
                "Salespeople see their own leads, deals and activities; managers see everyone's",
                "Mobile CRM: my day, leads, deals and follow-ups in the app: qualify and convert leads, move deals through stages, mark them won or lost, plan the next step on the go",
                "Follow-up log on every lead and deal: call, meeting, visit, email, Telegram, WhatsApp or SMS, who contacted whom, when (backdated too), outcome, numbered 1st, 2nd… contact, next step in the same form, last contact in the lists",
                "Lead duplicate check by phone, email or company name before creating, and automatic lead scoring (BANT: budget, need, timeline, decision maker, 0\u2013100)",
                "Lead routing: round-robin, territory or workload strategies, with configurable rules per source or region",
                "Web-to-lead forms: build a public form with custom fields, embed it on your website, submissions create leads automatically with duplicate checking",
                "CRM teams with members and leader, territories assigned to teams, and sales targets with quota tracking and commission rates per team",
                "CRM complaints: register a complaint from a customer, assign to a team or a person, resolve with notes, close, reopen, and collect a satisfaction rating (1\u20135); export CSV; summary dashboard with average resolution time and satisfaction",
                "CRM executive dashboard: lead and deal KPI cards, pipeline overview, sales funnel with conversion rates, and sales velocity (deals \u00d7 win rate \u00d7 avg size \u00f7 cycle days)",
                "CRM reports: leads by source, month and owner with conversion rates; deals won and lost with reasons and competitors; rep performance table; full-funnel analysis with stage-to-stage conversion; revenue forecast matrix (pipeline, best case, committed, closed with historical accuracy); rotting deals list (stuck longer than threshold); customer cohort retention analysis by month or quarter; date range and pipeline filters; CSV export",
                "Mobile CRM completion: complaints list with filters, team overview, and dashboard KPIs in the app alongside leads, deals and activities",
                "Dynamic pricing rules, tiered volume discounts, and customer-specific price lists",
                "Quotations and sales orders in one record (S00001…): customer's price list with quantity breaks, sections and notes, expiry and delivery dates, salesperson and the customer's PO reference",
                "Taxes in the MoR order from the calculation service: excise before discount, per-line discounts, VAT 15% on VAT15 lines, TOT2/TOT10 turnover tax, B2G half-VAT withholding and the 3% withholding shown, banker's rounding; lines keep the product's MoR invoice fields",
                "Mark as sent, confirm (credit limit: warn, block or off, with an override permission), cancel with a reason, set back to quotation, lock and duplicate; salespeople see their own orders",
                "Order progress from quotation to paid; confirming reserves the stock in the warehouse that has it, and deliveries to customers with overdue invoices can be warned or blocked",
                "Sales + Inventory: confirming creates the delivery (Pick -> Pack -> Ship routes too), delivered quantities flow back to the order, backorders for what is left, cancelling cancels open deliveries",
                "Quotation templates and optional products: start a quotation from a template, offer optional products the customer can add with one click, and see the margin of every line and of the quotation (for people allowed to)",
                "Dispatch: picking lists and packing slips with weights, volumes and whole packages; optional scan-everything check before goods leave; proof of delivery on the phone with the recipient's signature and photos; invoice drafted or posted automatically when the delivery is done",
                "Mobile sales: quotations and orders in the app, new quotation with customer and products, confirm, mark sent or cancel on the go",
                "Invoicing: create invoice from an order (ordered or delivered quantities), invoice status and orders to invoice, customer invoices numbered per company with the buyer and products snapshotted for MoR, post, reset before MoR registration, CSV",
                "Payments as MoR sales receipts (never more than due, transaction or cheque number, FULL or PARTIAL) and credit notes with the MoR reason; posted and registered documents cannot be changed or deleted",
                "Debit notes that charge more on any posted invoice, paid or not: a new amount to collect, registered with MoR against the invoice's IRN",
                "Credit part of a product's price (a discount, a defect) as a price adjustment with its VAT, by amount, by the price it should have been, or one amount spread over all lines; never more than what is left on the line",
                "Line discounts as a percent or a fixed amount, as you choose in the settings, with the other one shown",
                "Customer payments list: everything received, by method, customer and date, with print, send to MoR and cancel, and register a payment from the list",
                "Credit and debit notes from the mobile app too, by units, a new price or an amount, and a Paid tab for fully paid invoices",
                "Verify any registered document with MoR and see every difference, cancel several documents at MoR at once, and send everything waiting from the app",
                "Changing saved MoR credentials, the certificate entered by hand or the MoR address needs a one-time code sent to your own email or phone",
                "Taxes with banker's rounding as MoR requires (error 7012); receivable and overdue totals; invoices and payments on the phone too",
                "Ethiopian MoR e-invoicing as an add-on module: onboarding with a locked seller identity, encrypted credentials and INSA certificate, every invoice, credit note and receipt registered (IRN, RRN, QR), a tamper-proof (WORM) queue that retries when MoR is down, cancellation with MoR reason codes and an exchange log",
                "Customers get their invoices, credit and debit notes and receipts by email and SMS (both when they have both), with a private link to view and print the MoR document without signing in; POS cashiers can type a phone to text the invoice and receipt",
                "SMS for the whole system with AfroMessage, GeezSMS, Twilio or any gateway: encrypted token, test SMS, daily limit and a log of every message",
                "A company or a branch can have its own SMS gateway (provider, sender name, token and daily limit); texts go through the branch's, else the company's, else the default gateway",
                "Withholding receipts from the supplier's IRN: MoR gives the invoice, seller and amounts, the bill is found, and the receipt is registered with MoR in one step — also from purchase orders",
                "One-click quotation from a CRM deal; confirming it wins the deal with the order total. Public web forms for your website create leads, without duplicates",
                "CRM customers: open deals, pipeline and last contact per customer, related companies, and merging duplicates (accounting history stays on the original). Customer feedback with NPS, service requests beside complaints, activity reminders and logged emails, on web and mobile",
                "CRM duplicate detection by phonetic name, email, phone and TIN with confidence scores and one-click merge. Company hierarchy: parent holding to subsidiaries to branches as a tree view. Customer health and churn risk scores based on activity, orders, overdue invoices, complaints and NPS",
                "CRM click-to-call and SMS follow-ups from the customer card through the VoIP service and SMS gateway per company/branch (mobile: native dialer via VoIP phone.actions slot with call logging). Activity email reminders alongside in-app and push. Quotation discount approval through the approval engine — approved discounts write onto draft quotation lines and mark the order for tax recalculation",
                "MoR invoices and receipts print on A4 or on 80 / 58 mm receipt printers, on the web and the mobile app",
                "Cancellations at MoR can need a second person's approval; approved requests are cancelled at MoR in one call",
                "E-invoicing (MoR EIMS) is its own module: take Sales, POS or Accounting without it, and the moment it is added they all register with MoR; invoices posted before can still be sent",
                "Partial payments registered with MoR one receipt at a time, the last one closing the invoice",
                "MoR's signed QR printed exactly as MoR issues it on invoices, receipts, the customer's link and withholding certificates",
                "E-invoicing log exports to CSV and Excel, filters by document type, and the MoR payloads follow MoR's own API collection",
                "E-invoice register and daily X/Z reports per MoR system (web and app): every registered document with its IRN, counter and status, totals net of credit notes, CSV and Excel, and a printable day summary by tax code and payment method",
                "A MoR system number for each till, device or branch: their own counters, chain and sign-in, chosen automatically for every sale and receipt",
                "E-invoicing set up per company and per branch: every company keeps its own TIN, credentials and certificate, and each branch can send its own address, sub-TIN and contact to MoR",
                "Foreign-currency invoices and payments book realised exchange differences; month-end FX revaluation is reversed automatically, and fixed assets follow the IAS 16 revaluation model and IAS 36 impairment tests",
                "POS payments reach MoR with their real method (card, Telebirr, bank transfer), store credit and refunds never raise a sales receipt",
                "Set MoR tax codes, HS codes and excise rates for many products at once, or import them from a CSV checked row by row before anything is saved; add new MoR units and regions yourself",
                "INSA certificates without OpenSSL: generate the 2048-bit key and CSR (CN = TIN, serialNumber = system number), checked before it leaves, sent to INSA with the PDF request form from the right email, the returned certificate verified and installed, the previous one kept as a backup, and expiry warnings by app and email",
                "Accounting e-invoicing log: every request to MoR and INSA with the customer, the exact payload sent and the answer received, searchable by invoice, IRN, RRN, customer or TIN",
                "Export for MoR auditors: a ZIP of a period's registered documents, every exchange with MoR, cancellations and counters, with a SHA-256 manifest and the retention period",
                "Full company data export: every table as CSV in one ZIP, secrets left out, so a taxpayer can keep a copy or move",
                "Exchange-rate check before MoR: a foreign-currency document whose rate is too far from the recorded rate is held back with both rates (MoR code 7030)",
                "POS keeps selling when MoR does not answer; the final receipt, with MoR's IRN and QR, prints only once MoR registered the sale, and MoR pending on the till lists what still waits (web and app)",
                "All MoR transaction types (B2C, B2B, B2G, G2C, G2B, G2G and export) with zero-rating and buyer-TIN rules; invoices and receipts printed in the MoR layout with both calendars, QR code and the amount in words",
                "Pick or create the customer without leaving the order or invoice, and fill in the TIN, region or city the sales type needs right there",
                "Printable quotations and sales orders (A4, Amharic and English, Gregorian and Ethiopian dates, amount in words) on web and mobile",
                "Sales Intelligence & Executive Reports (web + mobile): period-over-period revenue trends, quotation-to-order conversion funnel, aged receivables (Current, 1-30, 31-60, 61-90, 90+ days), top customers, top products with margin, and regional revenue breakdown with CSV export",
                "Sales Commission & Representative Performance (web + mobile): multi-tier plans (invoiced, paid, or gross margin with category accelerators), order commission splits (up to 5 reps totaling 100%), period freeze & payouts, and live quota-attainment leaderboard",
                "Subscriptions & Recurring Invoicing (web + mobile): subscription plans (weekly/monthly/quarterly/annual), automatic invoice generation on schedule, upsell/downsell with prorated MRR tracking, pause/resume/renew lifecycle, MRR/ARR dashboard with charts and CSV export",
                "Customer Returns (RMA/2026/00001), Inspection & Store Credit (web + mobile): return window & approval settings, Inventory return transfer, line-level inspection (restock, scrap, replacement), credit notes, instant refunds (Cash, Bank Transfer, Telebirr, M-Pesa, Cheque/CPO), and redeemable customer store credit",
                "Credit limit validation and customer account aging receivables reports",
                "Statutory Ethiopian MoR e-invoicing with manual Send to MoR (single & bulk), POS auto-send toggle, WORM outbox, QR code (hidden until registered) and Store Credit exclusion",
                "Delivery note dispatch and automated billing integration with General Ledger"
            ]
        },
        {
            id: "pos",
            group: "erp",
            title: "Retail Point of Sale (POS) & Cash Drawer",
            badge: "Omnichannel Retail",
            badgeColor: "bg-teal-500/10 text-teal-600 border-teal-500/20",
            icon: <Store className="w-8 h-8 text-teal-600" />,
            description: "High-speed full-screen touch point of sale with barcode and QR scanning, split payments, cash session reconciliation, and restaurant/hospitality mode.",
            features: [
                "Touch-optimized POS register terminal, full screen without the ERP menus, with a kiosk full-screen button",
                "Scan to sell: USB/Bluetooth scanners anywhere on the screen, camera barcode/QR scanning on web and mobile, and a typed barcode, item code or SKU plus Enter",
                "Register sessions: opening cash float, cash in/out movements, sales totals, and closing reconciliation with variance reporting",
                "Sales history and transaction browser: search by order number or customer, filter by date range, order type (dine-in, takeaway, delivery), and payment status",
                "Split payment methods: Cash, Credit Card, Mobile Money (Telebirr, M-Pesa), Customer Credit, and configurable custom payment types",
                "Z-Reports & cash reconciliation: end-of-day reports showing expected vs. actual balances, payment method breakdowns, and variance alerts",
                "POS Reports Dashboard: sales summary with KPIs (revenue, orders, avg order value, refunds), top products by revenue, hourly sales heatmap, and discount/void/refund audit trail",
                "Restaurant/hospitality mode: floors and tables, table state tracking, and dine-in order management",
                "Multi-terminal branch management: per-terminal permissions (allow discount, price override, refunds), warehouse assignment, and cashier session locks",
                "Instant inventory deduction from designated warehouse and automated revenue posting to General Ledger",
                "Keyboard shortcuts for rapid checkout (F-keys for common actions, barcode scanning without field focus, never submit form on barcode Enter)",
                "Refund and void management with approval permissions and full audit trail for compliance; partial and multiple refunds tracking refunded quantities per line",
                "Customer on ticket: attach existing or walk-in customers to orders, support customer credit limits and account aging",
                "POS-Invoicing bridge: paid orders auto-create posted invoices; refunds auto-create credit notes; same Python tax engine as Invoicing ensures totals match to the cent",
                "POS-Inventory bridge: paid orders auto-create stock deliveries from the terminal's warehouse; refunds auto-create stock returns",
                "Bridge status per order (pending/done/failed) with retry; session cannot close while bridges are incomplete",
                "Configurable POS categories: color-coded touch buttons, parent-child hierarchies, sort order, and image support",
                "Receipt printing from the browser (80mm and 58mm thermal layout per terminal), company info, lines, taxes, payments, MoR IRN and QR code; mobile shares as PDF",
                "Denomination counter for cash counting at session open and close (per-currency notes and coins grid with running total)",
                "Blind close: cashier counts cash without seeing the expected balance; variance visible only to report viewers",
                "CSV export for Transactions, Z-Reports and Reports (server-side, company/branch scoped)",
                "Z-report printable layout (browser @media print)",
                "Quick create customer at checkout using the shared customer field of Sales and Invoicing",
                "Switch cashiers without closing the register: pick the cashier and type their PIN (locked for 15 minutes after five wrong tries), on web and mobile",
                "Telebirr and card payments recorded at the register with the Telebirr transaction ID or the card approval code",
                "Settings per terminal for the receipt printer, cash drawer and customer display",
                "Quick-create product at checkout: barcode not found prompts the cashier to create the product right inside POS (name, price, barcode), requires create_products permission",
                "Settle customer invoices at the POS register: look up a customer's open invoices, select one, and collect payment using any POS payment method — recorded through the Invoicing module"
            ]
        },
        {
            id: "fleet",
            group: "erp",
            title: "Fleet, GPS Telematics & Vehicle Rental",
            badge: "Fleet Module",
            badgeColor: "bg-lime-500/10 text-lime-600 border-lime-500/20",
            icon: <Truck className="w-8 h-8 text-sky-600" />,
            description: "A separate Fleet module for cars, trucks, buses, motorbikes, three-wheelers and construction equipment, electric or fuel, with live GPS tracking and rental by the hour, day, week or month.",
            features: [
                "Vehicles and equipment by type, group and powertrain (petrol, diesel, electric, hybrid), meter type, driver assignment with history, archive and restore",
                "Drivers linked to employees with Ethiopian licence classes and expiry",
                "GPS devices: unknown trackers appear live in Unclaimed (IMEI masked); a company claims one by typing or scanning its IMEI, authorizes it and binds it to a vehicle; one company per device",
                "Any phone can be a tracker from the mobile app (QR code to claim it); every Traccar tracker model (200+: Teltonika, Concox/GT06, Coban, SinoTrack, Queclink ...) through one gateway, with alarms as alerts",
                "GPS devices added by hand (IMEI typed or scanned, model with its port, SIM) or claimed from Unclaimed",
                "Live map with clustering, colours for moving, idle, parked and offline; trips, speeding, harsh driving, low fuel/battery and geofence enter/exit/speeding alerts",
                "Vehicle history: route replay with speed-colored polyline, playback controls, stops and parking markers, timeline, trips, fuel, charging, alerts, geofence events and daily totals for any date range",
                "Draw geofences on the map: circles by centre and radius, polygons by their corners; drag to move or resize, add and remove corners, reshape saved geofences",
                "Vehicle report for any range up to 92 days: distance, trips, driving, idling, parking, fuel, charging, alerts and costs per vehicle with totals and CSV export",
                "Fuel logs, EV charging sessions, maintenance plans with due status and service logs, costs, documents and incidents",
                "Rentals: classes and price lists, bookings without overlaps, contracts, check-out/check-in, timesheets, return charges and rental reports",
                "Notifications to the fleet team: critical alarms at once, driving alerts bundled per vehicle per day, tracker offline, daily maintenance, document and rental-return digests; each person picks in-app, push, email or off",
                "Vehicle history: route replay with speed-colored polyline, playback controls, stops and parking markers, timeline, trips, fuel, charging, alerts, geofence events and daily totals for any date range",
                "Vehicle report for any range up to 92 days: distance, trips, driving, idling, parking, fuel, charging, alerts and costs per vehicle with totals and CSV export"
            ]
        },
        {
            id: "voip",
            group: "erp",
            title: "VoIP, Cloud PBX & Contact Center",
            badge: "VoIP Module",
            badgeColor: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
            icon: <PhoneCall className="w-8 h-8 text-indigo-600" />,
            description: "Provider-agnostic SIP/WebRTC trunks (Ethio Telecom, Asterisk, 3CX, Twilio, Africa's Talking), floating softphone with screen pop, Phone Companion for mobile SIM lines, queues, encrypted recordings and analytics.",
            features: [
                "Generic SIP over WebRTC (WSS), Ethio Telecom/Safaricom SIP, Twilio, Africa's Talking, Telnyx (Ed25519 + 5-min replay check), and Vonage (HS256 JWT + payload_hash) behind one adapter interface with encrypted credentials",
                "Floating WebRTC softphone on every page: dial pad, mute, hold, blind/attended transfer, DTMF, call timer, recent calls, missed-call badge, and incoming-call screen pop",
                "Click-to-call on phone numbers in Contacts & CRM Leads via the phone.actions slot; every call lands on the matched record's Activity Timeline",
                "Mobile Phone Companion mode (opt-in): log cellular calls, native dialer click-to-call, and offline-safe queue upload",
                "Contact center queue board, live agent states (Available, Busy, Wrap-up, Offline) over WebSocket, scheduled callbacks, encrypted call recordings with retention cleanup, and CSV reports"
            ]
        },
        {
            id: "manufacturing",
            group: "erp",
            title: "Manufacturing (MRP), Quality & Plant Maintenance",
            badge: "Manufacturing Module",
            badgeColor: "bg-orange-500/10 text-orange-600 border-orange-500/20",
            icon: <Factory className="w-8 h-8 text-orange-600" />,
            description: "World-class discrete, process and batch manufacturing built for Ethiopian plants: agro-processing, food and beverage, pharmaceuticals, textile, leather, cement, plastics, metal works and assembly.",
            features: [
                "Multi-level Bills of Materials with components, by-products, scrap factors and yield; normal, kit and phantom BoM types; operations/routing with work centers",
                "Manufacturing Orders with full lifecycle: Draft, Confirmed, In Progress, Done; partial production, split/merge, backorders; new/edit forms on web and mobile",
                "Work Orders per operation at each work center with start/pause/finish, time tracking, labor time per operator feeding payroll",
                "Shop-floor view for tablet/kiosk with barcode scanning for lot/serial capture during consumption and production",
                "MPS/MRP planning run: master production schedule, net requirements, planned MOs and purchases with lead times; finite-capacity scheduling with Gantt",
                "Subcontracting: send components to vendors, receive finished goods, track service fees and partial deliveries",
                "Quality Control points (pass/fail, measurement, photo checks); AQL sampling plans, SPC charts, non-conformance reports, CAPA workflows, batch genealogy with mock-recall",
                "Plant Maintenance (CMMS): equipment registry, corrective/preventive/predictive maintenance, spare parts, OEE tracking with availability/performance/quality",
                "PLM: engineering change orders (ECOs) with approval workflow, BoM versioning with immutable snapshots, process recipes with parameters",
                "Ethiopia-specific: production certificates, bilingual label templates (English/Amharic), local unit conversions",
                "Scrap recording with reasons and unbuild/disassembly orders to recover components",
                "Cost roll-up through the Python calculation engine: materials, labor, overhead per work center",
                "Reports: production vs plan, OEE trend, quality analytics (NC/CAPA), maintenance MTTR, yield/scrap analysis, cost variance, WIP valuation",
                "Excise tax (Proclamation 1186/2020) computed automatically at production for excisable goods; rate per product or category, journal entry to liability and expense accounts via Accounting bridge",
                "Machine-down alerts: report equipment breakdown from the shop floor, automatic corrective maintenance request, app notification and SMS to the maintenance contact on duty",
                "Notifications: order ready, production completed, quality check failed, material shortage, work order assignment, machine-down alert, excise posted",
                "Lab Information (LIMS-lite): test methods, specifications, stability studies, retained samples with storage and disposal tracking",
                "IoT/PLC Device Bridge: MQTT, OPC UA, Modbus and HTTP device registry with readings, alert rules and threshold-based notifications",
                "Energy & Utility Cost Allocation: electricity, water, steam and fuel meters, readings, cost allocation per work center, generator logs",
                "EFDA Compliance: GMP/GDP/GSP batch records, cleaning/line-clearance logs, environmental monitoring, equipment calibration, deviation/CAPA, product registration",
                "IES Standards & Conformity: ES numbers per product, Ethiopian Standards mark authorization, ECAE conformity certificates, metrology records, accredited lab results",
                "Import Materials: letter-of-credit and forex allocation, customs declarations, duty calculation, landed cost into material cost",
                "Export Production: duty-drawback/voucher records, export permits, buyer compliance, coffee traceability with ECX grades and EU deforestation-regulation due diligence",
                "Industrial Park Operations: park registration, monthly/quarterly/annual reporting, environmental and effluent monitoring logs",
                "Sector Templates: pre-configured settings for flour/feed mills, edible oil, beverages, dairy, coffee/tea, pharma, textile/garment, tannery, cement, plastics, furniture",
                "Ethiopian Calendar & ETB Costing: production planning in the Ge'ez calendar, ETB costing with multi-currency imported inputs",
                "AI Production Planner: suggests production schedule from demand, capacity, power-outage history and material ETAs",
                "AI Quality Assistant: anomaly detection on measurements, CAPA drafting, SOP Q&A from the Knowledge Vault",
                "Excise Stamps & Marking: stamp registry with available/applied/void lifecycle, excise at removal from factory via delivery hook",
                "Energy Cost per Unit Report: generator hours and fuel per period, cost per unit produced by work center"
            ]
        },
        {
            id: "agriculture",
            group: "erp",
            title: "Agriculture, Livestock & Smart Farming",
            badge: "Roadmap · Agriculture Module",
            badgeColor: "bg-lime-500/10 text-lime-700 border-lime-500/20",
            icon: <Sprout className="w-8 h-8 text-lime-700" />,
            description: "A separate Agriculture module for any farm: crops, greenhouses, coffee and other plantations, dairy, livestock, poultry, fish and bees, with IoT sensors and simple offline mobile apps.",
            features: [
                "Farm-type setup wizard that shows only the screens a dairy, crop, poultry or mixed farm needs",
                "Mapped fields and barns, crop plans, field tasks, spraying records and harvests per lot",
                "Animal register, breeding, health, feeding, weights and milk recording per cow",
                "Outgrower and cooperative intake, input credit and mobile money payments",
                "Traceability and certifications including GlobalG.A.P., organic and EUDR plot geolocation",
                "IoT weather stations, soil moisture, irrigation control, greenhouse climate and livestock collars"
            ]
        },

        // --- 2. WORKFORCE & TALENT ---
        {
            id: "biometrics",
            group: "workforce",
            title: "Biometric Terminal ADMS & Cloud Push",
            badge: "Enterprise Hardware",
            badgeColor: "bg-blue-500/10 text-blue-600 border-blue-500/20",
            icon: <Fingerprint className="w-8 h-8 text-blue-600" />,
            description: "Direct ZKTeco & Hikvision ADMS hardware integration over port 80 with multi-tenant domain routing and automated punch sync.",
            features: [
                "Real-Time ZKTeco ADMS & HTTP Push Protocol integration",
                "Biometric ID per employee, given automatically and never reused; punches matched on any authorized terminal",
                "Live sync queue per device (websocket): Waiting, Sent, On device or Failed with the device's reason, and Retry failed",
                "Employees deleted on a device are found (on reconnect, every 6 hours or Check device) and sent again automatically",
                "Employee page Biometrics section: Biometric ID and fingerprint, palm, face and card registration",
                "Enroll once, punch on every terminal: fingerprints, face and palm shared to the branch's terminals, or sent to other branches by an administrator",
                "Each terminal gets only what it can store (fingerprint, face, palm and their versions), as it reports or as an administrator sets",
                "ZKTeco access-control terminals (Security PUSH 3.x): registry, configuration download and real-time access events as punches",
                "Port 80 ADMS support with tenant-specific domain routing",
                "Live device heartbeat telemetry & online/offline status monitoring",
                "Automated punch-log synchronization & attendance reconciliation",
                "Quarantine queue for unregistered terminals with 1-click admin approval",
                "IP whitelisting and subnet mask filtering for physical terminals"
            ]
        },
        {
            id: "scheduling",
            group: "workforce",
            title: "Dynamic Shift Scheduling & Rostering",
            badge: "Smart Rostering",
            badgeColor: "bg-amber-500/10 text-amber-600 border-amber-500/20",
            icon: <Clock className="w-8 h-8 text-amber-600" />,
            description: "Multi-week cyclic shifts, overnight schedule management, auto-balanced day-offs, and interactive roster boards.",
            features: [
                "Multi-week rotating shift patterns and cyclic schedule assignments",
                "Overnight shift calculation spanning across midnight day-boundaries",
                "Automated day-off distribution & weekend balancing algorithms",
                "Interactive drag-and-drop team roster grid with schedule conflict detection",
                "Configurable grace minutes, tardiness deduction rules & automated lateness alerts",
                "Direct supervisor shift sign-offs and shift-swap request approval workflows"
            ]
        },
        {
            id: "workforce_flex",
            group: "workforce",
            title: "Workforce Flex (VET & VTO Opportunities Hub)",
            badge: "Labor Optimization",
            badgeColor: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
            icon: <Zap className="w-8 h-8 text-emerald-600" />,
            description: "Intelligent staffing flexibility system to broadcast and claim voluntary extra time (VET) and voluntary time off (VTO).",
            features: [
                "Paid Voluntary Extra Time (VET) shift broadcasting with auto-multiplier sourcing",
                "Excused Voluntary Time Off (VTO) for production flex and workflow balancing",
                "Automated labor law fatigue guardrails: weekly overtime caps & rest period protections",
                "FCFS, Seniority, and Fairness claim prioritization algorithms",
                "Auto-approval thresholds and manager claim review queue",
                "Automatic payroll deduction or PTO balance funding for unpaid VTO"
            ]
        },
        {
            id: "recruitment",
            group: "workforce",
            title: "End-to-End Recruitment & Applicant Tracking",
            badge: "Talent Acquisition",
            badgeColor: "bg-teal-500/10 text-teal-600 border-teal-500/20",
            icon: <Briefcase className="w-8 h-8 text-teal-600" />,
            description: "Complete candidate hiring pipeline with job requisitions, stage transitions, evaluation scorecards, and offer letters.",
            features: [
                "Interactive visual Kanban pipeline (Applied → Screened → Interviewed → Offered → Hired)",
                "Public job portal generation with custom question forms and resume uploads",
                "Multi-interviewer feedback scorecards and structured rating criteria",
                "Automated candidate email alerts, interview invitations, and rejection notifications",
                "1-click candidate conversion into active employee master records",
                "Offer letter generation with salary breakdown and expiry dates"
            ]
        },
        {
            id: "document_vault",
            group: "workforce",
            title: "Document Vault & Electronic Signatures",
            badge: "Compliance & Legal",
            badgeColor: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
            icon: <FileCheck className="w-8 h-8 text-indigo-600" />,
            description: "Encrypted organizational document repository, dynamic legal letter templates, and digital signature signing.",
            features: [
                "Employee document storage with expiry reminders (passports, IDs, certifications)",
                "Dynamic letter generator with placeholder merges (contracts, promotions, warning memos)",
                "In-app touch & stylus digital signature pad with legal timestamp audit metadata",
                "QR code verification generation for tamper-proof certificate authenticity",
                "Employee Self-Service (ESS) document downloads and upload requests",
                "Strict role-based access control protecting confidential personal records"
            ]
        },
        {
            id: "onboarding",
            group: "workforce",
            title: "Onboarding & Offboarding Lifecycle",
            badge: "Employee Journey",
            badgeColor: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20",
            icon: <UserCheck className="w-8 h-8 text-cyan-600" />,
            description: "Structured welcome checklists, departmental asset handovers, clearance forms, and structured exit interviews.",
            features: [
                "Role-specific onboarding task checklists with automatic assignees and due dates",
                "New hire welcome dashboard with buddy assignments and team orientation steps",
                "Offboarding asset return verification and department sign-off clearance workflows",
                "Structured confidential exit interview questionnaire with attrition analytics",
                "Automated IT account deprovisioning and permission revocation triggers",
                "Comprehensive onboarding progress tracking dashboards for HR managers"
            ]
        },
        {
            id: "attendance_command",
            group: "workforce",
            title: "Biometric Attendance Command Center & Labor Intelligence",
            badge: "Time & Labor",
            badgeColor: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
            icon: <UserCheck className="w-8 h-8 text-emerald-600" />,
            description: "5-minute automated biometric punch debouncing, overnight cross-midnight shift continuity, shift midpoint missed punch detection, and attendance regularization with immutable audit logs.",
            features: [
                "5-minute automated cooldown debounce ignoring duplicate biometric terminal taps with zero duplicate clutter",
                "Late arrival and early leave measured against each employee's real shift that day (override, holiday, rotation, Standard schedule)",
                "Attendance views: list, month grid with an icon per day and a legend, and a sortable monthly summary per employee",
                "Overnight cross-midnight shift continuity anchored to scheduled shift work dates without splitting into separate days",
                "Shift midpoint algorithmic formula identifying missed clock-in vs. missed clock-out punches accurately",
                "Midnight auto-day close for day shifts and 06:00 buffer for overnight shifts with zero overtime credited (0 OT)",
                "Pre-midnight shift closure warning alerts at 23:15 for employees and supervisors",
                "Mobile urgent grace-period ringing alarm for missed clock-in with 1-tap Ignore/Dismiss action",
                "Employee self-service attendance regularization requests with mandatory reason and adjusted time submissions",
                "Supervisor 1-click regularization approval workflow backed by immutable roster correction audit logs (attendance_correction_logs)",
                "Live Overtime Monitor (/attendance/overtime-monitor) with explicit manager prompt to grant or withhold overtime on force-close",
                "Voluntary Extra Time (VET) & Voluntary Time Off (VTO) governance with automated 5m & 1m pre-shift end push reminders",
                "Offline biometric batch synchronization with chronological sorting (punch_time ASC) preventing out-of-order session corruption",
                "Automated historical shift reconciliation reopening auto-closed records with supervisory overtime approval gate and USB/CSV import"
            ]
        },
        {
            id: "assets",
            group: "workforce",
            title: "Asset & Equipment Tracking",
            badge: "Physical Custody",
            badgeColor: "bg-slate-500/10 text-slate-600 border-slate-500/20",
            icon: <PackageCheck className="w-8 h-8 text-slate-600" />,
            description: "Enterprise hardware and equipment registry with barcode tracking, employee custody handovers, and condition audits.",
            features: [
                "Hardware catalog tracking laptops, phones, monitors, vehicles, and access tokens",
                "Barcode and serial number lookup with warranty and vendor purchase details",
                "Digital custody handover forms with employee acknowledgment signatures",
                "Routine asset audit scheduling with condition and maintenance logs",
                "Automatic asset return clearance requirement integrated with offboarding workflows",
                "Depreciation tracking and replacement lifecycle forecasting"
            ]
        },

        // --- 3. PAYROLL & EXPENSES ---
        {
            id: "payroll",
            group: "financials",
            title: "Automated Payroll & Python Calculation Engine",
            badge: "High-Precision Math",
            badgeColor: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
            icon: <DollarSign className="w-8 h-8 text-emerald-600" />,
            description: "High-precision Python calculation engine executing complex regional tax brackets, 7% pensions, and overtime formulas.",
            features: [
                "Dedicated Python FastAPI calculation engine delegation for zero-rounding error",
                "Statutory Ethiopian 2024 progressive tax brackets & 7% employee pension",
                "Pro-rated mid-month hiring and resignation salary split calculations",
                "Dynamic overtime calculation: Normal (1.25x), Night (1.5x), Weekend (2.0x), Holiday (2.5x)",
                "Automated loan installment amortizations and salary advance recovery",
                "1-click electronic bank transfer export (CBE, Awash, Dashen, Bank of Abyssinia formats)"
            ]
        },
        {
            id: "expenses",
            group: "financials",
            title: "Expense Management & Per Diem Claims",
            badge: "Expense Control",
            badgeColor: "bg-pink-500/10 text-pink-600 border-pink-500/20",
            icon: <CreditCard className="w-8 h-8 text-pink-600" />,
            description: "Comprehensive travel authorization, destination-based per diem rates, receipt uploads, and multi-tier approvals.",
            features: [
                "Destination-based regional per diem allowance matrices with policy caps",
                "Multi-category expense claims with receipt image attachments and mileage logging",
                "Multi-level managerial approvals with conditional threshold rerouting",
                "Direct payroll integration for tax-free per diem and taxable expense reimbursements",
                "Budget tracking by department, project, and cost center with spend variance alerts",
                "Audit-ready digital archive of all receipts, comments, and approval timestamps"
            ]
        },
        {
            id: "benefits",
            group: "financials",
            title: "Employee Benefits & Insurance Plans",
            badge: "Total Rewards",
            badgeColor: "bg-purple-500/10 text-purple-600 border-purple-500/20",
            icon: <HeartHandshake className="w-8 h-8 text-purple-600" />,
            description: "Corporate medical, life insurance, and benefit plan administration with open enrollment windows and payroll deductions.",
            features: [
                "Multi-tier benefit plan catalog (Medical, Dental, Life Insurance, Commuter)",
                "Configurable employer vs. employee premium cost-sharing percentages",
                "Open enrollment window scheduling with automatic employee notifications",
                "Dependent and beneficiary management with required relationship documentation",
                "Automatic payroll deduction integration for employee-paid premium portions",
                "Benefit claims history and coverage utilization reports"
            ]
        },

        // --- 4. PMS & CULTURE ---
        {
            id: "pms",
            group: "pms_culture",
            title: "Agile Project Management (PMS) & Boards",
            badge: "Agile Delivery",
            badgeColor: "bg-violet-500/10 text-violet-600 border-violet-500/20",
            icon: <Target className="w-8 h-8 text-violet-600" />,
            description: "Full Agile software delivery with multi-sprint backlogs, interactive Kanban boards, time logging, and team velocity metrics.",
            features: [
                "Interactive drag-and-drop Kanban sprint boards with swimlanes and WIP limits",
                "Multi-sprint backlog planning with story point estimation and priority flags",
                "Daily work hour time logging with task level timesheet approvals",
                "Automated sprint velocity charts, burndown analytics & completion forecasting",
                "Project milestone Gantt charts with dependency mapping and critical path tracking",
                "Departmental and individual KPI scorecards mapped to organizational objectives"
            ]
        },
        {
            id: "reviews",
            group: "pms_culture",
            title: "360 Performance Reviews & PIPs",
            badge: "Performance Culture",
            badgeColor: "bg-rose-500/10 text-rose-600 border-rose-500/20",
            icon: <Award className="w-8 h-8 text-rose-600" />,
            description: "Structured multi-rater review cycles, self-appraisals, peer feedback, 9-box talent calibration, and formal PIPs.",
            features: [
                "Configurable appraisal cycles (Annual, Bi-Annual, Quarterly, Probationary)",
                "360-degree multi-rater feedback (Self, Manager, Direct Reports, and Peers)",
                "Custom rating scale rubrics with core competency and KPI weighting",
                "9-Box Grid talent calibration matrix for leadership and succession planning",
                "Formal Performance Improvement Plan (PIP) workflows with milestone check-ins",
                "Historical performance progression graphs and promotion readiness indicators"
            ]
        },
        {
            id: "training_lms",
            group: "pms_culture",
            title: "Corporate LMS & Skill Matrix",
            badge: "Learning & Development",
            badgeColor: "bg-blue-500/10 text-blue-600 border-blue-500/20",
            icon: <GraduationCap className="w-8 h-8 text-blue-600" />,
            description: "Enterprise learning academy with course catalogs, video/document modules, quizzes, and competency matrices.",
            features: [
                "Course catalog management supporting video lectures, PDF guides, and quizzes",
                "Mandatory compliance training assignments with automatic deadline enforcement",
                "Departmental skill inventory and competency gap analysis matrices",
                "Self-service course enrollment and individual learning progress dashboards",
                "Automated course completion certificates with verifiable credentials",
                "Training expenditure and ROI reporting by department and training provider"
            ]
        },
        {
            id: "surveys",
            group: "pms_culture",
            title: "Pulse Surveys & Employee Engagement",
            badge: "Culture & Voice",
            badgeColor: "bg-amber-500/10 text-amber-600 border-amber-500/20",
            icon: <Radio className="w-8 h-8 text-amber-600" />,
            description: "Continuous employee sentiment measurement with anonymous eNPS pulse surveys, response analytics, and action tracking.",
            features: [
                "Scheduled recurring pulse surveys with randomized anonymous respondent tokens",
                "Standard Employee Net Promoter Score (eNPS) calculation and benchmark tracking",
                "Likert scale, multiple choice, and open-ended qualitative question types",
                "Sentiment breakdown by department, tenure bracket, and location",
                "Manager action plan tracking to address low-scoring sentiment areas",
                "Participation rate monitoring with automated non-intrusive response reminders"
            ]
        },
        {
            id: "grievances",
            group: "pms_culture",
            title: "Grievance & Whistleblower Portal",
            badge: "Ethical Workplace",
            badgeColor: "bg-red-500/10 text-red-600 border-red-500/20",
            icon: <Lock className="w-8 h-8 text-red-600" />,
            description: "Confidential incident filing portal with encrypted whistleblower anonymity, investigation steps, and resolution audits.",
            features: [
                "Encrypted confidential incident reporting with optional 100% anonymous whistleblower mode",
                "Categorized complaints: harassment, safety, discrimination, policy violation, ethical concern",
                "Role-isolated investigation assignment restricting access from named subjects",
                "Investigation timeline with evidence attachment repository and witness interview logs",
                "Formal resolution records with corrective action documentation and closure sign-offs",
                "Compliance incident volume and resolution SLA observability dashboards"
            ]
        },

        // --- 5. AI & WORKFLOWS ---
        {
            id: "ai",
            group: "ai_workflows",
            title: "Autonomous Enterprise ERP & HR AI Suite",
            badge: "Autonomous Copilot & Knowledge Vault",
            badgeColor: "bg-purple-500/10 text-purple-600 border-purple-500/20",
            icon: <Bot className="w-8 h-8 text-purple-600" />,
            description: "Cross-module business intelligence copilots, tenant policy knowledge vault, verifiable document citations, predictive forecasting, and automated ERP actions.",
            features: [
                "AI actions: the assistant does anything you can do in the app, in any module, through the app itself with your own permissions, and every change waits for your yes",
                "AI documents (PDF, Word, Excel) built only from data you are allowed to see",
                "Cross-module AI copilots for Accounting, Inventory, Sales, HRMS, and PMS",
                "Tenant Policy Knowledge Vault: upload PDFs, DOCX, or policy text with automatic semantic chunking",
                "Verifiable legal & policy citation badges pointing to exact document, section, and page (zero data guessing)",
                "Automated legal & HR document drafting (contracts, warnings, appraisal memos, company letters)",
                "Demand forecasting, inventory reorder recommendations & cash flow projections",
                "Strict Two-Layer Security: AI capability tier check + business RBAC permission gate",
                "Zero-data fabrication mandate with direct SQL tenant database tool execution"
            ]
        },
        {
            id: "productivity",
            group: "ai_workflows",
            title: "Productivity, Search & Navigation",
            badge: "Built for Speed",
            badgeColor: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
            icon: <FeatureCommandIcon className="w-8 h-8 text-indigo-600" />,
            description: "Find anything in seconds and work without the mouse: one search box for the whole system, keyboard shortcuts everywhere and lists that stay fast at any size.",
            features: [
                "Ctrl+K searches every page, menu, sub-menu, button and record (products and more) you are allowed to use",
                "Keyboard shortcuts in every module, shown on hover, with a ? help window",
                "Long lists load 40 rows at a time and keep loading as you scroll",
                "Every list table: drag column edges to resize, pick the columns to show (extra columns included), kept after a refresh",
                "Shared links survive sign-in: opening a link while signed out returns to it after login",
                "Create related records in place (a category from a product form) without leaving the page",
                "Self-service free-trial sign-up with module selection from the website"
            ]
        },
        {
            id: "delegation_acting",
            group: "ai_workflows",
            title: "Universal Authority Delegation & HR Acting Engine",
            badge: "Common Platform Core",
            badgeColor: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
            icon: <ShieldCheck className="w-8 h-8 text-indigo-600" />,
            description: "Universal on-behalf-of position delegation with dual-attribution audit logs, plus HRMS-linked acting allowance compensation and automatic payroll proration.",
            features: [
                "Universal common module core capability (Directive 22) available across all subscriptions",
                "Scoped temporary authority transfers (ALL, APPROVALS, ATTENDANCE, PMS) with strict time windows",
                "HRMS Acting Assignment Bridge: cover senior positions with official acting titles and allowances",
                "Financial Acting Allowance: percentage of covered basic salary (10%-20%) or fixed monthly amount",
                "Automated payroll proration calculating active days in pay period and adding payslip earnings items",
                "Dual-attribution audit trail (performed_by on behalf of on_behalf_of) with IP and action logging"
            ]
        },
        {
            id: "unified_calendar",
            group: "ai_workflows",
            title: "Unified Multi-Module Enterprise Calendar Hub",
            badge: "Dynamic Integration",
            badgeColor: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20",
            icon: <Clock className="w-8 h-8 text-cyan-600" />,
            description: "Centralized operational timeline synchronizing company events, holidays, approved leaves, shift rosters, training, interviews, and payroll with dynamic module gating.",
            features: [
                "Multi-source operational event aggregation across all subscribed enterprise modules",
                "Dynamic subscription gating: tenants only see event categories for active licensed modules",
                "Interactive Multi-View: Month grid, Week timeline, Day agenda, and upcoming List views",
                "1-Click event detail modals with deep links to underlying records and workflow approvals",
                "Cross-platform synchronization between web UnifiedCalendar and native Flutter CalendarScreen",
                "My calendar: each person picks Gregorian or Ethiopian first; every date picker on web and mobile shows both dates on each day"
            ]
        },
        {
            id: "approvals",
            group: "ai_workflows",
            title: "Dynamic Multi-Step Approval Engine",
            badge: "Workflow Automation",
            badgeColor: "bg-blue-500/10 text-blue-600 border-blue-500/20",
            icon: <Workflow className="w-8 h-8 text-blue-600" />,
            description: "Configurable multi-level approval hierarchies with sequential/parallel steps, amount thresholds, and acting delegations.",
            features: [
                "Custom rule builder by request type, amount threshold, and department hierarchy",
                "Sequential, parallel, and consensus-based approval step execution",
                "Acting approver delegation with scheduled date-bounded authority transfers",
                "Instant approval alerts with 1-click approvals on web and native mobile apps",
                "Immutable step-by-step audit trail with comments, timestamps & actor IDs",
                "Universal integration across Leave, Expenses, Purchases, and Journal Vouchers",
                "Notifications in every ERP module (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM), grouped by module in Notification preferences on web and mobile, with daily digests"
            ]
        },
        {
            id: "messaging",
            group: "ai_workflows",
            title: "Universal Team Chat, Presence & Role Protection",
            badge: "AI Triage & Access Grants",
            badgeColor: "bg-sky-500/10 text-sky-600 border-sky-500/20",
            icon: <MessageSquare className="w-8 h-8 text-sky-600" />,
            description: "Secure enterprise messaging with role-restricted direct chat, AI triage, proactive employee whitelisting, peer bypass, and live presence.",
            features: [
                "1-on-1 direct messaging and department/project-based group channels",
                "Role-Restricted Direct Chat: configure protected leadership roles (HR, CEO, GM, Legal) with custom AI triage prompts",
                "Pre-Chat AI Triage: employees are guided by AI Help first to resolve questions before requesting direct chat access",
                "Timed (1h, 24h, 7d, 30d) or permanent access approvals and 1-click decline with notes",
                "Global Self-Override: leaders can toggle open direct access to all employees at will",
                "Proactive Employee Whitelisting: leaders can pre-authorize specific colleagues with 1-click revocation",
                "Peer Restricted User Bypass: restricted leaders can message each other directly without triage barriers",
                "Real-time WebSocket presence, voice notes, file previews, typing indicators, and read receipts across web and native Flutter mobile",
                "Voice and video calls in direct chats and groups (up to 8), on web and mobile, with screen sharing from web and phone, chat during the call, mute and camera, and missed calls left in the chat",
                "Calls ring on phones even with the app closed (full-screen call screen on Android), with a built-in TURN relay for strict networks"
            ]
        },
        {
            id: "developer_api",
            group: "ai_workflows",
            title: "Developer REST API & Webhooks",
            badge: "Extensibility",
            badgeColor: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
            icon: <Code2 className="w-8 h-8 text-emerald-600" />,
            description: "Full OpenAPI documentation, secure API key management with scoped permissions, rate limiting, and event webhooks.",
            features: [
                "Granular API key generation with read/write permission scopes and expiry dates",
                "Real-time outgoing webhooks for system events (orders, shipments, payments, HR events)",
                "HMAC SHA-256 signature verification headers for webhook payload integrity",
                "Automated exponential backoff retries and webhook delivery event logs",
                "Interactive Swagger / OpenAPI 3.0 documentation with interactive test console",
                "Tiered rate limiting protecting tenant infrastructure against traffic spikes"
            ]
        },

        // --- 6. SECURITY & INFRASTRUCTURE ---
        {
            id: "import_export",
            group: "security_infra",
            title: "Bulk Import/Export & Rollback Engine",
            badge: "Data Migration",
            badgeColor: "bg-amber-500/10 text-amber-600 border-amber-500/20",
            icon: <FileSpreadsheet className="w-8 h-8 text-amber-600" />,
            description: "High-throughput CSV/Excel data ingestion with dry-run validation, background processing, and 1-click transaction rollbacks.",
            features: [
                "Template generation and data validation for Products, Inventory, Users, and Balances",
                "Dry-run simulation mode identifying formatting errors and duplicate records before commit",
                "Asynchronous background ingestion capable of processing 10,000+ rows smoothly",
                "1-Click atomic batch rollback restoring pre-import database state in seconds",
                "Export data engine supporting structured CSV, XLSX, and formatted PDF summaries",
                "Comprehensive audit logs of all import operations including user ID and timestamp"
            ]
        },
        {
            id: "security",
            group: "security_infra",
            title: "Multi-Tenant Architecture & Data Scoping",
            badge: "Zero-Trust Security",
            badgeColor: "bg-red-500/10 text-red-600 border-red-500/20",
            icon: <ShieldCheck className="w-8 h-8 text-red-600" />,
            description: "Isolated per-tenant PostgreSQL schemas, strict 4-tier organizational scoping, and granular zero-trust RBAC.",
            features: [
                "Isolated PostgreSQL database per tenant provisioned via automated migration runners",
                "Strict 4-Tier Data Isolation Hierarchy: Tenant → Company → Branch → Department",
                "Scoped RBAC Permissions: view_all_companies, view_all_branches, view_all_departments",
                "Allowed companies and branches per user, enforced on the server for every module, with a default company and branch",
                "Every table carries its company and branch: owned records take their person's, lines and attachments their parent's, catalog lists can be shared by all branches or limited to one",
                "Branch field on leads, deals, customers, products and price lists; branch-limited users see and change only their branch's records",
                "Synchronized header Company & Branch context switcher with global query invalidation",
                "100% of REST endpoints guarded with JwtAuthGuard, ModuleGuard & PermissionsGuard",
                "Comprehensive immutable audit logging tracking every record mutation and IP address"
            ]
        },
        {
            id: "mobile",
            group: "security_infra",
            title: "Parallel Native Flutter Mobile Suite",
            badge: "iOS & Android",
            badgeColor: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20",
            icon: <Smartphone className="w-8 h-8 text-cyan-600" />,
            description: "Native cross-platform Flutter mobile applications built in lockstep with the web platform for total enterprise mobility.",
            features: [
                "Simultaneous Flutter codebase with 100% feature parity with web platform",
                "Biometric fingerprint & Face ID authentication with secure key storage",
                "GPS geofenced mobile clock-in/out with offline punch queue synchronization",
                "Field sales, mobile warehouse barcode scanning, and receipt generation",
                "Administrative controls: approvals, live terminal monitoring, and roster management",
                "Zero-regression testing policy with automated flutter test & riverpod state validation",
                "White-label tenant brand colour from Settings -> Appearance synced across web and mobile (cached offline)"
            ]
        }
    ];

    // Counts follow the cards, so they never go stale.
    const countOf = (group: string) => categories.filter((c) => c.group === group).length;
    const filterOptions = [
        { id: "all", label: `All Features (${categories.length})` },
        { id: "erp", label: `ERP Core & Supply Chain (${countOf("erp")})` },
        { id: "workforce", label: `Workforce & Talent (${countOf("workforce")})` },
        { id: "financials", label: `Payroll & Expenses (${countOf("financials")})` },
        { id: "pms_culture", label: `PMS & Culture (${countOf("pms_culture")})` },
        { id: "ai_workflows", label: `AI & Workflows (${countOf("ai_workflows")})` },
        { id: "security_infra", label: `Security & Mobile (${countOf("security_infra")})` }
    ];

    const filteredCategories = activeFilter === "all"
        ? categories
        : categories.filter(c => c.group === activeFilter);

    return (
        <div className="min-h-screen bg-background text-foreground font-sans">
            {/* Navigation */}
            <nav className="fixed w-full z-50 bg-background/80 backdrop-blur-md border-b border-border">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex justify-between items-center h-16">
                        <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate('/')}>
                            <img src="/humanitas.svg" alt="Humanitas ERP" className="w-10 h-10" />
                            <div className="flex flex-col">
                                <div className="flex items-center gap-1.5">
                                    <span className="text-xl font-bold tracking-tight text-brand-blue">
                                        Humanitas
                                    </span>
                                    <Badge variant="outline" className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0 bg-blue-500/10 text-blue-600 border-blue-500/30">
                                        ERP
                                    </Badge>
                                </div>
                                <span className="text-[10px] uppercase tracking-widest font-semibold text-muted-foreground -mt-0.5">
                                    Feature Directory
                                </span>
                            </div>
                        </div>

                        {/* Desktop Menu */}
                        <div className="hidden md:flex items-center gap-8">
                            <button onClick={() => navigate('/')} className="text-muted-foreground hover:text-primary font-medium transition-colors">Home</button>
                            <button onClick={() => navigate('/login')} className="text-muted-foreground hover:text-primary font-medium transition-colors">Sign In</button>
                            <ModeToggle />
                            <Button
                                onClick={() => navigate(isAuthenticated ? "/dashboard" : "/login")}
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-full px-6"
                            >
                                {isAuthenticated ? "Go to Dashboard" : "Sign In"}
                            </Button>
                        </div>

                        {/* Mobile Menu Button */}
                        <div className="md:hidden flex items-center gap-4">
                            <ModeToggle />
                            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2 text-muted-foreground">
                                {mobileMenuOpen ? <X /> : <Menu />}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Mobile Menu */}
                {mobileMenuOpen && (
                    <div className="md:hidden bg-background border-b border-border p-4 space-y-4 shadow-xl">
                        <button onClick={() => navigate('/')} className="block w-full text-left py-2 font-medium text-muted-foreground">Home</button>
                        <button onClick={() => navigate('/login')} className="block w-full text-left py-2 font-medium text-muted-foreground">Sign In</button>
                        <Button
                            onClick={() => navigate(isAuthenticated ? "/dashboard" : "/login")}
                            className="w-full bg-primary text-primary-foreground"
                        >
                            {isAuthenticated ? "Go to Dashboard" : "Sign In"}
                        </Button>
                    </div>
                )}
            </nav>

            {/* Hero Header */}
            <header className="pt-32 pb-14 bg-gradient-to-b from-muted/50 to-background border-b border-border">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
                    <Badge variant="outline" className="mb-4 px-3 py-1 bg-primary/10 text-primary border-primary/20 text-xs">
                        Complete Enterprise ERP Suite
                    </Badge>
                    <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-foreground mb-4">
                        Enterprise Architecture & Capabilities
                    </h1>
                    <p className="text-base md:text-lg text-muted-foreground max-w-3xl mx-auto leading-relaxed">
                        Explore all 27 integrated modules spanning Double-Entry Accounting, Multi-Warehouse Inventory, Procure-to-Pay, Order-to-Cash, Point of Sale, HRMS, and Autonomous AI.
                    </p>

                    {/* Filter Pills */}
                    <div className="flex flex-wrap justify-center gap-2 mt-10">
                        {filterOptions.map((opt) => (
                            <button
                                key={opt.id}
                                onClick={() => setActiveFilter(opt.id)}
                                className={`px-4 py-2 rounded-full text-xs md:text-sm font-semibold transition-all ${
                                    activeFilter === opt.id
                                        ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 scale-105"
                                        : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground border border-border"
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </header>

            {/* Feature Cards Grid */}
            <main className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {filteredCategories.map((item) => (
                        <div
                            key={item.id}
                            className="bg-card rounded-2xl border border-border p-6 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between group hover:-translate-y-1"
                        >
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <div className="rounded-xl group-hover:scale-110 transition-transform overflow-hidden">
                                        {getModuleIconPath(FEATURE_ICON_MAP[item.id] || item.id) ? (
                                            <img
                                                src={getModuleIconPath(FEATURE_ICON_MAP[item.id] || item.id)!}
                                                alt=""
                                                width={48}
                                                height={48}
                                                loading="lazy"
                                                decoding="async"
                                                className="rounded-xl"
                                            />
                                        ) : (
                                            <div className="p-3 bg-muted">{item.icon}</div>
                                        )}
                                    </div>
                                    <Badge variant="outline" className={`text-xs ${item.badgeColor}`}>
                                        {item.badge}
                                    </Badge>
                                </div>
                                <h3 className="text-xl font-bold text-foreground mb-2">{item.title}</h3>
                                <p className="text-muted-foreground text-xs leading-relaxed mb-6">
                                    {item.description}
                                </p>
                                <div className="space-y-2.5 pt-4 border-t border-border">
                                    {item.features.map((feat, idx) => (
                                        <div key={idx} className="flex items-start gap-2.5 text-xs text-foreground/90">
                                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                            <span>{feat}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </main>

            {/* Architecture Guarantees */}
            <section className="py-16 bg-muted/30 border-t border-border">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-12">
                        <Badge variant="outline" className="mb-2 text-xs bg-primary/10 text-primary border-primary/20">
                            Strict Standards
                        </Badge>
                        <h2 className="text-3xl font-bold text-foreground">Engineering Directives Under the Hood</h2>
                        <p className="text-muted-foreground text-sm mt-2">
                            Every module in Humanitas-ERP strictly complies with our enterprise architecture covenants.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="bg-card p-6 rounded-xl border border-border">
                            <Zap className="w-8 h-8 text-amber-500 mb-3" />
                            <h4 className="font-bold text-base mb-1">Delegated Python Math</h4>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Heavy financial ledger rollups, FIFO/AVCO inventory queues, and statutory Ethiopian progressive tax brackets run on an isolated Python FastAPI microservice.
                            </p>
                        </div>
                        <div className="bg-card p-6 rounded-xl border border-border">
                            <Database className="w-8 h-8 text-blue-500 mb-3" />
                            <h4 className="font-bold text-base mb-1">Multi-Company Scoping</h4>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Mandatory 4-tier data isolation (Tenant → Company → Branch → Department) across all accounting ledgers, warehouses, POS terminals, and personnel.
                            </p>
                        </div>
                        <div className="bg-card p-6 rounded-xl border border-border">
                            <Smartphone className="w-8 h-8 text-purple-500 mb-3" />
                            <h4 className="font-bold text-base mb-1">Parallel Flutter Mobile</h4>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Every web feature is developed in parallel with its native mobile counterpart, offering field sales, warehouse barcode scanning, approvals, and offline sync.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* CTA */}
            <section className="py-16 bg-card text-foreground text-center border-t border-border">
                <div className="max-w-3xl mx-auto px-4">
                    <h2 className="text-3xl font-extrabold mb-4">Transform Your Enterprise with Humanitas-ERP</h2>
                    <p className="text-muted-foreground text-sm mb-8">
                        Deploy your dedicated tenant database with integrated financials, supply chain, workforce, and intelligent copilots.
                    </p>
                    <Button
                        size="lg"
                        onClick={() => navigate('/setup-account')}
                        className="rounded-full px-8 h-12 text-sm font-semibold shadow-lg"
                    >
                        Create Tenant Account <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                </div>
            </section>

            {/* Footer */}
            <footer className="bg-card text-muted-foreground py-10 border-t border-border text-center text-xs">
                © 2026 Humanitas-ERP. Comprehensive Enterprise Resource Planning Platform. All rights reserved.
            </footer>
        </div>
    );
}
