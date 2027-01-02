import "./App.css";
import AppRoutes from "./AppRoutes";
import { Toaster } from "@/components/ui/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { ThemeApplicator } from "@/components/ThemeApplicator";
import { ErrorBoundary } from "@/components/platform/ErrorBoundary";
import { RecordDrawerProvider } from "@/components/platform/RecordDrawer";
// Record types any page can create/open in place (featureslist §29)
import "@/components/products/registerProductEntities";
import "@/components/crm/registerCrmEntities";
import "@/components/contacts/registerContactEntities";
import "@/components/inventory/registerInventoryEntities";
import "@/components/sales/registerSalesEntities";
// Modules plug into the modules they build on (rule 30)
import "@/components/inventory/registerInventorySlots";
import "@/components/sale-stock/registerSaleStockSlots";
import "@/components/purchasing/registerPurchasingEntities";
import "@/components/purchase-stock/registerPurchaseStockSlots";
import "@/components/purchase-invoicing/registerPurchaseInvoicingSlots";
import "@/components/sale-invoicing/registerSaleInvoicingSlots";
import "@/components/invoicing-account/registerInvoicingAccountSlots";
import "@/components/crm-sales/registerCrmSalesSlots";
import "@/components/voip/registerVoipEntities";
import "@/components/voip/registerVoipSlots";
import "@/components/messaging/registerMessagingSlots";
import { VoipSoftphoneDock } from "@/components/voip/VoipSoftphoneDock";

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeApplicator />
      <ErrorBoundary scope="app">
        <RecordDrawerProvider>
          <AppRoutes />
          <VoipSoftphoneDock />
        </RecordDrawerProvider>
      </ErrorBoundary>
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}

export default App;
