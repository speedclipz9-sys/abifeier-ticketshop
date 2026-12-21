/** Bestellungen: Verfügbarkeit, Prüfung, Speichern, Anzeige. */

function isTest_(o) { return parseBool_(o.test); }
function isActive_(o) { return o.status === STATUS_.OPEN || o.status === STATUS_.PAID; }

/**
 * Belegte Tickets im aktuellen Modus (Test oder echt). Reservierungen aus der
 * Warteliste zählen als belegt – außer für die eingeladene Person selbst
 * (invite = ihr Einladungscode): Für sie ist mineAvailable um ihre Plätze höher.
 */
function availability_(s, orders, invite) {
  s = s || getSettings_();
  orders = orders || table_(SHEET_.ORDERS).readAll();
  var test = !!s.test_mode;
  var paid = 0, open = 0;
  orders.forEach(function (o) {
    if (isTest_(o) !== test) return;
    var q = Number(o.qty) || 0;
    if (o.status === STATUS_.PAID) paid += q;
    else if (o.status === STATUS_.OPEN) open += q;
  });
  var wl = waitlistRows_();
  var reserved = 0;
  activeInvites_(s, wl).forEach(function (w) { reserved += Number(w.qty) || 0; });
  var mine = invite ? findInvite_(s, invite, wl) : null;
  var available = Math.max(0, s.quota - paid - open - reserved);
  var out = { quota: s.quota, paid: paid, open: open, reserved: reserved, taken: paid + open, available: available };
  if (mine) { out.invite = mine; out.mineQty = Number(mine.qty) || 0; out.mineAvailable = Math.max(0, s.quota - paid - open - reserved + out.mineQty); }
  return out;
}

function studentList_() {
  var sh = ss_().getSheetByName(SHEET_.STUDENTS);
  if (!sh) return [];
  return table_(SHEET_.STUDENTS).readAll().map(function (r) { return String(r.name || '').trim(); }).filter(String);
}

/** Findet die Person in der Abiturientenliste. Leere Liste → Eingabe wird übernommen. */
function resolveStudent_(name) {
  var clean = cleanLine_(name, 80);
  if (!clean) throw userError_('student_required', 'student');
  var list = studentList_();
  if (!list.length) return clean;
  var n = normName_(clean);
  for (var i = 0; i < list.length; i++) if (normName_(list[i]) === n) return list[i];
  // Nachsicht: Fehlen Namensteile (z. B. „Jasper Simson“ statt „Jasper von Simson“), aber passt
  // genau eine Person mit allen getippten Teilen, wird sie genommen. Mindestens zwei Teile nötig.
  var qt = n.split(' ').filter(String);
  if (qt.length >= 2) {
    var hits = list.filter(function (x) {
      var xt = normName_(x).split(' ');
      return qt.every(function (t) { return xt.indexOf(t) >= 0; });
    });
    if (hits.length === 1) return hits[0];
  }
  throw userError_('student_unknown', 'student');
}

/** Wie normName_, aber Umlaute ohne „e“ (ü → u), damit „Russ“ auch „Rüßmann“ findet. */
function looseName_(s) {
  return normName_(String(s || '').replace(/[äÄ]/g, 'a').replace(/[öÖ]/g, 'o').replace(/[üÜ]/g, 'u'));
}

/** Vorschläge für das Suchfeld: jeder getippte Teil muss ein Namensteil anfangen. Höchstens 8 Treffer. */
var STUDENT_SUGGEST_MAX_ = 8;
function suggestStudents_(q) {
  q = cleanLine_(q, 80);
  var qt = normName_(q).split(' ').filter(String);
  if (qt.join('').length < 2) return { names: [], more: false };
  var ql = looseName_(q).split(' ').filter(String);
  function starts(qs, xs) { return qs.every(function (t) { return xs.some(function (p) { return p.indexOf(t) === 0; }); }); }
  var hits = studentList_().filter(function (x) {
    return starts(qt, normName_(x).split(' ')) || starts(ql, looseName_(x).split(' '));
  }).sort(function (a, b) { return a.localeCompare(b, 'de'); });
  return { names: hits.slice(0, STUDENT_SUGGEST_MAX_), more: hits.length > STUDENT_SUGGEST_MAX_ };
}

