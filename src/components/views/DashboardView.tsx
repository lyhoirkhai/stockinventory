import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Database, ShieldAlert } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { t } from '../../lib/i18n';
import { seedSampleData } from '../../lib/seed';
import {
  formatCurrency,
  formatDate,
  getDaysUntil,
  getStatusLabel,
  getStatusTone,
  isItemLowStock,
} from '../../lib/utils';
import type { AppRoute } from '../../types';
import { BTN_PRIMARY } from '../ui/Modal';

export function DashboardView({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const {
    lang,
    inventory,
    transactions,
    requests,
    systemSettings,
    getMasterName,
    isAdmin,
    loadingData,
    refreshAll,
    notify,
  } = useApp();

  const [seeding, setSeeding] = useState(false);

  const activeInventory = useMemo(() => inventory.filter((i) => !i.archived), [inventory]);

  const totalUnits = useMemo(
    () =>
      activeInventory.reduce((sum, item) => {
        if (item.itemType === 'license') return sum + (item.totalSeats ?? 0);
        return sum + (item.quantity || 0);
      }, 0),
    [activeInventory]
  );

  const totalValuation = useMemo(
    () =>
      activeInventory.reduce((sum, item) => {
        const qty = item.itemType === 'license' ? item.totalSeats ?? 0 : item.quantity;
        return sum + qty * (item.unitCost || 0);
      }, 0),
    [activeInventory]
  );

  const lowStockItems = useMemo(
    () => activeInventory.filter((item) => isItemLowStock(item)),
    [activeInventory]
  );

  const warrantyDays = systemSettings.warrantyAlertDays ?? 60;

  const warrantyAlerts = useMemo(
    () =>
      activeInventory
        .filter((item) => {
          const days = getDaysUntil(item.warrantyExpiry);
          return days !== null && days <= warrantyDays;
        })
        .sort((a, b) => (getDaysUntil(a.warrantyExpiry) ?? 9999) - (getDaysUntil(b.warrantyExpiry) ?? 9999)),
    [activeInventory, warrantyDays]
  );

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const categoryChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of activeInventory) {
      const cat = item.categoryId ? getMasterName(item.categoryId) : item.itemType;
      const qty = item.itemType === 'license' ? item.totalSeats ?? 0 : item.quantity;
      map.set(cat, (map.get(cat) || 0) + qty);
    }
    return Array.from(map.entries()).map(([name, qty]) => ({ name, qty })).slice(0, 6);
  }, [activeInventory, getMasterName]);

  const txSummaryData = useMemo(() => {
    const labels: Record<string, string> = {
      stock_in: 'Stock In',
      stock_out: 'Out / Assign',
      return: 'Return',
      transfer: 'Transfer',
      repair: 'Repair',
      disposal: 'Disposal',
    };
    const counts = new Map<string, number>();
    for (const key of Object.keys(labels)) counts.set(key, 0);
    for (const tx of transactions) {
      if (tx.status === 'cancelled') continue;
      counts.set(tx.type, (counts.get(tx.type) || 0) + tx.quantity);
    }
    return Object.entries(labels).map(([k, label]) => ({ name: label, qty: counts.get(k) || 0 }));
  }, [transactions]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedSampleData();
      if (res.alreadySeeded) {
        notify(
          lang === 'km' ? 'ទិន្នន័យគំរូត្រូវបានបញ្ចូលរួចហើយ។' : 'Sample data has already been loaded.',
          'info'
        );
      } else {
        notify(
          lang === 'km'
            ? `បានបញ្ចូលទិន្នន័យគំរូ ${res.count} កំណត់ត្រាជោគជ័យ។`
            : `Loaded ${res.count} sample IT stock records.`,
          'success'
        );
        await refreshAll();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (loadingData && inventory.length === 0) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Empty state prompt for fresh workspace (admin-triggered sample seed) */}
      {activeInventory.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'km' ? 'សូមស្វាគមន៍មកកាន់ប្រព័ន្ធគ្រប់គ្រងស្តុក IT' : 'Welcome to your IT Stock workspace'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {lang === 'km'
                ? 'ប្រព័ន្ធមិនទាន់មានទិន្នន័យនៅឡើយទេ។ អ្នកអាចចាប់ផ្ដើមបញ្ចូលទិន្នន័យគំរូ ឬបង្កើតឧបករណ៍ថ្មីដោយផ្ទាល់។'
                : 'Your database is ready. Load a realistic starter dataset or start adding assets directly.'}
            </p>
          </div>
          {isAdmin && (
            <button type="button" onClick={handleSeed} disabled={seeding} className={BTN_PRIMARY}>
              <Database className="w-4 h-4" />
              <span>{seeding ? t(lang, 'loading') : t(lang, 'loadSampleData')}</span>
            </button>
          )}
        </div>
      )}

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">{t(lang, 'totalStock')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold text-slate-900 font-mono tabular-nums">
              {totalUnits.toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {activeInventory.length} SKUs
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
            {t(lang, 'totalValue')}: <span className="font-medium text-slate-800">{formatCurrency(totalValuation)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory_accessories')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'lowStock')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className={`text-3xl font-semibold font-mono tabular-nums ${lowStockItems.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
              {lowStockItems.length}
            </span>
            <span className="text-xs text-amber-700 font-medium">
              {lowStockItems.length > 0 ? t(lang, 'stLowStock') : t(lang, 'stAvailable')}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>{lang === 'km' ? 'ធាតុក្រោមកម្រិតអប្បបរមា' : 'Items at or below minimum'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory_assets')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'warrantyExpiring')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className={`text-3xl font-semibold font-mono tabular-nums ${warrantyAlerts.length > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
              {warrantyAlerts.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">≤ {warrantyDays}d</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>{lang === 'km' ? 'ត្រូវពិនិត្យបន្តកិច្ចសន្យា' : 'Assets & licenses due soon'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('requests')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'pendingRequests')}</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold text-slate-900 font-mono tabular-nums">
              {pendingRequests.length}
            </span>
            <span className="text-xs text-slate-500">
              {requests.length} {lang === 'km' ? 'សរុប' : 'total'}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>{lang === 'km' ? 'បើកទំព័រអនុម័ត' : 'Open approval queue'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </button>
      </section>

      {/* Analytics Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'stockByCategory')}</h3>
            <span className="text-xs text-slate-400 tabular-nums">{totalUnits} units</span>
          </div>
          <div className="h-60">
            {categoryChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                {t(lang, 'noData')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: '#F1F5F9' }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="qty" fill="#0F172A" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'txTrend')}</h3>
            <span className="text-xs text-slate-400 tabular-nums">{transactions.length} records</span>
          </div>
          <div className="h-60">
            {transactions.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                {t(lang, 'noData')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={txSummaryData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: '#F1F5F9' }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="qty" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Low Stock & Warranty Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'lowStockAlertsList')}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tx_stock_in')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {t(lang, 'navStockIn')}
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              {lang === 'km' ? 'មិនមានស្តុកជិតអស់ទេ។' : 'All stock levels are healthy.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">{t(lang, 'assetTag')}</th>
                    <th className="py-2.5 px-3">{lang === 'km' ? 'ឈ្មោះ' : 'Item'}</th>
                    <th className="py-2.5 px-5 text-right">{t(lang, 'quantity')} / Min</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lowStockItems.slice(0, 6).map((item) => {
                    const current =
                      item.itemType === 'license'
                        ? (item.totalSeats ?? 0) - (item.usedSeats ?? 0)
                        : item.quantity;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-5 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {item.assetTag}
                        </td>
                        <td className="py-2.5 px-3 text-slate-900 font-medium truncate max-w-[200px]">
                          {item.name}
                          <div className="text-[11px] font-normal text-slate-500">
                            {getMasterName(item.branchId)}
                          </div>
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-amber-700">{current}</span>
                          <span className="text-slate-400"> / {item.minStock}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-700" />
              <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'warrantyAlertsList')}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory_assets')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {t(lang, 'viewAll')}
            </button>
          </div>
          {warrantyAlerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              {lang === 'km' ? 'មិនមាន Warranty ជិតផុតកំណត់ទេ។' : 'No warranties expiring soon.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">{t(lang, 'assetTag')}</th>
                    <th className="py-2.5 px-3">{lang === 'km' ? 'ឈ្មោះ' : 'Item'}</th>
                    <th className="py-2.5 px-5 text-right">{t(lang, 'warrantyExpiry')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {warrantyAlerts.slice(0, 6).map((item) => {
                    const days = getDaysUntil(item.warrantyExpiry) ?? 0;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-5 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {item.assetTag}
                        </td>
                        <td className="py-2.5 px-3 text-slate-900 font-medium truncate max-w-[200px]">
                          {item.name}
                          <div className="text-[11px] font-normal text-slate-500">
                            {getMasterName(item.vendorId)}
                          </div>
                        </td>
                        <td className="py-2.5 px-5 text-right text-xs tabular-nums whitespace-nowrap">
                          <div className="font-mono text-slate-700">{item.warrantyExpiry}</div>
                          <div className={days < 0 ? 'text-rose-700 font-medium' : 'text-amber-700'}>
                            {days < 0 ? t(lang, 'expired') : `${days} ${t(lang, 'daysLeft')}`}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'recentTransactions')}</h3>
          <button
            type="button"
            onClick={() => onNavigate('tx_stock_in')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>
        {transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">{t(lang, 'noData')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Code</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">{lang === 'km' ? 'ឧបករណ៍' : 'Item'}</th>
                  <th className="py-2.5 px-3 text-right">{t(lang, 'quantity')}</th>
                  <th className="py-2.5 px-3">{t(lang, 'status')}</th>
                  <th className="py-2.5 px-5 text-right">{t(lang, 'date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.slice(0, 8).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {tx.txCode}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 capitalize whitespace-nowrap">
                      {tx.type.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-3 text-slate-900 font-medium truncate max-w-[240px]">
                      {tx.itemName}
                      <span className="ml-2 text-xs font-mono font-normal text-slate-400">
                        {tx.assetTag}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      {tx.quantity}
                    </td>
                    <td className={`py-2.5 px-3 text-xs font-medium whitespace-nowrap ${getStatusTone(tx.status)}`}>
                      {getStatusLabel(lang, tx.status)}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDate(tx.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
