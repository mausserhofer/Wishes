import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { addDoc, collection, limit, limitToLast, orderBy, query, serverTimestamp } from "firebase/firestore";
import { fb, friendlyError } from "./firebase";
import { useQuery } from "./hooks";
import type { Message, Role } from "./types";
import { formatTime, RichText } from "./util";

// --- gelesen/ungelesen (pro Gerät) -----------------------------------------

const READ_EVENT = "engele-read";
const readKey = (uid: string, chatId: string) => `engele.read.${uid}.${chatId}`;

function lastRead(uid: string, chatId: string): number {
  try {
    return Number(localStorage.getItem(readKey(uid, chatId)) ?? 0);
  } catch {
    return 0;
  }
}

function markRead(uid: string, chatId: string, at: number) {
  if (at <= lastRead(uid, chatId)) return;
  try {
    localStorage.setItem(readKey(uid, chatId), String(at));
  } catch {
    /* egal */
  }
  window.dispatchEvent(new Event(READ_EVENT));
}

/** Anzahl ungelesener Nachrichten der anderen Seite. */
export function useUnread(uid: string, chatId: string | null, otherRole: Role): number {
  const q = chatId
    ? query(collection(fb().db, "chats", chatId, "messages"), orderBy("createdAt", "desc"), limit(30))
    : null;
  const { data } = useQuery<Message>(q);
  const [, setTick] = useState(0);
  useEffect(() => {
    const onRead = () => setTick((t) => t + 1);
    window.addEventListener(READ_EVENT, onRead);
    return () => window.removeEventListener(READ_EVENT, onRead);
  }, []);
  if (!chatId) return 0;
  const since = lastRead(uid, chatId);
  return data.filter((m) => m.role === otherRole && (m.createdAt?.toMillis() ?? 0) > since).length;
}

// --- Chat ------------------------------------------------------------------

interface ChatProps {
  uid: string;
  chatId: string;
  myRole: "santa" | "recipient";
  title: string;
  hint: string;
  otherName: string;
  placeholder: string;
}

export function Chat({ uid, chatId, myRole, title, hint, otherName, placeholder }: ChatProps) {
  const q = query(collection(fb().db, "chats", chatId, "messages"), orderBy("createdAt", "asc"), limitToLast(300));
  const { data: messages, loading, error } = useQuery<Message>(q);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  // Neueste Nachricht sichtbar halten und als gelesen markieren
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  useEffect(() => {
    const newest = messages.at(-1)?.createdAt?.toMillis();
    if (newest) markRead(uid, chatId, newest);
  }, [messages, uid, chatId]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setSendError("");
    setText(""); // sofort leeren, bei Fehler wieder herstellen
    try {
      await addDoc(collection(fb().db, "chats", chatId, "messages"), {
        role: myRole,
        text: value.slice(0, 2000),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setText(value);
      setSendError(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Am Computer: Enter sendet, Shift+Enter macht eine neue Zeile.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <section className="card chat" aria-label={title}>
      <header className="chat-head">
        <h3>{title}</h3>
        <p className="muted small">{hint}</p>
      </header>

      <div className="chat-list" ref={listRef}>
        {loading && <p className="muted small center">Lädt …</p>}
        {error && <p className="error">{friendlyError(error)}</p>}
        {!loading && messages.length === 0 && <p className="muted small center">Noch keine Nachrichten.</p>}
        {messages.map((m) =>
          m.role === "system" ? (
            <p key={m.id} className="chat-system">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className={m.role === myRole ? "bubble mine" : "bubble theirs"}>
              {m.role !== myRole && <span className="bubble-name">{otherName}</span>}
              <span className="bubble-text">
                <RichText text={m.text} />
              </span>
              <time className="bubble-time">{formatTime(m.createdAt)}</time>
            </div>
          ),
        )}
      </div>

      <form className="chat-form" onSubmit={send}>
        <textarea
          rows={1}
          maxLength={2000}
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Nachricht"
        />
        <button className="btn btn-primary" disabled={sending || !text.trim()} aria-label="Senden">
          Senden
        </button>
      </form>
      {sendError && <p className="error">{sendError}</p>}
    </section>
  );
}
