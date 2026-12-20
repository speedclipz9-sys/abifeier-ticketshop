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

Es erscheint eine Liste mit etwa 18 Dateien („Pushed 18 files“). Im Apps-Script-Tab siehst du nach dem Neuladen (F5) links die Dateien `Admin.gs`, `App.html` usw.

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

## Teil C – PayPal (folgt in Etappe 5)
- **Ohne Geschäftskonto:** Einstellung „PayPal“ = `paypalme` und den PayPal.Me-Namen eintragen. Das Orga-Team bestätigt Zahlungen von Hand.
- **Mit Geschäftskonto (automatisch):** Client-ID und Secret auf der **Manager-Seite → Einstellungen → PayPal-Zugangsdaten** eintragen. Sie werden nur in den geschützten Skript-Eigenschaften gespeichert, nicht im Sheet. Die genaue Anleitung kommt mit Etappe 5.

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
