import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useERPModules, ALL_ERP_MODULES, type ERPModuleKey } from "@/context/ModuleContext";
import { useAuth } from "@/context/AuthContext";
import { useNavigationLayout } from "@/hooks/useNavigationLayout";
import { CompanyBranchSwitcher } from "./CompanyBranchSwitcher";
import { isNavItemActive, navUrlsOf } from "@/lib/navActive";
import {
  Award,
  FileStack,
  Users,
  Package,
  Boxes,
  ShoppingCart,
  TrendingUp,
  CreditCard,
  Calculator,
  Bot,
  Activity,
  Settings,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  FileText,
  Key,
  Calendar,
  CalendarClock,
  Megaphone,
  CalendarDays,
  Phone,
  Computer,
  FolderKanban,
  CheckSquare,
  GitPullRequest,
  Clock,
  Shield,
  PhoneCall,
  ShieldAlert,
  HeartPulse,
  GraduationCap,
  Star,
  Layers,
  QrCode,
  Tag,
  Warehouse,
  Truck,
  Receipt,
  FileSpreadsheet,
  BookOpen,
  PieChart,
  UserPlus,
  UserCheck,
  Laptop,
  Smile,
  Code2,
  PenLine,
  Building2,
  GitBranch,
  X,
  Map,
  Route,
  Fuel,
  Wrench,
  AlertTriangle,
  MapPin,
  Radio,
  BarChart,
  type LucideIcon, Ruler, Shapes, ClipboardList, RotateCcw, RefreshCw, FileCheck, Landmark, Percent, HandCoins, Wallet, ArrowLeftRight, ScrollText, MessageSquare, FilePlus2,
  Factory, Hammer, Trash2, Undo2, Globe,
  RotateCw, FileSearch, Target, ScanLine,
  Gauge, Cog, FlaskConical, Microscope,
  Cpu, Zap, ShieldCheck, Ship, Stamp, LayoutTemplate,
} from "lucide-react";

export interface NavItem {
  title: string;
  url: string;
  icon: LucideIcon;
  permissions?: string[];
  badge?: string;
  /** Shown only when this module is subscribed too (e.g. Invoicing menus inside Accounting). */
  module?: string;
}

export interface ModuleNavConfig {
  moduleKey: ERPModuleKey;
  sections: {
    title: string;
    items: NavItem[];
  }[];
}

