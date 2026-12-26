import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Ban, CheckCircle2, Edit2, KeyRound, Plus, Search } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  db,
  handleFirestoreError,
  makeId,
  OperationType,
  stripUndefined,
  writeAuditLog,
} from '../../lib/firebase';
import { t } from '../../lib/i18n';
import { getStatusLabel, getStatusTone } from '../../lib/utils';
import type { UserProfile, UserRole } from '../../types';
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT_CLS, Modal, SELECT_CLS } from '../ui/Modal';

export function AdminUsersView() {
  const { lang, users, masterData, getMasterName, refreshAdminUsers, notify, profile: currentUser } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [department, setDepartment] = useState('');
  const [branchId, setBranchId] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const branches = useMemo(() => masterData.filter((m) => m.kind === 'branch'), [masterData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return `${u.displayName} ${u.email} ${u.role} ${u.department || ''}`.toLowerCase().includes(q);
    });
  }, [users, search]);

  const openAdd = () => {
    setEditing(null);
    setDisplayName('');
    setEmail('');
    setRole('staff');
    setDepartment('');
    setBranchId('');
    setPhone('');
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setDisplayName(u.displayName);
    setEmail(u.email);
    setRole(u.role);
    setDepartment(u.department || '');
    setBranchId(u.branchId || '');
    setPhone(u.phone || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !email.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await updateDoc(
          doc(db, 'users', editing.uid),
          stripUndefined({
            displayName: displayName.trim().slice(0, 120),
            role,
            department: department.trim().slice(0, 100),
            branchId: branchId || undefined,
            phone: phone.trim().slice(0, 40),
            updatedAt: serverTimestamp(),
          })
        );
        // Sync admin registry when promoting/demoting
        if (role === 'admin') {
          await setDoc(doc(db, 'admins', editing.uid), {
            email: editing.email,
            grantedBy: currentUser?.uid || 'admin',
            grantedAt: serverTimestamp(),
          });
        }
        await writeAuditLog({
          action: 'UPDATE_USER',
          module: 'admin_users',
          targetId: editing.uid,
          targetLabel: displayName,
          details: `Updated user profile (role: ${role}).`,
        });
        notify(lang === 'km' ? 'បានកែប្រែគណនីអ្នកប្រើ។' : 'User updated.');
      } else {
        const uid = makeId('usr');
        await setDoc(
          doc(db, 'users', uid),
          stripUndefined({
            uid,
            email: email.trim().slice(0, 160),
            displayName: displayName.trim().slice(0, 120),
            role,
            status: 'active',
            department: department.trim().slice(0, 100),
            branchId: branchId || undefined,
            phone: phone.trim().slice(0, 40),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await writeAuditLog({
          action: 'CREATE_USER',
          module: 'admin_users',
          targetId: uid,
          targetLabel: displayName,
          details: `Created user directory entry (${email}, role: ${role}).`,
        });
        notify(lang === 'km' ? 'បានបន្ថែមអ្នកប្រើថ្មី។' : 'User record added.');
      }
      setModalOpen(false);
      await refreshAdminUsers();
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'users');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (u: UserProfile) => {
    if (u.uid === currentUser?.uid) {
      notify(lang === 'km' ? 'មិនអាចបិទគណនីខ្លួនឯងបានទេ។' : 'You cannot disable your own account.', 'error');
      return;
    }
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: nextStatus === 'disabled' ? 'DISABLE_USER' : 'ENABLE_USER',
        module: 'admin_users',
        targetId: u.uid,
        targetLabel: u.displayName,
        details: `Changed account status to ${nextStatus}.`,
      });
      notify(
        nextStatus === 'disabled'
          ? lang === 'km' ? 'បានបិទគណនីអ្នកប្រើ។' : 'Account disabled.'
          : lang === 'km' ? 'បានបើកគណនីអ្នកប្រើ។' : 'Account enabled.'
      );
      await refreshAdminUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleResetPasswordNotice = async (u: UserProfile) => {
    try {
      const ts = new Date().toISOString().slice(0, 19);
      await updateDoc(doc(db, 'users', u.uid), {
        lastResetRequestedAt: ts,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        action: 'RESET_PASSWORD_REQUEST',
        module: 'admin_users',
        targetId: u.uid,
        targetLabel: u.displayName,
        details: `Logged password reset request for ${u.email} (Google Sign-In managed via Google Account security).`,
      });
      notify(
        lang === 'km'
          ? `បានកត់ត្រាសំណើ Reset Password សម្រាប់ ${u.email} (Google Sign-In)។`
          : `Password reset logged for ${u.email}. Accounts using Google Sign-In reset credentials via Google Account settings.`,
        'info'
      );
      await refreshAdminUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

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
        <button type="button" onClick={openAdd} className={BTN_PRIMARY}>
          <Plus className="w-4 h-4" />
          <span>{t(lang, 'add')}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">{lang === 'km' ? 'ឈ្មោះ' : 'User'}</th>
                <th className="py-3 px-3">{t(lang, 'email')}</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">{t(lang, 'department')} / {t(lang, 'branch')}</th>
                <th className="py-3 px-3">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {u.displayName}
                    {u.phone && <div className="text-xs font-normal text-slate-400">{u.phone}</div>}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-3 text-xs font-medium capitalize text-slate-800">{u.role}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">
                    {u.department || '—'} · {getMasterName(u.branchId)}
                  </td>
                  <td className={`py-3 px-3 text-xs font-medium ${getStatusTone(u.status)}`}>
                    {getStatusLabel(lang, u.status)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        title={t(lang, 'edit')}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetPasswordNotice(u)}
                        title={t(lang, 'resetPassword')}
                        className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(u)}
                        title={u.status === 'active' ? t(lang, 'disableAccount') : t(lang, 'enableAccount')}
                        className={`p-1.5 rounded-md ${
                          u.status === 'active'
                            ? 'text-slate-500 hover:text-rose-700 hover:bg-rose-50'
                            : 'text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.status === 'active' ? (
                          <Ban className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(lang, 'edit') : t(lang, 'add')}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label={lang === 'km' ? 'ឈ្មោះពេញ' : 'Full Name'} required>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={INPUT_CLS}
              required
            />
          </Field>
          <Field label={t(lang, 'email')} required>
            <input
              type="email"
              value={email}
              disabled={Boolean(editing)}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLS}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role" required>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className={SELECT_CLS}
              >
                <option value="admin">Admin</option>
                <option value="manager">IT Manager</option>
                <option value="technician">IT Technician</option>
                <option value="staff">Staff</option>
              </select>
            </Field>
            <Field label={t(lang, 'phone')}>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={INPUT_CLS}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'department')}>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={INPUT_CLS}
              />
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
