/**
 * Lokale Vorschau ohne Google: node dev/server.js  →  http://localhost:8080
 * Nutzt die nachgebauten Google-Dienste aus tests/gasmock.js.
 * Nur für die Entwicklung – Gäste sehen das nie.
 */
'use strict';
const http = require('http');
const { createEnv } = require('../tests/gasmock');
const { createFakePaypal } = require('../tests/fakepaypal');

const PORT = Number(process.env.PORT || 8080);
const env = createEnv({ url: 'http://localhost:' + PORT + '/' });
env.state.url = 'http://localhost:' + PORT + '/';
env.run('setup');
env.ctx.saveSettings_({
  bank_holder: 'Abi-Komitee Phorms 2027 (Test)', bank_iban: 'DE89 3704 0044 0532 0130 00'
}, 'Dev');
// Nachgebautes PayPal (Sandbox-Ersatz): Freigabe-Seite unter /__paypal
const pp = createFakePaypal({ approveBase: 'http://localhost:' + PORT + '/__paypal' });
env.state.fetchHandler = pp.handler;
env.ctx.saveSettings_({ paypal_mode: 'automatisch' }, 'Dev');
env.ctx.adminSavePaypal_({ clientId: pp.st.clientId, secret: pp.st.secret });
env.ctx.adminSaveStudents_(['Ali Ibrahim', 'Sophie Müller', 'Max Mustermann'].join('\n'));
env.ctx.clearSettingsCache_();
if (process.env.DEV_ADMIN_CODE) env.state.props.ADMIN_CODE = process.env.DEV_ADMIN_CODE;
console.log('Admin-Code (nur lokal):', env.state.props.ADMIN_CODE);
console.log('Team-Code  (nur lokal):', env.state.props.TEAM_CODE);

const SHIM = `<script>
window.google = { script: { run: (function () {
  function runner(ok, fail) {
    return new Proxy({}, { get: function (t, name) {
      if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
      if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        fetch('/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn: name, args: args }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { if (j.error) { fail && fail(new Error(j.error)); } else { setTimeout(function () { ok && ok(j.result); }, 150); } })
          .catch(function (e) { fail && fail(e); });
      };
    } });
  }
  return runner(null, null);
})(),
  url: { getLocation: function (cb) { var q = {}; new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); cb({ hash: location.hash.slice(1), parameter: q }); } } } };
</script>`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && u.pathname === '/rpc') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let out;
      try {
        const { fn, args } = JSON.parse(body);
        out = { result: env.run(fn, ...(args || [])) };
      } catch (e) {
        console.error(e);
        out = { error: String(e.message || e) };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (u.pathname === '/__mails') {
    const last = env.state.mails.at(-1);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    let html = last ? last.htmlBody : '<p>Noch keine Mail.</p>';
    if (last) for (const [cid, blob] of Object.entries(last.inlineImages || {})) {
      html = html.split('cid:' + cid).join('data:' + blob.getContentType() + ';base64,' + blob._buf.toString('base64'));
    }
    res.end(html);
    return;
  }
  if (u.pathname === '/__paypal') {
    const id = u.searchParams.get('token');
    const o = pp.st.orders[id];
    if (o && u.searchParams.get('do') === 'pay') { res.writeHead(302, { Location: pp.approve(id) }); return res.end(); }
    res.writeHead(o ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    if (!o) return res.end('unbekannt');
    const amount = o.purchase_units[0].amount.value;
    return res.end('<!doctype html><meta name=viewport content="width=device-width"><body style="font:16px system-ui;max-width:420px;margin:40px auto;padding:0 16px">' +
      '<p style="background:#ffe58a;padding:8px">NACHGEBAUTES PAYPAL – nur lokale Vorschau</p><h1 style="color:#003087">PayPal</h1>' +
      '<p>' + o.purchase_units[0].description + '</p><p style="font-size:28px"><b>' + amount + ' EUR</b></p>' +
      '<p><a id=pay href="/__paypal?token=' + id + '&do=pay" style="display:block;background:#0070ba;color:#fff;text-align:center;padding:14px;border-radius:24px;text-decoration:none">Jetzt bezahlen</a></p>' +
      '<p><a id=cancel href="' + pp.cancelUrl(id) + '">Abbrechen und zurück</a></p></body>');
  }
  if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
  const parameter = Object.fromEntries(u.searchParams.entries());
  env.ctx.clearSettingsCache_();
  const html = env.ctx.doGet({ parameter }).getContent().replace('<head>', '<head>' + SHIM);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}).listen(PORT, () => console.log('Vorschau: http://localhost:' + PORT + '/'));

module.exports = { env };
