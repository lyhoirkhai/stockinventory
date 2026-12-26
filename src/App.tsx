import React, { useState } from 'react';
import { Menu, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/views/DashboardView';
import { InventoryView } from './components/views/InventoryView';
import { TransactionsView } from './components/views/TransactionsView';
import { RequestsView } from './components/views/RequestsView';
import { StockCountView } from './components/views/StockCountView';
import { ReportsView } from './components/views/ReportsView';
import { AdminUsersView } from './components/admin/AdminUsersView';
import { AdminRolesView } from './components/admin/AdminRolesView';
import { AdminTransactionsView } from './components/admin/AdminTransactionsView';
import { AdminMasterDataView } from './components/admin/AdminMasterDataView';
import { AdminWorkflowView } from './components/admin/AdminWorkflowView';
import { AdminSettingsView } from './components/admin/AdminSettingsView';
import { AdminImportExportView } from './components/admin/AdminImportExportView';
import { AdminAuditLogView } from './components/admin/AdminAuditLogView';
import { t, type TranslationKey } from './lib/i18n';
import type { AppRoute } from './types';

const ROUTE_TITLES: Record<AppRoute, { group?: TranslationKey; title: TranslationKey }> = {
  dashboard: { title: 'navDashboard' },
  inventory_assets: { group: 'navInventory', title: 'navAssets' },
  inventory_accessories: { group: 'navInventory', title: 'navAccessories' },
  inventory_licenses: { group: 'navInventory', title: 'navLicenses' },
  tx_stock_in: { group: 'navTransactions', title: 'navStockIn' },
  tx_stock_out: { group: 'navTransactions', title: 'navStockOut' },
  tx_return: { group: 'navTransactions', title: 'navReturn' },
  tx_transfer: { group: 'navTransactions', title: 'navTransfer' },
  tx_repair_disposal: { group: 'navTransactions', title: 'navRepairDisposal' },
  requests: { title: 'navRequests' },
  stock_count: { title: 'navStockCount' },
  reports: { title: 'navReports' },
  admin_users: { group: 'navAdmin', title: 'navAdminUsers' },
  admin_roles: { group: 'navAdmin', title: 'navAdminRoles' },
  admin_inventory: { group: 'navAdmin', title: 'navAdminInventory' },
  admin_transactions: { group: 'navAdmin', title: 'navAdminTransactions' },
  admin_master_data: { group: 'navAdmin', title: 'navAdminMasterData' },
  admin_workflow: { group: 'navAdmin', title: 'navAdminWorkflow' },
  admin_settings: { group: 'navAdmin', title: 'navAdminSettings' },
  admin_import_export: { group: 'navAdmin', title: 'navAdminImportExport' },
  admin_audit_log: { group: 'navAdmin', title: 'navAdminAuditLog' },
};

function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-xs font-medium shadow-md ${
            toast.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : toast.tone === 'info'
              ? 'bg-white border-slate-300 text-slate-800'
              : 'bg-slate-900 border-slate-900 text-white'
          }`}
        >
          <span className="leading-relaxed">{toast.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss"
            className="opacity-70 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function WorkspaceShell() {
  const {
    authReady,
    firebaseUser,
    profile,
    isAdmin,
    isDisabled,
    lang,
    setLang,
    signIn,
    logOut,
    authError,
    refreshAll,
    loadingData,
    requests,
  } = useApp();

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-sm text-slate-500">{t(lang, 'loading')}</div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginView lang={lang} onToggleLang={setLang} onSignIn={signIn} error={authError} />;
  }

  if (isDisabled) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <ShieldAlert className="w-8 h-8 text-rose-700 mx-auto" />
          <h1 className="mt-4 text-lg font-semibold text-slate-900">{t(lang, 'accountDisabledTitle')}</h1>
          <p className="mt-2 text-sm text-slate-600">{t(lang, 'accountDisabledDesc')}</p>
          <button
            type="button"
            onClick={logOut}
            className="mt-6 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
          >
            {t(lang, 'signOut')}
          </button>
        </div>
      </div>
    );
  }

  const isAdminRoute = route.startsWith('admin_');
  const meta = ROUTE_TITLES[route];
  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const renderMain = () => {
    if (isAdminRoute && !isAdmin) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <ShieldAlert className="w-7 h-7 text-rose-700 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">{t(lang, 'adminOnlyBadge')}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {lang === 'km'
              ? 'អ្នកមិនមានសិទ្ធិចូលប្រើផ្ទាំងគ្រប់គ្រង Admin ទេ។'
              : 'Administrator privileges are required to view this module.'}
          </p>
        </div>
      );
    }

    switch (route) {
      case 'dashboard':
        return <DashboardView onNavigate={setRoute} />;
      case 'inventory_assets':
        return <InventoryView mode="asset" />;
      case 'inventory_accessories':
        return <InventoryView mode="accessory" />;
      case 'inventory_licenses':
        return <InventoryView mode="license" />;
      case 'tx_stock_in':
        return <TransactionsView mode="stock_in" />;
      case 'tx_stock_out':
        return <TransactionsView mode="stock_out" />;
      case 'tx_return':
        return <TransactionsView mode="return" />;
      case 'tx_transfer':
        return <TransactionsView mode="transfer" />;
      case 'tx_repair_disposal':
        return <TransactionsView mode="repair_disposal" />;
      case 'requests':
        return <RequestsView />;
      case 'stock_count':
        return <StockCountView />;
      case 'reports':
        return <ReportsView />;
      case 'admin_users':
        return <AdminUsersView />;
      case 'admin_roles':
        return <AdminRolesView />;
      case 'admin_inventory':
        return <InventoryView mode="all_admin" />;
      case 'admin_transactions':
        return <AdminTransactionsView />;
      case 'admin_master_data':
        return <AdminMasterDataView />;
      case 'admin_workflow':
        return <AdminWorkflowView />;
      case 'admin_settings':
        return <AdminSettingsView />;
      case 'admin_import_export':
        return <AdminImportExportView />;
      case 'admin_audit_log':
        return <AdminAuditLogView />;
      default:
        return <DashboardView onNavigate={setRoute} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F9]">
      <Sidebar
        lang={lang}
        route={route}
        onNavigate={setRoute}
        user={profile}
        isAdmin={isAdmin}
        onSignOut={logOut}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        pendingCount={pendingCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="h-14 sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              {meta.group && (
                <>
                  <span className="text-slate-400 whitespace-nowrap hidden sm:inline">
                    {t(lang, meta.group)}
                  </span>
                  <span className="text-slate-300 hidden sm:inline">/</span>
                </>
              )}
              <h1 className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {t(lang, meta.title)}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loadingData}
              title="Refresh"
              aria-label="Refresh data"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>

            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLang('km')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === 'km' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ខ្មែរ
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderMain()}
        </main>
      </div>

      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
