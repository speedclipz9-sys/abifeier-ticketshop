/**
 * QR-Codes als SVG (für die Webseite) und PNG (für E-Mails und PDF).
 * Erzeugt alles selbst mit der mitgelieferten Bibliothek – kein externer Dienst.
 */

/** Matrix aus true/false. Text wird als UTF-8 kodiert. */
function qrMatrix_(text, ecl) {
  var prev = QRLIB_.stringToBytes;
  QRLIB_.stringToBytes = QRLIB_.stringToBytesFuncs['UTF-8'];
  try {
    var qr = QRLIB_(0, ecl || 'M');
    qr.addData(String(text), 'Byte');
    qr.make();
    var n = qr.getModuleCount();
    var m = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) row.push(qr.isDark(r, c));
      m.push(row);
    }
    return m;
  } finally {
    QRLIB_.stringToBytes = prev;
  }
}

/** SVG-Markup (nur Zahlen und feste Attribute, keine Eingaben). */
function qrSvg_(text, ecl, margin) {
  var m = qrMatrix_(text, ecl);
  var n = m.length;
  margin = margin === undefined ? 4 : margin;
  var size = n + 2 * margin;
  var d = '';
  for (var r = 0; r < n; r++) {
    var c = 0;
    while (c < n) {
      if (!m[r][c]) { c++; continue; }
      var start = c;
      while (c < n && m[r][c]) c++;
      d += 'M' + (start + margin) + ' ' + (r + margin) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z';
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges">' +
    '<rect width="' + size + '" height="' + size + '" fill="#fff"/><path fill="#000" d="' + d + '"/></svg>';
}

/** PNG als Blob (1 Bit Graustufen, unkomprimiertes zlib). */
function qrPng_(text, ecl, scale, margin, name) {
  var m = qrMatrix_(text, ecl);
  scale = scale || 8;
  margin = margin === undefined ? 4 : margin;
  var n = m.length;
  var px = (n + 2 * margin) * scale;
  var rowBytes = Math.ceil(px / 8);
  var raw = [];
  for (var y = 0; y < px; y++) {
    raw.push(0); // Filter: keiner
    var my = Math.floor(y / scale) - margin;
    for (var b = 0; b < rowBytes; b++) {
      var byte = 0;
      for (var bit = 0; bit < 8; bit++) {
        var x = b * 8 + bit;
        var mx = Math.floor(x / scale) - margin;
        var dark = x < px && my >= 0 && my < n && mx >= 0 && mx < n && m[my][mx];
        if (!dark) byte |= (0x80 >> bit); // 1 = weiß
      }
      raw.push(byte);
    }
  }
  var bytes = pngEncode_(px, px, raw);
  return Utilities.newBlob(toSignedBytes_(bytes), 'image/png', name || 'qr.png');
}

function toSignedBytes_(arr) {
  var out = new Array(arr.length);
  for (var i = 0; i < arr.length; i++) out[i] = arr[i] > 127 ? arr[i] - 256 : arr[i];
  return out;
}

var CRC_TABLE_ = null;
function crc32_(bytes, start, end) {
  if (!CRC_TABLE_) {
    CRC_TABLE_ = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE_[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = start; i < end; i++) crc = CRC_TABLE_[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function pngEncode_(w, h, raw) {
  var out = [137, 80, 78, 71, 13, 10, 26, 10];
  function u32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
  function chunk(type, data) {
    var start = out.length + 4;
    Array.prototype.push.apply(out, u32(data.length));
    for (var i = 0; i < 4; i++) out.push(type.charCodeAt(i));
    for (var j = 0; j < data.length; j++) out.push(data[j]);
    Array.prototype.push.apply(out, u32(crc32_(out, start, out.length)));
  }
  chunk('IHDR', u32(w).concat(u32(h), [1, 0, 0, 0, 0])); // 1 Bit, Graustufen
  // zlib mit "stored" Blöcken
  var z = [0x78, 0x01];
  var pos = 0;
  while (pos < raw.length || pos === 0) {
    var len = Math.min(65535, raw.length - pos);
    var last = pos + len >= raw.length ? 1 : 0;
    z.push(last, len & 255, (len >>> 8) & 255, (~len) & 255, ((~len) >>> 8) & 255);
    for (var i = 0; i < len; i++) z.push(raw[pos + i]);
    pos += len;
    if (last) break;
  }
  var a = 1, b = 0;
  for (var k = 0; k < raw.length; k++) { a = (a + raw[k]) % 65521; b = (b + a) % 65521; }
  Array.prototype.push.apply(z, u32(((b << 16) | a) >>> 0));
  chunk('IDAT', z);
  chunk('IEND', []);
  return out;
}

/* ------------------------------- GiroCode ------------------------------- */

/**
 * EPC-QR (GiroCode), Version 002, UTF-8, Fehlerkorrektur M.
 * Zeilen: BCD, 002, 1, SCT, BIC, Name, IBAN, Betrag, Zweck(leer), Referenz(leer), Verwendungszweck
 */
function giroPayload_(s, o) {
  var name = String(s.bank_holder || '').replace(/[\r\n]/g, ' ').trim().slice(0, 70);
  return [
    'BCD', '002', '1', 'SCT',
    String(s.bank_bic || '').replace(/\s/g, '').toUpperCase(),
    name,
    String(s.bank_iban || '').replace(/\s/g, '').toUpperCase(),
    'EUR' + Number(o.amount).toFixed(2),
    '', '',
    referenceOf_(o)
  ].join('\n');
}

function giroCodeSvg_(s, o) {
  if (isPlaceholder_(s.bank_iban) || isPlaceholder_(s.bank_holder)) return '';
  try { return qrSvg_(giroPayload_(s, o), 'M', 4); } catch (e) { return ''; }
}

function giroCodePng_(s, o) {
  return qrPng_(giroPayload_(s, o), 'M', 6, 4, 'girocode.png');
}

/* -------------------------------- Tickets -------------------------------- */

function checkinUrl_(ticketId) {
  return shopUrl_() + '?v=checkin&ticket=' + encodeURIComponent(ticketId);
}

/** Tickets für die Bestellseite (nur bei bezahlten Bestellungen aufgerufen). */
function ticketViews_(o, tickets, lang) {
  var s = getSettings_();
  return tickets.map(function (t) {
    return {
      nr: Number(t.nr), guest: t.guest, food: t.food === FOOD_.VEG ? 'veg' : 'all', allergies: t.allergies || '',
      id: t.id, shortId: String(t.id).slice(-6), qrSvg: qrSvg_(checkinUrl_(t.id), 'M', 2),
      checkedIn: t.checkin instanceof Date
    };
  });
}

/** Tickets als PDF (eine Seite pro Gast). Bei Fehlern null – die Mail geht dann ohne PDF raus. */
function ticketsPdf_(o, tickets, lang) {
  try {
    var s = getSettings_();
    var event = lang === 'en' ? s.event_name_en : s.event_name_de;
    var logo = 'data:image/png;base64,' + LOGO_PNG_B64_;
    var pages = tickets.map(function (t, i) {
      var qr = 'data:image/png;base64,' + Utilities.base64Encode(qrPng_(checkinUrl_(t.id), 'M', 8, 4).getBytes());
      return '<div style="' + (i < tickets.length - 1 ? 'page-break-after:always;' : '') + 'font-family:Arial,Helvetica,sans-serif;color:#1a161b;padding:10px;">' +
        '<table style="width:100%;border-collapse:collapse;border:2px solid #1a161b;">' +
        '<tr><td colspan="2" style="background:#1a161b;color:#fff;padding:18px 20px;border-bottom:5px solid #ee001f;">' +
        '<div style="font-family:Georgia,serif;font-size:30px;">' + esc_(event) + '</div>' +
        '<div style="font-size:14px;color:#ecdcb6;margin-top:4px;">' + esc_(s.org_name) + '</div></td></tr>' +
        '<tr><td style="padding:20px;vertical-align:top;width:55%;">' +
        '<div style="font-size:11px;color:#625b66;text-transform:uppercase;letter-spacing:2px;">' + esc_(t_(lang, 'ui', t.guest === o.name ? 'orderedBy' : 'ticketFor')) + '</div>' +
        '<div style="font-size:26px;font-weight:bold;margin:4px 0 16px;">' + esc_(t.guest) + '</div>' +
        '<div style="font-size:11px;color:#625b66;text-transform:uppercase;letter-spacing:2px;">' + esc_(t_(lang, 'ui', 'when')) + '</div>' +
        '<div style="font-size:16px;margin:2px 0 12px;">' + esc_(longDate_(s.event_start, lang)) + '<br>' + esc_(time_(s.event_start, lang) + ' – ' + time_(s.event_end, lang)) + '</div>' +
        '<div style="font-size:11px;color:#625b66;text-transform:uppercase;letter-spacing:2px;">' + esc_(t_(lang, 'ui', 'where')) + '</div>' +
        '<div style="font-size:16px;margin:2px 0 12px;">' + esc_(s.venue_name) + '<br>' + esc_(s.venue_address) + '</div>' +
        '<div style="font-size:12px;color:#625b66;">' + esc_(t_(lang, 'ui', 'orderCode')) + ': ' + esc_(o.code) + ' · Ticket ' + (i + 1) + '/' + tickets.length + ' · ' + esc_(String(t.id).slice(-6)) + '</div>' +
        '</td><td style="padding:20px;text-align:center;vertical-align:middle;">' +
        '<img src="' + qr + '" width="230" height="230" alt="QR"><div style="font-size:12px;color:#625b66;margin-top:6px;">' + esc_(t_(lang, 'ui', 'showAtEntrance')) + '</div>' +
        '</td></tr>' +
        '<tr><td colspan="2" style="padding:12px 20px;border-top:1px dashed #c9a45c;"><img src="' + logo + '" height="34" alt=""></td></tr>' +
        '</table></div>';
    }).join('');
    var html = '<html><head><meta charset="utf-8"></head><body style="margin:0">' + pages + '</body></html>';
    var pdf = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf');
    pdf.setName((lang === 'en' ? 'Tickets-' : 'Tickets-') + o.code + '.pdf');
    return pdf;
  } catch (e) {
    log_('PDF-Fehler', o.code, String(e), 'System');
    return null;
  }
}
