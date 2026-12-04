'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const migrationPath = path.join(root, 'supabase/migrations/202612030006_fade_manager_sales_scope.sql');
const rosterMigrationPath = path.join(root, 'supabase/migrations/202612040008_correct_aru_roster_and_bound_consignment_rls.sql');
const attributionGuardMigrationPath = path.join(root, 'supabase/migrations/202612040009_ignore_sales_mapping_metadata_in_rls.sql');
const importer = fs.readFileSync(path.join(root, 'assets/js/engine/master-data-importer.js'), 'utf8');
assert.ok(fs.existsSync(migrationPath), 'the Manager/Sales RLS scope migration must be present');
assert.ok(fs.existsSync(rosterMigrationPath), 'the corrected Aru roster migration must be present');
assert.ok(fs.existsSync(attributionGuardMigrationPath), 'the attribution metadata guard migration must be present');
const sql = fs.readFileSync(migrationPath, 'utf8');
const rosterSql = fs.readFileSync(rosterMigrationPath, 'utf8');
const attributionGuardSql = fs.readFileSync(attributionGuardMigrationPath, 'utf8');

assert.match(importer, /rudin\s*:\s*'SLS-NUR'/i, 'Revisi 4 Des: "Rudin" adalah salah tulis Nurdin');
assert.match(importer, /rudin\s*:\s*'sales_nurdin'/i, 'Revisi 4 Des: alias Rudin memakai akun Nurdin');
assert.match(importer, /nurdin\s*:\s*'SLS-NUR'/i, 'Nurdin must keep the ID used by the team roster and existing data');

assert.match(rosterSql, /function public\.fade_is_aru_active_sales_id\(candidate_id text\)[\s\S]*?is_active[\s\S]*?aldy[\s\S]*?akim[\s\S]*?niko[\s\S]*?nurdin[\s\S]*?ronald/i,
  'Manager access must resolve only active members in the corrected five-person allowlist');
assert.match(rosterSql, /SLS-ALD[\s\S]*SLS-AKI[\s\S]*SLS-NIK[\s\S]*SLS-NUR[\s\S]*SLS-ROL/i,
  'Manager eligibility must be anchored to Aldy, Akim, Niko, Nurdin, and Ronald stable IDs');
const finalIdScope = rosterSql.match(/function public\.fade_is_aru_active_sales_id\(candidate_id text\)[\s\S]*?\$\$;/i)?.[0] || '';
assert.doesNotMatch(finalIdScope, /SLS-RUD|rudin/i,
  'new Sales Rudin must not be included in Manager Aru access');
const rosterSeed = sql.match(/insert into public\.fade_sales[\s\S]*?on conflict \(id\) do nothing;/i)?.[0] || '';
assert.match(rosterSeed, /'SLS-RUD'[\s\S]*'Rudin'[\s\S]*'sales_rudin'[\s\S]*true/i,
  'the earlier migration must preserve the separate Rudin Sales account without overwriting an existing row');
assert.match(sql, /function public\.fade_sales_attribution_is_current\(candidate_name text\)[\s\S]*?count\(\*\) = 1[\s\S]*?fade_current_sales_id/i,
  'name-based Sales order attribution must resolve uniquely to the signed-in stable Sales ID');
assert.match(sql, /function public\.fade_manager_can_read_active_sales_data\(candidate_sales_id text, source_data jsonb\)[\s\S]*?fade_is_aru_active_sales_id[\s\S]*?jsonb_each_text[\s\S]*?fade_is_aru_active_sales_name/i,
  'Manager rows must be limited to active-team Sales/PIC attributions');
const ownSalesDataGuard = sql.match(/create or replace function public\.fade_sales_can_read_own_sales_data\(source_data jsonb\)[\s\S]*?\$\$;/i)?.[0] || '';
assert.match(ownSalesDataGuard, /fade_sales_attribution_is_current/i,
  'the Sales-owned row guard must compare attribution through the current Sales ID');
