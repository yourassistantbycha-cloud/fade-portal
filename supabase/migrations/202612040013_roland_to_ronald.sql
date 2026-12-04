-- Revisi 4 Des 2026: "Roland" di master data adalah salah ketik untuk Ronald (SLS-ROL).
update public.fade_invoices set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb, store_name = regexp_replace(store_name, '\mRoland\M', 'Ronald', 'g') where data::text ~ '\mRoland\M' or store_name ~ '\mRoland\M';
update public.fade_consignment_balances set sales_name = regexp_replace(sales_name, '\mRoland\M', 'Ronald', 'g'), data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where sales_name ~ '\mRoland\M' or data::text ~ '\mRoland\M';
update public.fade_rewards set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_targets set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_stores set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_sales set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb, name = regexp_replace(name, '\mRoland\M', 'Ronald', 'g') where data::text ~ '\mRoland\M' or name ~ '\mRoland\M';
