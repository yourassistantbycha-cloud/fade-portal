/* Kartu ringkasan Consignment. Nilai terbayar dihitung dari Qty_Terbayar x harga satuan:
   harga dari Subtotal_Sisa/Qty_Sisa bila masih ada sisa, selain itu harga SKU di invoice
   toko yang sama (Invoice_Detail), lalu harga SKU rata-rata seluruh invoice. */
(function (root) {
  'use strict';

  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function priceMaps(invoices) {
    var byStoreSku = {}, bySku = {};
    (invoices || []).forEach(function (inv) {
      var store = String(inv.storeId || inv.store_id || inv.clientId || '').trim();
      (inv.productItems || []).forEach(function (item) {
        var price = Number(item.unitPrice || item.unit_price || item.harga || 0);
        var sku = String(item.sku || '').trim();
        if (!sku || !(price > 0)) return;
        (byStoreSku[store + '|' + sku] = byStoreSku[store + '|' + sku] || []).push(price);
        (bySku[sku] = bySku[sku] || []).push(price);
      });
    });
    var avg = function (a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; };
    return {
      get: function (store, sku) {
        var a = byStoreSku[store + '|' + sku] || bySku[sku];
        return a && a.length ? avg(a) : null;
      }
    };
  }

  function itemPaidValue(row, prices) {
    var qtyPaid = Number(row.qtyPaid || 0);
    if (!(qtyPaid > 0)) return 0;
    var qtyRem = Number(row.qtyRemaining || 0), remVal = Number(row.remainingValue || 0);
    var unit = qtyRem > 0 && remVal > 0 ? remVal / qtyRem : prices.get(String(row.clientId || '').trim(), String(row.sku || '').trim());
    return unit ? qtyPaid * unit : 0;
  }

  function render(groups, invoices, allGroups) {
    var prices = priceMaps(invoices);
    var lunas = 0, sebagian = 0, belum = 0, nLunas = 0, nSebagian = 0, qtyTitip = 0, qtyBayar = 0;
    groups.forEach(function (g) {
      var paid = g.hasValuePaid ? Number(g.valuePaid || 0) : g.items.reduce(function (s, row) { return s + itemPaidValue(row, prices); }, 0);
      g.computedValuePaid = paid;
      qtyTitip += Number(g.qtyConsigned || 0);
      qtyBayar += Number(g.qtyPaid || 0);
      belum += Number(g.valueRemaining || 0);
    });
    (allGroups || groups).forEach(function (g) {
      var paid = g.hasValuePaid ? Number(g.valuePaid || 0) : g.items.reduce(function (s2, row) { return s2 + itemPaidValue(row, prices); }, 0);
      if (g.paymentStatus === 'paid') { lunas += paid; nLunas++; }
      else if (g.paymentStatus === 'partial') { sebagian += paid; nSebagian++; }
    });
    var qtySisa = groups.reduce(function (n, g) { return n + Number(g.qtyRemaining || 0); }, 0);
    var sel = document.getElementById('consignmentPaymentFilter');
    var active = sel ? sel.value : 'all';
    var box = 'min-w-0 rounded-xl border border-border-subtle bg-surface-2 p-4 flex flex-col';
    var label = function (t) { return '<p class="text-[10px] font-semibold uppercase tracking-wider text-text-muted">' + esc(t) + '</p>'; };
    var tile = function (t, value, caption, valueCls) {
      return '<article class="' + box + '">' + label(t) +
        '<p class="mt-2 text-lg font-bold tabular-nums truncate ' + (valueCls || 'text-text-primary') + '">' + esc(value) + '</p>' +
        '<p class="mt-auto pt-2 text-[11px] text-text-muted">' + esc(caption) + '</p></article>';
    };
    var pick = function (key, t, n, value) {
      var on = active === key;
      return '<button type="button" data-consignment-pick="' + key + '" aria-pressed="' + on + '" title="Tampilkan toko ' + esc(t.toLowerCase()) + '" ' +
        'class="w-full flex items-baseline justify-between gap-2 rounded-lg px-2 py-1.5 -mx-2 text-left transition-colors cursor-pointer hover:bg-surface-hover ' + (on ? 'bg-surface-hover ring-1 ring-accent' : '') + '">' +
        '<span class="text-text-secondary">' + esc(t) + ' <span class="text-[10px] text-text-muted">· ' + n + ' toko</span></span>' +
        '<strong class="tabular-nums whitespace-nowrap text-text-primary">' + rp(value) + ' <span class="text-accent">›</span></strong></button>';
    };
    var pct = qtyTitip > 0 ? (qtyBayar / qtyTitip * 100).toFixed(1).replace('.', ',') + '% dari titipan' : '—';
    var card = '<article class="' + box + '">' + label('Nilai Terbayar') +
      '<p class="mt-2 text-lg font-bold tabular-nums text-text-primary">' + rp(lunas + sebagian) + '</p>' +
      '<div class="mt-auto pt-2 border-t border-border-subtle flex flex-col text-[11px]">' +
        pick('paid', 'Lunas', nLunas, lunas) + pick('partial', 'Bayar sebagian', nSebagian, sebagian) +
      '</div></article>';
    return tile('Total Qty Consigned', qtyTitip.toLocaleString('id-ID') + ' pcs', groups.length + ' toko') +
      tile('Qty Terbayar', qtyBayar.toLocaleString('id-ID') + ' pcs', pct) +
      tile('Nilai Sisa Consignment', groups.length ? rp(belum) : '—', qtySisa.toLocaleString('id-ID') + ' pcs belum terbayar', 'text-status-danger') + card;
  }

  // Klik Lunas / Bayar sebagian = filter status pembayaran (klik lagi untuk kembali ke semua).
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-consignment-pick]');
    if (!btn) return;
    var sel = document.getElementById('consignmentPaymentFilter');
    if (!sel) return;
    var key = btn.getAttribute('data-consignment-pick');
    sel.value = sel.value === key ? 'all' : key;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    var list = document.getElementById('consignmentSummary');
    if (list && sel.value !== 'all') list.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  root.FADE_CONSIGNMENT_KPI = { render: render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