function studentTaken_(student, orders, test) {
  var n = normName_(student);
  var sum = 0;
  orders.forEach(function (o) {
    if (isActive_(o) && isTest_(o) === test && normName_(o.student) === n) sum += Number(o.qty) || 0;
  });
  return sum;
}

/** Prüft alle Eingaben auf dem Server. Wirft userError_ mit Feldname. */
function validateOrderInput_(input, s) {
  var v = {};
  v.lang = lang_(input.lang);
  v.student = cleanLine_(input.student, 80);
  if (!v.student) throw userError_('student_required', 'student');

  var qty = Number(input.qty);
  // Ältere Aufrufe schicken noch eine Liste je Ticket – dann zählt nur die Essenswahl daraus.
  var given = Array.isArray(input.tickets) ? input.tickets : null;
  if (!(qty === Math.floor(qty)) || qty < s.min_per_order || qty > s.max_per_order || (given && given.length !== qty)) {
    throw userError_('qty_range', 'qty', { min: s.min_per_order, max: s.max_per_order });
  }
  v.qty = qty;

  v.name = cleanLine_(input.name, 80);
  if (v.name.length < 2) throw userError_('name', 'name');

  // Keine Gästenamen mehr: alle Tickets laufen auf den Namen der bestellenden Person.
  // Essen: nur die Anzahl, wie viele vegetarisch/vegan essen; alle anderen essen alles.
  var veg = given ? given.filter(function (t) { return t && t.food === 'veg'; }).length : Number(input.veg);
  if (!(veg === Math.floor(veg)) || veg < 0 || veg > qty) throw userError_('food', 'veg');
  v.veg = veg;
  v.tickets = [];
  for (var i = 0; i < qty; i++) {
    // Namen je Ticket gibt es im Formular nicht mehr; nur falls ein älterer Aufruf sie mitschickt, werden sie übernommen.
    var g = given && given[i] ? cleanLine_(given[i].guest, 80) : '';
    v.tickets.push({ guest: g || v.name, food: i < veg ? FOOD_.VEG : FOOD_.ALL, allergies: '', consent: '' });
  }
  v.email = cleanLine_(input.email, 254).toLowerCase();
  if (!isEmail_(v.email)) throw userError_('email', 'email');
  if (cleanLine_(input.email2, 254).toLowerCase() !== v.email) throw userError_('email2', 'email2');
  v.phone = cleanLine_(input.phone, 30);
  if (v.phone && !/^[+0-9][0-9 ()\/.-]{4,29}$/.test(v.phone)) throw userError_('phone', 'phone');
  v.billName = '';
  v.billAddress = '';
  v.methodKey = input.method === 'paypal' ? 'paypal' : input.method === 'bank' ? 'bank' : null;
  if (!v.methodKey) throw userError_('method', 'method');
  return v;
}

