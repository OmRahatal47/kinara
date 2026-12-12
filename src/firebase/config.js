import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

export const firebaseConfig = {
  apiKey: "AIzaSyBl7uc5V0DVu7603NONhhL4Xnpdm5yuvDs",
  authDomain: "kokan-kinara-app.firebaseapp.com",
  projectId: "kokan-kinara-app",
  storageBucket: "kokan-kinara-app.firebasestorage.app",
  messagingSenderId: "476860438944",
  appId: "1:476860438944:web:1b4267f3785482b8b9acc5"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export const USE_FIREBASE_EMULATOR =
  Boolean(import.meta?.env?.VITE_USE_FIREBASE_EMULATOR === 'true') ||
  globalThis.process?.env?.VITE_USE_FIREBASE_EMULATOR === 'true';

let emulatorsConnected = false;
if (USE_FIREBASE_EMULATOR && !emulatorsConnected) {
  emulatorsConnected = true;
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export default app;
