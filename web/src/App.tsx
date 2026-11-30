import { useState, type FormEvent } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { doc } from "firebase/firestore";
import { callFn, fb, friendlyError } from "./firebase";
import { useAuthUser, useDoc } from "./hooks";
import { Home } from "./Home";
import type { Member, Settings } from "./types";

const INVITE_KEY = "engele.invite";

// Einladungslink /join/<code> merken – auch über die Anmeldung hinweg.
const joinMatch = location.pathname.match(/^\/join\/([a-z0-9]+)/i);
if (joinMatch) {
  try {
    localStorage.setItem(INVITE_KEY, joinMatch[1].toLowerCase());
  } catch {
    /* egal */
  }
  history.replaceState(null, "", "/");
}

function storedInvite(): string {
  try {
    return localStorage.getItem(INVITE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function App() {
  const user = useAuthUser();
  if (user === undefined) return <Splash />;
  if (!user) return <Login />;
  return <Gate key={user.uid} user={user} />;
}

function Gate({ user }: { user: User }) {
  const { db } = fb();
  const settings = useDoc<Settings>(doc(db, "settings", "main"));
  const member = useDoc<Member>(doc(db, "members", user.uid));

  if (settings.error || member.error) {
    return (
      <Shell>
        <div className="card">
          <h2>Verbindungsproblem</h2>
          <p>{friendlyError(settings.error ?? member.error)}</p>
          <button className="btn" onClick={() => location.reload()}>
            Neu laden
          </button>
        </div>
      </Shell>
    );
  }
  if (settings.loading || member.loading) return <Splash />;
  if (!settings.data) return <Setup user={user} />;
  if (!member.data) return <Join user={user} settings={settings.data} />;
  return <Home user={user} settings={settings.data} member={member.data} />;
}

export function Splash() {
  return (
    <main className="center-screen" aria-busy="true">
      <div className="splash">
        <img src="/icons/icon.svg" alt="" width={72} height={72} />
        <p className="muted">Lädt …</p>
      </div>
    </main>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="center-screen">
      <div className="narrow">
        <header className="brand">
          <img src="/icons/icon.svg" alt="" width={56} height={56} />
          <h1>Engele Bengele</h1>
        </header>
        {children}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------

function Login() {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const invited = storedInvite() !== "";

  async function google() {
    setError("");
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(fb().auth, provider);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(fb().auth, provider);
      } else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(friendlyError(err));
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const { auth } = fb();
      if (mode === "reset") {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo("Wir haben dir eine E-Mail zum Zurücksetzen geschickt.");
        setMode("login");
      } else if (mode === "signup") {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="card">
        <p className="lead">
          {invited
            ? "Du wurdest eingeladen! Melde dich an, um mitzumachen."
            : "Wünsche aufschreiben, Engele ziehen, heimlich schenken."}
        </p>

        <button className="btn btn-google" onClick={google} type="button">
          <GoogleIcon /> Mit Google anmelden
        </button>

        <div className="divider">
          <span>oder mit E-Mail</span>
        </div>

        <form onSubmit={submit} className="stack">
          <label>
            E-Mail
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {mode !== "reset" && (
            <label>
              Passwort
              <input
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {error && <p className="error">{error}</p>}
          {info && <p className="success">{info}</p>}
          <button className="btn btn-primary" disabled={busy}>
            {mode === "login" ? "Anmelden" : mode === "signup" ? "Konto erstellen" : "Link schicken"}
          </button>
        </form>

        <div className="row-links">
          {mode === "login" ? (
            <>
              <button className="link" onClick={() => setMode("signup")}>
                Neu hier? Konto erstellen
              </button>
              <button className="link" onClick={() => setMode("reset")}>
                Passwort vergessen?
              </button>
            </>
          ) : (
            <button className="link" onClick={() => setMode("login")}>
              Zurück zur Anmeldung
            </button>
          )}
        </div>
      </div>
    </Shell>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Wie sollen dich die anderen sehen?
      <input
        required
        maxLength={40}
        placeholder="z. B. Oma Resi"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

async function rememberName(user: User, name: string) {
  if (user.displayName !== name) await updateProfile(user, { displayName: name }).catch(() => undefined);
}

function Setup({ user }: { user: User }) {
  const [name, setName] = useState(user.displayName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await rememberName(user, name.trim());
      await callFn("setupGroup", { displayName: name.trim() });
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <Shell>
      <form className="card stack" onSubmit={submit}>
        <h2>Willkommen! 🎄</h2>
        <p>
          Die Gruppe ist noch nicht eingerichtet. Wenn du jetzt weitermachst, wirst du <strong>Admin</strong>:
          Du bekommst den Einladungslink, legst die Paare fest und kannst den Ziehungstermin ändern.
        </p>
        <NameField value={name} onChange={setName} />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          Gruppe einrichten
        </button>
        <SignOutLink />
      </form>
    </Shell>
  );
}

function Join({ user, settings }: { user: User; settings: Settings }) {
  const [name, setName] = useState(user.displayName ?? "");
  const [code, setCode] = useState(storedInvite());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    // Erlaubt auch das Einfügen des ganzen Links.
    const cleaned = code.trim().replace(/^.*\/join\//, "").toLowerCase();
    try {
      await rememberName(user, name.trim());
      await callFn("joinGroup", { code: cleaned, displayName: name.trim() });
      try {
        localStorage.removeItem(INVITE_KEY);
      } catch {
        /* egal */
      }
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  if (settings.status !== "open") {
    return (
      <Shell>
        <div className="card stack">
          <h2>Schon gezogen</h2>
          <p>Bei „{settings.groupName}“ wurde bereits gezogen – ein Beitritt ist leider nicht mehr möglich.</p>
          <SignOutLink />
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <form className="card stack" onSubmit={submit}>
        <h2>Mitmachen bei „{settings.groupName}“</h2>
        <NameField value={name} onChange={setName} />
        <label>
          Einladungscode
          <input
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="steht im Einladungslink"
            autoCapitalize="off"
            autoCorrect="off"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          Mitmachen 🎁
        </button>
        <p className="muted small">Angemeldet als {user.email}</p>
        <SignOutLink />
      </form>
    </Shell>
  );
}

function SignOutLink() {
  return (
    <button type="button" className="link" onClick={() => signOut(fb().auth)}>
      Abmelden
    </button>
  );
}
