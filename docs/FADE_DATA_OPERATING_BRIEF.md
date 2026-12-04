# FADE Data Import, Export, and Migration Brief

Updated: 2026-12-03

## Goal

Keep the approved five-sheet workbook, Supabase dataset, exports, and every role's dashboard consistent. Make repeat imports safe, report incomplete source data without hiding where it occurred, avoid duplicate records, and keep the frontend portable between GitHub Pages and a client-owned host.

## Priorities and goals

### Work priorities

1. Imports update existing records by stable identity and safely insert new records; repeated data can be overwritten without errors or duplicate totals.
2. Exports reproduce the data shown in the web app using the approved five-sheet workbook format.
3. The backend reads the approved master workbook reliably, including its confirmed headers and columns.
4. Move persistent application data out of browser `localStorage` and into Supabase; browser storage may retain only small session or preference values.
5. Changed or incomplete source data must not cause an unexplained import failure. Show a clear notice identifying the sheet, table, row, and missing or invalid data, while preserving valid existing values and avoiding silent zeroing or deletion.

### Delivery goals

- Make the existing Supabase project and backend straightforward to transfer to the client's ownership without rebuilding from scratch.
- Keep the GitHub frontend portable to the client's hosting without rewriting the application.
- Ensure import, export, monitoring, and data synchronization work for Admin, Sales Manager, and all Sales accounts.
- Prevent duplicate records. Use stable source IDs for invoices and other financial records; never deduplicate solely by matching customer/name and date because separate valid transactions may share those values.

These priorities must preserve the client-confirmed five-sheet and column schema. Future features should use application logic or another approved mechanism, not change the master workbook structure.

## Source of truth

- Supabase is the persistent source of truth for invoices, invoice details, rewards, targets, payment transactions, and consignment.
- Browser storage must not hold full dataset copies. `localStorage` may retain small session or preference values only; dashboard data is fetched from Supabase.
- The client-confirmed fixed workbook format is `Fade 5sheet master excel_ Update Data Closing_November_2026_Sales_Audited.xlsx`. It has five sheets: `Invoice_Collection` (26 columns), `Invoice_Detail` (19), `Sales_Monthly` (13), `Client_Reward_Tracking` (31), and `Consignment_Saldo` (16).
- The four additional `Invoice_Detail` columns—`Alokasi_Diskon_Faktur_IDR`, `Net_Setelah_Diskon_Faktur_IDR`, `Sales_KPI_Order`, and `KPI_ID QTY`—are confirmed as ongoing fields and must remain in the fixed format.
- The client has locked the master workbook schema: future features must not add, remove, or rename sheets or columns. Implement future feature needs in application logic or another approved data mechanism while preserving this workbook contract.
- The canonical Sales name is `Ronald`. Normalize an incoming workbook label `Roland` to `Ronald` during import; do not create a second Sales identity for `Roland`.
- Exported workbooks must use the same five sheet names and compatible headers so they can be imported again.

## Record identity and duplicate handling

Never deduplicate financial records using approximate matches such as store name + date, amount, SKU, or Sales name. Similar values can represent separate valid activity.

| Sheet / record | Identity rule |
| --- | --- |
| `Invoice_Collection` | `Invoice_ID` is the stable unique key. Same ID updates the invoice; a new ID inserts a new invoice. |
| `Invoice_Detail` | Preserve every source row. The current workbook has repeated `(Invoice_ID, SKU, Jenis_Transaksi)` keys, so that tuple is not unique. Do not drop rows by that tuple. A stable detail row ID should be added to the workbook contract before line-level upsert/deduplication is enabled. |
| `Sales_Monthly` | Use `KPI_ID`; if absent, use the normalized `(Periode, Sales)` pair. |
| `Client_Reward_Tracking` | `Reward_ID` is the stable unique key. |
| `Consignment_Saldo` | Use `(Client_ID, SKU)` only while the source contract guarantees one saldo row per client and SKU. If multiple lots/periods can exist, add a stable row ID first. |
| `Payment_Ledger` | `Payment_ID` is mandatory and unique. Do not infer identity from invoice + date + amount + collector; separate installments may share those fields. |
| `Payment_Ledger_Allocation` | Use `(Payment_ID, SKU)` only if the source guarantees one allocation row per SKU per payment; otherwise add a stable allocation ID. |

### Confirmed workbook audit

Workbook inspected: `FADE_Master_5Sheet_Data_Lengkap Update Version.xlsx` in `DOKUMEN FIX`.

- `Invoice_Collection`: 395 data rows; no repeated `Invoice_ID` values found.
- Same client and invoice date can have distinct invoice IDs. Six client/date groups contain multiple invoices, so client + date is explicitly not a safe invoice key.
- `Invoice_Detail`: 2,473 data rows; 47 repeated `(Invoice_ID, SKU, Jenis_Transaksi)` groups, with 60 extra matching rows. Preserve these rows until a line identity is supplied; do not treat them as import duplicates.
- `Sales_Monthly`: 68 rows; no repeated `KPI_ID` values found.
- `Client_Reward_Tracking`: 311 rows; no repeated `Reward_ID` values found.
- `Consignment_Saldo`: 1,630 rows; no repeated `(Client_ID, SKU)` pairs found in this snapshot.
- This five-sheet workbook has no `Payment_Ledger` sheet. Payment transaction identity and per-installment reporting must remain unavailable unless that sheet is supplied with stable `Payment_ID` values.

