# Offene Punkte vor dem Verkaufsstart

Stand: Version 1.0.0. Das ist **keine Rechtsberatung**. Die rechtlichen Punkte bitte mit der Schule bzw. einer fachkundigen Person klären.

## Von dir einzutragen (Manager-Seite → Einstellungen)
- [ ] **Kontoinhaber, IBAN** (BIC freiwillig)
- [ ] **PayPal:** Variante wählen (`aus` / `paypalme` / `automatisch`). Bei `automatisch`: Sandbox testen, dann Live-Zugangsdaten eintragen und PayPal-Umgebung auf `live` stellen (Anleitung Teil C)
- [ ] **Abiturientenliste** (Reiter Abiturienten)
- [ ] **Verkaufsstart / Verkaufsende**
- [ ] **Impressum: verantwortliche Person.** Es muss eine erreichbare natürliche Person mit Namen sein, nicht nur „Komitee“.
- [ ] **Shop-Link** eintragen (Einrichten B3)

## Mit der Schule klären
- [ ] **Logo** von Phorms: Darf es auf Shop, Tickets und Mails verwendet werden?
- [ ] **Wer ist Verkäufer bzw. Vertragspartner?** Komitee, Förderverein oder Schule? Davon hängen Impressum, Datenschutzerklärung und die Frage ab, auf welches Konto das Geld geht.
- [ ] **Lehrkräfte:** Sie kommen ohne Ticket rein. Gibt es eine eigene Liste für den Einlass?
- [ ] Gibt es eine **Altersgrenze oder Aufsicht** (Minderjährige, Alkohol)? Falls ja, gehört das in den Produkttext.

## Von einer fachkundigen Person prüfen lassen
- [ ] **Impressum, Datenschutzerklärung, Stornoregeln:** Das sind Entwürfe mit dem Hinweis „ENTWURF – vor dem Start prüfen“. Den Hinweis entfernt man in `src/Legal.gs`, sobald die Texte geprüft sind.
- [ ] **Allergie-Angaben** sind Gesundheitsdaten. Ist die Einwilligung so in Ordnung? Wer darf sie sehen? (Das Catering bekommt sie ohne Kontaktdaten.)
- [ ] **Google als Auftragsverarbeiter:** Bei einem privaten Google-Konto gibt es keinen Auftragsverarbeitungsvertrag wie bei Google Workspace. Ist das für euch vertretbar, oder lieber ein Konto der Schule bzw. des Vereins?
- [ ] **Aufbewahrung:** Wie lange müssen die Abrechnungsdaten aufbewahrt werden (Kasse des Komitees bzw. Vereins)?
- [ ] **Steuern:** Muss für 141 × 100 € (rund 14.100 €) etwas beachtet werden, etwa Gemeinnützigkeit oder Umsatzsteuer? Das hängt davon ab, wer verkauft.

## Technisch noch nicht im echten Google getestet
Alles ist mit nachgebauten Google- und PayPal-Diensten getestet (59 automatische Tests) und im Browser durchgeklickt. Beim Einrichten bitte einmal selbst prüfen:
- [ ] **Bestellung von Handy und Laptop**, auf Deutsch und Englisch
- [ ] **Mails kommen an** und landen nicht im Spam. **PDF-Anhang** mit QR-Codes ist lesbar.
- [ ] **GiroCode** mit einer echten Banking-App scannen
- [ ] **PayPal-Sandbox-Kauf** (Teil C2)
- [ ] **Einlass:** Handy per Einrichtungs-QR anmelden, dann mit der Kamera-App ein Ticket scannen, auf iPhone **und** Android
- [ ] Ein paar Tage später: Kam die **Zahlungserinnerung** (stündlicher Automatik-Lauf)?
- [ ] Danach: **Testbestellungen löschen** und **Testmodus aus**

## Bewusst nicht eingebaut
- **Apple/Google Wallet:** Stattdessen gibt es PDF und Screenshot. Apple Wallet braucht ein kostenpflichtiges Entwicklerkonto.
- **Einzelne Tickets einer Bestellung** können Gäste nicht selbst stornieren, nur die ganze Bestellung. Einzelne Tickets regelt das Orga-Team von Hand.
- **Rückzahlungen** macht das Tool nie. Ihr zahlt selbst bei Bank oder PayPal zurück.
