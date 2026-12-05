(function (root) {
  'use strict';

  function normalizeHeader(value) {
    var normalized = String(value == null ? '' : value).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return normalized === 'sales_saat_ini_pic' || normalized === 'sales_current_pic' ? 'sales_saat_ini' : normalized;
  }

  function normalizeName(value) {
    var name = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
    if (name.toLocaleLowerCase('id-ID') === 'roland') name = 'Ronald';
    if (name.toLocaleLowerCase('id-ID') === 'sales_roland') name = 'sales_ronald';
    return name.toLocaleLowerCase('id-ID');
  }

  var KNOWN_SALES_IDS = {
    aru: 'SLS-ARU', ismail: 'SLS-ISM', nurdin: 'SLS-NUR', niko: 'SLS-NIK',
    dimas: 'SLS-DIM', aryo: 'SLS-ARY', risma: 'SLS-RIS', ronald: 'SLS-ROL',
    roland: 'SLS-ROL', akim: 'SLS-AKI', aldy: 'SLS-ALD', mey: 'SLS-MEY',
    rudin: 'SLS-NUR', 'sales bandung (tba)': 'SLS-TBA' // "Rudin" = salah tulis Nurdin
  };
  var KNOWN_SALES_USERNAMES = {
    aru: 'sm_fade', ismail: 'sales_ismail', nurdin: 'sales_nurdin', niko: 'sales_niko',
    dimas: 'sales_dimas', aryo: 'sales_aryo', risma: 'sales_risma', ronald: 'sales_ronald',
    roland: 'sales_ronald', akim: 'sales_akim', aldy: 'sales_aldy', mey: 'sales_mey',
    rudin: 'sales_nurdin'
  };
  var HISTORICAL_SALES = new Set(['ismail', 'dimas', 'aryo', 'risma', 'mey']);

  function generatedSalesId(name) {
    var normalized = normalizeName(name);
    var hash = 2166136261;
    for (var i = 0; i < normalized.length; i++) {
      hash ^= normalized.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'SLS-X-' + (hash >>> 0).toString(36).toUpperCase();
  }

  function buildSalesMap(salesList) {
    var map = new Map();
    var priorities = new Map();
    Object.keys(KNOWN_SALES_IDS).forEach(function (name) {
      map.set(normalizeName(name), KNOWN_SALES_IDS[name]);
    });
    (salesList || []).forEach(function (sales) {
      if (!sales || !sales.id) return;
      [sales.name, sales.salesName, sales.username].forEach(function (name) {
        var key = normalizeName(name);
        if (!key) return;
        var canonicalLabel = normalizeName(sales.name) === key;
        var priority = canonicalLabel && String(sales.name || '').trim().toLocaleLowerCase('id-ID') === 'ronald' ? 3 : (canonicalLabel ? 2 : 1);
        if (!priorities.has(key) || priority > priorities.get(key)) {
          map.set(key, sales.id);
          priorities.set(key, priority);
        }
      });
    });
    return map;
  }

  function buildSalesRoster(workbookRows, salesList) {
    var names = new Map();
    var existing = Array.isArray(salesList) ? salesList : [];
    function addName(value) {
      var name = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
      var key = normalizeName(name);
      if (!key || key === 'no sales') return;
      names.set(key, key === 'roland' ? 'Ronald' : name);
    }
    function collect(sheetName, required, fields) {
      var rows = workbookRows && workbookRows[sheetName];
      if (!Array.isArray(rows)) return;
      var header = findHeader(rows, required);
      if (!header) return;
      fields.forEach(function (field) {
        var index = header.indexes[field];
        if (index == null) return;
        for (var i = header.rowIndex + 1; i < rows.length; i++) addName(rows[i] && rows[i][index]);
      });
    }
    collect('Invoice_Collection', ['invoice_id'], ['sales_historis', 'sales_saat_ini', 'sales_kpi_order', 'sales_kpi_pembayaran', 'sales_kpi', 'pic_performance']);
    collect('Sales_Monthly', ['sales'], ['sales']);
    collect('Consignment_Saldo', ['client_id'], ['sales_saat_ini']);
    collect('Client_Reward_Tracking', ['reward_id'], ['pic_collection']);
    collect('Payment_Ledger', ['sales_penagih'], ['sales_penagih']);

    var existingById = new Map(existing.map(function (sales) { return [String(sales.id || ''), sales]; }));
    var salesMap = buildSalesMap(existing);
    return Array.from(names.entries()).map(function (entry) {
      var key = entry[0];
      var name = entry[1];
      var id = salesMap.get(key) || KNOWN_SALES_IDS[key] || generatedSalesId(name);
      var current = existingById.get(id);
      return Object.assign({}, current || {}, {
        id: id,
        name: name,
        username: (current && current.username) || KNOWN_SALES_USERNAMES[key] || ('sales_' + key.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')),
        active: current && current.active != null ? current.active : Boolean(KNOWN_SALES_IDS[key] && !HISTORICAL_SALES.has(key)),
        targetMonthly: current && current.targetMonthly != null ? current.targetMonthly : 0,
        data: current && current.data ? current.data : {}
      });
    });
  }

  function findHeader(rows, required) {
    for (var i = 0; i < Math.min(rows.length, 10); i++) {
      var row = rows[i] || [];
      var indexes = {};
      row.forEach(function (value, index) { indexes[normalizeHeader(value)] = index; });
      if (required.every(function (key) { return indexes[key] != null; })) return { rowIndex: i, indexes: indexes };
    }
    return null;
  }

  function prepareInvoiceRows(rawRows, salesList) {
    if (!Array.isArray(rawRows)) throw new Error('Sheet Invoice_Collection tidak terbaca.');
    var rows = rawRows.map(function (row) { return Array.isArray(row) ? row.slice() : []; });
    var header = findHeader(rows, ['invoice_id']);
    if (!header) return rows;
    var salesMap = buildSalesMap(salesList);
    var salesNameIndex = header.indexes.sales_saat_ini;
    var salesIdIndex = header.indexes.sales_id;
    if (salesNameIndex == null) {
      return rows;
    }
    if (salesIdIndex == null) {
      salesIdIndex = rows[header.rowIndex].length;
      rows[header.rowIndex][salesIdIndex] = 'Sales_ID';
    }
    for (var i = header.rowIndex + 1; i < rows.length; i++) {
      var row = rows[i];
      if (!row || !row.some(function (value) { return String(value == null ? '' : value).trim() !== ''; })) continue;
      var existingSalesId = String(row[salesIdIndex] == null ? '' : row[salesIdIndex]).trim();
      var mappedExistingId = salesMap.get(normalizeName(existingSalesId));
      var salesName = normalizeName(row[salesNameIndex]);
      var mappedCurrentId = salesMap.get(salesName) || (salesName && salesName !== 'no sales' ? generatedSalesId(row[salesNameIndex]) : '');
      if (salesName === 'no sales') {
        row[salesIdIndex] = '';
        continue;
      }
      var existingIdIsKnown = !!mappedExistingId || (existingSalesId && (salesList || []).some(function (sales) { return sales && String(sales.id || '') === existingSalesId; }));
      var existingCanonicalId = mappedExistingId || (existingIdIsKnown ? existingSalesId : '');
      row[salesIdIndex] = mappedCurrentId || (existingIdIsKnown ? existingCanonicalId : '');
    }
    return rows;
  }

  function parseMonth(value) {
    var raw = String(value == null ? '' : value).trim();
    var match = raw.match(/^(\d{4})[-/](\d{1,2})(?:[-/].*)?$/);
    if (match) {
      var month = Number(match[2]);
      if (month >= 1 && month <= 12) return match[1] + '-' + String(month).padStart(2, '0');
    }
    if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
      var date = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(raw)) * 86400000);
      return date.toISOString().slice(0, 7);
    }
    if (root.FADE_VALIDATOR && typeof root.FADE_VALIDATOR.parseDateIso === 'function') {
      var iso = root.FADE_VALIDATOR.parseDateIso(raw);
      if (iso) return iso.slice(0, 7);
    }
    return null;
  }

  function parseSalesTargets(rawRows, salesList) {
    if (!Array.isArray(rawRows)) return null;
    var header = findHeader(rawRows, ['periode', 'sales', 'target_pcs']);
    if (!header) throw new Error('Header Periode, Sales, atau Target_PCS tidak ditemukan di Sales_Monthly.');

    var salesMap = buildSalesMap(salesList);
    var targetsByKey = new Map();
    var issues = [];
    var blankTargetRows = [];
    var blankMetricRows = {};
    var metricHeaders = ['qty_terjual', 'revenue_idr', 'terbayar_idr', 'outstanding_idr', 'invoice_count', 'client_count'];
    var absentMetricHeaders = metricHeaders.filter(function (field) { return header.indexes[field] == null; });
    if (absentMetricHeaders.length) issues.push('Sales_Monthly header: kolom ' + absentMetricHeaders.join(', ') + ' tidak ditemukan; nilai lama dipertahankan bila tersedia.');
    for (var i = header.rowIndex + 1; i < rawRows.length; i++) {
      var row = rawRows[i] || [];
      if (!row.some(function (value) { return String(value == null ? '' : value).trim() !== ''; })) continue;
      var name = String(row[header.indexes.sales] || '').trim();
      var salesId = salesMap.get(normalizeName(name)) || (name ? generatedSalesId(name) : '');
      var period = parseMonth(row[header.indexes.periode]);
      var rawTarget = row[header.indexes.target_pcs];
      var targetSet = rawTarget != null && String(rawTarget).trim() !== '';
      var rowIssues = [];
      if (!salesId) rowIssues.push('nama Sales kosong');
      if (!period) rowIssues.push('nilai Periode tidak valid');
      if (rowIssues.length) {
        issues.push('baris ' + (i + 1) + (name ? ' (' + name + (period ? ', ' + period : '') + ')' : '') + ': ' + rowIssues.join('; '));
        continue;
      }
      var target = targetSet ? root.FADE_VALIDATOR.parseNumber(rawTarget) : null;
      if (targetSet && (target == null || target < 0 || !Number.isInteger(target))) {
        issues.push('baris ' + (i + 1) + ' (' + name + ', ' + period + '): Target_PCS harus berupa bilangan bulat nol atau lebih');
        continue;
      }
      if (!targetSet) blankTargetRows.push(i + 1);
      var key = salesId + '|' + period;
      if (targetsByKey.has(key)) issues.push('baris ' + (i + 1) + ': target ID ' + key + ' muncul lebih dari sekali; baris terakhir dipakai');
      function metric(headerName) {
        var index = header.indexes[headerName];
        if (index == null) return null;
        var rawValue = row[index];
        var parsed = root.FADE_VALIDATOR.parseNumber(rawValue);
        if (rawValue == null || String(rawValue).trim() === '') {
          if (!blankMetricRows[headerName]) blankMetricRows[headerName] = [];
          blankMetricRows[headerName].push(i + 1);
        } else if (parsed == null) {
          issues.push('Sales_Monthly baris ' + (i + 1) + ' (' + name + ', ' + period + '): ' + headerName.toUpperCase() + ' bukan angka; baris metrik perlu diperiksa.');
        }
        return parsed;
      }
      targetsByKey.set(key, {
        key: key,
        target: target,
        targetSet: targetSet,
        salesId: salesId,
        salesName: name,
        period: period,
        data: {
          salesName: name,
          targetSet: targetSet,
          salesType: String(row[header.indexes.jenis_sales] || '').trim(),
          qty: metric('qty_terjual'),
          revenue: metric('revenue_idr'),
          paid: metric('terbayar_idr'),
          outstanding: metric('outstanding_idr'),
          invoiceCount: metric('invoice_count'),
          clientCount: metric('client_count'),
          targetCollection: header.indexes.target_collection_idr == null ? null : root.FADE_VALIDATOR.parseNumber(row[header.indexes.target_collection_idr]),
          sourceRow: row.slice(),
          sourceHeaders: (rawRows[header.rowIndex] || []).slice()
        }
      });
    }
    function rowSample(rows) {
      return rows.slice(0, 10).join(', ') + (rows.length > 10 ? ', …' : '');
    }
    if (false && blankTargetRows.length) {
      issues.push('Sales_Monthly: Target_PCS kosong pada ' + blankTargetRows.length + ' baris (contoh baris ' + rowSample(blankTargetRows) + '); target belum ditetapkan.');
    }
    var metricLabels = {
      qty_terjual: 'Qty_Terjual', revenue_idr: 'Revenue_IDR', terbayar_idr: 'Terbayar_IDR',
      outstanding_idr: 'Outstanding_IDR', invoice_count: 'Invoice_Count', client_count: 'Client_Count'
    };
    Object.keys(blankMetricRows).forEach(function (field) {
      var rows = blankMetricRows[field];
      issues.push('Sales_Monthly: ' + metricLabels[field] + ' kosong pada ' + rows.length + ' baris (contoh baris ' + rowSample(rows) + '); nilai lama dipertahankan bila tersedia.');
    });
    var targets = Array.from(targetsByKey.values());
    targets.warnings = issues;
    return targets;
  }

  function preserveSalesMonthlyValues(targets, existingRows) {
    var previousByKey = new Map((existingRows || []).map(function (row) { return [String(row.key || ''), row]; }));
    return (targets || []).map(function (target) {
      var previous = previousByKey.get(String(target.key || ''));
      if (!previous || !target.data) return target;
      var next = Object.assign({}, target, { data: Object.assign({}, target.data) });
      ['salesType', 'qty', 'revenue', 'paid', 'outstanding', 'invoiceCount', 'clientCount'].forEach(function (field) {
        if ((next.data[field] == null || next.data[field] === '') && previous[field] != null) next.data[field] = previous[field];
      });
      return next;
    });
  }

  function readSheetObjects(rawRows, requiredHeaders) {
    if (!Array.isArray(rawRows)) throw new Error('Sheet tidak terbaca.');
    var header = findHeader(rawRows, requiredHeaders);
    if (!header) throw new Error('Header sheet tidak sesuai dengan Master FADE.');
    return rawRows.slice(header.rowIndex + 1).map(function (row, offset) {
      return { row: row, sourceRow: header.rowIndex + offset + 2 };
    }).filter(function (entry) {
      var row = entry.row;
      return row && row.some(function (value) { return String(value == null ? '' : value).trim() !== ''; });
    }).map(function (entry) {
      var row = entry.row;
      var item = {};
      Object.keys(header.indexes).forEach(function (key) { item[key] = row[header.indexes[key]]; });
      item._sourceRow = entry.sourceRow;
      item._sourceValues = row.slice();
      item._sourceHeaders = (rawRows[header.rowIndex] || []).slice();
      return item;
    });
  }

  function parseInvoiceDetails(rawRows) {
    var items = readSheetObjects(rawRows, ['invoice_id', 'sku', 'qty', 'net_idr']);
    var byInvoice = {};
    var warnings = [];
    var invalidInvoiceIds = new Set();
    var fieldLabels = {
      invoice_id: 'Invoice_ID', sku: 'SKU', qty: 'Qty', net_idr: 'Net_IDR',
      sales_kpi_order: 'Sales_KPI_Order', kpi_id_qty: 'KPI_ID QTY',
      harga_satuan_idr: 'Harga_Satuan_IDR', potongan_baris_idr: 'Potongan_Baris_IDR',
      alokasi_diskon_faktur_idr: 'Alokasi_Diskon_Faktur_IDR',
      net_setelah_diskon_faktur_idr: 'Net_Setelah_Diskon_Faktur_IDR'
    };
    var header = findHeader(rawRows, ['invoice_id', 'sku', 'qty', 'net_idr']);
    var expectedHeaders = ['invoice_id', 'tanggal_invoice', 'client_id', 'nama_toko', 'sales_saat_ini', 'jenis_transaksi', 'sku', 'nama_produk', 'kategori', 'status_baris', 'qty', 'harga_satuan_idr', 'net_idr', 'potongan_baris_idr', 'catatan', 'alokasi_diskon_faktur_idr', 'net_setelah_diskon_faktur_idr', 'sales_kpi_order', 'kpi_id_qty'];
    var absentHeaders = expectedHeaders.filter(function (field) { return !header || header.indexes[field] == null; });
    if (absentHeaders.length) warnings.push('Invoice_Detail header: kolom ' + absentHeaders.join(', ') + ' tidak ditemukan; detail invoice tidak ditimpa dengan nilai bawaan.');
    var blankOptionalCounts = {};
    items.forEach(function (item) {
      var id = String(item.invoice_id || '').trim();
      var missing = [];
      ['invoice_id', 'sku', 'qty', 'net_idr'].forEach(function (field) {
        var value = item[field];
        if (value == null || String(value).trim() === '') missing.push(field);
      });
      if (!id || missing.length) {
        warnings.push('Invoice_Detail baris ' + item._sourceRow + (id ? ' (' + id + ')' : '') + ': ' + (missing.length ? missing.map(function (field) { return fieldLabels[field]; }).join(', ') + ' kosong' : 'Invoice_ID kosong') + '; baris detail dilewati.');
        if (id) invalidInvoiceIds.add(id);
        return;
      }
      var qty = root.FADE_VALIDATOR.parseNumber(item.qty);
      var net = root.FADE_VALIDATOR.parseNumber(item.net_idr);
      var numericFields = ['harga_satuan_idr', 'potongan_baris_idr', 'alokasi_diskon_faktur_idr', 'net_setelah_diskon_faktur_idr'];
      var invalidNumericFields = numericFields.filter(function (field) {
        var value = item[field];
        return value != null && String(value).trim() !== '' && root.FADE_VALIDATOR.parseNumber(value) == null;
      });
      var blankNumericFields = numericFields.filter(function (field) {
        return header && header.indexes[field] != null && (item[field] == null || String(item[field]).trim() === '');
      });
      var salesKpiOrder = String(item.sales_kpi_order || '').trim();
      var kpiIdQty = String(item.kpi_id_qty || '').trim();
      var blankAttributions = [];
      if (!salesKpiOrder) blankAttributions.push('sales_kpi_order');
      if (!kpiIdQty) blankAttributions.push('kpi_id_qty');
      var optionalBlankFields = blankNumericFields.concat(blankAttributions);
      if (qty != null && net != null && !invalidNumericFields.length && !absentHeaders.length) {
        optionalBlankFields.forEach(function (field) {
          blankOptionalCounts[field] = (blankOptionalCounts[field] || 0) + 1;
        });
      }
      if (qty == null || net == null || invalidNumericFields.length) {
        var reasons = [];
        if (qty == null || net == null) reasons.push('Qty/Net_IDR bukan angka');
        if (invalidNumericFields.length) reasons.push(invalidNumericFields.join(', ') + ' bukan angka');
        warnings.push('Invoice_Detail baris ' + item._sourceRow + ' (' + id + '): ' + reasons.join('; ') + '; seluruh detail invoice dipertahankan dari data lama bila tersedia.');
        invalidInvoiceIds.add(id);
        return;
      }
      if (!byInvoice[id]) byInvoice[id] = [];
      byInvoice[id].push({
        sku: String(item.sku || '').trim(),
        name: String(item.nama_produk || '').trim(),
        category: String(item.kategori || '').trim(),
        transactionType: String(item.jenis_transaksi || 'Reguler').trim(),
        status: String(item.status_baris || 'Terjual').trim(),
        qty: qty,
        unitPrice: root.FADE_VALIDATOR.parseNumber(item.harga_satuan_idr),
        subtotal: net,
        discount: root.FADE_VALIDATOR.parseNumber(item.potongan_baris_idr),
        invoiceDiscountAllocation: root.FADE_VALIDATOR.parseNumber(item.alokasi_diskon_faktur_idr),
        netAfterInvoiceDiscount: root.FADE_VALIDATOR.parseNumber(item.net_setelah_diskon_faktur_idr),
        salesKpiOrder: salesKpiOrder,
        kpiIdQty: kpiIdQty,
        note: String(item.catatan || '').trim(),
        sourceRow: item._sourceValues,
        sourceHeaders: item._sourceHeaders
      });
    });
    var blankOptionalSummary = Object.keys(blankOptionalCounts).map(function (field) {
      return fieldLabels[field] + ': ' + blankOptionalCounts[field] + ' baris';
    });
    if (blankOptionalSummary.length) {
      warnings.push('Invoice_Detail: nilai opsional kosong (' + blankOptionalSummary.join(', ') + '); detail valid tetap diproses dan nilai kosong dibiarkan kosong.');
    }
    if (absentHeaders.length) items.forEach(function (item) { var id = String(item.invoice_id || '').trim(); if (id) invalidInvoiceIds.add(id); });
    invalidInvoiceIds.forEach(function (id) { delete byInvoice[id]; });
    Object.defineProperties(byInvoice, {
      warnings: { value: warnings, enumerable: false },
      invalidInvoiceIds: { value: invalidInvoiceIds, enumerable: false }
    });
    return byInvoice;
  }

  function parseRewardRows(rawRows) {
    var rows = readSheetObjects(rawRows, ['reward_id']);
    function value(item, key) { return item[key] == null ? '' : item[key]; }
    function number(value) {
      return root.FADE_VALIDATOR.parseNumber(value);
    }
    function month(value) {
      var raw = String(value || '').trim();
      if (/^\d{4}-\d{2}/.test(raw)) return raw.slice(0, 7);
      var date = root.FADE_VALIDATOR.parseDateIso(raw);
      return date ? date.slice(0, 7) : raw;
    }
    var warnings = [];
    var rewards = rows.map(function (item) {
      var headers = (item._sourceHeaders || []).map(normalizeHeader);
      var trackedFields = ['jumlah_invoice', 'nilai_invoice_sumber_idr', 'qty_device', 'qty_liquid', 'qty_cartridge', 'rebate_toko_idr', 'insentif_vaporista_idr', 'xtra_incentive_idr', 'total_reward_idr', 'outstanding_invoice_idr'];
      var requiredRewardFields = ['jumlah_invoice', 'nilai_invoice_sumber_idr', 'total_reward_idr'];
      var blankFields = requiredRewardFields.filter(function (key) { return item[key] == null || String(item[key]).trim() === ''; });
      var invalidFields = trackedFields.filter(function (key) { return item[key] != null && String(item[key]).trim() !== '' && root.FADE_VALIDATOR.parseNumber(item[key]) == null; });
      if (blankFields.length) warnings.push('Client_Reward_Tracking baris ' + item._sourceRow + ': ' + blankFields.join(', ') + ' kosong; nilai ID lama dipertahankan bila tersedia, periksa nilai untuk Reward_ID baru.');
      if (invalidFields.length) warnings.push('Client_Reward_Tracking baris ' + item._sourceRow + ': ' + invalidFields.join(', ') + ' bukan angka; nilai ID lama dipertahankan bila tersedia.');
      var missingHeaders = ['nama_toko', 'client_id', 'bulan_invoice_sumber'].filter(function (key) { return headers.indexOf(key) < 0; });
      if (missingHeaders.length) warnings.push('Client_Reward_Tracking header: kolom ' + missingHeaders.join(', ') + ' tidak ditemukan; baris terkait yang tidak lengkap akan dipertahankan/skipped.');
      return {
        rewardId: String(value(item, 'reward_id')).trim(),
        storeName: String(value(item, 'nama_toko')).trim(),
        primaryInvoiceId: String(value(item, 'invoice_id_utama')).trim(),
        relatedInvoiceIds: String(value(item, 'nomor_invoice_terkait')).trim(),
        invoiceCount: number(value(item, 'jumlah_invoice')),
        collectionPic: String(value(item, 'pic_collection')).trim(),
        programMonth: String(value(item, 'bulan_program')).trim(),
        sourceInvoiceMonth: month(value(item, 'bulan_invoice_sumber')),
        sourceInvoiceValue: number(value(item, 'nilai_invoice_sumber_idr')),
        qtyDevice: number(value(item, 'qty_device')),
        qtyLiquid: number(value(item, 'qty_liquid')),
        qtyCartridge: number(value(item, 'qty_cartridge')),
        storeRebate: number(value(item, 'rebate_toko_idr')),
        vaporistIncentive: number(value(item, 'insentif_vaporista_idr')),
        extraIncentive: number(value(item, 'xtra_incentive_idr')),
        totalReward: number(value(item, 'total_reward_idr')),
        sourceStatus: String(value(item, 'status_reward_sumber')).trim(),
        invoiceMatchCount: value(item, 'invoice_ditemukan'),
        outstanding: number(value(item, 'outstanding_invoice_idr')),
        paidDate: String(value(item, 'tanggal_pelunasan')).trim(),
        payoutSchedule: String(value(item, 'jadwal_pencairan')).trim(),
        salesStatus: String(value(item, 'status_reward_untuk_sales')).trim(),
        statusNote: String(value(item, 'catatan_status')).trim(),
        payoutDate: String(value(item, 'tanggal_cair_aktual')).trim(),
        rewardMethod: String(value(item, 'metode_reward')).trim(),
        sourceNote: String(value(item, 'catatan_sumber')).trim(),
        clientId: String(value(item, 'client_id')).trim(),
        sourceRow: item._sourceValues,
        sourceHeaders: item._sourceHeaders,
        _sourceRowNumber: item._sourceRow,
        _invalidFields: invalidFields
      };
    });
    rewards.warnings = warnings;
    return rewards;
  }

  function preserveRewardValues(rewards, existingRows) {
    var previousById = new Map((existingRows || []).map(function (row) { return [String(row.rewardId || row.id || ''), row]; }));
    var fields = {
      nama_toko: 'storeName', invoice_id_utama: 'primaryInvoiceId', nomor_invoice_terkait: 'relatedInvoiceIds',
      jumlah_invoice: 'invoiceCount', pic_collection: 'collectionPic', bulan_program: 'programMonth',
      bulan_invoice_sumber: 'sourceInvoiceMonth', nilai_invoice_sumber_idr: 'sourceInvoiceValue', qty_device: 'qtyDevice',
      qty_liquid: 'qtyLiquid', qty_cartridge: 'qtyCartridge', rebate_toko_idr: 'storeRebate',
      insentif_vaporista_idr: 'vaporistIncentive', xtra_incentive_idr: 'extraIncentive', total_reward_idr: 'totalReward',
      status_reward_sumber: 'sourceStatus', invoice_ditemukan: 'invoiceMatchCount', outstanding_invoice_idr: 'outstanding',
      tanggal_pelunasan: 'paidDate', jadwal_pencairan: 'payoutSchedule', status_reward_untuk_sales: 'salesStatus',
      catatan_status: 'statusNote', tanggal_cair_aktual: 'payoutDate', metode_reward: 'rewardMethod',
      catatan_sumber: 'sourceNote', client_id: 'clientId'
    };
    var output = (rewards || []).map(function (reward) {
      var previous = previousById.get(String(reward.rewardId || ''));
      if (!previous) return reward;
      var next = Object.assign({}, reward);
      var headers = (reward.sourceHeaders || []).map(normalizeHeader);
      Object.keys(fields).forEach(function (header) {
        var index = headers.indexOf(header);
        var raw = index < 0 ? '' : (reward.sourceRow || [])[index];
        var missingOrInvalid = index < 0 || raw == null || String(raw).trim() === '' || (reward._invalidFields || []).indexOf(header) >= 0;
        if (missingOrInvalid && previous[fields[header]] != null) next[fields[header]] = previous[fields[header]];
      });
      return next;
    });
    output.warnings = rewards && rewards.warnings ? rewards.warnings.slice() : [];
    return output;
  }

  function parsePaymentLedger(ledgerRows, allocationRows, invoiceRows, invoiceDetails, salesList) {
    if (!Array.isArray(ledgerRows)) return null;
    var transactions = readSheetObjects(ledgerRows, ['payment_id', 'invoice_id', 'tanggal_pembayaran', 'nominal_idr', 'sales_penagih']);
    var allocations = Array.isArray(allocationRows)
      ? readSheetObjects(allocationRows, ['payment_id', 'sku', 'qty_dibayar'])
      : [];
    var invoiceHeader = findHeader(invoiceRows || [], ['invoice_id', 'terbayar_idr']);
    if (!invoiceHeader) throw new Error('Ledger pembayaran membutuhkan header Invoice_ID dan Terbayar_IDR yang valid di Invoice_Collection untuk rekonsiliasi nominal.');

    var invoices = new Map();
    for (var i = invoiceHeader.rowIndex + 1; i < invoiceRows.length; i++) {
      var row = invoiceRows[i] || [];
      var id = String(row[invoiceHeader.indexes.invoice_id] || '').trim();
      if (!id) continue;
      invoices.set(id, {
        paidTotal: Number(root.FADE_VALIDATOR.parseNumber(row[invoiceHeader.indexes.terbayar_idr]) || 0),
        items: (invoiceDetails && invoiceDetails[id]) || []
      });
    }
    var salesMap = buildSalesMap(salesList);
    var issues = [];
    var paymentById = new Map();
    var paidByInvoice = new Map();
    var paidQtyBySku = new Map();
    var ledger = transactions.map(function (item) {
      var paymentId = String(item.payment_id || '').trim();
      var invoiceId = String(item.invoice_id || '').trim();
      var date = root.FADE_VALIDATOR.parseDateIso(item.tanggal_pembayaran);
      var amount = root.FADE_VALIDATOR.parseNumber(item.nominal_idr);
      var collectorName = String(item.sales_penagih || '').trim();
      var collectorId = salesMap.get(normalizeName(collectorName)) || (collectorName ? generatedSalesId(collectorName) : '');
      if (!paymentId) issues.push('baris ' + item._sourceRow + ': Payment_ID kosong');
      if (!invoiceId || !invoices.has(invoiceId)) issues.push('baris ' + item._sourceRow + ': Invoice_ID "' + (invoiceId || '(kosong)') + '" tidak ditemukan');
      if (!date) issues.push('baris ' + item._sourceRow + ': Tanggal_Pembayaran tidak valid');
      if (amount == null || amount <= 0) issues.push('baris ' + item._sourceRow + ': Nominal_IDR harus lebih besar dari nol');
      if (!collectorId) issues.push('baris ' + item._sourceRow + ': Sales penagih "' + (collectorName || '(kosong)') + '" belum cocok dengan akun Sales');
      if (paymentId && paymentById.has(paymentId)) issues.push('baris ' + item._sourceRow + ': Payment_ID ganda "' + paymentId + '"');
      if (paymentId) paymentById.set(paymentId, null);
      if (invoiceId && amount != null && amount > 0) paidByInvoice.set(invoiceId, (paidByInvoice.get(invoiceId) || 0) + amount);
      return {
        id: paymentId,
        invoiceId: invoiceId,
        date: date,
        amount: amount,
        salesId: collectorId || '',
        salesName: collectorName,
        allocations: []
      };
    });
    var ledgerById = new Map(ledger.map(function (payment) { return [payment.id, payment]; }));
    allocations.forEach(function (item) {
      var paymentId = String(item.payment_id || '').trim();
      var sku = String(item.sku || '').trim();
      var qty = root.FADE_VALIDATOR.parseNumber(item.qty_dibayar);
      var payment = ledgerById.get(paymentId);
      if (!payment) {
        issues.push('baris ' + item._sourceRow + ': Payment_ID "' + (paymentId || '(kosong)') + '" tidak ditemukan pada Payment_Ledger');
        return;
      }
      if (!sku || qty == null || qty <= 0 || !Number.isInteger(qty)) {
        issues.push('baris ' + item._sourceRow + ': SKU wajib dan Qty_Dibayar harus berupa bilangan bulat lebih besar dari nol');
        return;
      }
      var invoice = invoices.get(payment.invoiceId);
      var product = invoice && invoice.items.find(function (detail) { return String(detail.sku || '').trim() === sku; });
      if (!product) {
        issues.push('baris ' + item._sourceRow + ': SKU "' + sku + '" tidak ditemukan pada detail invoice ' + payment.invoiceId);
        return;
      }
      var key = payment.invoiceId + '|' + sku;
      var nextQty = (paidQtyBySku.get(key) || 0) + qty;
      if (nextQty > Number(product.qty || 0)) {
        issues.push('baris ' + item._sourceRow + ': akumulasi Qty_Dibayar SKU ' + sku + ' melebihi QTY invoice ' + payment.invoiceId);
        return;
      }
      paidQtyBySku.set(key, nextQty);
      payment.allocations.push({ sku: sku, qty: qty });
    });
    paidByInvoice.forEach(function (amount, invoiceId) {
      var sourcePaid = invoices.get(invoiceId).paidTotal;
      if (sourcePaid != null && Math.abs(amount - sourcePaid) > 1) {
        issues.push('Invoice ' + invoiceId + ': total ledger Rp ' + amount.toLocaleString('id-ID') + ' tidak sama dengan Terbayar_IDR Rp ' + sourcePaid.toLocaleString('id-ID'));
      }
    });
    invoices.forEach(function (invoice, invoiceId) {
      if (invoice.paidTotal > 0 && !paidByInvoice.has(invoiceId)) {
        issues.push('Invoice ' + invoiceId + ': Terbayar_IDR Rp ' + invoice.paidTotal.toLocaleString('id-ID') + ' belum memiliki transaksi di Payment_Ledger');
      }
    });
    if (issues.length) throw new Error('Validasi Payment_Ledger menemukan ' + issues.length + ' masalah: ' + issues.slice(0, 10).join(' | ') + (issues.length > 10 ? ' | dan ' + (issues.length - 10) + ' masalah lain.' : '.'));
    return ledger;
  }

  function parseProductSummary(rawValue) {
    var raw = String(rawValue == null ? '' : rawValue).trim();
    if (!raw || raw.indexOf('|') < 0) return [];
    return raw.split(/\s*;\s*/).map(function (entry) {
      var parts = entry.split('|').map(function (part) { return part.trim(); });
      if (!parts[0]) return null;
      var identity = parts[0].match(/^(\S+)\s+([A-Z])\s+(.+)$/);
      var unitPriceLabel = (parts[3] || '').replace(/^@\s*/, '').trim();
      var subtotalLabel = (parts[4] || '').replace(/^net\s*/i, '').trim();
      var qtyMatch = String(parts[2] || '').match(/(-?\d[\d.,]*)/);
      return {
        sku: identity ? identity[1] : '',
        name: identity ? identity[3] : parts[0],
        status: parts[1] || 'Terjual',
        qty: qtyMatch ? Number(root.FADE_VALIDATOR.parseNumber(qtyMatch[1]) || 0) : 0,
        unitPrice: root.FADE_VALIDATOR.parseNumber(unitPriceLabel) || 0,
        unitPriceLabel: unitPriceLabel,
        subtotal: root.FADE_VALIDATOR.parseNumber(subtotalLabel) || 0,
        subtotalLabel: subtotalLabel
      };
    }).filter(Boolean);
  }

  function parseConsignmentBalances(rawRows, salesList, storeSummaryRows, options) {
    options = options || {};
    var existingBalanceIds = new Map();
    (Array.isArray(options.existingBalances) ? options.existingBalances : []).forEach(function (balance) {
      var clientId = String(balance.clientId || balance.client_id || '').trim();
      var sku = String(balance.sku || '').trim();
      var id = String(balance.id || '').trim();
      if (clientId && sku && id) existingBalanceIds.set(clientId + '\u0000' + sku, id);
    });
    var rows = readSheetObjects(rawRows, ['client_id', 'nama_toko', 'sku', 'qty_sisa']);
    var salesByName = buildSalesMap(salesList);
    var storeSummaryByClient = new Map();
    if (Array.isArray(storeSummaryRows)) {
      readSheetObjects(storeSummaryRows, ['client_id', 'nama_toko', 'qty_titip']).forEach(function (summaryRow) {
        var summaryClientId = String(summaryRow.client_id || '').trim();
        if (!summaryClientId) return;
        var optionalNumber = function (value) {
          return value == null || String(value).trim() === '' ? null : root.FADE_VALIDATOR.parseNumber(value);
        };
        storeSummaryByClient.set(summaryClientId, {
          qtyConsigned: Number(summaryRow.qty_titip || 0),
          qtyPaid: Number(summaryRow.qty_terbayar || 0),
          qtyRemaining: Number(summaryRow.qty_sisa || 0),
          valueConsigned: optionalNumber(summaryRow.subtotal_awal_idr),
          valuePaid: optionalNumber(summaryRow.nilai_terbayar_idr),
          valueRemaining: optionalNumber(summaryRow.subtotal_sisa_idr),
          status: String(summaryRow.status_bayar || '').trim()
        });
      });
    }
    // The approved five-sheet master has no separate Ringkasan_Toko sheet.
    // Build the quantity and remaining-value totals from its SKU rows instead
    // of leaving the store-level summary fields empty.
    var sourceTotalsByClient = new Map();
    rows.forEach(function (row) {
      var clientId = String(row.client_id || '').trim();
      if (!clientId) return;
      var totals = sourceTotalsByClient.get(clientId) || {
        qtyConsigned: 0, qtyPaid: 0, qtyRemaining: 0, valueRemaining: 0
      };
      totals.qtyConsigned += root.FADE_VALIDATOR.parseNumber(row.qty_titip) || 0;
      totals.qtyPaid += root.FADE_VALIDATOR.parseNumber(row.qty_terbayar) || 0;
      totals.qtyRemaining += root.FADE_VALIDATOR.parseNumber(row.qty_sisa) || 0;
      totals.valueRemaining += root.FADE_VALIDATOR.parseNumber(row.subtotal_sisa_idr) || 0;
      sourceTotalsByClient.set(clientId, totals);
    });
    sourceTotalsByClient.forEach(function (totals, clientId) {
      if (storeSummaryByClient.has(clientId)) return;
      storeSummaryByClient.set(clientId, {
        qtyConsigned: totals.qtyConsigned,
        qtyPaid: totals.qtyPaid,
        qtyRemaining: totals.qtyRemaining,
        valueConsigned: null,
        valuePaid: null,
        valueRemaining: totals.valueRemaining,
        status: consignmentPaymentStatus(totals.qtyConsigned, totals.qtyPaid, totals.qtyRemaining)
      });
    });
    var salesIssues = [];
    var rowIssues = [];
    var parsedById = new Map();
    rows.forEach(function (row) {
      var clientId = String(row.client_id || '').trim();
      var sku = String(row.sku || '').trim();
      var salesName = String(row.sales_saat_ini || '').trim();
      var salesId = salesByName.get(normalizeName(salesName)) || (salesName && normalizeName(salesName) !== 'no sales' ? generatedSalesId(salesName) : '');
      var unassignedTemporaryStore = /^(?:TMP|TEMP)[-_]/i.test(clientId) && !salesName;
      var unassignedNoSales = normalizeName(salesName) === 'no sales';
      var missingSales = !salesName && !unassignedTemporaryStore;
      var unmappedSales = !!salesName && !salesId && !unassignedTemporaryStore && !unassignedNoSales;
      if (missingSales || unmappedSales) {
        salesIssues.push('baris ' + row._sourceRow + ' (' + clientId + '): PIC "' + (salesName || '(kosong)') + '" belum terhubung ke akun Sales');
      }
      if (!clientId || !sku || !String(row.nama_toko || '').trim()) {
        rowIssues.push('Consignment_Saldo baris ' + row._sourceRow + ': Client_ID, SKU, atau Nama_Toko kosong; baris dilewati');
        return;
      }
      var quantities = [row.qty_titip, row.qty_terbayar, row.qty_retur_rusak, row.qty_sisa];
      if (quantities.some(function (value) {
        if (value == null || String(value).trim() === '') return false;
        var parsed = root.FADE_VALIDATOR.parseNumber(value);
        return parsed == null || !Number.isInteger(parsed) || parsed < 0;
      })) {
        rowIssues.push('Consignment_Saldo baris ' + row._sourceRow + ': nilai QTY bukan bilangan bulat nol atau lebih; baris dilewati');
        return;
      }
      var physicalQty = row.qty_hitung_fisik == null || String(row.qty_hitung_fisik).trim() === '' ? null : root.FADE_VALIDATOR.parseNumber(row.qty_hitung_fisik);
      if (physicalQty != null && (!Number.isInteger(physicalQty) || physicalQty < 0)) {
        rowIssues.push('Consignment_Saldo baris ' + row._sourceRow + ': Qty_Hitung_Fisik bukan bilangan bulat nol atau lebih; baris dilewati');
        return;
      }
      var remainingValue = row.subtotal_sisa_idr == null || String(row.subtotal_sisa_idr).trim() === '' ? 0 : root.FADE_VALIDATOR.parseNumber(row.subtotal_sisa_idr);
      if (remainingValue == null || remainingValue < 0) {
        rowIssues.push('Consignment_Saldo baris ' + row._sourceRow + ': Subtotal_Sisa_IDR bukan angka nol atau lebih; baris dilewati');
        return;
      }
      var storeSummary = storeSummaryByClient.get(clientId) || {};
      var existingId = existingBalanceIds.get(clientId + '\u0000' + sku);
      var record = {
        id: existingId || clientId + ':' + sku,
        _sourceRow: row._sourceRow,
        _missingFields: Object.keys(row).filter(function (key) {
          return key.charAt(0) !== '_' && (row[key] == null || String(row[key]).trim() === '');
        }),
        clientId: clientId,
        storeName: String(row.nama_toko || '').trim(),
        salesName: unassignedNoSales ? 'No Sales' : (unassignedTemporaryStore || unmappedSales) ? 'Belum ditentukan' : (salesName.toLocaleLowerCase('id-ID') === 'roland' ? 'Ronald' : salesName),
        salesId: unassignedTemporaryStore || unassignedNoSales || unmappedSales ? null : (salesId || null),
        salesMappingStatus: unmappedSales ? 'unmapped' : (unassignedTemporaryStore || unassignedNoSales ? 'unassigned' : 'assigned'),
        sourceSalesName: unmappedSales ? salesName : null,
        sku: sku,
        productName: String(row.nama_produk || '').trim(),
        category: String(row.kategori || '').trim(),
        qtyConsigned: root.FADE_VALIDATOR.parseNumber(row.qty_titip) || 0,
        qtyPaid: root.FADE_VALIDATOR.parseNumber(row.qty_terbayar) || 0,
        qtyReturned: root.FADE_VALIDATOR.parseNumber(row.qty_retur_rusak) || 0,
        qtyRemaining: root.FADE_VALIDATOR.parseNumber(row.qty_sisa) || 0,
        remainingValue: remainingValue,
        storeQtyConsigned: storeSummary.qtyConsigned,
        storeQtyPaid: storeSummary.qtyPaid,
        storeQtyRemaining: storeSummary.qtyRemaining,
        storeValueConsigned: storeSummary.valueConsigned,
        storeValuePaid: storeSummary.valuePaid,
        storeValueRemaining: storeSummary.valueRemaining,
        storePaymentStatus: storeSummary.status || String(row.status_bayar || '').trim() || consignmentPaymentStatus(
          storeSummary.qtyConsigned != null ? storeSummary.qtyConsigned : (root.FADE_VALIDATOR.parseNumber(row.qty_titip) || 0),
          storeSummary.qtyPaid != null ? storeSummary.qtyPaid : (root.FADE_VALIDATOR.parseNumber(row.qty_terbayar) || 0),
          storeSummary.qtyRemaining != null ? storeSummary.qtyRemaining : (root.FADE_VALIDATOR.parseNumber(row.qty_sisa) || 0)
        ),
        physicalQty: physicalQty,
        stockStatus: String(row.status_stok || '').trim(),
        sourceRow: row._sourceValues,
        sourceHeaders: row._sourceHeaders,
        sourceNote: [String(row.catatan || '').trim(), unmappedSales ? 'PIC sumber belum terdaftar: ' + salesName : ''].filter(Boolean).join(' · '),
        temporaryStoreId: /^(?:TMP|TEMP)[-_]/i.test(clientId),
        source: 'FADE_Master_Consignment_FINAL'
      };
      if (parsedById.has(record.id)) rowIssues.push('Consignment_Saldo baris ' + row._sourceRow + ': ID ' + record.id + ' berulang; baris terakhir dipakai');
      parsedById.set(record.id, record);
    });
    var parsedRows = Array.from(parsedById.values());
    parsedRows.warnings = salesIssues.concat(rowIssues);
    return parsedRows;
  }

  function consignmentPaymentStatus(qtyConsigned, qtyPaid, qtyRemaining) {
    var paid = Number(qtyPaid || 0);
    var remaining = Number(qtyRemaining || 0);
    if (paid > 0 && remaining <= 0) return 'Lunas';
    if (paid > 0) return 'Bayar Sebagian';
    return 'Belum Dibayar';
  }

  function validateRewardInvoiceReferences(rewards, invoiceIds) {
    var knownInvoices = invoiceIds instanceof Set ? invoiceIds : new Set(invoiceIds || []);
    var issues = [];
    (rewards || []).forEach(function (reward, index) {
      var refs = [];
      if (reward.primaryInvoiceId) refs.push(reward.primaryInvoiceId);
      String(reward.relatedInvoiceIds || '').split(/[;,\n|]+/).forEach(function (value) {
        var id = value.trim();
        if (id) refs.push(id);
      });
      Array.from(new Set(refs)).forEach(function (invoiceId) {
        if (!knownInvoices.has(invoiceId)) issues.push({
          rewardIndex: index,
          row: index + 2,
          rewardId: reward.rewardId || '(Reward_ID kosong)',
          invoiceId: invoiceId
        });
      });
    });
    return issues;
  }

  function suggestRewardInvoiceReferenceRepairs(rewards, invoiceRecords, issues) {
    var issueCountsByReward = new Map();
    (issues || []).forEach(function (issue) {
      issueCountsByReward.set(issue.rewardIndex, (issueCountsByReward.get(issue.rewardIndex) || 0) + 1);
    });
    return (issues || []).map(function (issue) {
      var reward = (rewards || [])[issue.rewardIndex];
      if (!reward || issueCountsByReward.get(issue.rewardIndex) !== 1) {
        return Object.assign({}, issue, { suggestedInvoiceId: null });
      }
      var clientId = String(reward.clientId || '').trim();
      var storeName = String(reward.storeName || '').trim().toLocaleLowerCase('id-ID');
      var sourceMonth = String(reward.sourceInvoiceMonth || '').trim().slice(0, 7);
      var sourceValue = Number(reward.sourceInvoiceValue || 0);
      if (!clientId || !storeName || !/^\d{4}-\d{2}$/.test(sourceMonth)) {
        return Object.assign({}, issue, { suggestedInvoiceId: null });
      }
      var candidates = (invoiceRecords || []).filter(function (invoice) {
        var invoiceId = String(invoice.invoice_id || '').trim();
        var invoiceDate = String(invoice.invoice_date || '').slice(0, 7);
        var invoiceClientId = String(invoice.store_id || invoice.client_id || '').trim();
        var invoiceStore = String(invoice.store_name || '').trim().toLocaleLowerCase('id-ID');
        var invoiceValue = Number(invoice.invoice_total_idr || 0);
        return invoiceId && invoiceClientId === clientId && invoiceStore === storeName && invoiceDate === sourceMonth &&
          (sourceValue <= 0 || Math.abs(invoiceValue - sourceValue) <= 1);
      });
      return Object.assign({}, issue, { suggestedInvoiceId: candidates.length === 1 ? candidates[0].invoice_id : null });
    });
  }

  root.FADE_MASTER_IMPORTER = {
    buildSalesRoster: buildSalesRoster,
    prepareInvoiceRows: prepareInvoiceRows,
    parseSalesTargets: parseSalesTargets,
    preserveSalesMonthlyValues: preserveSalesMonthlyValues,
    parseInvoiceDetails: parseInvoiceDetails,
    parseRewardRows: parseRewardRows,
    preserveRewardValues: preserveRewardValues,
    parsePaymentLedger: parsePaymentLedger,
    parseProductSummary: parseProductSummary,
    parseConsignmentBalances: parseConsignmentBalances,
    consignmentPaymentStatus: consignmentPaymentStatus,
    validateRewardInvoiceReferences: validateRewardInvoiceReferences,
    suggestRewardInvoiceReferenceRepairs: suggestRewardInvoiceReferenceRepairs
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
