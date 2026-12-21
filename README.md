# Ticketshop Abifeier 2027

Ein eigener, kostenloser Ticketshop für die Abifeier 2027 des Phorms Campus München. Er ersetzt pretix.
Er läuft als **Google Apps Script Web-App**, die an ein **Google Sheet** gebunden ist. Man braucht keinen Server und keine Domain, und das Orga-Team sieht alle Bestellungen direkt in der Tabelle.

- Gäste bestellen ohne Konto über einen Link (Deutsch/Englisch).
- Bezahlt wird per Überweisung (mit GiroCode) oder PayPal.
- Nach der Zahlung kommen die Tickets mit QR-Code per E-Mail.
- Am Eingang scannt das Team die QR-Codes mit der normalen Handykamera.

**Einrichten:** siehe [docs/EINRICHTEN.md](docs/EINRICHTEN.md) (Klick für Klick). **Bedienung:** [docs/BEDIENUNG.md](docs/BEDIENUNG.md). **Einlass-Team:** [docs/EINLASS.md](docs/EINLASS.md) (So läuft der Abend). **Vor dem Start klären:** [docs/OFFENE-PUNKTE.md](docs/OFFENE-PUNKTE.md). **Update einspielen:** [docs/UPDATE.md](docs/UPDATE.md).

## Stand

| Etappe | Inhalt | Stand |
|---|---|---|
| 1 | Grundgerüst, `setup()`, Einstellungen, Startseite mit Verfügbarkeit, Manager-Seite | ✅ fertig |
| 2 | Bestellformular, Prüfung, Speicherung, Bestellseite, E-Mail „Bestellung eingegangen“ | ✅ fertig |
| 3 | GiroCode, Buchen von Hand, Kontoauszug-Abgleich, Tickets mit QR (Seite, Mail, PDF), Storno/Erstattung/Umschreiben, Exporte | ✅ fertig |
| 4 | Einlass: Prüfseite mit Team-Code, Einchecken/Rückgängig, Namenssuche, Zähler, Handy-Einrichtung per QR | ✅ fertig |
| 5 | PayPal: Orders API v2 (Sandbox/Live), Einzug nach Rückkehr, stündliches Nachprüfen, „Bei PayPal prüfen“, PayPal.Me als Alternative | ✅ fertig (gegen nachgebautes PayPal getestet) |
| 6 | Automatik: Zahlungserinnerung, Ablauf, Warteliste mit Reservierung, Storno/Umschreiben durch Gäste, Rundmail | ✅ fertig |
| 7 | Feinschliff: Barrierefreiheit (axe-Prüfung ohne Befund), 360-px-Prüfung, Englisch vollständig, „Daten nach der Feier löschen“, Abschlussliste | ✅ fertig |

## Aufbau

```
src/                 ← wird mit clasp zu Google hochgeladen
  appsscript.json    Manifest (Web-App: Ausführen als ich, Zugriff jeder)
  Config.gs          Blätter, Spalten, alle Einstellungen mit Standardwerten
  Texts.gs           ALLE Texte (Webseite, Fehlermeldungen, E-Mails) DE + EN
  Settings.gs        Einstellungen lesen/prüfen/speichern, Verkaufszeitraum
  Orders.gs          Verfügbarkeit, Prüfung, Bestellung speichern (mit Sperre)
  Mail.gs, MailMore.gs  E-Mails, Tageskontingent, Warteschlange
  Payments.gs        bezahlt buchen, Storno, Erstattung, Umschreiben, Kontoauszug-Abgleich
  Qr.gs              QR als SVG/PNG, GiroCode (EPC), Tickets, PDF
  Menu.gs            Menü im Sheet, Exporte, Schalter
  Admin.gs           Manager-Seite (Übersicht, Einstellungen, Abiturientenliste)
  Auth.gs            Admin-/Team-Code, Sperre nach Fehlversuchen
  Checkin.gs         Einlass: Ticket prüfen, einchecken, rückgängig, Suche
  Paypal.gs          PayPal Orders API v2: anlegen, einziehen, nachprüfen (ohne Webhooks)
  Auto.gs            stündlich: Zahlungserinnerung, Ablauf
  Waitlist.gs        Warteliste, Einladung mit Platzreservierung
  SelfService.gs     Gäste stornieren/schreiben um (Bestellseite)
  Broadcast.gs       Rundmail mit Vorschau und Testversand
  MailMore2.gs       Mails: Erinnerung, Ablauf, Warteliste, Rundmail, Erstattung (Team)
  Cleanup.gs         „Daten nach der Feier löschen“ mit Vorschau
  Web.gs             doGet und alle öffentlichen api_*-Funktionen
  Setup.gs           setup(), Menü im Sheet, stündliche Automatik
  Legal.gs           Impressum, Datenschutz, Stornoregeln (Entwürfe)
  Store.gs, Util.gs  Tabellenzugriff, Hilfsfunktionen
  QrLib.gs           QR-Code-Bibliothek (qrcode-generator, MIT), mitgeliefert
  Logo.gs            Logo als eingebettetes Bild
  Index.html, Styles.html, App.html, AppAdmin.html, AppCheckin.html, AppPaypal.html, AppMore.html   Webseite (ohne Framework)
  BankDialog.html    Kontoauszug-Dialog im Sheet
tests/               automatische Tests mit nachgebauten Google-Diensten und nachgebautem PayPal
dev/server.js        lokale Vorschau: npm run dev → http://localhost:8080
docs/                Anleitungen
```

### Sicherheitsprinzipien
- Funktionen, deren Name auf `_` endet, sind in Apps Script privat. Von außen aufrufbar sind nur `doGet`, `api_*`, Menü-Funktionen (laufen nur im Sheet), `setup` und `cronHourly`. Ein Test prüft das.
- Preis, Anzahl, Grenzen und Pflichtfelder prüft immer der Server. Der Betrag wird nur dort berechnet.
- Verfügbarkeit prüfen und Bestellung speichern passiert gemeinsam unter `LockService`. Ein Doppelklick erzeugt dank Absende-ID nur eine Bestellung.
- Jeder Text wird mit `'` ins Sheet geschrieben. Formeln wie `=1+1` werden so nie ausgeführt, und `+49 …` bleibt unverändert.
- Die Webseite setzt Gasteingaben nur als Text ein (`textContent`), E-Mails escapen alles.
- Bestellseiten öffnen sich nur mit Code **und** geheimem 24-stelligem Schlüssel.
- Die Einlass-Seite zeigt ohne Team-Anmeldung keine Ticketdaten. Wer als Gast den eigenen QR-Code scannt, sieht nur „Nur für das Einlass-Team“.
- PayPal: Der Betrag kommt immer aus dem Sheet. Gebucht wird nur, wenn PayPal „COMPLETED“ meldet und Betrag, Währung und Bestellcode stimmen. Doppelte Aufrufe sind harmlos (PayPal-Request-Id, ORDER_ALREADY_CAPTURED). Sandbox-PayPal sehen nur Testbestellungen.
- Geheimnisse (Admin-/Team-Code, PayPal-Zugangsdaten) liegen nur in den Script Properties.

## Entwickeln & testen

```bash
npm install
```

```bash
npm test
```

```bash
npm run dev
```

`npm test` führt die automatischen Tests aus, `npm run dev` startet die lokale Vorschau.

Hochladen zu Google: `.clasp.json` anlegen (siehe `.clasp.json.example`), dann `npm run push`.
