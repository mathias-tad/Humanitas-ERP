import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:humanitas_erp_mobile/core/widgets/module_icon.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../../core/constants/app_assets.dart';
import '../../../core/providers/auth_provider.dart';
import '../../attendance/screens/qr_scanner_screen.dart';
import '../../leave/screens/leave_screen.dart';
import '../../payroll/screens/payslips_screen.dart';
import '../../payroll/screens/loans_screen.dart';
import '../../payroll/screens/per_diem_screen.dart';
import '../../pms/screens/my_tasks_screen.dart';
import '../../messaging/screens/conversations_screen.dart';
import '../../ai/screens/ai_chat_screen.dart';
import '../../notifications/screens/notifications_screen.dart';
import '../../profile/screens/access_control_screen.dart';
import '../../profile/screens/system_settings_screen.dart';
import '../../profile/screens/hr_settings_screen.dart';
import '../../scheduling/screens/scheduling_screen.dart';
import '../../recruitment/screens/recruitment_screen.dart';
import '../../announcements/screens/announcements_list_screen.dart';
import '../../events/screens/events_list_screen.dart';
import '../../attendance/screens/admin_attendance_screen.dart';
import '../../users/screens/users_screen.dart';
import '../../payroll/screens/admin_payroll_screen.dart';
import '../../devices/screens/devices_screen.dart';
import '../../leave/screens/admin_leave_screen.dart';
import '../../calendar/screens/calendar_screen.dart';
import '../../organization/widgets/company_branch_switcher.dart';
import '../../products/screens/products_screen.dart';
import '../../contacts/screens/contacts_screen.dart';
import '../../inventory/screens/stock_screen.dart';
import '../../crm/screens/crm_screen.dart';
import '../../inventory/screens/stocktakes_screen.dart';
import '../../inventory/screens/lots_screen.dart';
import '../../inventory/screens/replenishment_screen.dart';
import '../../inventory/screens/scrap_screen.dart';
import '../../inventory/screens/inventory_overview_screen.dart';
import '../../inventory/screens/inventory_reports_screen.dart';
import '../../inventory/screens/operations_screen.dart';
import '../../inventory/screens/in_transit_screen.dart';
import '../../inventory/screens/batches_screen.dart';
import '../../inventory/screens/stock_requests_screen.dart';
import '../../inventory/screens/packages_screen.dart';
import '../../invoicing/screens/invoices_screen.dart';
import '../../invoicing/screens/vendor_bills_screen.dart';
import '../../invoicing/screens/withholding_certificates_screen.dart';
import '../../sales/screens/sales_orders_screen.dart';
import '../../sales/screens/sales_reports_screen.dart';
import '../../sales/screens/my_commissions_screen.dart';
import '../../sales/screens/subscriptions_screen.dart';
import '../../purchasing/screens/purchase_orders_screen.dart';
import '../../sales/screens/returns_screen.dart';
import '../../fleet/screens/fleet_dashboard_screen.dart';
import '../../accounting/screens/accounting_screen.dart';
import '../../manufacturing/screens/manufacturing_orders_screen.dart';
import '../../manufacturing/screens/work_orders_screen.dart';
import '../../manufacturing/screens/boms_screen.dart';
import '../../manufacturing/screens/quality_checks_screen.dart';
import '../../manufacturing/screens/manufacturing_reports_screen.dart';
import '../widgets/module_launcher_sheet.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authProvider);
    final user = authState.user;
    final hasHR = authState.isModuleSubscribed('hrms') || authState.isModuleSubscribed('hr');
    final hasPMS = authState.isModuleSubscribed('pms');
    final hasProducts = authState.isModuleSubscribed('products') && authState.hasPermission('view_products');
    final hasContacts = authState.isModuleSubscribed('contacts') && authState.hasPermission('view_contacts');
    final hasStock = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_stock');
    final hasCrm = authState.isModuleSubscribed('crm') &&
        authState.hasAnyPermission(const [CrmPerm.viewLeads, CrmPerm.viewDeals, CrmPerm.viewActivities]);
    final hasCount = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_stocktakes');
    final hasStockReports = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_inventory_reports');
    final hasToDo = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_transfers');
    final hasPackages = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_packages');
    final hasSales = authState.isModuleSubscribed('sales') && authState.hasPermission('view_sales_orders');
    final hasSalesReports = authState.isModuleSubscribed('sales') && authState.hasPermission('view_sales_reports');
    final hasCommissions = authState.isModuleSubscribed('sales') && authState.hasPermission('view_commissions');
    final hasSubscriptions = authState.isModuleSubscribed('sales') && authState.hasPermission('view_subscriptions');
    final hasPurchasing = authState.isModuleSubscribed('purchasing') && authState.hasPermission('view_purchase_orders');
    final hasReturns = authState.isModuleSubscribed('sales') && authState.hasPermission('view_returns');
    final hasInvoices = authState.isModuleSubscribed('invoicing') && authState.hasPermission('view_invoices');
    final hasVendorBills = authState.isModuleSubscribed('invoicing') && authState.hasPermission('view_vendor_bills');
    final hasWithholding = authState.isModuleSubscribed('invoicing') && authState.hasPermission('view_withholding_certificates');
    final hasLots = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_inventory_lots');
    final hasReorder = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_reorder_rules');
    final hasScrap = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_scrap');
    final hasBatches = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_batch_transfers');
    final hasRequests = authState.isModuleSubscribed('inventory') && authState.hasPermission('view_stock_requests');
    final hasFleet = authState.isModuleSubscribed('fleet') && authState.hasPermission(FleetPerm.viewVehicles);
    final hasAccounting = authState.isModuleSubscribed('accounting') && authState.hasPermission('view_accounting');
    final hasManufacturing = authState.isModuleSubscribed('manufacturing') && authState.hasPermission('view_manufacturing_orders');
    final hasMfgWorkOrders = authState.isModuleSubscribed('manufacturing') && authState.hasPermission('view_work_orders');
    final hasMfgBoms = authState.isModuleSubscribed('manufacturing') && authState.hasPermission('view_boms');
    final hasMfgQuality = authState.isModuleSubscribed('manufacturing') && authState.hasPermission('view_quality_checks');
    final hasMfgReports = authState.isModuleSubscribed('manufacturing') && authState.hasPermission('view_manufacturing_reports');

    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.surface,
      appBar: AppBar(
        backgroundColor: Theme.of(context).colorScheme.surfaceContainer,
        elevation: 0,
        titleSpacing: 20,
        title: Row(
          children: [
            SizedBox(
              width: 28,
              height: 28,
              child: Image.asset(AppAssets.logo, fit: BoxFit.contain),
            ),
            SizedBox(width: 10),
            Text(
              'Humanitas',
              style: GoogleFonts.inter(
                color: Theme.of(context).colorScheme.primary,
                fontWeight: FontWeight.w800,
                fontSize: 18,
                letterSpacing: 0.5,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'All modules',
            icon: Icon(
              Icons.apps_rounded,
              color: Theme.of(context).colorScheme.onSurface,
            ),
            onPressed: () => showModuleLauncherSheet(context),
          ),
          const Padding(
            padding: EdgeInsets.only(right: 4),
            child: Center(child: CompanyBranchSwitcher()),
          ),
          IconButton(
            tooltip: 'Notifications',
            icon: Icon(
              Icons.notifications_outlined,
              color: Theme.of(context).colorScheme.onSurface,
            ),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const NotificationsScreen()),
            ),
          ),
          IconButton(
            icon: Icon(
              Icons.settings_outlined,
              color: Theme.of(context).colorScheme.onSurface,
            ),
            tooltip: 'System Settings',
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const SystemSettingsScreen()),
            ),
          ),
          IconButton(
            icon: Icon(
              Icons.logout_rounded,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            tooltip: 'Logout',
            onPressed: () => ref.read(authProvider.notifier).logout(),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [

            // ── Welcome Card ─────────────────────────────────────────
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [Theme.of(context).colorScheme.onPrimaryContainer, Theme.of(context).colorScheme.primary],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.35),
                    blurRadius: 20,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Row(
                  children: [
                    // Avatar
                    Container(
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Colors.white.withValues(alpha: 0.2),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.4), width: 2),
                      ),
                      child: Center(
                        child: Text(
                          (user?.displayName.isNotEmpty == true)
                              ? user!.displayName[0].toUpperCase()
                              : 'U',
                          style: GoogleFonts.inter(
                            fontSize: 24,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Hello, ${user?.displayName.split(' ').first ?? 'Employee'} 👋',
                            style: GoogleFonts.inter(
                              fontSize: 18,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            user?.position ?? user?.email ?? '',
                            style: GoogleFonts.inter(
                              fontSize: 13,
                              color: Colors.white.withValues(alpha: 0.8),
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              (user?.role ?? 'employee').toUpperCase(),
                              style: GoogleFonts.inter(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                                letterSpacing: 0.8,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            // ── Today's Status ────────────────────────────────────────
            Text(
              "Today's Overview",
              style: GoogleFonts.inter(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: _StatusCard(label: 'Clock In', value: '--:--', color: AppColors.success, icon: Icons.login_rounded)),
                SizedBox(width: 10),
                Expanded(child: _StatusCard(label: 'Clock Out', value: '--:--', color: Theme.of(context).colorScheme.primary, icon: Icons.logout_rounded)),
                SizedBox(width: 10),
                Expanded(child: _StatusCard(label: 'Status', value: 'Absent', color: Theme.of(context).colorScheme.error, icon: Icons.circle_outlined)),
              ],
            ),

            const SizedBox(height: 24),

            // ── Modules (one picture each, same as the web module menu) ──
            Builder(builder: (context) {
              void open(Widget screen) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
              final tiles = <Widget>[
                if (hasPMS) _ModuleTile(moduleKey: 'pms', label: 'Projects', onTap: () => open(const MyTasksScreen())),
                if (hasProducts) _ModuleTile(moduleKey: 'products', label: 'Products', onTap: () => open(const ProductsScreen())),
                if (hasStock) _ModuleTile(moduleKey: 'inventory', label: 'Inventory', onTap: () => open(const InventoryOverviewScreen())),
                if (hasSales) _ModuleTile(moduleKey: 'sales', label: 'Sales', onTap: () => open(const SalesOrdersScreen())),
                if (hasPurchasing) _ModuleTile(moduleKey: 'purchasing', label: 'Purchasing', onTap: () => open(const PurchaseOrdersScreen())),
                if (hasCrm) _ModuleTile(moduleKey: 'crm', label: 'CRM', onTap: () => open(const CrmScreen())),
                if (hasAccounting) _ModuleTile(moduleKey: 'accounting', label: 'Accounting', onTap: () => open(const AccountingScreen())),
                if (hasFleet) _ModuleTile(moduleKey: 'fleet', label: 'Fleet', onTap: () => open(const FleetDashboardScreen())),
                if (hasManufacturing) _ModuleTile(moduleKey: 'manufacturing', label: 'Manufacturing', onTap: () => open(const ManufacturingOrdersScreen())),
                _ModuleTile(moduleKey: 'ai', label: 'AI', onTap: () => open(const AiChatScreen())),
              ];
              if (tiles.length < 2) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsets.only(bottom: 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Modules', style: GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.w700, color: Theme.of(context).colorScheme.onSurface)),
                        TextButton(
                          onPressed: () => showModuleLauncherSheet(context),
                          child: const Text('All modules'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: tiles),
                    ),
                  ],
                ),
              );
            }),

            // ── Quick Actions ─────────────────────────────────────────
            Text(
              'Quick Actions',
              style: GoogleFonts.inter(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 12),
            GridView.count(
              crossAxisCount: 4,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              children: [
                if (hasHR)
                  _QuickActionItem(icon: Icons.qr_code_scanner_rounded, color: Theme.of(context).colorScheme.primary, label: 'Clock In', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const QrScannerScreen(isClockIn: true)));
                  }),
                _QuickActionItem(icon: Icons.calendar_month_rounded, color: Theme.of(context).colorScheme.primary, label: 'Calendar', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CalendarScreen()));
                }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.calendar_month_outlined, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'Schedule', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SchedulingScreen()));
                  }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.beach_access_rounded, color: Theme.of(context).colorScheme.secondary, label: 'Leave', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LeaveScreen()));
                  }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.receipt_long_rounded, color: AppColors.success, label: 'Payslip', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PayslipsScreen()));
                  }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.request_quote_rounded, color: AppColors.warning, label: 'Loan', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LoansScreen()));
                  }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.card_travel_rounded, color: Theme.of(context).colorScheme.secondary, label: 'Per Diem', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PerDiemScreen()));
                  }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.work_outline_rounded, color: Theme.of(context).colorScheme.primary, label: 'Recruit', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RecruitmentScreen()));
                  }),
                if (hasPMS)
                  _QuickActionItem(icon: Icons.task_alt_rounded, color: Theme.of(context).colorScheme.secondary, label: 'Tasks', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MyTasksScreen()));
                  }),
                if (hasProducts)
                  _QuickActionItem(icon: Icons.inventory_2_outlined, color: AppColors.success, label: 'Products', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProductsScreen()));
                  }),
                if (hasStock)
                  _QuickActionItem(icon: Icons.dashboard_outlined, color: Theme.of(context).colorScheme.primary, label: 'Warehouse', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InventoryOverviewScreen()));
                  }),
                if (hasStockReports)
                  _QuickActionItem(icon: Icons.insights_outlined, color: Theme.of(context).colorScheme.primary, label: 'Stock reports', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InventoryReportsScreen()));
                  }),
                if (hasToDo)
                  _QuickActionItem(icon: Icons.checklist_rtl, color: Theme.of(context).colorScheme.primary, label: 'To do', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OperationsScreen()));
                  }),
                if (hasToDo)
                  _QuickActionItem(icon: Icons.local_shipping_outlined, color: Theme.of(context).colorScheme.primary, label: 'In transit', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InTransitScreen()));
                  }),
                if (hasBatches)
                  _QuickActionItem(icon: Icons.layers_outlined, color: Theme.of(context).colorScheme.primary, label: 'Batches', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BatchesScreen()));
                  }),
                if (hasRequests)
                  _QuickActionItem(icon: Icons.move_up_outlined, color: Theme.of(context).colorScheme.primary, label: 'Requests', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const StockRequestsScreen()));
                  }),
                if (hasPackages)
                  _QuickActionItem(icon: Icons.inventory_2_outlined, color: Theme.of(context).colorScheme.primary, label: 'Packages', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PackagesScreen()));
                  }),
                if (hasSales)
                  _QuickActionItem(icon: Icons.request_quote_outlined, color: AppColors.success, label: 'Sales', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SalesOrdersScreen()));
                  }),
                if (hasSalesReports)
                  _QuickActionItem(icon: Icons.pie_chart_outline, color: AppColors.success, label: 'Sales reports', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SalesReportsScreen()));
                  }),
                if (hasCommissions)
                  _QuickActionItem(icon: Icons.emoji_events_outlined, color: AppColors.warning, label: 'My commissions', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MyCommissionsScreen()));
                  }),
                if (hasSubscriptions)
                  _QuickActionItem(icon: Icons.autorenew_outlined, color: AppColors.success, label: 'Subscriptions', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SubscriptionsScreen()));
                  }),
                if (hasPurchasing)
                  _QuickActionItem(icon: Icons.shopping_cart_outlined, color: AppColors.warning, label: 'Purchasing', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PurchaseOrdersScreen()));
                  }),
                if (hasReturns)
                  _QuickActionItem(icon: Icons.assignment_return_outlined, color: Theme.of(context).colorScheme.error, label: 'Returns', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ReturnsScreen()));
                  }),
                if (hasInvoices)
                  _QuickActionItem(icon: Icons.receipt_long_outlined, color: Theme.of(context).colorScheme.primary, label: 'Invoices', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoicesScreen()));
                  }),
                if (hasVendorBills)
                  _QuickActionItem(icon: Icons.request_page_outlined, color: AppColors.warning, label: 'Vendor bills', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const VendorBillsScreen()));
                  }),
                if (hasWithholding)
                  _QuickActionItem(icon: Icons.receipt_outlined, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'Withholding', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WithholdingCertificatesScreen()));
                  }),
                if (hasStock)
                  _QuickActionItem(icon: Icons.all_inbox_outlined, color: AppColors.warning, label: 'Stock', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const StockScreen()));
                  }),
                if (hasCount)
                  _QuickActionItem(icon: Icons.fact_check_outlined, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'Count', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const StocktakesScreen()));
                  }),
                if (hasLots)
                  _QuickActionItem(icon: Icons.qr_code_2_outlined, color: Theme.of(context).colorScheme.secondary, label: 'Lots', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LotsScreen()));
                  }),
                if (hasReorder)
                  _QuickActionItem(icon: Icons.autorenew, color: AppColors.success, label: 'Reorder', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ReplenishmentScreen()));
                  }),
                if (hasScrap)
                  _QuickActionItem(icon: Icons.delete_sweep_outlined, color: Theme.of(context).colorScheme.error, label: 'Scrap', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ScrapScreen()));
                  }),
                if (hasFleet)
                  _QuickActionItem(icon: Icons.local_shipping, color: Theme.of(context).colorScheme.tertiary, label: 'Fleet', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FleetDashboardScreen()));
                  }),
                if (hasAccounting)
                  _QuickActionItem(icon: Icons.account_balance_outlined, color: AppColors.success, label: 'Accounting', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AccountingScreen()));
                  }),
                if (hasManufacturing)
                  _QuickActionItem(icon: Icons.precision_manufacturing_outlined, color: Theme.of(context).colorScheme.secondary, label: 'MFG Orders', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ManufacturingOrdersScreen()));
                  }),
                if (hasMfgWorkOrders)
                  _QuickActionItem(icon: Icons.build_outlined, color: Theme.of(context).colorScheme.tertiary, label: 'Work Orders', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WorkOrdersScreen()));
                  }),
                if (hasMfgBoms)
                  _QuickActionItem(icon: Icons.account_tree_outlined, color: Theme.of(context).colorScheme.primary, label: 'BoMs', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BomsScreen()));
                  }),
                if (hasMfgQuality)
                  _QuickActionItem(icon: Icons.verified_outlined, color: AppColors.warning, label: 'Quality', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const QualityChecksScreen()));
                  }),
                if (hasMfgReports)
                  _QuickActionItem(icon: Icons.insights_outlined, color: AppColors.success, label: 'MFG Reports', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ManufacturingReportsScreen()));
                  }),
                if (hasCrm)
                  _QuickActionItem(icon: Icons.handshake_outlined, color: Theme.of(context).colorScheme.secondary, label: 'CRM', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CrmScreen()));
                  }),
                if (hasContacts)
                  _QuickActionItem(icon: Icons.contacts_outlined, color: Theme.of(context).colorScheme.primary, label: 'Contacts', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ContactsScreen()));
                  }),
                _QuickActionItem(icon: Icons.chat_bubble_outline, color: Theme.of(context).colorScheme.secondary, label: 'Messages', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ConversationsScreen()));
                }),
                _QuickActionItem(icon: Icons.smart_toy_outlined, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'AI', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AiChatScreen()));
                }),
                _QuickActionItem(icon: Icons.event_outlined, color: Theme.of(context).colorScheme.secondary, label: 'Events', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const EventsListScreen()));
                }),
                _QuickActionItem(icon: Icons.campaign_outlined, color: AppColors.warning, label: 'News', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AnnouncementsListScreen()));
                }),
                _QuickActionItem(icon: Icons.admin_panel_settings_outlined, color: Theme.of(context).colorScheme.primary, label: 'Access', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AccessControlScreen()));
                }),
                _QuickActionItem(icon: Icons.settings_suggest_outlined, color: Theme.of(context).colorScheme.secondary, label: 'Settings', onTap: () {
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SystemSettingsScreen()));
                }),
                if (hasHR)
                  _QuickActionItem(icon: Icons.fingerprint_rounded, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'Devices', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DevicesScreen()));
                  }),
              ],
            ),

            if (user?.role == 'admin' || user?.role == 'hr_manager' || user?.role == 'hr' || user?.role == 'super_admin') ...[
              SizedBox(height: 24),
              Text(
                'Admin Management',
                style: GoogleFonts.inter(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: Theme.of(context).colorScheme.onSurface,
                ),
              ),
              const SizedBox(height: 12),
              GridView.count(
                crossAxisCount: 4,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                children: [
                  _QuickActionItem(icon: Icons.people_alt_rounded, color: Theme.of(context).colorScheme.primary, label: hasHR ? 'Employees' : 'Team', onTap: () {
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => UsersScreen(employeesOnly: hasHR)));
                  }),
                  if (hasHR)
                    _QuickActionItem(icon: Icons.how_to_reg_rounded, color: Theme.of(context).colorScheme.secondary, label: 'Attendance', onTap: () {
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdminAttendanceScreen()));
                    }),
                  if (hasHR)
                    _QuickActionItem(icon: Icons.beach_access_rounded, color: AppColors.warning, label: 'Leaves', onTap: () {
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdminLeaveScreen()));
                    }),
                  if (hasHR)
                    _QuickActionItem(icon: Icons.account_balance_wallet_rounded, color: AppColors.success, label: 'Payroll', onTap: () {
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdminPayrollScreen()));
                    }),
                  if (hasHR)
                    _QuickActionItem(icon: Icons.tune_rounded, color: Theme.of(context).colorScheme.onPrimaryContainer, label: 'HR Settings', onTap: () {
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HrSettingsScreen()));
                    }),
                ],
              ),
            ],

            const SizedBox(height: 24),

            // ── Announcements ─────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Latest Announcements',
                  style: GoogleFonts.inter(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                ),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const AnnouncementsListScreen()),
                  ),
                  child: Text(
                    'View All',
                    style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.primary),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Card(
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const AnnouncementsListScreen()),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(Icons.campaign_outlined, color: Theme.of(context).colorScheme.primary),
                      ),
                      SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Company Updates & Bulletins',
                              style: GoogleFonts.inter(
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                            ),
                            Text(
                              'Tap to read all company announcements',
                              style: GoogleFonts.inter(
                                fontSize: 12,
                                color: Theme.of(context).colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right, color: Theme.of(context).colorScheme.primary, size: 20),
                    ],
                  ),
                ),
              ),
            ),

            const SizedBox(height: 16),

            // ── Upcoming Events ─────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Company Calendar & Events',
                  style: GoogleFonts.inter(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                ),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const CalendarScreen()),
                  ),
                  child: Text(
                    'Open Calendar',
                    style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.secondary),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Card(
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const CalendarScreen()),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Theme.of(context).colorScheme.secondary.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(Icons.event_available_outlined, color: Theme.of(context).colorScheme.secondary),
                      ),
                      SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Holidays & Company Events',
                              style: GoogleFonts.inter(
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                            ),
                            Text(
                              'Stay tuned with company schedules and holidays',
                              style: GoogleFonts.inter(
                                fontSize: 12,
                                color: Theme.of(context).colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right, color: Theme.of(context).colorScheme.secondary, size: 20),
                    ],
                  ),
                ),
              ),
            ),

            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

