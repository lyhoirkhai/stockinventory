export type Language = 'km' | 'en';

export type UserRole = 'admin' | 'manager' | 'technician' | 'staff';
export type UserStatus = 'active' | 'disabled';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
  branchId?: string;
  phone?: string;
  lastResetRequestedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PermissionAction = 'view' | 'create' | 'edit' | 'archive' | 'approve' | 'export' | 'cancel';
export type MenuKey =
  | 'dashboard'
  | 'inventory'
  | 'transactions'
  | 'requests'
  | 'stock_count'
  | 'reports'
  | 'admin';

export type RolePermissions = Record<MenuKey, PermissionAction[]>;

export interface RoleDefinition {
  id: string;
  name: string;
  nameKm: string;
  description: string;
  permissions: RolePermissions;
  updatedAt?: unknown;
}

export type ItemType = 'asset' | 'accessory' | 'license';
export type ItemStatus = 'available' | 'assigned' | 'low_stock' | 'repair' | 'disposed' | 'archived';

export interface InventoryItem {
  id: string;
  itemType: ItemType;
  assetTag: string;
  name: string;
  categoryId?: string;
  brandId?: string;
  vendorId?: string;
  branchId?: string;
  serialNumber?: string;
  model?: string;
  quantity: number;
  minStock: number;
  unit?: string;
  assignedTo?: string;
  status: ItemStatus;
  purchaseDate?: string;
  warrantyExpiry?: string;
  licenseKey?: string;
  totalSeats?: number;
  usedSeats?: number;
  unitCost?: number;
  notes?: string;
  archived: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TransactionType = 'stock_in' | 'stock_out' | 'return' | 'transfer' | 'repair' | 'disposal';
export type TransactionStatus = 'completed' | 'cancelled';

export interface TransactionRecord {
  id: string;
  txCode: string;
  type: TransactionType;
  itemId: string;
  itemName: string;
  assetTag: string;
  quantity: number;
  fromBranchId?: string;
  toBranchId?: string;
  staffId?: string;
  staffName?: string;
  vendorId?: string;
  unitCost?: number;
  referenceNo?: string;
  reason?: string;
  status: TransactionStatus;
  cancelReason?: string;
  editReason?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'fulfilled';

export interface StockRequest {
  id: string;
  reqCode: string;
  requesterId: string;
  requesterName: string;
  branchId?: string;
  itemType: ItemType;
  itemName: string;
  itemId?: string;
  quantity: number;
  justification: string;
  currentStep: number;
  totalSteps: number;
  approverName?: string;
  status: RequestStatus;
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockCountLine {
  itemId: string;
  assetTag: string;
  name: string;
  systemQty: number;
  countedQty: number;
  variance: number;
  note?: string;
}

export interface StockCountSession {
  id: string;
  countCode: string;
  branchId?: string;
  countDate: string;
  status: 'draft' | 'completed';
  totalItems: number;
  matchedItems: number;
  varianceItems: number;
  items: StockCountLine[];
  notes?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MasterDataKind = 'category' | 'brand' | 'vendor' | 'branch' | 'staff';

export interface MasterDataEntry {
  id: string;
  kind: MasterDataKind;
  code: string;
  name: string;
  nameKm?: string;
  contact?: string;
  email?: string;
  phone?: string;
  location?: string;
  department?: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkflowStep {
  stepOrder: number;
  roleName: string;
  approverTitle: string;
  approverEmail: string;
}

export interface SystemSettings {
  id: string;
  companyName?: string;
  assetTagPrefix?: string;
  assetTagDigits?: number;
  defaultMinStock?: number;
  warrantyAlertDays?: number;
  notifyLowStock?: boolean;
  notifyWarranty?: boolean;
  notifyApproval?: boolean;
  requireApproval?: boolean;
  steps?: WorkflowStep[];
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  module: string;
  targetId: string;
  targetLabel: string;
  details: string;
  reason?: string;
  createdAt?: unknown;
}

export type AppRoute =
  | 'dashboard'
  | 'inventory_assets'
  | 'inventory_accessories'
  | 'inventory_licenses'
  | 'tx_stock_in'
  | 'tx_stock_out'
  | 'tx_return'
  | 'tx_transfer'
  | 'tx_repair_disposal'
  | 'requests'
  | 'stock_count'
  | 'reports'
  | 'admin_users'
  | 'admin_roles'
  | 'admin_inventory'
  | 'admin_transactions'
  | 'admin_master_data'
  | 'admin_workflow'
  | 'admin_settings'
  | 'admin_import_export'
  | 'admin_audit_log';
