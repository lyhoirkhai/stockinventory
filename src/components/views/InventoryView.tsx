import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Archive, Download, Edit2, Plus, RotateCcw, Search } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  auth,
  db,
  handleFirestoreError,
  makeId,
  OperationType,
  stripUndefined,
  writeAuditLog,
} from '../../lib/firebase';
import { t } from '../../lib/i18n';
import {
  computeInventoryStatus,
  downloadCsv,
  formatCurrency,
  generateCode,
  getDaysUntil,
  getStatusLabel,
  getStatusTone,
} from '../../lib/utils';
import type { InventoryItem, ItemStatus, ItemType } from '../../types';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Field,
  INPUT_CLS,
  Modal,
  SELECT_CLS,
  TEXTAREA_CLS,
} from '../ui/Modal';

interface InventoryViewProps {
  mode: ItemType | 'all_admin';
}

interface FormState {
  itemType: ItemType;
  assetTag: string;
  name: string;
  categoryId: string;
  brandId: string;
  vendorId: string;
  branchId: string;
  serialNumber: string;
  model: string;
  quantity: number;
  minStock: number;
  unit: string;
  assignedTo: string;
  status: ItemStatus;
  purchaseDate: string;
  warrantyExpiry: string;
  licenseKey: string;
  totalSeats: number;
  usedSeats: number;
  unitCost: number;
  notes: string;
}

const EMPTY_FORM = (defaultType: ItemType, nextTag: string, minStock: number): FormState => ({
  itemType: defaultType,
  assetTag: nextTag,
  name: '',
  categoryId: '',
  brandId: '',
  vendorId: '',
  branchId: '',
  serialNumber: '',
  model: '',
  quantity: defaultType === 'license' ? 0 : 1,
  minStock,
  unit: defaultType === 'license' ? 'seat' : defaultType === 'accessory' ? 'pcs' : 'unit',
  assignedTo: '',
  status: 'available',
  purchaseDate: new Date().toISOString().slice(0, 10),
  warrantyExpiry: '',
  licenseKey: '',
  totalSeats: defaultType === 'license' ? 10 : 0,
  usedSeats: 0,
  unitCost: 0,
  notes: '',
});

