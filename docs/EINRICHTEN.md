# Einrichten – Klick für Klick

Für diese Anleitung brauchst du keine Programmierkenntnisse. Rechne beim ersten Mal mit etwa 30–45 Minuten.
Was du tippen oder einfügen musst, steht in `grauen Kästen`.

> **Wichtig:** Passwörter, Codes und das PayPal-Secret trägst du nur selbst ein, an den Stellen, die hier beschrieben sind. Schick sie nie per Chat oder E-Mail.

---

## Teil A – Einmalig vorbereiten

### A1. Google-Konto wählen
Am einfachsten ist ein **eigenes, neues Gmail-Konto nur für die Abifeier**, z. B. `abifeier2027.phorms@gmail.com`.
- Ein Schulkonto kann öffentliche Web-Apps sperren.
- Über dieses Konto gehen alle E-Mails an die Gäste raus. Es darf höchstens ca. 100 Empfänger pro Tag anschreiben, der Shop wartet dann automatisch.

Melde dich in deinem Browser mit diesem Konto an (am besten in einem eigenen Chrome-Profil).

### A2. Google Sheet anlegen
1. Öffne <https://sheets.new>. Es öffnet sich eine leere Tabelle.
2. Klicke oben links auf „Unbenannte Tabelle“ und nenne sie `Abifeier 2027 – Tickets`.

### A3. Apps-Script-Projekt öffnen und Skript-ID kopieren
1. Klicke in der Tabelle oben im Menü auf **Erweiterungen → Apps Script**. Ein neuer Tab öffnet sich.
2. Klicke oben links auf „Unbenanntes Projekt“ und nenne es `Abifeier-Ticketshop`.
3. Klicke links auf das **Zahnrad (Projekteinstellungen)**.
4. Setze den Haken bei **„Manifestdatei „appsscript.json“ im Editor anzeigen“**.
5. Unter **IDs** steht die **Skript-ID**. Klicke auf **Kopieren** und füge sie vorerst in eine Notiz ein.

### A4. Apps Script API einschalten
1. Öffne <https://script.google.com/home/usersettings>.
2. Stelle **Google Apps Script API** auf **Ein**.

### A5. Node.js installieren (einmalig, für das Hochladen)
1. Öffne <https://nodejs.org> und lade die Version **LTS** herunter.
2. Installiere sie mit allen Standardeinstellungen (immer „Weiter“).

### A6. Code herunterladen
Lade den Ordner `abifeier-ticketshop` herunter (ZIP) und entpacke ihn, z. B. in deinen Ordner **Dokumente**.

### A7. Terminal öffnen und in den Ordner wechseln
- **Mac:** Drücke `⌘ + Leertaste`, tippe `Terminal` und drücke Enter.
- **Windows:** Drücke die Windows-Taste, tippe `cmd` und drücke Enter („Eingabeaufforderung“).

Tippe `cd ` (mit Leerzeichen) und ziehe dann den entpackten Ordner mit der Maus in das Terminal-Fenster. Der Pfad wird eingefügt. Drücke Enter.

### A8. Das Hochlade-Werkzeug „clasp“ installieren und anmelden
Tippe nacheinander (jeweils Enter drücken und warten, bis es fertig ist):

```bash
npm install -g @google/clasp
```

```bash
clasp login
```

Es öffnet sich der Browser. Wähle **das Abifeier-Konto** und klicke auf **Zulassen**. Danach steht im Terminal „Authorization successful“.

> Mac-Fehler „permission denied“? Dann schreib `sudo ` davor und gib dein Mac-Passwort ein (beim Tippen ist nichts zu sehen, das ist normal).

### A9. Skript-ID eintragen
1. Öffne im Ordner die Datei `.clasp.json.example` mit einem Texteditor (Mac: TextEdit, Windows: Editor).
   *Die Datei ist evtl. versteckt: Mac `⌘ + ⇧ + .` im Finder; Windows: Explorer → Ansicht → Ausgeblendete Elemente.*