// Module-specific sub-navigation trees
export const MODULE_NAV_CONFIGS: Record<ERPModuleKey, { title: string; items: NavItem[] }[]> = {
  hrms: [
    {
      title: "Workforce",
      items: [
        { title: "Dashboard", url: "/dashboard", icon: BarChart3 },
        { title: "My Self-Service", url: "/self-service", icon: UserCheck, permissions: ["view_self_service"] },
        { title: "Employees", url: "/employees", icon: Users, permissions: ["view_users"] },
        { title: "Org Chart", url: "/hrms/org-chart", icon: GitBranch, permissions: ["view_users"] },
        { title: "Employee Categories", url: "/settings/employee-categories", icon: Layers, permissions: ["view_settings", "manage_settings"] },
        { title: "Announcements", url: "/announcements", icon: Megaphone },
        { title: "Calendar", url: "/calendar", icon: Calendar },
        { title: "Call History", url: "/chat/calls", icon: Phone, module: "messaging", permissions: ["use_messaging"] },
        { title: "Meetings", url: "/chat/meetings", icon: CalendarClock, module: "messaging", permissions: ["use_messaging"] },
      ],
    },
    {
      title: "Time & Attendance",
      items: [
        { title: "Attendance", url: "/attendance", icon: Clock },
        { title: "Live OT Monitor", url: "/attendance/overtime-monitor", icon: Activity, permissions: ["view_overtime_workers", "force_clockout"] },
        { title: "VET/VTO Shifts", url: "/scheduling/opportunities", icon: CalendarClock, permissions: ["view_schedules"] },
        { title: "QR Kiosk Display", url: "/attendance/qr-display", icon: QrCode, permissions: ["view_qr_display"] },
        { title: "Leaves", url: "/leave", icon: CalendarDays },
        { title: "Shifts & Roster", url: "/hr/scheduling", icon: CalendarClock },
        { title: "Biometric Devices", url: "/devices", icon: Computer },
        { title: "Holidays", url: "/holidays", icon: CalendarDays, permissions: ["view_holidays"] },
      ],
    },
    {
      title: "Payroll & Financials",
      items: [
        { title: "Payroll Dashboard", url: "/payroll/dashboard", icon: Calculator },
        { title: "Bank Transfer Export", url: "/payroll/export", icon: Building2, permissions: ["view_payroll", "run_payroll"] },
        { title: "Loans & Per Diem", url: "/loans", icon: CreditCard },
        { title: "Benefits & Insurance", url: "/hrms/benefits", icon: HeartPulse, permissions: ["view_benefit_plans", "view_my_benefits", "manage_benefits"] },
        { title: "Expense Claims", url: "/hrms/expenses", icon: Receipt, permissions: ["view_expenses", "view_my_expenses", "submit_expenses"] },
      ],
    },
    {
      title: "Talent & Lifecycle",
      items: [
        { title: "Recruitment (ATS)", url: "/recruitment", icon: UserPlus, permissions: ["manage_recruitment", "view_hrm_settings"] },
        { title: "Onboarding", url: "/hrms/onboarding", icon: UserPlus, permissions: ["view_onboarding", "manage_onboarding"] },
        { title: "Training & LMS", url: "/hrms/training", icon: GraduationCap, permissions: ["view_training_courses", "view_my_training", "manage_training"] },
        { title: "Pulse Surveys", url: "/hrms/surveys", icon: Smile, permissions: ["view_surveys", "participate_survey"] },
        { title: "Grievances", url: "/hrms/grievances", icon: ShieldAlert, permissions: ["view_grievances", "manage_grievances", "file_grievance"] },
      ],
    },
    {
      title: "Governance & Settings",
      items: [
        { title: "Approvals Center", url: "/approvals", icon: CheckSquare, permissions: ["view_approval_requests", "approve_requests"] },
        { title: "Approval Rules", url: "/settings/approvals", icon: GitPullRequest, permissions: ["manage_approval_rules"] },
        { title: "HR Reports", url: "/hrms/reports", icon: PieChart, permissions: ["view_hrms_reports"] },
        { title: "Document Vault", url: "/hrms/documents", icon: FileText, permissions: ["view_employee_documents", "view_my_documents"] },
        { title: "E-Signature Settings", url: "/settings/esign", icon: PenLine, permissions: ["manage_documents", "manage_employee_documents"] },
        { title: "SMS Gateway", url: "/settings/sms", icon: MessageSquare, permissions: ["view_general_settings"] },
        { title: "Asset Tracking", url: "/hrms/assets", icon: Laptop, permissions: ["view_assets", "view_my_assets"] },
        { title: "Access Control", url: "/accesscontrol", icon: Key, permissions: ["view_roles"] },
        { title: "Import / Export", url: "/settings/import-export", icon: FileSpreadsheet, permissions: ["view_import_export", "manage_import", "manage_export"] },
        { title: "Developer API", url: "/settings/developer-api", icon: Code2, permissions: ["view_developer_api", "manage_developer_api"] },
        { title: "HR Settings", url: "/hr/settings", icon: Settings },
      ],
    },
  ],

  pms: [
    {
      title: "Projects & Sprints",
      items: [
        { title: "PMS Dashboard", url: "/pms/dashboard", icon: BarChart3 },
        { title: "All Projects", url: "/pms/projects", icon: FolderKanban },
        { title: "Agile Backlog", url: "/pms/backlog", icon: Layers },
        { title: "My Tasks", url: "/pms/my-tasks", icon: CheckSquare },
        { title: "Team Boards", url: "/pms/teams", icon: Users },
        { title: "Review Queue", url: "/pms/review-queue", icon: Shield },
        { title: "Project Gantt", url: "/pms/gantt", icon: CalendarClock },
      ],
    },
    {
      title: "Analytics & Performance",
      items: [
        { title: "360° Reviews", url: "/pms/reviews", icon: Star, permissions: ["view_reviews", "view_my_reviews"] },
        { title: "PMS Reports", url: "/pms/reports", icon: PieChart },
        { title: "Corporate LMS", url: "/hrms/training", icon: GraduationCap, permissions: ["view_training_courses", "view_my_training"] },
        { title: "Pulse Surveys", url: "/hrms/surveys", icon: Smile, permissions: ["view_surveys", "participate_survey"] },
        { title: "PMS Settings", url: "/pms/settings", icon: Settings },
      ],
    },
    {
      title: "Common Workspace",
      items: [
        { title: "Team Directory", url: "/accounts", icon: Users, permissions: ["view_users"] },
        { title: "Announcements", url: "/announcements", icon: Megaphone },
        { title: "Calendar & Events", url: "/calendar", icon: Calendar },
        { title: "Approvals Center", url: "/approvals", icon: CheckSquare, permissions: ["view_approval_requests", "approve_requests"] },
        { title: "Approval Rules", url: "/settings/approvals", icon: GitPullRequest, permissions: ["manage_approval_rules"] },
        { title: "E-Signature", url: "/settings/esign", icon: PenLine },
        { title: "Access Control", url: "/accesscontrol", icon: Key, permissions: ["view_roles"] },
        { title: "Common Settings", url: "/settings", icon: Settings },
      ],
    },
  ],

  products: [
    {
      title: "Catalog",
      items: [
        { title: "All Products", url: "/products", icon: Package, permissions: ["view_products"] },
        { title: "Categories & Trees", url: "/products/categories", icon: Layers, permissions: ["view_product_categories"] },
        { title: "Units of Measure", url: "/products/uoms", icon: Ruler, permissions: ["view_uoms"] },
        { title: "Attributes & Variants", url: "/products/attributes", icon: Shapes, permissions: ["view_product_attributes"] },
        { title: "Price Lists", url: "/products/pricelists", icon: Tag, permissions: ["view_price_lists"] },
        { title: "Barcode & Price Labels", url: "/products/labels", icon: QrCode, permissions: ["view_label_templates"] },
      ],
    },
    {
      title: "Catalog Insights",
      items: [
        { title: "Product Reports", url: "/products/reports", icon: PieChart, permissions: ["view_product_reports"] },
        { title: "Product Settings", url: "/products/settings", icon: Settings, permissions: ["view_product_settings"] },
      ],
    },
  ],

  inventory: [
    {
      title: "Warehouse Operations",
      items: [
        { title: "Dashboard", url: "/inventory/overview", icon: PieChart },
        { title: "Stock Overview", url: "/inventory", icon: Boxes },
        { title: "Products", url: "/products", icon: Package, permissions: ["view_products"], module: "products" },
        { title: "Transfers", url: "/inventory/transfers", icon: Truck },
        { title: "In Transit", url: "/inventory/transit", icon: Truck },
        { title: "Batch Transfers", url: "/inventory/batch-transfers", icon: Layers },
        { title: "Stock Requests", url: "/inventory/stock-requests", icon: Truck },
        { title: "Warehouses", url: "/inventory/warehouses", icon: Warehouse },
        { title: "Locations & Bins", url: "/inventory/locations", icon: Boxes },
        { title: "Putaway Rules", url: "/inventory/putaway", icon: Boxes },
        { title: "Packages & Pallets", url: "/inventory/packages", icon: Boxes },
        { title: "Stock Movements", url: "/inventory/movements", icon: Clock },
        { title: "Lots & Serial Numbers", url: "/inventory/batches", icon: Clock },
        { title: "Stocktake Audits", url: "/inventory/stocktakes", icon: CheckSquare },
        { title: "Replenishment", url: "/inventory/replenishment", icon: Truck },
        { title: "Stock Routes", url: "/inventory/stock-routes", icon: Truck },
        { title: "Consignment Stock", url: "/inventory/consignment", icon: Boxes },
        { title: "Scrap", url: "/inventory/scrap", icon: Boxes },
      ],
    },
    {
      title: "Valuation & Config",
      items: [
        { title: "FIFO / AVCO Valuation", url: "/inventory/valuation", icon: Calculator },
        { title: "Inventory Reports", url: "/inventory/reports", icon: PieChart },
        { title: "Inventory Settings", url: "/inventory/settings", icon: Settings },
      ],
    },
  ],

  purchasing: [
    {
      title: "Purchase",
      items: [
        { title: "Requests for Quotation", url: "/purchasing/rfqs", icon: FileText },
        { title: "Purchase Orders", url: "/purchasing/orders", icon: ShoppingCart },
        { title: "To Approve", url: "/purchasing/to-approve", icon: Shield, permissions: ["approve_purchase_orders"] },
        { title: "To Receive", url: "/purchasing/to-receive", icon: Boxes },
        { title: "Purchase Requisitions", url: "/purchasing/requisitions", icon: ClipboardList, permissions: ["view_purchase_requisitions"] },
        { title: "Landed Costs", url: "/purchasing/landed-costs", icon: Layers, permissions: ["view_landed_costs"] },
        { title: "Purchase Agreements", url: "/purchasing/agreements", icon: ScrollText, permissions: ["view_purchase_agreements"] },
        { title: "Purchase Returns", url: "/purchasing/returns", icon: Undo2, permissions: ["view_purchase_returns"] },
        { title: "Consignment To Bill", url: "/purchasing/consignment-to-bill", icon: Receipt, permissions: ["view_consignment_stock"], module: "inventory" },
        { title: "Vendor Bills", url: "/invoicing/bills", icon: Receipt, permissions: ["view_vendor_bills"] },
        { title: "Bills to Pay", url: "/invoicing/bills-to-pay", icon: Wallet, permissions: ["view_vendor_bills"], module: "invoicing" },
        { title: "Payment Batches", url: "/invoicing/payment-batches", icon: Layers, permissions: ["view_vendor_bills"] },
        { title: "Withholding Certificates", url: "/invoicing/withholding-certificates", icon: FileCheck, permissions: ["view_withholding_certificates"] },
      ],
    },
    {
      title: "Products",
      items: [
        { title: "Vendor Prices", url: "/purchasing/vendor-prices", icon: Tag, permissions: ["view_vendor_prices"] },
        { title: "Vendor Directory", url: "/purchasing/vendors", icon: Users, permissions: ["view_vendor_scorecards"] },
        { title: "Vendors", url: "/vendors", icon: Users, permissions: ["view_contacts"] },
      ],
    },
    {
      title: "Reporting",
      items: [
        { title: "Purchasing Reports", url: "/purchasing/reports", icon: BarChart3, permissions: ["view_purchase_reports"] },
      ],
    },
    {
      title: "Configuration",
      items: [
        { title: "Purchasing Settings", url: "/purchasing/settings", icon: Settings, permissions: ["view_purchase_settings"] },
      ],
    },
  ],

  crm: [
    {
      title: "Pipeline",
      items: [
        { title: "Opportunities", url: "/crm/opportunities", icon: FolderKanban, permissions: ["view_crm_opportunities"] },
        { title: "Leads", url: "/crm/leads", icon: UserPlus, permissions: ["view_crm_leads"] },
        { title: "My Activities", url: "/crm/activities", icon: CheckSquare, permissions: ["view_crm_activities"] },
        { title: "CRM Customers", url: "/crm/customers", icon: Target, permissions: ["view_crm_opportunities"] },
        { title: "Customers", url: "/customers", icon: Users, permissions: ["view_contacts"] },
        { title: "All Contacts", url: "/contacts", icon: Building2, permissions: ["view_contacts"] },
      ],
    },
    {
      title: "Teams & Support",
      items: [
        { title: "Teams", url: "/crm/teams", icon: Users, permissions: ["view_crm_teams"] },
        { title: "Complaints", url: "/crm/complaints", icon: AlertTriangle, permissions: ["view_crm_complaints"] },
        { title: "Feedback", url: "/crm/feedback", icon: MessageSquare, permissions: ["view_crm_feedback"] },
      ],
    },
    {
      title: "Insights & Set-up",
      items: [
        { title: "Customer Insights", url: "/crm/health-scores", icon: Activity, permissions: ["view_crm_health_scores"] },
        { title: "Dashboard", url: "/crm/dashboard", icon: BarChart3, permissions: ["view_crm_reports"] },
        { title: "Reports", url: "/crm/reports", icon: FileText, permissions: ["view_crm_reports"] },
        { title: "Forecast", url: "/crm/forecast", icon: TrendingUp, permissions: ["view_crm_opportunities"] },
        { title: "Web Forms", url: "/crm/web-forms", icon: Globe, permissions: ["view_crm_web_forms"] },
        { title: "CRM Set-up", url: "/crm/setup", icon: Settings, permissions: ["view_crm_setup"] },
      ],
    },
  ],

  sales: [
    {
      title: "Sales & Invoicing",
      items: [
        { title: "Customers", url: "/customers", icon: Users, permissions: ["view_contacts"] },
        { title: "All Contacts", url: "/contacts", icon: Building2, permissions: ["view_contacts"] },
        { title: "Contact Categories", url: "/contacts/categories", icon: Tag, permissions: ["view_contact_categories"] },
        { title: "Quotations", url: "/sales/quotations", icon: FileText, permissions: ["view_sales_orders"] },
        { title: "Sales Orders (SO)", url: "/sales/orders", icon: TrendingUp, permissions: ["view_sales_orders"] },
        { title: "Quotation Templates", url: "/sales/templates", icon: FileStack, permissions: ["view_sales_orders"] },
        { title: "Delivery Orders", url: "/inventory/transfers?type=delivery", icon: Truck, permissions: ["view_transfers"] },
        { title: "Orders to Invoice", url: "/sales/to-invoice", icon: ClipboardList, permissions: ["view_sales_orders"] },
        { title: "Subscriptions", url: "/sales/subscriptions", icon: RefreshCw, permissions: ["view_subscriptions"] },
        { title: "Returns (RMA)", url: "/sales/returns", icon: RotateCcw, permissions: ["view_returns"] },
        { title: "Invoices", url: "/invoicing/invoices", icon: Receipt, permissions: ["view_invoices"] },
        { title: "Credit Notes", url: "/invoicing/credit-notes", icon: RotateCcw, permissions: ["view_invoices"] },
        { title: "Debit Notes", url: "/invoicing/debit-notes", icon: FilePlus2, permissions: ["view_invoices"] },
        { title: "Customer Payments", url: "/invoicing/payments", icon: HandCoins, permissions: ["view_invoices"] },
        { title: "Vendor Bills", url: "/invoicing/bills", icon: Receipt, permissions: ["view_vendor_bills"] },
        { title: "Withholding Certificates", url: "/invoicing/withholding-certificates", icon: FileCheck, permissions: ["view_withholding_certificates"] },
      ],
    },
    {
      title: "Performance & CRM",
      items: [
        { title: "Sales Reports", url: "/sales/reports", icon: PieChart, permissions: ["view_sales_reports"] },
        { title: "Commissions", url: "/sales/commissions", icon: Award, permissions: ["view_commissions"] },
        { title: "Tax Rules", url: "/sales/tax-rules", icon: Settings, permissions: ["view_tax_rules"] },
        { title: "Carriers", url: "/sales/carriers", icon: Truck, permissions: ["view_sales_carriers"] },
        { title: "Phone Orders", url: "/sales/phone-orders", icon: PhoneCall, permissions: ["view_phone_orders"] },
        { title: "Exchange Rates", url: "/sales/exchange-rates", icon: ArrowLeftRight, permissions: ["view_exchange_rates"] },
        { title: "Sales Settings", url: "/sales/settings", icon: Settings, permissions: ["view_sales_settings"] },
        { title: "Invoicing Settings", url: "/invoicing/settings", icon: Settings, permissions: ["view_invoicing_settings"] },
        { title: "E-invoicing (MoR)", url: "/settings/e-invoicing", icon: Shield, permissions: ["view_einvoicing"], module: "einvoicing" },
        { title: "Customer Messages", url: "/settings/customer-messages", icon: MessageSquare, permissions: ["view_invoicing_settings"] },
      ],
    },
  ],

  pos: [
    {
      title: "Point of Sale",
      items: [
        { title: "Register Terminal", url: "/pos", icon: CreditCard, badge: "Live POS", permissions: ["create_pos_orders"] },
        { title: "Customers", url: "/customers", icon: Users, permissions: ["view_contacts"] },
        { title: "Active Sessions", url: "/pos/sessions", icon: Clock, permissions: ["view_pos_sessions"] },
        { title: "Sales History", url: "/pos/transactions", icon: Receipt, permissions: ["view_pos_orders"] },
        { title: "Cash Float & Z-Reports", url: "/pos/z-reports", icon: Calculator, permissions: ["view_pos_reports"] },
      ],
    },
    {
      title: "POS Management",
      items: [
        { title: "POS Reports", url: "/pos/reports", icon: PieChart, permissions: ["view_pos_reports"] },
        { title: "POS Settings", url: "/pos/settings", icon: Settings, permissions: ["view_pos_settings"] },
      ],
    },
  ],

  accounting: [
    {
      title: "Customers",
      items: [
        { title: "Invoices", url: "/invoicing/invoices", icon: Receipt, permissions: ["view_invoices"], module: "invoicing" },
        { title: "Credit Notes", url: "/invoicing/credit-notes", icon: RotateCcw, permissions: ["view_invoices"], module: "invoicing" },
        { title: "Debit Notes", url: "/invoicing/debit-notes", icon: FilePlus2, permissions: ["view_invoices"], module: "invoicing" },
        { title: "Payments", url: "/invoicing/payments", icon: HandCoins, permissions: ["view_invoices"], module: "invoicing" },
        { title: "Customers", url: "/customers", icon: Users, permissions: ["view_contacts"], module: "contacts" },
        { title: "Products", url: "/products", icon: Package, permissions: ["view_products"], module: "products" },
        { title: "Customer Messages", url: "/settings/customer-messages", icon: MessageSquare, permissions: ["view_invoicing_settings"], module: "invoicing" },
      ],
    },
    {
      title: "Vendors",
      items: [
        { title: "Vendor Bills", url: "/invoicing/bills", icon: Receipt, permissions: ["view_vendor_bills"], module: "invoicing" },
        { title: "Payment Batches", url: "/invoicing/payment-batches", icon: Wallet, permissions: ["view_vendor_bills"], module: "invoicing" },
        { title: "Withholding Certificates", url: "/invoicing/withholding-certificates", icon: FileCheck, permissions: ["view_withholding_certificates"], module: "invoicing" },
        { title: "Vendors", url: "/vendors", icon: Building2, permissions: ["view_contacts"], module: "contacts" },
        { title: "Products", url: "/products", icon: Package, permissions: ["view_products"], module: "products" },
      ],
    },
    {
      title: "Accounting",
      items: [
        { title: "Journal Entries", url: "/accounting/entries", icon: FileSpreadsheet, permissions: ["view_accounting"] },
        { title: "Chart of Accounts", url: "/accounting/accounts", icon: BookOpen, permissions: ["view_accounting"] },
        { title: "Journals", url: "/accounting/journals", icon: Layers, permissions: ["view_accounting"] },
        { title: "Bank Reconciliation", url: "/accounting/bank", icon: Landmark, permissions: ["view_accounting"] },
        { title: "Cash & Transfers", url: "/accounting/cash", icon: ArrowLeftRight, permissions: ["view_accounting"] },
        { title: "Bills to Pay", url: "/invoicing/bills-to-pay", icon: Wallet, permissions: ["view_vendor_bills"], module: "invoicing" },
        { title: "Fixed Assets", url: "/accounting/assets", icon: Building2, permissions: ["view_accounting"] },
        { title: "Recurring Entries", url: "/accounting/recurring", icon: RotateCw, permissions: ["manage_recurring_entries"] },
        { title: "Fiscal Periods", url: "/accounting/fiscal-periods", icon: Calendar, permissions: ["manage_fiscal_periods"] },
        { title: "Audit Log", url: "/accounting/audit-log", icon: FileSearch, permissions: ["view_accounting_audit_log"] },
        { title: "Payment Terms", url: "/accounting/payment-terms", icon: Clock, permissions: ["manage_payment_terms"] },
      ],
    },
    {
      title: "Reports & Settings",
      items: [
        { title: "Reports", url: "/accounting/reports", icon: FileText, permissions: ["view_accounting_reports"] },
        { title: "Receivables & Payables", url: "/accounting/receivables", icon: HandCoins, permissions: ["view_accounting_reports"] },
        { title: "Tax Declarations", url: "/accounting/tax-declarations", icon: Percent, permissions: ["view_accounting_reports"] },
        { title: "E-invoicing Log", url: "/accounting/e-invoicing-log", icon: ScrollText, permissions: ["view_einvoicing_audit"], module: "einvoicing" },
        { title: "E-invoice Register & X/Z", url: "/accounting/e-invoice-register", icon: FileSpreadsheet, permissions: ["view_einvoice_reports"], module: "einvoicing" },
        { title: "Analytics", url: "/accounting/analytics", icon: PieChart, permissions: ["manage_analytic_accounting"] },
        { title: "Budgets", url: "/accounting/budgets", icon: Target, permissions: ["manage_accounting_budgets"] },
        { title: "IFRS Reporting", url: "/accounting/ifrs", icon: FileSpreadsheet, permissions: ["view_accounting_reports"] },
        { title: "FX Revaluation", url: "/accounting/fx-revaluation", icon: ArrowLeftRight, permissions: ["run_fx_revaluation"] },
        { title: "AI OCR Scans", url: "/accounting/ocr", icon: ScanLine, permissions: ["view_ocr_scans"] },
        { title: "E-invoicing Settings (MoR)", url: "/settings/e-invoicing", icon: Shield, permissions: ["view_einvoicing"], module: "einvoicing" },
        { title: "Sub-Ledger Bridges", url: "/accounting/sub-ledger-bridges", icon: ArrowLeftRight, permissions: ["manage_payroll_bridge"] },
        { title: "Accounting Settings", url: "/accounting/settings", icon: Settings, permissions: ["view_accounting"] },
      ],
    },
  ],

  fleet: [
    {
      title: "Fleet",
      items: [
        { title: "Dashboard", url: "/fleet", icon: BarChart3, permissions: ["view_fleet_dashboard"] },
        { title: "Vehicles", url: "/fleet/vehicles", icon: Truck, permissions: ["view_vehicles"] },
        { title: "Live Map", url: "/fleet/map", icon: Map, permissions: ["view_live_map"] },
        { title: "Drivers", url: "/fleet/drivers", icon: Users, permissions: ["view_drivers"] },
        { title: "GPS Devices", url: "/fleet/devices", icon: Radio, permissions: ["view_gps_devices"] },
      ],
    },
    {
      title: "Operations",
      items: [
        { title: "Trips", url: "/fleet/trips", icon: Route, permissions: ["view_trips"] },
        { title: "Fuel & Energy", url: "/fleet/fuel", icon: Fuel, permissions: ["view_fuel_logs"] },
        { title: "Maintenance", url: "/fleet/maintenance", icon: Wrench, permissions: ["view_maintenance"] },
        { title: "Alerts", url: "/fleet/alerts", icon: AlertTriangle, permissions: ["view_fleet_alerts"] },
        { title: "Geofences", url: "/fleet/geofences", icon: MapPin, permissions: ["view_geofences"] },
      ],
    },
    {
      title: "Rental",
      items: [
        { title: "Bookings", url: "/fleet/rentals", icon: CalendarDays, permissions: ["view_rentals"] },
        { title: "Contracts", url: "/fleet/rentals/contracts", icon: FileText, permissions: ["view_rental_contracts"] },
        { title: "Timesheets", url: "/fleet/rentals/timesheets", icon: Clock, permissions: ["view_rental_timesheets"] },
      ],
    },
    {
      title: "Reports",
      items: [
        { title: "Fleet Reports", url: "/fleet/reports", icon: BarChart, permissions: ["view_fleet_reports"] },
        { title: "Fleet Settings", url: "/fleet/settings", icon: Settings, permissions: ["view_fleet_settings"] },
      ],
    },
  ],

  voip: [
    {
      title: "VoIP & Contact Center",
      items: [
        { title: "Call Log", url: "/voip/calls", icon: PhoneCall, permissions: ["view_calls"] },
        { title: "Contact Center", url: "/voip/contact-center", icon: Users, permissions: ["view_contact_center"] },
        { title: "Reports", url: "/voip/reports", icon: BarChart3, permissions: ["view_voip_reports"] },
        { title: "VoIP Settings", url: "/voip/settings", icon: Settings, permissions: ["view_voip_settings"] },
      ],
    },
  ],

  manufacturing: [
    {
      title: "Production",
      items: [
        { title: "Overview", url: "/manufacturing", icon: Factory, permissions: ["view_manufacturing_orders"] },
        { title: "Manufacturing Orders", url: "/manufacturing/orders", icon: ClipboardList, permissions: ["view_manufacturing_orders"] },
        { title: "Work Orders", url: "/manufacturing/work-orders", icon: Hammer, permissions: ["view_work_orders"] },
        { title: "Subcontracting", url: "/manufacturing/subcontracting", icon: Truck, permissions: ["view_subcontracting_orders"] },
      ],
    },
    {
      title: "Engineering",
      items: [
        { title: "Bills of Materials", url: "/manufacturing/boms", icon: Layers, permissions: ["view_boms"] },
        { title: "BoM Versions", url: "/manufacturing/bom-versions", icon: FileStack, permissions: ["view_bom_versions"] },
        { title: "Work Centers", url: "/manufacturing/work-centers", icon: Warehouse, permissions: ["view_work_centers"] },
        { title: "ECOs", url: "/manufacturing/ecos", icon: FileSearch, permissions: ["view_ecos"] },
        { title: "Process Recipes", url: "/manufacturing/process-recipes", icon: FlaskConical, permissions: ["view_process_recipes"] },
        { title: "Products", url: "/products", icon: Package, permissions: ["view_products"], module: "products" },
      ],
    },
    {
      title: "Quality",
      items: [
        { title: "Quality Checks", url: "/manufacturing/quality", icon: CheckSquare, permissions: ["view_quality_checks"] },
        { title: "Control Points", url: "/manufacturing/quality/control-points", icon: Shield, permissions: ["view_quality_control_points"] },
        { title: "Non-Conformances", url: "/manufacturing/quality-advanced/non-conformances", icon: AlertTriangle, permissions: ["view_non_conformances"] },
        { title: "CAPA", url: "/manufacturing/quality-advanced/capa", icon: FileCheck, permissions: ["view_capa"] },
        { title: "AQL / SPC / Genealogy", url: "/manufacturing/quality-advanced", icon: Microscope, permissions: ["view_aql_plans"] },
      ],
    },
    {
      title: "Maintenance",
      items: [
        { title: "Equipment", url: "/manufacturing/equipment", icon: Cog, permissions: ["view_equipment"] },
        { title: "Maintenance Requests", url: "/manufacturing/maintenance", icon: Wrench, permissions: ["view_maintenance_requests"] },
        { title: "Preventive Schedules", url: "/manufacturing/preventive-schedules", icon: RefreshCw, permissions: ["view_preventive_schedules"] },
        { title: "OEE Dashboard", url: "/manufacturing/oee", icon: Gauge, permissions: ["view_oee_snapshots"] },
      ],
    },
    {
      title: "Lab & IoT",
      items: [
        { title: "Lab Test Methods", url: "/manufacturing/lab", icon: Microscope, permissions: ["view_lab_test_methods"] },
        { title: "IoT Devices", url: "/manufacturing/iot", icon: Cpu, permissions: ["view_iot_devices"] },
        { title: "Energy Management", url: "/manufacturing/energy", icon: Zap, permissions: ["view_energy_meters"] },
      ],
    },
    {
      title: "Ethiopia",
      items: [
        { title: "EFDA Compliance", url: "/manufacturing/compliance", icon: ShieldCheck, permissions: ["view_batch_records"] },
        { title: "IES Standards", url: "/manufacturing/standards", icon: Award, permissions: ["view_product_standards"] },
        { title: "Trade & Customs", url: "/manufacturing/trade", icon: Ship, permissions: ["view_lc_allocations"] },
        { title: "Industrial Parks", url: "/manufacturing/parks", icon: Building2, permissions: ["view_park_registrations"] },
        { title: "Excise Stamps", url: "/manufacturing/excise-stamps", icon: Stamp, permissions: ["view_excise_stamps"] },
        { title: "Sector Templates", url: "/manufacturing/sector-templates", icon: LayoutTemplate, permissions: ["view_sector_templates"] },
        { title: "Certificates", url: "/manufacturing/certificates", icon: Award, permissions: ["view_production_certificates"] },
        { title: "Label Templates", url: "/manufacturing/label-templates", icon: Tag, permissions: ["view_label_templates"] },
        { title: "Local Units", url: "/manufacturing/local-units", icon: Ruler, permissions: ["view_local_units"] },
      ],
    },
    {
      title: "More",
      items: [
        { title: "AI Manufacturing", url: "/manufacturing/ai", icon: Bot, permissions: ["view_ai_planning"] },
        { title: "Scrap", url: "/manufacturing/scrap", icon: Trash2, permissions: ["view_scrap_orders"] },
        { title: "Unbuild", url: "/manufacturing/unbuild", icon: Undo2, permissions: ["view_unbuild_orders"] },
        { title: "Reports", url: "/manufacturing/reports", icon: PieChart, permissions: ["view_manufacturing_reports"] },
        { title: "Settings", url: "/manufacturing/settings", icon: Settings, permissions: ["view_manufacturing_settings"] },
      ],
    },
  ],

  ai: [
    {
      title: "AI Intelligence",
      items: [
        { title: "AI Assistant", url: "/ai", icon: Bot, badge: "AI" },
        { title: "Document Generator", url: "/ai/documents", icon: FileText },
        { title: "Knowledge Registry", url: "/ai/knowledge", icon: BookOpen },
        { title: "AI Action Logs", url: "/ai/actions", icon: Shield },
      ],
    },
    {
      title: "AI Configuration",
      items: [
        { title: "AI Capability Settings", url: "/ai/settings", icon: Settings },
      ],
    },
  ],

  system: [
    {
      title: "Diagnostics & Logs",
      items: [
        { title: "System Health", url: "/system-logs", icon: Activity },
        { title: "Audit Trail", url: "/audit-logs", icon: Shield },
        { title: "Users", url: "/accounts", icon: Users, permissions: ["view_users"] },
        { title: "Access Control", url: "/accesscontrol", icon: Key, permissions: ["view_roles"] },
        { title: "Approval Rules", url: "/settings/approvals", icon: GitPullRequest, permissions: ["manage_approval_rules"] },
        { title: "Developer API & Webhooks", url: "/settings/developer-api", icon: Code2, permissions: ["view_developer_api", "manage_developer_api"] },
        { title: "E-Signature Settings", url: "/settings/esign", icon: PenLine, permissions: ["manage_documents", "manage_employee_documents"] },
        { title: "SMS Gateway", url: "/settings/sms", icon: MessageSquare, permissions: ["view_general_settings"] },
        { title: "Appearance Settings", url: "/settings/appearance", icon: Settings },
        { title: "Common Platform Settings", url: "/settings", icon: Settings },
      ],
    },
  ],
};

