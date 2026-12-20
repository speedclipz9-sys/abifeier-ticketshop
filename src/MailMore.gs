/** Weitere E-Mails: Zahlung erhalten (mit Tickets) und Storno. Texte stehen in Texts.gs. */

function renderMailMore_(type, o, lang, data, s) {
  var M = function (k, vars) { return t_(lang, 'mail', k, vars); };
  var event = lang === 'en' ? s.event_name_en : s.event_name_de;
  if (!o && typeof MAIL_NO_ORDER_ !== 'undefined' && MAIL_NO_ORDER_.indexOf(type) >= 0) return renderMailMore2_(type, o, lang, data, s);
  if (!o) throw new Error('Bestellung nicht gefunden für Mail ' + type);
  var testNote = isTest_(o) ? '<p style="background:#fff3c4;padding:10px 12px;border-radius:8px;"><b>' + M('order_received_test') + '</b></p>' : '';

  if (type === 'paid') {
    var tickets = ticketsOf_(o.code);
    var images = {};
    var cards = tickets.map(function (t, i) {
      var cid = 'qr' + (i + 1);
      images[cid] = qrPng_(checkinUrl_(t.id), 'M', 6, 4, 'ticket-' + (i + 1) + '.png');
      return '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border:1.5px solid #e8dfd3;border-radius:12px;margin:0 0 12px 0;">' +
        '<tr><td style="padding:14px 16px;vertical-align:middle;">' +
        '<div style="font-size:11px;color:#6b6470;text-transform:uppercase;letter-spacing:2px;">Ticket ' + (i + 1) + '/' + tickets.length + '</div>' +
        '<div style="font-size:19px;font-weight:bold;margin:4px 0;">' + esc_(t.guest) + '</div>' +
        '<div style="font-size:13px;color:#6b6470;">' + esc_(longDate_(s.event_start, lang)) + ', ' + esc_(time_(s.event_start, lang)) + '<br>' + esc_(s.venue_name) + '</div>' +
        '</td><td style="padding:10px;width:150px;text-align:right;"><img src="cid:' + cid + '" width="140" height="140" alt="QR"></td></tr></table>';
    }).join('');
    var body = '<p>' + M(data.resend ? 'paid_resend' : 'paid_intro', { name: o.name, event: event, amount: money_(o.amount, lang) }) + '</p>' + testNote +
      cards +
      '<p>' + M('paid_entry') + '</p>' +
      mailButton_(orderUrl_(o.code, o.key, lang), M('ticketsBtn'));
    var att = null;
    var pdf = ticketsPdf_(o, tickets, lang);
    if (pdf) { att = [pdf]; body += '<p style="font-size:13px;color:#6b6470;">' + M('paid_pdf') + '</p>'; }
    body += '<p style="font-size:13px;color:#6b6470;">' + M('paid_change') + '</p>';
    return {
      subject: M('paid_subject', { code: o.code, event: event }), title: M(data.resend ? 'paid_title_resend' : 'paid_title'),
      body: body, images: images, attachments: att
    };
  }

  if (type === 'cancelled') {
    var b = '<p>' + M('cancelled_text', { name: o.name, code: o.code, event: event }) + '</p>' + testNote +
      '<p>' + (data.refund ? M('cancelled_refund', { amount: money_(o.amount, lang) }) : M('cancelled_nopay')) + '</p>';
    return { subject: M('cancelled_subject', { code: o.code, event: event }), title: M('cancelled_title'), body: b };
  }

  if (typeof renderMailMore2_ === 'function') return renderMailMore2_(type, o, lang, data, s);
  throw new Error('Unbekannter Mail-Typ: ' + type);
}
