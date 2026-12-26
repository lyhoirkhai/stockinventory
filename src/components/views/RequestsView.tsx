import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, Plus, Search, X } from 'lucide-react';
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
import type { ItemType, StockRequest } from '../../types';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Field,
  INPUT_CLS,
  Modal,
  SELECT_CLS,
  TEXTAREA_CLS,
} from '../ui/Modal';

export function RequestsView() {
  const {
    lang,
    requests,
    inventory,
    masterData,
    workflowSettings,
    getMasterName,
    can,
    isAdmin,
    profile,
    refreshAll,
    notify,
  } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);

  const [itemType, setItemType] = useState<ItemType>('asset');
  const [itemId, setItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [justification, setJustification] = useState('');
  const [saving, setSaving] = useState(false);

  const [decisionTarget, setDecisionTarget] = useState<StockRequest | null>(null);
  const [decisionKind, setDecisionKind] = useState<'approve' | 'reject'>('approve');
  const [decisionNote, setDecisionNote] = useState('');

  const branches = useMemo(() => masterData.filter((m) => m.kind === 'branch'), [masterData]);
  const activeItems = useMemo(() => inventory.filter((i) => !i.archived), [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.reqCode} ${r.itemName} ${r.requesterName} ${r.justification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, search]);

  const canApprove = isAdmin || profile?.role === 'manager' || can('requests', 'approve');
  const totalWorkflowSteps = Math.max(1, workflowSettings.steps?.length || 1);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !itemName.trim() || !justification.trim()) return;
    setSaving(true);
    try {
      const id = makeId('req');
      const reqCode = generateCode('REQ-2026', requests.length + 1, 4);
      const firstApprover = workflowSettings.steps?.[0]?.approverTitle || 'IT Manager';

      await setDoc(
        doc(db, 'requests', id),
        stripUndefined({
          id,
          reqCode,
          requesterId: auth.currentUser.uid,
          requesterName: (profile?.displayName || auth.currentUser.displayName || auth.currentUser.email || 'User').slice(0, 120),
          branchId: branchId || undefined,
          itemType,
          itemName: itemName.trim().slice(0, 160),
          itemId: itemId || undefined,
          quantity: Math.max(1, Number(quantity)),
          justification: justification.trim().slice(0, 500),
          currentStep: 1,
          totalSteps: totalWorkflowSteps,
          approverName: firstApprover,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      await writeAuditLog({
        action: 'CREATE_REQUEST',
        module: 'requests',
        targetId: id,
        targetLabel: `${reqCode} · ${itemName}`,
        details: `Submitted request for qty ${quantity}.`,
      });

      notify(lang === 'km' ? 'បានផ្ញើសំណើជោគជ័យ។' : 'Request submitted for approval.');
      setCreateOpen(false);
      setItemId('');
      setItemName('');
      setJustification('');
      setQuantity(1);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'requests');
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !decisionTarget) return;
    setSaving(true);
    try {
      const isFinalStep = decisionTarget.currentStep >= decisionTarget.totalSteps;
      const nextStep =
        decisionKind === 'approve' && !isFinalStep
          ? decisionTarget.currentStep + 1
          : decisionTarget.currentStep;

      const nextStatus =
        decisionKind === 'reject'
          ? 'rejected'
          : isFinalStep
          ? 'approved'
          : 'pending';

      const nextApprover =
        nextStatus === 'pending'
          ? workflowSettings.steps?.[nextStep - 1]?.approverTitle || 'Admin'
          : auth.currentUser.displayName || auth.currentUser.email || 'Approver';

      await updateDoc(doc(db, 'requests', decisionTarget.id), {
        currentStep: nextStep,
        status: nextStatus,
        approverName: nextApprover.slice(0, 120),
        decisionNote: decisionNote.trim().slice(0, 400),
        decidedBy: auth.currentUser.uid,
        decidedAt: new Date().toISOString().slice(0, 19),
        updatedAt: serverTimestamp(),
      });

      await writeAuditLog({
        action: decisionKind === 'approve' ? 'APPROVE_REQUEST' : 'REJECT_REQUEST',
        module: 'requests',
        targetId: decisionTarget.id,
        targetLabel: decisionTarget.reqCode,
        details: `${decisionKind === 'approve' ? 'Approved' : 'Rejected'} step ${decisionTarget.currentStep}/${decisionTarget.totalSteps} (next status: ${nextStatus}).`,
        reason: decisionNote.trim() || undefined,
      });

      notify(
        decisionKind === 'approve'
          ? lang === 'km' ? 'បានអនុម័តសំណើជោគជ័យ។' : 'Request approved.'
          : lang === 'km' ? 'បានបដិសេធសំណើ។' : 'Request rejected.'
      );
      setDecisionTarget(null);
      setDecisionNote('');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `requests/${decisionTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {st === 'all' ? t(lang, 'all') : getStatusLabel(lang, st)}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className={BTN_PRIMARY}>
          <Plus className="w-4 h-4" />
          <span>{lang === 'km' ? 'បង្កើតសំណើថ្មី' : 'New Request'}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Code</th>
                <th className="py-3 px-3 whitespace-nowrap">{lang === 'km' ? 'សំណើ' : 'Requested Item'}</th>
                <th className="py-3 px-3 whitespace-nowrap">{lang === 'km' ? 'អ្នកស្នើសុំ' : 'Requester'}</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">{t(lang, 'quantity')}</th>
                <th className="py-3 px-3 whitespace-nowrap">{lang === 'km' ? 'ជំហានអនុម័ត' : 'Approval Step'}</th>
                <th className="py-3 px-3 whitespace-nowrap">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-400">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {req.reqCode}
                      <div className="font-sans text-[11px] text-slate-400">
                        {formatDateTime(req.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-3 min-w-[200px]">
                      <div className="font-medium text-slate-900">{req.itemName}</div>
                      <div className="text-xs text-slate-500 line-clamp-1">{req.justification}</div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{req.requesterName}</div>
                      <div className="text-slate-400">{getMasterName(req.branchId)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                      {req.quantity}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                      <span className="font-mono">
                        {req.currentStep}/{req.totalSteps}
                      </span>
                      {req.approverName && (
                        <span className="ml-1.5 text-slate-400">· {req.approverName}</span>
                      )}
                    </td>
                    <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${getStatusTone(req.status)}`}>
                      {getStatusLabel(lang, req.status)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canApprove && req.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setDecisionTarget(req);
                              setDecisionKind('approve');
                              setDecisionNote('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{lang === 'km' ? 'អនុម័ត' : 'Approve'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDecisionTarget(req);
                              setDecisionKind('reject');
                              setDecisionNote('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{lang === 'km' ? 'បដិសេធ' : 'Reject'}</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {req.decisionNote || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Request Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={lang === 'km' ? 'បង្កើតសំណើឧបករណ៍' : 'Submit Equipment Request'}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" required>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as ItemType)}
                className={SELECT_CLS}
              >
                <option value="asset">Asset</option>
                <option value="accessory">Accessory & Consumable</option>
                <option value="license">Software License</option>
              </select>
            </Field>
            <Field label={t(lang, 'branch')}>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{lang === 'km' && b.nameKm ? b.nameKm : b.name}</option>
                ))}
              </select>
            </Field>
          </div>

          <Field label={lang === 'km' ? 'ជ្រើសរើសពីស្តុក (ស្រេចចិត្ត)' : 'Select from Stock (Optional)'}>
            <select
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                const found = activeItems.find((i) => i.id === e.target.value);
                if (found) {
                  setItemName(found.name);
                  setItemType(found.itemType);
                }
              }}
              className={SELECT_CLS}
            >
              <option value="">—</option>
              {activeItems.map((i) => (
                <option key={i.id} value={i.id}>{i.assetTag} · {i.name}</option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Field label={lang === 'km' ? 'ឈ្មោះសម្ភារៈ' : 'Item Name'} required>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className={INPUT_CLS}
                  required
                />
              </Field>
            </div>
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
          </div>

          <Field label={lang === 'km' ? 'មូលហេតុ និងតម្រូវការ' : 'Justification'} required>
            <textarea
              rows={3}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              className={TEXTAREA_CLS}
              required
            />
          </Field>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Approve / Reject Modal */}
      <Modal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={
          decisionKind === 'approve'
            ? lang === 'km' ? 'អនុម័តសំណើ' : 'Approve Request'
            : lang === 'km' ? 'បដិសេធសំណើ' : 'Reject Request'
        }
        subtitle={decisionTarget ? `${decisionTarget.reqCode} · ${decisionTarget.itemName}` : undefined}
      >
        <form onSubmit={handleDecision} className="space-y-4">
          <p className="text-sm text-slate-600">
            {decisionTarget && (
              <>
                Step {decisionTarget.currentStep} of {decisionTarget.totalSteps} · Qty {decisionTarget.quantity} ·{' '}
                {decisionTarget.requesterName}
              </>
            )}
          </p>
          <Field label={t(lang, 'notes')} required={decisionKind === 'reject'}>
            <textarea
              rows={3}
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder={t(lang, 'reasonPlaceholder')}
              required={decisionKind === 'reject'}
              className={TEXTAREA_CLS}
            />
          </Field>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setDecisionTarget(null)} className={BTN_SECONDARY}>
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className={decisionKind === 'approve' ? BTN_PRIMARY : BTN_DANGER}
            >
              {saving ? t(lang, 'loading') : decisionKind === 'approve' ? 'Approve' : 'Reject'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