function placeOrder_(input) {
  input = input || {};
  var s = getSettings_();
  if (input.website) { log_('Spam abgewehrt', '', 'Verstecktes Feld ausgefüllt', 'Gast'); throw userError_('spam'); }
  var st = saleState_(s);
  if (!st.open) throw userError_('shop_' + st.reason);

  var v = validateOrderInput_(input, s);
  if (paymentMethods_(s).indexOf(v.methodKey) < 0) throw userError_('method', 'method');
  var submitId = cleanLine_(input.submitId, 64);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw userError_('busy');
  var result, order;
  try {
    var cache = CacheService.getScriptCache();
    if (submitId) {
      var prev = cache.get('sub:' + submitId);
      if (prev) return JSON.parse(prev);
    }
    var test = !!s.test_mode;
    var orders = table_(SHEET_.ORDERS).readAll();
    var av = availability_(s, orders, input.invite);
    var canHave = av.invite ? av.mineAvailable : av.available;
    if (input.invite && !av.invite) throw userError_('invite_invalid', 'qty');
    if (v.qty > canHave) {
      throw userError_(canHave <= 0 ? 'soldout' : 'not_enough', 'qty', { n: canHave });
    }
    var student = resolveStudent_(v.student);
    var taken = studentTaken_(student, orders, test);
    if (taken + v.qty > s.max_per_student) {
      throw userError_('student_limit', 'qty', { n: Math.max(0, s.max_per_student - taken), max: s.max_per_student });
    }
    var sameEmail = orders.filter(function (o) {
      return isActive_(o) && isTest_(o) === test && String(o.email).toLowerCase() === v.email;
    }).length;
    if (sameEmail >= s.max_orders_per_email) throw userError_('email_limit', 'email');

    var used = {};
    orders.forEach(function (o) { used[String(o.code)] = true; });
    var prefix = String(s.code_prefix || 'ABI').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ABI';
    var code;
    do { code = prefix + '-' + randomString_(5, CODE_ALPHABET_); } while (used[code]);

    var created = now_();
    order = {
      code: code, key: randomString_(24, KEY_ALPHABET_), created: created, lang: v.lang,
      student: student, name: v.name, email: v.email, phone: v.phone,
      billName: v.billName, billAddress: v.billAddress, qty: v.qty,
      amount: Math.round(v.qty * s.price * 100) / 100,
      method: v.methodKey === 'paypal' ? METHOD_.PAYPAL : METHOD_.BANK,
      status: STATUS_.OPEN, due: endOfDayPlus_(created, s.payment_days),
      test: test ? 'ja' : 'nein', note: ''
    };
    table_(SHEET_.ORDERS).append([order]);
    table_(SHEET_.TICKETS).append(v.tickets.map(function (t, i) {
      return {
        id: newTicketId_(), code: code, nr: i + 1, guest: t.guest, food: t.food,
        allergies: t.allergies, consent: t.consent
      };
    }));
    if (av.invite) waitlistMarkOrdered_(av.invite, code);
    SpreadsheetApp.flush();
    result = { ok: true, code: code, key: order.key, url: orderUrl_(code, order.key, v.lang) };
    if (submitId) cache.put('sub:' + submitId, JSON.stringify(result), 900);
  } finally {
    lock.releaseLock();
  }

  log_('Bestellung angelegt', order.code, order.qty + ' Ticket(s), ' + order.method + (order.test === 'ja' ? ', TEST' : ''), 'Gast');
  sendMailSafe_('order_received', order.code);
  return result;
}

function newTicketId_() { return 'T' + randomString_(15, CODE_ALPHABET_); }

function findOrder_(code) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return null;
  var orders = table_(SHEET_.ORDERS).readAll();
  for (var i = 0; i < orders.length; i++) if (String(orders[i].code).toUpperCase() === code) return orders[i];
  return null;
}

function ticketsOf_(code) {
  return table_(SHEET_.TICKETS).readAll()
    .filter(function (t) { return String(t.code) === String(code); })
    .sort(function (a, b) { return Number(a.nr) - Number(b.nr); });
}

/** Bestellung mit Code UND geheimem Schlüssel öffnen. */
function findOrderWithKey_(code, key) {
  var o = findOrder_(code);
  if (!o || !safeEquals_(String(o.key), String(key || ''))) return null;
  return o;
}

function statusKey_(status) {
  return status === STATUS_.PAID ? 'paid' : status === STATUS_.EXPIRED ? 'expired'
    : status === STATUS_.CANCELLED ? 'cancelled' : 'open';
}

