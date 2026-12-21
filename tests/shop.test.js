'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gasmock');

const VALID_IBAN = 'DE89 3704 0044 0532 0130 00'; // offizielle Beispiel-IBAN

function freshEnv(opts) {
  const env = createEnv(opts);
  env.run('setup');
  env.ctx.saveSettings_({ bank_holder: 'Abi-Komitee Test', bank_iban: VALID_IBAN }, 'Test');
  env.ctx.clearSettingsCache_();
  return env;
}

let counter = 0;
function order(overrides) {
  const qty = overrides && overrides.qty !== undefined ? overrides.qty : 1;
  const n = Math.max(0, Math.min(Number(qty) || 0, 10));
  counter++;
  return Object.assign({
    lang: 'de', student: 'Max Mustermann', qty,
    tickets: Array.from({ length: n }, (_, i) => ({ guest: 'Gast Nummer' + i, food: i % 2 ? 'veg' : 'all', allergies: '', consent: false })),
    name: 'Erika Mustermann', email: 'erika' + counter + '@example.com', email2: 'erika' + counter + '@example.com',
    phone: '', method: 'bank', submitId: 'sub' + counter + Math.random()
  }, overrides || {});
}

test('setup ist wiederholbar und legt alles an', () => {
  const env = createEnv();
  env.run('setup');
  const codes = Object.assign({}, env.state.props);
  const n1 = env.rows('Einstellungen').length;
  env.run('setup');
  assert.equal(env.rows('Einstellungen').length, n1, 'keine doppelten Einstellungen');
  assert.deepEqual(env.state.props, codes, 'Zugangscodes bleiben gleich');
  assert.ok(env.state.props.ADMIN_CODE.length >= 20);
  assert.equal(env.state.triggers.filter((t) => t.fn === 'cronHourly').length, 1);
  assert.ok(!env.sheet('Tabellenblatt1'));
});

test('Bestellung mit 1 und 5 Tickets klappt, mit 0 und 6 nicht (direkter Serveraufruf)', () => {
  const env = freshEnv();
  assert.equal(env.run('api_placeOrder', order({ qty: 1 })).ok, true);
  assert.equal(env.run('api_placeOrder', order({ qty: 5, student: 'Anna Beispiel' })).ok, true);
  const r0 = env.run('api_placeOrder', order({ qty: 0 }));
  assert.equal(r0.ok, false); assert.equal(r0.field, 'qty');
  const r6 = env.run('api_placeOrder', order({ qty: 6, student: 'Zoe Neu' }));
  assert.equal(r6.ok, false); assert.equal(r6.field, 'qty');
  // Anzahl und Ticketliste passen nicht zusammen
  const bad = order({ qty: 2 }); bad.tickets = bad.tickets.slice(0, 1);
  assert.equal(env.run('api_placeOrder', bad).ok, false);
  assert.equal(env.rows('Bestellungen').length, 2);
  assert.equal(env.rows('Tickets').length, 6);
});

test('Manipulierter Preis aus dem Browser wird ignoriert', () => {
  const env = freshEnv();
  const r = env.run('api_placeOrder', order({ qty: 3, amount: 1, price: 0.01, total: 0 }));
  assert.equal(r.ok, true);
  const o = env.rows('Bestellungen')[0];
  assert.equal(o.Betrag, 300);
  assert.equal(o.Anzahl, 3);
});

test('Letztes Ticket: von zwei Bestellungen klappt genau eine; Speichern nur unter Sperre', () => {
  const env = createEnv();
  env.run('setup');
  env.setSetting('quota', '1');
  env.state.assertLock = true;
  const a = env.run('api_placeOrder', order({ student: 'A Eins' }));
  const b = env.run('api_placeOrder', order({ student: 'B Zwei' }));
  assert.equal([a, b].filter((x) => x.ok).length, 1);
  assert.equal(b.code, 'soldout');
  assert.equal(env.state.lockHeld, false, 'Sperre wieder freigegeben');
  // Wenn die Sperre gerade belegt ist: verständliche Meldung, keine Bestellung
  env.setSetting('quota', '10');
  env.state.lockBusy = true;
  const c = env.run('api_placeOrder', order({ student: 'C Drei' }));
  assert.equal(c.ok, false); assert.equal(c.code, 'busy');
  env.state.lockBusy = false;
});

