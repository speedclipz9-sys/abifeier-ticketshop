'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PNG } = require('pngjs');
const jsQR = require('jsqr');
const { createEnv } = require('./gasmock');

const IBAN = 'DE89 3704 0044 0532 0130 00';
let n = 0;
function env0(opts) {
  const env = createEnv(opts);
  env.run('setup');
  env.ctx.saveSettings_({ bank_holder: 'Abi-Komitee Phorms München', bank_iban: IBAN, bank_bic: 'COBADEFFXXX' }, 'Test');
  env.ctx.clearSettingsCache_();
  return env;
}
function place(env, qty, extra) {
  n++;
  const o = Object.assign({
    lang: 'de', student: 'Schüler ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n % 26] + n, qty,
    tickets: Array.from({ length: qty }, (_, i) => ({ guest: 'Gast Person' + i, food: 'all', allergies: '', consent: false })),
    name: 'Eltern Teil', email: 'e' + n + '@example.com', email2: 'e' + n + '@example.com', method: 'bank', submitId: 'x' + n + Math.random()
  }, extra || {});
  const r = env.run('api_placeOrder', o);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
const J = (x) => JSON.parse(JSON.stringify(x));
function decodePng(blob) {
  const png = PNG.sync.read(blob._buf);
  const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return r ? Buffer.from(r.binaryData).toString('utf8') : null;
}

test('GiroCode enthält die EPC-Zeilen in der richtigen Reihenfolge und ist lesbar', () => {
  const env = env0();
  const r = place(env, 2);
  const o = env.ctx.findOrder_(r.code);
  const s = env.ctx.getSettings_();
  assert.equal(env.ctx.giroPayload_(s, o), ['BCD', '002', '1', 'SCT', 'COBADEFFXXX', 'Abi-Komitee Phorms München', 'DE89370400440532013000', 'EUR200.00', '', '', env.ctx.referenceOf_(o)].join('\n'));
  assert.match(env.ctx.referenceOf_(o), new RegExp('^' + r.code + ' \\S'));
  // PNG zurücklesen (wie eine Banking-App)
  assert.equal(decodePng(env.ctx.giroCodePng_(s, o)), env.ctx.giroPayload_(s, o));
  // Fehlerkorrektur M: Format-Info prüfen über die Bibliothek
  const qr = env.ctx.QRLIB_(0, 'M'); qr.addData('x'); qr.make(); // läuft ohne Fehler
  // In der Mail und auf der Bestellseite
  const mail = env.state.mails[0];
  assert.ok(mail.inlineImages.giro);
  assert.ok(mail.htmlBody.includes('cid:giro'));
  const v = env.run('api_getOrder', r.code, r.key, 'de');
  assert.match(v.order.bank.giroSvg, /^<svg [^<]*><rect [^<]*\/><path fill="#000" d="[Mhvz0-9 -]+"\/><\/svg>$/);
});

test('Tickets gibt es erst nach der Zahlung', () => {
  const env = env0();
  const r = place(env, 2);
  let v = env.run('api_getOrder', r.code, r.key, 'de').order;
  assert.equal(v.tickets[0].qrSvg, undefined);
  assert.equal(v.tickets[0].id, undefined);
  assert.equal(env.run('api_getOrder', r.code, r.key, 'de').order.status, 'open');
  assert.equal(env.ctx.resendTickets_(r.code, {}).ok, false);
  const res = env.ctx.markPaid_(r.code, { by: 'Test', source: 'von Hand' });
  assert.equal(res.ok, true); assert.equal(res.mailed, true);
  v = env.run('api_getOrder', r.code, r.key, 'de').order;
  assert.equal(v.status, 'paid');
  assert.equal(v.tickets.length, 2);
  assert.match(v.tickets[0].qrSvg, /^<svg/);
  // Mail mit QR-Codes + PDF
  const mail = env.state.mails.at(-1);
  assert.match(mail.subject, /Deine Tickets/);
  assert.ok(mail.inlineImages.qr1 && mail.inlineImages.qr2);
  const ticketId = env.rows('Tickets')[0]['Ticket-ID'];
  assert.equal(decodePng(mail.inlineImages.qr1), 'https://script.google.com/macros/s/TESTDEPLOYMENT/exec?v=checkin&ticket=' + ticketId);
  assert.equal(mail.attachments[0].getContentType(), 'application/pdf');
  assert.equal(mail.attachments[0].getName(), 'Tickets-' + r.code + '.pdf');
  // zweimal buchen geht nicht
  const again = env.ctx.markPaid_(r.code, {});
  assert.equal(again.ok, false); assert.equal(again.already, true);
});

test('Stornieren, Erstattung markieren, Plätze werden frei', () => {
  const env = env0();
  env.setSetting('quota', '4');
  const a = place(env, 2), b = place(env, 2);
  assert.equal(env.run('api_info', 'de').info.available, 0);
  env.ctx.markPaid_(a.code, {});
  assert.equal(env.ctx.markRefunded_(a.code, {}).ok, false, 'erst stornieren');
  const c = env.ctx.cancelOrder_(a.code, { reason: 'krank' });
  assert.equal(c.ok, true); assert.equal(c.refundDue, true);
  assert.match(env.state.mails.at(-1).htmlBody, /überweisen wir dir/);
  assert.equal(env.run('api_info', 'de').info.available, 2);
  const ov = env.ctx.adminOverview_();
  assert.equal(ov.testStats.refundsDue, 1);
  assert.equal(env.ctx.markRefunded_(a.code, {}).ok, true);
  assert.equal(env.ctx.markRefunded_(a.code, {}).ok, false);
  assert.equal(env.ctx.adminOverview_().testStats.refundsDue, 0);
  // unbezahlt stornieren → nichts zu erstatten
  const d = env.ctx.cancelOrder_(b.code, {});
  assert.equal(d.refundDue, false);
  assert.match(env.state.mails.at(-1).htmlBody, /nichts bezahlen/);
  assert.equal(env.ctx.markRefunded_(b.code, {}).ok, false);
  assert.equal(env.ctx.markPaid_(b.code, {}).ok, false, 'storniert kann nicht bezahlt werden');
  // Ticket einer stornierten Bestellung ist auf der Bestellseite nicht mehr da
  assert.equal(env.run('api_getOrder', a.code, a.key, 'de').order.status, 'cancelled');
});

test('Gastnamen ändern: neue Ticket-ID, alter QR ungültig, neue Mail', () => {
  const env = env0();
  const r = place(env, 2);
  env.ctx.markPaid_(r.code, {});
  const before = env.rows('Tickets')[1];
  const mails = env.state.mails.length;
  assert.equal(env.ctx.renameGuest_(before['Ticket-ID'], 'Cher', {}).ok, false);
  const res = env.ctx.renameGuest_(before['Ticket-ID'], 'Neue Person', {});
  assert.equal(res.ok, true);
  const after = env.rows('Tickets')[1];
  assert.equal(after['Name des Gastes'], 'Neue Person');
  assert.notEqual(after['Ticket-ID'], before['Ticket-ID']);
  assert.equal(env.ctx.findTicket_(before['Ticket-ID']), null);
  assert.equal(env.state.mails.length, mails + 1);
  assert.match(env.state.mails.at(-1).htmlBody, /aktuelle Fassung/);
  assert.ok(env.rows('Protokoll').some((l) => l.Aktion === 'Gast umgeschrieben'));
});

test('Abgelaufene Bestellung kann nur gebucht werden, wenn Plätze frei sind', () => {
  const env = env0();
  env.setSetting('quota', '2');
  const r = place(env, 2);
  const o = env.ctx.findOrder_(r.code);
  env.ctx.table_('Bestellungen').update(o._row, { status: 'abgelaufen' });
  const r2 = place(env, 2);
  assert.equal(env.ctx.markPaid_(r.code, {}).ok, false);
  env.ctx.cancelOrder_(r2.code, { mail: false });
  assert.equal(env.ctx.markPaid_(r.code, {}).ok, true);
});

test('Kontoauszug: richtiger, falscher und doppelter Betrag, doppelte Zahlung, unbekannter Code', () => {
  const env = env0();
  const a = place(env, 1), b = place(env, 2), c = place(env, 1), d = place(env, 3), paid = place(env, 1);
  env.ctx.markPaid_(paid.code, {});
  const lower = (x) => x.toLowerCase().replace('-', ' ');
  const csv = [
    'Kontoname;Girokonto',
    '',
    '"Buchungstag";"Valuta";"Auftraggeber/Empfänger";"Verwendungszweck";"Betrag";"Saldo"',
    `"20.12.2026";"20.12.2026";"Max A";"${a.code}";"100,00";"1.100,00"`,
    `"20.12.2026";"20.12.2026";"Erika B";"Abifeier ${lower(b.code)} danke";"100,00";"1.200,00"`,
    `"21.12.2026";"21.12.2026";"C C";"${c.code.replace('-', '')}";"200,00";"1.400,00"`,
    `"21.12.2026";"21.12.2026";"D D";"${d.code}";"300,00";"1.700,00"`,
    `"21.12.2026";"21.12.2026";"D D";"${d.code} nochmal";"300,00";"2.000,00"`,
    `"22.12.2026";"22.12.2026";"P P";"${paid.code}";"100,00";"2.100,00"`,
    `"22.12.2026";"22.12.2026";"X";"ABI27-ZZZZZ";"100,00";"2.200,00"`,
    `"22.12.2026";"22.12.2026";"Oma";"Fuer die Feier";"50,00";"2.250,00"`,
    `"23.12.2026";"23.12.2026";"Rückzahlung";"${a.code} Erstattung";"-100,00";"2.150,00"`
  ].join('\n');
  const r = J(env.ctx.bankPreview_(csv));
  const by = (code) => r.items.filter((i) => i.code === code).map((i) => i.status);
  assert.deepEqual(by(a.code), ['match']);
  assert.deepEqual(by(b.code), ['wrongAmount']);
  assert.deepEqual(by(c.code), ['wrongAmount'], 'doppelter Betrag');
  assert.deepEqual(by(d.code), ['match', 'duplicate']);
  assert.deepEqual(by(paid.code), ['alreadyPaid']);
  assert.deepEqual(by('ABI27-ZZZZZ'), ['notfound']);
  assert.equal(r.items.filter((i) => i.status === 'nocode').length, 1);
  assert.equal(r.amountColumn, 4);
  assert.equal(env.rows('Bestellungen').filter((o) => o.Status === 'bezahlt').length, 1, 'Vorschau bucht nichts');
  // Buchen nur der passenden; manipulierte Beträge werden abgelehnt
  const book = J(env.ctx.bankBook_([{ code: a.code, amount: 100 }, { code: d.code, amount: 300 }, { code: b.code, amount: 100 }], 'Test'));
  assert.equal(book.booked, 2);
  assert.equal(book.results[2].ok, false);
  assert.equal(env.ctx.findOrder_(a.code).status, 'bezahlt');
  assert.equal(env.ctx.findOrder_(d.code).status, 'bezahlt');
  assert.equal(env.ctx.findOrder_(b.code).status, 'offen');
  // erneutes Buchen → schon bezahlt
  assert.equal(env.ctx.bankBook_([{ code: a.code, amount: 100 }], 'Test').booked, 0);
});

test('Kontoauszug: Text ohne Kopfzeile, Komma-CSV und englisches Zahlenformat', () => {
  const env = env0();
  const a = place(env, 1), b = place(env, 2);
  const text = `20.12.2026 Gutschrift Ref ${a.code} 100,00 EUR\n21.12.2026, "${b.code}", 200.00`;
  const r = J(env.ctx.bankPreview_(text));
  assert.deepEqual(r.items.map((i) => [i.code, i.status]), [[a.code, 'match'], [b.code, 'match']]);
});

test('Manager-Seite: Detail und Aktionen über api_admin', () => {
  const env = env0();
  const r = place(env, 2);
  const tok = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'c').token;
  const det = env.run('api_admin', tok, 'orderDetail', { code: r.code });
  assert.equal(det.ok, true); assert.equal(det.tickets.length, 2);
  assert.equal(env.run('api_admin', tok, 'markPaid', { code: r.code }).ok, true);
  assert.equal(env.run('api_admin', tok, 'resend', { code: r.code }).ok, true);
  assert.equal(env.run('api_admin', tok, 'rename', { ticketId: det.tickets[0].id, name: 'Anders Heißen' }).ok, true);
  assert.equal(env.run('api_admin', tok, 'cancel', { code: r.code }).refundDue, true);
  assert.equal(env.run('api_admin', tok, 'refunded', { code: r.code }).ok, true);
  const pv = env.run('api_admin', tok, 'bankPreview', { text: r.code + ';200,00' });
  assert.equal(pv.items[0].status, 'cancelled');
  assert.equal(env.run('api_admin', tok, 'deleteTests', { confirm: 'ja' }).ok, false);
  const del = env.run('api_admin', tok, 'deleteTests', { confirm: 'LÖSCHEN' });
  assert.deepEqual([del.orders, del.tickets], [1, 2]);
  // Ohne Anmeldung geht nichts
  assert.equal(env.run('api_admin', 'x', 'markPaid', { code: r.code }).code, 'session');
});

