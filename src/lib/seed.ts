import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, stripUndefined, writeAuditLog } from './firebase';
import type { RoleDefinition, RolePermissions } from '../types';

export const DEFAULT_ROLES: Omit<RoleDefinition, 'updatedAt'>[] = [
  {
    id: 'admin',
    name: 'Administrator',
    nameKm: 'អ្នកគ្រប់គ្រងប្រព័ន្ធ',
    description: 'Full access to all modules, settings, user roles, transactions, and audit logs.',
    permissions: {
      dashboard: ['view', 'export'],
      inventory: ['view', 'create', 'edit', 'archive', 'export'],
      transactions: ['view', 'create', 'edit', 'cancel', 'export'],
      requests: ['view', 'create', 'approve', 'export'],
      stock_count: ['view', 'create', 'edit', 'export'],
      reports: ['view', 'export'],
      admin: ['view', 'create', 'edit', 'archive', 'approve', 'cancel', 'export'],
    },
  },
  {
    id: 'manager',
    name: 'IT Manager',
    nameKm: 'ប្រធានផ្នែក IT',
    description: 'Approve requests, manage inventory and stock counts, and export reports.',
    permissions: {
      dashboard: ['view', 'export'],
      inventory: ['view', 'create', 'edit', 'export'],
      transactions: ['view', 'create', 'export'],
      requests: ['view', 'create', 'approve', 'export'],
      stock_count: ['view', 'create', 'edit', 'export'],
      reports: ['view', 'export'],
      admin: [],
    },
  },
  {
    id: 'technician',
    name: 'IT Technician',
    nameKm: 'អ្នកបច្ចេកទេស IT',
    description: 'Log stock movements, assign hardware, and conduct physical stock counts.',
    permissions: {
      dashboard: ['view'],
      inventory: ['view', 'create', 'edit'],
      transactions: ['view', 'create'],
      requests: ['view', 'create'],
      stock_count: ['view', 'create', 'edit'],
      reports: ['view'],
      admin: [],
    },
  },
  {
    id: 'staff',
    name: 'Staff',
    nameKm: 'បុគ្គលិកទូទៅ',
    description: 'View stock availability and submit equipment or license requests.',
    permissions: {
      dashboard: ['view'],
      inventory: ['view'],
      transactions: ['view'],
      requests: ['view', 'create'],
      stock_count: ['view'],
      reports: ['view'],
      admin: [],
    },
  },
];

export function getFallbackPermissions(role: string): RolePermissions {
  return DEFAULT_ROLES.find((r) => r.id === role)?.permissions ?? DEFAULT_ROLES[3].permissions;
}

