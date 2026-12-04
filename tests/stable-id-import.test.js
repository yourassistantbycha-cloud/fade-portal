'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/engine/master-data-importer.js'), 'utf8');
const validator = require('../assets/js/engine/validator.js');
const context = { console, Set, Map, Date, Math, Number, String, Array, Object, JSON, RegExp, FADE_VALIDATOR: validator };
vm.runInNewContext(source, context);

const importer = context.FADE_MASTER_IMPORTER;
const ledger = [
  ['Payment_ID', 'Invoice_ID', 'Tanggal_Pembayaran', 'Nominal_IDR', 'Sales_Penagih'],
  ['PAY-1', 'INV-1', '2026-11-01', 100, 'Aru'],
  ['PAY-1', 'INV-1', '2026-11-02', 100, 'Aru']
];
const invoices = [
  ['Invoice_ID', 'Terbayar_IDR'],
  ['INV-1', 200]
];
assert.throws(
  () => importer.parsePaymentLedger(ledger, null, invoices, {}, [{ id: 'SLS-ARU', name: 'Aru' }]),
  /Payment_ID ganda/,
  'duplicate Payment_ID must not silently aggregate duplicate transaction rows'
);
console.log('PASS: duplicate Payment_ID is surfaced before persistence.');

const emptyLedger = [
  ['Payment_ID', 'Invoice_ID', 'Tanggal_Pembayaran', 'Nominal_IDR', 'Sales_Penagih'],
  ['', 'INV-1', '2026-11-01', 100, 'Aru']
];
assert.throws(
  () => importer.parsePaymentLedger(emptyLedger, null, invoices, {}, [{ id: 'SLS-ARU', name: 'Aru' }]),
  /Payment_ID kosong/,
  'empty Payment_ID must never become a persisted transaction identity'
);
console.log('PASS: empty Payment_ID is rejected before persistence.');
