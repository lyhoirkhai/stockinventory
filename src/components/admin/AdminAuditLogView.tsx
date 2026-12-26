import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Search } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { t } from '../../lib/i18n';
import { formatDateTime } from '../../lib/utils';
import type { AuditLog } from '../../types';
import { INPUT_CLS } from '../ui/Modal';

export function AdminAuditLogView() {
  const { lang } = useApp();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150))
        );
        if (mounted) {
          setLogs(snap.docs.map((d) => d.data() as AuditLog));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'auditLogs');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (!q) return true;
      return `${log.action} ${log.module} ${log.actorName} ${log.targetLabel} ${log.details} ${log.reason || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [logs, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'search')}
            className={`${INPUT_CLS} pl-9`}
          />
        </div>
        <span className="text-xs text-slate-500">{t(lang, 'auditReadOnlyNote')}</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'date')}</th>
                <th className="py-3 px-3 whitespace-nowrap">Actor</th>
                <th className="py-3 px-3 whitespace-nowrap">Action</th>
                <th className="py-3 px-3 whitespace-nowrap">Module</th>
                <th className="py-3 px-3 whitespace-nowrap">Target</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {t(lang, 'loading')}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      <div className="font-medium text-slate-900">{log.actorName}</div>
                      <div className="text-slate-400">{log.actorEmail}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {log.module}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {log.targetLabel}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      <div>{log.details}</div>
                      {log.reason && <div className="text-amber-700 mt-0.5">Reason: {log.reason}</div>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
