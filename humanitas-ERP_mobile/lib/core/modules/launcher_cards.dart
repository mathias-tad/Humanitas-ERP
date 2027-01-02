import 'package:flutter/material.dart';

import '../../features/accounting/screens/accounting_screen.dart';
import '../../features/invoicing/screens/einvoice_cancel_requests_screen.dart';
import '../../features/invoicing/screens/einvoice_register_screen.dart';
import '../../features/ai/screens/ai_chat_screen.dart';
import '../../features/ai/screens/ai_settings_screen.dart';
import '../../features/attendance/screens/attendance_screen.dart';
import '../../features/contacts/screens/contacts_screen.dart';
import '../../features/crm/screens/crm_screen.dart';
import '../../features/fleet/screens/fleet_dashboard_screen.dart';
import '../../features/fleet/screens/live_map_screen.dart';
import '../../features/fleet/screens/vehicles_screen.dart';
import '../../features/manufacturing/screens/boms_screen.dart';
import '../../features/manufacturing/screens/manufacturing_orders_screen.dart';
import '../../features/manufacturing/screens/manufacturing_reports_screen.dart';
import '../../features/manufacturing/screens/quality_checks_screen.dart';
import '../../features/manufacturing/screens/work_centers_screen.dart';
import '../../features/manufacturing/screens/work_orders_screen.dart';
import '../../features/manufacturing/screens/subcontracting_screen.dart';
import '../../features/manufacturing/screens/non_conformances_screen.dart';
import '../../features/manufacturing/screens/capa_screen.dart';
import '../../features/manufacturing/screens/equipment_screen.dart';
import '../../features/manufacturing/screens/maintenance_requests_screen.dart';
import '../../features/manufacturing/screens/preventive_schedules_screen.dart';
import '../../features/manufacturing/screens/eco_screen.dart';
import '../../features/manufacturing/screens/bom_versions_screen.dart';
import '../../features/manufacturing/screens/process_recipes_screen.dart';
import '../../features/manufacturing/screens/production_certificates_screen.dart';
import '../../features/manufacturing/screens/label_templates_screen.dart';
import '../../features/manufacturing/screens/local_units_screen.dart';
import '../../features/voip/screens/voip_calls_screen.dart';
import '../../features/inventory/screens/delivery_orders_screen.dart';
import '../../features/inventory/screens/inventory_overview_screen.dart';
import '../../features/inventory/screens/operations_screen.dart';
import '../../features/inventory/screens/stock_movements_screen.dart';
import '../../features/inventory/screens/stock_screen.dart';
import '../../features/inventory/screens/stocktakes_screen.dart';
import '../../features/invoicing/screens/credit_notes_screen.dart';
import '../../features/invoicing/screens/customer_payments_screen.dart';
import '../../features/invoicing/screens/invoices_screen.dart';
import '../../features/invoicing/screens/vendor_bills_screen.dart';
import '../../features/leave/screens/leave_screen.dart';
import '../../features/payroll/screens/payslips_screen.dart';
import '../../features/pms/screens/agile_backlog_screen.dart';
import '../../features/pms/screens/my_tasks_screen.dart';
import '../../features/pms/screens/project_timeline_screen.dart';
import '../../features/pos/screens/pos_reports_screen.dart';
import '../../features/pos/screens/pos_sessions_screen.dart';
import '../../features/pos/screens/pos_terminal_screen.dart';
import '../../features/products/screens/products_screen.dart';
import '../../features/profile/screens/access_control_screen.dart';
import '../../features/profile/screens/system_settings_screen.dart';
import '../../features/purchasing/screens/landed_costs_screen.dart';
import '../../features/purchasing/screens/purchase_orders_screen.dart';
import '../../features/purchasing/screens/purchase_requisitions_screen.dart';
import '../../features/purchasing/screens/purchase_agreements_screen.dart';
import '../../features/purchasing/screens/purchase_returns_screen.dart';
import '../../features/purchasing/screens/purchasing_reports_screen.dart';
import '../../features/purchasing/screens/vendor_directory_screen.dart';
import '../../features/purchasing/screens/vendor_prices_screen.dart';
import '../../features/sales/screens/returns_screen.dart';
import '../../features/sales/screens/sales_orders_screen.dart';
import '../../features/sales/screens/subscriptions_screen.dart';
import '../../features/users/screens/users_screen.dart';