export function InventoryView({ mode }: InventoryViewProps) {
  const {
    lang,
    inventory,
    masterData,
    systemSettings,
    getMasterName,
    can,
    isAdmin,
    refreshAll,
    notify,
  } = useApp();

  const isAdminMode = mode === 'all_admin';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<FormState>(() => EMPTY_FORM('asset', 'IT-0001', 5));
  const [saving, setSaving] = useState(false);

  const categories = useMemo(() => masterData.filter((m) => m.kind === 'category'), [masterData]);
  const brands = useMemo(() => masterData.filter((m) => m.kind === 'brand'), [masterData]);
  const vendors = useMemo(() => masterData.filter((m) => m.kind === 'vendor'), [masterData]);
  const branches = useMemo(() => masterData.filter((m) => m.kind === 'branch'), [masterData]);
  const staff = useMemo(() => masterData.filter((m) => m.kind === 'staff'), [masterData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (!isAdminMode && item.itemType !== mode) return false;
      if (!showArchived && item.archived) return false;
      if (showArchived && !item.archived) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (branchFilter !== 'all' && item.branchId !== branchFilter) return false;
      if (q) {
        const hay = `${item.assetTag} ${item.name} ${item.serialNumber || ''} ${item.model || ''} ${item.assignedTo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inventory, isAdminMode, mode, showArchived, statusFilter, branchFilter, search]);

  const nextAssetTag = useMemo(() => {
    const prefix = mode === 'license' ? 'SW' : systemSettings.assetTagPrefix || 'IT';
    const digits = systemSettings.assetTagDigits || 4;
    return generateCode(prefix, inventory.length + 1, digits);
  }, [inventory.length, mode, systemSettings]);

  const openAdd = () => {
    setEditing(null);
    const defaultType: ItemType = isAdminMode ? 'asset' : mode;
    setForm(EMPTY_FORM(defaultType, nextAssetTag, systemSettings.defaultMinStock ?? 5));
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditing(item);
    setForm({
      itemType: item.itemType,
      assetTag: item.assetTag,
      name: item.name,
      categoryId: item.categoryId || '',
      brandId: item.brandId || '',
      vendorId: item.vendorId || '',
      branchId: item.branchId || '',
      serialNumber: item.serialNumber || '',
      model: item.model || '',
      quantity: item.quantity,
      minStock: item.minStock,
      unit: item.unit || 'unit',
      assignedTo: item.assignedTo || '',
      status: item.status,
      purchaseDate: item.purchaseDate || '',
      warrantyExpiry: item.warrantyExpiry || '',
      licenseKey: item.licenseKey || '',
      totalSeats: item.totalSeats ?? 0,
      usedSeats: item.usedSeats ?? 0,
      unitCost: item.unitCost ?? 0,
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    if (!form.name.trim() || !form.assetTag.trim()) {
      notify(lang === 'km' ? 'សូមបំពេញឈ្មោះ និង Asset Tag' : 'Name and Asset Tag are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const effectiveQty =
        form.itemType === 'license'
          ? Math.max(0, Number(form.totalSeats) - Number(form.usedSeats))
          : Math.max(0, Number(form.quantity));

      const nextStatus = computeInventoryStatus({
        archived: editing?.archived ?? false,
        status: form.status,
        quantity: effectiveQty,
        minStock: Math.max(0, Number(form.minStock)),
        itemType: form.itemType,
        totalSeats: Number(form.totalSeats),
        usedSeats: Number(form.usedSeats),
        assignedTo: form.assignedTo,
      });

      const baseData = stripUndefined({
        itemType: form.itemType,
        assetTag: form.assetTag.trim().slice(0, 64),
        name: form.name.trim().slice(0, 160),
        categoryId: form.categoryId || undefined,
        brandId: form.brandId || undefined,
        vendorId: form.vendorId || undefined,
        branchId: form.branchId || undefined,
        serialNumber: form.serialNumber.trim() || undefined,
        model: form.model.trim() || undefined,
        quantity: effectiveQty,
        minStock: Math.max(0, Number(form.minStock)),
        unit: form.unit.trim().slice(0, 40) || 'unit',
        assignedTo: form.assignedTo.trim() || undefined,
        status: nextStatus,
        purchaseDate: form.purchaseDate || undefined,
        warrantyExpiry: form.warrantyExpiry || undefined,
        licenseKey: form.itemType === 'license' ? form.licenseKey.trim() || undefined : undefined,
        totalSeats: form.itemType === 'license' ? Math.max(0, Number(form.totalSeats)) : undefined,
        usedSeats: form.itemType === 'license' ? Math.max(0, Number(form.usedSeats)) : undefined,
        unitCost: Math.max(0, Number(form.unitCost)),
        notes: form.notes.trim().slice(0, 500) || undefined,
        updatedAt: serverTimestamp(),
      });

      if (editing) {
        await updateDoc(doc(db, 'inventory', editing.id), baseData);
        await writeAuditLog({
          action: 'UPDATE_INVENTORY',
          module: 'inventory',
          targetId: editing.id,
          targetLabel: `${form.assetTag} · ${form.name}`,
          details: `Updated ${form.itemType} record (qty: ${effectiveQty}, status: ${nextStatus}).`,
        });
        notify(lang === 'km' ? 'បានកែប្រែទិន្នន័យជោគជ័យ។' : 'Inventory item updated.');
      } else {
        const id = makeId('inv');
        await setDoc(doc(db, 'inventory', id), {
          ...baseData,
          id,
          archived: false,
          createdBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        await writeAuditLog({
          action: 'CREATE_INVENTORY',
          module: 'inventory',
          targetId: id,
          targetLabel: `${form.assetTag} · ${form.name}`,
          details: `Created new ${form.itemType} record (qty: ${effectiveQty}).`,
        });
        notify(lang === 'km' ? 'បានបន្ថែមឧបករណ៍ថ្មីជោគជ័យ។' : 'Inventory item added.');
      }

      setModalOpen(false);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'inventory');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (item: InventoryItem) => {
    if (!isAdmin) return;
    const nextArchived = !item.archived;
    try {
      await updateDoc(doc(db, 'inventory', item.id), {
        archived: nextArchived,
        status: nextArchived ? 'archived' : computeInventoryStatus({ ...item, archived: false, status: 'available' }),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: nextArchived ? 'ARCHIVE_INVENTORY' : 'RESTORE_INVENTORY',
        module: 'admin_inventory',
        targetId: item.id,
        targetLabel: `${item.assetTag} · ${item.name}`,
        details: nextArchived ? 'Archived inventory item.' : 'Restored inventory item from archive.',
      });
      notify(
        nextArchived
          ? lang === 'km' ? 'បានដាក់ក្នុងប័ណ្ណសារ។' : 'Item archived.'
          : lang === 'km' ? 'បានស្ដារឡើងវិញ។' : 'Item restored.'
      );
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${item.id}`);
    }
  };

  const handleExport = () => {
    downloadCsv(
      `inventory-${mode}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Asset Tag', 'Type', 'Name', 'Category', 'Brand', 'Branch', 'Qty', 'Min Stock', 'Unit Cost', 'Status', 'Assigned To', 'Warranty'],
      filtered.map((i) => [
        i.assetTag,
        i.itemType,
        i.name,
        getMasterName(i.categoryId),
        getMasterName(i.brandId),
        getMasterName(i.branchId),
        i.itemType === 'license' ? `${i.usedSeats ?? 0}/${i.totalSeats ?? 0}` : i.quantity,
        i.minStock,
        i.unitCost ?? 0,
        i.status,
        i.assignedTo || '',
        i.warrantyExpiry || '',
      ])
    );
  };

  const canCreate = isAdmin || can('inventory', 'create');
  const canEdit = isAdmin || can('inventory', 'edit');
  const canExport = isAdmin || can('inventory', 'export');

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'search')}
              className={`${INPUT_CLS} pl-9`}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">{t(lang, 'status')}: {t(lang, 'all')}</option>
            <option value="available">{t(lang, 'stAvailable')}</option>
            <option value="assigned">{t(lang, 'stAssigned')}</option>
            <option value="low_stock">{t(lang, 'stLowStock')}</option>
            <option value="repair">{t(lang, 'stRepair')}</option>
            <option value="disposed">{t(lang, 'stDisposed')}</option>
          </select>

          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">{t(lang, 'branch')}: {t(lang, 'all')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {lang === 'km' && b.nameKm ? b.nameKm : b.name}
              </option>
            ))}
          </select>

          {isAdminMode && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  !showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {t(lang, 'stActive')}
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {t(lang, 'stArchived')}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canExport && (
            <button type="button" onClick={handleExport} className={BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>{t(lang, 'exportCsv')}</span>
            </button>
          )}
          {canCreate && (
            <button type="button" onClick={openAdd} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'add')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'assetTag')}</th>
                <th className="py-3 px-3 whitespace-nowrap">{lang === 'km' ? 'ឈ្មោះ / ម៉ូដែល' : 'Item / Model'}</th>
                {isAdminMode && <th className="py-3 px-3 whitespace-nowrap">Type</th>}
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'branch')}</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  {mode === 'license' ? t(lang, 'seats') : t(lang, 'quantity')}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">{t(lang, 'unitCost')}</th>
                {mode !== 'accessory' && (
                  <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'warrantyExpiry')}</th>
                )}
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-400">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const daysLeft = getDaysUntil(item.warrantyExpiry);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {item.assetTag}
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500">
                          {[
                            item.model,
                            item.serialNumber ? `SN: ${item.serialNumber}` : '',
                            item.assignedTo ? `${t(lang, 'assignedTo')}: ${item.assignedTo}` : '',
                            item.brandId ? getMasterName(item.brandId) : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      {isAdminMode && (
                        <td className="py-3 px-3 text-xs text-slate-600 capitalize whitespace-nowrap">
                          {item.itemType}
                        </td>
                      )}
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {getMasterName(item.branchId)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {item.itemType === 'license' ? (
                          <span>
                            <span className="font-semibold text-slate-900">{item.usedSeats ?? 0}</span>
                            <span className="text-slate-400"> / {item.totalSeats ?? 0}</span>
                          </span>
                        ) : (
                          <span>
                            <span className={`font-semibold ${item.quantity <= item.minStock ? 'text-amber-700' : 'text-slate-900'}`}>
                              {item.quantity}
                            </span>
                            <span className="text-slate-400"> {item.unit || ''}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(item.unitCost)}
                      </td>
                      {mode !== 'accessory' && (
                        <td className="py-3 px-3 text-xs tabular-nums whitespace-nowrap">
                          {item.warrantyExpiry ? (
                            <div>
                              <span className="font-mono text-slate-700">{item.warrantyExpiry}</span>
                              {daysLeft !== null && daysLeft <= (systemSettings.warrantyAlertDays ?? 60) && (
                                <div className={daysLeft < 0 ? 'text-rose-700 text-[11px]' : 'text-amber-700 text-[11px]'}>
                                  {daysLeft < 0 ? t(lang, 'expired') : `${daysLeft} ${t(lang, 'daysLeft')}`}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                      <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${getStatusTone(item.status)}`}>
                        {getStatusLabel(lang, item.status)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              title={t(lang, 'edit')}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && isAdminMode && (
                            <button
                              type="button"
                              onClick={() => handleArchiveToggle(item)}
                              title={item.archived ? t(lang, 'restore') : t(lang, 'archive')}
                              className="p-1.5 rounded-md text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                            >
                              {item.archived ? (
                                <RotateCcw className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
          <span className="tabular-nums">{filtered.length} {lang === 'km' ? 'កំណត់ត្រា' : 'records'}</span>
          <span className="tabular-nums">
            {t(lang, 'totalValue')}:{' '}
            {formatCurrency(
              filtered.reduce((s, i) => {
                const q = i.itemType === 'license' ? i.totalSeats ?? 0 : i.quantity;
                return s + q * (i.unitCost || 0);
              }, 0)
            )}
          </span>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(lang, 'edit') : t(lang, 'add')}
        subtitle={editing ? editing.assetTag : t(lang, 'navInventory')}
        width="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={t(lang, 'assetTag')} required>
              <input
                type="text"
                value={form.assetTag}
                onChange={(e) => setForm({ ...form, assetTag: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
                required
              />
            </Field>
            <Field label="Type" required>
              <select
                value={form.itemType}
                onChange={(e) => setForm({ ...form, itemType: e.target.value as ItemType })}
                className={SELECT_CLS}
                disabled={Boolean(editing)}
              >
                <option value="asset">Asset</option>
                <option value="accessory">Accessory & Consumable</option>
                <option value="license">Software License</option>
              </select>
            </Field>
            <Field label={t(lang, 'status')}>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ItemStatus })}
                className={SELECT_CLS}
              >
                <option value="available">{t(lang, 'stAvailable')}</option>
                <option value="assigned">{t(lang, 'stAssigned')}</option>
                <option value="low_stock">{t(lang, 'stLowStock')}</option>
                <option value="repair">{t(lang, 'stRepair')}</option>
                <option value="disposed">{t(lang, 'stDisposed')}</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={lang === 'km' ? 'ឈ្មោះឧបករណ៍ / កម្មវិធី' : 'Item Name'} required>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={INPUT_CLS}
                required
              />
            </Field>
            <Field label={t(lang, 'model')}>
              <input
                type="text"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className={INPUT_CLS}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label={t(lang, 'category')}>
              <select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{lang === 'km' && c.nameKm ? c.nameKm : c.name}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'brand')}>
              <select
                value={form.brandId}
                onChange={(e) => setForm({ ...form, brandId: e.target.value })}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'vendor')}>
              <select
                value={form.vendorId}
                onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'branch')}>
              <select
                value={form.branchId}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{lang === 'km' && b.nameKm ? b.nameKm : b.name}</option>
                ))}
              </select>
            </Field>
          </div>

          {form.itemType === 'license' ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <Field label={t(lang, 'licenseKey')}>
                  <input
                    type="text"
                    value={form.licenseKey}
                    onChange={(e) => setForm({ ...form, licenseKey: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </Field>
              </div>
              <Field label="Total Seats">
                <input
                  type="number"
                  min={0}
                  value={form.totalSeats}
                  onChange={(e) => setForm({ ...form, totalSeats: Number(e.target.value) })}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Used Seats">
                <input
                  type="number"
                  min={0}
                  value={form.usedSeats}
                  onChange={(e) => setForm({ ...form, usedSeats: Number(e.target.value) })}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                />
              </Field>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Field label={t(lang, 'quantity')}>
                <input
                  type="number"
                  min={0}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                />
              </Field>
              <Field label={t(lang, 'minStock')}>
                <input
                  type="number"
                  min={0}
                  value={form.minStock}
                  onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Unit">
                <input
                  type="text"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className={INPUT_CLS}
                />
              </Field>
              <Field label={t(lang, 'unitCost')}>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.unitCost}
                  onChange={(e) => setForm({ ...form, unitCost: Number(e.target.value) })}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={t(lang, 'serialNumber')}>
              <input
                type="text"
                value={form.serialNumber}
                onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
              />
            </Field>
            <Field label={t(lang, 'purchaseDate')}>
              <input
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                className={INPUT_CLS}
              />
            </Field>
            <Field label={t(lang, 'warrantyExpiry')}>
              <input
                type="date"
                value={form.warrantyExpiry}
                onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })}
                className={INPUT_CLS}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t(lang, 'assignedTo')}>
              <input
                type="text"
                list="staff-datalist"
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className={INPUT_CLS}
              />
              <datalist id="staff-datalist">
                {staff.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </Field>
            {form.itemType === 'license' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t(lang, 'minStock')}>
                  <input
                    type="number"
                    min={0}
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </Field>
                <Field label={t(lang, 'unitCost')}>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.unitCost}
                    onChange={(e) => setForm({ ...form, unitCost: Number(e.target.value) })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </Field>
              </div>
            )}
          </div>

          <Field label={t(lang, 'notes')}>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={TEXTAREA_CLS}
            />
          </Field>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? t(lang, 'loading') : t(lang, 'save')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
