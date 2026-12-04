'use strict';

const assert = require('node:assert/strict');
const engine = require('../assets/js/engine/business-engine.js');

const invoices = [
  {
    id: 'HANDOVER-1', date: '2026-11-05', salesName: 'Ismail', salesHistoris: 'Ismail',
    salesSaatIni: 'Ismail', salesKpiOrder: 'Ismail', salesKpiPembayaran: 'Niko',
    qty: 7, invoiceTotal: 700, paidTotal: 100, lastPaymentDate: '2026-11-05', paymentSnapshotAvailable: true
  },
  {
    id: 'TEAM-1', date: '2026-11-06', salesName: 'Aldy', salesHistoris: 'Aldy',
    salesSaatIni: 'Aldy', salesKpiOrder: 'Aldy', salesKpiPembayaran: 'Aldy',
    qty: 3, invoiceTotal: 300, paidTotal: 50, lastPaymentDate: '2026-11-06', paymentSnapshotAvailable: true
  },
  {
    id: 'NURDIN-TEAM', date: '2026-11-06', salesName: 'Nurdin', salesHistoris: 'Nurdin',
    salesSaatIni: 'Nurdin', salesKpiOrder: 'Nurdin', salesKpiPembayaran: 'Nurdin',
    qty: 4, invoiceTotal: 400, paidTotal: 0, paymentSnapshotAvailable: true
  },
  {
    id: 'RUDIN-NEW', date: '2026-11-06', salesName: 'Rudin', salesHistoris: 'Rudin',
    salesSaatIni: 'Rudin', salesKpiOrder: 'Rudin', salesKpiPembayaran: 'Rudin',
    qty: 5, invoiceTotal: 500, paidTotal: 0, paymentSnapshotAvailable: true
  },
  {
    id: 'HISTORIC-ONLY', date: '2026-11-07', salesName: 'Mey', salesHistoris: 'Mey',
    salesSaatIni: 'Mey', salesKpiOrder: 'Mey', salesKpiPembayaran: 'Ismail',
    qty: 99, invoiceTotal: 9900, paidTotal: 900, lastPaymentDate: '2026-11-07', paymentSnapshotAvailable: true
  }
];

assert.deepEqual(
  engine.filterByScope(invoices, 'sales_manager', null, 'all').map((invoice) => invoice.id),
  ['TEAM-1', 'NURDIN-TEAM'],
  'Manager general invoice views must exclude historic invoices even when the active team collects their payment'
);
assert.equal(engine.isAruActiveSalesName('Nurdin'), true,
  'Nurdin is an active Aru team member');
assert.equal(engine.isAruActiveSalesName('Rudin'), false,
  'new Sales Rudin is not part of Manager Aru scope');
assert.deepEqual(
  engine.filterByAttribution(invoices, 'order', 'sales_manager', null, 'all').map((invoice) => invoice.id),
  ['TEAM-1', 'NURDIN-TEAM'],
  'Manager sales and order metrics must exclude historical Sales attribution'
);
assert.deepEqual(
  engine.filterByAttribution(invoices, 'order', 'sales', 'Ismail', 'Ismail').map((invoice) => invoice.id),
  ['HANDOVER-1'],
  'A Sales account may see its own order attribution without inheriting invoices owned by historical Sales through payment attribution alone'
);
assert.deepEqual(
  engine.filterByAttribution(invoices, 'payment', 'sales_manager', null, 'all').map((invoice) => invoice.id),
  ['HANDOVER-1', 'TEAM-1', 'NURDIN-TEAM'],
  'Manager collection may include historic invoices only when an active Aru member is the payment owner'
);
assert.deepEqual(
  engine.filterByAttribution(invoices, 'payment', 'sales_manager', null, 'Niko').map((invoice) => invoice.id),
  ['HANDOVER-1'],
  'Manager member filtering must retain only that active member’s attributed collection'
);

const summary = engine.calculateSummary(invoices, {}, {
  role: 'sales_manager', mode: 'bulan', periode: '2026-11', snapshot: '2026-11-22',
  scopedCollectionPaymentBasis: 'invoice_snapshot',
  scopedCollectionPayments: [
    { invoiceId: 'HANDOVER-1', storeName: 'Handover Shop', invoiceDate: '2026-11-05', date: '2026-11-05', amount: 100, salesName: 'Niko', originType: 'handover', sourceType: 'invoice_snapshot' },
    { invoiceId: 'TEAM-1', storeName: 'Team Shop', invoiceDate: '2026-11-06', date: '2026-11-06', amount: 50, salesName: 'Aldy', originType: 'own', sourceType: 'invoice_snapshot' }
  ]
});
assert.equal(summary.totalQty, 7, 'Manager sales KPI must count only active-team order attribution');
assert.equal(summary.totalCurrentPicInvoicesInScope, 2, 'Manager general portfolio must include Nurdin and exclude historical-only invoices');
assert.equal(summary.pembayaranMasuk, 150, 'Manager Collection must retain active-team paid invoices including handover');
assert.equal(summary.paymentOriginTotals.handover, 100, 'Manager Collection must identify handover payment totals');
assert.equal(summary.paymentOriginTotals.own, 50, 'Manager Collection must identify own-order payments');
assert.equal(summary.paymentTransactions.some((payment) => Object.hasOwn(payment, 'salesHistoris')), false,
  'Manager Collection rows must not include historical Sales attribution');
