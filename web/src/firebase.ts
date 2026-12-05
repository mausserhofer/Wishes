import { initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, initializeFirestore, type Firestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from "firebase/functions";

/** Muss zur Region in functions/src/index.ts passen. */
const REGION = "europe-west1";

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === "true";

interface Services {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
  config: FirebaseOptions;
}

let services: Services | undefined;

/** Zugriff auf die Firebase-Dienste (nach initFirebase()). */
export function fb(): Services {
  if (!services) throw new Error("Firebase ist noch nicht initialisiert.");
  return services;
}

/**
 * Lädt die Firebase-Konfiguration. Auf Firebase Hosting liefert
 * /__/firebase/init.json sie automatisch – es muss nichts eingetragen werden.
 */
async function loadConfig(): Promise<FirebaseOptions> {
  if (useEmulators) {
    const projectId = import.meta.env.VITE_PROJECT_ID || "demo-engele";
    return { apiKey: "demo-api-key", projectId, authDomain: `${projectId}.firebaseapp.com`, appId: "demo-app" };
  }
  if (import.meta.env.VITE_FIREBASE_CONFIG) {
    return JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG) as FirebaseOptions;
  }
  const res = await fetch("/__/firebase/init.json");
  if (!res.ok) throw new Error("Firebase-Konfiguration nicht gefunden (/__/firebase/init.json).");
  return (await res.json()) as FirebaseOptions;
}

export async function initFirebase(): Promise<void> {
  const config = await loadConfig();
  const app = initializeApp(config);
  const auth = getAuth(app);
  auth.languageCode = "de";
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  const functions = getFunctions(app, REGION);

  if (useEmulators) {
    const host = location.hostname;
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
    connectFunctionsEmulator(functions, host, 5001);
  }
  services = { app, auth, db, functions, config };
}

/** Aufruf einer Cloud Function mit verständlicher Fehlermeldung. */
export async function callFn<T = unknown, R = unknown>(name: string, data?: T, timeoutMs?: number): Promise<R> {
  try {
    const res = await httpsCallable<T, R>(fb().functions, name, timeoutMs ? { timeout: timeoutMs } : undefined)(data as T);
    return res.data;
  } catch (err) {
    throw new Error(friendlyError(err));
  }
}

export function friendlyError(err: unknown): string {
  const e = err as { code?: string; message?: string };
  switch (e?.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "E-Mail oder Passwort stimmt nicht.";
    case "auth/email-already-in-use":
      return "Für diese E-Mail gibt es schon ein Konto – bitte anmelden.";
    case "auth/weak-password":
      return "Das Passwort braucht mindestens 6 Zeichen.";
    case "auth/invalid-email":
      return "Diese E-Mail-Adresse sieht nicht richtig aus.";
    case "auth/too-many-requests":
      return "Zu viele Versuche – bitte kurz warten.";
    case "auth/network-request-failed":
    case "functions/unavailable":
    case "unavailable":
      return "Keine Verbindung – bist du online?";
    case "permission-denied":
      return "Dafür fehlen dir die Rechte.";
  }
  // Fehlermeldungen aus den Cloud Functions sind schon deutsch.
  if (e?.code?.startsWith("functions/") && e.message) return e.message;
  return e?.message || "Da ist etwas schiefgegangen.";
}
