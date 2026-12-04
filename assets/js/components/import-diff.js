/* Cek sebelum upload master disimpan: data dobel, data baru, data yang berubah (termasuk target sales).
   Bila ada data lama yang berubah, admin diminta konfirmasi "Yakin data diubah?" dulu. */
(function (root) {
  'use strict';

  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(v) {
    if (v == null) return '';
    if (typeof v === 'number') return String(Math.round(v * 100) / 100);
    var s = String(v).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return String(Math.round(Number(s) * 100) / 100);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return s.toLowerCase();
  }
  function monthLabel(ym) {
    var dt = new Date(ym + '-01T00:00:00');
    return isNaN(dt) ? ym : dt.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  }

  var FIELDS = [
    ['invoiceTotal', 'Nilai invoice', 'rp'], ['paidTotal', 'Terbayar', 'rp'], ['qty', 'QTY', 'num'],
    ['dueDate', 'Jatuh tempo', 'date'], ['lastPaymentDate', 'Tgl bayar terakhir', 'date'],
    ['salesSaatIni', 'PIC sekarang', 'text'], ['salesKpiOrder', 'Sales order', 'text'], ['salesKpiPembayaran', 'Sales pembayaran', 'text']
  ];
  function fmt(v, kind) {
    if (v == null || v === '') return '—';
    if (kind === 'rp') return rp(v);
    if (kind === 'num') return Number(v).toLocaleString('id-ID');
    return String(v);
  }

  function compute(existingInvoices, newInvoices, existingTargets, newTargets) {
    var byId = new Map();
    (existingInvoices || []).forEach(function (inv) { byId.set(String(inv.id || inv.invoice_id), inv); });
    var seen = new Map();
    (newInvoices || []).forEach(function (inv) { var id = String(inv.id); seen.set(id, (seen.get(id) || 0) + 1); });
    var duplicates = [];
    seen.forEach(function (n, id) { if (n > 1) duplicates.push({ id: id, count: n }); });

    var added = [], changed = [], unchanged = 0, newMonths = {};
    var existingMonths = {};
    (existingInvoices || []).forEach(function (inv) { existingMonths[String(inv.date || inv.invoice_date || '').slice(0, 7)] = true; });
    var counted = new Set();
    (newInvoices || []).forEach(function (inv) {
      var id = String(inv.id);
      if (counted.has(id)) return;
      counted.add(id);
      var old = byId.get(id);
      var month = String(inv.date || '').slice(0, 7);
      if (!old) {
        added.push(inv);
        if (month && !existingMonths[month]) newMonths[month] = (newMonths[month] || 0) + 1;
        return;
      }
      var diffs = [];
      FIELDS.forEach(function (f) {
        if (inv[f[0]] === undefined) return;
        if (norm(inv[f[0]]) !== norm(old[f[0]])) diffs.push({ label: f[1], before: fmt(old[f[0]], f[2]), after: fmt(inv[f[0]], f[2]) });
      });
      if (diffs.length) changed.push({ id: id, store: inv.storeName || old.storeName || '-', diffs: diffs });
      else unchanged++;
    });

    var targetChanges = [], targetNew = 0;
    (newTargets || []).forEach(function (t) {
      if (!t || !t.targetSet) return;
      var key = t.salesId + '|' + t.period;
      var has = existingTargets && Object.prototype.hasOwnProperty.call(existingTargets, key);
      var before = has ? existingTargets[key] : null;
      if (before == null) { targetNew++; return; }
      if (Number(before) !== Number(t.target)) targetChanges.push({ sales: t.salesName || t.salesId, period: t.period, before: Number(before), after: Number(t.target) });
    });

    return {
      duplicates: duplicates, added: added.length, changed: changed, unchanged: unchanged,
      newMonths: Object.keys(newMonths).sort().map(function (m) { return { month: m, label: monthLabel(m), count: newMonths[m] }; }),
      targetChanges: targetChanges, targetNew: targetNew,
      needsConfirm: changed.length > 0 || targetChanges.length > 0
    };
  }

  function confirm(diff) {
    return new Promise(function (resolve) {
      var box = document.createElement('div');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Konfirmasi perubahan data');
      box.style.cssText = 'position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)';
      var targetRows = diff.targetChanges.slice(0, 30).map(function (t) {
        return '<li class="flex justify-between gap-3 py-1 border-b border-border-subtle"><span>' + esc(t.sales) + ' · ' + esc(monthLabel(t.period)) + '</span><span class="tabular-nums"><span class="text-text-muted line-through">' + t.before.toLocaleString('id-ID') + '</span> → <b style="color:var(--status-warning)">' + t.after.toLocaleString('id-ID') + ' pcs</b></span></li>';
      }).join('');
      var invRows = diff.changed.slice(0, 25).map(function (c) {
        return '<li class="py-1.5 border-b border-border-subtle"><b class="text-text-primary">' + esc(c.id) + '</b> <span class="text-text-muted">· ' + esc(c.store) + '</span>' +
          c.diffs.map(function (d) { return '<div class="flex justify-between gap-3 text-[11px]"><span class="text-text-muted">' + esc(d.label) + '</span><span class="tabular-nums"><span class="text-text-muted line-through">' + esc(d.before) + '</span> → <b style="color:var(--status-warning)">' + esc(d.after) + '</b></span></div>'; }).join('') + '</li>';
      }).join('');
      box.innerHTML =
        '<div class="bg-surface-1 border border-border-subtle rounded-xl text-text-primary shadow-xl" style="width:min(620px,100%);max-height:88vh;display:flex;flex-direction:column">' +
          '<div class="p-4 border-b border-border-subtle"><h2 class="text-base font-bold">Yakin data diubah?</h2>' +
          '<p class="text-[12px] text-text-muted mt-1">Ada data lama yang nilainya berbeda dengan file ini. Periksa dulu sebelum disimpan.</p></div>' +
          '<div class="p-4 overflow-y-auto flex flex-col gap-4 text-[12px]">' +
            '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' +
              tile('Invoice baru', diff.added) + tile('Invoice berubah', diff.changed.length, true) + tile('Tidak berubah', diff.unchanged) + tile('Target berubah', diff.targetChanges.length, true) +
            '</div>' +
            (diff.newMonths.length ? '<p class="text-text-secondary">Bulan baru ditambahkan: <b>' + diff.newMonths.map(function (m) { return esc(m.label) + ' (' + m.count + ' invoice)'; }).join(', ') + '</b>. Data bulan lama tetap ada.</p>' : '') +
            (diff.duplicates.length ? '<p style="color:var(--status-danger)">Ada ' + diff.duplicates.length + ' nomor invoice dobel di file (' + diff.duplicates.slice(0, 5).map(function (d) { return esc(d.id) + ' ×' + d.count; }).join(', ') + (diff.duplicates.length > 5 ? ', …' : '') + '). Hanya baris terakhir yang dipakai, tidak tersimpan dobel.</p>' : '') +
            (targetRows ? '<section><h3 class="text-[11px] font-bold uppercase tracking-wider mb-1">Target sales berubah</h3><ul>' + targetRows + '</ul>' + (diff.targetChanges.length > 30 ? '<p class="text-text-muted mt-1">+' + (diff.targetChanges.length - 30) + ' lainnya</p>' : '') + '</section>' : '') +
            (invRows ? '<section><h3 class="text-[11px] font-bold uppercase tracking-wider mb-1">Invoice berubah</h3><ul>' + invRows + '</ul>' + (diff.changed.length > 25 ? '<p class="text-text-muted mt-1">+' + (diff.changed.length - 25) + ' invoice lainnya</p>' : '') + '</section>' : '') +
          '</div>' +
          '<div class="p-4 border-t border-border-subtle flex justify-end gap-2">' +
            '<button type="button" data-import-cancel class="h-9 px-4 rounded-lg border border-border-default text-text-secondary hover:text-text-primary font-semibold">Batal</button>' +
            '<button type="button" data-import-ok class="h-9 px-4 rounded-lg bg-accent text-white font-semibold hover:opacity-90">Ya, simpan perubahan</button>' +
          '</div></div>';
      function tile(label, value, warn) {
        return '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted text-[11px]">' + label + '</p><p class="mt-1 text-sm font-bold tabular-nums"' + (warn && value ? ' style="color:var(--status-warning)"' : '') + '>' + Number(value).toLocaleString('id-ID') + '</p></div>';
      }
      function done(ok) { box.remove(); document.removeEventListener('keydown', onKey); resolve(ok); }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      box.addEventListener('click', function (e) {
        if (e.target.closest('[data-import-ok]')) done(true);
        else if (e.target.closest('[data-import-cancel]') || e.target === box) done(false);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(box);
      box.querySelector('[data-import-cancel]').focus();
    });
  }

  root.FADE_IMPORT_DIFF = { compute: compute, confirm: confirm };
})(typeof window !== 'undefined' ? window : this);
