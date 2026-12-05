(function (root) {
  'use strict';

  var SHEET_DEFS = [
    { name: 'Invoice_Collection', headers: ['Invoice_ID', 'Tanggal_Invoice', 'Periode', 'Client_ID', 'Nama_Toko', 'Sales_Historis\n(Cilent Onboard)', 'Sales_Saat_Ini\n(PIC saat ini)', 'Sales_KPI_Order', 'Sales_KPI_Pembayaran', 'KPI_ID QTY', 'Qty_PCS', 'Revenue_IDR', 'Terbayar_IDR', 'Penyelesaian_Lain_IDR', 'Outstanding_IDR', 'Status_Bayar', 'Jatuh_Tempo', 'Hari_Terlambat', 'KPI_ID Pembayaran', 'Tgl_Bayar_Terakhir', 'Jenis_Partner', 'Status_Akun', 'Qty_Gratis_PCS', 'Rincian_Produk', 'Client_Unik_Flag', 'PIC_Performance', 'Keterangan'] },
    { name: 'Invoice_Detail', headers: ['Invoice_ID', 'Tanggal_Invoice', 'Client_ID', 'Nama_Toko', 'Sales_Saat_Ini', 'Jenis_Transaksi', 'SKU', 'Nama_Produk', 'Kategori', 'Status_Baris', 'Qty', 'Harga_Satuan_IDR', 'Net_IDR', 'Potongan_Baris_IDR', 'Catatan', 'Alokasi_Diskon_Faktur_IDR', 'Net_Setelah_Diskon_Faktur_IDR', 'Sales_KPI_Order', 'KPI_ID QTY'] },
    { name: 'Sales_Monthly', headers: ['KPI_ID', 'Periode', 'Sales', 'Jenis_Sales', 'Target_PCS', 'Qty_Terjual', 'Achievement', 'Gap_PCS', 'Revenue_IDR', 'Terbayar_IDR', 'Outstanding_IDR', 'Invoice_Count', 'Client_Count', 'Target_Collection_IDR'] },
    { name: 'Client_Reward_Tracking', headers: ['Reward_ID', 'Nama_Toko', 'Invoice_ID_Utama', 'Nomor_Invoice_Terkait', 'Jumlah_Invoice', 'PIC_Collection', 'Bulan_Program', 'Bulan_Invoice_Sumber', 'Nilai_Invoice_Sumber_IDR', 'Qty_Device', 'Qty_Liquid', 'Qty_Cartridge', 'Rebate_Toko_IDR', 'Insentif_Vaporista_IDR', 'Xtra_Incentive_IDR', 'Total_Reward_IDR', 'Status_Reward_Sumber', 'Invoice_Ditemukan', 'Outstanding_Invoice_IDR', 'Tanggal_Pelunasan', 'Jadwal_Pencairan', 'Status_Reward_Untuk_Sales', 'Catatan_Status', 'Tanggal_Cair_Aktual', 'Metode_Reward', 'Catatan_Sumber', 'Tab_Referensi', 'Cutoff_Accurate', 'Pesan_Ke_Client', 'Jenis_Partner', 'Client_ID'] },
    { name: 'Consignment_Saldo', headers: ['Client_ID', 'Nama_Toko', 'Sales Historis ( Cilent Onboard )', 'Sales_Saat_Ini_PIC', 'SKU', 'Nama_Produk', 'Kategori', 'Qty_Titip', 'Qty_Terbayar', 'Qty_Retur_Rusak', 'Qty_Sisa', 'Subtotal_Sisa_IDR', 'Qty_Hitung_Fisik', 'Selisih_Fisik_vs_Sisa', 'Status_Stok', 'Catatan'] }
  ];

  function value(row, camel, snake, fallback) {
    if (row && row[camel] != null) return row[camel];
    if (row && snake && row[snake] != null) return row[snake];
    return fallback == null ? '' : fallback;
  }
  function normalizeHeader(value) {
    var key = String(value == null ? '' : value).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (key === 'sales_saat_ini_pic' || key === 'sales_current_pic') return 'sales_saat_ini';
    return key;
  }
  function sourceOr(row, fallback, outputHeaders, preferFallback) {
    if (!Array.isArray(row && row.sourceRow) || !row.sourceRow.length) return fallback;
    if (!Array.isArray(row.sourceHeaders) || !Array.isArray(outputHeaders)) return row.sourceRow.slice(0, fallback.length);
    var prefer = new Set(preferFallback || []);
    var sourceIndexes = new Map();
    row.sourceHeaders.forEach(function (header, index) {
      var key = normalizeHeader(header);
      if (key && !sourceIndexes.has(key)) sourceIndexes.set(key, index);
    });
    return outputHeaders.map(function (header, index) {
      if (prefer.has(index)) return fallback[index];
      var sourceIndex = sourceIndexes.get(normalizeHeader(header));
      return sourceIndex == null || sourceIndex >= row.sourceRow.length ? fallback[index] : row.sourceRow[sourceIndex];
    });
  }
  function invoiceFallback(invoice) {
    var id = value(invoice, 'id', 'invoice_id');
    var orderSales = value(invoice, 'salesKpiOrder', 'sales_kpi_order', value(invoice, 'salesKpi', 'sales_kpi'));
    var paySales = value(invoice, 'salesKpiPembayaran', 'sales_kpi_pembayaran');
    var invDate = value(invoice, 'date', 'invoice_date');
    var lastDate = value(invoice, 'lastPaymentDate', 'last_payment_date');
    var period = String(invDate || '').slice(0, 7);
    var paymentPeriod = String(lastDate || '').slice(0, 7);
    return [id, invDate, period, value(invoice, 'storeId', 'store_id'), value(invoice, 'storeName', 'store_name'), value(invoice, 'salesHistoris', 'sales_historis'), value(invoice, 'salesSaatIni', 'sales_saat_ini', value(invoice, 'salesName', 'sales_name')), orderSales, paySales,
      period && orderSales ? period + '|' + orderSales : '', value(invoice, 'qty', 'qty'), value(invoice, 'invoiceTotal', 'invoice_total'), value(invoice, 'paidTotal', 'paid_total'), value(invoice, 'otherSettlement', 'other_settlement'), value(invoice, 'outstanding', 'outstanding'), value(invoice, 'status', 'payment_status'), value(invoice, 'dueDate', 'due_date'), '', paymentPeriod && paySales ? paymentPeriod + '|' + paySales : '', lastDate,
      value(invoice, 'jenisPartner', 'partner_type'), value(invoice, 'statusAkun', 'account_status'), value(invoice, 'qtyGratis', 'qty_free'), value(invoice, 'rincianProduk', 'rincian_produk', value(invoice, 'productName', 'product_name')), '', value(invoice, 'picPerformance', 'pic_performance', value(invoice, 'salesSaatIni', 'sales_saat_ini')), value(invoice, 'keterangan', 'keterangan')];
  }
  function detailRows(invoices) {
    var rows = [];
    invoices.forEach(function (invoice) {
      (invoice.productItems || []).forEach(function (item) {
        var fallback = [value(invoice, 'id', 'invoice_id'), value(invoice, 'date', 'invoice_date'), value(invoice, 'storeId', 'store_id'), value(invoice, 'storeName', 'store_name'), value(invoice, 'salesSaatIni', 'sales_saat_ini', value(invoice, 'salesName', 'sales_name')), item.transactionType || 'Reguler', item.sku, item.name, item.category, item.status, item.qty, item.unitPrice, item.subtotal, item.discount, item.note, value(item, 'invoiceDiscountAllocation', 'alokasi_diskon_faktur_idr'), value(item, 'netAfterInvoiceDiscount', 'net_setelah_diskon_faktur_idr'), value(item, 'salesKpiOrder', 'sales_kpi_order', value(invoice, 'salesKpiOrder', 'sales_kpi_order')), value(item, 'kpiIdQty', 'kpi_id_qty')];
        rows.push(sourceOr(item, fallback, SHEET_DEFS[1].headers, Array.from({ length: 19 }, function (_, index) { return index; })));
      });
    });
    return rows;
  }
  function salesMonthlyRows(metrics, targets) {
    var targetMap = targets || {};
    return metrics.map(function (metric) {
      var key = metric.key || (metric.salesId + '|' + metric.period);
      var target = Object.prototype.hasOwnProperty.call(targetMap, key) ? targetMap[key] : null;
      var fallback = [key, metric.period, metric.salesName, '', metric.targetSet === false ? '' : target, metric.qty, '', '', metric.revenue, metric.paid, metric.outstanding, metric.invoiceCount, metric.clientCount, metric.targetCollection != null ? metric.targetCollection : ''];
      return sourceOr(metric, fallback, SHEET_DEFS[2].headers, [0, 1, 2, 4, 5, 8, 9, 10, 11, 12]);
    });
  }
  function rewardFallback(reward) {
    return [value(reward, 'rewardId', 'reward_id', value(reward, 'id', 'id')), value(reward, 'storeName', 'store_name'), value(reward, 'primaryInvoiceId', 'primary_invoice_id'), value(reward, 'relatedInvoiceIds', 'related_invoice_ids'), value(reward, 'invoiceCount', 'invoice_count'), value(reward, 'collectionPic', 'collection_pic'), value(reward, 'programMonth', 'program_month'), value(reward, 'sourceInvoiceMonth', 'source_invoice_month'), value(reward, 'sourceInvoiceValue', 'source_invoice_value'), value(reward, 'qtyDevice', 'qty_device'), value(reward, 'qtyLiquid', 'qty_liquid'), value(reward, 'qtyCartridge', 'qty_cartridge'), value(reward, 'storeRebate', 'store_rebate'), value(reward, 'vaporistIncentive', 'vaporist_incentive'), value(reward, 'extraIncentive', 'extra_incentive'), value(reward, 'totalReward', 'total_reward'), value(reward, 'sourceStatus', 'source_status'), value(reward, 'invoiceMatchCount', 'invoice_match_count'), value(reward, 'outstanding', 'outstanding'), value(reward, 'paidDate', 'paid_date'), value(reward, 'payoutSchedule', 'payout_schedule'), value(reward, 'salesStatus', 'sales_status'), value(reward, 'statusNote', 'status_note'), value(reward, 'payoutDate', 'payout_date'), value(reward, 'rewardMethod', 'reward_method'), value(reward, 'sourceNote', 'source_note'), '', '', '', value(reward, 'jenisPartner', 'partner_type'), value(reward, 'clientId', 'client_id')];
  }
  function consignmentFallback(row) {
    return [value(row, 'clientId', 'client_id'), value(row, 'storeName', 'store_name'), value(row, 'salesHistoris', 'sales_historis'), value(row, 'salesName', 'sales_name'), value(row, 'sku', 'sku'), value(row, 'productName', 'product_name'), value(row, 'category', 'category'), value(row, 'qtyConsigned', 'qty_consigned'), value(row, 'qtyPaid', 'qty_paid'), value(row, 'qtyReturned', 'qty_returned'), value(row, 'qtyRemaining', 'qty_remaining'), value(row, 'remainingValue', 'remaining_value'), value(row, 'physicalQty', 'physical_qty'), '', value(row, 'stockStatus', 'stock_status'), value(row, 'sourceNote', 'source_note')];
  }

  var NUMBER_COLUMNS = {
    Invoice_Collection: [10, 11, 12, 13, 14, 17, 22, 24],
    Invoice_Detail: [10, 11, 12, 13],
    Sales_Monthly: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    Client_Reward_Tracking: [4, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18],
    Consignment_Saldo: [7, 8, 9, 10, 11, 12, 13]
  };
  var DATE_COLUMNS = {
    Invoice_Collection: [1, 16, 19],
    Invoice_Detail: [1],
    Client_Reward_Tracking: [19, 20, 23, 27]
  };
  function dateString(value) {
    if (typeof value === 'number' || /^\d{4,6}(?:\.\d+)?$/.test(String(value || ''))) {
      var day = Math.floor(Number(value));
      if (day > 20000 && day < 80000) return new Date(Date.UTC(1899, 11, 30) + day * 86400000).toISOString().slice(0, 10);
    }
    if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString().slice(0, 10);
    return value;
  }
  function normalizeSheetRows(name, rows) {
    var numeric = NUMBER_COLUMNS[name] || [];
    var dates = DATE_COLUMNS[name] || [];
    return rows.map(function (row, rowIndex) {
      if (rowIndex === 0) return row;
      return row.map(function (cell, colIndex) {
        if (cell == null || cell === '') return '';
        if (dates.indexOf(colIndex) >= 0) return dateString(cell);
        if (numeric.indexOf(colIndex) >= 0) {
          if (typeof cell === 'number') return cell;
          var parsed = Number(String(cell).replace(/,/g, ''));
          if (Number.isFinite(parsed)) return parsed;
        }
        return cell;
      });
    });
  }
  function numeric(value) { var result = Number(value); return Number.isFinite(result) ? result : 0; }
  function addFormulas(name, rows) {
    for (var i = 1; i < rows.length; i++) {
      var row = rows[i], excelRow = i + 1;
      if (name === 'Invoice_Collection') {
        var outstanding = Math.max(0, numeric(row[11]) - numeric(row[12]) - numeric(row[13]));
        row[14] = { formula: 'IF(A' + excelRow + '="","",MAX(0,L' + excelRow + '-M' + excelRow + '-N' + excelRow + '))', value: outstanding };
        row[15] = { formula: 'IF(A' + excelRow + '="","",IF(O' + excelRow + '=0,"Lunas",IF(M' + excelRow + '+N' + excelRow + '>0,"Sebagian Terbayar","Belum Bayar")))', value: outstanding <= 0 ? 'Lunas' : (numeric(row[12]) + numeric(row[13]) > 0 ? 'Sebagian Terbayar' : 'Belum Bayar') };
        var overdue = '';
        if (row[0] && row[16] && outstanding > 0) {
          var due = new Date(String(row[16]).slice(0, 10) + 'T00:00:00Z');
          if (!isNaN(due.getTime())) overdue = Math.max(0, Math.floor((Date.now() - due.getTime()) / 86400000));
        }
        row[17] = { formula: 'IF(OR(A' + excelRow + '="",Q' + excelRow + '="",O' + excelRow + '=0),"",MAX(0,TODAY()-Q' + excelRow + '))', value: overdue };
      } else if (name === 'Invoice_Detail') {
        row[13] = { formula: 'IF(OR(A' + excelRow + '="",M' + excelRow + '=""),"",MAX(0,K' + excelRow + '*L' + excelRow + '-M' + excelRow + '))', value: Math.max(0, numeric(row[10]) * numeric(row[11]) - numeric(row[12])) };
      } else if (name === 'Sales_Monthly') {
        row[0] = { formula: 'IF(OR(B' + excelRow + '="",C' + excelRow + '=""),"",B' + excelRow + '&"|"&C' + excelRow + ')', value: row[1] && row[2] ? String(row[1]) + '|' + String(row[2]) : '' };
        row[6] = { formula: 'IF(OR(E' + excelRow + '="",E' + excelRow + '=0),"",F' + excelRow + '/E' + excelRow + ')', value: row[4] === '' || numeric(row[4]) === 0 ? '' : numeric(row[5]) / numeric(row[4]) };
        row[7] = { formula: 'IF(E' + excelRow + '="","",F' + excelRow + '-E' + excelRow + ')', value: row[4] === '' ? '' : numeric(row[5]) - numeric(row[4]) };
      } else if (name === 'Consignment_Saldo') {
        var remaining = Math.max(0, numeric(row[7]) - numeric(row[8]) - numeric(row[9]));
        var variance = row[12] === '' ? '' : numeric(row[12]) - remaining;
        var stockStatus = row[0] ? (row[12] === '' ? 'Belum Dihitung' : (variance !== 0 ? 'Perlu Cek' : (remaining === 0 ? 'Habis' : 'Sesuai'))) : '';
        row[10] = { formula: 'IF(A' + excelRow + '="","",MAX(0,H' + excelRow + '-I' + excelRow + '-J' + excelRow + '))', value: remaining };
        row[13] = { formula: 'IF(OR(A' + excelRow + '="",M' + excelRow + '=""),"",M' + excelRow + '-K' + excelRow + ')', value: variance };
        row[14] = { formula: 'IF(A' + excelRow + '="","",IF(M' + excelRow + '="","Belum Dihitung",IF(N' + excelRow + '<>0,"Perlu Cek",IF(K' + excelRow + '=0,"Habis","Sesuai"))))', value: stockStatus };
      }
    }
    return rows;
  }

  function build(store) {
    var invoices = store.getInvoices() || [];
    var rewards = store.getRewards() || [];
    var targets = store.getTargets() || {};
    var monthly = store.getSalesMonthlyMetrics() || [];
    var consignment = store.getConsignmentBalances() || [];
    var rows = [
      [SHEET_DEFS[0].headers].concat(invoices.map(function (row) { return sourceOr(row, invoiceFallback(row), SHEET_DEFS[0].headers, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25]); })),
      [SHEET_DEFS[1].headers].concat(detailRows(invoices)),
      [SHEET_DEFS[2].headers].concat(salesMonthlyRows(monthly, targets)),
      [SHEET_DEFS[3].headers].concat(rewards.map(rewardFallback.bind(null)).map(function (fallback, index) { return sourceOr(rewards[index], fallback, SHEET_DEFS[3].headers, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 29, 30]); })),
      [SHEET_DEFS[4].headers].concat(consignment.map(function (row) { return sourceOr(row, consignmentFallback(row), SHEET_DEFS[4].headers, [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15]); }))
    ];
    return SHEET_DEFS.map(function (sheet, index) {
      return { name: sheet.name, rows: addFormulas(sheet.name, normalizeSheetRows(sheet.name, rows[index])) };
    });
  }

  root.FADE_MASTER_EXPORTER = { build: build };
})(typeof globalThis !== 'undefined' ? globalThis : this);