test('Nicht genug Tickets übrig: Meldung mit Restanzahl', () => {
  const env = freshEnv();
  env.setSetting('quota', '3');
  assert.equal(env.run('api_placeOrder', order({ qty: 2, student: 'A Eins' })).ok, true);
  const r = env.run('api_placeOrder', order({ qty: 2, student: 'B Zwei' }));
  assert.equal(r.code, 'not_enough');
  assert.match(r.error, /1/);
});

test('Höchstens 5 Tickets pro Abiturient/in, über mehrere Bestellungen; Namensvarianten', () => {
  const env = freshEnv();
  env.ctx.adminSaveStudents_('Ali Ibrahim\nSophie Müller\nLena Ibrahim');
  assert.equal(env.run('api_placeOrder', order({ qty: 3, student: 'Ali Ibrahim' })).ok, true);
  const r = env.run('api_placeOrder', order({ qty: 3, student: 'IBRAHIM, ali' }));
  assert.equal(r.ok, false); assert.equal(r.code, 'student_limit');
  assert.equal(env.run('api_placeOrder', order({ qty: 2, student: 'ibrahim ali' })).ok, true);
  assert.equal(env.run('api_placeOrder', order({ qty: 1, student: 'Ali Ibrahim' })).code, 'student_limit');
  // andere Person mit gleichem Nachnamen ist unabhängig
  assert.equal(env.run('api_placeOrder', order({ qty: 5, student: 'Lena Ibrahim' })).ok, true);
  // Umlaute: Mueller == Müller
  assert.equal(env.run('api_placeOrder', order({ qty: 1, student: 'Sophie Mueller' })).ok, true);
  assert.equal(env.rows('Bestellungen').at(-1)['Abiturient/in'], 'Sophie Müller', 'Name aus der Liste wird gespeichert');
  // unbekannt
  const u = env.run('api_placeOrder', order({ qty: 1, student: 'Niemand Da' }));
  assert.equal(u.code, 'student_unknown'); assert.equal(u.field, 'student');
  // Prüfung vorab
  assert.deepEqual(env.run('api_checkStudent', 'Ali Ibrahim', 'de'), { ok: true, remaining: 0 });
  assert.equal(env.run('api_checkStudent', 'xyz abc', 'de').ok, false);
});

test('Ein Name wie =1+1 oder <b>Test</b> richtet nichts an; +49 bleibt erhalten', () => {
  const env = freshEnv();
  const o = order({ qty: 2, name: '=1+1', phone: '+49 89 1234567', billAddress: '@SUM(A1)' });
  o.tickets[0].guest = '<b>Test</b> <script>alert(1)</script>';
  o.tickets[1].guest = '-2+3 =HYPERLINK("http://x")';
  const r = env.run('api_placeOrder', o);
  assert.equal(r.ok, true);
  assert.deepEqual(env.state.formulaWrites, [], 'keine Formel gespeichert');
  const row = env.rows('Bestellungen')[0];
  assert.equal(row.Name, '=1+1');
  assert.equal(row.Telefon, '+49 89 1234567');
  const t = env.rows('Tickets');
  assert.equal(t[0]['Name des Gastes'], '<b>Test</b> <script>alert(1)</script>');
  assert.equal(row.Rechnungsadresse, '', 'Rechnungsadresse wird nicht mehr gespeichert');
  // E-Mail escaped (Ticket-Mail nach Zahlung zeigt die Namen)
  env.ctx.markPaid_(r.code, {});
  const mail = env.state.mails.at(-1);
  assert.ok(!mail.htmlBody.includes('<b>Test</b>'));
  assert.ok(mail.htmlBody.includes('&lt;b&gt;Test&lt;/b&gt;'));
  // Bestellseite: Daten im BOOT-JSON können das <script> nicht beenden
  const html = env.ctx.doGet({ parameter: { v: 'order', code: r.code, key: r.key } }).getContent();
  const boot = html.slice(html.indexOf('var BOOT ='), html.indexOf('</script>', html.indexOf('var BOOT =')));
  assert.ok(!boot.includes('<script>alert'));
  assert.ok(boot.includes('\\u003cscript\\u003ealert'));
});

