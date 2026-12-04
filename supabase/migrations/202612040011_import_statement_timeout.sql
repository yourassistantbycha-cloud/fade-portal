-- Impor master (5 sheet, ~5.000 baris + snapshot pemulihan) melewati batas
-- bawaan Supabase 8 detik untuk role authenticated, sehingga upload ulang gagal
-- dengan "canceling statement due to statement timeout". Naikkan ke 120 detik.
alter role authenticated set statement_timeout = '120s';
notify pgrst, 'reload config';
