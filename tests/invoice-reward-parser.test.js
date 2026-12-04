'use strict';

const assert = require('node:assert/strict');
const { processParsedRows } = require('../assets/js/engine/excel-importer.js');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const validator = require('../assets/js/engine/validator.js');
const importerSource = fs.readFileSync(path.join(__dirname, '../assets/js/engine/master-data-importer.js'), 'utf8');
const context = { console, Set, Map, Date, Math, Number, String, Array, Object, JSON, RegExp, FADE_VALIDATOR: validator };
vm.runInNewContext(importerSource, context);

const invoiceRows = [
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini (PIC saat ini)', 'QTY_PCS', 'Nilai_Invoice'],
  [' INV-1 ', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, 1000],
  ['INV-1', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 3, 1500]
];
const invoiceResult = processParsedRows(invoiceRows, { cutoff: '2026-12-31', allowPartial: true });
assert.equal(invoiceResult.success, true);
assert.equal(invoiceResult.validCount, 1);
assert.equal(invoiceResult.records[0].invoice_id, 'INV-1');
assert.equal(invoiceResult.records[0].qty, 3);
assert.equal(invoiceResult.records[0].invoice_total_idr, 1500);
assert.equal(invoiceResult.duplicateInvoiceIds.length, 1);

const blankAmountsOnExistingInvoice = processParsedRows([
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Terbayar_IDR'],
  ['INV-EXISTING', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, '', '']
], {
  cutoff: '2026-12-31',
  allowPartial: true,
  existingInvoiceIds: ['INV-EXISTING']
});
assert.equal(blankAmountsOnExistingInvoice.records[0]._isValid, true,
  'blank amount fields must remain valid for an invoice already stored by Invoice_ID');
assert.ok(blankAmountsOnExistingInvoice.records[0]._missingFields.includes('invoice_total_idr'));
assert.ok(blankAmountsOnExistingInvoice.records[0]._missingFields.includes('paid_total_idr'));

const blankAmountsWithPaddedExistingId = processParsedRows([
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Terbayar_IDR'],
  ['INV-EXISTING', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, '', '']
], {
  cutoff: '2026-12-31',
  allowPartial: true,
  existingInvoiceIds: [' INV-EXISTING ']
});
assert.equal(blankAmountsWithPaddedExistingId.records[0]._isValid, true,
  'existing invoice identity must normalize surrounding whitespace before blank-value validation');

const invalidOptionalInvoiceNumbers = [
  ['Harga_Satuan_IDR', 'unit_price_idr'],
  ['Penyelesaian_Lain_IDR', 'other_settlement_idr'],
  ['Outstanding_IDR', 'outstanding_idr'],
  ['Qty_Gratis_PCS', 'qty_free']
];
invalidOptionalInvoiceNumbers.forEach(([header, field]) => {
  const headers = ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Terbayar_IDR', 'Harga_Satuan_IDR', 'Penyelesaian_Lain_IDR', 'Outstanding_IDR', 'Qty_Gratis_PCS'];
  const values = ['INV-INVALID-NUMBER', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, 1000, 0, 500, 0, 1000, 0];
  values[headers.indexOf(header)] = 'bukan angka';
  const result = processParsedRows([headers, values], { cutoff: '2026-12-31', allowPartial: true });
  assert.equal(result.records[0]._isValid, false, `${field} with non-empty invalid text must be rejected`);
  assert.ok(result.records[0]._errors.some((error) => error.field === field), `${field} invalidity must identify the source field`);
});

const negativePriceWithBlankExistingTotal = processParsedRows([
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Harga_Satuan_IDR'],
  ['INV-EXISTING', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, '', -500]
], { cutoff: '2026-12-31', allowPartial: true, existingInvoiceIds: ['INV-EXISTING'] });
assert.equal(negativePriceWithBlankExistingTotal.records[0]._isValid, false,
  'a negative unit price must not pass simply because an existing invoice total is blank');
assert.ok(negativePriceWithBlankExistingTotal.records[0]._errors.some((error) => error.field === 'unit_price_idr'));

