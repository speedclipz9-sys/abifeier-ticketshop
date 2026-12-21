# Ein Update einspielen

So bringst du eine neue Version des Ticketshops in deinen laufenden Shop.
Deine Daten (Einstellungen, Bestellungen, Abiturienten, Zugangscodes) bleiben dabei erhalten,
denn sie liegen in der Tabelle und nicht im Programm.

## 1. Neue Dateien in deinen Ordner kopieren

1. Die neue ZIP-Datei herunterladen und entpacken (Rechtsklick → „Alle extrahieren“).
2. Im entpackten Ordner den Ordner **`src`** kopieren.
3. Deinen **bisherigen** Ordner `abifeier-ticketshop` öffnen (den, in dem die Datei `.clasp.json` liegt)
   und den Ordner `src` dort einfügen. Windows fragt: **„Dateien im Ziel ersetzen“** wählen.

## 2. Hochladen

1. Im bisherigen Ordner oben in die Adresszeile klicken, `cmd` tippen, Enter drücken.
2. Eingeben und Enter drücken:

   ```
   clasp push -f
   ```

   Am Ende steht „Pushed … files“.

## 3. Neue Version freischalten (wichtig!)

1. Apps Script öffnen (in der Tabelle: **Erweiterungen → Apps Script**).
2. Oben rechts **Bereitstellen → Bereitstellungen verwalten**.
3. Die bestehende Bereitstellung anklicken, dann oben das **Stift-Symbol (Bearbeiten)**.
4. Bei „Version“ **„Neue Version“** auswählen.
5. **Bereitstellen** klicken, dann **Fertig**.

⚠️ **Nicht** „Neue Bereitstellung“ wählen – sonst gibt es einen neuen Link, und alle bisherigen
Links in Mails und QR-Codes zeigen weiter auf die alte Version.

## 4. Prüfen

- Den Shop-Link öffnen und einmal neu laden.
- Wenn du sehen willst, welche Version läuft: in der Tabelle **🎟️ Ticketshop → Einrichten / reparieren**
  anklicken. Danach steht im Blatt **Protokoll** „Einrichtung ausgeführt“ mit der Versionsnummer.
  Das ändert nichts an deinen Daten.

## Was ist neu?

### Version 1.2.0 (Vorschläge vom Elternvertreter)
- **Keine Namen je Gast mehr:** Man wählt nur die Anzahl (z. B. 4 Personen). Alle Tickets laufen auf den
  Namen der bestellenden Person („Bestellt von …“, Ticket 1/4, 2/4 …).
- **Essen:** Nur noch eine Frage: „Wie viele davon essen vegetarisch oder vegan?“ (0 bis Anzahl).
- **Allergien/Unverträglichkeiten** und die **Rechnungsadresse** sind aus dem Formular entfernt.
- **Verwendungszweck = Bestellcode + Name der Abiturientin / des Abiturienten**, z. B.
  „ABI27-K7QF2 Kira Ruessmann“ (Umlaute werden für die Bank umschrieben). Gilt auch für den
  GiroCode und als Nachricht bei PayPal. Der Kontoauszug-Abgleich erkennt das weiterhin.
- **Hinweis nach der Bestellung** (Bestellseite und Bestätigungsmail): „Deine Bestellung wurde
  übernommen. Sobald du bezahlt hast, bekommst du deine Tickets per E-Mail.“
- Gäste können auf ihrer Bestellseite nur noch **stornieren** (Umschreiben entfällt, weil es keine Namen je Ticket gibt).
- Datenschutzhinweise angepasst (keine Gästenamen, keine Allergie-Angaben, keine Rechnungsadresse).

**Danach in der Tabelle (Blatt „Einstellungen“) bitte von Hand anpassen**, weil diese Texte dort stehen:
- **Produkttext (DE/EN):** Den Satz „Das Ticket wird auf den Namen des Gastes ausgestellt.“ löschen.
- **Stornoregel (DE/EN):** Den Satz „Statt zu stornieren, kannst du ein Ticket auch auf eine andere Person umschreiben.“ löschen.

### Version 1.1.0
- **Namenssuche bei „Name der Abiturientin / des Abiturienten“:** Man tippt ein paar Buchstaben
  (z. B. „paula“ oder „simson“) und wählt den Namen aus den Vorschlägen. Die ganze Liste ist nie
  öffentlich sichtbar, es erscheinen nur passende Namen (höchstens 8).
- Umlaute sind egal: „russ“, „ruess“ und „rüß“ finden alle „Rüßmann“.
- Fehlen beim Abtippen Namensteile (z. B. „Jasper Simson“ statt „Jasper von Simson“) und passt
  genau eine Person, wird sie trotzdem erkannt.