// ── Sub-Widgets ──────────────────────────────────────────────────────────────

class _StatusCard extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  final IconData icon;

  const _StatusCard({required this.label, required this.value, required this.color, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
        child: Column(
          children: [
            Icon(icon, color: color, size: 20),
            const SizedBox(height: 6),
            Text(value,
                style: GoogleFonts.inter(
                    fontSize: 14, fontWeight: FontWeight.w700, color: color)),
            SizedBox(height: 2),
            Text(label,
                style: GoogleFonts.inter(
                    fontSize: 11, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55))),
          ],
        ),
      ),
    );
  }
}

/// A module picture tile (assets/module_icons) with its name.
class _ModuleTile extends StatelessWidget {
  final String moduleKey;
  final String label;
  final VoidCallback onTap;

  const _ModuleTile({required this.moduleKey, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: SizedBox(
          width: 86,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
                ),
                child: ModuleIcon(moduleKey: moduleKey, size: 74, semanticLabel: label),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.onSurface),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QuickActionItem extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;

  const _QuickActionItem({required this.icon, required this.color, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: color.withValues(alpha: 0.2), width: 1),
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          SizedBox(height: 6),
          Text(label,
              style: GoogleFonts.inter(
                  fontSize: 11,
                  fontWeight: FontWeight.w500,
                  color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.75))),
        ],
      ),
    );
  }
}
