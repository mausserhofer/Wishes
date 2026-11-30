import { useState, type FormEvent } from "react";
import { collection, doc, orderBy, query, Timestamp, updateDoc } from "firebase/firestore";
import { callFn, fb, friendlyError } from "./firebase";
import { useDoc, useQuery } from "./hooks";
import type { AdminConfig, Exclusion, Member, Settings, WithId } from "./types";
import { formatDateTime, inviteLink, randomCode, toLocalInput } from "./util";

export function Admin({ uid, settings }: { uid: string; settings: Settings }) {
  const { db } = fb();
  const config = useDoc<AdminConfig>(doc(db, "admin", "config"));
  const members = useQuery<Member>(query(collection(db, "members"), orderBy("joinedAt", "asc")));
  const drawn = settings.status === "drawn";

  return (
    <>
      <DrawCard settings={settings} memberCount={members.data.length} />
      {!drawn && config.data && <InviteCard config={config.data} />}
      <SettingsCard settings={settings} />
      {config.data && <PairsCard config={config.data} members={members.data} locked={drawn} />}
      <MembersCard uid={uid} members={members.data} drawn={drawn} />
    </>
  );
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
    } catch (err) {
      setMsg({ ok: false, text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }
  const view = msg && <p className={msg.ok ? "success" : "error"}>{msg.text}</p>;
  return { busy, run, view };
}

function DrawCard({ settings, memberCount }: { settings: Settings; memberCount: number }) {
  const { busy, run, view } = useAction();
  const drawn = settings.status === "drawn";

  return (
    <section className="card stack">
      <h2>Ziehung</h2>
      {drawn ? (
        <p>
          ✅ Gezogen am {formatDateTime(settings.drawnAt ?? null)}. Wer wen beschenkt, sieht nur der jeweilige
          Schenker – auch du als Admin nicht.
        </p>
      ) : (
        <>
          <p>
            Automatisch am <strong>{formatDateTime(settings.drawAt)}</strong>. Danach kann niemand mehr beitreten.
          </p>
          {settings.drawError && <p className="error">Letzter Versuch fehlgeschlagen: {settings.drawError}</p>}
          <button
            className="btn"
            disabled={busy || memberCount < 3}
            onClick={() =>
              run(async () => {
                if (!confirm(`Jetzt sofort ziehen? Es sind ${memberCount} Personen dabei. Das lässt sich nicht rückgängig machen.`)) return;
                await callFn("drawNow");
                return "Gezogen! 🎉";
              })
            }
          >
            Jetzt sofort ziehen
          </button>
          {memberCount < 3 && <p className="muted small">Es braucht mindestens 3 Personen.</p>}
        </>
      )}
      {view}
    </section>
  );
}

function InviteCard({ config }: { config: AdminConfig }) {
  const { busy, run, view } = useAction();
  const link = inviteLink(config.inviteCode);

  return (
    <section className="card stack">
      <h2>Einladungslink</h2>
      <p className="muted small">Schick diesen Link an alle, die mitmachen sollen (z. B. per WhatsApp).</p>
      <div className="copy">
        <code>{link}</code>
      </div>
      <div className="row">
        <button
          className="btn btn-primary"
          onClick={() =>
            run(async () => {
              const text = `Mach mit beim Engele Bengele! 🎁 ${link}`;
              if (navigator.share) {
                await navigator.share({ title: "Engele Bengele", text }).catch(() => undefined);
                return;
              }
              await navigator.clipboard.writeText(link);
              return "Link kopiert ✓";
            })
          }
        >
          Link teilen
        </button>
        <button
          className="link"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (!confirm("Neuen Link erzeugen? Der alte Link funktioniert dann nicht mehr.")) return;
              await updateDoc(doc(fb().db, "admin", "config"), { inviteCode: randomCode() });
              return "Neuer Link erstellt.";
            })
          }
        >
          Neuen Link erzeugen
        </button>
      </div>
      {view}
    </section>
  );
}