const explicitZeroPayment = processParsedRows([
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Terbayar_IDR'],
  ['INV-ZERO-PAID', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, 1000, 0]
], { cutoff: '2026-12-31', allowPartial: true });
assert.equal(explicitZeroPayment.records[0]._isValid, true);
assert.equal(explicitZeroPayment.records[0].paid_total_idr, 0,
  'an explicit zero payment must stay distinct from a blank cell');

const invalidPaymentText = processParsedRows([
  ['Invoice_ID', 'Tanggal_Invoice', 'Nama_Toko', 'Sales_KPI_Order', 'Sales_Saat_Ini', 'QTY_PCS', 'Nilai_Invoice', 'Terbayar_IDR'],
  ['INV-INVALID-PAID', '2026-11-03', 'Toko Satu', 'Aru', 'Aru', 2, 1000, 'tidak tahu']
], { cutoff: '2026-12-31', allowPartial: true });
assert.equal(invalidPaymentText.records[0]._isValid, false,
  'non-empty invalid payment text must still be rejected');

const rewardRows = [
  ['Reward_ID', 'Nama_Toko', 'Invoice_ID_Utama', 'Jumlah_Invoice', 'PIC_Collection', 'Bulan_Invoice_Sumber', 'Nilai_Invoice_Sumber_IDR', 'Client_ID', 'Qty_Device', 'Qty_Liquid', 'Qty_Cartridge', 'Rebate_Toko_IDR', 'Insentif_Vaporista_IDR', 'Xtra_Incentive_IDR', 'Total_Reward_IDR', 'Outstanding_Invoice_IDR'],
  [' RWD-1 ', 'Toko Satu', 'INV-1', 1, 'Aru', '2026-11', 1500, 'CLI-1', 0, 0, 0, 0, 0, 0, 0, 0]
];
const rewardResult = context.FADE_MASTER_IMPORTER.parseRewardRows(rewardRows);
assert.equal(rewardResult.length, 1);
assert.equal(rewardResult[0].rewardId, 'RWD-1');
assert.equal(rewardResult[0].primaryInvoiceId, 'INV-1');
assert.equal(rewardResult[0].clientId, 'CLI-1');
assert.equal(rewardResult[0].sourceInvoiceMonth, '2026-11');
assert.equal(rewardResult[0].sourceInvoiceValue, 1500);
assert.equal(rewardResult[0]._sourceRowNumber, 2);
assert.equal(rewardResult.warnings.length, 0);

const incompleteRewards = context.FADE_MASTER_IMPORTER.parseRewardRows([
  ['Reward_ID', 'Nama_Toko', 'Client_ID', 'Bulan_Invoice_Sumber', 'Nilai_Invoice_Sumber_IDR'],
  ['RWD-2', 'Toko Dua', 'CLI-2', '2026-11', '']
]);
assert.match(incompleteRewards.warnings[0], /Client_Reward_Tracking baris 2: .*nilai_invoice_sumber_idr.* kosong/);
const invalidRewards = context.FADE_MASTER_IMPORTER.parseRewardRows([
  ['Reward_ID', 'Nama_Toko', 'Client_ID', 'Bulan_Invoice_Sumber', 'Nilai_Invoice_Sumber_IDR'],
  ['RWD-3', 'Toko Tiga', 'CLI-3', '2026-11', 'teks']
]);
assert.deepEqual(Array.from(invalidRewards[0]._invalidFields), ['nilai_invoice_sumber_idr']);
assert.match(invalidRewards.warnings.find((warning) => warning.includes('bukan angka')), /nilai_invoice_sumber_idr bukan angka/);
assert.equal(invalidRewards[0].sourceInvoiceValue, null,
  'invalid numeric reward values must remain distinguishable from an explicit zero');
const blankNewReward = context.FADE_MASTER_IMPORTER.preserveRewardValues(incompleteRewards, []);
assert.equal(blankNewReward[0].sourceInvoiceValue, null,
  'blank numeric fields on a new reward must remain blank instead of being stored as zero');

