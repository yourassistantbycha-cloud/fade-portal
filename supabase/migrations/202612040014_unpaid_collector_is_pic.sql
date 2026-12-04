-- Revisi 4 Des 2026: invoice yang belum lunas menjadi tanggung jawab penagihan PIC sekarang (PIC_Performance).
update public.fade_invoices
set data = jsonb_set(data, '{salesKpiPembayaran}', to_jsonb(coalesce(nullif(btrim(data->>'picPerformance'), ''), data->>'salesSaatIni')))
where coalesce(nullif(btrim(data->>'picPerformance'), ''), nullif(btrim(data->>'salesSaatIni'), '')) is not null
  and coalesce((data->>'outstanding')::numeric,
        coalesce((data->>'invoiceTotal')::numeric, 0) - coalesce((data->>'otherSettlement')::numeric, 0) - coalesce((data->>'paidTotal')::numeric, 0)) > 0
  and coalesce(data->>'salesKpiPembayaran', '') is distinct from coalesce(nullif(btrim(data->>'picPerformance'), ''), data->>'salesSaatIni');