test('Testbestellungen löschen lässt echte Bestellungen in Ruhe', () => {
  const env = env0();
  place(env, 1);
  env.setSetting('test_mode', 'nein');
  const real = place(env, 2);
  env.setSetting('test_mode', 'ja');
  place(env, 3);
  const res = J(env.ctx.deleteTestOrders_('Test'));
  assert.deepEqual([res.orders, res.tickets], [2, 4]);
  assert.deepEqual(env.rows('Bestellungen').map((o) => o.Code), [real.code]);
  assert.equal(env.rows('Tickets').length, 2);
});

test('Kontoauszug-Dialog im Sheet nur für Bearbeiter', () => {
  const env = env0();
  assert.throws(() => env.run('menuBankPreview', 'x'), /Nicht erlaubt/);
  env.state.user = 'fremd@example.com';
  env.state.editors = ['orga@example.com'];
  assert.throws(() => env.run('menuBankPreview', 'x'), /Nicht erlaubt/);
  env.state.user = 'Orga@example.com';
  assert.equal(env.run('menuBankPreview', 'nichts').ok, true);
});

test('Exporte: Catering ohne Kontaktdaten, Gästeliste nach Nachname', () => {
  const env = env0();
  const o = place(env, 2, { tickets: [{ guest: 'Zora Alpha', food: 'veg', allergies: 'Nüsse', consent: true }, { guest: 'Adam Zeta', food: 'all', allergies: '', consent: false }] });
  place(env, 1); // offen → nicht im Export
  env.ctx.markPaid_(o.code, {});
  env.ctx.exportCatering_();
  const cat = env.sheet('Export Catering')._data;
  const flat = JSON.stringify(cat);
  assert.ok(!flat.includes('@example.com'));
  assert.match(cat[0][0], /2 Gäste: 1 × alles, 1 × vegetarisch\/vegan/);
  env.ctx.exportGuestlist_();
  const gl = env.sheet('Gästeliste Einlass')._data;
  assert.deepEqual(gl.slice(4).map((r) => r[0]), ['Zora Alpha', 'Adam Zeta']);
});

