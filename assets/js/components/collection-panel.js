/* Panel samping "Rincian Collection" (Order sendiri / Hasil limpahan / semua) — model sama dengan admin. */
(function (root) {
  'use strict';

  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtDate(iso) {
    if (!iso) return '—';
    var dt = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    return isNaN(dt) ? String(iso) : dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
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

  // opts: { title, subtitle, payments, invoices, asOf, note, onInvoice(id) }
  function open(opts) {
    close();
    var eng = root.FADE_ENGINE;
    var asOf = opts.asOf || root.FADE_TODAY || '2026-11-30';
    var byId = new Map();
    (opts.invoices || []).forEach(function (inv) { byId.set(String(inv.id || inv.invoice_id), inv); });
    var rows = (opts.payments || []).slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    var total = rows.reduce(function (s, p) { return s + Number(p.amount || 0); }, 0);

    var cards = rows.map(function (p) {
      var id = String(p.invoiceId || p.invoice_id || '-');
      var inv = byId.get(id);
      var st = inv ? eng.evaluateInvoiceState(inv, asOf) : null;
      var status = st ? (st.sisa <= 0 ? 'Lunas' : (st.isPartial ? 'Bayar sebagian' : eng.statusLabel(st))) : 'Collection';
      var tone = !st ? 'var(--text-secondary)' : (st.sisa <= 0 ? 'var(--status-success)' : (st.isPartial ? 'var(--status-warning)' : (eng.isDueOrLate(st) ? 'var(--status-danger)' : 'var(--text-secondary)')));
      var store = p.storeName || (inv && (inv.store_name || inv.storeName)) || '-';
      var invDate = p.invoiceDate || (inv && (inv.invoice_date || inv.date)) || '';
      var collector = p.salesName || p.collectorName || '-';
      var owner = p.orderSalesName || (inv && eng.getOrderSalesName(inv)) || '';
      var origin = p.originType === 'own' ? 'Order sendiri · Sales penagih: ' + collector
        : (p.originType === 'handover' ? 'Hasil limpahan · Penagih: ' + collector + (owner ? ' · Pemilik order: ' + owner : '') : 'Belum terpetakan · Penagih: ' + collector);
      return '<button type="button" data-collection-invoice="' + esc(id) + '" class="w-full text-left p-3.5 rounded-lg bg-surface-2 border border-border-subtle hover:border-accent transition-colors flex flex-col gap-1.5 text-xs">' +
        '<span class="flex items-start justify-between gap-3"><span class="min-w-0"><span class="block text-[13px] font-semibold text-text-primary truncate">' + esc(store) + '</span><span class="block text-[11px] text-text-muted">' + esc(id) + '</span></span>' +
        '<span class="shrink-0 text-right"><span class="block font-semibold text-text-primary tabular-nums">Total terbayar ' + rp(p.amount) + '</span><span class="block text-[11px] font-semibold" style="color:' + tone + '">' + esc(status) + '</span></span></span>' +
        '<span class="grid grid-cols-2 gap-2 text-[11px]"><span><span class="block text-text-muted">Tanggal terbit</span><b class="text-text-primary">' + esc(fmtDate(invDate)) + '</b></span>' +
        '<span><span class="block text-text-muted">Tanggal bayar terakhir</span><b class="text-text-primary">' + esc(fmtDate(p.date)) + '</b></span></span>' +
        '<span class="text-[11px] font-semibold text-accent">' + esc(origin) + '</span>' +
        '<span class="text-[11px] font-semibold text-accent">Detail invoice →</span></button>';
    }).join('');

    overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', opts.title || 'Rincian Collection');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:80;display:flex;justify-content:flex-end;background:rgba(0,0,0,.45)';
    overlay.innerHTML =
      '<div class="bg-surface-1 border-l border-border-subtle text-text-primary" style="width:min(640px,100%);height:100%;display:flex;flex-direction:column">' +
        '<div class="flex items-start justify-between gap-3 p-4 border-b border-border-subtle">' +
          '<div class="min-w-0"><h2 class="text-base font-bold">' + esc(opts.title || 'Rincian Collection') + '</h2>' +
          '<p class="text-[11px] text-text-muted">' + esc(opts.subtitle || '') + ' · ' + rows.length + ' invoice · ' + rp(total) + '</p></div>' +
          '<button type="button" data-panel-close class="shrink-0 rounded-md border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:text-text-primary">Tutup</button>' +
        '</div>' +
        '<div class="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">' +
          (opts.note ? '<p class="p-3 rounded-lg border border-border-subtle text-[11px] text-text-muted leading-relaxed">' + esc(opts.note) + '</p>' : '') +
          (cards || '<p class="text-[12px] text-text-muted">Belum ada collection pada periode ini.</p>') +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-panel-close]')) { close(); return; }
      var btn = e.target.closest('[data-collection-invoice]');
      if (btn && typeof opts.onInvoice === 'function') {
        var id = btn.getAttribute('data-collection-invoice');
        if (opts.onInvoice(id, byId.has(id)) !== false) close();
      }
    });
    document.body.appendChild(overlay);
    document.body.classList.add('overflow-hidden');
    document.addEventListener('keydown', onKey);
    var c = overlay.querySelector('[data-panel-close]');
    if (c) c.focus();
  }

  root.FADE_COLLECTION_PANEL = { open: open, close: close };
})(typeof window !== 'undefined' ? window : this);