test('Pflichtfelder und Einwilligung werden auf dem Server geprüft', () => {
  const env = freshEnv();
  const cases = [
    [order({ student: '' }), 'student'],
    [order({ name: '' }), 'name'],
    [order({ email: 'kaputt', email2: 'kaputt' }), 'email'],
    [order({ email2: 'anders@example.com' }), 'email2'],
    [order({ phone: 'ruf an' }), 'phone'],
    [order({ method: 'bitcoin' }), 'method'],
    [order({ method: 'paypal' }), 'method'] // PayPal ist aus
  ];
  for (const [o, field] of cases) {
    const r = env.run('api_placeOrder', o);
    assert.equal(r.ok, false, field); assert.equal(r.field, field);
  }
  // Neues Formular: keine Gästenamen, nur Anzahl vegetarisch/vegan (0 … Anzahl)
  const nf = (o) => { delete o.tickets; return o; };
  for (const bad of [-1, 3, 1.5, 'x', undefined]) {
    assert.equal(env.run('api_placeOrder', nf(order({ qty: 2, veg: bad }))).field, 'veg', String(bad));
  }
  const c = nf(order({ qty: 3, veg: 1, name: 'Erika Muster', billName: 'X', billAddress: 'Y' }));
  const r = env.run('api_placeOrder', c);
  assert.equal(r.ok, true);
  const t = env.rows('Tickets');
  assert.deepEqual(t.map((x) => x['Name des Gastes']), ['Erika Muster', 'Erika Muster', 'Erika Muster']);
  assert.deepEqual(t.map((x) => x.Essen), ['vegetarisch/vegan', 'alles', 'alles'].map((f) => env.ctx.FOOD_[f === 'alles' ? 'ALL' : 'VEG']));
  assert.ok(t.every((x) => !x.Allergien && !x.Einwilligung));
  assert.equal(env.rows('Bestellungen')[0].Rechnungsadresse, '');
  assert.equal(env.rows('Bestellungen').length, 1);
  // Mail: Hinweis „Bestellung übernommen“ und Zusammenfassung statt Namensliste
  const m = env.state.mails.at(-1).htmlBody;
  assert.ok(m.includes('Deine Bestellung wurde übernommen. Sobald du bezahlt hast'));
  assert.ok(m.includes('3 Person(en)<br>davon 1 vegetarisch/vegan'));
  const v = env.run('api_getOrder', r.code, r.key, 'de').order;
  assert.equal(v.veg, 1);
  assert.equal(v.bank.reference, r.code + ' Max Mustermann');
});

test('Doppelklick: gleiche Absende-ID erzeugt nur eine Bestellung', () => {
  const env = freshEnv();
  const o = order({ qty: 2 });
  const a = env.run('api_placeOrder', o);
  const b = env.run('api_placeOrder', o);
  assert.equal(a.code, b.code);
  assert.equal(env.rows('Bestellungen').length, 1);
  assert.equal(env.state.mails.length, 1);
});

test('Spamschutz: verstecktes Feld und Begrenzung pro E-Mail', () => {
  const env = freshEnv();
  assert.equal(env.run('api_placeOrder', order({ website: 'http://spam' })).ok, false);
  const mail = { email: 'viel@example.com', email2: 'viel@example.com' };
  for (let i = 0; i < 3; i++) assert.equal(env.run('api_placeOrder', order(Object.assign({ student: 'S ' + i + ' X' }, mail))).ok, true);
  const r = env.run('api_placeOrder', order(Object.assign({ student: 'S 9 X' }, mail)));
  assert.equal(r.code, 'email_limit');
});

test('Shop geschlossen / noch nicht offen / beendet: keine Bestellung, auch nicht direkt', () => {
  const env = freshEnv();
  env.setSetting('shop_open', 'nein');
  assert.equal(env.run('api_placeOrder', order()).code, 'shop_closed');
  env.setSetting('shop_open', 'ja');
  env.setSetting('sale_start', '01.01.2099 10:00');
  assert.equal(env.run('api_placeOrder', order()).code, 'shop_notyet');
  assert.equal(env.run('api_info', 'de').info.reason, 'notyet');
  env.setSetting('sale_start', '');
  env.setSetting('sale_end', '01.01.2020 10:00');
  assert.equal(env.run('api_placeOrder', order()).code, 'shop_ended');
  assert.equal(env.rows('Bestellungen').length, 0);
});

test('Testbestellungen zählen nicht zum echten Kontingent', () => {
  const env = freshEnv();
  env.setSetting('quota', '5');
  assert.equal(env.run('api_placeOrder', order({ qty: 5 })).ok, true); // Testmodus ist Standard
  assert.equal(env.run('api_info', 'de').info.available, 0);
  env.setSetting('test_mode', 'nein');
  assert.equal(env.run('api_info', 'de').info.available, 5);
  assert.equal(env.run('api_placeOrder', order({ qty: 2, student: 'Echt Person' })).ok, true);
  const rows = env.rows('Bestellungen');
  assert.deepEqual(rows.map((r) => r.Testbestellung), ['ja', 'nein']);
});

