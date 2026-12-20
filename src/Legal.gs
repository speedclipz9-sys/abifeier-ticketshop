/**
 * Impressum, Datenschutz und Stornoregeln – ENTWÜRFE, gefüllt aus den Einstellungen.
 * Vor dem Start von einer fachkundigen Person prüfen lassen. Keine Rechtsberatung.
 */

function legalHtml_(view, lang) {
  var s = getSettings_();
  var en = lang === 'en';
  var person = isPlaceholder_(s.imprint_person) ? '‹' + (en ? 'responsible person – please add' : 'verantwortliche Person – bitte eintragen') + '›' : s.imprint_person;
  var mail = s.imprint_email || s.contact_email;
  var event = en ? s.event_name_en : s.event_name_de;
  var draft = '<p class="draft">' + (en ? 'DRAFT – to be checked before going live.' : 'ENTWURF – vor dem Start prüfen.') + '</p>';
  var addr = '<p>' + esc_(s.imprint_name) + '<br>' + esc_(person) + '<br>' + esc_(s.imprint_address) + '<br>' +
    (en ? 'Email: ' : 'E-Mail: ') + '<a href="mailto:' + esc_(mail) + '">' + esc_(mail) + '</a></p>';

  if (view === 'imprint') {
    return draft + '<h2>' + (en ? 'Provider' : 'Anbieter') + '</h2>' + addr +
      '<h2>' + (en ? 'Responsible for content' : 'Verantwortlich für den Inhalt') + '</h2><p>' + esc_(person) + ', ' + esc_(s.imprint_address) + '</p>' +
      '<p>' + (en ? 'This ticket shop is a private, non-commercial project of the graduating class for its graduation party.'
        : 'Dieser Ticketshop ist ein privates, nicht kommerzielles Projekt des Abiturjahrgangs für die eigene Abifeier.') + '</p>';
  }

  if (view === 'terms') {
    return draft + '<h2>' + (en ? 'Cancellation' : 'Stornierung') + '</h2><p>' + esc_(en ? s.cancel_policy_en : s.cancel_policy_de) + '</p>' +
      '<h2>' + (en ? 'How to cancel or transfer' : 'So stornierst du oder schreibst um') + '</h2><p>' +
      (en ? 'Use the link to your order page from your confirmation email, or write to ' : 'Nutze den Link zu deiner Bestellseite aus der Bestätigungsmail oder schreib an ') +
      '<a href="mailto:' + esc_(s.contact_email) + '">' + esc_(s.contact_email) + '</a>.</p>' +
      '<h2>' + (en ? 'Payment' : 'Zahlung') + '</h2><p>' +
      (en ? 'Please pay within ' + s.payment_days + ' days. If no payment is received, the order expires and the tickets are released again. Refunds are made to the account or PayPal account from which you paid.'
        : 'Bitte zahle innerhalb von ' + s.payment_days + ' Tagen. Geht keine Zahlung ein, verfällt die Bestellung und die Tickets werden wieder frei. Erstattungen gehen auf das Konto bzw. das PayPal-Konto zurück, von dem du gezahlt hast.') + '</p>';
  }

  // Datenschutz
  var h = function (t) { return '<h2>' + esc_(t) + '</h2>'; };
  if (en) {
    return draft +
      h('Who is responsible?') + addr +
      h('What data do we process and why?') +
      '<p>To sell tickets for ' + esc_(event) + ' we process: name of the graduating student you order for, guest names, meal choice, optional allergy information, your name, email address, optional phone number and billing address, order and payment data (amount, payment method, payment date, PayPal transaction IDs) and the check-in time at the entrance.</p>' +
      '<p>If you join the waiting list, we store your name, email address, the number of tickets requested and, optionally, the name of the graduating student, in order to notify you when tickets become available. You can ask us by email to remove you at any time.</p>' +
      '<p>Legal basis: performance of the contract (Art. 6(1)(b) GDPR). Allergy information is health data; we only process it with your explicit consent (Art. 9(2)(a) GDPR), which you can withdraw at any time.</p>' +
      h('Who receives the data?') +
      '<p>The shop runs on Google services (Google Apps Script and Google Sheets) of Google Ireland Ltd.; Google processes data on our behalf. Only the core organising team has access. The caterer receives meal choices and allergy information without contact details. ' +
      (s.paypal_mode !== 'aus' ? 'If you pay with PayPal, PayPal (Europe) S.à r.l. et Cie, S.C.A. processes your payment under its own privacy policy. ' : '') + '</p>' +
      h('How long do we keep it?') +
      '<p>Allergy information, phone numbers and contact details are deleted after the party. Order and payment data are kept only as long as required for accounting.</p>' +
      h('Cookies and tracking') +
      '<p>We use no tracking, no advertising cookies and no fonts from external servers. Google may set technically necessary cookies to deliver the page.</p>' +
      h('Your rights') +
      '<p>You have the right to access, rectification, erasure, restriction, data portability and objection, and to withdraw consent. Contact us at the address above. You may also lodge a complaint with a data protection authority, e.g. the Bavarian Data Protection Authority (BayLDA).</p>';
  }
  return draft +
    h('Wer ist verantwortlich?') + addr +
    h('Welche Daten verarbeiten wir und wozu?') +
    '<p>Für den Ticketverkauf zur ' + esc_(event) + ' verarbeiten wir: Name der Abiturientin bzw. des Abiturienten, für die/den du bestellst, Namen der Gäste, Essenswahl, freiwillige Angaben zu Allergien, deinen Namen, deine E-Mail-Adresse, freiwillig Telefonnummer und Rechnungsadresse, Bestell- und Zahlungsdaten (Betrag, Zahlungsart, Zahlungsdatum, PayPal-Transaktionsnummern) sowie die Uhrzeit des Einlasses.</p>' +
    '<p>Wenn du dich in die Warteliste einträgst, speichern wir deinen Namen, deine E-Mail-Adresse, die gewünschte Anzahl und freiwillig den Namen der Abiturientin bzw. des Abiturienten, um dich bei frei werdenden Tickets zu benachrichtigen. Du kannst dich jederzeit per E-Mail austragen lassen.</p>' +
    '<p>Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO). Angaben zu Allergien sind Gesundheitsdaten; wir verarbeiten sie nur mit deiner ausdrücklichen Einwilligung (Art. 9 Abs. 2 lit. a DSGVO), die du jederzeit widerrufen kannst.</p>' +
    h('Wer bekommt die Daten?') +
    '<p>Der Shop läuft auf Diensten von Google (Google Apps Script und Google Sheets) der Google Ireland Ltd.; Google verarbeitet die Daten in unserem Auftrag. Zugriff hat nur das engste Orga-Team. Das Catering erhält Essenswahl und Allergie-Angaben ohne Kontaktdaten. ' +
    (s.paypal_mode !== 'aus' ? 'Wenn du mit PayPal zahlst, verarbeitet PayPal (Europe) S.à r.l. et Cie, S.C.A. deine Zahlung nach eigener Datenschutzerklärung. ' : '') + '</p>' +
    h('Wie lange speichern wir?') +
    '<p>Allergie-Angaben, Telefonnummern und Kontaktdaten löschen wir nach der Feier. Bestell- und Zahlungsdaten bewahren wir nur so lange auf, wie es für die Abrechnung nötig ist.</p>' +
    h('Cookies und Tracking') +
    '<p>Wir verwenden kein Tracking, keine Werbe-Cookies und keine Schriften von fremden Servern. Google kann technisch notwendige Cookies setzen, um die Seite auszuliefern.</p>' +
    h('Deine Rechte') +
    '<p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch sowie auf Widerruf einer Einwilligung. Schreib uns dazu an die oben genannte Adresse. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. beim Bayerischen Landesamt für Datenschutzaufsicht (BayLDA).</p>';
}
