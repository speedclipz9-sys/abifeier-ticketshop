/**
 * E-Mails: Aufbau, Versand und Warteschlange.
 * Ein privates Gmail-Konto darf über Apps Script ca. 100 Empfänger pro Tag
 * anschreiben. Ist das Kontingent leer, landet die Mail in der Warteschlange
 * und wird vom stündlichen Automatik-Lauf später verschickt.
 * Eine fehlgeschlagene Mail verhindert NIE eine Bestellung.
 */

var MAIL_RESERVE_ = 2; // ein paar Mails für Testversand des Orga-Teams freihalten

/** Mail verschicken oder einreihen – wirft nie einen Fehler. */
function sendMailSafe_(type, code, data) {
  try {
    var o = findOrder_(code);
    var to = (data && data.to) || (o && o.email);
    if (!to) return false;
    var lang = (data && data.lang) || (o ? lang_(o.lang) : 'de');
    if (mailQuota_() > MAIL_RESERVE_) {
      try {
        deliverMail_(type, to, code, lang, data || {});
        return true;
      } catch (e) {
        log_('E-Mail-Fehler', code, type + ': ' + e, 'System');
        enqueueMail_(type, to, code, lang, data, String(e));
        return false;
      }
    }
    enqueueMail_(type, to, code, lang, data, 'Tageskontingent erreicht');
    return false;
  } catch (e2) {
    try { log_('E-Mail-Fehler', code, type + ': ' + e2, 'System'); } catch (e3) { /* egal */ }
    return false;
  }
}

function mailQuota_() {
  try { return MailApp.getRemainingDailyQuota(); } catch (e) { return 0; }
}

function enqueueMail_(type, to, code, lang, data, error) {
  table_(SHEET_.QUEUE).append([{
    created: now_(), type: type, to: to, code: code || '', lang: lang,
    data: data ? JSON.stringify(data) : '', status: 'wartet', tries: 0, error: error || ''
  }]);
}

/** Baut die Mail und schickt sie sofort (wirft bei Fehlern). */
function deliverMail_(type, to, code, lang, data) {
  var m = renderMail_(type, code, lang, data || {});
  var s = getSettings_();
  var opts = {
    to: to, subject: m.subject, htmlBody: m.html, body: htmlToText_(m.html),
    name: (lang === 'en' ? s.event_name_en : s.event_name_de),
    inlineImages: m.inlineImages || {}
  };
  if (isEmail_(s.contact_email)) opts.replyTo = s.contact_email;
  if (m.attachments) opts.attachments = m.attachments;
  MailApp.sendEmail(opts);
  log_('E-Mail gesendet', code, type + ' an ' + to, 'System');
}

/** Warteschlange abarbeiten (läuft stündlich und nach Bedarf). */
function processMailQueue_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return 0;
  var sent = 0;
  try {
    var q = table_(SHEET_.QUEUE);
    var rows = q.readAll().filter(function (r) { return r.status === 'wartet'; });
    for (var i = 0; i < rows.length; i++) {
      if (mailQuota_() <= MAIL_RESERVE_) break;
      var r = rows[i];
      try {
        deliverMail_(r.type, r.to, r.code, r.lang, r.data ? JSON.parse(r.data) : {});
        q.update(r._row, { status: 'gesendet', sentAt: now_(), tries: Number(r.tries || 0) + 1, error: '' });
        sent++;
      } catch (e) {
        var tries = Number(r.tries || 0) + 1;
        q.update(r._row, { tries: tries, error: String(e).slice(0, 300), status: tries >= 5 ? 'fehlgeschlagen' : 'wartet' });
        log_('E-Mail-Fehler', r.code, r.type + ': ' + e, 'System');
      }
    }
  } finally {
    lock.releaseLock();
  }
  return sent;
}

/* ------------------------------------------------------------------ */
/* Aufbau der Mails                                                    */
/* ------------------------------------------------------------------ */

function logoBlob_() {
  return Utilities.newBlob(Utilities.base64Decode(LOGO_PNG_B64_), 'image/png', 'logo.png');
}

/** Gemeinsamer Rahmen aller Mails (Tabellen-Layout für alle Mailprogramme). */
function mailLayout_(lang, title, bodyHtml, s) {
  var event = lang === 'en' ? s.event_name_en : s.event_name_de;
  var sub = longDate_(s.event_start, lang) + ' · ' + s.venue_name;
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3efe9;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efe9;padding:24px 12px;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;color:#1a161b;">' +
    '<tr><td style="background:#1a161b;padding:22px 28px;border-bottom:4px solid #ee001f;">' +
    '<div style="font-family:Georgia,serif;font-size:24px;color:#ffffff;">' + esc_(event) + '</div>' +
    '<div style="font-size:13px;color:#d9cfc4;margin-top:4px;">' + esc_(sub) + '</div></td></tr>' +
    '<tr><td style="padding:28px 28px 8px 28px;font-size:15px;line-height:1.55;">' +
    '<h1 style="font-family:Georgia,serif;font-size:22px;font-weight:normal;margin:0 0 14px 0;">' + esc_(title) + '</h1>' +
    bodyHtml + '</td></tr>' +
    '<tr><td style="padding:18px 28px 26px 28px;font-size:12px;color:#6b6470;border-top:1px solid #eee6dc;">' +
    '<img src="cid:logo" alt="' + esc_(s.org_name) + '" width="120" style="display:block;margin-bottom:10px;">' +
    fmt_(t_(lang, 'mail', 'footer'), { email: s.contact_email }) + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function mailButton_(href, label) {
  return '<p style="margin:22px 0;"><a href="' + esc_(href) + '" style="display:inline-block;background:#ee001f;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:10px;">' + esc_(label) + '</a></p>';
}

function mailTable_(rows) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:10px 0 16px 0;font-size:14px;">' +
    rows.map(function (r) {
      return '<tr><td style="padding:7px 10px 7px 0;color:#6b6470;vertical-align:top;white-space:nowrap;border-bottom:1px solid #f0e9e0;">' + esc_(r[0]) +
        '</td><td style="padding:7px 0;border-bottom:1px solid #f0e9e0;">' + (r[2] ? r[1] : esc_(r[1])) + '</td></tr>';
    }).join('') + '</table>';
}

