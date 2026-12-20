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