2. Ersetze `HIER-DIE-SKRIPT-ID-EINTRAGEN` durch die Skript-ID aus A3 (die Anführungszeichen bleiben stehen).
3. Speichere die Datei unter dem Namen **`.clasp.json`** (ohne `.example`) im selben Ordner.

### A10. Code hochladen
Im Terminal:

```bash
clasp push -f
```

Es erscheint eine Liste mit etwa 35 Dateien („Pushed 35 files“). Im Apps-Script-Tab siehst du nach dem Neuladen (F5) links die Dateien `Admin.gs`, `App.html` usw.

---

## Teil B – Shop einrichten

### B1. Tabellenblätter anlegen (setup)
1. Im Apps-Script-Tab links auf die Datei **Setup.gs** klicken.
2. Oben in der Leiste im Auswahlfeld neben „Debuggen“ die Funktion **setup** wählen.
3. Auf **▶ Ausführen** klicken.
4. Beim ersten Mal fragt Google nach Berechtigungen:
   - **Berechtigungen prüfen** → das Abifeier-Konto wählen.
   - Es kommt „Google hat diese App nicht überprüft“. Das ist normal, weil es dein eigenes Skript ist. Klicke auf **Erweitert** → **Zu Abifeier-Ticketshop wechseln (unsicher)**.
   - Falls Häkchen angezeigt werden: **Alle auswählen** → **Weiter**/**Zulassen**.
5. Unten im „Ausführungsprotokoll“ steht „Ausführung abgeschlossen“.

In der Tabelle gibt es jetzt die Blätter **Einstellungen, Bestellungen, Tickets, Abiturienten, Warteliste, E-Mail-Warteschlange, Protokoll**.

### B2. Als Web-App bereitstellen
1. Im Apps-Script-Tab oben rechts auf **Bereitstellen → Neue Bereitstellung**.
2. Neben „Typ auswählen“ auf das **Zahnrad** → **Web-App**.
3. Ausfüllen:
   - Beschreibung: `Ticketshop`
   - **Ausführen als: Ich (dein Abifeier-Konto)**
   - **Zugriff: Jeder**
4. **Bereitstellen** klicken. Wenn nötig, noch einmal Zugriff erlauben.
5. Die **Web-App-URL** (endet auf `/exec`) mit **Kopieren** kopieren. **Das ist der Link für die Gäste.**

### B3. Shop-Link eintragen
1. Zurück zur Tabelle und die Seite neu laden (F5). Oben erscheint das Menü **🎟️ Ticketshop**.
2. Im Blatt **Einstellungen** die Zeile **„Shop-Link (Web-App-URL …)“** suchen und die URL aus B2 in die Spalte **Wert** einfügen.

### B4. Zugangscodes holen
Menü **🎟️ Ticketshop → Zugangscodes anzeigen**:
- **Admin-Code**: für die Manager-Seite (nur Orga-Team)
- **Team-Code**: für den Einlass am Abend

Notiere sie in einem Passwort-Manager oder auf Papier, nicht im Chat.

### B5. Manager-Seite öffnen und Angaben ergänzen
Menü **🎟️ Ticketshop → Manager-Seite öffnen** (oder Shop-Link + `?v=admin`), dann den Admin-Code eingeben.

Unter **Einstellungen** trägst du nach und nach ein (gelb markiert = fehlt noch):
- **Überweisung**: Kontoinhaber, IBAN (wird auf Gültigkeit geprüft), BIC
- **PayPal**: siehe Teil C
- **Impressum**: verantwortliche Person
- **Verkauf**: Verkaufsstart/-ende, Shop offen, Testmodus

Unter **Abiturienten** fügst du die Klassenliste ein: ein Name pro Zeile. Gäste sehen diese Liste nicht.

Alles lässt sich auch direkt im Blatt **Einstellungen** in der Spalte **Wert** ändern.

### B6. Testen
Der Shop startet im **Testmodus** (gelbes Banner). Bestell über den Shop-Link ein paar Tickets an deine eigene Adresse. Testbestellungen zählen nicht zum echten Kontingent.

---

## Teil C – PayPal

Es gibt drei Möglichkeiten. Du stellst sie im **Blatt Einstellungen** (oder auf der Manager-Seite unter **Einstellungen → PayPal**) bei **„PayPal“** ein:

| Wert | Was passiert | Was du brauchst |
|---|---|---|
| `aus` | Nur Überweisung | nichts |
| `paypalme` | Gäste bekommen einen PayPal.Me-Link mit dem richtigen Betrag. Ihr bucht die Zahlung **von Hand** als bezahlt. | ein PayPal-Konto mit PayPal.Me-Namen |
| `automatisch` | Gäste zahlen über PayPal und bekommen ihre Tickets **sofort**. Niemand muss etwas buchen. | ein PayPal-**Geschäftskonto** (kostenlos) und eine „App“ im PayPal-Entwicklerbereich |

Zwei Regeln gelten für beide PayPal-Varianten:
- **Gäste zahlen keine PayPal-Gebühr.** Die Gebühr zieht PayPal vom eingehenden Geld ab und trägt das Komitee. Die aktuellen Preise stehen bei PayPal unter „Gebühren“.
- Bitte Gäste **nie** auffordern, „Freunde und Familie“ zu wählen. Das ist für Ticketverkäufe nicht gedacht, und die Gäste hätten dann keinen Käuferschutz.

### C1. Variante `paypalme` (ohne Entwicklerbereich)
1. In der PayPal-App oder auf paypal.com unter **PayPal.Me** deinen Namen nachsehen. Er steht hinter `paypal.me/`.
2. In den Einstellungen: **PayPal** = `paypalme`, **PayPal.Me-Name** = nur dieser Name (ohne `paypal.me/`).
3. Gäste geben den Bestellcode als Nachricht an.
4. Du prüfst in PayPal, ob das Geld da ist, und klickst **Als bezahlt buchen**. Das geht im Sheet-Menü oder auf der Manager-Seite.

### C2. Variante `automatisch` – zuerst mit Spielgeld (Sandbox)

Die Sandbox ist eine Testumgebung von PayPal mit Spielgeld. Damit probierst du alles aus, ohne dass echtes Geld fließt.

**Zugangsdaten für die Sandbox holen**
1. **developer.paypal.com** öffnen.
2. Oben rechts auf **Log in to Dashboard** klicken und mit dem PayPal-Konto des Komitees anmelden.
3. Oben ist ein Schalter **Sandbox / Live**. Er muss auf **Sandbox** stehen.
4. Links bzw. oben auf **Apps & Credentials** klicken, dann auf **Create App**.
5. Als **App Name** zum Beispiel `Abifeier Ticketshop` eingeben. Als Typ **Merchant** wählen. Dann auf **Create App** klicken.
6. Du siehst jetzt die **Client ID** und darunter den **Secret** (eventuell erst nach Klick auf **Show**). **Schick sie niemandem, auch nicht mir im Chat.**

> PayPal ändert die Bezeichnungen im Entwicklerbereich gelegentlich. Wenn ein Knopf anders heißt, such nach „Apps & Credentials“ bzw. „REST API apps“.

**Bei uns eintragen**
1. Manager-Seite öffnen → **Einstellungen** → ganz unten **PayPal-Zugangsdaten**.
2. Client-ID in das Feld **Client-ID** kopieren und Secret in das Feld **Secret** kopieren.
3. Auf **Zugangsdaten speichern** klicken. Sie landen nur in den geschützten Skript-Eigenschaften, nicht im Sheet und nicht im Code. Danach kann sie auch auf der Manager-Seite niemand mehr lesen.
4. Auf **Verbindung testen** klicken. Es sollte erscheinen: „✓ Verbindung zu PayPal (Sandbox – Test) klappt.“
5. Im Abschnitt **PayPal** einstellen:
   - **PayPal** = `automatisch`
   - **PayPal-Umgebung** = `sandbox`

**Testkauf mit Spielgeld**
1. Im PayPal-Entwicklerbereich (Schalter **Sandbox**) unter **Testing Tools → Sandbox Accounts** gibt es ein Konto vom Typ **Personal**. Mit diesem Käufer-Testkonto zahlst du.
2. Bei diesem Konto auf **⋯ → View/Edit Account** klicken. Dort stehen die E-Mail-Adresse und das Passwort des Testkontos.
3. Der Shop muss im **Testmodus** sein (gelbes Banner).
4. Eine Bestellung mit **PayPal** aufgeben und auf **Weiter zu PayPal** tippen. Mit dem Testkonto anmelden und bezahlen.
5. Du landest wieder auf der Bestellseite. Nach ein paar Sekunden erscheinen die Tickets, und die Mail mit den Tickets kommt.
6. Probier auch **Abbrechen** bei PayPal. Die Bestellseite sagt dann freundlich, dass du es nochmal versuchen kannst.

Solange die Umgebung auf `sandbox` steht, sehen **echte Gäste PayPal gar nicht**, nur Testbestellungen. So kann niemand aus Versehen mit Spielgeld „bezahlen“.

### C3. Umstellen auf echtes Geld (Live)
1. Im PayPal-Entwicklerbereich den Schalter oben auf **Live** stellen.
2. Wie in C2 eine App anlegen: **Apps & Credentials → Create App**.
3. Das funktioniert nur mit einem **Geschäftskonto**. Falls PayPal danach fragt: Ein privates Konto lässt sich in den PayPal-Einstellungen kostenlos in ein Geschäftskonto umwandeln. PayPal fragt dann nach Angaben zum Verein bzw. Komitee.
4. Die **Live**-Client-ID und das **Live**-Secret auf der Manager-Seite eintragen. Das ersetzt die Sandbox-Daten.
5. **PayPal-Umgebung** = `live` und auf **Verbindung testen** klicken. Es sollte erscheinen: „LIVE – echtes Geld … klappt.“
6. Am besten einen echten Testkauf mit einem Ticket machen und ihn danach in PayPal zurückzahlen.

### C4. Wenn etwas hakt
- **Gast hat bezahlt, aber keine Tickets:**
  - Der stündliche Automatik-Lauf prüft offene PayPal-Zahlungen nach und bucht sie.
  - Sofort geht es auf der Manager-Seite: **Bestellungen** → Bestellung anklicken → **Bei PayPal prüfen**.
- **Notiz „PayPal-Zahlung passt nicht“:** Der Betrag stimmte nicht. Das Tool hat **nicht** gebucht. Bitte in PayPal nachsehen und von Hand entscheiden.
- **Zurückzahlen (Storno):**
  - Das Tool zahlt nie Geld zurück.
  - In PayPal unter **Aktivitäten** die Zahlung öffnen und **Rückzahlung** wählen.
  - Danach bei der Bestellung **Als erstattet markieren**.

---

## Teil D – Updates einspielen
Wenn es eine neue Version des Codes gibt:
1. Neuen Ordner herunterladen und deine `.clasp.json` hineinkopieren.
2. Im Terminal in den Ordner wechseln (A7) und `clasp push -f` ausführen.
3. Im Apps-Script-Tab: **Bereitstellen → Bereitstellungen verwalten** → beim Ticketshop auf den **Stift (Bearbeiten)** → bei **Version** „**Neue Version**“ wählen → **Bereitstellen**.

**Der Link für die Gäste bleibt dabei gleich.** Bitte nicht „Neue Bereitstellung“ wählen, sonst entsteht ein neuer Link.

4. Danach einmal **🎟️ Ticketshop → Einrichten / reparieren** ausführen. Neue Spalten und Einstellungen werden ergänzt, nichts wird gelöscht.

---

## Wer darf das Sheet sehen?
- **Bearbeiten** nur du und eine Vertretung. Wer bearbeiten darf, kann auch den Code und die PayPal-Zugangsdaten sehen.
- Weitere Orga-Leute höchstens **Betrachter**.
- Das Einlass-Team braucht **keinen** Zugriff aufs Sheet, nur den Team-Code.
