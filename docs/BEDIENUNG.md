# Bedienung für das Orga-Team

Alles geht auf zwei Wegen:
- **Manager-Seite:** Shop-Link + `?v=admin`, mit dem Admin-Code anmelden. Funktioniert auch auf dem Handy.
- **Google Sheet:** Menü **🎟️ Ticketshop**

## Überweisungen buchen (Kontoauszug-Abgleich)
1. Im Online-Banking die Umsätze als **CSV** exportieren. Die Funktion heißt meist „Export“ oder „Umsätze herunterladen“.
2. Die Datei mit einem Texteditor öffnen, alles markieren (`Strg/⌘ + A`) und kopieren.
3. **Manager-Seite → Kontoauszug** (oder Menü **Kontoauszug abgleichen …**) öffnen, den Text einfügen und auf **Prüfen** klicken.
4. Die Vorschau zeigt pro Zahlung einen Status:

   | Status | Bedeutung | Was tun |
   |---|---|---|
   | **passt** | Code gefunden, Betrag stimmt | angehakt lassen |
   | **Betrag falsch** | zu wenig, zu viel oder doppelt so viel | Gast anschreiben, ggf. von Hand buchen oder Differenz erstatten |
   | **doppelt im Auszug** | derselbe Code zweimal überwiesen | zweite Zahlung erstatten |
   | **schon bezahlt – doppelte Zahlung?** | Bestellung war schon bezahlt | prüfen, ggf. erstatten |
   | **Bestellung storniert** | Geld für eine stornierte Bestellung | erstatten |
   | **nicht gefunden / kein Bestellcode** | Code falsch geschrieben oder fehlt | anhand des Namens in „Bestellungen“ suchen und von Hand buchen |

5. Auf **Markierte als bezahlt buchen** klicken. Die Gäste bekommen sofort ihre Tickets per E-Mail.

Gebucht wird nur, was du bestätigst. Ausgehende Zahlungen (Minusbeträge) werden ignoriert.

## Einzelne Bestellung bearbeiten
Auf der **Manager-Seite → Bestellungen** auf die Bestellung tippen. Im Sheet geht es auch: Zeile markieren und dann Menü **Markierte Bestellung**.
- **Als bezahlt buchen:** z. B. bei PayPal.Me oder Barzahlung. Der Gast bekommt die Tickets per E-Mail.
- **Bei PayPal prüfen** (nur bei PayPal „automatisch“): fragt PayPal sofort, ob das Geld da ist, und bucht dann. Normalerweise passiert das von selbst – direkt nach der Zahlung oder spätestens im stündlichen Automatik-Lauf.
- **Stornieren:** Die Plätze werden frei, und der Gast bekommt eine E-Mail. War die Bestellung schon bezahlt, erstattest du das Geld **selbst** bei Bank oder PayPal und klickst danach auf **Als erstattet markieren**.
- **Tickets erneut senden:** wenn jemand die Mail nicht findet.
- **Name ändern** (Umschreiben auf eine andere Person): Das Ticket bekommt einen **neuen QR-Code**, der alte gilt dann nicht mehr. Die neuen Tickets gehen automatisch per E-Mail raus.

## Exporte (Menü → Exporte)
- **Catering:** Gäste, Essen und Allergien, ohne Kontaktdaten. Weitergeben über „Datei → Herunterladen → PDF“.
- **Gästeliste für den Einlass:** sortiert nach Nachnamen. Am Vorabend ausdrucken, als Notfallplan ohne Internet.

## Schalter (Menü → Schalter)
- **Shop öffnen/schließen**
- **Testmodus an/aus:** Vor dem Start ausschalten.
- **Testbestellungen löschen:** löscht nur Bestellungen, die als Test markiert sind. Zur Sicherheit musst du `LÖSCHEN` eintippen.

## Was automatisch passiert (stündlich)
- **Zahlungserinnerung:** Ist eine Bestellung nach **10 Tagen** (Einstellung „Erinnerung nach“) noch offen, bekommt der Gast einmal eine freundliche Erinnerung mit den Zahlungsdaten.
- **Ablauf:**
  - **2 Tage nach der Zahlungsfrist** (Einstellung „Ablauf nach Fristende“) wird eine unbezahlte Bestellung **abgelaufen**.
  - Die Plätze sind dann wieder frei, und der Gast bekommt eine Mail.
  - Kommt das Geld doch noch, kannst du die Bestellung trotzdem **Als bezahlt buchen**, solange Plätze frei sind.
- **PayPal:** Offene PayPal-Zahlungen werden nachgeprüft. Vor dem Ablauf wird immer noch einmal bei PayPal nachgesehen.
- **Warteliste:** Abgelaufene Einladungen werden markiert, die Plätze sind wieder frei.
- **E-Mail-Warteschlange:** Mails, die wegen des Tageslimits warten, gehen raus.

