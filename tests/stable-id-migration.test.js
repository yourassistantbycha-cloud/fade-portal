'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/202612020004_fade_master_upsert_deduplicate_payload.sql'), 'utf8');
for (const [label, payload] of [['Invoice_ID', 'invoices_payload'], ['Reward_ID', 'rewards_payload'], ['Payment_ID', 'payments_payload']]) {
  assert.match(sql, new RegExp(`${payload}[\\s\\S]{0,500}duplicate ${label}`, 'i'), `${label} duplicate guard must exist`);
  assert.match(sql, new RegExp(`${payload}[\\s\\S]{0,500}empty ${label}`, 'i'), `${label} empty guard must exist`);
  assert.match(sql, new RegExp(`${payload}[\\s\\S]{0,500}group by btrim\\(r\\.id\\)[\\s\\S]{0,200}duplicate ${label}`, 'i'), `${label} duplicate guard must use the same trimmed ID normalization as the parser`);
}
for (const [table, label] of [['fade_invoices', 'Invoice_ID'], ['fade_rewards', 'Reward_ID'], ['fade_payment_ledger', 'Payment_ID']]) {
  const insertBlock = sql.match(new RegExp(`insert into public\\.${table}[\\s\\S]*?on conflict \\(id\\) do update`, 'i'))?.[0] || '';
  assert.match(insertBlock, /select btrim\(r\.id\)/i, `${label} must be trimmed before the database upsert`);
}
console.log('PASS: SQL migration rejects empty, exact duplicate, and whitespace-normalized duplicate stable IDs.');
