'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gasmock');
const { createFakePaypal } = require('./fakepaypal');

const DAY = 86400000;
let n = 0;
function env0(extra) {
  const env = createEnv();
  env.run('setup');
  env.ctx.saveSettings_(Object.assign({ bank_holder: 'Abi-Komitee Test', bank_iban: 'DE89 3704 0044 0532 0130 00' }, extra || {}), 'Test');
  env.ctx.clearSettingsCache_();
  return env;
}
function input(qty, extra) {
  n++;
  return Object.assign({
    lang: 'de', student: 'Schüler Auto' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n % 26] + n, qty,
    tickets: Array.from({ length: qty }, (_, i) => ({ guest: 'Gast Person' + i, food: 'all', allergies: '', consent: false })),
    name: 'Eltern Teil', email: 'a' + n + '@example.com', email2: 'a' + n + '@example.com', method: 'bank', submitId: 'a6' + n + Math.random()
  }, extra || {});
}
function place(env, qty, extra) {
  const r = env.run('api_placeOrder', input(qty, extra));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
const order = (env, code) => env.ctx.findOrder_(code);
const subjects = (env) => env.state.mails.map((m) => m.subject);
const at = (env, ms) => env.setNow(new Date(ms));

/* ---------------- Erinnerung & Ablauf ---------------- */

test('Erinnerung nach 10 Tagen genau einmal, Ablauf 2 Tage nach Fristende, Plätze wieder frei', () => {
  const env = env0();
  const t0 = Date.UTC(2027, 0, 10, 9, 0);
  at(env, t0);
  const r = place(env, 2);
  const paid = place(env, 1);
  env.ctx.markPaid_(paid.code, {});
  const free0 = env.ctx.availability_(env.ctx.getSettings_()).available;

  at(env, t0 + 9 * DAY);
  env.run('cronHourly');
  assert.ok(!(order(env, r.code).remindedAt instanceof env.CDate), 'nach 9 Tagen noch keine Erinnerung');

  at(env, t0 + 10 * DAY + 3600000);
  env.run('cronHourly');
  env.run('cronHourly');
  assert.ok(order(env, r.code).remindedAt instanceof env.CDate);
  assert.equal(subjects(env).filter((s) => /^Erinnerung/.test(s)).length, 1, 'genau eine Erinnerung');
  assert.ok(!subjects(env).some((s) => s.includes(paid.code) && /^Erinnerung/.test(s)), 'Bezahlte bekommen keine Erinnerung');
  const mail = env.state.mails.find((m) => /^Erinnerung/.test(m.subject));
  assert.match(mail.htmlBody, /DE89 3704/);
  assert.match(mail.htmlBody, new RegExp(r.code));

  // Frist = Tag 14, 23:59 → am Tag 16 23:59 noch offen, danach abgelaufen
  const due = order(env, r.code).due.getTime();
  at(env, due + 2 * DAY - 60000);
  env.run('cronHourly');
  assert.equal(order(env, r.code).status, 'offen');
  at(env, due + 2 * DAY + 3600000);
  env.run('cronHourly');
  assert.equal(order(env, r.code).status, 'abgelaufen');
  assert.equal(order(env, paid.code).status, 'bezahlt');
  assert.equal(subjects(env).filter((s) => /abgelaufen/.test(s)).length, 1);
  assert.equal(env.ctx.availability_(env.ctx.getSettings_()).available, free0 + 2);
  assert.ok(env.rows('Protokoll').some((x) => x.Aktion === 'Abgelaufen'));
  // Geld kommt doch noch: wieder buchbar, weil Plätze frei sind
  assert.equal(env.ctx.markPaid_(r.code, {}).ok, true);
});

test('Erinnerung ausschaltbar (0 Tage)', () => {
  const env = env0({ reminder_days: '0' });
  const t0 = Date.UTC(2027, 0, 10, 9, 0);
  at(env, t0);
  const a = place(env, 1);
  at(env, t0 + 12 * DAY);
  env.run('cronHourly');
  assert.ok(!subjects(env).some((s) => /^Erinnerung/.test(s)));
  assert.equal(order(env, a.code).status, 'offen');
});

test('PayPal: vor dem Ablauf wird bei PayPal nachgesehen – bestätigt, aber nicht eingezogen → bezahlt statt abgelaufen', () => {
  const env = env0({ paypal_mode: 'automatisch' });
  const pp = createFakePaypal();
  env.state.fetchHandler = pp.handler;
  env.ctx.adminSavePaypal_({ clientId: pp.st.clientId, secret: pp.st.secret });
  const t0 = Date.UTC(2027, 0, 10, 9, 0);
  at(env, t0);
  const r = place(env, 1, { method: 'paypal' });
  env.run('api_paypalStart', r.code, r.key, 'de');
  pp.approve(pp.lastOrder().id);
  pp.st.down = true; // stündliches Nachprüfen klappt tagelang nicht …
  at(env, order(env, r.code).due.getTime() + 3 * DAY);
  pp.st.down = false; // … erst beim Ablauf wieder
  env.ctx.autoPayments_();
  assert.equal(order(env, r.code).status, 'bezahlt');
});

/* ---------------- Warteliste ---------------- */

test('Warteliste: nur wenn ausverkauft; Einladen reserviert Plätze; nur mit Link bestellbar; Einladung verfällt', () => {
  const env = env0({ quota: '3' });
  const t0 = Date.UTC(2027, 1, 1, 12, 0);
  at(env, t0);
  const wl = (name, email, qty) => env.run('api_waitlistJoin', { lang: 'de', name, email, qty });
  assert.equal(wl('Frieda Früh', 'f@example.com', 1).code, 'not_soldout');
  const a = place(env, 2);
  place(env, 1);
  assert.equal(env.ctx.publicInfo_('de').available, 0);

  const j1 = wl('Wanda Warte', 'w@example.com', 2);
  assert.equal(j1.ok, true); assert.equal(j1.position, 1);
  assert.equal(wl('Zora Zweite', 'z@example.com', 1).position, 2);
  const again = wl('Wanda Warte', 'W@example.com', 1);
  assert.equal(again.updated, true, 'gleiche E-Mail → nur aktualisieren');
  wl('Wanda Warte', 'w@example.com', 2);
  assert.equal(env.run('api_waitlistJoin', { lang: 'de', name: 'X', email: 'kaputt', qty: 1 }).field, 'wl_name');
  assert.equal(env.run('api_waitlistJoin', { lang: 'de', name: 'Bot', email: 'b@example.com', qty: 1, website: 'x' }).code, 'spam');

  const list = env.ctx.adminWaitlist_();
  const wanda = list.entries.find((e) => e.name === 'Wanda Warte');
  assert.equal(env.ctx.waitlistInvite_(wanda.row, 'Test').ok, false, 'kein Platz frei → keine Einladung');

  env.ctx.cancelOrder_(a.code, { mail: false });
  assert.equal(env.ctx.publicInfo_('de').available, 2);
  const inv = env.ctx.waitlistInvite_(wanda.row, 'Test');
  assert.equal(inv.ok, true, JSON.stringify(inv));
  const mail = env.state.mails.at(-1);
  assert.equal(mail.to, 'w@example.com');
  const link = /href="([^"]*invite=[^"]+)"/.exec(mail.htmlBody)[1].replace(/&amp;/g, '&');
  const key = new URL(link).searchParams.get('invite');

  // Für alle anderen ausverkauft, für Wanda 2 frei
  assert.equal(env.ctx.publicInfo_('de').available, 0);
  assert.equal(env.run('api_placeOrder', input(1)).code, 'soldout');
  const info = env.ctx.publicInfo_('de', key);
  assert.equal(info.available, 2);
  assert.equal(info.invite.qty, 2);
  assert.match(env.ctx.doGet({ parameter: { invite: key } }).getContent(), /"invite":\{"qty":2/);
  assert.equal(env.run('api_placeOrder', input(1, { invite: 'falsch-falsch-falsch-falsch' })).code, 'invite_invalid');
  assert.equal(env.run('api_placeOrder', input(3, { invite: key })).code, 'not_enough');
  const ok = env.run('api_placeOrder', input(2, { invite: key }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(env.ctx.adminWaitlist_().entries.find((e) => e.name === 'Wanda Warte').status, 'bestellt');
  assert.equal(env.run('api_placeOrder', input(1, { invite: key })).code, 'invite_invalid', 'Link nur einmal');

  // Zweite Einladung verfällt nach 48 h → Plätze wieder frei
  const b = env.rows('Bestellungen').find((x) => x.Status === 'offen').Code;
  env.ctx.cancelOrder_(b, { mail: false });
  const zora = env.ctx.adminWaitlist_().entries.find((e) => e.name === 'Zora Zweite');
  assert.equal(env.ctx.waitlistInvite_(zora.row, 'Test').ok, true);
  assert.equal(env.ctx.publicInfo_('de').available, 0);
  at(env, t0 + 49 * 3600000);
  assert.equal(env.ctx.publicInfo_('de').available, 1, 'abgelaufene Reservierung zählt nicht mehr');
  env.run('cronHourly');
  assert.equal(env.ctx.adminWaitlist_().entries.find((e) => e.name === 'Zora Zweite').status, 'verfallen');
  // Erneut einladen geht
  assert.equal(env.ctx.waitlistInvite_(zora.row, 'Test').ok, true);
  assert.equal(env.ctx.waitlistRemove_(zora.row, 'Test').ok, true);
  assert.equal(env.ctx.publicInfo_('de').available, 1);
});

/* ---------------- Selbstbedienung ---------------- */

test('Gast storniert selbst: Bestätigung nötig, bezahlt → Erstattung offen + Mail ans Team', () => {
  const env = env0();
  const r = place(env, 2);
  env.ctx.markPaid_(r.code, {});
  assert.equal(env.run('api_getOrder', r.code, r.key, 'de').order.selfService, true);
  assert.equal(env.run('api_orderCancel', r.code, 'falsch', 'de', true).code, 'notfound');
  assert.equal(env.run('api_orderCancel', r.code, r.key, 'de', false).code, 'cancel_confirm');
  const before = env.state.mails.length;
  const c = env.run('api_orderCancel', r.code, r.key, 'de', true);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.refund, true);
  assert.equal(c.order.status, 'cancelled');
  assert.equal(c.order.refund, 'pending');
  const newMails = env.state.mails.slice(before);
  assert.ok(newMails.some((m) => m.to === order(env, r.code).email && /storniert/.test(m.subject)), 'Gast bekommt Storno-Mail');
  const team = newMails.find((m) => /^Erstattung nötig/.test(m.subject));
  assert.equal(team.to, env.ctx.getSettings_().contact_email);
  assert.match(team.htmlBody, /200,00/);
  assert.match(order(env, r.code).note, /ERSTATTUNG OFFEN/);
  assert.equal(env.run('api_orderCancel', r.code, r.key, 'de', true).code, 'selfservice_closed');

  const open = place(env, 1);
  const c2 = env.run('api_orderCancel', open.code, open.key, 'de', true);
  assert.equal(c2.refund, false);
  assert.equal(order(env, open.code).status, 'storniert');
});

test('Gast schreibt Ticket um: neuer QR-Code, Mail mit neuen Tickets; gesperrt nach Einlass und nach Beginn', () => {
  const env = env0();
  const r = place(env, 2);
  env.ctx.markPaid_(r.code, {});
  const oldId = env.ctx.ticketsOf_(r.code)[1].id;
  assert.equal(env.run('api_orderRename', r.code, r.key, 'de', 2, 'Cher').field, 'rename_2');
  assert.equal(env.run('api_orderRename', r.code, r.key, 'de', 2, 'Gast Person1').code, 'rename_same');
  const before = env.state.mails.length;
  const x = env.run('api_orderRename', r.code, r.key, 'de', 2, 'Neue Person');
  assert.equal(x.ok, true, JSON.stringify(x));
  assert.equal(x.order.tickets[1].guest, 'Neue Person');
  assert.notEqual(env.ctx.ticketsOf_(r.code)[1].id, oldId);
  assert.equal(env.state.mails.length, before + 1);
  assert.equal(env.run('api_orderRename', r.code, r.key, 'de', 9, 'Neue Person').code, 'notfound');

  // eingecheckt → keine Änderungen mehr an der Bestellung
  const tok = env.run('api_teamLogin', env.state.props.TEAM_CODE, 'p').token;
  env.run('api_team', tok, 'checkin', { ticket: env.ctx.ticketsOf_(r.code)[0].id });
  assert.equal(env.run('api_getOrder', r.code, r.key, 'de').order.selfService, false);
  assert.equal(env.run('api_orderRename', r.code, r.key, 'de', 1, 'Andere Person').code, 'selfservice_closed');
  assert.equal(env.run('api_orderCancel', r.code, r.key, 'de', true).code, 'selfservice_closed');

  // nach Beginn der Feier / ausgeschaltet
  const r2 = place(env, 1);
  at(env, env.ctx.getSettings_().event_start.getTime() + 60000);
  assert.equal(env.run('api_orderCancel', r2.code, r2.key, 'de', true).code, 'selfservice_closed');
  env.setNow(null);
  env.setSetting('self_service', 'nein');
  assert.equal(env.run('api_orderRename', r2.code, r2.key, 'de', 1, 'Andere Person').code, 'selfservice_closed');
});

/* ---------------- Rundmail ---------------- */

test('Rundmail: Vorschau, Bestätigung mit Anzahl, Sprache je Bestellung, Platzhalter sicher, Tageslimit → Warteschlange', () => {
  const env = createEnv({ mailQuota: 100 });
  env.run('setup');
  env.ctx.saveSettings_({ bank_holder: 'Abi-Komitee Test', bank_iban: 'DE89 3704 0044 0532 0130 00' }, 'Test');
  env.ctx.clearSettingsCache_();
  const a = place(env, 1, { name: 'Ida <b>Fett</b>' });
  const b = place(env, 1, { lang: 'en' });
  place(env, 1); // offen, bekommt nichts
  env.ctx.markPaid_(a.code, {}); env.ctx.markPaid_(b.code, {});
  const adm = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'x').token;
  const msg = { audience: 'paid', subjectDe: 'Infos zum Abend', textDe: 'Hallo {name},\n\nEinlass ab 18:30. Code: {code}', subjectEn: 'Info for the night', textEn: 'Hi {name},\n\nDoors open 6:30 pm.' };
  assert.equal(env.run('api_admin', adm, 'broadcastPreview', { audience: 'paid' }).ok, false);
  const p = env.run('api_admin', adm, 'broadcastPreview', msg);
  assert.equal(p.count, 2); assert.equal(p.countEn, 1);
  assert.match(p.htmlDe, /Einlass ab 18:30/);
  assert.match(p.htmlDe, /data:image\/png;base64/);
  assert.equal(env.run('api_admin', adm, 'broadcastTest', Object.assign({ to: 'team@example.com' }, msg)).ok, true);
  assert.equal(env.state.mails.at(-1).to, 'team@example.com');

  assert.equal(env.run('api_admin', adm, 'broadcastSend', Object.assign({ confirmCount: '3' }, msg)).ok, false);
  env.state.mailQuota = 3; // 2 Reserve → genau 1 Mail geht sofort
  const before = env.state.mails.length;
  const s = env.run('api_admin', adm, 'broadcastSend', Object.assign({ confirmCount: '2' }, msg));
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.equal(s.sent, 1); assert.equal(s.waiting, 1);
  env.state.mailQuota = 100;
  env.run('cronHourly');
  const sent = env.state.mails.slice(before);
  const de = sent.find((m) => m.subject === 'Infos zum Abend');
  const en = sent.find((m) => m.subject === 'Info for the night');
  assert.ok(de && en, 'beide Sprachen');
  assert.match(de.htmlBody, /Ida &lt;b&gt;Fett&lt;\/b&gt;/, 'Name wird escaped');
  assert.ok(de.htmlBody.includes(a.code));
  assert.ok(!de.htmlBody.includes('<b>Fett'));
  assert.ok(env.rows('Protokoll').some((x) => x.Aktion === 'Rundmail'));
});