These counts describe the inspected workbook snapshot; rerun reconciliation when the client supplies a newer file.

### Closing workbook and live baseline — 2026-12-02

The current audit uses `Fade 5sheet master excel_ Update Data Closing_November_2026_Sales_Audited.xlsx`. Its five sheet row counts match the read-only Supabase baseline:

| Sheet / dataset | Workbook rows | Live rows |
| --- | ---: | ---: |
| `Invoice_Collection` / invoices | 414 | 414 |
| `Invoice_Detail` / embedded product lines | 2,757 | 2,757 |
| `Sales_Monthly` / targets and monthly metrics | 68 | 68 |
| `Client_Reward_Tracking` / rewards | 347 | 347 |
| `Consignment_Saldo` / balances | 1,625 | 1,625 |

Invoice reconciliation also matched: QTY 26,548; invoice total Rp1,826,525,625; paid total Rp723,604,750; other settlement Rp365,000; outstanding Rp1,102,555,875. The closing workbook has 67 repeated `(Invoice_ID, SKU, Jenis_Transaksi)` groups in `Invoice_Detail`; these source rows are preserved and are not safe to deduplicate by that tuple.

This is a read-only baseline for the audited workbook and live data. It does not prove the current local frontend commits have been deployed or tested end to end against Supabase.

### Implementation status — 2026-12-03

Four commits are local on `develop` and have not been pushed or deployed: `7f5dc8e` (preserve existing invoice amounts for blank import fields, including migration `202612030005`), `cd957dc` (partial-import preservation and parser warnings), `0d93218` (five-sheet exporter), and `3495b43` (Supabase-backed in-memory dataset cache and portable frontend config). Focused local tests pass, including an XLSX open/read check whose five sheet names and every header match the approved workbook. This is local verification only; it is not a live import/export test of these frontend commits.

The current Supabase project has previously been verified with the stable-ID upsert guards and the invoice-amount preservation migration. Do not re-run migrations manually; check the project's migration history before any future database change. No separate staging project is available, so destructive/import and all-role end-to-end tests remain a release gate.

## Import behavior

1. Parse known sheet/header aliases and tolerate additional columns without shifting known values.
2. Report missing sheets, missing optional columns, and invalid rows with sheet, table, source row, and reason.
3. A missing sheet means “no update for this dataset”; it must not clear that dataset.
4. For an existing stable ID, update only fields present with usable values. Blank or absent values preserve the stored value unless the workbook contract explicitly defines blank as a deliberate clear.
5. Insert new stable IDs. A repeat import of the same file must not increase row counts or duplicate totals.
6. Skip malformed rows with a visible warning while processing valid rows, unless a database transaction/integrity failure requires rolling back the entire import. Never claim success for a write that did not persist.
7. Take a server-side recovery snapshot in Supabase before applying writes; verify its availability and restore path.
8. Keep imports idempotent at the dataset level and maintain audit history with inserted, updated, skipped, and warning counts.

## Export behavior

- Export current Supabase data using the five approved sheet names and their supported column order.
- Exported rows must preserve stable IDs, source values, and repeated invoice detail lines.
- Re-import an export and verify that dataset counts and financial totals remain unchanged.

## Browser storage

- Do not serialize full datasets into `localStorage` or `sessionStorage`.
- After authentication, load the dataset from Supabase and keep only in-memory page state for the active session.
- Keep only small authentication/session preferences in browser storage where required by the existing auth flow.
- Verify that a fresh browser session can load the same data from Supabase and that a full browser quota does not block login or dashboard access.

## Migration portability

- Keep frontend configuration for Supabase URL and publishable/anon key separate from application logic; never include service-role secrets in frontend code or Git.
- Version all SQL schema, RLS, RPC, and recovery changes in `supabase/migrations`.
- Document Auth settings, redirect URLs, storage buckets/policies (if used), and required extensions.
- Rehearse migration by provisioning a client-owned Supabase project, applying migrations, copying data and Auth users through approved secure procedures, then validating RLS and every role before switching frontend configuration.
- GitHub Pages remains a static frontend. Moving it to another static host should require hosting/DNS/configuration changes, not a rewrite.

## Required verification before production release

- Same master uploaded twice: no duplicate record counts or totals.
- Updated invoice with same `Invoice_ID`: new values appear once; unrelated records remain unchanged.
- Missing optional sheet/column and incomplete rows: precise warnings; valid rows still process; missing data is not silently zeroed or deleted.
- Snapshot exists and restoration returns the prior counts/totals.
- Export all five sheets, re-import, and reconcile row counts and monetary totals.
- Login and verify data synchronization for Admin Rina, Manager Aru, active Sales, and historical Sales, respecting each role's access.
- Verify fresh browser/device loads from Supabase with no dependency on a prior local dataset cache.
- Only then deploy and audit the client-facing live URL.

## Agent handoff

Codex and DeepSeek must read this brief plus `docs/revisi-client-2026-11-30-audit.md` before changing code. DeepSeek may review the diff and report risks; only one agent should write to the shared checkout at a time. Do not upload to or mutate production during audit/staging work. Before production upload, confirm the exact source workbook and preserve/verify recovery snapshot availability.