/** Daten für die Bestellseite. Tickets mit QR-Code nur, wenn bezahlt. */
function orderView_(o, lang) {
  var s = getSettings_();
  lang = lang || lang_(o.lang);
  var sk = statusKey_(o.status);
  var tickets = ticketsOf_(o.code);
  var view = {
    code: o.code, status: sk, test: isTest_(o), reference: referenceOf_(o),
    veg: tickets.filter(function (t) { return t.food === FOOD_.VEG; }).length,
    created: dateTime_(o.created instanceof Date ? o.created : null, lang),
    due: o.due instanceof Date ? longDate_(o.due, lang) : '',
    qty: Number(o.qty), amount: money_(o.amount, lang), amountNum: Number(o.amount),
    method: o.method === METHOD_.PAYPAL ? 'paypal' : 'bank',
    student: o.student, name: o.name, email: o.email,
    tickets: tickets.map(function (t) {
      return { nr: Number(t.nr), guest: t.guest, food: t.food === FOOD_.VEG ? 'veg' : 'all', allergies: t.allergies || '', checkedIn: t.checkin instanceof Date };
    })
  };
  view.selfService = selfServiceState_(s, o).allowed && !tickets.some(function (t) { return t.checkin instanceof Date; });
  if (sk === 'cancelled' && o.paidAt instanceof Date) view.refund = o.refundedAt instanceof Date ? 'done' : 'pending';
  if (sk === 'open') {
    view.bank = bankInfo_(s, o);
    if (s.paypal_mode === 'paypalme' && !isPlaceholder_(s.paypalme_name)) view.paypalMe = paypalMeLink_(s, o);
    if (paypalApiUsable_(s, o)) view.paypalApi = true;
  }
  if (sk === 'paid' && typeof ticketViews_ === 'function') view.tickets = ticketViews_(o, tickets, lang);
  return view;
}

/**
 * Verwendungszweck: Bestellcode + Name der Abiturientin / des Abiturienten.
 * Nur Zeichen, die jede Bank im SEPA-Verwendungszweck annimmt (Umlaute werden umschrieben).
 */
function referenceOf_(o) {
  var name = String(o.student || '')
    .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  if (name.normalize) name = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  name = name.replace(/[^A-Za-z0-9 .,'+?\/()\-]/g, ' ').replace(/\s+/g, ' ').trim();
  return (String(o.code) + (name ? ' ' + name : '')).slice(0, 140);
}

function bankInfo_(s, o) {
  if (isPlaceholder_(s.bank_iban) || isPlaceholder_(s.bank_holder)) return { missing: true };
  var info = {
    holder: s.bank_holder, iban: formatIban_(s.bank_iban), bic: s.bank_bic || '',
    amount: money_(o.amount, 'de'), amountNum: Number(o.amount), reference: referenceOf_(o)
  };
  if (typeof giroCodeSvg_ === 'function') info.giroSvg = giroCodeSvg_(s, o);
  return info;
}

function paypalMeLink_(s, o) {
  var name = String(s.paypalme_name).replace(/^https?:\/\/(www\.)?paypal\.me\//i, '').replace(/[^A-Za-z0-9._-]/g, '');
  return 'https://paypal.me/' + name + '/' + Number(o.amount).toFixed(2).replace(/\.00$/, '') + 'EUR';
}

/** Öffentliche Infos für die Startseite. */
function publicInfo_(lang, invite) {
  var s = getSettings_();
  var av = availability_(s, null, invite);
  var st = saleState_(s);
  return {
    org: s.org_name,
    event: lang === 'en' ? s.event_name_en : s.event_name_de,
    date: longDate_(s.event_start, lang),
    time: time_(s.event_start, lang) + ' – ' + time_(s.event_end, lang),
    venue: s.venue_name, address: s.venue_address,
    product: lang === 'en' ? s.product_name_en : s.product_name_de,
    productText: lang === 'en' ? s.product_text_en : s.product_text_de,
    price: money_(s.price, lang), priceNum: s.price,
    quota: av.quota, available: av.invite ? av.mineAvailable : av.available,
    invite: av.invite ? { qty: av.mineQty, until: dateTime_(av.invite.inviteUntil, lang), name: av.invite.name } : null,
    inviteInvalid: !!(invite && !av.invite),
    open: st.open, reason: st.reason,
    saleStart: s.sale_start ? dateTime_(s.sale_start, lang) : '',
    minQty: s.min_per_order, maxQty: s.max_per_order, maxPerStudent: s.max_per_student,
    studentList: studentList_().length > 0,
    methods: paymentMethods_(s), paypalMode: s.paypal_mode,
    paymentDays: s.payment_days,
    contactEmail: s.contact_email,
    cancelPolicy: lang === 'en' ? s.cancel_policy_en : s.cancel_policy_de,
    test: !!s.test_mode
  };
}
