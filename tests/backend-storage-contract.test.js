'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const values = new Map([
  ['fade_showcase_invoices_v021', '[{"id":"STALE"}]'],
  ['fade_showcase_upload_snapshots_v021', '{"old":[]}'],
  ['fade_showcase_upload_history_v021', '[{"id":"old"}]'],
  ['fade_showcase_theme_v02', 'light']
]);
const localStorage = {
  getItem: key => values.has(key) ? values.get(key) : null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key)
};
const serverDataset = {
  invoices: [{ id: 'INV-1', invoiceTotal: 125000 }],
  rewards: [{ id: 'RWD-1' }],
  paymentLedger: [{ id: 'PAY-1' }],
  targets: [{ key: 'SLS-ARU|2026-11', target: 25, data: { salesName: 'Aru', qty: 4 } }],
  sales: [{ id: 'SLS-ARU', name: 'Aru' }],
  stores: [{ id: 'C-1', name: 'Toko Satu' }],
  consignment: [{ id: 'C-1|SKU-1', clientId: 'C-1' }]
};
let loads = 0;
const context = {
  localStorage,
  console,
  FADE_AUTH: { loadDataset: async () => { loads++; return serverDataset; } }
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/store.js'), 'utf8'), context);

let supabaseConfig = null;
const authContext = {
  console,
  supabase: { createClient: (url, key) => { supabaseConfig = { url, key }; return {}; } }
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/fade-config.js'), 'utf8'), authContext);
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/supabase-auth.js'), 'utf8'), authContext);
assert.equal(supabaseConfig.url, 'https://bclsuvwcpowlbydpgvzg.supabase.co', 'auth must use the extracted project URL');
assert.ok(supabaseConfig.key.startsWith('sb_publishable_'), 'browser config must use a publishable key');
for (const page of ['index.html', 'admin.html', 'sales.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(html.indexOf('fade-config.js') < html.indexOf('supabase-auth.js'), `${page} must load configuration before Supabase auth`);
}

const store = context.FADE_STORE;
assert.equal(values.has(store.STORAGE_KEYS.INVOICES), false, 'startup must remove legacy browser dataset copies');
assert.equal(values.has(store.STORAGE_KEYS.SNAPSHOTS), false, 'startup must remove browser recovery snapshots');
assert.equal(values.has(store.STORAGE_KEYS.UPLOAD_LOG), false, 'server upload history must not rely on stale browser history');
assert.equal(store.getTheme(), 'light', 'small UI preferences must remain in localStorage');

async function run() {
  await store.resetToDefault();
  assert.equal(loads, 1, 'a fresh cache must reload the dataset from Supabase');
  assert.equal(store.getInvoices()[0].id, 'INV-1');
  assert.equal(store.getRewards()[0].id, 'RWD-1');
  assert.equal(store.getPaymentLedger()[0].id, 'PAY-1');
  assert.equal(store.getTargets()['SLS-ARU|2026-11'], 25);
  assert.equal(store.getSalesMonthlyMetrics()[0].qty, 4);
  assert.equal(store.getStoresList()[0].id, 'C-1');
  assert.equal(store.getConsignmentBalances()[0].id, 'C-1|SKU-1');

  store.saveInvoices([{ id: 'INV-2' }], { skipBackend: true });
  assert.equal(store.getInvoices()[0].id, 'INV-2', 'the current page may update its in-memory cache');
  assert.equal(values.has(store.STORAGE_KEYS.INVOICES), false, 'operational datasets must not be written back to localStorage');

  store.setActiveSession({ role: 'admin' });
  store.replaceUploadHistory([{ id: 'UPLOAD-1', timestamp: 't1', status: 'Success', hasSnapshot: true, previousCount: 1, filename: 'master.xlsx' }]);
  let restoredUploadId = null;
  context.FADE_AUTH.restoreMasterSnapshot = async uploadId => { restoredUploadId = uploadId; };
  const rollback = await store.rollbackUpload('UPLOAD-1');
  assert.equal(rollback.success, true, 'Admin must be able to restore the latest server snapshot');
  assert.equal(restoredUploadId, 'UPLOAD-1', 'restore must call Supabase with the selected upload ID');
  const history = store.getUploadHistory();
  assert.equal(history.length, 1, 'restore must update its upload history row instead of duplicating it');
  assert.equal(history[0].status, 'RolledBack');
  assert.equal(history[0].hasSnapshot, false);

  store.clearSession();
  assert.deepEqual(Array.from(store.getInvoices()), [], 'logout must discard the volatile dataset cache');
  assert.equal(values.has(store.STORAGE_KEYS.THEME), true, 'logout must keep UI preferences');
  console.log('PASS: operational datasets reload from Supabase, remain out of localStorage, and clear on logout.');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
