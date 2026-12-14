import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signOut, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseProjectId = firebaseConfig.projectId;
export const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface SecondaryAuthHandle {
  secondaryApp: FirebaseApp;
  secondaryAuth: Auth;
  dispose: () => Promise<void>;
}

export function createSecondaryAuthHandle(label: string): SecondaryAuthHandle {
  const uniqueName = `nimact-secondary-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, uniqueName);
  const secondaryAuth = getAuth(secondaryApp);

  const dispose = async () => {
    try {
      await signOut(secondaryAuth);
    } catch {
      // Ignore signOut errors on secondary cleanup
    }
    try {
      await deleteApp(secondaryApp);
    } catch {
      // Ignore deleteApp errors on secondary cleanup
    }
  };

  return { secondaryApp, secondaryAuth, dispose };
}
