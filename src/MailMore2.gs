/** Mails aus Etappe 6: Erinnerung, Ablauf, Warteliste, Rundmail, Hinweis ans Team. Texte in Texts.gs. */

var MAIL_NO_ORDER_ = ['waitlist_invite', 'broadcast'];

function renderMailMore2_(type, o, lang, data, s) {
  var M = function (k, vars) { return t_(lang, 'mail', k, vars); };
  var event = lang === 'en' ? s.event_name_en : s.event_name_de;
  var testNote = o && isTest_(o) ? '<p style="background:#fff3c4;padding:10px 12px;border-radius:8px;"><b>' + M('order_received_test') + '</b></p>' : '';

  if (type === 'reminder') {
    var amount = money_(o.amount, lang);
    var body = '<p>' + M('reminder_intro', { name: o.name, event: event, code: o.code }) + '</p>' + testNote +
      '<p>' + M('reminder_due', { amount: amount, due: longDate_(o.due, lang) }) + '</p>';
    if (o.method === METHOD_.BANK) {
      var bank = bankInfo_(s, o);
      if (!bank.missing) {
        var rows = [[M('tbl_holder'), bank.holder], [M('tbl_iban'), bank.iban]];
        if (bank.bic) rows.push([M('tbl_bic'), bank.bic]);
        rows.push([M('tbl_amount'), amount], [M('tbl_ref'), '<b style="font-size:16px;letter-spacing:1px;">' + esc_(referenceOf_(o)) + '</b>', true]);
        body += mailTable_(rows);
      }
    }
    body += '<p>' + M('reminder_already') + '</p>' + mailButton_(orderUrl_(o.code, o.key, lang), M('reminder_btn'));
    return { subject: M('reminder_subject', { code: o.code, event: event }), title: M('reminder_title'), body: body };
  }

  if (type === 'expired') {
    var b = '<p>' + M('expired_text', { name: o.name, code: o.code, event: event }) + '</p>' + testNote + '<p>' + M('expired_after') + '</p>' +
      mailButton_(shopUrl_() + (lang === 'en' ? '?lang=en' : ''), M('expired_btn'));
    return { subject: M('expired_subject', { code: o.code, event: event }), title: M('expired_title'), body: b };
  }

  if (type === 'waitlist_invite') {
    var w = '<p>' + M('wl_intro', { name: data.name, event: event }) + '</p>' +
      '<p>' + M('wl_reserved', { qty: data.qty, until: data.until }) + '</p>' +
      mailButton_(data.url, M('wl_btn')) + '<p style="font-size:13px;color:#6b6470;">' + M('wl_personal') + '</p>';
    return { subject: M('wl_subject', { event: event }), title: M('wl_title'), body: w };
  }

  if (type === 'broadcast') {
    var subj = lang === 'en' && data.subjectEn ? data.subjectEn : data.subjectDe;
    var text = lang === 'en' && data.textEn ? data.textEn : data.textDe;
    var vars = o ? { name: o.name, code: o.code } : { name: 'Erika Mustermann', code: (s.code_prefix || 'ABI') + '-BEISP' };
    var html = String(text).split(/\n{2,}/).map(function (para) {
      return '<p>' + fmt_(esc_(para).replace(/\n/g, '<br>').replace(/\{(name|code)\}/g, '{!$1}'), { name: esc_(vars.name), code: esc_(vars.code) }) + '</p>';
    }).join('');
    if (o) html += mailButton_(orderUrl_(o.code, o.key, lang), M(o.status === STATUS_.PAID ? 'ticketsBtn' : 'orderLinkBtn'));
    else if (data.sample) html += mailButton_(shopUrl_() || '#', M('orderLinkBtn'));
    return { subject: subj.replace(/\{code\}/g, vars.code), title: subj.replace(/\{code\}/g, vars.code), body: html };
  }

  if (type === 'team_refund') {
    var t = '<p>Die Bestellung <b>' + esc_(o.code) + '</b> (' + esc_(o.name) + ', ' + esc_(o.email) + ') wurde vom Gast selbst storniert.</p>' +
      '<p><b>Bitte ' + esc_(money_(o.amount, 'de')) + ' per ' + esc_(o.method) + ' zurückzahlen</b>' +
      (o.ppCaptureId ? ' (PayPal-Transaktion ' + esc_(o.ppCaptureId) + ')' : '') +
      ' und danach auf der Manager-Seite „Als erstattet markieren“ klicken. Das Tool überweist selbst nichts.</p>' + testNote;
    return { subject: 'Erstattung nötig: ' + o.code + ' (' + money_(o.amount, 'de') + ')', title: 'Erstattung nötig', body: t };
  }

  throw new Error('Unbekannter Mail-Typ: ' + type);
}
