import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppLayout } from './layouts/AppLayout';
import { PERMISSIONS } from './constants/permissions';

import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryOverviewPage } from './pages/InventoryOverviewPage';
import { MedicineListPage } from './pages/MedicineListPage';
import { MedicineFormPage } from './pages/MedicineFormPage';
import { MedicineDetailsPage } from './pages/MedicineDetailsPage';
import { BatchDetailsPage } from './pages/BatchDetailsPage';
import { StockManagementPage } from './pages/StockManagementPage';
import { StockTransactionsPage } from './pages/StockTransactionsPage';
import { SpreadsheetImportPage } from './pages/SpreadsheetImportPage';
import { PdfImportPage } from './pages/PdfImportPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { SupplierDetailsPage } from './pages/SupplierDetailsPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { CreatePurchasePage } from './pages/CreatePurchasePage';
import { BillingPosPage } from './pages/BillingPosPage';
import { InvoiceDetailsPage } from './pages/InvoiceDetailsPage';
import { SalesHistoryPage } from './pages/SalesHistoryPage';
import { SalesReturnsPage } from './pages/SalesReturnsPage';
import { ExpiryManagementPage } from './pages/ExpiryManagementPage';
import { LowStockPage } from './pages/LowStockPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { InventoryReportsPage } from './pages/InventoryReportsPage';
import { SalesReportsPage } from './pages/SalesReportsPage';
import { UsersPage } from './pages/UsersPage';
import { RolesPermissionsPage } from './pages/RolesPermissionsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<DashboardPage />} />

                  <Route
                    path="/inventory"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.INVENTORY_READ}>
                        <InventoryOverviewPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/medicines"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.MEDICINE_READ}>
                        <MedicineListPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/medicines/new"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.MEDICINE_WRITE}>
                        <MedicineFormPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/medicines/:id/edit"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.MEDICINE_WRITE}>
                        <MedicineFormPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/medicines/:id"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.MEDICINE_READ}>
                        <MedicineDetailsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/batches/:id"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.BATCH_READ}>
                        <BatchDetailsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/stock"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.INVENTORY_READ}>
                        <StockManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/stock/transactions"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.STOCK_LEDGER_READ}>
                        <StockTransactionsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/imports/spreadsheet"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.IMPORT_READ}>
                        <SpreadsheetImportPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/imports/pdf"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.IMPORT_READ}>
                        <PdfImportPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/suppliers"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.SUPPLIER_READ}>
                        <SuppliersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/suppliers/:id"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.SUPPLIER_READ}>
                        <SupplierDetailsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/purchases"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.PURCHASE_READ}>
                        <PurchasesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/purchases/new"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.PURCHASE_WRITE}>
                        <CreatePurchasePage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/billing"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.BILLING_CREATE}>
                        <BillingPosPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/billing/invoices/:id"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.BILLING_READ}>
                        <InvoiceDetailsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sales"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.BILLING_READ}>
                        <SalesHistoryPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/returns"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.RETURN_READ}>
                        <SalesReturnsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/expiry"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.BATCH_READ}>
                        <ExpiryManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/low-stock"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.INVENTORY_READ}>
                        <LowStockPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.NOTIFICATION_READ}>
                        <NotificationsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/reports/inventory"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.REPORT_READ}>
                        <InventoryReportsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/reports/sales"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.REPORT_READ}>
                        <SalesReportsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/users"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.USER_READ}>
                        <UsersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/roles"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.ROLE_MANAGE}>
                        <RolesPermissionsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.SETTINGS_MANAGE}>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/audit-logs"
                    element={
                      <ProtectedRoute permission={PERMISSIONS.AUDIT_READ}>
                        <AuditLogsPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
