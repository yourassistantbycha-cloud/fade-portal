'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const storeSource = fs.readFileSync(path.join(__dirname, '../assets/js/store.js'), 'utf8');
const values = new Map();
const context = {
  console: { ...console, warn() {} },
  Set,
  Map,
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  JSON,
  Promise,
  CustomEvent: function CustomEvent() {},
  dispatchEvent() {},
  localStorage: {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  }
};
vm.runInNewContext(storeSource, context);

context.FADE_STORE.setActiveSession({ role: 'admin', name: 'Rina' });
let persistedHistory = null;
context.FADE_AUTH = {
  async persistMasterDataset() {},
  async loadDataset() { throw new Error('temporary read failure after commit'); },
  async persistUploadHistory(entry) { persistedHistory = entry; }
};

(async () => {
  const result = await context.FADE_STORE.saveUploadWithSnapshotAsync(
    [{ id: 'INV-1' }],
    { id: 'upl-1', filename: 'master.xlsx', status: 'Success' },
    [], [], [], [], []
  );

  assert.equal(result.success, true, 'a successful server commit must not be mislabeled as a failed import');
  assert.equal(result.dataReloaded, false, 'the caller must know when the post-commit view reload failed');
  assert.match(result.reloadError, /temporary read failure/);
  assert.ok(persistedHistory, 'successful commit history must still be persisted');
  assert.match(persistedHistory.notes, /DATA_SAVED_VIEW_RELOAD_FAILED/);
  assert.ok(context.FADE_STORE.getActiveSession(), 'a post-commit read error must not clear the valid Admin session');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
