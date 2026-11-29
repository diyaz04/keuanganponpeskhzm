-- ==========================================
-- Santri Kalong (tidak mukim) & pengecualian tagihan per santri
-- ==========================================
-- Santri kalong hanya wajib membayar kategori yang ditandai wajib_kalong
-- (default: kategori rutin yang namanya mengandung "listrik").
-- Tunggakan santri kalong hanya dihitung dari kategori tersebut.

-- 1. Jenis santri: mukim (default) atau kalong
ALTER TABLE public.santri
ADD COLUMN IF NOT EXISTS jenis VARCHAR(10) NOT NULL DEFAULT 'mukim';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'santri_jenis_check'
    ) THEN
        ALTER TABLE public.santri
        ADD CONSTRAINT santri_jenis_check CHECK (jenis IN ('mukim', 'kalong'));
    END IF;
END $$;

-- 2. Kategori yang tetap wajib dibayar santri kalong
ALTER TABLE public.kategori_pembayaran
ADD COLUMN IF NOT EXISTS wajib_kalong BOOLEAN NOT NULL DEFAULT false;

UPDATE public.kategori_pembayaran
SET wajib_kalong = true
WHERE tipe = 'rutin' AND nama ILIKE '%listrik%';

-- 3. Pengecualian tagihan per santri, mis. santri yang makannya dikirim dari
--    rumah dibebaskan dari kategori "Uang Makan". Berisi daftar id kategori.
ALTER TABLE public.santri
ADD COLUMN IF NOT EXISTS kategori_bebas UUID[] NOT NULL DEFAULT '{}';

-- 4. Perbarui fungsi cek tagihan publik agar ikut mengirim jenis santri,
--    pengecualian, dan penanda wajib_kalong (menggantikan versi di 00011).
CREATE OR REPLACE FUNCTION public.cek_tagihan_publik(p_nama TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nama TEXT := lower(regexp_replace(btrim(coalesce(p_nama, '')), '\s+', ' ', 'g'));
BEGIN
    IF length(v_nama) < 3 THEN
        RETURN jsonb_build_object('santri', '[]'::jsonb, 'kategori', '[]'::jsonb);
    END IF;

    RETURN jsonb_build_object(
        'kategori', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', kp.id,
                'nama', kp.nama,
                'nominal_default', kp.nominal_default,
                'wajib_kalong', kp.wajib_kalong
            ) ORDER BY kp.nama)
            FROM kategori_pembayaran kp
            WHERE kp.is_active = true AND kp.tipe = 'rutin'
        ), '[]'::jsonb),
        'santri', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'kode', upper(left(replace(s.id::text, '-', ''), 6)),
                'nama', s.nama,
                'kelas', k.nama,
                'jenis', s.jenis,
                'kategori_bebas', s.kategori_bebas,
                'tanggal_masuk', s.tanggal_masuk,
                'saldo_tabungan', COALESCE((
                    SELECT SUM(CASE WHEN tm.tipe = 'setor' THEN tm.nominal ELSE -tm.nominal END)
                    FROM tabungan_mutasi tm
                    WHERE tm.santri_id = s.id
                ), 0),
                'pembayaran', COALESCE((
                    SELECT jsonb_agg(jsonb_build_object(
                        'kategori_id', t.kategori_id,
                        'nominal', t.nominal,
                        'periode_bulan', t.periode_bulan,
                        'periode_tahun', t.periode_tahun
                    ))
                    FROM transaksi_masuk t
                    JOIN kategori_pembayaran kp2 ON kp2.id = t.kategori_id
                    WHERE t.santri_id = s.id
                      AND kp2.tipe = 'rutin'
                      AND t.periode_tahun IS NOT NULL
                      AND t.periode_tahun >= 2026
                ), '[]'::jsonb)
            ) ORDER BY s.nama)
            FROM santri s
            LEFT JOIN kelas_pengajian k ON k.id = s.kelas_id
            WHERE s.status = 'aktif'
              AND lower(regexp_replace(btrim(s.nama), '\s+', ' ', 'g')) = v_nama
        ), '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cek_tagihan_publik(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cek_tagihan_publik(TEXT) TO anon, authenticated;
