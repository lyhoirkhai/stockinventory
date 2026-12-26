import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Download, Plus, Search } from 'lucide-react';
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
  formatDateTime,
  generateCode,
  getStatusLabel,
  getStatusTone,
} from '../../lib/utils';
import type { TransactionType } from '../../types';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Field,
  INPUT_CLS,
  Modal,
  SELECT_CLS,
  TEXTAREA_CLS,
} from '../ui/Modal';

export type TxViewMode = 'stock_in' | 'stock_out' | 'return' | 'transfer' | 'repair_disposal';

export function TransactionsView({ mode }: { mode: TxViewMode }) {
  const {
    lang,
    inventory,
    transactions,
    masterData,
    getMasterName,
    can,
    isAdmin,
    refreshAll,
    notify,
  } = useApp();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>(
    mode === 'repair_disposal' ? 'repair' : mode
  );
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const branches = useMemo(() => masterData.filter((m) => m.kind === 'branch'), [masterData]);
  const staff = useMemo(() => masterData.filter((m) => m.kind === 'staff'), [masterData]);
  const vendors = useMemo(() => masterData.filter((m) => m.kind === 'vendor'), [masterData]);
  const activeItems = useMemo(() => inventory.filter((i) => !i.archived), [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (mode === 'repair_disposal') {
        if (tx.type !== 'repair' && tx.type !== 'disposal') return false;
      } else if (tx.type !== mode) {
        return false;
      }
      if (q) {
        const hay = `${tx.txCode} ${tx.itemName} ${tx.assetTag} ${tx.staffName || ''} ${tx.referenceNo || ''} ${tx.reason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, mode, search]);

  const selectedItem = activeItems.find((i) => i.id === itemId);

  const openModal = () => {
    const defaultType: TransactionType = mode === 'repair_disposal' ? 'repair' : mode;
    setTxType(defaultType);
    const first = activeItems[0];
    setItemId(first?.id || '');
    setFromBranchId(first?.branchId || '');
    setToBranchId(branches[0]?.id || '');
    setStaffId('');
    setVendorId(first?.vendorId || '');
    setQuantity(1);
    setReferenceNo('');
    setReason('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !selectedItem) return;
    if (quantity < 1) {
      notify(lang === 'km' ? 'ចំនួនត្រូវតែធំជាង 0' : 'Quantity must be at least 1.', 'error');
      return;
    }

    const isOutMovement =
      txType === 'stock_out' || txType === 'repair' || txType === 'disposal';

    if (
      selectedItem.itemType !== 'license' &&
      isOutMovement &&
      quantity > selectedItem.quantity
    ) {
      notify(
        lang === 'km'
          ? `ស្តុកមិនគ្រប់គ្រាន់ (មាន ${selectedItem.quantity})`
          : `Insufficient stock (available: ${selectedItem.quantity}).`,
        'error'
      );
      return;
    }

    if (
      selectedItem.itemType === 'license' &&
      txType === 'stock_out' &&
      (selectedItem.usedSeats ?? 0) + quantity > (selectedItem.totalSeats ?? 0)
    ) {
      notify(
        lang === 'km' ? 'Seat មិនគ្រប់គ្រាន់ទេ។' : 'Not enough license seats available.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const txId = makeId('tx');
      const txCode = generateCode('TX-2026', transactions.length + 1, 4);
      const pickedStaff = staff.find((s) => s.id === staffId);

      // Compute updated inventory state atomically
      let nextQty = selectedItem.quantity;
      let nextTotalSeats = selectedItem.totalSeats ?? 0;
      let nextUsedSeats = selectedItem.usedSeats ?? 0;
      let nextAssignedTo = selectedItem.assignedTo || '';
      let nextBranchId = selectedItem.branchId || '';
      let nextStatus = selectedItem.status;

      if (selectedItem.itemType === 'license') {
        if (txType === 'stock_in') nextTotalSeats += quantity;
        if (txType === 'stock_out') nextUsedSeats += quantity;
        if (txType === 'return') nextUsedSeats = Math.max(0, nextUsedSeats - quantity);
        nextQty = Math.max(0, nextTotalSeats - nextUsedSeats);
      } else {
        if (txType === 'stock_in' || txType === 'return') {
          nextQty = selectedItem.quantity + quantity;
          if (txType === 'return') nextAssignedTo = '';
        } else if (txType === 'stock_out') {
          nextQty = Math.max(0, selectedItem.quantity - quantity);
          if (pickedStaff) nextAssignedTo = pickedStaff.name;
        } else if (txType === 'transfer') {
          if (toBranchId) nextBranchId = toBranchId;
        } else if (txType === 'repair') {
          nextStatus = 'repair';
        } else if (txType === 'disposal') {
          nextQty = Math.max(0, selectedItem.quantity - quantity);
          if (nextQty === 0) nextStatus = 'disposed';
        }
      }

      if (txType !== 'repair' && txType !== 'disposal') {
        nextStatus = computeInventoryStatus({
          archived: false,
          status: nextStatus === 'repair' && txType === 'return' ? 'available' : nextStatus,
          quantity: nextQty,
          minStock: selectedItem.minStock,
          itemType: selectedItem.itemType,
          totalSeats: nextTotalSeats,
          usedSeats: nextUsedSeats,
          assignedTo: nextAssignedTo,
        });
      }

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'transactions', txId),
        stripUndefined({
          id: txId,
          txCode,
          type: txType,
          itemId: selectedItem.id,
          itemName: selectedItem.name,
          assetTag: selectedItem.assetTag,
          quantity: Number(quantity),
          fromBranchId: fromBranchId || selectedItem.branchId || undefined,
          toBranchId: toBranchId || undefined,
          staffId: pickedStaff?.id || undefined,
          staffName: pickedStaff?.name || undefined,
          vendorId: vendorId || undefined,
          unitCost: selectedItem.unitCost ?? 0,
          referenceNo: referenceNo.trim() || undefined,
          reason: reason.trim() || undefined,
          status: 'completed',
          createdBy: auth.currentUser.uid,
          createdByName: (auth.currentUser.displayName || auth.currentUser.email || 'User').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const invPatch =
        selectedItem.itemType === 'license'
          ? {
              quantity: nextQty,
              totalSeats: nextTotalSeats,
              usedSeats: nextUsedSeats,
              status: nextStatus,
              updatedAt: serverTimestamp(),
            }
          : {
              quantity: nextQty,
              assignedTo: nextAssignedTo,
              branchId: nextBranchId,
              status: nextStatus,
              updatedAt: serverTimestamp(),
            };

      batch.update(doc(db, 'inventory', selectedItem.id), invPatch);
      await batch.commit();

      await writeAuditLog({
        action: `TX_${txType.toUpperCase()}`,
        module: 'transactions',
        targetId: txId,
        targetLabel: `${txCode} · ${selectedItem.assetTag}`,
        details: `${txType.replace('_', ' ')} qty ${quantity} for ${selectedItem.name}.`,
        reason: reason.trim() || undefined,
      });

      notify(lang === 'km' ? 'បានកត់ត្រាប្រតិបត្តិការជោគជ័យ។' : 'Transaction recorded successfully.');
      setModalOpen(false);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'transactions');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadCsv(
      `transactions-${mode}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Code', 'Type', 'Asset Tag', 'Item', 'Qty', 'From Branch', 'To Branch', 'Staff', 'Ref', 'Reason', 'Status', 'Created By'],
      filtered.map((tx) => [
        tx.txCode,
        tx.type,
        tx.assetTag,
        tx.itemName,
        tx.quantity,
        getMasterName(tx.fromBranchId),
        getMasterName(tx.toBranchId),
        tx.staffName || '',
        tx.referenceNo || '',
        tx.reason || '',
        tx.status,
        tx.createdByName,
      ])
    );
  };

  const canCreate = isAdmin || can('transactions', 'create');
  const canExport = isAdmin || can('transactions', 'export');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'search')}
            className={`${INPUT_CLS} pl-9`}
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canExport && (
            <button type="button" onClick={handleExport} className={BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>{t(lang, 'exportCsv')}</span>
            </button>
          )}
          {canCreate && (
            <button type="button" onClick={openModal} disabled={activeItems.length === 0} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>{lang === 'km' ? 'កត់ត្រាថ្មី' : 'Record Transaction'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Code</th>
                <th className="py-3 px-3 whitespace-nowrap">{lang === 'km' ? 'ឧបករណ៍' : 'Item'}</th>
                {mode === 'repair_disposal' && <th className="py-3 px-3 whitespace-nowrap">Type</th>}
                <th className="py-3 px-3 text-right whitespace-nowrap">{t(lang, 'quantity')}</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">{t(lang, 'unitCost')}</th>
                <th className="py-3 px-3 whitespace-nowrap">
                  {mode === 'transfer' ? `${t(lang, 'branch')} (From → To)` : t(lang, 'staff')}
                </th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'reason')}</th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">{t(lang, 'date')}</th>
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
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {tx.txCode}
                      {tx.referenceNo && (
                        <div className="text-[11px] text-slate-400">{tx.referenceNo}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 min-w-[180px]">
                      <div className="font-medium text-slate-900">{tx.itemName}</div>
                      <div className="text-xs font-mono text-slate-400">{tx.assetTag}</div>
                    </td>
                    {mode === 'repair_disposal' && (
                      <td className="py-3 px-3 text-xs capitalize text-slate-700 whitespace-nowrap">
                        {tx.type}
                      </td>
                    )}
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                      {tx.quantity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.unitCost)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {mode === 'transfer'
                        ? `${getMasterName(tx.fromBranchId)} → ${getMasterName(tx.toBranchId)}`
                        : tx.staffName || getMasterName(tx.vendorId)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-[220px] truncate">
                      {tx.reason || '—'}
                      {tx.cancelReason && (
                        <div className="text-rose-700">Cancelled: {tx.cancelReason}</div>
                      )}
                    </td>
                    <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${getStatusTone(tx.status)}`}>
                      {getStatusLabel(lang, tx.status)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                      <div>{formatDateTime(tx.createdAt)}</div>
                      <div className="font-sans text-[11px] text-slate-400">{tx.createdByName}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Transaction Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={lang === 'km' ? 'កត់ត្រាប្រតិបត្តិការស្តុក' : 'Record Stock Transaction'}
        width="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'repair_disposal' && (
            <Field label="Action Type" required>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as TransactionType)}
                className={SELECT_CLS}
              >
                <option value="repair">Repair (ជួសជុល)</option>
                <option value="disposal">Disposal (បោះបង់)</option>
              </select>
            </Field>
          )}

          <Field label={lang === 'km' ? 'ជ្រើសរើសឧបករណ៍' : 'Select Item'} required>
            <select
              value={itemId}
              onChange={(e) => {
                const next = activeItems.find((i) => i.id === e.target.value);
                setItemId(e.target.value);
                if (next?.branchId) setFromBranchId(next.branchId);
              }}
              className={SELECT_CLS}
              required
            >
              {activeItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.assetTag} — {i.name} (qty: {i.itemType === 'license' ? (i.totalSeats ?? 0) - (i.usedSeats ?? 0) : i.quantity})
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'quantity')} required>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                className={`${INPUT_CLS} font-mono tabular-nums`}
                required
              />
            </Field>
            <Field label="Reference No">
              <input
                type="text"
                placeholder="PO / REQ / RMA"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </Field>
          </div>

          {txType === 'transfer' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From Branch">
                <select
                  value={fromBranchId}
                  onChange={(e) => setFromBranchId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">—</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{lang === 'km' && b.nameKm ? b.nameKm : b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="To Branch" required>
                <select
                  value={toBranchId}
                  onChange={(e) => setToBranchId(e.target.value)}
                  className={SELECT_CLS}
                  required
                >
                  <option value="">—</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{lang === 'km' && b.nameKm ? b.nameKm : b.name}</option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          {(txType === 'stock_out' || txType === 'return') && (
            <Field label={t(lang, 'staff')}>
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.department || 'Staff'})</option>
                ))}
              </select>
            </Field>
          )}

          {(txType === 'stock_in' || txType === 'repair') && (
            <Field label={t(lang, 'vendor')}>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </Field>
          )}

          <Field label={t(lang, 'reason')} required={txType === 'disposal' || txType === 'repair'}>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(lang, 'reasonPlaceholder')}
              required={txType === 'disposal' || txType === 'repair'}
              className={TEXTAREA_CLS}
            />
          </Field>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
