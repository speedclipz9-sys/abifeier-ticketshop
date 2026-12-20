'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gasmock');

let n = 0;
function env0() {
  const env = createEnv();
  env.run('setup');
  env.ctx.saveSettings_({ bank_holder: 'Abi-Komitee Test', bank_iban: 'DE89 3704 0044 0532 0130 00' }, 'Test');
  env.ctx.clearSettingsCache_();
  return env;
}
function place(env, qty, guests) {
  n++;
  const r = env.run('api_placeOrder', {
    lang: 'de', student: 'Schülerin Nr' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n % 26] + n, qty,
    tickets: Array.from({ length: qty }, (_, i) => ({ guest: (guests && guests[i]) || 'Gast Person' + i, food: 'all', allergies: '', consent: false })),
    name: 'Eltern Teil', email: 'c' + n + '@example.com', email2: 'c' + n + '@example.com', method: 'bank', submitId: 'ci' + n + Math.random()
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
function ids(env, code) { return env.ctx.ticketsOf_(code).map((t) => t.id); }
function team(env) {
  const r = env.run('api_teamLogin', env.state.props.TEAM_CODE, 'phone1');
  assert.equal(r.ok, true, JSON.stringify(r));
  return (action, payload, who) => env.run('api_team', r.token, action, payload || {}, who || 'Lea');
}

test('Ohne Team-Anmeldung gibt es keine Ticketdaten (Gast scannt eigenen Code)', () => {
  const env = env0();
  const r = place(env, 1, ['Geheim Gast']);
  env.ctx.markPaid_(r.code, {});
  const id = ids(env, r.code)[0];
  for (const tok of [undefined, '', 'falsch', 'a'.repeat(32)]) {
    const res = env.run('api_team', tok, 'lookup', { ticket: id });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'session');
    assert.ok(!JSON.stringify(res).includes('Geheim'));
  }
  // Die Seite selbst verrät nichts: BOOT enthält nur die Ticket-ID aus der Adresse
  const html = env.ctx.doGet({ parameter: { v: 'checkin', ticket: id } }).getContent();
  assert.ok(!html.includes('Geheim'));
});

test('Gültig → Einchecken → zweiter Scan zeigt „schon eingecheckt“ mit Uhrzeit → Rückgängig', () => {
  const env = env0();
  const r = place(env, 2, ['Anna Alpha', 'Bert Beta']);
  env.ctx.markPaid_(r.code, {});
  const [a] = ids(env, r.code);
  const call = team(env);

  let res = call('lookup', { ticket: a });
  assert.equal(res.ticket.state, 'valid');
  assert.equal(res.ticket.guest, 'Anna Alpha');
  assert.deepEqual(JSON.parse(JSON.stringify(res.stats)), { inside: 0, total: 2, test: true });

  res = call('checkin', { ticket: a });
  assert.equal(res.ok, true);
  assert.equal(res.ticket.state, 'checkedin');
  assert.match(res.ticket.checkin, /^\d\d:\d\d$/);
  assert.equal(res.stats.inside, 1);

  res = call('checkin', { ticket: a }, 'Tom');
  assert.equal(res.ok, false, 'kein zweites Einchecken');
  assert.equal(res.ticket.state, 'already');
  assert.match(res.error, /Schon eingecheckt um \d\d:\d\d/);
  assert.equal(res.ticket.checkinBy, 'Einlass: Lea');

  res = call('lookup', { ticket: a.toLowerCase() });
  assert.equal(res.ticket.state, 'already');

  res = call('undo', { ticket: a });
  assert.equal(res.ok, true);
  assert.equal(res.ticket.state, 'valid');
  assert.equal(res.stats.inside, 0);
  assert.equal(call('undo', { ticket: a }).ok, false);

  const log = env.rows('Protokoll').map((x) => x.Aktion);
  assert.ok(log.includes('Eingecheckt'));
  assert.ok(log.includes('Einchecken rückgängig'));
});

test('Nicht bezahlt, storniert, unbekannt, umgeschrieben und Testticket im Echtbetrieb', () => {
  const env = env0();
  const call = team(env);
  const open = place(env, 1);
  const st = call('lookup', { ticket: ids(env, open.code)[0] }).ticket;
  assert.equal(st.state, 'unpaid');
  assert.match(st.reason, /100,00/);
  assert.equal(call('checkin', { ticket: ids(env, open.code)[0] }).ok, false);

  const canc = place(env, 1);
  env.ctx.cancelOrder_(canc.code, { mail: false });
  assert.equal(call('lookup', { ticket: ids(env, canc.code)[0] }).ticket.state, 'invalid');

  assert.equal(call('lookup', { ticket: 'XXXXXXXXXXXX' }).ticket.state, 'invalid');
  assert.equal(call('lookup', { ticket: '' }).ticket.state, 'invalid');

  const ren = place(env, 1, ['Alter Name']);
  env.ctx.markPaid_(ren.code, {});
  const oldId = ids(env, ren.code)[0];
  assert.equal(env.ctx.renameGuest_(oldId, 'Neuer Name', {}).ok, true);
  const oldRes = call('lookup', { ticket: oldId }).ticket;
  assert.equal(oldRes.state, 'invalid');
  assert.match(oldRes.reason, /umgeschrieben/);
  assert.equal(call('lookup', { ticket: ids(env, ren.code)[0] }).ticket.guest, 'Neuer Name');

  // Testticket: im Testmodus gültig, im Echtbetrieb ungültig
  const t = place(env, 1);
  env.ctx.markPaid_(t.code, {});
  const tid = ids(env, t.code)[0];
  assert.equal(call('lookup', { ticket: tid }).ticket.state, 'valid');
  env.setSetting('test_mode', 'nein');
  env.ctx.clearSettingsCache_();
  const off = call('lookup', { ticket: tid });
  assert.equal(off.ticket.state, 'invalid');
  assert.equal(off.stats.total, 0, 'Testtickets zählen im Echtbetrieb nicht');
});

test('Suche nach Name, Abiturient/in und Kürzel; Kürzel funktioniert auch beim Nachschlagen', () => {
  const env = env0();
  const call = team(env);
  const r = place(env, 2, ['Jürgen Öztürk', 'Maria Muster']);
  env.ctx.markPaid_(r.code, {});
  const id = ids(env, r.code)[0];

  let res = call('search', { q: 'oeztuerk' });
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0].guest, 'Jürgen Öztürk');
  res = call('search', { q: 'muster maria' });
  assert.equal(res.results[0].guest, 'Maria Muster');
  res = call('search', { q: 'eltern teil' });
  assert.ok(res.results.length >= 2, 'Besteller/in findet alle Tickets der Bestellung');
  res = call('search', { q: id.slice(-6).toLowerCase() });
  assert.equal(res.results.length, 1);
  assert.equal(call('search', { q: 'x' }).tooShort, true);

  assert.equal(call('lookup', { ticket: id.slice(-6) }).ticket.guest, 'Jürgen Öztürk');
  // Treffer-Reihenfolge: eingecheckte nach gültigen
  call('checkin', { ticket: id });
  res = call('search', { q: 'eltern teil' });
  assert.equal(res.results.at(-1).state, 'already');
});