const incompleteDetailRows = [
  ['Invoice_ID', 'Tanggal_Invoice', 'Client_ID', 'Nama_Toko', 'Sales_Saat_Ini', 'Jenis_Transaksi', 'SKU', 'Nama_Produk', 'Kategori', 'Status_Baris', 'Qty', 'Harga_Satuan_IDR', 'Net_IDR', 'Potongan_Baris_IDR', 'Catatan', 'Alokasi_Diskon_Faktur_IDR', 'Net_Setelah_Diskon_Faktur_IDR', 'Sales_KPI_Order', 'KPI_ID QTY'],
  ['INV-1', '2026-11-01', 'CLI-1', 'Toko Satu', 'Aru', 'Reguler', 'SKU-A', 'Produk', 'Pod', 'Terjual', '', 500, 500, 0, '', 0, 500, 'Aru', '2026-11|Aru'],
  ['', '2026-11-01', 'CLI-1', 'Toko Satu', 'Aru', 'Reguler', 'SKU-B', 'Produk', 'Pod', 'Terjual', 2, 450, 900, 0, '', 0, 900, 'Aru', '2026-11|Aru']
];
const details = context.FADE_MASTER_IMPORTER.parseInvoiceDetails(incompleteDetailRows);
assert.deepEqual(Array.from(details.warnings), [
  'Invoice_Detail baris 2 (INV-1): Qty kosong; baris detail dilewati.',
  'Invoice_Detail baris 3: Invoice_ID kosong; baris detail dilewati.'
]);
assert.equal(details.invalidInvoiceIds.has('INV-1'), true);
assert.equal(details['INV-1'], undefined, 'one invalid row must prevent partial replacement of the invoice detail set');
const incompleteDetailSchema = context.FADE_MASTER_IMPORTER.parseInvoiceDetails([
  ['Invoice_ID', 'SKU', 'Qty', 'Net_IDR'],
  ['INV-2', 'SKU-C', 1, 250]
]);
assert.match(incompleteDetailSchema.warnings[0], /Invoice_Detail header: kolom .* tidak ditemukan/);
assert.equal(incompleteDetailSchema.invalidInvoiceIds.has('INV-2'), true, 'missing fixed detail columns prevent overwriting the stored detail group');

const blankOptionalDetailFields = context.FADE_MASTER_IMPORTER.parseInvoiceDetails([
  ['Invoice_ID', 'Tanggal_Invoice', 'Client_ID', 'Nama_Toko', 'Sales_Saat_Ini', 'Jenis_Transaksi', 'SKU', 'Nama_Produk', 'Kategori', 'Status_Baris', 'Qty', 'Harga_Satuan_IDR', 'Net_IDR', 'Potongan_Baris_IDR', 'Catatan', 'Alokasi_Diskon_Faktur_IDR', 'Net_Setelah_Diskon_Faktur_IDR', 'Sales_KPI_Order', 'KPI_ID QTY'],
  ['INV-OPTIONAL', '2026-11-03', 'CLI-1', 'Toko Satu', 'Aru', 'Reguler', 'SKU-A', 'Produk', 'Pod', 'Terjual', 2, 500, 1000, 0, '', '', '', 'Aru', '']
]);
assert.equal(blankOptionalDetailFields['INV-OPTIONAL'].length, 1,
  'blank optional detail columns must not prevent valid detail rows from being imported');
assert.equal(blankOptionalDetailFields.invalidInvoiceIds.has('INV-OPTIONAL'), false,
  'blank optional detail columns must not mark the invoice detail group invalid');
assert.equal(blankOptionalDetailFields['INV-OPTIONAL'][0].invoiceDiscountAllocation, null,
  'blank optional money fields must remain blank instead of becoming zero');
assert.equal(blankOptionalDetailFields['INV-OPTIONAL'][0].netAfterInvoiceDiscount, null,
  'blank optional net value must remain blank instead of becoming zero');
