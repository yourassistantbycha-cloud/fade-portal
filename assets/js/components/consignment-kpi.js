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

  function render(groups, invoices) {
    var prices = priceMaps(invoices);
    var lunas = 0, sebagian = 0, belum = 0, nLunas = 0, nSebagian = 0, qtyTitip = 0, qtyBayar = 0;
    groups.forEach(function (g) {
      var paid = g.hasValuePaid ? Number(g.valuePaid || 0) : g.items.reduce(function (s, row) { return s + itemPaidValue(row, prices); }, 0);
      g.computedValuePaid = paid;
      qtyTitip += Number(g.qtyConsigned || 0);
      qtyBayar += Number(g.qtyPaid || 0);
      belum += Number(g.valueRemaining || 0);
      if (g.paymentStatus === 'paid') { lunas += paid; nLunas++; }
      else if (g.paymentStatus === 'partial') { sebagian += paid; nSebagian++; }
    });
    var tile = function (label, value) {
      return '<article class="min-w-0 rounded-lg border border-border-subtle bg-surface-2 px-3 py-3"><p class="text-[10px] text-text-muted">' + esc(label) + '</p><p class="mt-1 truncate text-sm font-semibold tabular-nums text-text-primary">' + esc(value) + '</p></article>';
    };
    var line = function (label, sub, value, cls) {
      return '<div class="flex items-baseline justify-between gap-2"><span class="text-text-secondary">' + esc(label) + (sub ? ' <span class="text-[10px] text-text-muted">· ' + esc(sub) + '</span>' : '') + '</span><strong class="tabular-nums whitespace-nowrap ' + (cls || 'text-text-primary') + '">' + rp(value) + '</strong></div>';
    };
    var card = '<article class="col-span-2 xl:col-span-1 xl:row-span-1 min-w-0 rounded-lg border border-border-subtle bg-surface-2 px-3 py-3 flex flex-col">' +
      '<p class="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Nilai Terbayar</p>' +
      '<p class="mt-1 text-lg font-bold tabular-nums text-text-primary">' + rp(lunas + sebagian) + '</p>' +
      '<div class="mt-2 pt-2 border-t border-border-subtle flex flex-col gap-1 text-[11px]">' +
        line('Lunas', nLunas + ' toko', lunas) +
        line('Bayar sebagian', nSebagian + ' toko', sebagian) +
      '</div>' +
      '<div class="mt-2 pt-2 border-t border-border-subtle text-[11px]">' + line('Belum terbayar', 'nilai sisa', belum, 'text-status-danger') + '</div>' +
      '</article>';
    return tile('Total Qty Consigned', qtyTitip.toLocaleString('id-ID') + ' pcs') +
      tile('Qty Terbayar', qtyBayar.toLocaleString('id-ID') + ' pcs') +
      tile('Nilai Sisa Consignment', groups.length ? rp(belum) : '—') + card;
  }

  root.FADE_CONSIGNMENT_KPI = { render: render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
