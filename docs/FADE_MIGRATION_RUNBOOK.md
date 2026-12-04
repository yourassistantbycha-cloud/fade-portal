# FADE Supabase and frontend migration runbook

Updated: 2026-12-03

This runbook separates local preparation from production work. It does not authorize production data changes.

## Current system

- Frontend: static HTML/CSS/JavaScript on GitHub Pages, deployed from `develop` by `.github/workflows/deploy-pages.yml`.
- Backend/database: Supabase Auth, PostgreSQL, RLS, Data API, and RPCs.
- Frontend config: `assets/js/fade-config.js` contains the Supabase URL and publishable key; it contains no service-role credential.
- Persistent operational data and upload recovery snapshots are in Supabase. The browser holds an in-memory dataset during the session and small preferences/session values in browser storage.
- The checked-in migrations do not define Supabase Storage buckets. Check the Supabase project directly before handover in case a bucket was created outside Git.

## Migration history

Apply this complete sequence to a new client-owned or staging project, in filename order:

1. `202611250001_fade_backend_access.sql` — core tables, profile helper, RLS, and Admin write policies.
2. `202611260002_fade_consignment.sql` — Consignment table and access.
3. `202611270001_fade_upload_history.sql` — Admin upload history.
4. `202611300001_fade_invoice_attribution_scope.sql` — attribution-aware invoice, store, and reward reads.
5. `202612010001_fade_reward_invoice_scope.sql` — reward invoice read scope.
6. `202612010002_fade_payment_ledger.sql` — payment ledger table and access.
7. `202612010003_fade_atomic_master_import.sql` — transactional master import RPC.
8. `202612020001_fade_import_recovery.sql` — server snapshot, restore RPC, and recovery readiness RPC.
9. `202612020002_fade_master_upsert.sql` — stable-key upserts and preservation of omitted datasets.
10. `202612020003_fade_master_upsert_snapshot_guard.sql` — protect snapshot lifecycle during upsert.
11. `202612020004_fade_master_upsert_deduplicate_payload.sql` — normalize and guard duplicate stable IDs in import payloads.
12. `202612030005_preserve_invoice_amounts_on_null_upsert.sql` — preserve existing invoice amounts for null/blank incoming amounts.

The current Naufal-owned Supabase project was previously checked with the stable-ID guards and migration 12 applied. Before any future production SQL action, inspect the Supabase migration history and current function definitions. Never re-run SQL manually to “make sure.” For a fresh client project, apply all 12 in order.

## Current release boundary

`develop` contains four local implementation commits following `origin/develop`: `7f5dc8e`, `cd957dc`, `0d93218`, and `3495b43`. They cover null-value invoice preservation, partial-import parsing, five-sheet export, and the Supabase-backed memory cache/config. These and the documentation update are local only; none has been pushed or deployed. The live frontend remains on the previous deployed code; the current local commits have not been tested end to end against live Supabase.

The local exporter contract test and workbook read check pass. Sheet names and every header match the approved closing master. Local parser and storage contract tests also pass. No separate staging project is available, so changed-value imports, partial-sheet writes, snapshot restore with the current frontend, export/re-import against live data, fresh-browser loading, and all-role synchronization remain unverified.

## Auth and RLS setup

1. Create Auth identities through the approved secure account process; never write passwords into this repository, migrations, or issue comments.
2. Insert each Auth UUID, role, and Sales ID mapping into `fade_profiles` through a secure administrative path.
3. Check `fade_current_role()` and each RLS policy. Verify Admin write access, Manager read scope, and each Sales attribution scope through direct Data API requests under separate sessions.
4. Verify the import, restore, and recovery-readiness RPCs enforce Admin role checks internally and are not executable by anonymous users.
5. Configure Auth site/redirect URLs for staging and the client domain. The current `@fade.invalid` aliases cannot receive email-based password reset.

## Staging verification

1. Provision a separate Supabase staging project and a staging Pages preview or local static host. Do not use production for destructive tests.
2. Apply all 12 migrations in order; create test Auth profiles and role mappings; load a copy of the approved workbook.
3. Record baseline counts and invoice totals. Test first import, repeated import, same ID with changed values, new IDs, omitted sheets/columns, blank values, invalid rows, and an optional malformed sheet.
4. Confirm stable-ID imports update once; missing sheets preserve existing datasets; blanks do not silently zero existing amounts; warnings identify the source sheet/row/field; database failure rolls back the transaction.
5. Export all five sheets, re-import that export, and reconcile row counts, invoice values, paid/outstanding values, and repeated detail rows.
6. Import a test change, confirm the server snapshot exists, restore it, and compare restored counts/totals with the pre-import baseline.
7. Test Admin Rina, Manager Aru, active Sales, and historical Sales across dashboard, invoice, store, rewards, and Consignment views. Repeat from a fresh browser profile with an empty cache.
8. Save the results and warnings. Do not promote a release if any data or permission check differs from the expected result.

## Production release after review

1. Freeze the approved workbook and the reviewed frontend commit SHA. Capture a read-only production count and financial baseline immediately before import.
2. Confirm an independent database backup and available recovery snapshot. The app snapshot supports recent import recovery, not long-term disaster recovery.
3. Read Supabase migration history. Apply only migrations confirmed missing and approved for release; do not reapply migrations already recorded.
4. Push the reviewed commit to `develop`; wait for the GitHub Pages Action and inspect the public site.
5. Upload the approved workbook once. Confirm success and recovery snapshot, then compare production counts/totals with the staging result and pre-release baseline.
6. Sign in separately with the approved roles, check their pages/permissions, and verify the master export. Stop if any reconciliation or access check fails.

## Transfer to client ownership

Preferred path: transfer the existing Supabase project to the client's organization if Supabase plan and account eligibility allow it. A project transfer keeps that project’s database and endpoint in place; verify the current transfer requirements at handover. If transfer is unavailable, provision a client-owned project, apply the migration history, securely migrate approved data and Auth identities, reset credentials through the agreed process, and validate RLS before switching frontend configuration.

The frontend can remain on GitHub Pages or move to another static host without a rewrite. For a new Supabase project, update `assets/js/fade-config.js` with its URL and publishable key, configure Auth redirects, deploy the reviewed frontend, and test every role. Keep service-role keys and database passwords outside browser assets and Git.

## Known limits

- No separate staging Supabase project is currently available.
- The audited payment ledger contains 0 rows; the five-sheet workbook cannot provide installment-level dates, amounts, collectors, or paid QTY.
- Invoice detail rows do not have a stable line ID and contain repeated non-unique combinations. Preserve them.
- The current frontend commits are local. Live import/export, restore, and cross-role checks must follow a reviewed release or staging deployment.