assert.match(ownSalesDataGuard, /jsonb_each_text/i,
  'Sales-owned store, target, reward, and consignment projections must not expose another Sales name');
const managerDataGuard = rosterSql.match(/create or replace function public\.fade_manager_can_read_active_sales_data\(candidate_sales_id text, source_data jsonb\)[\s\S]*?\$\$;/i)?.[0] || '';
for (const idKeyPattern of ['salesid', 'sales_id', 'picid', 'pic_id']) {
  assert.ok(managerDataGuard.toLowerCase().includes(idKeyPattern), `Manager guard must inspect ${idKeyPattern} attribution IDs`);
  assert.ok(ownSalesDataGuard.toLowerCase().includes(idKeyPattern), `Sales guard must inspect ${idKeyPattern} attribution IDs`);
}
assert.match(managerDataGuard, /candidate_sales_id\s+not\s+in\s*\('SLS-ALD',\s*'SLS-AKI',\s*'SLS-NIK',\s*'SLS-NUR',\s*'SLS-ROL'\)[\s\S]*?jsonb_each_text/i,
  'Manager RLS must reject out-of-team Sales IDs before scanning row JSON');
assert.match(managerDataGuard, /btrim\(field\.value\)\s+not\s+in\s*\('SLS-ALD',\s*'SLS-AKI',\s*'SLS-NIK',\s*'SLS-NUR',\s*'SLS-ROL'\)/i,
  'Manager rows must reject embedded attribution IDs outside the active team');
const correctedManagerGuard = attributionGuardSql.match(/create or replace function public\.fade_manager_can_read_active_sales_data\(candidate_sales_id text, source_data jsonb\)[\s\S]*?\$\$;/i)?.[0] || '';
const correctedSalesGuard = attributionGuardSql.match(/create or replace function public\.fade_sales_can_read_own_sales_data\(source_data jsonb\)[\s\S]*?\$\$;/i)?.[0] || '';
assert.match(correctedManagerGuard, /where lower\(field\.key\)\s*~\s*'\(sales\|pic\)'\s+and lower\(field\.key\)\s*<>\s*'salesmappingstatus'/i,
  'Manager RLS must ignore salesMappingStatus metadata instead of treating it as a Sales name');
assert.match(correctedSalesGuard, /where lower\(field\.key\)\s*~\s*'\(sales\|pic\)'\s+and lower\(field\.key\)\s*<>\s*'salesmappingstatus'/i,
  'Sales RLS must ignore salesMappingStatus metadata instead of treating it as a Sales name');
assert.match(ownSalesDataGuard, /when\s+lower\(field\.key\)\s*~\s*'\(salesid\|sales_id\|picid\|pic_id\)\$'[\s\S]*?btrim\(field\.value\)\s*<>\s*public\.fade_current_sales_id\(\)/i,
  'Sales rows must reject embedded attribution IDs that belong to another account');
