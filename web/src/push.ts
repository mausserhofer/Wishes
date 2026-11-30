import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { deleteToken, getMessaging, getToken, isSupported, onMessage, type MessagePayload } from "firebase/messaging";
import { fb, useEmulators } from "./firebase";

const STORAGE_KEY = "engele.push";

export type PushSupport = "supported" | "ios-needs-install" | "unsupported";

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export async function pushSupport(): Promise<PushSupport> {
  if (isIos() && !isStandalone()) return "ios-needs-install";
  if (!("serviceWorker" in navigator) || !("Notification" in window)) return "unsupported";
  try {
    return (await isSupported()) ? "supported" : "unsupported";
  } catch {
    return "unsupported";
  }
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function registerWorker(): Promise<ServiceWorkerRegistration> {
  const config = encodeURIComponent(JSON.stringify(fb().config));
  await navigator.serviceWorker.register(`/firebase-messaging-sw.js?config=${config}`, { scope: "/" });
  return navigator.serviceWorker.ready;
}

function readState(): { uid: string; tokenId: string } | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    return null;
  }
}

function writeState(state: { uid: string; tokenId: string } | null) {
  try {
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* privater Modus – egal */
  }
}

/** Ist Push für diese Person auf diesem Gerät eingeschaltet? */
export function pushEnabledFor(uid: string): boolean {
  return readState()?.uid === uid && typeof Notification !== "undefined" && Notification.permission === "granted";
}

/** Fragt nach Erlaubnis und registriert das Gerät. Muss aus einem Klick heraus aufgerufen werden. */
export async function enablePush(uid: string): Promise<void> {
  if (useEmulators) throw new Error("Push geht nur in der echten App, nicht im Emulator.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Benachrichtigungen sind blockiert. Bitte in den Browser-/Handy-Einstellungen für diese Seite erlauben."
        : "Ohne Erlaubnis kann ich keine Benachrichtigungen schicken.",
    );
  }
  await saveToken(uid);
}

async function saveToken(uid: string): Promise<void> {
  const registration = await registerWorker();
  const token = await getToken(getMessaging(fb().app), {
    vapidKey: import.meta.env.VITE_FCM_VAPID_KEY || undefined,
    serviceWorkerRegistration: registration,
  });
  const tokenId = await sha256(token);
  const previous = readState();
  if (previous && previous.tokenId !== tokenId) {
    await deleteDoc(doc(fb().db, "pushTokens", previous.tokenId)).catch(() => undefined);
  }
  await setDoc(doc(fb().db, "pushTokens", tokenId), { uid, token, updatedAt: serverTimestamp() });
  writeState({ uid, tokenId });
}

/** Beim App-Start: Token auffrischen, falls Push schon erlaubt war. */
export async function refreshPush(uid: string): Promise<void> {
  const state = readState();
  if (!state || state.uid !== uid || Notification.permission !== "granted") return;
  if ((await pushSupport()) !== "supported") return;
  await saveToken(uid).catch((err) => console.warn("Push-Token konnte nicht aufgefrischt werden", err));
}

export async function disablePush(): Promise<void> {
  const state = readState();
  writeState(null);
  if (state) await deleteDoc(doc(fb().db, "pushTokens", state.tokenId)).catch(() => undefined);
  if (!useEmulators && (await pushSupport()) === "supported") {
    await deleteToken(getMessaging(fb().app)).catch(() => undefined);
  }
}

/** Nachrichten, während die App offen ist (dann zeigt das System nichts an). */
export function onForegroundMessage(cb: (payload: MessagePayload) => void): () => void {
  if (useEmulators || readState() === null) return () => undefined;
  try {
    return onMessage(getMessaging(fb().app), cb);
  } catch {
    return () => undefined;
  }
}
