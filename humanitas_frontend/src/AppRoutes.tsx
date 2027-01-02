import "./App.css";
import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { loginPathFor, returnTarget } from "./lib/returnTo";
import { useAuth } from "./context/AuthContext";
import Login from "./pages/Login";
const Setup = lazy(() => import("./pages/Setup"));
const SetupAccount = lazy(() => import("./pages/SetupAccount"));
const Signup = lazy(() => import("./pages/Signup"));
const Home = lazy(() => import("./pages/Home"));
const Accounts = lazy(() => import("./pages/Accounts"));
const EmployeeDetailPage = lazy(() => import("./pages/employees/EmployeeDetailPage"));
const AccessControl = lazy(() => import("./pages/AccessControl"));
const Attendance = lazy(() => import("./pages/attendance/Attendance"));
const QRDisplay = lazy(() => import("./pages/attendance/QRDisplay"));
const ClockIn = lazy(() => import("./pages/attendance/ClockIn"));
const Calendar = lazy(() => import("./pages/Calendar"));
const UnifiedCalendar = lazy(() => import("./pages/UnifiedCalendar"));
const Devices = lazy(() => import("./pages/Devices"));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const PayrollDashboard = lazy(() => import("./pages/payroll/Dashboard"));
const PMSAllTasks = lazy(() => import("./pages/pms/AllTasks"));
const PMSDashboard = lazy(() => import("./pages/pms/Dashboard"));
const PMSMyTasks = lazy(() => import("./pages/pms/MyTasks"));
const PMSProjects = lazy(() => import("./pages/pms/Projects"));
const AgileBacklogPage = lazy(() => import("./pages/pms/AgileBacklogPage"));
const ProjectGanttPage = lazy(() => import("./pages/pms/ProjectGanttPage"));
const ProjectCalendarPage = lazy(() => import("./pages/pms/ProjectCalendarPage"));
const PMSTeam = lazy(() => import("./pages/pms/Team"));
const PMSTeams = lazy(() => import("./pages/pms/Teams"));
const PMSTeamDashboard = lazy(() => import("./pages/pms/TeamDashboard"));
const PMSReports = lazy(() => import("./pages/pms/Reports"));
const MySchedule = lazy(() => import("./pages/attendance/MySchedule"));
const ReviewQueue = lazy(() => import("./pages/pms/ReviewQueue"));
import EnterpriseLayout from "./layouts/EnterpriseLayout";
const DelegationsPage = lazy(() => import("./pages/DelegationsPage"));
import { AppearanceSettings } from "./components/settings/AppearanceSettings";
const LeaveRequests = lazy(() => import("./pages/leave/LeaveRequests"));
const MyLeaveRequests = lazy(() => import("./pages/leave/MyRequests"));
const LeaveBalances = lazy(() => import("./pages/leave/LeaveBalances"));
const MyPayslip = lazy(() => import("./pages/payroll/MyPayslip"));
const RunPayroll = lazy(() => import("./pages/payroll/RunPayroll"));
const SchedulingDashboard = lazy(() => import("./pages/scheduling/SchedulingDashboard"));
const OpportunitiesHub = lazy(() => import("./pages/scheduling/OpportunitiesHub"));
const Announcements = lazy(() => import("./pages/Announcements"));
const Events = lazy(() => import("./pages/Events"));
const OvertimeMonitor = lazy(() => import("./pages/attendance/OvertimeMonitor").then((m) => ({ default: m.OvertimeMonitor })));
const PMSSettings = lazy(() => import("./pages/pms/PMSSettings"));
const SystemLogs = lazy(() => import("./pages/SystemLogs").then((m) => ({ default: m.SystemLogs })));
const PerDiemClaims = lazy(() => import("./pages/PerDiemClaims").then((m) => ({ default: m.PerDiemClaims })));
const AdminPerDiemClaims = lazy(() => import("./pages/admin/AdminPerDiemClaims").then((m) => ({ default: m.AdminPerDiemClaims })));
const LoanManagement = lazy(() => import("./pages/admin/LoanManagement"));
const LoanWorkflowSettings = lazy(() => import("./pages/admin/LoanWorkflowSettings"));
const VoipCallsPage = lazy(() => import("./pages/voip/VoipCallsPage"));
const VoipContactCenterPage = lazy(() => import("./pages/voip/VoipContactCenterPage"));
const VoipReportsPage = lazy(() => import("./pages/voip/VoipReportsPage"));
const VoipSettingsPage = lazy(() => import("./pages/voip/VoipSettingsPage"));
const LeaveWorkflowSettings = lazy(() => import("./pages/admin/LeaveWorkflowSettings"));
const MyLoans = lazy(() => import("./pages/MyLoans"));
import LandingPage from "./pages/LandingPage";
const FeaturesPage = lazy(() => import("./pages/FeaturesPage"));
import ComingSoonModulePage from "./components/common/ComingSoonModulePage";
const OrganizationSettings = lazy(() => import("./pages/settings/OrganizationSettings"));
const HRSettingsPage = lazy(() => import("./pages/hrms/HRSettingsPage"));
const HRReportsDashboard = lazy(() => import("./pages/hrms/HRReportsDashboard"));
const HRDocumentsPage = lazy(() => import("./pages/hrms/HRDocumentsPage"));
const OnboardingPage = lazy(() => import("./pages/hrms/OnboardingPage"));
const WelcomePortalPage = lazy(() => import("./pages/hrms/onboarding/WelcomePortalPage"));

const GrievancesPage = lazy(() => import("./pages/hrms/GrievancesPage"));
const SelfServicePage = lazy(() => import("./pages/self-service/SelfServicePage"));
const BenefitsPage = lazy(() => import("./pages/hrms/BenefitsPage"));
const TrainingPage = lazy(() => import("./pages/hrms/TrainingPage"));
const ReviewsPage = lazy(() => import("./pages/pms/ReviewsPage"));
const ExpensesPage = lazy(() => import("./pages/hrms/ExpensesPage"));
const AssetsPage = lazy(() => import("./pages/hrms/AssetsPage"));
const SurveysPage = lazy(() => import("./pages/hrms/SurveysPage"));
const ImportExportPage = lazy(() => import("./pages/settings/ImportExportPage"));
const NotificationPreferencesPage = lazy(() => import("./pages/settings/NotificationPreferencesPage"));
const NotificationReportsPage = lazy(() => import("./pages/settings/NotificationReportsPage"));
const ApprovalsPage = lazy(() => import("./pages/approvals/ApprovalsPage"));
const ApprovalSettingsPage = lazy(() => import("./pages/settings/ApprovalSettingsPage"));
const DeveloperApiPage = lazy(() => import("./pages/settings/DeveloperApiPage"));
const AiSettingsPage = lazy(() => import("./pages/ai/AiSettingsPage"));
const ESignProviderPage = lazy(() => import("./pages/settings/ESignProviderPage"));
const ProfilePage = lazy(() => import("./pages/profile/ProfilePage"));


function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (isAuthenticated) {
    // Already signed in (e.g. opened /login?next=...): go straight to the requested page.
    return <Navigate to={returnTarget(location.search)} replace />;
  }

  return <>{children}</>;
}

// Protected Route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    // Keep the page they opened (a shared link, a bookmark) so sign-in returns them to it.
    return <Navigate to={loginPathFor(location)} replace />;
  }

  return <>{children}</>;
}

import { ModuleProvider, type ERPModuleKey } from "./context/ModuleContext";
import { PageGuard } from "./components/PageGuard";

// Permission & Module Subscription-based Route wrapper
function PermissionRoute({
  children,
  module,
  moduleKey,
  permission,
  permissions,
}: {
  children: React.ReactNode;
  module?: ERPModuleKey | string;
  moduleKey?: ERPModuleKey | string;
  permission?: string;
  permissions?: string[];
}) {
  return (
    <PageGuard
      module={module || moduleKey}
      permission={permission}
      permissions={permissions}
    >
      {children}
    </PageGuard>
  );
}