assert.doesNotMatch(sql, /create\s+or\s+replace\s+function public\.fade_manager_can_read_invoice\(/i,
  'the previous helper that opened historical invoice rows must not be recreated');
assert.doesNotMatch(sql, /revoke\s+all\s+on\s+function public\.fade_manager_can_read_invoice\(/i,
  'migration must not revoke privileges on a helper that may not exist');

for (const policy of [
  'fade_sales_read_by_role',
  'fade_stores_read_by_role',
  'fade_invoices_read_by_role',
  'fade_targets_read_by_role',
  'fade_rewards_read_by_role',
  'fade_consignment_read_by_role',
  'fade_payment_ledger_read_by_role'
]) {
  assert.match(sql, new RegExp(`create policy ${policy}`, 'i'), `${policy} must be replaced by the scoped policy`);
}

assert.match(sql, /fade_invoices_read_by_role[\s\S]*?fade_current_role\(\) = 'sales_manager'[\s\S]*?fade_manager_can_read_active_sales_data/i,
  'Manager invoices must use the safe general-invoice predicate');
assert.match(sql, /fade_invoices_read_by_role[\s\S]*?fade_current_role\(\) = 'sales'[\s\S]*?sales_id = public\.fade_current_sales_id\(\)[\s\S]*?salesKpiOrder/i,
  'Sales invoices must be their own current account or order attribution');
const invoicePolicy = sql.match(/create policy fade_invoices_read_by_role[\s\S]*?\);/i)[0];
assert.match(invoicePolicy, /public\.fade_current_role\(\) = 'sales'[\s\S]*?\(\s*sales_id = public\.fade_current_sales_id\(\)[\s\S]*?fade_sales_attribution_is_current/i,
  'a Sales account may read an invoice assigned to its stable PIC ID or order attribution');
assert.match(invoicePolicy, /fade_sales_attribution_is_current/i,
  'Sales order name attribution must use the unique-ID resolver');
assert.equal((sql.match(/nullif\(btrim\((?:i\.)?data ->> 'salesKpiOrder'\), ''\)/gi) || []).length, 7,
  'invoice, store, and Collection order-attribution fallbacks must treat whitespace-only preferred values as blank');
assert.doesNotMatch(invoicePolicy, /salesKpiPembayaran|fade_sales_collected_invoice|fade_sales_can_read_own_sales_data/i,
  'payment attribution or unrelated row attributions must not control full invoice access');
assert.match(sql, /create policy fade_payment_ledger_read_by_role[\s\S]*?using\s*\(public\.fade_current_role\(\) = 'admin'\)/i,
  'raw ledger table access must remain Admin-only');

assert.match(sql, /function public\.fade_scoped_collection_payments\(\)[\s\S]*?returns jsonb[\s\S]*?security definer[\s\S]*?set search_path = ''/i,
  'scoped Collection must use a hardened server function');
const rpc = sql.match(/create or replace function public\.fade_scoped_collection_payments\(\)[\s\S]*?\$\$;/i)[0];
for (const safeField of ['invoiceId', 'date', 'amount', 'salesName', 'storeName', 'invoiceDate', 'originType', 'sourceType']) {
  assert.match(rpc, new RegExp(`'${safeField}'`), `the Collection projection must include ${safeField}`);
}
assert.doesNotMatch(rpc, /'salesHistoris'|'orderSalesName'|'invoice_total'|'outstanding'|'data'/i,
  'the Collection projection must not expose full invoice or historical-owner fields');
assert.match(rpc, /coalesce\(nullif\(btrim\(i\.data ->> 'salesKpiPembayaran'\), ''\),\s*nullif\(btrim\(i\.data ->> 'sales_kpi_pembayaran'\), ''\)/i,
  'blank camelCase payment attribution must fall through to a populated snake_case alias');
assert.match(rpc, /coalesce\(nullif\(btrim\(i\.data ->> 'lastPaymentDate'\), ''\),\s*nullif\(btrim\(i\.data ->> 'last_payment_date'\), ''\)/i,
  'blank camelCase payment date must fall through to a populated snake_case alias');
assert.match(sql, /revoke all on function public\.fade_scoped_collection_payments\(\) from public, anon/i,
  'the Collection function must not be executable by public or anonymous users');
assert.match(sql, /grant execute on function public\.fade_scoped_collection_payments\(\) to authenticated/i,
  'the Collection function must be available to authenticated roles');

const authSource = fs.readFileSync(path.join(root, 'assets/js/supabase-auth.js'), 'utf8');
assert.match(authSource, /needsScopedCollection[\s\S]*?Promise\.resolve\(\[\]\)[\s\S]*?client\.rpc\('fade_scoped_collection_payments'\)/i,
  'Manager and Sales clients must not fetch the raw ledger and must use the scoped Collection RPC');

console.log('PASS: Manager and individual Sales RLS policies use scoped invoice and Collection access.');
