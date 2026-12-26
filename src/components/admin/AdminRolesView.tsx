import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Save } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { db, handleFirestoreError, OperationType, writeAuditLog } from '../../lib/firebase';
import { t } from '../../lib/i18n';
import type { MenuKey, PermissionAction, RoleDefinition } from '../../types';
import { BTN_PRIMARY } from '../ui/Modal';

const MENUS: { key: MenuKey; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'requests', label: 'Requests & Approval' },
  { key: 'stock_count', label: 'Stock Count' },
  { key: 'reports', label: 'Reports' },
  { key: 'admin', label: 'Admin Dashboard' },
];

const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'archive', 'approve', 'cancel', 'export'];

export function AdminRolesView() {
  const { lang, roles, refreshAll, notify } = useApp();
  const [selectedRoleId, setSelectedRoleId] = useState(roles[1]?.id || roles[0]?.id || 'manager');
  const [draftRoles, setDraftRoles] = useState<RoleDefinition[]>(roles);
  const [saving, setSaving] = useState(false);

  const activeRole = draftRoles.find((r) => r.id === selectedRoleId) || draftRoles[0];

  const togglePerm = (menu: MenuKey, action: PermissionAction) => {
    setDraftRoles((prev) =>
      prev.map((r) => {
        if (r.id !== activeRole.id) return r;
        const current = r.permissions[menu] || [];
        const has = current.includes(action);
        const nextList = has ? current.filter((a) => a !== action) : [...current, action];
        return {
          ...r,
          permissions: {
            ...r.permissions,
            [menu]: nextList,
          },
        };
      })
    );
  };

  const handleSave = async () => {
    if (!activeRole) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'roles', activeRole.id), {
        id: activeRole.id,
        name: activeRole.name,
        nameKm: activeRole.nameKm,
        description: activeRole.description,
        permissions: activeRole.permissions,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: 'UPDATE_ROLE_PERMISSIONS',
        module: 'admin_roles',
        targetId: activeRole.id,
        targetLabel: activeRole.name,
        details: `Updated menu and action permissions for ${activeRole.name}.`,
      });
      notify(lang === 'km' ? 'បានរក្សាទុកសិទ្ធិតួនាទីជោគជ័យ។' : 'Role permissions saved.');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `roles/${activeRole.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {draftRoles.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoleId(r.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeRole?.id === r.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {lang === 'km' ? r.nameKm : r.name}
            </button>
          ))}
        </div>
        <button type="button" onClick={handleSave} disabled={saving} className={BTN_PRIMARY}>
          <Save className="w-4 h-4" />
          <span>{saving ? t(lang, 'loading') : t(lang, 'save')}</span>
        </button>
      </div>

      {activeRole && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {activeRole.name} · {activeRole.nameKm}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{activeRole.description}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5 text-left">Menu</th>
                  {ACTIONS.map((a) => (
                    <th key={a} className="py-3 px-3 text-center capitalize">{a}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MENUS.map((m) => (
                  <tr key={m.key} className="hover:bg-slate-50/60">
                    <td className="py-3 px-5 text-sm font-medium text-slate-900 whitespace-nowrap">
                      {m.label}
                    </td>
                    {ACTIONS.map((a) => {
                      const checked = Boolean(activeRole.permissions[m.key]?.includes(a));
                      return (
                        <td key={a} className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePerm(m.key, a)}
                            className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
