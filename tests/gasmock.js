/**
 * Nachgebaute Google-Dienste (SpreadsheetApp, MailApp, LockService, ...) für
 * automatische Tests und den lokalen Vorschau-Server. Lädt alle .gs-Dateien
 * in alphabetischer Reihenfolge (schlechtester Fall der Ladereihenfolge).
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', 'src');

function chainProxy(target) {
  const proxy = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop === 'symbol' || prop === 'then' || prop === 'toJSON') return undefined;
      return function () { return proxy; };
    }
  });
  return proxy;
}

function createEnv(opts) {
  opts = opts || {};
  const state = {
    sheets: [], props: {}, cache: new Map(), mails: [], mailQuota: opts.mailQuota == null ? 100 : opts.mailQuota,
    mailFail: false, triggers: [], ui: null, user: opts.user || '', lockHeld: false, lockBusy: false,
    url: opts.url || 'https://script.google.com/macros/s/TESTDEPLOYMENT/exec', fetches: [], fetchHandler: null,
    formulaWrites: []
  };
  const ctx = vm.createContext({ console });
  const CDate = vm.runInContext('Date', ctx);
  const CArray = vm.runInContext('Array', ctx);
  const toCtxArray = (a) => { const r = new CArray(); a.forEach((x) => r.push(x)); return r; };

  /* ---------------- Datum ---------------- */
  function parts(d, tz) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
    const o = {};
    f.formatToParts(d).forEach((p) => { o[p.type] = p.value; });
    return o;
  }
  const WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  function formatDate(d, tz, pattern) {
    const p = parts(new Date(d.getTime()), tz);
    return pattern.replace(/'[^']*'|yyyy|yy|MM|M|dd|d|HH|H|mm|ss|u/g, (tok) => {
      if (tok[0] === "'") return tok.slice(1, -1);
      switch (tok) {
        case 'yyyy': return p.year; case 'yy': return p.year.slice(2);
        case 'MM': return p.month; case 'M': return String(Number(p.month));
        case 'dd': return p.day; case 'd': return String(Number(p.day));
        case 'HH': return p.hour; case 'H': return String(Number(p.hour));
        case 'mm': return p.minute; case 'ss': return p.second;
        case 'u': return String(WD[p.weekday]);
      }
      return tok;
    });
  }
  function tzOffset(ms, tz) {
    const p = parts(new Date(ms), tz);
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return asUtc - ms;
  }
  function parseDate(str, tz, pattern) {
    if (pattern !== 'dd.MM.yyyy HH:mm') throw new Error('Mock parseDate: Muster nicht unterstützt: ' + pattern);
    const m = String(str).match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/);
    if (!m) throw new Error('Unparseable date: ' + str);
    const guess = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
    let ms = guess - tzOffset(guess, tz);
    ms = guess - tzOffset(ms, tz);
    return new CDate(ms);
  }

  /* ---------------- Blob ---------------- */
  function toSigned(buf) { return toCtxArray(Array.from(buf, (b) => (b > 127 ? b - 256 : b))); }
  function toBuf(bytes) { return Buffer.from(Array.from(bytes, (b) => (b < 0 ? b + 256 : b))); }
  function makeBlob(data, type, name) {
    let buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : toBuf(data || []);
    const blob = {
      _buf: buf, _type: type || 'application/octet-stream', _name: name || null,
      getBytes() { return toSigned(buf); },
      getContentType() { return blob._type; },
      getName() { return blob._name; },
      setName(n) { blob._name = n; return blob; },
      setContentType(t) { blob._type = t; return blob; },
      getDataAsString() { return buf.toString('utf8'); },
      getAs(t) { return makeBlob(toSigned(buf), t, blob._name); },
      copyBlob() { return makeBlob(toSigned(buf), blob._type, blob._name); }
    };
    return blob;
  }

  /* ---------------- Sheets ---------------- */
  function colToNum(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
  function storeValue(v, where) {
    if (typeof v === 'string') {
      if (v.startsWith("'")) return v.slice(1);
      if (/^[=+\-@]/.test(v) && v.length > 1) { state.formulaWrites.push({ where, v }); return '#FORMEL#' + v; }
      if (/^-?\d+([.,]\d+)?$/.test(v.trim())) return Number(v.replace(',', '.'));
    }
    if (v instanceof Date && !(v instanceof CDate)) return new CDate(v.getTime());
    return v === undefined || v === null ? '' : v;
  }
  function makeSheet(name) {
    const sh = {
      _name: name, _data: [], _maxRows: 1000,
      getName() { return name; },
      getLastRow() { for (let r = sh._data.length - 1; r >= 0; r--) if ((sh._data[r] || []).some((v) => v !== '' && v != null)) return r + 1; return 0; },
      getLastColumn() { let m = 0; sh._data.forEach((row) => { for (let c = (row || []).length - 1; c >= 0; c--) if (row[c] !== '' && row[c] != null) { m = Math.max(m, c + 1); break; } }); return m; },
      getMaxRows() { return sh._maxRows; },
      getRange(a, b, c, d) {
        if (typeof a === 'string') {
          let m = a.match(/^([A-Z]+):([A-Z]+)$/);
          if (m) return makeRange(sh, 1, colToNum(m[1]), sh._maxRows, colToNum(m[2]) - colToNum(m[1]) + 1);
          m = a.match(/^([A-Z]+)(\d+)$/);
          if (m) return makeRange(sh, +m[2], colToNum(m[1]), 1, 1);
          throw new Error('Mock: A1 nicht unterstützt: ' + a);
        }
        return makeRange(sh, a, b, c || 1, d || 1);
      },
      getDataRange() { return makeRange(sh, 1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), 1)); },
      appendRow(row) { sh._data.push(row.map((v) => storeValue(v, name))); return sh; },
      deleteRow(r) { sh._data.splice(r - 1, 1); return sh; },
      deleteRows(r, n) { sh._data.splice(r - 1, n); return sh; },
      clear() { sh._data = []; return sh; }
    };
    return chainProxy(sh);
  }
  function makeRange(sh, row, col, nr, nc) {
    const r = {
      getValues() {
        const out = new CArray();
        for (let i = 0; i < nr; i++) {
          const rowArr = new CArray();
          const src = sh._data[row - 1 + i] || [];
          for (let j = 0; j < nc; j++) { const v = src[col - 1 + j]; rowArr.push(v === undefined || v === null ? '' : v); }
          out.push(rowArr);
        }
        return out;
      },
      getValue() { return r.getValues()[0][0]; },
      setValues(vals) {
        if (vals.length !== nr || vals.some((x) => x.length !== nc)) throw new Error('Mock: Bereichsgröße passt nicht (' + nr + 'x' + nc + ')');
        if (sh._name === 'Bestellungen' && state.assertLock && !state.lockHeld) throw new Error('Schreiben in Bestellungen ohne Sperre!');
        for (let i = 0; i < nr; i++) {
          const ri = row - 1 + i;
          while (sh._data.length <= ri) sh._data.push([]);
          for (let j = 0; j < nc; j++) sh._data[ri][col - 1 + j] = storeValue(vals[i][j], sh._name);
        }
        return proxy;
      },
      setValue(v) { const a = []; for (let i = 0; i < nr; i++) { const rr = []; for (let j = 0; j < nc; j++) rr.push(v); a.push(rr); } return r.setValues(a); },
      clearContent() { for (let i = 0; i < nr; i++) { const src = sh._data[row - 1 + i]; if (src) for (let j = 0; j < nc; j++) src[col - 1 + j] = ''; } return proxy; },
      getRow() { return row; }, getColumn() { return col; }, getNumRows() { return nr; }
    };
    const proxy = chainProxy(r);
    return proxy;
  }
  const spreadsheet = chainProxy({
    getSheetByName(n) { return state.sheets.find((s) => s.getName() === n) || null; },
    insertSheet(n) { const s = makeSheet(n); state.sheets.push(s); return s; },
    getSheets() { return toCtxArray(state.sheets); },
    deleteSheet(s) { state.sheets = state.sheets.filter((x) => x !== s); },
    getActiveSheet() { return state.activeSheet || state.sheets[0]; },
    getActiveRange() { return state.activeRange || null; },
    getUrl() { return 'https://docs.google.com/spreadsheets/d/TEST/edit'; },
    getEditors() { return toCtxArray((state.editors || []).map((e) => ({ getEmail() { return e; } }))); },
    setActiveSheet(s) { state.activeSheet = s; return s; }
  });
  state.sheets.push(makeSheet('Tabellenblatt1'));

  const SpreadsheetApp = {
    getActiveSpreadsheet() { return spreadsheet; },
    flush() {},
    getUi() { if (!state.ui) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); return state.ui; },
    newDataValidation() { return chainProxy({}); }
  };

  const LockService = {
    getScriptLock() {
      return {
        tryLock() { if (state.lockBusy || state.lockHeld) return false; state.lockHeld = true; return true; },
        waitLock() { if (state.lockBusy || state.lockHeld) throw new Error('Lock timeout'); state.lockHeld = true; },
        releaseLock() { state.lockHeld = false; },
        hasLock() { return state.lockHeld; }
      };
    }
  };
  const cache = {
    get(k) { const e = state.cache.get(k); if (!e) return null; if (e.exp < Date.now()) { state.cache.delete(k); return null; } return e.v; },
    put(k, v, ttl) { state.cache.set(k, { v: String(v), exp: Date.now() + (ttl || 600) * 1000 }); },
    remove(k) { state.cache.delete(k); }
  };
  const CacheService = { getScriptCache() { return cache; } };
  const props = {
    getProperty(k) { return k in state.props ? state.props[k] : null; },
    setProperty(k, v) { state.props[k] = String(v); return props; },
    deleteProperty(k) { delete state.props[k]; return props; },
    getProperties() { return Object.assign({}, state.props); }
  };
  const PropertiesService = { getScriptProperties() { return props; } };
  const MailApp = {
    getRemainingDailyQuota() { return state.mailQuota; },
    sendEmail(o) {
      if (state.mailFail) throw new Error('Service invoked too many times for one day: email.');
      if (state.mailQuota <= 0) throw new Error('Service invoked too many times for one day: email.');
      state.mailQuota--;
      state.mails.push(o);
    }
  };
  const Session = { getActiveUser() { return { getEmail() { return state.user; } }; }, getEffectiveUser() { return { getEmail() { return 'owner@example.com'; } }; } };
  const ScriptApp = {
    getService() { return { getUrl() { return state.url; } }; },
    getProjectTriggers() { return toCtxArray(state.triggers.map((t) => ({ getHandlerFunction() { return t.fn; } }))); },
    newTrigger(fn) {
      const b = chainProxy({ create() { state.triggers.push({ fn }); return {}; } });
      return b;
    }
  };
  function readSrc(name) {
    for (const ext of ['.html', '']) { const p = path.join(SRC, name + ext); if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8'); }
    throw new Error('Datei nicht gefunden: ' + name);
  }
  function htmlOutput(content) {
    const o = chainProxy({ _content: content, _title: '', getContent() { return o._content; }, setTitle(t) { o._title = t; return o; }, getTitle() { return o._title; }, getBlob() { return makeBlob(o._content, 'text/html'); } });
    return o;
  }
  function evaluateTemplate(src, vars) {
    ctx.__tplVars = vars;
    return src.replace(/<\?(!?=)([\s\S]*?)\?>/g, (m, kind, expr) => {
      const v = vm.runInContext('with (__tplVars) { (' + expr + '); }', ctx);
      const s = v == null ? '' : String(v);
      return kind === '!=' ? s : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    });
  }
  const HtmlService = {
    XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
    createTemplateFromFile(name) {
      const src = readSrc(name);
      const t = { evaluate() { const vars = Object.assign({}, t); delete vars.evaluate; return htmlOutput(evaluateTemplate(src, vars)); } };
      return t;
    },
    createHtmlOutputFromFile(name) { return htmlOutput(readSrc(name)); },
    createHtmlOutput(html) { return htmlOutput(html || ''); }
  };
  const Utilities = {
    getUuid() { return crypto.randomUUID(); },
    formatDate, parseDate,
    sleep() {},
    base64Decode(s) { return toSigned(Buffer.from(String(s), 'base64')); },
    base64Encode(d) { return typeof d === 'string' ? Buffer.from(d, 'utf8').toString('base64') : toBuf(d).toString('base64'); },
    base64EncodeWebSafe(d) { return Utilities.base64Encode(d).replace(/\+/g, '-').replace(/\//g, '_'); },
    newBlob(data, type, name) { return makeBlob(data, type, name); },
    computeDigest(alg, s) { return toSigned(crypto.createHash('sha256').update(typeof s === 'string' ? Buffer.from(s, 'utf8') : toBuf(s)).digest()); },
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF-8' },
    zip() { throw new Error('nicht verfügbar'); }
  };
  const UrlFetchApp = {
    fetch(url, o) {
      state.fetches.push({ url, o });
      if (!state.fetchHandler) throw new Error('Mock: kein fetchHandler');
      const r = state.fetchHandler(url, o || {});
      return { getResponseCode() { return r.code || 200; }, getContentText() { return typeof r.body === 'string' ? r.body : JSON.stringify(r.body); }, getHeaders() { return r.headers || {}; } };
    }
  };

  Object.assign(ctx, { SpreadsheetApp, LockService, CacheService, PropertiesService, MailApp, Session, ScriptApp, HtmlService, Utilities, UrlFetchApp, Logger: { log() {} } });

  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.gs')).sort();
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });

  return {
    ctx, state, CDate,
    /** Wie google.script.run: nur öffentliche Funktionen (ohne "_" am Ende). */
    run(fn, ...args) {
      if (/_$/.test(fn)) throw new Error('Private Funktion: ' + fn);
      if (typeof ctx[fn] !== 'function') throw new Error('Unbekannte Funktion: ' + fn);
      // Werte wie über das Netz: als JSON hin und zurück
      const res = ctx[fn].apply(null, JSON.parse(JSON.stringify(args)));
      return res === undefined ? undefined : JSON.parse(JSON.stringify(res));
    },
    setNow(d) { ctx.NOW_FN_ = d ? () => new CDate(d.getTime()) : null; },
    sheet(name) { return spreadsheet.getSheetByName(name); },
    rows(name) {
      const sh = spreadsheet.getSheetByName(name);
      const data = sh._data;
      const header = data[0] || [];
      return data.slice(1).filter((r) => r.some((v) => v !== '' && v != null)).map((r) => { const o = {}; header.forEach((h, i) => { o[h] = r[i] === undefined ? '' : r[i]; }); return o; });
    },
    setSetting(key, value) { ctx.saveSettings_({ [key]: value }, 'Test'); ctx.clearSettingsCache_(); }
  };
}

module.exports = { createEnv };
