import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Save } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { db, handleFirestoreError, OperationType, writeAuditLog } from '../../lib/firebase';
import { t } from '../../lib/i18n';
import { generateCode } from '../../lib/utils';
import { BTN_PRIMARY, Field, INPUT_CLS } from '../ui/Modal';

export function AdminSettingsView() {
  const { lang, systemSettings, refreshAll, notify } = useApp();
  const [companyName, setCompanyName] = useState(systemSettings.companyName || 'IT Stock Management');
  const [assetTagPrefix, setAssetTagPrefix] = useState(systemSettings.assetTagPrefix || 'IT');
  const [assetTagDigits, setAssetTagDigits] = useState(systemSettings.assetTagDigits || 4);
  const [defaultMinStock, setDefaultMinStock] = useState(systemSettings.defaultMinStock ?? 5);
  const [warrantyAlertDays, setWarrantyAlertDays] = useState(systemSettings.warrantyAlertDays ?? 60);
  const [notifyLowStock, setNotifyLowStock] = useState(systemSettings.notifyLowStock ?? true);
  const [notifyWarranty, setNotifyWarranty] = useState(systemSettings.notifyWarranty ?? true);
  const [notifyApproval, setNotifyApproval] = useState(systemSettings.notifyApproval ?? true);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'system'), {
        id: 'system',
        companyName: companyName.trim().slice(0, 140),
        assetTagPrefix: assetTagPrefix.trim().toUpperCase().slice(0, 20) || 'IT',
        assetTagDigits: Math.min(8, Math.max(3, Number(assetTagDigits))),
        defaultMinStock: Math.max(0, Number(defaultMinStock)),
        warrantyAlertDays: Math.max(1, Number(warrantyAlertDays)),
        notifyLowStock,
        notifyWarranty,
        notifyApproval,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: 'UPDATE_SETTINGS',
        module: 'admin_settings',
        targetId: 'settings_system',
        targetLabel: 'System Settings',
        details: `Updated prefix=${assetTagPrefix}, minStock=${defaultMinStock}, warrantyDays=${warrantyAlertDays}.`,
      });
      notify(lang === 'km' ? 'បានរក្សាទុកការកំណត់ប្រព័ន្ធ។' : 'System settings saved.');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/system');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          {lang === 'km' ? 'Asset Tag និងស្តុកអប្បបរមា' : 'Asset Tag & Stock Thresholds'}
        </h3>
        <Field label="Organization Name">
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className={INPUT_CLS}
          />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Asset Tag Prefix">
            <input
              type="text"
              value={assetTagPrefix}
              onChange={(e) => setAssetTagPrefix(e.target.value.toUpperCase())}
              className={`${INPUT_CLS} font-mono`}
            />
          </Field>
          <Field label="Tag Number Digits">
            <input
              type="number"
              min={3}
              max={8}
              value={assetTagDigits}
              onChange={(e) => setAssetTagDigits(Number(e.target.value))}
              className={`${INPUT_CLS} font-mono tabular-nums`}
            />
          </Field>
        </div>
        <div className="text-xs text-slate-500">
          Preview:{' '}
          <span className="font-mono font-semibold text-slate-900">
            {generateCode(assetTagPrefix || 'IT', 1, Math.min(8, Math.max(3, assetTagDigits)))}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <Field label="Default Minimum Stock">
            <input
              type="number"
              min={0}
              value={defaultMinStock}
              onChange={(e) => setDefaultMinStock(Number(e.target.value))}
              className={`${INPUT_CLS} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Warranty Alert Window (Days)">
            <input
              type="number"
              min={1}
              value={warrantyAlertDays}
              onChange={(e) => setWarrantyAlertDays(Number(e.target.value))}
              className={`${INPUT_CLS} font-mono tabular-nums`}
            />
          </Field>
        </div>
      </div>

      <div className="pt-5 border-t border-slate-200 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          {lang === 'km' ? 'ការជូនដំណឹង (Notifications)' : 'Alert & Notification Rules'}
        </h3>
        {[
          { label: 'Notify on low stock threshold', checked: notifyLowStock, set: setNotifyLowStock },
          { label: 'Notify on upcoming warranty expiry', checked: notifyWarranty, set: setNotifyWarranty },
          { label: 'Notify on new approval requests', checked: notifyApproval, set: setNotifyApproval },
        ].map((item) => (
          <label key={item.label} className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.set(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900"
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      <div className="pt-4 border-t border-slate-200 flex justify-end">
        <button type="submit" disabled={saving} className={BTN_PRIMARY}>
          <Save className="w-4 h-4" />
          <span>{saving ? t(lang, 'loading') : t(lang, 'save')}</span>
        </button>
      </div>
    </form>
  );
}
