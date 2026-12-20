/**
 * Rundmail an Gäste (Manager-Seite → E-Mail): Vorschau, Testversand, dann an
 * alle. Jede Bestellung bekommt eine Mail in ihrer Sprache. Alles läuft über
 * die Warteschlange, damit das Tageslimit von Gmail eingehalten wird.
 */

var BC_AUDIENCE_ = { paid: 'bezahlte Bestellungen', open: 'offene Bestellungen', active: 'offene und bezahlte Bestellungen' };

function broadcastInput_(p) {
  p = p || {};
  var b = {
    audience: BC_AUDIENCE_[p.audience] ? p.audience : 'paid',
    subjectDe: cleanLine_(p.subjectDe, 150), textDe: cleanText_(p.textDe, 5000),
    subjectEn: cleanLine_(p.subjectEn, 150), textEn: cleanText_(p.textEn, 5000)
  };
  if (!b.subjectDe || !b.textDe) return { error: 'Bitte mindestens Betreff und Text auf Deutsch ausfüllen.' };
  return b;
}

function broadcastRecipients_(audience) {
  var test = !!getSettings_().test_mode;
  return table_(SHEET_.ORDERS).readAll().filter(function (o) {
    if (isTest_(o) !== test || !isEmail_(o.email)) return false;
    if (audience === 'paid') return o.status === STATUS_.PAID;
    if (audience === 'open') return o.status === STATUS_.OPEN;
    return isActive_(o);
  });
}

function broadcastData_(b) {
  return { subjectDe: b.subjectDe, textDe: b.textDe, subjectEn: b.subjectEn, textEn: b.textEn };
}

function adminBroadcastPreview_(p) {
  var b = broadcastInput_(p);
  if (b.error) return { ok: false, error: b.error };
  var rec = broadcastRecipients_(b.audience);
  var en = rec.filter(function (o) { return lang_(o.lang) === 'en'; }).length;
  var data = broadcastData_(b);
  data.sample = true;
  var de = renderMail_('broadcast', '', 'de', data);
  var enMail = renderMail_('broadcast', '', 'en', data);
  return {
    ok: true, count: rec.length, countEn: en, audience: BC_AUDIENCE_[b.audience], test: !!getSettings_().test_mode,
    subjectDe: de.subject, htmlDe: inlineCidsForPreview_(de), subjectEn: enMail.subject, htmlEn: inlineCidsForPreview_(enMail),
    quota: mailQuota_()
  };
}

/** Für die Vorschau im Browser: cid:-Bilder als data:-URL einsetzen. */
function inlineCidsForPreview_(m) {
  var html = m.html;
  for (var cid in (m.inlineImages || {})) {
    var blob = m.inlineImages[cid];
    html = html.split('cid:' + cid).join('data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()));
  }
  return html;
}

function adminBroadcastTest_(p) {
  var b = broadcastInput_(p);
  if (b.error) return { ok: false, error: b.error };
  var to = cleanLine_(p.to, 254);
  if (!isEmail_(to)) return { ok: false, error: 'Bitte eine gültige Test-Adresse eingeben.' };
  var data = broadcastData_(b);
  data.sample = true; data.to = to; data.lang = p.lang === 'en' ? 'en' : 'de';
  if (mailQuota_() < 1) return { ok: false, error: 'Das Tageslimit für E-Mails ist erreicht. Bitte morgen testen.' };
  try { deliverMail_('broadcast', to, '', data.lang, data); } catch (e) { return { ok: false, error: 'Senden fehlgeschlagen: ' + e }; }
  return { ok: true, quota: mailQuota_() };
}

function adminBroadcastSend_(p) {
  var b = broadcastInput_(p);
  if (b.error) return { ok: false, error: b.error };
  var rec = broadcastRecipients_(b.audience);
  if (!rec.length) return { ok: false, error: 'Es gibt keine Empfänger (' + BC_AUDIENCE_[b.audience] + ').' };
  if (Number(p.confirmCount) !== rec.length) return { ok: false, error: 'Zur Bestätigung bitte die Zahl der Empfänger (' + rec.length + ') eintippen.' };
  var data = broadcastData_(b);
  rec.forEach(function (o) { enqueueMail_('broadcast', o.email, o.code, lang_(o.lang), data, ''); });
  log_('Rundmail', '', '„' + b.subjectDe + '“ an ' + rec.length + ' (' + BC_AUDIENCE_[b.audience] + ')', 'Manager-Seite');
  var sent = processMailQueue_();
  return { ok: true, queued: rec.length, sent: sent, waiting: Math.max(0, rec.length - sent) };
}