export async function seedSampleData(): Promise<{ alreadySeeded: boolean; count: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  try {
    const sentinelRef = doc(db, 'meta', 'seeded');
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists() && sentinelSnap.data()?.seeded === true) {
      return { alreadySeeded: true, count: 0 };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'meta/seeded');
  }

  const now = serverTimestamp();
  const batch = writeBatch(db);
  let count = 0;

  // 1. Roles
  for (const role of DEFAULT_ROLES) {
    batch.set(doc(db, 'roles', role.id), { ...role, updatedAt: now });
    count++;
  }

  // 2. Settings (system & workflow)
  batch.set(doc(db, 'settings', 'system'), {
    id: 'system',
    companyName: 'Angkor Enterprise Group',
    assetTagPrefix: 'IT',
    assetTagDigits: 4,
    defaultMinStock: 5,
    warrantyAlertDays: 60,
    notifyLowStock: true,
    notifyWarranty: true,
    notifyApproval: true,
    updatedAt: now,
  });
  count++;

  batch.set(doc(db, 'settings', 'workflow'), {
    id: 'workflow',
    requireApproval: true,
    steps: [
      {
        stepOrder: 1,
        roleName: 'manager',
        approverTitle: 'IT Manager',
        approverEmail: user.email || '',
      },
      {
        stepOrder: 2,
        roleName: 'admin',
        approverTitle: 'System Administrator',
        approverEmail: user.email || '',
      },
    ],
    updatedAt: now,
  });
  count++;

  // 3. Master Data (Categories, Brands, Vendors, Branches, Staff)
  const masterItems = [
    { id: 'cat_laptop', kind: 'category', code: 'LAP', name: 'Laptop', nameKm: 'កុំព្យូទ័រយួរដៃ', status: 'active' },
    { id: 'cat_monitor', kind: 'category', code: 'MON', name: 'Monitor', nameKm: 'អេក្រង់កុំព្យូទ័រ', status: 'active' },
    { id: 'cat_network', kind: 'category', code: 'NET', name: 'Network Equipment', nameKm: 'ឧបករណ៍បណ្ដាញ', status: 'active' },
    { id: 'cat_accessory', kind: 'category', code: 'ACC', name: 'Accessory & Consumable', nameKm: 'គ្រឿងបន្លាស់ និងសម្ភារៈ', status: 'active' },
    { id: 'cat_software', kind: 'category', code: 'SWL', name: 'Software License', nameKm: 'អាជ្ញាប័ណ្ណកម្មវិធី', status: 'active' },
    { id: 'brd_dell', kind: 'brand', code: 'DEL', name: 'Dell', status: 'active' },
    { id: 'brd_apple', kind: 'brand', code: 'APL', name: 'Apple', status: 'active' },
    { id: 'brd_hp', kind: 'brand', code: 'HP', name: 'HP', status: 'active' },
    { id: 'brd_cisco', kind: 'brand', code: 'CSC', name: 'Cisco', status: 'active' },
    { id: 'brd_msft', kind: 'brand', code: 'MSF', name: 'Microsoft', status: 'active' },
    { id: 'vnd_ptc', kind: 'vendor', code: 'PTC', name: 'PTC Computer Co., Ltd', contact: 'Sok Dara', email: 'sales@ptc-kh.example', phone: '023-222-334', status: 'active' },
    { id: 'vnd_ice', kind: 'vendor', code: 'ICE', name: 'ICE Electronics', contact: 'Chanthy Lim', email: 'orders@ice-kh.example', phone: '012-889-120', status: 'active' },
    { id: 'br_hq', kind: 'branch', code: 'HQ', name: 'Phnom Penh HQ', nameKm: 'ស្នាក់ការកណ្ដាល ភ្នំពេញ', location: 'Norodom Blvd, Phnom Penh', status: 'active' },
    { id: 'br_sr', kind: 'branch', code: 'SR', name: 'Siem Reap Branch', nameKm: 'សាខា សៀមរាប', location: 'National Rd 6, Siem Reap', status: 'active' },
    { id: 'br_btb', kind: 'branch', code: 'BTB', name: 'Battambang Branch', nameKm: 'សាខា បាត់ដំបង', location: 'Central District, Battambang', status: 'active' },
    { id: 'stf_dara', kind: 'staff', code: 'STF-001', name: 'Sokha Vann', department: 'Finance', email: 'sokha.vann@company.example', phone: '012-345-678', status: 'active' },
    { id: 'stf_bopha', kind: 'staff', code: 'STF-002', name: 'Bopha Meas', department: 'HR & Admin', email: 'bopha.meas@company.example', phone: '017-456-789', status: 'active' },
    { id: 'stf_rithy', kind: 'staff', code: 'STF-003', name: 'Rithy Chea', department: 'IT Operations', email: 'rithy.chea@company.example', phone: '015-998-221', status: 'active' },
  ];

  for (const m of masterItems) {
    batch.set(doc(db, 'masterData', m.id), stripUndefined({ ...m, createdAt: now, updatedAt: now }));
    count++;
  }

  // 4. Inventory items (Assets, Accessories & Consumables, Software Licenses)
  const addDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const inventoryItems = [
    {
      id: 'inv_ast_001',
      itemType: 'asset',
      assetTag: 'IT-0001',
      name: 'Dell Latitude 5540',
      categoryId: 'cat_laptop',
      brandId: 'brd_dell',
      vendorId: 'vnd_ptc',
      branchId: 'br_hq',
      serialNumber: 'DL5540-KH-8812',
      model: 'Latitude 5540 i7/16GB/512GB',
      quantity: 8,
      minStock: 3,
      unit: 'unit',
      assignedTo: 'Sokha Vann',
      status: 'available',
      purchaseDate: addDays(-340),
      warrantyExpiry: addDays(25),
      unitCost: 1120,
      notes: 'Primary corporate laptop pool',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_ast_002',
      itemType: 'asset',
      assetTag: 'IT-0002',
      name: 'MacBook Pro 14 M3',
      categoryId: 'cat_laptop',
      brandId: 'brd_apple',
      vendorId: 'vnd_ice',
      branchId: 'br_hq',
      serialNumber: 'MBP14-M3-4409',
      model: 'MacBook Pro 14" 16GB/512GB',
      quantity: 3,
      minStock: 2,
      unit: 'unit',
      assignedTo: 'Rithy Chea',
      status: 'assigned',
      purchaseDate: addDays(-210),
      warrantyExpiry: addDays(155),
      unitCost: 1899,
      notes: 'Engineering & design allocation',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_ast_003',
      itemType: 'asset',
      assetTag: 'IT-0003',
      name: 'Dell UltraSharp U2723QE',
      categoryId: 'cat_monitor',
      brandId: 'brd_dell',
      vendorId: 'vnd_ptc',
      branchId: 'br_sr',
      serialNumber: 'DU27-90211',
      model: '27" 4K IPS USB-C Hub',
      quantity: 2,
      minStock: 4,
      unit: 'unit',
      status: 'low_stock',
      purchaseDate: addDays(-320),
      warrantyExpiry: addDays(45),
      unitCost: 540,
      notes: 'Low stock at Siem Reap branch',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_ast_004',
      itemType: 'asset',
      assetTag: 'IT-0004',
      name: 'Cisco Catalyst 2960X-24PS',
      categoryId: 'cat_network',
      brandId: 'brd_cisco',
      vendorId: 'vnd_ptc',
      branchId: 'br_hq',
      serialNumber: 'FCW2240G0A1',
      model: '24-Port PoE+ Switch',
      quantity: 1,
      minStock: 1,
      unit: 'unit',
      status: 'repair',
      purchaseDate: addDays(-680),
      warrantyExpiry: addDays(12),
      unitCost: 1450,
      notes: 'Fan unit replacement pending',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_acc_001',
      itemType: 'accessory',
      assetTag: 'IT-0101',
      name: 'HP 58A Black Toner Cartridge',
      categoryId: 'cat_accessory',
      brandId: 'brd_hp',
      vendorId: 'vnd_ptc',
      branchId: 'br_hq',
      quantity: 4,
      minStock: 6,
      unit: 'box',
      status: 'low_stock',
      purchaseDate: addDays(-35),
      unitCost: 85,
      notes: 'Reorder threshold reached',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_acc_002',
      itemType: 'accessory',
      assetTag: 'IT-0102',
      name: 'USB-C 65W Laptop Adapter',
      categoryId: 'cat_accessory',
      brandId: 'brd_dell',
      vendorId: 'vnd_ice',
      branchId: 'br_hq',
      quantity: 18,
      minStock: 5,
      unit: 'pcs',
      status: 'available',
      purchaseDate: addDays(-60),
      unitCost: 42,
      notes: 'Spare power adapters',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_acc_003',
      itemType: 'accessory',
      assetTag: 'IT-0103',
      name: 'Cat6 Patch Cable 2m',
      categoryId: 'cat_accessory',
      brandId: 'brd_cisco',
      vendorId: 'vnd_ptc',
      branchId: 'br_btb',
      quantity: 3,
      minStock: 10,
      unit: 'pcs',
      status: 'low_stock',
      purchaseDate: addDays(-120),
      unitCost: 6,
      notes: 'Battambang stock room',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_lic_001',
      itemType: 'license',
      assetTag: 'SW-0001',
      name: 'Microsoft 365 Business Standard',
      categoryId: 'cat_software',
      brandId: 'brd_msft',
      vendorId: 'vnd_ptc',
      branchId: 'br_hq',
      licenseKey: 'M365-ENT-XXXX-9921',
      totalSeats: 60,
      usedSeats: 56,
      quantity: 4,
      minStock: 5,
      unit: 'seat',
      status: 'low_stock',
      purchaseDate: addDays(-330),
      warrantyExpiry: addDays(35),
      unitCost: 150,
      notes: 'Annual renewal approaching',
      archived: false,
      createdBy: user.uid,
    },
    {
      id: 'inv_lic_002',
      itemType: 'license',
      assetTag: 'SW-0002',
      name: 'Adobe Creative Cloud Teams',
      categoryId: 'cat_software',
      brandId: 'brd_apple',
      vendorId: 'vnd_ice',
      branchId: 'br_hq',
      licenseKey: 'ADBE-TEAM-XXXX-4102',
      totalSeats: 15,
      usedSeats: 9,
      quantity: 6,
      minStock: 2,
      unit: 'seat',
      status: 'available',
      purchaseDate: addDays(-180),
      warrantyExpiry: addDays(185),
      unitCost: 420,
      notes: 'Marketing & design seats',
      archived: false,
      createdBy: user.uid,
    },
  ];

  for (const item of inventoryItems) {
    batch.set(doc(db, 'inventory', item.id), stripUndefined({ ...item, createdAt: now, updatedAt: now }));
    count++;
  }

  // 5. Sample Transactions
  const sampleTxs = [
    {
      id: 'tx_sample_001',
      txCode: 'TX-2026-0001',
      type: 'stock_in',
      itemId: 'inv_ast_001',
      itemName: 'Dell Latitude 5540',
      assetTag: 'IT-0001',
      quantity: 10,
      toBranchId: 'br_hq',
      vendorId: 'vnd_ptc',
      unitCost: 1120,
      referenceNo: 'PO-2026-104',
      reason: 'Quarterly laptop replenishment',
      status: 'completed',
      createdBy: user.uid,
      createdByName: (user.displayName || user.email || 'Admin').slice(0, 120),
    },
    {
      id: 'tx_sample_002',
      txCode: 'TX-2026-0002',
      type: 'stock_out',
      itemId: 'inv_ast_001',
      itemName: 'Dell Latitude 5540',
      assetTag: 'IT-0001',
      quantity: 2,
      fromBranchId: 'br_hq',
      staffId: 'stf_dara',
      staffName: 'Sokha Vann',
      referenceNo: 'REQ-2026-001',
      reason: 'New hire onboarding (Finance)',
      status: 'completed',
      createdBy: user.uid,
      createdByName: (user.displayName || user.email || 'Admin').slice(0, 120),
    },
    {
      id: 'tx_sample_003',
      txCode: 'TX-2026-0003',
      type: 'transfer',
      itemId: 'inv_ast_003',
      itemName: 'Dell UltraSharp U2723QE',
      assetTag: 'IT-0003',
      quantity: 2,
      fromBranchId: 'br_hq',
      toBranchId: 'br_sr',
      referenceNo: 'TR-2026-019',
      reason: 'Branch workstation upgrade',
      status: 'completed',
      createdBy: user.uid,
      createdByName: (user.displayName || user.email || 'Admin').slice(0, 120),
    },
    {
      id: 'tx_sample_004',
      txCode: 'TX-2026-0004',
      type: 'repair',
      itemId: 'inv_ast_004',
      itemName: 'Cisco Catalyst 2960X-24PS',
      assetTag: 'IT-0004',
      quantity: 1,
      fromBranchId: 'br_hq',
      vendorId: 'vnd_ptc',
      referenceNo: 'RMA-2026-007',
      reason: 'Fan noise and thermal warning',
      status: 'completed',
      createdBy: user.uid,
      createdByName: (user.displayName || user.email || 'Admin').slice(0, 120),
    },
  ];

  for (const tx of sampleTxs) {
    batch.set(doc(db, 'transactions', tx.id), stripUndefined({ ...tx, createdAt: now, updatedAt: now }));
    count++;
  }

  // 6. Sample Requests
  batch.set(doc(db, 'requests', 'req_sample_001'), {
    id: 'req_sample_001',
    reqCode: 'REQ-2026-0001',
    requesterId: user.uid,
    requesterName: (user.displayName || 'IT Operations').slice(0, 120),
    branchId: 'br_sr',
    itemType: 'asset',
    itemName: 'Dell UltraSharp U2723QE',
    itemId: 'inv_ast_003',
    quantity: 3,
    justification: 'Replacement monitors for accounting team expansion at Siem Reap branch.',
    currentStep: 1,
    totalSteps: 2,
    approverName: 'IT Manager',
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  count++;

  // Sentinel
  batch.set(doc(db, 'meta', 'seeded'), {
    seeded: true,
    seededBy: user.uid,
    seededAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
  }

  await writeAuditLog({
    action: 'SEED_DATA',
    module: 'admin_import_export',
    targetId: 'meta_seeded',
    targetLabel: 'Sample Dataset',
    details: `Loaded ${count} initial IT stock records, master data, roles, and settings.`,
  });

  return { alreadySeeded: false, count };
}
