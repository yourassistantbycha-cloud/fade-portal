'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = { TextEncoder, Uint8Array, Set, Map, Date, Math, Number, String, Array, Object, JSON, RegExp };
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/vendor/xlsx-writer.js'), 'utf8'), context);
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/engine/master-exporter.js'), 'utf8'), context);

const store = {
  getInvoices: () => [{
    id: 'SI-1', date: '2026-11-03', storeId: 'C-1', storeName: 'Toko Satu',
    salesHistoris: 'Mey', salesSaatIni: 'Aru', salesKpiOrder: 'Mey', salesKpiPembayaran: 'Aru',
    qty: 2, invoiceTotal: 200000, paidTotal: 50000,
    productItems: [{
      sku: 'SKU-1', name: 'Device', category: 'Device', transactionType: 'Reguler', status: 'Terjual',
      qty: 2, unitPrice: 100000, subtotal: 200000, discount: 0, invoiceDiscountAllocation: 10000,
      netAfterInvoiceDiscount: 190000, salesKpiOrder: 'Mey', kpiIdQty: '2026-11|Mey'
    }]
  }],
  getRewards: () => [{ rewardId: 'RWD-1', storeName: 'Toko Satu', totalReward: 10000 }],
  getTargets: () => ({ 'SLS-ARU|2026-11': 20 }),
  getSalesMonthlyMetrics: () => [{
    key: 'SLS-ARU|2026-11', salesId: 'SLS-ARU', salesName: 'Aru', period: '2026-11',
    targetSet: true, target: 20, qty: 5, revenue: 500000, paid: 100000, outstanding: 400000,
    invoiceCount: 2, clientCount: 1,
    sourceHeaders: ['Catatan', 'Gap_PCS', 'Jenis_Sales', 'Achievement'],
    sourceRow: ['tetap', -15, 'Manager', 0.25]
  }],
  getConsignmentBalances: () => []
};

const sheets = context.FADE_MASTER_EXPORTER.build(store);
assert.deepEqual(Array.from(sheets, sheet => sheet.name), [
  'Invoice_Collection', 'Invoice_Detail', 'Sales_Monthly', 'Client_Reward_Tracking', 'Consignment_Saldo'
]);
assert.deepEqual(Array.from(sheets, sheet => sheet.rows[0].length), [27, 19, 14, 31, 16], 'export headers must match the approved five-sheet master widths');
assert.equal(sheets[1].rows[0].length, 19, 'Invoice_Detail must keep all four approved added columns');
assert.equal(sheets[1].rows[1][15], 10000, 'invoice discount allocation must be exported');
assert.equal(sheets[1].rows[1][16], 190000, 'net after invoice discount must be exported');
assert.equal(sheets[1].rows[1][17], 'Mey', 'sales order attribution must be exported');
assert.equal(sheets[1].rows[1][18], '2026-11|Mey', 'QTY KPI key must be exported');
assert.equal(sheets[2].rows[1][3], 'Manager', 'optional Sales_Monthly fields must map by header, not source column position');
assert.equal(sheets[2].rows[1][6].value, 0.25, 'existing achievement value must survive export');

const bytes = context.FADE_XLSX_WRITER.create(sheets);
assert.equal(bytes[0], 0x50, 'export must be an XLSX ZIP archive');
assert.equal(bytes[1], 0x4b, 'export must be an XLSX ZIP archive');
if (process.env.FADE_TEST_XLSX_OUT) fs.writeFileSync(process.env.FADE_TEST_XLSX_OUT, Buffer.from(bytes));

function readStoredZip(buffer) {
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    assert.equal(method, 0, 'test reader expects the writer’s stored ZIP entries');
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.toString('utf8', nameStart, nameStart + nameLength);
    entries.set(name, buffer.toString('utf8', dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

const zip = readStoredZip(Buffer.from(bytes));
const workbook = zip.get('xl/workbook.xml');
assert.ok(workbook, 'workbook.xml must be present');
for (const name of ['Invoice_Collection', 'Invoice_Detail', 'Sales_Monthly', 'Client_Reward_Tracking', 'Consignment_Saldo']) {
  assert.ok(workbook.includes(`name="${name}"`), `${name} must be present in workbook.xml`);
}
for (let index = 1; index <= 5; index++) {
  assert.ok(zip.has(`xl/worksheets/sheet${index}.xml`), `sheet${index}.xml must be present`);
}

console.log('PASS: five-sheet XLSX export preserves approved detail columns and header-mapped monthly fields.');