test('Ist das Mail-Kontingent leer, klappt die Bestellung trotzdem und die Mail geht später raus', () => {
  const env = freshEnv({ mailQuota: 0 });
  const r = env.run('api_placeOrder', order());
  assert.equal(r.ok, true);
  assert.equal(env.state.mails.length, 0);
  let q = env.rows('E-Mail-Warteschlange');
  assert.equal(q.length, 1); assert.equal(q[0].Status, 'wartet');
  env.state.mailQuota = 50;
  env.run('cronHourly');
  assert.equal(env.state.mails.length, 1);
  assert.match(env.state.mails[0].subject, /Deine Bestellung ABI27-/);
  q = env.rows('E-Mail-Warteschlange');
  assert.equal(q[0].Status, 'gesendet');
});

test('Fehlgeschlagene Mail verhindert keine Bestellung', () => {
  const env = freshEnv();
  env.state.mailFail = true;
  assert.equal(env.run('api_placeOrder', order()).ok, true);
  assert.equal(env.rows('E-Mail-Warteschlange').length, 1);
  assert.ok(env.rows('Protokoll').some((l) => l.Aktion === 'E-Mail-Fehler'));
});

test('Bestellcode ohne verwechselbare Zeichen; Bestellseite nur mit Schlüssel', () => {
  const env = freshEnv();
  const r = env.run('api_placeOrder', order({ qty: 2 }));
  assert.match(r.code, /^ABI27-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  assert.match(r.url, /\?v=order&code=ABI27-.{5}&key=[a-z2-9]{24}$/);
  assert.equal(env.run('api_getOrder', r.code, 'falsch', 'de').ok, false);
  assert.equal(env.run('api_getOrder', r.code, '', 'de').ok, false);
  const v = env.run('api_getOrder', r.code, r.key, 'de');
  assert.equal(v.ok, true);
  assert.equal(v.order.status, 'open');
  assert.equal(v.order.bank.reference, r.code + ' Max Mustermann');
  assert.equal(v.order.bank.iban, VALID_IBAN);
  assert.equal(v.order.bank.amount, '200,00 €');
  // Ticket-IDs sind nicht in der Ansicht, solange nicht bezahlt
  assert.ok(!JSON.stringify(v).includes(env.rows('Tickets')[0]['Ticket-ID']));
  // Englisch
  const en = env.run('api_getOrder', r.code, r.key, 'en');
  assert.equal(en.order.amount, '€200.00');
});

test('Bestellbestätigung: Inhalt der E-Mail', () => {
  const env = freshEnv();
  const r = env.run('api_placeOrder', order({ qty: 2, lang: 'en' }));
  const m = env.state.mails[0];
  assert.match(m.subject, /^Your order ABI27-/);
  assert.equal(m.replyTo, 'sebastianschoeffel@gmx.net');
  assert.ok(m.htmlBody.includes(r.code));
  assert.ok(m.htmlBody.includes('TEST ORDER'));
  assert.ok(m.htmlBody.includes('?v=order&amp;code=' + r.code));
  assert.ok(m.body.includes(r.code), 'Textversion vorhanden');
  assert.ok(m.inlineImages.logo);
});

test('Ohne Kontodaten: Hinweis statt Platzhalter', () => {
  const env = createEnv();
  env.run('setup');
  const r = env.run('api_placeOrder', order());
  const v = env.run('api_getOrder', r.code, r.key, 'de');
  assert.equal(v.order.bank.missing, true);
  assert.ok(!env.state.mails[0].htmlBody.includes('BITTE EINTRAGEN'));
});

test('Nur erlaubte Funktionen sind von außen aufrufbar', () => {
  const env = createEnv();
  const pub = Object.keys(env.ctx).filter((k) => typeof env.ctx[k] === 'function' && !/_$/.test(k));
  const allowed = /^(doGet|onOpen|setup|cronHourly|api_[a-zA-Z]+|menu[A-Z][a-zA-Z]*)$/;
  const extra = pub.filter((k) => !allowed.test(k));
  assert.deepEqual(extra, [], 'unerwartete öffentliche Funktionen');
  // Menüfunktionen funktionieren nicht über die Web-App
  env.run('setup');
  assert.throws(() => env.run('menuShowCodes'), /getUi/);
  // setup gibt nichts preis
  assert.equal(env.run('setup'), undefined);
});

test('Manager-Seite: Anmeldung, Sperre nach Fehlversuchen, Sitzung nötig', () => {
  const env = freshEnv();
  assert.equal(env.run('api_admin', 'quatsch', 'overview').code, 'session');
  for (let i = 0; i < 5; i++) assert.equal(env.run('api_adminLogin', 'FALSCH', 'client1').code, 'bad_code');
  assert.equal(env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'client1').code, 'locked');
  const ok = env.run('api_adminLogin', env.state.props.ADMIN_CODE.toLowerCase().replace(/-/g, ' '), 'client2');
  assert.equal(ok.ok, true);
  const ov = env.run('api_admin', ok.token, 'overview');
  assert.equal(ov.ok, true);
  assert.equal(ov.test, true);
  assert.ok(ov.warnings.some((w) => /Abiturientenliste/.test(w)));
  // Team-Code öffnet die Manager-Seite nicht
  assert.equal(env.run('api_adminLogin', env.state.props.TEAM_CODE, 'client3').ok, false);
  // unbekannte Aktion
  assert.equal(env.run('api_admin', ok.token, 'constructor').ok, false);
  // Codes neu erzeugen meldet alle ab
  env.ctx.ensureAccessCodes_(true);
  assert.equal(env.run('api_admin', ok.token, 'overview').code, 'session');
});

