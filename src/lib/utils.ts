import type { InventoryItem, ItemStatus, Language } from '../types';
import { t } from './i18n';

export function formatCurrency(value?: number): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(value?: unknown): string {
  if (!value) return '—';
  let d: Date | null = null;
  if (typeof value === 'string') {
    d = new Date(value);
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    d = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    d = value;
  }
  if (!d || Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value?: unknown): string {
  if (!value) return '—';
  let d: Date | null = null;
  if (typeof value === 'string') {
    d = new Date(value);
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    d = (value as { toDate: () => Date }).toDate();
  }
  if (!d || Number.isNaN(d.getTime())) return '—';
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)}`;
}

export function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function isItemLowStock(item: InventoryItem): boolean {
  if (item.archived || item.status === 'disposed') return false;
  if (item.itemType === 'license') {
    const remaining = (item.totalSeats ?? 0) - (item.usedSeats ?? 0);
    return remaining <= item.minStock;
  }
  return item.quantity <= item.minStock;
}

export function getStatusLabel(lang: Language, status: string): string {
  switch (status) {
    case 'available': return t(lang, 'stAvailable');
    case 'assigned': return t(lang, 'stAssigned');
    case 'low_stock': return t(lang, 'stLowStock');
    case 'repair': return t(lang, 'stRepair');
    case 'disposed': return t(lang, 'stDisposed');
    case 'archived': return t(lang, 'stArchived');
    case 'active': return t(lang, 'stActive');
    case 'inactive': return t(lang, 'stInactive');
    case 'disabled': return t(lang, 'stDisabled');
    case 'completed': return t(lang, 'stCompleted');
    case 'cancelled': return t(lang, 'stCancelled');
    case 'pending': return t(lang, 'stPending');
    case 'approved': return t(lang, 'stApproved');
    case 'rejected': return t(lang, 'stRejected');
    case 'fulfilled': return t(lang, 'stFulfilled');
    case 'draft': return t(lang, 'stDraft');
    default: return status;
  }
}

export function getStatusTone(status: string): string {
  switch (status) {
    case 'available':
    case 'active':
    case 'completed':
    case 'approved':
    case 'fulfilled':
      return 'text-emerald-700';
    case 'low_stock':
    case 'repair':
    case 'pending':
    case 'assigned':
    case 'draft':
      return 'text-amber-700';
    case 'disposed':
    case 'cancelled':
    case 'rejected':
    case 'disabled':
    case 'inactive':
      return 'text-rose-700';
    default:
      return 'text-slate-600';
  }
}

export function computeInventoryStatus(
  item: Pick<InventoryItem, 'archived' | 'status' | 'quantity' | 'minStock' | 'itemType' | 'totalSeats' | 'usedSeats' | 'assignedTo'>
): ItemStatus {
  if (item.archived) return 'archived';
  if (item.status === 'disposed' || item.status === 'repair') return item.status;
  if (item.itemType === 'license') {
    const remaining = (item.totalSeats ?? 0) - (item.usedSeats ?? 0);
    if (remaining <= item.minStock) return 'low_stock';
    return 'available';
  }
  if (item.quantity <= item.minStock) return 'low_stock';
  if (item.assignedTo && item.assignedTo.trim().length > 0 && item.itemType === 'asset') return 'assigned';
  return 'available';
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]): void {
  const escape = (val: string | number | boolean | null | undefined) => {
    const s = val == null ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateCode(prefix: string, seq: number, digits = 4): string {
  return `${prefix}-${String(seq).padStart(digits, '0')}`;
}