assert.equal(blankOptionalDetailFields['INV-OPTIONAL'][0].kpiIdQty, '',
  'a blank KPI QTY key stays blank rather than being fabricated during import');
assert.equal(blankOptionalDetailFields.warnings.length, 1,
  'optional blank values must be summarized once rather than once per detail row');
assert.match(blankOptionalDetailFields.warnings[0], /Alokasi_Diskon_Faktur_IDR.*Net_Setelah_Diskon_Faktur_IDR.*KPI_ID QTY/);

const invalidOptionalDetailNumber = context.FADE_MASTER_IMPORTER.parseInvoiceDetails([
  ['Invoice_ID', 'Tanggal_Invoice', 'Client_ID', 'Nama_Toko', 'Sales_Saat_Ini', 'Jenis_Transaksi', 'SKU', 'Nama_Produk', 'Kategori', 'Status_Baris', 'Qty', 'Harga_Satuan_IDR', 'Net_IDR', 'Potongan_Baris_IDR', 'Catatan', 'Alokasi_Diskon_Faktur_IDR', 'Net_Setelah_Diskon_Faktur_IDR', 'Sales_KPI_Order', 'KPI_ID QTY'],
  ['INV-INVALID-OPTIONAL', '2026-11-03', 'CLI-1', 'Toko Satu', 'Aru', 'Reguler', 'SKU-A', 'Produk', 'Pod', 'Terjual', 2, 500, 1000, 0, '', 'abc', '', 'Aru', '']
]);
assert.equal(invalidOptionalDetailNumber.invalidInvoiceIds.has('INV-INVALID-OPTIONAL'), true,
  'non-empty invalid optional numeric values must still invalidate the invoice detail group');
assert.match(invalidOptionalDetailNumber.warnings[0], /alokasi_diskon_faktur_idr bukan angka/);

const targetRows = [
  ['Periode', 'Sales', 'Target_PCS', 'QTY_Terjual', 'Revenue_IDR'],
  ['2026-11', 'Aru', '', '', 1200]
];
const targets = context.FADE_MASTER_IMPORTER.parseSalesTargets(targetRows, [{ id: 'SLS-ARU', name: 'Aru' }]);
assert.equal(targets[0].targetSet, false, 'blank target remains unset, not zero');
assert.deepEqual(Array.from(targets.warnings), [
  'Sales_Monthly header: kolom terbayar_idr, outstanding_idr, invoice_count, client_count tidak ditemukan; nilai lama dipertahankan bila tersedia.',
  'Sales_Monthly: Target_PCS kosong pada 1 baris (contoh baris 2); target belum ditetapkan.',
  'Sales_Monthly: Qty_Terjual kosong pada 1 baris (contoh baris 2); nilai lama dipertahankan bila tersedia.'
]);
const priorTargets = context.FADE_MASTER_IMPORTER.preserveSalesMonthlyValues(targets, [{ key: targets[0].key, target: 600, qty: 25, revenue: 1200, salesType: 'Staff' }]);
assert.equal(priorTargets[0].data.qty, 25, 'blank metric keeps the value already stored for the same Sales/month');
assert.equal(priorTargets[0].targetSet, false, 'blank target remains unset even when a previous target row exists');

const manyBlankTargets = context.FADE_MASTER_IMPORTER.parseSalesTargets([
  ['KPI_ID', 'Periode', 'Sales', 'Jenis_Sales', 'Target_PCS', 'Qty_Terjual', 'Achievement', 'Gap_PCS', 'Revenue_IDR', 'Terbayar_IDR', 'Outstanding_IDR', 'Invoice_Count', 'Client_Count'],
  ...Array.from({ length: 20 }, (_, index) => ['', '2026-11', 'Sales ' + (index + 1), 'Staff', '', 1, 0, 0, 1000, 500, 500, 1, 1])
]);
assert.equal(manyBlankTargets.length, 20, 'a blank optional target does not discard its monthly metric row');
assert.equal(manyBlankTargets.warnings.length, 1, 'same-field blank targets are summarized rather than warned one row at a time');
assert.match(manyBlankTargets.warnings[0], /Target_PCS kosong pada 20 baris/);
assert.match(manyBlankTargets.warnings[0], /contoh baris 2, 3, 4/);

