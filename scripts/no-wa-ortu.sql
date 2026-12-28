-- No. WA orang tua per siswa (opsional). WAJIB dijalankan sebelum versi aplikasi yang memakainya tayang:
-- tanpa kolom ini, sinkron cloud_students gagal. RLS cloud_students yang lama tetap berlaku.
alter table public.cloud_students add column if not exists no_wa_ortu text;
notify pgrst, 'reload schema';
-- Rollback: alter table public.cloud_students drop column no_wa_ortu;
