# Engele Bengele 🎁

Web-App fürs Engele Bengele (Wichteln) zu Weihnachten:

- Alle melden sich an (Google oder E-Mail/Passwort) und schreiben ihre **Wünsche** auf. Dazu können sie **Links** reinkopieren, z. B. zu Produkten, mit optionaler Beschreibung.
- Am **7. Dezember um 09:00** wird automatisch gezogen. Jede Person ist genau einmal Schenker und einmal Wünscher.
- Danach sieht jeder, **wen er beschenkt**, und dessen Wünsche.
- **Anonymer Chat** zwischen Schenker („Engele“) und Wünscher, mit **Push-Benachrichtigungen**. Nachrichten des Engeles formuliert vor dem Senden eine **KI neutral um** (Claude), damit der Schreibstil nichts verrät. Das Engele sieht den Vorschlag vorher und kann ihn noch ändern.
- **Link-Ideen per KI:** Auf Knopfdruck sucht Claude im Netz nach Produkten, die zu den Wünschen passen. In der eigenen Liste lassen sich Vorschläge direkt als Link übernehmen, das Engele sieht sie zu den Wünschen seines Wünschers.
- Der **Admin** verschickt den Einladungslink, legt **Paare** fest (die sich nicht gegenseitig ziehen), ändert Termin und Budget und kann bei Bedarf jemanden entfernen.

## So bleibt das Geheimnis geheim

- Die Ziehung läuft auf dem Server (Cloud Function), nie im Browser.
- Wer wen beschenkt, kann nur der Schenker selbst lesen. Das gilt auch für den Admin in der App.
- Wünsche sieht nur der eigene Schenker.
- Chat-Nachrichten speichern nur die Rolle („Engele“ oder „Wünscher“), nie, wer geschrieben hat.
- Engele-Nachrichten werden vor dem Senden in neutrales Hochdeutsch ohne Dialekt, Emojis, Lieblingswörter und Grußformeln umformuliert. Dafür geht der Text an die Claude-API von Anthropic. Gespeichert wird nur die Version, die das Engele am Ende abschickt.
- Für Link-Ideen gehen Wunschtext, vorhandene Links und Budget an die Claude-API (mit Websuche). Die Vorschläge werden nicht gespeichert, nur was man selbst übernimmt.
- Die Ziehung ist ein großer Kreis: Niemand zieht sich selbst, kein Paar zieht sich gegenseitig, und es gibt keine „A beschenkt B, B beschenkt A“-Paare.

Das alles wird von den Firestore-Regeln erzwungen (`firestore.rules`) und von einem Integrationstest geprüft.

> Ehrlicher Hinweis: Wer Zugriff auf die **Firebase-Konsole** hat, kann technisch alles sehen. Also einfach nicht in die Sammlung `assignments` schauen. 😉

## Einmalig einrichten (Firebase-Konsole)

1. **Blaze-Tarif** aktivieren (*Projekteinstellungen → Nutzung und Abrechnung*). Bei 6 Personen bleibt man im kostenlosen Kontingent. Am besten ein Budget mit Warnung (z. B. 5 €) setzen.
2. **Firestore-Datenbank** anlegen (*Build → Firestore Database*):
   - Standort **`eur3 (europe)`** wählen.
   - Modus: *Production*. Die Regeln kommen beim Deploy mit.
   - Andere Region gewählt? Dann `REGION` in `functions/src/index.ts` **und** `web/src/firebase.ts` auf dieselbe Region setzen.
3. **Authentication** → *Anmeldemethode*: **Google** und **E-Mail/Passwort** aktivieren.
4. **KI-Schlüssel für Umformulieren und Link-Ideen** (Pflicht, sonst klappt der Deploy der Functions `neutralizeMessage` und `suggestLinks` nicht):
   - Unter https://platform.claude.com einen API-Schlüssel erzeugen. Kosten: Bruchteile eines Cents pro Nachricht, eine Link-Suche (mit Websuche) grob 10–30 Cent.
   - Einmalig im Terminal hinterlegen. Die CLI fragt nach dem Schlüssel, er landet im Google Secret Manager, nicht im Code:
     ```bash
     firebase functions:secrets:set ANTHROPIC_API_KEY
     ```
5. Optional: Unter *Cloud Messaging → Web-Push-Zertifikate* ein Schlüsselpaar erzeugen und als `VITE_FCM_VAPID_KEY=…` in `web/.env` eintragen. Ohne eigenen Schlüssel nimmt Firebase einen Standardschlüssel.

## Deployen (auf deinem Computer)

Voraussetzung ist **Node.js 22**.

```bash
npm install -g firebase-tools
```

```bash
firebase login
```

Die Projekt-ID (`engile-3a5da`) steht schon in `.firebaserc`.

Abhängigkeiten installieren und alles hochladen (Hosting, Regeln, Functions):

```bash
npm run setup
```

```bash
firebase deploy
```

Hinweise zum **ersten** Deploy:

