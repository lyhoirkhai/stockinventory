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
import { Download, Printer } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { t } from '../../lib/i18n';
import {
  downloadCsv,
  formatCurrency,
  formatDate,
  getDaysUntil,
  getStatusLabel,
  getStatusTone,
  isItemLowStock,
} from '../../lib/utils';
import { BTN_PRIMARY, BTN_SECONDARY } from '../ui/Modal';

type ReportTab = 'summary' | 'low_stock' | 'warranty' | 'transactions' | 'branch';

export function ReportsView() {
  const { lang, inventory, transactions, systemSettings, getMasterName } = useApp();
  const [tab, setTab] = useState<ReportTab>('summary');

  const activeInv = useMemo(() => inventory.filter((i) => !i.archived), [inventory]);
  const lowStockList = useMemo(() => activeInv.filter((i) => isItemLowStock(i)), [activeInv]);
  const warrantyDays = systemSettings.warrantyAlertDays ?? 60;
  const warrantyList = useMemo(
    () =>
      activeInv
        .filter((i) => {
          const d = getDaysUntil(i.warrantyExpiry);
          return d !== null && d <= warrantyDays;
        })
        .sort((a, b) => (getDaysUntil(a.warrantyExpiry) ?? 9999) - (getDaysUntil(b.warrantyExpiry) ?? 9999)),
    [activeInv, warrantyDays]
  );

  const branchSummary = useMemo(() => {
    const map = new Map<string, { branch: string; items: number; units: number; value: number }>();
    for (const item of activeInv) {
      const key = item.branchId || 'unassigned';
      const label = item.branchId ? getMasterName(item.branchId) : 'Unassigned';
      const prev = map.get(key) || { branch: label, items: 0, units: 0, value: 0 };
      const units = item.itemType === 'license' ? item.totalSeats ?? 0 : item.quantity;
      prev.items += 1;
      prev.units += units;
      prev.value += units * (item.unitCost || 0);
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [activeInv, getMasterName]);

  const handleExport = () => {
    if (tab === 'transactions') {
      downloadCsv(
        'report-transactions.csv',
        ['Code', 'Type', 'Item', 'Asset Tag', 'Qty', 'Status', 'Date'],
        transactions.map((tx) => [
          tx.txCode, tx.type, tx.itemName, tx.assetTag, tx.quantity, tx.status, formatDate(tx.createdAt),
        ])
      );
      return;
    }
    if (tab === 'branch') {
      downloadCsv(
        'report-branch-valuation.csv',
        ['Branch', 'SKUs', 'Units', 'Total Value USD'],
        branchSummary.map((b) => [b.branch, b.items, b.units, b.value.toFixed(2)])
      );
      return;
    }
    const source = tab === 'low_stock' ? lowStockList : tab === 'warranty' ? warrantyList : activeInv;
    downloadCsv(
      `report-${tab}.csv`,
      ['Asset Tag', 'Type', 'Name', 'Branch', 'Qty', 'Min Stock', 'Unit Cost', 'Warranty', 'Status'],
      source.map((i) => [
        i.assetTag, i.itemType, i.name, getMasterName(i.branchId), i.quantity, i.minStock, i.unitCost ?? 0, i.warrantyExpiry || '', i.status,
      ])
    );
  };

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'summary', label: lang === 'km' ? 'សង្ខេបស្តុក' : 'Inventory Summary' },
    { id: 'low_stock', label: t(lang, 'lowStock') },
    { id: 'warranty', label: t(lang, 'warrantyExpiring') },
    { id: 'transactions', label: t(lang, 'navTransactions') },
    { id: 'branch', label: lang === 'km' ? 'តម្លៃតាមសាខា' : 'Branch Valuation' },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === tb.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => window.print()} className={BTN_SECONDARY}>
            <Printer className="w-4 h-4" />
            <span>{t(lang, 'printReport')}</span>
          </button>
          <button type="button" onClick={handleExport} className={BTN_PRIMARY}>
            <Download className="w-4 h-4" />
            <span>{t(lang, 'exportCsv')}</span>
          </button>
        </div>
      </div>

      {tab === 'branch' && branchSummary.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            {lang === 'km' ? 'តម្លៃស្តុកតាមសាខា (USD)' : 'Inventory Valuation by Branch (USD)'}
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchSummary} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="branch" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val) => formatCurrency(Number(val))} />
                <Bar dataKey="value" fill="#0F172A" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'branch' ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">{t(lang, 'branch')}</th>
                  <th className="py-3 px-4 text-right">SKUs</th>
                  <th className="py-3 px-4 text-right">Units / Seats</th>
                  <th className="py-3 px-4 text-right">{t(lang, 'totalValue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchSummary.map((b) => (
                  <tr key={b.branch}>
                    <td className="py-3 px-4 font-medium text-slate-900">{b.branch}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.items}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.units}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                      {formatCurrency(b.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === 'transactions' ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Item</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'quantity')}</th>
                  <th className="py-3 px-3">{t(lang, 'status')}</th>
                  <th className="py-3 px-4 text-right">{t(lang, 'date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{tx.txCode}</td>
                    <td className="py-2.5 px-3 text-xs capitalize text-slate-700">{tx.type.replace('_', ' ')}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{tx.itemName}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{tx.quantity}</td>
                    <td className={`py-2.5 px-3 text-xs font-medium ${getStatusTone(tx.status)}`}>
                      {getStatusLabel(lang, tx.status)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">
                      {formatDate(tx.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">{t(lang, 'assetTag')}</th>
                  <th className="py-3 px-3">Item</th>
                  <th className="py-3 px-3">{t(lang, 'branch')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'quantity')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'unitCost')}</th>
                  <th className="py-3 px-3">{t(lang, 'warrantyExpiry')}</th>
                  <th className="py-3 px-4">{t(lang, 'status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(tab === 'low_stock' ? lowStockList : tab === 'warranty' ? warrantyList : activeInv).map((i) => (
                  <tr key={i.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{i.assetTag}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{i.name}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{getMasterName(i.branchId)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      {i.itemType === 'license' ? `${i.usedSeats ?? 0}/${i.totalSeats ?? 0}` : i.quantity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      {formatCurrency(i.unitCost)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600">
                      {i.warrantyExpiry || '—'}
                    </td>
                    <td className={`py-2.5 px-4 text-xs font-medium ${getStatusTone(i.status)}`}>
                      {getStatusLabel(lang, i.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
