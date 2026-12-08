-- Fungsi trigger memakai nama tabel tanpa skema. pg_dump/pg_restore menjalankan isi data dengan
-- search_path kosong, sehingga trigger gagal menemukan tabel "series" saat restore (cadangan dan
-- penyalinan ke produksi). search_path fungsi dikunci ke public supaya tidak bergantung pada sesi.
ALTER FUNCTION public.game_check_best_of() SET search_path = public;