const ProductsPage = lazy(() => import("./pages/products/ProductsPage"));
const ProductCategoriesPage = lazy(() => import("./pages/products/CategoriesPage"));
const ProductUnitsPage = lazy(() => import("./pages/products/UnitsPage"));
const ProductAttributesPage = lazy(() => import("./pages/products/AttributesPage"));
const ProductPriceListsPage = lazy(() => import("./pages/products/PriceListsPage"));
const ProductLabelsPage = lazy(() => import("./pages/products/LabelsPage"));
const ProductReportsPage = lazy(() => import("./pages/products/ProductReportsPage"));
const ProductSettingsPage = lazy(() => import("./pages/products/ProductSettingsPage"));
const CrmLeadsPage = lazy(() => import("./pages/crm/LeadsPage"));
const InventoryStockPage = lazy(() => import("./pages/inventory/StockPage"));
const InventoryWarehousesPage = lazy(() => import("./pages/inventory/WarehousesPage"));
const InventoryLocationsPage = lazy(() => import("./pages/inventory/LocationsPage"));
const InventoryTransfersPage = lazy(() => import("./pages/inventory/TransfersPage"));
const TransferPrintPage = lazy(() => import("./pages/inventory/TransferPrintPage"));
const InventoryTransitPage = lazy(() => import("./pages/inventory/TransitPage"));
const InventoryForecastPage = lazy(() => import("./pages/inventory/ForecastPage"));
const InventoryBatchesPage = lazy(() => import("./pages/inventory/BatchesPage"));
const InventoryBatchDetailPage = lazy(() => import("./pages/inventory/BatchDetailPage"));
const InventoryStockRequestsPage = lazy(() => import("./pages/inventory/StockRequestsPage"));
const InventoryStockRequestPage = lazy(() => import("./pages/inventory/StockRequestPage"));
const InventoryMovementsPage = lazy(() => import("./pages/inventory/MovementsPage"));
const InventoryStocktakesPage = lazy(() => import("./pages/inventory/StocktakesPage"));
const InventoryLotsPage = lazy(() => import("./pages/inventory/LotsPage"));
const InventoryReplenishmentPage = lazy(() => import("./pages/inventory/ReplenishmentPage"));
const InventoryScrapPage = lazy(() => import("./pages/inventory/ScrapPage"));
const InventoryOverviewPage = lazy(() => import("./pages/inventory/OverviewPage"));
const InventorySettingsPage = lazy(() => import("./pages/inventory/SettingsPage"));
const InventoryReportsPage = lazy(() => import("./pages/inventory/ReportsPage"));
const InventoryPutawayPage = lazy(() => import("./pages/inventory/PutawayPage"));
const InventoryPackagesPage = lazy(() => import("./pages/inventory/PackagesPage"));
const InventoryStockRoutesPage = lazy(() => import("./pages/inventory/StockRoutesPage"));
const InventoryConsignmentPage = lazy(() => import("./pages/inventory/ConsignmentPage"));
const SalesOrdersPage = lazy(() => import("./pages/sales/SalesOrdersPage"));
const SalesOrderPage = lazy(() => import("./pages/sales/SalesOrderPage"));
const SalesOrderPrintPage = lazy(() => import("./pages/sales/SalesOrderPrintPage"));
const SalesReportsPage = lazy(() => import("./pages/sales/SalesReportsPage"));
const SalesCommissionsPage = lazy(() => import("./pages/sales/SalesCommissionsPage"));
const QuotationTemplatesPage = lazy(() => import("./pages/sales/QuotationTemplatesPage"));
const QuotationTemplatePage = lazy(() => import("./pages/sales/QuotationTemplatePage"));
const SalesReturnsPage = lazy(() => import("./pages/sales/SalesReturnsPage"));
const SalesReturnPage = lazy(() => import("./pages/sales/SalesReturnPage"));
const SalesSettingsPage = lazy(() => import("./pages/sales/SalesSettingsPage"));
const SalesTaxRulesPage = lazy(() => import("./pages/sales/SalesTaxRulesPage"));
const SalesCarriersPage = lazy(() => import("./pages/sales/SalesCarriersPage"));
const SalesPhoneOrdersPage = lazy(() => import("./pages/sales/SalesPhoneOrdersPage"));
const SalesExchangeRatesPage = lazy(() => import("./pages/sales/SalesExchangeRatesPage"));
const CustomerPortalPage = lazy(() => import("./pages/sales/CustomerPortalPage"));
const SubscriptionsPage = lazy(() => import("./pages/sales/SubscriptionsPage"));
const SubscriptionPage = lazy(() => import("./pages/sales/SubscriptionPage"));
const PurchaseOrdersPage = lazy(() => import("./pages/purchasing/PurchaseOrdersPage"));
const PurchaseOrderPage = lazy(() => import("./pages/purchasing/PurchaseOrderPage"));
const PurchaseOrderPrintPage = lazy(() => import("./pages/purchasing/PurchaseOrderPrintPage"));
const VendorPricesPage = lazy(() => import("./pages/purchasing/VendorPricesPage"));
const PurchaseSettingsPage = lazy(() => import("./pages/purchasing/PurchaseSettingsPage"));
const ConsignmentToBillPage = lazy(() => import("./pages/purchasing/ConsignmentToBillPage"));
const LandedCostsPage = lazy(() => import("./pages/purchasing/LandedCostsPage"));
const LandedCostPage = lazy(() => import("./pages/purchasing/LandedCostPage"));
const PurchaseRequisitionsPage = lazy(() => import("./pages/purchasing/PurchaseRequisitionsPage"));
const PurchaseRequisitionPage = lazy(() => import("./pages/purchasing/PurchaseRequisitionPage"));
const PurchaseAgreementsPage = lazy(() => import("./pages/purchasing/PurchaseAgreementsPage"));
const PurchaseAgreementPage = lazy(() => import("./pages/purchasing/PurchaseAgreementPage"));
const VendorDirectoryPage = lazy(() => import("./pages/purchasing/VendorDirectoryPage"));
const VendorScorecardPage = lazy(() => import("./pages/purchasing/VendorScorecardPage"));
const PurchasingReportsPage = lazy(() => import("./pages/purchasing/PurchasingReportsPage"));
const PurchaseReturnsPage = lazy(() => import("./pages/purchasing/PurchaseReturnsPage"));
const ReturnTransfersPage = lazy(() => import("./pages/inventory/PurchaseReturnsPage"));
const PurchaseReturnPage = lazy(() => import("./pages/purchasing/PurchaseReturnPage"));
const InvoicesPage = lazy(() => import("./pages/invoicing/InvoicesPage"));
const InvoicePage = lazy(() => import("./pages/invoicing/InvoicePage"));
const AccountingSettingsPage = lazy(() => import("./pages/accounting/AccountingSettingsPage"));
const ChartOfAccountsPage = lazy(() => import("./pages/accounting/ChartOfAccountsPage"));
const JournalsPage = lazy(() => import("./pages/accounting/JournalsPage"));
const JournalEntriesPage = lazy(() => import("./pages/accounting/JournalEntriesPage"));
const JournalEntryPage = lazy(() => import("./pages/accounting/JournalEntryPage"));
const AccountingReportsPage = lazy(() => import("./pages/accounting/AccountingReportsPage"));
const BankReconciliationPage = lazy(() => import("./pages/accounting/BankReconciliationPage"));
const BankStatementPage = lazy(() => import("./pages/accounting/BankStatementPage"));
const FixedAssetsPage = lazy(() => import("./pages/accounting/FixedAssetsPage"));
const TaxDeclarationsPage = lazy(() => import("./pages/accounting/TaxDeclarationsPage"));
const ReceivablesPage = lazy(() => import("./pages/accounting/ReceivablesPage"));
const PartnerStatementPage = lazy(() => import("./pages/accounting/PartnerStatementPage"));
const FixedAssetPage = lazy(() => import("./pages/accounting/FixedAssetPage"));
const VendorBillsPage = lazy(() => import("./pages/invoicing/VendorBillsPage"));
const BillsToPayPage = lazy(() => import("./pages/invoicing/BillsToPayPage"));
const PaymentBatchesPage = lazy(() => import("./pages/invoicing/PaymentBatchesPage"));
const CustomerPaymentsPage = lazy(() => import("./pages/invoicing/CustomerPaymentsPage"));
const PaymentBatchPage = lazy(() => import("./pages/invoicing/PaymentBatchPage"));
const CashTransfersPage = lazy(() => import("./pages/accounting/CashTransfersPage"));
const EInvoicingLogPage = lazy(() => import("./pages/accounting/EInvoicingLogPage"));
const EInvoiceRegisterPage = lazy(() => import("./pages/accounting/EInvoiceRegisterPage"));
const FiscalPeriodsPage = lazy(() => import("./pages/accounting/FiscalPeriodsPage"));
const RecurringEntriesPage = lazy(() => import("./pages/accounting/RecurringEntriesPage"));
const AuditLogPage = lazy(() => import("./pages/accounting/AuditLogPage"));
const PaymentTermsPage = lazy(() => import("./pages/accounting/PaymentTermsPage"));
const FxRevaluationPage = lazy(() => import("./pages/accounting/FxRevaluationPage"));
const AnalyticAccountingPage = lazy(() => import("./pages/accounting/AnalyticAccountingPage"));
const BudgetsPage = lazy(() => import("./pages/accounting/BudgetsPage"));
const IfrsReportingPage = lazy(() => import("./pages/accounting/IfrsReportingPage"));
const OcrScansPage = lazy(() => import("./pages/accounting/OcrScansPage"));
const SubLedgerBridgesPage = lazy(() => import("./pages/accounting/SubLedgerBridgesPage"));
const PublicDocumentPage = lazy(() => import("./pages/public/PublicDocumentPage"));
const PublicWebFormPage = lazy(() => import("./pages/public/PublicWebFormPage"));
const GuestCallPage = lazy(() => import("./pages/public/GuestCallPage"));
const CallHistoryPage = lazy(() => import("./pages/messaging/CallHistoryPage"));
const MeetingsPage = lazy(() => import("./pages/messaging/MeetingsPage"));
const SmsSettingsPage = lazy(() => import("./pages/settings/SmsSettingsPage"));
const CustomerMessagesPage = lazy(() => import("./pages/settings/CustomerMessagesPage"));
const VendorBillPage = lazy(() => import("./pages/invoicing/VendorBillPage"));
const InvoicingSettingsPage = lazy(() => import("./pages/invoicing/InvoicingSettingsPage"));
const InvoicePrintPage = lazy(() => import("./pages/invoicing/InvoicePrintPage"));
const PaymentPrintPage = lazy(() => import("./pages/invoicing/InvoicePrintPage").then((m) => ({ default: m.PaymentPrintPage })));
const EInvoicingSettingsPage = lazy(() => import("./pages/invoicing/EInvoicingSettingsPage"));
const WithholdingCertificatesPage = lazy(() => import("./pages/invoicing/WithholdingCertificatesPage"));
const WithholdingCertificatePage = lazy(() => import("./pages/invoicing/WithholdingCertificatePage"));
const CrmOpportunitiesPage = lazy(() => import("./pages/crm/OpportunitiesPage"));
const CrmActivitiesPage = lazy(() => import("./pages/crm/ActivitiesPage"));
const CrmForecastPage = lazy(() => import("./pages/crm/ForecastPage"));
const CrmSetupPage = lazy(() => import("./pages/crm/CrmSetupPage"));
const CrmTeamsPage = lazy(() => import("./pages/crm/CrmTeamsPage"));
const CrmComplaintsPage = lazy(() => import("./pages/crm/CrmComplaintsPage"));
const CrmDashboardPage = lazy(() => import("./pages/crm/CrmDashboardPage"));
const CrmReportsPage = lazy(() => import("./pages/crm/CrmReportsPage"));
const CrmWebFormsPage = lazy(() => import("./pages/crm/CrmWebFormsPage"));
const CrmCustomersPage = lazy(() => import("./pages/crm/CrmCustomersPage"));
const CrmCustomerDetailPage = lazy(() => import("./pages/crm/CrmCustomerDetailPage"));
const CrmFeedbackPage = lazy(() => import("./pages/crm/CrmFeedbackPage"));
const CrmHealthScoresPage = lazy(() => import("./pages/crm/CrmHealthScoresPage"));
const ContactsPage = lazy(() => import("./pages/contacts/ContactsPage"));
const CustomersPage = lazy(() => import("./pages/contacts/ContactsPage").then((m) => ({ default: m.CustomersPage })));
const ContactCategoriesPage = lazy(() => import("./pages/contacts/ContactCategoriesPage"));
const FleetDashboardPage = lazy(() => import("./pages/fleet/FleetDashboardPage"));
const VehiclesPage = lazy(() => import("./pages/fleet/VehiclesPage"));
const VehiclePage = lazy(() => import("./pages/fleet/VehiclePage"));
const DriversPage = lazy(() => import("./pages/fleet/DriversPage"));
const DriverPage = lazy(() => import("./pages/fleet/DriverPage"));
const GpsDevicesPage = lazy(() => import("./pages/fleet/GpsDevicesPage"));
const LiveMapPage = lazy(() => import("./pages/fleet/LiveMapPage"));
const TripsPage = lazy(() => import("./pages/fleet/TripsPage"));
const FuelPage = lazy(() => import("./pages/fleet/FuelPage"));
const MaintenancePage = lazy(() => import("./pages/fleet/MaintenancePage"));
const AlertsPage = lazy(() => import("./pages/fleet/AlertsPage"));
const GeofencesPage = lazy(() => import("./pages/fleet/GeofencesPage"));
const FleetReportsPage = lazy(() => import("./pages/fleet/FleetReportsPage"));
const FleetSettingsPage = lazy(() => import("./pages/fleet/FleetSettingsPage"));
const RentalBookingsPage = lazy(() => import("./pages/fleet/RentalBookingsPage"));
const RentalBookingPage = lazy(() => import("./pages/fleet/RentalBookingPage"));
const RentalContractsPage = lazy(() => import("./pages/fleet/RentalContractsPage"));
const RentalTimesheetsPage = lazy(() => import("./pages/fleet/RentalTimesheetsPage"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const FormBuilder = lazy(() => import("./pages/FormBuilder"));
const Recruitment = lazy(() => import("./pages/Recruitment"));
const Apply = lazy(() => import("./pages/Apply"));
const OrgChart = lazy(() => import("./pages/hrms/OrgChart"));
const POSTerminal = lazy(() => import("./pages/pos/POSTerminal"));
const POSSessionsPage = lazy(() => import("./pages/pos/POSSessionsPage"));
const POSTransactionsPage = lazy(() => import("./pages/pos/POSTransactionsPage"));
const POSZReportsPage = lazy(() => import("./pages/pos/POSZReportsPage"));
const POSReportsPage = lazy(() => import("./pages/pos/POSReportsPage"));
const POSSettingsPage = lazy(() => import("./pages/pos/POSSettingsPage"));
const ManufacturingOverviewPage = lazy(() => import("./pages/manufacturing/ManufacturingOverviewPage"));
const ManufacturingOrdersPage = lazy(() => import("./pages/manufacturing/ManufacturingOrdersPage"));
const ManufacturingOrderDetailPage = lazy(() => import("./pages/manufacturing/ManufacturingOrderDetailPage"));
const ManufacturingOrderFormPage = lazy(() => import("./pages/manufacturing/ManufacturingOrderFormPage"));
const WorkCentersPage = lazy(() => import("./pages/manufacturing/WorkCentersPage"));
const BomsPage = lazy(() => import("./pages/manufacturing/BomsPage"));
const BomDetailPage = lazy(() => import("./pages/manufacturing/BomDetailPage"));
const BomFormPage = lazy(() => import("./pages/manufacturing/BomFormPage"));
const WorkOrdersPage = lazy(() => import("./pages/manufacturing/WorkOrdersPage"));
const QualityControlPage = lazy(() => import("./pages/manufacturing/QualityControlPage"));
const ManufacturingScrapPage = lazy(() => import("./pages/manufacturing/ScrapPage"));
const ManufacturingUnbuildPage = lazy(() => import("./pages/manufacturing/UnbuildPage"));
const ManufacturingSettingsPage = lazy(() => import("./pages/manufacturing/ManufacturingSettingsPage"));
const ManufacturingReportsPage = lazy(() => import("./pages/manufacturing/ManufacturingReportsPage"));
const SubcontractingPage = lazy(() => import("./pages/manufacturing/SubcontractingPage"));
const NonConformancesPage = lazy(() => import("./pages/manufacturing/NonConformancesPage"));
const CapaPage = lazy(() => import("./pages/manufacturing/CapaPage"));
const QualityAdvancedPage = lazy(() => import("./pages/manufacturing/QualityAdvancedPage"));
const EquipmentPage = lazy(() => import("./pages/manufacturing/EquipmentPage"));
const MaintenanceRequestsPage = lazy(() => import("./pages/manufacturing/MaintenanceRequestsPage"));
const PreventiveSchedulesPage = lazy(() => import("./pages/manufacturing/PreventiveSchedulesPage"));
const OeeDashboardPage = lazy(() => import("./pages/manufacturing/OeeDashboardPage"));
const EcoPage = lazy(() => import("./pages/manufacturing/EcoPage"));
const BomVersionsPage = lazy(() => import("./pages/manufacturing/BomVersionsPage"));
const ProcessRecipesPage = lazy(() => import("./pages/manufacturing/ProcessRecipesPage"));
const ProductionCertificatesPage = lazy(() => import("./pages/manufacturing/ProductionCertificatesPage"));
const LabelTemplatesPage = lazy(() => import("./pages/manufacturing/LabelTemplatesPage"));
const LocalUnitsPage = lazy(() => import("./pages/manufacturing/LocalUnitsPage"));
const LabTestMethodsPage = lazy(() => import("./pages/manufacturing/LabTestMethodsPage"));
const IotDevicesPage = lazy(() => import("./pages/manufacturing/IotDevicesPage"));
const EnergyPage = lazy(() => import("./pages/manufacturing/EnergyPage"));
const CompliancePage = lazy(() => import("./pages/manufacturing/CompliancePage"));
const StandardsPage = lazy(() => import("./pages/manufacturing/StandardsPage"));
const TradePage = lazy(() => import("./pages/manufacturing/TradePage"));
const IndustrialParksPage = lazy(() => import("./pages/manufacturing/IndustrialParksPage"));
const AiManufacturingPage = lazy(() => import("./pages/manufacturing/AiManufacturingPage"));
const ExciseStampsPage = lazy(() => import("./pages/manufacturing/ExciseStampsPage"));
const SectorTemplatesPage = lazy(() => import("./pages/manufacturing/SectorTemplatesPage"));

// Shown only while a page's code is loading for the first time.
function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
    </div>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/setup-account" element={<SetupAccount />} />

      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/apply/:token" element={<Apply />} />
      {/* A customer's document from an email or SMS link: no sign-in, no layout. */}
      <Route path="/d/:tenant/:token" element={<PublicDocumentPage />} />
      {/* CRM web-to-lead form for website visitors (no sign-in; also embedded in an iframe). */}
      <Route path="/form/:tenantSlug/:token" element={<Suspense fallback={<div />}><PublicWebFormPage /></Suspense>} />
      {/* Customer portal: public quote view and acceptance with digital signature. */}
      <Route path="/portal/:tenantSlug/quote/:token" element={<Suspense fallback={<div />}><CustomerPortalPage /></Suspense>} />
      {/* External guest call lobby and WebRTC audio/video join (no account needed). */}
      <Route path="/call/guest/:tenantId/:token" element={<Suspense fallback={<div />}><GuestCallPage /></Suspense>} />

      {/* POS terminal: full screen, outside the ERP layout (no top bar, menus or dock). */}
      <Route path="/pos" element={<ProtectedRoute><ModuleProvider><PermissionRoute module="pos" permission="create_pos_orders"><POSTerminal /></PermissionRoute></ModuleProvider></ProtectedRoute>} />

      {/* Protected routes */}
      <Route
        element={
          <ProtectedRoute>
            <EnterpriseLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Home />} />
        <Route path="/settings/appearance" element={<AppearanceSettings />} />
        <Route path="/settings/organization" element={
          <PermissionRoute permissions={["view_companies", "manage_companies", "view_branches", "manage_branches"]}>
            <OrganizationSettings />
          </PermissionRoute>
        } />
        <Route path="/recruitment" element={
          <PermissionRoute module="recruitment" permissions={["manage_recruitment", "view_hrm_settings"]}>
            <Recruitment />
          </PermissionRoute>
        } />
        <Route path="/hrms/recruitment" element={
          <PermissionRoute module="recruitment" permissions={["manage_recruitment", "view_hrm_settings"]}>
            <Recruitment />
          </PermissionRoute>
        } />
        <Route path="/hrms/recruitment/reports" element={
          <PermissionRoute module="recruitment" permissions={["manage_recruitment", "view_hrm_settings"]}>
            <Recruitment />
          </PermissionRoute>
        } />
        <Route path="/recruitment/jobs/:jobId/leaderboard" element={
          <PermissionRoute module="recruitment" permissions={["manage_recruitment", "view_hrm_settings"]}>
            <Leaderboard />
          </PermissionRoute>
        } />
        <Route path="/recruitment/jobs/:jobId/form-builder" element={
          <PermissionRoute module="recruitment" permissions={["manage_recruitment", "view_hrm_settings"]}>
            <FormBuilder />
          </PermissionRoute>
        } />
        <Route path="/accounts" element={
          <PermissionRoute module="users" permissions={["view_users", "edit_users", "create_users", "delete_users"]}>
            <Accounts />
          </PermissionRoute>
        } />
        <Route path="/employees" element={
          <PermissionRoute module="hrms" permissions={["view_users", "edit_users", "create_users", "delete_users"]}>
            <Accounts mode="employees" />
          </PermissionRoute>
        } />
        <Route path="/employees/:id" element={
          <PermissionRoute module="hrms" permissions={["view_users"]}>
            <EmployeeDetailPage />
          </PermissionRoute>
        } />
        <Route path="/hrms/org-chart" element={
          <PermissionRoute module="hrms" permissions={["view_users"]}>
            <OrgChart />
          </PermissionRoute>
        } />
        <Route path="/org-chart" element={
          <PermissionRoute module="hrms" permissions={["view_users"]}>
            <OrgChart />
          </PermissionRoute>
        } />
        <Route path="/accesscontrol" element={
          <PermissionRoute module="users" permissions={["view_roles", "edit_roles", "create_roles", "delete_roles"]}>
            <AccessControl />
          </PermissionRoute>
        } />
        <Route path="/attendance/view" element={
          <PermissionRoute module="attendance" permissions={["view_attendance"]}>
            <Attendance />
          </PermissionRoute>
        } />
        <Route path="/attendance/my-attendance" element={
          <PermissionRoute module="attendance" permissions={["view_my_attendance", "view_attendance"]}>
            <MySchedule />
          </PermissionRoute>
        } />
        <Route path="/attendance/my-schedule" element={
          <PermissionRoute module="attendance" permissions={["view_my_attendance", "view_attendance"]}>
            <MySchedule />
          </PermissionRoute>
        } />
        <Route path="/attendance/schedule" element={
          <PermissionRoute module="attendance" permissions={["view_my_attendance", "view_attendance"]}>
            <MySchedule />
          </PermissionRoute>
        } />
        <Route path="/attendance/qr-display" element={
          <PermissionRoute module="attendance" permissions={["view_qr_display", "view_attendance"]}>
            <QRDisplay />
          </PermissionRoute>
        } />
        <Route path="/attendance/clock-in" element={
          <PermissionRoute module="attendance" permissions={["clock_in_out", "view_my_attendance"]}>
            <ClockIn />
          </PermissionRoute>
        } />
        <Route path="/attendance/overtime-monitor" element={
          <PermissionRoute module="attendance" permissions={["view_overtime_workers"]}>
            <OvertimeMonitor />
          </PermissionRoute>
        } />
        <Route path="/leave/requests" element={
          <PermissionRoute module="leave" permissions={["view_leave", "approve_leave"]}>
            <LeaveRequests />
          </PermissionRoute>
        } />
        <Route path="/leave/my-requests" element={
          <PermissionRoute module="leave" permissions={["view_my_leave", "request_leave"]}>
            <MyLeaveRequests />
          </PermissionRoute>
        } />
        <Route path="/leave/balances" element={
          <PermissionRoute module="leave" permissions={["manage_leave", "view_leave"]}>
            <LeaveBalances />
          </PermissionRoute>
        } />
        <Route path="/leave/workflow" element={
          <PermissionRoute module="leave" permissions={["manage_leave", "approve_leave"]}>
            <LeaveWorkflowSettings />
          </PermissionRoute>
        } />
        <Route path="/calendar" element={<UnifiedCalendar />} />
        <Route path="/chat/calls" element={<PermissionRoute module="messaging" permission="use_messaging"><CallHistoryPage /></PermissionRoute>} />
        <Route path="/chat/meetings" element={<PermissionRoute module="messaging" permission="use_messaging"><MeetingsPage /></PermissionRoute>} />
        <Route path="/attendance/calendar" element={<Calendar />} />
        <Route path="/hr/scheduling" element={
          <PermissionRoute module="hrms" permissions={["manage_roster", "view_roster", "view_shifts", "manage_shifts", "manage_schedules", "view_wfm_opportunities"]}>
            <SchedulingDashboard />
          </PermissionRoute>
        } />
        <Route path="/scheduling" element={<Navigate to="/hr/scheduling" replace />} />
        <Route path="/scheduling/opportunities" element={
          <PermissionRoute module="hrms" permissions={["view_wfm_opportunities"]}>
            <OpportunitiesHub />
          </PermissionRoute>
        } />
        <Route path="/hr/scheduling/opportunities" element={<Navigate to="/scheduling/opportunities" replace />} />
        <Route path="/devices" element={
          <PermissionRoute module="attendance" permissions={["view_devices", "manage_devices"]}>
            <Devices />
          </PermissionRoute>
        } />
        <Route path="/settings" element={
          <PermissionRoute permissions={["view_general_settings", "edit_general_settings", "view_company_settings", "view_accounts_privacy_settings", "view_notification_preferences"]}>
            <Settings />
          </PermissionRoute>
        } />
        <Route path="/hr/settings" element={
          <PermissionRoute module="hrms" permissions={["view_hrm_settings", "edit_hrm_settings", "view_payroll_settings"]}>
            <HRSettingsPage />
          </PermissionRoute>
        } />
        <Route path="/hrms/settings" element={<Navigate to="/hr/settings" replace />} />
        <Route path="/payroll/dashboard" element={
          <PermissionRoute module="payroll" permissions={["view_payroll_dashboard", "view_payroll"]}>
            <PayrollDashboard />
          </PermissionRoute>
        } />
        <Route path="/payroll/my-payslip" element={
          <PermissionRoute module="payroll" permissions={["view_my_payslip", "view_payroll"]}>
            <MyPayslip />
          </PermissionRoute>
        } />
        <Route path="/payroll/run" element={
          <PermissionRoute module="payroll" permissions={["run_payroll"]}>
            <RunPayroll />
          </PermissionRoute>
        } />
        <Route path="/pms/dashboard" element={
          <PermissionRoute moduleKey="pms" permissions={["view_pms_dashboard", "view_pms"]}>
            <PMSDashboard />
          </PermissionRoute>
        } />
        <Route path="/pms/my-tasks" element={
          <PermissionRoute moduleKey="pms" permissions={["view_my_tasks", "view_pms"]}>
            <PMSMyTasks />
          </PermissionRoute>
        } />
        <Route path="/pms/all-tasks" element={
          <PermissionRoute moduleKey="pms" permissions={["view_all_tasks", "view_pms"]}>
            <PMSAllTasks />
          </PermissionRoute>
        } />
        <Route path="/pms/review-queue" element={
          <PermissionRoute moduleKey="pms" permissions={["review_tasks"]}>
            <ReviewQueue />
          </PermissionRoute>
        } />
        <Route path="/pms/reports" element={
          <PermissionRoute moduleKey="pms" permissions={["view_pms_reports", "view_pms"]}>
            <PMSReports />
          </PermissionRoute>
        } />
        {/* 360 Performance Reviews & Feedback */}
        <Route path="/pms/reviews" element={
          <PermissionRoute moduleKey="pms" permissions={["view_reviews", "view_my_reviews", "view_pms"]}>
            <ReviewsPage />
          </PermissionRoute>
        } />
        <Route path="/hrms/reviews" element={
          <PermissionRoute moduleKey="hrms" permissions={["view_reviews", "view_my_reviews"]}>
            <ReviewsPage />
          </PermissionRoute>
        } />
        <Route path="/reviews" element={<Navigate to="/pms/reviews" replace />} />
        <Route path="/pms/projects" element={
          <PermissionRoute moduleKey="pms" permissions={["view_projects", "view_pms"]}>
            <PMSProjects />
          </PermissionRoute>
        } />
        <Route path="/pms/backlog" element={
          <PermissionRoute moduleKey="pms" permissions={["view_sprints", "view_pms"]}>
            <AgileBacklogPage />
          </PermissionRoute>
        } />
        <Route path="/pms/gantt" element={
          <PermissionRoute moduleKey="pms" permissions={["view_tasks", "view_pms"]}>
            <ProjectGanttPage />
          </PermissionRoute>
        } />
        <Route path="/pms/calendar" element={
          <PermissionRoute moduleKey="pms" permissions={["view_tasks", "view_pms"]}>
            <ProjectCalendarPage />
          </PermissionRoute>
        } />
        <Route path="/pms/team" element={
          <PermissionRoute moduleKey="pms" permissions={["view_pms_team", "view_pms"]}>
            <PMSTeam />
          </PermissionRoute>
        } />
        <Route path="/pms/teams" element={
          <PermissionRoute moduleKey="pms" permissions={["view_teams", "view_pms"]}>
            <PMSTeams />
          </PermissionRoute>
        } />
        <Route path="/pms/teams/:id" element={
          <PermissionRoute moduleKey="pms" permissions={["view_team_dashboard", "view_teams", "view_pms"]}>
            <PMSTeamDashboard />
          </PermissionRoute>
        } />
        <Route path="/pms/settings" element={
          <PermissionRoute moduleKey="pms" permissions={["manage_pms_settings"]}>
            <PMSSettings />
          </PermissionRoute>
        } />
        <Route path="/announcements" element={
          <PermissionRoute moduleKey="hrms" permissions={["view_announcements"]}>
            <Announcements />
          </PermissionRoute>
        } />
        <Route path="/events" element={
          <PermissionRoute moduleKey="hrms" permissions={["view_events"]}>
            <Events />
          </PermissionRoute>
        } />
        <Route path="/system-logs" element={
          <PermissionRoute moduleKey="hrms" permissions={["view_logs"]}>
            <SystemLogs />
          </PermissionRoute>
        } />
        <Route path="/per-diem-claims" element={
          <PermissionRoute module="payroll" permissions={["view_my_payslip", "view_payroll"]}>
            <PerDiemClaims />
          </PermissionRoute>
        } />
        <Route path="/admin/per-diem-claims" element={
          <PermissionRoute module="payroll" permissions={["manage_payroll"]}>
            <AdminPerDiemClaims />
          </PermissionRoute>
        } />
        <Route path="/payroll/loans" element={
          <PermissionRoute module="payroll" permissions={["manage_payroll"]}>
            <LoanManagement />
          </PermissionRoute>
        } />
        <Route path="/payroll/loan-workflow" element={
          <PermissionRoute module="payroll" permissions={["manage_payroll"]}>
            <LoanWorkflowSettings />
          </PermissionRoute>
        } />
        <Route path="/my-loans" element={
          <PermissionRoute module="payroll" permissions={["view_payroll"]}>
            <MyLoans />
          </PermissionRoute>
        } />

        {/* Helper Navigation Redirects */}
        <Route path="/attendance" element={<Navigate to="/attendance/view" replace />} />
        <Route path="/leave" element={<Navigate to="/leave/requests" replace />} />
        <Route path="/loans" element={<Navigate to="/payroll/loans" replace />} />
        <Route path="/audit-logs" element={<PermissionRoute permissions={["view_logs"]}><SystemLogs /></PermissionRoute>} />

        {/* HRMS Reports & People Analytics */}
        <Route path="/hrms/reports" element={
          <PermissionRoute module="hrms" permissions={["view_hrms_reports"]}>
            <HRReportsDashboard />
          </PermissionRoute>
        } />
        <Route path="/reports/hrms" element={<Navigate to="/hrms/reports" replace />} />

        {/* HRMS Document Vault & Dynamic Letters */}
        <Route path="/hrms/documents" element={
          <PermissionRoute module="hrms" permissions={["view_employee_documents", "view_my_documents"]}>
            <HRDocumentsPage />
          </PermissionRoute>
        } />
        <Route path="/documents" element={<Navigate to="/hrms/documents" replace />} />

        {/* HRMS Onboarding & Offboarding */}
        <Route path="/hrms/onboarding" element={
          <PermissionRoute module="hrms" permissions={["view_onboarding", "manage_onboarding"]}>
            <OnboardingPage />
          </PermissionRoute>
        } />
        <Route path="/hrms/onboarding/welcome" element={
          <PermissionRoute module="hrms" permissions={["view_onboarding"]}>
            <WelcomePortalPage />
          </PermissionRoute>
        } />
        <Route path="/onboarding" element={<Navigate to="/hrms/onboarding" replace />} />


        {/* Employee Self-Service (ESS) Portal */}
        <Route path="/self-service" element={
          <PermissionRoute module="hrms" permissions={["view_self_service"]}>
            <SelfServicePage />
          </PermissionRoute>
        } />
        <Route path="/me" element={<Navigate to="/self-service" replace />} />
        <Route path="/portal" element={<Navigate to="/self-service" replace />} />

        {/* HRMS Employee Grievance & Whistleblower System */}
        <Route path="/hrms/grievances" element={
          <PermissionRoute module="hrms" permissions={["view_grievances", "manage_grievances", "file_grievance"]}>
            <GrievancesPage />
          </PermissionRoute>
        } />
        <Route path="/grievances" element={<Navigate to="/hrms/grievances" replace />} />

        {/* HRMS Benefits & Insurance Management */}
        <Route path="/hrms/benefits" element={
          <PermissionRoute module="hrms" permissions={["view_benefit_plans", "view_my_benefits", "manage_benefits"]}>
            <BenefitsPage />
          </PermissionRoute>
        } />
        <Route path="/benefits" element={<Navigate to="/hrms/benefits" replace />} />

        {/* HRMS Training & Learning Management (LMS) */}
        <Route path="/hrms/training" element={
          <PermissionRoute module="hrms" permissions={["view_training_courses", "view_my_training", "manage_training"]}>
            <TrainingPage />
          </PermissionRoute>
        } />
        <Route path="/training" element={<Navigate to="/hrms/training" replace />} />

        {/* HRMS Expense Management */}
        <Route path="/hrms/expenses" element={
          <PermissionRoute module="hrms" permissions={["view_expenses", "view_my_expenses", "submit_expenses"]}>
            <ExpensesPage />
          </PermissionRoute>
        } />
        <Route path="/expenses" element={<Navigate to="/hrms/expenses" replace />} />

        {/* HRMS Asset & Equipment Tracking */}
        <Route path="/hrms/assets" element={
          <PermissionRoute module="hrms" permissions={["view_assets", "view_my_assets"]}>
            <AssetsPage />
          </PermissionRoute>
        } />
        <Route path="/assets" element={<Navigate to="/hrms/assets" replace />} />

        {/* HRMS Pulse Surveys & Engagement */}
        <Route path="/hrms/surveys" element={
          <PermissionRoute module="hrms" permissions={["view_surveys", "participate_survey"]}>
            <SurveysPage />
          </PermissionRoute>
        } />
        <Route path="/surveys" element={<Navigate to="/hrms/surveys" replace />} />

        {/* Bulk Import / Export Engine */}
        <Route path="/settings/import-export" element={
          <PermissionRoute module="hrms" permissions={["view_import_export", "manage_import", "manage_export"]}>
            <ImportExportPage />
          </PermissionRoute>
        } />
        <Route path="/hrms/import-export" element={<Navigate to="/settings/import-export" replace />} />
        <Route path="/import-export" element={<Navigate to="/settings/import-export" replace />} />

        {/* Authority Delegations */}
        <Route path="/delegations" element={
          <ProtectedRoute>
            <DelegationsPage />
          </ProtectedRoute>
        } />

        {/* Notification Preferences & Reports */}
        <Route path="/settings/notifications" element={
          <PermissionRoute module="notifications" permissions={["view_notification_preferences"]}>
            <NotificationPreferencesPage />
          </PermissionRoute>
        } />
        <Route path="/settings/notifications/reports" element={
          <PermissionRoute module="notifications" permissions={["view_notification_reports"]}>
            <NotificationReportsPage />
          </PermissionRoute>
        } />
        <Route path="/notifications/preferences" element={<Navigate to="/settings/notifications" replace />} />
        <Route path="/notifications/reports" element={<Navigate to="/settings/notifications/reports" replace />} />

        {/* Dynamic Approval Workflow Engine */}
        <Route path="/approvals" element={
          <PermissionRoute permissions={["view_approval_requests", "approve_requests"]}>
            <ApprovalsPage />
          </PermissionRoute>
        } />
        <Route path="/settings/approvals" element={
          <PermissionRoute permissions={["manage_approval_rules"]}>
            <ApprovalSettingsPage />
          </PermissionRoute>
        } />

        {/* Webhooks & Developer API Portal */}
        <Route path="/settings/developer-api" element={
          <PermissionRoute permissions={["view_developer_api", "manage_developer_api"]}>
            <DeveloperApiPage />
          </PermissionRoute>
        } />
        <Route path="/developer-api" element={<Navigate to="/settings/developer-api" replace />} />

        {/* Digital Signature & E-Sign Provider Configuration */}
        <Route path="/settings/esign" element={
          <PermissionRoute permissions={["manage_documents", "manage_employee_documents"]}>
            <ESignProviderPage />
          </PermissionRoute>
        } />
        <Route path="/profile" element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        } />

        {/* ERP Modules (Rule 13: Coming Soon with Backdrop Blur Overlay) */}
        <Route path="/products" element={<PermissionRoute module="products" permission="view_products"><ProductsPage /></PermissionRoute>} />
        <Route path="/products/categories" element={<PermissionRoute module="products" permission="view_product_categories"><ProductCategoriesPage /></PermissionRoute>} />
        <Route path="/products/uoms" element={<PermissionRoute module="products" permission="view_uoms"><ProductUnitsPage /></PermissionRoute>} />
        <Route path="/products/attributes" element={<PermissionRoute module="products" permission="view_product_attributes"><ProductAttributesPage /></PermissionRoute>} />
        <Route path="/products/pricelists" element={<PermissionRoute module="products" permission="view_price_lists"><ProductPriceListsPage /></PermissionRoute>} />
        <Route path="/products/labels" element={<PermissionRoute module="products" permission="view_label_templates"><ProductLabelsPage /></PermissionRoute>} />
        <Route path="/products/reports" element={<PermissionRoute module="products" permission="view_product_reports"><ProductReportsPage /></PermissionRoute>} />
        <Route path="/products/settings" element={<PermissionRoute module="products" permission="view_product_settings"><ProductSettingsPage /></PermissionRoute>} />
        <Route path="/contacts" element={<PermissionRoute module="contacts" permission="view_contacts"><ContactsPage /></PermissionRoute>} />
        <Route path="/customers" element={<PermissionRoute module="contacts" permission="view_contacts"><CustomersPage /></PermissionRoute>} />
        <Route path="/vendors" element={<PermissionRoute module="contacts" permission="view_contacts"><ContactsPage role="vendor" /></PermissionRoute>} />
        <Route path="/contacts/categories" element={<PermissionRoute module="contacts" permission="view_contact_categories"><ContactCategoriesPage /></PermissionRoute>} />
        <Route path="/crm" element={<Navigate to="/crm/opportunities" replace />} />
        <Route path="/crm/leads" element={<PermissionRoute module="crm" permission="view_crm_leads"><CrmLeadsPage /></PermissionRoute>} />
        <Route path="/crm/opportunities" element={<PermissionRoute module="crm" permission="view_crm_opportunities"><CrmOpportunitiesPage /></PermissionRoute>} />
        <Route path="/crm/activities" element={<PermissionRoute module="crm" permission="view_crm_activities"><CrmActivitiesPage /></PermissionRoute>} />
        <Route path="/crm/forecast" element={<PermissionRoute module="crm" permission="view_crm_opportunities"><CrmForecastPage /></PermissionRoute>} />
        <Route path="/crm/setup" element={<PermissionRoute module="crm" permission="view_crm_setup"><CrmSetupPage /></PermissionRoute>} />
        <Route path="/crm/teams" element={<PermissionRoute module="crm" permission="view_crm_teams"><CrmTeamsPage /></PermissionRoute>} />
        <Route path="/crm/complaints" element={<PermissionRoute module="crm" permission="view_crm_complaints"><CrmComplaintsPage /></PermissionRoute>} />
        <Route path="/crm/dashboard" element={<PermissionRoute module="crm" permission="view_crm_reports"><CrmDashboardPage /></PermissionRoute>} />
        <Route path="/crm/reports" element={<PermissionRoute module="crm" permission="view_crm_reports"><CrmReportsPage /></PermissionRoute>} />
        <Route path="/crm/customers" element={<PermissionRoute module="crm" permission="view_crm_opportunities"><CrmCustomersPage /></PermissionRoute>} />
        <Route path="/crm/customers/:id" element={<PermissionRoute module="crm" permission="view_crm_opportunities"><CrmCustomerDetailPage /></PermissionRoute>} />
        <Route path="/crm/feedback" element={<PermissionRoute module="crm" permission="view_crm_feedback"><CrmFeedbackPage /></PermissionRoute>} />
        <Route path="/crm/health-scores" element={<PermissionRoute module="crm" permission="view_crm_health_scores"><CrmHealthScoresPage /></PermissionRoute>} />
        <Route path="/crm/web-forms" element={<PermissionRoute module="crm" permission="view_crm_web_forms"><CrmWebFormsPage /></PermissionRoute>} />
        <Route path="/products/*" element={<ComingSoonModulePage moduleKey="products" />} />

        <Route path="/inventory" element={<PermissionRoute module="inventory" permission="view_stock"><InventoryStockPage /></PermissionRoute>} />
        <Route path="/inventory/warehouses" element={<PermissionRoute module="inventory" permission="view_warehouses"><InventoryWarehousesPage /></PermissionRoute>} />
        <Route path="/inventory/locations" element={<PermissionRoute module="inventory" permission="view_inventory_locations"><InventoryLocationsPage /></PermissionRoute>} />
        <Route path="/inventory/transfers/:id/print" element={<PermissionRoute module="inventory" permission="view_transfers"><TransferPrintPage /></PermissionRoute>} />
        <Route path="/inventory/transfers" element={<PermissionRoute module="inventory" permission="view_transfers"><InventoryTransfersPage /></PermissionRoute>} />
        <Route path="/inventory/transit" element={<PermissionRoute module="inventory" permission="view_transfers"><InventoryTransitPage /></PermissionRoute>} />
        <Route path="/inventory/batch-transfers" element={<PermissionRoute module="inventory" permission="view_batch_transfers"><InventoryBatchesPage /></PermissionRoute>} />
        <Route path="/inventory/batch-transfers/:id" element={<PermissionRoute module="inventory" permission="view_batch_transfers"><InventoryBatchDetailPage /></PermissionRoute>} />
        <Route path="/inventory/stock-requests" element={<PermissionRoute module="inventory" permission="view_stock_requests"><InventoryStockRequestsPage /></PermissionRoute>} />
        <Route path="/inventory/stock-requests/:id" element={<PermissionRoute module="inventory" permission="view_stock_requests"><InventoryStockRequestPage /></PermissionRoute>} />
        <Route path="/inventory/forecast/:productId" element={<PermissionRoute module="inventory" permission="view_stock"><InventoryForecastPage /></PermissionRoute>} />
        <Route path="/inventory/movements" element={<PermissionRoute module="inventory" permission="view_stock"><InventoryMovementsPage /></PermissionRoute>} />
        <Route path="/inventory/stocktakes" element={<PermissionRoute module="inventory" permission="view_stocktakes"><InventoryStocktakesPage /></PermissionRoute>} />
        <Route path="/inventory/batches" element={<PermissionRoute module="inventory" permission="view_inventory_lots"><InventoryLotsPage /></PermissionRoute>} />
        <Route path="/inventory/replenishment" element={<PermissionRoute module="inventory" permission="view_reorder_rules"><InventoryReplenishmentPage /></PermissionRoute>} />
        <Route path="/inventory/scrap" element={<PermissionRoute module="inventory" permission="view_scrap"><InventoryScrapPage /></PermissionRoute>} />
        <Route path="/inventory/overview" element={<PermissionRoute module="inventory" permission="view_stock"><InventoryOverviewPage /></PermissionRoute>} />
        <Route path="/inventory/settings" element={<PermissionRoute module="inventory" permission="view_inventory_settings"><InventorySettingsPage /></PermissionRoute>} />
        <Route path="/inventory/packages" element={<PermissionRoute module="inventory" permission="view_packages"><InventoryPackagesPage /></PermissionRoute>} />
        <Route path="/inventory/putaway" element={<PermissionRoute module="inventory" permission="view_putaway_rules"><InventoryPutawayPage /></PermissionRoute>} />
        <Route path="/inventory/stock-routes" element={<PermissionRoute module="inventory" permission="view_stock_routes"><InventoryStockRoutesPage /></PermissionRoute>} />
        <Route path="/inventory/consignment" element={<PermissionRoute module="inventory" permission="view_consignment_stock"><InventoryConsignmentPage /></PermissionRoute>} />
        <Route path="/inventory/reports" element={<PermissionRoute module="inventory" permission="view_inventory_reports"><InventoryReportsPage /></PermissionRoute>} />
        <Route path="/inventory/valuation" element={<PermissionRoute module="inventory" permission="view_inventory_reports"><InventoryReportsPage initialTab="valuation" /></PermissionRoute>} />
        <Route path="/inventory/*" element={<ComingSoonModulePage moduleKey="inventory" />} />

        {/* Purchasing (featureslist §3): requests for quotation, purchase orders, vendor prices. */}
        <Route path="/purchasing" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrdersPage kind="rfqs" /></PermissionRoute>} />
        <Route path="/purchasing/rfqs" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrdersPage kind="rfqs" /></PermissionRoute>} />
        <Route path="/purchasing/to-approve" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrdersPage kind="to_approve" /></PermissionRoute>} />
        <Route path="/purchasing/orders" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrdersPage kind="orders" /></PermissionRoute>} />
        <Route path="/purchasing/to-receive" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrdersPage kind="to_receive" /></PermissionRoute>} />
        <Route path="/purchasing/orders/new" element={<PermissionRoute module="purchasing" permission="create_purchase_orders"><PurchaseOrderPage /></PermissionRoute>} />
        <Route path="/purchasing/orders/:id/print" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrderPrintPage /></PermissionRoute>} />
        <Route path="/purchasing/orders/:id" element={<PermissionRoute module="purchasing" permission="view_purchase_orders"><PurchaseOrderPage /></PermissionRoute>} />
        <Route path="/purchasing/consignment-to-bill" element={<PermissionRoute module="purchasing" permission="view_consignment_stock"><ConsignmentToBillPage /></PermissionRoute>} />
        <Route path="/purchasing/landed-costs" element={<PermissionRoute module="purchasing" permission="view_landed_costs"><LandedCostsPage /></PermissionRoute>} />
        <Route path="/purchasing/landed-costs/new" element={<PermissionRoute module="purchasing" permission="create_landed_costs"><LandedCostPage /></PermissionRoute>} />
        <Route path="/purchasing/landed-costs/:id" element={<PermissionRoute module="purchasing" permission="view_landed_costs"><LandedCostPage /></PermissionRoute>} />
        <Route path="/purchasing/requisitions" element={<PermissionRoute module="purchasing" permission="view_purchase_requisitions"><PurchaseRequisitionsPage /></PermissionRoute>} />
        <Route path="/purchasing/requisitions/new" element={<PermissionRoute module="purchasing" permission="create_purchase_requisitions"><PurchaseRequisitionPage /></PermissionRoute>} />
        <Route path="/purchasing/requisitions/:id" element={<PermissionRoute module="purchasing" permission="view_purchase_requisitions"><PurchaseRequisitionPage /></PermissionRoute>} />
        <Route path="/purchasing/agreements" element={<PermissionRoute module="purchasing" permission="view_purchase_agreements"><PurchaseAgreementsPage /></PermissionRoute>} />
        <Route path="/purchasing/agreements/new" element={<PermissionRoute module="purchasing" permission="create_purchase_agreements"><PurchaseAgreementPage /></PermissionRoute>} />
        <Route path="/purchasing/agreements/:id" element={<PermissionRoute module="purchasing" permission="view_purchase_agreements"><PurchaseAgreementPage /></PermissionRoute>} />
        <Route path="/purchasing/vendors" element={<PermissionRoute module="purchasing" permission="view_vendor_scorecards"><VendorDirectoryPage /></PermissionRoute>} />
        <Route path="/purchasing/vendors/:id" element={<PermissionRoute module="purchasing" permission="view_vendor_scorecards"><VendorScorecardPage /></PermissionRoute>} />
        <Route path="/purchasing/reports" element={<PermissionRoute module="purchasing" permission="view_purchase_reports"><PurchasingReportsPage /></PermissionRoute>} />
        <Route path="/purchasing/returns" element={<PermissionRoute module="purchasing" permission="view_purchase_returns"><PurchaseReturnsPage /></PermissionRoute>} />
        <Route path="/purchasing/return-transfers" element={<PermissionRoute module="purchasing" permission="view_purchase_returns"><ReturnTransfersPage /></PermissionRoute>} />
        <Route path="/purchasing/returns/new" element={<PermissionRoute module="purchasing" permission="create_purchase_returns"><PurchaseReturnPage /></PermissionRoute>} />
        <Route path="/purchasing/returns/:id" element={<PermissionRoute module="purchasing" permission="view_purchase_returns"><PurchaseReturnPage /></PermissionRoute>} />
        <Route path="/purchasing/vendor-prices" element={<PermissionRoute module="purchasing" permission="view_vendor_prices"><VendorPricesPage /></PermissionRoute>} />
        <Route path="/purchasing/settings" element={<PermissionRoute module="purchasing" permission="view_purchase_settings"><PurchaseSettingsPage /></PermissionRoute>} />
        <Route path="/purchasing/*" element={<ComingSoonModulePage moduleKey="purchasing" />} />

        <Route path="/sales" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrdersPage kind="quotations" /></PermissionRoute>} />
        <Route path="/sales/quotations" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrdersPage kind="quotations" /></PermissionRoute>} />
        <Route path="/sales/orders" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrdersPage kind="orders" /></PermissionRoute>} />
        <Route path="/sales/to-invoice" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrdersPage kind="to_invoice" /></PermissionRoute>} />
        <Route path="/sales/orders/new" element={<PermissionRoute module="sales" permission="create_sales_orders"><SalesOrderPage /></PermissionRoute>} />
        <Route path="/sales/orders/:id/print" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrderPrintPage /></PermissionRoute>} />
        <Route path="/sales/orders/:id" element={<PermissionRoute module="sales" permission="view_sales_orders"><SalesOrderPage /></PermissionRoute>} />
        <Route path="/sales/subscriptions" element={<PermissionRoute module="sales" permission="view_subscriptions"><SubscriptionsPage /></PermissionRoute>} />
        <Route path="/sales/subscriptions/new" element={<PermissionRoute module="sales" permission="edit_subscriptions"><SubscriptionPage /></PermissionRoute>} />
        <Route path="/sales/subscriptions/:id" element={<PermissionRoute module="sales" permission="view_subscriptions"><SubscriptionPage /></PermissionRoute>} />
        <Route path="/sales/reports" element={<PermissionRoute module="sales" permission="view_sales_reports"><SalesReportsPage /></PermissionRoute>} />
        <Route path="/sales/templates" element={<PermissionRoute module="sales" permission="view_sales_orders"><QuotationTemplatesPage /></PermissionRoute>} />
        <Route path="/sales/templates/:id" element={<PermissionRoute module="sales" permission="view_sales_orders"><QuotationTemplatePage /></PermissionRoute>} />
        <Route path="/sales/commissions" element={<PermissionRoute module="sales" permission="view_commissions"><SalesCommissionsPage /></PermissionRoute>} />
        <Route path="/sales/returns" element={<PermissionRoute module="sales" permission="view_returns"><SalesReturnsPage /></PermissionRoute>} />
        <Route path="/sales/returns/:id" element={<PermissionRoute module="sales" permission="view_returns"><SalesReturnPage /></PermissionRoute>} />
        <Route path="/sales/settings" element={<PermissionRoute module="sales" permission="view_sales_settings"><SalesSettingsPage /></PermissionRoute>} />
        <Route path="/sales/tax-rules" element={<PermissionRoute module="sales" permission="view_tax_rules"><SalesTaxRulesPage /></PermissionRoute>} />
        <Route path="/sales/carriers" element={<PermissionRoute module="sales" permission="view_sales_carriers"><SalesCarriersPage /></PermissionRoute>} />
        <Route path="/sales/phone-orders" element={<PermissionRoute module="sales" permission="view_phone_orders"><SalesPhoneOrdersPage /></PermissionRoute>} />
        <Route path="/sales/exchange-rates" element={<PermissionRoute module="sales" permission="view_exchange_rates"><SalesExchangeRatesPage /></PermissionRoute>} />
        <Route path="/sales/invoices" element={<Navigate to="/invoicing/invoices" replace />} />
        <Route path="/sales/*" element={<ComingSoonModulePage moduleKey="sales" />} />
        {/* Invoicing (featureslist §4 and §39): Sales builds on it. */}
        <Route path="/invoicing" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicesPage tab="to_pay" /></PermissionRoute>} />
        <Route path="/invoicing/invoices" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicesPage tab="to_pay" /></PermissionRoute>} />
        <Route path="/invoicing/credit-notes" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicesPage tab="credit_notes" /></PermissionRoute>} />
        <Route path="/invoicing/debit-notes" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicesPage tab="debit_notes" /></PermissionRoute>} />
        <Route path="/invoicing/invoices/new" element={<PermissionRoute module="invoicing" permission="create_invoices"><InvoicePage /></PermissionRoute>} />
        <Route path="/invoicing/invoices/:id" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicePage /></PermissionRoute>} />
        <Route path="/invoicing/bills" element={<PermissionRoute module="invoicing" permission="view_vendor_bills"><VendorBillsPage /></PermissionRoute>} />
        <Route path="/invoicing/bills-to-pay" element={<PermissionRoute module="invoicing" permission="view_vendor_bills"><BillsToPayPage /></PermissionRoute>} />
        <Route path="/invoicing/payment-batches" element={<PermissionRoute module="invoicing" permission="view_vendor_bills"><PaymentBatchesPage /></PermissionRoute>} />
        <Route path="/invoicing/payment-batches/:id" element={<PermissionRoute module="invoicing" permission="view_vendor_bills"><PaymentBatchPage /></PermissionRoute>} />
        <Route path="/invoicing/bills/new" element={<PermissionRoute module="invoicing" permission="create_vendor_bills"><VendorBillPage /></PermissionRoute>} />
        <Route path="/invoicing/bills/:id" element={<PermissionRoute module="invoicing" permission="view_vendor_bills"><VendorBillPage /></PermissionRoute>} />
        <Route path="/invoicing/settings" element={<PermissionRoute module="invoicing" permission="view_invoicing_settings"><InvoicingSettingsPage /></PermissionRoute>} />
        <Route path="/invoicing/invoices/:id/print" element={<PermissionRoute module="invoicing" permission="view_invoices"><InvoicePrintPage /></PermissionRoute>} />
        <Route path="/invoicing/payments" element={<PermissionRoute module="invoicing" permission="view_invoices"><CustomerPaymentsPage /></PermissionRoute>} />
        <Route path="/invoicing/payments/:id/print" element={<PermissionRoute module="invoicing" permission="view_invoices"><PaymentPrintPage /></PermissionRoute>} />
        <Route path="/invoicing/withholding-certificates" element={<PermissionRoute module="invoicing" permission="view_withholding_certificates"><WithholdingCertificatesPage /></PermissionRoute>} />
        <Route path="/invoicing/withholding-certificates/new" element={<PermissionRoute module="invoicing" permission="create_withholding_certificates"><WithholdingCertificatePage /></PermissionRoute>} />
        <Route path="/invoicing/withholding-certificates/:id" element={<PermissionRoute module="invoicing" permission="view_withholding_certificates"><WithholdingCertificatePage /></PermissionRoute>} />
        <Route path="/settings/e-invoicing" element={<PermissionRoute module="einvoicing" permission="view_einvoicing"><EInvoicingSettingsPage /></PermissionRoute>} />
        <Route path="/settings/sms" element={<PermissionRoute permission="view_general_settings"><SmsSettingsPage /></PermissionRoute>} />
        <Route path="/settings/customer-messages" element={<PermissionRoute module="invoicing" permission="view_invoicing_settings"><CustomerMessagesPage /></PermissionRoute>} />

        {/* Fleet Management (featureslist section 36): vehicles, drivers, GPS, trips, fuel, maintenance, rentals. */}
        <Route path="/fleet" element={<PermissionRoute module="fleet" permission="view_fleet_dashboard"><FleetDashboardPage /></PermissionRoute>} />
        <Route path="/fleet/vehicles" element={<PermissionRoute module="fleet" permission="view_vehicles"><VehiclesPage /></PermissionRoute>} />
        <Route path="/fleet/vehicles/new" element={<PermissionRoute module="fleet" permission="create_vehicles"><VehiclePage /></PermissionRoute>} />
        <Route path="/fleet/vehicles/:id" element={<PermissionRoute module="fleet" permission="view_vehicles"><VehiclePage /></PermissionRoute>} />
        <Route path="/fleet/drivers" element={<PermissionRoute module="fleet" permission="view_drivers"><DriversPage /></PermissionRoute>} />
        <Route path="/fleet/drivers/:id" element={<PermissionRoute module="fleet" permission="view_drivers"><DriverPage /></PermissionRoute>} />
        <Route path="/fleet/devices" element={<PermissionRoute module="fleet" permission="view_gps_devices"><GpsDevicesPage /></PermissionRoute>} />
        <Route path="/fleet/map" element={<PermissionRoute module="fleet" permission="view_live_map"><LiveMapPage /></PermissionRoute>} />
        <Route path="/fleet/trips" element={<PermissionRoute module="fleet" permission="view_trips"><TripsPage /></PermissionRoute>} />
        <Route path="/fleet/fuel" element={<PermissionRoute module="fleet" permission="view_fuel_logs"><FuelPage /></PermissionRoute>} />
        <Route path="/fleet/maintenance" element={<PermissionRoute module="fleet" permission="view_maintenance"><MaintenancePage /></PermissionRoute>} />
        <Route path="/fleet/alerts" element={<PermissionRoute module="fleet" permission="view_fleet_alerts"><AlertsPage /></PermissionRoute>} />
        <Route path="/fleet/geofences" element={<PermissionRoute module="fleet" permission="view_geofences"><GeofencesPage /></PermissionRoute>} />
        <Route path="/fleet/reports" element={<PermissionRoute module="fleet" permission="view_fleet_reports"><FleetReportsPage /></PermissionRoute>} />
        <Route path="/fleet/settings" element={<PermissionRoute module="fleet" permission="view_fleet_settings"><FleetSettingsPage /></PermissionRoute>} />
        <Route path="/fleet/rentals" element={<PermissionRoute module="fleet" permission="view_rentals"><RentalBookingsPage /></PermissionRoute>} />
        <Route path="/fleet/rentals/new" element={<PermissionRoute module="fleet" permission="create_rentals"><RentalBookingPage /></PermissionRoute>} />
        <Route path="/fleet/rentals/contracts" element={<PermissionRoute module="fleet" permission="view_rental_contracts"><RentalContractsPage /></PermissionRoute>} />
        <Route path="/fleet/rentals/timesheets" element={<PermissionRoute module="fleet" permission="view_rental_timesheets"><RentalTimesheetsPage /></PermissionRoute>} />
        <Route path="/fleet/rentals/:id" element={<PermissionRoute module="fleet" permission="view_rentals"><RentalBookingPage /></PermissionRoute>} />
        <Route path="/fleet/*" element={<ComingSoonModulePage moduleKey="fleet" />} />

        <Route path="/voip/calls" element={<PermissionRoute module="voip" permission="view_calls"><VoipCallsPage /></PermissionRoute>} />
        <Route path="/voip/contact-center" element={<PermissionRoute module="voip" permission="view_contact_center"><VoipContactCenterPage /></PermissionRoute>} />
        <Route path="/voip/reports" element={<PermissionRoute module="voip" permission="view_voip_reports"><VoipReportsPage /></PermissionRoute>} />
        <Route path="/voip/settings" element={<PermissionRoute module="voip" permission="view_voip_settings"><VoipSettingsPage /></PermissionRoute>} />
        <Route path="/voip/*" element={<PermissionRoute module="voip" permission="view_calls"><VoipCallsPage /></PermissionRoute>} />
        {/* Manufacturing (MRP): BoMs, production orders, shop floor, quality, scrap, unbuild. */}
        <Route path="/manufacturing" element={<PermissionRoute module="manufacturing" permission="view_manufacturing_orders"><ManufacturingOverviewPage /></PermissionRoute>} />
        <Route path="/manufacturing/orders" element={<PermissionRoute module="manufacturing" permission="view_manufacturing_orders"><ManufacturingOrdersPage /></PermissionRoute>} />
        <Route path="/manufacturing/orders/new" element={<PermissionRoute module="manufacturing" permission="create_manufacturing_orders"><ManufacturingOrderFormPage /></PermissionRoute>} />
        <Route path="/manufacturing/orders/:id/edit" element={<PermissionRoute module="manufacturing" permission="edit_manufacturing_orders"><ManufacturingOrderFormPage /></PermissionRoute>} />
        <Route path="/manufacturing/orders/:id" element={<PermissionRoute module="manufacturing" permission="view_manufacturing_orders"><ManufacturingOrderDetailPage /></PermissionRoute>} />
        <Route path="/manufacturing/work-centers" element={<PermissionRoute module="manufacturing" permission="view_work_centers"><WorkCentersPage /></PermissionRoute>} />
        <Route path="/manufacturing/boms" element={<PermissionRoute module="manufacturing" permission="view_boms"><BomsPage /></PermissionRoute>} />
        <Route path="/manufacturing/boms/new" element={<PermissionRoute module="manufacturing" permission="create_boms"><BomFormPage /></PermissionRoute>} />
        <Route path="/manufacturing/boms/:id/edit" element={<PermissionRoute module="manufacturing" permission="edit_boms"><BomFormPage /></PermissionRoute>} />
        <Route path="/manufacturing/boms/:id" element={<PermissionRoute module="manufacturing" permission="view_boms"><BomDetailPage /></PermissionRoute>} />
        <Route path="/manufacturing/work-orders" element={<PermissionRoute module="manufacturing" permission="view_work_orders"><WorkOrdersPage /></PermissionRoute>} />
        <Route path="/manufacturing/quality" element={<PermissionRoute module="manufacturing" permission="view_quality_checks"><QualityControlPage /></PermissionRoute>} />
        <Route path="/manufacturing/quality/control-points" element={<PermissionRoute module="manufacturing" permission="view_quality_control_points"><QualityControlPage /></PermissionRoute>} />
        <Route path="/manufacturing/scrap" element={<PermissionRoute module="manufacturing" permission="view_scrap_orders"><ManufacturingScrapPage /></PermissionRoute>} />
        <Route path="/manufacturing/unbuild" element={<PermissionRoute module="manufacturing" permission="view_unbuild_orders"><ManufacturingUnbuildPage /></PermissionRoute>} />
        <Route path="/manufacturing/settings" element={<PermissionRoute module="manufacturing" permission="view_manufacturing_settings"><ManufacturingSettingsPage /></PermissionRoute>} />
        <Route path="/manufacturing/reports" element={<PermissionRoute module="manufacturing" permission="view_manufacturing_reports"><ManufacturingReportsPage /></PermissionRoute>} />
        <Route path="/manufacturing/subcontracting" element={<PermissionRoute module="manufacturing" permission="view_subcontracting_orders"><SubcontractingPage /></PermissionRoute>} />
        <Route path="/manufacturing/quality-advanced" element={<PermissionRoute module="manufacturing" permission="view_non_conformances"><QualityAdvancedPage /></PermissionRoute>} />
        <Route path="/manufacturing/quality-advanced/non-conformances" element={<PermissionRoute module="manufacturing" permission="view_non_conformances"><NonConformancesPage /></PermissionRoute>} />
        <Route path="/manufacturing/quality-advanced/capa" element={<PermissionRoute module="manufacturing" permission="view_capa"><CapaPage /></PermissionRoute>} />
        <Route path="/manufacturing/equipment" element={<PermissionRoute module="manufacturing" permission="view_equipment"><EquipmentPage /></PermissionRoute>} />
        <Route path="/manufacturing/maintenance" element={<PermissionRoute module="manufacturing" permission="view_maintenance_requests"><MaintenanceRequestsPage /></PermissionRoute>} />
        <Route path="/manufacturing/preventive-schedules" element={<PermissionRoute module="manufacturing" permission="view_preventive_schedules"><PreventiveSchedulesPage /></PermissionRoute>} />
        <Route path="/manufacturing/oee" element={<PermissionRoute module="manufacturing" permission="view_oee_snapshots"><OeeDashboardPage /></PermissionRoute>} />
        <Route path="/manufacturing/ecos" element={<PermissionRoute module="manufacturing" permission="view_ecos"><EcoPage /></PermissionRoute>} />
        <Route path="/manufacturing/bom-versions" element={<PermissionRoute module="manufacturing" permission="view_bom_versions"><BomVersionsPage /></PermissionRoute>} />
        <Route path="/manufacturing/process-recipes" element={<PermissionRoute module="manufacturing" permission="view_process_recipes"><ProcessRecipesPage /></PermissionRoute>} />
        <Route path="/manufacturing/certificates" element={<PermissionRoute module="manufacturing" permission="view_production_certificates"><ProductionCertificatesPage /></PermissionRoute>} />
        <Route path="/manufacturing/label-templates" element={<PermissionRoute module="manufacturing" permission="view_label_templates"><LabelTemplatesPage /></PermissionRoute>} />
        <Route path="/manufacturing/local-units" element={<PermissionRoute module="manufacturing" permission="view_local_units"><LocalUnitsPage /></PermissionRoute>} />
        <Route path="/manufacturing/lab" element={<PermissionRoute module="manufacturing" permission="view_lab_test_methods"><LabTestMethodsPage /></PermissionRoute>} />
        <Route path="/manufacturing/iot" element={<PermissionRoute module="manufacturing" permission="view_iot_devices"><IotDevicesPage /></PermissionRoute>} />
        <Route path="/manufacturing/energy" element={<PermissionRoute module="manufacturing" permission="view_energy_meters"><EnergyPage /></PermissionRoute>} />
        <Route path="/manufacturing/compliance" element={<PermissionRoute module="manufacturing" permission="view_batch_records"><CompliancePage /></PermissionRoute>} />
        <Route path="/manufacturing/standards" element={<PermissionRoute module="manufacturing" permission="view_product_standards"><StandardsPage /></PermissionRoute>} />
        <Route path="/manufacturing/trade" element={<PermissionRoute module="manufacturing" permission="view_lc_allocations"><TradePage /></PermissionRoute>} />
        <Route path="/manufacturing/parks" element={<PermissionRoute module="manufacturing" permission="view_park_registrations"><IndustrialParksPage /></PermissionRoute>} />
        <Route path="/manufacturing/ai" element={<PermissionRoute module="manufacturing" permission="view_ai_planning"><AiManufacturingPage /></PermissionRoute>} />
        <Route path="/manufacturing/excise-stamps" element={<PermissionRoute module="manufacturing" permission="view_excise_stamps"><ExciseStampsPage /></PermissionRoute>} />
        <Route path="/manufacturing/sector-templates" element={<PermissionRoute module="manufacturing" permission="view_sector_templates"><SectorTemplatesPage /></PermissionRoute>} />
        <Route path="/manufacturing/*" element={<ComingSoonModulePage moduleKey="manufacturing" />} />

        <Route path="/pos/sessions" element={<PermissionRoute module="pos" permission="view_pos_sessions"><POSSessionsPage /></PermissionRoute>} />
        <Route path="/pos/transactions" element={<PermissionRoute module="pos" permission="view_pos_orders"><POSTransactionsPage /></PermissionRoute>} />
        <Route path="/pos/z-reports" element={<PermissionRoute module="pos" permission="view_pos_reports"><POSZReportsPage /></PermissionRoute>} />
        <Route path="/pos/reports" element={<PermissionRoute module="pos" permission="view_pos_reports"><POSReportsPage /></PermissionRoute>} />
        <Route path="/pos/settings" element={<PermissionRoute module="pos" permission="view_pos_settings"><POSSettingsPage /></PermissionRoute>} />

        <Route path="/accounting" element={<PermissionRoute module="accounting" permission="view_accounting"><JournalEntriesPage /></PermissionRoute>} />
        <Route path="/accounting/settings" element={<PermissionRoute module="accounting" permission="view_accounting"><AccountingSettingsPage /></PermissionRoute>} />
        <Route path="/accounting/accounts" element={<PermissionRoute module="accounting" permission="view_accounting"><ChartOfAccountsPage /></PermissionRoute>} />
        <Route path="/accounting/journals" element={<PermissionRoute module="accounting" permission="view_accounting"><JournalsPage /></PermissionRoute>} />
        <Route path="/accounting/entries" element={<PermissionRoute module="accounting" permission="view_accounting"><JournalEntriesPage /></PermissionRoute>} />
        <Route path="/accounting/entries/new" element={<PermissionRoute module="accounting" permission="create_journal_entries"><JournalEntryPage /></PermissionRoute>} />
        <Route path="/accounting/entries/:id" element={<PermissionRoute module="accounting" permission="view_accounting"><JournalEntryPage /></PermissionRoute>} />
        <Route path="/accounting/reports" element={<PermissionRoute module="accounting" permission="view_accounting_reports"><AccountingReportsPage /></PermissionRoute>} />
        <Route path="/accounting/bank" element={<PermissionRoute module="accounting" permission="view_accounting"><BankReconciliationPage /></PermissionRoute>} />
        <Route path="/accounting/bank/statements/:id" element={<PermissionRoute module="accounting" permission="view_accounting"><BankStatementPage /></PermissionRoute>} />
        <Route path="/accounting/tax-declarations" element={<PermissionRoute module="accounting" permission="view_accounting_reports"><TaxDeclarationsPage /></PermissionRoute>} />
        <Route path="/accounting/receivables" element={<PermissionRoute module="accounting" permission="view_accounting_reports"><ReceivablesPage /></PermissionRoute>} />
        <Route path="/accounting/cash" element={<PermissionRoute module="accounting" permission="view_accounting"><CashTransfersPage /></PermissionRoute>} />
        <Route path="/accounting/e-invoicing-log" element={<PermissionRoute module="einvoicing" permission="view_einvoicing_audit"><EInvoicingLogPage /></PermissionRoute>} />
        <Route path="/accounting/e-invoice-register" element={<PermissionRoute module="einvoicing" permission="view_einvoice_reports"><EInvoiceRegisterPage /></PermissionRoute>} />
        <Route path="/accounting/statements/:partnerId" element={<PermissionRoute module="accounting" permission="view_accounting_reports"><PartnerStatementPage /></PermissionRoute>} />
        <Route path="/accounting/assets" element={<PermissionRoute module="accounting" permission="view_accounting"><FixedAssetsPage /></PermissionRoute>} />
        <Route path="/accounting/assets/:id" element={<PermissionRoute module="accounting" permission="view_accounting"><FixedAssetPage /></PermissionRoute>} />
        <Route path="/accounting/fiscal-periods" element={<PermissionRoute module="accounting" permission="view_accounting"><FiscalPeriodsPage /></PermissionRoute>} />
        <Route path="/accounting/recurring" element={<PermissionRoute module="accounting" permission="manage_recurring_entries"><RecurringEntriesPage /></PermissionRoute>} />
        <Route path="/accounting/audit-log" element={<PermissionRoute module="accounting" permission="view_accounting_audit_log"><AuditLogPage /></PermissionRoute>} />
        <Route path="/accounting/payment-terms" element={<PermissionRoute module="accounting" permission="manage_payment_terms"><PaymentTermsPage /></PermissionRoute>} />
        <Route path="/accounting/fx-revaluation" element={<PermissionRoute module="accounting" permission="run_fx_revaluation"><FxRevaluationPage /></PermissionRoute>} />
        <Route path="/accounting/analytics" element={<PermissionRoute module="accounting" permission="manage_analytic_accounting"><AnalyticAccountingPage /></PermissionRoute>} />
        <Route path="/accounting/budgets" element={<PermissionRoute module="accounting" permission="manage_accounting_budgets"><BudgetsPage /></PermissionRoute>} />
        <Route path="/accounting/sub-ledger-bridges" element={<PermissionRoute module="accounting" permission="manage_payroll_bridge"><SubLedgerBridgesPage /></PermissionRoute>} />
        <Route path="/accounting/ifrs" element={<PermissionRoute module="accounting" permission="view_accounting_reports"><IfrsReportingPage /></PermissionRoute>} />
        <Route path="/accounting/ocr" element={<PermissionRoute module="accounting" permission="view_ocr_scans"><OcrScansPage /></PermissionRoute>} />
        <Route path="/accounting/*" element={<ComingSoonModulePage moduleKey="accounting" />} />

        <Route path="/ai/settings" element={
          <PermissionRoute module="ai" permissions={["view_ai_settings"]}>
            <AiSettingsPage />
          </PermissionRoute>
        } />
        <Route path="/ai" element={<ComingSoonModulePage moduleKey="ai" />} />
        <Route path="/ai/documents" element={<ComingSoonModulePage moduleKey="ai" />} />
        <Route path="/ai/knowledge" element={<ComingSoonModulePage moduleKey="ai" />} />
        <Route path="/ai/actions" element={<ComingSoonModulePage moduleKey="ai" />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </Suspense>
  );
}

export default AppRoutes;
