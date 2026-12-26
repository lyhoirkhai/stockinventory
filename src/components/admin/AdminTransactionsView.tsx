import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Ban, Edit2, Search } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  db,
  handleFirestoreError,
  OperationType,
  stripUndefined,
  writeAuditLog,
} from '../../lib/firebase';
import { t } from '../../lib/i18n';
import { formatDateTime, getStatusLabel, getStatusTone } from '../../lib/utils';
import type { TransactionRecord } from '../../types';
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, Field, INPUT_CLS, Modal, TEXTAREA_CLS } from '../ui/Modal';

export function AdminTransactionsView() {
  const { lang, transactions, refreshAll, notify } = useApp();
  const [search, setSearch] = useState('');
  const [editTarget, setEditTarget] = useState<TransactionRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TransactionRecord | null>(null);
  const [qty, setQty] = useState(1);
  const [refNo, setRefNo] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!q) return true;
      return `${tx.txCode} ${tx.itemName} ${tx.assetTag} ${tx.type} ${tx.createdByName}`.toLowerCase().includes(q);
    });
  }, [transactions, search]);

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || !reason.trim()) return;
    setSaving(true);
    try {
      await updateDoc(
        doc(db, 'transactions', editTarget.id),
        stripUndefined({
          quantity: Math.max(1, Number(qty)),
          referenceNo: refNo.trim() || undefined,
          editReason: reason.trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        })
      );
      await writeAuditLog({
        action: 'ADMIN_EDIT_TRANSACTION',
        module: 'admin_transactions',
        targetId: editTarget.id,
        targetLabel: editTarget.txCode,
        details: `Admin modified transaction (qty: ${qty}, ref: ${refNo || '—'}).`,
        reason: reason.trim(),
      });
      notify(lang === 'km' ? 'បានកែប្រែប្រតិបត្តិការ។' : 'Transaction updated with reason.');
      setEditTarget(null);
      setReason('');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transactions/${editTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !reason.trim()) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'transactions', cancelTarget.id), {
        status: 'cancelled',
        cancelReason: reason.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: 'ADMIN_CANCEL_TRANSACTION',
        module: 'admin_transactions',
        targetId: cancelTarget.id,
        targetLabel: cancelTarget.txCode,
        details: `Admin cancelled transaction ${cancelTarget.txCode}.`,
        reason: reason.trim(),
      });
      notify(lang === 'km' ? 'បានបោះបង់ប្រតិបត្តិការ។' : 'Transaction cancelled.');
      setCancelTarget(null);
      setReason('');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transactions/${cancelTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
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
        <span className="text-xs text-slate-500">
          {lang === 'km' ? 'រាល់ការកែប្រែ ឬបោះបង់ ត្រូវបញ្ជាក់មូលហេតុ' : 'Mandatory reason required for edits and cancellations'}
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Item</th>
                <th className="py-3 px-3 text-right">{t(lang, 'quantity')}</th>
                <th className="py-3 px-3">{t(lang, 'status')}</th>
                <th className="py-3 px-3">{t(lang, 'reason')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {tx.txCode}
                    <div className="font-sans text-[11px] text-slate-400">{formatDateTime(tx.createdAt)}</div>
                  </td>
                  <td className="py-3 px-3 text-xs capitalize text-slate-700 whitespace-nowrap">
                    {tx.type.replace('_', ' ')}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{tx.itemName}</div>
                    <div className="text-xs font-mono text-slate-400">{tx.assetTag}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">{tx.quantity}</td>
                  <td className={`py-3 px-3 text-xs font-medium ${getStatusTone(tx.status)}`}>
                    {getStatusLabel(lang, tx.status)}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-600 max-w-[240px]">
                    {tx.cancelReason ? (
                      <span className="text-rose-700">Cancel: {tx.cancelReason}</span>
                    ) : tx.editReason ? (
                      <span className="text-amber-700">Edit: {tx.editReason}</span>
                    ) : (
                      tx.reason || '—'
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditTarget(tx);
                          setQty(tx.quantity);
                          setRefNo(tx.referenceNo || '');
                          setReason('');
                        }}
                        title={t(lang, 'edit')}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {tx.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(tx);
                            setReason('');
                          }}
                          title={t(lang, 'cancelTxTitle')}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t(lang, 'editTxTitle')}
        subtitle={editTarget?.txCode}
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'quantity')} required>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className={`${INPUT_CLS} font-mono`}
                required
              />
            </Field>
            <Field label="Reference No">
              <input
                type="text"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </Field>
          </div>
          <Field label={t(lang, 'reason')} required>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(lang, 'reasonPlaceholder')}
              required
              className={TEXTAREA_CLS}
            />
          </Field>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setEditTarget(null)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? t(lang, 'loading') : t(lang, 'save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={t(lang, 'cancelTxTitle')}
        subtitle={cancelTarget?.txCode}
      >
        <form onSubmit={handleCancel} className="space-y-4">
          <p className="text-sm text-slate-600">
            {lang === 'km'
              ? 'សូមបញ្ជាក់មូលហេតុមុនពេលបោះបង់ប្រតិបត្តិការនេះ។ សកម្មភាពនេះនឹងត្រូវបានកត់ត្រាក្នុង Audit Log។'
              : 'Provide an explicit reason to cancel this transaction. This action will be permanently recorded in the Audit Log.'}
          </p>
          <Field label={t(lang, 'reason')} required>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(lang, 'reasonPlaceholder')}
              required
              className={TEXTAREA_CLS}
            />
          </Field>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button type="submit" disabled={saving} className={BTN_DANGER}>
              {saving ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
