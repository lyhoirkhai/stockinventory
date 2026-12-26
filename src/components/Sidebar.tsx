import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Box,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileDown,
  FileText,
  GitBranch,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  RotateCcw,
  Settings,
  Shield,
  SlidersHorizontal,
  ArrowDownToLine,
  ArrowUpFromLine,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { DEFAULT_AVATAR_URL } from '../lib/firebase';
import { t, type TranslationKey } from '../lib/i18n';
import type { AppRoute, Language, UserProfile } from '../types';

interface SidebarProps {
  lang: Language;
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: UserProfile;
  isAdmin: boolean;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingCount: number;
}

interface NavLeaf {
  route: AppRoute;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Sidebar({
  lang,
  route,
  onNavigate,
  user,
  isAdmin,
  onSignOut,
  mobileOpen,
  onCloseMobile,
  pendingCount,
}: SidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    inventory: true,
    transactions: true,
    admin: true,
  });

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const inventoryItems: NavLeaf[] = [
    { route: 'inventory_assets', labelKey: 'navAssets', icon: Box },
    { route: 'inventory_accessories', labelKey: 'navAccessories', icon: Package },
    { route: 'inventory_licenses', labelKey: 'navLicenses', icon: KeyRound },
  ];

  const txItems: NavLeaf[] = [
    { route: 'tx_stock_in', labelKey: 'navStockIn', icon: ArrowDownToLine },
    { route: 'tx_stock_out', labelKey: 'navStockOut', icon: ArrowUpFromLine },
    { route: 'tx_return', labelKey: 'navReturn', icon: RotateCcw },
    { route: 'tx_transfer', labelKey: 'navTransfer', icon: ArrowLeftRight },
    { route: 'tx_repair_disposal', labelKey: 'navRepairDisposal', icon: Wrench },
  ];

  const adminItems: NavLeaf[] = [
    { route: 'admin_users', labelKey: 'navAdminUsers', icon: Users },
    { route: 'admin_roles', labelKey: 'navAdminRoles', icon: Shield },
    { route: 'admin_inventory', labelKey: 'navAdminInventory', icon: Box },
    { route: 'admin_transactions', labelKey: 'navAdminTransactions', icon: Activity },
    { route: 'admin_master_data', labelKey: 'navAdminMasterData', icon: Database },
    { route: 'admin_workflow', labelKey: 'navAdminWorkflow', icon: GitBranch },
    { route: 'admin_settings', labelKey: 'navAdminSettings', icon: Settings },
    { route: 'admin_import_export', labelKey: 'navAdminImportExport', icon: FileDown },
    { route: 'admin_audit_log', labelKey: 'navAdminAuditLog', icon: History },
  ];

  const renderLink = (item: NavLeaf, nested = false) => {
    const active = route === item.route;
    const Icon = item.icon;
    return (
      <button
        key={item.route}
        type="button"
        onClick={() => {
          onNavigate(item.route);
          onCloseMobile();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-colors text-left ${
          nested ? 'pl-8' : ''
        } ${
          active
            ? 'bg-slate-900 text-white font-medium'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
        <span className="truncate flex-1">{t(lang, item.labelKey)}</span>
        {item.badge !== undefined && item.badge > 0 && (
          <span
            className={`text-[11px] font-mono tabular-nums px-1.5 ${
              active ? 'text-slate-200' : 'text-amber-700 font-semibold'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const renderGroup = (key: string, labelKey: TranslationKey, items: NavLeaf[]) => {
    const expanded = openGroups[key];
    return (
      <div className="pt-2">
        <button
          type="button"
          onClick={() => toggleGroup(key)}
          className="w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
        >
          <span className="truncate">{t(lang, labelKey)}</span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>
        {expanded && <div className="mt-0.5 space-y-0.5">{items.map((item) => renderLink(item, true))}</div>}
      </div>
    );
  };

  const content = (
    <div className="h-full flex flex-col bg-white border-r border-slate-200 w-[264px]">
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </div>
          <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
            {t(lang, 'appName')}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {renderLink({ route: 'dashboard', labelKey: 'navDashboard', icon: LayoutDashboard })}

        {renderGroup('inventory', 'navInventory', inventoryItems)}
        {renderGroup('transactions', 'navTransactions', txItems)}

        <div className="pt-2 space-y-0.5">
          {renderLink({
            route: 'requests',
            labelKey: 'navRequests',
            icon: FileText,
            badge: pendingCount,
          })}
          {renderLink({ route: 'stock_count', labelKey: 'navStockCount', icon: ClipboardCheck })}
          {renderLink({ route: 'reports', labelKey: 'navReports', icon: BarChart3 })}
        </div>

        {isAdmin && (
          <div className="pt-3 mt-3 border-t border-slate-200">
            {renderGroup('admin', 'navAdmin', adminItems)}
          </div>
        )}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <img
            src={DEFAULT_AVATAR_URL}
            alt={user.displayName}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 truncate">{user.displayName}</div>
            <div className="text-[11px] text-slate-500 truncate capitalize">
              {user.role} · {user.status}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title={t(lang, 'signOut')}
            aria-label={t(lang, 'signOut')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0 no-print">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
