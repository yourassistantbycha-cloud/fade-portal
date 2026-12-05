/* Pratinjau perubahan sebelum upload master disimpan:
   - invoice yang kedouble di file (ID sama),
   - invoice baru vs invoice yang nilainya berubah vs sama,
   - target sales yang angkanya berubah.
   Admin harus menekan "Ya, simpan perubahan" sebelum data ditulis ke database. */
(function (root) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = obj ? obj[keys[i]] : undefined;
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return null;
  }
  var FIELDS = [
    { label: 'Tanggal invoice', keys: ['date', 'invoice_date'], type: 'date' },
    { label: 'Toko', keys: ['storeName', 'store_name'], type: 'text' },
    { label: 'PIC sekarang', keys: ['salesSaatIni', 'sales_saat_ini'], type: 'name' },
    { label: 'Sales order', keys: ['salesKpiOrder', 'sales_kpi_order'], type: 'name' },
    { label: 'Sales pembayaran', keys: ['salesKpiPembayaran', 'sales_kpi_pembayaran'], type: 'name' },
    { label: 'QTY', keys: ['qty'], type: 'num' },
    { label: 'Nilai invoice', keys: ['invoiceTotal', 'invoice_total_idr'], type: 'rp' },
    { label: 'Terbayar', keys: ['paidTotal', 'paid_total_idr'], type: 'rp' },
    { label: 'Jatuh tempo', keys: ['dueDate', 'due_date'], type: 'date' },
    { label: 'Tgl bayar terakhir', keys: ['lastPaymentDate', 'last_payment_date'], type: 'date' },
    { label: 'Keterangan', keys: ['keterangan'], type: 'text' }
  ];
  function payStatus(inv) {
    if (/^(batal|dibatalkan|cancel)/i.test(String(inv.statusBayarRaw || inv.status || '').trim()) || inv.cancelled === true) return 'Batal';
    var total = Number(pick(inv, ['invoiceTotal', 'invoice_total_idr']) || 0);
    var paid = Number(pick(inv, ['paidTotal', 'paid_total_idr']) || 0);
    var settl = Number(pick(inv, ['otherSettlement', 'other_settlement_idr']) || 0);
    if (total > 0 && paid + settl >= total) return 'Lunas';
    if (paid > 0) return 'Bayar sebagian';
    return 'Belum bayar';
  }

  function norm(v, type) {
    if (v == null) return '';
    if (type === 'num' || type === 'rp') { var n = Number(v); return isNaN(n) ? String(v).trim() : String(Math.round(n * 100) / 100); }
    if (type === 'date') return String(v).slice(0, 10);
    if (type === 'name') return String(v).trim().toLowerCase();
    return String(v).trim();
  }
  function show(v, type) {
    if (v == null || v === '') return '(kosong)';
    if (type === 'rp') return 'Rp ' + Math.round(Number(v) || 0).toLocaleString('id-ID');
    if (type === 'num') return Number(v).toLocaleString('id-ID');
    if (type === 'date') return String(v).slice(0, 10);
    return String(v);
  }

  function compare(opts) {
    var oldById = new Map();
    (opts.oldInvoices || []).forEach(function (inv) { oldById.set(String(inv.id || inv.invoice_id || '').trim(), inv); });

    // Duplikat di file: simpan baris terakhir, catat apakah isinya sama atau berbeda.
    var seen = new Map(), dupes = [];
    (opts.newInvoices || []).forEach(function (inv) {
      var id = String(inv.id || inv.invoice_id || '').trim();
      if (seen.has(id)) {
        var prev = seen.get(id);
        var differs = FIELDS.some(function (f) { return norm(pick(prev, f.keys), f.type) !== norm(pick(inv, f.keys), f.type); });
        dupes.push({ id: id, identical: !differs });
      }
      seen.set(id, inv);
    });
    var deduped = Array.from(seen.values());

    var added = [], changed = [], same = 0;
    deduped.forEach(function (inv) {
      var id = String(inv.id || inv.invoice_id || '').trim();
      var old = oldById.get(id);
      if (!old) { added.push({ id: id, store: pick(inv, ['storeName', 'store_name']), date: pick(inv, ['date', 'invoice_date']) }); return; }
      var diffs = [];
      FIELDS.forEach(function (f) {
        var a = pick(old, f.keys), b = pick(inv, f.keys);
        if (norm(a, f.type) !== norm(b, f.type)) diffs.push({ label: f.label, from: show(a, f.type), to: show(b, f.type) });
      });
      var stOld = payStatus(old), stNew = payStatus(inv);
      if (stOld !== stNew) diffs.unshift({ label: 'Status tagihan', from: stOld, to: stNew, status: true });
      if (diffs.length) changed.push({ id: id, store: pick(inv, ['storeName', 'store_name']) || pick(old, ['storeName', 'store_name']), diffs: diffs });
      else same++;
    });

    var targetChanges = [], targetNew = 0;
    var oldTargets = opts.oldTargets || {};
    (opts.newTargets || []).forEach(function (t) {
      if (!t || !t.key) return;
      var hasOld = Object.prototype.hasOwnProperty.call(oldTargets, t.key);
      var oldVal = hasOld ? oldTargets[t.key] : undefined;
      var oldNum = oldVal && typeof oldVal === 'object' ? (oldVal.target != null ? oldVal.target : oldVal.value) : oldVal;
      if (!hasOld) { targetNew++; return; }
      if (norm(oldNum, 'num') !== norm(t.target, 'num')) {
        targetChanges.push({ name: t.salesName || t.salesId, period: t.period, from: show(oldNum, 'num'), to: show(t.target, 'num') });
      }
    });

    var newMonths = Array.from(new Set(added.map(function (a) { return String(a.date || '').slice(0, 7); }).filter(Boolean))).sort();
    return {
      dedupedInvoices: deduped,
      duplicates: dupes,
      added: added,
      newMonths: newMonths,
      changed: changed,
      unchanged: same,
      targetChanges: targetChanges,
      targetNew: targetNew,
      newlyPaid: changed.filter(function (c) { return c.diffs.some(function (d) { return d.status && d.to === 'Lunas'; }); }).length
    };
  }

  function confirmDialog(diff) {
    return new Promise(function (resolve) {
      var dupDiff = diff.duplicates.filter(function (d) { return !d.identical; });
      var nothingChanges = !diff.added.length && !diff.changed.length && !diff.targetChanges.length && !diff.targetNew;
      var changedList = diff.changed.slice(0, 30).map(function (c) {
        var hasStatus = c.diffs.some(function (d) { return d.status; });
        return '<li class="rounded-md bg-surface-2 border p-2" style="border-color:' + (hasStatus ? 'var(--status-success)' : 'color-mix(in srgb,var(--status-warning) 45%,transparent)') + ';background:color-mix(in srgb,var(--status-warning) 6%,transparent)"><b class="text-text-primary">' + esc(c.id) + '</b> <span class="text-text-muted">· ' + esc(c.store || '-') + '</span>' +
          '<ul class="mt-1 text-text-secondary">' + c.diffs.map(function (d) { return '<li' + (d.status ? ' class="font-semibold" style="color:var(--text-primary)"' : '') + '>' + (d.status ? '★ ' : '') + esc(d.label) + ': <span style="color:var(--status-danger)">' + esc(d.from) + '</span> → <b style="color:var(--status-success)">' + esc(d.to) + '</b></li>'; }).join('') + '</ul></li>';
      }).join('') + (diff.changed.length > 30 ? '<li class="text-text-muted">…dan ' + (diff.changed.length - 30) + ' invoice lain</li>' : '');
      var targetList = diff.targetChanges.slice(0, 30).map(function (t) {
        return '<li>' + esc(t.name) + ' · ' + esc(t.period) + ': <span style="color:var(--status-danger)">' + esc(t.from) + '</span> → <b style="color:var(--status-success)">' + esc(t.to) + '</b> pcs</li>';
      }).join('');
      var box = function (label, value, tone) {
        return '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">' + label + '</p><p class="mt-1 text-sm font-bold tabular-nums"' + (tone ? ' style="color:' + tone + '"' : '') + '>' + value + '</p></div>';
      };
      var overlay = document.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Konfirmasi perubahan data upload');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55)';
      overlay.innerHTML =
        '<div class="bg-surface-1 border border-border-subtle rounded-xl text-text-primary text-xs" style="width:min(640px,100%);max-height:90vh;display:flex;flex-direction:column">' +
          '<div class="p-4 border-b border-border-subtle"><h2 class="text-base font-bold">Yakin data diubah?</h2>' +
          '<p class="mt-1 text-text-muted">Cek ringkasan perubahan di bawah sebelum disimpan. Data lama yang tidak ada di file tetap disimpan; data bulan baru ditambahkan ke data sekarang.</p></div>' +
          '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 p-4 border-b border-border-subtle">' +
            box('Invoice baru', diff.added.length + (diff.newMonths.length ? ' <span class="text-[10px] font-medium text-text-muted">(' + diff.newMonths.join(', ') + ')</span>' : ''), 'var(--status-success)') +
            box('Invoice berubah', diff.changed.length, diff.changed.length ? 'var(--status-warning)' : '') +
            box('Invoice sama', diff.unchanged, '') +
            box('Target berubah', diff.targetChanges.length + (diff.targetNew ? ' <span class="text-[10px] font-medium text-text-muted">(+' + diff.targetNew + ' baru)</span>' : ''), diff.targetChanges.length ? 'var(--status-warning)' : '') +
          '</div>' +
          '<div class="flex-1 overflow-y-auto p-4 flex flex-col gap-4">' +
            (diff.duplicates.length ? '<section><h3 class="font-bold" style="color:var(--status-danger)">Data kedouble di file (' + diff.duplicates.length + ')</h3>' +
              '<p class="text-text-muted">Invoice ID yang sama muncul lebih dari sekali. Yang dipakai baris terakhir di file.' + (dupDiff.length ? ' ' + dupDiff.length + ' di antaranya isinya berbeda — cek dulu di Excel.' : ' Semua isinya sama persis.') + '</p>' +
              '<p class="mt-1 text-text-secondary">' + diff.duplicates.slice(0, 40).map(function (d) { return esc(d.id) + (d.identical ? '' : ' (beda isi)'); }).join(', ') + '</p></section>' : '<p class="text-text-muted">✓ Tidak ada invoice kedouble di file.</p>') +
            (diff.targetChanges.length ? '<section><h3 class="font-bold">Target sales yang berubah</h3><ul class="mt-1 flex flex-col gap-0.5 text-text-secondary">' + targetList + '</ul></section>' : '') +
            (diff.changed.length ? '<section><h3 class="font-bold">Invoice yang nilainya berubah' + (diff.newlyPaid ? ' <span style="color:var(--status-success)">· ' + diff.newlyPaid + ' jadi Lunas</span>' : '') + '</h3><p class="text-text-muted">Perubahan ditandai: merah = nilai lama, hijau = nilai baru, ★ = status tagihan berubah.</p><ul class="mt-1 flex flex-col gap-1.5">' + changedList + '</ul></section>' : '') +
            (nothingChanges ? '<p class="text-text-muted">Tidak ada perubahan dibanding data sekarang.</p>' : '') +
          '</div>' +
          '<div class="flex justify-end gap-2 p-4 border-t border-border-subtle">' +
            '<button type="button" data-upload-cancel class="min-h-10 rounded-lg border border-border-default px-4 text-xs font-semibold text-text-secondary hover:text-text-primary">Batal</button>' +
            '<button type="button" data-upload-ok class="min-h-10 rounded-lg px-4 text-xs font-semibold" style="background:var(--accent,#f97316);color:#fff">Ya, simpan perubahan</button>' +
          '</div>' +
        '</div>';
      function done(ok) {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(ok);
      }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      overlay.addEventListener('click', function (e) {
        if (e.target.closest('[data-upload-ok]')) done(true);
        else if (e.target.closest('[data-upload-cancel]') || e.target === overlay) done(false);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      var ok = overlay.querySelector('[data-upload-ok]');
      if (ok) ok.focus();
    });
  }

  root.FADE_UPLOAD_PREVIEW = { compare: compare, confirm: confirmDialog };
})(typeof window !== 'undefined' ? window : this);