test('Manager-Seite: Einstellungen prüfen und speichern', () => {
  const env = freshEnv();
  const tok = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'c').token;
  const bad = env.run('api_admin', tok, 'saveSettings', { changes: { bank_iban: 'DE00 1234', quota: 'viele', event_start: '31.31.2027' } });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['bank_iban', 'event_start', 'quota']);
  const good = env.run('api_admin', tok, 'saveSettings', { changes: { quota: '150', paypalme_name: 'abifeier27', paypal_mode: 'paypalme' } });
  assert.equal(good.ok, true);
  assert.equal(env.run('api_info', 'de').info.quota, 150);
  assert.deepEqual(env.run('api_info', 'de').info.methods, ['bank', 'paypal']);
  const r = env.run('api_placeOrder', order({ qty: 2, method: 'paypal' }));
  const v = env.run('api_getOrder', r.code, r.key, 'de');
  assert.equal(v.order.paypalMe, 'https://paypal.me/abifeier27/200EUR');
  assert.ok(!/Freunde|friends/i.test(env.state.mails.at(-1).htmlBody));
});

test('PayPal-Secret landet nur in den Script Properties', () => {
  const env = freshEnv();
  const tok = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'c').token;
  const secret = 'EFGH_secret_abcdefghijklmnopqrstuvwxyz0123';
  const res = env.run('api_admin', tok, 'savePaypal', { clientId: 'AbCdEfGhIjKlMnOpQrStUvWxYz12345', secret });
  assert.equal(res.ok, true);
  assert.equal(env.state.props.PAYPAL_SECRET, secret);
  const everything = JSON.stringify(env.state.sheets.map((s) => s._data));
  assert.ok(!everything.includes(secret));
  assert.ok(!JSON.stringify(env.run('api_admin', tok, 'settings')).includes(secret));
});

test('Abiturientenliste: Duplikate werden entfernt', () => {
  const env = freshEnv();
  const tok = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'c').token;
  const r = env.run('api_admin', tok, 'saveStudents', { text: 'Ali Ibrahim\nibrahim ali\n\n =Formel Test\nSophie Müller' });
  assert.deepEqual([r.count, r.duplicates], [3, 1]);
  assert.deepEqual(env.state.formulaWrites, []);
  const st = env.run('api_admin', tok, 'students');
  assert.deepEqual(st.students.map((s) => s.name), ['Ali Ibrahim', '=Formel Test', 'Sophie Müller']);
});

test('Seiten werden ausgeliefert (DE/EN, Impressum, Datenschutz)', () => {
  const env = freshEnv();
  for (const v of ['shop', 'admin', 'imprint', 'privacy', 'terms', 'quatsch']) {
    for (const lang of ['de', 'en']) {
      const out = env.ctx.doGet({ parameter: { v, lang } });
      const html = out.getContent();
      assert.ok(html.includes('<base target="_top">'), v);
      assert.ok(html.includes('var BOOT = {'), v);
      assert.ok(!html.includes('<?'), 'alle Scriptlets ausgewertet');
    }
  }
  const p = env.ctx.doGet({ parameter: { v: 'privacy' } }).getContent();
  assert.ok(p.includes('ENTWURF'));
  assert.ok(!p.includes('Allergi'));
});