- Die CLI aktiviert automatisch die nötigen Google-APIs (Cloud Functions, Cloud Build, Artifact Registry, Eventarc, Cloud Scheduler …). Das dauert ein paar Minuten.
- Meldet sie etwas wie *„Permission denied while using the Eventarc Service Agent“*, einfach 2–3 Minuten warten und `firebase deploy` nochmal starten.
- Fragt sie nach einer *cleanup policy* für Container-Images, mit Ja (z. B. 1 Tag) antworten.

Danach läuft die App unter **https://engile-3a5da.web.app**.

## Automatisch deployen (GitHub Actions)

Jeder Push auf den Branch `claude/quirky-pasteur-lm14ki` (oder `main`) deployt automatisch, siehe `.github/workflows/deploy.yml`. Dafür braucht es einmalig einen Schlüssel:

1. **Web-App registrieren**, falls noch nicht geschehen: Firebase-Konsole → *Projektübersicht* → *App hinzufügen* → Web (`</>`) → Name „Engele“ → *Registrieren*. Die angezeigte Konfiguration muss man nirgends eintragen.
2. **Dienstkonto anlegen:** https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=engile-3a5da
   - Name: `github-deploy` → *Erstellen und fortfahren*
   - Rollen: **Bearbeiter** (Editor), **Cloud Run Admin**, **Projekt-IAM-Administrator** → *Weiter* → *Fertig*
3. **Schlüssel erzeugen:** Das Dienstkonto anklicken → *Schlüssel* → *Schlüssel hinzufügen* → *Neuen Schlüssel erstellen* → **JSON**. Die Datei wird heruntergeladen.
4. **Als GitHub-Secret speichern:** https://github.com/mausserhofer/Wishes/settings/secrets/actions/new
   - Name: `FIREBASE_SERVICE_ACCOUNT`
   - Wert: den kompletten Inhalt der JSON-Datei (mit einem Texteditor öffnen und alles kopieren)
   - Danach die heruntergeladene Datei löschen.

Ohne Secret wird der Deploy einfach übersprungen. Den Schlüssel nie in den Code oder einen Chat kopieren.

## Los geht’s

1. Die App öffnen und als **erste Person** anmelden. Es erscheint „Gruppe einrichten“, damit wirst du **Admin**.
2. Unter **Admin → Einladungslink** den Link teilen, z. B. per WhatsApp.
3. Unter **Admin → Paare** die Paare festlegen und das Budget eintragen.
4. Am 7. Dezember um 09:00 zieht der Server automatisch. Er prüft dafür alle 5 Minuten. Alternativ: **Admin → Jetzt sofort ziehen**.

### Push-Benachrichtigungen

- **Android / Computer:** Unter „Gruppe“ oder im grünen Hinweis auf *Benachrichtigungen aktivieren* tippen.
- **iPhone / iPad:** Das geht nur, wenn die App auf dem Home-Bildschirm liegt. In Safari *Teilen → „Zum Home-Bildschirm“*, die App von dort öffnen und dann aktivieren. Ab iOS 16.4.
- Benachrichtigt wird bei einer neuen Chat-Nachricht, nach der Ziehung und wenn der eigene Wünscher seine Wünsche ändert.
- Hakt die Google-Anmeldung in der Home-Bildschirm-App, hilft die Anmeldung mit E-Mail und Passwort.

## Lokal entwickeln & testen

Die Emulatoren brauchen Java 21+.

```bash
npm run emulators
```

In einem zweiten Terminal die App starten (läuft dann auf http://localhost:5173 und nutzt die Emulatoren):

```bash
npm run dev
```

Tests für den Ziehungs-Algorithmus:

```bash
npm test
```

Integrationstest (Regeln und Functions, bei laufenden Emulatoren):

```bash
npm run test:integration
```

## Aufbau

| Ordner / Datei | Inhalt |
| --- | --- |
| `web/` | React-App (Vite, TypeScript), PWA-Manifest, Push-Service-Worker (`src/sw.ts`) |
| `functions/` | Cloud Functions: Einrichten, Beitritt, Ziehung (zeitgesteuert und von Hand), Entfernen, Push |
| `functions/src/draw.ts` | Ziehungs-Algorithmus (Kreis mit Paar-Ausschlüssen) und Tests |
| `firestore.rules` | Zugriffsregeln, sichern die Anonymität ab |
| `firebase.json` | Hosting, Functions, Emulatoren |

### Daten in Firestore

```
settings/main                       Gruppenname, Budget, Ziehungstermin, Status, Admins
admin/config                        Einladungscode, Paare (nur Admin)
members/{uid}                       Name, wann Wünsche zuletzt geändert
wishes/{uid}                        Wunschtext + Links [{url, label}] (nur ich + mein Engele)
assignments/{schenkerUid}           recipientUid (nur der Schenker selbst)
chats/{wünscherUid}/messages/{id}   role (santa|recipient|system), text, createdAt
pushTokens/{sha256(token)}          uid, token
```
