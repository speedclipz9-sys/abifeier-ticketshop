'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gasmock');

let n = 0;
function setup() {
  const env = createEnv();
  env.run('setup');
  env.ctx.saveSettings_({ bank_holder: 'Abi-Komitee Test', bank_iban: 'DE89 3704 0044 0532 0130 00' }, 'Test');
  env.ctx.clearSettingsCache_();
  env.ctx.adminSaveStudents_('Max Mustermann\nSophie Müller');
  return env;
}
function place(env, extra) {
  n++;
  const r = env.run('api_placeOrder', Object.assign({
    lang: 'de', student: 'Sophie Müller', qty: 1,
    tickets: [{ guest: 'Gast Geheimname' + 'ABCDEFGHIJ'[n % 10], food: 'veg', allergies: 'Nüsse', consent: true }],
    name: 'Eltern Privat', email: 'privat' + n + '@example.com', email2: 'privat' + n + '@example.com', phone: '+49 89 1234567', method: 'bank', submitId: 'cl' + n + Math.random()
  }, extra || {}));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
const dump = (env) => JSON.stringify(env.state.sheets.map((s) => [s.getName ? s.getName() : '', s._data]));

test('Daten löschen: erst nach der Feier und ohne offene Erstattung; Vorschau zeigt alles', () => {
  const env = setup();
  const a = place(env);
  env.ctx.markPaid_(a.code, {});
  env.setSetting('test_mode', 'nein');
  const real = place(env);
  env.ctx.markPaid_(real.code, {});
  const c = place(env);
  env.ctx.markPaid_(c.code, {});
  env.ctx.cancelOrder_(c.code, { mail: false });

  let p = env.ctx.cleanupPreview_();
  assert.equal(p.allowed, false);
  assert.match(p.blockers[0], /noch nicht vorbei/);
  env.setNow(new Date(env.ctx.getSettings_().event_end.getTime() + 3600000));
  p = env.ctx.cleanupPreview_();
  assert.equal(p.allowed, false, 'Erstattung offen');
  assert.ok(p.blockers.some((b) => b.includes(c.code)));
  assert.equal(env.ctx.cleanupRun_('DATEN LÖSCHEN', 'Test').ok, false);
  env.ctx.markRefunded_(c.code, {});
  p = env.ctx.cleanupPreview_();
  assert.equal(p.allowed, true, JSON.stringify(p.blockers));
  assert.ok(p.remove.some((x) => /2 echte Bestellungen/.test(x)));
  assert.ok(p.remove.some((x) => /1 Testbestellungen/.test(x)));
  assert.ok(p.after.some((x) => /Versionsverlauf/.test(x)));
});

test('Daten löschen: Personenbezug weg, Abrechnung bleibt, Shop zu, Codes neu, Bestellseiten tot', () => {
  const env = setup();
  place(env); // Testbestellung
  env.setSetting('test_mode', 'nein');
  const r = place(env);
  env.ctx.markPaid_(r.code, {});
  env.run('api_waitlistJoin', { lang: 'de', name: 'Wanda Warte', email: 'wanda@example.com', qty: 1 }); // nicht ausverkauft → kein Eintrag
  env.ctx.table_('Warteliste').append([{ created: new Date(), name: 'Wanda Warte', email: 'wanda@example.com', qty: 1, status: 'wartet', test: 'nein' }]);
  env.ctx.exportGuestlist_ && env.ctx.exportGuestlist_();
  const oldAdmin = env.state.props.ADMIN_CODE;
  const adm = env.run('api_adminLogin', oldAdmin, 'x').token;
  env.setNow(new Date(env.ctx.getSettings_().event_end.getTime() + 86400000));

  assert.equal(env.run('api_admin', adm, 'cleanupRun', { confirm: 'ja' }).ok, false, 'Bestätigungswort nötig');
  const res = env.run('api_admin', adm, 'cleanupRun', { confirm: 'daten löschen' });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.anonymized, 1); assert.equal(res.testsDeleted, 1);

  const all = dump(env);
  for (const secret of ['Eltern Privat', 'privat', '+49 89', 'Geheimname', 'Nüsse', 'Sophie Müller', 'Wanda', 'Max Mustermann']) {
    assert.ok(!all.includes(secret), secret + ' sollte gelöscht sein');
  }
  const rows = env.rows('Bestellungen');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].Code, r.code);
  assert.equal(rows[0].Status, 'bezahlt');
  assert.equal(Number(rows[0].Betrag), 100);
  assert.equal(rows[0]['Geheimer Schlüssel'], '');
  assert.equal(env.run('api_getOrder', r.code, '', 'de').ok, false, 'Bestellseite geht nicht mehr');
  assert.equal(env.rows('Tickets').length, 0);
  assert.equal(env.rows('Warteliste').length, 0);
  assert.equal(env.rows('Abiturienten').length, 0);
  assert.equal(env.ctx.getSettings_().shop_open, false);
  assert.notEqual(env.state.props.ADMIN_CODE, oldAdmin);
  assert.equal(env.run('api_admin', adm, 'overview', {}).code, 'session', 'alle abgemeldet');
  assert.deepEqual(env.rows('Protokoll').map((x) => x.Aktion), ['Daten nach der Feier gelöscht']);
  // Shop danach noch aufrufbar (geschlossen)
  assert.doesNotThrow(() => env.ctx.doGet({ parameter: {} }).getContent());
});