/** Liefert {subject, html, inlineImages, attachments} für einen Mail-Typ. */
function renderMail_(type, code, lang, data) {
  var s = getSettings_();
  var o = code ? findOrder_(code) : null;
  var M = function (k, vars) { return t_(lang, 'mail', k, vars); };
  var event = lang === 'en' ? s.event_name_en : s.event_name_de;
  var images = { logo: logoBlob_() };
  var body = '';
  var subject = '';
  var title = '';

  if (type === 'order_received') {
    if (!o) throw new Error('Bestellung nicht gefunden: ' + code);
    var tickets = ticketsOf_(o.code);
    subject = M('order_received_subject', { code: o.code, event: event });
    title = M('order_received_title');
    var amount = money_(o.amount, lang);
    var due = longDate_(o.due, lang);
    body += '<p>' + M('order_received_intro', { name: o.name, event: event }) + '</p>';
    body += '<p style="background:#e6f4ec;color:#17734a;padding:10px 12px;border-radius:8px;"><b>' + M('order_received_next') + '</b></p>';
    if (isTest_(o)) body += '<p style="background:#fff3c4;padding:10px 12px;border-radius:8px;"><b>' + M('order_received_test') + '</b></p>';
    body += mailTable_([
      [M('tbl_code'), o.code],
      [M('tbl_student'), o.student],
      [M('tbl_tickets'), M('tickets_summary', { n: tickets.length, veg: tickets.filter(function (t) { return t.food === FOOD_.VEG; }).length }), true],
      [M('tbl_total'), amount]
    ]);
    if (o.method === METHOD_.PAYPAL) {
      if (s.paypal_mode === 'paypalme' && !isPlaceholder_(s.paypalme_name)) {
        var link = paypalMeLink_(s, o);
        body += '<p>' + M('order_received_paypalme', { amount: amount, due: due, code: referenceOf_(o) }) + '</p>' + mailButton_(link, 'PayPal: ' + amount);
      } else {
        body += '<p>' + M('order_received_paypalapi', { due: due }) + '</p>';
      }
    } else {
      var bank = bankInfo_(s, o);
      if (bank.missing) {
        body += '<p>' + M('order_received_bank_missing') + '</p>';
      } else {
        body += '<p>' + M('order_received_bank', { amount: amount, due: due }) + '</p>';
        var rows = [[M('tbl_holder'), bank.holder], [M('tbl_iban'), bank.iban]];
        if (bank.bic) rows.push([M('tbl_bic'), bank.bic]);
        rows.push([M('tbl_amount'), money_(o.amount, lang)], [M('tbl_ref'), '<b style="font-size:16px;letter-spacing:1px;">' + esc_(referenceOf_(o)) + '</b>', true]);
        body += mailTable_(rows);
        if (typeof giroCodePng_ === 'function') {
          images.giro = giroCodePng_(s, o);
          body += '<p style="margin-bottom:4px;">' + M('giro_hint') + '</p><img src="cid:giro" width="180" height="180" alt="GiroCode" style="display:block;">';
        }
      }
    }
    body += '<p>' + M('order_received_after') + '</p>' + mailButton_(orderUrl_(o.code, o.key, lang), M('orderLinkBtn'));
  } else if (type === 'test') {
    subject = 'Testmail – ' + event;
    title = 'Testmail';
    body = '<p>' + esc_(data.text || 'Der E-Mail-Versand funktioniert.') + '</p>';
  } else if (typeof renderMailMore_ === 'function') {
    var r = renderMailMore_(type, o, lang, data, s);
    subject = r.subject; title = r.title; body = r.body;
    for (var k in (r.images || {})) images[k] = r.images[k];
    if (r.attachments) return { subject: subject, html: mailLayout_(lang, title, body, s), inlineImages: images, attachments: r.attachments };
  } else {
    throw new Error('Unbekannter Mail-Typ: ' + type);
  }
  return { subject: subject, html: mailLayout_(lang, title, body, s), inlineImages: images };
}

/** Einfache Textversion für Mailprogramme ohne HTML. */
function htmlToText_(html) {
  return String(html)
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '$2: $1')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|tr|h1|div)>/gi, '\n').replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