assert.equal(summary.paymentTransactions.some((payment) => Object.hasOwn(payment, 'orderSalesName')), false,
  'Manager Collection rows must not include the historical order owner');

const unavailableManagerPayments = engine.calculateSummary(invoices, {}, {
  role: 'sales_manager', mode: 'bulan', periode: '2026-11', snapshot: '2026-11-22',
  paymentLedger: [{ invoiceId: 'HISTORIC-ONLY', date: '2026-11-07', amount: 900, salesName: 'Ismail' }]
});
assert.equal(unavailableManagerPayments.paymentDataAvailable, false,
  'Manager payment metrics must fail closed when the scoped server projection is missing');
assert.equal(unavailableManagerPayments.paymentTransactions.length, 0,
  'Manager payment metrics must not fall back to invoice snapshots or raw ledger rows');

const salesSummary = engine.calculateSummary(invoices, {}, {
  role: 'sales', userSales: 'Aldy', mode: 'bulan', periode: '2026-11', snapshot: '2026-11-22',
  scopedCollectionPaymentBasis: 'invoice_snapshot',
  scopedCollectionPayments: [
    { invoiceId: 'TEAM-1', storeName: 'Team Shop', invoiceDate: '2026-11-06', paymentDate: '2026-11-06', amount: 50, salesName: 'Aldy', originType: 'own', sourceType: 'invoice_snapshot' },
    { invoiceId: 'HANDOVER-1', storeName: 'Handover Shop', invoiceDate: '2026-11-05', paymentDate: '2026-11-05', amount: 100, salesName: 'Niko', originType: 'handover', sourceType: 'invoice_snapshot' }
  ]
});
assert.equal(salesSummary.pembayaranMasuk, 50, 'A Sales account must only receive its own safe Collection rows');
assert.deepEqual(salesSummary.paymentTransactions.map((payment) => payment.invoiceId), ['TEAM-1'],
  'A Sales account must not see another Sales member’s Collection entry');

const unavailableSalesPayments = engine.calculateSummary(invoices, {}, {
  role: 'sales', userSales: 'Aldy', mode: 'bulan', periode: '2026-11', snapshot: '2026-11-22',
  paymentLedger: [{ invoiceId: 'HISTORIC-ONLY', date: '2026-11-07', amount: 900, salesName: 'Aldy' }]
});
assert.equal(unavailableSalesPayments.paymentDataAvailable, false,
  'A Sales payment metric must fail closed without the scoped server projection');
assert.equal(unavailableSalesPayments.paymentTransactions.length, 0,
  'A Sales account must not fall back to invoice snapshots or raw ledger rows');

const comparison = engine.calculateComparison(invoices, {}, {
  role: 'sales_manager', mode: 'bulan', periode: '2026-11', snapshot: '2026-11-22',
  scopedCollectionPaymentBasis: 'invoice_snapshot',
  scopedCollectionPayments: [
    { invoiceId: 'TEAM-1', date: '2026-11-06', amount: 50, salesName: 'Aldy', sourceType: 'invoice_snapshot' },
    { invoiceId: 'HANDOVER-1', date: '2026-11-05', amount: 100, salesName: 'Niko', sourceType: 'invoice_snapshot' }
  ]
});
assert.deepEqual(
  comparison.rows.map((row) => row.sales).sort(),
  ['Aru', 'Aldy', 'Akim', 'Niko', 'Nurdin', 'Ronald'].sort(),
  'Manager comparison must contain Aru (own data, revisi 4 Des) plus the five named Aru members'
);
assert.equal(comparison.rows.some((row) => ['Ismail', 'Mey'].includes(row.sales)), false,
  'Manager comparison must never expose historical Sales names');

// Revisi 4 Des: akun Sales Manager harus melihat data Aru sendiri,
// dan invoice limpahan yang PIC-nya anggota tim tetap terlihat.
const aruOwn = { id: 'ARU-OWN', date: '2026-11-08', salesName: 'Aru', salesHistoris: 'Aru', salesSaatIni: 'Aru', salesKpiOrder: 'Aru', salesKpiPembayaran: 'Aru', qty: 10, invoiceTotal: 1000, paidTotal: 0, paymentSnapshotAvailable: true };
const handoverToRonald = { id: 'HO-RONALD', date: '2026-08-08', salesName: 'Ronald', salesHistoris: 'Ismail', salesSaatIni: 'Ronald', salesKpiOrder: 'Ismail', salesKpiPembayaran: 'Ronald', qty: 6, invoiceTotal: 600, paidTotal: 0, paymentSnapshotAvailable: true };
assert.deepEqual(engine.filterByScope([aruOwn, handoverToRonald], 'sales_manager', null, 'all').map((i) => i.id), ['ARU-OWN', 'HO-RONALD'],
  'Manager portfolio includes Aru own invoices and handover invoices now held by a team member');
assert.deepEqual(engine.filterByAttribution([aruOwn, handoverToRonald], 'order', 'sales_manager', null, 'all').map((i) => i.id), ['ARU-OWN'],
  'Historical order owners still never count toward Manager sales KPI');
assert.deepEqual(engine.filterByScope([aruOwn, handoverToRonald], 'sales_manager', null, 'ARU TEAM').map((i) => i.id), ['HO-RONALD'],
  'ARU TEAM accumulates the five members only');

console.log('PASS: Manager dashboard boundary keeps historical invoices in eligible Collection only.');