test('Team-Anmeldung: falscher Code sperrt nach 5 Versuchen, Admin-Code geht auch, Codewechsel meldet ab', () => {
  const env = env0();
  for (let i = 0; i < 5; i++) assert.equal(env.run('api_teamLogin', 'FALSCH-' + i, 'dev2').code, 'bad_code');
  const locked = env.run('api_teamLogin', env.state.props.TEAM_CODE, 'dev2');
  assert.equal(locked.ok, false);
  assert.equal(locked.code, 'locked');
  // anderes Gerät nicht betroffen; Code unabhängig von Groß/klein und Bindestrichen
  const ok = env.run('api_teamLogin', env.state.props.TEAM_CODE.toLowerCase().replace(/-/g, ' '), 'dev3');
  assert.equal(ok.ok, true);
  assert.equal(env.run('api_teamLogin', env.state.props.ADMIN_CODE, 'dev4').ok, true);
  // Team-Token öffnet NICHT die Manager-Seite
  assert.equal(env.run('api_admin', ok.token, 'overview', {}).code, 'session');
  assert.equal(env.run('api_team', ok.token, 'stats', {}).ok, true);
  env.ctx.ensureAccessCodes_(true);
  assert.equal(env.run('api_team', ok.token, 'stats', {}).code, 'session');
  assert.equal(env.run('api_team', ok.token, 'gibtsnicht', {}).ok, false);
});

test('Manager-Seite: Einlass-Reiter liefert Team-Code, Einrichtungs-Link und letzte Check-ins', () => {
  const env = env0();
  const adm = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'pc').token;
  const r = place(env, 1, ['Clara Check']);
  env.ctx.markPaid_(r.code, {});
  team(env)('checkin', { ticket: ids(env, r.code)[0] });
  const info = env.run('api_admin', adm, 'checkinInfo', {});
  assert.equal(info.ok, true);
  assert.equal(info.teamCode, env.state.props.TEAM_CODE);
  assert.match(info.setupUrl, /\?v=checkin#team=/);
  assert.match(info.setupQrSvg, /^<svg/);
  assert.equal(info.recent[0].guest, 'Clara Check');
  assert.equal(info.stats.inside, 1);
});
