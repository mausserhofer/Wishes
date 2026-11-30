import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { doc } from "firebase/firestore";
import { Admin } from "./Admin";
import { useUnread } from "./Chat";
import { Group, PushCard } from "./Group";
import { fb } from "./firebase";
import { navigate, useDoc, useLocation } from "./hooks";
import { onForegroundMessage, pushEnabledFor, pushSupport, refreshPush } from "./push";
import type { Assignment, Member, Settings } from "./types";
import { GiftView, MyWishes } from "./Wishes";

type Tab = "schenken" | "engele" | "gruppe" | "admin";

const BANNER_KEY = "engele.pushBannerDismissed";

export function Home({ user, settings, member }: { user: User; settings: Settings; member: Member }) {
  const { params } = useLocation();
  const drawn = settings.status === "drawn";
  const isAdmin = settings.adminUids.includes(user.uid);

  const tabs: { id: Tab; label: string; icon: string }[] = [
    ...(drawn ? [{ id: "schenken" as const, label: "Ich schenke", icon: "🎁" }] : []),
    { id: "engele", label: "Wünsche", icon: "📝" },
    { id: "gruppe", label: "Gruppe", icon: "🎄" },
    ...(isAdmin ? [{ id: "admin" as const, label: "Admin", icon: "⚙️" }] : []),
  ];
  const requested = params.get("tab") as Tab | null;
  const tab: Tab = tabs.some((t) => t.id === requested) ? requested! : drawn ? "schenken" : "engele";

  // Ungelesene Nachrichten für die Tab-Leiste
  const assignment = useDoc<Assignment>(drawn ? doc(fb().db, "assignments", user.uid) : null);
  const recipientUid = assignment.data?.recipientUid ?? null;
  const unreadEngele = useUnread(user.uid, drawn ? user.uid : null, "santa");
  const unreadSchenken = useUnread(user.uid, recipientUid, "recipient");

  // Push-Token beim Start auffrischen und Vordergrund-Nachrichten anzeigen
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    void refreshPush(user.uid);
    return onForegroundMessage((payload) => {
      const link = payload.fcmOptions?.link ?? "";
      const targetTab = new URL(link || "/", location.origin).searchParams.get("tab");
      const current = new URL(location.href).searchParams.get("tab");
      if (targetTab && targetTab === current) return; // schon sichtbar
      setToast(payload.notification?.title ?? "Neue Nachricht");
    });
  }, [user.uid]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast]);

  const badge = (id: Tab) => (id === "engele" ? unreadEngele : id === "schenken" ? unreadSchenken : 0);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <img src="/icons/icon.svg" alt="" width={36} height={36} />
          <div>
            <h1>{settings.groupName}</h1>
            <p className="muted small">Hallo {member.displayName}!</p>
          </div>
        </div>
      </header>

      <main className="content">
        <PushBanner uid={user.uid} drawn={drawn} />
        {tab === "schenken" && (
          <GiftView uid={user.uid} settings={settings} recipientUid={recipientUid} loading={assignment.loading} />
        )}
        {tab === "engele" && <MyWishes uid={user.uid} settings={settings} />}
        {tab === "gruppe" && <Group user={user} settings={settings} member={member} />}
        {tab === "admin" && isAdmin && <Admin uid={user.uid} settings={settings} />}
      </main>

      <nav className="tabbar" aria-label="Bereiche">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={t.id === tab ? "tab active" : "tab"}
            aria-current={t.id === tab ? "page" : undefined}
            onClick={() => navigate(`/?tab=${t.id}`)}
          >
            <span className="tab-icon" aria-hidden="true">
              {t.icon}
            </span>
            <span>{t.label}</span>
            {badge(t.id) > 0 && <span className="badge">{badge(t.id)}</span>}
          </button>
        ))}
      </nav>

      {toast && (
        <div className="toast" role="status" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}
    </div>
  );
}

function PushBanner({ uid, drawn }: { uid: string; drawn: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(BANNER_KEY) === "1";
    } catch {
      /* egal */
    }
    if (dismissed || pushEnabledFor(uid)) return;
    void pushSupport().then((s) => setShow(s !== "unsupported"));
  }, [uid]);

  if (!show) return null;
  return (
    <div className="banner">
      <PushCard
        uid={uid}
        compact
        intro={
          drawn
            ? "Damit du keine Nachricht von deinem Engele oder Wichtel verpasst:"
            : "Wir sagen dir Bescheid, sobald gezogen wurde:"
        }
        onEnabled={() => setShow(false)}
      />
      <button
        className="link small"
        onClick={() => {
          try {
            localStorage.setItem(BANNER_KEY, "1");
          } catch {
            /* egal */
          }
          setShow(false);
        }}
      >
        Später
      </button>
    </div>
  );
}
