import { initializeApp } from 'firebase/app';
import type { AppCheck } from 'firebase/app-check';
import { getFirestore } from 'firebase/firestore';
import firebaseConfigFile from '../../firebase-applet-config.json';

const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;
const firebaseConfig = {
  ...firebaseConfigFile,
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseConfigFile.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigFile.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseConfigFile.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigFile.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigFile.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseConfigFile.appId,
  firestoreDatabaseId: env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || firebaseConfigFile.firestoreDatabaseId,
};

export const firebaseApp = initializeApp(firebaseConfig);
export let firebaseAppCheck: AppCheck | null = null;
let firebaseAppCheckPromise: Promise<AppCheck | null> | null = null;

export async function getFirebaseAppCheck(): Promise<AppCheck | null> {
  if (firebaseAppCheck) return firebaseAppCheck;
  if (!env.VITE_FIREBASE_APPCHECK_SITE_KEY) return null;

  firebaseAppCheckPromise ||= import('firebase/app-check')
    .then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
      firebaseAppCheck = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaV3Provider(env.VITE_FIREBASE_APPCHECK_SITE_KEY!),
        isTokenAutoRefreshEnabled: true
      });
      return firebaseAppCheck;
    })
    .catch((error) => {
      firebaseAppCheckPromise = null;
      console.warn('Firebase App Check failed to initialize:', error);
      return null;
    });

  return firebaseAppCheckPromise;
}
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId); /* CRITICAL: The app will break without this line */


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
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

