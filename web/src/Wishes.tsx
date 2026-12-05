import { useEffect, useState, type FormEvent } from "react";
import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { Chat } from "./Chat";
import { fb, friendlyError } from "./firebase";
import { useDoc, useNow } from "./hooks";
import type { Member, Settings, WishLink, Wishes } from "./types";
import { countdown, domainOf, extractUrl, formatDateTime, relativeTime, RichText, safeHref, shortUrl } from "./util";

const MAX_LINKS = 30;

const PLACEHOLDER = `Was wünschst du dir? Je konkreter, desto leichter für dein Engele 😇

z. B.
– Wollsocken, Größe 39–42, gern bunt
– ein gutes Krimi-Hörbuch
– bitte keine Süßigkeiten

Links zu Produkten kannst du unten einfügen.`;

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
  const links = wishes.data?.links ?? [];
  const value = draft ?? saved;
  const dirty = draft !== null && draft !== saved;

  /** Speichert Text + Links gemeinsam (das Dokument enthält immer beides). */
  async function persist(text: string, nextLinks: WishLink[]) {
    const batch = writeBatch(db);
    batch.set(doc(db, "wishes", uid), { text, links: nextLinks, updatedAt: serverTimestamp() });
    batch.update(doc(db, "members", uid), { wishesUpdatedAt: serverTimestamp() });
    await batch.commit();
  }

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
      await persist(value.trim(), links);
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

      <LinksEditor
        links={links}
        disabled={wishes.loading}
        // Links werden sofort gespeichert, der Text bleibt dabei unverändert (gespeicherter Stand).
        onChange={(next) => persist(saved, next)}
      />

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
  const links = wishes.data?.links ?? [];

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
        ) : text || links.length > 0 ? (
          <>
            {text && (
              <div className="wishes-text">
                <RichText text={text} />
              </div>
            )}
            {links.length > 0 && <LinkList links={links} />}
          </>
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
        hint={`${name} sieht nur „Engele“ als Absender. Vor dem Senden formuliert die KI deine Nachricht neutral um, damit dich dein Schreibstil nicht verrät.`}
        otherName={name}
        placeholder={`Frag ${name} etwas …`}
        neutralize
      />
      <p className="muted small center">Gezogen am {formatDateTime(settings.drawnAt ?? null)}</p>
    </>
  );
}

/** Links als anklickbare Karten. Mit `onRemove` zum Bearbeiten der eigenen Liste. */
function LinkList({ links, onRemove, busy }: { links: WishLink[]; onRemove?: (index: number) => void; busy?: boolean }) {
  return (
    <ul className="links">
      {links.map((link, i) => {
        const href = safeHref(link.url);
        if (!href) return null;
        const title = link.label || domainOf(href);
        return (
          <li key={`${i}-${href}`}>
            <a className="link-card" href={href} target="_blank" rel="noopener noreferrer">
              <span className="link-icon" aria-hidden="true">
                🔗
              </span>
              <span className="link-body">
                <span className="link-title">{title}</span>
                <span className="link-url">{shortUrl(href)}</span>
              </span>
              <span className="link-open" aria-hidden="true">
                ↗
              </span>
            </a>
            {onRemove && (
              <button className="link danger small" disabled={busy} onClick={() => onRemove(i)} aria-label={`${title} entfernen`}>
                Entfernen
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Links reinkopieren (z. B. zu Produkten) – wird sofort gespeichert. */
function LinksEditor({
  links,
  disabled,
  onChange,
}: {
  links: WishLink[];
  disabled: boolean;
  onChange: (next: WishLink[]) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const canPaste = typeof navigator.clipboard?.readText === "function";

  async function update(next: WishLink[], message: string) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await onChange(next);
      setInfo(message);
      return true;
    } catch (err) {
      setError(friendlyError(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    const clean = extractUrl(url);
    if (!clean) {
      setError("Das sieht nicht nach einem Link aus. Kopier am besten die Adresse aus dem Browser oder der Shop-App.");
      return;
    }
    if (links.some((l) => l.url === clean)) {
      setError("Diesen Link hast du schon eingefügt.");
      return;
    }
    if (links.length >= MAX_LINKS) {
      setError(`Mehr als ${MAX_LINKS} Links gehen leider nicht.`);
      return;
    }
    if (await update([...links, { url: clean, label: label.trim().slice(0, 100) }], "Link gespeichert ✓")) {
      setUrl("");
      setLabel("");
    }
  }

  async function pasteFromClipboard() {
    setError("");
    setInfo("");
    try {
      const found = extractUrl(await navigator.clipboard.readText());
      if (found) setUrl(found);
      else setError("In der Zwischenablage ist kein Link.");
    } catch {
      setError("Einfügen wurde nicht erlaubt – tipp lange ins Feld und wähle „Einsetzen“.");
    }
  }

  return (
    <section className="card stack">
      <div className="card-head">
        <h2>Links</h2>
        {links.length > 0 && <span className="muted small">{links.length} gespeichert</span>}
      </div>
      <p className="muted small">
        Du hast etwas Bestimmtes im Netz gefunden? Kopier den Link hier rein – dein Engele kann ihn direkt öffnen.
      </p>

      {links.length > 0 && (
        <LinkList
          links={links}
          busy={busy}
          onRemove={(i) => void update(links.filter((_, j) => j !== i), "Link entfernt.")}
        />
      )}

      <form className="stack" onSubmit={add}>
        <label>
          Link
          <span className="input-row">
            <input
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://…"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError("");
                setInfo("");
              }}
              disabled={disabled || busy}
            />
            {canPaste && (
              <button type="button" className="btn" onClick={pasteFromClipboard} disabled={disabled || busy}>
                📋 Einfügen
              </button>
            )}
          </span>
        </label>
        <label>
          <span>
            Was ist das? <span className="muted">(optional)</span>
          </span>
          <input
            maxLength={100}
            placeholder="z. B. Pullover, Größe M, in Blau"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            disabled={disabled || busy}
          />
        </label>
        <div className="row">
          <button className="btn btn-primary" disabled={disabled || busy || !url.trim()}>
            Link hinzufügen
          </button>
          {info && <span className="success small">{info}</span>}
        </div>
      </form>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
