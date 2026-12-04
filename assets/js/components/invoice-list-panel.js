/* Panel samping (setengah layar) berisi daftar invoice. Dipakai untuk "Nilai Invoice" di kartu Penjualan. */
(function (root) {
  'use strict';

  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtDate(iso) {
    if (!iso) return '—';
    var dt = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    return isNaN(dt) ? String(iso) : dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function total(inv) {
    return Number(inv.invoice_total_idr != null ? inv.invoice_total_idr : (inv.invoiceTotal != null ? inv.invoiceTotal : (inv.revenue || 0)));
  }

  var overlay = null;
  function onKey(e) { if (e.key === 'Escape') close(); }
  function close() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.body.classList.remove('overflow-hidden');
    document.removeEventListener('keydown', onKey);
  }

  // opts: { title, subtitle, invoices, asOf, onInvoice(id) }
  function open(opts) {
    close();
    var eng = root.FADE_ENGINE;
    var asOf = opts.asOf || root.FADE_TODAY || '2026-11-30';
    var rows = (opts.invoices || []).slice().sort(function (a, b) {
      return String(b.invoice_date || b.date || '').localeCompare(String(a.invoice_date || a.date || ''));
    });
    var sum = 0, qty = 0;
    rows.forEach(function (inv) { sum += total(inv); qty += Number(inv.qty || 0); });

    var cards = rows.map(function (inv) {
      var st = eng.evaluateInvoiceState(inv, asOf);
      var id = inv.invoice_id || inv.id || '-';
      var lunas = st.sisa <= 0;
      var tone = (lunas ? 'var(--status-success)' : (st.isPartial ? 'var(--status-warning)' : (eng.isDueOrLate(st) ? 'var(--status-danger)' : 'var(--text-secondary)')));
      var statusText = lunas ? 'Lunas' : (st.isPartial ? 'Bayar sebagian' : eng.statusLabel(st)) + (st.hariTerlambat ? ' · ' + st.hariTerlambat + ' hari' : '');
      var rincian = inv.rincianProduk || inv.productName || '';
      var pic = eng.getCurrentSalesName(inv), order = eng.getOrderSalesName(inv);
      return '<button type="button" data-invoice-id="' + esc(id) + '" class="w-full text-left p-3 rounded-lg bg-surface-2 border border-border-subtle hover:border-accent transition-colors flex flex-col gap-1">' +
        '<span class="flex items-center justify-between gap-3 font-semibold text-text-primary text-[13px]"><span class="min-w-0 truncate">' + esc(inv.store_name || inv.storeName || '-') + '</span>' +
        '<span class="shrink-0 tabular-nums">' + (opts.metric === 'qty' ? Number(inv.qty || 0).toLocaleString('id-ID') + ' pcs' : rp(total(inv))) + '</span></span>' +
        '<span class="flex items-center justify-between gap-3 text-[11px] text-text-muted"><span>' + esc(id) + ' · ' + esc(fmtDate(inv.invoice_date || inv.date)) + ' · ' + (opts.metric === 'qty' ? rp(total(inv)) : Number(inv.qty || 0).toLocaleString('id-ID') + ' pcs') + '</span>' +
        '<span class="shrink-0 font-semibold" style="color:' + tone + '">' + esc(statusText) + '</span></span>' +
        (order && pic && order.toLowerCase() !== pic.toLowerCase() ? '<span class="text-[10px] text-text-muted">Order: ' + esc(order) + ' · PIC sekarang: ' + esc(pic) + '</span>' : '') +
        (rincian ? '<span class="text-[10px] text-text-muted truncate" title="' + esc(rincian) + '">' + esc(rincian) + '</span>' : '') +
        '<span class="mt-0.5 text-[10px] font-semibold text-accent">Detail invoice →</span></button>';
    }).join('');

    overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', opts.title || 'Rincian invoice');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:80;display:flex;justify-content:flex-end;background:rgba(0,0,0,.45)';
    overlay.innerHTML =
      '<div class="bg-surface-1 border-l border-border-subtle text-text-primary" style="width:min(560px,100%);height:100%;display:flex;flex-direction:column">' +
        '<div class="flex items-start justify-between gap-3 p-4 border-b border-border-subtle">' +
          '<div class="min-w-0"><h2 class="text-base font-bold">' + esc(opts.title || 'Rincian Nilai Invoice') + '</h2>' +
          '<p class="text-[11px] text-text-muted">' + esc(opts.subtitle || '') + '</p></div>' +
          '<button type="button" data-panel-close class="shrink-0 rounded-md border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:text-text-primary">Tutup</button>' +
        '</div>' +
        '<div class="grid grid-cols-3 gap-2 p-4 border-b border-border-subtle text-[11px]">' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Invoice</p><p class="mt-1 text-sm font-bold tabular-nums">' + rows.length.toLocaleString('id-ID') + '</p></div>' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Total QTY</p><p class="mt-1 text-sm font-bold tabular-nums">' + qty.toLocaleString('id-ID') + ' pcs</p>' + (opts.qtyTarget ? '<p class="text-text-muted tabular-nums">target ' + Number(opts.qtyTarget).toLocaleString('id-ID') + ' pcs</p>' : '') + '</div>' +
          '<div class="rounded-lg bg-surface-2 border border-border-subtle p-2.5"><p class="text-text-muted">Nilai invoice</p><p class="mt-1 text-sm font-bold tabular-nums">' + rp(sum) + '</p></div>' +
        '</div>' +
        '<div class="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">' +
          (cards || '<p class="text-[12px] text-text-muted">Tidak ada invoice pada periode ini.</p>') +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-panel-close]')) { close(); return; }
      var btn = e.target.closest('[data-invoice-id]');
      if (btn && typeof opts.onInvoice === 'function') {
        var id = btn.getAttribute('data-invoice-id');
        close();
        opts.onInvoice(id);
      }
    });
    document.body.appendChild(overlay);
    document.body.classList.add('overflow-hidden');
    document.addEventListener('keydown', onKey);
    var c = overlay.querySelector('[data-panel-close]');
    if (c) c.focus();
  }

  root.FADE_INVOICE_PANEL = { open: open, close: close };
})(typeof window !== 'undefined' ? window : this);
