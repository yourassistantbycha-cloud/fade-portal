'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationPath = path.join(
  __dirname,
  '../supabase/migrations/202612030005_preserve_invoice_amounts_on_null_upsert.sql'
);
const migration = fs.readFileSync(migrationPath, 'utf8');

const updateStart = migration.indexOf('update public.fade_invoices as existing_invoice');
const insertStart = migration.indexOf('insert into public.fade_invoices (id, sales_id');
assert.notEqual(updateStart, -1, 'existing invoices must be updated explicitly before inserting new rows');
assert.notEqual(insertStart, -1, 'new invoices must still be inserted');
assert.ok(updateStart < insertStart, 'existing-row preservation must run before the insert path');

const updateSql = migration.slice(updateStart, insertStart);
for (const [field, label] of [
  ['invoice_total', 'invoice total'],
  ['paid_total', 'paid total'],
  ['outstanding', 'outstanding amount']
]) {
  const pattern = new RegExp(
    `${field}\\s*=\\s*coalesce\\(nullif\\(btrim\\(r\\.${field}\\), ''\\)::numeric,\\s*existing_invoice\\.${field}\\)`,
    'i'
  );
  assert.match(updateSql, pattern, `blank ${label} must preserve the existing amount`);
}
assert.match(updateSql, /where\s+existing_invoice\.id\s*=\s*btrim\(r\.id\)/i,
  'the update must match stable invoice IDs');

const insertSql = migration.slice(insertStart, migration.indexOf('if payments_payload is not null', insertStart));
assert.match(insertSql, /coalesce\(nullif\(btrim\(r\.invoice_total\), ''\)::numeric,\s*0\)/i,
  'new invoices with no invoice amount must keep the existing zero default');
assert.match(insertSql, /on conflict\s*\(id\)\s*do nothing/i,
  'a concurrent insert must not overwrite a row after its amounts were preserved');
assert.doesNotMatch(insertSql, /invoice_total\s*=\s*excluded\.invoice_total/i,
  'the insert conflict path must not overwrite preserved amounts');

console.log('PASS: NULL/blank amounts preserve existing invoices; explicit zero and new-row defaults remain supported.');
