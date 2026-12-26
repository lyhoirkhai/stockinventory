import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  stripUndefined,
  testConnection,
  writeAuditLog,
} from '../lib/firebase';
import { DEFAULT_ROLES, getFallbackPermissions } from '../lib/seed';
import type {
  InventoryItem,
  Language,
  MasterDataEntry,
  MenuKey,
  PermissionAction,
  RoleDefinition,
  StockCountSession,
  StockRequest,
  SystemSettings,
  TransactionRecord,
  UserProfile,
} from '../types';

export interface ToastMessage {
  id: number;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isDisabled: boolean;
  lang: Language;
  setLang: (lang: Language) => void;
  signIn: () => Promise<void>;
  logOut: () => Promise<void>;
  authError: string | null;
  loadingData: boolean;
  can: (menu: MenuKey, action: PermissionAction) => boolean;

  // Collections
  inventory: InventoryItem[];
  transactions: TransactionRecord[];
  requests: StockRequest[];
  stockCounts: StockCountSession[];
  masterData: MasterDataEntry[];
  roles: RoleDefinition[];
  users: UserProfile[];
  systemSettings: SystemSettings;
  workflowSettings: SystemSettings;

  // Lookup helpers
  getMasterName: (id?: string) => string;
  refreshAll: () => Promise<void>;
  refreshAdminUsers: () => Promise<void>;

  // Toast
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: number) => void;
}

const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: 'system',
  companyName: 'IT Stock Management',
  assetTagPrefix: 'IT',
  assetTagDigits: 4,
  defaultMinStock: 5,
  warrantyAlertDays: 60,
  notifyLowStock: true,
  notifyWarranty: true,
  notifyApproval: true,
};

