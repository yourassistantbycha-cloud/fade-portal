/* Invoice hasil limpahan (hand over).
   Limpahan = invoice yang PIC saat ini (PIC_Performance / Sales_Saat_Ini) berbeda dengan Sales_KPI_Order.
   - Sudah lunas sebelum hand over (ditagih sales lama): hanya bisa ditinjau, tidak masuk achievement PIC.
   - Belum lunas: tanggung jawab penagihan PIC sekarang, masuk achievement collection PIC (lewat saldo outstanding). */
(function (root) {
  'use strict';

  var E = function () { return root.FADE_ENGINE; };
  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtDate(iso) {
    if (!iso) return '—';
    var dt = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    return isNaN(dt) ? String(iso) : dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // range (opsional): { dari, sampai }. Belum lunas = invoice terbit di rentang; sudah lunas = dibayar lunas di rentang.
  function list(invoices, asOf, range) {
    var eng = E();
    return (invoices || []).filter(function (inv) {
      var date = inv.invoice_date || inv.date || '';
      if (asOf && date > asOf) return false;
      if (eng.isCancelledInvoice && eng.isCancelledInvoice(inv)) return false;
      var pic = eng.getCurrentSalesName(inv), order = eng.getOrderSalesName(inv);
      return pic && order && pic.toLowerCase() !== order.toLowerCase();
    }).filter(function (inv) {
      if (!range) return true;
      var st = eng.evaluateInvoiceState(inv, asOf);
      var ref = st.sisa > 0 ? (inv.invoice_date || inv.date || '') : (inv.last_payment_date || inv.lastPaymentDate || inv.tglBayarTerakhir || inv.invoice_date || inv.date || '');
      ref = String(ref).slice(0, 10);
      return ref >= range.dari && ref <= range.sampai;
    }).map(function (inv) {
      var st = eng.evaluateInvoiceState(inv, asOf);
      var total = Number(inv.invoice_total_idr != null ? inv.invoice_total_idr : (inv.invoiceTotal != null ? inv.invoiceTotal : (inv.revenue || 0)));
      return {
        invoice: inv,
        id: inv.invoice_id || inv.id || '-',
        store: inv.store_name || inv.storeName || '-',
        date: inv.invoice_date || inv.date || '',
        pic: eng.getCurrentSalesName(inv),
        order: eng.getOrderSalesName(inv),
        collector: eng.getPaymentSalesName(inv),
        historical: eng.canonicalSalesName(inv.salesHistoris || inv.sales_historis || ''),
        total: total,
        qty: Number(inv.qty || 0),
        paid: Number(inv.paid_total_idr != null ? inv.paid_total_idr : (inv.paidTotal || 0)),
        lastPay: inv.last_payment_date || inv.lastPaymentDate || inv.tglBayarTerakhir || '',
        sisa: st.sisa,
        state: st,
        open: st.sisa > 0
      };
    }).sort(function (a, b) { return (b.open - a.open) || String(b.date).localeCompare(String(a.date)); });
  }

  function summarize(rows) {
    var s = { count: rows.length, open: 0, openValue: 0, openQty: 0, closed: 0, closedValue: 0, closedQty: 0 };
    rows.forEach(function (r) {
      if (r.open) { s.open++; s.openValue += r.sisa; s.openQty += r.qty; } else { s.closed++; s.closedValue += r.paid; s.closedQty += r.qty; }
    });
    return s;
  }

  var overlay = null;
  function close() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.body.classList.remove('overflow-hidden');
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function card(r, onInvoice) {
    var tone = (!r.open ? 'var(--status-success)' : (r.state.isPartial ? 'var(--status-warning)' : (E().isDueOrLate(r.state) ? 'var(--status-danger)' : 'var(--text-secondary)')));
    var chip = r.open
      ? (r.state.isPartial ? 'Bayar sebagian' : (E().statusLabel(r.state) || 'Belum bayar'))
      : 'Lunas';
    return '<button type="button" data-handover-invoice="' + esc(r.id) + '" class="w-full text-left p-3 rounded-lg bg-surface-2 border border-border-subtle hover:border-accent transition-colors flex flex-col gap-1.5">' +
      '<span class="flex items-start justify-between gap-2"><span class="min-w-0"><span class="block text-[13px] font-semibold text-text-primary truncate">' + esc(r.store) + '</span>' +
      '<span class="block text-[11px] text-text-muted">' + esc(r.id) + ' · ' + esc(fmtDate(r.date)) + ' · ' + r.qty.toLocaleString('id-ID') + ' pcs</span></span>' +
      '<span class="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold" style="color:' + tone + ';border-color:color-mix(in srgb,' + tone + ' 35%,transparent);background:color-mix(in srgb,' + tone + ' 10%,transparent)">' + esc(chip) + '</span></span>' +
      '<span class="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">' +
        '<span>Order: <b class="text-text-primary font-semibold">' + esc(r.order) + '</b></span>' +
        '<span>Penagih: <b class="text-text-primary font-semibold">' + esc(r.collector) + '</b></span>' +
        '<span>PIC sekarang: <b class="text-text-primary font-semibold">' + esc(r.pic) + '</b></span>' +
        '<span>Bayar terakhir: <b class="text-text-primary font-semibold">' + esc(fmtDate(r.lastPay)) + '</b></span>' +
      '</span>' +
      '<span class="flex items-baseline justify-between gap-2 text-[11px] border-t border-border-subtle pt-1.5">' +
        '<span class="text-text-muted">Nilai ' + rp(r.total) + ' · terbayar ' + rp(r.paid) + '</span>' +
        (r.open ? '<strong class="tabular-nums" style="color:var(--status-danger)">Sisa ' + rp(r.sisa) + '</strong>' : '<span class="text-text-muted">Tidak masuk achievement</span>') +
      '</span></button>';
  }

  function open(opts) {
    close();
    var rows = list(opts.invoices, opts.asOf, opts.range);
    var s = summarize(rows);
    var openRows = rows.filter(function (r) { return r.open; });
    var closedRows = rows.filter(function (r) { return !r.open; });
    var section = function (title, note, items) {
      return '<section class="flex flex-col gap-2"><div><h3 class="text-[12px] font-bold uppercase tracking-wider text-text-primary">' + esc(title) + ' <span class="text-text-muted font-semibold">(' + items.length + ')</span></h3>' +
        '<p class="text-[11px] text-text-muted leading-snug">' + esc(note) + '</p></div>' +
        (items.length ? items.map(function (r) { return card(r, opts.onInvoice); }).join('') : '<p class="text-[12px] text-text-muted">Tidak ada.</p>') + '</section>';
    };
    overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Invoice hasil limpahan');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:80;display:flex;justify-content:flex-end;background:rgba(0,0,0,.45)';
    overlay.innerHTML =
      '<div class="bg-surface-1 border-l border-border-subtle text-text-primary" style="width:min(560px,100%);height:100%;display:flex;flex-direction:column">' +
        '<div class="flex items-start justify-between gap-3 p-4 border-b border-border-subtle">' +
          '<div class="min-w-0"><h2 class="text-base font-bold">Hasil Limpahan' + (opts.scopeLabel ? ' · ' + esc(opts.scopeLabel) : '') + '</h2>' +
          '<p class="text-[11px] text-text-muted">Invoice yang order-nya dibuat sales lain, PIC sekarang di akun ini · ' + (opts.range ? esc(fmtDate(opts.range.dari)) + ' – ' + esc(fmtDate(opts.range.sampai)) + ' · ' : '') + 'posisi per ' + esc(fmtDate(opts.asOf)) + '</p></div>' +
          '<button type="button" data-handover-close class="shrink-0 rounded-md border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:text-text-primary">Tutup</button>' +
        '</div>' +
        '<div class="grid grid-cols-3 gap-2 p-4 border-b border-border-subtle text-[11px]">' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Total limpahan</p><p class="mt-1 text-sm font-bold tabular-nums">' + s.count + ' invoice</p><p class="text-text-muted tabular-nums">' + (s.openQty + s.closedQty).toLocaleString('id-ID') + ' pcs</p></div>' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Belum lunas · achievement</p><p class="mt-1 text-sm font-bold tabular-nums" style="color:var(--status-danger)">' + s.open + ' · ' + rp(s.openValue) + '</p><p class="text-text-muted tabular-nums">' + s.openQty.toLocaleString('id-ID') + ' pcs</p></div>' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Sudah lunas · ditinjau</p><p class="mt-1 text-sm font-bold tabular-nums">' + s.closed + ' · ' + rp(s.closedValue) + '</p><p class="text-text-muted tabular-nums">' + s.closedQty.toLocaleString('id-ID') + ' pcs</p></div>' +
        '</div>' +
        '<div class="flex-1 overflow-y-auto p-4 flex flex-col gap-5">' +
          section('Belum lunas · masuk achievement PIC', 'Penagihan dilimpahkan ke PIC sekarang. Sisa tagihan ini dihitung di target & achievement Collection PIC.', openRows) +
          section('Sudah lunas · hanya ditinjau', 'Sudah dibayar dan ditagih sales sebelumnya, jadi tidak dihitung ke achievement PIC sekarang.', closedRows) +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-handover-close]')) { close(); return; }
      var btn = e.target.closest('[data-handover-invoice]');
      if (btn && typeof opts.onInvoice === 'function') {
        var id = btn.getAttribute('data-handover-invoice');
        close();
        opts.onInvoice(id);
      }
    });
    document.body.appendChild(overlay);
    document.body.classList.add('overflow-hidden');
    document.addEventListener('keydown', onKey);
    var closeBtn = overlay.querySelector('[data-handover-close]');
    if (closeBtn) closeBtn.focus();
  }

  root.FADE_HANDOVER = { list: list, summarize: summarize, open: open, close: close };
})(typeof window !== 'undefined' ? window : this);
