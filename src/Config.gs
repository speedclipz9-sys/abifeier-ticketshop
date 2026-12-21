/**
 * Grundeinstellungen des Ticketshops: Namen der Tabellenblätter, Spalten und
 * die Liste aller Einstellungen mit Standardwerten.
 *
 * Wichtig für Apps Script: Funktionen, deren Name mit "_" endet, sind privat
 * und können NICHT aus dem Browser aufgerufen werden. Alles Interne endet daher
 * auf "_". Öffentlich sind nur doGet, die api_*-Funktionen, das Menü und setup.
 */

var APP_VERSION_ = '1.1.0';
var TZ_ = 'Europe/Berlin';
var PLACEHOLDER_ = '‹BITTE EINTRAGEN›';

var SHEET_ = {
  ORDERS: 'Bestellungen',
  TICKETS: 'Tickets',
  SETTINGS: 'Einstellungen',
  STUDENTS: 'Abiturienten',
  WAITLIST: 'Warteliste',
  QUEUE: 'E-Mail-Warteschlange',
  LOG: 'Protokoll'
};

var STATUS_ = {
  OPEN: 'offen',
  PAID: 'bezahlt',
  EXPIRED: 'abgelaufen',
  CANCELLED: 'storniert'
};

var METHOD_ = { BANK: 'Überweisung', PAYPAL: 'PayPal' };
var FOOD_ = { ALL: 'alles', VEG: 'vegetarisch/vegan' };

/** Spalten je Tabellenblatt: [technischer Name, Überschrift im Sheet]. */
var COLS_ = {};
COLS_[SHEET_.ORDERS] = [
  ['code', 'Code'], ['key', 'Geheimer Schlüssel'], ['created', 'Zeitpunkt'], ['lang', 'Sprache'],
  ['student', 'Abiturient/in'], ['name', 'Name'], ['email', 'E-Mail'], ['phone', 'Telefon'],
  ['billName', 'Rechnungsname'], ['billAddress', 'Rechnungsadresse'], ['qty', 'Anzahl'],
  ['amount', 'Betrag'], ['method', 'Zahlungsart'], ['status', 'Status'], ['due', 'Zahlungsfrist'],
  ['paidAt', 'Bezahlt am'], ['remindedAt', 'Erinnert am'], ['refundedAt', 'Erstattet am'],
  ['ppOrderId', 'PayPal-Order-ID'], ['ppCaptureId', 'PayPal-Capture-ID'],
  ['test', 'Testbestellung'], ['note', 'Notiz']
];
COLS_[SHEET_.TICKETS] = [
  ['id', 'Ticket-ID'], ['code', 'Bestellcode'], ['nr', 'Nr.'], ['guest', 'Name des Gastes'],
  ['food', 'Essen'], ['allergies', 'Allergien'], ['consent', 'Einwilligung'],
  ['checkin', 'Eingecheckt am'], ['checkinBy', 'Eingecheckt von']
];
COLS_[SHEET_.STUDENTS] = [['name', 'Name'], ['note', 'Notiz']];
COLS_[SHEET_.WAITLIST] = [
  ['created', 'Zeitpunkt'], ['name', 'Name'], ['email', 'E-Mail'], ['qty', 'Anzahl'],
  ['student', 'Abiturient/in'], ['lang', 'Sprache'], ['status', 'Status'], ['note', 'Notiz'],
  ['invite', 'Einladungscode'], ['inviteUntil', 'Reserviert bis'], ['test', 'Testeintrag']
];
/** Status in der Warteliste */
var WL_ = { WAITING: 'wartet', INVITED: 'eingeladen', ORDERED: 'bestellt', LAPSED: 'verfallen', REMOVED: 'entfernt' };
COLS_[SHEET_.QUEUE] = [
  ['created', 'Erstellt'], ['type', 'Typ'], ['to', 'Empfänger'], ['code', 'Bestellcode'],
  ['lang', 'Sprache'], ['data', 'Daten'], ['status', 'Status'], ['tries', 'Versuche'],
  ['sentAt', 'Gesendet am'], ['error', 'Fehler']
];
COLS_[SHEET_.LOG] = [
  ['ts', 'Zeitpunkt'], ['action', 'Aktion'], ['code', 'Bestellcode'], ['by', 'Ausgeführt von'],
  ['detail', 'Details']
];