const preservedRewards = context.FADE_MASTER_IMPORTER.preserveRewardValues(incompleteRewards, [{ rewardId: 'RWD-2', sourceInvoiceValue: 875, qtyDevice: 4 }]);
assert.equal(preservedRewards[0].sourceInvoiceValue, 875, 'blank Reward_ID fields keep the existing numeric value');
const preservedInvalidReward = context.FADE_MASTER_IMPORTER.preserveRewardValues(invalidRewards, [{ rewardId: 'RWD-3', sourceInvoiceValue: 975 }]);
assert.equal(preservedInvalidReward[0].sourceInvoiceValue, 975, 'invalid Reward_ID fields keep the existing numeric value');

const explicitZeroReward = context.FADE_MASTER_IMPORTER.parseRewardRows([
  ['Reward_ID', 'Nama_Toko', 'Client_ID', 'Bulan_Invoice_Sumber', 'Nilai_Invoice_Sumber_IDR'],
  ['RWD-4', 'Toko Empat', 'CLI-4', '2026-11', 0]
]);
const zeroStaysZero = context.FADE_MASTER_IMPORTER.preserveRewardValues(explicitZeroReward, [{ rewardId: 'RWD-4', sourceInvoiceValue: 800 }]);
assert.equal(zeroStaysZero[0].sourceInvoiceValue, 0, 'an explicit zero remains distinct from a blank source cell');

const consignment = context.FADE_MASTER_IMPORTER.parseConsignmentBalances([
  ['Client_ID', 'Nama_Toko', 'SKU', 'Qty_Titip', 'Qty_Terbayar', 'Qty_Retur_Rusak', 'Qty_Sisa', 'Subtotal_Sisa_IDR', 'Sales_Saat_Ini'],
  ['CLI-1', 'Toko Satu', 'SKU-A', 4, 1, 0, 3, 300, 'Aru'],
  ['CLI-1', 'Toko Satu', '', 2, 0, 0, 2, 200, 'Aru'],
  ['CLI-2', 'Toko Dua', 'SKU-B', 3, 0, 0, 3, 300, 'No Sales']
], [{ id: 'SLS-ARU', name: 'Aru' }], null, { allowUnmappedSales: true });
assert.equal(consignment.length, 2, 'valid Consignment rows continue even when another source row is malformed');
assert.equal(consignment[0].id, 'CLI-1:SKU-A');
assert.equal(consignment[1].salesId, null, 'No Sales remains explicitly unassigned');
assert.match(consignment.warnings[0], /Consignment_Saldo baris 3: Client_ID, SKU, atau Nama_Toko kosong; baris dilewati/);

const consignmentWithExistingIds = context.FADE_MASTER_IMPORTER.parseConsignmentBalances([
  ['Client_ID', 'Nama_Toko', 'SKU', 'Qty_Titip', 'Qty_terbayar', 'Qty_Retur_Rusak', 'Qty_Sisa', 'Subtotal_Sisa_IDR', 'Sales_Saat_Ini'],
  ['CLI-1', 'Toko Satu', 'SKU-A', 5, 2, 0, 3, 300, 'Aru'],
  ['CLI-3', 'Toko Tiga', 'SKU-C', 1, 0, 0, 1, 100, 'Aru']
], [{ id: 'SLS-ARU', name: 'Aru' }], null, {
  allowUnmappedSales: true,
  existingBalances: [
    { id: 'legacy-consignment-1', clientId: 'CLI-1', sku: 'SKU-A' }
  ]
});
assert.equal(consignmentWithExistingIds[0].id, 'legacy-consignment-1', 'matching Client_ID + SKU updates the existing server row ID');
assert.equal(consignmentWithExistingIds[1].id, 'CLI-3:SKU-C', 'new Client_ID + SKU pairs receive a stable deterministic ID');
