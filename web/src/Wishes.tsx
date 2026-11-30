import { useEffect, useState } from "react";
import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { Chat } from "./Chat";
import { fb, friendlyError } from "./firebase";
import { useDoc, useNow } from "./hooks";
import type { Member, Settings, Wishes } from "./types";
import { countdown, formatDateTime, relativeTime, RichText } from "./util";

const PLACEHOLDER = `Was wünschst du dir? Je konkreter, desto leichter für dein Engele 😇

z. B.
– Wollsocken, Größe 39–42, gern bunt
– ein gutes Krimi-Hörbuch
– https://link-zu-einem-produkt.at
– bitte keine Süßigkeiten`;

/** Eigene Wünsche bearbeiten (+ nach der Ziehung: Chat mit dem eigenen Engele). */
export function MyWishes({ uid, settings }: { uid: string; settings: Settings }) {
  const { db } = fb();
  const wishes = useDoc<Wishes>(doc(db, "wishes", uid));
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const now = useNow();
  const drawn = settings.status === "drawn";

  const saved = wishes.data?.text ?? "";
  const value = draft ?? saved;
  const dirty = draft !== null && draft !== saved;

  // Warnen, wenn man mit ungespeicherten Änderungen die Seite verlässt
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!justSaved) return;
    const id = setTimeout(() => setJustSaved(false), 2500);
    return () => clearTimeout(id);
  }, [justSaved]);

  async function save() {
    setSaving(true);
    setError("");
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "wishes", uid), { text: value.trim(), updatedAt: serverTimestamp() });
      batch.update(doc(db, "members", uid), { wishesUpdatedAt: serverTimestamp() });
      await batch.commit();
      setDraft(null);
      setJustSaved(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {!drawn && (
        <section className="card hero">
          <p className="eyebrow">Ziehung</p>
          <p className="hero-big">in {countdown(settings.drawAt, now)}</p>
          <p className="muted">{formatDateTime(settings.drawAt)}</p>
          {settings.budget && <p className="chip">Budget: {settings.budget}</p>}
        </section>
      )}

      <section className="card stack">
        <div className="card-head">
          <h2>Meine Wünsche</h2>
          {wishes.data?.updatedAt && !dirty && (
            <span className="muted small">gespeichert {relativeTime(wishes.data.updatedAt, now)}</span>
          )}
        </div>
        <p className="muted small">
          {drawn
            ? "Dein Engele sieht deine Wünsche. Änderst du etwas, bekommt es eine Benachrichtigung."
            : "Nur dein zukünftiges Engele wird deine Wünsche sehen – sonst niemand."}
        </p>
        <textarea
          className="wishes-input"
          rows={9}
          maxLength={5000}
          placeholder={PLACEHOLDER}
          value={value}
          onChange={(e) => setDraft(e.target.value)}
          disabled={wishes.loading}
        />
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="btn btn-primary" onClick={save} disabled={!dirty || saving}>
            {saving ? "Speichert …" : "Wünsche speichern"}
          </button>
          {dirty && (
            <button className="link" onClick={() => setDraft(null)}>
              Verwerfen
            </button>
          )}
          {justSaved && <span className="success small">Gespeichert ✓</span>}
        </div>
      </section>

      {drawn && (
        <Chat
          uid={uid}
          chatId={uid}
          myRole="recipient"
          title="Chat mit deinem Engele 😇"
          hint="Du weißt nicht, wer es ist – dein Engele kennt aber dich."
          otherName="Engele"
          placeholder="Frag dein Engele etwas oder gib einen Tipp …"
        />
      )}
    </>
  );
}

/** Nach der Ziehung: wen ich beschenke, dessen Wünsche, Chat. */
export function GiftView({
  uid,
  settings,
  recipientUid,
  loading,
}: {
  uid: string;
  settings: Settings;
  recipientUid: string | null;
  loading: boolean;
}) {
  const { db } = fb();
  const recipient = useDoc<Member>(recipientUid ? doc(db, "members", recipientUid) : null);
  const wishes = useDoc<Wishes>(recipientUid ? doc(db, "wishes", recipientUid) : null);
  const now = useNow();

  if (loading || recipient.loading) {
    return <p className="muted center">Lädt …</p>;
  }
  if (!recipientUid || !recipient.data) {
    return (
      <section className="card">
        <h2>Keine Zuordnung</h2>
        <p>Für dich wurde niemand gezogen. Bitte melde dich beim Admin.</p>
      </section>
    );
  }

  const name = recipient.data.displayName;
  const text = wishes.data?.text?.trim();

  return (
    <>
      <section className="card hero reveal">
        <p className="eyebrow">Du bist das Engele von</p>
        <p className="hero-name">{name}</p>
        {settings.budget && <p className="chip">Budget: {settings.budget}</p>}
        <p className="muted small">Pssst – {name} weiß nicht, dass du es bist.</p>
      </section>

      <section className="card stack">
        <div className="card-head">
          <h2>Wünsche von {name}</h2>
          {wishes.data?.updatedAt && (
            <span className="muted small">geändert {relativeTime(wishes.data.updatedAt, now)}</span>
          )}
        </div>
        {wishes.loading ? (
          <p className="muted">Lädt …</p>
        ) : text ? (
          <div className="wishes-text">
            <RichText text={text} />
          </div>
        ) : (
          <p className="muted">
            {name} hat noch keine Wünsche eingetragen. Frag doch unten im Chat nach – anonym natürlich.
          </p>
        )}
      </section>

      <Chat
        uid={uid}
        chatId={recipientUid}
        myRole="santa"
        title={`Chat mit ${name}`}
        hint={`${name} sieht nur „Engele“ als Absender.`}
        otherName={name}
        placeholder={`Frag ${name} etwas …`}
      />
      <p className="muted small center">Gezogen am {formatDateTime(settings.drawnAt ?? null)}</p>
    </>
  );
}