/// Areas of the module menu, matching web `LAUNCHER_AREAS`.
const List<String> launcherAreas = [
  'People',
  'Operations',
  'Commercial',
  'Finance',
  'Logistics',
  'Platform',
];

class LauncherQuickLink {
  final String id;
  final String title;
  final List<String> permissions;
  final String keywords;
  final WidgetBuilder builder;

  const LauncherQuickLink({
    required this.id,
    required this.title,
    this.permissions = const [],
    this.keywords = '',
    required this.builder,
  });

  bool isAllowed(bool Function(String permission) can) {
    if (permissions.isEmpty) return true;
    return permissions.any(can);
  }
}

class LauncherModuleSpec {
  final String key;
  final String label;
  final String description;
  final String area;
  final List<String> requiredPermissions;
  final List<LauncherQuickLink> links;
  final WidgetBuilder? defaultBuilder;
  final bool comingSoon;

  const LauncherModuleSpec({
    required this.key,
    required this.label,
    required this.description,
    required this.area,
    this.requiredPermissions = const [],
    this.links = const [],
    this.defaultBuilder,
    this.comingSoon = false,
  });
}

class LauncherCardModel {
  final String key;
  final String label;
  final String description;
  final String area;
  final bool active;
  final bool comingSoon;
  final List<LauncherQuickLink> links;
  final WidgetBuilder? defaultBuilder;
  final int score;
  final LauncherQuickLink? pageHit;

  const LauncherCardModel({
    required this.key,
    required this.label,
    required this.description,
    required this.area,
    required this.active,
    required this.comingSoon,
    required this.links,
    this.defaultBuilder,
    this.score = 0,
    this.pageHit,
  });
}

/// Catalog modules not released yet, matching web `COMING_SOON_MODULES`.
const List<LauncherModuleSpec> comingSoonModuleSpecs = [
  LauncherModuleSpec(
    key: 'ecommerce',
    label: 'Online Store',
    description: 'Omnichannel web storefront and online ordering',
    area: 'Commercial',
    comingSoon: true,
  ),
  LauncherModuleSpec(
    key: 'delivery',
    label: 'Delivery',
    description: 'Last-mile dispatch, courier tracking, and proof of delivery',
    area: 'Logistics',
    comingSoon: true,
  ),
];