test('Menü: Bezahlt buchen über die markierte Zeile', () => {
  const env = env0();
  const r = place(env, 1);
  const alerts = [];
  env.state.ui = {
    ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', OK: 'OK' },
    alert(...a) { alerts.push(a.join(' | ')); return 'YES'; },
    prompt() { return { getSelectedButton: () => 'OK', getResponseText: () => '' }; },
    createMenu() { const m = { addItem: () => m, addSeparator: () => m, addSubMenu: () => m, addToUi: () => m }; return m; }
  };
  env.run('onOpen');
  env.state.activeSheet = env.sheet('Bestellungen');
  env.state.activeRange = { getRow: () => 2 };
  env.run('menuMarkPaid');
  assert.equal(env.ctx.findOrder_(r.code).status, 'bezahlt');
  assert.match(alerts.at(-1), /ist jetzt bezahlt/);
  env.run('menuOverview');
  assert.match(alerts.at(-1), /Bezahlt: 1 Tickets/);
});

test('Kontoauszug erkennt den neuen Verwendungszweck (Code + Name)', () => {
  const env = env0();
  const r = place(env, 1);
  const o = env.ctx.findOrder_(r.code);
  const line = '21.12.2026;Eltern Teil;' + env.ctx.referenceOf_(o) + ';100,00';
  const p = env.ctx.bankPreview_('Buchungstag;Auftraggeber;Verwendungszweck;Betrag\n' + line);
  const it = p.items.find((x) => x.code === r.code);
  assert.ok(it, JSON.stringify(p.items));
  assert.equal(it.status, 'match');
});