Sofort auslösen: **Manager-Seite → Übersicht → Automatik → Jetzt ausführen**.

## Gäste ändern selbst (Bestellseite)
Bis zum Beginn der Feier können Gäste auf ihrer Bestellseite unter **„Ändern oder stornieren“**:
- **ein Ticket umschreiben:**
  - Das Ticket bekommt einen neuen QR-Code, der alte gilt nicht mehr.
  - Ist die Bestellung bezahlt, kommen die neuen Tickets per Mail.
- **die ganze Bestellung stornieren:**
  - Die Plätze werden frei.
  - War schon bezahlt, bekommt ihr eine Mail **„Erstattung nötig“** an die Kontakt-E-Mail.
  - **Bitte zahlt dann selbst zurück** (Bank oder PayPal) und klickt danach bei der Bestellung auf **Als erstattet markieren**.
  - Das Tool überweist nie Geld.

Gesperrt ist das, sobald ein Ticket der Bestellung eingecheckt ist. Ganz abschalten: Einstellung **„Gäste dürfen selbst stornieren und umschreiben“** = `nein`.

Einzelne Tickets einer Bestellung stornieren geht für Gäste nicht, nur die ganze Bestellung. Das kannst du mit ihnen von Hand klären.

## Warteliste
Ist alles ausverkauft, können sich Interessierte auf der Startseite in die Warteliste eintragen (Name, E-Mail, Anzahl).

**So rückt jemand nach:**
1. Ein Platz wird frei, weil jemand storniert oder eine Bestellung abgelaufen ist.
2. Manager-Seite → **Warteliste** → bei der ersten passenden Person auf **Einladen** tippen.
3. Die Plätze sind jetzt **48 Stunden** (Einstellung „Warteliste: Reservierung gilt“) nur für diese Person reserviert. Für alle anderen bleibt der Shop ausverkauft.
4. Die Person bekommt eine Mail mit einem **persönlichen Link** und kann damit ganz normal bestellen.
5. Bestellt sie nicht rechtzeitig, verfällt die Einladung. Die Plätze sind wieder frei, und du lädst die nächste Person ein.

„Einladen“ geht nur, wenn genug Plätze frei sind.

## Rundmail an alle Gäste
Manager-Seite → **E-Mail** → **Rundmail an Gäste**:
1. Empfänger wählen, zum Beispiel alle bezahlten Bestellungen.
2. Betreff und Text auf Deutsch eintragen. Englisch ist freiwillig, ohne Englisch bekommen englische Gäste den deutschen Text.
   - `{name}` wird durch den Namen ersetzt, `{code}` durch den Bestellcode.
3. Auf **1. Vorschau** tippen. Du siehst die Mail und die Zahl der Empfänger.
4. Auf **2. Testmail an mich** tippen und die Mail im eigenen Postfach ansehen.
5. Die Zahl der Empfänger eintippen und auf **An alle senden** tippen.

Gmail erlaubt etwa **100 Mails pro Tag**. Was darüber liegt, geht automatisch in den nächsten Stunden und Tagen raus (Warteschlange). Plane Rundmails deshalb ein paar Tage vor dem Termin.

## Nach der Feier: Daten löschen
Aus Datenschutzgründen sollen Namen, E-Mails, Allergien usw. gelöscht werden, sobald sie nicht mehr gebraucht werden.

1. Erst **alle Erstattungen erledigen** und jeweils **Als erstattet markieren**. Vorher geht das Löschen nicht.
2. Manager-Seite → **Nach der Feier** (oder Menü **Schalter → Daten nach der Feier löschen …**).
3. Die Vorschau lesen. Sie zeigt, was gelöscht wird und was bleibt. Für die Abrechnung bleiben pro Bestellung: Code, Datum, Anzahl, Betrag, Zahlungsart, Status und PayPal-Nummern.
4. `DATEN LÖSCHEN` eintippen und bestätigen. Der Shop wird geschlossen, und alle Zugangscodes werden neu erzeugt.
5. **Danach noch von Hand:**
   - **Versionsverlauf:** Google Sheets bewahrt alte Fassungen auf. Deshalb im Sheet **Datei → Kopie erstellen** wählen (die Kopie hat keinen Verlauf) und dann das Original in den Papierkorb legen und den Papierkorb leeren. Oder du lädst die Abrechnung herunter (**Datei → Herunterladen → Excel**) und löschst die ganze Tabelle.
   - **Gmail:** Im Konto, unter dem der Shop läuft, liegen die verschickten Mails im Ordner **Gesendet**. Bitte löschen, zum Beispiel per Suche nach dem Veranstaltungsnamen.
   - **PayPal:** Auf der Manager-Seite → Einstellungen die PayPal-Zugangsdaten **löschen**. Im PayPal-Entwicklerbereich die App löschen.
   - **Ausdrucke** der Gästeliste vernichten.

