/// <reference lib="webworker" />
// Service Worker für Push-Benachrichtigungen (Firebase Cloud Messaging).
// Die Firebase-Konfiguration kommt über den Query-Parameter ?config=… bei der Registrierung.
import { initializeApp } from "firebase/app";
import { getMessaging } from "firebase/messaging/sw";

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("install", () => {
  void self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Klick auf eine Benachrichtigung: bestehendes App-Fenster nutzen, sonst neu öffnen.
// (Muss vor getMessaging() registriert werden, damit wir den Klick zuerst bekommen.)
self.addEventListener("notificationclick", (event) => {
  type FcmMsg = { fcmOptions?: { link?: string }; fcm_options?: { link?: string } };
  const msg = (event.notification.data as { FCM_MSG?: FcmMsg } | undefined)?.FCM_MSG;
  const link = msg?.fcmOptions?.link ?? msg?.fcm_options?.link;
  if (!link) return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = new URL(link, self.location.origin);
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).origin === url.origin);
      if (existing) {
        await existing.focus();
        await existing.navigate(url.href).catch(() => undefined);
      } else {
        await self.clients.openWindow(url.href);
      }
    })(),
  );
});

try {
  const config = JSON.parse(new URL(self.location.href).searchParams.get("config") ?? "{}");
  initializeApp(config);
  // Nachrichten mit "notification"-Teil zeigt das SDK automatisch an.
  getMessaging();
} catch (err) {
  console.error("Push-Service-Worker konnte nicht starten", err);
}