/// Single source of truth for mobile module launcher cards, matching `launcherCards.ts`.
final List<LauncherModuleSpec> launcherModuleSpecs = [
  LauncherModuleSpec(
    key: 'hrms',
    label: 'HR & Payroll',
    description: 'Employees, attendance, leave, and payslips',
    area: 'People',
    defaultBuilder: (_) => const AttendanceScreen(),
    links: [
      LauncherQuickLink(
        id: 'employees',
        title: 'Employees',
        permissions: const ['view_users'],
        keywords: 'staff directory people',
        builder: (_) => const UsersScreen(employeesOnly: true),
      ),
      LauncherQuickLink(
        id: 'attendance',
        title: 'Attendance',
        keywords: 'clock in clock out punch timecard',
        builder: (_) => const AttendanceScreen(),
      ),
      LauncherQuickLink(
        id: 'leave',
        title: 'Leave',
        keywords: 'annual leave vacation time off',
        builder: (_) => const LeaveScreen(),
      ),
      LauncherQuickLink(
        id: 'payslips',
        title: 'Payslips',
        keywords: 'payslip salary payroll run pension tax',
        builder: (_) => const PayslipsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'pms',
    label: 'Projects',
    description: 'Tasks, agile sprints, backlog, and timelines',
    area: 'People',
    defaultBuilder: (_) => const MyTasksScreen(),
    links: [
      LauncherQuickLink(
        id: 'my-tasks',
        title: 'My Tasks',
        keywords: 'tasks todo work',
        builder: (_) => const MyTasksScreen(),
      ),
      LauncherQuickLink(
        id: 'backlog',
        title: 'Backlog',
        keywords: 'sprint kanban agile story points',
        builder: (_) => const AgileBacklogScreen(),
      ),
      LauncherQuickLink(
        id: 'timeline',
        title: 'Timeline',
        keywords: 'gantt milestones schedule',
        builder: (_) => const ProjectTimelineScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'products',
    label: 'Products',
    description: 'Catalog items, variants, barcodes, and prices',
    area: 'Operations',
    requiredPermissions: const ['view_products'],
    defaultBuilder: (_) => const ProductsScreen(),
    links: [
      LauncherQuickLink(
        id: 'products',
        title: 'Catalog',
        permissions: const ['view_products'],
        keywords: 'sku barcode price list variant',
        builder: (_) => const ProductsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'inventory',
    label: 'Inventory',
    description: 'Stock on hand, transfers, counts, and lots',
    area: 'Operations',
    requiredPermissions: const ['view_stock', 'view_transfers', 'view_stocktakes'],
    defaultBuilder: (_) => const InventoryOverviewScreen(),
    links: [
      LauncherQuickLink(
        id: 'stock',
        title: 'Stock Overview',
        permissions: const ['view_stock'],
        keywords: 'stock on hand quantity warehouse',
        builder: (_) => const StockScreen(),
      ),
      LauncherQuickLink(
        id: 'inventory-products',
        title: 'Products',
        permissions: const ['view_products'],
        keywords: 'products items catalog sku barcode',
        builder: (_) => const ProductsScreen(),
      ),
      LauncherQuickLink(
        id: 'transfers',
        title: 'Transfers',
        permissions: const ['view_transfers'],
        keywords: 'delivery receipt in transit picking',
        builder: (_) => const OperationsScreen(),
      ),
      LauncherQuickLink(
        id: 'stocktakes',
        title: 'Stocktakes',
        permissions: const ['view_stocktakes'],
        keywords: 'count inventory count audit',
        builder: (_) => const StocktakesScreen(),
      ),
      LauncherQuickLink(
        id: 'delivery-orders',
        title: 'Delivery Orders',
        permissions: const ['view_transfers'],
        keywords: 'delivery ship dispatch',
        builder: (_) => const DeliveryOrdersScreen(),
      ),
      LauncherQuickLink(
        id: 'stock-movements',
        title: 'Stock Movements',
        permissions: const ['view_stock'],
        keywords: 'moves ledger history',
        builder: (_) => const StockMovementsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'purchasing',
    label: 'Purchasing',
    description: 'Purchase orders, vendor bills, supplier prices, landed costs, requisitions, and returns',
    area: 'Operations',
    requiredPermissions: const ['view_purchase_orders', 'view_vendor_bills'],
    defaultBuilder: (_) => const PurchaseOrdersScreen(),
    links: [
      LauncherQuickLink(
        id: 'purchase-orders',
        title: 'Purchase Orders',
        permissions: const ['view_purchase_orders'],
        keywords: 'po supplier procurement rfq',
        builder: (_) => const PurchaseOrdersScreen(),
      ),
      LauncherQuickLink(
        id: 'vendor-bills',
        title: 'Vendor Bills',
        permissions: const ['view_vendor_bills'],
        keywords: 'supplier bill invoice payable',
        builder: (_) => const VendorBillsScreen(),
      ),
      LauncherQuickLink(
        id: 'vendor-prices',
        title: 'Vendor Prices',
        permissions: const ['view_vendor_prices'],
        keywords: 'supplier price list cost',
        builder: (_) => const VendorPricesScreen(),
      ),
      LauncherQuickLink(
        id: 'landed-costs',
        title: 'Landed Costs',
        permissions: const ['view_landed_costs'],
        keywords: 'landed cost freight shipping allocation',
        builder: (_) => const LandedCostsScreen(),
      ),
      LauncherQuickLink(
        id: 'purchase-requisitions',
        title: 'Requisitions',
        permissions: const ['view_purchase_requisitions'],
        keywords: 'requisition request approval procurement',
        builder: (_) => const PurchaseRequisitionsScreen(),
      ),
      LauncherQuickLink(
        id: 'purchase-agreements',
        title: 'Agreements',
        permissions: const ['view_purchase_agreements'],
        keywords: 'blanket order call tender contract',
        builder: (_) => const PurchaseAgreementsScreen(),
      ),
      LauncherQuickLink(
        id: 'vendor-directory',
        title: 'Vendor Directory',
        permissions: const ['view_vendor_scorecards'],
        keywords: 'vendor scorecard rating performance',
        builder: (_) => const VendorDirectoryScreen(),
      ),
      LauncherQuickLink(
        id: 'purchase-returns',
        title: 'Purchase Returns',
        permissions: const ['view_purchase_returns'],
        keywords: 'vendor return defective goods',
        builder: (_) => const PurchaseReturnsScreen(),
      ),
      LauncherQuickLink(
        id: 'purchasing-reports',
        title: 'Reports',
        permissions: const ['view_purchase_reports'],
        keywords: 'purchasing report analytics spend',
        builder: (_) => const PurchasingReportsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'sales',
    label: 'Sales',
    description: 'Quotations, sales orders, invoices, and returns',
    area: 'Commercial',
    requiredPermissions: const ['view_sales_orders', 'view_invoices', 'view_returns'],
    defaultBuilder: (_) => const SalesOrdersScreen(),
    links: [
      LauncherQuickLink(
        id: 'sales-orders',
        title: 'Sales Orders',
        permissions: const ['view_sales_orders'],
        keywords: 'quotation so deal order',
        builder: (_) => const SalesOrdersScreen(),
      ),
      LauncherQuickLink(
        id: 'invoices',
        title: 'Invoices',
        permissions: const ['view_invoices'],
        keywords: 'mor e-invoice receipt',
        builder: (_) => const InvoicesScreen(),
      ),
      LauncherQuickLink(
        id: 'credit-notes',
        title: 'Credit Notes',
        permissions: const ['view_invoices'],
        keywords: 'credit note refund',
        builder: (_) => const CreditNotesScreen(),
      ),
      LauncherQuickLink(
        id: 'customer-payments',
        title: 'Customer Payments',
        permissions: const ['view_invoices'],
        keywords: 'payments receipts received money cash telebirr cheque',
        builder: (_) => const CustomerPaymentsScreen(),
      ),
      LauncherQuickLink(
        id: 'subscriptions',
        title: 'Subscriptions',
        permissions: const ['view_subscriptions'],
        keywords: 'recurring billing contract',
        builder: (_) => const SubscriptionsScreen(),
      ),
      LauncherQuickLink(
        id: 'returns',
        title: 'Returns (RMA)',
        permissions: const ['view_returns'],
        keywords: 'rma refund credit',
        builder: (_) => const ReturnsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'crm',
    label: 'CRM',
    description: 'Leads, opportunities, pipeline, and activities',
    area: 'Commercial',
    requiredPermissions: const ['view_crm_leads', 'view_crm_deals', 'view_crm_activities'],
    defaultBuilder: (_) => const CrmScreen(),
    links: [
      LauncherQuickLink(
        id: 'crm-pipeline',
        title: 'Pipeline',
        permissions: const ['view_crm_leads', 'view_crm_activities'],
        keywords: 'leads deals opportunities funnel',
        builder: (_) => const CrmScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'pos',
    label: 'Point of Sale',
    description: 'Register terminal, active sessions, and Z-reports',
    area: 'Commercial',
    requiredPermissions: const ['create_pos_orders', 'view_pos_sessions', 'view_pos_reports'],
    defaultBuilder: (_) => const PosTerminalScreen(),
    links: [
      LauncherQuickLink(
        id: 'pos-terminal',
        title: 'Terminal',
        permissions: const ['create_pos_orders'],
        keywords: 'register checkout receipt barcode',
        builder: (_) => const PosTerminalScreen(),
      ),
      LauncherQuickLink(
        id: 'pos-sessions',
        title: 'Sessions',
        permissions: const ['view_pos_sessions'],
        keywords: 'cash float close session',
        builder: (_) => const PosSessionsScreen(),
      ),
      LauncherQuickLink(
        id: 'pos-reports',
        title: 'POS Reports',
        permissions: const ['view_pos_reports'],
        keywords: 'cash float close session z-report',
        builder: (_) => const PosReportsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'accounting',
    label: 'Accounting',
    description: 'Journal entries, chart of accounts, bank, and reports',
    area: 'Finance',
    requiredPermissions: const ['view_accounting'],
    defaultBuilder: (_) => const AccountingScreen(),
    links: [
      LauncherQuickLink(
        id: 'accounting-overview',
        title: 'Entries & Reports',
        permissions: const ['view_accounting'],
        keywords: 'trial balance general ledger profit and loss balance sheet income statement journal voucher',
        builder: (_) => const AccountingScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-customer-payments',
        title: 'Customer Payments',
        permissions: const ['view_invoices'],
        keywords: 'payments receipts received',
        builder: (_) => const CustomerPaymentsScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-einvoice-register',
        title: 'E-invoice Register & X/Z',
        permissions: const ['view_einvoice_reports'],
        keywords: 'mor eims irn register daily z report x report e-invoice',
        builder: (_) => const EinvoiceRegisterScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-einvoice-cancellations',
        title: 'E-invoice Cancellations',
        permissions: const ['approve_einvoice_cancellations', 'cancel_einvoices'],
        keywords: 'mor cancel cancellation approve approval second person e-invoice',
        builder: (_) => const EinvoiceCancelRequestsScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-contacts',
        title: 'Customers & Vendors',
        permissions: const ['view_contacts'],
        keywords: 'customers vendors contacts partners',
        builder: (_) => const ContactsScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-products',
        title: 'Products',
        permissions: const ['view_products'],
        keywords: 'products services items prices',
        builder: (_) => const ProductsScreen(),
      ),
      LauncherQuickLink(
        id: 'bank-reconciliation',
        title: 'Bank & Assets',
        permissions: const ['view_accounting'],
        keywords: 'bank statement reconcile depreciation asset register',
        builder: (_) => const AccountingScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-analytics',
        title: 'Analytics & Budgets',
        permissions: const ['view_accounting_reports'],
        keywords: 'analytic plan budget cost center',
        builder: (_) => const AccountingScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-ifrs',
        title: 'IFRS Reporting',
        permissions: const ['view_accounting_reports'],
        keywords: 'ifrs international financial reporting standards',
        builder: (_) => const AccountingScreen(),
      ),
      LauncherQuickLink(
        id: 'accounting-ocr',
        title: 'AI OCR',
        permissions: const ['view_accounting'],
        keywords: 'ocr scan invoice receipt extract',
        builder: (_) => const AccountingScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'fleet',
    label: 'Fleet',
    description: 'Vehicles, live GPS map, trips, and rentals',
    area: 'Logistics',
    requiredPermissions: const ['view_vehicles', 'view_fleet_dashboard'],
    defaultBuilder: (_) => const FleetDashboardScreen(),
    links: [
      LauncherQuickLink(
        id: 'fleet-dashboard',
        title: 'Dashboard',
        permissions: const ['view_fleet_dashboard'],
        keywords: 'mileage route history trips',
        builder: (_) => const FleetDashboardScreen(),
      ),
      LauncherQuickLink(
        id: 'fleet-map',
        title: 'Live Map',
        permissions: const ['view_live_map'],
        keywords: 'gps tracking location',
        builder: (_) => const LiveMapScreen(),
      ),
      LauncherQuickLink(
        id: 'fleet-vehicles',
        title: 'Vehicles',
        permissions: const ['view_vehicles'],
        keywords: 'cars trucks maintenance',
        builder: (_) => const VehiclesScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'voip',
    label: 'VoIP & Calls',
    description: 'Call log, Phone Companion, click-to-call, and queues',
    area: 'Platform',
    requiredPermissions: const ['view_calls'],
    defaultBuilder: (_) => const VoipCallsScreen(),
    links: [
      LauncherQuickLink(
        id: 'voip-calls',
        title: 'Call Log',
        permissions: const ['view_calls'],
        keywords: 'phone call missed outbound inbound companion',
        builder: (_) => const VoipCallsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'manufacturing',
    label: 'Manufacturing',
    description: 'Bills of materials, work orders, quality checks, and production planning',
    area: 'Operations',
    requiredPermissions: const ['view_manufacturing_orders', 'view_boms', 'view_work_orders'],
    defaultBuilder: (_) => const ManufacturingOrdersScreen(),
    links: [
      LauncherQuickLink(
        id: 'manufacturing-orders',
        title: 'Manufacturing Orders',
        permissions: const ['view_manufacturing_orders'],
        keywords: 'mo production manufacture produce',
        builder: (_) => const ManufacturingOrdersScreen(),
      ),
      LauncherQuickLink(
        id: 'boms',
        title: 'Bills of Materials',
        permissions: const ['view_boms'],
        keywords: 'bom recipe component',
        builder: (_) => const BomsScreen(),
      ),
      LauncherQuickLink(
        id: 'work-orders',
        title: 'Work Orders',
        permissions: const ['view_work_orders'],
        keywords: 'wo shop floor operation',
        builder: (_) => const WorkOrdersScreen(),
      ),
      LauncherQuickLink(
        id: 'work-centers',
        title: 'Work Centers',
        permissions: const ['view_work_centers'],
        keywords: 'machine station line capacity',
        builder: (_) => const WorkCentersScreen(),
      ),
      LauncherQuickLink(
        id: 'manufacturing-products',
        title: 'Products',
        permissions: const ['view_products'],
        keywords: 'products components finished goods items',
        builder: (_) => const ProductsScreen(),
      ),
      LauncherQuickLink(
        id: 'quality-checks',
        title: 'Quality Checks',
        permissions: const ['view_quality_checks'],
        keywords: 'qc inspection pass fail',
        builder: (_) => const QualityChecksScreen(),
      ),
      LauncherQuickLink(
        id: 'subcontracting',
        title: 'Subcontracting',
        permissions: const ['view_subcontracting_orders'],
        keywords: 'subcontract outsource partner vendor',
        builder: (_) => const SubcontractingScreen(),
      ),
      LauncherQuickLink(
        id: 'non-conformances',
        title: 'Non-Conformances',
        permissions: const ['view_non_conformances'],
        keywords: 'nc defect deviation quality issue',
        builder: (_) => const NonConformancesScreen(),
      ),
      LauncherQuickLink(
        id: 'capa',
        title: 'CAPA',
        permissions: const ['view_capa'],
        keywords: 'corrective preventive action quality improvement',
        builder: (_) => const CapaScreen(),
      ),
      LauncherQuickLink(
        id: 'equipment',
        title: 'Equipment',
        permissions: const ['view_equipment'],
        keywords: 'machine asset plant maintenance',
        builder: (_) => const EquipmentScreen(),
      ),
      LauncherQuickLink(
        id: 'maintenance-requests',
        title: 'Maintenance Requests',
        permissions: const ['view_maintenance_requests'],
        keywords: 'repair fix breakdown corrective preventive',
        builder: (_) => const MaintenanceRequestsScreen(),
      ),
      LauncherQuickLink(
        id: 'preventive-schedules',
        title: 'Preventive Schedules',
        permissions: const ['view_preventive_schedules'],
        keywords: 'preventive maintenance schedule recurring',
        builder: (_) => const PreventiveSchedulesScreen(),
      ),
      LauncherQuickLink(
        id: 'ecos',
        title: 'ECOs',
        permissions: const ['view_ecos'],
        keywords: 'engineering change order plm revision',
        builder: (_) => const EcoScreen(),
      ),
      LauncherQuickLink(
        id: 'bom-versions',
        title: 'BoM Versions',
        permissions: const ['view_bom_versions'],
        keywords: 'version snapshot history bom revision',
        builder: (_) => const BomVersionsScreen(),
      ),
      LauncherQuickLink(
        id: 'process-recipes',
        title: 'Process Recipes',
        permissions: const ['view_process_recipes'],
        keywords: 'recipe process parameter formula',
        builder: (_) => const ProcessRecipesScreen(),
      ),
      LauncherQuickLink(
        id: 'production-certificates',
        title: 'Production Certificates',
        permissions: const ['view_production_certificates'],
        keywords: 'certificate batch quality ethiopia compliance',
        builder: (_) => const ProductionCertificatesScreen(),
      ),
      LauncherQuickLink(
        id: 'label-templates',
        title: 'Label Templates',
        permissions: const ['view_label_templates'],
        keywords: 'label template bilingual amharic ethiopia',
        builder: (_) => const LabelTemplatesScreen(),
      ),
      LauncherQuickLink(
        id: 'local-units',
        title: 'Local Units',
        permissions: const ['view_local_units'],
        keywords: 'unit conversion local ethiopia amharic',
        builder: (_) => const LocalUnitsScreen(),
      ),
      LauncherQuickLink(
        id: 'manufacturing-reports',
        title: 'Reports',
        permissions: const ['view_manufacturing_reports'],
        keywords: 'kpi utilization production report oee quality maintenance',
        builder: (_) => const ManufacturingReportsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'ai',
    label: 'AI Assistant',
    description: 'Copilot chat, document drafting, and AI settings',
    area: 'Platform',
    defaultBuilder: (_) => const AiChatScreen(),
    links: [
      LauncherQuickLink(
        id: 'ai-chat',
        title: 'AI Chat',
        keywords: 'copilot assistant ask',
        builder: (_) => const AiChatScreen(),
      ),
      LauncherQuickLink(
        id: 'ai-settings',
        title: 'AI Settings',
        permissions: const ['manage_ai_settings'],
        keywords: 'ai config model',
        builder: (_) => const AiSettingsScreen(),
      ),
    ],
  ),
  LauncherModuleSpec(
    key: 'system',
    label: 'System & Contacts',
    description: 'Users, access control, contacts, and settings',
    area: 'Platform',
    defaultBuilder: (_) => const SystemSettingsScreen(),
    links: [
      LauncherQuickLink(
        id: 'contacts',
        title: 'Contacts',
        permissions: const ['view_contacts'],
        keywords: 'customers vendors directory',
        builder: (_) => const ContactsScreen(),
      ),
      LauncherQuickLink(
        id: 'access-control',
        title: 'Access Control',
        permissions: const ['view_roles'],
        keywords: 'roles permissions rbac',
        builder: (_) => const AccessControlScreen(),
      ),
      LauncherQuickLink(
        id: 'settings',
        title: 'Settings',
        permissions: const ['view_general_settings'],
        keywords: 'appearance theme company branch',
        builder: (_) => const SystemSettingsScreen(),
      ),
    ],
  ),
];

/// Builds ordered, filtered launcher cards matching the web `buildLauncherCards` rules:
/// - Only subscribed modules (except coming-soon modules at the end)
/// - Recent modules first
/// - Quick links filtered to those the user has permission for (max 3)
/// - Search scores module label (+5), page title/keywords (+3), description (+2), area (+1)
List<LauncherCardModel> buildLauncherCards({
  required bool Function(String moduleKey) isSubscribed,
  required bool Function(String permission) can,
  List<String> recent = const [],
  String? activeModuleKey,
  String areaFilter = 'all',
  String query = '',
}) {
  final q = query.trim().toLowerCase();

  int rankOf(String key, int index) {
    final r = recent.indexOf(key);
    return r == -1 ? 100 + index : r;
  }

  final activeSpecs = <MapEntry<int, LauncherModuleSpec>>[];
  for (var i = 0; i < launcherModuleSpecs.length; i++) {
    final spec = launcherModuleSpecs[i];
    if (!isSubscribed(spec.key)) continue;
    if (spec.requiredPermissions.isNotEmpty && !spec.requiredPermissions.any(can)) {
      continue;
    }
    activeSpecs.add(MapEntry(i, spec));
  }

  activeSpecs.sort((a, b) => rankOf(a.value.key, a.key).compareTo(rankOf(b.value.key, b.key)));

  final results = <LauncherCardModel>[];
  for (final entry in activeSpecs) {
    final spec = entry.value;
    if (areaFilter != 'all' && spec.area != areaFilter) continue;

    final allowedLinks = spec.links.where((l) => l.isAllowed(can)).toList();
    final topLinks = allowedLinks.take(3).toList();

    if (q.isEmpty) {
      results.add(LauncherCardModel(
        key: spec.key,
        label: spec.label,
        description: spec.description,
        area: spec.area,
        active: spec.key == activeModuleKey,
        comingSoon: false,
        links: topLinks,
        defaultBuilder: spec.defaultBuilder ?? (topLinks.isNotEmpty ? topLinks.first.builder : null),
      ));
      continue;
    }

    LauncherQuickLink? hit;
    for (final link in allowedLinks) {
      if (link.title.toLowerCase().contains(q) || link.keywords.toLowerCase().contains(q)) {
        hit = link;
        break;
      }
    }

    var score = 0;
    if (spec.label.toLowerCase().contains(q) || spec.key.toLowerCase().contains(q)) score += 5;
    if (hit != null) score += 3;
    if (spec.description.toLowerCase().contains(q)) score += 2;
    if (spec.area.toLowerCase().contains(q)) score += 1;

    if (score == 0) continue;

    final orderedLinks = hit != null
        ? [hit, ...topLinks.where((l) => l.id != hit!.id)].take(3).toList()
        : topLinks;

    results.add(LauncherCardModel(
      key: spec.key,
      label: spec.label,
      description: spec.description,
      area: spec.area,
      active: spec.key == activeModuleKey,
      comingSoon: false,
      links: orderedLinks,
      defaultBuilder: spec.defaultBuilder ?? (orderedLinks.isNotEmpty ? orderedLinks.first.builder : null),
      score: score,
      pageHit: hit,
    ));
  }

  if (q.isNotEmpty) {
    results.sort((a, b) => b.score.compareTo(a.score));
  }

  for (final spec in comingSoonModuleSpecs) {
    if (areaFilter != 'all' && spec.area != areaFilter) continue;
    if (q.isNotEmpty &&
        !spec.label.toLowerCase().contains(q) &&
        !spec.description.toLowerCase().contains(q) &&
        !spec.area.toLowerCase().contains(q)) {
      continue;
    }
    results.add(LauncherCardModel(
      key: spec.key,
      label: spec.label,
      description: spec.description,
      area: spec.area,
      active: false,
      comingSoon: true,
      links: const [],
    ));
  }

  return results;
}

/// Computes subscribed module counts per area for the area filter chips.
Map<String, int> computeLauncherAreaCounts({
  required bool Function(String moduleKey) isSubscribed,
  required bool Function(String permission) can,
}) {
  final counts = <String, int>{'all': 0};
  for (final spec in launcherModuleSpecs) {
    if (!isSubscribed(spec.key)) continue;
    if (spec.requiredPermissions.isNotEmpty && !spec.requiredPermissions.any(can)) {
      continue;
    }
    counts['all'] = (counts['all'] ?? 0) + 1;
    counts[spec.area] = (counts[spec.area] ?? 0) + 1;
  }
  return counts;
}
