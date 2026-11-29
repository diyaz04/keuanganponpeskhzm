-- Keterangan / deskripsi mutasi tabungan.
-- Wajib diisi dari aplikasi untuk penarikan (untuk apa uangnya dipakai),
-- opsional untuk setoran. Data lama tetap NULL.
ALTER TABLE public.tabungan_mutasi
ADD COLUMN IF NOT EXISTS keterangan TEXT;