const DEFAULT_WORKFLOW_SETTINGS: SystemSettings = {
  id: 'workflow',
  requireApproval: true,
  steps: [
    { stepOrder: 1, roleName: 'manager', approverTitle: 'IT Manager', approverEmail: '' },
    { stepOrder: 2, roleName: 'admin', approverTitle: 'System Administrator', approverEmail: '' },
  ],
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminFlag, setAdminFlag] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('it_stock_lang');
      return saved === 'en' || saved === 'km' ? saved : 'km';
    } catch {
      return 'km';
    }
  });

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem('it_stock_lang', next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [requests, setRequests] = useState<StockRequest[]>([]);
  const [stockCounts, setStockCounts] = useState<StockCountSession[]>([]);
  const [masterData, setMasterData] = useState<MasterDataEntry[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>(DEFAULT_ROLES);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [workflowSettings, setWorkflowSettings] = useState<SystemSettings>(DEFAULT_WORKFLOW_SETTINGS);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Boot connection check once
  useEffect(() => {
    void testConnection();
  }, []);

  // Ensure signed-in user profile and admin check
  const hydrateUserProfile = useCallback(async (user: User): Promise<{ prof: UserProfile; isAdminUser: boolean }> => {
    const isBootstrapped = user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
    let isAdminUser = isBootstrapped;

    if (!isAdminUser) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        if (adminSnap.exists()) isAdminUser = true;
      } catch {
        // Non-admins get denied or not found; ignore safely
      }
    }

    const userRef = doc(db, 'users', user.uid);
    let prof: UserProfile;
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        prof = snap.data() as UserProfile;
        if (isBootstrapped && prof.role !== 'admin') {
          try {
            await updateDoc(userRef, { role: 'admin', status: 'active', updatedAt: serverTimestamp() });
            prof = { ...prof, role: 'admin', status: 'active' };
          } catch {
            // Keep loaded profile
          }
        }
      } else {
        const newProfile = stripUndefined({
          uid: user.uid,
          email: user.email || '',
          displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
          role: isBootstrapped ? 'admin' : 'staff',
          status: 'active',
          department: isBootstrapped ? 'IT Administration' : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(userRef, newProfile);
        prof = {
          uid: user.uid,
          email: user.email || '',
          displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
          role: isBootstrapped ? 'admin' : 'staff',
          status: 'active',
          department: isBootstrapped ? 'IT Administration' : '',
        };
        await writeAuditLog({
          action: 'USER_REGISTERED',
          module: 'auth',
          targetId: user.uid,
          targetLabel: prof.displayName,
          details: `First sign-in profile created (${prof.role}).`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }

    if (isBootstrapped) {
      try {
        const aRef = doc(db, 'admins', user.uid);
        const aSnap = await getDoc(aRef);
        if (!aSnap.exists()) {
          await setDoc(aRef, {
            email: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
            grantedBy: 'system',
            grantedAt: serverTimestamp(),
          });
        }
      } catch {
        // Admin check already satisfied via bootstrapped email
      }
    }

    return { prof, isAdminUser };
  }, []);

  const refreshAdminUsers = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(150)));
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setUsers(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }, [firebaseUser]);

  const loadOperationalData = useCallback(
    async (user: User, prof: UserProfile, isAdminUser: boolean) => {
      if (prof.status === 'disabled' && !isAdminUser) return;
      setLoadingData(true);
      try {
        const reqQuery =
          isAdminUser || prof.role === 'manager'
            ? query(collection(db, 'requests'), orderBy('createdAt', 'desc'), limit(100))
            : query(
                collection(db, 'requests'),
                where('requesterId', '==', user.uid),
                limit(100)
              );

        const [invSnap, txSnap, reqSnap, scSnap, mdSnap, roleSnap, sysSnap, wfSnap] = await Promise.all([
          getDocs(query(collection(db, 'inventory'), limit(200))),
          getDocs(query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(150))),
          getDocs(reqQuery),
          getDocs(query(collection(db, 'stockCounts'), orderBy('createdAt', 'desc'), limit(50))),
          getDocs(query(collection(db, 'masterData'), limit(200))),
          getDocs(query(collection(db, 'roles'), limit(20))),
          getDoc(doc(db, 'settings', 'system')),
          getDoc(doc(db, 'settings', 'workflow')),
        ]);

        const invList = invSnap.docs
          .map((d) => d.data() as InventoryItem)
          .sort((a, b) => a.assetTag.localeCompare(b.assetTag));
        setInventory(invList);

        setTransactions(txSnap.docs.map((d) => d.data() as TransactionRecord));
        setRequests(reqSnap.docs.map((d) => d.data() as StockRequest));
        setStockCounts(scSnap.docs.map((d) => d.data() as StockCountSession));
        setMasterData(mdSnap.docs.map((d) => d.data() as MasterDataEntry));

        if (roleSnap.docs.length > 0) {
          setRoles(roleSnap.docs.map((d) => d.data() as RoleDefinition));
        } else {
          setRoles(DEFAULT_ROLES);
        }

        if (sysSnap.exists()) {
          setSystemSettings({ ...DEFAULT_SYSTEM_SETTINGS, ...(sysSnap.data() as SystemSettings) });
        }
        if (wfSnap.exists()) {
          setWorkflowSettings({ ...DEFAULT_WORKFLOW_SETTINGS, ...(wfSnap.data() as SystemSettings) });
        }

        if (isAdminUser) {
          const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
          const userList = usersSnap.docs.map((d) => d.data() as UserProfile);
          userList.sort((a, b) => a.displayName.localeCompare(b.displayName));
          setUsers(userList);
        }
      } catch (err) {
        console.error('Data load error:', err);
        notify('Unable to load some records from Firestore.', 'error');
      } finally {
        setLoadingData(false);
      }
    },
    [notify]
  );

  const refreshAll = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    await loadOperationalData(firebaseUser, profile, adminFlag);
  }, [firebaseUser, profile, adminFlag, loadOperationalData]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      if (!user) {
        setFirebaseUser(null);
        setProfile(null);
        setAdminFlag(false);
        setInventory([]);
        setTransactions([]);
        setRequests([]);
        setStockCounts([]);
        setMasterData([]);
        setUsers([]);
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      try {
        const { prof, isAdminUser } = await hydrateUserProfile(user);
        setProfile(prof);
        setAdminFlag(isAdminUser);
        setAuthReady(true);
        await loadOperationalData(user, prof, isAdminUser);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to initialize user profile.');
        setAuthReady(true);
      }
    });
    return unsub;
  }, [hydrateUserProfile, loadOperationalData]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
    }
  }, []);

  const logOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const isAdmin = adminFlag || profile?.role === 'admin';
  const isDisabled = !isAdmin && profile?.status === 'disabled';

  const can = useCallback(
    (menu: MenuKey, action: PermissionAction): boolean => {
      if (isAdmin) return true;
      const roleKey = profile?.role || 'staff';
      const def = roles.find((r) => r.id === roleKey);
      const perms = def?.permissions ?? getFallbackPermissions(roleKey);
      return Boolean(perms[menu]?.includes(action));
    },
    [isAdmin, profile, roles]
  );

  const masterLookup = useMemo(() => {
    const map = new Map<string, MasterDataEntry>();
    for (const m of masterData) map.set(m.id, m);
    return map;
  }, [masterData]);

  const getMasterName = useCallback(
    (id?: string): string => {
      if (!id) return '—';
      const item = masterLookup.get(id);
      if (!item) return id;
      return lang === 'km' && item.nameKm ? item.nameKm : item.name;
    },
    [masterLookup, lang]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      authReady,
      firebaseUser,
      profile,
      isAdmin,
      isDisabled,
      lang,
      setLang,
      signIn,
      logOut,
      authError,
      loadingData,
      can,
      inventory,
      transactions,
      requests,
      stockCounts,
      masterData,
      roles,
      users,
      systemSettings,
      workflowSettings,
      getMasterName,
      refreshAll,
      refreshAdminUsers,
      notify,
      toasts,
      dismissToast,
    }),
    [
      authReady,
      firebaseUser,
      profile,
      isAdmin,
      isDisabled,
      lang,
      setLang,
      signIn,
      logOut,
      authError,
      loadingData,
      can,
      inventory,
      transactions,
      requests,
      stockCounts,
      masterData,
      roles,
      users,
      systemSettings,
      workflowSettings,
      getMasterName,
      refreshAll,
      refreshAdminUsers,
      notify,
      toasts,
      dismissToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
