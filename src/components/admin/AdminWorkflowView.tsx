import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Plus, Save, Trash2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { db, handleFirestoreError, OperationType, writeAuditLog } from '../../lib/firebase';
import { t } from '../../lib/i18n';
import type { WorkflowStep } from '../../types';
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT_CLS, SELECT_CLS } from '../ui/Modal';

export function AdminWorkflowView() {
  const { lang, workflowSettings, refreshAll, notify } = useApp();
  const [requireApproval, setRequireApproval] = useState(workflowSettings.requireApproval ?? true);
  const [steps, setSteps] = useState<WorkflowStep[]>(
    workflowSettings.steps?.length
      ? workflowSettings.steps
      : [
          { stepOrder: 1, roleName: 'manager', approverTitle: 'IT Manager', approverEmail: '' },
          { stepOrder: 2, roleName: 'admin', approverTitle: 'System Administrator', approverEmail: '' },
        ]
  );
  const [saving, setSaving] = useState(false);

  const addStep = () => {
    if (steps.length >= 6) return;
    setSteps([
      ...steps,
      { stepOrder: steps.length + 1, roleName: 'manager', approverTitle: '', approverEmail: '' },
    ]);
  };

  const removeStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps(steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, stepOrder: i + 1 })));
  };

  const updateStep = (idx: number, patch: Partial<WorkflowStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'workflow'), {
        id: 'workflow',
        requireApproval,
        steps: steps.map((s, idx) => ({ ...s, stepOrder: idx + 1 })),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: 'UPDATE_WORKFLOW',
        module: 'admin_workflow',
        targetId: 'settings_workflow',
        targetLabel: 'Approval Workflow',
        details: `Updated approval workflow (${steps.length} steps, required: ${requireApproval}).`,
      });
      notify(lang === 'km' ? 'បានរក្សាទុកលំហូរការអនុម័ត។' : 'Workflow settings saved.');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workflow');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-3xl space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'km' ? 'កំណត់ជំហាន និងអ្នកអនុម័ត' : 'Approval Steps & Approvers'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'km'
                ? 'រាល់សំណើឧបករណ៍ថ្មីនឹងឆ្លងកាត់ជំហានអនុម័តតាមលំដាប់ខាងក្រោម។'
                : 'New equipment requests advance through these approval stages in order.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900"
            />
            <span>{lang === 'km' ? 'តម្រូវឱ្យមានការអនុម័ត' : 'Require Approval'}</span>
          </label>
        </div>

        <div className="space-y-3">
          {steps.map((step, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-4 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <div className="sm:col-span-2">
                <div className="text-xs font-medium text-slate-500 mb-1.5">Step</div>
                <div className="h-9 flex items-center font-mono text-sm font-semibold text-slate-900">
                  {String(idx + 1).padStart(2, '0')}
                </div>
              </div>
              <div className="sm:col-span-3">
                <Field label="Role">
                  <select
                    value={step.roleName}
                    onChange={(e) => updateStep(idx, { roleName: e.target.value })}
                    className={SELECT_CLS}
                  >
                    <option value="manager">IT Manager</option>
                    <option value="admin">Admin</option>
                    <option value="technician">IT Technician</option>
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="Approver Title" required>
                  <input
                    type="text"
                    value={step.approverTitle}
                    onChange={(e) => updateStep(idx, { approverTitle: e.target.value })}
                    className={INPUT_CLS}
                    required
                  />
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label={t(lang, 'email')}>
                  <input
                    type="email"
                    value={step.approverEmail}
                    onChange={(e) => updateStep(idx, { approverEmail: e.target.value })}
                    className={INPUT_CLS}
                  />
                </Field>
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => removeStep(idx)}
                  disabled={steps.length <= 1}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30"
                  aria-label="Remove step"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <button type="button" onClick={addStep} disabled={steps.length >= 6} className={BTN_SECONDARY}>
            <Plus className="w-4 h-4" />
            <span>{lang === 'km' ? 'បន្ថែមជំហាន' : 'Add Step'}</span>
          </button>
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            <Save className="w-4 h-4" />
            <span>{saving ? t(lang, 'loading') : t(lang, 'save')}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