/**
 * Alle Einstellungen. Sie stehen im Blatt „Einstellungen“ und auf der
 * Manager-Seite und lassen sich dort ohne Programmieren ändern.
 * [Schlüssel, Bezeichnung, Standardwert, Typ, Gruppe, Hinweis]
 * Typen: text, longtext, int, money, bool, datetime, email, iban, choice:a|b|c
 */
var SETTINGS_DEF_ = [
  ['org_name', 'Veranstalter (Anzeige)', 'Phorms Campus München', 'text', 'event', ''],
  ['event_name_de', 'Name der Veranstaltung (DE)', 'Abifeier 2027', 'text', 'event', ''],
  ['event_name_en', 'Name der Veranstaltung (EN)', 'Abifeier 2027 – Graduation Party', 'text', 'event', ''],
  ['event_start', 'Beginn', '25.06.2027 19:00', 'datetime', 'event', 'Format: TT.MM.JJJJ HH:MM'],
  ['event_end', 'Ende', '26.06.2027 02:00', 'datetime', 'event', 'Format: TT.MM.JJJJ HH:MM'],
  ['venue_name', 'Ort', 'Oberangertheater', 'text', 'event', ''],
  ['venue_address', 'Adresse des Orts', 'Oberanger 38, 80331 München', 'text', 'event', ''],
  ['contact_email', 'Kontakt-E-Mail (auch Antwortadresse)', 'sebastianschoeffel@gmx.net', 'email', 'event', ''],

  ['product_name_de', 'Produkt (DE)', 'Normales Ticket', 'text', 'sale', ''],
  ['product_name_en', 'Produkt (EN)', 'Regular Ticket', 'text', 'sale', ''],
  ['product_text_de', 'Produkttext (DE)', 'Eintritt für eine Person zur Abifeier 2027 am 25. Juni 2027 im Oberangertheater München (19:00–02:00 Uhr). Das Ticket wird auf den Namen des Gastes ausgestellt.', 'longtext', 'sale', ''],
  ['product_text_en', 'Produkttext (EN)', 'Admission for one person to Abifeier 2027 on 25 June 2027 at the Oberangertheater, Munich (7:00 pm – 2:00 am). The ticket is issued in the name of the guest.', 'longtext', 'sale', ''],
  ['price', 'Preis pro Ticket (EUR)', '100,00', 'money', 'sale', ''],
  ['quota', 'Kontingent (Tickets insgesamt)', '141', 'int', 'sale', 'Offene und bezahlte Bestellungen zählen mit.'],
  ['min_per_order', 'Mindestens pro Bestellung', '1', 'int', 'sale', ''],
  ['max_per_order', 'Höchstens pro Bestellung', '5', 'int', 'sale', ''],
  ['max_per_student', 'Höchstens pro Abiturient/in (alle Bestellungen zusammen)', '5', 'int', 'sale', ''],
  ['max_orders_per_email', 'Höchstens offene/bezahlte Bestellungen pro E-Mail-Adresse', '3', 'int', 'sale', 'Einfacher Spamschutz'],
  ['shop_open', 'Shop offen', 'ja', 'bool', 'sale', 'ja / nein'],
  ['sale_start', 'Verkaufsstart', '', 'datetime', 'sale', 'Leer = sofort (wenn „Shop offen“ = ja). Format: TT.MM.JJJJ HH:MM'],
  ['sale_end', 'Verkaufsende', '', 'datetime', 'sale', 'Leer = kein Ende. Format: TT.MM.JJJJ HH:MM'],
  ['test_mode', 'Testmodus', 'ja', 'bool', 'sale', 'ja = alle Bestellungen sind Testbestellungen und zählen nicht zum echten Kontingent'],
  ['code_prefix', 'Vorsilbe der Bestellcodes', 'ABI27', 'text', 'sale', 'z. B. ABI27 → ABI27-K7QF2'],
  ['self_service', 'Gäste dürfen selbst stornieren und umschreiben', 'ja', 'bool', 'sale', 'ja = auf der Bestellseite bis zum Beginn der Feier möglich'],
  ['invite_hours', 'Warteliste: Reservierung gilt (Stunden)', '48', 'int', 'sale', 'So lange sind die Plätze für eine eingeladene Person reserviert.'],
  ['cancel_policy_de', 'Stornoregel (DE)', 'Du kannst deine Bestellung jederzeit bis zur Veranstaltung stornieren und bekommst den vollen Betrag zurück. Statt zu stornieren, kannst du ein Ticket auch auf eine andere Person umschreiben.', 'longtext', 'sale', ''],
  ['cancel_policy_en', 'Stornoregel (EN)', 'You can cancel your order at any time before the event and will receive a full refund. Instead of cancelling, you can also transfer a ticket to another person.', 'longtext', 'sale', ''],

  ['bank_holder', 'Kontoinhaber', PLACEHOLDER_, 'text', 'bank', ''],
  ['bank_iban', 'IBAN', PLACEHOLDER_, 'iban', 'bank', ''],
  ['bank_bic', 'BIC (freiwillig)', '', 'text', 'bank', ''],
  ['payment_days', 'Zahlungsfrist (Tage)', '14', 'int', 'bank', ''],
  ['reminder_days', 'Erinnerung nach (Tagen)', '10', 'int', 'bank', '0 = keine Erinnerung. Gilt auch für PayPal.'],
  ['expire_grace_days', 'Ablauf nach Fristende (Tage)', '2', 'int', 'bank', 'Danach werden die Tickets wieder frei.'],

  ['paypal_mode', 'PayPal', 'aus', 'choice:aus|paypalme|automatisch', 'paypal', 'aus / paypalme (Bestätigung von Hand) / automatisch (Geschäftskonto)'],
  ['paypalme_name', 'PayPal.Me-Name', PLACEHOLDER_, 'text', 'paypal', 'Nur der Name aus paypal.me/NAME'],
  ['paypal_env', 'PayPal-Umgebung', 'sandbox', 'choice:sandbox|live', 'paypal', 'sandbox = Test, live = echtes Geld'],

  ['imprint_name', 'Impressum: Anbieter', 'Phorms München Abitur Komitee 2027', 'text', 'legal', ''],
  ['imprint_person', 'Impressum: verantwortliche Person (Vor- und Nachname)', PLACEHOLDER_, 'text', 'legal', 'Eine natürliche Person, die erreichbar ist'],
  ['imprint_address', 'Impressum: Anschrift', 'Maria-Theresia-Straße 35, 81675 München', 'text', 'legal', ''],
  ['imprint_email', 'Impressum: E-Mail', 'sebastianschoeffel@gmx.net', 'email', 'legal', ''],

  ['shop_url', 'Shop-Link (Web-App-URL, endet auf /exec)', '', 'text', 'tech', 'Wird in E-Mails und QR-Codes verwendet. Nach dem Bereitstellen hier eintragen.']
];

var SETTINGS_GROUPS_ = [
  ['event', 'Veranstaltung'],
  ['sale', 'Tickets & Verkauf'],
  ['bank', 'Überweisung'],
  ['paypal', 'PayPal'],
  ['legal', 'Impressum & Datenschutz'],
  ['tech', 'Technik']
];

/** Schlüssel in den Script Properties (dort liegen Geheimnisse, nie im Sheet). */
var PROP_ = {
  ADMIN_CODE: 'ADMIN_CODE',
  TEAM_CODE: 'TEAM_CODE',
  PAYPAL_CLIENT_ID: 'PAYPAL_CLIENT_ID',
  PAYPAL_SECRET: 'PAYPAL_SECRET'
};
