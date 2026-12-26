import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Edit2, Plus, Trash2 } from 'lucide-react';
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
import type { MasterDataEntry, MasterDataKind } from '../../types';
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT_CLS, Modal, SELECT_CLS } from '../ui/Modal';

const KINDS: { key: MasterDataKind; label: string }[] = [
  { key: 'category', label: 'Category' },
  { key: 'brand', label: 'Brand' },
  { key: 'vendor', label: 'Vendor' },
  { key: 'branch', label: 'Branch' },
  { key: 'staff', label: 'Staff' },
];

export function AdminMasterDataView() {
  const { lang, masterData, refreshAll, notify } = useApp();
  const [kind, setKind] = useState<MasterDataKind>('category');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterDataEntry | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [nameKm, setNameKm] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [saving, setSaving] = useState(false);

  const list = useMemo(() => masterData.filter((m) => m.kind === kind), [masterData, kind]);

  const openAdd = () => {
    setEditing(null);
    setCode('');
    setName('');
    setNameKm('');
    setContact('');
    setEmail('');
    setPhone('');
    setLocation('');
    setDepartment('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (m: MasterDataEntry) => {
    setEditing(m);
    setCode(m.code);
    setName(m.name);
    setNameKm(m.nameKm || '');
    setContact(m.contact || '');
    setEmail(m.email || '');
    setPhone(m.phone || '');
    setLocation(m.location || '');
    setDepartment(m.department || '');
    setStatus(m.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setSaving(true);
    try {
      const payload = stripUndefined({
        code: code.trim().slice(0, 40),
        name: name.trim().slice(0, 140),
        nameKm: nameKm.trim() || undefined,
        contact: contact.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        location: location.trim() || undefined,
        department: department.trim() || undefined,
        status,
        updatedAt: serverTimestamp(),
      });

      if (editing) {
        await updateDoc(doc(db, 'masterData', editing.id), payload);
        await writeAuditLog({
          action: 'UPDATE_MASTER_DATA',
          module: 'admin_master_data',
          targetId: editing.id,
          targetLabel: `${kind}: ${name}`,
          details: `Updated ${kind} entry (${code}).`,
        });
        notify(lang === 'km' ? 'បានកែប្រែទិន្នន័យមេ។' : 'Master data updated.');
      } else {
        const id = makeId(kind.slice(0, 3));
        await setDoc(doc(db, 'masterData', id), {
          ...payload,
          id,
          kind,
          createdAt: serverTimestamp(),
        });
        await writeAuditLog({
          action: 'CREATE_MASTER_DATA',
          module: 'admin_master_data',
          targetId: id,
          targetLabel: `${kind}: ${name}`,
          details: `Added ${kind} entry (${code}).`,
        });
        notify(lang === 'km' ? 'បានបន្ថែមទិន្នន័យមេ។' : 'Master data added.');
      }

      setModalOpen(false);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'masterData');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: MasterDataEntry) => {
    try {
      await deleteDoc(doc(db, 'masterData', m.id));
      await writeAuditLog({
        action: 'DELETE_MASTER_DATA',
        module: 'admin_master_data',
        targetId: m.id,
        targetLabel: `${m.kind}: ${m.name}`,
        details: `Deleted ${m.kind} record (${m.code}).`,
      });
      notify(lang === 'km' ? 'បានលុបទិន្នន័យ។' : 'Entry deleted.');
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `masterData/${m.id}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              onClick={() => setKind(k.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                kind === k.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {k.label}
            </button>
          ))}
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
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-3">Name</th>
                <th className="py-3 px-3">Details</th>
                <th className="py-3 px-3">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-400">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                list.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{m.code}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{m.name}</div>
                      {m.nameKm && <div className="text-xs text-slate-500">{m.nameKm}</div>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {[m.contact, m.department, m.location, m.phone, m.email].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className={`py-3 px-3 text-xs font-medium ${getStatusTone(m.status)}`}>
                      {getStatusLabel(lang, m.status)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editing ? t(lang, 'edit') : t(lang, 'add')} · ${kind.toUpperCase()}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" required>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
                required
              />
            </Field>
            <Field label={t(lang, 'status')}>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className={SELECT_CLS}
              >
                <option value="active">{t(lang, 'stActive')}</option>
                <option value="inactive">{t(lang, 'stInactive')}</option>
              </select>
            </Field>
          </div>
          <Field label="Name (English)" required>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLS} required />
          </Field>
          {(kind === 'category' || kind === 'branch') && (
            <Field label="Name (ខ្មែរ)">
              <input type="text" value={nameKm} onChange={(e) => setNameKm(e.target.value)} className={INPUT_CLS} />
            </Field>
          )}
          {kind === 'branch' && (
            <Field label={t(lang, 'location')}>
              <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className={INPUT_CLS} />
            </Field>
          )}
          {kind === 'staff' && (
            <Field label={t(lang, 'department')}>
              <input type="text" value={department} onChange={(e) => setDepartment(e.target.value)} className={INPUT_CLS} />
            </Field>
          )}
          {(kind === 'vendor' || kind === 'staff') && (
            <div className="grid grid-cols-2 gap-3">
              {kind === 'vendor' && (
                <Field label="Contact Person">
                  <input type="text" value={contact} onChange={(e) => setContact(e.target.value)} className={INPUT_CLS} />
                </Field>
              )}
              <Field label={t(lang, 'phone')}>
                <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={INPUT_CLS} />
              </Field>
              <Field label={t(lang, 'email')}>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT_CLS} />
              </Field>
            </div>
          )}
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
