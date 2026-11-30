import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  onSnapshot,
  queryEqual,
  refEqual,
  type DocumentReference,
  type Query,
} from "firebase/firestore";
import { fb } from "./firebase";
import type { WithId } from "./types";

/** undefined = lädt noch, null = abgemeldet */
export function useAuthUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(fb().auth, setUser), []);
  return user;
}

export interface DocState<T> {
  data: T | null;
  loading: boolean;
  error?: Error;
}

/** Gibt dieselbe Referenz zurück, solange sich der Inhalt nicht ändert. */
function useStableRef<R>(value: R | null, equal: (a: R, b: R) => boolean): R | null {
  const current = useRef(value);
  const prev = current.current;
  const same = value === null || prev === null ? value === prev : equal(value, prev);
  if (!same) current.current = value;
  return current.current;
}

/** Live-Abo auf ein Dokument. `ref` null => nichts laden. */
export function useDoc<T>(ref: DocumentReference | null): DocState<T> {
  const stable = useStableRef(ref, refEqual);
  const [state, setState] = useState<DocState<T>>({ data: null, loading: !!ref });

  useEffect(() => {
    if (!stable) {
      setState({ data: null, loading: false });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      stable,
      (snap) => setState({ data: snap.exists() ? (snap.data({ serverTimestamps: "estimate" }) as T) : null, loading: false }),
      (error) => setState({ data: null, loading: false, error }),
    );
  }, [stable]);

  return state;
}

export interface QueryState<T> {
  data: WithId<T>[];
  loading: boolean;
  error?: Error;
}

/** Live-Abo auf eine Abfrage. `q` null => nichts laden. */
export function useQuery<T>(q: Query | null): QueryState<T> {
  const stable = useStableRef(q, queryEqual);
  const [state, setState] = useState<QueryState<T>>({ data: [], loading: !!q });

  useEffect(() => {
    if (!stable) {
      setState({ data: [], loading: false });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      stable,
      (snap) =>
        setState({
          data: snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: "estimate" }) as T) })),
          loading: false,
        }),
      (error) => setState({ data: [], loading: false, error }),
    );
  }, [stable]);

  return state;
}

/** Tickt jede `ms` Millisekunden – für Countdown & relative Zeiten. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// --- sehr einfacher Router (pathname + ?tab=) ------------------------------

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener("popstate", notify);

export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  notify();
}

export function useLocation(): { path: string; params: URLSearchParams } {
  const href = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => location.pathname + location.search,
  );
  const url = new URL(href, location.origin);
  return { path: url.pathname, params: url.searchParams };
}
