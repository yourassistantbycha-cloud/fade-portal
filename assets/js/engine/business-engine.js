/**
 * FADE Pods · business-engine.js
 * Unified business logic & formula calculation engine for Admin and Sales.
 * Single source of truth ensuring 100% calculation parity.
 */
(function (root) {
  'use strict';

  var MS_PER_DAY = 86400000;

  // Revisi 4 Des: status & umur piutang dihitung real time per tanggal hari ini (WIB).
  var DATA_DATE = '2026-11-30';
  function todayJakarta() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { var t = new Date(Date.now() + 7 * 3600000); return t.toISOString().slice(0, 10); }
  }
  var TODAY = todayJakarta();
  if (TODAY < DATA_DATE) TODAY = DATA_DATE;
  root.FADE_TODAY = TODAY;
  root.FADE_DATA_DATE = DATA_DATE;

  // Revisi 5 Des: tanggal data otomatis = data terakhir yang di-upload (tanggal invoice / bayar terakhir).
  function isIsoDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v); }
  function computeDataDate(invoices) {
    var max = '';
    (invoices || []).forEach(function (inv) {
      [inv.invoice_date, inv.date, inv.lastPaymentDate, inv.last_payment_date].forEach(function (d) {
        if (isIsoDate(d) && d.slice(0, 10) > max) max = d.slice(0, 10);
      });
    });
    return max || '2026-11-30';
  }
  function setDataDate(date) {
    if (!isIsoDate(date)) return DATA_DATE;
    DATA_DATE = String(date).slice(0, 10);
    var today = todayJakarta();
    if (DATA_DATE > today) DATA_DATE = today;
    TODAY = today < DATA_DATE ? DATA_DATE : today;
    root.FADE_TODAY = TODAY;
    root.FADE_DATA_DATE = DATA_DATE;
    return DATA_DATE;
  }

  function d(isoStr) {
    if (!isoStr) return null;
    return new Date(isoStr + 'T00:00:00');
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function lastDayOfMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function canonicalSalesName(value) {
    var name = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
    return name.toLocaleLowerCase('id-ID') === 'roland' ? 'Ronald' : name;
  }

  function salesNamesMatch(left, right) {
    return canonicalSalesName(left).toLocaleLowerCase('id-ID') === canonicalSalesName(right).toLocaleLowerCase('id-ID');
  }

  var ARU_ACTIVE_SALES = [
    { name: 'Aldy', id: 'SLS-ALD' },
    { name: 'Akim', id: 'SLS-AKI' },
    { name: 'Niko', id: 'SLS-NIK' },
    { name: 'Nurdin', id: 'SLS-NUR' },
    { name: 'Ronald', id: 'SLS-ROL' }
  ];

  // Cakupan akun Sales Manager Aru = data Aru sendiri + lima anggota tim aktif.
  var MANAGER_SCOPE_SALES = [{ name: 'Aru', id: 'SLS-ARU' }].concat(ARU_ACTIVE_SALES);

  function isManagerScopeName(value) {
    return MANAGER_SCOPE_SALES.some(function (sales) { return salesNamesMatch(sales.name, value); });
  }

  function isAruActiveSalesName(value) {
    return ARU_ACTIVE_SALES.some(function (sales) { return salesNamesMatch(sales.name, value); });
  }

  // Pilihan dropdown "ARU TEAM": akumulasi seluruh anggota tim aktif Aru.
  var ARU_TEAM_KEY = 'ARU TEAM';
  function isAruTeamSelection(selected) {
    return String(selected || '').trim().toUpperCase() === ARU_TEAM_KEY;
  }
  function matchesSelectedSales(name, selected) {
    if (!selected || selected === 'all') return true;
    if (isAruTeamSelection(selected)) return isAruActiveSalesName(name);
    return salesNamesMatch(name, selected);
  }

  function aruSalesNameForId(value) {
    var id = String(value || '').trim().toUpperCase();
    var match = MANAGER_SCOPE_SALES.find(function (sales) { return sales.id === id; });
    return match ? match.name : '';
  }

  function isAruGeneralInvoice(invoice) {
    invoice = invoice || {};
    var attributions = [
      invoice.salesHistoris || invoice.sales_historis || invoice.sales_lama,
      invoice.salesKpiOrder || invoice.sales_kpi_order || invoice.salesKpi || invoice.sales_kpi,
      invoice.salesSaatIni || invoice.sales_saat_ini || invoice.salesName || invoice.sales_name || invoice.sales || invoice.s
    ].map(canonicalSalesName).filter(Boolean);
    return attributions.length > 0 && attributions.every(isAruActiveSalesName);
  }

  // Label status untuk tampilan: jatuh tempo tepat di tanggal posisi = sudah siap ditagih.
  function statusLabel(st) {
    if (!st) return '';
    if (st.status === 'Belum Jatuh Tempo' && st.bisaDitagihkan) return 'Jatuh Tempo Hari Ini';
    if (st.sisa > 0 && !st.dueDate) return 'Belum Jatuh Tempo (waktu jatuh tempo belum ditentukan)';
    return st.status;
  }
  function isDueOrLate(st) {
    return !!st && st.sisa > 0 && (st.status === 'Terlambat Bayar' || st.bisaDitagihkan || st.hariTerlambat > 0);
  }

  // Invoice State calculation as of a specific date
  // Revisi 5 Des: invoice dengan Status_Bayar "Batal" tidak dihitung di KPI mana pun.
  function isCancelledInvoice(inv) {
    if (!inv) return false;
    if (inv.cancelled === true) return true;
    var raw = String(inv.statusBayarRaw || inv.status_bayar || inv.payment_status || inv.status || '').trim().toLowerCase();
    return /^(batal|dibatalkan|cancel|cancelled|canceled|void)\b/.test(raw);
  }

  function evaluateInvoiceState(inv, asOfIso) {
    if (isCancelledInvoice(inv)) {
      return { revenue: 0, dibayar: 0, penyelesaian: 0, sisa: 0, status: 'Batal', isPartial: false, hariTerlambat: 0, bisaDitagihkan: false, dueDate: inv.due_date || inv.dueDate || null, isCancelled: true };
    }
    var asOfDate = d(asOfIso);
    var rev = Number(inv.invoice_total_idr != null ? inv.invoice_total_idr : (inv.invoiceTotal != null ? inv.invoiceTotal : (inv.revenue || inv.r || 0)));
    var settl = Number(inv.other_settlement_idr != null ? inv.other_settlement_idr : (inv.otherSettlement != null ? inv.otherSettlement : (inv.penyelesaian || inv.o || 0)));
    var paidTotal = Number(inv.paid_total_idr != null ? inv.paid_total_idr : (inv.paidTotal != null ? inv.paidTotal : (inv.terbayar || inv.p || 0)));
    var lastPayDate = inv.last_payment_date || inv.lastPaymentDate || inv.tglBayarTerakhir || inv.lp;

    var paidAsOf = (lastPayDate && d(lastPayDate) <= asOfDate) ? paidTotal : (asOfDate ? paidTotal : 0);
    var sisa = Math.max(0, rev - settl - paidAsOf);

    var status = 'Belum Jatuh Tempo';
    var hariTelat = 0;
    var bisaDitagihkan = false;
    var isPartial = (paidAsOf > 0 && sisa > 0);

    var dueDateStr = inv.due_date || inv.dueDate || inv.jatuhTempo || inv.du;
    if (sisa <= 0) {
      status = 'Lunas';
      bisaDitagihkan = false;
      hariTelat = 0;
    } else if (!dueDateStr) {
      status = 'Belum Jatuh Tempo';
      bisaDitagihkan = false;
      hariTelat = null;
    } else {
      var dueDate = d(dueDateStr);
      if (dueDate > asOfDate) {
        status = 'Belum Jatuh Tempo';
        bisaDitagihkan = false;
        hariTelat = 0;
      } else if (dueDate.getTime() === asOfDate.getTime()) {
        status = 'Belum Jatuh Tempo';
        bisaDitagihkan = true;
        hariTelat = 0;
      } else {
        bisaDitagihkan = true;
        hariTelat = Math.max(1, Math.round((asOfDate - dueDate) / MS_PER_DAY));
        status = 'Terlambat Bayar';
      }
    }

    return {
      revenue: rev,
      dibayar: paidAsOf,
      penyelesaian: settl,
      sisa: sisa,
      status: status,
      isPartial: isPartial,
      hariTerlambat: hariTelat,
      bisaDitagihkan: bisaDitagihkan,
      dueDate: dueDateStr
    };
  }

  // Period Boundaries Resolver (Bulanan, YTD, or Custom Date Range)
  function resolvePeriod(periode, mode, snapshotCutoff, startDate, endDate) {
    snapshotCutoff = snapshotCutoff || root.FADE_DATA_DATE || '2026-11-30';

    if (mode === 'custom' && startDate && endDate) {
      var dari = startDate <= endDate ? startDate : endDate;
      var sampai = startDate <= endDate ? endDate : startDate;
      var effectiveAsOf = sampai > snapshotCutoff ? snapshotCutoff : sampai;
      return {
        mode: 'custom',
        dari: dari,
        sampai: sampai,
        asOf: effectiveAsOf,
        label: dari + ' s/d ' + sampai
      };
    }

    if (mode === 'ytd') {
      var yr = periode ? periode.slice(0, 4) : snapshotCutoff.slice(0, 4);
      return {
        mode: 'ytd',
        dari: yr + '-01-01',
        sampai: snapshotCutoff,
        asOf: snapshotCutoff,
        label: '1 Januari ' + yr + ' sampai ' + snapshotCutoff
      };
    } else {
      var p = periode || snapshotCutoff.slice(0, 7);
      var y = +p.slice(0, 4), m = +p.slice(5, 7);
      var endDay = lastDayOfMonth(y, m);
      var monthEndIso = y + '-' + pad(m) + '-' + pad(endDay);
      var effectiveMonthAsOf = monthEndIso > snapshotCutoff ? snapshotCutoff : monthEndIso;
      return {
        mode: 'bulan',
        periode: p,
        dari: y + '-' + pad(m) + '-01',
        sampai: monthEndIso,
        asOf: effectiveMonthAsOf,
        label: 'Bulan ' + p + ' (As of ' + effectiveMonthAsOf + ')'
      };
    }
  }

  // Filter dataset by role scope
  function filterByScope(invoices, role, userSalesName, selectedSales) {
    if (role === 'sales') {
      return invoices.filter(function (i) {
        return salesNamesMatch(getCurrentSalesName(i), userSalesName);
      });
    }
    if (role === 'sales_manager') {
      return (invoices || []).filter(function (invoice) {
        return isManagerScopeName(getCurrentSalesName(invoice))
          && matchesSelectedSales(getCurrentSalesName(invoice), selectedSales);
      });
    }
    if (!selectedSales || selectedSales === 'all') {
      return invoices;
    }
    return invoices.filter(function (i) {
      return matchesSelectedSales(getCurrentSalesName(i), selectedSales);
    });
  }

  function getCurrentSalesName(invoice) {
    invoice = invoice || {};
    return canonicalSalesName(invoice.salesSaatIni || invoice.sales_saat_ini || invoice.salesName || invoice.sales_name || invoice.sales || invoice.s || '');
  }

  function getOrderSalesName(invoice) {
    invoice = invoice || {};
    return canonicalSalesName(invoice.salesKpiOrder || invoice.sales_kpi_order || invoice.salesKpi || invoice.sales_kpi || invoice.salesName || invoice.sales_name || getCurrentSalesName(invoice));
  }

  function getPaymentSalesName(invoice) {
    invoice = invoice || {};
    return canonicalSalesName(invoice.salesKpiPembayaran || invoice.sales_kpi_pembayaran || getCurrentSalesName(invoice));
  }

  function filterByAttribution(invoices, attribution, role, userSalesName, selectedSales) {
    invoices = (invoices || []).filter(function (inv) { return !isCancelledInvoice(inv); });
    var getter = attribution === 'payment' ? getPaymentSalesName : (attribution === 'order' ? getOrderSalesName : getCurrentSalesName);
    if (role === 'sales') {
      return (invoices || []).filter(function (invoice) { return salesNamesMatch(getter(invoice), userSalesName); });
    }
    if (role === 'sales_manager') {
      return (invoices || []).filter(function (invoice) {
        var attributedSales = getter(invoice);
        if (!isManagerScopeName(attributedSales)) return false;
        if (!matchesSelectedSales(attributedSales, selectedSales)) return false;
        return true;
      });
    }
    if (!selectedSales || selectedSales === 'all') return invoices || [];
    return (invoices || []).filter(function (invoice) { return matchesSelectedSales(getter(invoice), selectedSales); });
  }

  // Core Metric Aggregator
  function collectionAchievement(collected, outstanding) {
    var c = Number(collected) || 0;
    var target = c + Math.max(0, Number(outstanding) || 0);
    return { realisasi: c, target: target, pct: target > 0 ? +((c / target) * 100).toFixed(2) : null };
  }

  function averageOf(values) {
    var nums = (values || []).filter(function (v) { return v != null && isFinite(v); });
    if (!nums.length) return null;
    return +(nums.reduce(function (a, b) { return a + b; }, 0) / nums.length).toFixed(2);
  }

  function calculateSummary(invoices, targets, options) {
    options = options || {};
    invoices = (invoices || []).filter(function (inv) { return !isCancelledInvoice(inv); });
    var role = options.role || 'admin';
    var userSales = options.userSales || null;
    var selectedSales = options.selectedSales || 'all';
    var mode = options.mode || 'bulan';
    var snapshot = options.snapshot || root.FADE_DATA_DATE || '2026-11-30';
    var periode = options.periode || snapshot.slice(0, 7);

    var pContext = resolvePeriod(periode, mode, snapshot, options.startDate, options.endDate);
    var currentPicInvoices = filterByScope(invoices, role, userSales, selectedSales);
    var orderInvoices = filterByAttribution(invoices, 'order', role, userSales, selectedSales);
    var paymentLedger = Array.isArray(options.paymentLedger) ? options.paymentLedger : [];
    var requiresScopedCollectionPayments = role === 'sales_manager' || role === 'sales';
    var hasScopedCollectionPayments = requiresScopedCollectionPayments
      && Array.isArray(options.scopedCollectionPayments);
    var scopedCollectionPayments = hasScopedCollectionPayments ? options.scopedCollectionPayments : [];

    var inRangeInvoices = orderInvoices.filter(function (i) {
      var dStr = i.invoice_date || i.date || i.tanggal || i.d;
      return dStr >= pContext.dari && dStr <= pContext.sampai;
    });
    var currentPicInvoicesInRange = currentPicInvoices.filter(function (i) {
      var dStr = i.invoice_date || i.date || i.tanggal || i.d;
      return dStr >= pContext.dari && dStr <= pContext.sampai;
    });
    var currentPicInvoiceValue = currentPicInvoicesInRange.reduce(function (sum, i) {
      return sum + Number(i.invoice_total_idr != null ? i.invoice_total_idr : (i.invoiceTotal != null ? i.invoiceTotal : (i.revenue || i.r || 0)));
    }, 0);

    var totalQty = 0;
    var totalRevenue = 0;
    var totalSettlement = 0;
    var uniqueStores = new Set();

    inRangeInvoices.forEach(function (i) {
      var q = Number(i.qty != null ? i.qty : (i.q || 0));
      var r = Number(i.invoice_total_idr != null ? i.invoice_total_idr : (i.invoiceTotal != null ? i.invoiceTotal : (i.revenue || i.r || 0)));
      var o = Number(i.other_settlement_idr != null ? i.other_settlement_idr : (i.otherSettlement != null ? i.otherSettlement : (i.penyelesaian || i.o || 0)));
      totalQty += q;
      totalRevenue += r;
      totalSettlement += o;
      var store = i.store_name || i.storeName || i.toko || i.t;
      if (store) uniqueStores.add(store);
    });

    // Invoice KPIs follow the order owner; payment KPIs use the last-payment invoice snapshot when no ledger exists.
    var monthlyMetrics = Array.isArray(options.salesMonthlyMetrics) ? options.salesMonthlyMetrics : [];
    var qtyItemTerjual = totalQty;
    var totalPayments = 0;
    var paymentTransactions = [];
    var paymentRangeEnd = pContext.sampai;
    var invoiceById = new Map((invoices || []).map(function (invoice) { return [String(invoice.id || invoice.invoice_id || ''), invoice]; }));
    var hasInvoicePaymentSnapshot = (invoices || []).some(function (invoice) {
      if (!invoice) return false;
      if (invoice.paymentSnapshotAvailable != null) return invoice.paymentSnapshotAvailable === true;
      return (Object.prototype.hasOwnProperty.call(invoice, 'paidTotal') && invoice.paidTotal != null)
        || (Object.prototype.hasOwnProperty.call(invoice, 'paid_total_idr') && invoice.paid_total_idr != null);
    });
    var paymentBasis = requiresScopedCollectionPayments
      ? (hasScopedCollectionPayments ? (options.scopedCollectionPaymentBasis || 'unavailable') : 'unavailable')
      : (paymentLedger.length ? 'ledger' : (hasInvoicePaymentSnapshot ? 'invoice_snapshot' : 'unavailable'));
    var paymentMissingDetailsCount = 0;

    function matchesPaymentSales(collectorName) {
      if (!collectorName) return false;
      if (role === 'sales') return salesNamesMatch(collectorName, userSales);
      if (role === 'sales_manager' && !isManagerScopeName(collectorName)) return false;
      return matchesSelectedSales(collectorName, selectedSales);
    }

    if (hasScopedCollectionPayments) {
      scopedCollectionPayments.forEach(function (payment) {
        var paymentDate = payment.date || payment.paymentDate || payment.payment_date || '';
        var collectorName = canonicalSalesName(payment.salesName || payment.sales_name || '');
        if (!matchesPaymentSales(collectorName) || paymentDate < pContext.dari || paymentDate > paymentRangeEnd) return;
        var invoiceId = String(payment.invoiceId || payment.invoice_id || '').trim();
        if (!invoiceId) return;
        var amount = Number(payment.amount != null ? payment.amount : (payment.amount_idr || 0));
        if (amount <= 0) return;
        paymentTransactions.push({
          id: String(payment.id || payment.paymentId || payment.payment_id || invoiceId),
          invoiceId: invoiceId,
          date: paymentDate,
          amount: amount,
          salesName: collectorName,
          storeName: String(payment.storeName || payment.store_name || ''),
          invoiceDate: String(payment.invoiceDate || payment.invoice_date || ''),
          originType: payment.originType || payment.origin_type || 'unknown',
          sourceType: payment.sourceType || payment.source_type || paymentBasis
        });
        totalPayments += amount;
      });
    } else if (requiresScopedCollectionPayments) {
      // Non-Admin roles must not fall back to raw invoice or ledger data.
      // Their collection totals come only from the server-scoped projection.
    } else if (paymentLedger.length) {
      paymentLedger.forEach(function (payment) {
        var paymentDate = payment.date || payment.paymentDate || payment.payment_date || '';
        var collectorName = canonicalSalesName(payment.salesName || payment.sales_name || payment.collectorName || '');
        if (!matchesPaymentSales(collectorName) || paymentDate < pContext.dari || paymentDate > paymentRangeEnd) return;
        var invoiceId = String(payment.invoiceId || payment.invoice_id || '').trim();
        var invoice = invoiceById.get(invoiceId);
        var transaction = Object.assign({}, payment, {
          invoiceId: invoiceId,
          date: paymentDate,
          amount: Number(payment.amount != null ? payment.amount : (payment.amount_idr || payment.nominal_idr || 0)),
          salesName: collectorName,
          orderSalesName: invoice ? getOrderSalesName(invoice) : '',
          sourceType: 'ledger'
        });
        if (transaction.amount > 0) {
          totalPayments += transaction.amount;
          paymentTransactions.push(transaction);
        }
      });
    } else if (paymentBasis === 'invoice_snapshot') {
      (invoices || []).forEach(function (invoice) {
        var paidTotal = Number(invoice.paid_total_idr != null ? invoice.paid_total_idr : (invoice.paidTotal || 0));
        if (paidTotal <= 0) return;
        var paymentDate = invoice.last_payment_date || invoice.lastPaymentDate || invoice.tglBayarTerakhir || '';
        var collectorName = canonicalSalesName(invoice.sales_kpi_pembayaran || invoice.salesKpiPembayaran || '');
        if (!paymentDate || !collectorName) {
          paymentMissingDetailsCount++;
          return;
        }
        if (!matchesPaymentSales(collectorName) || paymentDate < pContext.dari || paymentDate > paymentRangeEnd) return;
        var invoiceId = String(invoice.id || invoice.invoice_id || '').trim();
        if (!invoiceId) return;
        paymentTransactions.push({
          id: null,
          invoiceId: invoiceId,
          date: paymentDate,
          amount: paidTotal,
          salesName: collectorName,
          orderSalesName: getOrderSalesName(invoice),
          sourceType: 'invoice_snapshot'
        });
        totalPayments += paidTotal;
      });
    }

    var paymentOriginTotals = { own: 0, handover: 0, unknown: 0 };
    paymentTransactions.forEach(function (payment) {
      var collector = canonicalSalesName(payment.salesName);
      var owner = canonicalSalesName(payment.orderSalesName);
      payment.originType = payment.originType || (!collector || !owner ? 'unknown' : (salesNamesMatch(collector, owner) ? 'own' : 'handover'));
      paymentOriginTotals[payment.originType] += payment.amount;
    });

    // Outstanding and status describe the latest loaded portfolio snapshot, not the selected KPI period.
    var portfolioAsOf = options.statusAsOf || root.FADE_TODAY || snapshot;
    var bisaDitagihkan = 0;
    var belumJatuhTempo = 0;
    var invoiceOutstandingCount = 0;
    var invoiceTerlambatCount = 0;
    var currentPicInvoicePortfolioCount = 0;
    var currentPicPortfolioQty = 0;
    var currentPicPortfolioOwnOrderCount = 0;
    var currentPicPortfolioOwnOrderQty = 0;
    var currentPicPortfolioOtherOrderCount = 0;
    var currentPicPortfolioOtherOrderQty = 0;
    var currentPicPortfolioStores = new Set();
    var statusInvoiceCounts = { lunas: 0, sebagian: 0, terlambat: 0, belumJatuhTempo: 0 };

    currentPicInvoices.forEach(function (i) {
      var invDate = i.invoice_date || i.date || i.tanggal || i.d;
      if (invDate <= portfolioAsOf) {
        currentPicInvoicePortfolioCount++;
        currentPicPortfolioQty += Number(i.qty != null ? i.qty : (i.q || 0));
        var portfolioStore = i.store_name || i.storeName || i.toko || i.t;
        if (portfolioStore) currentPicPortfolioStores.add(portfolioStore);
        if (salesNamesMatch(getCurrentSalesName(i), getOrderSalesName(i))) {
          currentPicPortfolioOwnOrderCount++;
          currentPicPortfolioOwnOrderQty += Number(i.qty != null ? i.qty : (i.q || 0));
        } else {
          currentPicPortfolioOtherOrderCount++;
          currentPicPortfolioOtherOrderQty += Number(i.qty != null ? i.qty : (i.q || 0));
        }
        var st = evaluateInvoiceState(i, portfolioAsOf);
        if (st.sisa <= 0) statusInvoiceCounts.lunas++;
        else if (st.isPartial) statusInvoiceCounts.sebagian++;
        else if (st.status === 'Terlambat Bayar') statusInvoiceCounts.terlambat++;
        else statusInvoiceCounts.belumJatuhTempo++;
        if (st.sisa > 0) {
          invoiceOutstandingCount++;
          if (st.bisaDitagihkan) {
            bisaDitagihkan += st.sisa;
          } else {
            belumJatuhTempo += st.sisa;
          }
        }
        if (st.status === 'Terlambat Bayar') {
          invoiceTerlambatCount++;
        }
      }
    });

    var totalOutstanding = bisaDitagihkan + belumJatuhTempo;

    // Revisi 4 Des: outstanding per rentang periode terpilih (invoice terbit di periode, saldo per snapshot).
    var periodOutstandingTo = pContext.sampai < portfolioAsOf ? pContext.sampai : portfolioAsOf;
    var periodBisaDitagihkan = 0;
    var periodBelumJatuhTempo = 0;
    var periodPartialOutstanding = 0;
    var periodPartialCount = 0;
    currentPicInvoices.forEach(function (i) {
      var invDate = i.invoice_date || i.date || i.tanggal || i.d;
      if (!invDate || invDate < pContext.dari || invDate > periodOutstandingTo) return;
      var st = evaluateInvoiceState(i, portfolioAsOf);
      if (st.sisa <= 0) return;
      if (st.isPartial) { periodPartialOutstanding += st.sisa; periodPartialCount++; }
      if (st.bisaDitagihkan) periodBisaDitagihkan += st.sisa;
      else periodBelumJatuhTempo += st.sisa;
    });

    // Target and Achievement
    var targetValue = 0;
    var targetStatus = 'not_set';
    // Revisi 5 Des: target Collection resmi dari Sales_Monthly.Target_Collection_IDR (jika diisi untuk semua bulan/sales di periode).
    var officialCollectionTarget = 0;
    var officialCollectionCount = 0;
    var collectionTargetEntries = 0;
    var hasSetTarget = false;
    var hasUnsetTarget = false;
    var activeSalesKey = role === 'sales' ? userSales : (selectedSales === 'all' ? null : selectedSales);
    var activeSalesNameKey = String(activeSalesKey || '').trim().toLocaleLowerCase('id-ID');

    if (targets && typeof targets === 'object') {
      var targetEntries = Object.keys(targets).map(function (targetKey) {
        var parts = targetKey.split('|');
        var meta = monthlyMetrics.find(function (row) { return row.key === targetKey; }) || null;
        var salesId = String((meta && meta.salesId) || parts[0] || '');
        return {
          key: targetKey,
          period: String((meta && meta.period) || parts[1] || '').slice(0, 7),
          salesName: canonicalSalesName((meta && meta.salesName) || aruSalesNameForId(salesId)),
          rawSalesName: String((meta && meta.salesName) || '').trim(),
          salesId: salesId,
          target: targets[targetKey],
          targetSet: meta ? meta.targetSet !== false : targets[targetKey] != null,
          targetCollection: meta && meta.targetCollection != null && meta.targetCollection !== '' && !isNaN(Number(meta.targetCollection)) ? Number(meta.targetCollection) : null
        };
      });
      if (role === 'sales_manager') {
        targetEntries = targetEntries.filter(function (entry) {
          return isManagerScopeName(entry.salesName) || !!aruSalesNameForId(entry.salesId);
        });
      }

      function addTarget(entry) {
        if (!entry) return;
        collectionTargetEntries++;
        if (entry.targetCollection != null) { officialCollectionTarget += entry.targetCollection; officialCollectionCount++; }
        if (!entry.targetSet || entry.target == null) {
          hasUnsetTarget = true;
          return;
        }
        targetValue += Number(entry.target);
        hasSetTarget = true;
      }

      function chooseOnePerSalesAndPeriod(entries) {
        var chosen = new Map();
        entries.forEach(function (entry) {
          var identity = entry.period + '|' + (entry.salesName || entry.salesId);
          var existing = chosen.get(identity);
          var entryIsCanonical = entry.rawSalesName && entry.rawSalesName.toLocaleLowerCase('id-ID') === entry.salesName.toLocaleLowerCase('id-ID');
          var existingIsCanonical = existing && existing.rawSalesName && existing.rawSalesName.toLocaleLowerCase('id-ID') === existing.salesName.toLocaleLowerCase('id-ID');
          if (!existing || (entryIsCanonical && !existingIsCanonical)) chosen.set(identity, entry);
        });
        return Array.from(chosen.values());
      }

      if (mode === 'bulan') {
        if (activeSalesKey) {
          var matchingTargetEntries = targetEntries.filter(function (entry) {
            return entry.period === periode && (matchesSelectedSales(entry.salesName, activeSalesKey) || entry.salesId === activeSalesKey);
          });
          chooseOnePerSalesAndPeriod(matchingTargetEntries).forEach(addTarget);
          if (!matchingTargetEntries.length && Object.prototype.hasOwnProperty.call(targets, activeSalesKey + '|' + periode)) {
            addTarget(targetEntries.find(function (entry) { return entry.key === activeSalesKey + '|' + periode; }));
          }
        } else {
          chooseOnePerSalesAndPeriod(targetEntries.filter(function (entry) { return entry.period === periode; })).forEach(addTarget);
        }
      } else {
        var startMonth = pContext.dari.slice(0, 7);
        var endMonth = pContext.sampai.slice(0, 7);
        var inRangeTargets = targetEntries.filter(function (entry) {
          return entry.period >= startMonth && entry.period <= endMonth && (!activeSalesKey || matchesSelectedSales(entry.salesName, activeSalesKey) || entry.salesId === activeSalesKey);
        });
        chooseOnePerSalesAndPeriod(inRangeTargets).forEach(addTarget);
      }
    }

    if (hasSetTarget && hasUnsetTarget) targetStatus = 'incomplete';
    else if (hasSetTarget) targetStatus = 'set';
    else if (hasUnsetTarget) targetStatus = 'not_set';

    // Revisi 4 Des: target periode = akumulasi target bulanan yang tersedia
    // (bulan tanpa target dilewati), sehingga YTD tetap punya achievement.
    var targetPartial = targetStatus === 'incomplete';
    if (targetPartial) targetStatus = 'set';
    var achievementPct = targetStatus === 'set' && targetValue > 0 ? +((totalQty / targetValue) * 100).toFixed(2) : null;
    var useOfficialCollection = collectionTargetEntries > 0 && officialCollectionCount === collectionTargetEntries && officialCollectionTarget > 0;
    var collectionResult = useOfficialCollection
      ? { realisasi: totalPayments, target: officialCollectionTarget, pct: +((totalPayments / officialCollectionTarget) * 100).toFixed(2) }
      : collectionAchievement(totalPayments, periodBisaDitagihkan + periodBelumJatuhTempo);

    return {
      role: role,
      salesScope: activeSalesKey || 'all',
      period: pContext,
      totalQty: totalQty,
      totalDataTerinput: inRangeInvoices.length,
      totalInvoicesInScope: orderInvoices.length,
      revenue: totalRevenue,
      penyelesaianLain: totalSettlement,
      pembayaranMasuk: totalPayments,
      paymentDataAvailable: paymentBasis !== 'unavailable',
      paymentBasis: paymentBasis,
      paymentMissingDetailsCount: paymentMissingDetailsCount,
      paymentTransactions: paymentTransactions,
      paymentOriginTotals: paymentOriginTotals,
      qtyItemTerjual: qtyItemTerjual,
      totalCurrentPicInvoicesInScope: currentPicInvoices.length,
      currentPicInvoiceCount: currentPicInvoicesInRange.length,
      currentPicInvoicePortfolioCount: currentPicInvoicePortfolioCount,
      currentPicPortfolioQty: currentPicPortfolioQty,
      currentPicPortfolioOwnOrderCount: currentPicPortfolioOwnOrderCount,
      currentPicPortfolioOwnOrderQty: currentPicPortfolioOwnOrderQty,
      currentPicPortfolioOtherOrderCount: currentPicPortfolioOtherOrderCount,
      currentPicPortfolioOtherOrderQty: currentPicPortfolioOtherOrderQty,
      currentPicPortfolioStoreCount: currentPicPortfolioStores.size,
      currentPicStatusInvoiceCounts: statusInvoiceCounts,
      portfolioAsOf: portfolioAsOf,
      currentPicNilaiInvoice: currentPicInvoiceValue,
      bisaDitagihkan: bisaDitagihkan,
      belumJatuhTempo: belumJatuhTempo,
      totalOutstanding: totalOutstanding,
      periodBisaDitagihkan: periodBisaDitagihkan,
      periodBelumJatuhTempo: periodBelumJatuhTempo,
      periodTotalOutstanding: periodBisaDitagihkan + periodBelumJatuhTempo,
      periodPartialOutstanding: periodPartialOutstanding,
      periodPartialCount: periodPartialCount,
      periodOutstandingRange: { dari: pContext.dari, sampai: periodOutstandingTo },
      invoiceOutstandingCount: invoiceOutstandingCount,
      invoiceTerlambatCount: invoiceTerlambatCount,
      tokoUnikCount: uniqueStores.size,
      target: targetStatus === 'set' ? targetValue : null,
      targetPartial: targetPartial,
      targetStatus: targetStatus,
      achievement: achievementPct,
      // Revisi 02 Des #6: Collection = uang masuk pada periode dibanding total tagihan
      // yang menjadi tanggung jawab cakupan ini (uang masuk + sisa outstanding PIC).
      collectionTarget: collectionResult.target,
      collectionAchievement: collectionResult.pct,
      collectionTargetOfficial: useOfficialCollection,
      averageAchievement: averageOf([achievementPct, collectionResult.pct])
    };
  }

  // Cross-Sales Comparison (Admin Only)
  function calculateComparison(invoices, targets, options) {
    options = options || {};
    var pContext = resolvePeriod(options.periode, options.mode, options.snapshot, options.startDate, options.endDate);
    var metric = options.metric || 'qty';

    var salesMap = {};
    if (options.role === 'sales_manager') {
      MANAGER_SCOPE_SALES.forEach(function (sales) { salesMap[sales.name] = []; });
    }
    invoices.forEach(function (i) {
      var names = new Set([getOrderSalesName(i), getCurrentSalesName(i)].filter(function (name) {
        return name && name.toLocaleLowerCase('id-ID') !== 'no sales';
      }));
      names.forEach(function (sName) {
        if (options.role === 'sales_manager' && !isManagerScopeName(sName)) return;
        if (!salesMap[sName]) salesMap[sName] = [];
        salesMap[sName].push(i);
      });
    });
    (options.role === 'sales_manager' ? (options.scopedCollectionPayments || []) : (options.paymentLedger || [])).forEach(function (payment) {
      var collector = canonicalSalesName(payment.salesName || payment.sales_name || '');
      if (options.role === 'sales_manager' && !isManagerScopeName(collector)) return;
      if (collector && !salesMap[collector]) salesMap[collector] = [];
    });

    var rows = [];
    for (var sName in salesMap) {
      var sSummary = calculateSummary(invoices, targets, {
        role: options.role === 'sales_manager' ? 'sales_manager' : 'sales',
        userSales: sName,
        selectedSales: sName,
        mode: options.mode,
        periode: options.periode,
        snapshot: options.snapshot,
        salesMonthlyMetrics: options.salesMonthlyMetrics,
        paymentLedger: options.paymentLedger,
        scopedCollectionPayments: options.scopedCollectionPayments,
        scopedCollectionPaymentBasis: options.scopedCollectionPaymentBasis,
        startDate: options.startDate,
        endDate: options.endDate
      });

      var val = 0;
      if (metric === 'qty') val = sSummary.totalQty;
      else if (metric === 'revenue') val = sSummary.revenue;
      else if (metric === 'pembayaran') val = sSummary.paymentDataAvailable ? sSummary.pembayaranMasuk : null;
      else if (metric === 'outstanding') val = sSummary.totalOutstanding;

      rows.push({
        sales: sName,
        value: val == null ? 0 : val,
        qty: sSummary.totalQty,
        revenue: sSummary.revenue,
        pembayaran: sSummary.pembayaranMasuk,
        outstanding: sSummary.totalOutstanding,
        target: sSummary.target,
        achievement: sSummary.achievement,
        summary: sSummary
      });
    }

    rows.sort(function (a, b) {
      return b.value - a.value;
    });

    var maxValue = rows.length > 0 ? Math.max.apply(null, rows.map(function (r) { return r.value; })) : 1;

    return {
      metric: metric,
      period: pContext,
      maxValue: maxValue || 1,
      rows: rows
    };
  }

  function calculateMonthlyQtyBars(invoices, options) {
    options = options || {};
    var scoped = filterByAttribution(invoices, 'order', options.role, options.userSales, options.selectedSales);
    var monthly = {};

    scoped.forEach(function (i) {
      var dStr = i.invoice_date || i.date || i.tanggal || i.d;
      if (!dStr) return;
      var m = dStr.slice(0, 7);
      var q = Number(i.qty != null ? i.qty : (i.q || 0));
      monthly[m] = (monthly[m] || 0) + q;
    });

    var sortedMonths = Object.keys(monthly).sort();
    var maxQty = sortedMonths.length > 0 ? Math.max.apply(null, sortedMonths.map(function (m) { return monthly[m]; })) : 1;

    return sortedMonths.map(function (m) {
      return {
        month: m,
        qty: monthly[m],
        heightPct: +(monthly[m] / maxQty * 100).toFixed(1)
      };
    });
  }

  var Engine = {
    evaluateInvoiceState: evaluateInvoiceState,
    statusLabel: statusLabel,
    isCancelledInvoice: isCancelledInvoice,
    computeDataDate: computeDataDate,
    setDataDate: setDataDate,
    isDueOrLate: isDueOrLate,
    resolvePeriod: resolvePeriod,
    filterByScope: filterByScope,
    filterByAttribution: filterByAttribution,
    getCurrentSalesName: getCurrentSalesName,
    getOrderSalesName: getOrderSalesName,
    getPaymentSalesName: getPaymentSalesName,
    canonicalSalesName: canonicalSalesName,
    isAruActiveSalesName: isAruActiveSalesName,
    ARU_TEAM_KEY: ARU_TEAM_KEY,
    isAruTeamSelection: isAruTeamSelection,
    matchesSelectedSales: matchesSelectedSales,
    collectionAchievement: collectionAchievement,
    isManagerScopeName: isManagerScopeName,
    getManagerScopeSalesNames: function () { return MANAGER_SCOPE_SALES.map(function (sales) { return sales.name; }); },
    getAruActiveSalesNames: function () { return ARU_ACTIVE_SALES.map(function (sales) { return sales.name; }); },
    isAruGeneralInvoice: isAruGeneralInvoice,
    calculateSummary: calculateSummary,
    calculateComparison: calculateComparison,
    calculateMonthlyQtyBars: calculateMonthlyQtyBars
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
  }
  root.FADE_ENGINE = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