export const ContextualModuleDock: React.FC = () => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const {
    activeModule,
    setIsAppLauncherOpen,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen,
    isModuleSubscribed,
  } = useERPModules();
  const { hasPermission } = useAuth();
  const location = useLocation();
  const { isTopbar } = useNavigationLayout();

  const currentModule = ALL_ERP_MODULES[activeModule] || ALL_ERP_MODULES.hrms;
  const navSections = MODULE_NAV_CONFIGS[activeModule] || MODULE_NAV_CONFIGS.hrms;
  const ModuleIcon = currentModule.icon;

  const content = (
    <div className="flex flex-col h-full w-full select-none bg-dock-bg border-r border-dock-border">
      {/* Top App Header & App Launcher Trigger */}
      <div className="flex items-center justify-between h-14 px-3 border-b border-dock-border bg-surface-1">
        {(!isCollapsed || isMobileSidebarOpen) && (
          <div
            onClick={() => {
              setIsAppLauncherOpen(true);
              setIsMobileSidebarOpen(false);
            }}
            className="flex items-center gap-2.5 cursor-pointer group flex-1 min-w-0"
            title="Open App Launcher (9-Dots)"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-all">
              <ModuleIcon className="h-6 w-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
                {currentModule.shortLabel}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                Click to switch app
              </p>
            </div>
          </div>
        )}

        {isCollapsed && !isMobileSidebarOpen && (
          <button
            onClick={() => setIsAppLauncherOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-surface-2 text-primary transition-colors mx-auto"
            title="Open App Launcher (9-Dots)"
          >
            <ModuleIcon className="h-7 w-7" />
          </button>
        )}

        {/* Mobile Close Button */}
        {isMobileSidebarOpen && (
          <button
            onClick={() => setIsMobileSidebarOpen(false)}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-2 transition-colors md:hidden"
            title="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Mobile Scope Switcher (Company & Branch) */}
      <div className="px-3 py-2.5 border-b border-dock-border bg-surface-2/40 md:hidden">
        <p className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/80 mb-1.5 flex items-center gap-1">
          <Building2 className="h-3 w-3 text-primary" />
          <span>Active Scope</span>
        </p>
        <CompanyBranchSwitcher />
      </div>

      {/* Navigation Links (Grouped by section) */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {navSections.map((section, sIdx) => {
          const visibleItems = section.items.filter((item) => {
            if (item.module && !isModuleSubscribed(item.module)) return false;
            if (!item.permissions || item.permissions.length === 0) return true;
            return item.permissions.some((p) => hasPermission(p));
          });

          if (visibleItems.length === 0) return null;

          return (
            <div key={sIdx} className="space-y-1">
              {(!isCollapsed || isMobileSidebarOpen) && (
                <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                  {section.title}
                </p>
              )}

              <div className="space-y-0.5">
                {visibleItems.map((item, iIdx) => {
                  const Icon = item.icon;
                  const isActive =
                    item.url === "/dashboard"
                      ? location.pathname === "/dashboard"
                      : isNavItemActive(location.pathname, item.url, navUrlsOf(MODULE_NAV_CONFIGS));

                  return (
                    <NavLink
                      key={iIdx}
                      to={item.url}
                      onClick={() => setIsMobileSidebarOpen(false)}
                      className={`flex items-center gap-3 rounded-xl text-xs font-medium transition-all ${
                        isCollapsed && !isMobileSidebarOpen
                          ? "h-10 w-10 justify-center mx-auto"
                          : "px-3 py-2.5 w-full"
                      } ${
                        isActive
                          ? "gold-gradient font-bold shadow-sm shadow-primary/20 text-primary-foreground"
                          : "text-foreground/80 hover:bg-surface-2 hover:text-foreground"
                      }`}
                      title={isCollapsed && !isMobileSidebarOpen ? item.title : undefined}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-primary-foreground" : "text-muted-foreground"}`} />

                      {(!isCollapsed || isMobileSidebarOpen) && (
                        <div className="flex items-center justify-between flex-1 min-w-0">
                          <span className="truncate">{item.title}</span>
                          {item.badge && (
                            <span className="rounded-full bg-foreground/15 px-1.5 py-0.2 text-[9px] font-bold">
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pinned Bottom Controls */}
      <div className="border-t border-dock-border p-2 bg-surface-1/50 space-y-1">
        {isCollapsed && !isMobileSidebarOpen ? (
          <div className="flex h-8 w-full items-center justify-center text-[10px] text-muted-foreground font-semibold">
            v2.0
          </div>
        ) : (
          <div className="px-2 py-1 flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="truncate">Humanitas ERP v2.0</span>
            <span className="font-semibold text-primary">Live</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (Static Rail) - only in sidebar layout mode */}
      {!isTopbar && (
        <aside
          className={`relative hidden md:flex flex-col h-screen border-r border-dock-border select-none transition-all duration-200 z-30 shrink-0 ${
            isCollapsed ? "w-[64px]" : "w-[240px]"
          }`}
        >
          {content}

          {/* Desktop Custom Edge Trigger */}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="absolute -right-3 top-4 z-40 hidden md:flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background shadow-md hover:bg-surface-2 text-foreground transition-all hover:scale-105"
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </aside>
      )}

      {/* Mobile Drawer (Slide-Over with Backdrop) */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden animate-fadeIn">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setIsMobileSidebarOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative flex flex-col w-[280px] max-w-[85vw] h-full shadow-2xl z-10 animate-slideRight">
            {content}
          </div>
        </div>
      )}
    </>
  );
};