test('Datum und Geld werden richtig formatiert (Sommerzeit Berlin)', () => {
  const env = createEnv();
  const d = env.ctx.parseDateTime_('25.06.2027 19:00');
  assert.equal(d.toISOString(), '2027-06-25T17:00:00.000Z');
  assert.equal(env.ctx.longDate_(d, 'de'), 'Freitag, 25. Juni 2027');
  assert.equal(env.ctx.longDate_(d, 'en'), 'Friday, 25 June 2027');
  assert.equal(env.ctx.time_(d, 'en'), '7:00 pm');
  assert.equal(env.ctx.money_(1234.5, 'de'), '1.234,50 €');
  assert.equal(env.ctx.money_(1234.5, 'en'), '€1,234.50');
  assert.equal(env.ctx.isValidIban_(VALID_IBAN), true);
  assert.equal(env.ctx.isValidIban_('DE89 3704 0044 0532 0130 01'), false);
  // Zahlungsfrist: 14 Tage, 23:59 Berliner Zeit
  const due = env.ctx.endOfDayPlus_(new env.CDate('2027-03-01T10:00:00Z'), 14);
  assert.equal(env.ctx.fd_(due, 'dd.MM.yyyy HH:mm'), '15.03.2027 23:59');
});

test('Namenssuche: Vorschläge und Nachsicht bei fehlenden Namensteilen', () => {
  const env = freshEnv();
  env.ctx.adminSaveStudents_(['Jasper von Simson', 'Noah Boehm-Tettelbach', 'Paula Reisgies', 'Paula Tasche', 'Ana Lopez-Quinones Pacheco', 'Kira Rüßmann'].join('\n'));
  const s = (q) => env.run('api_studentSuggest', q, 'de');
  assert.deepEqual(s('p').names, []); // zu kurz
  assert.deepEqual(s('paula').names, ['Paula Reisgies', 'Paula Tasche']);
  assert.deepEqual(s('simson').names, ['Jasper von Simson']);
  assert.deepEqual(s('tettel').names, ['Noah Boehm-Tettelbach']);
  assert.deepEqual(s('quiñones').names, ['Ana Lopez-Quinones Pacheco']);
  assert.deepEqual(s('kira russ').names, ['Kira Rüßmann']);
  assert.deepEqual(s('pa ta').names, ['Paula Tasche']);
  assert.deepEqual(s('zzz').names, []);
  assert.deepEqual(s('=1+1').names, []);
  // Bestellung: exakter Name, fehlende Teile (eindeutig) – aber nicht ein einzelner Vorname
  assert.equal(env.run('api_checkStudent', 'Jasper Simson', 'de').ok, true);
  assert.equal(env.run('api_checkStudent', 'noah boehm', 'de').ok, true);
  assert.equal(env.run('api_checkStudent', 'Noah', 'de').ok, false);
  assert.equal(env.run('api_checkStudent', 'Paula', 'de').ok, false);
  const r = env.run('api_placeOrder', order({ student: 'Jasper Simson' }));
  assert.equal(r.ok, true);
  assert.equal(env.ctx.findOrder_(r.code).student, 'Jasper von Simson');
  // Ohne Liste: keine Vorschläge (jeder Name wird angenommen)
  env.ctx.adminSaveStudents_('');
  assert.deepEqual(s('paula').names, []);
});

test('Verwendungszweck: Bestellcode + Name, nur bankübliche Zeichen', () => {
  const env = freshEnv();
  const ref = (student) => env.ctx.referenceOf_({ code: 'ABI27-K7QF2', student });
  assert.equal(ref('Kira Rüßmann'), 'ABI27-K7QF2 Kira Ruessmann');
  assert.equal(ref('Noah Boehm-Tettelbach'), 'ABI27-K7QF2 Noah Boehm-Tettelbach');
  assert.equal(ref('Ana López-Quiñones Pacheco'), 'ABI27-K7QF2 Ana Lopez-Quinones Pacheco');
  assert.equal(ref('Clarissa Gröger'), 'ABI27-K7QF2 Clarissa Groeger');
  assert.equal(ref('<b>"x"</b>'), 'ABI27-K7QF2 b x /b');
  assert.equal(ref(''), 'ABI27-K7QF2');
  assert.ok(ref('A'.repeat(300)).length <= 140);
});
