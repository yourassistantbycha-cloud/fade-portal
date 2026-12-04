'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'assets/js/supabase-auth.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202612020004_fade_master_upsert_deduplicate_payload.sql'), 'utf8');

for (const [sheet, message] of [
  ['Invoice_Collection', 'invoice yang sudah tersimpan dipertahankan'],
  ['Sales_Monthly', 'target dan rekap sebelumnya dipertahankan'],
  ['Invoice_Detail', 'rincian produk yang sudah tersimpan dipertahankan'],
  ['Client_Reward_Tracking', 'data reward sebelumnya dipertahankan'],
  ['Consignment_Saldo', 'saldo Consignment sebelumnya dipertahankan']
]) {
  assert.match(admin, new RegExp(sheet + '[\\s\\S]{0,180}' + message, 'i'), `${sheet} must warn and preserve data when the sheet is absent`);
}

assert.match(admin, /preserveSalesMonthlyValues\(newTargets, FADE_STORE\.getSalesMonthlyMetrics\(\)\)/, 'Sales_Monthly import must merge blanks by Sales/month key');
assert.match(admin, /preserveRewardValues\(newRewards, FADE_STORE\.getRewards\(\)\)/, 'reward import must merge blank/invalid fields by Reward_ID');
assert.match(admin, /previous\[property\] != null/, 'blank Consignment fields must retain the previous client/SKU values');
assert.equal((admin.match(/existingBalances: FADE_STORE\.getConsignmentBalances\(\)/g) || []).length, 2, 'both master and standalone Consignment imports must reuse existing server IDs');
assert.match(admin, /function keepPrevious\(field, value\)[\s\S]{0,120}missingFields\.has\(field\) && existingInvoice/, 'blank invoice fields must retain the prior Invoice_ID values');
assert.match(admin, /existingInvoicesById = new Map\(FADE_STORE\.getInvoices\(\)\.map\(function \(invoice\)[\s\S]{0,180}String\(invoice\.id \|\| ''\)\.trim\(\) \|\| String\(invoice\.invoice_id \|\| ''\)\.trim\(\)/, 'Admin must normalize stored Invoice_ID values before merge lookup');
assert.match(admin, /existingInvoicesById\.get\(String\(r\.invoice_id \|\| ''\)\.trim\(\)\)/, 'Admin must use the normalized stable ID when finding the existing invoice');
assert.match(admin, /issue\.field \? issue\.field \+ ': ' : ''\) \+ issue\.message/, 'Admin row warnings must display the invalid field along with its reason');
assert.ok(admin.includes("kind: 'Invoice_Collection · invoice dilewati'"), 'invalid invoice row warnings must identify the source sheet');
assert.ok(/jenisPartner: keepPrevious\('partner_type',[\s\S]{0,100}r\.partner_type/.test(admin), 'blank partner type must retain the prior value for an existing invoice');
assert.ok(/statusAkun: keepPrevious\('account_status',[\s\S]{0,100}r\.account_status/.test(admin), 'blank account status must retain the prior value for an existing invoice');
assert.ok(admin.includes('var invoiceValidCount = Number(result.validCount) || 0'), 'Admin summary and history must safely handle imports without Invoice_Collection');
assert.ok(admin.includes('invalidCount: invoiceInvalidCount,'), 'upload history invalidCount must count rejected invoice rows, not warning messages');
assert.ok(!admin.includes('invalidCount: importWarnings.length'), 'missing-sheet and informational warnings must not be reported as failed rows');
assert.ok(/var hasImportRecords = newInvoices\.length > 0[\s\S]{0,350}newPaymentLedger\.length > 0/.test(admin), 'empty optional sheets must not qualify as importable records');
assert.ok(admin.includes('Tidak ada transaksi pembayaran valid; data pembayaran sebelumnya dipertahankan.'), 'an empty optional payment sheet must preserve the stored ledger and be reported');
assert.ok(admin.includes("' · IMPORT_WARNINGS: ' + importWarnings.length"), 'successful upload history must retain a warning marker');
assert.ok(admin.includes('/IMPORT_WARNINGS:|REWARD_DILEWATI:|'), 'upload history must display a warning status for sheet-level notes');
assert.ok(admin.includes('(hasImportNotes ? \'Impor berhasil dengan catatan yang perlu ditinjau.\''), 'success toast must not hide sheet warnings');
assert.ok(admin.includes('uploadResult.dataReloaded === false'), 'post-commit reload failure must be reported as saved data needing a page refresh');
assert.ok(admin.includes('muat ulang halaman sebelum memeriksa hasil dan jangan unggah ulang file.'), 'post-commit reload warning must tell Admin not to retry the upload');
assert.ok(admin.includes('DATA_SAVED_VIEW_RELOAD_FAILED'), 'upload history must retain the post-commit reload warning');
assert.match(admin, /existingInvoice && existingInvoice\.productItems/, 'missing or invalid invoice details must retain the existing detail set');
assert.match(auth, /\['rewards', 'targets', 'payments', 'consignment'\][\s\S]{0,150}if \(payload\[key\] === null\) delete payload\[key\]/, 'absent optional sheets must be omitted from the import RPC payload');

for (const table of ['fade_invoices', 'fade_rewards', 'fade_targets', 'fade_payment_ledger', 'fade_consignment_balances']) {
  assert.doesNotMatch(migration, new RegExp(`delete\\s+from\\s+public\\.${table}\\b`, 'i'), `${table} import must not clear rows omitted from a workbook`);
}

console.log('PASS: missing sheets and blank stable-ID fields preserve existing data; imports use upsert-only dataset writes.');
