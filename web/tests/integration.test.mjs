// Integrationstest gegen die Firebase-Emulatoren (Auth, Firestore, Functions).
// Start: firebase emulators:start --project demo-engele --only auth,firestore,functions
// Dann:  node --test web/tests/integration.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";

const PROJECT = "demo-engele";
const NAMES = ["Anna", "Ben", "Clara", "David", "Eva", "Felix"];

async function resetEmulators() {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
}

async function makeUser(name) {
  const app = initializeApp({ apiKey: "demo", projectId: PROJECT, appId: "demo" }, `${name}-${Math.random()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const fns = getFunctions(app, "europe-west1");
  connectFunctionsEmulator(fns, "127.0.0.1", 5001);
  const cred = await createUserWithEmailAndPassword(auth, `${name.toLowerCase()}@example.com`, "geheim123");
  const call = (fn, data) => httpsCallable(fns, fn)(data).then((r) => r.data);
  return { name, app, db, uid: cred.user.uid, call };
}

async function denied(promise, what) {
  await assert.rejects(promise, (err) => {
    assert.match(String(err.code), /permission-denied/, `${what}: erwartet permission-denied, bekam ${err.code}`);
    return true;
  }, what);
}

async function fnError(promise, code, what) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, `functions/${code}`, `${what}: ${err.message}`);
    return true;
  }, what);
}

test("komplette Runde: Beitritt, Wünsche, Ziehung, Anonymität, Chat, Entfernen", async (t) => {
  await resetEmulators();
  const users = [];
  for (const n of NAMES) users.push(await makeUser(n));
  const [admin, ...others] = users;
  const byUid = new Map(users.map((u) => [u.uid, u]));

  t.after(async () => Promise.all(users.map((u) => deleteApp(u.app))));

  await t.test("Gruppe einrichten (erste Person wird Admin)", async () => {
    await admin.call("setupGroup", { displayName: admin.name });
    const settings = (await getDoc(doc(admin.db, "settings/main"))).data();
    assert.deepEqual(settings.adminUids, [admin.uid]);
    assert.equal(settings.status, "open");
    await fnError(others[0].call("setupGroup", { displayName: "X" }), "already-exists", "zweites Setup");
  });

  const inviteCode = (await getDoc(doc(admin.db, "admin/config"))).data().inviteCode;

  await t.test("Beitritt nur mit gültigem Code", async () => {
    await fnError(others[0].call("joinGroup", { code: "falsch123", displayName: "Ben" }), "permission-denied", "falscher Code");
    await denied(getDoc(doc(others[0].db, "admin/config")), "Nicht-Admin liest Einladungscode");
    for (const u of others) await u.call("joinGroup", { code: inviteCode, displayName: u.name });
    await others[0].call("joinGroup", { code: inviteCode, displayName: "Ben" }); // doppelt = egal
    const members = await getDocs(collection(others[0].db, "members"));
    assert.equal(members.size, 6);
  });

  await t.test("Nur Admin darf Einstellungen ändern", async () => {
    await denied(updateDoc(doc(others[0].db, "settings/main"), { budget: "1000 €" }), "Nicht-Admin ändert Budget");
    await updateDoc(doc(admin.db, "settings/main"), { budget: "30 €" });
    await denied(
      updateDoc(doc(admin.db, "settings/main"), { status: "drawn" }),
      "Admin setzt Status von Hand",
    );
    await denied(
      updateDoc(doc(others[1].db, "members", others[0].uid), { displayName: "Gehackt" }),
      "fremden Namen ändern",
    );
  });

  await t.test("Wünsche eintragen; vor der Ziehung sieht sie niemand sonst", async () => {
    for (const u of users) {
      const batch = writeBatch(u.db);
      batch.set(doc(u.db, "wishes", u.uid), {
        text: `Wünsche von ${u.name}`,
        links: [{ url: `https://shop.example.com/${u.name}`, label: "Größe M" }],
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(u.db, "members", u.uid), { wishesUpdatedAt: serverTimestamp() });
      await batch.commit();
    }
    await denied(getDoc(doc(others[0].db, "wishes", others[1].uid)), "fremde Wünsche vor Ziehung");
    await denied(getDoc(doc(admin.db, "wishes", others[1].uid)), "Admin liest fremde Wünsche");
    await denied(
      setDoc(doc(others[0].db, "wishes", others[1].uid), { text: "x", updatedAt: serverTimestamp() }),
      "fremde Wünsche schreiben",
    );
    const me = others[0];
    await denied(
      setDoc(doc(me.db, "wishes", me.uid), { text: "x", links: "kein-array", updatedAt: serverTimestamp() }),
      "Links kein Array",
    );
    const tooMany = Array.from({ length: 31 }, (_, i) => ({ url: `https://x.example/${i}`, label: "" }));
    await denied(
      setDoc(doc(me.db, "wishes", me.uid), { text: "x", links: tooMany, updatedAt: serverTimestamp() }),
      "mehr als 30 Links",
    );
  });

  // Paare: Anna♥Ben, Clara♥David, Eva♥Felix
  const couples = [0, 2, 4].map((i) => ({ a: users[i].uid, b: users[i + 1].uid }));

  await t.test("Paare festlegen (nur Admin)", async () => {
    await denied(updateDoc(doc(others[0].db, "admin/config"), { exclusions: [] }), "Nicht-Admin ändert Paare");
    await updateDoc(doc(admin.db, "admin/config"), { exclusions: couples });
  });

  await t.test("Ziehung: nur Admin, nur einmal", async () => {
    await fnError(others[0].call("drawNow"), "permission-denied", "Nicht-Admin zieht");
    await admin.call("drawNow");
    await fnError(admin.call("drawNow"), "failed-precondition", "zweite Ziehung");
    const settings = (await getDoc(doc(admin.db, "settings/main"))).data();
    assert.equal(settings.status, "drawn");
  });

  const santaToRecipient = new Map();

  await t.test("Jeder sieht nur die eigene Zuordnung", async () => {
    for (const u of users) {
      const a = await getDoc(doc(u.db, "assignments", u.uid));
      santaToRecipient.set(u.uid, a.data().recipientUid);
      for (const other of users.filter((o) => o !== u)) {
        await denied(getDoc(doc(u.db, "assignments", other.uid)), `${u.name} liest Zuordnung von ${other.name}`);
      }
      await denied(getDocs(collection(u.db, "assignments")), `${u.name} listet alle Zuordnungen`);
    }
    // ein einziger Kreis, niemand sich selbst, keine Paare
    const seen = new Set();
    let cur = users[0].uid;
    while (!seen.has(cur)) {
      seen.add(cur);
      cur = santaToRecipient.get(cur);
    }
    assert.equal(seen.size, 6);
    for (const { a, b } of couples) {
      assert.notEqual(santaToRecipient.get(a), b);
      assert.notEqual(santaToRecipient.get(b), a);
    }
  });

  await t.test("Schenker sieht die Wünsche seines Wünschers – sonst niemand", async () => {
    for (const santa of users) {
      const recipient = santaToRecipient.get(santa.uid);
      const w = await getDoc(doc(santa.db, "wishes", recipient));
      assert.equal(w.data().text, `Wünsche von ${byUid.get(recipient).name}`);
      assert.deepEqual(w.data().links, [
        { url: `https://shop.example.com/${byUid.get(recipient).name}`, label: "Größe M" },
      ]);
      const notMine = users.find((u) => u.uid !== recipient && u.uid !== santa.uid);
      await denied(getDoc(doc(santa.db, "wishes", notMine.uid)), `${santa.name} liest fremde Wünsche`);
    }
  });

  await t.test("Chat: anonym und nur zwischen Schenker und Wünscher", async () => {
    const santa = users[0];
    const recipient = byUid.get(santaToRecipient.get(santa.uid));
    const outsider = users.find((u) => u !== santa && u !== recipient);
    const chat = (u) => collection(u.db, "chats", recipient.uid, "messages");

    await addDoc(chat(santa), { role: "santa", text: "Welche Farbe magst du?", createdAt: serverTimestamp() });
    await addDoc(chat(recipient), { role: "recipient", text: "Grün! 🎄", createdAt: serverTimestamp() });

    await denied(
      addDoc(chat(outsider), { role: "santa", text: "Ich bin's nicht", createdAt: serverTimestamp() }),
      "Außenstehender schreibt als Engele",
    );
    await denied(
      addDoc(chat(recipient), { role: "santa", text: "Fake", createdAt: serverTimestamp() }),
      "Wünscher gibt sich als Engele aus",
    );
    await denied(
      addDoc(chat(santa), { role: "recipient", text: "Fake", createdAt: serverTimestamp() }),
      "Engele gibt sich als Wünscher aus",
    );
    await denied(
      addDoc(chat(santa), { role: "santa", text: "x", from: santa.uid, createdAt: serverTimestamp() }),
      "Nachricht mit Absender-UID",
    );
    await denied(getDocs(chat(outsider)), "Außenstehender liest Chat");

    const seenByRecipient = await getDocs(chat(recipient));
    assert.equal(seenByRecipient.size, 2);
    for (const m of seenByRecipient.docs) {
      assert.deepEqual(Object.keys(m.data()).sort(), ["createdAt", "role", "text"], "keine Absender-UID im Chat");
    }
  });

  await t.test("Nach der Ziehung kann niemand mehr beitreten", async () => {
    const late = await makeUser("Zoe");
    await fnError(late.call("joinGroup", { code: inviteCode, displayName: "Zoe" }), "failed-precondition", "Beitritt nach Ziehung");
    await deleteApp(late.app);
  });

  await t.test("Push-Geräte nur für sich selbst registrieren", async () => {
    const u = others[0];
    await setDoc(doc(u.db, "pushTokens", "abc123"), { uid: u.uid, token: "fake-token", updatedAt: serverTimestamp() });
    await denied(
      setDoc(doc(u.db, "pushTokens", "def456"), { uid: others[1].uid, token: "x", updatedAt: serverTimestamp() }),
      "Token für jemand anderen",
    );
  });

  await t.test("Admin entfernt jemanden nach der Ziehung: Kreis bleibt geschlossen", async () => {
    const leaving = others[4]; // Felix
    const santaOfLeaving = [...santaToRecipient].find(([, r]) => r === leaving.uid)[0];
    const recipientOfLeaving = santaToRecipient.get(leaving.uid);
    await fnError(others[0].call("removeMember", { uid: leaving.uid }), "permission-denied", "Nicht-Admin entfernt");
    await admin.call("removeMember", { uid: leaving.uid });

    const santa = byUid.get(santaOfLeaving);
    const a = await getDoc(doc(santa.db, "assignments", santa.uid));
    assert.equal(a.data().recipientUid, recipientOfLeaving, "Schenker übernimmt den Wünscher");
    const members = await getDocs(collection(admin.db, "members"));
    assert.equal(members.size, 5);
    const cfg = (await getDoc(doc(admin.db, "admin/config"))).data();
    assert.ok(cfg.exclusions.every((e) => e.a !== leaving.uid && e.b !== leaving.uid), "Paar aufgeräumt");
  });
});
