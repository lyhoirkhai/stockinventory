import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on test/connection is expected under default-deny rules
    return true;
  }
}

export function makeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'id';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

export async function writeAuditLog(params: {
  action: string;
  module: string;
  targetId: string;
  targetLabel: string;
  details: string;
  reason?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const id = makeId('log');
  const payload = stripUndefined({
    id,
    actorId: user.uid,
    actorName: (user.displayName || user.email || 'User').slice(0, 120),
    actorEmail: (user.email || '').slice(0, 160),
    action: params.action.slice(0, 64),
    module: params.module.slice(0, 64),
    targetId: params.targetId.slice(0, 128),
    targetLabel: params.targetLabel.slice(0, 160),
    details: params.details.slice(0, 500),
    reason: params.reason ? params.reason.slice(0, 400) : undefined,
    createdAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch (err) {
    // Do not crash primary user action on audit log denial, still log context
    console.error('Audit log write failed:', err);
  }
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'lyhoirkhai@gmail.com';
export const DEFAULT_AVATAR_URL = '/src/assets/images/avatar_it_admin_1797910005740.jpg';
export const LOGIN_HERO_URL = '/src/assets/images/it_stock_login_hero_1797910006692.jpg';
