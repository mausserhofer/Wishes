import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { signOut, updateProfile, type User } from "firebase/auth";
import { collection, doc, orderBy, query, updateDoc } from "firebase/firestore";
import { fb, friendlyError } from "./firebase";
import { useNow, useQuery } from "./hooks";
import { disablePush, enablePush, pushEnabledFor, pushSupport, type PushSupport } from "./push";
import type { Member, Settings } from "./types";
import { countdown, formatDateTime } from "./util";

// "App installieren" (Android/Chrome) – Ereignis früh abfangen
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}
let installPrompt: InstallPromptEvent | null = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e as InstallPromptEvent;
});

export function Group({ user, settings, member }: { user: User; settings: Settings; member: Member }) {
  const { db } = fb();
  const members = useQuery<Member>(query(collection(db, "members"), orderBy("joinedAt", "asc")));
  const now = useNow();
  const drawn = settings.status === "drawn";
  const withWishes = members.data.filter((m) => m.wishesUpdatedAt).length;

  return (
    <>
      <section className="card stack">
        <h2>Ziehung</h2>
        {drawn ? (
          <p>✅ Gezogen am {formatDateTime(settings.drawnAt ?? null)}.</p>
        ) : (
          <p>
            <strong>{formatDateTime(settings.drawAt)}</strong>
            <br />
            <span className="muted">noch {countdown(settings.drawAt, now)}</span>
          </p>
        )}
        {settings.budget && <p className="chip">Budget: {settings.budget}</p>}
      </section>

      <section className="card stack">
        <div className="card-head">
          <h2>Wer ist dabei?</h2>
          <span className="muted small">
            {members.data.length} Personen · {withWishes} mit Wünschen
          </span>
        </div>
        <ul className="people">
          {members.data.map((m) => (
            <li key={m.id}>
              <span className="avatar" aria-hidden="true">
                {m.displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="grow">
                {m.displayName}
                {m.id === user.uid && <span className="muted"> (du)</span>}
              </span>
              <span className={m.wishesUpdatedAt ? "tag ok" : "tag"}>
                {m.wishesUpdatedAt ? "Wünsche ✓" : "noch keine Wünsche"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <h2>Benachrichtigungen</h2>
        <PushCard uid={user.uid} />
        <InstallButton />
      </section>

      <Profile user={user} member={member} />
    </>
  );
}

export function PushCard({
  uid,
  compact,
  intro,
  onEnabled,
}: {
  uid: string;
  compact?: boolean;
  intro?: ReactNode;
  onEnabled?: () => void;
}) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [enabled, setEnabled] = useState(() => pushEnabledFor(uid));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void pushSupport().then(setSupport);
  }, []);

  async function enable() {
    setBusy(true);
    setError("");
    try {
      await enablePush(uid);
      setEnabled(true);
      onEnabled?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    await disablePush();
    setEnabled(false);
    setBusy(false);
  }

  if (support === null) return null;

  if (support === "ios-needs-install") {
    if (compact) {
      return (
        <div className="push compact">
          {intro && <p>{intro}</p>}
          <p>
            📲 Am iPhone zuerst <strong>Teilen</strong> → <strong>„Zum Home-Bildschirm“</strong>, dann die App von
            dort öffnen.
          </p>
        </div>
      );
    }
    return (
      <div className="push">
        {intro && <p>{intro}</p>}
        <p>
          <strong>iPhone/iPad:</strong> Benachrichtigungen gehen nur, wenn die App auf dem Home-Bildschirm liegt:
          unten auf <strong>Teilen</strong> <span aria-hidden="true">⬆️</span> tippen →{" "}
          <strong>„Zum Home-Bildschirm“</strong>. Dann die App von dort öffnen und hier aktivieren.
        </p>
      </div>
    );
  }
  if (support === "unsupported") {
    return compact ? null : <p className="muted">Dieser Browser unterstützt leider keine Benachrichtigungen.</p>;
  }

  return (
    <div className={compact ? "push compact" : "push"}>
      {intro && <p>{intro}</p>}
      {enabled ? (
        <div className="row">
          <span>🔔 Auf diesem Gerät sind Benachrichtigungen an.</span>
          {!compact && (
            <button className="link" onClick={disable} disabled={busy}>
              Ausschalten
            </button>
          )}
        </div>
      ) : (
        <button className="btn btn-primary" onClick={enable} disabled={busy}>
          🔔 Benachrichtigungen aktivieren
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function InstallButton() {
  const [available, setAvailable] = useState(installPrompt !== null);
  useEffect(() => {
    const on = () => setAvailable(true);
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (!available || !installPrompt) return null;
  return (
    <button
      className="btn"
      onClick={async () => {
        await installPrompt?.prompt();
        installPrompt = null;
        setAvailable(false);
      }}
    >
      📲 App auf dem Startbildschirm installieren
    </button>
  );
}

function Profile({ user, member }: { user: User; member: Member }) {
  const [name, setName] = useState(member.displayName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const changed = name.trim() !== member.displayName && name.trim().length > 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await updateDoc(doc(fb().db, "members", user.uid), { displayName: name.trim() });
      await updateProfile(user, { displayName: name.trim() }).catch(() => undefined);
      setMsg("Gespeichert ✓");
    } catch (err) {
      setMsg(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await disablePush();
    await signOut(fb().auth);
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>Ich</h2>
      <label>
        Mein Name in der Gruppe
        <input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        <button className="btn" disabled={!changed || busy}>
          Namen speichern
        </button>
        {msg && <span className="small">{msg}</span>}
      </div>
      <p className="muted small">Angemeldet als {user.email}</p>
      <button type="button" className="link" onClick={logout}>
        Abmelden
      </button>
    </form>
  );
}
