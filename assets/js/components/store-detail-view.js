/* Tampilan detail toko (drawer Pencarian Toko) — dipakai Admin, Sales Manager, dan Sales.
   Gaya kartu disamakan dengan drawer rincian lain (Collection / Penjualan). */
(function (root) {
  'use strict';

  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function tgl(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + ' ' + BULAN[+m[2] - 1] + ' ' + m[1] : '—';
  }
  function bulan(key) {
    var m = String(key || '').match(/^(\d{4})-(\d{2})/);
    return m ? BULAN[+m[2] - 1] + ' ' + m[1] : esc(key);
  }
  function nama(v) {
    var s = String(v || '').trim();
    if (/^roland$/i.test(s)) return 'Ronald';
    return s || '—';
  }

  function tint(varName, pct) {
    return 'background:color-mix(in srgb, var(' + varName + ') ' + pct + '%, transparent);border-color:color-mix(in srgb, var(' + varName + ') 35%, transparent);color:var(' + varName + ')';
  }

  function statusChip(state) {
    var label, style;
    if (state.sisa <= 0) { label = 'Lunas'; style = tint('--status-success', 12); }
    else if (state.isPartial) { label = 'Bayar sebagian'; style = tint('--status-warning', 12); }
    else if (state.status === 'Terlambat Bayar') { label = 'Terlambat ' + (state.hariTerlambat || 0) + ' hari'; style = tint('--status-danger', 12); }
    else if (state.bisaDitagihkan) { label = 'Jatuh tempo hari ini'; style = tint('--status-danger', 12); }
    else if (!state.dueDate) { label = 'Belum jatuh tempo (waktu jatuh tempo belum ditentukan)'; style = ''; }
    else { label = 'Belum jatuh tempo'; style = ''; }
    return '<span class="shrink-0 inline-flex items-center rounded-full border border-border-subtle bg-surface-2 text-text-secondary px-2 py-0.5 text-[10px] font-semibold"' + (style ? ' style="' + style + '"' : '') + '>' + esc(label) + '</span>';
  }

  function tile(label, value, extraCls) {
    return '<div class="p-3 rounded-xl bg-surface-1 border border-border-subtle min-w-0">' +
      '<span class="block text-[10px] font-semibold uppercase tracking-wider text-text-muted">' + esc(label) + '</span>' +
      '<strong class="mt-1 block text-sm sm:text-[15px] font-bold tabular-nums truncate ' + (extraCls || 'text-text-primary') + '">' + esc(value) + '</strong></div>';
  }

  function section(title, body) {
    return '<section class="flex flex-col gap-2"><h4 class="text-[11px] font-semibold uppercase tracking-wider text-text-muted">' + esc(title) + '</h4>' + body + '</section>';
  }

  function render(opts) {
    var engine = root.FADE_ENGINE;
    var invoices = opts.invoices || [];
    var asOf = opts.asOf;
    var rewards = opts.rewards || [];
    var rewardStatusClasses = opts.rewardStatusClasses || function () { return 'border-border-subtle text-text-secondary'; };

    var totalQty = 0, totalNilai = 0, totalSisa = 0, monthly = {};
    var states = invoices.map(function (inv) {
      var st = engine.evaluateInvoiceState(inv, asOf);
      totalQty += Number(inv.qty || 0);
      totalNilai += st.revenue;
      totalSisa += st.sisa;
      var key = String(inv.invoice_date || inv.date || '').slice(0, 7) || '—';
      if (!monthly[key]) monthly[key] = { count: 0, qty: 0, total: 0 };
      monthly[key].count += 1; monthly[key].qty += Number(inv.qty || 0); monthly[key].total += st.revenue;
      return st;
    });

    var latest = invoices[0] || {};
    var picNow = nama(engine.getCurrentSalesName ? engine.getCurrentSalesName(latest) : (latest.salesSaatIni || latest.salesName));
    var onboard = nama(latest.salesHistoris || latest.sales_historis);

    var html = '<div class="flex flex-col gap-5 text-xs">';

    // Ringkasan
    html += '<div class="grid grid-cols-2 gap-2">' +
      tile('Invoice', invoices.length.toLocaleString('id-ID')) +
      tile('Total QTY', totalQty.toLocaleString('id-ID') + ' pcs') +
      tile('Nilai invoice', rp(totalNilai)) +
      tile('Sisa tagihan', rp(totalSisa), totalSisa > 0 ? 'text-status-danger' : 'text-status-success') +
      '</div>';
    html += '<div class="grid grid-cols-2 gap-2 text-xs">' +
      '<div class="p-3 rounded-xl bg-surface-1 border border-border-subtle"><span class="block text-[10px] uppercase tracking-wider text-text-muted">PIC saat ini</span><strong class="text-xs text-text-primary">' + esc(picNow) + '</strong></div>' +
      '<div class="p-3 rounded-xl bg-surface-1 border border-border-subtle"><span class="block text-[10px] uppercase tracking-wider text-text-muted">Sales onboard</span><strong class="text-xs text-text-primary">' + esc(onboard) + '</strong></div>' +
      '</div>';

    // Riwayat pembelian bulanan
    var bulanRows = Object.keys(monthly).sort().reverse().map(function (key) {
      var r = monthly[key];
      return '<div class="flex items-center justify-between gap-3 px-3 py-2.5">' +
        '<div class="min-w-0"><span class="block text-xs font-semibold text-text-primary">' + bulan(key) + '</span>' +
        '<span class="text-[11px] text-text-muted tabular-nums">' + r.count + ' invoice · ' + r.qty.toLocaleString('id-ID') + ' pcs</span></div>' +
        '<strong class="text-xs text-text-primary tabular-nums whitespace-nowrap">' + rp(r.total) + '</strong></div>';
    }).join('');
    html += section('Riwayat pembelian bulanan', '<div class="rounded-xl border border-border-subtle bg-surface-1 divide-y divide-border-subtle">' + (bulanRows || '<p class="p-3 text-xs text-text-muted">Belum ada pembelian.</p>') + '</div>');

    // Reward
    var rewardHtml = rewards.length ? rewards.map(function (reward) {
      var code = reward.rewardId || reward.Reward_ID || reward.reward_id || '';
      var src = reward.relatedInvoiceIds || reward.primaryInvoiceId || 'Invoice sumber tidak dicantumkan';
      var status = reward.salesStatus || reward.sourceStatus || 'Status belum dicantumkan';
      return '<div class="p-3 rounded-xl border border-border-subtle bg-surface-1 flex flex-col gap-2">' +
        '<div class="flex items-start justify-between gap-3"><span class="text-xs font-semibold text-text-primary">' + esc(reward.programMonth || reward.sourceInvoiceMonth || 'Periode sumber') + '</span>' +
        '<strong class="text-xs text-status-success tabular-nums whitespace-nowrap">' + rp(reward.totalReward) + '</strong></div>' +
        '<div class="flex flex-wrap items-center justify-between gap-2"><span class="min-w-0 text-[10px] text-text-muted break-all">' + (code ? esc(code) + ' · ' : '') + esc(src) + '</span>' +
        '<span class="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ' + rewardStatusClasses(status) + '">' + esc(status) + '</span></div></div>';
    }).join('') : '<p class="p-3 rounded-xl border border-border-subtle bg-surface-1 text-xs text-text-muted">Belum ada catatan reward untuk toko ini.</p>';
    html += section('Status reward toko', '<div class="flex flex-col gap-2">' + rewardHtml + '</div>');

    // Riwayat invoice
    var invHtml = invoices.map(function (inv, k) {
      var st = states[k];
      var id = inv.invoice_id || inv.id;
      var order = nama(inv.salesKpiOrder || inv.sales_kpi_order);
      var penagih = nama(inv.salesKpiPembayaran || inv.sales_kpi_pembayaran);
      var pic = nama(engine.getCurrentSalesName ? engine.getCurrentSalesName(inv) : inv.salesSaatIni);
      var histori = nama(inv.salesHistoris || inv.sales_historis);
      var limpahan = order !== '—' && pic !== '—' && order.toLowerCase() !== pic.toLowerCase();
      return '<article class="p-3 rounded-xl border border-border-subtle bg-surface-1 flex flex-col gap-2.5">' +
        '<div class="flex items-start justify-between gap-2"><strong class="font-mono text-[11px] text-text-primary break-all">' + esc(id) + '</strong>' + statusChip(st) + '</div>' +
        '<div class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px]">' +
          '<div><span class="block text-text-muted">Tanggal terbit</span><span class="text-text-primary">' + tgl(inv.invoice_date || inv.date) + '</span></div>' +
          '<div><span class="block text-text-muted">Tanggal bayar</span><span class="text-text-primary">' + tgl(inv.last_payment_date || inv.lastPaymentDate) + '</span></div>' +
          '<div><span class="block text-text-muted">Nilai invoice</span><strong class="text-text-primary tabular-nums">' + rp(st.revenue) + '</strong></div>' +
          '<div><span class="block text-text-muted">Sisa tagihan</span><strong class="tabular-nums ' + (st.sisa > 0 ? 'text-status-danger' : 'text-status-success') + '">' + rp(st.sisa) + '</strong></div>' +
        '</div>' +
        '<div class="pt-2 border-t border-border-subtle grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px] text-text-secondary">' +
          '<span>Histori: <b class="text-text-primary font-semibold">' + esc(histori) + '</b></span>' +
          '<span>Order: <b class="text-text-primary font-semibold">' + esc(order) + '</b></span>' +
          '<span>Penagih: <b class="text-text-primary font-semibold">' + esc(penagih) + '</b></span>' +
          '<span>PIC: <b class="text-text-primary font-semibold">' + esc(pic) + '</b>' + (limpahan ? ' <span class="ml-1 rounded-full border px-1.5 py-px text-[9px] font-semibold" style="' + tint('--color-accent', 12) + '">LIMPAHAN</span>' : '') + '</span>' +
        '</div>' +
        '<button type="button" data-store-invoice="' + esc(id) + '" class="self-end min-h-8 px-3 rounded-lg border border-border-subtle text-[11px] font-semibold text-accent hover:bg-surface-2 transition-colors">Lihat detail →</button>' +
        '</article>';
    }).join('');
    html += section('Riwayat invoice', '<div class="flex flex-col gap-2">' + (invHtml || '<p class="p-3 text-xs text-text-muted">Belum ada invoice.</p>') + '</div>');

    html += '</div>';
    return html;
  }

  root.FADE_STORE_DETAIL = { render: render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
