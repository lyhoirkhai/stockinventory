import React, { useRef, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Database, Download, FileJson, Upload } from 'lucide-react';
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
import { seedSampleData } from '../../lib/seed';
import { computeInventoryStatus, downloadCsv, downloadJson } from '../../lib/utils';
import type { ItemType } from '../../types';
import { BTN_PRIMARY, BTN_SECONDARY } from '../ui/Modal';

export function AdminImportExportView() {
  const {
    lang,
    inventory,
    transactions,
    requests,
    stockCounts,
    masterData,
    roles,
    systemSettings,
    workflowSettings,
    refreshAll,
    notify,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const exportBackup = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      inventory,
      transactions,
      requests,
      stockCounts,
      masterData,
      roles,
      settings: { system: systemSettings, workflow: workflowSettings },
    };
    downloadJson(`it-stock-backup-${new Date().toISOString().slice(0, 10)}.json`, payload);
    await writeAuditLog({
      action: 'EXPORT_BACKUP',
      module: 'admin_import_export',
      targetId: 'full_backup',
      targetLabel: 'JSON Backup',
      details: `Exported full JSON snapshot (${inventory.length} items, ${transactions.length} transactions).`,
    });
    notify(lang === 'km' ? 'បានទាញយកឯកសារ Backup ជោគជ័យ។' : 'Full JSON backup downloaded.');
  };

  const exportInventoryCsv = () => {
    downloadCsv(
      `it-stock-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ['assetTag', 'itemType', 'name', 'model', 'serialNumber', 'quantity', 'minStock', 'unitCost', 'warrantyExpiry'],
      inventory.map((i) => [
        i.assetTag,
        i.itemType,
        i.name,
        i.model || '',
        i.serialNumber || '',
        i.quantity,
        i.minStock,
        i.unitCost ?? 0,
        i.warrantyExpiry || '',
      ])
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !auth.currentUser) return;
    setImporting(true);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        notify('CSV file must contain a header row and at least one data row.', 'error');
        return;
      }

      const batch = writeBatch(db);
      const dataLines = lines.slice(1, 51); // cap at 50 per import for safety
      let count = 0;

      for (const line of dataLines) {
        const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const [assetTag, itemTypeRaw, name, model, serialNumber, qtyRaw, minRaw, costRaw, warrantyExpiry] = cols;
        if (!assetTag || !name) continue;
        const itemType: ItemType =
          itemTypeRaw === 'accessory' || itemTypeRaw === 'license' ? itemTypeRaw : 'asset';
        const quantity = Math.max(0, Number(qtyRaw) || 0);
        const minStock = Math.max(0, Number(minRaw) || 0);
        const id = makeId('imp');
        const status = computeInventoryStatus({
          archived: false,
          status: 'available',
          quantity,
          minStock,
          itemType,
          totalSeats: itemType === 'license' ? quantity : undefined,
          usedSeats: 0,
        });

        batch.set(
          doc(db, 'inventory', id),
          stripUndefined({
            id,
            itemType,
            assetTag: assetTag.slice(0, 64),
            name: name.slice(0, 160),
            model: model ? model.slice(0, 120) : undefined,
            serialNumber: serialNumber ? serialNumber.slice(0, 100) : undefined,
            quantity,
            minStock,
            unit: itemType === 'license' ? 'seat' : 'unit',
            unitCost: Math.max(0, Number(costRaw) || 0),
            warrantyExpiry: warrantyExpiry ? warrantyExpiry.slice(0, 32) : undefined,
            status,
            archived: false,
            createdBy: auth.currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        count++;
      }

      if (count === 0) {
        notify('No valid rows found in CSV.', 'error');
        return;
      }

      await batch.commit();
      await writeAuditLog({
        action: 'IMPORT_INVENTORY_CSV',
        module: 'admin_import_export',
        targetId: file.name.slice(0, 128),
        targetLabel: file.name,
        details: `Imported ${count} inventory items from CSV.`,
      });
      notify(`Imported ${count} inventory items successfully.`);
      await refreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventory_import');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedSampleData();
      if (res.alreadySeeded) {
        notify('Sample data was already loaded previously.', 'info');
      } else {
        notify(`Loaded ${res.count} starter records.`);
        await refreshAll();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to seed data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-slate-900">
          <FileJson className="w-5 h-5" />
          <h3 className="text-sm font-semibold">
            {lang === 'km' ? 'នាំចេញទិន្នន័យ និង Backup' : 'Export & Full Backup'}
          </h3>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {lang === 'km'
            ? 'ទាញយកទិន្នន័យទាំងអស់ជាឯកសារ JSON Backup ឬនាំចេញបញ្ជីស្តុកជា CSV សម្រាប់ Excel។'
            : 'Download a complete JSON snapshot of all collections or export your inventory ledger as Excel-ready CSV.'}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <button type="button" onClick={exportBackup} className={BTN_PRIMARY}>
            <Download className="w-4 h-4" />
            <span>Download JSON Backup</span>
          </button>
          <button type="button" onClick={exportInventoryCsv} className={BTN_SECONDARY}>
            <Download className="w-4 h-4" />
            <span>Export Inventory CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-slate-900">
          <Upload className="w-5 h-5" />
          <h3 className="text-sm font-semibold">
            {lang === 'km' ? 'នាំចូលទិន្នន័យពី CSV' : 'Import Inventory from CSV'}
          </h3>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Expected columns (max 50 rows per upload):{' '}
          <span className="font-mono text-slate-800">
            assetTag,itemType,name,model,serialNumber,quantity,minStock,unitCost,warrantyExpiry
          </span>
        </p>
        <div className="pt-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className={BTN_SECONDARY}
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? t(lang, 'loading') : 'Choose CSV File'}</span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t(lang, 'loadSampleData')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'km'
                ? 'បញ្ចូលទិន្នន័យគំរូម្តងគត់ (Assets, Accessories, Licenses, Master Data, Transactions)។'
                : 'One-time starter dataset containing sample assets, consumables, software licenses, master data, and transactions.'}
            </p>
          </div>
        </div>
        <button type="button" onClick={handleSeed} disabled={seeding} className={BTN_SECONDARY}>
          <Database className="w-4 h-4" />
          <span>{seeding ? t(lang, 'loading') : t(lang, 'loadSampleData')}</span>
        </button>
      </div>
    </div>
  );
}