function SettingsCard({ settings }: { settings: Settings }) {
  const [groupName, setGroupName] = useState(settings.groupName);
  const [budget, setBudget] = useState(settings.budget);
  const [drawAt, setDrawAt] = useState(toLocalInput(settings.drawAt.toDate()));
  const { busy, run, view } = useAction();
  const drawn = settings.status === "drawn";

  function save(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const date = new Date(drawAt);
      if (Number.isNaN(date.getTime())) throw new Error("Bitte ein gültiges Datum angeben.");
      const dateChanged = date.getTime() !== settings.drawAt.toMillis();
      if (!drawn && dateChanged && date.getTime() < Date.now()) {
        throw new Error("Der Ziehungstermin muss in der Zukunft liegen (sonst „Jetzt sofort ziehen“ nutzen).");
      }
      await updateDoc(doc(fb().db, "settings", "main"), {
        groupName: groupName.trim() || "Engele Bengele",
        budget: budget.trim(),
        drawAt: dateChanged && !drawn ? Timestamp.fromDate(date) : settings.drawAt,
      });
      return "Gespeichert ✓";
    });
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>Einstellungen</h2>
      <label>
        Name der Gruppe
        <input maxLength={60} value={groupName} onChange={(e) => setGroupName(e.target.value)} />
      </label>
      <label>
        Budget pro Geschenk
        <input maxLength={60} placeholder="z. B. ca. 30 €" value={budget} onChange={(e) => setBudget(e.target.value)} />
      </label>
      <label>
        Ziehung am
        <input type="datetime-local" value={drawAt} disabled={drawn} onChange={(e) => setDrawAt(e.target.value)} />
      </label>
      <button className="btn btn-primary" disabled={busy}>
        Speichern
      </button>
      {view}
    </form>
  );
}

function PairsCard({ config, members, locked }: { config: AdminConfig; members: WithId<Member>[]; locked: boolean }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const { busy, run, view } = useAction();
  const name = (uid: string) => members.find((m) => m.id === uid)?.displayName ?? "(entfernt)";
  const pairs = config.exclusions ?? [];

  function save(next: Exclusion[]) {
    return updateDoc(doc(fb().db, "admin", "config"), { exclusions: next });
  }

  const samePair = (p: Exclusion) => (p.a === a && p.b === b) || (p.a === b && p.b === a);

  return (
    <section className="card stack">
      <h2>Paare</h2>
      <p className="muted small">Wer hier als Paar eingetragen ist, zieht sich bei der Ziehung nicht gegenseitig.</p>
      {pairs.length === 0 ? (
        <p className="muted">Noch keine Paare.</p>
      ) : (
        <ul className="people">
          {pairs.map((p) => (
            <li key={`${p.a}-${p.b}`}>
              <span className="grow">
                {name(p.a)} <span aria-label="und">♥</span> {name(p.b)}
              </span>
              {!locked && (
                <button
                  className="link danger"
                  disabled={busy}
                  onClick={() => run(() => save(pairs.filter((x) => x !== p)))}
                >
                  Entfernen
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <div className="pair-form">
          <select value={a} onChange={(e) => setA(e.target.value)} aria-label="Person 1">
            <option value="">Person 1 …</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </select>
          <span aria-hidden="true">♥</span>
          <select value={b} onChange={(e) => setB(e.target.value)} aria-label="Person 2">
            <option value="">Person 2 …</option>
            {members
              .filter((m) => m.id !== a)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
          </select>
          <button
            className="btn"
            disabled={busy || !a || !b || a === b || pairs.some(samePair)}
            onClick={() =>
              run(async () => {
                await save([...pairs, { a, b }]);
                setA("");
                setB("");
              })
            }
          >
            Paar hinzufügen
          </button>
        </div>
      )}
      {view}
    </section>
  );
}

function MembersCard({ uid, members, drawn }: { uid: string; members: WithId<Member>[]; drawn: boolean }) {
  const { busy, run, view } = useAction();

  return (
    <section className="card stack">
      <h2>Teilnehmer ({members.length})</h2>
      <ul className="people">
        {members.map((m) => (
          <li key={m.id}>
            <span className="grow">
              {m.displayName}
              {m.id === uid && <span className="muted"> (du)</span>}
            </span>
            <span className={m.wishesUpdatedAt ? "tag ok" : "tag"}>{m.wishesUpdatedAt ? "Wünsche ✓" : "keine Wünsche"}</span>
            {m.id !== uid && (
              <button
                className="link danger"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const note = drawn
                      ? `${m.displayName} wirklich entfernen? Wer ${m.displayName} beschenkt hätte, übernimmt automatisch die Person, die ${m.displayName} beschenkt hätte.`
                      : `${m.displayName} wirklich entfernen? Die Wünsche werden gelöscht.`;
                    if (!confirm(note)) return;
                    const res = await callFn<{ uid: string }, { warning?: string }>("removeMember", { uid: m.id });
                    return res.warning ?? `${m.displayName} wurde entfernt.`;
                  })
                }
              >
                Entfernen
              </button>
            )}
          </li>
        ))}
      </ul>
      {view}
    </section>
  );
}
