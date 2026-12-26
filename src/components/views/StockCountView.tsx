import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Plus } from 'lucide-react';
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
  formatDateTime,
  generateCode,
  getStatusLabel,
  getStatusTone,
} from '../../lib/utils';
import type { StockCountLine, StockCountSession } from '../../types';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Field,
  INPUT_CLS,
  Modal,
  SELECT_CLS,
  TEXTAREA_CLS,
} from '../ui/Modal';

export function StockCountView() {
  const {
    lang,
    stockCounts,
    inventory,
    masterData,
    getMasterName,
    can,
    isAdmin,
    refreshAll,
    notify,
  } = useApp();

  const [createOpen, setCreateOpen] = useState(false);
  const [branchId, setBranchId] = useState('');
  const [countDate, setCountDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<StockCountLine[]>([]);
  const [activeSession, setActiveSession] = useState<StockCountSession | null>(null);
  const [saving, setSaving] = useState(false);

  const branches = useMemo(() => masterData.filter((m) => m.kind === 'branch'), [masterData]);
  const canEdit = isAdmin || can('stock_count', 'create');

  const startNewSession = () => {
    setActiveSession(null);
    setBranchId('');
    setCountDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    const activeInv = inventory.filter((i) => !i.archived && i.itemType !== 'license').slice(0, 80);
    setLines(
      activeInv.map((i) => ({
        itemId: i.id,
        assetTag: i.assetTag,
        name: i.name,
        systemQty: i.quantity,
        countedQty: i.quantity,
        variance: 0,
        note: '',
      }))
    );
    setCreateOpen(true);
  };

  const openSession = (session: StockCountSession) => {
    setActiveSession(session);
    setBranchId(session.branchId || '');
    setCountDate(session.countDate);
    setNotes(session.notes || '');
    setLines(session.items.map((l) => ({ ...l })));
    setCreateOpen(true);
  };

  const filterByBranch = (nextBranch: string) => {
    setBranchId(nextBranch);
    if (activeSession) return;
    const pool = inventory
      .filter((i) => !i.archived && i.itemType !== 'license' && (!nextBranch || i.branchId === nextBranch))
      .slice(0, 80);
    setLines(
      pool.map((i) => ({
        itemId: i.id,
        assetTag: i.assetTag,
        name: i.name,
        systemQty: i.quantity,
        countedQty: i.quantity,
        variance: 0,
        note: '',
      }))
    );
  };

  const updateLineQty = (idx: number, countedQty: number) => {
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? { ...l, countedQty: Math.max(0, countedQty), variance: Math.max(0, countedQty) - l.systemQty }
          : l
      )
    );
  };

  const saveSession = async (nextStatus: 'draft' | 'completed') => {
    if (!auth.currentUser) return;
    setSaving(true);
    try {
      const matchedItems = lines.filter((l) => l.variance === 0).length;
      const varianceItems = lines.length - matchedItems;

      if (activeSession) {
        await updateDoc(doc(db, 'stockCounts', activeSession.id), {
          status: nextStatus,
          totalItems: lines.length,
          matchedItems,
          varianceItems,
          items: lines.slice(0, 100),
          notes: notes.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog({
          action: nextStatus === 'completed' ? 'COMPLETE_STOCK_COUNT' : 'UPDATE_STOCK_COUNT',
          module: 'stock_count',
          targetId: activeSession.id,
          targetLabel: activeSession.countCode,
          details: `Saved stock count (${matchedItems} matched, ${varianceItems} variance).`,
        });
      } else {
        const id = makeId('sc');
        const countCode = generateCode('SC-2026', stockCounts.length + 1, 4);
        await setDoc(
          doc(db, 'stockCounts', id),
          stripUndefined({
            id,
            countCode,
            branchId: branchId || undefined,
            countDate,
            status: nextStatus,
            totalItems: lines.length,
            matchedItems,
            varianceItems,
            items: lines.slice(0, 100),
            notes: notes.trim().slice(0, 500),
            createdBy: auth.currentUser.uid,
            createdByName: (auth.currentUser.displayName || auth.currentUser.email || 'User').slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await writeAuditLog({
          action: 'CREATE_STOCK_COUNT',
          module: 'stock_count',
          targetId: id,
          targetLabel: countCode,
          details: `Created stock count session (${lines.length} items, ${varianceItems} variance).`,
        });
      }

      notify(
        nextStatus === 'completed'
          ? lang === 'km' ? 'បានបញ្ចប់ការរាប់ស្តុក។' : 'Stock count finalized.'
          : lang === 'km' ? 'បានរក្សាទុកសេចក្តីព្រាង។' : 'Draft saved.'
      );
      setCreateOpen(false);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'stockCounts');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'km' ? 'វគ្គរាប់ស្តុកជាក់ស្ដែង' : 'Physical Stock Count Sessions'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'km'
              ? 'ផ្ទៀងផ្ទាត់ចំនួនក្នុងប្រព័ន្ធ និងចំនួនរាប់ជាក់ស្ដែងតាមសាខា។'
              : 'Reconcile system stock quantities against physical counts by branch.'}
          </p>
        </div>
        {canEdit && (
          <button type="button" onClick={startNewSession} className={BTN_PRIMARY}>
            <Plus className="w-4 h-4" />
            <span>{lang === 'km' ? 'ចាប់ផ្ដើមរាប់ស្តុក' : 'New Stock Count'}</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Code</th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'branch')}</th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'date')}</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Total</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Matched</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Variance</th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockCounts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                stockCounts.map((sc) => (
                  <tr key={sc.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {sc.countCode}
                      <div className="font-sans text-[11px] text-slate-400">
                        {formatDateTime(sc.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700">
                      {sc.branchId ? getMasterName(sc.branchId) : t(lang, 'all')}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600">{sc.countDate}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">{sc.totalItems}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                      {sc.matchedItems}
                    </td>
                    <td className={`py-3 px-3 text-right font-mono text-xs tabular-nums ${sc.varianceItems > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
                      {sc.varianceItems}
                    </td>
                    <td className={`py-3 px-3 text-xs font-medium ${getStatusTone(sc.status)}`}>
                      {getStatusLabel(lang, sc.status)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openSession(sc)}
                        className="text-xs font-medium text-slate-700 hover:text-slate-900 underline-offset-2 hover:underline"
                      >
                        {sc.status === 'draft' && canEdit ? t(lang, 'edit') : lang === 'km' ? 'មើល' : 'View'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={activeSession ? activeSession.countCode : lang === 'km' ? 'វគ្គរាប់ស្តុកថ្មី' : 'New Stock Count Session'}
        width="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t(lang, 'branch')}>
              <select
                value={branchId}
                onChange={(e) => filterByBranch(e.target.value)}
                className={SELECT_CLS}
                disabled={Boolean(activeSession)}
              >
                <option value="">{t(lang, 'all')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{lang === 'km' && b.nameKm ? b.nameKm : b.name}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'date')}>
              <input
                type="date"
                value={countDate}
                onChange={(e) => setCountDate(e.target.value)}
                className={INPUT_CLS}
                disabled={activeSession?.status === 'completed'}
              />
            </Field>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200">
                  <tr className="text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-3">{t(lang, 'assetTag')}</th>
                    <th className="py-2.5 px-3">{lang === 'km' ? 'ឈ្មោះ' : 'Item'}</th>
                    <th className="py-2.5 px-3 text-right">System</th>
                    <th className="py-2.5 px-3 text-right">Counted</th>
                    <th className="py-2.5 px-3 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                        {t(lang, 'noData')}
                      </td>
                    </tr>
                  ) : (
                    lines.map((line, idx) => (
                      <tr key={line.itemId}>
                        <td className="py-2 px-3 font-mono text-xs text-slate-600">{line.assetTag}</td>
                        <td className="py-2 px-3 text-xs font-medium text-slate-900">{line.name}</td>
                        <td className="py-2 px-3 text-right font-mono text-xs tabular-nums">{line.systemQty}</td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            value={line.countedQty}
                            disabled={activeSession?.status === 'completed' || !canEdit}
                            onChange={(e) => updateLineQty(idx, Number(e.target.value))}
                            className="w-20 h-7 px-2 text-right font-mono text-xs tabular-nums border border-slate-300 rounded-md ml-auto"
                          />
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono text-xs tabular-nums font-medium ${
                            line.variance === 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {line.variance > 0 ? `+${line.variance}` : line.variance}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <Field label={t(lang, 'notes')}>
            <textarea
              rows={2}
              value={notes}
              disabled={activeSession?.status === 'completed' || !canEdit}
              onChange={(e) => setNotes(e.target.value)}
              className={TEXTAREA_CLS}
            />
          </Field>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            {canEdit && activeSession?.status !== 'completed' && (
              <>
                <button
                  type="button"
                  disabled={saving || lines.length === 0}
                  onClick={() => saveSession('draft')}
                  className={BTN_SECONDARY}
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving || lines.length === 0}
                  onClick={() => saveSession('completed')}
                  className={BTN_PRIMARY}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Finalize Count</span>
                </button>
              </>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
