/**
 * FADE Pods Showcase v0.2 · Storage & State Manager
 * Supabase-backed data cache with small browser preferences/history.
 */
(function (root) {
  'use strict';

  var STORAGE_KEYS = {
    INVOICES: 'fade_showcase_invoices_v021',
    REWARDS: 'fade_showcase_client_rewards_v1',
    TARGETS: 'fade_showcase_targets_v021',
    SALES_MONTHLY: 'fade_showcase_sales_monthly_v1',
    SALES: 'fade_showcase_sales_v021',
    STORES: 'fade_showcase_stores_v021',
    CONSIGNMENT: 'fade_showcase_consignment_v1',
    PAYMENT_LEDGER: 'fade_showcase_payment_ledger_v1',
    SESSION: 'fade_showcase_session_v021',
    THEME: 'fade_showcase_theme_v02',
    UPLOAD_LOG: 'fade_showcase_upload_history_v021',
    ACTIVE_UPLOAD: 'fade_showcase_active_upload_v1',
    SNAPSHOTS: 'fade_showcase_upload_snapshots_v021',
    REWARD_SNAPSHOTS: 'fade_showcase_reward_snapshots_v1',
    AUDIT_LOG: 'fade_showcase_audit_log_v021',
    INITIALIZED: 'fade_showcase_initialized_v021'
  };
  var DATASET_KEYS = new Set([
    STORAGE_KEYS.INVOICES,
    STORAGE_KEYS.REWARDS,
    STORAGE_KEYS.PAYMENT_LEDGER,
    STORAGE_KEYS.TARGETS,
    STORAGE_KEYS.SALES_MONTHLY,
    STORAGE_KEYS.SALES,
    STORAGE_KEYS.STORES,
    STORAGE_KEYS.CONSIGNMENT
  ]);
  var pendingBackendWrites = Promise.resolve();
  var volatileBackendCache = null;
  var scopedCollectionPayments = [];
  var scopedCollectionPaymentBasis = 'unavailable';

  function readCachedValue(key, fallback) {
    if (DATASET_KEYS.has(key)) {
      return volatileBackendCache && Object.prototype.hasOwnProperty.call(volatileBackendCache, key)
        ? volatileBackendCache[key]
        : fallback;
    }
    if (volatileBackendCache && Object.prototype.hasOwnProperty.call(volatileBackendCache, key)) {
      return volatileBackendCache[key];
    }
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function updateVolatileValue(key, value) {
    if (volatileBackendCache) volatileBackendCache[key] = value;
  }

  function writeCachedValue(key, value) {
    if (DATASET_KEYS.has(key)) {
      if (!volatileBackendCache) volatileBackendCache = {};
      volatileBackendCache[key] = value;
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      updateVolatileValue(key, value);
    } catch (error) {
      if (!volatileBackendCache || !Object.prototype.hasOwnProperty.call(volatileBackendCache, key)) throw error;
      volatileBackendCache[key] = value;
    }
  }

  function trackBackendWrite(write, resource) {
    pendingBackendWrites = Promise.all([
      pendingBackendWrites.catch(function () {}),
      write
    ]).then(function () {
      return true;
    }).catch(async function () {
      try {
        hydrateFromBackend(await root.FADE_AUTH.loadDataset());
      } catch (reloadError) {
        clearSession();
        if (root.location) root.location.replace('./index.html?error=backend');
      }
      root.dispatchEvent(new CustomEvent('fade:backend-save-error', { detail: { resource: resource } }));
      throw new Error('Perubahan gagal disimpan ke server.');
    });
    pendingBackendWrites.catch(function () {});
    return pendingBackendWrites;
  }

  function init() {
    // The server is authoritative. Clear only legacy browser copies before Auth starts.
    Array.from(DATASET_KEYS).concat([
      STORAGE_KEYS.SNAPSHOTS, STORAGE_KEYS.REWARD_SNAPSHOTS,
      STORAGE_KEYS.ACTIVE_UPLOAD, STORAGE_KEYS.INITIALIZED,
      STORAGE_KEYS.UPLOAD_LOG, STORAGE_KEYS.AUDIT_LOG
    ]).forEach(function (key) {
      try { localStorage.removeItem(key); } catch (error) {}
    });
  }

  function resetToDefault() {
    if (root.FADE_AUTH) {
      return root.FADE_AUTH.loadDataset().then(hydrateFromBackend);
    }
    volatileBackendCache = {};
    volatileBackendCache[STORAGE_KEYS.INVOICES] = [];
    volatileBackendCache[STORAGE_KEYS.REWARDS] = [];
    volatileBackendCache[STORAGE_KEYS.PAYMENT_LEDGER] = [];
    volatileBackendCache[STORAGE_KEYS.TARGETS] = {};
    volatileBackendCache[STORAGE_KEYS.SALES_MONTHLY] = [];
    volatileBackendCache[STORAGE_KEYS.SALES] = [];
    volatileBackendCache[STORAGE_KEYS.STORES] = [];
    volatileBackendCache[STORAGE_KEYS.CONSIGNMENT] = [];
    scopedCollectionPayments = [];
    scopedCollectionPaymentBasis = 'unavailable';
  }

  function getInvoices() {
    return readCachedValue(STORAGE_KEYS.INVOICES, []);
  }

  function saveInvoices(invoices, options) {
    options = options || {};
    try {
      var previousIds = getInvoices().map(function (invoice) { return invoice.id || invoice.invoice_id; });
      writeCachedValue(STORAGE_KEYS.INVOICES, invoices);
      if (!options.skipBackend && root.FADE_AUTH && root.FADE_STORE.getActiveSession()) {
        trackBackendWrite(root.FADE_AUTH.persistInvoices(invoices, previousIds), 'invoice');
      }
      return true;
    } catch (e) {
      console.error('Failed to save invoices', e);
      return false;
    }
  }

  function getRewards() {
    return readCachedValue(STORAGE_KEYS.REWARDS, []);
  }

  function getPaymentLedger() {
    return readCachedValue(STORAGE_KEYS.PAYMENT_LEDGER, []);
  }

  function getScopedCollectionPayments() {
    return scopedCollectionPayments;
  }

  function getScopedCollectionPaymentBasis() {
    return scopedCollectionPaymentBasis;
  }

  function savePaymentLedger(payments, options) {
    options = options || {};
    try {
      var previousIds = getPaymentLedger().map(function (payment) { return payment.id || payment.payment_id; });
      var normalized = Array.isArray(payments) ? payments : [];
      writeCachedValue(STORAGE_KEYS.PAYMENT_LEDGER, normalized);
      if (!options.skipBackend && root.FADE_AUTH && getActiveSession()) {
        trackBackendWrite(root.FADE_AUTH.persistPaymentLedger(normalized, previousIds), 'payment ledger');
      }
      return true;
    } catch (e) {
      console.error('Failed to save payment ledger', e);
      return false;
    }
  }

  function getConsignmentBalances() {
    return readCachedValue(STORAGE_KEYS.CONSIGNMENT, []);
  }

  function saveConsignmentBalances(rows, options) {
    options = options || {};
    var normalized = Array.isArray(rows) ? rows : [];
    try {
      writeCachedValue(STORAGE_KEYS.CONSIGNMENT, normalized);
      if (!options.skipBackend && root.FADE_AUTH && root.FADE_STORE.getActiveSession()) {
        trackBackendWrite(root.FADE_AUTH.persistConsignmentBalances(normalized), 'consignment');
      }
      return true;
    } catch (e) {
      console.error('Failed to save consignment balances', e);
      return false;
    }
  }

  function saveRewards(rewards, options) {
    options = options || {};
    try {
      var previousIds = getRewards().map(function (reward) { return reward.id || reward.reward_id; });
      var normalized = Array.isArray(rewards) ? rewards : [];
      writeCachedValue(STORAGE_KEYS.REWARDS, normalized);
      if (!options.skipBackend && root.FADE_AUTH && root.FADE_STORE.getActiveSession()) {
        trackBackendWrite(root.FADE_AUTH.persistRewards(normalized, previousIds), 'reward');
      }
      return true;
    } catch (e) {
      console.error('Failed to save client rewards', e);
      return false;
    }
  }

  function normalizeInvoiceRecord(data) {
    var qty = Math.max(1, Number(data.qty || 1));
    var unitPrice = Math.max(0, Number(data.unitPrice != null ? data.unitPrice : (data.unit_price_idr || 0)));
    var invoiceTotal = data.invoiceTotal != null ? Number(data.invoiceTotal) : (qty * unitPrice);
    var otherSettlement = Math.max(0, Number(data.otherSettlement != null ? data.otherSettlement : (data.other_settlement_idr || data.penyelesaianLain || 0)));
    var paidTotal = Math.max(0, Math.min(invoiceTotal - otherSettlement, Number(data.paidTotal != null ? data.paidTotal : (data.paid_total_idr || 0))));
    var paymentSnapshotAvailable = data.paymentSnapshotAvailable != null
      ? Boolean(data.paymentSnapshotAvailable)
      : [data.paidTotal, data.paid_total_idr, data.terbayar_idr].some(function (value) { return value != null && value !== ''; });
    var outstanding = Math.max(0, invoiceTotal - otherSettlement - paidTotal);
    var status = outstanding <= 0 ? 'PAID' : (paidTotal > 0 ? 'PARTIAL' : 'UNPAID');

    // Invoice belum lunas: penagihnya PIC sekarang (PIC_Performance), bukan sales lama.
  function unpaidPic(data) {
    var total = Number(data.invoiceTotal != null ? data.invoiceTotal : (data.invoice_total_idr != null ? data.invoice_total_idr : (data.revenue || 0)));
    var paid = Number(data.paidTotal != null ? data.paidTotal : (data.paid_total_idr || 0));
    var settl = Number(data.otherSettlement != null ? data.otherSettlement : (data.other_settlement_idr || 0));
    if (!(total - settl - paid > 0)) return '';
    return String(data.picPerformance || data.pic_performance || data.sales_performance || data.salesSaatIni || data.sales_saat_ini || '').trim();
  }

  function canonicalSalesName(value) {
      var name = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
      return name.toLocaleLowerCase('id-ID') === 'roland' ? 'Ronald' : name;
    }
    var sName = canonicalSalesName(data.salesName || data.sales_name || data.salesKpi || '');
    var currentSalesName = canonicalSalesName(data.salesSaatIni || data.sales_saat_ini || sName);
    var explicitSalesId = data.salesId != null ? data.salesId : data.sales_id;
    var sId = explicitSalesId != null ? explicitSalesId : (/^no sales$/i.test(currentSalesName) ? null : ('SLS-' + (currentSalesName ? currentSalesName.toUpperCase().slice(0, 3) : 'CUSTOM')));

    return {
      id: data.id || data.invoice_id || generateNextInvoiceId(),
      date: data.date || data.invoice_date || '2026-11-18',
      periode: data.periode || (data.date ? data.date.slice(0, 7) : (root.FADE_DATA_DATE || '2026-11-30').slice(0, 7)),
      storeId: data.storeId || data.store_id || data.clientId || 'ST-CUSTOM',
      storeName: (data.storeName || data.store_name || '').trim(),
      salesId: sId,
      salesName: sName,
      salesHistoris: canonicalSalesName(data.salesHistoris || data.sales_historis || data.sales_lama || sName),
      salesSaatIni: canonicalSalesName(data.salesSaatIni || data.sales_saat_ini || sName),
      salesKpi: canonicalSalesName(data.salesKpi || data.sales_kpi || sName),
      salesKpiOrder: canonicalSalesName(data.salesKpiOrder || data.sales_kpi_order || data.salesKpi || data.sales_kpi || sName),
      salesKpiPembayaran: canonicalSalesName(unpaidPic(data) || data.salesKpiPembayaran || data.sales_kpi_pembayaran || ''),
      picPerformance: canonicalSalesName(data.picPerformance || data.pic_performance || data.sales_performance || data.salesKpi || data.sales_kpi || sName),
      productItems: Array.isArray(data.productItems) ? data.productItems : (Array.isArray(data.product_items) ? data.product_items : []),
      productName: (data.productName || data.product_name || 'FADE Products').trim(),
      qty: qty,
      qtyGratis: Number(data.qtyGratis || data.qty_gratis_pcs || 0),
      unitPrice: unitPrice,
      invoiceTotal: invoiceTotal,
      dueDate: data.dueDate || data.due_date || null,
      paidTotal: paidTotal,
      paymentSnapshotAvailable: paymentSnapshotAvailable,
      otherSettlement: otherSettlement,
      outstanding: outstanding,
      lastPaymentDate: paidTotal > 0 ? (data.lastPaymentDate || data.last_payment_date || data.tglBayarTerakhir || null) : null,
      status: status,
      statusBayarRaw: /^(batal|dibatalkan|cancel)/i.test(String(data.statusBayarRaw || data.status || data.payment_status || '').trim()) ? 'Batal' : (data.statusBayarRaw || (status === 'PAID' ? 'Lunas' : (status === 'PARTIAL' ? 'Sebagian Terbayar' : 'Belum Bayar'))),
      cancelled: data.cancelled === true || /^(batal|dibatalkan|cancel)/i.test(String(data.statusBayarRaw || data.status || data.payment_status || '').trim()),
      jenisPartner: data.jenisPartner || data.partnerType || 'Retail',
      statusAkun: data.statusAkun || data.accountStatus || 'Aktif',
      rincianProduk: data.rincianProduk || data.rincian_produk || '',
      keterangan: data.keterangan || ''
    };
  }

  function generateNextInvoiceId() {
    var list = getInvoices();
    var maxNum = 39;
    list.forEach(function (inv) {
      var id = String(inv.id || inv.invoice_id || '');
      var m = id.match(/SI\.2026\.11\.(\d+)/i);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    var next = maxNum + 1;
    return 'SI.2026.11.' + String(next).padStart(5, '0');
  }

  function addInvoice(data) {
    var list = getInvoices();
    var rec = normalizeInvoiceRecord(data);
    // Ensure unique ID
    var exists = list.some(function (i) { return (i.id || i.invoice_id) === rec.id; });
    if (exists) {
      rec.id = generateNextInvoiceId();
    }
    list.unshift(rec);
    saveInvoices(list);
    return rec;
  }

  function updateInvoice(id, updates) {
    var list = getInvoices();
    var idx = list.findIndex(function (i) { return (i.id || i.invoice_id) === id; });
    if (idx === -1) return null;
    var merged = Object.assign({}, list[idx], updates, { id: id });
    var updated = normalizeInvoiceRecord(merged);
    list[idx] = updated;
    saveInvoices(list);
    return updated;
  }

  function deleteInvoice(id) {
    var list = getInvoices();
    var filtered = list.filter(function (i) { return (i.id || i.invoice_id) !== id; });
    if (filtered.length === list.length) return false;
    saveInvoices(filtered);
    return true;
  }

  function recordPayment(id, amount, paymentDate) {
    var list = getInvoices();
    var idx = list.findIndex(function (i) { return (i.id || i.invoice_id) === id; });
    if (idx === -1) return null;
    var inv = list[idx];
    var currentPaid = Number(inv.paidTotal != null ? inv.paidTotal : (inv.paid_total_idr || 0));
    var addAmt = Math.max(0, Number(amount || 0));
    var updated = normalizeInvoiceRecord(Object.assign({}, inv, {
      paidTotal: currentPaid + addAmt,
      lastPaymentDate: paymentDate || root.FADE_DATA_DATE || '2026-11-30'
    }));
    list[idx] = updated;
    saveInvoices(list);
    return updated;
  }

  function getTargets() {
    return readCachedValue(STORAGE_KEYS.TARGETS, {});
  }

  // Ambil nilai metrik Sales_Monthly berdasarkan nama header (posisi kolom bisa bergeser, mis. kolom Target_Collection_IDR baru).
  function monthlySourceValue(data, headerName, fallbackIndex) {
    var source = Array.isArray(data.sourceRow) ? data.sourceRow : [];
    var headers = Array.isArray(data.sourceHeaders) ? data.sourceHeaders : [];
    var idx = headers.findIndex(function (h) { return String(h || '').trim().toLowerCase() === headerName; });
    if (idx < 0) idx = headers.length ? -1 : fallbackIndex;
    return idx < 0 ? 0 : Number(source[idx] || 0);
  }

  function getSalesMonthlyMetrics() {
    return readCachedValue(STORAGE_KEYS.SALES_MONTHLY, []);
  }

  function saveTargets(records, options) {
    options = options || {};
    try {
      var previous = getTargets();
      var next = {};
      (records || []).forEach(function (record) {
        if (!record || !record.key) return;
        var targetSet = record.targetSet !== false && record.target != null && String(record.target).trim() !== '';
        next[record.key] = targetSet ? Number(record.target) : null;
      });
      writeCachedValue(STORAGE_KEYS.TARGETS, next);
      if (Array.isArray(records)) {
        var monthlyRecords = records.map(function (record) {
          var data = record.data || {};
          var source = data.sourceRow || [];
          var targetSet = record.targetSet !== false && record.target != null && String(record.target).trim() !== '';
          return {
            key: record.key,
            salesId: record.salesId || String(record.key || '').split('|')[0],
            salesName: data.salesName || record.salesName || '',
            period: record.period || String(record.key || '').split('|').pop(),
            targetSet: targetSet,
            sourceRow: Array.isArray(data.sourceRow) ? data.sourceRow.slice() : [],
            sourceHeaders: Array.isArray(data.sourceHeaders) ? data.sourceHeaders.slice() : [],
            qty: data.qty != null ? Number(data.qty) : monthlySourceValue(data, 'qty_terjual', 5),
            revenue: data.revenue != null ? Number(data.revenue) : monthlySourceValue(data, 'revenue_idr', 8),
            paid: data.paid != null ? Number(data.paid) : monthlySourceValue(data, 'terbayar_idr', 9),
            outstanding: data.outstanding != null ? Number(data.outstanding) : monthlySourceValue(data, 'outstanding_idr', 10),
            invoiceCount: data.invoiceCount != null ? Number(data.invoiceCount) : monthlySourceValue(data, 'invoice_count', 11),
            clientCount: data.clientCount != null ? Number(data.clientCount) : monthlySourceValue(data, 'client_count', 12),
            targetCollection: data.targetCollection != null ? Number(data.targetCollection) : null
          };
        });
        writeCachedValue(STORAGE_KEYS.SALES_MONTHLY, monthlyRecords);
      }
      if (!options.skipBackend && root.FADE_AUTH && root.FADE_STORE.getActiveSession()) {
        trackBackendWrite(root.FADE_AUTH.persistTargets(records || [], Object.keys(previous)), 'target');
      }
      return { success: true, previous: previous, current: next };
    } catch (e) {
      return { success: false, reason: e.message };
    }
  }

  function getSalesList() {
    return readCachedValue(STORAGE_KEYS.SALES, []);
  }

  function getUniqueSalesNames() {
    var set = new Set();
    function canonicalSalesName(value) {
      var name = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
      return name.toLocaleLowerCase('id-ID') === 'roland' ? 'Ronald' : name;
    }
    getInvoices().forEach(function (i) {
      [
        i.salesSaatIni || i.sales_saat_ini || i.salesName || i.sales_name,
        i.salesKpiOrder || i.sales_kpi_order || i.salesKpi || i.sales_kpi,
        i.salesKpiPembayaran || i.sales_kpi_pembayaran
      ].forEach(function (name) {
        if (name) set.add(canonicalSalesName(name));
      });
    });
    getSalesList().forEach(function (s) {
      if (s.name) set.add(canonicalSalesName(s.name));
    });
    return Array.from(set).sort();
  }

  function getUniqueStoreNames() {
    var set = new Set();
    getStoresList().forEach(function (st) {
      if (st.name) set.add(st.name);
    });
    getInvoices().forEach(function (i) {
      var st = i.storeName || i.store_name;
      if (st) set.add(st);
    });
    return Array.from(set).sort();
  }

  function getUniqueProductNames() {
    var set = new Set();
    [
      'FADE Core Pod 2ml',
      'FADE Plus Pod 2ml',
      'FADE Device Mini',
      'FADE Device Pro',
      'FADE - Cartridge Lite 3 In 1 V1',
      'FADE Ultra Single - Misty Sand',
      'FADE Fresh Series - Mint Fuel 30ml',
      'FADE Fruity Series - Mango Lush 30ml',
      'FADE Fruity Series - Lychee Breeze',
      'FADE Fruity Series - Grape Frost 30ml',
      'FADE Fruity Series - Kiwi Verde 30ml',
      'FADE Aero Bundling Kit - Ice Chrome'
    ].forEach(function (p) { set.add(p); });

    getInvoices().forEach(function (i) {
      var p = (i.productName || i.product_name || '').trim();
      if (p) set.add(p);
    });
    return Array.from(set).sort();
  }

  function getStoresList() {
    return readCachedValue(STORAGE_KEYS.STORES, []);
  }

  function getActiveSession() {
    try {
      var raw = localStorage.getItem(STORAGE_KEYS.SESSION);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  }

  function setActiveSession(session) {
    try {
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
      return true;
    } catch (e) {
      return false;
    }
  }

  function hydrateFromBackend(dataset) {
    var targets = {};
    var salesMonthly = [];
    (dataset.targets || []).forEach(function (target) {
      var data = target.data || {};
      var targetSet = data.targetSet !== false;
      targets[target.key] = targetSet ? target.target : null;
      var source = data.sourceRow || [];
      salesMonthly.push({
        key: target.key,
        salesId: target.salesId || String(target.key || '').split('|')[0],
        salesName: data.salesName || target.salesName || '',
        period: String(target.key || '').split('|').pop(),
        targetSet: targetSet,
        sourceRow: Array.isArray(data.sourceRow) ? data.sourceRow.slice() : [],
        sourceHeaders: Array.isArray(data.sourceHeaders) ? data.sourceHeaders.slice() : [],
        qty: data.qty != null ? Number(data.qty) : monthlySourceValue(data, 'qty_terjual', 5),
        revenue: data.revenue != null ? Number(data.revenue) : monthlySourceValue(data, 'revenue_idr', 8),
        paid: data.paid != null ? Number(data.paid) : monthlySourceValue(data, 'terbayar_idr', 9),
        outstanding: data.outstanding != null ? Number(data.outstanding) : monthlySourceValue(data, 'outstanding_idr', 10),
        invoiceCount: data.invoiceCount != null ? Number(data.invoiceCount) : monthlySourceValue(data, 'invoice_count', 11),
        clientCount: data.clientCount != null ? Number(data.clientCount) : monthlySourceValue(data, 'client_count', 12),
        targetCollection: data.targetCollection != null ? Number(data.targetCollection) : null
      });
    });
    var memoryCache = {};
    memoryCache[STORAGE_KEYS.INVOICES] = dataset.invoices || [];
    memoryCache[STORAGE_KEYS.REWARDS] = dataset.rewards || [];
    memoryCache[STORAGE_KEYS.PAYMENT_LEDGER] = dataset.paymentLedger || [];
    memoryCache[STORAGE_KEYS.TARGETS] = targets;
    memoryCache[STORAGE_KEYS.SALES_MONTHLY] = salesMonthly;
    memoryCache[STORAGE_KEYS.SALES] = dataset.sales || [];
    memoryCache[STORAGE_KEYS.STORES] = dataset.stores || [];
    memoryCache[STORAGE_KEYS.CONSIGNMENT] = dataset.consignment || [];

    volatileBackendCache = memoryCache;
    scopedCollectionPayments = Array.isArray(dataset.scopedCollectionPayments) ? dataset.scopedCollectionPayments : [];
    scopedCollectionPaymentBasis = dataset.scopedCollectionPaymentBasis || 'unavailable';
    try {
      DATASET_KEYS.forEach(function (key) { localStorage.removeItem(key); });
      localStorage.removeItem(STORAGE_KEYS.INITIALIZED);
    } catch (error) {
      console.warn('Legacy browser dataset cache could not be cleared.', error);
    }
  }

  function clearSession() {
    scopedCollectionPayments = [];
    scopedCollectionPaymentBasis = 'unavailable';
    try {
      localStorage.removeItem(STORAGE_KEYS.SESSION);
      [
        STORAGE_KEYS.INVOICES,
        STORAGE_KEYS.REWARDS,
        STORAGE_KEYS.PAYMENT_LEDGER,
        STORAGE_KEYS.TARGETS,
        STORAGE_KEYS.SALES_MONTHLY,
        STORAGE_KEYS.SALES,
        STORAGE_KEYS.STORES,
        STORAGE_KEYS.CONSIGNMENT,
        STORAGE_KEYS.UPLOAD_LOG,
        STORAGE_KEYS.ACTIVE_UPLOAD,
        STORAGE_KEYS.SNAPSHOTS,
        STORAGE_KEYS.REWARD_SNAPSHOTS,
        STORAGE_KEYS.AUDIT_LOG,
        'fade_sales_docs_v1',
        STORAGE_KEYS.INITIALIZED
      ].forEach(function (key) { localStorage.removeItem(key); });
    } catch (e) {}
    volatileBackendCache = null;
  }

  function getTheme() {
    try {
      return localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
    } catch (e) {
      return 'dark';
    }
  }

  function setTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, theme);
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
        document.documentElement.classList.remove('light');
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
      }
    } catch (e) {}
  }

  function getUploadHistory() {
    try {
      var raw = localStorage.getItem(STORAGE_KEYS.UPLOAD_LOG);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function addUploadHistory(entry) {
    try {
      var list = getUploadHistory();
      list.unshift(entry);
      localStorage.setItem(STORAGE_KEYS.UPLOAD_LOG, JSON.stringify(list.slice(0, 50)));
    } catch (e) {}
  }

  function replaceUploadHistory(entries) {
    try {
      var list = Array.isArray(entries) ? entries.slice(0, 50) : [];
      localStorage.setItem(STORAGE_KEYS.UPLOAD_LOG, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function recordUploadHistoryAsync(entry) {
    entry.id = entry.id || entry.timestamp;
    addUploadHistory(entry);
    if (!root.FADE_AUTH || !getActiveSession() || getActiveSession().role !== 'admin') {
      return { success: true, persisted: false };
    }
    try {
      await root.FADE_AUTH.persistUploadHistory(entry);
      return { success: true, persisted: true };
    } catch (error) {
      console.warn('Upload history could not sync to Supabase', error);
      return { success: false, persisted: false, reason: error.message };
    }
  }

  function hasSnapshot(uploadId) {
    if (!uploadId) return false;
    if (root.FADE_AUTH && getActiveSession()) {
      var backendEntry = getRollbackEntry(uploadId);
      return !!(backendEntry && backendEntry.hasSnapshot);
    }
    return false;
  }

  function isAdminSession() {
    var session = getActiveSession();
    return !!(session && session.role === 'admin');
  }

  function getRollbackEntry(uploadId) {
    return getUploadHistory().find(function (entry) {
      return (entry.id || entry.timestamp) === uploadId;
    }) || null;
  }

  function getRollbackCandidateId() {
    if (!root.FADE_AUTH || !getActiveSession()) return null;
    var history = getUploadHistory();
    var latestSuccessful = history.find(function (entry) { return entry.status === 'Success'; });
    if (!latestSuccessful) return null;
    var latestId = latestSuccessful.id || latestSuccessful.timestamp;
    if (!hasSnapshot(latestId)) return null;

    return latestId;
  }

  function canRollbackUpload(uploadId) {
    if (!uploadId || !isAdminSession() || getRollbackCandidateId() !== uploadId) return false;
    var entry = getRollbackEntry(uploadId);
    return !!(entry && entry.status === 'Success' && entry.hasSnapshot && hasSnapshot(uploadId));
  }

  function addAuditLog(entry) {
    try {
      var raw = localStorage.getItem(STORAGE_KEYS.AUDIT_LOG);
      var list = raw ? JSON.parse(raw) : [];
      list.unshift(entry);
      localStorage.setItem(STORAGE_KEYS.AUDIT_LOG, JSON.stringify(list.slice(0, 100)));
    } catch (e) {}
  }

  function finalizeUpload(entry, newInvoices, previousCount) {
    addUploadHistory(entry);
    try { localStorage.setItem(STORAGE_KEYS.ACTIVE_UPLOAD, entry.id); } catch (e) {}
    addAuditLog({
      action: 'UPLOAD_SUCCESS',
      uploadId: entry.id,
      filename: entry.filename,
      timestamp: new Date().toISOString(),
      rowsIngested: newInvoices.length,
      previousCount: previousCount
    });
  }

  function saveUploadWithSnapshot(newInvoices, entry, newRewards, newTargets, newPaymentLedger, newConsignment) {
    return { success: false, reason: 'Impor master harus tersimpan melalui Supabase.' };
  }

  async function saveUploadWithSnapshotAsync(newInvoices, entry, newRewards, newTargets, newPaymentLedger, newConsignment, salesRoster) {
    if (root.FADE_AUTH && getActiveSession()) {
      var datasetPersisted = false;
      try {
        entry.previousCount = getInvoices().length;
        entry.previousUploadId = getRollbackCandidateId();
        entry.hasSnapshot = true;
        entry.snapshotLocation = 'server';
        if (typeof root.FADE_AUTH.persistMasterDataset !== 'function') {
          throw new Error('Versi backend belum mendukung snapshot pemulihan. Data belum diubah; terapkan migrasi recovery Supabase terlebih dahulu.');
        }
        await root.FADE_AUTH.persistMasterDataset(newInvoices, newRewards, newTargets, newPaymentLedger, newConsignment, salesRoster, entry.id);
        datasetPersisted = true;
        var reloadError = null;
        try {
          hydrateFromBackend(await root.FADE_AUTH.loadDataset());
        } catch (error) {
          reloadError = error;
          entry.notes = [entry.notes, 'DATA_SAVED_VIEW_RELOAD_FAILED'].filter(Boolean).join(' · ');
          console.warn('Master data saved, but the in-page dataset could not reload.', error);
        }
        finalizeUpload(entry, newInvoices, entry.previousCount);
        try {
          await root.FADE_AUTH.persistUploadHistory(entry);
          return { success: true, uploadId: entry.id, historyPersisted: true, snapshotLocation: 'server', dataReloaded: !reloadError, reloadError: reloadError && reloadError.message };
        } catch (historyError) {
          console.warn('Invoice data saved, but upload history could not sync', historyError);
          return { success: true, uploadId: entry.id, historyPersisted: false, historyError: historyError.message, snapshotLocation: 'server', dataReloaded: !reloadError, reloadError: reloadError && reloadError.message };
        }
      } catch (error) {
        if (datasetPersisted) {
          entry.notes = [entry.notes, 'DATA_SAVED_VIEW_RELOAD_FAILED'].filter(Boolean).join(' · ');
          finalizeUpload(entry, newInvoices, entry.previousCount);
          try {
            await root.FADE_AUTH.persistUploadHistory(entry);
            return { success: true, uploadId: entry.id, historyPersisted: true, snapshotLocation: 'server', dataReloaded: false, reloadError: error.message };
          } catch (historyError) {
            return { success: true, uploadId: entry.id, historyPersisted: false, historyError: historyError.message, snapshotLocation: 'server', dataReloaded: false, reloadError: error.message };
          }
        }
        try { hydrateFromBackend(await root.FADE_AUTH.loadDataset()); }
        catch (reloadError) {
          clearSession();
          window.location.replace('./index.html?error=backend');
        }
        var backendError = error instanceof Error ? error : new Error(String(error));
        backendError.backendSave = true;
        throw backendError;
      }
    }

    return { success: false, reason: 'Koneksi Admin ke Supabase diperlukan; data tidak disimpan di browser.' };
  }

  async function rollbackUpload(uploadId) {
    try {
      if (!isAdminSession()) return { success: false, reason: 'Pemulihan data hanya dapat dilakukan oleh Admin.' };
      if (!root.FADE_AUTH || !getActiveSession()) return { success: false, reason: 'Pemulihan membutuhkan koneksi Supabase dan snapshot server.' };
      if (!canRollbackUpload(uploadId)) return { success: false, reason: 'Pemulihan hanya tersedia untuk unggahan sukses terbaru yang memiliki snapshot server.' };
      var history = getUploadHistory();
      var entry = history.find(function (row) { return (row.id || row.timestamp) === uploadId; });
      if (!entry) return { success: false, reason: 'Catatan unggahan tidak ditemukan dalam riwayat.' };
      if (typeof root.FADE_AUTH.restoreMasterSnapshot !== 'function') {
        return { success: false, reason: 'Backend belum menyediakan pemulihan snapshot. Terapkan migrasi recovery Supabase terlebih dahulu.' };
      }
      await root.FADE_AUTH.restoreMasterSnapshot(uploadId);
      hydrateFromBackend(await root.FADE_AUTH.loadDataset());
      entry.status = 'RolledBack';
      entry.hasSnapshot = false;
      entry.snapshotLocation = null;
      entry.notes = [entry.notes, 'Data dipulihkan ke snapshot sebelumnya'].filter(Boolean).join(' · ');
      replaceUploadHistory(history);
      try { localStorage.removeItem(STORAGE_KEYS.ACTIVE_UPLOAD); } catch (e) {}
      return { success: true, restoredCount: entry.previousCount || 0, filename: entry.filename, historyPersisted: true };
    } catch (e) {
      console.error('Failed to rollback upload', e);
      return { success: false, reason: e.message };
    }
  }

  async function deleteUploadHistory(identifier) {
    try {
      if (!isAdminSession()) return { success: false, reason: 'Hanya Admin yang dapat menghapus riwayat unggahan.' };
      var history = getUploadHistory();
      var entryIndex = history.findIndex(function (h) {
        return h.id === identifier || h.timestamp === identifier;
      });
      if (entryIndex === -1) return { success: false, reason: 'Catatan riwayat tidak ditemukan.' };
      var entry = history[entryIndex];
      if (root.FADE_AUTH) await root.FADE_AUTH.deleteUploadHistory(entry.id || entry.timestamp);
      history.splice(entryIndex, 1);
      localStorage.setItem(STORAGE_KEYS.UPLOAD_LOG, JSON.stringify(history));

      addAuditLog({
        action: 'DELETE_UPLOAD_HISTORY',
        uploadId: entry.id || null,
        filename: entry.filename,
        timestamp: new Date().toISOString(),
        dataChanged: false
      });
      return { success: true };
    } catch (e) {
      return { success: false, reason: e.message || 'Gagal menghapus catatan riwayat.' };
    }
  }

  init();

  var Store = {
    init: init,
    hydrateFromBackend: hydrateFromBackend,
    resetToDefault: resetToDefault,
    getInvoices: getInvoices,
    saveInvoices: saveInvoices,
    getRewards: getRewards,
    getPaymentLedger: getPaymentLedger,
    getScopedCollectionPayments: getScopedCollectionPayments,
    getScopedCollectionPaymentBasis: getScopedCollectionPaymentBasis,
    savePaymentLedger: savePaymentLedger,
    getConsignmentBalances: getConsignmentBalances,
    saveConsignmentBalances: saveConsignmentBalances,
    saveRewards: saveRewards,
    saveTargets: saveTargets,
    addInvoice: addInvoice,
    updateInvoice: updateInvoice,
    deleteInvoice: deleteInvoice,
    recordPayment: recordPayment,
    generateNextInvoiceId: generateNextInvoiceId,
    getTargets: getTargets,
    getSalesMonthlyMetrics: getSalesMonthlyMetrics,
    waitForPendingWrites: function () { return pendingBackendWrites; },
    getSalesList: getSalesList,
    getUniqueSalesNames: getUniqueSalesNames,
    getUniqueStoreNames: getUniqueStoreNames,
    getUniqueProductNames: getUniqueProductNames,
    getStoresList: getStoresList,
    getActiveSession: getActiveSession,
    setActiveSession: setActiveSession,
    clearSession: clearSession,
    getTheme: getTheme,
    setTheme: setTheme,
    getUploadHistory: getUploadHistory,
    addUploadHistory: addUploadHistory,
    replaceUploadHistory: replaceUploadHistory,
    recordUploadHistoryAsync: recordUploadHistoryAsync,
    saveUploadWithSnapshot: saveUploadWithSnapshot,
    saveUploadWithSnapshotAsync: saveUploadWithSnapshotAsync,
    rollbackUpload: rollbackUpload,
    canRollbackUpload: canRollbackUpload,
    deleteUploadHistory: deleteUploadHistory,
    deleteFailedUpload: deleteUploadHistory,
    hasSnapshot: hasSnapshot,
    STORAGE_KEYS: STORAGE_KEYS
  };

  root.FADE_STORE = Store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
