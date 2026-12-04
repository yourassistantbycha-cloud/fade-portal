# FADE backend and access

Updated: 2026-12-03

## Architecture

- Frontend: static HTML, CSS, and JavaScript published by GitHub Pages from `develop`.
- Backend and database: Supabase Auth, PostgreSQL, Data API, RLS policies, and database RPCs.
- Browser configuration: `assets/js/fade-config.js` contains the project URL and a publishable browser key. Never put a service-role key or database password in frontend code or Git.
- Operational records are fetched from Supabase after authentication. The browser keeps the active dataset in memory; `localStorage` is for small preferences/session values and bounded client-side history only.

## Current data baseline

The approved closing workbook and the read-only check of the current Supabase project matched on 2026-12-02:

| Dataset | Rows |
| --- | ---: |
| Invoices | 414 |
| Invoice product details | 2,757 |
| Monthly Sales targets/metrics | 68 |
| Rewards | 347 |
| Consignment balances | 1,625 |
| Payment ledger | 0 |

Invoice totals matched: QTY 26,548; invoice value Rp1,826,525,625; paid-to-date Rp723,604,750; other settlement Rp365,000; outstanding Rp1,102,555,875. The approved five-sheet workbook has no installment-level `Payment_Ledger`, so it cannot establish each payment's date, amount, collector, or paid QTY.

The workbook contract is documented in `FADE_DATA_OPERATING_BRIEF.md`: five sheets with 26, 19, 13, 31, and 16 columns. `Ronald` is the canonical Sales name; incoming `Roland` labels normalize to Ronald.

## Authentication and access

- `fade_profiles` associates each Supabase Auth user with an app role and, for Sales, a `sales_id`.
- Admin Rina can manage operational data and import the master.
- Sales Manager Aru has read access across the intended Sales data.
- Sales accounts read records allowed by the current attribution policies. Confirm those policies in the migration history before changing account scope.
- Role/profile changes are administrative database operations; a browser user cannot assign their own role.
- Accounts use `@fade.invalid` aliases, so email-based password reset is unavailable. Passwords and recovery secrets must not be written to this repository.

## Import, identity, and recovery

- `fade_import_master_dataset(jsonb)` handles an Admin import in a database transaction and uses stable source IDs for upsert where the source defines them.
- Invoice, reward, and payment identities are `Invoice_ID`, `Reward_ID`, and `Payment_ID`. Monthly targets use their stable KPI key or the Sales/period pair. Invoice detail rows do not have a unique source line ID; preserve repeated lines rather than deduplicating by invoice/SKU/type.
- Missing sheets are “no update”; they must not clear the corresponding stored dataset. For existing IDs, supported blank fields are preserved by the importer/RPC contract.
- The recovery migrations add a server-side snapshot and Admin restore RPC. This recovery path is for undoing a recent import, not a substitute for independent database backups.
- The stable-ID guards and the null-preserving invoice migration were applied to the current Supabase project and previously verified. Check the Supabase migration history before any further SQL change; never rerun a migration manually to confirm it.

## Local commits and release status

As of 2026-12-03, `develop` has four local implementation commits following `origin/develop`:

| Commit | Scope |
| --- | --- |
| `7f5dc8e` | Preserve prior invoice amounts when incoming fields are blank; includes migration `202612030005`. |
| `cd957dc` | Partial-import preservation and parser warnings. |
| `0d93218` | Export the approved five-sheet workbook format. |
| `3495b43` | Keep operational datasets in the Supabase-backed memory cache and move frontend config to `fade-config.js`. |

These implementation commits and the documentation update are local only. They have not been pushed or deployed, and the current live frontend has not been tested with these exact commits. Local parser, storage, and exporter contract tests pass; the generated XLSX was opened locally and its five sheet names and all headers matched the approved workbook. No separate staging Supabase project is available, so write-path, snapshot/restore, fresh-browser, and full role checks for this exact release remain unverified.

Before promotion, provision/use staging, apply the full migration chain, create test profiles, and verify import, repeat import, partial data, export/re-import, recovery, RLS, and dashboard synchronization for Admin, Manager, active Sales, and historical Sales. Reconcile counts and financial totals against the baseline before production release.

## Migration and handover

See `FADE_MIGRATION_RUNBOOK.md` for the migration file order, staging checks, production release sequence, and transfer to a client-owned Supabase project. GitHub Pages remains a static frontend; another static host can use the same application after its configuration and Auth redirect URLs are updated. Never commit private keys or database credentials.

GitHub Pages deploys through `.github/workflows/deploy-pages.yml` when changes are pushed to `develop` or the workflow is manually dispatched. Check the Actions result and client-facing URL after a production push.
