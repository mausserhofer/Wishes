import { Fragment, type ReactNode } from "react";
import type { Timestamp } from "firebase/firestore";

const LOCALE = "de-AT";

export function formatDateTime(ts: Timestamp | Date | null | undefined): string {
  if (!ts) return "";
  const d = ts instanceof Date ? ts : ts.toDate();
  return d.toLocaleString(LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(ts: Timestamp | null | undefined): string {
  if (!ts) return "";
  const d = ts.toDate();
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString(LOCALE, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function relativeTime(ts: Timestamp | null | undefined, now = Date.now()): string {
  if (!ts) return "";
  const diff = Math.round((ts.toMillis() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat("de", { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return "gerade eben";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

/** "6 Tage, 4 Std." bis zum Zeitpunkt */
export function countdown(target: Timestamp, now = Date.now()): string {
  let s = Math.max(0, Math.floor((target.toMillis() - now) / 1000));
  const days = Math.floor(s / 86400);
  s -= days * 86400;
  const hours = Math.floor(s / 3600);
  s -= hours * 3600;
  const minutes = Math.floor(s / 60);
  if (days > 0) return `${days} ${days === 1 ? "Tag" : "Tagen"}, ${hours} Std.`;
  if (hours > 0) return `${hours} Std., ${minutes} Min.`;
  return `${minutes} Min.`;
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]"'])/g;

/** Text mit Zeilenumbrüchen und anklickbaren Links. */
export function RichText({ text }: { text: string }): ReactNode {
  return text.split("\n").map((line, i, lines) => (
    <Fragment key={i}>
      {line.split(URL_RE).map((part, j) =>
        j % 2 === 1 ? (
          <a key={j} href={part} target="_blank" rel="noopener noreferrer">
            {shortUrl(part)}
          </a>
        ) : (
          <Fragment key={j}>{part}</Fragment>
        ),
      )}
      {i < lines.length - 1 && <br />}
    </Fragment>
  ));
}

export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const rest = (u.pathname + u.search).replace(/\/$/, "");
    const host = u.hostname.replace(/^www\./, "");
    return rest.length > 24 ? `${host}${rest.slice(0, 22)}…` : `${host}${rest}`;
  } catch {
    return url;
  }
}

/** Nur http(s)-Links zulassen (schützt vor "javascript:"-Links). */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Holt einen Link aus eingefügtem Text – auch aus Teilen-Texten wie
 * "Schau dir das an: https://amzn.eu/d/xyz" oder ohne https:// ("www.shop.at/…").
 */
export function extractUrl(input: string): string | null {
  const found = input.match(/https?:\/\/[^\s<>"']+/i)?.[0];
  let candidate = found ?? input.trim();
  if (!found) {
    if (!/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }
  return safeHref(candidate.replace(/[),.;:!?]+$/, ""));
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Für <input type="datetime-local"> */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function inviteLink(code: string): string {
  return `${location.origin}/join/${code}`;
}

export function randomCode(length = 10): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
