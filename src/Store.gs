/**
 * Zugriff auf die Tabellenblätter. Spalten werden über die Überschrift gefunden,
 * das Orga-Team darf also Spalten verschieben oder eigene Spalten anhängen.
 */

function table_(name) {
  var schema = COLS_[name];
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Tabellenblatt fehlt: ' + name + '. Bitte im Menü „Ticketshop → Einrichten / reparieren“ ausführen.');

  function colMap() {
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var header = sh.getRange(1, 1, 1, lastCol).getValues()[0];
    var map = {};
    schema.forEach(function (c) {
      var idx = header.indexOf(c[1]);
      if (idx < 0) throw new Error('Spalte „' + c[1] + '“ fehlt im Blatt „' + name + '“.');
      map[c[0]] = idx;
    });
    return { map: map, width: lastCol };
  }

  return {
    sheet: sh,
    /** Alle Zeilen als Objekte; _row ist die Zeilennummer im Sheet. */
    readAll: function () {
      var cm = colMap();
      var last = sh.getLastRow();
      if (last < 2) return [];
      var vals = sh.getRange(2, 1, last - 1, cm.width).getValues();
      var out = [];
      for (var i = 0; i < vals.length; i++) {
        var row = vals[i];
        var o = { _row: i + 2 };
        var empty = true;
        for (var k in cm.map) {
          var v = row[cm.map[k]];
          if (typeof v === 'string') v = v.trim();
          if (v !== '' && v !== null) empty = false;
          o[k] = v;
        }
        if (!empty) out.push(o);
      }
      return out;
    },
    append: function (objs) {
      if (!objs.length) return;
      var cm = colMap();
      var rows = objs.map(function (o) {
        var r = [];
        for (var i = 0; i < cm.width; i++) r.push('');
        for (var k in cm.map) if (k in o) r[cm.map[k]] = cellValue_(o[k]);
        return r;
      });
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 1, rows.length, cm.width).setValues(rows);
    },
    update: function (rowNum, partial) {
      var cm = colMap();
      for (var k in partial) {
        if (!(k in cm.map)) continue;
        sh.getRange(rowNum, cm.map[k] + 1).setValue(cellValue_(partial[k]));
      }
    },
    deleteRows: function (rowNums) {
      rowNums.slice().sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    }
  };
}

/**
 * Schutz vor Formel-Einschleusung: Jeder Text wird mit einem Apostroph
 * gespeichert. Google Sheets behandelt ihn dann immer als Text (auch "=1+1",
 * "+49 89 …" oder "0049…"), der Apostroph selbst ist unsichtbar.
 */
function cellValue_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date || typeof v === 'number' || typeof v === 'boolean') return v;
  var s = String(v);
  return s === '' ? '' : "'" + s;
}

function log_(action, code, detail, by) {
  try {
    table_(SHEET_.LOG).append([{
      ts: now_(), action: action, code: code || '',
      by: by || currentUser_() || 'System', detail: detail ? String(detail).slice(0, 1000) : ''
    }]);
  } catch (e) {
    console.error('Protokoll fehlgeschlagen: ' + e);
  }
}
